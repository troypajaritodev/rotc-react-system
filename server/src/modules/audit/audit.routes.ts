import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const auditRouter = Router();

auditRouter.use(authenticate);

auditRouter.get('/', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit ?? 50), 1), 200);
  const page = Math.max(Number(req.query.page ?? 1), 1);
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      take: limit,
      skip,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
      },
    }),
    prisma.auditLog.count(),
  ]);
  res.json({ logs, page, limit, total });
});
