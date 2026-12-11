import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';
import { notifyDutyDecision } from '../../lib/notify.js';
import { recordAuditLog } from '../../lib/audit.js';

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);

const listSchema = z.object({
  unreadOnly: z.enum(['true', 'false']).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

/**
 * The caller's own inbox. There is deliberately no way to read someone else's:
 * the only filter is `req.user.id`, never a query parameter, so a notification
 * cannot be fetched across accounts by guessing an id.
 */
notificationsRouter.get('/', async (req, res) => {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid notification query', details: parsed.error.flatten() });
    return;
  }

  const unreadOnly = parsed.data.unreadOnly === 'true';
  const take = parsed.data.take ?? 30;
  const where = { userId: req.user!.id, ...(unreadOnly ? { readAt: null } : {}) };

  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
    }),
    prisma.notification.count({ where: { userId: req.user!.id, readAt: null } }),
  ]);

  /*
   * Expand `entityRef` into a concrete deep link so a click lands on the actual
   * duty log instead of a generic page. Done here rather than when the
   * notification is written, because the route is a UI concern and may change.
   *
   * We also resolve the duty log's current state so the inbox can tell three
   * things apart without a second request:
   *   actionable  — still pending with a time-out, so Accept/Reject may show
   *   resolved    — already approved/rejected, so it reads as history instead
   *   (neither)   — not a duty log, or a shift with no time-out yet
   */
  const dutyLogIds: number[] = [];
  for (const n of items) {
    const [kind, rawId] = (n.entityRef ?? '').split(':');
    const id = Number(rawId);
    if (kind === 'duty_log' && Number.isInteger(id)) dutyLogIds.push(id);
  }
  const dutyLogsById = new Map(
    (
      await prisma.dutyLog.findMany({
        where: { id: { in: dutyLogIds } },
        select: { id: true, approvalStatus: true, timeOut: true },
      })
    ).map((l) => [l.id, l])
  );

  const notifications = items.map((n) => {
    const [kind, rawId] = (n.entityRef ?? '').split(':');
    const id = Number(rawId);
    let href = n.link ?? '/';
    if (Number.isInteger(id) && kind === 'duty_log') {
      href =
        n.type === 'DUTY_RECORDED'
          ? `/approvals?focus=${id}`
          : `/attendance?focus=${id}`;
    }

    const log = kind === 'duty_log' ? dutyLogsById.get(id) : undefined;
    const actionable =
      n.type === 'DUTY_RECORDED' &&
      log?.approvalStatus === 'PENDING' &&
      log?.timeOut !== null &&
      log?.timeOut !== undefined;
    /*
     * Once a decision exists the row is history: the buttons must go, but the
     * row itself must stay so the Instructor can see what they already handled
     * (and undo their understanding of it) instead of it silently vanishing.
     */
    const resolved =
      log && log.approvalStatus !== 'PENDING' ? log.approvalStatus : null;

    return { ...n, href, actionable, resolved };
  });

  res.json({ notifications, unreadCount });
});

/** Just the badge number — polled far more often than the list itself. */
notificationsRouter.get('/unread-count', async (req, res) => {
  const unreadCount = await prisma.notification.count({
    where: { userId: req.user!.id, readAt: null },
  });
  res.json({ unreadCount });
});

/**
 * Mark one as read. Scoped by userId in the WHERE clause rather than a
 * separate ownership check, so marking a notification that belongs to someone
 * else is a silent no-op (count 0) instead of leaking its existence via a 403.
 */
notificationsRouter.patch('/:id/read', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid notification id' });
    return;
  }

  const result = await prisma.notification.updateMany({
    where: { id, userId: req.user!.id, readAt: null },
    data: { readAt: new Date() },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId: req.user!.id, readAt: null },
  });

  res.json({ updated: result.count, unreadCount });
});

notificationsRouter.post('/read-all', async (req, res) => {
  const result = await prisma.notification.updateMany({
    where: { userId: req.user!.id, readAt: null },
    data: { readAt: new Date() },
  });

  res.json({ updated: result.count, unreadCount: 0 });
});

/* ------------------------------------------------------------------ */
/* Acting on a notification without leaving the inbox                  */
/* ------------------------------------------------------------------ */

const decideSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  remarks: z.string().trim().min(3).max(500).optional(),
});

/**
 * Approve or reject the duty log a DUTY_RECORDED notification points at.
 *
 * Who may act is deliberately NOT "any Instructor": it is the cadet's own
 * instructor (their `supervisorId`), with the Admin as the fallback when the
 * cadet has no supervisor on record. A different Instructor at the same unit
 * cannot approve someone else's cadet from their inbox.
 */
notificationsRouter.post(
  '/:id/act',
  requireAnyRole('INSTRUCTOR', 'ADMIN_S1'),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid notification id' });
      return;
    }

    const parsed = decideSchema.safeParse(req.body);
    if (!parsed.success) {
      // A rejection without a reason leaves the cadet with no way to fix it —
      // the same rule the Approvals page enforces.
      res.status(400).json({
        error:
          parsed.error.flatten().fieldErrors.remarks?.[0] === undefined
            ? 'Invalid decision payload'
            : 'Give a short reason (at least 3 characters) so the cadet knows what to fix.',
        details: parsed.error.flatten(),
      });
      return;
    }
    if (parsed.data.decision === 'REJECTED' && !parsed.data.remarks) {
      res.status(400).json({
        error: 'A reason is required when rejecting a duty record.',
      });
      return;
    }

    // Scoped to the caller: a notification belonging to someone else is a 404,
    // never a 403 (which would confirm the row exists).
    const notification = await prisma.notification.findFirst({
      where: { id, userId: req.user!.id },
      select: { id: true, type: true, entityRef: true, readAt: true },
    });
    if (!notification) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }

    const [kind, rawDutyLogId] = (notification.entityRef ?? '').split(':');
    const dutyLogId = Number(rawDutyLogId);
    if (kind !== 'duty_log' || !Number.isInteger(dutyLogId)) {
      res.status(409).json({
        error: 'This notification is not linked to a duty record, so it cannot be actioned here.',
      });
      return;
    }

    const dutyLog = await prisma.dutyLog.findUnique({
      where: { id: dutyLogId },
      select: {
        id: true,
        approvalStatus: true,
        timeOut: true,
        userId: true,
        user: { select: { id: true, fullName: true, supervisorId: true } },
        assignment: { select: { office: { select: { officeCode: true } } } },
      },
    });
    if (!dutyLog) {
      res.status(404).json({ error: 'That duty record no longer exists.' });
      return;
    }

    /*
     * Only the cadet's own instructor, or the Admin. Checked before any write
     * so a wrong-tab click cannot change someone else's cadet.
     */
    const isAdmin = req.user!.roles.includes('ADMIN_S1');
    const supervisorId = dutyLog.user.supervisorId;
    if (!isAdmin && supervisorId !== req.user!.id) {
      res.status(403).json({
        error: supervisorId
          ? 'Only this cadet’s assigned Instructor can act on this record.'
          : 'This cadet has no assigned Instructor, so only the Admin can act on this record.',
      });
      return;
    }

    if (dutyLog.approvalStatus !== 'PENDING') {
      res.status(409).json({
        error: `This duty record was already ${dutyLog.approvalStatus.toLowerCase()}.`,
      });
      return;
    }

    // Same rule as the Approvals page: hours cannot be approved for a shift
    // that never ended, because there is nothing to count.
    if (parsed.data.decision === 'APPROVED' && !dutyLog.timeOut) {
      res.status(400).json({
        error:
          'This shift has no time-out yet, so its hours cannot be approved. Ask the cadet to close it first.',
      });
      return;
    }

    const [, updated] = await prisma.$transaction([
      prisma.dutyApproval.create({
        data: {
          dutyLogId: dutyLog.id,
          approvedBy: req.user!.id,
          approvalType: 'INDIVIDUAL',
          approvalStatus: parsed.data.decision,
          remarks: parsed.data.remarks,
        },
      }),
      prisma.dutyLog.update({
        where: { id: dutyLog.id },
        data: { approvalStatus: parsed.data.decision },
        select: { id: true, approvalStatus: true },
      }),
    ]);

    await recordAuditLog({
      userId: req.user!.id,
      action: `NOTIFICATION_${parsed.data.decision === 'APPROVED' ? 'APPROVE' : 'REJECT'}_DUTY`,
      module: 'NOTIFICATIONS',
      recordReference: `duty_log:${dutyLogId}`,
      ipAddress: req.ip,
    });

    // Best-effort, same contract as everywhere else: the decision stands even
    // if the cadet's notification cannot be written.
    await notifyDutyDecision({
      studentId: dutyLog.userId,
      dutyLogId: dutyLog.id,
      status: parsed.data.decision,
      instructorId: req.user!.id,
      officeCode: dutyLog.assignment?.office?.officeCode,
      remarks: parsed.data.remarks,
    });

    // The notification that triggered this is now spent.
    await prisma.notification.updateMany({
      where: { id, userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });

    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, readAt: null },
    });

    res.json({
      dutyLog: updated,
      cadetName: dutyLog.user.fullName,
      unreadCount,
    });
  }
);

/** Housekeeping. Only the caller's own rows are ever touched. */
notificationsRouter.delete('/read', async (req, res) => {
  const result = await prisma.notification.deleteMany({
    where: { userId: req.user!.id, readAt: { not: null } },
  });
  res.json({ deleted: result.count });
});
