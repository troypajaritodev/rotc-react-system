import type { Step } from '../components/ui';

/**
 * Single source of truth for in-app documentation.
 * Kept in one module so the Guide page, the dashboard checklist and the
 * per-page HelpPanels can never drift apart or contradict each other.
 */

export type RoleKey = 'ADMIN_S1' | 'INSTRUCTOR' | 'STUDENT_OP';

export interface RoleProfile {
  key: RoleKey;
  label: string;
  short: string;
  portal: string;
  portalPort: string;
  accounts: string;
  canDo: string[];
  cannotDo: string[];
}

export const ROLE_PROFILES: RoleProfile[] = [
  {
    key: 'ADMIN_S1',
    label: 'Admin (S1)',
    short: 'Single system administrator and S1 personnel officer.',
    portal: 'Admin Portal',
    portalPort: 'localhost:5174',
    accounts: 'Creates Instructor accounts',
    canDo: [
      'Create and deactivate Instructor accounts',
      'Configure academic periods and required duty hours',
      'Create offices, duty schedules and office assignments',
      'Review every duty log and the full audit trail',
      'See all confidential evaluations and release results to Student OPs',
    ],
    cannotDo: [
      'Create other Admin accounts — the Admin is a singleton',
      'Author confidential evaluations',
      'Approve or reject duty logs (Instructor authority)',
    ],
  },
  {
    key: 'INSTRUCTOR',
    label: 'Instructor',
    short: 'Tactical officer who supervises Student OP duty and performance.',
    portal: 'Instructor Portal',
    portalPort: 'localhost:5175',
    accounts: 'Creates Student OP accounts',
    canDo: [
      'Create Student OP accounts',
      'Open rotating QR attendance sessions and share the OP check-in link',
      'Verify or reject individual duty logs and batch-approve eligible ones',
      'Verify daily accomplishment tasks and merit/demerit entries',
      'Submit confidential evaluations (locked on submit)',
    ],
    cannotDo: [
      'Create Instructor or Admin accounts',
      'Release evaluation results to Student OPs',
      'Create offices, schedules or academic periods',
    ],
  },
  {
    key: 'STUDENT_OP',
    label: 'Student OP',
    short: 'Cadet office personnel who renders duty hours and files accomplishments.',
    portal: 'Student OP Portal',
    portalPort: 'localhost:5173',
    accounts: 'Cannot create accounts',
    canDo: [
      'Record duty time-in / time-out by QR scan, manual entry or offline sync',
      'Submit daily accomplishment tasks for the duty log',
      'File merit and demerit entries and request attendance corrections',
      'Track provisional versus verified duty hours against the required total',
      'View own released final evaluation score only',
    ],
    cannotDo: [
      'See other personnel records or any confidential remarks',
      'Verify their own logs, tasks or hours',
      'View evaluation breakdowns or evaluator identities',
    ],
  },
];

export interface WorkflowPhase {
  phase: string;
  title: string;
  owner: RoleKey;
  detail: string;
  path?: string;
}

export const WORKFLOW_PHASES: WorkflowPhase[] = [
  {
    phase: '01',
    title: 'Sign in on the correct portal',
    owner: 'ADMIN_S1',
    detail:
      'Each role has its own localhost portal. Signing in on the wrong portal is rejected by design, so always open the portal that matches your account.',
  },
  {
    phase: '02',
    title: 'Admin provisions Instructors',
    owner: 'ADMIN_S1',
    detail:
      'The single Admin account creates Instructor accounts. Admin accounts cannot be created — there is exactly one.',
    path: '/users',
  },
  {
    phase: '03',
    title: 'Instructor provisions Student OPs',
    owner: 'INSTRUCTOR',
    detail:
      'Instructors create the Student OP accounts. This keeps the chain of accountability: Admin → Instructor → Student OP.',
    path: '/users',
  },
  {
    phase: '04',
    title: 'Configure the academic period',
    owner: 'ADMIN_S1',
    detail:
      'Set the academic year, semester, period name and the required duty hours that Student OPs must complete.',
    path: '/periods',
  },
  {
    phase: '05',
    title: 'Set up offices and assignments',
    owner: 'ADMIN_S1',
    detail:
      'Create offices, then assign each Student OP to an office with a supervising Instructor. Assignments scope what each person can see.',
    path: '/offices',
  },
  {
    phase: '06',
    title: 'Open an attendance session',
    owner: 'INSTRUCTOR',
    detail:
      'Start a rotating QR session for an office. Student OPs scan it, or use the shared OP link to check in without a scanner.',
    path: '/attendance',
  },
  {
    phase: '07',
    title: 'Student OP records duty and tasks',
    owner: 'STUDENT_OP',
    detail:
      'Check in and out, then file the daily accomplishment tasks tied to that duty log. Offline entries queue locally and sync later.',
    path: '/tasks',
  },
  {
    phase: '08',
    title: 'Instructor verifies and approves',
    owner: 'INSTRUCTOR',
    detail:
      'Verify tasks and merit entries, then approve duty logs individually or in a batch. Only approved hours count as verified.',
    path: '/approvals',
  },
  {
    phase: '09',
    title: 'Submit confidential evaluations',
    owner: 'INSTRUCTOR',
    detail:
      'Score each Student OP against the weighted criteria. Submissions lock immediately and cannot be edited.',
    path: '/evaluations',
  },
  {
    phase: '10',
    title: 'Admin releases results',
    owner: 'ADMIN_S1',
    detail:
      'Release locked evaluations for a period. Student OPs then see only their final weighted score and rating label.',
    path: '/evaluations',
  },
  {
    phase: '11',
    title: 'Review the audit trail',
    owner: 'ADMIN_S1',
    detail:
      'Every login, account change and administrative action is recorded for accountability and RA 10173 compliance.',
    path: '/audit-logs',
  },
];

export interface ModuleGuide {
  id: string;
  path: string;
  title: string;
  summary: string;
  roles: RoleKey[];
  steps: Step[];
  tips: string[];
}

const MODULE_LIST: ModuleGuide[] = [
  {
    id: 'dashboard',
    path: '/',
    title: 'Dashboard',
    summary: 'Your starting point: system status, your role, and what to do next.',
    roles: ['ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'],
    steps: [
      { title: 'Check the status cards', detail: 'Active period, campus count and your assignment scope.' },
      { title: 'Work through your checklist', detail: 'The getting-started list only shows tasks that apply to your role.' },
      { title: 'Open a module', detail: 'Use the sidebar; items you cannot access are hidden automatically.' },
    ],
    tips: [
      'The session auto-locks after 3 minutes of inactivity on shared workstations.',
      'Your role is fixed by the account the Admin or Instructor issued you.',
    ],
  },
  {
    id: 'users',
    path: '/users',
    title: 'Personnel & Cadet Profiles',
    summary: 'Create accounts and manage the personnel roster within your scope.',
    roles: ['ADMIN_S1', 'INSTRUCTOR'],
    steps: [
      {
        title: 'Confirm which account type you can create',
        detail:
          'The role field is fixed: Admin creates Instructors, Instructor creates Student OPs. It is not a free choice.',
      },
      {
        title: 'Fill in identity details',
        detail:
          'Full name and email are required. Student ID, serial number, rank, position and course/year/section make records searchable later.',
      },
      { title: 'Submit the form', detail: 'The account is created immediately and can sign in on its portal.' },
      {
        title: 'Use the filters to audit the roster',
        detail: 'Switch between Student OPs and Officers & Staff, or search by name, Student ID, serial or course.',
      },
      {
        title: 'Deactivate instead of deleting',
        detail: 'Deactivating blocks sign-in but preserves duty logs, evaluations and audit history.',
      },
    ],
    tips: [
      'Passwords are set at creation — share them through a secure channel and ask the user to change it.',
      'A Student ID or serial number must be unique; duplicates are rejected.',
    ],
  },
  {
    id: 'offices',
    path: '/offices',
    title: 'Offices & Assignments',
    summary: 'Define offices and place Student OPs under a supervising Instructor.',
    roles: ['ADMIN_S1', 'INSTRUCTOR'],
    steps: [
      { title: 'Create the office', detail: 'Admin only. Offices carry the code used across attendance and reports (e.g. S1, S3).' },
      {
        title: 'Assign a Student OP',
        detail: 'Pick the Student OP, the office and the supervising Instructor, then set the start date.',
      },
      { title: 'Define duty schedules', detail: 'Admin sets the expected duty windows per office.' },
      {
        title: 'Avoid overlapping active assignments',
        detail: 'A Student OP cannot hold two active assignments in the same period — end the previous one first.',
      },
    ],
    tips: [
      'Assignments drive visibility: personnel only see records within their assigned scope.',
      'Choose the supervising Instructor deliberately — they are the one who will verify duty.',
    ],
  },
  {
    id: 'attendance',
    path: '/attendance',
    title: 'Attendance & Duty Hours',
    summary: 'Record duty time, sync offline entries and track verified hours.',
    roles: ['ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'],
    steps: [
      {
        title: 'Instructor: open a QR session',
        detail: 'Choose the office and session length. A rotating token is generated for that window.',
      },
      {
        title: 'Student OP: check in',
        detail: 'Scan the QR, or open the shared OP link and sign in with Student ID or email plus password.',
      },
      {
        title: 'Student OP: record manual or offline duty',
        detail:
          'If the QR is unavailable, file a manual entry. With no connection, entries queue in the browser and sync when back online.',
      },
      {
        title: 'Watch provisional versus verified hours',
        detail:
          'New entries are provisional. Hours become verified only after the Instructor approves the duty log.',
      },
      {
        title: 'Request a correction if a time is wrong',
        detail: 'Corrections keep the original time and the requested time side by side for the reviewer.',
      },
    ],
    tips: [
      'A Student OP cannot file two overlapping duty logs on the same date.',
      'The offline queue is stored in the browser — do not clear site data before syncing.',
      'The amber banner appears only when drafts are waiting to sync.',
    ],
  },
  {
    id: 'tasks',
    path: '/tasks',
    title: 'Tasks & Merit/Demerit',
    summary: 'File daily accomplishments and structured merit or demerit entries.',
    roles: ['ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'],
    steps: [
      {
        title: 'Student OP: pick the duty log',
        detail: 'Every accomplishment must attach to an existing duty log for that day.',
      },
      {
        title: 'Student OP: describe the work',
        detail: 'Choose an office task preset or write a custom description, then submit.',
      },
      {
        title: 'Instructor: verify',
        detail: 'Mark the task verified or return it. Unverified tasks do not count toward the duty record.',
      },
      {
        title: 'Log merits or demerits',
        detail: 'Entries carry points and a reason, and must be verified before they are official.',
      },
    ],
    tips: [
      'Write specific accomplishments — vague entries are usually returned for revision.',
      'Merit/demerit entries always reference the duty log they arose from.',
    ],
  },
  {
    id: 'approvals',
    path: '/approvals',
    title: 'Batch Approvals',
    summary: 'Verify duty logs individually or in bulk.',
    roles: ['INSTRUCTOR', 'ADMIN_S1'],
    steps: [
      { title: 'Review the pending queue', detail: 'Each row shows personnel, office, computed hours and submitted tasks.' },
      {
        title: 'Check batch eligibility',
        detail: 'Logs missing a time-out are marked Incomplete and cannot be batch-approved — handle them individually.',
      },
      { title: 'Select eligible rows', detail: 'Tick the checkboxes for logs you want to approve together.' },
      {
        title: 'Add optional remarks and approve',
        detail: 'Remarks are stored with the approval for the audit trail.',
      },
    ],
    tips: [
      'Admin can view this queue but approval is Instructor authority.',
      'Approving a log moves its hours from provisional to verified.',
    ],
  },
  {
    id: 'evaluations',
    path: '/evaluations',
    title: 'Confidential Evaluations',
    summary: 'Weighted, confidential scoring of Student OP performance.',
    roles: ['INSTRUCTOR', 'ADMIN_S1', 'STUDENT_OP'],
    steps: [
      {
        title: 'Instructor: choose Student OP and period',
        detail: 'Each evaluator scores independently — multiple evaluators are averaged at release.',
      },
      {
        title: 'Rate every criterion',
        detail: 'Ratings run 1–5 against weighted criteria that total 100%.',
      },
      {
        title: 'Submit to lock',
        detail: 'Submitting locks the evaluation. Duplicate submissions are rejected, so review before submitting.',
      },
      {
        title: 'Admin: release results',
        detail: 'Release sends the averaged final score to the Student OP for that period.',
      },
      {
        title: 'Student OP: view final score',
        detail: 'Only the final score and rating label are shown — never remarks or evaluator identity.',
      },
    ],
    tips: [
      'Scores are masked on screen by default to prevent shoulder-surfing.',
      'Confidential remarks never reach the Student OP, even after release.',
      'Release is Admin-only; Instructors cannot publish results.',
    ],
  },
  {
    id: 'periods',
    path: '/periods',
    title: 'Academic Periods',
    summary: 'Define the evaluation and duty-hour windows.',
    roles: ['ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'],
    steps: [
      { title: 'Set the academic year and semester', detail: 'Example: 2026-2027, 1st Semester.' },
      { title: 'Name the period', detail: 'Typically Prelim, Midterm or Finals.' },
      {
        title: 'Set required duty hours',
        detail: 'This is the target every Student OP is measured against in the progress bar.',
      },
      { title: 'Set start and end dates', detail: 'These bound the duty and evaluation window.' },
    ],
    tips: [
      'Only the Admin can create periods.',
      'Keep exactly one period ACTIVE at a time so hour totals stay unambiguous.',
    ],
  },
  {
    id: 'audit-logs',
    path: '/audit-logs',
    title: 'Audit Trail',
    summary: 'Immutable record of logins, account changes and administrative actions.',
    roles: ['ADMIN_S1'],
    steps: [
      { title: 'Filter by module', detail: 'AUTH, USERS, ATTENDANCE, EVALUATIONS and others are recorded separately.' },
      { title: 'Read the actor and reference', detail: 'Each entry names who acted, on what record and from which IP.' },
    ],
    tips: [
      'Audit entries are append-only — there is no delete action anywhere in the UI.',
      'Use this trail to investigate disputed hours or account changes.',
    ],
  },
];

export const MODULE_GUIDES: Record<string, ModuleGuide> = Object.fromEntries(
  MODULE_LIST.map((guide) => [guide.path, guide])
);

export const MODULE_ORDER: string[] = MODULE_LIST.map((guide) => guide.path);

/* ------------------------------------------------------------------ */

export interface GlossaryTerm {
  term: string;
  definition: string;
}

export const GLOSSARY: GlossaryTerm[] = [
  {
    term: 'Duty Log',
    definition:
      'One recorded duty session with a time-in and time-out. Tasks, merits and approvals all attach to a duty log.',
  },
  {
    term: 'Provisional hours',
    definition:
      'Hours from a duty log that has not been approved yet. They show progress but are not counted as rendered.',
  },
  {
    term: 'Verified hours',
    definition:
      'Hours from an approved duty log. Only verified hours count toward the required total.',
  },
  {
    term: 'Rotating QR session',
    definition:
      'A time-boxed attendance window created by an Instructor. Its token rotates so a screenshot cannot be reused later.',
  },
  {
    term: 'OP link check-in',
    definition:
      'A shared link that lets a Student OP record time-in or time-out with Student ID or email plus password, without a scanner.',
  },
  {
    term: 'Batch eligible',
    definition:
      'A duty log complete enough to be approved in bulk. Logs missing a time-out are excluded.',
  },
  {
    term: 'LOCKED (evaluation)',
    definition:
      'A submitted evaluation. It cannot be edited or resubmitted by the same evaluator.',
  },
  {
    term: 'RELEASED (evaluation)',
    definition:
      'An evaluation published by the Admin. The Student OP can then see the final averaged score.',
  },
  {
    term: 'Merit / Demerit',
    definition:
      'A point-bearing record of conduct or performance, always tied to a duty log and verified by an Instructor.',
  },
  {
    term: 'Required hours',
    definition:
      'The duty-hour target for an academic period, set by the Admin and shown as a progress bar.',
  },
  {
    term: 'RA 10173',
    definition:
      'The Philippine Data Privacy Act. It drives score masking, confidential remarks and audit logging here.',
  },
  {
    term: 'Auto-lock',
    definition:
      'The session locks after 3 minutes of inactivity so an unattended shared workstation cannot be misused.',
  },
];

export const PRIVACY_RULES: string[] = [
  'Evaluation scores are masked on screen until you deliberately reveal them.',
  'Confidential remarks are visible to evaluators and the Admin — never to the Student OP.',
  'Student OPs see only their own final score and rating label, with no evaluator identity.',
  'Sessions auto-lock after 3 minutes of inactivity; unlocking requires the account password.',
  'Every login and administrative action is written to an append-only audit trail.',
  'Accounts are deactivated rather than deleted so history stays intact and attributable.',
];

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ: FaqItem[] = [
  {
    question: 'Why was my sign-in rejected even though my password is correct?',
    answer:
      'Each role has its own portal. An Instructor signing in on the Admin portal is rejected by design. Open the portal that matches your account, or ask the Admin to confirm your role.',
  },
  {
    question: 'Why can I not create the account type I need?',
    answer:
      'Account creation follows a strict hierarchy: Admin creates Instructors, Instructors create Student OPs. The role field is locked to what your own role is allowed to issue.',
  },
  {
    question: 'My hours are not counting toward the total — why?',
    answer:
      'Hours stay provisional until an Instructor approves the duty log. Check that the log has both a time-in and a time-out, then follow up on Batch Approvals.',
  },
  {
    question: 'Can I edit an evaluation I already submitted?',
    answer:
      'No. Submitting locks the evaluation permanently. Review all ratings before submitting.',
  },
  {
    question: 'When does a Student OP see their evaluation?',
    answer:
      'Only after the Admin releases results for that period. Until then the evaluation stays locked and invisible to the student.',
  },
  {
    question: 'I lost connection while recording duty — is my entry gone?',
    answer:
      'No. Offline entries queue in browser storage and appear as a draft count. Sync them once you are back online, and do not clear site data before syncing.',
  },
  {
    question: 'Why is the screen locked?',
    answer:
      'The session auto-locks after 3 minutes of inactivity. Enter your password to resume, or sign out if you are leaving the workstation.',
  },
];
