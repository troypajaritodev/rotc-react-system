import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

const TEST_EMAILS = [
  'new.instructor@minsu.edu.ph',
  'new.op@minsu.edu.ph',
  'blocked.op@minsu.edu.ph',
  'blocked.inst@minsu.edu.ph',
  'assign.a@minsu.edu.ph',
  'assign.b@minsu.edu.ph',
  'pwd.test@minsu.edu.ph',
];

async function loginAs(email: string, password = 'Password123!') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

async function adminToken() {
  return loginAs('s1.admin@minsu.edu.ph');
}

/**
 * Remove throwaway accounts. Several relations are Restrict (audit trail, role
 * links, office assignments), so dependents must be cleared before the user row.
 */
async function purgeEmails(emails: string[]) {
  const users = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return;

  await prisma.user.updateMany({ where: { id: { in: ids } }, data: { supervisorId: null } });
  await prisma.officeAssignment.deleteMany({
    where: { OR: [{ userId: { in: ids } }, { supervisorId: { in: ids } }] },
  });
  await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  await purgeEmails(TEST_EMAILS);
});

afterAll(async () => {
  // Leave the database as we found it — other suites read these tables too.
  await purgeEmails([...TEST_EMAILS, 'bulk.instructor@minsu.edu.ph', 'bulk.student@minsu.edu.ph']);
});

describe('Account issuance — Admin only', () => {
  it('blocks creating a second Admin account', async () => {
    const token = await adminToken();
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        campusId: 1,
        email: 'second.admin@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Second Admin',
        roleName: 'ADMIN_S1',
      });
    expect(res.status).toBe(403);
  });

  it('lets the Admin issue an Instructor account', async () => {
    const token = await adminToken();
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        campusId: 1,
        email: 'new.instructor@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'New Tactical Instructor',
        roleName: 'INSTRUCTOR',
      });
    expect(res.status).toBe(201);
    expect(res.body.user.roles).toEqual(['INSTRUCTOR']);
  });

  it('lets the Admin issue a Student OP account directly', async () => {
    const token = await adminToken();
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        campusId: 1,
        email: 'new.op@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'New Student OP',
        studentId: '2026-00999',
        roleName: 'STUDENT_OP',
      });
    expect(res.status).toBe(201);
    expect(res.body.user.roles).toEqual(['STUDENT_OP']);
  });

  it('refuses account creation by an Instructor', async () => {
    const token = await loginAs('instructor@minsu.edu.ph');

    const asStudent = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        campusId: 1,
        email: 'blocked.op@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Blocked OP',
        roleName: 'STUDENT_OP',
      });
    expect(asStudent.status).toBe(403);

    const asInstructor = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        campusId: 1,
        email: 'blocked.inst@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Blocked Instructor',
        roleName: 'INSTRUCTOR',
      });
    expect(asInstructor.status).toBe(403);
  });

  it('releases several accounts at once with temporary passwords', async () => {
    const token = await adminToken();
    const res = await request(app)
      .post('/api/users/bulk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        users: [
          {
            campusId: 1,
            fullName: 'Bulk Instructor',
            email: 'bulk.instructor@minsu.edu.ph',
            roleName: 'INSTRUCTOR',
          },
          {
            campusId: 1,
            fullName: 'Bulk Student',
            email: 'bulk.student@minsu.edu.ph',
            roleName: 'STUDENT_OP',
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.created).toHaveLength(2);
    for (const account of res.body.created) {
      expect(account.temporaryPassword).toMatch(/^Rotc-.{10}$/);
    }

    // The generated password must actually work for sign-in.
    const login = await request(app).post('/api/auth/login').send({
      email: 'bulk.student@minsu.edu.ph',
      password: res.body.created[1].temporaryPassword,
    });
    expect(login.status).toBe(200);

    await purgeEmails(['bulk.instructor@minsu.edu.ph', 'bulk.student@minsu.edu.ph']);
  });

  /**
   * Recovery path.
   *
   * Bulk release shows the temporary password exactly once. If it is missed the
   * account used to be unreachable, and accounts released before the current
   * seed used a different password entirely. The Admin needs a way back in.
   */
  it('resets a password so a stranded account can sign in again', async () => {
    const token = await adminToken();

    const created = await request(app)
      .post('/api/users/bulk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        users: [
          {
            campusId: 1,
            fullName: 'Stranded Student',
            email: 'stranded@minsu.edu.ph',
            roleName: 'STUDENT_OP',
          },
        ],
      });
    expect(created.status).toBe(201);
    const studentId = created.body.created[0].id as number;

    const reset = await request(app)
      .post(`/api/users/${studentId}/reset-password`)
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(reset.status).toBe(200);
    expect(reset.body.temporaryPassword).toMatch(/^Rotc-.{10}$/);

    // The new password signs in...
    const withNew = await request(app).post('/api/auth/login').send({
      email: 'stranded@minsu.edu.ph',
      password: reset.body.temporaryPassword,
      portal: 'student',
    });
    expect(withNew.status).toBe(200);

    // ...and the old one is dead.
    const withOld = await request(app).post('/api/auth/login').send({
      email: 'stranded@minsu.edu.ph',
      password: created.body.created[0].temporaryPassword,
      portal: 'student',
    });
    expect(withOld.status).toBe(401);

    await purgeEmails(['stranded@minsu.edu.ph']);
  });

  /** The singleton Admin must not be reset from the roster — that is a lockout. */
  it('refuses to reset the Admin account from the roster', async () => {
    const token = await adminToken();
    const admin = await prisma.user.findUnique({
      where: { email: 's1.admin@minsu.edu.ph' },
      select: { id: true },
    });

    const res = await request(app)
      .post(`/api/users/${admin!.id}/reset-password`)
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/cannot be reset/i);
  });
});

describe('Admin assigns Student OPs to an Instructor', () => {
  it('assigns multiple students to one instructor', async () => {
    const token = await adminToken();
    const instructor = await prisma.user.findUnique({
      where: { email: 'instructor@minsu.edu.ph' },
      select: { id: true },
    });
    expect(instructor).not.toBeNull();

    const created: number[] = [];
    for (const [email, fullName] of [
      ['assign.a@minsu.edu.ph', 'Assigned Cadet A'],
      ['assign.b@minsu.edu.ph', 'Assigned Cadet B'],
    ]) {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${token}`)
        .send({
          campusId: 1,
          email,
          password: 'Password123!',
          fullName,
          roleName: 'STUDENT_OP',
          supervisorId: instructor!.id,
        });
      expect(res.status).toBe(201);
      created.push(res.body.user.id);
    }

    const students = await prisma.user.findMany({
      where: { id: { in: created } },
      select: { supervisorId: true },
    });
    // Both students share the same instructor — many students, one instructor.
    expect(students.every((s) => s.supervisorId === instructor!.id)).toBe(true);

    // And the instructor sees both of them.
    const instructorToken = await loginAs('instructor@minsu.edu.ph');
    const list = await request(app)
      .get('/api/users?role=STUDENT_OP')
      .set('Authorization', `Bearer ${instructorToken}`);
    expect(list.status).toBe(200);
    const emails = list.body.users.map((u: { email: string }) => u.email);
    expect(emails).toContain('assign.a@minsu.edu.ph');
    expect(emails).toContain('assign.b@minsu.edu.ph');
  });

  it('rejects a supervisor that is not an Instructor', async () => {
    const token = await adminToken();
    const student = await prisma.user.findUnique({
      where: { email: 'assign.a@minsu.edu.ph' },
      select: { id: true },
    });

    const res = await request(app)
      .patch(`/api/users/${student!.id}/supervisor`)
      .set('Authorization', `Bearer ${token}`)
      .send({ supervisorId: student!.id });
    expect(res.status).toBe(400);
  });

  it('refuses student-to-instructor assignment by an Instructor', async () => {
    const instructorToken = await loginAs('instructor@minsu.edu.ph');
    const student = await prisma.user.findUnique({
      where: { email: 'assign.b@minsu.edu.ph' },
      select: { id: true },
    });

    const res = await request(app)
      .patch(`/api/users/${student!.id}/supervisor`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ supervisorId: null });
    expect(res.status).toBe(403);
  });

  it('scopes the Instructor personnel list to Student OPs only', async () => {
    const instructorToken = await loginAs('instructor@minsu.edu.ph');
    // Ask for instructors explicitly — the server must still answer with students.
    const res = await request(app)
      .get('/api/users?role=INSTRUCTOR')
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    const roles = res.body.users.flatMap((u: { roles: string[] }) => u.roles);
    expect(roles.length).toBeGreaterThan(0);
    expect(roles.every((r: string) => r === 'STUDENT_OP')).toBe(true);
  });
});

describe('Self-service password change', () => {
  it('lets a user change their own password and sign in with it', async () => {
    const token = await adminToken();
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .send({
        campusId: 1,
        email: 'pwd.test@minsu.edu.ph',
        password: 'Password123!',
        fullName: 'Password Test Cadet',
        roleName: 'STUDENT_OP',
      });

    const userToken = await loginAs('pwd.test@minsu.edu.ph');

    const wrongCurrent = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ currentPassword: 'not-my-password', newPassword: 'NewPassword456!' });
    expect(wrongCurrent.status).toBe(400);

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ currentPassword: 'Password123!', newPassword: 'NewPassword456!' });
    expect(changed.status).toBe(200);

    const oldPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'pwd.test@minsu.edu.ph', password: 'Password123!' });
    expect(oldPassword.status).toBe(401);

    const newPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'pwd.test@minsu.edu.ph', password: 'NewPassword456!' });
    expect(newPassword.status).toBe(200);
  });
});
