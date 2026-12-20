import { useState } from "react";
import { AlertTriangle, ArrowRight, BriefcaseBusiness, Info, ShieldAlert } from "lucide-react";
import Modal from "./Modal";
import RefillButton from "./RefillButton";
import StatusBadge from "./StatusBadge";
import { getErrorMessage, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { useFormDraft } from "../hooks/useFormDraft";
import { useToast } from "./Toast";

const MODE_META = {
  source: {
    title: "Move to Sourced",
    subtitle: "Assign this candidate to an active client.",
    confirm: "Move to Sourced",
    commentLabel: "Sourcing note (optional)",
    commentPlaceholder: "Why this candidate fits this client...",
    commentRequired: false,
  },
  internal: {
    title: "Internal Shortlist decision",
    subtitle: "Approve the candidate for internal shortlist, or reject them.",
    commentLabel: "Internal comments *",
    commentPlaceholder: "Share the evidence behind this decision for the team...",
    commentRequired: true,
  },
  client: {
    title: "Client Shortlist 1 decision",
    subtitle: "Approve to share with the client, or record a client rejection.",
    commentLabel: "Client feedback / comments *",
    commentPlaceholder: "What feedback did the client give, or why is this ready for the client?",
    commentRequired: true,
  },
  offer: {
    title: "Move to Offer Stage",
    subtitle: "Reserve one vacancy on the assigned client atomically.",
    commentLabel: "Transition note *",
    commentPlaceholder: "Offer context, compensation notes or next steps...",
    commentRequired: true,
  },
};

export default function StageActionModal({ candidate, mode, activeClients = [], onClose, onSuccess }) {
  const meta = MODE_META[mode];
  const { user, role } = useAuth();
  const { toast } = useToast();
  const [clientId, setClientId] = useState("");
  const [decision, setDecision] = useState("approve");
  const [comment, setComment, resetComment] = useFormDraft(`stage-note-${candidate?.id || "new"}-${mode || "move"}`, "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!candidate || !meta) return null;

  const eligibleClients = (activeClients || []).filter((client) => client.status === "Active");
  const selectedClient = eligibleClients.find((client) => String(client.id) === String(clientId));

  const offerBlocked = mode === "offer" && !candidate.assigned_client_id;
  const sourceBlocked = mode === "source" && eligibleClients.length === 0;

  const confirmLabel = (() => {
    if (mode === "source") return candidate.assigned_client_name ? "Reassign & move to Sourced" : "Move to Sourced";
    if (mode === "internal") return decision === "approve" ? "Approve to Internal Shortlist" : "Reject candidate";
    if (mode === "client") return decision === "approve" ? "Approve to Client Shortlist 1" : "Mark Rejected by Client";
    return "Move to Offer Stage & reserve 1 vacancy";
  })();

  const confirmClass =
    (mode === "internal" || mode === "client") && decision === "reject" ? "btn-danger" : "btn-primary";

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const note = comment.trim();

    if (mode === "source" && !selectedClient) {
      setError("Select an active client before moving this candidate to Sourced.");
      return;
    }
    if (meta.commentRequired && !note) {
      setError("A comment is required for this decision.");
      return;
    }
    if (offerBlocked) {
      setError("This candidate has no assigned client. Assign a client before moving to Offer Stage.");
      return;
    }

    setSaving(true);
    try {
      if (mode === "source") {
        const { error: updateError } = await supabase
          .from("candidates")
          .update({
            stage: "Sourced",
            assigned_client_id: selectedClient.id,
            assigned_client_name: selectedClient.company_name,
          })
          .eq("id", candidate.id);
        if (updateError) throw updateError;

        const { error: historyError } = await supabase.from("candidate_stage_history").insert({
          candidate_id: candidate.id,
          from_stage: candidate.stage,
          to_stage: "Sourced",
          decision: "Assigned",
          comment: note || `Assigned to ${selectedClient.company_name}`,
          actor_email: user?.email || "",
          actor_role: role || "",
        });
        if (historyError) {
          toast("Candidate moved to Sourced, but the stage history entry could not be saved.", "info");
        } else {
          toast(`${candidate.full_name} moved to Sourced for ${selectedClient.company_name}.`, "success");
        }
      } else if (mode === "internal" || mode === "client") {
        const isInternal = mode === "internal";
        const approved = decision === "approve";
        const toStage = isInternal ? (approved ? "Internal Shortlist" : "Rejected") : approved ? "Client Shortlist 1" : "Rejected by Client";
        const updatePayload = isInternal
          ? { stage: toStage, internal_comments: note }
          : { stage: toStage, client_feedback: note };

        const { error: updateError } = await supabase.from("candidates").update(updatePayload).eq("id", candidate.id);
        if (updateError) throw updateError;

        const { error: historyError } = await supabase.from("candidate_stage_history").insert({
          candidate_id: candidate.id,
          from_stage: candidate.stage,
          to_stage: toStage,
          decision: approved ? "Approved" : "Rejected",
          comment: note,
          actor_email: user?.email || "",
          actor_role: role || "",
        });
        if (historyError) {
          toast(`Candidate moved to ${toStage}, but the stage history entry could not be saved.`, "info");
        } else {
          toast(`${candidate.full_name} moved to ${toStage}.`, "success");
        }
      } else if (mode === "offer") {
        const { error: rpcError } = await supabase.rpc("advance_to_offer_stage", {
          p_candidate_id: candidate.id,
          p_comment: note,
          p_actor_email: user?.email || "",
          p_actor_role: role || "",
        });
        if (rpcError) throw rpcError;
        toast(`${candidate.full_name} moved to Offer Stage. One vacancy was reserved at ${candidate.assigned_client_name || "the client"}.`, "success");
      }

      resetComment();
      onSuccess?.();
      onClose?.();
    } catch (err) {
      const message = getErrorMessage(err, "Could not update the candidate stage.");
      setError(message);
      toast(message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      size="md"
      title={meta.title}
      subtitle={meta.subtitle}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="submit"
            form="stage-action-form"
            className={`btn ${confirmClass}`}
            disabled={saving || sourceBlocked || offerBlocked}
          >
            {saving ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                {mode === "offer" ? "Reserving vacancy…" : "Updating…"}
              </>
            ) : (
              confirmLabel
            )}
          </button>
        </>
      }
    >
      <form id="stage-action-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm text-white">{candidate.full_name}</strong>
            <StatusBadge value={candidate.stage} type="stage" />
            {candidate.assigned_client_name ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <BriefcaseBusiness className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                {candidate.assigned_client_name}
              </span>
            ) : null}
          </div>
          {mode === "offer" && candidate.assigned_client_id ? (
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              The database locks the candidate and the client row, checks that the client still has a vacant position, then decrements it by 1 and logs the stage history in one transaction.
            </p>
          ) : null}
        </div>

        {mode === "source" ? (
          <div>
            <label htmlFor="stage-client" className="label">Active client *</label>
            {eligibleClients.length ? (
              <select
                id="stage-client"
                className="input"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                data-autofocus
              >
                <option value="">Select an active client…</option>
                {eligibleClients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.company_name} · {client.vacant_positions} vacant {client.vacant_positions === 1 ? "position" : "positions"}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-100" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
                No active clients are available. Add an active client in the Add Data tab first.
              </div>
            )}
            {selectedClient && selectedClient.vacant_positions === 0 ? (
              <p className="mt-2 text-xs text-amber-200">
                This client currently has 0 vacant positions. You can source the candidate, but the Offer Stage move will fail until a vacancy is added.
              </p>
            ) : null}
          </div>
        ) : null}

        {mode === "internal" || mode === "client" ? (
          <fieldset>
            <legend className="label">Decision *</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="check-card">
                <input type="radio" name="stage-decision" value="approve" checked={decision === "approve"} onChange={() => setDecision("approve")} data-autofocus />
                <span>
                  <strong className="block text-sm text-white">Approve</strong>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    Move to {mode === "internal" ? "Internal Shortlist" : "Client Shortlist 1"}
                  </span>
                </span>
              </label>
              <label className="check-card">
                <input type="radio" name="stage-decision" value="reject" checked={decision === "reject"} onChange={() => setDecision("reject")} />
                <span>
                  <strong className="block text-sm text-white">Reject</strong>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    Move to {mode === "internal" ? "Rejected" : "Rejected by Client"}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
        ) : null}

        {mode === "offer" ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-violet-400/25 bg-violet-500/[0.08] px-3.5 py-3 text-xs leading-relaxed text-violet-100">
            <Info className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            <span>
              Moving to Offer Stage is atomic and runs through the <code className="rounded bg-black/25 px-1">advance_to_offer_stage</code> database function. If the client has 0 vacant positions, the move is refused and nothing changes.
            </span>
          </div>
        ) : null}

        {offerBlocked ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-100" role="alert">
            <ShieldAlert className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            This candidate is not assigned to a client. Move them back through Sourcing before making an offer.
          </div>
        ) : null}

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="stage-comment" className="label mb-0">{meta.commentLabel}</label>
            <RefillButton onReset={resetComment} title="Clear the saved note and start from scratch" />
          </div>
          <textarea
            id="stage-comment"
            className="input min-h-[104px]"
            rows={4}
            maxLength={3000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder={meta.commentPlaceholder}
            required={meta.commentRequired}
          />
          <p className="mt-1 text-xs text-slate-500">
            This note is stored in the candidate stage history{meta.commentRequired ? " and is required." : "."}
          </p>
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-3 text-sm leading-relaxed text-rose-100" role="alert">
            {error}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
