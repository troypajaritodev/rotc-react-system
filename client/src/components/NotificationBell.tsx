import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  Hourglass,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  actOnNotification,
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from '../lib/api';
import { useAuth } from '../app/AuthContext';
import { cn } from './ui';

/**
 * In-app inbox. There is no push channel and no email — the badge is polled, so
 * a notification written by another person's browser shows up without either
 * side reloading.
 */
const POLL_MS = 30_000;

const TYPE_ICON: Record<AppNotification['type'], React.ComponentType<{ className?: string }>> = {
  DUTY_RECORDED: Hourglass,
  DUTY_APPROVED: CheckCircle2,
  DUTY_REJECTED: XCircle,
  CORRECTION_REQUESTED: FileClock,
  CORRECTION_RESOLVED: ClipboardCheck,
  TASK_VERIFIED: CheckCircle2,
  TASK_RETURNED: RotateCcw,
};

const TYPE_TONE: Record<AppNotification['type'], string> = {
  DUTY_RECORDED: 'bg-amber-50 text-amber-700',
  DUTY_APPROVED: 'bg-emerald-50 text-emerald-700',
  DUTY_REJECTED: 'bg-red-50 text-red-700',
  CORRECTION_REQUESTED: 'bg-sky-50 text-sky-700',
  CORRECTION_RESOLVED: 'bg-slate-100 text-slate-600',
  TASK_VERIFIED: 'bg-emerald-50 text-emerald-700',
  TASK_RETURNED: 'bg-amber-50 text-amber-700',
};

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diffMin = Math.round((Date.now() - then) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

interface Props {
  /** Narrow variant for the dark mobile header. */
  variant?: 'light' | 'dark';
}

export function NotificationBell({ variant = 'light' }: Props) {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  /**
   * Accepting a duty record from the inbox is the whole point of the button, so
   * only roles that can actually approve see it. The server re-checks that the
   * caller is the cadet's own Instructor (or the Admin) — this is presentation.
   */
  const canApproveDuty = hasRole('INSTRUCTOR', 'ADMIN_S1');
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const res = await fetchUnreadCount();
      setUnread(res.unreadCount);
    } catch {
      // A failed poll must stay silent — a red toast every 30s is worse than a
      // momentarily stale badge.
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const id = window.setInterval(() => {
      if (!document.hidden) void refreshCount();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [refreshCount]);

  // Close on outside click and on Escape, like any menu.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setLoading(true);
    setActionError('');
    try {
      const res = await fetchNotifications();
      setItems(res.notifications);
      setUnread(res.unreadCount);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  async function onItemClick(n: AppNotification) {
    // Optimistic: the badge should drop the moment the row is clicked, not
    // after a round trip.
    if (!n.readAt) {
      setItems((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x))
      );
      setUnread((c) => Math.max(0, c - 1));
      void markNotificationRead(n.id).catch(() => undefined);
    }
    setOpen(false);
    // `href` already carries the record id (e.g. /approvals?focus=42) when the
    // server could resolve the entityRef, so clicking lands on the row itself.
    const target = n.href || n.link;
    if (target) navigate(target);
  }

  async function onMarkAll() {
    setItems((prev) => prev.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
    setUnread(0);
    try {
      await markAllNotificationsRead();
    } catch {
      void refreshCount();
    }
  }

  /**
   * Approve or reject straight from the inbox. A rejection needs a reason —
   * without one the cadet is told their hours were refused but not why, which
   * is exactly the support ticket this feature is meant to remove.
   */
  async function onAct(n: AppNotification, decision: 'APPROVED' | 'REJECTED') {
    setActionError('');
    let remarks: string | undefined;
    if (decision === 'REJECTED') {
      const reason = window.prompt('Why is this duty record rejected? The cadet will see this.');
      if (reason === null) return; // cancelled
      if (!reason.trim() || reason.trim().length < 3) {
        setActionError('Give a reason of at least 3 characters so the cadet knows what to fix.');
        return;
      }
      remarks = reason.trim();
    }

    setActingId(n.id);
    try {
      const res = await actOnNotification(n.id, decision, remarks);
      /*
       * Keep the row and turn it into history rather than deleting it. An item
       * disappearing the instant it is clicked looks like the click failed, and
       * it leaves no trace of what was already handled.
       */
      setItems((prev) =>
        prev.map((x) =>
          x.id === n.id
            ? { ...x, resolved: decision, readAt: x.readAt ?? new Date().toISOString(), actionable: false }
            : x,
        ),
      );
      setUnread(res.unreadCount);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save that decision.');
    } finally {
      setActingId(null);
    }
  }

  const isDark = variant === 'dark';

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        className={cn(
          'relative inline-flex items-center justify-center rounded-lg transition',
          isDark
            ? 'p-2 text-white hover:bg-brand-900'
            : 'h-8 w-8 border border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
        )}
      >
        <Bell className={isDark ? 'h-5 w-5' : 'h-4 w-4'} />
        {unread > 0 && (
          <span
            className={cn(
              'absolute flex items-center justify-center rounded-full bg-red-600 font-bold text-white',
              isDark
                ? '-right-0.5 -top-0.5 h-4 min-w-4 px-1 text-[10px]'
                : '-right-1 -top-1 h-4 min-w-4 px-1 text-[10px]'
            )}
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Mobile: full-width sheet. Desktop: dropdown anchored to the bell. */}
          <div
            className={cn(
              'z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[var(--shadow-pop)]',
              'fixed left-2 right-2 top-14 md:absolute md:left-auto md:right-0 md:top-10 md:w-96'
            )}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Notifications
                {unread > 0 && (
                  <span className="ml-1.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                    {unread} new
                  </span>
                )}
              </div>
              <button
                onClick={onMarkAll}
                disabled={unread === 0}
                className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-semibold text-brand-700 transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto md:max-h-96">
              {actionError && (
                <div className="border-b border-red-100 bg-red-50 px-3 py-2 text-[11.5px] leading-snug text-red-800">
                  {actionError}
                  <button
                    type="button"
                    onClick={() => setActionError('')}
                    className="ml-1 font-semibold underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {loading && <p className="px-3 py-6 text-center text-xs text-slate-400">Loading…</p>}
              {!loading && items.length === 0 && (
                <div className="px-4 py-8 text-center">
                  <Bell className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                  <p className="text-xs font-medium text-slate-500">Nothing here yet</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Duty entries and approvals will show up here.
                  </p>
                </div>
              )}
              {!loading &&
                items.map((n) => {
                  const Icon = TYPE_ICON[n.type] ?? Bell;
                  const isUnread = !n.readAt;
                  const actionable =
                    canApproveDuty && n.actionable && n.entityRef?.startsWith('duty_log:');
                  const busy = actingId === n.id;
                  return (
                    <div
                      key={n.id}
                      className={cn(
                        'border-b border-slate-100 transition last:border-b-0 hover:bg-slate-50',
                        isUnread && 'bg-brand-50/40'
                      )}
                    >
                      <button
                        onClick={() => onItemClick(n)}
                        className="flex w-full gap-2.5 px-3 py-2.5 text-left"
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                            TYPE_TONE[n.type] ?? 'bg-slate-100 text-slate-600'
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-1.5">
                            <span
                              className={cn(
                                'min-w-0 flex-1 text-[12.5px] leading-snug',
                                isUnread ? 'font-semibold text-slate-900' : 'font-medium text-slate-600'
                              )}
                            >
                              {n.title}
                            </span>
                            {isUnread && (
                              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" />
                            )}
                          </span>
                          <span className="mt-0.5 block text-[11.5px] leading-snug text-slate-500">
                            {n.body}
                          </span>
                          <span className="mt-1 block text-[10.5px] font-medium text-slate-400">
                            {relativeTime(n.createdAt)}
                          </span>
                          {n.resolved && (
                            <span
                              className={cn(
                                'mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                                n.resolved === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700',
                              )}
                            >
                              {n.resolved === 'APPROVED' ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {n.resolved === 'APPROVED' ? 'Accepted' : 'Rejected'}
                            </span>
                          )}
                        </span>
                      </button>

                      {actionable && (
                        <div className="flex flex-wrap items-center gap-2 pb-2.5 pl-[3.25rem] pr-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onAct(n, 'APPROVED')}
                            className="inline-flex items-center gap-1 rounded-md bg-brand-800 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" />
                            Accept duty
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onAct(n, 'REJECTED')}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" />
                            Reject
                          </button>
                          {busy && (
                            <span className="text-[10.5px] font-medium text-slate-400">Saving…</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
