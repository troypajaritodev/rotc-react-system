import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Lock,
  ServerCrash,
  Shield,
  ShieldCheck,
  Star,
  UserCog,
  Users,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { PORTAL_CONFIG, PORTAL_MODE, type PortalMode } from '../lib/portal';
import { Badge, Callout } from '../components/ui';

const DEMO_ACCOUNTS: {
  label: string;
  email: string;
  portals: PortalMode[];
  blurb: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    label: 'Admin (Single)',
    email: 's1.admin@minsu.edu.ph',
    portals: ['admin', 'all'],
    blurb: 'Issues every account, assigns instructors and offices, releases evaluations',
    icon: UserCog,
  },
  {
    label: 'Instructor',
    email: 'instructor@minsu.edu.ph',
    portals: ['instructor', 'all'],
    blurb: 'Verifies duty, approves accomplishments, submits evaluations',
    icon: GraduationCap,
  },
  {
    label: 'Student OP',
    email: 'cadet.op@minsu.edu.ph',
    portals: ['student', 'all'],
    blurb: 'Records duty hours and files daily accomplishments',
    icon: Users,
  },
];

const PORTALS: { mode: PortalMode; port: string; who: string }[] = [
  { mode: 'student', port: 'localhost:5173', who: 'Student OP' },
  { mode: 'admin', port: 'localhost:5174', who: 'Admin' },
  { mode: 'instructor', port: 'localhost:5175', who: 'Instructor' },
];

export function LoginPage() {
  const { login } = useAuth();
  const portalInfo = PORTAL_CONFIG[PORTAL_MODE];
  const isStudentPortal = PORTAL_MODE === 'student';
  const visibleDemos = DEMO_ACCOUNTS.filter((a) => a.portals.includes(PORTAL_MODE));

  const [email, setEmail] = useState(import.meta.env.DEV ? (visibleDemos[0]?.email ?? '') : '');
  const [password, setPassword] = useState(import.meta.env.DEV ? 'Password123!' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');

  /**
   * A dead API is the most common reason sign-in appears "broken": the form
   * submits, the request never reaches the server, and the browser only says
   * "Failed to fetch". Probe it up front so the screen can say so plainly.
   */
  const checkApi = useCallback(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
      // Any HTTP answer — even an error — proves the API is reachable.
      setApiStatus(res.ok ? 'online' : 'offline');
    } catch {
      setApiStatus('offline');
    } finally {
      clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    checkApi();
  }, [checkApi]);

  // While offline, keep probing so the banner clears itself once the API is up.
  useEffect(() => {
    if (apiStatus !== 'offline') return;
    const interval = setInterval(checkApi, 5000);
    return () => clearInterval(interval);
  }, [apiStatus, checkApi]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      setError(message);
      // Distinguish "server unreachable" from "credentials rejected".
      if (/cannot reach/i.test(message)) {
        setApiStatus('offline');
        checkApi();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-brand-950 lg:grid lg:grid-cols-[1.05fr_minmax(420px,0.95fr)]">
      {/* ---------------- Brand / instructions ---------------- */}
      <aside className="relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #f5d67b 0, transparent 45%), radial-gradient(circle at 80% 70%, #56a67f 0, transparent 45%)',
          }}
          aria-hidden
        />

        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-400 bg-gold-400/10 text-xs font-extrabold tracking-tight text-gold-300">
              ROTC
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">MinSU-ROTC OPMS</div>
              <div className="text-[11px] text-brand-300">
                Office Personnel Management System
              </div>
            </div>
          </div>

          <h1 className="mt-10 max-w-md text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Duty hours, tasks and confidential evaluations — in one accountable chain.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-brand-200">
            Mindoro State University ROTC. Built around a strict three-role hierarchy so every
            record has a named owner and an audit trail.
          </p>

          {/* Account hierarchy — internal/command context, so it is not shown
              on the Student OP portal. */}
          {!isStudentPortal && (
            <div className="mt-9 max-w-md space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-widest text-brand-400">
                Account hierarchy
              </div>
              {[
                { icon: UserCog, label: 'Admin', detail: 'One account · issues all accounts' },
                { icon: GraduationCap, label: 'Instructor', detail: 'Verifies duty · no account creation' },
                { icon: Users, label: 'Student OP', detail: 'Renders duty · files accomplishments' },
              ].map((row, index) => {
                const Icon = row.icon;
                return (
                  <div key={row.label} className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-gold-300 ring-1 ring-white/10">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold">{row.label}</div>
                      <div className="text-[11px] text-brand-300">{row.detail}</div>
                    </div>
                    {index < 2 && <ArrowRight className="ml-auto h-3.5 w-3.5 text-brand-500" />}
                  </div>
                );
              })}
            </div>
          )}

          {/* Student OP equivalent: what this portal is for. */}
          {isStudentPortal && (
            <div className="mt-9 max-w-md space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-widest text-brand-400">
                Your duties in this portal
              </div>
              {[
                { icon: Clock, label: 'Record duty time', detail: 'Scan the QR or use your Instructor’s link' },
                { icon: ClipboardList, label: 'File accomplishments', detail: 'Attach each task to a duty log' },
                { icon: Star, label: 'View released results', detail: 'Final score only, once the Admin releases' },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div key={row.label} className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-gold-300 ring-1 ring-white/10">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold">{row.label}</div>
                      <div className="text-[11px] text-brand-300">{row.detail}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="relative space-y-2 text-[11px] leading-relaxed text-brand-400">
          <div className="flex items-center gap-1.5 text-brand-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Confidential student records · RA 10173 compliant
          </div>
          <div className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            Sessions auto-lock after 3 minutes of inactivity
          </div>
        </div>
      </aside>

      {/* ---------------- Login card ---------------- */}
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 sm:p-8">
        <div className="w-full max-w-md animate-[var(--animate-rise)] space-y-4">
          <div className="card p-6 shadow-[var(--shadow-pop)] sm:p-8">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-800 text-gold-300 shadow-sm lg:hidden">
                <Shield className="h-6 w-6" />
              </div>
              <Badge tone="brand" className="mb-2">
                {portalInfo.badge}
              </Badge>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">{portalInfo.title}</h2>
              <p className="mt-1 text-xs text-slate-500">{portalInfo.subtitle}</p>
            </div>

            {apiStatus === 'offline' && (
              <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <ServerCrash className="h-3.5 w-3.5" />
                  The API server is not running
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-amber-800">
                  Your credentials are not the problem — sign-in cannot reach the server. Start the
                  API, then sign in. This page will reconnect on its own.
                </p>
                <code className="mt-2 block rounded bg-amber-100 px-2 py-1.5 font-mono text-[11px] text-amber-900">
                  npm run dev:instructor
                </code>
                <p className="mt-1.5 text-[10px] text-amber-700">
                  From the project root. Starts the API (:4000) and this portal together. Use{' '}
                  <code className="font-mono">dev:admin</code> or <code className="font-mono">dev</code>{' '}
                  for the other portals, or <code className="font-mono">dev:all</code> for everything.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setApiStatus('checking');
                    checkApi();
                  }}
                  className="mt-2 text-[11px] font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-950"
                >
                  Check again
                </button>
              </div>
            )}

            {error && (
              <div className="mb-4">
                <Callout tone="red" title="Sign-in rejected">
                  {error}
                </Callout>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="label">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input"
                  placeholder="name@minsu.edu.ph"
                />
              </div>
              <div>
                <label htmlFor="password" className="label">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Demo accounts
                </span>
                <span className="text-[11px] text-slate-400">
                  password <code className="rounded bg-slate-100 px-1 py-0.5">Password123!</code>
                </span>
              </div>
              <div className="space-y-1.5">
                {visibleDemos.map((acc) => {
                  const Icon = acc.icon;
                  const selected = email === acc.email;
                  return (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword('Password123!');
                        setError('');
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg border p-2.5 text-left transition ${
                        selected
                          ? 'border-brand-600 bg-brand-50'
                          : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand-800 text-gold-300">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-800">
                          {acc.label}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">
                          {acc.blurb}
                        </span>
                      </span>
                      {selected && (
                        <span className="ml-auto text-[10px] font-bold uppercase text-brand-700">
                          Filled
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Portal guidance */}
          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Info className="h-3.5 w-3.5 text-brand-700" />
              Signing in on the wrong portal?
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Each role has its own portal and access is enforced server-side. Open the one that
              matches your account.
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-1 text-[11px] sm:grid-cols-3">
              {PORTALS.map((p) => {
                const active = p.mode === PORTAL_MODE;
                return (
                  <li
                    key={p.mode}
                    className={`rounded-md px-2 py-1.5 ${
                      active ? 'bg-brand-800 text-white' : 'bg-slate-50 text-slate-600'
                    }`}
                  >
                    <div className="font-semibold">{p.who}</div>
                    <div className={active ? 'text-brand-200' : 'text-slate-400'}>{p.port}</div>
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="px-2 text-center text-[11px] text-slate-400">
            Authorized personnel only. All sign-ins are recorded in the audit trail.
          </p>
        </div>
      </main>
    </div>
  );
}
