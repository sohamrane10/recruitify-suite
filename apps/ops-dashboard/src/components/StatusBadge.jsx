const STAGE_STYLES = {
  "Pending Review": "border-slate-400/30 bg-slate-500/15 text-slate-200",
  Sourced: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  "Internal Shortlist": "border-violet-400/40 bg-violet-500/15 text-violet-200",
  "Client Shortlist 1": "border-amber-400/35 bg-amber-500/15 text-amber-200",
  "Offer Stage": "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  Rejected: "border-rose-400/35 bg-rose-500/15 text-rose-200",
  "Rejected by Client": "border-rose-400/35 bg-rose-500/15 text-rose-200",
};

const CATEGORY_STYLES = {
  Elite: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  Strong: "border-violet-400/40 bg-violet-500/15 text-violet-200",
  Considerations: "border-amber-400/35 bg-amber-500/15 text-amber-200",
  Irrelevant: "border-rose-400/35 bg-rose-500/15 text-rose-200",
};

const RECOMMENDATION_STYLES = {
  ACCEPTED: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  REJECTED: "border-rose-400/35 bg-rose-500/15 text-rose-200",
};

const CLIENT_STYLES = {
  Active: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  Pending: "border-amber-400/35 bg-amber-500/15 text-amber-200",
  Inactive: "border-slate-400/30 bg-slate-500/15 text-slate-300",
};

const ROLE_STYLES = {
  master: "border-violet-400/40 bg-violet-500/15 text-violet-200",
  manager: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  recruiter: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
};

const DOT_STYLES = {
  "Pending Review": "bg-slate-400",
  Sourced: "bg-sky-400",
  "Internal Shortlist": "bg-violet-400",
  "Client Shortlist 1": "bg-amber-400",
  "Offer Stage": "bg-emerald-400",
  Rejected: "bg-rose-400",
  "Rejected by Client": "bg-rose-400",
  Active: "bg-emerald-400",
  Pending: "bg-amber-400",
  Inactive: "bg-slate-400",
  Elite: "bg-emerald-400",
  Strong: "bg-violet-400",
  Considerations: "bg-amber-400",
  Irrelevant: "bg-rose-400",
  master: "bg-violet-400",
  manager: "bg-sky-400",
  recruiter: "bg-emerald-400",
};

function stylesFor(type, value) {
  if (type === "category") return CATEGORY_STYLES[value];
  if (type === "recommendation") return RECOMMENDATION_STYLES[value];
  if (type === "client") return CLIENT_STYLES[value];
  if (type === "role") return ROLE_STYLES[value];
  if (type === "plain") return "border-white/10 bg-white/[0.05] text-slate-200";
  return STAGE_STYLES[value];
}

export default function StatusBadge({ value, type = "stage", className = "" }) {
  const label = value || "—";
  const styles = stylesFor(type, label) || "border-white/10 bg-white/[0.05] text-slate-200";
  const dot = DOT_STYLES[label];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none ${styles} ${className}`}
    >
      {dot && type !== "recommendation" ? <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" /> : null}
      {label}
    </span>
  );
}
