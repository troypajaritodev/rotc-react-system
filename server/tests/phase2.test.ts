import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

beforeAll(async () => {
  await prisma.dutyLog.deleteMany({});
  await prisma.attendanceSession.deleteMany({});
});

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body as { token: string; user: { id: number } };
}

describe('Phase 2 — Attendance, Offline Sync & Duty-Hour Engine', () => {
  it('generates a rotating QR session and lets assigned Student OP check in', async () => {
    const supervisor = await loginAs('supervisor.s1@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const officesRes = await request(app)
      .get('/api/offices')
      .set('Authorization', `Bearer ${supervisor.token}`);
    const s1 = officesRes.body.offices.find((o: { officeCode: string }) => o.officeCode === 'S1');

    const sessionRes = await request(app)
      .post('/api/attendance/sessions')
      .set('Authorization', `Bearer ${supervisor.token}`)
      .send({ officeId: s1.id, durationMinutes: 30 });
    expect(sessionRes.status).toBe(201);
    expect(sessionRes.body.session.qrToken).toBeTruthy();

    const scanRes = await request(app)
      .post('/api/attendance/qr-scan')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ qrToken: sessionRes.body.session.qrToken });
    expect(scanRes.status).toBe(201);
    expect(scanRes.body.action).toBe('TIME_IN');
  });

  it('prevents overlapping duty logs and separates provisional vs verified hours', async () => {
    const supervisor = await loginAs('supervisor.s1@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const manualRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-10',
        timeIn: '2026-09-10T08:00:00.000Z',
        timeOut: '2026-09-10T12:00:00.000Z',
        reason: 'S1 encoding duty',
      });
    expect(manualRes.status).toBe(201);
    const logId = manualRes.body.dutyLog.id;

    // Overlapping entry on same date should be rejected with 409
    const overlapRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-10',
        timeIn: '2026-09-10T10:00:00.000Z',
        timeOut: '2026-09-10T13:00:00.000Z',
        reason: 'Duplicate attempt',
      });
    expect(overlapRes.status).toBe(409);

    // Before approval: provisional >= 4, verified == 0
    const beforeSummary = await request(app)
      .get('/api/attendance/summary')
      .set('Authorization', `Bearer ${student.token}`);
    expect(beforeSummary.body.summary.verifiedHours).toBe(0);
    expect(beforeSummary.body.summary.provisionalHours).toBeGreaterThanOrEqual(4);

    // Approve log
    const approveRes = await request(app)
      .patch(`/api/attendance/logs/${logId}/status`)
      .set('Authorization', `Bearer ${supervisor.token}`)
      .send({ approvalStatus: 'APPROVED' });
    expect(approveRes.status).toBe(200);

    // After approval: verified >= 4
    const afterSummary = await request(app)
      .get('/api/attendance/summary')
      .set('Authorization', `Bearer ${student.token}`);
    expect(afterSummary.body.summary.verifiedHours).toBeGreaterThanOrEqual(4);
  });

  it('syncs offline drafts with isLateSync=true and preserves original times on correction', async () => {
    const supervisor = await loginAs('supervisor.s1@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const syncRes = await request(app)
      .post('/api/attendance/offline-sync')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        entries: [
          {
            dutyDate: '2026-09-11',
            timeIn: '2026-09-11T13:00:00.000Z',
            timeOut: '2026-09-11T16:00:00.000Z',
            reason: 'Campus Wi-Fi outage',
          },
        ],
      });
    expect(syncRes.status).toBe(201);
    expect(syncRes.body.synced[0].isLateSync).toBe(true);
    expect(syncRes.body.synced[0].attendanceMethod).toBe('OFFLINE_SYNC');
    const logId = syncRes.body.synced[0].id;

    // Submit correction request
    const corrRes = await request(app)
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyLogId: logId,
        requestedTimeIn: '2026-09-11T13:00:00.000Z',
        requestedTimeOut: '2026-09-11T17:00:00.000Z',
        reason: 'Extended inventory encoding',
      });
    expect(corrRes.status).toBe(201);

    const reviewRes = await request(app)
      .patch(`/api/attendance/corrections/${corrRes.body.correction.id}`)
      .set('Authorization', `Bearer ${supervisor.token}`)
      .send({ reviewStatus: 'APPROVED' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.correction.originalTimeOut).toBe('2026-09-11T16:00:00.000Z');
    expect(reviewRes.body.correction.requestedTimeOut).toBe('2026-09-11T17:00:00.000Z');
  });
});
