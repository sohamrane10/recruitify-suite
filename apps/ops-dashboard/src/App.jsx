import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import ProtectedRoute, { FullScreenLoader } from "./components/ProtectedRoute";
import ScrollReveal from "./components/ScrollReveal";
import AdminLayout from "./layouts/AdminLayout";
import AppLayout from "./layouts/AppLayout";
import TeamLayout from "./layouts/TeamLayout";
import LoginSelector from "./pages/auth/LoginSelector";
import MasterLogin from "./pages/auth/MasterLogin";
import ManagerLogin from "./pages/auth/ManagerLogin";
import RecruiterLogin from "./pages/auth/RecruiterLogin";
import AdminOverview from "./pages/admin/AdminOverview";
import AdminRecruiters from "./pages/admin/AdminRecruiters";
import AdminCandidates from "./pages/admin/AdminCandidates";
import AdminBD from "./pages/admin/AdminBD";
import AdminClients from "./pages/admin/AdminClients";
import TeamWorkspace from "./pages/team/TeamWorkspace";
import Overview from "./pages/app/Overview";
import Pipeline from "./pages/app/Pipeline";
import Jobs from "./pages/app/Jobs";
import Screening from "./pages/app/Screening";
import ScreeningDetail from "./pages/app/ScreeningDetail";
import Interviews from "./pages/app/Interviews";
import Psychometric from "./pages/app/Psychometric";
import PsychometricDetail from "./pages/app/PsychometricDetail";
import Settings from "./pages/app/Settings";
import CandidateInterview from "./pages/app/CandidateInterview";
import { ROLE_HOME } from "./utils/constants";

function HomeRedirect() {
  const { user, role, loading } = useAuth();
  if (loading) return <FullScreenLoader label="Opening your workspace…" />;
  if (user && role) return <Navigate to={ROLE_HOME[role] || "/login"} replace />;
  return <Navigate to="/login" replace />;
}

const STAFF = ["master", "manager", "recruiter"];

export default function App() {
  return (
    <>
      <ScrollReveal />
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<LoginSelector />} />
        <Route path="/login/master" element={<MasterLogin />} />
        <Route path="/login/manager" element={<ManagerLogin />} />
        <Route path="/login/recruiter" element={<RecruiterLogin />} />
        <Route path="/interview/:token" element={<CandidateInterview />} />

        <Route
          path="/app"
          element={
            <ProtectedRoute allowedRoles={STAFF}>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<Overview />} />
          <Route path="pipeline" element={<Pipeline />} />
          <Route path="jobs" element={<Jobs />} />
          <Route path="screening" element={<Screening />} />
          <Route path="screening/:id" element={<ScreeningDetail />} />
          <Route path="interviews" element={<Interviews />} />
          <Route path="psychometric" element={<Psychometric />} />
          <Route path="psychometric/:id" element={<PsychometricDetail />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="overview" replace />} />
        </Route>

        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={["master"]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminOverview />} />
          <Route path="recruiters" element={<AdminRecruiters />} />
          <Route path="candidates" element={<AdminCandidates />} />
          <Route path="bd" element={<AdminBD />} />
          <Route path="clients" element={<AdminClients />} />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Route>

        <Route
          path="/team"
          element={
            <ProtectedRoute allowedRoles={STAFF}>
              <TeamLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<TeamWorkspace />} />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
