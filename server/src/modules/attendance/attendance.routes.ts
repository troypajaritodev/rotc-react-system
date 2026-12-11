import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';
import {
  notifyCorrectionRequested,
  notifyCorrectionResolved,
  notifyDutyDecision,
  notifyDutyRecorded,
} from '../../lib/notify.js';
import { computeHours, hasOverlappingDutyLog, summarizeDutyHours } from './dutyHours.js';

export const attendanceRouter = Router();

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function normalizeDutyDate(dateStrOrDate: string | Date): Date {
  const d = typeof dateStrOrDate === 'string' ? new Date(dateStrOrDate) : new Date(dateStrOrDate);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

// Public 1-step OP Check-In / Check-Out via Instructor's shared link
const linkCheckInSchema = z.object({
  sessionToken: z.string().min(8),
  identifier: z.string().min(2), // email or studentId
  password: z.string().min(1),
});

attendanceRouter.post('/link-checkin', async (req, res) => {
  const parsed = linkCheckInSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid OP check-in payload' });
    return;
  }

  const tokenHash = hashSessionToken(parsed.data.sessionToken.trim());
  const session = await prisma.attendanceSession.findUnique({
    where: { sessionTokenHash: tokenHash },
    include: { office: true },
  });

  if (!session) {
    /*
     * The token is not in the table at all. This is the normal case for a link
     * that was copied from an older session, or a database reset — saying only
     * "expired" makes people re-enter a correct password over and over. Tell
     * them the link itself is stale and that a fresh one is needed.
     */
    res.status(400).json({
      error:
        'This check-in link is no longer recognised. It was probably replaced by a newer session. ' +
        'Ask your Instructor for the current link.',
    });
    return;
  }

  if (session.sessionStatus !== 'ACTIVE') {
    res.status(400).json({
      error: `This check-in session is ${session.sessionStatus.toLowerCase()}. Ask your Instructor to open a new one.`,
    });
    return;
  }

  if (session.sessionExpiry <= new Date()) {
    res.status(400).json({
      error: `This check-in link expired at ${session.sessionExpiry.toLocaleTimeString()}. Ask your Instructor to open a new session.`,
    });
    return;
  }

  const identifier = parsed.data.identifier.trim();
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier.toLowerCase() }, { studentId: identifier }],
    },
    include: { userRoles: { include: { role: true } } },
  });

  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    res.status(401).json({ error: 'Invalid Student ID / Email or password' });
    return;
  }

  if (user.accountStatus !== 'ACTIVE') {
    res.status(403).json({ error: 'Account is deactivated' });
    return;
  }

  if (!user.userRoles.some((ur) => ur.role.roleName === 'STUDENT_OP')) {
    res.status(403).json({ error: 'Only Student OP accounts can use the OP check-in link' });
    return;
  }

  const assignment = await prisma.officeAssignment.findFirst({
    where: {
      userId: user.id,
      officeId: session.officeId,
      assignmentStatus: 'ACTIVE',
    },
  });

  if (!assignment) {
    /*
     * The bare name of the office ("No active office assignment found in CMD.")
     * read like a system fault. In practice it almost always means the person
     * scanned a session belonging to a DIFFERENT office than the one they are
     * posted to — so say who they are actually assigned to and who can fix it.
     */
    const elsewhere = await prisma.officeAssignment.findMany({
      where: { userId: user.id, assignmentStatus: 'ACTIVE' },
      select: { office: { select: { officeCode: true } } },
    });

    const assignedTo = elsewhere.map((a) => a.office.officeCode).join(', ');
    const detail = assignedTo
      ? `You are assigned to ${assignedTo}. Ask your Instructor for the link for your own office.`
      : `You have no office assignment yet. Ask the ROTC Admin to assign you to ${session.office.officeCode} before recording duty.`;

    res.status(403).json({
      error: `This link belongs to ${session.office.officeCode}, but you are not assigned there. ${detail}`,
      officeCode: session.office.officeCode,
      assignedOffices: elsewhere.map((a) => a.office.officeCode),
    });
    return;
  }

  const now = new Date();
  const dutyDate = normalizeDutyDate(now);

  const openLog = await prisma.dutyLog.findFirst({
    where: {
      userId: user.id,
      sessionId: session.id,
      dutyDate,
      timeOut: null,
      approvalStatus: { not: 'REJECTED' },
    },
  });

  if (openLog) {
    if (now <= openLog.timeIn) {
      res.status(400).json({ error: 'Time-out must be after time-in' });
      return;
    }
    const updated = await prisma.dutyLog.update({
      where: { id: openLog.id },
      data: { timeOut: now },
    });
    await recordAuditLog({
      userId: user.id,
      action: 'OP_LINK_TIME_OUT',
      module: 'ATTENDANCE',
      recordReference: `duty_log:${updated.id}`,
      ipAddress: req.ip,
    });
    await notifyDutyRecorded({
      studentId: user.id,
      studentName: user.fullName,
      officeCode: session.office.officeCode,
      dutyLogId: updated.id,
      action: 'TIME_OUT',
      at: now,
      hours: computeHours(updated.timeIn, updated.timeOut),
    });
    res.json({
      action: 'TIME_OUT',
      studentName: user.fullName,
      officeCode: session.office.officeCode,
      dutyLog: updated,
      hours: computeHours(updated.timeIn, updated.timeOut),
    });
    return;
  }

  if (await hasOverlappingDutyLog({ userId: user.id, dutyDate, timeIn: now, timeOut: null })) {
    res.status(409).json({ error: 'Duplicate or overlapping attendance entry for this time.' });
    return;
  }

  const dutyLog = await prisma.dutyLog.create({
    data: {
      userId: user.id,
      assignmentId: assignment.id,
      sessionId: session.id,
      dutyDate,
      timeIn: now,
      attendanceMethod: 'OP_LINK',
      approvalStatus: 'PENDING',
    },
  });

  await recordAuditLog({
    userId: user.id,
    action: 'OP_LINK_TIME_IN',
    module: 'ATTENDANCE',
    recordReference: `duty_log:${dutyLog.id}`,
    ipAddress: req.ip,
  });

  await notifyDutyRecorded({
    studentId: user.id,
    studentName: user.fullName,
    officeCode: session.office.officeCode,
    dutyLogId: dutyLog.id,
    action: 'TIME_IN',
    at: now,
  });

  res.status(201).json({
    action: 'TIME_IN',
    studentName: user.fullName,
    officeCode: session.office.officeCode,
    dutyLog,
  });
});

attendanceRouter.use(authenticate);

// 1. QR Attendance Sessions
const createSessionSchema = z.object({
  officeId: z.number().int().positive(),
  durationMinutes: z.number().int().min(5).max(480).default(30),
});

attendanceRouter.post(
  '/sessions',
  requireAnyRole('ADMIN_S1', 'INSTRUCTOR'),
  async (req, res) => {
    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid QR session payload', details: parsed.error.flatten() });
      return;
    }

    const rawToken = `ROTC-${parsed.data.officeId}-${crypto.randomBytes(12).toString('hex')}`;
    const sessionTokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const sessionExpiry = new Date(now.getTime() + parsed.data.durationMinutes * 60 * 1000);

    const session = await prisma.attendanceSession.create({
      data: {
        officeId: parsed.data.officeId,
        createdBy: req.user!.id,
        sessionTokenHash,
        sessionStart: now,
        sessionExpiry,
        sessionStatus: 'ACTIVE',
      },
      include: { office: true },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'CREATE_QR_SESSION',
      module: 'ATTENDANCE',
      recordReference: `session:${session.id}`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      session: {
        id: session.id,
        office: session.office,
        sessionStart: session.sessionStart,
        sessionExpiry: session.sessionExpiry,
        sessionStatus: session.sessionStatus,
        qrToken: rawToken,
      },
    });
  }
);

attendanceRouter.get(
  '/sessions',
  requireAnyRole('ADMIN_S1', 'INSTRUCTOR'),
  async (_req, res) => {
    const now = new Date();
    const sessions = await prisma.attendanceSession.findMany({
      where: { sessionStatus: 'ACTIVE', sessionExpiry: { gt: now } },
      include: {
        office: true,
        creator: { select: { id: true, fullName: true, cadetRank: true } },
      },
      orderBy: { id: 'desc' },
      take: 20,
    });
    res.json({ sessions });
  }
);

// 2. QR Scan Check-In / Check-Out
const qrScanSchema = z.object({
  qrToken: z.string().min(8),
});

attendanceRouter.post('/qr-scan', requireAnyRole('STUDENT_OP'), async (req, res) => {
  const parsed = qrScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid QR token payload' });
    return;
  }

  const tokenHash = hashSessionToken(parsed.data.qrToken.trim());
  const session = await prisma.attendanceSession.findUnique({
    where: { sessionTokenHash: tokenHash },
    include: { office: true },
  });

  if (!session || session.sessionStatus !== 'ACTIVE' || session.sessionExpiry <= new Date()) {
    res.status(400).json({ error: 'QR session is invalid or expired' });
    return;
  }

  const assignment = await prisma.officeAssignment.findFirst({
    where: {
      userId: req.user!.id,
      officeId: session.officeId,
      assignmentStatus: 'ACTIVE',
    },
  });

  if (!assignment) {
    res.status(403).json({
      error: `You do not have an active office assignment in ${session.office.officeCode}.`,
    });
    return;
  }

  const now = new Date();
  const dutyDate = normalizeDutyDate(now);

  // If an open QR log exists for this session today, treat this scan as time-out
  const openLog = await prisma.dutyLog.findFirst({
    where: {
      userId: req.user!.id,
      sessionId: session.id,
      dutyDate,
      timeOut: null,
      approvalStatus: { not: 'REJECTED' },
    },
  });

  if (openLog) {
    if (now <= openLog.timeIn) {
      res.status(400).json({ error: 'Time-out must be after time-in' });
      return;
    }
    const updated = await prisma.dutyLog.update({
      where: { id: openLog.id },
      data: { timeOut: now },
    });
    await notifyDutyRecorded({
      studentId: req.user!.id,
      studentName: req.user!.fullName,
      officeCode: session.office.officeCode,
      dutyLogId: updated.id,
      action: 'TIME_OUT',
      at: now,
      hours: computeHours(updated.timeIn, updated.timeOut),
    });
    res.json({ action: 'TIME_OUT', dutyLog: updated, hours: computeHours(updated.timeIn, updated.timeOut) });
    return;
  }

  const overlaps = await hasOverlappingDutyLog({
    userId: req.user!.id,
    dutyDate,
    timeIn: now,
    timeOut: null,
  });
  if (overlaps) {
    res.status(409).json({ error: 'Duplicate or overlapping attendance entry for this time.' });
    return;
  }

  const dutyLog = await prisma.dutyLog.create({
    data: {
      userId: req.user!.id,
      assignmentId: assignment.id,
      sessionId: session.id,
      dutyDate,
      timeIn: now,
      attendanceMethod: 'QR',
      approvalStatus: 'PENDING',
    },
  });

  await notifyDutyRecorded({
    studentId: req.user!.id,
    studentName: req.user!.fullName,
    officeCode: session.office.officeCode,
    dutyLogId: dutyLog.id,
    action: 'TIME_IN',
    at: now,
  });

  res.status(201).json({ action: 'TIME_IN', dutyLog });
});

// 3. Manual Attendance & Offline Sync
/*
 * `timeOut` accepts null (duty still open) or a full ISO timestamp. An empty
 * string is the signature of a browser form with no end time picked — treat it
 * as "still on duty" rather than a validation failure, so the cadet does not
 * have to guess why a blank optional field was rejected.
 */
const manualAttendanceSchema = z.object({
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeIn: z.string().datetime(),
  timeOut: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.string().datetime().nullable().optional(),
  ),
  reason: z.string().trim().min(3),
});

attendanceRouter.post('/manual', requireAnyRole('STUDENT_OP', 'ADMIN_S1'), async (req, res) => {
  const parsed = manualAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    res.status(400).json({ error: 'Invalid manual attendance payload', details: { fieldErrors } });
    return;
  }

  const assignment = await prisma.officeAssignment.findFirst({
    where: { userId: req.user!.id, assignmentStatus: 'ACTIVE' },
  });
  if (!assignment) {
    res.status(403).json({ error: 'No active office assignment found' });
    return;
  }

  const timeIn = new Date(parsed.data.timeIn);
  const timeOut = parsed.data.timeOut ? new Date(parsed.data.timeOut) : null;
  if (timeOut && timeOut <= timeIn) {
    res.status(400).json({ error: 'Time-out must be after time-in' });
    return;
  }

  const dutyDate = normalizeDutyDate(`${parsed.data.dutyDate}T00:00:00Z`);
  if (await hasOverlappingDutyLog({ userId: req.user!.id, dutyDate, timeIn, timeOut })) {
    res.status(409).json({ error: 'Overlapping duty log detected. Duplicate hour credits prevented.' });
    return;
  }

  const dutyLog = await prisma.dutyLog.create({
    data: {
      userId: req.user!.id,
      assignmentId: assignment.id,
      dutyDate,
      timeIn,
      timeOut,
      attendanceMethod: 'MANUAL',
      approvalStatus: 'PENDING',
      manualReason: parsed.data.reason,
    },
    include: { assignment: { include: { office: true } } },
  });

  await notifyDutyRecorded({
    studentId: req.user!.id,
    studentName: req.user!.fullName,
    officeCode: dutyLog.assignment.office.officeCode,
    dutyLogId: dutyLog.id,
    action: timeOut ? 'TIME_OUT' : 'TIME_IN',
    at: timeOut ?? timeIn,
    hours: timeOut ? computeHours(timeIn, timeOut) : null,
  });

  const { assignment: _assignment, ...log } = dutyLog;
  res.status(201).json({ dutyLog: log });
});

const offlineSyncSchema = z.object({
  entries: z.array(manualAttendanceSchema).min(1).max(50),
});

attendanceRouter.post('/offline-sync', requireAnyRole('STUDENT_OP'), async (req, res) => {
  const parsed = offlineSyncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid offline sync payload' });
    return;
  }

  const assignment = await prisma.officeAssignment.findFirst({
    where: { userId: req.user!.id, assignmentStatus: 'ACTIVE' },
  });
  if (!assignment) {
    res.status(403).json({ error: 'No active office assignment found' });
    return;
  }

  const synced = [];
  const skipped = [];

  for (const entry of parsed.data.entries) {
    const timeIn = new Date(entry.timeIn);
    const timeOut = entry.timeOut ? new Date(entry.timeOut) : null;
    const dutyDate = normalizeDutyDate(`${entry.dutyDate}T00:00:00Z`);

    if (timeOut && timeOut <= timeIn) {
      skipped.push({ entry, reason: 'Invalid time range' });
      continue;
    }

    if (await hasOverlappingDutyLog({ userId: req.user!.id, dutyDate, timeIn, timeOut })) {
      skipped.push({ entry, reason: 'Overlapping duty log' });
      continue;
    }

    const log = await prisma.dutyLog.create({
      data: {
        userId: req.user!.id,
        assignmentId: assignment.id,
        dutyDate,
        timeIn,
        timeOut,
        attendanceMethod: 'OFFLINE_SYNC',
        approvalStatus: 'PENDING',
        isLateSync: true,
        manualReason: entry.reason,
      },
    });
    synced.push(log);
  }

  /*
   * One notification per synced entry would bury the Instructor under a burst
   * after an offline stretch, which is exactly the moment they need the queue to
   * be readable. Summarise the batch into a single line instead.
   */
  if (synced.length > 0) {
    const office = await prisma.office.findUnique({
      where: { id: assignment.officeId },
      select: { officeCode: true },
    });
    await notifyDutyRecorded({
      studentId: req.user!.id,
      studentName: req.user!.fullName,
      officeCode: office?.officeCode ?? 'your office',
      dutyLogId: synced[0].id,
      action: 'TIME_OUT',
      at: synced[0].timeOut ?? synced[0].timeIn,
      hours: synced.reduce((sum, l) => sum + (computeHours(l.timeIn, l.timeOut) ?? 0), 0),
    });
  }

  res.status(201).json({ synced, skipped });
});

// 4. Attendance Logs & Duty-Hour Summary
attendanceRouter.get('/logs', async (req, res) => {
  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r));

  const logs = await prisma.dutyLog.findMany({
    where: isStudentOnly ? { userId: req.user!.id } : undefined,
    include: {
      user: { select: { id: true, fullName: true, cadetRank: true, studentId: true } },
      assignment: { include: { office: true } },
    },
    orderBy: [{ dutyDate: 'desc' }, { timeIn: 'desc' }],
    take: 100,
  });

  res.json({
    logs: logs.map((l) => ({
      ...l,
      computedHours: computeHours(l.timeIn, l.timeOut),
    })),
  });
});

attendanceRouter.get('/summary', async (req, res) => {
  const targetUserId =
    req.query.userId &&
    req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r))
      ? Number(req.query.userId)
      : req.user!.id;

  const [logs, activePeriods] = await Promise.all([
    prisma.dutyLog.findMany({
      where: { userId: targetUserId },
      select: { dutyDate: true, timeIn: true, timeOut: true, approvalStatus: true },
    }),
    prisma.academicPeriod.findMany({
      where: { periodStatus: 'ACTIVE' },
      orderBy: { startDate: 'asc' },
    }),
  ]);

  const midtermPeriod = activePeriods.find((p) => p.periodName.toLowerCase().includes('midterm'));
  const finalsPeriod = activePeriods.find((p) => p.periodName.toLowerCase().includes('final'));
  const totalRequired =
    midtermPeriod && finalsPeriod
      ? midtermPeriod.requiredHours + finalsPeriod.requiredHours
      : activePeriods[0]?.requiredHours ?? 72;

  const midtermLogs = midtermPeriod
    ? logs.filter((l) => l.dutyDate >= midtermPeriod.startDate && l.dutyDate <= midtermPeriod.endDate)
    : [];
  const finalsLogs = finalsPeriod
    ? logs.filter((l) => l.dutyDate >= finalsPeriod.startDate && l.dutyDate <= finalsPeriod.endDate)
    : [];

  const summary = summarizeDutyHours(logs, totalRequired);
  const midtermSummary = summarizeDutyHours(midtermLogs, midtermPeriod?.requiredHours ?? totalRequired / 2);
  const finalsSummary = summarizeDutyHours(finalsLogs, finalsPeriod?.requiredHours ?? totalRequired / 2);

  res.json({
    summary,
    midterm: { period: midtermPeriod ?? null, ...midtermSummary },
    finals: { period: finalsPeriod ?? null, ...finalsSummary },
    activePeriod: activePeriods[0] ?? null,
  });
});

// Instructor & Admin: Filterable Student OP Duty-Hour Report
attendanceRouter.get(
  '/student-hours',
  requireAnyRole('INSTRUCTOR', 'ADMIN_S1'),
  async (req, res) => {
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';
    const officeId = req.query.officeId ? Number(req.query.officeId) : undefined;
    const from = req.query.from ? new Date(`${String(req.query.from)}T00:00:00Z`) : undefined;
    const to = req.query.to ? new Date(`${String(req.query.to)}T23:59:59Z`) : undefined;

    const [students, activePeriods] = await Promise.all([
      prisma.user.findMany({
        where: {
          userRoles: { some: { role: { roleName: 'STUDENT_OP' } } },
          ...(officeId
            ? { officeAssignments: { some: { officeId, assignmentStatus: 'ACTIVE' } } }
            : {}),
        },
        select: {
          id: true,
          fullName: true,
          cadetRank: true,
          studentId: true,
          serialNumber: true,
          courseYearSection: true,
          designatedPosition: true,
          email: true,
          campus: { select: { campusCode: true, campusName: true } },
          officeAssignments: {
            where: { assignmentStatus: 'ACTIVE' },
            include: { office: true },
            take: 1,
          },
          dutyLogs: {
            where: {
              ...(officeId ? { assignment: { officeId } } : {}),
              ...(from || to
                ? {
                    dutyDate: {
                      ...(from ? { gte: from } : {}),
                      ...(to ? { lte: to } : {}),
                    },
                  }
                : {}),
            },
            select: { dutyDate: true, timeIn: true, timeOut: true, approvalStatus: true },
          },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.academicPeriod.findMany({
        where: { periodStatus: 'ACTIVE' },
        orderBy: { startDate: 'asc' },
      }),
    ]);

    const midtermPeriod = activePeriods.find((p) => p.periodName.toLowerCase().includes('midterm'));
    const finalsPeriod = activePeriods.find((p) => p.periodName.toLowerCase().includes('final'));
    const requiredHours =
      midtermPeriod && finalsPeriod
        ? midtermPeriod.requiredHours + finalsPeriod.requiredHours
        : activePeriods[0]?.requiredHours ?? 72;
    const filtered = students.filter((s) => {
      if (!search) return true;
      return (
        s.fullName.toLowerCase().includes(search) ||
        (s.studentId ?? '').toLowerCase().includes(search) ||
        (s.serialNumber ?? '').toLowerCase().includes(search) ||
        (s.courseYearSection ?? '').toLowerCase().includes(search) ||
        (s.designatedPosition ?? '').toLowerCase().includes(search) ||
        (s.cadetRank ?? '').toLowerCase().includes(search)
      );
    });

    const report = filtered.map((s) => {
      const summary = summarizeDutyHours(s.dutyLogs, requiredHours);
      const midtermLogs = midtermPeriod
        ? s.dutyLogs.filter((l) => l.dutyDate >= midtermPeriod.startDate && l.dutyDate <= midtermPeriod.endDate)
        : [];
      const finalsLogs = finalsPeriod
        ? s.dutyLogs.filter((l) => l.dutyDate >= finalsPeriod.startDate && l.dutyDate <= finalsPeriod.endDate)
        : [];
      const midterm = summarizeDutyHours(midtermLogs, midtermPeriod?.requiredHours ?? requiredHours / 2);
      const finals = summarizeDutyHours(finalsLogs, finalsPeriod?.requiredHours ?? requiredHours / 2);

      return {
        student: {
          id: s.id,
          fullName: s.fullName,
          cadetRank: s.cadetRank,
          studentId: s.studentId,
          serialNumber: s.serialNumber,
          courseYearSection: s.courseYearSection,
          designatedPosition: s.designatedPosition,
          email: s.email,
          campus: s.campus,
          office: s.officeAssignments[0]?.office ?? null,
        },
        ...summary,
        midtermVerifiedHours: midterm.verifiedHours,
        midtermRequiredHours: midterm.requiredHours,
        finalsVerifiedHours: finals.verifiedHours,
        finalsRequiredHours: finals.requiredHours,
        totalLogs: s.dutyLogs.length,
      };
    });

    res.json({ report, requiredHours, activePeriod: activePeriods[0] ?? null });
  }
);

// Quick verification endpoint (expanded with batch & tasks in Phase 3)
const logStatusSchema = z.object({
  approvalStatus: z.enum(['APPROVED', 'REJECTED']),
});

attendanceRouter.patch(
  '/logs/:id/status',
  requireAnyRole('INSTRUCTOR'),
  async (req, res) => {
    const id = Number(req.params.id);
    const parsed = logStatusSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid status update' });
      return;
    }

    /*
     * `update()` throws P2025 when the row is gone (deleted, or a stale id from a
     * page opened before a reset). That used to be an unhandled rejection and it
     * KILLED the whole API process — every portal then failed to log in with
     * ECONNREFUSED. A missing record is a 404, never a crash.
     */
    try {
      const updated = await prisma.dutyLog.update({
        where: { id },
        data: { approvalStatus: parsed.data.approvalStatus },
        include: { assignment: { include: { office: true } } },
      });

      await recordAuditLog({
        userId: req.user!.id,
        action: `DUTY_LOG_${parsed.data.approvalStatus}`,
        module: 'ATTENDANCE',
        recordReference: `duty_log:${id}`,
        ipAddress: req.ip,
      });

      await notifyDutyDecision({
        studentId: updated.userId,
        dutyLogId: updated.id,
        status: parsed.data.approvalStatus,
        instructorId: req.user!.id,
        officeCode: updated.assignment?.office.officeCode,
      });

      const { assignment: _assignment, ...log } = updated;
      res.json({ dutyLog: log });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        res.status(404).json({
          error: 'That duty log no longer exists. Refresh the list and try again.',
        });
        return;
      }
      throw err;
    }
  }
);

// 5. Attendance Correction Requests (Preserves original timestamps)
const createCorrectionSchema = z.object({
  dutyLogId: z.number().int().positive(),
  requestedTimeIn: z.string().datetime(),
  requestedTimeOut: z.string().datetime().nullable().optional(),
  reason: z.string().min(3),
});

attendanceRouter.post('/corrections', requireAnyRole('STUDENT_OP', 'ADMIN_S1'), async (req, res) => {
  const parsed = createCorrectionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid correction request payload', details: parsed.error.flatten() });
    return;
  }

  const log = await prisma.dutyLog.findUnique({ where: { id: parsed.data.dutyLogId } });
  if (!log) {
    res.status(404).json({ error: 'Duty log not found' });
    return;
  }

  const requestedTimeIn = new Date(parsed.data.requestedTimeIn);
  const requestedTimeOut = parsed.data.requestedTimeOut ? new Date(parsed.data.requestedTimeOut) : null;
  if (requestedTimeOut && requestedTimeOut <= requestedTimeIn) {
    res.status(400).json({ error: 'Requested time-out must be after time-in' });
    return;
  }

  const correction = await prisma.correctionRequest.create({
    data: {
      dutyLogId: log.id,
      requestedBy: req.user!.id,
      originalTimeIn: log.timeIn,
      originalTimeOut: log.timeOut,
      requestedTimeIn,
      requestedTimeOut,
      reason: parsed.data.reason,
      reviewStatus: 'PENDING',
    },
  });

  await notifyCorrectionRequested({
    studentId: log.userId,
    studentName: req.user!.fullName,
    dutyLogId: log.id,
    reason: parsed.data.reason,
  });

  res.status(201).json({ correction });
});

attendanceRouter.get('/corrections', async (req, res) => {
  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r));

  const corrections = await prisma.correctionRequest.findMany({
    where: isStudentOnly ? { requestedBy: req.user!.id } : undefined,
    include: {
      requester: { select: { id: true, fullName: true, cadetRank: true } },
      dutyLog: { include: { assignment: { include: { office: true } } } },
    },
    orderBy: { id: 'desc' },
  });
  res.json({ corrections });
});

const reviewCorrectionSchema = z.object({
  reviewStatus: z.enum(['APPROVED', 'REJECTED']),
});

attendanceRouter.patch(
  '/corrections/:id',
  requireAnyRole('INSTRUCTOR', 'ADMIN_S1'),
  async (req, res) => {
    const id = Number(req.params.id);
    const parsed = reviewCorrectionSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid correction review payload' });
      return;
    }

    const existing = await prisma.correctionRequest.findUnique({
      where: { id },
      include: { dutyLog: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Correction request not found' });
      return;
    }

    if (parsed.data.reviewStatus === 'APPROVED') {
      const overlaps = await hasOverlappingDutyLog({
        userId: existing.dutyLog.userId,
        dutyDate: existing.dutyLog.dutyDate,
        timeIn: existing.requestedTimeIn,
        timeOut: existing.requestedTimeOut,
        excludeLogId: existing.dutyLogId,
      });
      if (overlaps) {
        res.status(409).json({ error: 'Approved times would overlap with another duty log' });
        return;
      }

      await prisma.dutyLog.update({
        where: { id: existing.dutyLogId },
        data: {
          timeIn: existing.requestedTimeIn,
          timeOut: existing.requestedTimeOut,
        },
      });
    }

    const updated = await prisma.correctionRequest.update({
      where: { id },
      data: {
        reviewStatus: parsed.data.reviewStatus,
        reviewedBy: req.user!.id,
        reviewedAt: new Date(),
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: `CORRECTION_${parsed.data.reviewStatus}`,
      module: 'ATTENDANCE',
      recordReference: `correction:${id}`,
      ipAddress: req.ip,
    });

    await notifyCorrectionResolved({
      studentId: existing.dutyLog.userId,
      dutyLogId: existing.dutyLogId,
      reviewStatus: parsed.data.reviewStatus,
      reviewerId: req.user!.id,
    });

    res.json({ correction: updated });
  }
);
