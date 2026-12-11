import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

// A second evaluator is required to prove independent submissions are averaged.
// It is created through the real admin -> instructor hierarchy rather than seeded,
// so the test also covers that path.
const SECONDARY_INSTRUCTOR_EMAIL = 'instructor.secondary@minsu.edu.ph';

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
  it('blocks STUDENT_OP from confidential evaluation endpoints', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const stuRes = await request(app)
      .get('/api/evaluations')
      .set('Authorization', `Bearer ${student.token}`);
    expect(stuRes.status).toBe(403);

    // Student OPs cannot author evaluations either
    const stuSubmit = await request(app)
      .post('/api/evaluations/submit')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ studentOpId: student.user.id, periodId: 1, ratings: [{ criteriaId: 1, rating: 5 }] });
    expect(stuSubmit.status).toBe(403);

    // The evaluator role still has access
    const instRes = await request(app)
      .get('/api/evaluations')
      .set('Authorization', `Bearer ${instructor.token}`);
    expect(instRes.status).toBe(200);
  });

  it('supports independent evaluators, locks submissions, and strips evaluator identity on release', async () => {
    const admin = await loginAs('s1.admin@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');
    const student = await loginAs('cadet.op@minsu.edu.ph');

    // Admin provisions the second independent evaluator (hierarchy: admin -> instructor)
    const existingSecondary = await prisma.user.findUnique({
      where: { email: SECONDARY_INSTRUCTOR_EMAIL },
    });
    if (!existingSecondary) {
      const campus = await prisma.campus.findFirst({ where: { campusCode: 'MAIN' } });
      expect(campus).not.toBeNull();
      const created = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          campusId: campus!.id,
          email: SECONDARY_INSTRUCTOR_EMAIL,
          password: 'Password123!',
          fullName: 'TSg Elena Bautista, PA',
          cadetRank: 'TSg',
          designatedPosition: 'Assistant Tactical Instructor',
          roleName: 'INSTRUCTOR',
        });
      expect(created.status).toBe(201);
      expect(created.body.user.roles).toEqual(['INSTRUCTOR']);
    }
    const secondInstructor = await loginAs(SECONDARY_INSTRUCTOR_EMAIL);

    const [critRes, periodRes] = await Promise.all([
      request(app).get('/api/evaluations/criteria').set('Authorization', `Bearer ${instructor.token}`),
      request(app).get('/api/periods').set('Authorization', `Bearer ${instructor.token}`),
    ]);
    const criteria = critRes.body.criteria as { id: number }[];
    const periodId = periodRes.body.periods[0].id as number;

    // First instructor submits 5/5 (100%)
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

    // Second independent evaluator submits 4/5 (80%)
    const secondSubmit = await request(app)
      .post('/api/evaluations/submit')
      .set('Authorization', `Bearer ${secondInstructor.token}`)
      .send({
        studentOpId: student.user.id,
        periodId,
        confidentialRemarks: 'Consistent attendance',
        ratings: criteria.map((c) => ({ criteriaId: c.id, rating: 4 })),
      });
    expect(secondSubmit.status).toBe(201);
    expect(secondSubmit.body.evaluation.totalScore).toBe(80);

    // Instructors cannot release results — that authority sits with the single Admin
    const instRelease = await request(app)
      .post('/api/evaluations/release')
      .set('Authorization', `Bearer ${instructor.token}`)
      .send({ studentOpId: student.user.id, periodId });
    expect(instRelease.status).toBe(403);

    // Admin sees every submission and releases results
    const adminList = await request(app)
      .get('/api/evaluations')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.evaluations.length).toBe(2);

    const releaseRes = await request(app)
      .post('/api/evaluations/release')
      .set('Authorization', `Bearer ${admin.token}`)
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

  it('lets Student OP view their assigned Instructor and request an evaluation', async () => {
    const student = await loginAs('cadet.op@minsu.edu.ph');
    const instructor = await loginAs('instructor@minsu.edu.ph');

    const supRes = await request(app)
      .get('/api/evaluations/my-supervisor')
      .set('Authorization', `Bearer ${student.token}`);
    expect(supRes.status).toBe(200);
    expect(supRes.body.assignedInstructor?.id).toBe(instructor.user.id);
    expect(supRes.body.periods.length).toBeGreaterThanOrEqual(2);

    const reqRes = await request(app)
      .post('/api/evaluations/request')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ periodId: supRes.body.periods[0].id });
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.instructorId).toBe(instructor.user.id);
  });
});
