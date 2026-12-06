import React, { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface CheckInResponse {
  action: 'TIME_IN' | 'TIME_OUT';
  studentName: string;
  officeCode: string;
  hours?: number;
}

export function OpCheckInPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') ?? '';

  const [sessionToken, setSessionToken] = useState(tokenFromUrl);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<CheckInResponse>('/api/attendance/link-checkin', {
        method: 'POST',
        body: JSON.stringify({ sessionToken, identifier, password }),
      });
      setResult(res);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-950 via-green-900 to-slate-900 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 space-y-5">
        <div className="text-center space-y-1.5">
          <div className="mx-auto w-11 h-11 rounded-xl bg-green-100 text-green-900 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Student OP Duty Check-In</h1>
          <p className="text-xs text-slate-500">
            Enter your Student ID or Email and password to record your OP duty log.
          </p>
        </div>

        {result && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-sm text-green-900 space-y-1">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4" />
              {result.action === 'TIME_IN' ? 'OP Time-In Recorded!' : 'OP Time-Out Recorded!'}
            </div>
            <div>Student: {result.studentName}</div>
            <div>Office: {result.officeCode}</div>
            {result.hours !== undefined && <div>Rendered: {result.hours} hrs</div>}
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {!tokenFromUrl && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Instructor Session Token
              </label>
              <input
                required
                placeholder="ROTC-..."
                value={sessionToken}
                onChange={(e) => setSessionToken(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Student ID or Email
            </label>
            <input
              required
              placeholder="e.g. 2024-00214 or cadet.op@minsu.edu.ph"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-green-800 hover:bg-green-900 disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg text-sm"
          >
            {submitting ? 'Recording...' : 'Record OP Time-In / Time-Out'}
          </button>
        </form>

        <div className="text-center">
          <Link to="/" className="text-xs text-green-800 hover:underline">
            Go to Student OP Portal Login
          </Link>
        </div>
      </div>
    </div>
  );
}
