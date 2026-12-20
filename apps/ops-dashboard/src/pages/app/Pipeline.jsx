import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  UserRoundCheck,
} from "lucide-react";
import Modal from "../../components/Modal";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../context/AuthContext";
import { useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { PIPELINE_STAGES, STAGES, STAGE_HELP, formatDate } from "../../utils/constants";

const DEFAULT_BOARD_STAGES = [...PIPELINE_STAGES, "Rejected", "Rejected by Client"];
const DEFAULT_TEMPLATE_STAGES = [...PIPELINE_STAGES, "Rejected"].map((name) => ({
  name,
  help: STAGE_HELP[name] || "",
}));
const PIPELINE_KEY = "recruitify-selected-pipeline";

function isOfferStage(name) {
  return /offer/i.test(String(name || ""));
}

function defaultStages() {
  return DEFAULT_BOARD_STAGES.map((name) => ({ name, help: STAGE_HELP[name] || "" }));
}

function templateStages(pipeline) {
  if (!pipeline) return defaultStages();
  return (pipeline.stages || []).map((stage) => ({
    name: stage.name,
    help: stage.help || "",
  }));
}

function stageNames(stages) {
  return stages.map((stage) => stage.name);
}

function MoveModal({ candidate, clients, pipeline, stages, onClose, onMoved }) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const [toStage, setToStage] = useState(candidate.stage);
  const [clientId, setClientId] = useState(candidate.assigned_client_id ? String(candidate.assigned_client_id) : "");
  const [comment, setComment, resetComment] = useFormDraft(`pipeline-move-note-${candidate.id}`, "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const names = stageNames(stages);
  const options = names.includes(candidate.stage) ? names : [candidate.stage, ...names];
  const currentHelp = stages.find((stage) => stage.name === toStage)?.help || STAGE_HELP[toStage] || "";
  const needsClient = isOfferStage(toStage);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (toStage === candidate.stage && String(clientId || "") === String(candidate.assigned_client_id || "")) {
      setError("Choose a new stage or a different client.");
      return;
    }
    if (needsClient && !clientId) {
      setError("Assign an active client before moving to an offer stage.");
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
      resetComment();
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
      subtitle={pipeline ? `${pipeline.org_name} · ${pipeline.name}` : "Update the pipeline stage, client and note."}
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
            {options.map((stage) => (
              <option key={stage} value={stage}>{stage}</option>
            ))}
          </select>
          {currentHelp ? <p className="mt-1.5 text-xs text-neutral-500">{currentHelp}</p> : null}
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
          <p className="mt-1.5 text-xs text-neutral-500">Stages with "Offer" in the name reserve one vacant position from the assigned client.</p>
        </div>
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="move-comment" className="label mb-0">Note for stage history</label>
            <RefillButton onReset={resetComment} title="Clear the saved stage note and start from scratch" />
          </div>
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

function PipelineFormModal({ pipeline, onClose, onSaved }) {
  const { toast } = useToast();
  const editing = Boolean(pipeline?.id);
  const draftKey = `pipeline-form-${pipeline?.id || "new"}`;
  const [draft, setDraft, resetDraft] = useFormDraft(draftKey, {
    orgName: pipeline?.org_name || "",
    name: pipeline?.name || "Hiring pipeline",
    description: pipeline?.description || "",
    stages: pipeline?.stages?.length
      ? pipeline.stages.map((stage) => ({ name: stage.name || "", help: stage.help || "" }))
      : DEFAULT_TEMPLATE_STAGES.map((stage) => ({ ...stage })),
  });
  const { orgName, name, description, stages } = draft;
  const setOrgName = (value) => setDraft((prev) => ({ ...prev, orgName: value }));
  const setName = (value) => setDraft((prev) => ({ ...prev, name: value }));
  const setDescription = (value) => setDraft((prev) => ({ ...prev, description: value }));
  const setStages = (updater) =>
    setDraft((prev) => ({ ...prev, stages: typeof updater === "function" ? updater(prev.stages) : updater }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function updateStage(index, patch) {
    setStages((prev) => prev.map((stage, i) => (i === index ? { ...stage, ...patch } : stage)));
  }

  function moveStage(index, direction) {
    setStages((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeStage(index) {
    setStages((prev) => prev.filter((_, i) => i !== index));
  }

  function addStage() {
    setStages((prev) => [...prev, { name: "", help: "" }]);
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    const cleanStages = stages
      .map((stage) => ({ name: stage.name.trim(), help: stage.help.trim() }))
      .filter((stage) => stage.name);
    if (orgName.trim().length < 2) {
      setError("Enter the organisation name (at least 2 characters).");
      return;
    }
    if (cleanStages.length < 2) {
      setError("Add at least two stages with names.");
      return;
    }
    const seen = new Set();
    for (const stage of cleanStages) {
      const key = stage.name.toLowerCase();
      if (seen.has(key)) {
        setError(`Stage "${stage.name}" is used more than once.`);
        return;
      }
      if (stage.name.length > 80) {
        setError("Stage names must be 80 characters or fewer.");
        return;
      }
      seen.add(key);
    }
    setSaving(true);
    try {
      const body = {
        org_name: orgName.trim(),
        name: name.trim() || "Hiring pipeline",
        description: description.trim(),
        stages: cleanStages,
      };
      const data = editing
        ? await apiFetch(`/api/pipelines/${pipeline.id}`, { method: "PATCH", body })
        : await apiFetch("/api/pipelines", { method: "POST", body });
      toast(editing ? "Pipeline stages updated." : "Custom pipeline created.", "success", 3000);
      resetDraft();
      onSaved(data.pipeline);
      onClose();
    } catch (err) {
      setError(err.message || "Could not save the pipeline.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      size="lg"
      title={editing ? `Edit ${pipeline.org_name} pipeline` : "New custom pipeline"}
      subtitle="Give each organisation its own stages. You can rename, reorder, add or remove stages."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" form="pipeline-form" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save pipeline" : "Create pipeline"}
          </button>
        </>
      }
    >
      <form id="pipeline-form" onSubmit={submit} className="space-y-4">
        <div className="flex justify-end">
          <RefillButton onReset={resetDraft} title="Clear the saved pipeline details and start from scratch" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pipe-org" className="label">Organisation *</label>
            <input
              id="pipe-org"
              className="input"
              value={orgName}
              onChange={(event) => setOrgName(event.target.value)}
              placeholder="e.g. Acme Corp, NorthStar Health"
              maxLength={120}
              required
            />
          </div>
          <div>
            <label htmlFor="pipe-name" className="label">Pipeline name</label>
            <input
              id="pipe-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Hiring pipeline"
              maxLength={120}
            />
          </div>
        </div>
        <div>
          <label htmlFor="pipe-desc" className="label">Description (optional)</label>
          <input
            id="pipe-desc"
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="e.g. Engineering hiring flow for Acme Corp"
            maxLength={300}
          />
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="label mb-0">Stages * ({stages.length})</span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setStages(DEFAULT_TEMPLATE_STAGES.map((stage) => ({ ...stage })))}
              >
                Reset to default stages
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={addStage} disabled={stages.length >= 20}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add stage
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {stages.map((stage, index) => (
              <div key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                <div className="flex items-start gap-2">
                  <span className="mt-2.5 w-5 flex-none text-center text-[11px] font-bold text-neutral-500">{index + 1}</span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <label htmlFor={`pipe-stage-${index}`} className="sr-only">Stage {index + 1} name</label>
                    <input
                      id={`pipe-stage-${index}`}
                      className="input"
                      value={stage.name}
                      onChange={(event) => updateStage(index, { name: event.target.value })}
                      placeholder="Stage name, e.g. Technical Round"
                      maxLength={80}
                    />
                    <label htmlFor={`pipe-stage-help-${index}`} className="sr-only">Stage {index + 1} hint</label>
                    <input
                      id={`pipe-stage-help-${index}`}
                      className="input py-2 text-xs"
                      value={stage.help}
                      onChange={(event) => updateStage(index, { help: event.target.value })}
                      placeholder="Short hint shown on the board (optional)"
                      maxLength={240}
                    />
                  </div>
                  <div className="flex flex-none flex-col gap-1">
                    <button type="button" className="rounded-lg border border-white/10 p-1.5 text-neutral-300 hover:border-blue-400/50 hover:text-white disabled:opacity-40" onClick={() => moveStage(index, -1)} disabled={index === 0} aria-label={`Move stage ${index + 1} up`}>
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" className="rounded-lg border border-white/10 p-1.5 text-neutral-300 hover:border-blue-400/50 hover:text-white disabled:opacity-40" onClick={() => moveStage(index, 1)} disabled={index === stages.length - 1} aria-label={`Move stage ${index + 1} down`}>
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" className="rounded-lg border border-white/10 p-1.5 text-neutral-300 hover:border-white/40 hover:text-white disabled:opacity-40" onClick={() => removeStage(index)} disabled={stages.length <= 2} aria-label={`Remove stage ${index + 1}`}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-neutral-500">
            Any stage with "Offer" in its name reserves one client vacancy when a candidate enters it. Stages with "Rejected" in the name log the move as a rejection.
          </p>
        </div>

        {error ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}

function AssignCandidatesModal({ pipeline, candidates, onClose, onAssigned }) {
  const { toast } = useToast();
  const stages = pipeline.stages || [];
  const [selected, setSelected] = useState(() => new Set());
  const [search, setSearch] = useState("");
  const [startStage, setStartStage] = useState(stages[0]?.name || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const eligible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return candidates
      .filter((candidate) => String(candidate.pipeline_id || "") !== String(pipeline.id))
      .filter((candidate) => {
        if (!query) return true;
        return [candidate.full_name, candidate.applied_designation, candidate.current_organization, candidate.stage]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      });
  }, [candidates, pipeline.id, search]);

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!selected.size) {
      setError("Select at least one candidate to assign.");
      return;
    }
    if (!startStage) {
      setError("Choose the starting stage.");
      return;
    }
    setSaving(true);
    try {
      const data = await apiFetch(`/api/pipelines/${pipeline.id}/assign`, {
        method: "POST",
        body: { candidate_ids: Array.from(selected), stage: startStage },
      });
      toast(`${data.assigned} candidate(s) assigned to ${pipeline.org_name} · ${pipeline.name}.`, "success", 3500);
      onAssigned();
      onClose();
    } catch (err) {
      setError(err.message || "Could not assign the candidates.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      size="lg"
      title={`Assign candidates to ${pipeline.org_name}`}
      subtitle="Assigned candidates move to the starting stage of this pipeline."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" form="assign-pipeline-form" className="btn btn-primary" disabled={saving || !eligible.length}>
            {saving ? "Assigning…" : `Assign ${selected.size || ""} candidate${selected.size === 1 ? "" : "s"}`}
          </button>
        </>
      }
    >
      <form id="assign-pipeline-form" onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="assign-stage" className="label">Starting stage</label>
          <select id="assign-stage" className="input" value={startStage} onChange={(event) => setStartStage(event.target.value)}>
            {stages.map((stage) => (
              <option key={stage.name} value={stage.name}>{stage.name}</option>
            ))}
          </select>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
          <label htmlFor="assign-search" className="sr-only">Search candidates</label>
          <input id="assign-search" type="search" className="input pl-10" placeholder="Search candidates…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {eligible.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-white/[0.025] p-4 text-sm text-neutral-400">
            Every candidate is already in this pipeline.
          </p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {eligible.map((candidate) => (
              <label key={candidate.id} className="check-card">
                <input type="checkbox" checked={selected.has(candidate.id)} onChange={() => toggle(candidate.id)} />
                <span className="min-w-0">
                  <strong className="block truncate text-sm text-white">{candidate.full_name}</strong>
                  <span className="mt-0.5 block truncate text-xs text-neutral-400">
                    {candidate.applied_designation || "No designation"} · {candidate.stage}
                    {candidate.pipeline_id ? " · in another custom pipeline" : ""}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {error ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}

export default function Pipeline() {
  const { toast } = useToast();
  const [candidates, setCandidates] = useState([]);
  const [clients, setClients] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [selectedId, setSelectedId] = useState(() => {
    try {
      return window.localStorage.getItem(PIPELINE_KEY) || "default";
    } catch {
      return "default";
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [moving, setMoving] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingPipeline, setEditingPipeline] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [candidatesRes, clientsRes, pipelinesData] = await Promise.all([
        supabase.from("candidates").select("*").order("updated_at", { ascending: false }),
        supabase.from("active_clients").select("id,company_name,vacant_positions,status").order("company_name", { ascending: true }),
        apiFetch("/api/pipelines"),
      ]);
      const firstError = candidatesRes.error || clientsRes.error;
      if (firstError) throw firstError;
      setCandidates(candidatesRes.data || []);
      setClients((clientsRes.data || []).filter((client) => client.status === "Active"));
      setPipelines(pipelinesData.pipelines || []);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the pipeline."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (selectedId === "default") return;
    if (!pipelines.length) return;
    if (!pipelines.some((pipeline) => String(pipeline.id) === String(selectedId))) {
      setSelectedId("default");
    }
  }, [pipelines, selectedId]);

  useEffect(() => {
    setStageFilter("All");
    try {
      window.localStorage.setItem(PIPELINE_KEY, selectedId);
    } catch {
      /* ignore storage errors */
    }
  }, [selectedId]);

  const selectedPipeline = useMemo(
    () => (selectedId === "default" ? null : pipelines.find((pipeline) => String(pipeline.id) === String(selectedId)) || null),
    [pipelines, selectedId]
  );

  const activeStages = useMemo(
    () => (selectedPipeline ? templateStages(selectedPipeline) : defaultStages()),
    [selectedPipeline]
  );
  const activeStageNames = useMemo(() => stageNames(activeStages), [activeStages]);

  const viewCandidates = useMemo(
    () =>
      candidates.filter((candidate) =>
        selectedPipeline ? String(candidate.pipeline_id || "") === String(selectedPipeline.id) : !candidate.pipeline_id
      ),
    [candidates, selectedPipeline]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return viewCandidates.filter((candidate) => {
      if (stageFilter !== "All" && candidate.stage !== stageFilter) return false;
      if (!query) return true;
      return [candidate.full_name, candidate.applied_designation, candidate.current_organization, candidate.assigned_client_name, candidate.qualifications]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [viewCandidates, search, stageFilter]);

  const columns = useMemo(() => {
    const base = activeStages.map((stage) => ({
      stage: stage.name,
      help: stage.help,
      items: filtered.filter((candidate) => candidate.stage === stage.name),
    }));
    const other = filtered.filter((candidate) => !activeStageNames.includes(candidate.stage));
    if (other.length) base.push({ stage: selectedPipeline ? "Other stages" : "Legacy stages", help: "", items: other });
    return base;
  }, [filtered, activeStages, activeStageNames, selectedPipeline]);

  const counts = useMemo(() => {
    const map = {};
    viewCandidates.forEach((candidate) => {
      map[candidate.stage] = (map[candidate.stage] || 0) + 1;
    });
    return map;
  }, [viewCandidates]);

  const pipelineForCandidate = useCallback(
    (candidate) => pipelines.find((pipeline) => String(pipeline.id) === String(candidate.pipeline_id)) || null,
    [pipelines]
  );

  function clearSavedPipelineDrafts() {
    try {
      const prefix = "recruitify-draft:";
      const keys = [];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key && key.startsWith(prefix) && (key.includes("pipeline-form-") || key.includes("pipeline-move-note-"))) {
          keys.push(key);
        }
      }
      keys.forEach((key) => window.localStorage.removeItem(key));
    } catch {
      /* ignore storage errors */
    }
    toast("Saved pipeline form details cleared. Open a form to start fresh.", "success", 3000);
  }

  async function handleDeletePipeline() {
    if (!selectedPipeline) return;
    const ok = window.confirm(`Delete the custom pipeline "${selectedPipeline.org_name} — ${selectedPipeline.name}"?`);
    if (!ok) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/pipelines/${selectedPipeline.id}`, { method: "DELETE" });
      toast("Custom pipeline deleted.", "success", 3000);
      setSelectedId("default");
      await load(true);
    } catch (err) {
      toast(err.message || "Could not delete the pipeline.", "error", 5000);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Talent pipeline</span>
          <h1 className="page-title">Every candidate, every stage</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Track each candidate through the default stages, or create a custom pipeline with your own stages for any organisation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RefillButton onReset={clearSavedPipelineDrafts} title="Clear saved pipeline form details and start from scratch" />
          <button type="button" className="btn btn-secondary" onClick={() => { load(true); toast("Pipeline refreshed.", "success", 2000); }} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>

      <section className="card mb-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[240px] flex-1">
            <label htmlFor="pipeline-select" className="label">Organisation pipeline</label>
            <select
              id="pipeline-select"
              className="input"
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              <option value="default">Default pipeline ({candidates.filter((c) => !c.pipeline_id).length} candidates)</option>
              {pipelines.map((pipeline) => (
                <option key={pipeline.id} value={pipeline.id}>
                  {pipeline.org_name} — {pipeline.name} ({pipeline.candidate_count ?? 0})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => { setEditingPipeline(null); setFormOpen(true); }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New custom pipeline
            </button>
            {selectedPipeline ? (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAssigning(true)}>
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Assign candidates
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => { setEditingPipeline(selectedPipeline); setFormOpen(true); }}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit stages
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={handleDeletePipeline} disabled={deleting}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> {deleting ? "Deleting…" : "Delete"}
                </button>
              </>
            ) : null}
          </div>
        </div>
        {selectedPipeline ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
            <Building2 className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
            <span>
              <strong className="text-neutral-200">{selectedPipeline.org_name}</strong>
              {selectedPipeline.description ? ` · ${selectedPipeline.description}` : ""}
            </span>
            <span className="text-neutral-500">· {selectedPipeline.stages?.length || 0} stages</span>
          </div>
        ) : (
          <p className="mt-3 text-xs text-neutral-500">
            Candidates without a custom pipeline use the default stages. Create a pipeline to give an organisation its own stages.
          </p>
        )}
      </section>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {activeStages.map((stage, index) => (
          <button
            key={stage.name}
            type="button"
            onClick={() => setStageFilter(stageFilter === stage.name ? "All" : stage.name)}
            className={`card p-3.5 text-left transition hover:-translate-y-0.5 ${stageFilter === stage.name ? "border-blue-500/60 bg-blue-600/10" : ""}`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Step {index + 1}</span>
            <strong className="mt-1 block font-display text-3xl text-white">{counts[stage.name] || 0}</strong>
            <span className="mt-0.5 block text-[11px] leading-tight text-neutral-400">{stage.name}</span>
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
          {(selectedPipeline ? activeStageNames : STAGES).map((stage) => <option key={stage} value={stage}>{stage}</option>)}
        </select>
        <span className="text-xs text-neutral-500">Showing {filtered.length} of {viewCandidates.length}</span>
      </div>

      {loading ? (
        <div className="card p-6"><div className="skeleton h-40 w-full" /></div>
      ) : viewCandidates.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <UserRoundCheck className="h-8 w-8 text-blue-300" aria-hidden="true" />
          <h3 className="text-lg font-bold text-white">{selectedPipeline ? "No candidates in this pipeline yet" : "No candidates yet"}</h3>
          <p className="max-w-md text-sm text-neutral-400">
            {selectedPipeline
              ? "Assign existing candidates to this organisation pipeline and they will start at the first stage."
              : "Add candidates in the Team Workspace. They appear here at \"Yet to be Contacted\" and move through every stage."}
          </p>
          {selectedPipeline ? (
            <button type="button" className="btn btn-primary mt-2" onClick={() => setAssigning(true)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Assign candidates
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {columns.map((column) => (
            <section key={column.stage} className="card flex flex-col p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">{column.stage}</h2>
                  {column.help || STAGE_HELP[column.stage] ? <p className="mt-0.5 text-[11px] text-neutral-500">{column.help || STAGE_HELP[column.stage]}</p> : null}
                </div>
                <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5 text-xs font-bold text-neutral-200">{column.items.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2.5">
                {column.items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/10 px-3 py-5 text-center text-xs text-neutral-500">No candidates here</p>
                ) : (
                  column.items.map((candidate) => {
                    const candidatePipeline = pipelineForCandidate(candidate);
                    return (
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
                          {candidatePipeline ? <p>Pipeline: <span className="text-neutral-200">{candidatePipeline.org_name}</span></p> : null}
                          <p className="text-neutral-500">Updated {formatDate(candidate.updated_at || candidate.created_at)}</p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setMoving(candidate)}>Move stage</button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewing(candidate)}>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {moving ? (
        <MoveModal
          candidate={moving}
          clients={clients}
          pipeline={pipelineForCandidate(moving)}
          stages={templateStages(pipelineForCandidate(moving))}
          onClose={() => setMoving(null)}
          onMoved={() => load(true)}
        />
      ) : null}
      {viewing ? <HistoryModal candidate={viewing} onClose={() => setViewing(null)} /> : null}
      {formOpen ? (
        <PipelineFormModal
          pipeline={editingPipeline}
          onClose={() => { setFormOpen(false); setEditingPipeline(null); }}
          onSaved={async (saved) => {
            await load(true);
            if (saved?.id) setSelectedId(saved.id);
          }}
        />
      ) : null}
      {assigning && selectedPipeline ? (
        <AssignCandidatesModal
          pipeline={selectedPipeline}
          candidates={candidates}
          onClose={() => setAssigning(false)}
          onAssigned={() => load(true)}
        />
      ) : null}
    </div>
  );
}
