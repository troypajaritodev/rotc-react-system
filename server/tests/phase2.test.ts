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
    const instructor = await loginAs('instructor@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const officesRes = await request(app)
      .get('/api/offices')
      .set('Authorization', `Bearer ${instructor.token}`);
    const s1 = officesRes.body.offices.find((o: { officeCode: string }) => o.officeCode === 'S1');

    const sessionRes = await request(app)
      .post('/api/attendance/sessions')
      .set('Authorization', `Bearer ${instructor.token}`)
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
    const instructor = await loginAs('instructor@minsu.edu.ph');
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
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({ approvalStatus: 'APPROVED' });
    expect(approveRes.status).toBe(200);

    // After approval: verified >= 4
    const afterSummary = await request(app)
      .get('/api/attendance/summary')
      .set('Authorization', `Bearer ${student.token}`);
    expect(afterSummary.body.summary.verifiedHours).toBeGreaterThanOrEqual(4);
  });

  it('syncs offline drafts with isLateSync=true and preserves original times on correction', async () => {
    const instructor = await loginAs('instructor@minsu.edu.ph');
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
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({ reviewStatus: 'APPROVED' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.correction.originalTimeOut).toBe('2026-09-11T16:00:00.000Z');
    expect(reviewRes.body.correction.requestedTimeOut).toBe('2026-09-11T17:00:00.000Z');
  });

  /**
   * Regression: an empty time-out is what a browser form sends when no end time
   * is picked. It used to fail with "Invalid manual attendance payload", which
   * gave the cadet no clue that the optional field was the problem.
   */
  it('accepts an empty time-out as "still on duty" instead of rejecting the entry', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const res = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-12',
        timeIn: '2026-09-12T08:00:00.000Z',
        timeOut: '',
        reason: 'Phone died mid-duty',
      });

    expect(res.status).toBe(201);
    expect(res.body.dutyLog.timeOut).toBeNull();
  });

  /** Regression: validation failures must name the offending field. */
  it('names the invalid field so the UI can explain what to fix', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const res = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: '2026-09-13',
        timeIn: 'not-a-timestamp',
        timeOut: null,
        reason: 'Reasoning',
      });

    expect(res.status).toBe(400);
    expect(res.body.details.fieldErrors.timeIn).toBeDefined();
  });

  /**
   * Regression — this one took the whole API down.
   *
   * Approving a duty log whose row had been deleted threw Prisma P2025 from an
   * async handler. Express 4 does not forward async rejections to the error
   * middleware, so the process crashed and every portal showed ECONNREFUSED
   * ("cannot log in"). A missing row must be a 404 that leaves the server up.
   */
  it('answers 404 and stays alive when approving a duty log that no longer exists', async () => {
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const res = await request(app)
      .patch('/api/attendance/logs/999999/status')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({ approvalStatus: 'APPROVED' });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/no longer exists/i);

    // The server must still serve the next request.
    const after = await request(app).get('/api/health');
    expect(after.status).toBe(200);
  });

  /**
   * Regression — the same class of bug on routes that were never hand-guarded.
   *
   * Express 4 silently drops rejections from async handlers, so a failing
   * request got NO response at all: the browser hung until its own timeout and
   * the page looked frozen. Every router is now hardened centrally, so any
   * rejection must come back as a real HTTP status within milliseconds.
   */
  it('never leaves a request hanging when a write targets a missing row', async () => {
    const instructor = await loginAs('instructor@minsu.edu.ph');
    const admin = await loginAs('s1.admin@minsu.edu.ph');

    const cases = [
      request(app)
        .patch('/api/tasks/999999/verify')
        .set('Authorization', `Bearer ${instructor.token}`)
        .send({ verificationStatus: 'VERIFIED' }),
      request(app)
        .patch('/api/tasks/merits/999999/verify')
        .set('Authorization', `Bearer ${instructor.token}`)
        .send({ status: 'VERIFIED' }),
      request(app)
        .patch('/api/users/999999/status')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ accountStatus: 'INACTIVE' }),
    ];

    for (const pending of cases) {
      const res = await pending;
      // Any answer is acceptable; silence is not.
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(res.body).toHaveProperty('error');
    }

    const after = await request(app).get('/api/health');
    expect(after.status).toBe(200);
  });

  /** Unknown API paths must answer JSON, not Express' default HTML error page. */
  it('answers JSON for an unknown API endpoint', async () => {
    const res = await request(app).get('/api/this/does/not/exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/does not exist/i);
  });
});
