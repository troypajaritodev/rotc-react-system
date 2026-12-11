import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  Circle,
  ClipboardList,
  Clock,
  LayoutDashboard,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { apiFetch, type Campus } from '../lib/api';
import { ROLE_PROFILES, type RoleKey } from '../lib/guide';
import { Badge, Card, PageHeader, SectionCard, StatCard } from '../components/ui';

interface Period {
  id: number;
  academicYear: string;
  semester: string;
  periodName: string;
  requiredHours: number;
  periodStatus: string;
}

interface Assignment {
  id: number;
  assignmentStatus: string;
  office: { officeCode: string; officeName: string; campus: { campusName: string } };
  user: { fullName: string; cadetRank?: string | null };
}

interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  to: string;
}

const CHECKLISTS: Record<RoleKey, ChecklistItem[]> = {
  ADMIN_S1: [
    { id: 'period', label: 'Set academic periods (36h + 36h)', detail: 'Midterm and Finals duty-hour targets', to: '/periods' },
    { id: 'accounts', label: 'Issue Instructor & Student OP accounts', detail: 'Single Admin oversees all account creation', to: '/users' },
    { id: 'assign', label: 'Assign students to instructors & offices', detail: 'One instructor can supervise many cadets', to: '/offices' },
    { id: 'hours', label: 'Monitor Student OP duty hours', detail: 'Filter Midterm/Finals rendered hours', to: '/attendance' },
    { id: 'evaluations', label: 'Release locked evaluations', detail: 'Publishes final scores to Student OPs', to: '/evaluations' },
    { id: 'clearance', label: 'Issue semester clearance & DTR', detail: 'QR-verified MinSU-DMST certificates', to: '/clearance' },
    { id: 'audit', label: 'Review the audit trail', detail: 'Verify accountability of account changes', to: '/audit-logs' },
  ],
  INSTRUCTOR: [
    { id: 'session', label: 'Open an attendance session', detail: 'Rotating QR or shareable OP link', to: '/attendance' },
    { id: 'tasks', label: 'Verify daily accomplishments', detail: 'Return unclear entries with a reason', to: '/tasks' },
    { id: 'approvals', label: 'Batch-approve duty logs', detail: 'Turns provisional hours into verified', to: '/approvals' },
    { id: 'evaluations', label: 'Submit confidential evaluations', detail: 'Rate assigned Student OPs for Midterm & Finals', to: '/evaluations' },
    { id: 'clearance', label: 'Review semester clearance & DTR', detail: 'Verify readiness for end-of-term sign-off', to: '/clearance' },
  ],
  STUDENT_OP: [
    { id: 'password', label: 'Change your temporary password', detail: 'From My account — nobody else needs to know it', to: '/account' },
    { id: 'checkin', label: 'Record your duty time', detail: 'Scan the QR or use the OP link', to: '/attendance' },
    { id: 'accomplishments', label: 'File daily accomplishments', detail: 'Attach each task to a duty log', to: '/tasks' },
    { id: 'hours', label: 'Track Midterm (36h) & Finals (36h)', detail: 'Monitor verified vs provisional hours', to: '/attendance' },
    { id: 'results', label: 'Request evaluation (Pa-Rate) & view score', detail: 'Notify your assigned Instructor and view released score', to: '/evaluations' },
    { id: 'clearance', label: 'Download official DTR & clearance', detail: 'Print A4 DTR or export CSV', to: '/clearance' },
  ],
};

function checklistKey(userId: number) {
  return `rotc_checklist_${userId}`;
}

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [done, setDone] = useState<string[]>([]);

  const roleKey: RoleKey = hasRole('ADMIN_S1')
    ? 'ADMIN_S1'
    : hasRole('INSTRUCTOR')
    ? 'INSTRUCTOR'
    : 'STUDENT_OP';

  useEffect(() => {
    apiFetch<{ campuses: Campus[] }>('/api/campuses').then((r) => setCampuses(r.campuses)).catch(() => {});
    apiFetch<{ periods: Period[] }>('/api/periods').then((r) => setPeriods(r.periods)).catch(() => {});
    apiFetch<{ assignments: Assignment[] }>('/api/assignments')
      .then((r) => setAssignments(r.assignments))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(checklistKey(user.id));
      if (raw) setDone(JSON.parse(raw) as string[]);
    } catch {
      /* ignore malformed storage */
    }
  }, [user]);

  function toggle(itemId: string) {
    if (!user) return;
    setDone((prev) => {
      const next = prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId];
      try {
        localStorage.setItem(checklistKey(user.id), JSON.stringify(next));
      } catch {
        /* storage may be unavailable */
      }
      return next;
    });
  }

  const activePeriod = periods.find((p) => p.periodStatus === 'ACTIVE') ?? periods[0];
  const checklist = CHECKLISTS[roleKey];
  const completed = checklist.filter((item) => done.includes(item.id)).length;
  const profile = ROLE_PROFILES.find((r) => r.key === roleKey);

  const modules = useMemo(
    () => [
      { to: '/users', label: 'Personnel', icon: Users, roles: 'Admin, Instructor' },
      { to: '/offices', label: 'Offices', icon: Building2, roles: 'All roles' },
      { to: '/attendance', label: 'Attendance', icon: Clock, roles: 'All roles' },
      { to: '/tasks', label: 'Tasks & Merits', icon: ClipboardList, roles: 'All roles' },
      { to: '/approvals', label: 'Approvals', icon: CheckCircle2, roles: 'Instructor' },
      { to: '/evaluations', label: 'Evaluations', icon: Star, roles: 'All roles' },
      { to: '/periods', label: 'Periods', icon: CalendarClock, roles: 'Admin' },
      { to: '/audit-logs', label: 'Audit Trail', icon: ShieldCheck, roles: 'Admin' },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={profile?.portal}
        title={`Welcome, ${user?.cadetRank ? `${user.cadetRank} ` : ''}${user?.fullName ?? ''}`}
        description={`${user?.designatedPosition ?? 'ROTC Personnel'}${
          user?.campus ? ` · ${user.campus.campusName}` : ''
        }`}
        icon={LayoutDashboard}
        actions={
          <Link to="/guide" className="btn-secondary btn-sm">
            <BookOpen className="h-3.5 w-3.5" />
            Open system guide
          </Link>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">{profile?.label}</Badge>
          <Badge tone="slate">{user?.email}</Badge>
          <Badge tone="gold">3-min auto-lock active</Badge>
        </div>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active period"
          value={activePeriod ? activePeriod.periodName : '—'}
          hint={
            activePeriod
              ? `${activePeriod.academicYear} · ${activePeriod.semester} · ${activePeriod.requiredHours} hrs required`
              : 'No period configured yet'
          }
          icon={CalendarClock}
        />
        <StatCard
          label="Campuses"
          value={campuses.length}
          hint="Multi-campus scoping enabled"
          icon={Building2}
          tone="blue"
        />
        <StatCard
          label="Office assignments"
          value={assignments.length}
          hint="Within your visible scope"
          icon={Users}
          tone="gold"
        />
        <StatCard
          label="Your access"
          value={profile?.label ?? '—'}
          hint={profile?.accounts}
          icon={ShieldCheck}
          tone="slate"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* Checklist */}
        <SectionCard
          title="Your next steps"
          description={
            completed === checklist.length
              ? 'All steps complete for your role.'
              : `${completed} of ${checklist.length} complete`
          }
          icon={CheckCircle2}
          action={
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-700 transition-all"
                  style={{ width: `${(completed / checklist.length) * 100}%` }}
                />
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {Math.round((completed / checklist.length) * 100)}%
              </span>
            </div>
          }
          bodyClassName="p-2"
        >
          <ul className="divide-y divide-slate-100">
            {checklist.map((item) => {
              const isDone = done.includes(item.id);
              return (
                <li key={item.id} className="flex items-start gap-3 px-3 py-2.5">
                  <button
                    onClick={() => toggle(item.id)}
                    className="mt-0.5 shrink-0 text-brand-700 transition hover:scale-110"
                    aria-label={isDone ? `Mark ${item.label} incomplete` : `Mark ${item.label} complete`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <Circle className="h-5 w-5 text-slate-300" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[13px] font-semibold ${
                        isDone ? 'text-slate-400 line-through' : 'text-slate-800'
                      }`}
                    >
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500">{item.detail}</div>
                  </div>
                  <Link
                    to={item.to}
                    className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                  >
                    Open <ArrowRight className="h-3 w-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </SectionCard>

        {/* Capabilities */}
        <SectionCard
          title="What your role can do"
          description={profile?.short}
          icon={ShieldCheck}
        >
          <ul className="space-y-2">
            {profile?.canDo.map((item) => (
              <li key={item} className="flex gap-2 text-[13px] leading-relaxed text-slate-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                {item}
              </li>
            ))}
          </ul>
          {profile && profile.cannotDo.length > 0 && (
            <div className="mt-4 rounded-lg bg-slate-50 p-3">
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Not available to you
              </div>
              <ul className="space-y-1">
                {profile.cannotDo.map((item) => (
                  <li key={item} className="text-[11px] leading-relaxed text-slate-500">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Modules */}
      <SectionCard
        title="System modules"
        description="Every module is live. Items your role cannot access are hidden from the sidebar."
        icon={LayoutDashboard}
        bodyClassName="p-3"
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {modules.map((module) => {
            const Icon = module.icon;
            return (
              <Link
                key={module.to}
                to={module.to}
                className="group flex flex-col gap-1.5 rounded-lg border border-slate-200 p-3 transition hover:border-brand-300 hover:bg-brand-50"
              >
                <Icon className="h-4 w-4 text-brand-700" />
                <div className="text-[13px] font-semibold text-slate-800 group-hover:text-brand-900">
                  {module.label}
                </div>
                <div className="text-[10px] uppercase tracking-wide text-slate-400">
                  {module.roles}
                </div>
              </Link>
            );
          })}
        </div>
      </SectionCard>

      <Card className="flex flex-wrap items-center justify-between gap-3 bg-brand-50/60 p-4">
        <div className="flex items-start gap-2.5">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
          <div>
            <div className="text-[13px] font-semibold text-brand-900">
              New here? Read the system guide first.
            </div>
            <div className="text-xs text-brand-700/80">
              Roles, the full duty workflow, per-module steps, glossary and privacy rules.
            </div>
          </div>
        </div>
        <Link to="/guide" className="btn-primary btn-sm">
          Open guide <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </Card>
    </div>
  );
}
