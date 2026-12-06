import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken, type UserProfile } from '../lib/api';
import { PORTAL_MODE } from '../lib/portal';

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

  async function login(email: string, password: string) {
    const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, portal: PORTAL_MODE }),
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
    await login(user.email, password);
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
