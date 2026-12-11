import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert, Star } from 'lucide-react';
import { apiFetch, type UserProfile } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import { Callout, HelpPanel, PageHeader, StatusBadge } from '../components/ui';

interface Criteria {
  id: number;
  criteriaName: string;
  weightPercentage: number;
  description?: string | null;
  ratingScale: number;
}

interface Period {
  id: number;
  academicYear: string;
  semester: string;
  periodName: string;
}

interface EvaluationItem {
  id: number;
  studentOpId: number;
  periodId: number;
  totalScore: number;
  confidentialRemarks?: string | null;
  evaluationStatus: string;
  submittedAt: string;
  studentOp: { id: number; fullName: string; cadetRank?: string | null };
  evaluator: { id: number; fullName: string; cadetRank?: string | null };
  period: Period;
}

interface StudentResult {
  period: Period;
  finalScore: number;
  statusLabel: string;
  releasedAt: string;
}

interface SupervisorInfo {
  assignedInstructor: {
    id: number;
    fullName: string;
    cadetRank?: string | null;
    designatedPosition?: string | null;
  } | null;
  office: { officeCode: string; officeName: string } | null;
  periods: Period[];
}

export function EvaluationsPage() {
  const { hasRole } = useAuth();
  // Instructors author evaluations; the single Admin oversees and releases them.
  const canSubmitEvaluation = hasRole('INSTRUCTOR');
  const canViewEvaluations = hasRole('INSTRUCTOR', 'ADMIN_S1');
  const isReleaser = hasRole('ADMIN_S1');
  const isStudent = hasRole('STUDENT_OP') && !canViewEvaluations;

  // Anti-shoulder-surfing: scores masked by default
  const [maskScores, setMaskScores] = useState(true);
  const [criteria, setCriteria] = useState<Criteria[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [myResults, setMyResults] = useState<StudentResult[]>([]);
  const [supervisorInfo, setSupervisorInfo] = useState<SupervisorInfo | null>(null);
  const [requestPeriodId, setRequestPeriodId] = useState('');

  const [studentOpId, setStudentOpId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [remarks, setRemarks] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadAll() {
    if (isStudent) {
      const [res, supRes] = await Promise.all([
        apiFetch<{ results: StudentResult[] }>('/api/evaluations/my-results'),
        apiFetch<SupervisorInfo>('/api/evaluations/my-supervisor'),
      ]);
      setMyResults(res.results);
      setSupervisorInfo(supRes);
      if (!requestPeriodId && supRes.periods[0]) {
        setRequestPeriodId(String(supRes.periods[0].id));
      }
      return;
    }

    if (canViewEvaluations) {
      const [cRes, pRes, uRes, eRes] = await Promise.all([
        apiFetch<{ criteria: Criteria[] }>('/api/evaluations/criteria'),
        apiFetch<{ periods: Period[] }>('/api/periods'),
        apiFetch<{ users: UserProfile[] }>('/api/users?role=STUDENT_OP'),
        apiFetch<{ evaluations: EvaluationItem[] }>('/api/evaluations'),
      ]);
      setCriteria(cRes.criteria);
      setPeriods(pRes.periods);
      setStudents(uRes.users);
      setEvaluations(eRes.evaluations);
      if (!periodId && pRes.periods[0]) setPeriodId(String(pRes.periods[0].id));
      if (!studentOpId && uRes.users[0]) setStudentOpId(String(uRes.users[0].id));
      const defaultRatings: Record<number, number> = {};
      for (const cr of cRes.criteria) {
        defaultRatings[cr.id] = ratings[cr.id] ?? 5;
      }
      setRatings(defaultRatings);
    }
  }

  useEffect(() => {
    loadAll().catch((err) => setError(err.message));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiFetch('/api/evaluations/submit', {
        method: 'POST',
        body: JSON.stringify({
          studentOpId: Number(studentOpId),
          periodId: Number(periodId),
          confidentialRemarks: remarks || undefined,
          ratings: criteria.map((c) => ({
            criteriaId: c.id,
            rating: ratings[c.id] ?? 5,
          })),
        }),
      });
      setRemarks('');
      setMessage('Confidential evaluation submitted and locked.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    }
  }

  async function handleRequestEvaluation() {
    if (!requestPeriodId) return;
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ message: string }>('/api/evaluations/request', {
        method: 'POST',
        body: JSON.stringify({ periodId: Number(requestPeriodId) }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request evaluation');
    }
  }

  async function handleRelease(sId: number, pId: number) {
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ releasedCount: number }>('/api/evaluations/release', {
        method: 'POST',
        body: JSON.stringify({ studentOpId: sId, periodId: pId }),
      });
      setMessage(`Released ${res.releasedCount} evaluation(s) to Student OP.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Release failed');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance"
        title="Confidential Evaluation"
        description="Weighted, RA 10173-compliant scoring with evaluator anonymization and shared-workstation privacy."
        icon={Star}
        actions={
          canViewEvaluations ? (
            <button
              type="button"
              onClick={() => setMaskScores(!maskScores)}
              className="btn-secondary btn-sm"
            >
              {maskScores ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {maskScores ? 'Reveal scores' : 'Mask scores'}
            </button>
          ) : undefined
        }
      >
        <HelpPanel
          steps={[
            {
              title: canSubmitEvaluation
                ? 'Choose the Student OP and period'
                : canViewEvaluations
                ? 'Review submissions for the period'
                : 'Wait for your result to be released',
              detail: canSubmitEvaluation
                ? 'Each evaluator scores independently — multiple evaluators are averaged at release.'
                : canViewEvaluations
                ? 'Admin sees every submission; Instructors see only their own.'
                : 'Only the final score and rating label are shown to you — never remarks or evaluator identity.',
            },
            {
              title: canSubmitEvaluation ? 'Rate every criterion' : 'Releasing is Admin-only',
              detail: canSubmitEvaluation
                ? 'Ratings run 1–5 against weighted criteria that total 100%.'
                : 'Release publishes the averaged final score to the Student OP for that period.',
            },
            {
              title: 'Submitting locks the evaluation',
              detail:
                'A locked evaluation cannot be edited and duplicate submissions are rejected — review before submitting.',
            },
          ]}
          tips={[
            'Scores are masked by default to prevent shoulder-surfing on shared machines.',
            'Confidential remarks never reach the Student OP, even after release.',
            'Instructors cannot release results; that authority sits with the single Admin.',
          ]}
        />
      </PageHeader>

      {message && (
        <Callout tone="brand" title="Done">
          {message}
        </Callout>
      )}
      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}

      {/* Student OP View */}
      {isStudent && (
        <div className="space-y-4">
          <Callout tone="blue" icon={ShieldAlert} title="Your privacy is protected">
            Under RA 10173, only your Admin-released final numerical score and rating label are shown.
            Evaluator identities and confidential remarks stay hidden.
          </Callout>

          {supervisorInfo && (
            <div className="card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900 text-sm">
                    Request Evaluation from Your Assigned Instructor
                  </h2>
                  <p className="text-xs text-slate-500">
                    Assigned Instructor:{' '}
                    <strong>
                      {supervisorInfo.assignedInstructor
                        ? `${supervisorInfo.assignedInstructor.cadetRank ?? ''} ${supervisorInfo.assignedInstructor.fullName}`.trim()
                        : 'Not assigned yet'}
                    </strong>
                    {supervisorInfo.office ? ` · ${supervisorInfo.office.officeCode}` : ''}
                  </p>
                </div>
              </div>
              {supervisorInfo.assignedInstructor && supervisorInfo.periods.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <select
                    value={requestPeriodId}
                    onChange={(e) => setRequestPeriodId(e.target.value)}
                    className="input max-w-xs"
                  >
                    {supervisorInfo.periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.academicYear} · {p.periodName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleRequestEvaluation}
                    className="bg-brand-800 hover:bg-brand-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    Request Evaluation (Pa-Rate)
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myResults.map((r) => (
              <div key={r.period.id} className="card p-5">
                <div className="text-xs text-slate-500">
                  {r.period.academicYear} · {r.period.semester} · {r.period.periodName}
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="text-3xl font-extrabold text-brand-900">{r.finalScore}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-100 text-brand-800">
                    {r.statusLabel}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-2">
                  Released: {new Date(r.releasedAt).toLocaleDateString()}
                </div>
              </div>
            ))}
            {myResults.length === 0 && (
              <div className="card p-6 text-sm text-slate-500">
                No released evaluation results yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Evaluator Form (Mobile-First) */}
      {canSubmitEvaluation && (
        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Star className="w-4 h-4 text-brand-700" />
            Submit Confidential Evaluation
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              required
              value={studentOpId}
              onChange={(e) => setStudentOpId(e.target.value)}
              className="input"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.cadetRank ? `${s.cadetRank} ` : ''}
                  {s.fullName}
                </option>
              ))}
            </select>
            <select
              required
              value={periodId}
              onChange={(e) => setPeriodId(e.target.value)}
              className="input"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.academicYear} · {p.periodName}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {criteria.map((c) => (
              <div key={c.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-sm text-slate-900">
                    {c.criteriaName} <span className="text-xs text-brand-800">({c.weightPercentage}%)</span>
                  </div>
                  <div className="text-xs text-slate-500">{c.description}</div>
                </div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRatings({ ...ratings, [c.id]: val })}
                      className={`w-9 h-9 rounded-lg text-sm font-bold transition ${
                        ratings[c.id] === val
                          ? 'bg-brand-800 text-white'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {maskScores ? '*' : val}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <textarea
            rows={2}
            placeholder="Confidential remarks (hidden from Student OP)..."
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className="w-full input"
          />

          <button
            type="submit"
            className="inline-flex items-center gap-2 btn-primary"
          >
            <Lock className="w-4 h-4" />
            Submit &amp; Lock Evaluation
          </button>
        </form>
      )}

      {/* Evaluations List */}
      {canViewEvaluations && (
        <div className="table-wrap">
          <table className="table-base">
            <thead className="table-head">
              <tr>
                <th className="px-4 py-3">Student OP</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Evaluator</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Status</th>
                {isReleaser && <th className="px-4 py-3">Release</th>}
              </tr>
            </thead>
            <tbody className="table-body">
              {evaluations.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-3 font-medium">
                    {ev.studentOp.cadetRank ? `${ev.studentOp.cadetRank} ` : ''}
                    {ev.studentOp.fullName}
                  </td>
                  <td className="px-4 py-3 text-xs">{ev.period.periodName}</td>
                  <td className="px-4 py-3 text-xs">{ev.evaluator.fullName}</td>
                  <td className="px-4 py-3 font-bold">
                    {maskScores ? '***' : `${ev.totalScore}%`}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                      {ev.evaluationStatus}
                    </span>
                  </td>
                  {isReleaser && (
                    <td className="px-4 py-3">
                      {ev.evaluationStatus === 'LOCKED' && (
                        <button
                          onClick={() => handleRelease(ev.studentOpId, ev.periodId)}
                          className="text-xs text-brand-800 hover:underline font-medium"
                        >
                          Release Results
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
