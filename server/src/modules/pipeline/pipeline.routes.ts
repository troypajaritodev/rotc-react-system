import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireAnyRole } from '../../middleware/auth.js';
import { computeHours } from '../attendance/dutyHours.js';

export const pipelineRouter = Router();

pipelineRouter.use(authenticate);

/**
 * The chain a single Student OP has to get through, in order.
 *
 * Every stage has an owner. Naming that owner is the point of this endpoint: a
 * cadet with no office assignment cannot record duty no matter what they do, so
 * "my hours are not counting" is usually a blocking stage three steps earlier
 * with somebody else's name on it.
 */
type StageKey =
  | 'ASSIGNED'
  | 'DUTY'
  | 'TASKS'
  | 'APPROVED'
  | 'EVALUATED'
  | 'RELEASED';

interface Stage {
  key: StageKey;
  label: string;
  owner: 'ADMIN_S1' | 'INSTRUCTOR' | 'STUDENT_OP';
  ownerLabel: string;
  done: boolean;
  detail: string;
}

const STAGE_ORDER: { key: StageKey; label: string; owner: 'ADMIN_S1' | 'INSTRUCTOR' | 'STUDENT_OP' }[] = [
  { key: 'ASSIGNED', label: 'Office assignment', owner: 'ADMIN_S1' },
  { key: 'DUTY', label: 'Duty recorded', owner: 'STUDENT_OP' },
  { key: 'TASKS', label: 'Accomplishments filed', owner: 'STUDENT_OP' },
  { key: 'APPROVED', label: 'Hours approved', owner: 'INSTRUCTOR' },
  { key: 'EVALUATED', label: 'Evaluation submitted', owner: 'INSTRUCTOR' },
  { key: 'RELEASED', label: 'Result released', owner: 'ADMIN_S1' },
];

const OWNER_LABEL: Record<Stage['owner'], string> = {
  ADMIN_S1: 'Admin',
  INSTRUCTOR: 'Instructor',
  STUDENT_OP: 'Student OP',
};

/**
 * Where the cadet is stuck. The first incomplete stage is the blocker; the
 * stages after it cannot start, so they are reported as "waiting" rather than
 * as separate problems.
 */
export interface PipelineRow {
  student: {
    id: number;
    fullName: string;
    cadetRank: string | null;
    studentId: string | null;
    serialNumber: string | null;
    accountStatus: string;
    email: string;
  };
  supervisor: { id: number; fullName: string; cadetRank: string | null } | null;
  office: { officeCode: string; officeName: string } | null;
  stages: Stage[];
  blockedAt: StageKey;
  blockedReason: string;
  nextAction: { label: string; owner: Stage['owner']; href: string };
  stats: {
    dutyLogs: number;
    pendingLogs: number;
    approvedLogs: number;
    rejectedLogs: number;
    verifiedHours: number;
    provisionalHours: number;
    requiredHours: number;
    openCorrections: number;
    unverifiedTasks: number;
  };
}

const HREF: Record<StageKey, string> = {
  ASSIGNED: '/offices',
  DUTY: '/attendance',
  TASKS: '/tasks',
  APPROVED: '/approvals',
  EVALUATED: '/evaluations',
  RELEASED: '/evaluations',
};

const NEXT_ACTION: Record<StageKey, { label: string; owner: Stage['owner'] }> = {
  ASSIGNED: { label: 'Place the cadet in an office', owner: 'ADMIN_S1' },
  DUTY: { label: 'Record duty (QR, link or manual)', owner: 'STUDENT_OP' },
  TASKS: { label: 'File the daily accomplishments', owner: 'STUDENT_OP' },
  APPROVED: { label: 'Approve the pending duty logs', owner: 'INSTRUCTOR' },
  EVALUATED: { label: 'Submit the confidential evaluation', owner: 'INSTRUCTOR' },
  RELEASED: { label: 'Release the evaluation to the cadet', owner: 'ADMIN_S1' },
};

pipelineRouter.get('/', requireAnyRole('ADMIN_S1', 'INSTRUCTOR'), async (req, res) => {
  const isAdmin = req.user!.roles.includes('ADMIN_S1');
  const onlyMine = req.query.mine === 'true';

  const students = await prisma.user.findMany({
    where: {
      userRoles: { some: { role: { roleName: 'STUDENT_OP' } } },
      // Instructors see only their own advisees; the Admin sees the whole roster.
      ...(isAdmin && !onlyMine ? {} : { supervisorId: req.user!.id }),
    },
    select: {
      id: true,
      fullName: true,
      cadetRank: true,
      studentId: true,
      serialNumber: true,
      accountStatus: true,
      email: true,
      supervisor: { select: { id: true, fullName: true, cadetRank: true } },
      officeAssignments: {
        where: { assignmentStatus: 'ACTIVE' },
        select: { office: { select: { officeCode: true, officeName: true } } },
        take: 1,
      },
      dutyLogs: {
        select: {
          id: true,
          timeIn: true,
          timeOut: true,
          approvalStatus: true,
          dutyTasks: { select: { id: true, completionStatus: true } },
        },
      },
      requestedCorrections: {
        where: { reviewStatus: 'PENDING' },
        select: { id: true },
      },
    },
    orderBy: { fullName: 'asc' },
  });

  const activePeriod = await prisma.academicPeriod.findFirst({
    where: { periodStatus: 'ACTIVE' },
    orderBy: { id: 'desc' },
  });
  const requiredHours = activePeriod?.requiredHours ?? 72;

  // One release/evaluation lookup for every cadet at once — a per-student query
  // here would be N+1 across the whole roster.
  const [evaluations, releases] = await Promise.all([
    activePeriod
      ? prisma.opEvaluation.findMany({
          where: { periodId: activePeriod.id },
          select: { studentOpId: true, evaluationStatus: true },
        })
      : Promise.resolve([]),
    prisma.evaluationRelease.findMany({
      where: activePeriod ? { evaluation: { periodId: activePeriod.id } } : undefined,
      select: { evaluation: { select: { studentOpId: true } } },
    }),
  ]);

  const evaluatedBy = new Set(evaluations.map((e) => e.studentOpId));
  const releasedBy = new Set(releases.map((r) => r.evaluation.studentOpId));

  const rows: PipelineRow[] = students.map((s) => {
    const office = s.officeAssignments[0]?.office ?? null;

    let verifiedHours = 0;
    let provisionalHours = 0;
    let pendingLogs = 0;
    let approvedLogs = 0;
    let rejectedLogs = 0;
    let unverifiedTasks = 0;
    let totalTasks = 0;

    for (const log of s.dutyLogs) {
      const hrs = computeHours(log.timeIn, log.timeOut);
      if (log.approvalStatus === 'APPROVED') {
        verifiedHours += hrs;
        approvedLogs += 1;
      } else if (log.approvalStatus === 'PENDING') {
        provisionalHours += hrs;
        pendingLogs += 1;
      } else if (log.approvalStatus === 'REJECTED') {
        rejectedLogs += 1;
      }
      totalTasks += log.dutyTasks.length;
      unverifiedTasks += log.dutyTasks.filter((t) => t.completionStatus === 'SUBMITTED').length;
    }

    const done: Record<StageKey, boolean> = {
      ASSIGNED: office !== null,
      DUTY: s.dutyLogs.length > 0,
      TASKS: totalTasks > 0,
      APPROVED: approvedLogs > 0,
      EVALUATED: evaluatedBy.has(s.id),
      RELEASED: releasedBy.has(s.id),
    };

    /*
     * A deactivated account blocks the whole chain regardless of progress —
     * report it at the very first stage so the Admin fixes the account rather
     * than chasing duty logs that cannot be recorded.
     */
    const inactive = s.accountStatus !== 'ACTIVE';

    const stages: Stage[] = STAGE_ORDER.map((def) => ({
      key: def.key,
      label: def.label,
      owner: def.owner,
      ownerLabel: OWNER_LABEL[def.owner],
      done: done[def.key],
      detail: '',
    }));

    let blockedAt: StageKey = 'RELEASED';
    let blockedReason = '';

    if (inactive) {
      blockedAt = 'ASSIGNED';
      blockedReason = 'This account is deactivated — it cannot sign in. Activate it first.';
    } else if (!office) {
      blockedAt = 'ASSIGNED';
      blockedReason =
        'No active office assignment. Duty cannot be recorded until the Admin places this cadet in an office.';
    } else if (s.dutyLogs.length === 0) {
      blockedAt = 'DUTY';
      blockedReason = 'Assigned to an office but has not recorded any duty yet.';
    } else if (approvedLogs === 0 && pendingLogs === 0) {
      blockedAt = 'DUTY';
      blockedReason = `Every duty log has been rejected (${rejectedLogs}). The cadet needs to file a correction.`;
    } else if (totalTasks === 0) {
      blockedAt = 'TASKS';
      blockedReason = 'Duty recorded but no accomplishments filed against it.';
    } else if (pendingLogs > 0) {
      blockedAt = 'APPROVED';
      blockedReason = `${pendingLogs} duty log(s) waiting for verification${
        unverifiedTasks > 0 ? `, ${unverifiedTasks} task(s) unverified` : ''
      }.`;
    } else if (!evaluatedBy.has(s.id)) {
      blockedAt = 'EVALUATED';
      blockedReason = 'All duty approved, but no confidential evaluation has been submitted for the active period.';
    } else if (!releasedBy.has(s.id)) {
      blockedAt = 'RELEASED';
      blockedReason = 'Evaluation is locked and waiting for the Admin to release the result.';
    } else {
      blockedAt = 'RELEASED';
      blockedReason = 'Complete — result released to the cadet.';
    }

    // Fill in per-stage detail so the strip reads as a story, not just ticks.
    for (const stage of stages) {
      if (stage.key === 'ASSIGNED') {
        stage.detail = office ? office.officeCode : 'No office';
      } else if (stage.key === 'DUTY') {
        stage.detail = `${s.dutyLogs.length} log(s) · ${Math.round((verifiedHours + provisionalHours) * 100) / 100} hrs`;
      } else if (stage.key === 'TASKS') {
        stage.detail = `${totalTasks} filed${unverifiedTasks ? `, ${unverifiedTasks} unverified` : ''}`;
      } else if (stage.key === 'APPROVED') {
        stage.detail = `${verifiedHours} / ${requiredHours} verified hrs`;
      } else if (stage.key === 'EVALUATED') {
        stage.detail = evaluatedBy.has(s.id) ? 'Submitted' : 'Not yet';
      } else {
        stage.detail = releasedBy.has(s.id) ? 'Released' : 'Not yet';
      }
    }

    return {
      student: {
        id: s.id,
        fullName: s.fullName,
        cadetRank: s.cadetRank,
        studentId: s.studentId,
        serialNumber: s.serialNumber,
        accountStatus: s.accountStatus,
        email: s.email,
      },
      supervisor: s.supervisor,
      office,
      stages,
      blockedAt,
      blockedReason,
      nextAction: { ...NEXT_ACTION[blockedAt], href: HREF[blockedAt] },
      stats: {
        dutyLogs: s.dutyLogs.length,
        pendingLogs,
        approvedLogs,
        rejectedLogs,
        verifiedHours: Math.round(verifiedHours * 100) / 100,
        provisionalHours: Math.round(provisionalHours * 100) / 100,
        requiredHours,
        openCorrections: s.requestedCorrections.length,
        unverifiedTasks,
      },
    };
  });

  /*
   * Counts per blocking stage, so the page can lead with "3 cadets waiting on
   * you" instead of a wall of rows. Keyed by owner — that is how the reader
   * thinks about it: what is on MY desk.
   */
  const byOwner: Record<string, number> = { ADMIN_S1: 0, INSTRUCTOR: 0, STUDENT_OP: 0 };
  const byStage: Record<string, number> = {};
  for (const row of rows) {
    const isComplete = row.blockedReason.startsWith('Complete');
    if (isComplete) continue;
    byOwner[row.nextAction.owner] += 1;
    byStage[row.blockedAt] = (byStage[row.blockedAt] ?? 0) + 1;
  }

  res.json({
    rows,
    activePeriod,
    requiredHours,
    summary: {
      total: rows.length,
      complete: rows.filter((r) => r.blockedReason.startsWith('Complete')).length,
      byOwner,
      byStage,
    },
    viewer: { isAdmin },
  });
});
