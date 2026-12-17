import { LayoutGrid, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import DashboardShell from "./DashboardShell";

export default function TeamLayout() {
  const { role } = useAuth();
  const groups = [
    {
      label: "Workspace",
      items: [{ to: "/team/dashboard", label: "Team Workspace", icon: LayoutGrid }],
    },
  ];

  if (role === "master") {
    groups.push({
      label: "Administration",
      items: [{ to: "/admin/dashboard", label: "Admin Console", icon: ShieldCheck }],
    });
  }

  return <DashboardShell navGroups={groups} workspaceLabel="Team workspace" />;
}
