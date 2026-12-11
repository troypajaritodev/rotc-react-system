import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { notifyEvaluationRequested } from '../../lib/notify.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const evaluationsRouter = Router();

evaluationsRouter.use(authenticate);

function classifyScore(score: number): string {
  if (score >= 90) return 'Outstanding';
  if (score >= 80) return 'Very Satisfactory';
  if (score >= 70) return 'Satisfactory';
  return 'Needs Improvement';
}

evaluationsRouter.get(
  '/criteria',
  requireAnyRole('INSTRUCTOR', 'ADMIN_S1'),
  async (_req, res) => {
    const criteria = await prisma.evaluationCriteria.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { id: 'asc' },
    });
    res.json({ criteria });
  }
);

const submitEvaluationSchema = z.object({
  studentOpId: z.number().int().positive(),
  periodId: z.number().int().positive(),
  confidentialRemarks: z.string().max(2000).optional(),
  ratings: z
    .array(
      z.object({
        criteriaId: z.number().int().positive(),
        rating: z.number().int().min(1).max(5),
      })
    )
    .min(1),
});

evaluationsRouter.post(
  '/submit',
  requireAnyRole('INSTRUCTOR'),
  async (req, res) => {
    const parsed = submitEvaluationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid evaluation payload', details: parsed.error.flatten() });
      return;
    }

    const { studentOpId, periodId, confidentialRemarks, ratings } = parsed.data;
    const evaluatorId = req.user!.id;

    const existing = await prisma.opEvaluation.findUnique({
      where: {
        studentOpId_periodId_evaluatorId: { studentOpId, periodId, evaluatorId },
      },
    });
    if (existing) {
      res.status(409).json({
        error: 'Evaluation already submitted and locked for this Student OP and period.',
      });
      return;
    }

    const criteriaList = await prisma.evaluationCriteria.findMany({
      where: { status: 'ACTIVE' },
    });
    const criteriaMap = new Map(criteriaList.map((c) => [c.id, c]));

    if (ratings.length !== criteriaList.length) {
      res.status(400).json({ error: 'All active evaluation criteria must be rated.' });
      return;
    }

    let totalScore = 0;
    const scoreRows: { criteriaId: number; rating: number; weightedScore: number }[] = [];

    for (const item of ratings) {
      const crit = criteriaMap.get(item.criteriaId);
      if (!crit) {
        res.status(400).json({ error: `Invalid criteriaId: ${item.criteriaId}` });
        return;
      }
      const weightedScore =
        Math.round(((item.rating / crit.ratingScale) * crit.weightPercentage) * 100) / 100;
      totalScore += weightedScore;
      scoreRows.push({
        criteriaId: crit.id,
        rating: item.rating,
        weightedScore,
      });
    }

    totalScore = Math.round(totalScore * 100) / 100;

    const evaluation = await prisma.opEvaluation.create({
      data: {
        studentOpId,
        periodId,
        evaluatorId,
        totalScore,
        confidentialRemarks: confidentialRemarks ?? null,
        evaluationStatus: 'LOCKED',
        scores: {
          create: scoreRows,
        },
      },
      include: {
        scores: { include: { criteria: true } },
        studentOp: { select: { id: true, fullName: true, cadetRank: true } },
        period: true,
      },
    });

    await recordAuditLog({
      userId: evaluatorId,
      action: 'SUBMIT_CONFIDENTIAL_EVALUATION',
      module: 'EVALUATIONS',
      recordReference: `evaluation:${evaluation.id}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ evaluation });
  }
);

evaluationsRouter.get(
  '/',
  requireAnyRole('INSTRUCTOR', 'ADMIN_S1'),
  async (req, res) => {
    // Admin oversees evaluation and controls release, so it sees every
    // submission; instructors only see the evaluations they authored.
    const isAdmin = req.user!.roles.includes('ADMIN_S1');

    const evaluations = await prisma.opEvaluation.findMany({
      where: isAdmin ? undefined : { evaluatorId: req.user!.id },
      include: {
        studentOp: { select: { id: true, fullName: true, cadetRank: true, studentId: true } },
        evaluator: { select: { id: true, fullName: true, cadetRank: true } },
        period: true,
        scores: { include: { criteria: true } },
      },
      orderBy: { submittedAt: 'desc' },
    });

    res.json({ evaluations });
  }
);

const releaseSchema = z.object({
  studentOpId: z.number().int().positive(),
  periodId: z.number().int().positive(),
});

evaluationsRouter.post('/release', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = releaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid release payload' });
    return;
  }

  const { studentOpId, periodId } = parsed.data;
  const lockedEvaluations = await prisma.opEvaluation.findMany({
    where: { studentOpId, periodId, evaluationStatus: 'LOCKED' },
  });

  if (lockedEvaluations.length === 0) {
    res.status(404).json({ error: 'No locked evaluations found to release for this Student OP and period.' });
    return;
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    for (const ev of lockedEvaluations) {
      await tx.opEvaluation.update({
        where: { id: ev.id },
        data: { evaluationStatus: 'RELEASED', releasedAt: now },
      });
      await tx.evaluationRelease.create({
        data: {
          evaluationId: ev.id,
          releasedBy: req.user!.id,
          releaseStatus: 'RELEASED',
          releasedAt: now,
        },
      });
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'RELEASE_EVALUATIONS',
    module: 'EVALUATIONS',
    recordReference: `student:${studentOpId}:period:${periodId}`,
    ipAddress: req.ip,
  });

  res.json({ releasedCount: lockedEvaluations.length, releasedAt: now });
});

// Student OP endpoint: returns ONLY released final numerical score & status (evaluator identity & remarks stripped)
evaluationsRouter.get('/my-results', requireAnyRole('STUDENT_OP'), async (req, res) => {
  const released = await prisma.opEvaluation.findMany({
    where: {
      studentOpId: req.user!.id,
      evaluationStatus: 'RELEASED',
    },
    select: {
      periodId: true,
      totalScore: true,
      releasedAt: true,
      period: {
        select: {
          id: true,
          academicYear: true,
          semester: true,
          periodName: true,
        },
      },
    },
  });

  const byPeriod = new Map<
    number,
    {
      period: { id: number; academicYear: string; semester: string; periodName: string };
      scores: number[];
      releasedAt: Date | null;
    }
  >();

  for (const row of released) {
    const entry = byPeriod.get(row.periodId) ?? {
      period: row.period,
      scores: [],
      releasedAt: row.releasedAt,
    };
    entry.scores.push(row.totalScore);
    byPeriod.set(row.periodId, entry);
  }

  const results = Array.from(byPeriod.values()).map((entry) => {
    const avg =
      Math.round((entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length) * 100) / 100;
    return {
      period: entry.period,
      finalScore: avg,
      statusLabel: classifyScore(avg),
      releasedAt: entry.releasedAt,
    };
  });

  res.json({ results });
});

// Student OP: view assigned Instructor and active periods
evaluationsRouter.get('/my-supervisor', requireAnyRole('STUDENT_OP'), async (req, res) => {
  const [student, assignment, periods] = await Promise.all([
    prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        supervisor: {
          select: { id: true, fullName: true, cadetRank: true, designatedPosition: true },
        },
      },
    }),
    prisma.officeAssignment.findFirst({
      where: { userId: req.user!.id, assignmentStatus: 'ACTIVE' },
      include: {
        office: { select: { officeCode: true, officeName: true } },
        supervisor: {
          select: { id: true, fullName: true, cadetRank: true, designatedPosition: true },
        },
      },
    }),
    prisma.academicPeriod.findMany({
      where: { periodStatus: 'ACTIVE' },
      orderBy: { startDate: 'asc' },
    }),
  ]);

  const assignedInstructor = student?.supervisor ?? assignment?.supervisor ?? null;
  res.json({
    assignedInstructor,
    office: assignment?.office ?? null,
    periods,
  });
});

// Student OP: request evaluation ("Pa-Rate") from their assigned Instructor
const requestEvalSchema = z.object({
  periodId: z.number().int().positive(),
});

evaluationsRouter.post('/request', requireAnyRole('STUDENT_OP'), async (req, res) => {
  const parsed = requestEvalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid evaluation request payload' });
    return;
  }

  const period = await prisma.academicPeriod.findUnique({ where: { id: parsed.data.periodId } });
  if (!period) {
    res.status(404).json({ error: 'Academic period not found' });
    return;
  }

  const notifiedInstructors = await notifyEvaluationRequested({
    studentId: req.user!.id,
    studentName: req.user!.fullName,
    periodId: period.id,
    periodLabel: `${period.academicYear} · ${period.periodName}`,
  });

  if (notifiedInstructors.length === 0) {
    res.status(400).json({
      error: 'You do not have an assigned Instructor yet. Contact your ROTC Admin.',
    });
    return;
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: 'REQUEST_EVALUATION',
    module: 'EVALUATIONS',
    recordReference: `period:${period.id}:instructor:${notifiedInstructors[0]}`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    message: `Evaluation request sent to your assigned Instructor for ${period.periodName}.`,
    instructorId: notifiedInstructors[0],
  });
});
