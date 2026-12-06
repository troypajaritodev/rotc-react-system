import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get('/roles', async (_req, res) => {
  const roles = await prisma.role.findMany({ orderBy: { id: 'asc' } });
  res.json({ roles });
});

usersRouter.get('/', requireAnyRole('ADMIN_S1', 'INSTRUCTOR'), async (req, res) => {
  const campusId = req.query.campusId ? Number(req.query.campusId) : undefined;
  const roleName = req.query.role ? String(req.query.role) : undefined;

  const users = await prisma.user.findMany({
    where: {
      ...(campusId ? { campusId } : {}),
      ...(roleName ? { userRoles: { some: { role: { roleName } } } } : {}),
    },
    select: {
      id: true,
      campusId: true,
      studentId: true,
      serialNumber: true,
      fullName: true,
      cadetRank: true,
      designatedPosition: true,
      courseYearSection: true,
      email: true,
      contactNumber: true,
      accountStatus: true,
      createdAt: true,
      campus: true,
      userRoles: { include: { role: true } },
    },
    orderBy: { fullName: 'asc' },
  });

  res.json({
    users: users.map((u) => ({
      ...u,
      roles: u.userRoles.map((ur) => ur.role.roleName),
      userRoles: undefined,
    })),
  });
});

const createUserSchema = z.object({
  campusId: z.number().int().positive(),
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  studentId: z.string().optional(),
  serialNumber: z.string().optional(),
  cadetRank: z.string().optional(),
  designatedPosition: z.string().optional(),
  courseYearSection: z.string().optional(),
  contactNumber: z.string().optional(),
  roleName: z.string().min(2),
});

usersRouter.post('/', requireAnyRole('ADMIN_S1', 'INSTRUCTOR'), async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user payload', details: parsed.error.flatten() });
    return;
  }

  const { roleName, password, email, ...rest } = parsed.data;
  const callerRoles = req.user!.roles;
  const isAdmin = callerRoles.includes('ADMIN_S1');
  const isInstructor = callerRoles.includes('INSTRUCTOR');

  // ADMIN_S1 is a singleton: it can never be created through this endpoint.
  if (roleName === 'ADMIN_S1') {
    res.status(403).json({
      error: 'The Admin account is a single system-provided account and cannot be created through this endpoint.',
    });
    return;
  }

  if (isAdmin && roleName !== 'INSTRUCTOR') {
    res.status(403).json({ error: 'Admin can only create Instructor accounts.' });
    return;
  }

  if (!isAdmin && isInstructor && roleName !== 'STUDENT_OP') {
    res.status(403).json({ error: 'Instructor can only create Student OP accounts.' });
    return;
  }

  const role = await prisma.role.findUnique({ where: { roleName } });
  if (!role) {
    res.status(400).json({ error: `Unknown role: ${roleName}` });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const created = await prisma.user.create({
    data: {
      ...rest,
      email: email.toLowerCase(),
      passwordHash,
      userRoles: { create: { roleId: role.id } },
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      cadetRank: true,
      designatedPosition: true,
      campusId: true,
      accountStatus: true,
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CREATE_USER',
    module: 'USERS',
    recordReference: `user:${created.id}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ user: { ...created, roles: [roleName] } });
});

const updateStatusSchema = z.object({
  accountStatus: z.enum(['ACTIVE', 'INACTIVE']),
});

usersRouter.patch('/:id/status', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const id = Number(req.params.id);
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }

  const user = await prisma.user.update({
    where: { id },
    data: { accountStatus: parsed.data.accountStatus },
    select: { id: true, email: true, fullName: true, accountStatus: true },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: `USER_STATUS_${parsed.data.accountStatus}`,
    module: 'USERS',
    recordReference: `user:${id}`,
    ipAddress: req.ip,
  });

  res.json({ user });
});
