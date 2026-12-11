import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './app/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { OpCheckInPage } from './pages/OpCheckInPage';
import { DashboardPage } from './pages/DashboardPage';
import { UsersPage } from './pages/UsersPage';
import { OfficesPage } from './pages/OfficesPage';
import { AttendancePage } from './pages/AttendancePage';
import { TasksPage } from './pages/TasksPage';
import { PipelinePage } from './pages/PipelinePage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { EvaluationsPage } from './pages/EvaluationsPage';
import { ClearancePage } from './pages/ClearancePage';
import { PeriodsPage } from './pages/PeriodsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { GuidePage } from './pages/GuidePage';
import { AccountPage } from './pages/AccountPage';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-200 border-t-brand-800" />
          <div className="text-sm font-medium text-slate-500">Loading MinSU-ROTC OPMS…</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/op-checkin" element={<OpCheckInPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/op-checkin" element={<OpCheckInPage />} />
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/offices" element={<OfficesPage />} />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/pipeline" element={<PipelinePage />} />
        <Route path="/approvals" element={<ApprovalsPage />} />
        <Route path="/evaluations" element={<EvaluationsPage />} />
        <Route path="/clearance" element={<ClearancePage />} />
        <Route path="/periods" element={<PeriodsPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
