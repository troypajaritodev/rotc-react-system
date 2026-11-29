import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';
import { computeHours } from '../attendance/dutyHours.js';

export const approvalsRouter = Router();

approvalsRouter.use(authenticate);

approvalsRouter.get(
  '/pending',
  requireAnyRole('COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR', 'ADMIN_S1'),
  async (req, res) => {
    const officeId = req.query.officeId ? Number(req.query.officeId) : undefined;
    const logs = await prisma.dutyLog.findMany({
      where: {
        approvalStatus: 'PENDING',
        ...(officeId ? { assignment: { officeId } } : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, cadetRank: true, studentId: true } },
        assignment: { include: { office: true } },
        dutyTasks: true,
      },
      orderBy: [{ dutyDate: 'desc' }, { timeIn: 'desc' }],
    });

    res.json({
      pendingLogs: logs.map((l) => ({
        ...l,
        computedHours: computeHours(l.timeIn, l.timeOut),
        batchEligible: l.timeOut !== null && l.approvalStatus === 'PENDING',
      })),
    });
  }
);

const individualApprovalSchema = z.object({
  dutyLogId: z.number().int().positive(),
  approvalStatus: z.enum(['APPROVED', 'REJECTED']),
  remarks: z.string().optional(),
});

approvalsRouter.post(
  '/individual',
  requireAnyRole('COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR'),
  async (req, res) => {
    const parsed = individualApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid individual approval payload' });
      return;
    }

    const log = await prisma.dutyLog.findUnique({ where: { id: parsed.data.dutyLogId } });
    if (!log) {
      res.status(404).json({ error: 'Duty log not found' });
      return;
    }

    if (parsed.data.approvalStatus === 'APPROVED' && !log.timeOut) {
      res.status(400).json({ error: 'Cannot approve an incomplete duty log without time-out' });
      return;
    }

    const [approval, updatedLog] = await prisma.$transaction([
      prisma.dutyApproval.create({
        data: {
          dutyLogId: log.id,
          approvedBy: req.user!.id,
          approvalType: 'INDIVIDUAL',
          approvalStatus: parsed.data.approvalStatus,
          remarks: parsed.data.remarks,
        },
      }),
      prisma.dutyLog.update({
        where: { id: log.id },
        data: { approvalStatus: parsed.data.approvalStatus },
      }),
    ]);

    await recordAuditLog({
      userId: req.user!.id,
      action: `INDIVIDUAL_${parsed.data.approvalStatus}`,
      module: 'APPROVALS',
      recordReference: `duty_log:${log.id}`,
      ipAddress: req.ip,
    });

    res.json({ approval, dutyLog: updatedLog });
  }
);

const batchApprovalSchema = z.object({
  dutyLogIds: z.array(z.number().int().positive()).min(1).max(100),
  remarks: z.string().optional(),
});

approvalsRouter.post(
  '/batch',
  requireAnyRole('COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR'),
  async (req, res) => {
    const parsed = batchApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid batch approval payload' });
      return;
    }

    const logs = await prisma.dutyLog.findMany({
      where: { id: { in: parsed.data.dutyLogIds } },
    });

    // Exclude incomplete (no timeOut) or non-PENDING (already approved/rejected) logs
    const eligible = logs.filter((l) => l.approvalStatus === 'PENDING' && l.timeOut !== null);
    const excluded = logs
      .filter((l) => l.approvalStatus !== 'PENDING' || l.timeOut === null)
      .map((l) => ({
        dutyLogId: l.id,
        reason: l.timeOut === null ? 'Incomplete (missing time-out)' : `Already ${l.approvalStatus}`,
      }));

    if (eligible.length === 0) {
      res.status(400).json({
        error: 'No eligible duty logs for batch approval',
        excluded,
      });
      return;
    }

    const now = new Date();
    const batch = await prisma.$transaction(async (tx) => {
      const createdBatch = await tx.approvalBatch.create({
        data: {
          createdBy: req.user!.id,
          batchStatus: 'COMPLETED',
          completedAt: now,
        },
      });

      for (const log of eligible) {
        await tx.approvalBatchItem.create({
          data: {
            batchId: createdBatch.id,
            dutyLogId: log.id,
            itemStatus: 'APPROVED',
          },
        });
        await tx.dutyApproval.create({
          data: {
            dutyLogId: log.id,
            approvedBy: req.user!.id,
            approvalType: 'BATCH',
            approvalStatus: 'APPROVED',
            remarks: parsed.data.remarks ?? `Batch #${createdBatch.id}`,
            approvedAt: now,
          },
        });
        await tx.dutyLog.update({
          where: { id: log.id },
          data: { approvalStatus: 'APPROVED' },
        });
      }

      return createdBatch;
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'BATCH_APPROVE',
      module: 'APPROVALS',
      recordReference: `batch:${batch.id}:count=${eligible.length}`,
      ipAddress: req.ip,
    });

    res.json({
      batch,
      approvedCount: eligible.length,
      approvedIds: eligible.map((l) => l.id),
      excluded,
    });
  }
);
