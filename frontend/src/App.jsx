import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardLayout from './layouts/DashboardLayout';
import DashboardOverview from './pages/DashboardOverview';
import JobsListPage from './pages/JobsListPage';
import JobFormPage from './pages/JobFormPage';
import JobDetailsPage from './pages/JobDetailsPage';
import CandidatesPage from './pages/CandidatesPage';
import CandidateEvaluationPage from './pages/CandidateEvaluationPage';
import EvaluationsDashboardPage from './pages/EvaluationsDashboardPage';
import PublicApplyPage from './pages/PublicApplyPage';
import SystemHealthPanel from './components/SystemHealthPanel';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/apply/:jobSlug" element={<PublicApplyPage />} />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardOverview />} />
          <Route path="jobs" element={<JobsListPage />} />
          <Route path="jobs/new" element={<JobFormPage />} />
          <Route path="jobs/:id" element={<JobDetailsPage />} />
          <Route path="jobs/:id/edit" element={<JobFormPage />} />
          <Route path="candidates" element={<CandidatesPage />} />
          <Route path="candidates/:id" element={<CandidateEvaluationPage />} />
          <Route path="evaluations" element={<EvaluationsDashboardPage />} />
          <Route
            path="health"
            element={
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">System Health</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    Real-time diagnostics across Frontend, Node.js Backend, MongoDB, and FastAPI.
                  </p>
                </div>
                <SystemHealthPanel />
              </div>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
