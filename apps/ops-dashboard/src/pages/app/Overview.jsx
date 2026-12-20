import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BrainCircuit,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  FileSearch,
  Handshake,
  RefreshCw,
  ScanSearch,
  Sparkles,
  UsersRound,
  Video,
  Workflow,
} from "lucide-react";
import { useToast } from "../../components/Toast";
import { apiFetch } from "../../lib/api";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { PIPELINE_STAGES, formatDate } from "../../utils/constants";

function BarRow({ label, count, max, hint }) {
  const width = count ? Math.max((count / max) * 100, 4) : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-neutral-200">{label}</span>
        <span className="whitespace-nowrap text-xs text-neutral-400">
          <strong className="text-white">{count}</strong>
          {hint ? ` · ${hint}` : ""}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-blue-300" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function Kpi({ label, value, hint, icon: Icon, accent = false }) {
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold text-neutral-400">{label}</span>
        <span
          className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl border ${
            accent ? "border-blue-400/40 bg-blue-600/20 text-blue-200" : "border-white/12 bg-white/[0.04] text-neutral-200"
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <strong className="mt-4 block font-display text-4xl font-bold tracking-tight text-white">{value}</strong>
      <p className="mt-2 text-xs text-neutral-400">{hint}</p>
    </article>
  );
}

const TOOLS = [
  { to: "/app/screening", label: "Screen CVs", hint: "Job-fit scoring, skill gaps, interview script", icon: ScanSearch },
  { to: "/app/interviews", label: "Run AI Interview", hint: "7-minute camera + mic interview bot", icon: Video },
  { to: "/app/psychometric", label: "Psychometric Test", hint: "Culture fit, cognition, leadership, best-fit role", icon: BrainCircuit },
  { to: "/app/jobs", label: "Create Job", hint: "JD, outreach email and LinkedIn post", icon: BriefcaseBusiness },
  { to: "/app/pipeline", label: "Candidate Pipeline", hint: "Move every candidate through stages", icon: Workflow },
  { to: "/team/dashboard", label: "Add Candidate / Client", hint: "Team workspace intake and status tracker", icon: UsersRound },
];

export default function Overview() {
  const { toast } = useToast();
  const [stats, setStats] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (notify = false) => {
    setLoading(true);
    setError("");
    try {
      const [statsData, candidatesRes] = await Promise.all([
        apiFetch("/api/stats"),
        supabase.from("candidates").select("id,full_name,applied_designation,stage,assigned_client_name,updated_at").order("updated_at", { ascending: false }).limit(6),
      ]);
      if (candidatesRes.error) throw candidatesRes.error;
      setStats(statsData);
      setCandidates(candidatesRes.data || []);
      if (notify) toast("Overview refreshed.", "success", 2000);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the overview."));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const stageRows = useMemo(() => {
    const counts = stats?.stage_counts || {};
    const rows = PIPELINE_STAGES.map((stage) => ({ stage, count: counts[stage] || 0 }));
    const rejected = (counts.Rejected || 0) + (counts["Rejected by Client"] || 0);
    if (rejected) rows.push({ stage: "Rejected", count: rejected });
    return rows;
  }, [stats]);
  const maxStage = Math.max(...stageRows.map((row) => row.count), 1);
  const totalCandidates = stats?.total_candidates || 0;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Operations overview</span>
          <h1 className="page-title">Hiring command center</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Real-time metrics across jobs, candidates, screening, interviews and psychometric tests. One workspace for the whole hiring process.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => load(true)} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      {error ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-neutral-100" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()}>Retry</button>
        </div>
      ) : null}

      {!stats && loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="card p-5">
              <div className="skeleton h-3 w-24" />
              <div className="skeleton mt-4 h-9 w-16" />
              <div className="skeleton mt-3 h-3 w-32" />
            </div>
          ))}
        </div>
      ) : null}

      {stats ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Active Jobs" value={stats.active_jobs} hint={`${stats.total_jobs} total mandates`} icon={BriefcaseBusiness} accent />
            <Kpi label="Total Candidates" value={stats.total_candidates} hint={`${stats.stage_counts?.["Yet to be Contacted"] || 0} yet to be contacted`} icon={UsersRound} accent />
            <Kpi label="Average Match Score" value={`${stats.average_match_score}%`} hint={`${stats.total_screenings} CVs screened · ${stats.accepted_screenings} accepted`} icon={ScanSearch} accent />
            <Kpi label="Offer Stage" value={stats.offer_stage} hint={`${stats.open_vacancies} open vacancies`} icon={CheckCircle2} />
            <Kpi label="AI Interviews" value={stats.completed_interviews} hint={`${stats.total_interviews} sessions · avg ${stats.average_interview_score}%`} icon={Video} />
            <Kpi label="Psychometric Tests" value={stats.completed_psychometrics} hint={`${stats.total_psychometrics} assessments · avg ${stats.average_psychometric_score}%`} icon={BrainCircuit} />
            <Kpi label="Active Clients" value={stats.active_clients} hint={`${stats.pending_clients} pending in BD pipeline`} icon={Building2} />
            <Kpi label="Pending Clients" value={stats.pending_clients} hint="Prospects waiting for follow-up" icon={Handshake} />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <section className="card p-5 sm:p-6">
              <span className="eyebrow">Candidate pipeline</span>
              <h2 className="text-lg font-bold text-white">Candidates by stage</h2>
              <p className="mb-5 mt-1 text-sm text-neutral-400">Every candidate in the pipeline, from first contact to offer.</p>
              <div className="space-y-4">
                {stageRows.map((row) => (
                  <BarRow
                    key={row.stage}
                    label={row.stage}
                    count={row.count}
                    max={maxStage}
                    hint={totalCandidates ? `${Math.round((row.count / totalCandidates) * 100)}%` : ""}
                  />
                ))}
              </div>
              <Link to="/app/pipeline" className="btn btn-primary mt-6">
                Open candidate pipeline <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <div className="space-y-5">
              <section className="card p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="eyebrow">Operations console</span>
                    <h2 className="text-lg font-bold text-white">Quick tools</h2>
                  </div>
                  <Sparkles className="h-5 w-5 text-blue-300" aria-hidden="true" />
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {TOOLS.map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <Link
                        key={tool.to}
                        to={tool.to}
                        className="group rounded-2xl border border-white/10 bg-white/[0.025] p-3.5 transition hover:-translate-y-0.5 hover:border-blue-400/45 hover:bg-white/[0.05]"
                      >
                        <span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-blue-400/30 bg-blue-600/15 text-blue-200">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <strong className="block text-sm font-bold text-white">{tool.label}</strong>
                        <span className="mt-0.5 block text-xs leading-relaxed text-neutral-400">{tool.hint}</span>
                      </Link>
                    );
                  })}
                </div>
              </section>

              <section className="card p-5 sm:p-6">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <span className="eyebrow">Latest activity</span>
                    <h2 className="text-lg font-bold text-white">Recently updated candidates</h2>
                  </div>
                  <FileSearch className="h-5 w-5 text-neutral-400" aria-hidden="true" />
                </div>
                {candidates.length === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-4 text-sm text-neutral-400">
                    No candidates yet. Add your first candidate in the Team Workspace.
                  </p>
                ) : (
                  <ul className="divide-y divide-white/5">
                    {candidates.map((candidate) => (
                      <li key={candidate.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <div className="min-w-0">
                          <strong className="block truncate text-white">{candidate.full_name}</strong>
                          <span className="block truncate text-xs text-neutral-400">
                            {candidate.applied_designation || "No designation"} · {candidate.stage}
                          </span>
                        </div>
                        <span className="whitespace-nowrap text-[11px] text-neutral-500">{formatDate(candidate.updated_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
