import { Building2, Handshake, LayoutDashboard, UserSearch, UsersRound } from "lucide-react";
import DashboardShell from "./DashboardShell";

const NAV_GROUPS = [
  {
    label: "Administration",
    items: [
      { to: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
      { to: "/admin/recruiters", label: "Recruiters", icon: UsersRound },
      { to: "/admin/candidates", label: "Candidates", icon: UserSearch },
      { to: "/admin/bd", label: "Business Development", icon: Handshake },
      { to: "/admin/clients", label: "Clients", icon: Building2 },
    ],
  },
];

export default function AdminLayout() {
  return <DashboardShell navGroups={NAV_GROUPS} workspaceLabel="Master control" />;
}
