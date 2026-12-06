import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';

export const usersRouter = Router();

usersRouter.use(authenticate);

/** The only roles that can be issued through this module. ADMIN_S1 is a singleton. */
const ISSUABLE_ROLES = ['INSTRUCTOR', 'STUDENT_OP'] as const;

usersRouter.get('/roles', async (_req, res) => {
  const roles = await prisma.role.findMany({ orderBy: { id: 'asc' } });
  res.json({ roles });
});

const userSelect = {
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
  supervisorId: true,
  campus: true,
  supervisor: { select: { id: true, fullName: true, cadetRank: true } },
  userRoles: { include: { role: true } },
} as const;

function toProfile<T extends { userRoles: { role: { roleName: string } }[] }>(user: T) {
  const { userRoles, ...rest } = user;
  return { ...rest, roles: userRoles.map((ur) => ur.role.roleName) };
}

/**
 * Admin sees every account. An Instructor is not a personnel manager any more —
 * they only ever see Student OPs (the people whose duty they verify).
 */
usersRouter.get('/', requireAnyRole('ADMIN_S1', 'INSTRUCTOR'), async (req, res) => {
  const campusId = req.query.campusId ? Number(req.query.campusId) : undefined;
  const requestedRole = req.query.role ? String(req.query.role) : undefined;
  const isAdmin = req.user!.roles.includes('ADMIN_S1');
  const roleName = isAdmin ? requestedRole : 'STUDENT_OP';

  const users = await prisma.user.findMany({
    where: {
      ...(campusId ? { campusId } : {}),
      ...(roleName ? { userRoles: { some: { role: { roleName } } } } : {}),
    },
    select: userSelect,
    orderBy: { fullName: 'asc' },
  });

  res.json({ users: users.map(toProfile) });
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
  supervisorId: z.number().int().positive().optional(),
});

/**
 * A Student OP's supervisor is an Instructor (User.supervisorId). One instructor
 * can hold many students — there is no uniqueness constraint on the instructor side.
 */
async function resolveInstructor(supervisorId: number) {
  const supervisor = await prisma.user.findUnique({
    where: { id: supervisorId },
    select: { userRoles: { select: { role: { select: { roleName: true } } } } },
  });
  const isInstructor = supervisor?.userRoles.some((ur) => ur.role.roleName === 'INSTRUCTOR');
  return Boolean(isInstructor);
}

usersRouter.post('/', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user payload', details: parsed.error.flatten() });
    return;
  }

  const { roleName, password, email, supervisorId, ...rest } = parsed.data;

  // ADMIN_S1 is a singleton: it can never be created through this endpoint.
  if (roleName === 'ADMIN_S1') {
    res.status(403).json({
      error: 'The Admin account is a single system-provided account and cannot be created through this endpoint.',
    });
    return;
  }

  if (!ISSUABLE_ROLES.includes(roleName as (typeof ISSUABLE_ROLES)[number])) {
    res.status(400).json({ error: `Unknown role: ${roleName}` });
    return;
  }

  if (supervisorId) {
    if (roleName !== 'STUDENT_OP') {
      res.status(400).json({ error: 'Only Student OP accounts can be assigned to an Instructor.' });
      return;
    }
    if (!(await resolveInstructor(supervisorId))) {
      res.status(400).json({ error: 'The assigned supervisor must be an Instructor.' });
      return;
    }
  }

  const role = await prisma.role.findUnique({ where: { roleName } });
  if (!role) {
    res.status(400).json({ error: `Unknown role: ${roleName}` });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) {
    res.status(409).json({ error: 'An account with that email already exists.' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const created = await prisma.user.create({
    data: {
      ...rest,
      email: email.toLowerCase(),
      passwordHash,
      supervisorId: supervisorId ?? null,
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
      supervisorId: true,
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

/** Readable, unambiguous temporary password — no 0/O or 1/l confusion when typed from paper. */
function generateTemporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let body = '';
  for (let i = 0; i < 10; i += 1) body += alphabet[randomInt(alphabet.length)];
  return `Rotc-${body}`;
}

const bulkUserSchema = z.object({
  campusId: z.number().int().positive(),
  fullName: z.string().min(2),
  email: z.string().email(),
  roleName: z.enum(ISSUABLE_ROLES),
  studentId: z.string().optional(),
  serialNumber: z.string().optional(),
  cadetRank: z.string().optional(),
  designatedPosition: z.string().optional(),
  courseYearSection: z.string().optional(),
  supervisorId: z.number().int().positive().optional(),
});

const bulkSchema = z.object({
  users: z.array(bulkUserSchema).min(1).max(50),
});

/**
 * Release several accounts in one go. Each account gets a generated temporary
 * password, returned exactly once so the Admin can hand it over. The owner then
 * changes it from the Account page after signing in.
 */
usersRouter.post('/bulk', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const parsed = bulkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk payload', details: parsed.error.flatten() });
    return;
  }

  const roleRows = await prisma.role.findMany({
    where: { roleName: { in: [...ISSUABLE_ROLES] } },
    select: { id: true, roleName: true },
  });
  const roleIdByName = new Map(roleRows.map((r) => [r.roleName, r.id]));

  const created: {
    id: number;
    email: string;
    fullName: string;
    roleName: string;
    temporaryPassword: string;
  }[] = [];
  const skipped: { email: string; reason: string }[] = [];

  for (const entry of parsed.data.users) {
    const email = entry.email.toLowerCase();
    const roleId = roleIdByName.get(entry.roleName);
    if (!roleId) {
      skipped.push({ email, reason: `Unknown role: ${entry.roleName}` });
      continue;
    }

    if (await prisma.user.findUnique({ where: { email } })) {
      skipped.push({ email, reason: 'Email already registered' });
      continue;
    }

    if (entry.supervisorId) {
      if (entry.roleName !== 'STUDENT_OP') {
        skipped.push({ email, reason: 'Only Student OPs can be assigned to an Instructor' });
        continue;
      }
      if (!(await resolveInstructor(entry.supervisorId))) {
        skipped.push({ email, reason: 'Supervisor is not an Instructor' });
        continue;
      }
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    try {
      const user = await prisma.user.create({
        data: {
          campusId: entry.campusId,
          fullName: entry.fullName,
          email,
          passwordHash,
          studentId: entry.studentId,
          serialNumber: entry.serialNumber,
          cadetRank: entry.cadetRank,
          designatedPosition: entry.designatedPosition,
          courseYearSection: entry.courseYearSection,
          supervisorId: entry.supervisorId ?? null,
          userRoles: { create: { roleId } },
        },
        select: { id: true, email: true, fullName: true },
      });
      created.push({ ...user, roleName: entry.roleName, temporaryPassword });
    } catch {
      skipped.push({ email, reason: 'Could not create account (duplicate ID or serial?)' });
    }
  }

  if (created.length > 0) {
    await recordAuditLog({
      userId: req.user!.id,
      action: 'BULK_CREATE_USERS',
      module: 'USERS',
      recordReference: `users:${created.map((c) => c.id).join(',')}`,
      ipAddress: req.ip,
    });
  }

  res.status(created.length > 0 ? 201 : 200).json({ created, skipped });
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

/**
 * Admin resets a password.
 *
 * Bulk account release is the normal path, but the temporary password it
 * generates is displayed exactly once. If the Admin looks away, or the sheet is
 * lost, the account is unreachable and the only previous escape hatch was to
 * issue a whole new account. This gives the Admin a safe recovery button.
 *
 * The new password is returned in the response and never stored in plaintext,
 * so it is shown once — the same contract as bulk release.
 */
usersRouter.post('/:id/reset-password', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid user id' });
    return;
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      fullName: true,
      userRoles: { select: { role: { select: { roleName: true } } } },
    },
  });

  if (!target) {
    res.status(404).json({ error: 'That account no longer exists. Refresh the list.' });
    return;
  }

  /*
   * The Admin is a singleton and is the only account that can issue or recover
   * anyone else. Letting it reset itself here would be the one way to lock the
   * system out entirely, so it is refused — self-service via Account settings
   * requires the current password and cannot cause that.
   */
  if (target.userRoles.some((ur) => ur.role.roleName === 'ADMIN_S1')) {
    res.status(403).json({
      error:
        'The Admin account cannot be reset from the roster. Change it from Account settings, which requires the current password.',
    });
    return;
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 10);

  await prisma.user.update({
    where: { id },
    data: { passwordHash, accountStatus: 'ACTIVE' },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'USER_PASSWORD_RESET',
    module: 'USERS',
    recordReference: `user:${id}`,
    ipAddress: req.ip,
  });

  res.json({
    user: { id: target.id, email: target.email, fullName: target.fullName },
    temporaryPassword,
  });
});

const assignSupervisorSchema = z.object({
  supervisorId: z.number().int().positive().nullable(),
});

/**
 * Admin assigns a Student OP to an Instructor. Assigning many students to the
 * same instructor is expected — that is how a Tactical Officer gets a class.
 */
usersRouter.patch('/:id/supervisor', requireAnyRole('ADMIN_S1'), async (req, res) => {
  const id = Number(req.params.id);
  const parsed = assignSupervisorSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, userRoles: { select: { role: { select: { roleName: true } } } } },
  });
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (!target.userRoles.some((ur) => ur.role.roleName === 'STUDENT_OP')) {
    res.status(400).json({ error: 'Only Student OP accounts can be assigned to an Instructor.' });
    return;
  }

  const { supervisorId } = parsed.data;
  if (supervisorId !== null) {
    if (supervisorId === id) {
      res.status(400).json({ error: 'A Student OP cannot be their own supervisor.' });
      return;
    }
    if (!(await resolveInstructor(supervisorId))) {
      res.status(400).json({ error: 'The assigned supervisor must be an Instructor.' });
      return;
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { supervisorId },
    select: {
      id: true,
      fullName: true,
      supervisorId: true,
      supervisor: { select: { id: true, fullName: true, cadetRank: true } },
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: supervisorId === null ? 'UNASSIGN_SUPERVISOR' : 'ASSIGN_SUPERVISOR',
    module: 'USERS',
    recordReference: `user:${id}`,
    ipAddress: req.ip,
  });

  res.json({ user: updated });
});
