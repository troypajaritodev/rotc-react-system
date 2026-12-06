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
  return res.body.token as string;
}

beforeAll(async () => {
  await prisma.user.deleteMany({
    where: { email: { in: ['new.instructor@minsu.edu.ph', 'new.op@minsu.edu.ph'] } },
  });
});

describe('Account Creation Hierarchy (1 Admin -> Instructor -> Student OP)', () => {
  it('blocks creating a second Admin account', async () => {
    const adminToken = await loginAs('s1.admin@minsu.edu.ph');
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        campusId: 1,
        email: 'second.admin@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Second Admin',
        roleName: 'ADMIN_S1',
      });
    expect(res.status).toBe(403);
  });

  it('allows Admin to create ONLY Instructor accounts (blocks Student OP)', async () => {
    const adminToken = await loginAs('s1.admin@minsu.edu.ph');

    const badRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        campusId: 1,
        email: 'blocked.op@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Blocked OP',
        roleName: 'STUDENT_OP',
      });
    expect(badRes.status).toBe(403);

    const okRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        campusId: 1,
        email: 'new.instructor@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'New Tactical Instructor',
        roleName: 'INSTRUCTOR',
      });
    expect(okRes.status).toBe(201);
  });

  it('allows Instructor to create ONLY Student OP accounts (blocks Instructor)', async () => {
    const instructorToken = await loginAs('instructor@minsu.edu.ph');

    const badRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        campusId: 1,
        email: 'blocked.inst@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Blocked Instructor',
        roleName: 'INSTRUCTOR',
      });
    expect(badRes.status).toBe(403);

    const okRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        campusId: 1,
        email: 'new.op@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'New Student OP',
        studentId: '2026-00999',
        roleName: 'STUDENT_OP',
      });
    expect(okRes.status).toBe(201);
  });
});
