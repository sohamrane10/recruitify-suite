import { useCallback, useEffect, useMemo, useState } from "react";
import { BriefcaseBusiness, Building2, Handshake, RefreshCw, UsersRound } from "lucide-react";
import { useToast } from "../../components/Toast";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { PIPELINE_STAGES, STAGES } from "../../utils/constants";

function Bars({ items, accent = "from-violet-500 to-cyan-400", showPercent = false }) {
  const max = Math.max(...items.map((item) => item.count), 1);
  const base = Math.max(items[0]?.count || 0, 1);
  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div key={item.stage}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-slate-200">{item.stage}</span>
            <span className="whitespace-nowrap text-xs text-slate-400">
              <strong className="text-white">{item.count}</strong>
              {showPercent ? ` · ${Math.round((item.count / base) * 100)}% of intake` : ""}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${accent}`}
              style={{ width: `${Math.max(item.count ? (item.count / max) * 100 : 0, item.count ? 3 : 0)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="card p-5">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton mt-4 h-9 w-16" />
            <div className="skeleton mt-3 h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        {[0, 1].map((item) => (
          <div key={item} className="card p-6">
            <div className="skeleton h-4 w-36" />
            <div className="mt-6 space-y-5">
              {Array.from({ length: 5 }).map((_, row) => (
                <div key={row}>
                  <div className="skeleton h-3 w-40" />
                  <div className="skeleton mt-2 h-2.5 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminOverview() {
  const { toast } = useToast();
  const [data, setData] = useState({ clients: [], pending: [], candidates: [], history: [] });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const [clientsRes, pendingRes, candidatesRes, historyRes] = await Promise.all([
        supabase.from("active_clients").select("*"),
        supabase.from("pending_clients").select("*"),
        supabase.from("candidates").select("id,stage,full_name,assigned_client_id"),
        supabase.from("candidate_stage_history").select("candidate_id,to_stage"),
      ]);
      const firstError = clientsRes.error || pendingRes.error || candidatesRes.error || historyRes.error;
      if (firstError) throw firstError;
      setData({
        clients: clientsRes.data || [],
        pending: pendingRes.data || [],
        candidates: candidatesRes.data || [],
        history: historyRes.data || [],
      });
    } catch (err) {
      setError(getErrorMessage(err, "Could not load overview data."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const derived = useMemo(() => {
    const activeClients = data.clients.filter((client) => client.status === "Active");
    const openVacancies = activeClients.reduce((sum, client) => sum + Number(client.vacant_positions || 0), 0);
    const zeroVacancyClients = activeClients.filter((client) => Number(client.vacant_positions || 0) === 0);
    const offerStage = data.candidates.filter((candidate) => String(candidate.stage || "").toLowerCase().includes("offer")).length;
    const unassigned = data.candidates.filter((candidate) => candidate.stage === "Pending Review").length;

    const byStage = STAGES.map((stage) => ({
      stage,
      count: data.candidates.filter((candidate) => candidate.stage === stage).length,
    }));

    // A candidate reaches every pipeline stage up to the furthest stage recorded
    // in stage history or their current active stage.
    const reached = Object.fromEntries(PIPELINE_STAGES.map((stage) => [stage, new Set()]));
    data.history.forEach((row) => {
      const index = PIPELINE_STAGES.indexOf(row.to_stage);
      if (index < 0) return;
      for (let i = 0; i <= index; i += 1) reached[PIPELINE_STAGES[i]].add(String(row.candidate_id));
    });
    data.candidates.forEach((candidate) => {
      const index = PIPELINE_STAGES.indexOf(candidate.stage);
      if (index < 0) return;
      for (let i = 0; i <= index; i += 1) reached[PIPELINE_STAGES[i]].add(String(candidate.id));
    });
    const funnel = PIPELINE_STAGES.map((stage) => ({ stage, count: reached[stage].size }));

    return { activeClients, openVacancies, zeroVacancyClients, offerStage, unassigned, byStage, funnel };
  }, [data]);

  async function handleRefresh() {
    await load(true);
    toast("Overview refreshed.", "success", 2400);
  }

  const kpis = [
    { label: "Open vacancies", value: derived.openVacancies, hint: "Across active clients", icon: BriefcaseBusiness, tone: "border-violet-400/30 bg-violet-500/15 text-violet-200" },
    { label: "Active clients", value: derived.activeClients.length, hint: `${derived.clients.length} total in directory`, icon: Building2, tone: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200" },
    { label: "Pending clients", value: data.pending.length, hint: "Waiting in BD pipeline", icon: Handshake, tone: "border-amber-400/30 bg-amber-500/15 text-amber-200" },
    { label: "Candidates", value: data.candidates.length, hint: `${derived.unassigned} pending review`, icon: UsersRound, tone: "border-sky-400/30 bg-sky-500/15 text-sky-200" },
    { label: "Offer stage", value: derived.offerStage, hint: "Vacancy already reserved", icon: BriefcaseBusiness, tone: "border-cyan-400/30 bg-cyan-500/15 text-cyan-200" },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Master overview</span>
          <h1 className="page-title">Operations overview</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Live pipeline health: open vacancies, clients, candidates by stage and the conversion funnel.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleRefresh} disabled={refreshing || loading}>
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading ? (
        <OverviewSkeleton />
      ) : (
        <>
          {error ? (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
              <span>{error}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()}>Retry</button>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              return (
                <article key={kpi.label} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-400">{kpi.label}</span>
                    <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl border ${kpi.tone}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <strong className="mt-4 block font-display text-4xl font-bold tracking-tight text-white">{kpi.value}</strong>
                  <p className="mt-2 text-xs text-slate-400">{kpi.hint}</p>
                </article>
              );
            })}
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <section className="card p-5 sm:p-6">
              <span className="eyebrow">Pipeline snapshot</span>
              <h2 className="text-lg font-bold text-white">Candidates by current stage</h2>
              <p className="mb-5 mt-1 text-sm text-slate-400">Every candidate is counted in exactly one stage.</p>
              <Bars items={derived.byStage} />
            </section>

            <section className="card p-5 sm:p-6">
              <span className="eyebrow">Conversion funnel</span>
              <h2 className="text-lg font-bold text-white">Candidates who reached each stage</h2>
              <p className="mb-5 mt-1 text-sm text-slate-400">Built from stage history plus current active stages. Rejections stay in history.</p>
              <Bars items={derived.funnel} accent="from-emerald-400 to-cyan-400" showPercent />
            </section>
          </div>

          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <section className="card flex items-start gap-4 p-5">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-200">
                <Handshake className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-bold text-white">BD follow-up</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                  {data.pending.length
                    ? `${data.pending.length} pending client${data.pending.length === 1 ? " is" : "s are"} waiting for feedback or promotion to Active Clients.`
                    : "No pending clients are waiting right now."}
                </p>
              </div>
            </section>
            <section className="card flex items-start gap-4 p-5">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-200">
                <BriefcaseBusiness className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-bold text-white">Vacancy watch</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                  {derived.zeroVacancyClients.length
                    ? `${derived.zeroVacancyClients.length} active client${derived.zeroVacancyClients.length === 1 ? " has" : "s have"} 0 vacant positions. Offers for them will be refused until vacancies are added.`
                    : "Every active client has at least one vacant position."}
                </p>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
