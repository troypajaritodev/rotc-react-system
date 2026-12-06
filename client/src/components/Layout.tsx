import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Clock,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';

export function Layout() {
  const { user, logout, lockSession, locked, unlockSession, hasRole } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
    {
      to: '/users',
      label: 'Personnel & Cadets',
      icon: Users,
      show: hasRole('COMMANDANT', 'ADMIN_S1', 'INSTRUCTOR', 'SUPERVISOR', 'SYSTEM_ADMIN'),
    },
    { to: '/offices', label: 'Offices & Assignments', icon: Building2, show: true },
    { to: '/attendance', label: 'Attendance & Hours', icon: Clock, show: true },
    { to: '/tasks', label: 'Tasks & Merits', icon: ClipboardList, show: true },
    {
      to: '/approvals',
      label: 'Batch Approvals',
      icon: CheckSquare,
      show: hasRole('COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR'),
    },
    {
      to: '/evaluations',
      label: 'Evaluations',
      icon: Star,
      show: hasRole('COMMANDANT', 'INSTRUCTOR', 'SUPERVISOR', 'STUDENT_OP'),
    },
    {
      to: '/periods',
      label: 'Academic Periods',
      icon: CalendarClock,
      show: hasRole('COMMANDANT', 'ADMIN_S1', 'INSTRUCTOR', 'SUPERVISOR'),
    },
    {
      to: '/audit-logs',
      label: 'Audit Trail',
      icon: ShieldCheck,
      show: hasRole('COMMANDANT', 'ADMIN_S1', 'SYSTEM_ADMIN'),
    },
  ].filter((item) => item.show);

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

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between bg-green-900 text-white px-4 py-3 shadow">
        <div className="flex items-center gap-2">
          <span className="font-bold tracking-tight">MinSU-ROTC OPMS</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={lockSession}
            title="Quick Lock Screen"
            className="p-2 rounded-lg hover:bg-green-800"
          >
            <Lock className="w-5 h-5" />
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-lg hover:bg-green-800"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? 'block' : 'hidden'
        } md:block w-full md:w-64 bg-green-950 text-slate-100 flex-shrink-0 flex flex-col justify-between`}
      >
        <div>
          <div className="hidden md:flex items-center gap-3 px-5 py-5 border-b border-green-900">
            <div className="w-9 h-9 rounded-lg bg-yellow-400/20 border border-yellow-400 flex items-center justify-center font-extrabold text-yellow-300 text-xs">
              ROTC
            </div>
            <div>
              <div className="font-bold text-sm leading-tight">MinSU-ROTC OPMS</div>
              <div className="text-[11px] text-green-300">Office Personnel System</div>
            </div>
          </div>

          <div className="px-4 py-3 border-b border-green-900/70 text-xs">
            <div className="font-semibold text-white truncate">{user?.fullName}</div>
            <div className="text-green-300 truncate">
              {user?.cadetRank ? `${user.cadetRank} · ` : ''}
              {user?.roles.join(', ')}
            </div>
            {user?.campus && (
              <div className="mt-1 inline-block px-2 py-0.5 rounded bg-green-900 text-green-200 text-[10px]">
                {user.campus.campusName}
              </div>
            )}
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                      isActive
                        ? 'bg-green-800 text-white shadow-sm'
                        : 'text-green-200 hover:bg-green-900/70 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-green-900 space-y-1">
          <button
            onClick={lockSession}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-green-200 hover:bg-green-900/70 hover:text-white"
          >
            <Lock className="w-4 h-4" />
            Quick Lock (3m Auto)
          </button>
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-red-300 hover:bg-red-950/50 hover:text-red-200"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto">
        <Outlet />
      </main>

      {/* Shared-Workstation Quick-Lock Overlay */}
      {locked && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUnlock}
            className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 space-y-4"
          >
            <div className="flex items-center gap-3 text-green-900">
              <Lock className="w-6 h-6" />
              <div>
                <h2 className="font-bold text-lg">Session Locked</h2>
                <p className="text-xs text-slate-500">
                  Shared-workstation privacy protection ({user?.email})
                </p>
              </div>
            </div>
            {unlockError && (
              <p className="text-xs text-red-600 bg-red-50 p-2 rounded">{unlockError}</p>
            )}
            <input
              type="password"
              required
              placeholder="Enter password to unlock"
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 bg-green-800 hover:bg-green-900 text-white rounded-lg py-2 text-sm font-medium"
              >
                Unlock
              </button>
              <button
                type="button"
                onClick={logout}
                className="px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-100"
              >
                Sign Out
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
