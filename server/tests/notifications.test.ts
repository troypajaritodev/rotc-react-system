import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

/*
 * Dates are unique to this suite so a re-run never collides with the duty logs
 * created by phase3/phase4, and so cleanup can be scoped precisely.
 */
const TEST_DATES = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'];

beforeAll(async () => {
  await prisma.dutyLog.deleteMany({
    where: { dutyDate: { in: TEST_DATES.map((d) => new Date(`${d}T00:00:00.000Z`)) } },
  });
  // Start every run from an empty inbox so "unreadCount" assertions are exact.
  await prisma.notification.deleteMany({});
});

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body as { token: string; user: { id: number; fullName: string } };
}

function inbox(token: string) {
  return request(app).get('/api/notifications').set('Authorization', `Bearer ${token}`);
}

describe('Notifications — in-app inbox', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/notifications');
    expect(res.status).toBe(401);
  });

  it('notifies the Instructor when a Student OP records duty, and never the student themselves', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const logRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: TEST_DATES[0],
        timeIn: `${TEST_DATES[0]}T08:00:00.000Z`,
        timeOut: `${TEST_DATES[0]}T12:00:00.000Z`,
        reason: 'S1 filing duty',
      });
    expect(logRes.status).toBe(201);

    const instructorInbox = await inbox(instructor.token);
    expect(instructorInbox.status).toBe(200);

    const recorded = instructorInbox.body.notifications.find(
      (n: { type: string; entityRef: string }) =>
        n.type === 'DUTY_RECORDED' && n.entityRef === `duty_log:${logRes.body.dutyLog.id}`
    );
    expect(recorded).toBeDefined();
    expect(recorded.title).toContain(student.user.fullName);
    expect(recorded.body).toContain('4.00 hrs');
    expect(recorded.readAt).toBeNull();

    /*
     * The actor is dropped from the recipient list. Without this the cadet gets
     * a notification about their own just-completed action, which reads like a
     * duplicate confirmation.
     */
    const studentInbox = await inbox(student.token);
    expect(studentInbox.body.notifications).toHaveLength(0);
  });

  it('notifies the student when their duty is approved, and drops the unread count on read', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const logRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: TEST_DATES[1],
        timeIn: `${TEST_DATES[1]}T08:00:00.000Z`,
        timeOut: `${TEST_DATES[1]}T10:30:00.000Z`,
        reason: 'Morning shift',
      });
    expect(logRes.status).toBe(201);
    const dutyLogId = logRes.body.dutyLog.id;

    const approveRes = await request(app)
      .post('/api/approvals/individual')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({ dutyLogId, approvalStatus: 'APPROVED', remarks: 'Verified with the office logbook' });
    expect(approveRes.status).toBe(200);

    const studentInbox = await inbox(student.token);
    expect(studentInbox.body.unreadCount).toBe(1);
    const approved = studentInbox.body.notifications[0];
    expect(approved.type).toBe('DUTY_APPROVED');
    expect(approved.link).toBe('/attendance');

    const readRes = await request(app)
      .patch(`/api/notifications/${approved.id}/read`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.updated).toBe(1);
    expect(readRes.body.unreadCount).toBe(0);
  });

  it('carries the rejection reason so the cadet knows what to fix', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const logRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: TEST_DATES[2],
        timeIn: `${TEST_DATES[2]}T13:00:00.000Z`,
        timeOut: `${TEST_DATES[2]}T15:00:00.000Z`,
        reason: 'Afternoon shift',
      });
    expect(logRes.status).toBe(201);

    const rejectRes = await request(app)
      .post('/api/approvals/individual')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({
        dutyLogId: logRes.body.dutyLog.id,
        approvalStatus: 'REJECTED',
        remarks: 'No counter-signature from the office head',
      });
    expect(rejectRes.status).toBe(200);

    const rejected = (await inbox(student.token)).body.notifications.find(
      (n: { type: string }) => n.type === 'DUTY_REJECTED'
    );
    expect(rejected).toBeDefined();
    expect(rejected.body).toContain('No counter-signature from the office head');
  });

  it('sends one notification per cadet on batch approval, not one per duty log', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    await prisma.notification.deleteMany({});

    const first = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: TEST_DATES[3],
        timeIn: `${TEST_DATES[3]}T08:00:00.000Z`,
        timeOut: `${TEST_DATES[3]}T10:00:00.000Z`,
        reason: 'First shift',
      });
    const second = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        dutyDate: TEST_DATES[3],
        timeIn: `${TEST_DATES[3]}T13:00:00.000Z`,
        timeOut: `${TEST_DATES[3]}T15:00:00.000Z`,
        reason: 'Second shift',
      });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const batchRes = await request(app)
      .post('/api/approvals/batch')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({
        dutyLogIds: [first.body.dutyLog.id, second.body.dutyLog.id],
        remarks: 'Both shifts verified',
      });
    expect(batchRes.status).toBe(200);
    expect(batchRes.body.approvedCount).toBe(2);

    const studentInbox = await inbox(student.token);
    const approvals = studentInbox.body.notifications.filter(
      (n: { type: string }) => n.type === 'DUTY_APPROVED'
    );
    expect(approvals).toHaveLength(1);
  });

  it('never leaks another account\'s notification', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const admin = await loginAs('s1.admin@minsu.edu.ph');

    // The student has an unread approval from the previous test; the Admin must
    // see none of it, and marking it read must be a silent no-op for them.
    const studentInbox = await inbox(student.token);
    const targetId = studentInbox.body.notifications[0].id;

    const adminInbox = await inbox(admin.token);
    expect(adminInbox.body.notifications).toHaveLength(0);

    const stolenRead = await request(app)
      .patch(`/api/notifications/${targetId}/read`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(stolenRead.status).toBe(200);
    expect(stolenRead.body.updated).toBe(0);

    // The student's notification must still be unread after that attempt.
    const after = await inbox(student.token);
    expect(after.body.notifications[0].readAt).toBeNull();
  });

  it('marks everything read for the caller only', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const before = await inbox(student.token);
    expect(before.body.unreadCount).toBeGreaterThan(0);

    const res = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', `Bearer ${student.token}`);
    expect(res.status).toBe(200);
    expect(res.body.unreadCount).toBe(0);

    const after = await inbox(student.token);
    expect(after.body.unreadCount).toBe(0);
    expect(after.body.notifications.every((n: { readAt: string | null }) => n.readAt)).toBe(true);
  });
});
