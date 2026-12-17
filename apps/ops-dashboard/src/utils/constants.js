export const APP_NAME = (import.meta.env.VITE_BRAND_NAME || "Recruitify").trim() || "Recruitify";

export const STAGES = [
  "Pending Review",
  "Sourced",
  "Internal Shortlist",
  "Client Shortlist 1",
  "Offer Stage",
  "Rejected",
  "Rejected by Client",
];

export const PIPELINE_STAGES = ["Pending Review", "Sourced", "Internal Shortlist", "Client Shortlist 1", "Offer Stage"];

export const TERMINAL_STAGES = ["Rejected", "Rejected by Client"];

export const ROLE_HOME = {
  master: "/admin/dashboard",
  manager: "/team/dashboard",
  recruiter: "/team/dashboard",
};

export const ROLE_LABELS = {
  master: "Master",
  manager: "Manager",
  recruiter: "Recruiter",
};

export const CLIENT_STATUS_OPTIONS = ["Active", "Inactive"];

export const MAX_CV_MB = 10;
export const ALLOWED_CV_EXTENSIONS = ["pdf", "docx", "txt", "png", "jpg", "jpeg", "webp"];

export const CATEGORY_BUCKETS = [
  { name: "Elite", range: "90–100%" },
  { name: "Strong", range: "75–89%" },
  { name: "Considerations", range: "50–74%" },
  { name: "Irrelevant", range: "0–49%" },
];

export function canApprove(role) {
  return role === "master" || role === "manager";
}

export function canDeleteClients(role) {
  return role === "master" || role === "manager";
}

export function formatDate(value, withTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (withTime) {
    return date.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function getInitials(name, email) {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export function displayName(user) {
  if (!user) return "Staff member";
  return user.user_metadata?.full_name || user.email?.split("@")[0] || "Staff member";
}
