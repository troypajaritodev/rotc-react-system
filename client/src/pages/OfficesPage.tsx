import React, { useEffect, useState } from 'react';
import { apiFetch, type Campus, type UserProfile } from '../lib/api';
import { useAuth } from '../app/AuthContext';

interface Office {
  id: number;
  officeCode: string;
  officeName: string;
  description?: string | null;
  campus: Campus;
}

interface Assignment {
  id: number;
  startDate: string;
  endDate?: string | null;
  assignmentStatus: string;
  user: { id: number; fullName: string; cadetRank?: string | null; studentId?: string | null };
  supervisor?: { id: number; fullName: string; cadetRank?: string | null } | null;
  office: Office;
}

export function OfficesPage() {
  const { hasRole } = useAuth();
  const canAssign = hasRole('COMMANDANT', 'ADMIN_S1', 'INSTRUCTOR');

  const [offices, setOffices] = useState<Office[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [supervisors, setSupervisors] = useState<UserProfile[]>([]);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    userId: '',
    officeId: '',
    supervisorId: '',
    startDate: new Date().toISOString().slice(0, 10),
  });

  async function loadData() {
    const [o, a] = await Promise.all([
      apiFetch<{ offices: Office[] }>('/api/offices'),
      apiFetch<{ assignments: Assignment[] }>('/api/assignments'),
    ]);
    setOffices(o.offices);
    setAssignments(a.assignments);

    if (canAssign) {
      const [s, sup] = await Promise.all([
        apiFetch<{ users: UserProfile[] }>('/api/users?role=STUDENT_OP'),
        apiFetch<{ users: UserProfile[] }>('/api/users?role=SUPERVISOR'),
      ]);
      setStudents(s.users);
      setSupervisors(sup.users);
    }
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, []);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/assignments', {
        method: 'POST',
        body: JSON.stringify({
          userId: Number(form.userId),
          officeId: Number(form.officeId),
          supervisorId: form.supervisorId ? Number(form.supervisorId) : undefined,
          startDate: form.startDate,
        }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">ROTC Offices &amp; Assignments</h1>
        <p className="text-sm text-slate-500">
          Office deployments across Commandant, S1, S2, S3, S4, and S7 units.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {offices.map((o) => (
          <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-green-100 text-green-900 text-xs font-bold">
                {o.officeCode}
              </span>
              <span className="text-[11px] text-slate-500">{o.campus.campusCode}</span>
            </div>
            <div className="mt-2 font-semibold text-sm text-slate-900">{o.officeName}</div>
            <div className="text-xs text-slate-500 mt-1">{o.description}</div>
          </div>
        ))}
      </div>

      {canAssign && (
        <form
          onSubmit={handleAssign}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <h2 className="font-semibold text-slate-900">Assign Student OP to Office</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <select
              required
              value={form.userId}
              onChange={(e) => setForm({ ...form, userId: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Select Student OP</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.cadetRank ? `${s.cadetRank} ` : ''}
                  {s.fullName}
                </option>
              ))}
            </select>
            <select
              required
              value={form.officeId}
              onChange={(e) => setForm({ ...form, officeId: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Select Office</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.officeCode} — {o.officeName}
                </option>
              ))}
            </select>
            <select
              value={form.supervisorId}
              onChange={(e) => setForm({ ...form, supervisorId: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Supervisor (Optional)</option>
              {supervisors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.cadetRank ? `${s.cadetRank} ` : ''}
                  {s.fullName}
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="bg-green-800 hover:bg-green-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            Assign Personnel
          </button>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Student OP</th>
              <th className="px-4 py-3">Office</th>
              <th className="px-4 py-3">Supervisor</th>
              <th className="px-4 py-3">Start Date</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {assignments.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {a.user.cadetRank ? `${a.user.cadetRank} ` : ''}
                  {a.user.fullName}
                </td>
                <td className="px-4 py-3 text-slate-700">
                  {a.office.officeCode} · {a.office.officeName}
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {a.supervisor ? `${a.supervisor.cadetRank ?? ''} ${a.supervisor.fullName}` : '—'}
                </td>
                <td className="px-4 py-3 text-slate-600">{a.startDate.slice(0, 10)}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    {a.assignmentStatus}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
