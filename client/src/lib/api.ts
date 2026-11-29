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

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}
