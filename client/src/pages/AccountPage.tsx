import React, { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, UserCircle2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import { Badge, Button, Callout, Field, HelpPanel, PageHeader } from '../components/ui';

export function AccountPage() {
  const { user, hasRole } = useAuth();
  const isStudent = hasRole('STUDENT_OP');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');

    if (newPassword.length < 8) {
      setError('The new password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The two new passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('The new password must be different from the current one.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setMessage('Password updated. Use the new one the next time you sign in.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the password');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="My account"
        description="Your profile and the password for this portal. Every role can change their own password — no one else needs to know it."
        icon={UserCircle2}
      >
        <HelpPanel
          steps={[
            {
              title: 'Check the profile details',
              detail: 'These come from your ROTC record. Contact the Admin if a name, rank or serial is wrong.',
            },
            {
              title: 'Enter your current password',
              detail: 'This proves the account is yours. It is the password you signed in with.',
            },
            {
              title: 'Choose a new password',
              detail: 'At least 8 characters. Use something you have not used elsewhere.',
            },
            {
              title: 'Sign in with the new password next time',
              detail: 'The change takes effect immediately. Your current session stays signed in.',
            },
          ]}
          tips={[
            'The Admin sets a temporary password when issuing an account — change it here once you receive it.',
            'Never share your password, even with a classmate or a senior cadet.',
          ]}
        />
      </PageHeader>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        {/* Profile */}
        <div className="card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <UserCircle2 className="h-4 w-4 text-brand-700" />
            <h2 className="section-title">Profile</h2>
          </div>

          <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-sm font-bold text-gold-300">
              {(user?.fullName ?? '?')
                .split(' ')
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0])
                .join('')
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">{user?.fullName}</div>
              <div className="truncate text-xs text-slate-500">{user?.email}</div>
            </div>
          </div>

          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Role</dt>
              <dd>
                <Badge tone="brand">{(user?.roles ?? []).join(', ') || '—'}</Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Campus</dt>
              <dd className="font-medium text-slate-800">{user?.campus?.campusName ?? '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Cadet rank</dt>
              <dd className="font-medium text-slate-800">{user?.cadetRank ?? '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Designated position</dt>
              <dd className="text-right font-medium text-slate-800">
                {user?.designatedPosition ?? '—'}
              </dd>
            </div>
            {isStudent && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Student ID</dt>
                  <dd className="font-medium text-slate-800">{user?.studentId ?? '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Assigned instructor</dt>
                  <dd className="text-right font-medium text-slate-800">
                    {user?.supervisor?.fullName ?? 'Unassigned'}
                  </dd>
                </div>
              </>
            )}
          </dl>

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-600">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700" />
            Profile changes (name, rank, serial, office, instructor) are made by the Admin. You can
            only change your password here.
          </div>
        </div>

        {/* Password */}
        <div className="card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand-700" />
            <h2 className="section-title">Change password</h2>
          </div>

          {error && (
            <Callout tone="red" title="Could not update">
              {error}
            </Callout>
          )}
          {message && (
            <div className="flex items-start gap-2 rounded-lg border border-brand-200 bg-brand-50 p-3 text-xs font-medium text-brand-900">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <Field label="Current password" required>
              <input
                required
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input"
              />
            </Field>
            <Field label="New password" required hint="At least 8 characters.">
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input"
              />
            </Field>
            <Field label="Confirm new password" required>
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input"
              />
            </Field>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Update password'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
