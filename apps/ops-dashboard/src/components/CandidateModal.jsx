import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, BriefcaseBusiness, Clock3, RefreshCw } from "lucide-react";
import Modal from "./Modal";
import StatusBadge from "./StatusBadge";
import { supabase } from "../lib/supabase";
import { formatDate } from "../utils/constants";

function Detail({ label, children, wide = false }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[10px] font-bold uppercase tracking-[0.13em] text-slate-500">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">{children}</dd>
    </div>
  );
}

export default function CandidateModal({ candidate, onClose }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!candidate?.id) return undefined;
    let cancelled = false;
    setLoading(true);
    setError("");
    supabase
      .from("candidate_stage_history")
      .select("*")
      .eq("candidate_id", candidate.id)
      .order("created_at", { ascending: true })
      .then(({ data, error: historyError }) => {
        if (cancelled) return;
        if (historyError) {
          setError(historyError.message);
          setHistory([]);
        } else {
          setHistory(data || []);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [candidate?.id, reloadKey]);

  if (!candidate) return null;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={candidate.full_name || "Candidate profile"}
      subtitle={candidate.applied_designation || "Candidate profile"}
      footer={
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge value={candidate.stage} type="stage" />
          {candidate.assigned_client_name ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-slate-200">
              <BriefcaseBusiness className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              {candidate.assigned_client_name}
            </span>
          ) : null}
          <span className="text-xs text-slate-500">Updated {formatDate(candidate.updated_at || candidate.created_at, true)}</span>
        </div>

        <dl className="grid gap-x-6 gap-y-4 rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:grid-cols-2 sm:p-5">
          <Detail label="Applied designation">{candidate.applied_designation || "—"}</Detail>
          <Detail label="Age">{candidate.age ?? "—"}</Detail>
          <Detail label="Total experience">{candidate.total_experience != null ? `${candidate.total_experience} years` : "—"}</Detail>
          <Detail label="Relevant experience">{candidate.relevant_experience != null ? `${candidate.relevant_experience} years` : "—"}</Detail>
          <Detail label="Current organization">{candidate.current_organization || "—"}</Detail>
          <Detail label="Previous employment">{candidate.previous_employment || "—"}</Detail>
          <Detail label="Reason for leaving">{candidate.reason_for_leaving || "—"}</Detail>
          <Detail label="Qualifications">{candidate.qualifications || "—"}</Detail>
          <Detail label="Reporting to">{candidate.reporting_to || "—"}</Detail>
          <Detail label="Direct reportees">{candidate.direct_reportees ?? 0}</Detail>
          <Detail label="Current salary (annual CTC)">{candidate.current_salary_ctc || "—"}</Detail>
          <Detail label="Expected salary (annual CTC)">{candidate.expected_salary_ctc || "—"}</Detail>
          <Detail label="Notice period">{candidate.notice_period || "—"}</Detail>
          <Detail label="Relocation">{candidate.relocation_allowed ? "Allowed" : "Not allowed / not stated"}</Detail>
          <Detail label="Assigned client">{candidate.assigned_client_name || "Not assigned"}</Detail>
          <Detail label="Created">{formatDate(candidate.created_at, true)}</Detail>
          <Detail label="Internal comments" wide>{candidate.internal_comments || "—"}</Detail>
          <Detail label="Client feedback" wide>{candidate.client_feedback || "—"}</Detail>
        </dl>

        <div>
          <div className="mb-3 flex items-center gap-2">
            <Clock3 className="h-4 w-4 text-violet-300" aria-hidden="true" />
            <h3 className="text-base font-bold text-white">Stage history</h3>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((item) => (
                <div key={item} className="rounded-xl border border-white/10 p-4">
                  <div className="skeleton h-4 w-40" />
                  <div className="skeleton mt-3 h-3 w-4/5" />
                  <div className="skeleton mt-2 h-3 w-2/5" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-none" aria-hidden="true" />
                Could not load stage history: {error}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((value) => value + 1)}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
              </button>
            </div>
          ) : history.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-4 text-sm text-slate-400">
              No stage history has been recorded for this candidate yet.
            </p>
          ) : (
            <ol className="relative space-y-3 border-l border-white/10 pl-5">
              {history.map((item) => (
                <li key={item.id} className="relative rounded-xl border border-white/10 bg-white/[0.025] p-4">
                  <span className="absolute -left-[26px] top-5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-violet-400" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-2">
                    {item.from_stage ? (
                      <>
                        <span className="text-xs font-medium text-slate-400">{item.from_stage}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      </>
                    ) : null}
                    <StatusBadge value={item.to_stage} type="stage" />
                    {item.decision ? (
                      <StatusBadge value={item.decision} type="plain" />
                    ) : null}
                    <span className="ml-auto text-[11px] text-slate-500">{formatDate(item.created_at, true)}</span>
                  </div>
                  {item.comment ? <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{item.comment}</p> : null}
                  <p className="mt-2 text-[11px] text-slate-500">
                    {item.actor_email || "System"} · {item.actor_role || "unknown role"}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </Modal>
  );
}
