import React, { useState } from 'react';
import { Shield } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { PORTAL_CONFIG, PORTAL_MODE, type PortalMode } from '../lib/portal';

const DEMO_ACCOUNTS: { label: string; email: string; portals: PortalMode[] }[] = [
  { label: 'Commandant', email: 'commandant@minsu.edu.ph', portals: ['admin', 'instructor', 'all'] },
  { label: 'S1 Admin', email: 's1.admin@minsu.edu.ph', portals: ['admin', 'all'] },
  { label: 'Instructor', email: 'instructor@minsu.edu.ph', portals: ['instructor', 'all'] },
  { label: 'Supervisor', email: 'supervisor.s1@minsu.edu.ph', portals: ['instructor', 'all'] },
  { label: 'Student OP', email: 'cadet.op@minsu.edu.ph', portals: ['student', 'all'] },
  { label: 'SysAdmin', email: 'sysadmin@minsu.edu.ph', portals: ['admin', 'all'] },
];

export function LoginPage() {
  const { login } = useAuth();
  const portalInfo = PORTAL_CONFIG[PORTAL_MODE];
  const visibleDemos = DEMO_ACCOUNTS.filter((a) => a.portals.includes(PORTAL_MODE));

  const [email, setEmail] = useState(visibleDemos[0]?.email ?? '');
  const [password, setPassword] = useState('Password123!');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-950 via-green-900 to-slate-900 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 rounded-xl bg-green-900 text-yellow-300 flex items-center justify-center">
            <Shield className="w-6 h-6" />
          </div>
          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider bg-green-100 text-green-900">
            {portalInfo.badge}
          </span>
          <h1 className="text-xl font-bold text-slate-900">{portalInfo.title}</h1>
          <p className="text-xs text-slate-500">{portalInfo.subtitle}</p>
        </div>

        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-700"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-green-800 hover:bg-green-900 disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg text-sm transition"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="border-t border-slate-200 pt-4">
          <p className="text-[11px] font-medium text-slate-500 mb-2">
            Quick Demo Accounts (Password: <code>Password123!</code>)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {visibleDemos.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('Password123!');
                }}
                className="px-2.5 py-1 rounded-md text-xs bg-slate-100 hover:bg-green-100 text-slate-700 hover:text-green-900 transition"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
