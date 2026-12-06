import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckSquare, ClipboardCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  HelpPanel,
  PageHeader,
  TableWrap,
} from '../components/ui';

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
  const [searchParams] = useSearchParams();
  /**
   * Notification deep links arrive as /approvals?focus=<id>. The row is
   * highlighted and scrolled into view once, so a click from the bell lands on
   * the actual record instead of the top of a long queue.
   */
  const focusId = Number(searchParams.get('focus'));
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

  useEffect(() => {
    if (!Number.isInteger(focusId) || focusId <= 0) return;
    const el = document.getElementById(`duty-log-${focusId}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focusId, logs]);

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
      <PageHeader
        eyebrow="Verification"
        title="Duty Log Approvals"
        description="Approve duty logs individually or in bulk. Approving a log is what turns provisional hours into verified hours."
        icon={ClipboardCheck}
      >
        <HelpPanel
          steps={[
            {
              title: 'Review the pending queue',
              detail: 'Each row shows the personnel, office, computed hours and how many tasks were submitted.',
            },
            {
              title: 'Check batch eligibility',
              detail:
                'Logs without a time-out are marked Incomplete and cannot be batch-approved. Handle those individually.',
            },
            {
              title: 'Select the logs to approve',
              detail: 'Tick the checkboxes — the counter on the button shows how many are selected.',
            },
            {
              title: 'Add optional remarks and approve',
              detail: 'Remarks are stored with the approval and appear in the audit trail.',
            },
          ]}
          tips={[
            'Admin can view this queue, but approval is Instructor authority.',
            'Rejecting a log returns it to the Student OP for correction.',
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

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <input
          placeholder="Optional approval remarks (saved with the approval)…"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          className="input flex-1"
        />
        <Button onClick={handleBatchApprove} disabled={selected.length === 0}>
          <CheckSquare className="h-4 w-4" />
          Batch approve ({selected.length})
        </Button>
      </div>

      <TableWrap>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th>Select</th>
              <th>Date &amp; personnel</th>
              <th>Office</th>
              <th>Hours</th>
              <th>Tasks</th>
              <th>Individual</th>
            </tr>
          </thead>
          <tbody className="table-body">
            {logs.map((l) => (
              <tr
                key={l.id}
                id={`duty-log-${l.id}`}
                className={
                  l.id === focusId
                    ? 'bg-brand-50/70 shadow-[inset_3px_0_0_0_var(--color-brand-700)]'
                    : undefined
                }
              >
                <td>
                  <input
                    type="checkbox"
                    disabled={!l.batchEligible}
                    checked={selected.includes(l.id)}
                    onChange={() => toggle(l.id)}
                    className="h-4 w-4 accent-brand-800"
                    title={l.batchEligible ? 'Select for batch approval' : 'Incomplete (missing time-out)'}
                  />
                </td>
                <td>
                  <div className="font-medium text-slate-900">
                    {l.user.cadetRank ? `${l.user.cadetRank} ` : ''}
                    {l.user.fullName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {l.dutyDate.slice(0, 10)} · {l.attendanceMethod}
                  </div>
                </td>
                <td>
                  <Badge tone="slate">{l.assignment.office.officeCode}</Badge>
                </td>
                <td className="font-medium">
                  {l.batchEligible ? (
                    `${l.computedHours} hrs`
                  ) : (
                    <Badge tone="amber">Incomplete</Badge>
                  )}
                </td>
                <td className="text-xs text-slate-600">{l.dutyTasks.length} submitted</td>
                <td className="space-x-2 text-xs">
                  {l.batchEligible && (
                    <button
                      onClick={() => handleIndividual(l.id, 'APPROVED')}
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      Approve
                    </button>
                  )}
                  <button
                    onClick={() => handleIndividual(l.id, 'REJECTED')}
                    className="font-semibold text-red-700 hover:underline"
                  >
                    Reject
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {logs.length === 0 && (
          <EmptyState
            icon={ClipboardCheck}
            title="No pending duty logs"
            description="Every submitted log has been approved or rejected. New submissions will appear here."
          />
        )}
      </TableWrap>
    </div>
  );
}
