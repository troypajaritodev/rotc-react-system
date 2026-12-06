import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  Badge,
  Callout,
  EmptyState,
  HelpPanel,
  PageHeader,
  TableWrap,
} from '../components/ui';

interface AuditEntry {
  id: number;
  action: string;
  module: string;
  recordReference?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  user?: { fullName: string; email: string } | null;
}

const MODULE_TONE: Record<string, 'brand' | 'blue' | 'amber' | 'slate' | 'red'> = {
  AUTH: 'blue',
  USERS: 'brand',
  ATTENDANCE: 'amber',
  EVALUATIONS: 'red',
};

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ logs: AuditEntry[] }>('/api/audit-logs')
      .then((res) => setLogs(res.logs))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance"
        title="Audit Trail"
        description="An append-only record of logins, account changes and administrative actions. Nothing here can be edited or deleted."
        icon={ShieldCheck}
      >
        <HelpPanel
          steps={[
            {
              title: 'Read each entry top-down',
              detail: 'Newest events are listed with the actor, module, action and affected record.',
            },
            {
              title: 'Use the module tag to narrow your focus',
              detail: 'AUTH covers sign-ins, USERS covers account changes, EVALUATIONS covers scoring and release.',
            },
            {
              title: 'Trace a disputed record',
              detail: 'The reference column names the exact record, e.g. user:12 or evaluation:88.',
            },
          ]}
          tips={[
            'Use this trail to investigate disputed hours or unexpected account changes.',
            'Audit entries are written automatically — no action is required to maintain them.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Could not load the audit trail">
          {error}
        </Callout>
      )}

      <TableWrap>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th>Timestamp</th>
              <th>Actor</th>
              <th>Module</th>
              <th>Action</th>
              <th>Reference</th>
            </tr>
          </thead>
          <tbody className="table-body">
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="whitespace-nowrap text-xs text-slate-500">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td>
                  <div className="font-medium text-slate-900">
                    {log.user?.fullName ?? 'System'}
                  </div>
                  {log.user?.email && (
                    <div className="text-[11px] text-slate-400">{log.user.email}</div>
                  )}
                </td>
                <td>
                  <Badge tone={MODULE_TONE[log.module] ?? 'slate'}>{log.module}</Badge>
                </td>
                <td className="text-xs font-medium text-slate-700">{log.action}</td>
                <td className="font-mono text-[11px] text-slate-500">
                  {log.recordReference ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {logs.length === 0 && !error && (
          <EmptyState
            icon={ShieldCheck}
            title="No audit entries yet"
            description="Sign-ins and administrative actions will be recorded here automatically."
          />
        )}
      </TableWrap>
    </div>
  );
}
