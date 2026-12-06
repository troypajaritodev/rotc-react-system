import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body as { token: string; user: { id: number; fullName: string } };
}

function pipeline(token: string, qs = '') {
  return request(app).get(`/api/pipeline${qs}`).set('Authorization', `Bearer ${token}`);
}

describe('Duty pipeline — who is blocking each cadet', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/pipeline');
    expect(res.status).toBe(401);
  });

  it('is closed to Student OPs — it exposes the whole roster', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    expect((await pipeline(student.token)).status).toBe(403);
  });

  it('returns one row per Student OP with all six stages in order', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const res = await pipeline(admin.token);
    expect(res.status).toBe(200);

    const body = res.body as {
      rows: Array<{
        student: { id: number };
        stages: Array<{ key: string; done: boolean }>;
        blockedAt: string;
        blockedReason: string;
        nextAction: { owner: string; href: string };
      }>;
      summary: { total: number; complete: number; byOwner: Record<string, number> };
      viewer: { isAdmin: boolean };
    };

    expect(body.viewer.isAdmin).toBe(true);
    expect(body.rows.length).toBe(body.summary.total);
    expect(body.rows.length).toBeGreaterThan(0);

    for (const row of body.rows) {
      expect(row.stages.map((s) => s.key)).toEqual([
        'ASSIGNED',
        'DUTY',
        'TASKS',
        'APPROVED',
        'EVALUATED',
        'RELEASED',
      ]);
      // Exactly one blocker, and it is always a real stage key.
      expect(['ASSIGNED', 'DUTY', 'TASKS', 'APPROVED', 'EVALUATED', 'RELEASED']).toContain(
        row.blockedAt,
      );
      expect(row.blockedReason.length).toBeGreaterThan(0);
      expect(row.nextAction.href.startsWith('/')).toBe(true);
    }
  });

  it('blocks at ASSIGNED when the cadet holds no active office assignment', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    // Temporarily end every active assignment for this cadet.
    const before = await prisma.officeAssignment.findMany({
      where: { userId: student.user.id, assignmentStatus: 'ACTIVE' },
      select: { id: true, endDate: true },
    });
    expect(before.length).toBeGreaterThan(0);

    await prisma.officeAssignment.updateMany({
      where: { id: { in: before.map((a) => a.id) } },
      data: { assignmentStatus: 'ENDED', endDate: new Date() },
    });

    try {
      const res = await pipeline(admin.token);
      const row = (res.body.rows as Array<{ student: { id: number }; blockedAt: string; blockedReason: string; nextAction: { owner: string } }>).find(
        (r) => r.student.id === student.user.id,
      );
      expect(row).toBeDefined();
      expect(row!.blockedAt).toBe('ASSIGNED');
      expect(row!.blockedReason).toMatch(/office assignment/i);
      // The Admin, not the cadet, has to move this one.
      expect(row!.nextAction.owner).toBe('ADMIN_S1');
    } finally {
      for (const a of before) {
        await prisma.officeAssignment.update({
          where: { id: a.id },
          data: { assignmentStatus: 'ACTIVE', endDate: null },
        });
      }
    }
  });

  it('shows an Instructor only their own advisees, and the Admin the whole roster', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const all = await pipeline(admin.token);
    const mine = await pipeline(instructor.token);
    expect(mine.status).toBe(200);

    const advisees = await prisma.user.findMany({
      where: { supervisorId: instructor.user.id },
      select: { id: true },
    });
    const adviseeIds = new Set(advisees.map((a) => a.id));

    const mineRows = mine.body.rows as Array<{ student: { id: number } }>;
    const allRows = all.body.rows as Array<{ student: { id: number } }>;

    expect(mineRows.length).toBeLessThanOrEqual(allRows.length);
    for (const row of mineRows) {
      expect(adviseeIds.has(row.student.id)).toBe(true);
    }
  });
});

describe('Ending an office assignment', () => {
  let assignmentId = 0;
  let originalEnd: Date | null = null;

  beforeAll(async () => {
    const student = await prisma.user.findFirst({
      where: { email: 'cadet.op@minsu.edu.ph' },
      select: { id: true },
    });
    const assignment = await prisma.officeAssignment.findFirst({
      where: { userId: student!.id, assignmentStatus: 'ACTIVE' },
      select: { id: true, endDate: true },
    });
    assignmentId = assignment!.id;
    originalEnd = assignment!.endDate;
  });

  afterAll(async () => {
    // Leave the database exactly as it was found.
    await prisma.officeAssignment.update({
      where: { id: assignmentId },
      data: { assignmentStatus: 'ACTIVE', endDate: originalEnd },
    });
  });

  it('is Admin-only — an Instructor cannot end a placement', async () => {
    const instructor = await loginAs('instructor@minsu.edu.ph');
    const res = await request(app)
      .patch(`/api/assignments/${assignmentId}/end`)
      .set('Authorization', `Bearer ${instructor.token}`);
    expect(res.status).toBe(403);
  });

  it('ends rather than deletes, so the cadet can be reassigned without losing duty history', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');

    const dutyLogsBefore = await prisma.dutyLog.count({
      where: { assignmentId },
    });

    const res = await request(app)
      .patch(`/api/assignments/${assignmentId}/end`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(200);
    expect(res.body.assignment.assignmentStatus).toBe('ENDED');
    expect(res.body.assignment.endDate).toBeTruthy();

    // The row still exists, and its duty logs are untouched.
    expect(await prisma.officeAssignment.count({ where: { id: assignmentId } })).toBe(1);
    expect(await prisma.dutyLog.count({ where: { assignmentId } })).toBe(dutyLogsBefore);
  });

  it('refuses to end an assignment twice', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const res = await request(app)
      .patch(`/api/assignments/${assignmentId}/end`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already ended/i);
  });

  it('404s on an assignment that does not exist', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const res = await request(app)
      .patch('/api/assignments/999999/end')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(404);
  });
});
