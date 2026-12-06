import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert, Star } from 'lucide-react';
import { apiFetch, type UserProfile } from '../lib/api';
import { useAuth } from '../app/AuthContext';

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

export function EvaluationsPage() {
  const { hasRole } = useAuth();
  const isEvaluator = hasRole('COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR');
  const isCommandant = hasRole('COMMANDANT');
  const isStudent = hasRole('STUDENT_OP') && !isEvaluator;

  // Anti-shoulder-surfing: scores masked by default
  const [maskScores, setMaskScores] = useState(true);
  const [criteria, setCriteria] = useState<Criteria[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [myResults, setMyResults] = useState<StudentResult[]>([]);

  const [studentOpId, setStudentOpId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [remarks, setRemarks] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadAll() {
    if (isStudent) {
      const res = await apiFetch<{ results: StudentResult[] }>('/api/evaluations/my-results');
      setMyResults(res.results);
      return;
    }

    if (isEvaluator) {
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Confidential Evaluation</h1>
          <p className="text-sm text-slate-500">
            RA 10173 compliant evaluation portal with evaluator anonymization &amp; shared-PC privacy.
          </p>
        </div>

        {isEvaluator && (
          <button
            type="button"
            onClick={() => setMaskScores(!maskScores)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {maskScores ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {maskScores ? 'Reveal Scores (***)' : 'Mask Scores'}
          </button>
        )}
      </div>

      {message && <div className="bg-green-50 border border-green-200 text-green-800 text-sm p-3 rounded-lg">{message}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">{error}</div>}

      {/* Student OP View */}
      {isStudent && (
        <div className="space-y-4">
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-xs text-green-900 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>
              In compliance with RA 10173, only your Commandant-released final numerical scores and
              status classifications are displayed. Evaluator identities and confidential remarks are
              strictly protected.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myResults.map((r) => (
              <div key={r.period.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <div className="text-xs text-slate-500">
                  {r.period.academicYear} · {r.period.semester} · {r.period.periodName}
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="text-3xl font-extrabold text-green-900">{r.finalScore}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-800">
                    {r.statusLabel}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-2">
                  Released: {new Date(r.releasedAt).toLocaleDateString()}
                </div>
              </div>
            ))}
            {myResults.length === 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">
                No released evaluation results yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Evaluator Form (Mobile-First) */}
      {isEvaluator && (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Star className="w-4 h-4 text-green-700" />
            Submit Confidential Evaluation
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              required
              value={studentOpId}
              onChange={(e) => setStudentOpId(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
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
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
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
                    {c.criteriaName} <span className="text-xs text-green-800">({c.weightPercentage}%)</span>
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
                          ? 'bg-green-800 text-white'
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
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />

          <button
            type="submit"
            className="inline-flex items-center gap-2 bg-green-800 hover:bg-green-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            <Lock className="w-4 h-4" />
            Submit &amp; Lock Evaluation
          </button>
        </form>
      )}

      {/* Evaluations List */}
      {isEvaluator && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Student OP</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Evaluator</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Status</th>
                {isCommandant && <th className="px-4 py-3">Release</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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
                  {isCommandant && (
                    <td className="px-4 py-3">
                      {ev.evaluationStatus === 'LOCKED' && (
                        <button
                          onClick={() => handleRelease(ev.studentOpId, ev.periodId)}
                          className="text-xs text-green-800 hover:underline font-medium"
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
