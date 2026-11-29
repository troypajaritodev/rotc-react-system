import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';

interface Period {
  id: number;
  academicYear: string;
  semester: string;
  periodName: string;
  requiredHours: number;
  startDate: string;
  endDate: string;
  periodStatus: string;
}

export function PeriodsPage() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('COMMANDANT', 'ADMIN_S1');
  const [periods, setPeriods] = useState<Period[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    academicYear: '2026-2027',
    semester: '2nd Semester',
    periodName: 'Finals',
    requiredHours: 72,
    startDate: '2027-01-15',
    endDate: '2027-05-20',
  });

  async function load() {
    const res = await apiFetch<{ periods: Period[] }>('/api/periods');
    setPeriods(res.periods);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/periods', {
        method: 'POST',
        body: JSON.stringify({ ...form, requiredHours: Number(form.requiredHours) }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create period');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Academic Periods</h1>
        <p className="text-sm text-slate-500">Configure semesters, midterm/finals, and required duty hours.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg">{error}</div>}

      {canCreate && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-semibold text-slate-900">Add Academic Period</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              placeholder="Academic Year"
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Semester"
              value={form.semester}
              onChange={(e) => setForm({ ...form, semester: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Period Name (e.g. Midterm, Finals)"
              value={form.periodName}
              onChange={(e) => setForm({ ...form, periodName: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              type="number"
              required
              placeholder="Required Hours"
              value={form.requiredHours}
              onChange={(e) => setForm({ ...form, requiredHours: Number(e.target.value) })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="bg-green-800 hover:bg-green-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            Save Period
          </button>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Academic Year</th>
              <th className="px-4 py-3">Semester / Period</th>
              <th className="px-4 py-3">Required Hours</th>
              <th className="px-4 py-3">Dates</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {periods.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-medium">{p.academicYear}</td>
                <td className="px-4 py-3">{p.semester} · {p.periodName}</td>
                <td className="px-4 py-3">{p.requiredHours} hrs</td>
                <td className="px-4 py-3 text-slate-600">
                  {p.startDate.slice(0, 10)} → {p.endDate.slice(0, 10)}
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    {p.periodStatus}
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
