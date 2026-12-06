import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

beforeAll(async () => {
  await prisma.dutyLog.deleteMany({});
  await prisma.attendanceSession.deleteMany({});
});

describe('Portal Isolation, OP Link Check-In & Student Hours Filter', () => {
  it('enforces strict portal isolation per role', async () => {
    const studentOnAdmin = await request(app).post('/api/auth/login').send({
      email: 'cadet.op@minsu.edu.ph',
      password: 'Password123!',
      portal: 'admin',
    });
    expect(studentOnAdmin.status).toBe(403);

    const adminOnStudent = await request(app).post('/api/auth/login').send({
      email: 's1.admin@minsu.edu.ph',
      password: 'Password123!',
      portal: 'student',
    });
    expect(adminOnStudent.status).toBe(403);

    const instructorOnInstructor = await request(app).post('/api/auth/login').send({
      email: 'instructor@minsu.edu.ph',
      password: 'Password123!',
      portal: 'instructor',
    });
    expect(instructorOnInstructor.status).toBe(200);
  });

  it('allows Student OP 1-step check-in via instructor link and filters student hours', async () => {
    const instructorLogin = await request(app).post('/api/auth/login').send({
      email: 'instructor@minsu.edu.ph',
      password: 'Password123!',
      portal: 'instructor',
    });
    const token = instructorLogin.body.token as string;

    const officesRes = await request(app)
      .get('/api/offices')
      .set('Authorization', `Bearer ${token}`);
    const s1 = officesRes.body.offices.find((o: { officeCode: string }) => o.officeCode === 'S1');

    const sessionRes = await request(app)
      .post('/api/attendance/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({ officeId: s1.id, durationMinutes: 30 });
    expect(sessionRes.status).toBe(201);
    const sessionToken = sessionRes.body.session.qrToken as string;

    // Student OP opens instructor's link and logs in with Student ID + password
    const linkRes = await request(app).post('/api/attendance/link-checkin').send({
      sessionToken,
      identifier: '2024-00214',
      password: 'Password123!',
    });
    expect(linkRes.status).toBe(201);
    expect(linkRes.body.action).toBe('TIME_IN');
    expect(linkRes.body.dutyLog.attendanceMethod).toBe('OP_LINK');

    // Instructor filters student hours by search & officeId
    const hoursRes = await request(app)
      .get(`/api/attendance/student-hours?search=Carlo&officeId=${s1.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(hoursRes.status).toBe(200);
    expect(hoursRes.body.report.length).toBe(1);
    expect(hoursRes.body.report[0].student.studentId).toBe('2024-00214');
    expect(hoursRes.body.report[0].totalLogs).toBe(1);
  });

  /**
   * Regression — the screen that says "Check-in failed".
   *
   * A link copied from an older session (or one issued before a database reset)
   * is not in the table at all. The old message collapsed every failure into
   * "invalid or expired", so a user with a perfectly good password kept
   * retrying. The response must say the LINK is stale, not that they typed
   * something wrong.
   */
  it('tells the user a stale check-in link was replaced, not that they failed', async () => {
    const res = await request(app).post('/api/attendance/link-checkin').send({
      sessionToken: 'ROTC-6-63e834a47e5e37fe4377f404',
      identifier: 'cadet.op@minsu.edu.ph',
      password: 'Password123!',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no longer recognised/i);
    expect(res.body.error).toMatch(/instructor/i);
  });

  /** An expired session must be named as expired, with its cut-off time. */
  it('reports an expired check-in session as expired', async () => {
    const instructor = await request(app).post('/api/auth/login').send({
      email: 'instructor@minsu.edu.ph',
      password: 'Password123!',
      portal: 'instructor',
    });
    const token = instructor.body.token as string;

    const officesRes = await request(app)
      .get('/api/offices')
      .set('Authorization', `Bearer ${token}`);
    const s1 = officesRes.body.offices.find((o: { officeCode: string }) => o.officeCode === 'S1');

    const office = await prisma.office.findUnique({ where: { id: s1.id } });
    const rawToken = 'ROTC-EXPIRED-TEST-TOKEN';
    const session = await prisma.attendanceSession.create({
      data: {
        officeId: office!.id,
        createdBy: instructor.body.user.id,
        sessionTokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'),
        sessionStart: new Date(Date.now() - 60 * 60 * 1000),
        sessionExpiry: new Date(Date.now() - 30 * 60 * 1000),
        sessionStatus: 'ACTIVE',
      },
    });

    const res = await request(app).post('/api/attendance/link-checkin').send({
      sessionToken: rawToken,
      identifier: 'cadet.op@minsu.edu.ph',
      password: 'Password123!',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expired/i);

    await prisma.attendanceSession.delete({ where: { id: session.id } });
  });
});
