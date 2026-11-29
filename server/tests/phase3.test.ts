import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

beforeAll(async () => {
  await prisma.dutyLog.deleteMany({
    where: {
      dutyDate: {
        in: [
          new Date('2026-09-15T00:00:00.000Z'),
          new Date('2026-09-16T00:00:00.000Z'),
          new Date('2026-09-17T00:00:00.000Z'),
        ],
      },
    },
  });
});

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body as { token: string; user: { id: number } };
}

describe('Phase 3 — Tasks, Merit/Demerit & Individual/Batch Approvals', () => {
  it('submits and verifies daily accomplishment tasks and merit/demerit logs', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const supervisor = await loginAs('supervisor.s1@minsu.edu.ph');

    const logRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-15',
        timeIn: '2026-09-15T08:00:00.000Z',
        timeOut: '2026-09-15T12:00:00.000Z',
        reason: 'S1 filing duty',
      });
    expect(logRes.status).toBe(201);
    const dutyLogId = logRes.body.dutyLog.id;

    const presetsRes = await request(app)
      .get('/api/tasks/presets')
      .set('Authorization', `Bearer ${student.token}`);
    expect(presetsRes.status).toBe(200);
    expect(presetsRes.body.presets.length).toBeGreaterThan(0);

    const taskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyLogId,
        taskPresetId: presetsRes.body.presets[0].id,
        taskDescription: 'Encoded 45 cadet attendance sheets',
      });
    expect(taskRes.status).toBe(201);

    const verifyRes = await request(app)
      .patch(`/api/tasks/${taskRes.body.task.id}/verify`)
      .set('Authorization', `Bearer ${supervisor.token}`)
      .send({ verificationStatus: 'VERIFIED', remarks: 'Complete and accurate' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.task.completionStatus).toBe('VERIFIED');

    const meritRes = await request(app)
      .post('/api/tasks/merits')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyLogId,
        cadetStudentId: '2024-00999',
        recordType: 'MERIT',
        points: 5,
        reason: 'Assisted during morning formation',
      });
    expect(meritRes.status).toBe(201);

    const verifyMeritRes = await request(app)
      .patch(`/api/tasks/merits/${meritRes.body.merit.id}/verify`)
      .set('Authorization', `Bearer ${supervisor.token}`)
      .send({ status: 'VERIFIED' });
    expect(verifyMeritRes.status).toBe(200);
    expect(verifyMeritRes.body.merit.status).toBe('VERIFIED');
  });

  it('batch-approves eligible logs while excluding incomplete logs without time-out', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const completeLog = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-16',
        timeIn: '2026-09-16T08:00:00.000Z',
        timeOut: '2026-09-16T11:00:00.000Z',
        reason: 'Morning S1 shift',
      });
    expect(completeLog.status).toBe(201);

    const incompleteLog = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-17',
        timeIn: '2026-09-17T08:00:00.000Z',
        timeOut: null,
        reason: 'Forgot time-out',
      });
    expect(incompleteLog.status).toBe(201);

    const batchRes = await request(app)
      .post('/api/approvals/batch')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({
        dutyLogIds: [completeLog.body.dutyLog.id, incompleteLog.body.dutyLog.id],
        remarks: 'Weekly batch verification',
      });

    expect(batchRes.status).toBe(200);
    expect(batchRes.body.approvedIds).toContain(completeLog.body.dutyLog.id);
    expect(batchRes.body.approvedIds).not.toContain(incompleteLog.body.dutyLog.id);
    expect(batchRes.body.excluded.length).toBe(1);
    expect(batchRes.body.excluded[0].dutyLogId).toBe(incompleteLog.body.dutyLog.id);
  });
});
