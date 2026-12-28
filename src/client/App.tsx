import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getActiveSchool, getStoredUser, getToken, type UserSession } from './lib/api';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import { OnboardSchoolPage } from './pages/OnboardSchoolPage';
import { DashboardPage } from './pages/DashboardPage';
import { WhatsAppInboxPage } from './pages/WhatsAppInboxPage';
import { AdmissionsPage } from './pages/AdmissionsPage';
import { StudentsPage } from './pages/StudentsPage';
import { HomeworkPage } from './pages/HomeworkPage';
import { ExamsPage } from './pages/ExamsPage';
import { NoticesDiaryPage } from './pages/NoticesDiaryPage';
import { ResultsPage } from './pages/ResultsPage';
import { FeesPage } from './pages/FeesPage';
import { AttendancePage } from './pages/AttendancePage';
import { GatePassPage } from './pages/GatePassPage';
import { AutomationLogsPage } from './pages/AutomationLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicAdmissionForm } from './pages/PublicAdmissionForm';
import { PublicReportCard } from './pages/PublicReportCard';
import { PublicReceiptPage } from './pages/PublicReceiptPage';
import { PublicGatePassPage } from './pages/PublicGatePassPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const RoleRoute: React.FC<{ roles: Array<Exclude<UserSession['role'], 'super_admin'>>; children: React.ReactNode }> = ({
  roles,
  children,
}) => {
  const user = getStoredUser();
  if (!user) return <Navigate to="/login" replace />;
  const effectiveRole = user.role === 'super_admin' ? 'admin' : user.role;
  if (!roles.includes(effectiveRole)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const SuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const user = getStoredUser();
  if (user?.role !== 'super_admin') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const SchoolHomeRoute: React.FC = () => {
  const user = getStoredUser();
  const activeSchool = getActiveSchool();
  if (user?.role === 'super_admin' && !activeSchool?.id) {
    return <Navigate to="/super-admin" replace />;
  }
  return <DashboardPage />;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/s/:slug/login" element={<LoginPage />} />
        <Route path="/onboard/:token" element={<OnboardSchoolPage />} />
        <Route path="/apply" element={<PublicAdmissionForm />} />
        <Route path="/apply/:token" element={<PublicAdmissionForm />} />
        <Route path="/s/:slug/apply" element={<PublicAdmissionForm />} />
        <Route path="/report-card/:token" element={<PublicReportCard />} />
        <Route path="/receipt/:token" element={<PublicReceiptPage />} />
        <Route path="/pass/:code" element={<PublicGatePassPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<SchoolHomeRoute />} />
          <Route
            path="super-admin"
            element={
              <SuperAdminRoute>
                <SuperAdminPage />
              </SuperAdminRoute>
            }
          />
          <Route
            path="whatsapp"
            element={
              <RoleRoute roles={['admin', 'admission']}>
                <WhatsAppInboxPage />
              </RoleRoute>
            }
          />
          <Route
            path="admissions"
            element={
              <RoleRoute roles={['admin', 'admission']}>
                <AdmissionsPage />
              </RoleRoute>
            }
          />
          <Route
            path="students"
            element={
              <RoleRoute roles={['admin', 'teacher', 'admission', 'accounts']}>
                <StudentsPage />
              </RoleRoute>
            }
          />
          <Route
            path="homework"
            element={
              <RoleRoute roles={['admin', 'teacher']}>
                <HomeworkPage />
              </RoleRoute>
            }
          />
          <Route
            path="exams"
            element={
              <RoleRoute roles={['admin', 'teacher']}>
                <ExamsPage />
              </RoleRoute>
            }
          />
          <Route
            path="notices"
            element={
              <RoleRoute roles={['admin', 'teacher']}>
                <NoticesDiaryPage />
              </RoleRoute>
            }
          />
          <Route
            path="attendance"
            element={
              <RoleRoute roles={['admin', 'teacher']}>
                <AttendancePage />
              </RoleRoute>
            }
          />
          <Route
            path="results"
            element={
              <RoleRoute roles={['admin', 'teacher']}>
                <ResultsPage />
              </RoleRoute>
            }
          />
          <Route
            path="gate-pass"
            element={
              <RoleRoute roles={['admin', 'admission', 'teacher']}>
                <GatePassPage />
              </RoleRoute>
            }
          />
          <Route
            path="fees"
            element={
              <RoleRoute roles={['admin', 'accounts']}>
                <FeesPage />
              </RoleRoute>
            }
          />
          <Route
            path="logs"
            element={
              <RoleRoute roles={['admin', 'accounts']}>
                <AutomationLogsPage />
              </RoleRoute>
            }
          />
          <Route
            path="settings"
            element={
              <RoleRoute roles={['admin']}>
                <SettingsPage />
              </RoleRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
