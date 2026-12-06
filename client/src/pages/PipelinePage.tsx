import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CircleDashed,
  GitBranch,
  UserCog,
  UserCheck,
  GraduationCap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  Badge,
  Callout,
  EmptyState,
  HelpPanel,
  PageHeader,
  TableWrap,
} from '../components/ui';
import { useAuth } from '../app/AuthContext';
import { cn } from '../components/ui';

type StageKey = 'ASSIGNED' | 'DUTY' | 'TASKS' | 'APPROVED' | 'EVALUATED' | 'RELEASED';
type Owner = 'ADMIN_S1' | 'INSTRUCTOR' | 'STUDENT_OP';

interface Stage {
  key: StageKey;
  label: string;
  owner: Owner;
  ownerLabel: string;
  done: boolean;
  detail: string;
}

interface PipelineRow {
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
  nextAction: { label: string; owner: Owner; href: string };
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

interface PipelineResponse {
  rows: PipelineRow[];
  activePeriod: { id: number; periodName?: string; requiredHours: number } | null;
  requiredHours: number;
  summary: {
    total: number;
    complete: number;
    byOwner: Record<string, number>;
    byStage: Record<string, number>;
  };
  viewer: { isAdmin: boolean };
}

const OWNER_ICON: Record<Owner, React.ComponentType<{ className?: string }>> = {
  ADMIN_S1: UserCog,
  INSTRUCTOR: GraduationCap,
  STUDENT_OP: UserCheck,
};

const OWNER_TONE: Record<Owner, string> = {
  ADMIN_S1: 'bg-brand-50 text-brand-800 ring-brand-200',
  INSTRUCTOR: 'bg-sky-50 text-sky-800 ring-sky-200',
  STUDENT_OP: 'bg-amber-50 text-amber-800 ring-amber-200',
};

export function PipelinePage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN_S1');

  const [data, setData] = useState<PipelineResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [mine, setMine] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState<Owner | 'ALL'>('ALL');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = isAdmin && mine ? '?mine=true' : '';
    apiFetch<PipelineResponse>(`/api/pipeline${qs}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the pipeline');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, mine]);

  const rows = useMemo(() => {
    if (!data) return [];
    if (ownerFilter === 'ALL') return data.rows;
    return data.rows.filter(
      (r) => !r.blockedReason.startsWith('Complete') && r.nextAction.owner === ownerFilter,
    );
  }, [data, ownerFilter]);

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Duty Pipeline"
        description="Every Student OP on one line, from office assignment through to a released result. Each row names the stage it is stuck at and who has to move it."
        icon={GitBranch}
      >
        <HelpPanel
          steps={[
            {
              title: 'Read the chain left to right',
              detail:
                'Six stages in order: office assignment, duty recorded, accomplishments filed, hours approved, evaluation submitted, result released.',
            },
            {
              title: 'Find the first empty stage',
              detail:
                'That is the blocker. Anything to its right simply cannot start yet, so it is not a separate problem.',
            },
            {
              title: 'Follow the owner',
              detail:
                'A cadet cannot record duty without an office, and an Instructor cannot approve hours that were never filed. The owner column tells you whose desk the row is on.',
            },
            {
              title: 'Filter to your own desk',
              detail:
                'Use the owner filters at the top to see only the rows waiting on the Admin, on Instructors, or on the cadets themselves.',
            },
          ]}
          tips={[
            'A deactivated account blocks the chain at stage one — activate it before chasing duty logs.',
            'Instructors only see cadets they supervise; the Admin sees the whole roster.',
            'Hours counted here are verified hours only — pending logs are shown separately as provisional.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Could not load the pipeline">
          {error}
        </Callout>
      )}

      {data && !data.activePeriod && (
        <Callout tone="amber" title="No active academic period">
          Hours are measured against a default requirement of {data.requiredHours} until an Admin opens a
          period on the Periods page.
        </Callout>
      )}

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Cadets tracked
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</div>
            <div className="mt-0.5 text-xs text-slate-500">
              {summary.complete} complete
            </div>
          </div>
          {(['ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'] as Owner[]).map((owner) => {
            const Icon = OWNER_ICON[owner];
            const count = summary.byOwner[owner] ?? 0;
            const active = ownerFilter === owner;
            return (
              <button
                key={owner}
                type="button"
                onClick={() => setOwnerFilter(active ? 'ALL' : owner)}
                className={cn(
                  'card p-4 text-left transition hover:border-slate-300',
                  active && 'ring-2 ring-brand-600',
                )}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Icon className="h-3.5 w-3.5" />
                  Waiting on {owner === 'ADMIN_S1' ? 'Admin' : owner === 'INSTRUCTOR' ? 'Instructor' : 'Cadet'}
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">{count}</div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {active ? 'Showing these rows — click to clear' : 'Click to filter'}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMine((v) => !v)}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
              mine
                ? 'border-brand-700 bg-brand-800 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
            )}
          >
            {mine ? 'My advisees only' : 'Whole roster'}
          </button>
          {ownerFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setOwnerFilter('ALL')}
              className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Clear owner filter
            </button>
          )}
        </div>
      )}

      <TableWrap>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th>Student OP</th>
              <th>Progress</th>
              <th>Stuck at</th>
              <th>Next action</th>
              <th>Hours</th>
            </tr>
          </thead>
          <tbody className="table-body">
            {rows.map((row) => {
              const complete = row.blockedReason.startsWith('Complete');
              const OwnerIcon = OWNER_ICON[row.nextAction.owner];
              return (
                <tr key={row.student.id} className={complete ? 'bg-emerald-50/40' : undefined}>
                  <td className="align-top">
                    <div className="font-medium text-slate-900">
                      {row.student.cadetRank ? `${row.student.cadetRank} ` : ''}
                      {row.student.fullName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {row.office ? `${row.office.officeCode} · ${row.office.officeName}` : 'No office'}
                    </div>
                    {row.supervisor && (
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Sup: {row.supervisor.cadetRank ?? ''} {row.supervisor.fullName}
                      </div>
                    )}
                  </td>
                  <td className="align-top">
                    <div className="flex flex-wrap items-center gap-1">
                      {row.stages.map((stage, i) => (
                        <span key={stage.key} className="flex items-center gap-1">
                          {i > 0 && <span className="text-[10px] text-slate-300">›</span>}
                          <span
                            title={`${stage.label} — ${stage.ownerLabel}${stage.detail ? ` (${stage.detail})` : ''}`}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] font-medium',
                              stage.done
                                ? 'bg-emerald-50 text-emerald-800'
                                : stage.key === row.blockedAt
                                  ? 'bg-red-50 text-red-800 ring-1 ring-red-200'
                                  : 'bg-slate-50 text-slate-400',
                            )}
                          >
                            {stage.done ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <CircleDashed className="h-3 w-3" />
                            )}
                            {stage.label.split(' ')[0]}
                          </span>
                        </span>
                      ))}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {row.stages.find((s) => s.key === 'APPROVED')?.detail}
                    </div>
                  </td>
                  <td className="align-top">
                    {complete ? (
                      <Badge tone="brand">Complete</Badge>
                    ) : (
                      <span className="text-xs leading-relaxed text-slate-600">{row.blockedReason}</span>
                    )}
                  </td>
                  <td className="align-top">
                    {complete ? (
                      <span className="text-xs text-slate-400">Nothing outstanding</span>
                    ) : (
                      <Link
                        to={row.nextAction.href}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-800 transition hover:bg-brand-50"
                      >
                        {row.nextAction.label}
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                    {!complete && (
                      <span
                        className={cn(
                          'mt-1 flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1',
                          OWNER_TONE[row.nextAction.owner],
                        )}
                      >
                        <OwnerIcon className="h-3 w-3" />
                        {row.nextAction.owner === 'ADMIN_S1'
                          ? 'Admin'
                          : row.nextAction.owner === 'INSTRUCTOR'
                            ? 'Instructor'
                            : 'Cadet'}
                      </span>
                    )}
                  </td>
                  <td className="align-top text-xs">
                    <div className="font-semibold text-slate-900">
                      {row.stats.verifiedHours} / {row.stats.requiredHours} hrs
                    </div>
                    {row.stats.provisionalHours > 0 && (
                      <div className="text-amber-700">+{row.stats.provisionalHours} pending</div>
                    )}
                    {row.stats.openCorrections > 0 && (
                      <div className="text-sky-700">{row.stats.openCorrections} correction(s)</div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <EmptyState
            icon={GitBranch}
            title={data && data.rows.length > 0 ? 'No rows match this filter' : 'No Student OPs yet'}
            description={
              data && data.rows.length > 0
                ? 'Clear the owner filter to see the rest of the roster.'
                : 'Once Student OPs are created and assigned to offices, their progress appears here.'
            }
          />
        )}
        {loading && <p className="px-4 py-8 text-center text-xs text-slate-400">Loading pipeline…</p>}
      </TableWrap>
    </div>
  );
}
