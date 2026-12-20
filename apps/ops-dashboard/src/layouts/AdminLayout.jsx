import { useAuth } from "../context/AuthContext";
import DashboardShell from "./DashboardShell";
import { buildNav } from "./navConfig";

export default function AdminLayout() {
  const { role } = useAuth();
  return <DashboardShell navGroups={buildNav(role)} workspaceLabel="Master control" />;
}
