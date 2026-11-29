import { useEffect, useState } from 'react';
import { CheckSquare } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface PendingLog {
  id: number;
  dutyDate: string;
  timeIn: string;
  timeOut?: string | null;
  attendanceMethod: string;
  computedHours: number;
  batchEligible: boolean;
  user: { fullName: string; cadetRank?: string | null };
  assignment: { office: { officeCode: string } };
  dutyTasks: { id: number; taskDescription: string; completionStatus: string }[];
}

export function ApprovalsPage() {
  const [logs, setLogs] = useState<PendingLog[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [remarks, setRemarks] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadPending() {
    const res = await apiFetch<{ pendingLogs: PendingLog[] }>('/api/approvals/pending');
    setLogs(res.pendingLogs);
    setSelected([]);
  }

  useEffect(() => {
    loadPending().catch((err) => setError(err.message));
  }, []);

  function toggle(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleBatchApprove() {
    if (selected.length === 0) return;
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ approvedCount: number }>('/api/approvals/batch', {
        method: 'POST',
        body: JSON.stringify({ dutyLogIds: selected, remarks: remarks || undefined }),
      });
      setMessage(`Batch approved ${res.approvedCount} duty log(s).`);
      setRemarks('');
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch approval failed');
    }
  }

  async function handleIndividual(dutyLogId: number, approvalStatus: 'APPROVED' | 'REJECTED') {
    setError('');
    setMessage('');
    try {
      await apiFetch('/api/approvals/individual', {
        method: 'POST',
        body: JSON.stringify({ dutyLogId, approvalStatus, remarks: remarks || undefined }),
      });
      setMessage(`Duty log #${dutyLogId} ${approvalStatus.toLowerCase()}.`);
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Duty Log Approvals</h1>
        <p className="text-sm text-slate-500">
          Individual and batch digital verification. Incomplete logs without time-out are excluded from batch approval.
        </p>
      </div>

      {message && <div className="bg-green-50 border border-green-200 text-green-800 text-sm p-3 rounded-lg">{message}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">{error}</div>}

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <input
          placeholder="Optional approval remarks..."
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          className="flex-1 min-w-[200px] border border-slate-300 rounded-lg px-3 py-2 text-sm"
        />
        <button
          onClick={handleBatchApprove}
          disabled={selected.length === 0}
          className="inline-flex items-center gap-2 bg-green-800 hover:bg-green-900 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          <CheckSquare className="w-4 h-4" />
          Batch Approve ({selected.length})
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Select</th>
              <th className="px-4 py-3">Date &amp; Personnel</th>
              <th className="px-4 py-3">Office</th>
              <th className="px-4 py-3">Hours</th>
              <th className="px-4 py-3">Tasks</th>
              <th className="px-4 py-3">Individual</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    disabled={!l.batchEligible}
                    checked={selected.includes(l.id)}
                    onChange={() => toggle(l.id)}
                    title={l.batchEligible ? 'Select for batch approval' : 'Incomplete (missing time-out)'}
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium">
                    {l.user.cadetRank ? `${l.user.cadetRank} ` : ''}
                    {l.user.fullName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {l.dutyDate.slice(0, 10)} · {l.attendanceMethod}
                  </div>
                </td>
                <td className="px-4 py-3">{l.assignment.office.officeCode}</td>
                <td className="px-4 py-3 font-medium">
                  {l.batchEligible ? `${l.computedHours} hrs` : <span className="text-amber-700 text-xs">Incomplete</span>}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">{l.dutyTasks.length} submitted</td>
                <td className="px-4 py-3 space-x-2 text-xs">
                  {l.batchEligible && (
                    <button
                      onClick={() => handleIndividual(l.id, 'APPROVED')}
                      className="text-green-800 hover:underline font-medium"
                    >
                      Approve
                    </button>
                  )}
                  <button
                    onClick={() => handleIndividual(l.id, 'REJECTED')}
                    className="text-red-700 hover:underline font-medium"
                  >
                    Reject
                  </button>
                </td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No pending duty logs.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
