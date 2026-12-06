import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

async function loginAs(email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body as { token: string; user: { id: number; roles: string[] } };
}

describe('Phase 1 — Foundation, RBAC & Multi-Campus API', () => {
  it('returns health status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(401);
  });

  it('authenticates S1 Admin and returns roles + permissions', async () => {
    const { token, user } = await loginAs('s1.admin@minsu.edu.ph');
    expect(user.roles).toContain('ADMIN_S1');

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('s1.admin@minsu.edu.ph');
  });

  it('lists all 3 MinSU campuses', async () => {
    const { token } = await loginAs('cadet.op@minsu.edu.ph');
    const res = await request(app)
      .get('/api/campuses')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.campuses.length).toBeGreaterThanOrEqual(3);
  });

  it('blocks STUDENT_OP from user management and audit logs', async () => {
    const { token } = await loginAs('cadet.op@minsu.edu.ph');

    const usersRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${token}`);
    expect(usersRes.status).toBe(403);

    const auditRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${token}`);
    expect(auditRes.status).toBe(403);
  });

  it('prevents conflicting active office assignments for a Student OP', async () => {
    const { token } = await loginAs('s1.admin@minsu.edu.ph');

    const usersRes = await request(app)
      .get('/api/users?role=STUDENT_OP')
      .set('Authorization', `Bearer ${token}`);
    // Target the seeded Student OP explicitly — it is the one holding an active
    // assignment. Picking users[0] made this test depend on alphabetical order
    // and on whatever other test files had left in the database.
    const student = usersRes.body.users.find(
      (u: { email: string }) => u.email === 'cadet.op@minsu.edu.ph',
    );
    expect(student).toBeDefined();

    const officesRes = await request(app)
      .get('/api/offices')
      .set('Authorization', `Bearer ${token}`);
    const s3Office = officesRes.body.offices.find((o: { officeCode: string }) => o.officeCode === 'S3');

    const conflictRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        userId: student.id,
        officeId: s3Office.id,
        startDate: '2026-09-01',
      });
    expect(conflictRes.status).toBe(409);
  });
});
