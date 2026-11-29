import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const campusesRouter = Router();

campusesRouter.use(authenticate);

campusesRouter.get('/', async (_req, res) => {
  const campuses = await prisma.campus.findMany({ orderBy: { id: 'asc' } });
  res.json({ campuses });
});

const createCampusSchema = z.object({
  campusCode: z.string().min(2).max(20),
  campusName: z.string().min(2).max(120),
  address: z.string().optional(),
});

campusesRouter.post('/', requireAnyRole('COMMANDANT', 'SYSTEM_ADMIN'), async (req, res) => {
  const parsed = createCampusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid campus payload', details: parsed.error.flatten() });
    return;
  }

  const campus = await prisma.campus.create({ data: parsed.data });
  res.status(201).json({ campus });
});
