import { prisma } from './prisma.js';

interface AuditInput {
  userId?: number | null;
  action: string;
  module: string;
  recordReference?: string;
  ipAddress?: string;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      module: input.module,
      recordReference: input.recordReference,
      ipAddress: input.ipAddress,
    },
  });
}
