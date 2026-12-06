import React, { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Field,
  HelpPanel,
  PageHeader,
  StatusBadge,
  TableWrap,
} from '../components/ui';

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
  const canCreate = hasRole('ADMIN_S1');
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
      <PageHeader
        eyebrow="Configuration"
        title="Academic Periods"
        description="Define the evaluation and duty-hour windows. The required hours here are the target every Student OP progress bar is measured against."
        icon={CalendarClock}
      >
        <HelpPanel
          steps={[
            { title: 'Set the academic year and semester', detail: 'Example: 2026-2027, 1st Semester.' },
            { title: 'Name the period', detail: 'Typically Prelim, Midterm or Finals.' },
            {
              title: 'Set required duty hours',
              detail: 'This is the target total Student OPs must reach for the period.',
            },
            {
              title: 'Set the start and end dates',
              detail: 'These bound the duty and evaluation window.',
            },
          ]}
          tips={[
            'Only the Admin can create academic periods.',
            'Keep exactly one period ACTIVE at a time so hour totals stay unambiguous.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}

      {canCreate && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <h2 className="section-title">Add academic period</h2>
          <div className="field-grid">
            <Field label="Academic year" required>
              <input
                required
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                className="input"
                placeholder="2026-2027"
              />
            </Field>
            <Field label="Semester" required>
              <input
                required
                value={form.semester}
                onChange={(e) => setForm({ ...form, semester: e.target.value })}
                className="input"
                placeholder="1st Semester"
              />
            </Field>
            <Field label="Period name" required hint="e.g. Prelim, Midterm, Finals">
              <input
                required
                value={form.periodName}
                onChange={(e) => setForm({ ...form, periodName: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Required hours" required hint="Target duty hours for this period.">
              <input
                type="number"
                required
                value={form.requiredHours}
                onChange={(e) => setForm({ ...form, requiredHours: Number(e.target.value) })}
                className="input"
              />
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
            <Field label="End date" required>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="input"
              />
            </Field>
          </div>
          <Button type="submit">Save period</Button>
        </form>
      )}

      <TableWrap>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th>Academic year</th>
              <th>Semester / period</th>
              <th>Required hours</th>
              <th>Dates</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody className="table-body">
            {periods.map((p) => (
              <tr key={p.id}>
                <td className="font-medium text-slate-900">{p.academicYear}</td>
                <td>
                  <Badge tone="slate">{p.semester}</Badge>
                  <span className="ml-1.5">{p.periodName}</span>
                </td>
                <td className="font-semibold">{p.requiredHours} hrs</td>
                <td className="text-xs text-slate-600">
                  {p.startDate.slice(0, 10)} → {p.endDate.slice(0, 10)}
                </td>
                <td>
                  <StatusBadge status={p.periodStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {periods.length === 0 && (
          <EmptyState
            icon={CalendarClock}
            title="No academic period configured"
            description="Student OP duty-hour progress cannot be measured until an active period exists."
          />
        )}
      </TableWrap>
    </div>
  );
}
