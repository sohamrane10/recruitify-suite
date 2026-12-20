import {
  BrainCircuit,
  BriefcaseBusiness,
  Building2,
  Handshake,
  LayoutDashboard,
  LayoutGrid,
  ScanSearch,
  Settings as SettingsIcon,
  ShieldCheck,
  UserSearch,
  UsersRound,
  Video,
  Workflow,
} from "lucide-react";

export function buildNav(role) {
  const groups = [
    {
      label: "Recruitify",
      items: [
        { to: "/app/overview", label: "Overview", icon: LayoutDashboard },
        { to: "/app/pipeline", label: "Candidate Pipeline", icon: Workflow },
        { to: "/app/screening", label: "CV Screening", icon: ScanSearch },
        { to: "/app/interviews", label: "AI Interviews", icon: Video },
        { to: "/app/psychometric", label: "Psychometrics", icon: BrainCircuit },
        { to: "/app/jobs", label: "Job Architect", icon: BriefcaseBusiness },
        { to: "/team/dashboard", label: "Team Workspace", icon: LayoutGrid },
        { to: "/app/settings", label: "Settings", icon: SettingsIcon },
      ],
    },
  ];

  if (role === "master") {
    groups.push({
      label: "Administration",
      items: [
        { to: "/admin/dashboard", label: "Admin Overview", icon: ShieldCheck },
        { to: "/admin/candidates", label: "All Candidates", icon: UserSearch },
        { to: "/admin/recruiters", label: "Staff Accounts", icon: UsersRound },
        { to: "/admin/bd", label: "Business Development", icon: Handshake },
        { to: "/admin/clients", label: "Clients", icon: Building2 },
      ],
    });
  }

  return groups;
}
