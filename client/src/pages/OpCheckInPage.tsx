import React, { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CheckCircle2, Clock, Info, Link2, QrCode } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Callout, Steps } from '../components/ui';

interface CheckInResponse {
  action: 'TIME_IN' | 'TIME_OUT';
  studentName: string;
  officeCode: string;
  hours?: number;
}

export function OpCheckInPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') ?? '';

  const [sessionToken, setSessionToken] = useState(tokenFromUrl);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<CheckInResponse>('/api/attendance/link-checkin', {
        method: 'POST',
        body: JSON.stringify({ sessionToken, identifier, password }),
      });
      setResult(res);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record your duty');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-brand-950">
      <div className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center gap-6 p-4 py-10 lg:flex-row lg:items-start lg:justify-center lg:gap-8">
        {/* Instructions */}
        <aside className="w-full max-w-md space-y-4 text-white lg:mt-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-400 bg-gold-400/10 text-[10px] font-extrabold text-gold-300">
              ROTC
            </div>
            <div>
              <div className="text-sm font-bold">Record duty</div>
              <div className="text-[11px] text-brand-300">MinSU-ROTC OPMS</div>
            </div>
          </div>

          <h1 className="text-2xl font-bold leading-tight tracking-tight">
            Record your duty without a scanner.
          </h1>

          {/*
           * This page is NOT a login, but it looks enough like one that people
           * typed their password here expecting to sign in to the portal and
           * were confused when nothing happened. Say plainly what it is.
           */}
          <div className="rounded-xl border border-gold-400/40 bg-gold-400/10 p-3 text-[12px] leading-relaxed text-gold-100">
            <strong className="text-gold-300">This page only records duty hours.</strong> It does
            not sign you in to the portal. To open your dashboard, use the{' '}
            <Link
              to="/"
              className="font-semibold text-white underline underline-offset-2 hover:text-gold-300"
            >
              Student OP sign-in
            </Link>
            .
          </div>

          <p className="text-sm leading-relaxed text-brand-200">
            This link is issued by your Instructor for a specific attendance session. Use it when
            you cannot scan the rotating QR code.
          </p>

          <div className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-widest text-brand-400">
              How it works
            </div>
            <Steps
              dark
              items={[
                {
                  title: 'Your Instructor opens a session',
                  detail: 'That session generates a one-time token, already included in this link.',
                },
                {
                  title: 'Sign in with your Student ID or email',
                  detail: 'Use the password issued with your Student OP account.',
                },
                {
                  title: 'The system decides time-in or time-out',
                  detail: 'You do not choose — it continues your open duty log automatically.',
                },
              ]}
            />
          </div>

          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-brand-300">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            If the token has expired, ask your Instructor to open a new session. Recorded hours stay
            provisional until your Instructor approves them.
          </div>
        </aside>

        {/* Form */}
        <main className="w-full max-w-md">
          <div className="card animate-[var(--animate-rise)] p-6 sm:p-8">
            <div className="mb-5 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-100 text-brand-800">
                <Clock className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900">Record duty</h2>
              <p className="mt-1 text-xs text-slate-500">
                {tokenFromUrl
                  ? 'Session token detected from this link.'
                  : 'Enter the session token given by your Instructor.'}
              </p>
            </div>

            {result && (
              <div className="mb-4">
                <Callout tone="brand" icon={CheckCircle2} title={
                  result.action === 'TIME_IN' ? 'Time-in recorded' : 'Time-out recorded'
                }>
                  <div className="mt-1 space-y-0.5">
                    <div>Student: {result.studentName}</div>
                    <div>Office: {result.officeCode}</div>
                    {result.hours !== undefined && <div>Rendered: {result.hours} hrs</div>}
                  </div>
                </Callout>
              </div>
            )}

            {error && (
              <div className="mb-4">
                <Callout tone="red" title="Could not record your duty">
                  {error}
                </Callout>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {!tokenFromUrl && (
                <div>
                  <label htmlFor="token" className="label">
                    Instructor session token
                  </label>
                  <div className="relative">
                    <QrCode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="token"
                      required
                      placeholder="ROTC-…"
                      value={sessionToken}
                      onChange={(e) => setSessionToken(e.target.value)}
                      className="input pl-9"
                    />
                  </div>
                </div>
              )}
              <div>
                <label htmlFor="identifier" className="label">
                  Student ID or email
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="identifier"
                    required
                    placeholder="2024-00214 or cadet.op@minsu.edu.ph"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="input pl-9"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="op-password" className="label">
                  Password
                </label>
                <input
                  id="op-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input"
                />
              </div>
              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting ? 'Recording…' : 'Record time-in / time-out'}
              </button>
            </form>

            <div className="mt-5 border-t border-slate-100 pt-4 text-center">
              <p className="mb-1 text-[11px] text-slate-500">
                Looking for your dashboard instead?
              </p>
              <Link to="/" className="text-xs font-semibold text-brand-700 hover:underline">
                Go to Student OP sign-in →
              </Link>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
