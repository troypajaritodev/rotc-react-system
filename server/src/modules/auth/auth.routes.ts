import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { recordAuditLog } from '../../lib/audit.js';
import { authenticate, signToken } from '../../middleware/auth.js';

export const authRouter = Router();

const PORTAL_ALLOWED_ROLES: Record<string, string[]> = {
  student: ['STUDENT_OP'],
  instructor: ['INSTRUCTOR'],
  admin: ['ADMIN_S1'],
};

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  portal: z.enum(['student', 'instructor', 'admin', 'all']).optional(),
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
    return;
  }

  const { email, password, portal } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: {
      campus: true,
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  if (user.accountStatus !== 'ACTIVE') {
    res.status(403).json({ error: 'Account is deactivated. Contact ROTC Admin.' });
    return;
  }

  const roles = user.userRoles.map((ur) => ur.role.roleName);
  if (portal && portal !== 'all') {
    const allowed = PORTAL_ALLOWED_ROLES[portal] ?? [];
    if (!roles.some((r) => allowed.includes(r))) {
      res.status(403).json({
        error: `Access denied for the ${portal} portal. Please sign in on your designated localhost portal.`,
      });
      return;
    }
  }
  const permissions = Array.from(
    new Set(
      user.userRoles.flatMap((ur) =>
        ur.role.rolePermissions.map((rp) => rp.permission.permissionName)
      )
    )
  );

  const token = signToken(user.id);
  await recordAuditLog({
    userId: user.id,
    action: 'LOGIN',
    module: 'AUTH',
    recordReference: `user:${user.id}`,
    ipAddress: req.ip,
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      cadetRank: user.cadetRank,
      designatedPosition: user.designatedPosition,
      studentId: user.studentId,
      serialNumber: user.serialNumber,
      courseYearSection: user.courseYearSection,
      campus: user.campus,
      roles,
      permissions,
    },
  });
});

authRouter.get('/me', authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: {
      campus: true,
      supervisor: { select: { id: true, fullName: true, cadetRank: true } },
    },
  });
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      cadetRank: user.cadetRank,
      designatedPosition: user.designatedPosition,
      studentId: user.studentId,
      serialNumber: user.serialNumber,
      courseYearSection: user.courseYearSection,
      campus: user.campus,
      supervisorId: user.supervisorId,
      supervisor: user.supervisor,
      roles: req.user!.roles,
      permissions: req.user!.permissions,
    },
  });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

authRouter.post('/change-password', authenticate, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid password payload', details: parsed.error.flatten() });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  await recordAuditLog({
    userId: user.id,
    action: 'CHANGE_PASSWORD',
    module: 'AUTH',
    recordReference: `user:${user.id}`,
    ipAddress: req.ip,
  });

  res.json({ message: 'Password updated' });
});
