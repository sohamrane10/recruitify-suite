export const APP_NAME = (import.meta.env.VITE_BRAND_NAME || "Recruitify").trim() || "Recruitify";

export const PIPELINE_STAGES = [
  "Yet to be Contacted",
  "Screening",
  "Online Interview Scheduled",
  "Online Interview Cleared",
  "In-Person Interview",
  "Shortlisted For Further Rounds",
  "Offer Stage",
];

export const TERMINAL_STAGES = ["Rejected", "Rejected by Client"];

export const LEGACY_STAGES = ["Pending Review", "Sourced", "Internal Shortlist", "Client Shortlist 1"];

export const STAGES = [...PIPELINE_STAGES, ...TERMINAL_STAGES, ...LEGACY_STAGES];

export const STAGE_HELP = {
  "Yet to be Contacted": "Newly added candidate. No outreach sent yet.",
  Screening: "CV screening in progress or completed.",
  "Online Interview Scheduled": "Online AI interview is scheduled.",
  "Online Interview Cleared": "Cleared the online interview round.",
  "In-Person Interview": "Invited for an in-person interview.",
  "Shortlisted For Further Rounds": "Shortlisted for further interview rounds.",
  "Offer Stage": "Offer stage. Reserves one client vacancy.",
  Rejected: "Rejected in the process.",
  "Rejected by Client": "Rejected by the client.",
};

export const ROLE_HOME = {
  master: "/app/overview",
  manager: "/app/overview",
  recruiter: "/app/overview",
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

export const INTERVIEW_WEIGHT_LABELS = {
  technical_knowledge: "Technical Knowledge",
  problem_solving: "Problem Solving",
  communication: "Communication",
  role_experience: "Role Experience",
  confidence_clarity: "Confidence & Clarity",
};

export const SCREENING_WEIGHT_LABELS = {
  technical_stack: "Technical Stack",
  relevant_experience: "Relevant Experience",
  role_domain_alignment: "Role / Domain Alignment",
  career_continuity_currency: "Career Continuity & Currency",
  communication_clarity: "Communication / Clarity",
};

export const PSYCH_SCORE_LABELS = {
  cultural_fit: "Cultural Fit",
  cognitive_thinking: "Cognitive Thinking",
  critical_thinking: "Critical Thinking",
  communication: "Communication",
  leadership: "Leadership",
  overall: "Overall",
};

export const PSYCH_TYPE_LABELS = {
  situational_judgment: "Situational Judgement",
  cognitive: "Cognitive Reasoning",
  critical_thinking: "Critical Thinking",
  culture_fit: "Cultural Fit",
  leadership: "Leadership",
  communication: "Communication",
};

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
