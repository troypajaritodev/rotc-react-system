import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Clock,
  FileCheck2,
  GitBranch,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  ShieldCheck,
  Star,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { PORTAL_CONFIG, PORTAL_MODE } from '../lib/portal';
import { NotificationBell } from './NotificationBell';
import { cn } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  show: boolean;
  description: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export function Layout() {
  const { user, logout, lockSession, locked, unlockSession, hasRole } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const groups: NavGroup[] = [
    {
      label: 'Overview',
      items: [
        {
          to: '/',
          label: 'Dashboard',
          icon: LayoutDashboard,
          show: true,
          description: 'Your starting point and next steps',
        },
      ],
    },
    {
      label: 'Personnel & Duty',
      items: [
        {
          to: '/users',
          label: 'Personnel & Cadets',
          icon: Users,
          show: hasRole('ADMIN_S1', 'INSTRUCTOR'),
          description: 'Accounts and roster records',
        },
        {
          to: '/offices',
          label: 'Offices & Assignments',
          icon: Building2,
          show: true,
          description: 'Offices, placements and schedules',
        },
        {
          to: '/attendance',
          label: 'Attendance & Hours',
          icon: Clock,
          show: true,
          description: 'QR, manual entries and duty hours',
        },
        {
          to: '/tasks',
          label: 'Tasks & Merits',
          icon: ClipboardList,
          show: true,
          description: 'Daily accomplishments and conduct',
        },
        {
          to: '/pipeline',
          label: 'Duty Pipeline',
          icon: GitBranch,
          show: hasRole('ADMIN_S1', 'INSTRUCTOR'),
          description: 'Who is stuck at which stage',
        },
        {
          to: '/approvals',
          label: 'Batch Approvals',
          icon: CheckSquare,
          show: hasRole('INSTRUCTOR'),
          description: 'Verify duty logs in bulk',
        },
      ],
    },
    {
      label: 'Governance',
      items: [
        {
          to: '/evaluations',
          label: 'Evaluations',
          icon: Star,
          show: hasRole('ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'),
          description: 'Confidential weighted scoring',
        },
        {
          to: '/clearance',
          label: 'Clearance & DTR',
          icon: FileCheck2,
          show: hasRole('ADMIN_S1', 'INSTRUCTOR', 'STUDENT_OP'),
          description: 'Semester clearance & printable DTR',
        },
        {
          to: '/periods',
          label: 'Academic Periods',
          icon: CalendarClock,
          show: hasRole('ADMIN_S1', 'INSTRUCTOR'),
          description: 'Semesters and required hours',
        },
        {
          to: '/audit-logs',
          label: 'Audit Trail',
          icon: ShieldCheck,
          show: hasRole('ADMIN_S1'),
          description: 'Accountability log',
        },
      ],
    },
    {
      label: 'Account',
      items: [
        {
          to: '/account',
          label: 'My account',
          icon: UserCircle2,
          show: true,
          description: 'Your profile and password',
        },
      ],
    },
  ]
    .map((group) => ({ ...group, items: group.items.filter((item) => item.show) }))
    .filter((group) => group.items.length > 0);

  const allItems = groups.flatMap((group) => group.items);
  const current = allItems.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
  );
  const isGuide = location.pathname.startsWith('/guide');
  const portal = PORTAL_CONFIG[PORTAL_MODE];

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setUnlockError('');
    try {
      await unlockSession(unlockPassword);
      setUnlockPassword('');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Unlock failed');
    }
  }

  const linkClass = (isActive: boolean) =>
    cn(
      'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition',
      isActive
        ? 'bg-brand-800 text-white shadow-lg shadow-brand-950/30'
        : 'text-brand-100/80 hover:bg-brand-900/60 hover:text-white'
    );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 md:h-screen md:flex-row md:overflow-hidden">
      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-brand-950 px-4 py-3 text-white shadow md:hidden">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-gold-400 bg-gold-400/15 text-[9px] font-extrabold text-gold-300">
            ROTC
          </span>
          <span className="text-sm font-bold tracking-tight">MinSU-ROTC OPMS</span>
        </div>
        <div className="flex items-center gap-1">
          <NotificationBell variant="dark" />
          <NavLink
            to="/guide"
            className="rounded-lg p-2 hover:bg-brand-900"
            aria-label="Open guide"
          >
            <BookOpen className="h-5 w-5" />
          </NavLink>
          <button
            onClick={lockSession}
            title="Lock screen"
            className="rounded-lg p-2 hover:bg-brand-900"
          >
            <Lock className="h-5 w-5" />
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="rounded-lg p-2 hover:bg-brand-900"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={cn(
          mobileOpen ? 'flex' : 'hidden',
          'fixed inset-x-0 top-[57px] bottom-0 z-40 max-h-[calc(100vh-57px)] w-full flex-shrink-0 flex-col justify-between overflow-hidden border-r border-white/5 bg-brand-950 text-slate-100 sm:max-w-[22rem] md:static md:flex md:h-screen md:max-h-none md:max-w-none md:w-72'
        )}
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Brand */}
          <div className="flex items-center gap-3 border-b border-white/5 px-5 py-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-gold-400 bg-gold-400/10 text-[10px] font-extrabold tracking-tight text-gold-300">
              ROTC
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold leading-tight">MinSU-ROTC OPMS</div>
              <div className="truncate text-[11px] text-brand-300">{portal.badge}</div>
            </div>
          </div>

          {/* User card */}
          <div className="border-b border-white/5 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-800 text-[11px] font-bold text-gold-300">
                {(user?.fullName ?? '?')
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-white">{user?.fullName}</div>
                <div className="truncate text-[11px] text-brand-300">
                  {user?.cadetRank ? `${user.cadetRank} · ` : ''}
                  {user?.roles.join(', ')}
                </div>
              </div>
            </div>
            {user?.campus && (
              <div className="mt-2 inline-block rounded bg-brand-900 px-2 py-0.5 text-[10px] text-brand-200">
                {user.campus.campusName}
              </div>
            )}
          </div>

          {/* Navigation */}
          <nav className="space-y-5 p-3">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-brand-400/80">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) => linkClass(isActive)}
                        title={item.description}
                      >
                        {({ isActive }) => (
                          <>
                            <span
                              className={cn(
                                'absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r',
                                isActive ? 'bg-gold-400' : 'bg-transparent'
                              )}
                              aria-hidden
                            />
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}

            <div>
              <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-brand-400/80">
                Reference
              </div>
              <NavLink
                to="/guide"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => linkClass(isActive)}
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="truncate">System Guide</span>
              </NavLink>
            </div>
          </nav>
        </div>

        {/* Footer actions */}
        <div className="space-y-1 border-t border-white/5 p-3">
          <button
            onClick={lockSession}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-brand-200 transition hover:bg-brand-900/60 hover:text-white"
          >
            <Lock className="h-4 w-4" />
            Lock screen
            <span className="ml-auto rounded bg-brand-900 px-1.5 py-0.5 text-[10px] text-brand-300">
              3m auto
            </span>
          </button>
          <button
            onClick={logout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-red-300 transition hover:bg-red-950/40 hover:text-red-200"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col md:h-screen md:overflow-y-auto">
        {/* Desktop context bar */}
        <div className="sticky top-0 z-20 hidden items-center justify-between border-b border-slate-200/80 bg-white/90 px-8 py-3 backdrop-blur-xl md:flex">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <span>{portal.badge.replace(' PORTAL', '')}</span>
              <span aria-hidden>/</span>
              <span className="text-slate-600">{isGuide ? 'System Guide' : current?.label ?? 'Dashboard'}</span>
            </div>
            <div className="truncate text-[13px] text-slate-500">
              {isGuide ? 'Instructions for every role and module' : current?.description}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <NavLink
              to="/guide"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Guide
            </NavLink>
            <button
              onClick={lockSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock
            </button>
          </div>
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-8">
          <Outlet />
        </main>

        <footer className="mx-auto w-full max-w-6xl px-4 pb-6 text-[11px] text-slate-400 md:px-8">
          MinSU-ROTC Office Personnel &amp; Confidential Student Officer Evaluation System · Data
          handled under RA 10173
        </footer>
      </div>

      {/* Shared-workstation quick-lock overlay */}
      {locked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleUnlock}
            className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-[var(--shadow-pop)]"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-800 text-gold-300">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">Session locked</h2>
                <p className="text-xs text-slate-500">
                  Shared-workstation privacy protection
                </p>
              </div>
            </div>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Signed in as <span className="font-semibold">{user?.email}</span>. Enter your password
              to resume.
            </p>
            {unlockError && (
              <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                {unlockError}
              </p>
            )}
            <input
              type="password"
              required
              autoFocus
              placeholder="Password"
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              className="input"
            />
            <div className="flex gap-2">
              <button type="submit" className="btn-primary flex-1">
                Unlock
              </button>
              <button type="button" onClick={logout} className="btn-secondary">
                Sign out
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
