import React, { useEffect, useState } from 'react';
import { apiFetch, type Campus, type UserProfile } from '../lib/api';
import { useAuth } from '../app/AuthContext';

export function UsersPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('COMMANDANT', 'ADMIN_S1', 'SYSTEM_ADMIN');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [roles, setRoles] = useState<{ id: number; roleName: string; description: string }[]>([]);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STUDENT_OP' | 'OFFICERS'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: 'Password123!',
    campusId: 1,
    roleName: 'STUDENT_OP',
    cadetRank: '',
    designatedPosition: '',
    studentId: '',
    serialNumber: '',
    courseYearSection: '',
  });

  async function loadData() {
    const [u, c, r] = await Promise.all([
      apiFetch<{ users: UserProfile[] }>('/api/users'),
      apiFetch<{ campuses: Campus[] }>('/api/campuses'),
      apiFetch<{ roles: { id: number; roleName: string; description: string }[] }>('/api/users/roles'),
    ]);
    setUsers(u.users);
    setCampuses(c.campuses);
    setRoles(r.roles);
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
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Personnel &amp; Cadet Profiles</h1>
        <p className="text-sm text-slate-500">
          Manage ROTC officers, instructors, S1 admins, supervisors, and Student OPs across MinSU campuses.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">
          {error}
        </div>
      )}

      {canManage && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <h2 className="font-semibold text-slate-900">Register New Account</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              placeholder="Full Name"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <select
              value={form.roleName}
              onChange={(e) => setForm({ ...form, roleName: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.roleName}>
                  {r.roleName}
                </option>
              ))}
            </select>
            <select
              value={form.campusId}
              onChange={(e) => setForm({ ...form, campusId: Number(e.target.value) })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.campusName}
                </option>
              ))}
            </select>
            <input
              placeholder="Cadet Rank (e.g. C/2LT, SGT)"
              value={form.cadetRank}
              onChange={(e) => setForm({ ...form, cadetRank: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              placeholder="Designated Position (e.g. S1 Clerk)"
              value={form.designatedPosition}
              onChange={(e) => setForm({ ...form, designatedPosition: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              placeholder="Student ID"
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              placeholder="Serial Number"
              value={form.serialNumber}
              onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <input
              placeholder="Course / Year / Section"
              value={form.courseYearSection}
              onChange={(e) => setForm({ ...form, courseYearSection: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="bg-green-800 hover:bg-green-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            Create Account
          </button>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {[
            { key: 'ALL', label: `All (${users.length})` },
            { key: 'STUDENT_OP', label: `Student OPs (${users.filter((u) => u.roles.includes('STUDENT_OP')).length})` },
            { key: 'OFFICERS', label: `Officers & Staff (${users.filter((u) => !u.roles.includes('STUDENT_OP')).length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setRoleFilter(tab.key as 'ALL' | 'STUDENT_OP' | 'OFFICERS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                roleFilter === tab.key
                  ? 'bg-green-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          placeholder="Search name, Student ID, Serial No., or Course..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm min-w-[260px]"
        />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name &amp; Rank</th>
              <th className="px-4 py-3">Student ID / Serial No.</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Campus</th>
              <th className="px-4 py-3">Position / Course</th>
              <th className="px-4 py-3">Status</th>
              {canManage && <th className="px-4 py-3">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredUsers.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">
                    {u.cadetRank ? `${u.cadetRank} ` : ''}
                    {u.fullName}
                  </div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-700">
                  <div>{u.studentId ?? '—'}</div>
                  <div className="text-slate-400">{u.serialNumber ?? ''}</div>
                </td>
                <td className="px-4 py-3 text-xs font-medium">{u.roles.join(', ')}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{u.campus?.campusCode}</td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <div>{u.designatedPosition ?? '—'}</div>
                  <div className="text-slate-400">{u.courseYearSection ?? ''}</div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      u.accountStatus === 'ACTIVE'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {u.accountStatus}
                  </span>
                </td>
                {canManage && (
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleStatus(u)}
                      className="text-xs text-green-800 hover:underline font-medium"
                    >
                      {u.accountStatus === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
