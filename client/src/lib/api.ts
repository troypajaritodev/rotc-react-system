export interface Campus {
  id: number;
  campusCode: string;
  campusName: string;
  address?: string | null;
  status: string;
}

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  cadetRank?: string | null;
  designatedPosition?: string | null;
  studentId?: string | null;
  serialNumber?: string | null;
  courseYearSection?: string | null;
  campus?: Campus;
  campusId?: number;
  accountStatus?: string;
  supervisorId?: number | null;
  supervisor?: { id: number; fullName: string; cadetRank?: string | null } | null;
  roles: string[];
  permissions: string[];
}

const TOKEN_KEY = 'minsu_rotc_token';
export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export interface AppNotification {
  id: number;
  type:
    | 'DUTY_RECORDED'
    | 'DUTY_APPROVED'
    | 'DUTY_REJECTED'
    | 'CORRECTION_REQUESTED'
    | 'CORRECTION_RESOLVED'
    | 'TASK_VERIFIED'
    | 'TASK_RETURNED';
  title: string;
  body: string;
  link: string | null;
  /** Server-expanded deep link — already points at the specific record when known. */
  href: string;
  /**
   * Whether the notification can be acted on inline. Currently true only for
   * DUTY_RECORDED notifications on a duty log that is still pending and has a
   * time-out.
   */
  actionable: boolean;
  /**
   * The duty log's final decision once one exists. Present means the row has
   * moved into history: show the outcome, not the Accept/Reject buttons.
   */
  resolved: 'APPROVED' | 'REJECTED' | null;
  entityRef: string | null;
  readAt: string | null;
  createdAt: string;
}

export function fetchNotifications(take = 30) {
  return apiFetch<{ notifications: AppNotification[]; unreadCount: number }>(
    `/api/notifications?take=${take}`
  );
}

export function fetchUnreadCount() {
  return apiFetch<{ unreadCount: number }>('/api/notifications/unread-count');
}

export function markNotificationRead(id: number) {
  return apiFetch<{ updated: number; unreadCount: number }>(`/api/notifications/${id}/read`, {
    method: 'PATCH',
  });
}

export function markAllNotificationsRead() {
  return apiFetch<{ updated: number; unreadCount: number }>('/api/notifications/read-all', {
    method: 'POST',
  });
}

/**
 * Approve or reject the duty record a notification points at, without leaving
 * the inbox. The server decides who is allowed: the cadet's own Instructor, or
 * the Admin.
 */
export function actOnNotification(
  id: number,
  decision: 'APPROVED' | 'REJECTED',
  remarks?: string,
) {
  return apiFetch<{ dutyLog: { id: number; approvalStatus: string }; cadetName: string; unreadCount: number }>(
    `/api/notifications/${id}/act`,
    {
      method: 'POST',
      body: JSON.stringify({ decision, remarks }),
    },
  );
}

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    // The request never reached the server: wrong port, API not started, or offline.
    throw new Error(
      'Cannot reach the API server. Make sure it is running (npm run dev:server on port 4000) and that you are online.'
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    /*
     * Validation failures arrive as { error, details: { fieldErrors, formErrors } }.
     * Reporting only the top-level `error` gave users "Invalid manual attendance
     * payload" with no indication of WHICH field was wrong — the request looked
     * like it simply refused. Surface the field-level reasons too.
     */
    const details = (data as {
      details?: { fieldErrors?: Record<string, string[]>; formErrors?: string[] };
    }).details;
    const fieldMessages = Object.entries(details?.fieldErrors ?? {})
      .flatMap(([field, msgs]) => msgs.map((m) => `${field}: ${m}`))
      .concat(details?.formErrors ?? []);

    const base =
      (data as { error?: string }).error ??
      (res.status >= 500
        ? `The server failed to handle this request (${res.status}). Check the API terminal for the error.`
        : `Request failed (${res.status} ${res.statusText})`);

    throw new Error(fieldMessages.length ? `${base} — ${fieldMessages.join('; ')}` : base);
  }
  return data as T;
}
