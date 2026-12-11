import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body as { token: string; user: { id: number } };
}

beforeAll(async () => {
  await prisma.officeClearance.deleteMany({});
  await prisma.dutyLog.deleteMany({});
  await prisma.opEvaluation.deleteMany({});
});

describe('Phase 5 — Office Clearance, DTR & QR Verification', () => {
  it('blocks CLEARED status when required duty hours or evaluation are incomplete', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const periodRes = await request(app)
      .get('/api/periods')
      .set('Authorization', `Bearer ${admin.token}`);
    const periodId = periodRes.body.periods[0].id as number;

    const res = await request(app)
      .post('/api/clearance/issue')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        studentOpId: student.user.id,
        periodId,
        clearanceStatus: 'CLEARED',
      });
    expect(res.status).toBe(400);
  });

  it('issues QR-verified clearance once hours and evaluation are complete, and verifies via public hash', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const periodRes = await request(app)
      .get('/api/periods')
      .set('Authorization', `Bearer ${admin.token}`);
    const period = periodRes.body.periods[0];

    // Seed an approved 72-hour duty log for this test
    const assignment = await prisma.officeAssignment.findFirst({
      where: { userId: student.user.id, assignmentStatus: 'ACTIVE' },
    });
    expect(assignment).toBeTruthy();

    await prisma.dutyLog.create({
      data: {
        userId: student.user.id,
        assignmentId: assignment!.id,
        dutyDate: new Date('2026-10-01T00:00:00Z'),
        timeIn: new Date('2026-10-01T00:00:00Z'),
        timeOut: new Date('2026-10-04T00:00:00Z'), // 72 hours
        attendanceMethod: 'MANUAL',
        approvalStatus: 'APPROVED',
      },
    });

    // Submit confidential evaluation
    const critRes = await request(app)
      .get('/api/evaluations/criteria')
      .set('Authorization', `Bearer ${instructor.token}`);
    const criteria = critRes.body.criteria as { id: number }[];
    await request(app)
      .post('/api/evaluations/submit')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({
        studentOpId: student.user.id,
        periodId: period.id,
        ratings: criteria.map((c) => ({ criteriaId: c.id, rating: 5 })),
      });

    // Issue CLEARED
    const issueRes = await request(app)
      .post('/api/clearance/issue')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        studentOpId: student.user.id,
        periodId: period.id,
        clearanceStatus: 'CLEARED',
      });
    expect(issueRes.status).toBe(201);
    expect(issueRes.body.clearance.clearanceStatus).toBe('CLEARED');
    const hash = issueRes.body.clearance.verificationHash as string;

    // Public QR verification endpoint works without auth
    const verifyRes = await request(app).get(`/api/clearance/verify/${hash}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);
    expect(verifyRes.body.clearance.clearanceStatus).toBe('CLEARED');

    // Official DTR endpoint returns approved logs & totalVerifiedHours
    const dtrRes = await request(app)
      .get(`/api/clearance/dtr/${student.user.id}`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(dtrRes.status).toBe(200);
    expect(dtrRes.body.totalVerifiedHours).toBeGreaterThanOrEqual(72);
  });
});
