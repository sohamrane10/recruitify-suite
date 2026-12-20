import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Eye, History, RefreshCw, Search, UserRoundCheck } from "lucide-react";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../context/AuthContext";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { PIPELINE_STAGES, STAGES, STAGE_HELP, formatDate } from "../../utils/constants";

const BOARD_STAGES = [...PIPELINE_STAGES, "Rejected", "Rejected by Client"];

function MoveModal({ candidate, clients, onClose, onMoved }) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const [toStage, setToStage] = useState(candidate.stage);
  const [clientId, setClientId] = useState(candidate.assigned_client_id ? String(candidate.assigned_client_id) : "");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (toStage === candidate.stage && String(clientId || "") === String(candidate.assigned_client_id || "")) {
      setError("Choose a new stage or a different client.");
      return;
    }
    if (toStage === "Offer Stage" && !clientId) {
      setError("Assign an active client before moving to Offer Stage.");
      return;
    }
    setSaving(true);
    try {
      const selectedClient = clients.find((client) => String(client.id) === String(clientId));
      if (selectedClient && String(selectedClient.id) !== String(candidate.assigned_client_id || "")) {
        const { error: assignError } = await supabase
          .from("candidates")
          .update({ assigned_client_id: selectedClient.id, assigned_client_name: selectedClient.company_name })
          .eq("id", candidate.id);
        if (assignError) throw assignError;
      }
      if (toStage !== candidate.stage) {
        const { error: rpcError } = await supabase.rpc("move_candidate_stage", {
          p_candidate_id: candidate.id,
          p_to_stage: toStage,
          p_comment: comment.trim() || null,
        });
        if (rpcError) throw rpcError;
      } else if (comment.trim()) {
        await supabase.from("candidate_stage_history").insert({
          candidate_id: candidate.id,
          from_stage: candidate.stage,
          to_stage: candidate.stage,
          decision: "Note",
          comment: comment.trim(),
          actor_email: user?.email || "",
          actor_role: role || "",
        });
      }
      toast(
        toStage === candidate.stage
          ? `${candidate.full_name} updated.`
          : `${candidate.full_name} moved to ${toStage}.`,
        "success"
      );
      onMoved();
      onClose();
    } catch (err) {
      const message = getErrorMessage(err, "Could not move the candidate.");
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      title={`Move ${candidate.full_name}`}
      subtitle="Update the pipeline stage, client and note."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" form="pipeline-move-form" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving…" : "Save change"}
          </button>
        </>
      }
    >
      <form id="pipeline-move-form" onSubmit={submit} className="space-y-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-white">{candidate.full_name}</strong>
            <StatusBadge value={candidate.stage} type="stage" />
            {candidate.applied_designation ? <span className="text-xs text-neutral-400">{candidate.applied_designation}</span> : null}
          </div>
        </div>
        <div>
          <label htmlFor="move-stage" className="label">Pipeline stage</label>
          <select id="move-stage" className="input" value={toStage} onChange={(event) => setToStage(event.target.value)}>
            {STAGES.map((stage) => (
              <option key={stage} value={stage}>{stage}</option>
            ))}
          </select>
          {STAGE_HELP[toStage] ? <p className="mt-1.5 text-xs text-neutral-500">{STAGE_HELP[toStage]}</p> : null}
        </div>
        <div>
          <label htmlFor="move-client" className="label">Assigned client</label>
          <select id="move-client" className="input" value={clientId} onChange={(event) => setClientId(event.target.value)}>
            <option value="">No client assigned</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.company_name} · {client.vacant_positions} vacant
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-neutral-500">Offer Stage reserves one vacant position from the assigned client.</p>
        </div>
        <div>
          <label htmlFor="move-comment" className="label">Note for stage history</label>
          <textarea
            id="move-comment"
            rows={3}
            className="input min-h-[94px]"
            maxLength={3000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="e.g. Online interview scheduled for Tuesday, 3 PM"
          />
        </div>
        {error ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}

function HistoryModal({ candidate, onClose }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    supabase
      .from("candidate_stage_history")
      .select("*")
      .eq("candidate_id", candidate.id)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!cancelled) {
          setHistory(data || []);
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [candidate.id]);
  return (
    <Modal open onClose={onClose} size="lg" title={candidate.full_name} subtitle={`${candidate.applied_designation || "Candidate"} · stage history`} footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <StatusBadge value={candidate.stage} type="stage" />
          {candidate.assigned_client_name ? <StatusBadge value={candidate.assigned_client_name} type="plain" /> : null}
          {candidate.assessment_meta ? <StatusBadge value={candidate.assessment_meta} type="plain" /> : null}
        </div>
        <dl className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-4 text-sm sm:grid-cols-2">
          <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Applied designation</dt><dd className="mt-1 text-neutral-200">{candidate.applied_designation || "—"}</dd></div>
          <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Client</dt><dd className="mt-1 text-neutral-200">{candidate.assigned_client_name || "Not assigned"}</dd></div>
          <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Experience</dt><dd className="mt-1 text-neutral-200">{candidate.total_experience != null ? `${candidate.total_experience} yrs` : "—"}</dd></div>
          <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Notice period</dt><dd className="mt-1 text-neutral-200">{candidate.notice_period || "—"}</dd></div>
        </dl>
        {loading ? <div className="skeleton h-20 w-full" /> : history.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-white/[0.025] p-4 text-sm text-neutral-400">No stage history yet.</p>
        ) : (
          <ol className="space-y-2.5 border-l border-white/10 pl-5">
            {history.map((item) => (
              <li key={item.id} className="relative rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                <span className="absolute -left-[25px] top-4 h-2.5 w-2.5 rounded-full border-2 border-neutral-950 bg-blue-500" aria-hidden="true" />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {item.from_stage ? <><span className="text-neutral-400">{item.from_stage}</span><ArrowRight className="h-3 w-3 text-neutral-500" aria-hidden="true" /></> : null}
                  <StatusBadge value={item.to_stage} type="stage" />
                  <span className="ml-auto text-neutral-500">{formatDate(item.created_at, true)}</span>
                </div>
                {item.comment ? <p className="mt-2 text-sm text-neutral-200">{item.comment}</p> : null}
                <p className="mt-1 text-[11px] text-neutral-500">{item.actor_email || "System"} · {item.actor_role || "staff"}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Modal>
  );
}

export default function Pipeline() {
  const { toast } = useToast();
  const [candidates, setCandidates] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [moving, setMoving] = useState(null);
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [candidatesRes, clientsRes] = await Promise.all([
        supabase.from("candidates").select("*").order("updated_at", { ascending: false }),
        supabase.from("active_clients").select("id,company_name,vacant_positions,status").order("company_name", { ascending: true }),
      ]);
      const firstError = candidatesRes.error || clientsRes.error;
      if (firstError) throw firstError;
      setCandidates(candidatesRes.data || []);
      setClients((clientsRes.data || []).filter((client) => client.status === "Active"));
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the pipeline."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return candidates.filter((candidate) => {
      if (stageFilter !== "All" && candidate.stage !== stageFilter) return false;
      if (!query) return true;
      return [candidate.full_name, candidate.applied_designation, candidate.current_organization, candidate.assigned_client_name, candidate.qualifications]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [candidates, search, stageFilter]);

  const columns = useMemo(() => {
    const base = BOARD_STAGES.map((stage) => ({ stage, items: filtered.filter((c) => c.stage === stage) }));
    const legacy = filtered.filter((c) => !BOARD_STAGES.includes(c.stage));
    if (legacy.length) base.push({ stage: "Legacy stages", items: legacy });
    return base;
  }, [filtered]);

  const counts = useMemo(() => {
    const map = {};
    candidates.forEach((candidate) => {
      map[candidate.stage] = (map[candidate.stage] || 0) + 1;
    });
    return map;
  }, [candidates]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Talent pipeline</span>
          <h1 className="page-title">Every candidate, every stage</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Track each candidate from first contact to offer: yet to be contacted, screening, online interview, in-person round, shortlist and offer.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { load(true); toast("Pipeline refreshed.", "success", 2000); }} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {PIPELINE_STAGES.map((stage, index) => (
          <button
            key={stage}
            type="button"
            onClick={() => setStageFilter(stageFilter === stage ? "All" : stage)}
            className={`card p-3.5 text-left transition hover:-translate-y-0.5 ${stageFilter === stage ? "border-blue-500/60 bg-blue-600/10" : ""}`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Step {index + 1}</span>
            <strong className="mt-1 block font-display text-3xl text-white">{counts[stage] || 0}</strong>
            <span className="mt-0.5 block text-[11px] leading-tight text-neutral-400">{stage}</span>
          </button>
        ))}
      </div>

      {error ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-neutral-100" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()}>Retry</button>
        </div>
      ) : null}

      <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
          <label htmlFor="pipeline-search" className="sr-only">Search candidates</label>
          <input id="pipeline-search" type="search" className="input pl-10" placeholder="Search name, role, company, client…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <label htmlFor="pipeline-stage" className="text-xs font-semibold text-neutral-400">Stage</label>
        <select id="pipeline-stage" className="input w-auto min-w-[210px]" value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}>
          <option value="All">All stages</option>
          {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
        </select>
        <span className="text-xs text-neutral-500">Showing {filtered.length} of {candidates.length}</span>
      </div>

      {loading ? (
        <div className="card p-6"><div className="skeleton h-40 w-full" /></div>
      ) : candidates.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <UserRoundCheck className="h-8 w-8 text-blue-300" aria-hidden="true" />
          <h3 className="text-lg font-bold text-white">No candidates yet</h3>
          <p className="max-w-md text-sm text-neutral-400">Add candidates in the Team Workspace. They appear here at "Yet to be Contacted" and move through every stage.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {columns.map((column) => (
            <section key={column.stage} className="card flex flex-col p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">{column.stage}</h2>
                  {STAGE_HELP[column.stage] ? <p className="mt-0.5 text-[11px] text-neutral-500">{STAGE_HELP[column.stage]}</p> : null}
                </div>
                <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5 text-xs font-bold text-neutral-200">{column.items.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2.5">
                {column.items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/10 px-3 py-5 text-center text-xs text-neutral-500">No candidates here</p>
                ) : (
                  column.items.map((candidate) => (
                    <article key={candidate.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 transition hover:border-white/20">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <strong className="block truncate text-sm text-white">{candidate.full_name}</strong>
                          <span className="block truncate text-xs text-neutral-400">{candidate.applied_designation || "No designation"}</span>
                        </div>
                        <StatusBadge value={candidate.stage} type="stage" />
                      </div>
                      <div className="mt-2.5 space-y-1 text-xs text-neutral-400">
                        <p>{candidate.current_organization || "Current organization not set"}{candidate.total_experience != null ? ` · ${candidate.total_experience} yrs` : ""}</p>
                        <p>Client: <span className="text-neutral-200">{candidate.assigned_client_name || "Not assigned"}</span></p>
                        <p className="text-neutral-500">Updated {formatDate(candidate.updated_at || candidate.created_at)}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setMoving(candidate)}>Move stage</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewing(candidate)}>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {moving ? <MoveModal candidate={moving} clients={clients} onClose={() => setMoving(null)} onMoved={() => load(true)} /> : null}
      {viewing ? <HistoryModal candidate={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}
