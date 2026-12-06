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
  await prisma.opEvaluation.deleteMany({});
});

describe('Phase 4 — Confidential Evaluation & RA 10173 Privacy', () => {
  it('blocks SYSTEM_ADMIN and STUDENT_OP from confidential evaluation endpoints', async () => {
    const sysadmin = await loginAs('sysadmin@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const sysRes = await request(app)
      .get('/api/evaluations')
      .set('Authorization', `Bearer ${sysadmin.token}`);
    expect(sysRes.status).toBe(403);

    const stuRes = await request(app)
      .get('/api/evaluations')
      .set('Authorization', `Bearer ${student.token}`);
    expect(stuRes.status).toBe(403);
  });

  it('supports independent evaluators, locks submissions, and strips evaluator identity on release', async () => {
    const instructor = await loginAs('instructor@minsu.edu.ph');
    const supervisor = await loginAs('supervisor.s1@minsu.edu.ph');
    const commandant = await loginAs('commandant@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    const [critRes, periodRes] = await Promise.all([
      request(app).get('/api/evaluations/criteria').set('Authorization', `Bearer ${instructor.token}`),
      request(app).get('/api/periods').set('Authorization', `Bearer ${instructor.token}`),
    ]);
    const criteria = critRes.body.criteria as { id: number }[];
    const periodId = periodRes.body.periods[0].id as number;

    // Instructor submits 5/5 (100%)
    const instSubmit = await request(app)
      .post('/api/evaluations/submit')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({
        studentOpId: student.user.id,
        periodId,
        confidentialRemarks: 'Exemplary discipline',
        ratings: criteria.map((c) => ({ criteriaId: c.id, rating: 5 })),
      });
    expect(instSubmit.status).toBe(201);
    expect(instSubmit.body.evaluation.totalScore).toBe(100);
    expect(instSubmit.body.evaluation.evaluationStatus).toBe('LOCKED');

    // Duplicate submission by same evaluator is blocked (locked)
    const dupSubmit = await request(app)
      .post('/api/evaluations/submit')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({
        studentOpId: student.user.id,
        periodId,
        ratings: criteria.map((c) => ({ criteriaId: c.id, rating: 4 })),
      });
    expect(dupSubmit.status).toBe(409);

    // Second independent evaluator (Supervisor) submits 4/5 (80%)
    const supSubmit = await request(app)
      .post('/api/evaluations/submit')
      .set('Authorization', `Bearer ${supervisor.token}`)
      .send({
        studentOpId: student.user.id,
        periodId,
        confidentialRemarks: 'Consistent attendance',
        ratings: criteria.map((c) => ({ criteriaId: c.id, rating: 4 })),
      });
    expect(supSubmit.status).toBe(201);
    expect(supSubmit.body.evaluation.totalScore).toBe(80);

    // Commandant releases results
    const releaseRes = await request(app)
      .post('/api/evaluations/release')
      .set('Authorization', `Bearer ${commandant.token}`)
      .send({ studentOpId: student.user.id, periodId });
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.releasedCount).toBe(2);

    // Student OP sees ONLY final numerical score (90) and statusLabel, no evaluator/remarks
    const myRes = await request(app)
      .get('/api/evaluations/my-results')
      .set('Authorization', `Bearer ${student.token}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.results.length).toBe(1);
    expect(myRes.body.results[0].finalScore).toBe(90);
    expect(myRes.body.results[0].statusLabel).toBe('Outstanding');
    expect(myRes.body.results[0].confidentialRemarks).toBeUndefined();
    expect(myRes.body.results[0].evaluatorId).toBeUndefined();
  });
});
