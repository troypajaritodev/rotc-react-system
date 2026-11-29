import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface AuditEntry {
  id: number;
  action: string;
  module: string;
  recordReference?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  user?: { fullName: string; email: string } | null;
}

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
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Audit Trail</h1>
        <p className="text-sm text-slate-500">Traceable log of logins, account changes, and administrative actions.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg">{error}</div>}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Module</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {log.user?.fullName ?? 'System'}
                </td>
                <td className="px-4 py-3 text-xs font-semibold text-slate-600">{log.module}</td>
                <td className="px-4 py-3 text-xs">{log.action}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{log.recordReference ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
