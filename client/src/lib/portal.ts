export type PortalMode = 'student' | 'admin' | 'instructor' | 'all';

export const PORTAL_MODE: PortalMode =
  (import.meta.env.VITE_PORTAL_MODE as PortalMode) || 'all';

const STUDENT_ORIGIN = import.meta.env.VITE_STUDENT_ORIGIN || 'http://localhost:5173';

export const PORTAL_CONFIG: Record<
  PortalMode,
  { title: string; subtitle: string; badge: string; studentOrigin: string }
> = {
  student: {
    title: 'Student OP Portal',
    subtitle: 'localhost:5173 · Student Office Personnel Only',
    badge: 'STUDENT OP PORTAL',
    studentOrigin: STUDENT_ORIGIN,
  },
  admin: {
    title: 'ROTC Admin Portal',
    subtitle: 'localhost:5174 · Single Admin Only (Issues All Accounts)',
    badge: 'ADMIN PORTAL',
    studentOrigin: STUDENT_ORIGIN,
  },
  instructor: {
    title: 'Instructor Portal',
    subtitle: 'localhost:5175 · Instructor Only (Verifies Duty)',
    badge: 'INSTRUCTOR PORTAL',
    studentOrigin: STUDENT_ORIGIN,
  },
  all: {
    title: 'MinSU-ROTC OPMS',
    subtitle: 'Office Personnel & Confidential Student Officer Evaluation System',
    badge: 'UNIFIED PORTAL',
    studentOrigin: STUDENT_ORIGIN,
  },
};
