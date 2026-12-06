import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, ClipboardList } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import { Badge, Callout, HelpPanel, PageHeader, StatusBadge } from '../components/ui';

interface TaskPreset {
  id: number;
  taskName: string;
  office: { officeCode: string };
}

interface DutyLogOption {
  id: number;
  dutyDate: string;
  assignment: { office: { officeCode: string } };
}

interface TaskVerification {
  id: number;
  verificationStatus: string;
  remarks?: string | null;
  verifiedAt: string;
  verifier: { id: number; fullName: string; cadetRank?: string | null };
}

interface DutyTask {
  id: number;
  taskDescription: string;
  completionStatus: string;
  submittedAt: string;
  taskPreset?: { taskName: string } | null;
  /** Newest first — the first entry is the decision currently in force. */
  verifications?: TaskVerification[];
  dutyLog: {
    dutyDate: string;
    user: { fullName: string; cadetRank?: string | null };
    assignment: { office: { officeCode: string } };
  };
}

interface MeritLog {
  id: number;
  cadetStudentId: string;
  recordType: 'MERIT' | 'DEMERIT';
  points: number;
  reason: string;
  status: string;
  encoder: { fullName: string };
}

export function TasksPage() {
  const { hasRole } = useAuth();
  const canVerify = hasRole('INSTRUCTOR');
  const canSubmit = hasRole('STUDENT_OP', 'ADMIN_S1');

  const [presets, setPresets] = useState<TaskPreset[]>([]);
  const [logs, setLogs] = useState<DutyLogOption[]>([]);
  const [tasks, setTasks] = useState<DutyTask[]>([]);
  const [merits, setMerits] = useState<MeritLog[]>([]);
  const [error, setError] = useState('');

  const [taskForm, setTaskForm] = useState({
    dutyLogId: '',
    taskPresetId: '',
    taskDescription: '',
  });

  const [meritForm, setMeritForm] = useState({
    dutyLogId: '',
    cadetStudentId: '',
    recordType: 'MERIT' as 'MERIT' | 'DEMERIT',
    points: 5,
    reason: '',
  });

  async function loadAll() {
    const [p, l, t, m] = await Promise.all([
      apiFetch<{ presets: TaskPreset[] }>('/api/tasks/presets'),
      apiFetch<{ logs: DutyLogOption[] }>('/api/attendance/logs'),
      apiFetch<{ tasks: DutyTask[] }>('/api/tasks'),
      apiFetch<{ merits: MeritLog[] }>('/api/tasks/merits'),
    ]);
    setPresets(p.presets);
    setLogs(l.logs);
    setTasks(t.tasks);
    setMerits(m.merits);
    if (!taskForm.dutyLogId && l.logs[0]) {
      setTaskForm((prev) => ({ ...prev, dutyLogId: String(l.logs[0].id) }));
      setMeritForm((prev) => ({ ...prev, dutyLogId: String(l.logs[0].id) }));
    }
  }

  useEffect(() => {
    loadAll().catch((err) => setError(err.message));
  }, []);

  async function handleTaskSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          dutyLogId: Number(taskForm.dutyLogId),
          taskPresetId: taskForm.taskPresetId ? Number(taskForm.taskPresetId) : null,
          taskDescription: taskForm.taskDescription,
        }),
      });
      setTaskForm({ ...taskForm, taskDescription: '' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit task');
    }
  }

  /**
   * Returning an entry without a reason is the single most common support
   * request on this page: the cadet sees REVISION_NEEDED and has no idea what
   * to fix. Ask for it up front for the two non-approving outcomes.
   */
  async function handleVerifyTask(id: number, verificationStatus: 'VERIFIED' | 'REVISION_NEEDED' | 'REJECTED') {
    setError('');
    let remarks: string | undefined;
    if (verificationStatus !== 'VERIFIED') {
      const reason = window.prompt(
        verificationStatus === 'REVISION_NEEDED'
          ? 'What should the cadet fix? This reason is shown to them.'
          : 'Why is this entry rejected? This reason is shown to the cadet.',
      );
      if (reason === null) return; // cancelled
      if (!reason.trim()) {
        setError('A reason is required so the cadet knows what to do next.');
        return;
      }
      remarks = reason.trim();
    }
    try {
      await apiFetch(`/api/tasks/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus, remarks }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the verification');
    }
  }

  async function handleMeritSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/tasks/merits', {
        method: 'POST',
        body: JSON.stringify({
          ...meritForm,
          dutyLogId: Number(meritForm.dutyLogId),
          points: Number(meritForm.points),
        }),
      });
      setMeritForm({ ...meritForm, cadetStudentId: '', reason: '' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to encode merit/demerit');
    }
  }

  async function handleVerifyMerit(id: number, status: 'VERIFIED' | 'REJECTED') {
    await apiFetch(`/api/tasks/merits/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Tasks & Merit/Demerit Logs"
        description="Daily office accomplishments, Instructor verification, and structured merit or demerit records."
        icon={ClipboardList}
      >
        <HelpPanel
          steps={[
            {
              title: canSubmit ? 'Pick the duty log first' : 'Review what was submitted',
              detail: canSubmit
                ? 'Every accomplishment must attach to an existing duty log for that day.'
                : 'Submitted tasks are listed below, awaiting verification.',
            },
            {
              title: canSubmit ? 'Describe the work' : 'Verify or return each entry',
              detail: canSubmit
                ? 'Choose an office task preset or write a custom description, then submit.'
                : 'Unverified tasks do not count toward the duty record. Return unclear entries with a reason.',
            },
            {
              title: 'Log merits or demerits',
              detail:
                'Entries carry points and a reason and must be verified before they are official.',
            },
          ]}
          tips={[
            'Write specific accomplishments — vague entries are usually returned for revision.',
            'A merit or demerit entry always references the duty log it arose from.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {canSubmit && (
          <form onSubmit={handleTaskSubmit} className="card p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <ClipboardList className="w-4 h-4 text-brand-700" />
              Submit Daily Accomplishment
            </div>
            <select
              required
              value={taskForm.dutyLogId}
              onChange={(e) => setTaskForm({ ...taskForm, dutyLogId: e.target.value })}
              className="w-full input"
            >
              <option value="">Select Duty Log</option>
              {logs.map((l) => (
                <option key={l.id} value={l.id}>
                  #{l.id} · {l.dutyDate.slice(0, 10)} ({l.assignment.office.officeCode})
                </option>
              ))}
            </select>
            <select
              value={taskForm.taskPresetId}
              onChange={(e) => setTaskForm({ ...taskForm, taskPresetId: e.target.value })}
              className="w-full input"
            >
              <option value="">Custom Task (or choose preset)</option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.office.officeCode}] {p.taskName}
                </option>
              ))}
            </select>
            <textarea
              required
              rows={2}
              placeholder="Accomplishment details..."
              value={taskForm.taskDescription}
              onChange={(e) => setTaskForm({ ...taskForm, taskDescription: e.target.value })}
              className="w-full input"
            />
            <button type="submit" className="btn-primary">
              Submit Accomplishment
            </button>
          </form>
        )}

        <form onSubmit={handleMeritSubmit} className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Award className="w-4 h-4 text-brand-700" />
            Encode Cadet Merit / Demerit
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              required
              value={meritForm.dutyLogId}
              onChange={(e) => setMeritForm({ ...meritForm, dutyLogId: e.target.value })}
              className="input"
            >
              <option value="">Select Duty Log</option>
              {logs.map((l) => (
                <option key={l.id} value={l.id}>
                  Log #{l.id} ({l.dutyDate.slice(0, 10)})
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Cadet Student ID"
              value={meritForm.cadetStudentId}
              onChange={(e) => setMeritForm({ ...meritForm, cadetStudentId: e.target.value })}
              className="input"
            />
            <select
              value={meritForm.recordType}
              onChange={(e) => setMeritForm({ ...meritForm, recordType: e.target.value as 'MERIT' | 'DEMERIT' })}
              className="input"
            >
              <option value="MERIT">MERIT</option>
              <option value="DEMERIT">DEMERIT</option>
            </select>
            <input
              type="number"
              min={1}
              max={100}
              required
              value={meritForm.points}
              onChange={(e) => setMeritForm({ ...meritForm, points: Number(e.target.value) })}
              className="input"
            />
          </div>
          <input
            required
            placeholder="Reason"
            value={meritForm.reason}
            onChange={(e) => setMeritForm({ ...meritForm, reason: e.target.value })}
            className="w-full input"
          />
          <button type="submit" className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium">
            Encode Record
          </button>
        </form>
      </div>

      {/* Tasks List */}
      <div className="table-wrap">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-brand-700" /> Submitted Accomplishments
        </div>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-3">Personnel</th>
              <th className="px-4 py-3">Office / Date</th>
              <th className="px-4 py-3">Accomplishment</th>
              <th className="px-4 py-3">Status</th>
              {canVerify && <th className="px-4 py-3">Verify</th>}
            </tr>
          </thead>
          <tbody className="table-body">
            {tasks.map((t) => {
              /**
               * Show the decision that is actually in force. completionStatus
               * alone told the cadet "REVISION_NEEDED" with no explanation,
               * which is why the latest verification's remarks are surfaced.
               */
              const decision = t.verifications?.[0];
              const returned =
                decision &&
                (decision.verificationStatus === 'REVISION_NEEDED' ||
                  decision.verificationStatus === 'REJECTED');
              return (
              <tr key={t.id}>
                <td className="px-4 py-3 font-medium">
                  {t.dutyLog.user.cadetRank ? `${t.dutyLog.user.cadetRank} ` : ''}
                  {t.dutyLog.user.fullName}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {t.dutyLog.assignment.office.officeCode} · {t.dutyLog.dutyDate.slice(0, 10)}
                </td>
                <td className="px-4 py-3">
                  {t.taskPreset && <div className="text-xs font-semibold text-brand-800">{t.taskPreset.taskName}</div>}
                  <div className="text-slate-700">{t.taskDescription}</div>
                  {returned && (
                    <div className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs leading-relaxed text-amber-900">
                      <span className="font-semibold">
                        {decision.verificationStatus === 'REJECTED' ? 'Rejected' : 'Returned for revision'}
                        {decision.verifier ? ` by ${decision.verifier.fullName}` : ''}:
                      </span>{' '}
                      {decision.remarks || 'No reason was recorded. Ask your Instructor before resubmitting.'}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                    {t.completionStatus}
                  </span>
                </td>
                {canVerify && (
                  <td className="px-4 py-3 space-x-2 text-xs">
                    <button onClick={() => handleVerifyTask(t.id, 'VERIFIED')} className="text-brand-800 hover:underline font-medium">
                      Verify
                    </button>
                    <button onClick={() => handleVerifyTask(t.id, 'REVISION_NEEDED')} className="text-amber-700 hover:underline font-medium">
                      Revise
                    </button>
                    <button onClick={() => handleVerifyTask(t.id, 'REJECTED')} className="text-red-700 hover:underline font-medium">
                      Reject
                    </button>
                  </td>
                )}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Merits List */}
      <div className="table-wrap">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm">
          Merit &amp; Demerit Records
        </div>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-3">Cadet ID</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Points</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Status</th>
              {canVerify && <th className="px-4 py-3">Verify</th>}
            </tr>
          </thead>
          <tbody className="table-body">
            {merits.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 font-medium">{m.cadetStudentId}</td>
                <td className="px-4 py-3 text-xs font-bold">{m.recordType}</td>
                <td className="px-4 py-3">{m.points}</td>
                <td className="px-4 py-3">{m.reason}</td>
                <td className="px-4 py-3 text-xs">{m.status}</td>
                {canVerify && (
                  <td className="px-4 py-3 space-x-2 text-xs">
                    {m.status === 'PENDING' && (
                      <>
                        <button onClick={() => handleVerifyMerit(m.id, 'VERIFIED')} className="text-brand-800 hover:underline font-medium">
                          Verify
                        </button>
                        <button onClick={() => handleVerifyMerit(m.id, 'REJECTED')} className="text-red-700 hover:underline font-medium">
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
