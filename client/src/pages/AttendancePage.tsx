import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Camera, Clock, Copy, Filter, Link2, QrCode, RefreshCw, WifiOff } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { QrCameraScanner } from '../components/QrCameraScanner';
import { PORTAL_CONFIG, PORTAL_MODE } from '../lib/portal';
import {
  clearOfflineDrafts,
  getOfflineDrafts,
  queueOfflineAttendance,
  type OfflineAttendanceDraft,
} from '../lib/offlineQueue';
import { useAuth } from '../app/AuthContext';
import {
  Badge,
  Callout,
  HelpPanel,
  PageHeader,
  StatusBadge,
} from '../components/ui';

interface DutySummary {
  verifiedHours: number;
  provisionalHours: number;
  requiredHours: number;
  remainingHours: number;
  completionPercentage: number;
  pendingCount: number;
  approvedCount: number;
}

interface DutyLog {
  id: number;
  dutyDate: string;
  timeIn: string;
  timeOut?: string | null;
  attendanceMethod: string;
  approvalStatus: string;
  isLateSync: boolean;
  manualReason?: string | null;
  computedHours: number;
  user: { fullName: string; cadetRank?: string | null };
  assignment: { office: { officeCode: string; officeName: string } };
}

interface Office {
  id: number;
  officeCode: string;
  officeName: string;
}

interface StudentHourRow {
  student: {
    id: number;
    fullName: string;
    cadetRank?: string | null;
    studentId?: string | null;
    serialNumber?: string | null;
    courseYearSection?: string | null;
    designatedPosition?: string | null;
    campus?: { campusCode: string; campusName: string } | null;
    office?: { officeCode: string; officeName: string } | null;
  };
  verifiedHours: number;
  provisionalHours: number;
  requiredHours: number;
  remainingHours: number;
  completionPercentage: number;
  midtermVerifiedHours?: number;
  midtermRequiredHours?: number;
  finalsVerifiedHours?: number;
  finalsRequiredHours?: number;
  totalLogs: number;
}

export function AttendancePage() {
  const { hasRole } = useAuth();
  const isInstructor = hasRole('INSTRUCTOR');
  const isOfficer = hasRole('ADMIN_S1', 'INSTRUCTOR');
  const isStudent = hasRole('STUDENT_OP');

  /**
   * A decision notification links to /attendance?focus=<dutyLogId> (or
   * /approvals?focus=... while still pending). The matching row is highlighted
   * and scrolled to, so the click resolves to the record it describes.
   */
  const [searchParams] = useSearchParams();
  const focusId = Number(searchParams.get('focus'));

  const [summary, setSummary] = useState<DutySummary | null>(null);
  const [midterm, setMidterm] = useState<DutySummary | null>(null);
  const [finals, setFinals] = useState<DutySummary | null>(null);
  const [logs, setLogs] = useState<DutyLog[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [drafts, setDrafts] = useState<OfflineAttendanceDraft[]>([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // QR Session Generator (Officers)
  const [selectedOfficeId, setSelectedOfficeId] = useState('');
  const [activeQrToken, setActiveQrToken] = useState('');

  // Instructor / Admin Student Hours Filter
  const [studentHours, setStudentHours] = useState<StudentHourRow[]>([]);
  const [filterSearch, setFilterSearch] = useState('');
  const [filterOfficeId, setFilterOfficeId] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  // QR Scan (Student OP)
  const [qrInput, setQrInput] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);

  // Manual Attendance
  const [manual, setManual] = useState({
    dutyDate: new Date().toISOString().slice(0, 10),
    startTime: '08:00',
    endTime: '12:00',
    reason: '',
  });

  async function refresh() {
    const localDrafts = await getOfflineDrafts();
    setDrafts(localDrafts);

    if (!navigator.onLine) return;
    try {
      const [sumRes, logsRes] = await Promise.all([
        apiFetch<{ summary: DutySummary; midterm?: DutySummary; finals?: DutySummary }>('/api/attendance/summary'),
        apiFetch<{ logs: DutyLog[] }>('/api/attendance/logs'),
      ]);
      setSummary(sumRes.summary);
      setMidterm(sumRes.midterm ?? null);
      setFinals(sumRes.finals ?? null);
      setLogs(logsRes.logs);

      if (isOfficer) {
        const offRes = await apiFetch<{ offices: Office[] }>('/api/offices');
        setOffices(offRes.offices);
        if (!selectedOfficeId && offRes.offices[0]) {
          setSelectedOfficeId(String(offRes.offices[0].id));
        }
        await loadStudentHours();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance');
    }
  }

  async function loadStudentHours() {
    if (!isOfficer) return;
    const params = new URLSearchParams();
    if (filterSearch) params.set('search', filterSearch);
    if (filterOfficeId) params.set('officeId', filterOfficeId);
    if (filterFrom) params.set('from', filterFrom);
    if (filterTo) params.set('to', filterTo);
    const qs = params.toString();
    const res = await apiFetch<{ report: StudentHourRow[] }>(
      `/api/attendance/student-hours${qs ? `?${qs}` : ''}`
    );
    setStudentHours(res.report);
  }

  useEffect(() => {
    const onOnline = async () => {
      setOnline(true);
      const pending = await getOfflineDrafts();
      if (pending.length > 0 && isStudent) {
        await apiFetch('/api/attendance/offline-sync', {
          method: 'POST',
          body: JSON.stringify({
            entries: pending.map(({ dutyDate, timeIn, timeOut, reason }) => ({
              dutyDate,
              timeIn,
              timeOut,
              reason,
            })),
          }),
        })
          .then(async () => {
            await clearOfflineDrafts();
            setMessage('Connection restored: offline drafts synced automatically.');
          })
          .catch(() => {});
      }
      refresh();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    refresh();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!Number.isInteger(focusId) || focusId <= 0) return;
    const el = document.getElementById(`duty-log-${focusId}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focusId, logs]);

  async function handleCreateQrSession() {
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ session: { qrToken: string } }>('/api/attendance/sessions', {
        method: 'POST',
        body: JSON.stringify({ officeId: Number(selectedOfficeId), durationMinutes: 30 }),
      });
      setActiveQrToken(res.session.qrToken);
      setMessage('Rotating QR session generated (valid for 30 minutes).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate QR');
    }
  }

  async function submitQrToken(rawValue: string) {
    setError('');
    setMessage('');
    let token = rawValue.trim();
    try {
      if (token.includes('token=')) {
        const url = new URL(token);
        token = url.searchParams.get('token') ?? token;
      }
    } catch {
      /* keep raw token */
    }
    try {
      const res = await apiFetch<{ action: string }>('/api/attendance/qr-scan', {
        method: 'POST',
        body: JSON.stringify({ qrToken: token }),
      });
      setQrInput('');
      setCameraOpen(false);
      setMessage(`QR ${res.action === 'TIME_IN' ? 'Time-In' : 'Time-Out'} recorded.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QR scan failed');
    }
  }

  async function handleQrScan(e: React.FormEvent) {
    e.preventDefault();
    await submitQrToken(qrInput);
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');

    /*
     * Validate before sending. Every one of these cases previously came back as
     * the single opaque server message "Invalid manual attendance payload", which
     * told the cadet nothing about what to fix. Named, local messages are cheaper
     * than a round-trip and far clearer.
     */
    if (!manual.dutyDate) {
      setError('Pick the duty date.');
      return;
    }
    if (!manual.startTime) {
      setError('Pick a time-in.');
      return;
    }
    if (manual.reason.trim().length < 3) {
      setError('Reason must be at least 3 characters — write why this duty was recorded manually.');
      return;
    }

    const timeIn = new Date(`${manual.dutyDate}T${manual.startTime}:00`).toISOString();
    const timeOut = manual.endTime
      ? new Date(`${manual.dutyDate}T${manual.endTime}:00`).toISOString()
      : null;

    // An end time equal to or before the start time would be rejected server-side.
    if (timeOut && new Date(timeOut) <= new Date(timeIn)) {
      setError('Time-out must be after time-in. Leave time-out empty if the duty is still open.');
      return;
    }

    const payload = {
      dutyDate: manual.dutyDate,
      timeIn,
      timeOut,
      reason: manual.reason.trim(),
    };

    if (!navigator.onLine) {
      await queueOfflineAttendance(payload);
      setMessage('Offline detected: saved to IndexedDB queue (Pending Sync / Late Entry).');
      setManual({ ...manual, reason: '' });
      await refresh();
      return;
    }

    try {
      await apiFetch('/api/attendance/manual', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMessage('Manual attendance submitted for supervisor verification.');
      setManual({ ...manual, reason: '' });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    }
  }

  async function handleSyncOffline() {
    if (drafts.length === 0) return;
    setError('');
    try {
      await apiFetch('/api/attendance/offline-sync', {
        method: 'POST',
        body: JSON.stringify({
          entries: drafts.map(({ dutyDate, timeIn, timeOut, reason }) => ({
            dutyDate,
            timeIn,
            timeOut,
            reason,
          })),
        }),
      });
      await clearOfflineDrafts();
      setMessage('Offline attendance drafts synced (flagged as Pending Sync / Late Entry).');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline sync failed');
    }
  }

  async function handleApproveLog(id: number, approvalStatus: 'APPROVED' | 'REJECTED') {
    await apiFetch(`/api/attendance/logs/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ approvalStatus }),
    });
    await refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Attendance & Duty Hours"
        description="Rotating QR sessions, manual entries and an offline queue. Hours stay provisional until an Instructor approves the duty log."
        icon={Clock}
        actions={
          !online ? (
            <Badge tone="amber">
              <WifiOff className="h-3 w-3" /> Offline — queuing locally
            </Badge>
          ) : undefined
        }
      >
        <HelpPanel
          steps={[
            {
              title: isOfficer ? 'Open a QR session for the office' : 'Check in for your duty',
              detail: isOfficer
                ? 'Choose the office and session length. The token rotates so a screenshot cannot be reused.'
                : 'Scan the rotating QR, or use the OP link your Instructor shared with you.',
            },
            {
              title: isOfficer ? 'Share the “Record duty” link' : 'Record manual or offline duty',
              detail: isOfficer
                ? 'The link lets a Student OP record time-in / time-out without a scanner, using Student ID or email plus password. It records duty only — it does not sign them in to the portal.'
                : 'If the QR is unavailable, file a manual entry. With no connection, entries queue in this browser and sync later.',
            },
            {
              title: 'Watch provisional versus verified hours',
              detail:
                'New entries are provisional. They become verified only after an Instructor approves the duty log.',
            },
            {
              title: 'Request a correction if a time is wrong',
              detail:
                'Corrections keep the original time and the requested time side by side for the reviewer.',
            },
          ]}
          tips={[
            'Two overlapping duty logs on the same date are rejected.',
            'The offline queue lives in this browser — do not clear site data before syncing.',
            'Approved hours are what count toward the required total.',
          ]}
        />
      </PageHeader>

      {message && (
        <Callout tone="brand" title="Done">
          {message}
        </Callout>
      )}
      {error && (
        <Callout tone="red" title="Action failed">
          {error}
        </Callout>
      )}

      {drafts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="text-sm text-amber-900">
            <strong>{drafts.length}</strong> offline attendance draft(s) queued in IndexedDB.
          </div>
          <button
            onClick={handleSyncOffline}
            disabled={!online}
            className="inline-flex items-center gap-2 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync Now
          </button>
        </div>
      )}

      {/* Duty-Hour Progress */}
      {summary && (
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Clock className="w-4 h-4 text-brand-700" />
              Duty-Hour Progress
            </div>
            <span className="text-sm font-bold text-brand-800">{summary.completionPercentage}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-700 transition-all"
              style={{ width: `${summary.completionPercentage}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
            <div>
              <span className="text-slate-500">Verified Hours</span>
              <div className="font-bold text-slate-900 text-sm">{summary.verifiedHours} hrs</div>
            </div>
            <div>
              <span className="text-slate-500">Provisional (Pending)</span>
              <div className="font-bold text-amber-700 text-sm">{summary.provisionalHours} hrs</div>
            </div>
            <div>
              <span className="text-slate-500">Required</span>
              <div className="font-bold text-slate-900 text-sm">{summary.requiredHours} hrs</div>
            </div>
            <div>
              <span className="text-slate-500">Remaining</span>
              <div className="font-bold text-slate-900 text-sm">{summary.remainingHours} hrs</div>
            </div>
          </div>
          {(midterm || finals) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
              {midterm && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between">
                  <span className="font-medium text-slate-700">Midterm Period</span>
                  <span className="font-bold text-brand-800">
                    {midterm.verifiedHours} / {midterm.requiredHours} hrs
                  </span>
                </div>
              )}
              {finals && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between">
                  <span className="font-medium text-slate-700">Finals Period</span>
                  <span className="font-bold text-brand-800">
                    {finals.verifiedHours} / {finals.requiredHours} hrs
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Instructor QR Session Generator */}
        {isInstructor && (
          <div className="card p-5 space-y-4">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <QrCode className="w-4 h-4 text-brand-700" />
              Generate Rotating QR Session
            </div>
            <div className="flex gap-2">
              <select
                value={selectedOfficeId}
                onChange={(e) => setSelectedOfficeId(e.target.value)}
                className="flex-1 input"
              >
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.officeCode} — {o.officeName}
                  </option>
                ))}
              </select>
              <button
                onClick={handleCreateQrSession}
                className="btn-primary"
              >
                Generate QR
              </button>
            </div>
            {activeQrToken && (
              <div className="flex flex-col items-center gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <QRCodeSVG value={activeQrToken} size={160} />
                <div className="w-full space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Link2 className="w-3.5 h-3.5 text-brand-700" />
                    Shareable Student OP “Record duty” link
                  </div>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={`${PORTAL_CONFIG[PORTAL_MODE].studentOrigin}/op-checkin?token=${activeQrToken}`}
                      className="input flex-1 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          `${PORTAL_CONFIG[PORTAL_MODE].studentOrigin}/op-checkin?token=${activeQrToken}`
                        );
                        setMessage('“Record duty” link copied to clipboard!');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium"
                    >
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Student QR Check-In */}
        {isStudent && (
          <form
            onSubmit={handleQrScan}
            className="card p-5 space-y-4"
          >
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <QrCode className="w-4 h-4 text-brand-700" />
              QR Attendance Check-In / Out
            </div>
            {cameraOpen && (
              <QrCameraScanner
                onScan={(text) => {
                  setCameraOpen(false);
                  submitQrToken(text);
                }}
                onClose={() => setCameraOpen(false)}
              />
            )}
            <input
              required
              placeholder="Paste or scan session QR token (e.g. ROTC-...)"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              className="w-full input"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="btn-primary"
              >
                Submit QR Scan
              </button>
              <button
                type="button"
                onClick={() => setCameraOpen(!cameraOpen)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Camera className="w-4 h-4" />
                {cameraOpen ? 'Hide Camera' : 'Scan with Camera'}
              </button>
            </div>
          </form>
        )}

        {/* Manual / Offline Attendance (Student OP only) */}
        {isStudent && (
          <form
            onSubmit={handleManualSubmit}
            className="card p-5 space-y-4"
          >
            <h2 className="font-semibold text-slate-900">Manual Attendance (Offline-Ready)</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="label">Duty date</span>
                <input
                  type="date"
                  required
                  value={manual.dutyDate}
                  onChange={(e) => setManual({ ...manual, dutyDate: e.target.value })}
                  className="input w-full"
                />
              </label>
              <label className="block">
                <span className="label">Time in</span>
                <input
                  type="time"
                  required
                  value={manual.startTime}
                  onChange={(e) => setManual({ ...manual, startTime: e.target.value })}
                  className="input w-full"
                />
              </label>
              <label className="block">
                <span className="label">Time out (optional)</span>
                <input
                  type="time"
                  value={manual.endTime}
                  onChange={(e) => setManual({ ...manual, endTime: e.target.value })}
                  className="input w-full"
                />
              </label>
            </div>
            <label className="block">
              <span className="label">Reason</span>
              <input
                required
                minLength={3}
                placeholder="e.g. Phone battery died during duty — reported to the duty officer"
                value={manual.reason}
                onChange={(e) => setManual({ ...manual, reason: e.target.value })}
                className="input w-full"
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                At least 3 characters. Leave time-out empty if you are still on duty.
              </span>
            </label>
            <button
              type="submit"
              className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
            >
              {online ? 'Submit Manual Log' : 'Save to Offline Queue'}
            </button>
          </form>
        )}
      </div>

      {/* Instructor & Admin: Student OP Hours Filter */}
      {isOfficer && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Filter className="w-4 h-4 text-brand-700" />
            Student OP Duty Hours Filter
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input
              placeholder="Search student name or ID..."
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              className="input"
            />
            <select
              value={filterOfficeId}
              onChange={(e) => setFilterOfficeId(e.target.value)}
              className="input"
            >
              <option value="">All Offices</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.officeCode} — {o.officeName}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={filterFrom}
              onChange={(e) => setFilterFrom(e.target.value)}
              className="input"
              title="From date"
            />
            <input
              type="date"
              value={filterTo}
              onChange={(e) => setFilterTo(e.target.value)}
              className="input"
              title="To date"
            />
            <button
              type="button"
              onClick={() => loadStudentHours()}
              className="bg-brand-800 hover:bg-brand-900 text-white rounded-lg px-4 py-2 text-sm font-medium"
            >
              Apply Filter
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="table-base">
              <thead className="table-head">
                <tr>
                  <th className="px-3 py-2.5">Student OP</th>
                  <th className="px-3 py-2.5">ID / Serial / Course</th>
                  <th className="px-3 py-2.5">Office &amp; Campus</th>
                  <th className="px-3 py-2.5">Verified Hours</th>
                  <th className="px-3 py-2.5">Midterm / Finals</th>
                  <th className="px-3 py-2.5">Pending Hours</th>
                  <th className="px-3 py-2.5">Remaining</th>
                  <th className="px-3 py-2.5">Progress</th>
                </tr>
              </thead>
              <tbody className="table-body">
                {studentHours.map((row) => (
                  <tr key={row.student.id}>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">
                        {row.student.cadetRank ? `${row.student.cadetRank} ` : ''}
                        {row.student.fullName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {row.student.designatedPosition ?? 'Student OP'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">
                      <div>{row.student.studentId ?? '—'} {row.student.serialNumber ? `· ${row.student.serialNumber}` : ''}</div>
                      <div className="text-slate-400">{row.student.courseYearSection ?? ''}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="font-medium">{row.student.office?.officeCode ?? 'Unassigned'}</div>
                      <div className="text-slate-400">{row.student.campus?.campusCode ?? ''}</div>
                    </td>
                    <td className="px-3 py-2.5 font-bold text-brand-800">{row.verifiedHours} hrs</td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">
                      <div>M: {row.midtermVerifiedHours ?? 0}/{row.midtermRequiredHours ?? 36}h</div>
                      <div>F: {row.finalsVerifiedHours ?? 0}/{row.finalsRequiredHours ?? 36}h</div>
                    </td>
                    <td className="px-3 py-2.5 text-amber-700">{row.provisionalHours} hrs</td>
                    <td className="px-3 py-2.5">{row.remainingHours} hrs</td>
                    <td className="px-3 py-2.5 font-medium">{row.completionPercentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Attendance History */}
      <div className="table-wrap">
        <table className="table-base">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Personnel</th>
              <th className="px-4 py-3">Office</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Hours</th>
              <th className="px-4 py-3">Status</th>
              {isInstructor && <th className="px-4 py-3">Verify</th>}
            </tr>
          </thead>
          <tbody className="table-body">
            {logs.map((l) => (
              <tr
                key={l.id}
                id={`duty-log-${l.id}`}
                className={
                  l.id === focusId
                    ? 'bg-brand-50/70 shadow-[inset_3px_0_0_0_var(--color-brand-700)]'
                    : undefined
                }
              >
                <td className="px-4 py-3">{l.dutyDate.slice(0, 10)}</td>
                <td className="px-4 py-3 font-medium">
                  {l.user.cadetRank ? `${l.user.cadetRank} ` : ''}
                  {l.user.fullName}
                </td>
                <td className="px-4 py-3">{l.assignment.office.officeCode}</td>
                <td className="px-4 py-3 text-xs">
                  <span>{l.attendanceMethod}</span>
                  {l.isLateSync && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                      Late Sync
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-medium">{l.computedHours} hrs</td>
                <td className="px-4 py-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      l.approvalStatus === 'APPROVED'
                        ? 'bg-brand-100 text-brand-800'
                        : l.approvalStatus === 'REJECTED'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {l.approvalStatus}
                  </span>
                </td>
                {isInstructor && (
                  <td className="px-4 py-3 space-x-2">
                    {l.approvalStatus === 'PENDING' && (
                      <>
                        <button
                          onClick={() => handleApproveLog(l.id, 'APPROVED')}
                          className="text-xs text-brand-800 hover:underline font-medium"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleApproveLog(l.id, 'REJECTED')}
                          className="text-xs text-red-700 hover:underline font-medium"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
