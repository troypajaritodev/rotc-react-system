import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';
import { notifyTaskDecision } from '../../lib/notify.js';

export const tasksRouter = Router();

tasksRouter.use(authenticate);

// Task Presets
tasksRouter.get('/presets', async (req, res) => {
  const officeId = req.query.officeId ? Number(req.query.officeId) : undefined;
  const presets = await prisma.taskPreset.findMany({
    where: { status: 'ACTIVE', ...(officeId ? { officeId } : {}) },
    include: { office: true },
    orderBy: { id: 'asc' },
  });
  res.json({ presets });
});

const createPresetSchema = z.object({
  officeId: z.number().int().positive(),
  taskName: z.string().min(2),
  taskDescription: z.string().optional(),
});

tasksRouter.post('/presets', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = createPresetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task preset payload' });
    return;
  }
  const preset = await prisma.taskPreset.create({ data: parsed.data, include: { office: true } });
  res.status(201).json({ preset });
});

// Daily Accomplishments (Duty Tasks)
tasksRouter.get('/', async (req, res) => {
  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r));

  const tasks = await prisma.dutyTask.findMany({
    where: isStudentOnly ? { dutyLog: { userId: req.user!.id } } : undefined,
    include: {
      taskPreset: true,
      dutyLog: {
        include: {
          user: { select: { id: true, fullName: true, cadetRank: true } },
          assignment: { include: { office: true } },
        },
      },
      verifications: {
        include: { verifier: { select: { id: true, fullName: true, cadetRank: true } } },
        orderBy: { verifiedAt: 'desc' },
      },
    },
    orderBy: { submittedAt: 'desc' },
    take: 100,
  });

  res.json({ tasks });
});

const createTaskSchema = z.object({
  dutyLogId: z.number().int().positive(),
  taskPresetId: z.number().int().positive().nullable().optional(),
  taskDescription: z.string().min(3),
});

tasksRouter.post('/', requireAnyRole('STUDENT_OP', 'ADMIN_S1'), async (req, res) => {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task payload', details: parsed.error.flatten() });
    return;
  }

  const log = await prisma.dutyLog.findUnique({ where: { id: parsed.data.dutyLogId } });
  if (!log) {
    res.status(404).json({ error: 'Duty log not found' });
    return;
  }
  if (req.user!.roles.includes('STUDENT_OP') && log.userId !== req.user!.id) {
    res.status(403).json({ error: 'Cannot submit tasks for another user duty log' });
    return;
  }

  const task = await prisma.dutyTask.create({
    data: {
      dutyLogId: parsed.data.dutyLogId,
      taskPresetId: parsed.data.taskPresetId ?? null,
      taskDescription: parsed.data.taskDescription,
      completionStatus: 'SUBMITTED',
    },
    include: { taskPreset: true },
  });

  res.status(201).json({ task });
});

const verifyTaskSchema = z.object({
  verificationStatus: z.enum(['VERIFIED', 'REVISION_NEEDED', 'REJECTED']),
  remarks: z.string().optional(),
});

tasksRouter.patch(
  '/:id/verify',
  requireAnyRole('INSTRUCTOR'),
  async (req, res) => {
    const id = Number(req.params.id);
    const parsed = verifyTaskSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid task verification payload' });
      return;
    }

    /*
     * Check the task exists BEFORE writing. Without this the transaction inserts
     * a task_verification row and only then fails the `dutyTask.update` with
     * P2003 (foreign key), which surfaced to the Instructor as a confusing
     * "still referenced by other data" message.
     */
    const exists = await prisma.dutyTask.findUnique({
      where: { id },
      select: { id: true, taskDescription: true, dutyLog: { select: { userId: true } } },
    });
    if (!exists) {
      res.status(404).json({ error: 'That task no longer exists. Refresh the list and try again.' });
      return;
    }

    const [verification, task] = await prisma.$transaction([
      prisma.taskVerification.create({
        data: {
          taskId: id,
          verifiedBy: req.user!.id,
          verificationStatus: parsed.data.verificationStatus,
          remarks: parsed.data.remarks,
        },
      }),
      prisma.dutyTask.update({
        where: { id },
        data: { completionStatus: parsed.data.verificationStatus },
      }),
    ]);

    await recordAuditLog({
      userId: req.user!.id,
      action: `TASK_${parsed.data.verificationStatus}`,
      module: 'TASKS',
      recordReference: `task:${id}`,
      ipAddress: req.ip,
    });

    await notifyTaskDecision({
      studentId: exists.dutyLog.userId,
      taskId: id,
      taskDescription: exists.taskDescription,
      status: parsed.data.verificationStatus,
      instructorId: req.user!.id,
      remarks: parsed.data.remarks,
    });

    res.json({ task, verification });
  }
);

// Merit / Demerit Logs
tasksRouter.get('/merits', async (req, res) => {
  const isStudentOnly =
    req.user!.roles.includes('STUDENT_OP') &&
    !req.user!.roles.some((r) => ['ADMIN_S1', 'INSTRUCTOR'].includes(r));

  const logs = await prisma.meritDemeritLog.findMany({
    where: isStudentOnly ? { encodedBy: req.user!.id } : undefined,
    include: {
      encoder: { select: { id: true, fullName: true, cadetRank: true } },
      verifier: { select: { id: true, fullName: true, cadetRank: true } },
    },
    orderBy: { recordedAt: 'desc' },
    take: 100,
  });

  res.json({ merits: logs });
});

const createMeritSchema = z.object({
  dutyLogId: z.number().int().positive(),
  cadetStudentId: z.string().min(2),
  recordType: z.enum(['MERIT', 'DEMERIT']),
  points: z.number().int().positive().max(100),
  reason: z.string().min(3),
});

tasksRouter.post('/merits', requireAnyRole('STUDENT_OP', 'ADMIN_S1', 'INSTRUCTOR'), async (req, res) => {
  const parsed = createMeritSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid merit/demerit payload', details: parsed.error.flatten() });
    return;
  }

  const merit = await prisma.meritDemeritLog.create({
    data: {
      ...parsed.data,
      encodedBy: req.user!.id,
      status: 'PENDING',
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: `ENCODE_${parsed.data.recordType}`,
    module: 'MERIT_DEMERIT',
    recordReference: `merit:${merit.id}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ merit });
});

const verifyMeritSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
});

tasksRouter.patch(
  '/merits/:id/verify',
  requireAnyRole('INSTRUCTOR'),
  async (req, res) => {
    const id = Number(req.params.id);
    const parsed = verifyMeritSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid merit verification payload' });
      return;
    }

    const merit = await prisma.meritDemeritLog.update({
      where: { id },
      data: {
        status: parsed.data.status,
        verifiedBy: req.user!.id,
      },
    });

    res.json({ merit });
  }
);
