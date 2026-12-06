import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const officesRouter = Router();

officesRouter.use(['/offices', '/assignments', '/schedules'], authenticate);

officesRouter.get('/offices', async (req, res) => {
  const campusId = req.query.campusId ? Number(req.query.campusId) : undefined;
  const offices = await prisma.office.findMany({
    where: campusId ? { campusId } : undefined,
    include: { campus: true },
    orderBy: [{ campusId: 'asc' }, { officeCode: 'asc' }],
  });
  res.json({ offices });
});

const createOfficeSchema = z.object({
  campusId: z.number().int().positive(),
  officeCode: z.string().min(2).max(20),
  officeName: z.string().min(2).max(120),
  description: z.string().optional(),
});

officesRouter.post('/offices', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = createOfficeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid office payload', details: parsed.error.flatten() });
    return;
  }

  const office = await prisma.office.create({ data: parsed.data, include: { campus: true } });
  await recordAuditLog({
    userId: req.user!.id,
    action: 'CREATE_OFFICE',
    module: 'OFFICES',
    recordReference: `office:${office.id}`,
    ipAddress: req.ip,
  });
  res.status(201).json({ office });
});

officesRouter.get('/assignments', async (req, res) => {
  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r));

  const campusId = req.query.campusId ? Number(req.query.campusId) : undefined;
  const officeId = req.query.officeId ? Number(req.query.officeId) : undefined;

  const assignments = await prisma.officeAssignment.findMany({
    where: {
      ...(isStudentOnly ? { userId: req.user!.id } : {}),
      ...(officeId ? { officeId } : {}),
      ...(campusId ? { office: { campusId } } : {}),
    },
    include: {
      user: {
        select: { id: true, fullName: true, cadetRank: true, studentId: true, designatedPosition: true },
      },
      supervisor: {
        select: { id: true, fullName: true, cadetRank: true },
      },
      office: { include: { campus: true } },
    },
    orderBy: { id: 'desc' },
  });

  res.json({ assignments });
});

const createAssignmentSchema = z.object({
  userId: z.number().int().positive(),
  officeId: z.number().int().positive(),
  supervisorId: z.number().int().positive().optional(),
  startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  endDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
});

officesRouter.post('/assignments', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = createAssignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assignment payload', details: parsed.error.flatten() });
    return;
  }

  const { userId, officeId, supervisorId, startDate, endDate } = parsed.data;

  // An office supervisor is a senior Student OP — never an Instructor or Admin.
  // Enforced here so the rule holds regardless of what the client sends.
  if (supervisorId) {
    if (supervisorId === userId) {
      res.status(400).json({ error: 'A Student OP cannot supervise their own assignment.' });
      return;
    }
    const supervisor = await prisma.user.findUnique({
      where: { id: supervisorId },
      select: { userRoles: { select: { role: { select: { roleName: true } } } } },
    });
    const isStudentOp = supervisor?.userRoles.some((ur) => ur.role.roleName === 'STUDENT_OP');
    if (!isStudentOp) {
      res.status(400).json({
        error: 'The supervisor must be a Student OP. Instructors verify duty — they are not office supervisors.',
      });
      return;
    }
  }

  // Prevent conflicting active assignments for the same Student OP
  const existingActive = await prisma.officeAssignment.findFirst({
    where: { userId, assignmentStatus: 'ACTIVE' },
  });
  if (existingActive) {
    res.status(409).json({
      error: 'Student OP already has an active office assignment. End or transfer the existing assignment first.',
    });
    return;
  }

  const assignment = await prisma.officeAssignment.create({
    data: {
      userId,
      officeId,
      supervisorId,
      startDate: new Date(startDate),
      endDate: endDate ? new Date(endDate) : null,
      assignmentStatus: 'ACTIVE',
    },
    include: {
      user: { select: { id: true, fullName: true, cadetRank: true, studentId: true } },
      office: { include: { campus: true } },
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CREATE_ASSIGNMENT',
    module: 'OFFICES',
    recordReference: `assignment:${assignment.id}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ assignment });
});

/**
 * End an active assignment.
 *
 * Without this a Student OP could never be transferred: the create path rejects
 * a second ACTIVE assignment, so once placed a cadet was stuck in that office
 * forever. Ending (rather than deleting) keeps the duty logs that point at the
 * assignment valid, which is why this sets `assignmentStatus` and an end date
 * instead of removing the row.
 */
officesRouter.patch('/assignments/:id/end', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid assignment id' });
    return;
  }

  const existing = await prisma.officeAssignment.findUnique({
    where: { id },
    select: { id: true, assignmentStatus: true, userId: true, officeId: true },
  });
  if (!existing) {
    res.status(404).json({ error: 'That assignment no longer exists. Refresh the list and try again.' });
    return;
  }
  if (existing.assignmentStatus !== 'ACTIVE') {
    res.status(400).json({
      error: `That assignment is already ${existing.assignmentStatus.toLowerCase()}.`,
    });
    return;
  }

  const assignment = await prisma.officeAssignment.update({
    where: { id },
    data: { assignmentStatus: 'ENDED', endDate: new Date() },
    include: {
      user: { select: { id: true, fullName: true, cadetRank: true } },
      office: { include: { campus: true } },
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'END_ASSIGNMENT',
    module: 'OFFICES',
    recordReference: `assignment:${id}`,
    ipAddress: req.ip,
  });

  res.json({ assignment });
});

officesRouter.get('/schedules', async (req, res) => {  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r));

  const schedules = await prisma.dutySchedule.findMany({
    where: isStudentOnly ? { assignment: { userId: req.user!.id } } : undefined,
    include: {
      assignment: {
        include: {
          user: { select: { id: true, fullName: true, cadetRank: true } },
          office: true,
        },
      },
    },
    orderBy: { dutyDate: 'asc' },
  });
  res.json({ schedules });
});

const createScheduleSchema = z.object({
  assignmentId: z.number().int().positive(),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledStart: z.string().regex(/^\d{2}:\d{2}$/),
  scheduledEnd: z.string().regex(/^\d{2}:\d{2}$/),
});

officesRouter.post('/schedules', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = createScheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule payload', details: parsed.error.flatten() });
    return;
  }

  const schedule = await prisma.dutySchedule.create({
    data: {
      assignmentId: parsed.data.assignmentId,
      dutyDate: new Date(`${parsed.data.dutyDate}T00:00:00Z`),
      scheduledStart: parsed.data.scheduledStart,
      scheduledEnd: parsed.data.scheduledEnd,
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CREATE_SCHEDULE',
    module: 'SCHEDULES',
    recordReference: `schedule:${schedule.id}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ schedule });
});
