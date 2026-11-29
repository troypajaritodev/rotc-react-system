import { prisma } from '../../lib/prisma.js';

export function computeHours(timeIn: Date, timeOut: Date | null): number {
  if (!timeOut) return 0;
  const diffMs = timeOut.getTime() - timeIn.getTime();
  if (diffMs <= 0) return 0;
  return Math.round((diffMs / (1000 * 60 * 60)) * 100) / 100;
}

export function rangesOverlap(
  aStart: Date,
  aEnd: Date | null,
  bStart: Date,
  bEnd: Date | null
): boolean {
  const effectiveAEnd = aEnd ?? new Date(aStart.getTime() + 60 * 1000);
  const effectiveBEnd = bEnd ?? new Date(bStart.getTime() + 60 * 1000);
  return aStart < effectiveBEnd && bStart < effectiveAEnd;
}

export async function hasOverlappingDutyLog(params: {
  userId: number;
  dutyDate: Date;
  timeIn: Date;
  timeOut: Date | null;
  excludeLogId?: number;
}): Promise<boolean> {
  const dayStart = new Date(params.dutyDate);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  const existing = await prisma.dutyLog.findMany({
    where: {
      userId: params.userId,
      dutyDate: { gte: dayStart, lt: dayEnd },
      approvalStatus: { not: 'REJECTED' },
      ...(params.excludeLogId ? { id: { not: params.excludeLogId } } : {}),
    },
  });

  return existing.some((log) =>
    rangesOverlap(params.timeIn, params.timeOut, log.timeIn, log.timeOut)
  );
}

export function summarizeDutyHours(
  logs: { timeIn: Date; timeOut: Date | null; approvalStatus: string }[],
  requiredHours: number
) {
  let verifiedHours = 0;
  let provisionalHours = 0;
  let pendingCount = 0;
  let approvedCount = 0;

  for (const log of logs) {
    const hrs = computeHours(log.timeIn, log.timeOut);
    if (log.approvalStatus === 'APPROVED') {
      verifiedHours += hrs;
      approvedCount += 1;
    } else if (log.approvalStatus === 'PENDING') {
      provisionalHours += hrs;
      pendingCount += 1;
    }
  }

  verifiedHours = Math.round(verifiedHours * 100) / 100;
  provisionalHours = Math.round(provisionalHours * 100) / 100;
  const remainingHours = Math.max(0, Math.round((requiredHours - verifiedHours) * 100) / 100);
  const completionPercentage =
    requiredHours > 0
      ? Math.min(100, Math.round((verifiedHours / requiredHours) * 10000) / 100)
      : 0;

  return {
    verifiedHours,
    provisionalHours,
    requiredHours,
    remainingHours,
    completionPercentage,
    pendingCount,
    approvedCount,
  };
}
