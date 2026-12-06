import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { apiFetch, type Campus, type UserProfile } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Field,
  HelpPanel,
  PageHeader,
  StatusBadge,
  TableWrap,
} from '../components/ui';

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
  const canAssign = hasRole('ADMIN_S1');

  const [offices, setOffices] = useState<Office[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    userId: '',
    officeId: '',
    supervisorId: '',
    startDate: new Date().toISOString().slice(0, 10),
  });

  /**
   * The office supervisor is a senior Student OP, not the Tactical Instructor:
   * cadet officers run the S1/S2/S3 offices day to day. Instructors keep the
   * verification authority, but they are not assigned per office here.
   */
  const supervisorOptions = students.filter((s) => String(s.id) !== form.userId);

  async function loadData() {
    const [o, a] = await Promise.all([
      apiFetch<{ offices: Office[] }>('/api/offices'),
      apiFetch<{ assignments: Assignment[] }>('/api/assignments'),
    ]);
    setOffices(o.offices);
    setAssignments(a.assignments);

    if (canAssign) {
      const s = await apiFetch<{ users: UserProfile[] }>('/api/users?role=STUDENT_OP');
      setStudents(s.users);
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
      <PageHeader
        eyebrow="Personnel"
        title="Offices & Assignments"
        description="Office deployments across the S1, S2, S3, S4 and S7 units. The Admin places each Student OP in an office; assignments decide which records each person can see."
        icon={Building2}
      >
        <HelpPanel
          steps={[
            {
              title: 'Review the office cards',
              detail: 'Each card is an office with its code (used in attendance and reports) and campus.',
            },
            {
              title: 'Assign a Student OP',
              detail: 'Pick the Student OP, the office, the supervising Student OP and a start date.',
            },
            {
              title: 'Pick a senior cadet as supervisor',
              detail:
                'The supervisor list contains Student OPs only — never instructors. Instructors still verify duty from the Approvals page.',
            },
            {
              title: 'Avoid overlapping active assignments',
              detail: 'A Student OP cannot hold two active assignments at once — end the previous one first.',
            },
          ]}
          tips={[
            'Only the Admin creates offices, duty schedules and assignments.',
            'Assignments scope visibility: personnel only see records within their assigned office.',
            'Instructors are assigned to Student OPs from the Personnel page, not here.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {offices.map((o) => (
          <div key={o.id} className="card card-lift p-4">
            <div className="flex items-center justify-between">
              <Badge tone="brand">{o.officeCode}</Badge>
              <span className="text-[11px] font-medium text-slate-400">{o.campus.campusCode}</span>
            </div>
            <div className="mt-2 text-sm font-semibold text-slate-900">{o.officeName}</div>
            <div className="mt-1 text-xs leading-relaxed text-slate-500">{o.description}</div>
          </div>
        ))}
        {offices.length === 0 && (
          <div className="sm:col-span-2 lg:col-span-3">
            <Card>
              <EmptyState
                icon={Building2}
                title="No offices configured"
                description="An Admin must create offices before Student OPs can be assigned to duty."
              />
            </Card>
          </div>
        )}
      </div>

      {canAssign && (
        <form onSubmit={handleAssign} className="card space-y-4 p-5">
          <h2 className="section-title">Assign Student OP to office</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Field label="Student OP" required>
              <select
                required
                value={form.userId}
                onChange={(e) => setForm({ ...form, userId: e.target.value })}
                className="input"
              >
                <option value="">Select Student OP</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.cadetRank ? `${s.cadetRank} ` : ''}
                    {s.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Office" required>
              <select
                required
                value={form.officeId}
                onChange={(e) => setForm({ ...form, officeId: e.target.value })}
                className="input"
              >
                <option value="">Select office</option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.officeCode} — {o.officeName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Supervising Student OP" hint="Senior cadet who oversees this assignment.">
              <select
                value={form.supervisorId}
                onChange={(e) => setForm({ ...form, supervisorId: e.target.value })}
                className="input"
                disabled={supervisorOptions.length === 0}
              >
                <option value="">Optional</option>
                {supervisorOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.cadetRank ? `${s.cadetRank} ` : ''}
                    {s.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Start date" required>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="input"
              />
            </Field>
          </div>
          <Button type="submit">Assign personnel</Button>
        </form>
      )}

      <TableWrap>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th>Student OP</th>
              <th>Office</th>
              <th>Supervising student OP</th>
              <th>Start date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody className="table-body">
            {assignments.map((a) => (
              <tr key={a.id}>
                <td className="font-medium text-slate-900">
                  {a.user.cadetRank ? `${a.user.cadetRank} ` : ''}
                  {a.user.fullName}
                </td>
                <td className="text-slate-700">
                  {a.office.officeCode} · {a.office.officeName}
                </td>
                <td className="text-slate-600">
                  {a.supervisor ? `${a.supervisor.cadetRank ?? ''} ${a.supervisor.fullName}` : '—'}
                </td>
                <td className="text-slate-600">{a.startDate.slice(0, 10)}</td>
                <td>
                  <StatusBadge status={a.assignmentStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {assignments.length === 0 && (
          <EmptyState
            icon={Building2}
            title="No office assignments yet"
            description="Assign Student OPs to offices so their duty logs and hours can be tracked."
          />
        )}
      </TableWrap>
    </div>
  );
}
