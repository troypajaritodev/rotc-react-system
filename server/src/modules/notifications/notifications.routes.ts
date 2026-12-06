import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middleware/auth.js';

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
   */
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
    return { ...n, href };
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

/** Housekeeping. Only the caller's own rows are ever touched. */
notificationsRouter.delete('/read', async (req, res) => {
  const result = await prisma.notification.deleteMany({
    where: { userId: req.user!.id, readAt: { not: null } },
  });
  res.json({ deleted: result.count });
});
