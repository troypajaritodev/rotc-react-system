import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';
import { computeHours, summarizeDutyHours } from '../attendance/dutyHours.js';

export const clearanceRouter = Router();

// Public QR verification endpoint for printed MinSU-DMST clearance certificates
clearanceRouter.get('/verify/:hash', async (req, res) => {
  const hash = String(req.params.hash ?? '').trim();
  if (!hash) {
    res.status(400).json({ error: 'Verification hash is required' });
    return;
  }

  const record = await prisma.officeClearance.findUnique({
    where: { verificationHash: hash },
    include: {
      studentOp: {
        select: {
          fullName: true,
          cadetRank: true,
          studentId: true,
          serialNumber: true,
          courseYearSection: true,
          campus: { select: { campusCode: true, campusName: true } },
        },
      },
      period: {
        select: { academicYear: true, semester: true, periodName: true },
      },
      approver: {
        select: { fullName: true, cadetRank: true, designatedPosition: true },
      },
    },
  });

  if (!record) {
    res.status(404).json({ valid: false, error: 'Clearance certificate not found' });
    return;
  }

  res.json({
    valid: true,
    clearance: {
      clearanceStatus: record.clearanceStatus,
      verifiedHours: record.verifiedHours,
      requiredHours: record.requiredHours,
      issuedAt: record.issuedAt,
      verificationHash: record.verificationHash,
      student: record.studentOp,
      period: record.period,
      approvedBy: record.approver,
    },
  });
});

clearanceRouter.use(authenticate);

async function computeStudentReadiness(studentOpId: number, periodId: number, requiredHours: number) {
  const [dutyLogs, verifiedTasksCount, evalCount, existingClearance] = await Promise.all([
    prisma.dutyLog.findMany({
      where: { userId: studentOpId },
      select: { timeIn: true, timeOut: true, approvalStatus: true },
    }),
    prisma.dutyTask.count({
      where: {
        dutyLog: { userId: studentOpId },
        completionStatus: 'VERIFIED',
      },
    }),
    prisma.opEvaluation.count({
      where: {
        studentOpId,
        periodId,
        evaluationStatus: { in: ['LOCKED', 'RELEASED'] },
      },
    }),
    prisma.officeClearance.findUnique({
      where: { studentOpId_periodId: { studentOpId, periodId } },
      include: {
        approver: { select: { id: true, fullName: true, cadetRank: true } },
      },
    }),
  ]);

  const hours = summarizeDutyHours(dutyLogs, requiredHours);
  const evaluationCompleted = evalCount > 0;
  const eligibleToClear = hours.verifiedHours >= requiredHours && evaluationCompleted;

  return {
    verifiedHours: hours.verifiedHours,
    provisionalHours: hours.provisionalHours,
    requiredHours,
    remainingHours: hours.remainingHours,
    verifiedTasksCount,
    evaluationCompleted,
    eligibleToClear,
    recommendedStatus: eligibleToClear ? 'CLEARED' : 'PENDING_HOURS',
    issuedClearance: existingClearance,
  };
}

clearanceRouter.get('/status', async (req, res) => {
  const periodIdParam = req.query.periodId ? Number(req.query.periodId) : undefined;
  const period = periodIdParam
    ? await prisma.academicPeriod.findUnique({ where: { id: periodIdParam } })
    : await prisma.academicPeriod.findFirst({
        where: { periodStatus: 'ACTIVE' },
        orderBy: { id: 'desc' },
      });

  if (!period) {
    res.status(404).json({ error: 'No academic period found' });
    return;
  }

  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR'].includes(r));

  const students = await prisma.user.findMany({
    where: {
      userRoles: { some: { role: { roleName: 'STUDENT_OP' } } },
      ...(isStudentOnly ? { id: req.user!.id } : {}),
    },
    select: {
      id: true,
      fullName: true,
      cadetRank: true,
      studentId: true,
      serialNumber: true,
      courseYearSection: true,
      designatedPosition: true,
      campus: { select: { campusCode: true, campusName: true } },
      officeAssignments: {
        where: { assignmentStatus: 'ACTIVE' },
        include: { office: true },
        take: 1,
      },
    },
    orderBy: { fullName: 'asc' },
  });

  const studentIds = students.map((s) => s.id);
  const [allLogs, verifiedTasks, evalGroups, existingClearances] = await Promise.all([
    prisma.dutyLog.findMany({
      where: { userId: { in: studentIds } },
      select: { userId: true, timeIn: true, timeOut: true, approvalStatus: true },
    }),
    prisma.dutyTask.findMany({
      where: {
        completionStatus: 'VERIFIED',
        dutyLog: { userId: { in: studentIds } },
      },
      select: { dutyLog: { select: { userId: true } } },
    }),
    prisma.opEvaluation.groupBy({
      by: ['studentOpId'],
      where: {
        studentOpId: { in: studentIds },
        periodId: period.id,
        evaluationStatus: { in: ['LOCKED', 'RELEASED'] },
      },
      _count: { _all: true },
    }),
    prisma.officeClearance.findMany({
      where: { studentOpId: { in: studentIds }, periodId: period.id },
      include: { approver: { select: { id: true, fullName: true, cadetRank: true } } },
    }),
  ]);

  const logsByStudent = new Map<number, typeof allLogs>();
  for (const l of allLogs) {
    const list = logsByStudent.get(l.userId) ?? [];
    list.push(l);
    logsByStudent.set(l.userId, list);
  }
  const tasksByStudent = new Map<number, number>();
  for (const t of verifiedTasks) {
    tasksByStudent.set(t.dutyLog.userId, (tasksByStudent.get(t.dutyLog.userId) ?? 0) + 1);
  }
  const evalByStudent = new Map<number, number>(
    evalGroups.map((g) => [g.studentOpId, g._count._all])
  );
  const clearanceByStudent = new Map(
    existingClearances.map((c) => [c.studentOpId, c])
  );

  const rows = students.map((s) => {
    const hours = summarizeDutyHours(logsByStudent.get(s.id) ?? [], period.requiredHours);
    const verifiedTasksCount = tasksByStudent.get(s.id) ?? 0;
    const evaluationCompleted = (evalByStudent.get(s.id) ?? 0) > 0;
    const eligibleToClear = hours.verifiedHours >= period.requiredHours && evaluationCompleted;

    return {
      student: {
        id: s.id,
        fullName: s.fullName,
        cadetRank: s.cadetRank,
        studentId: s.studentId,
        serialNumber: s.serialNumber,
        courseYearSection: s.courseYearSection,
        designatedPosition: s.designatedPosition,
        campus: s.campus,
        office: s.officeAssignments[0]?.office ?? null,
      },
      verifiedHours: hours.verifiedHours,
      provisionalHours: hours.provisionalHours,
      requiredHours: period.requiredHours,
      remainingHours: hours.remainingHours,
      verifiedTasksCount,
      evaluationCompleted,
      eligibleToClear,
      recommendedStatus: eligibleToClear ? 'CLEARED' : 'PENDING_HOURS',
      issuedClearance: clearanceByStudent.get(s.id) ?? null,
    };
  });

  res.json({ period, clearances: rows });
});

const issueSchema = z.object({
  studentOpId: z.number().int().positive(),
  periodId: z.number().int().positive(),
  clearanceStatus: z.enum(['CLEARED', 'PENDING_HOURS', 'FOR_REMEDIAL']).default('CLEARED'),
});

clearanceRouter.post(
  '/issue',
  requireAnyRole('COMMANDANT', 'ADMIN_S1', 'INSTRUCTOR'),
  async (req, res) => {
    const parsed = issueSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid clearance payload', details: parsed.error.flatten() });
      return;
    }

    const { studentOpId, periodId, clearanceStatus } = parsed.data;
    const period = await prisma.academicPeriod.findUnique({ where: { id: periodId } });
    if (!period) {
      res.status(404).json({ error: 'Academic period not found' });
      return;
    }

    const readiness = await computeStudentReadiness(studentOpId, periodId, period.requiredHours);
    if (clearanceStatus === 'CLEARED' && !readiness.eligibleToClear) {
      res.status(400).json({
        error: `Cannot mark as CLEARED: verified hours (${readiness.verifiedHours}/${period.requiredHours}) or confidential evaluation is incomplete.`,
      });
      return;
    }

    const verificationHash = crypto
      .createHash('sha256')
      .update(`${studentOpId}:${periodId}:${readiness.verifiedHours}:${Date.now()}:${crypto.randomBytes(8).toString('hex')}`)
      .digest('hex')
      .slice(0, 24)
      .toUpperCase();

    const clearance = await prisma.officeClearance.upsert({
      where: { studentOpId_periodId: { studentOpId, periodId } },
      update: {
        verifiedHours: readiness.verifiedHours,
        requiredHours: period.requiredHours,
        evaluationCompleted: readiness.evaluationCompleted,
        clearanceStatus,
        approvedBy: req.user!.id,
        verificationHash,
        issuedAt: new Date(),
      },
      create: {
        studentOpId,
        periodId,
        verifiedHours: readiness.verifiedHours,
        requiredHours: period.requiredHours,
        evaluationCompleted: readiness.evaluationCompleted,
        clearanceStatus,
        approvedBy: req.user!.id,
        verificationHash,
      },
      include: {
        studentOp: { select: { id: true, fullName: true, cadetRank: true, studentId: true } },
        period: true,
        approver: { select: { id: true, fullName: true, cadetRank: true } },
      },
    });

    await prisma.notification.create({
      data: {
        userId: studentOpId,
        type: 'CLEARANCE_ISSUED',
        title: `Office Clearance: ${clearanceStatus}`,
        body: `Your ${period.academicYear} ${period.periodName} ROTC office clearance is now ${clearanceStatus} (Ref: ${verificationHash}).`,
        link: '/clearance',
        entityRef: `clearance:${clearance.id}`,
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: `ISSUE_CLEARANCE_${clearanceStatus}`,
      module: 'CLEARANCE',
      recordReference: `clearance:${clearance.id}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ clearance });
  }
);

clearanceRouter.get('/dtr/:studentOpId', async (req, res) => {
  const studentOpId = Number(req.params.studentOpId);
  if (!Number.isInteger(studentOpId)) {
    res.status(400).json({ error: 'Invalid studentOpId' });
    return;
  }

  const isPrivileged = req.user!.roles.some((r) =>
    ['COMMANDANT', 'ADMIN_S1', 'INSTRUCTOR', 'SUPERVISOR'].includes(r)
  );
  if (!isPrivileged && req.user!.id !== studentOpId) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const [student, period, logs] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentOpId },
      select: {
        id: true,
        fullName: true,
        cadetRank: true,
        studentId: true,
        serialNumber: true,
        courseYearSection: true,
        designatedPosition: true,
        campus: true,
        officeAssignments: {
          where: { assignmentStatus: 'ACTIVE' },
          include: { office: true, supervisor: { select: { fullName: true, cadetRank: true } } },
          take: 1,
        },
      },
    }),
    prisma.academicPeriod.findFirst({ where: { periodStatus: 'ACTIVE' }, orderBy: { id: 'desc' } }),
    prisma.dutyLog.findMany({
      where: { userId: studentOpId, approvalStatus: 'APPROVED' },
      include: {
        assignment: { include: { office: true } },
        dutyTasks: { select: { taskDescription: true, completionStatus: true } },
      },
      orderBy: [{ dutyDate: 'asc' }, { timeIn: 'asc' }],
    }),
  ]);

  if (!student) {
    res.status(404).json({ error: 'Student OP not found' });
    return;
  }

  const formattedLogs = logs.map((l) => ({
    id: l.id,
    dutyDate: l.dutyDate,
    timeIn: l.timeIn,
    timeOut: l.timeOut,
    attendanceMethod: l.attendanceMethod,
    officeCode: l.assignment.office.officeCode,
    hours: computeHours(l.timeIn, l.timeOut),
    tasks: l.dutyTasks,
  }));

  const totalVerifiedHours =
    Math.round(formattedLogs.reduce((sum, l) => sum + l.hours, 0) * 100) / 100;

  res.json({
    student,
    period,
    logs: formattedLogs,
    totalVerifiedHours,
  });
});
