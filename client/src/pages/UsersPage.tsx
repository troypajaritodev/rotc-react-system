import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, KeyRound, ShieldCheck, Upload, UserPlus, Users } from 'lucide-react';
import { apiFetch, type Campus, type UserProfile } from '../lib/api';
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

type IssueRole = 'INSTRUCTOR' | 'STUDENT_OP';

interface IssuedAccount {
  id: number;
  email: string;
  fullName: string;
  roleName: string;
  temporaryPassword: string;
}

const emptyForm = {
  fullName: '',
  email: '',
  campusId: 1,
  roleName: 'STUDENT_OP' as IssueRole,
  supervisorId: '',
  cadetRank: '',
  designatedPosition: '',
  studentId: '',
  serialNumber: '',
  courseYearSection: '',
};

export function UsersPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN_S1');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [instructors, setInstructors] = useState<UserProfile[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STUDENT_OP' | 'OFFICERS'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [form, setForm] = useState({ ...emptyForm });

  // Bulk release
  const [bulkText, setBulkText] = useState('');
  const [bulkRole, setBulkRole] = useState<IssueRole>('STUDENT_OP');
  const [bulkCampusId, setBulkCampusId] = useState(1);
  const [issued, setIssued] = useState<IssuedAccount[]>([]);
  const [skipped, setSkipped] = useState<{ email: string; reason: string }[]>([]);
  const [copied, setCopied] = useState(false);
  const [resetResult, setResetResult] = useState<{
    user: { id: number; email: string; fullName: string };
    temporaryPassword: string;
  } | null>(null);

  async function loadData() {
    const requests: Promise<unknown>[] = [
      apiFetch<{ users: UserProfile[] }>('/api/users').then((u) => setUsers(u.users)),
      apiFetch<{ campuses: Campus[] }>('/api/campuses').then((c) => setCampuses(c.campuses)),
    ];
    if (isAdmin) {
      requests.push(
        apiFetch<{ users: UserProfile[] }>('/api/users?role=INSTRUCTOR').then((i) =>
          setInstructors(i.users),
        ),
      );
    }
    await Promise.all(requests);
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName,
          email: form.email,
          password: 'Password123!',
          campusId: Number(form.campusId),
          roleName: form.roleName,
          supervisorId: form.supervisorId ? Number(form.supervisorId) : undefined,
          cadetRank: form.cadetRank || undefined,
          designatedPosition: form.designatedPosition || undefined,
          studentId: form.studentId || undefined,
          serialNumber: form.serialNumber || undefined,
          courseYearSection: form.courseYearSection || undefined,
        }),
      });
      setForm({ ...emptyForm, campusId: form.campusId, roleName: form.roleName });
      setMessage(`${form.fullName} was issued an account. Default password: Password123!`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    }
  }

  async function handleBulk(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setIssued([]);
    setSkipped([]);

    const rows = bulkText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [fullName, email, role, studentId] = line.split(',').map((p) => p.trim());
        return {
          campusId: Number(bulkCampusId),
          fullName,
          email,
          roleName: ((role || bulkRole) as IssueRole),
          studentId: studentId || undefined,
        };
      })
      .filter((r) => r.fullName && r.email);

    if (rows.length === 0) {
      setError('Add at least one line: Full Name, email@minsu.edu.ph, STUDENT_OP');
      return;
    }

    try {
      const res = await apiFetch<{ created: IssuedAccount[]; skipped: { email: string; reason: string }[] }>(
        '/api/users/bulk',
        { method: 'POST', body: JSON.stringify({ users: rows }) },
      );
      setIssued(res.created);
      setSkipped(res.skipped);
      if (res.created.length > 0) {
        setBulkText('');
        setMessage(`Released ${res.created.length} account(s). Copy the passwords now — they are shown once.`);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk release failed');
    }
  }

  async function assignInstructor(student: UserProfile, supervisorId: string) {
    setError('');
    try {
      await apiFetch(`/api/users/${student.id}/supervisor`, {
        method: 'PATCH',
        body: JSON.stringify({ supervisorId: supervisorId ? Number(supervisorId) : null }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign instructor');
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

  /*
   * Recovery for an account whose one-time password was missed.
   *
   * The confirmation is deliberate: this invalidates whatever the student is
   * currently using, so it must not happen from a stray click in a table.
   */
  async function resetPassword(u: UserProfile) {
    const ok = window.confirm(
      `Reset the password for ${u.fullName}?\n\n` +
        `• A new temporary password will be generated and shown ONCE.\n` +
        `• Their current password stops working immediately.\n` +
        `• Your own password is NOT affected — this is their account.`,
    );
    if (!ok) return;

    setError('');
    setMessage('');
    setResetResult(null);
    try {
      const res = await apiFetch<{
        user: { id: number; email: string; fullName: string };
        temporaryPassword: string;
      }>(`/api/users/${u.id}/reset-password`, { method: 'POST' });
      setResetResult(res);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset the password');
    }
  }

  async function copyCredentials() {
    const text = issued
      .map((a) => `${a.fullName}\t${a.email}\t${a.temporaryPassword}\t${a.roleName}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy to clipboard — select the table and copy manually.');
    }
  }

  const counts = useMemo(
    () => ({
      students: users.filter((u) => u.roles.includes('STUDENT_OP')).length,
      staff: users.filter((u) => !u.roles.includes('STUDENT_OP')).length,
    }),
    [users],
  );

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
      u.email.toLowerCase().includes(q) ||
      (u.supervisor?.fullName ?? '').toLowerCase().includes(q);

    return matchesRole && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personnel"
        title="Personnel & Cadet Profiles"
        description={
          isAdmin
            ? 'Only the Admin issues accounts. Release one or many at a time, then assign each Student OP to an Instructor and an office.'
            : 'The roster of Student OPs whose duty and accomplishments you verify. Account issuance belongs to the Admin.'
        }
        icon={Users}
      >
        <HelpPanel
          steps={
            isAdmin
              ? [
                  {
                    title: 'Choose how many accounts to release',
                    detail:
                      'Single is for one person. Bulk releases a whole class at once — one line per cadet.',
                  },
                  {
                    title: 'Pick the role for each account',
                    detail:
                      'Instructor or Student OP. The Admin account itself is fixed and cannot be duplicated.',
                  },
                  {
                    title: 'Hand over the temporary password',
                    detail:
                      'Bulk passwords are shown once, right after release. Copy them before you leave the page.',
                  },
                  {
                    title: 'Assign each Student OP to an Instructor',
                    detail:
                      'Use the Assigned instructor column. Many students can share one instructor.',
                  },
                  {
                    title: 'The owner changes their own password',
                    detail:
                      'Once the account is received, the user changes it from My account. Nobody else needs to know it.',
                  },
                ]
              : [
                  {
                    title: 'This roster is read-only for you',
                    detail: 'Instructors no longer create accounts — the Admin issues every account.',
                  },
                  {
                    title: 'Find your students',
                    detail:
                      'The Assigned instructor column shows which cadets are yours. Search by name, Student ID or serial.',
                  },
                  {
                    title: 'Verify duty and accomplishments',
                    detail: 'Approvals and Evaluations are where your authority sits.',
                  },
                ]
          }
          tips={[
            'Student ID and serial number must be unique — duplicates are rejected.',
            'Deactivate rather than delete: duty logs, evaluations and the audit trail stay intact.',
          ]}
        />
      </PageHeader>

      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}
      {message && (
        <Callout tone="brand" title="Done">
          {message}
        </Callout>
      )}

      {resetResult && (
        <div className="card border-l-4 border-l-amber-500 p-5">
          <div className="mb-2 flex items-start gap-2">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">New temporary password</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                For <span className="font-semibold">{resetResult.user.fullName}</span> (
                {resetResult.user.email}). Shown <strong>once</strong> — copy it now. It is not
                stored anywhere and cannot be shown again.
              </p>
            </div>
            <button
              onClick={() => setResetResult(null)}
              className="ml-auto text-xs font-semibold text-slate-500 hover:underline"
            >
              Dismiss
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <code className="rounded-lg bg-slate-100 px-3 py-2 font-mono text-sm font-bold tracking-wide text-slate-900">
              {resetResult.temporaryPassword}
            </code>
            <button
              onClick={() => {
                navigator.clipboard.writeText(resetResult.temporaryPassword);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="btn-secondary text-xs"
            >
              {copied ? 'Copied' : 'Copy password'}
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Give this to the student or instructor, then ask them to change it from{' '}
            <strong>Account</strong> after signing in.
          </p>
        </div>
      )}

      {isAdmin && (
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <UserPlus className="h-4 w-4 text-brand-700" />
            <h2 className="section-title">Release accounts</h2>
            <div className="ml-auto flex gap-1.5">
              {(
                [
                  { key: 'single', label: 'Single', icon: UserPlus },
                  { key: 'bulk', label: 'Bulk release', icon: Upload },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setMode(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      mode === tab.key
                        ? 'bg-brand-800 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'single' ? (
            <form onSubmit={handleCreate} className="space-y-4">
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
                <Field label="Role" required hint="Admin issues both roles.">
                  <select
                    value={form.roleName}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        roleName: e.target.value as IssueRole,
                        supervisorId: e.target.value === 'INSTRUCTOR' ? '' : form.supervisorId,
                      })
                    }
                    className="input"
                  >
                    <option value="STUDENT_OP">Student OP</option>
                    <option value="INSTRUCTOR">Instructor</option>
                  </select>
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
                {form.roleName === 'STUDENT_OP' && (
                  <Field label="Assigned instructor" hint="Can be set later from the roster.">
                    <select
                      value={form.supervisorId}
                      onChange={(e) => setForm({ ...form, supervisorId: e.target.value })}
                      className="input"
                    >
                      <option value="">Unassigned</option>
                      {instructors.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.cadetRank ? `${i.cadetRank} ` : ''}
                          {i.fullName}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field label="Cadet rank" hint="e.g. C/2LT, C/SGT, TSg">
                  <input
                    placeholder="Optional"
                    value={form.cadetRank}
                    onChange={(e) => setForm({ ...form, cadetRank: e.target.value })}
                    className="input"
                  />
                </Field>
                <Field label="Designated position" hint="e.g. S1 Clerk">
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
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit">Issue account</Button>
                <span className="text-[11px] text-slate-500">
                  Default password <code className="rounded bg-slate-100 px-1 py-0.5">Password123!</code> — the owner changes it on first sign-in.
                </span>
              </div>
            </form>
          ) : (
            <form onSubmit={handleBulk} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Campus for this batch" required>
                  <select
                    value={bulkCampusId}
                    onChange={(e) => setBulkCampusId(Number(e.target.value))}
                    className="input"
                  >
                    {campuses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.campusName}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Default role" hint="Used when a line omits the role.">
                  <select
                    value={bulkRole}
                    onChange={(e) => setBulkRole(e.target.value as IssueRole)}
                    className="input"
                  >
                    <option value="STUDENT_OP">Student OP</option>
                    <option value="INSTRUCTOR">Instructor</option>
                  </select>
                </Field>
              </div>
              <Field
                label="One account per line"
                required
                hint="Format: Full Name, email, ROLE — role optional. Student ID is an optional 4th field."
              >
                <textarea
                  required
                  rows={6}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={
                    'C/SGT Carlo Villanueva, carlo@minsu.edu.ph, STUDENT_OP, 2024-00214\nC/1LT Ana Mendoza, ana@minsu.edu.ph, STUDENT_OP, 2023-00105\nTSg Elena Bautista, elena@minsu.edu.ph, INSTRUCTOR'
                  }
                  className="input font-mono text-xs"
                />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit">
                  <Upload className="h-4 w-4" />
                  Release accounts
                </Button>
                <span className="text-[11px] text-slate-500">
                  Each account gets its own generated password, shown once.
                </span>
              </div>
            </form>
          )}

          {issued.length > 0 && (
            <div className="mt-5 rounded-lg border border-brand-200 bg-brand-50/60 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <KeyRound className="h-4 w-4 text-brand-700" />
                <span className="text-xs font-bold text-brand-900">
                  Temporary passwords — shown once
                </span>
                <button
                  type="button"
                  onClick={copyCredentials}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-brand-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-800 hover:bg-brand-100"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy all'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead className="table-head">
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Password</th>
                    </tr>
                  </thead>
                  <tbody className="table-body">
                    {issued.map((a) => (
                      <tr key={a.id}>
                        <td className="font-medium text-slate-900">{a.fullName}</td>
                        <td className="text-xs text-slate-600">{a.email}</td>
                        <td>
                          <Badge tone="slate">{a.roleName}</Badge>
                        </td>
                        <td className="font-mono text-xs font-semibold text-brand-900">
                          {a.temporaryPassword}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {skipped.length > 0 && (
                <div className="mt-3 text-[11px] text-amber-800">
                  <span className="font-semibold">{skipped.length} skipped:</span>{' '}
                  {skipped.map((s) => `${s.email} (${s.reason})`).join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!isAdmin && (
        <Callout tone="blue" title="Read-only roster">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Accounts are issued by the Admin. You can review the Student OPs assigned to you, but not
            create, deactivate or reassign them.
          </span>
        </Callout>
      )}

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'ALL', label: `All (${users.length})` },
            { key: 'STUDENT_OP', label: `Student OPs (${counts.students})` },
            { key: 'OFFICERS', label: `Officers & Staff (${counts.staff})` },
          ]
            .filter((tab) => isAdmin || tab.key !== 'OFFICERS')
            .map((tab) => (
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
          placeholder="Search name, Student ID, serial no., or instructor…"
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
              <th>Assigned instructor</th>
              <th>Status</th>
              {isAdmin && <th>Action</th>}
            </tr>
          </thead>
          <tbody className="table-body">
            {filteredUsers.map((u) => {
              const isStudent = u.roles.includes('STUDENT_OP');
              return (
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
                  <td className="text-xs">
                    {isStudent && isAdmin ? (
                      <select
                        value={u.supervisorId ?? ''}
                        onChange={(e) => assignInstructor(u, e.target.value)}
                        className="input max-w-[190px] py-1 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {instructors.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.cadetRank ? `${i.cadetRank} ` : ''}
                            {i.fullName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-slate-600">
                        {u.supervisor ? u.supervisor.fullName : isStudent ? 'Unassigned' : '—'}
                      </span>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={u.accountStatus} />
                  </td>
                  {isAdmin && (
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <button
                          onClick={() => resetPassword(u)}
                          className="text-xs font-semibold text-brand-700 hover:underline"
                          title="Generate a new one-time password for this account"
                        >
                          Reset password
                        </button>
                        <button
                          onClick={() => toggleStatus(u)}
                          className={`text-xs font-semibold hover:underline ${
                            u.accountStatus === 'ACTIVE' ? 'text-red-700' : 'text-brand-700'
                          }`}
                        >
                          {u.accountStatus === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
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
