import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const auditRouter = Router();

auditRouter.use(authenticate);

auditRouter.get('/', requireAnyRole('COMMANDANT', 'ADMIN_S1', 'SYSTEM_ADMIN'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  const logs = await prisma.auditLog.findMany({
    take: limit,
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { id: true, fullName: true, email: true } },
    },
  });
  res.json({ logs });
});
