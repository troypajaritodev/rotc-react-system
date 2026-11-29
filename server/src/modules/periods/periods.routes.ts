import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const periodsRouter = Router();

periodsRouter.use(authenticate);

periodsRouter.get('/', async (_req, res) => {
  const periods = await prisma.academicPeriod.findMany({ orderBy: { id: 'desc' } });
  res.json({ periods });
});

const createPeriodSchema = z.object({
  academicYear: z.string().min(4),
  semester: z.string().min(3),
  periodName: z.string().min(2),
  requiredHours: z.number().positive(),
  startDate: z.string(),
  endDate: z.string(),
});

periodsRouter.post('/', requireAnyRole('COMMANDANT', 'ADMIN_S1'), async (req, res) => {
  const parsed = createPeriodSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid academic period payload', details: parsed.error.flatten() });
    return;
  }

  const period = await prisma.academicPeriod.create({
    data: {
      ...parsed.data,
      startDate: new Date(parsed.data.startDate),
      endDate: new Date(parsed.data.endDate),
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CREATE_ACADEMIC_PERIOD',
    module: 'PERIODS',
    recordReference: `period:${period.id}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ period });
});
