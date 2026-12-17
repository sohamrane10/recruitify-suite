import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ChevronRight,
  Eye,
  Handshake,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
import CandidateModal from "../../components/CandidateModal";
import ClientDetailsModal from "../../components/ClientDetailsModal";
import Modal from "../../components/Modal";
import StageActionModal from "../../components/StageActionModal";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../context/AuthContext";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { canApprove, canDeleteClients, formatDate, STAGES } from "../../utils/constants";

const TABLE_TABS = [
  { key: "candidates", label: "Candidates", icon: ListChecks, countKey: "candidates" },
  { key: "active", label: "Active Clients", icon: Building2, countKey: "active" },
  { key: "pending", label: "Pending Clients", icon: Handshake, countKey: "pending" },
];

function TableSkeleton({ columns = 8, rows = 6 }) {
  return (
    <div className="card overflow-hidden" aria-busy="true" aria-label="Loading workspace data">
      <div className="space-y-4 p-5">
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {Array.from({ length: columns }).map((__, cell) => (
              <div key={cell} className="skeleton h-4 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyTable({ icon: Icon, title, message, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/25 bg-violet-500/15 text-violet-200">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="text-base font-bold text-white">{title}</h3>
      <p className="max-w-md text-sm leading-relaxed text-slate-400">{message}</p>
      {action}
    </div>
  );
}

function PendingFeedbackCell({ client, readOnly, onToast }) {
  const [value, setValue] = useState(client.feedback_report || "");
  const [status, setStatus] = useState("idle");
  const savedRef = useRef(client.feedback_report || "");
  const timerRef = useRef(null);

  useEffect(() => {
    setValue(client.feedback_report || "");
    savedRef.current = client.feedback_report || "";
    setStatus("idle");
  }, [client.id, client.feedback_report]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  async function handleBlur() {
    if (readOnly) return;
    const next = value.trim();
    if (next === (savedRef.current || "").trim()) {
      setValue(savedRef.current || "");
      setStatus("idle");
      return;
    }
    setStatus("saving");
    const { error } = await supabase.from("pending_clients").update({ feedback_report: next }).eq("id", client.id);
    if (error) {
      setStatus("error");
      onToast(getErrorMessage(error, "Could not save the feedback report."), "error");
      return;
    }
    savedRef.current = next;
    setValue(next);
    setStatus("saved");
    onToast(`Feedback report saved for ${client.company_name}.`, "success", 2200);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setStatus((current) => (current === "saved" ? "idle" : current)), 2400);
  }

  return (
    <div className="min-w-[230px]">
      <label htmlFor={`pending-feedback-${client.id}`} className="sr-only">Feedback report for {client.company_name}</label>
      <textarea
        id={`pending-feedback-${client.id}`}
        rows={2}
        className="input min-h-[64px] resize-y text-xs leading-relaxed disabled:cursor-default disabled:opacity-70"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (status === "saved" || status === "error") setStatus("idle");
        }}
        onBlur={handleBlur}
        disabled={readOnly}
        maxLength={4000}
        placeholder={readOnly ? "No feedback report" : "Add feedback report…"}
        title={readOnly ? "Managers and masters can edit feedback reports." : "Auto-saves when you leave the field."}
      />
      <div className="mt-1 flex h-4 items-center gap-1.5 text-[11px]" aria-live="polite">
        {status === "saving" ? (
          <>
            <LoaderCircle className="h-3 w-3 animate-spin text-amber-300" aria-hidden="true" />
            <span className="text-amber-200">Saving…</span>
          </>
        ) : null}
        {status === "saved" ? (
          <>
            <CheckCircle2 className="h-3 w-3 text-emerald-300" aria-hidden="true" />
            <span className="text-emerald-200">Saved</span>
          </>
        ) : null}
        {status === "error" ? (
          <>
            <AlertTriangle className="h-3 w-3 text-rose-300" aria-hidden="true" />
            <span className="text-rose-200">Save failed — edit and leave the field to retry</span>
          </>
        ) : null}
        {readOnly && status === "idle" ? <span className="text-slate-500">Read only for recruiters</span> : null}
      </div>
    </div>
  );
}

export default function StatusTracker({ refreshTick = 0 }) {
  const { role } = useAuth();
  const { toast } = useToast();
  const canManage = canApprove(role);
  const canDelete = canDeleteClients(role);

  const [data, setData] = useState({ candidates: [], active: [], pending: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [subTab, setSubTab] = useState("candidates");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [clientStatusFilter, setClientStatusFilter] = useState("All");

  const [candidateModal, setCandidateModal] = useState(null);
  const [stageModal, setStageModal] = useState(null);
  const [activeModal, setActiveModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [actionSaving, setActionSaving] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [candidatesRes, activeRes, pendingRes] = await Promise.all([
        supabase.from("candidates").select("*").order("updated_at", { ascending: false }),
        supabase.from("active_clients").select("*").order("created_at", { ascending: false }),
        supabase.from("pending_clients").select("*").order("created_at", { ascending: false }),
      ]);
      const firstError = candidatesRes.error || activeRes.error || pendingRes.error;
      if (firstError) throw firstError;
      setData({
        candidates: candidatesRes.data || [],
        active: activeRes.data || [],
        pending: pendingRes.data || [],
      });
    } catch (err) {
      setError(getErrorMessage(err, "Could not load workspace data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = window.setInterval(() => loadData(true), 30000);
    return () => window.clearInterval(timer);
  }, [loadData, refreshTick]);

  const query = search.trim().toLowerCase();

  const filteredCandidates = useMemo(
    () =>
      data.candidates.filter((candidate) => {
        if (stageFilter !== "All" && candidate.stage !== stageFilter) return false;
        if (!query) return true;
        return [candidate.full_name, candidate.applied_designation, candidate.current_organization, candidate.assigned_client_name, candidate.qualifications]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      }),
    [data.candidates, query, stageFilter]
  );

  const filteredActive = useMemo(
    () =>
      data.active.filter((client) => {
        if (clientStatusFilter !== "All" && client.status !== clientStatusFilter) return false;
        if (!query) return true;
        return [client.company_name, client.location, client.email, client.contact_number, client.requirement]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      }),
    [data.active, query, clientStatusFilter]
  );

  const filteredPending = useMemo(
    () =>
      data.pending.filter((client) => {
        if (!query) return true;
        return [client.company_name, client.location, client.email, client.contact_number, client.requirement, client.feedback_report]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      }),
    [data.pending, query]
  );

  function changeSubTab(next) {
    setSubTab(next);
    setSearch("");
    setStageFilter("All");
    setClientStatusFilter("All");
  }

  async function handleConfirmAction() {
    if (!confirm) return;
    setActionSaving(true);
    try {
      const { kind, item } = confirm;
      if (kind === "delete_candidate") {
        const { error: deleteError } = await supabase.from("candidates").delete().eq("id", item.id);
        if (deleteError) throw deleteError;
        toast(`${item.full_name} deleted.`, "success");
      } else if (kind === "delete_active") {
        const { error: deleteError } = await supabase.from("active_clients").delete().eq("id", item.id);
        if (deleteError) throw deleteError;
        toast(`${item.company_name} deleted from Active Clients.`, "success");
      } else if (kind === "delete_pending") {
        const { error: deleteError } = await supabase.from("pending_clients").delete().eq("id", item.id);
        if (deleteError) throw deleteError;
        toast(`${item.company_name} deleted from the BD pipeline.`, "success");
      } else if (kind === "promote_pending") {
        const { error: rpcError } = await supabase.rpc("promote_pending_client", { p_pending_id: item.id });
        if (rpcError) throw rpcError;
        toast(`${item.company_name} promoted to Active Clients.`, "success");
      }
      setConfirm(null);
      await loadData(true);
    } catch (err) {
      toast(getErrorMessage(err, "The action could not be completed."), "error");
    } finally {
      setActionSaving(false);
    }
  }

  const confirmCopy = useMemo(() => {
    if (!confirm) return null;
    const { kind, item } = confirm;
    if (kind === "delete_candidate") {
      return {
        title: `Delete ${item.full_name}?`,
        subtitle: "This cannot be undone.",
        message: "The candidate and their full stage history will be removed. Screening results in the AI platform are stored separately and are not deleted.",
        confirmLabel: "Delete candidate",
        className: "btn-danger",
        busyLabel: "Deleting…",
      };
    }
    if (kind === "delete_active") {
      return {
        title: `Delete ${item.company_name}?`,
        subtitle: "This cannot be undone.",
        message: "Candidates assigned to this client keep their history, but the database clears their assigned_client_id link. Vacancy reservations already made are not reversed.",
        confirmLabel: "Delete client",
        className: "btn-danger",
        busyLabel: "Deleting…",
      };
    }
    if (kind === "delete_pending") {
      return {
        title: `Delete ${item.company_name}?`,
        subtitle: "This removes the pending client from the BD pipeline.",
        message: "The pending record and its feedback report will be permanently removed. No active clients or candidates are changed.",
        confirmLabel: "Delete pending client",
        className: "btn-danger",
        busyLabel: "Deleting…",
      };
    }
    return {
      title: `Promote ${item.company_name} to Active Client?`,
      subtitle: "One atomic transaction moves the full record.",
      message: `${item.vacant_positions} vacant ${Number(item.vacant_positions) === 1 ? "position" : "positions"} will be carried over. The pending row is deleted and the new active client is returned immediately for Sourcing.`,
      confirmLabel: "Promote to Active",
      className: "btn-success",
      busyLabel: "Promoting…",
    };
  }, [confirm]);

  const activeTab = TABLE_TABS.find((tab) => tab.key === subTab) || TABLE_TABS[0];

  return (
    <div>
      <div className="mb-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="eyebrow">Status tracker</span>
            <h2 className="text-xl font-bold text-white">Pipeline, clients and BD follow-up</h2>
            <p className="mt-1 text-sm text-slate-400">
              Search, filter and act. {canManage ? "As a manager or master you can approve shortlists and manage clients." : "As a recruiter you can add candidates and move Pending Review candidates to Sourced."}
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadData(true)}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
          </button>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex w-fit max-w-full flex-wrap gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5" role="tablist" aria-label="Status tracker tables">
            {TABLE_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = subTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => changeSubTab(tab.key)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    selected
                      ? "bg-gradient-to-br from-violet-500 to-violet-700 text-white shadow-lg shadow-violet-950/40"
                      : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${selected ? "bg-black/25 text-white" : "bg-white/[0.06] text-slate-300"}`}>
                    {data[tab.key].length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <label htmlFor="tracker-search" className="sr-only">Search {activeTab.label}</label>
              <input
                id="tracker-search"
                type="search"
                className="input pl-10"
                placeholder={`Search ${activeTab.label.toLowerCase()}…`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {subTab === "candidates" ? (
              <div className="flex items-center gap-2.5">
                <label htmlFor="tracker-stage" className="whitespace-nowrap text-xs font-semibold text-slate-400">Stage</label>
                <select id="tracker-stage" className="input w-full min-w-[190px]" value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}>
                  <option value="All">All stages</option>
                  {STAGES.map((stage) => (
                    <option key={stage} value={stage}>{stage}</option>
                  ))}
                </select>
              </div>
            ) : null}
            {subTab === "active" ? (
              <div className="flex items-center gap-2.5">
                <label htmlFor="tracker-active-status" className="whitespace-nowrap text-xs font-semibold text-slate-400">Status</label>
                <select id="tracker-active-status" className="input w-full min-w-[150px]" value={clientStatusFilter} onChange={(event) => setClientStatusFilter(event.target.value)}>
                  <option value="All">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {error ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
          <span>Could not refresh workspace data: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadData()}>Retry</button>
        </div>
      ) : null}

      {loading ? (
        <TableSkeleton columns={7} />
      ) : subTab === "candidates" ? (
        <section className="card overflow-hidden" aria-label="Candidate status table">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1140px]">
              <thead className="border-b border-white/10 bg-white/[0.02]">
                <tr>
                  <th className="th">Candidate</th>
                  <th className="th">Experience</th>
                  <th className="th">Current organization</th>
                  <th className="th">Assigned client</th>
                  <th className="th">Stage</th>
                  <th className="th">Updated</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredCandidates.map((candidate) => (
                  <tr key={candidate.id} className="transition hover:bg-white/[0.025]">
                    <td className="td">
                      <strong className="block text-white">{candidate.full_name}</strong>
                      <span className="mt-0.5 block text-xs text-slate-400">{candidate.applied_designation || "No designation"}</span>
                    </td>
                    <td className="td whitespace-nowrap">
                      {candidate.total_experience != null ? `${candidate.total_experience} yrs total` : "—"}
                      <span className="mt-0.5 block text-xs text-slate-400">
                        {candidate.relevant_experience != null ? `${candidate.relevant_experience} yrs relevant` : "Relevant not set"}
                      </span>
                    </td>
                    <td className="td">{candidate.current_organization || "—"}</td>
                    <td className="td">
                      {candidate.assigned_client_name ? (
                        <span className="inline-flex items-center gap-1.5 text-sm">
                          <BriefcaseBusiness className="h-3.5 w-3.5 flex-none text-violet-300" aria-hidden="true" />
                          {candidate.assigned_client_name}
                        </span>
                      ) : (
                        <span className="text-slate-500">Not assigned</span>
                      )}
                    </td>
                    <td className="td"><StatusBadge value={candidate.stage} type="stage" /></td>
                    <td className="td whitespace-nowrap text-xs text-slate-400">{formatDate(candidate.updated_at || candidate.created_at)}</td>
                    <td className="td">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCandidateModal(candidate)}>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                        </button>

                        {candidate.stage === "Pending Review" ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setStageModal({ candidate, mode: "source" })}>
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Move to Sourced
                          </button>
                        ) : null}

                        {candidate.stage === "Sourced" && canManage ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setStageModal({ candidate, mode: "internal" })}>
                            Internal Shortlist <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}

                        {candidate.stage === "Internal Shortlist" && canManage ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setStageModal({ candidate, mode: "client" })}>
                            Client Shortlist 1 <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}

                        {candidate.stage === "Client Shortlist 1" && canManage ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setStageModal({ candidate, mode: "offer" })}>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> Move to Offer
                          </button>
                        ) : null}

                        {canDelete ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-rose-200 hover:bg-rose-500/10 hover:text-rose-100"
                            onClick={() => setConfirm({ kind: "delete_candidate", item: candidate })}
                            aria-label={`Delete ${candidate.full_name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredCandidates.length === 0 ? (
            <EmptyTable
              icon={ListChecks}
              title={data.candidates.length ? "No candidates match this view" : "No candidates yet"}
              message={
                data.candidates.length
                  ? "Try a different search term or set the stage filter back to All."
                  : "Use the Add Data tab to add your first candidate. They enter the pipeline at Pending Review."
              }
              action={
                data.candidates.length ? (
                  <button type="button" className="btn btn-secondary btn-sm mt-1" onClick={() => { setSearch(""); setStageFilter("All"); }}>
                    Clear filters
                  </button>
                ) : null
              }
            />
          ) : null}
          {data.candidates.length ? (
            <div className="border-t border-white/10 px-4 py-3 text-xs text-slate-500 sm:px-5">
              Showing <strong className="text-slate-300">{filteredCandidates.length}</strong> of <strong className="text-slate-300">{data.candidates.length}</strong> candidates. Pipeline: Pending Review → Sourced → Internal Shortlist → Client Shortlist 1 → Offer Stage.
            </div>
          ) : null}
        </section>
      ) : subTab === "active" ? (
        <section className="card overflow-hidden" aria-label="Active clients table">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead className="border-b border-white/10 bg-white/[0.02]">
                <tr>
                  <th className="th">Company</th>
                  <th className="th">Location</th>
                  <th className="th">Contacts</th>
                  <th className="th">Vacant positions</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredActive.map((client) => {
                  const vacant = Number(client.vacant_positions || 0);
                  return (
                    <tr key={client.id} className="transition hover:bg-white/[0.025]">
                      <td className="td">
                        <strong className="block text-white">{client.company_name}</strong>
                        <span className="mt-0.5 block text-xs text-slate-400">Added {formatDate(client.created_at)}</span>
                      </td>
                      <td className="td">{client.location || "—"}</td>
                      <td className="td">
                        <span className="block text-sm">{client.contact_number || "—"}</span>
                        <span className="mt-0.5 block text-xs text-slate-400">{client.email || "No email"}</span>
                      </td>
                      <td className="td">
                        <span
                          className={`inline-flex min-w-9 items-center justify-center rounded-lg border px-2.5 py-1 text-sm font-bold ${
                            vacant === 0
                              ? "border-rose-400/35 bg-rose-500/10 text-rose-200"
                              : "border-violet-400/30 bg-violet-500/10 text-violet-100"
                          }`}
                        >
                          {vacant}
                        </span>
                        {vacant === 0 ? <span className="mt-1 block text-[11px] text-rose-200">Offers blocked</span> : null}
                      </td>
                      <td className="td"><StatusBadge value={client.status} type="client" /></td>
                      <td className="td">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveModal(client)}>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View Details
                          </button>
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm text-rose-200 hover:bg-rose-500/10 hover:text-rose-100"
                              onClick={() => setConfirm({ kind: "delete_active", item: client })}
                              aria-label={`Delete ${client.company_name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredActive.length === 0 ? (
            <EmptyTable
              icon={Building2}
              title={data.active.length ? "No active clients match this view" : "No active clients yet"}
              message={
                data.active.length
                  ? "Try a different search term or status filter."
                  : "Managers and masters can add an Active client from Add Data, or promote a pending client below."
              }
              action={
                data.active.length ? (
                  <button type="button" className="btn btn-secondary btn-sm mt-1" onClick={() => { setSearch(""); setClientStatusFilter("All"); }}>
                    Clear filters
                  </button>
                ) : null
              }
            />
          ) : null}
          {data.active.length ? (
            <div className="border-t border-white/10 px-4 py-3 text-xs text-slate-500 sm:px-5">
              Vacant positions update live when a candidate moves to Offer Stage. Pending clients can be promoted from the Pending Clients tab.
            </div>
          ) : null}
        </section>
      ) : (
        <section className="card overflow-hidden" aria-label="Pending clients table">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px]">
              <thead className="border-b border-white/10 bg-white/[0.02]">
                <tr>
                  <th className="th">Company</th>
                  <th className="th">Location</th>
                  <th className="th">Requirement</th>
                  <th className="th">Vacant</th>
                  <th className="th">Feedback report</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredPending.map((client) => (
                  <tr key={client.id} className="transition hover:bg-white/[0.025]">
                    <td className="td">
                      <strong className="block text-white">{client.company_name}</strong>
                      <span className="mt-0.5 block text-xs text-slate-400">Added {formatDate(client.created_at)}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{client.email || "No email"}</span>
                    </td>
                    <td className="td">
                      {client.location || "—"}
                      <span className="mt-0.5 block text-xs text-slate-400">{client.contact_number || "No phone"}</span>
                    </td>
                    <td className="td">
                      <p className="line-clamp-3 max-w-[240px] text-sm leading-relaxed text-slate-300">{client.requirement || "—"}</p>
                    </td>
                    <td className="td"><strong className="text-white">{client.vacant_positions}</strong></td>
                    <td className="td">
                      <PendingFeedbackCell client={client} readOnly={!canManage} onToast={toast} />
                    </td>
                    <td className="td">
                      {canManage ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button type="button" className="btn btn-success btn-sm" onClick={() => setConfirm({ kind: "promote_pending", item: client })}>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> Promote to Active
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-rose-200 hover:bg-rose-500/10 hover:text-rose-100"
                            onClick={() => setConfirm({ kind: "delete_pending", item: client })}
                            aria-label={`Delete ${client.company_name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <span className="block text-right text-xs text-slate-500">Manager / Master only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredPending.length === 0 ? (
            <EmptyTable
              icon={Handshake}
              title={data.pending.length ? "No pending clients match that search" : "No pending clients"}
              message={
                data.pending.length
                  ? "Try a different search term."
                  : "Managers and masters can add a Pending client from Add Data. Feedback reports auto-save on blur."
              }
              action={
                data.pending.length ? (
                  <button type="button" className="btn btn-secondary btn-sm mt-1" onClick={() => setSearch("")}>
                    Clear search
                  </button>
                ) : null
              }
            />
          ) : null}
          {data.pending.length ? (
            <div className="border-t border-white/10 px-4 py-3 text-xs text-slate-500 sm:px-5">
              Feedback reports auto-save when you leave the field. Green <strong className="text-emerald-300">Promote to Active</strong> calls one atomic transaction.
            </div>
          ) : null}
        </section>
      )}

      {candidateModal ? <CandidateModal candidate={candidateModal} onClose={() => setCandidateModal(null)} /> : null}

      {stageModal ? (
        <StageActionModal
          candidate={stageModal.candidate}
          mode={stageModal.mode}
          activeClients={data.active}
          onClose={() => setStageModal(null)}
          onSuccess={() => loadData(true)}
        />
      ) : null}

      {activeModal ? <ClientDetailsModal client={activeModal} onClose={() => setActiveModal(null)} /> : null}

      {confirm && confirmCopy ? (
        <Modal
          open
          onClose={actionSaving ? () => {} : () => setConfirm(null)}
          size="sm"
          title={confirmCopy.title}
          subtitle={confirmCopy.subtitle}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirm(null)} disabled={actionSaving}>
                Cancel
              </button>
              <button type="button" className={`btn ${confirmCopy.className}`} onClick={handleConfirmAction} disabled={actionSaving}>
                {actionSaving ? confirmCopy.busyLabel : confirmCopy.confirmLabel}
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-300">{confirmCopy.message}</p>
        </Modal>
      ) : null}
    </div>
  );
}
