import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import ProtectedRoute, { FullScreenLoader } from "./components/ProtectedRoute";
import ScrollReveal from "./components/ScrollReveal";
import AdminLayout from "./layouts/AdminLayout";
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
import { ROLE_HOME } from "./utils/constants";

function HomeRedirect() {
  const { user, role, loading } = useAuth();
  if (loading) return <FullScreenLoader label="Opening your workspace…" />;
  if (user && role) return <Navigate to={ROLE_HOME[role] || "/login"} replace />;
  return <Navigate to="/login" replace />;
}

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
          <ProtectedRoute allowedRoles={["master", "manager", "recruiter"]}>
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
