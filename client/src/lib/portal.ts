export type PortalMode = 'student' | 'admin' | 'instructor' | 'all';

export const PORTAL_MODE: PortalMode =
  (import.meta.env.VITE_PORTAL_MODE as PortalMode) || 'all';

export const PORTAL_CONFIG: Record<
  PortalMode,
  { title: string; subtitle: string; badge: string; studentOrigin: string }
> = {
  student: {
    title: 'Student OP Portal',
    subtitle: 'localhost:5173 · Student Office Personnel Only',
    badge: 'STUDENT OP PORTAL',
    studentOrigin: 'http://localhost:5173',
  },
  admin: {
    title: 'ROTC Admin Portal',
    subtitle: 'localhost:5174 · Single Admin Only (Creates Instructor Accounts)',
    badge: 'ADMIN PORTAL',
    studentOrigin: 'http://localhost:5173',
  },
  instructor: {
    title: 'Instructor Portal',
    subtitle: 'localhost:5175 · Instructor Only (Creates Student OP Accounts)',
    badge: 'INSTRUCTOR PORTAL',
    studentOrigin: 'http://localhost:5173',
  },
  all: {
    title: 'MinSU-ROTC OPMS',
    subtitle: 'Office Personnel & Confidential Student Officer Evaluation System',
    badge: 'UNIFIED PORTAL',
    studentOrigin: 'http://localhost:5173',
  },
};
