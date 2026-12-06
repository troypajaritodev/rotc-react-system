import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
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
});
