import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken, type UserProfile } from '../lib/api';
import { PORTAL_MODE, type PortalMode } from '../lib/portal';

/**
 * Which portal may sign this role in. Mirrors PORTAL_ALLOWED_ROLES on the
 * server; kept here so an unlock can pick the right portal without a round trip.
 */
const ROLE_PORTAL: Record<string, PortalMode> = {
  ADMIN_S1: 'admin',
  INSTRUCTOR: 'instructor',
  STUDENT_OP: 'student',
};

function portalForRoles(roles: string[]): PortalMode {
  for (const role of roles) {
    const portal = ROLE_PORTAL[role];
    if (portal) return portal;
  }
  return PORTAL_MODE;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  locked: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  lockSession: () => void;
  unlockSession: (password: string) => Promise<void>;
  hasRole: (...roles: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const INACTIVITY_LOCK_MS = 3 * 60 * 1000; // 3 minutes per blueprint anti-shoulder-surfing rule

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<{ user: UserProfile }>('/api/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setStoredToken(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user || locked) return;
    let timer = window.setTimeout(() => setLocked(true), INACTIVITY_LOCK_MS);
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocked(true), INACTIVITY_LOCK_MS);
    };
    const events = ['mousemove', 'keydown', 'click', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, locked]);

  async function login(email: string, password: string, portal: PortalMode = PORTAL_MODE) {
    const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, portal }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setLocked(false);
  }

  function logout() {
    setStoredToken(null);
    setUser(null);
    setLocked(false);
  }

  function lockSession() {
    if (user) setLocked(true);
  }

  async function unlockSession(password: string) {
    if (!user) return;
    /*
     * Unlocking is a re-login, and it must happen on the portal that belongs to
     * THIS account — not the portal the current page happens to be served from.
     *
     * The /op-checkin link is public: an Admin or Instructor who opens it lands
     * on the :5173 (student) origin. Re-using PORTAL_MODE there sent
     * portal:'student' for an ADMIN_S1 account, so the server correctly answered
     * "Access denied for the student portal" — and the user's password was
     * rejected even though it was right. Deriving the portal from the roles
     * makes the unlock work wherever the page is open.
     */
    await login(user.email, password, portalForRoles(user.roles));
  }

  function hasRole(...roles: string[]) {
    if (!user) return false;
    return user.roles.some((r) => roles.includes(r));
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, locked, login, logout, lockSession, unlockSession, hasRole }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
