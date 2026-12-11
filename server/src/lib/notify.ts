import { prisma } from './prisma.js';

/*
 * Who gets told what.
 *
 * Every notification is decided here rather than at the route, because the
 * audience depends on the roster (a student's supervisor) and the same event is
 * triggered from several places (QR scan, manual entry, offline sync). Keeping
 * one resolver means the rule cannot drift between entry points.
 *
 * Notifications are best-effort: a failure to write one must never fail the duty
 * action that caused it. The log below is the only trace, by design.
 */

export type NotificationType =
  | 'DUTY_RECORDED'
  | 'DUTY_APPROVED'
  | 'DUTY_REJECTED'
  | 'CORRECTION_REQUESTED'
  | 'CORRECTION_RESOLVED'
  | 'TASK_VERIFIED'
  | 'TASK_RETURNED'
  | 'EVALUATION_REQUESTED';

interface NotifyInput {
  userIds: number[];
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  entityRef?: string;
}

/** Removes duplicates and the actor themselves — never notify someone of their own action. */
function resolveRecipients(userIds: number[], actorId?: number): number[] {
  const unique = Array.from(new Set(userIds.filter((id) => Number.isInteger(id) && id > 0)));
  return actorId ? unique.filter((id) => id !== actorId) : unique;
}

async function deliver(input: NotifyInput, actorId?: number): Promise<void> {
  const recipients = resolveRecipients(input.userIds, actorId);
  if (recipients.length === 0) return;

  try {
    await prisma.notification.createMany({
      data: recipients.map((userId) => ({
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link,
        entityRef: input.entityRef,
      })),
    });
  } catch (err) {
    // A missing notification is a nuisance; a failed duty log is a data loss.
    console.error('[notify] could not deliver', input.type, err);
  }
}

/**
 * The Instructor assigned to a Student OP.
 *
 * Notifications from a student must ONLY be visible to their assigned
 * Instructor (via `user.supervisorId` or their active `officeAssignment.supervisorId`).
 * Unassigned instructors and the Admin are never included.
 */
async function instructorsForStudent(studentId: number): Promise<number[]> {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: { supervisorId: true },
  });

  if (student?.supervisorId) return [student.supervisorId];

  const activeAssignment = await prisma.officeAssignment.findFirst({
    where: { userId: studentId, assignmentStatus: 'ACTIVE', supervisorId: { not: null } },
    select: { supervisorId: true },
  });

  if (activeAssignment?.supervisorId) return [activeAssignment.supervisorId];

  return [];
}

function formatHours(hours: number | null): string {
  if (hours === null || Number.isNaN(hours)) return '';
  return ` (${hours.toFixed(2)} hrs)`;
}

function formatWhen(date: Date): string {
  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * A Student OP recorded or finished duty. Goes to their Instructor so the
 * approval queue is not something anyone has to go looking for.
 */
export async function notifyDutyRecorded(params: {
  studentId: number;
  studentName: string;
  officeCode: string;
  dutyLogId: number;
  action: 'TIME_IN' | 'TIME_OUT';
  at: Date;
  hours?: number | null;
}): Promise<void> {
  const instructors = await instructorsForStudent(params.studentId);
  const verb = params.action === 'TIME_IN' ? 'started duty' : 'finished duty';

  await deliver(
    {
      userIds: instructors,
      type: 'DUTY_RECORDED',
      title: `${params.studentName} ${verb}`,
      body:
        `${params.studentName} ${verb} at ${params.officeCode} on ${formatWhen(params.at)}` +
        `${formatHours(params.hours ?? null)}. Waiting for your verification.`,
      link: '/attendance',
      entityRef: `duty_log:${params.dutyLogId}`,
    },
    params.studentId,
  );
}

/** An Instructor approved or rejected a duty log. Goes to the student. */
export async function notifyDutyDecision(params: {
  studentId: number;
  dutyLogId: number;
  status: 'APPROVED' | 'REJECTED';
  instructorId: number;
  officeCode?: string | null;
  remarks?: string | null;
}): Promise<void> {
  const approved = params.status === 'APPROVED';
  const where = params.officeCode ? ` for ${params.officeCode}` : '';

  await deliver(
    {
      userIds: [params.studentId],
      type: approved ? 'DUTY_APPROVED' : 'DUTY_REJECTED',
      title: approved ? 'Duty hours approved' : 'Duty hours rejected',
      body: approved
        ? `Your duty${where} was approved and now counts toward your rendered hours.`
        : `Your duty${where} was rejected.${params.remarks ? ` Reason: ${params.remarks}` : ''} Open Attendance to file a correction.`,
      link: '/attendance',
      entityRef: `duty_log:${params.dutyLogId}`,
    },
    params.instructorId,
  );
}

/** A student asked to correct a duty log. Goes to the reviewer's queue. */
export async function notifyCorrectionRequested(params: {
  studentId: number;
  studentName: string;
  dutyLogId: number;
  reason: string;
}): Promise<void> {
  const instructors = await instructorsForStudent(params.studentId);

  await deliver(
    {
      userIds: instructors,
      type: 'CORRECTION_REQUESTED',
      title: `Correction requested by ${params.studentName}`,
      body: `${params.studentName} asked to correct a duty entry: “${params.reason}”`,
      link: '/attendance',
      entityRef: `duty_log:${params.dutyLogId}`,
    },
    params.studentId,
  );
}

/** The reviewer answered a correction. Goes to the student. */
export async function notifyCorrectionResolved(params: {
  studentId: number;
  dutyLogId: number;
  reviewStatus: string;
  reviewerId: number;
}): Promise<void> {
  const accepted = params.reviewStatus === 'APPROVED';

  await deliver(
    {
      userIds: [params.studentId],
      type: 'CORRECTION_RESOLVED',
      title: accepted ? 'Correction approved' : 'Correction declined',
      body: accepted
        ? 'Your correction request was approved and the duty entry has been updated.'
        : 'Your correction request was declined. Open Attendance to see the entry as recorded.',
      link: '/attendance',
      entityRef: `duty_log:${params.dutyLogId}`,
    },
    params.reviewerId,
  );
}

/**
 * An Instructor verified or returned a daily accomplishment.
 *
 * Returned work is the case that matters: without this the cadet has no signal
 * that their entry was sent back, so it sits as SUBMITTED forever and the
 * hours never get approved.
 */
export async function notifyTaskDecision(params: {
  studentId: number;
  taskId: number;
  taskDescription: string;
  status: 'VERIFIED' | 'REVISION_NEEDED' | 'REJECTED';
  instructorId: number;
  remarks?: string | null;
}): Promise<void> {
  const verified = params.status === 'VERIFIED';
  const excerpt =
    params.taskDescription.length > 70
      ? `${params.taskDescription.slice(0, 70).trim()}…`
      : params.taskDescription;

  await deliver(
    {
      userIds: [params.studentId],
      type: verified ? 'TASK_VERIFIED' : 'TASK_RETURNED',
      title: verified ? 'Accomplishment verified' : 'Accomplishment returned',
      body: verified
        ? `Your entry “${excerpt}” was verified.`
        : `Your entry “${excerpt}” was returned.${
            params.remarks ? ` Reason: ${params.remarks}` : ' Open Tasks to see what needs fixing.'
          }`,
      link: '/tasks',
      entityRef: `duty_task:${params.taskId}`,
    },
    params.instructorId,
  );
}

/** A Student OP requested to be rated by their assigned Instructor. */
export async function notifyEvaluationRequested(params: {
  studentId: number;
  studentName: string;
  periodId: number;
  periodLabel: string;
}): Promise<number[]> {
  const instructors = await instructorsForStudent(params.studentId);
  if (instructors.length === 0) return [];

  await deliver(
    {
      userIds: instructors,
      type: 'EVALUATION_REQUESTED',
      title: `Evaluation requested by ${params.studentName}`,
      body: `${params.studentName} is requesting an evaluation rating for ${params.periodLabel}.`,
      link: '/evaluations',
      entityRef: `eval_request:${params.studentId}:${params.periodId}`,
    },
    params.studentId,
  );

  return instructors;
}
