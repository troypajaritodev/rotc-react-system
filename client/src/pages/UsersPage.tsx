import React, { useEffect, useState } from 'react';
import { UserPlus, Users } from 'lucide-react';
import { apiFetch, type Campus, type UserProfile } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Field,
  HelpPanel,
  InlineCode,
  PageHeader,
  StatusBadge,
  TableWrap,
} from '../components/ui';

export function UsersPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN_S1');
  const isInstructor = hasRole('INSTRUCTOR');
  const canManage = isAdmin || isInstructor;
  const allowedCreateRole = isAdmin ? 'INSTRUCTOR' : 'STUDENT_OP';

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STUDENT_OP' | 'OFFICERS'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: 'Password123!',
    campusId: 1,
    roleName: allowedCreateRole,
    cadetRank: '',
    designatedPosition: '',
    studentId: '',
    serialNumber: '',
    courseYearSection: '',
  });

  async function loadData() {
    const [u, c] = await Promise.all([
      apiFetch<{ users: UserProfile[] }>('/api/users'),
      apiFetch<{ campuses: Campus[] }>('/api/campuses'),
    ]);
    setUsers(u.users);
    setCampuses(c.campuses);
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          roleName: allowedCreateRole,
          campusId: Number(form.campusId),
          cadetRank: form.cadetRank || undefined,
          designatedPosition: form.designatedPosition || undefined,
          studentId: form.studentId || undefined,
          serialNumber: form.serialNumber || undefined,
          courseYearSection: form.courseYearSection || undefined,
        }),
      });
      setForm({ ...form, fullName: '', email: '', studentId: '', serialNumber: '' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    }
  }

  async function toggleStatus(u: UserProfile) {
    const next = u.accountStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await apiFetch(`/api/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus: next }),
    });
    await loadData();
  }

  const filteredUsers = users.filter((u) => {
    const matchesRole =
      roleFilter === 'ALL'
        ? true
        : roleFilter === 'STUDENT_OP'
        ? u.roles.includes('STUDENT_OP')
        : !u.roles.includes('STUDENT_OP');

    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.fullName.toLowerCase().includes(q) ||
      (u.studentId ?? '').toLowerCase().includes(q) ||
      (u.serialNumber ?? '').toLowerCase().includes(q) ||
      (u.courseYearSection ?? '').toLowerCase().includes(q) ||
      (u.cadetRank ?? '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q);

    return matchesRole && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personnel"
        title="Personnel & Cadet Profiles"
        description="Accounts follow a strict hierarchy: the Admin creates Instructors, Instructors create Student OPs. Your account type determines which role you can issue."
        icon={Users}
      >
        <HelpPanel
          steps={[
            {
              title: 'Check which account type you can create',
              detail: isAdmin
                ? 'As Admin you can create Instructor accounts only. The Admin itself is a single fixed account.'
                : 'As Instructor you can create Student OP accounts only.',
            },
            {
              title: 'Fill in the identity details',
              detail:
                'Full name and email are required. Student ID, serial number, rank, position and course/year/section make the record searchable later.',
            },
            {
              title: 'Submit to create the account',
              detail: 'The account is usable immediately on its designated portal.',
            },
            {
              title: 'Filter and search the roster',
              detail: 'Switch between Student OPs and Officers & Staff, or search by name, ID, serial or course.',
            },
            {
              title: 'Deactivate rather than delete',
              detail:
                'Deactivation blocks sign-in but preserves duty logs, evaluations and audit history.',
            },
          ]}
          tips={[
            'Student ID and serial number must be unique — duplicates are rejected.',
            'Set the password at creation and share it through a secure channel.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}

      {canManage && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-brand-700" />
            <h2 className="section-title">
              {isAdmin ? 'Create Instructor account' : 'Create Student OP account'}
            </h2>
            <Badge tone="slate" className="ml-auto">
              Role locked: {allowedCreateRole}
            </Badge>
          </div>
          <div className="field-grid">
            <Field label="Full name" required>
              <input
                required
                placeholder="e.g. TSg Roberto Reyes, PA"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Email" required>
              <input
                required
                type="email"
                placeholder="name@minsu.edu.ph"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Role" hint="Fixed by your own role — cannot be changed.">
              <input readOnly value={allowedCreateRole} className="input-readonly" />
            </Field>
            <Field label="Campus" required>
              <select
                value={form.campusId}
                onChange={(e) => setForm({ ...form, campusId: Number(e.target.value) })}
                className="input"
              >
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.campusName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cadet rank" hint="e.g. C/2LT, C/SGT, TSg">
              <input
                placeholder="Optional"
                value={form.cadetRank}
                onChange={(e) => setForm({ ...form, cadetRank: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Designated position" hint="e.g. S1 Clerk, Tactical Instructor">
              <input
                placeholder="Optional"
                value={form.designatedPosition}
                onChange={(e) => setForm({ ...form, designatedPosition: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Student ID" hint="Unique per cadet.">
              <input
                placeholder="e.g. 2024-00214"
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Serial number" hint="Unique ROTC serial.">
              <input
                placeholder="e.g. ROTC-2024-0214"
                value={form.serialNumber}
                onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Course / year / section">
              <input
                placeholder="e.g. BSIT 2A"
                value={form.courseYearSection}
                onChange={(e) => setForm({ ...form, courseYearSection: e.target.value })}
                className="input"
              />
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit">Create account</Button>
            <span className="text-[11px] text-slate-500">
              Default password: <InlineCode>Password123!</InlineCode> — share securely.
            </span>
          </div>
        </form>
      )}

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'ALL', label: `All (${users.length})` },
            { key: 'STUDENT_OP', label: `Student OPs (${users.filter((u) => u.roles.includes('STUDENT_OP')).length})` },
            { key: 'OFFICERS', label: `Officers & Staff (${users.filter((u) => !u.roles.includes('STUDENT_OP')).length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setRoleFilter(tab.key as 'ALL' | 'STUDENT_OP' | 'OFFICERS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roleFilter === tab.key
                  ? 'bg-brand-800 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          placeholder="Search name, Student ID, serial no., or course…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="input max-w-xs"
        />
      </div>

      <TableWrap>
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th>Name &amp; rank</th>
              <th>Student ID / serial</th>
              <th>Role</th>
              <th>Campus</th>
              <th>Position / course</th>
              <th>Status</th>
              {canManage && <th>Action</th>}
            </tr>
          </thead>
          <tbody className="table-body">
            {filteredUsers.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="font-medium text-slate-900">
                    {u.cadetRank ? `${u.cadetRank} ` : ''}
                    {u.fullName}
                  </div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="text-xs text-slate-700">
                  <div>{u.studentId ?? '—'}</div>
                  <div className="text-slate-400">{u.serialNumber ?? ''}</div>
                </td>
                <td>
                  <Badge tone="slate">{u.roles.join(', ')}</Badge>
                </td>
                <td className="text-xs text-slate-600">{u.campus?.campusCode}</td>
                <td className="text-xs text-slate-600">
                  <div>{u.designatedPosition ?? '—'}</div>
                  <div className="text-slate-400">{u.courseYearSection ?? ''}</div>
                </td>
                <td>
                  <StatusBadge status={u.accountStatus} />
                </td>
                {canManage && (
                  <td>
                    <button
                      onClick={() => toggleStatus(u)}
                      className={`text-xs font-semibold hover:underline ${
                        u.accountStatus === 'ACTIVE' ? 'text-red-700' : 'text-brand-700'
                      }`}
                    >
                      {u.accountStatus === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {filteredUsers.length === 0 && (
          <EmptyState
            icon={Users}
            title="No personnel match your filters"
            description="Try clearing the search box or switching back to the All tab."
          />
        )}
      </TableWrap>
    </div>
  );
}
