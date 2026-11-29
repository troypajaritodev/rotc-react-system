import { useEffect, useState } from 'react';
import { Building2, CalendarClock, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { apiFetch, type Campus } from '../lib/api';

interface Period {
  id: number;
  academicYear: string;
  semester: string;
  periodName: string;
  requiredHours: number;
  periodStatus: string;
}

interface Assignment {
  id: number;
  assignmentStatus: string;
  office: { officeCode: string; officeName: string; campus: { campusName: string } };
  user: { fullName: string; cadetRank?: string | null };
}

export function DashboardPage() {
  const { user } = useAuth();
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);

  useEffect(() => {
    apiFetch<{ campuses: Campus[] }>('/api/campuses').then((r) => setCampuses(r.campuses)).catch(() => {});
    apiFetch<{ periods: Period[] }>('/api/periods').then((r) => setPeriods(r.periods)).catch(() => {});
    apiFetch<{ assignments: Assignment[] }>('/api/assignments')
      .then((r) => setAssignments(r.assignments))
      .catch(() => {});
  }, []);

  const activePeriod = periods.find((p) => p.periodStatus === 'ACTIVE') ?? periods[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Welcome, {user?.fullName}</h1>
        <p className="text-sm text-slate-500">
          {user?.designatedPosition ?? 'ROTC Personnel'} · {user?.campus?.campusName}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Active Period</span>
            <CalendarClock className="w-4 h-4 text-green-700" />
          </div>
          <div className="mt-2 font-bold text-slate-900">
            {activePeriod ? `${activePeriod.academicYear} · ${activePeriod.periodName}` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {activePeriod ? `${activePeriod.requiredHours} required hours` : 'No period set'}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>MinSU Campuses</span>
            <Building2 className="w-4 h-4 text-green-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{campuses.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">Multi-campus ready</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Office Assignments</span>
            <Users className="w-4 h-4 text-green-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{assignments.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">Visible in your scope</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>RBAC &amp; Privacy</span>
            <ShieldCheck className="w-4 h-4 text-green-700" />
          </div>
          <div className="mt-2 font-bold text-slate-900">{user?.roles.join(', ')}</div>
          <div className="text-xs text-slate-500 mt-0.5">3-min auto-lock active</div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900 mb-3">Phase 1 Foundation Status</h2>
        <p className="text-sm text-slate-600">
          Authentication, Role-Based Access Control (RBAC), Multi-Campus scoping, Cadet Military
          Profiles, Office Assignments, Duty Schedules, and Academic Period configuration are live.
          Next up: Phase 2 (QR &amp; Offline PWA Attendance + Duty-Hour Engine).
        </p>
      </div>
    </div>
  );
}
