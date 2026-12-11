import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Award, Download, FileCheck2, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';

interface ClearanceRow {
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
  verifiedTasksCount: number;
  evaluationCompleted: boolean;
  eligibleToClear: boolean;
  recommendedStatus: string;
  issuedClearance?: {
    id: number;
    clearanceStatus: string;
    verificationHash: string;
    issuedAt: string;
    approver?: { fullName: string; cadetRank?: string | null } | null;
  } | null;
}

interface Period {
  id: number;
  academicYear: string;
  semester: string;
  periodName: string;
  requiredHours: number;
}

interface DtrLog {
  id: number;
  dutyDate: string;
  timeIn: string;
  timeOut?: string | null;
  attendanceMethod: string;
  officeCode: string;
  hours: number;
  tasks: { taskDescription: string; completionStatus: string }[];
}

interface DtrResponse {
  student: {
    id: number;
    fullName: string;
    cadetRank?: string | null;
    studentId?: string | null;
    serialNumber?: string | null;
    courseYearSection?: string | null;
    designatedPosition?: string | null;
    campus?: { campusName: string } | null;
    officeAssignments: {
      office: { officeCode: string; officeName: string };
      supervisor?: { fullName: string; cadetRank?: string | null } | null;
    }[];
  };
  period: Period | null;
  logs: DtrLog[];
  totalVerifiedHours: number;
}

export function ClearancePage() {
  const { hasRole } = useAuth();
  const canIssue = hasRole('ADMIN_S1', 'INSTRUCTOR', 'COMMANDANT');

  const [period, setPeriod] = useState<Period | null>(null);
  const [rows, setRows] = useState<ClearanceRow[]>([]);
  const [dtr, setDtr] = useState<DtrResponse | null>(null);
  const [activeClearance, setActiveClearance] = useState<ClearanceRow | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadStatus() {
    const res = await apiFetch<{ period: Period; clearances: ClearanceRow[] }>('/api/clearance/status');
    setPeriod(res.period);
    setRows(res.clearances);
  }

  useEffect(() => {
    loadStatus().catch((err) => setError(err.message));
  }, []);

  async function handleIssue(row: ClearanceRow, clearanceStatus: 'CLEARED' | 'PENDING_HOURS' | 'FOR_REMEDIAL') {
    if (!period) return;
    setError('');
    setMessage('');
    try {
      await apiFetch('/api/clearance/issue', {
        method: 'POST',
        body: JSON.stringify({
          studentOpId: row.student.id,
          periodId: period.id,
          clearanceStatus,
        }),
      });
      setMessage(`Clearance status updated to ${clearanceStatus} for ${row.student.fullName}.`);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue clearance');
    }
  }

  async function handleOpenDtr(row: ClearanceRow) {
    setError('');
    try {
      const data = await apiFetch<DtrResponse>(`/api/clearance/dtr/${row.student.id}`);
      setDtr(data);
      setActiveClearance(row);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load DTR');
    }
  }

  function handleExportCsv() {
    if (!dtr) return;
    const header = ['Date', 'Office', 'Time In', 'Time Out', 'Method', 'Verified Hours', 'Tasks'];
    const csvRows = dtr.logs.map((l) => [
      l.dutyDate.slice(0, 10),
      l.officeCode,
      new Date(l.timeIn).toLocaleTimeString(),
      l.timeOut ? new Date(l.timeOut).toLocaleTimeString() : '',
      l.attendanceMethod,
      String(l.hours),
      `"${l.tasks.map((t) => t.taskDescription).join('; ').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MinSU-ROTC-DTR-${dtr.student.studentId ?? dtr.student.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold text-slate-900">Office Clearance &amp; Official DTR</h1>
        <p className="text-sm text-slate-500">
          End-of-semester ROTC office clearance status, QR-verified certificates, and printable MinSU-DMST DTRs.
        </p>
      </div>

      {message && (
        <div className="print:hidden bg-green-50 border border-green-200 text-green-800 text-sm p-3 rounded-lg">
          {message}
        </div>
      )}
      {error && (
        <div className="print:hidden bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">
          {error}
        </div>
      )}

      {period && (
        <div className="print:hidden bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-2 text-sm">
          <div>
            <span className="font-semibold text-slate-900">
              {period.academicYear} · {period.semester} · {period.periodName}
            </span>
          </div>
          <div className="text-xs text-slate-600">
            Required Duty Hours: <strong>{period.requiredHours} hrs</strong>
          </div>
        </div>
      )}

      {/* Clearance Status Table */}
      <div className="print:hidden bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Student OP</th>
              <th className="px-4 py-3">Office</th>
              <th className="px-4 py-3">Verified / Req</th>
              <th className="px-4 py-3">Tasks</th>
              <th className="px-4 py-3">Evaluation</th>
              <th className="px-4 py-3">Clearance Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const status = r.issuedClearance?.clearanceStatus ?? r.recommendedStatus;
              return (
                <tr key={r.student.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {r.student.cadetRank ? `${r.student.cadetRank} ` : ''}
                      {r.student.fullName}
                    </div>
                    <div className="text-xs text-slate-500">{r.student.studentId ?? '—'}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{r.student.office?.officeCode ?? '—'}</td>
                  <td className="px-4 py-3 font-semibold">
                    {r.verifiedHours} / {r.requiredHours} hrs
                  </td>
                  <td className="px-4 py-3 text-xs">{r.verifiedTasksCount} verified</td>
                  <td className="px-4 py-3 text-xs">
                    {r.evaluationCompleted ? (
                      <span className="text-green-700 font-medium">Completed</span>
                    ) : (
                      <span className="text-amber-700">Pending</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        status === 'CLEARED'
                          ? 'bg-green-100 text-green-800'
                          : status === 'FOR_REMEDIAL'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {status}
                    </span>
                  </td>
                  <td className="px-4 py-3 space-x-2 text-xs whitespace-nowrap">
                    <button
                      onClick={() => handleOpenDtr(r)}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-green-900 font-medium"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" /> DTR / Print
                    </button>
                    {canIssue && r.eligibleToClear && (
                      <button
                        onClick={() => handleIssue(r, 'CLEARED')}
                        className="inline-flex items-center gap-1 text-green-800 hover:underline font-semibold"
                      >
                        <Award className="w-3.5 h-3.5" /> Issue Cleared
                      </button>
                    )}
                    {canIssue && !r.eligibleToClear && (
                      <button
                        onClick={() => handleIssue(r, 'FOR_REMEDIAL')}
                        className="text-amber-700 hover:underline font-medium"
                      >
                        Mark Remedial
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Printable A4 MinSU-DMST DTR & Clearance Certificate */}
      {dtr && activeClearance && (
        <div className="bg-white rounded-xl border border-slate-300 p-6 md:p-8 shadow-sm space-y-6 print:border-0 print:shadow-none print:p-0">
          <div className="print:hidden flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
            <span className="font-semibold text-sm text-slate-800">
              Official Printable MinSU-DMST DTR &amp; Clearance Preview
            </span>
            <div className="flex gap-2">
              <button
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-800 hover:bg-green-900 text-white text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" /> Print A4
              </button>
            </div>
          </div>

          <div className="text-center border-b-2 border-slate-800 pb-4">
            <div className="text-xs uppercase tracking-widest text-slate-600">
              Republic of the Philippines
            </div>
            <div className="text-lg font-extrabold text-slate-900">
              MINDORO STATE UNIVERSITY — DEPARTMENT OF MILITARY SCIENCE AND TACTICS (DMST)
            </div>
            <div className="text-xs font-semibold text-green-900">
              ROTC OFFICE PERSONNEL DAILY TIME RECORD (DTR) &amp; SEMESTER CLEARANCE
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div>
                <span className="text-slate-500">Cadet Name:</span>{' '}
                <strong>
                  {dtr.student.cadetRank ? `${dtr.student.cadetRank} ` : ''}
                  {dtr.student.fullName}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Student ID / Serial No.:</span>{' '}
                {dtr.student.studentId ?? '—'} {dtr.student.serialNumber ? `/ ${dtr.student.serialNumber}` : ''}
              </div>
              <div>
                <span className="text-slate-500">Course / Year / Section:</span>{' '}
                {dtr.student.courseYearSection ?? '—'}
              </div>
            </div>
            <div>
              <div>
                <span className="text-slate-500">Campus:</span>{' '}
                {dtr.student.campus?.campusName ?? '—'}
              </div>
              <div>
                <span className="text-slate-500">Assigned Office:</span>{' '}
                {dtr.student.officeAssignments[0]?.office.officeName ?? '—'}
              </div>
              <div>
                <span className="text-slate-500">Total Verified Hours:</span>{' '}
                <strong className="text-green-900">{dtr.totalVerifiedHours} hrs</strong>
              </div>
            </div>
          </div>

          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-2 py-1.5 text-left">Date</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Office</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Time In</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Time Out</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Hours</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Accomplishments</th>
              </tr>
            </thead>
            <tbody>
              {dtr.logs.map((l) => (
                <tr key={l.id}>
                  <td className="border border-slate-300 px-2 py-1.5">{l.dutyDate.slice(0, 10)}</td>
                  <td className="border border-slate-300 px-2 py-1.5">{l.officeCode}</td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    {new Date(l.timeIn).toLocaleTimeString()}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    {l.timeOut ? new Date(l.timeOut).toLocaleTimeString() : '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 font-semibold">{l.hours}</td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    {l.tasks.map((t) => t.taskDescription).join('; ') || '—'}
                  </td>
                </tr>
              ))}
              {dtr.logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="border border-slate-300 px-2 py-4 text-center text-slate-500">
                    No approved duty logs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="flex flex-wrap items-end justify-between gap-6 pt-4 border-t border-slate-200 text-xs">
            <div className="space-y-4">
              <div>
                <div className="font-semibold text-slate-900">
                  Clearance Status: {activeClearance.issuedClearance?.clearanceStatus ?? activeClearance.recommendedStatus}
                </div>
                <div className="text-slate-500">
                  Approved By:{' '}
                  {activeClearance.issuedClearance?.approver
                    ? `${activeClearance.issuedClearance.approver.cadetRank ?? ''} ${activeClearance.issuedClearance.approver.fullName}`
                    : 'Pending Sign-Off'}
                </div>
              </div>
              <div className="pt-4 border-t border-slate-400 w-56 text-center text-slate-600">
                ROTC Commandant / Approving Officer
              </div>
            </div>

            {activeClearance.issuedClearance?.verificationHash && (
              <div className="flex items-center gap-3">
                <QRCodeSVG
                  value={`${window.location.origin}/api/clearance/verify/${activeClearance.issuedClearance.verificationHash}`}
                  size={76}
                />
                <div className="text-[10px] text-slate-500 max-w-[180px]">
                  <div className="font-bold text-slate-700">Tamper-Evident QR</div>
                  <div>Ref: {activeClearance.issuedClearance.verificationHash}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
