import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getToken } from './lib/api';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { WhatsAppInboxPage } from './pages/WhatsAppInboxPage';
import { AdmissionsPage } from './pages/AdmissionsPage';
import { StudentsPage } from './pages/StudentsPage';
import { HomeworkPage } from './pages/HomeworkPage';
import { ExamsPage } from './pages/ExamsPage';
import { NoticesDiaryPage } from './pages/NoticesDiaryPage';
import { ResultsPage } from './pages/ResultsPage';
import { FeesPage } from './pages/FeesPage';
import { AutomationLogsPage } from './pages/AutomationLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicAdmissionForm } from './pages/PublicAdmissionForm';
import { PublicReportCard } from './pages/PublicReportCard';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/apply" element={<PublicAdmissionForm />} />
        <Route path="/apply/:token" element={<PublicAdmissionForm />} />
        <Route path="/report-card/:token" element={<PublicReportCard />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="whatsapp" element={<WhatsAppInboxPage />} />
          <Route path="admissions" element={<AdmissionsPage />} />
          <Route path="students" element={<StudentsPage />} />
          <Route path="homework" element={<HomeworkPage />} />
          <Route path="exams" element={<ExamsPage />} />
          <Route path="notices" element={<NoticesDiaryPage />} />
          <Route path="results" element={<ResultsPage />} />
          <Route path="fees" element={<FeesPage />} />
          <Route path="logs" element={<AutomationLogsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
