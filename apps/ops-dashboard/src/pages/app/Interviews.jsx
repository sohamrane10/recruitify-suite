import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Clock3,
  Copy,
  Eye,
  Link2,
  LoaderCircle,
  Play,
  RefreshCw,
  Video,
} from "lucide-react";
import Modal from "../../components/Modal";
import ProctoringReport from "../../components/ProctoringReport";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import TextFileUpload from "../../components/TextFileUpload";
import { useToast } from "../../components/Toast";
import { useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { INTERVIEW_WEIGHT_LABELS, formatDate } from "../../utils/constants";

const INITIAL_FORM = {
  candidate_id: "",
  candidate_name: "",
  candidate_notes: "",
  job_id: "",
  jd_text: "",
  cv_text: "",
  screening_id: "",
};
const FORM_KEY = "interviews-setup";

function mmss(total) {
  const safe = Math.max(0, Math.floor(total));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function candidateLink(token) {
  if (!token) return "";
  return `${window.location.origin}/interview/${token}`;
}

function ScoreBar({ label, value }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-neutral-300">{label}</span>
        <span className="font-semibold text-white">{Number(value || 0).toFixed(1)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function InterviewReport({ result }) {
  if (!result || !Object.keys(result).length) return null;
  const dims = result.dimension_scores || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Weighted interview score</span>
          <strong className="block font-display text-4xl leading-none text-white">{Number(result.weighted_score || 0).toFixed(1)}%</strong>
        </div>
        <div className="ml-auto flex flex-col items-end gap-1.5">
          <StatusBadge value={result.decision || "—"} type="recommendation" />
          <span className="text-[11px] text-neutral-500">Threshold: {result.score_weights?.threshold ?? 60}%</span>
        </div>
      </div>

      <div>
        <h3 className="mb-1.5 text-sm font-bold text-white">Executive summary</h3>
        <p className="text-sm leading-relaxed text-neutral-200">{result.executive_summary || "—"}</p>
      </div>
      <div>
        <h3 className="mb-1.5 text-sm font-bold text-white">Match reasoning</h3>
        <p className="text-sm leading-relaxed text-neutral-300">{result.match_reasoning || "—"}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(INTERVIEW_WEIGHT_LABELS).map((key) => (
          <ScoreBar key={key} label={`${INTERVIEW_WEIGHT_LABELS[key]} (${result.score_weights?.weights?.[key] ?? 0}%)`} value={dims[key]} />
        ))}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span className="font-semibold text-neutral-200">Requirement Saturation</span>
          <strong className="text-white">{Number(result.requirement_saturation_pct || 0).toFixed(0)}%</strong>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-300" style={{ width: `${Number(result.requirement_saturation_pct || 0)}%` }} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {[
          ["Strengths", result.strengths, "text-blue-200"],
          ["Concerns", result.concerns, "text-neutral-200"],
          ["Behavioral red flags", result.behavioral_red_flags, "text-neutral-200"],
          ["Skill gaps / next round focus", [...(result.skill_gaps || []), ...(result.next_round_focus || [])], "text-neutral-200"],
        ].map(([title, items, tone]) => (
          <div key={title} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">{title}</h4>
            {items?.length ? (
              <ul className={`space-y-1 text-sm ${tone}`}>{items.map((item, index) => <li key={index}>• {item}</li>)}</ul>
            ) : <p className="text-xs text-neutral-500">None recorded.</p>}
          </div>
        ))}
      </div>

      {result.question_scores?.length ? (
        <div>
          <h3 className="mb-2 text-sm font-bold text-white">Question-by-question assessment</h3>
          <ul className="space-y-2">
            {result.question_scores.map((item, index) => (
              <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold text-neutral-100">{item.question}</p>
                  <strong className="whitespace-nowrap font-display text-xl text-white">{Number(item.answer_quality || 0).toFixed(0)}</strong>
                </div>
                {item.comment ? <p className="mt-1 text-xs text-neutral-400">{item.comment}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function PastInterviewModal({ id, onClose }) {
  const [interview, setInterview] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    apiFetch(`/api/interviews/${id}`)
      .then((data) => setInterview(data.interview))
      .catch((err) => setError(err.message || "Could not load the interview."));
  }, [id]);
  const proctoring = interview?.proctoring && Object.keys(interview.proctoring).length
    ? interview.proctoring
    : interview?.result?.proctoring;
  return (
    <Modal open onClose={onClose} size="xl" title={interview?.candidate_name || "Interview"} subtitle={interview ? `${interview.role_title || "Role"} · ${formatDate(interview.created_at, true)} · ${mmss(interview.duration_seconds || 0)}` : "Loading…"} footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}>
      {error ? <p className="text-sm text-neutral-200">{error}</p> : null}
      {!interview && !error ? <div className="skeleton h-40 w-full" /> : null}
      {interview ? (
        <div className="space-y-5">
          {interview.status === "completed" ? <InterviewReport result={interview.result || {}} /> : (
            <p className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3 text-sm text-neutral-300">
              This interview is in progress. The candidate has answered {interview.transcript?.length || 0} of {(interview.questions || []).length} questions. The recruiter report appears after the candidate finishes.
            </p>
          )}
          {proctoring ? <ProctoringReport proctoring={proctoring} /> : null}
          {interview.transcript?.length ? (
            <div>
              <h3 className="mb-2 text-sm font-bold text-white">Transcript</h3>
              <ol className="space-y-2">
                {interview.transcript.map((entry, index) => (
                  <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-sm">
                    <p className="font-semibold text-neutral-100">{entry.question}</p>
                    <p className="mt-1 whitespace-pre-wrap text-neutral-300">{entry.answer || <span className="text-neutral-500">No answer recorded.</span>}</p>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

function CopyLinkButton({ token, toast, compact = false }) {
  const [copied, setCopied] = useState(false);
  const link = candidateLink(token);
  async function copy() {
    if (!link) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const area = document.createElement("textarea");
        area.value = link;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setCopied(true);
      toast("Candidate interview link copied.", "success", 2200);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast("Could not copy automatically. Copy the link from the box.", "error", 4000);
    }
  }
  return (
    <button type="button" className={`btn ${compact ? "btn-secondary btn-sm" : "btn-secondary"}`} onClick={copy} disabled={!link}>
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

export default function Interviews() {
  const { toast } = useToast();
  const [jobs, setJobs] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [screenings, setScreenings] = useState([]);
  const [past, setPast] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingId, setViewingId] = useState(null);

  const [form, setForm, resetForm] = useFormDraft(FORM_KEY, INITIAL_FORM);
  const [starting, setStarting] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [activeInterview, setActiveInterview] = useState(null);
  const activeRef = useRef(null);

  useEffect(() => {
    activeRef.current = activeInterview;
  }, [activeInterview]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsData, interviewsData, candidatesRes, screeningsRes] = await Promise.all([
        apiFetch("/api/jobs"),
        apiFetch("/api/interviews"),
        supabase.from("candidates").select("id,full_name,applied_designation,stage").order("full_name"),
        supabase.from("screening_results").select("id,candidate_id,candidate_name,filename,overall_score,job_id,created_at").order("created_at", { ascending: false }).limit(100),
      ]);
      setJobs(jobsData.jobs || []);
      setPast(interviewsData.interviews || []);
      setCandidates(candidatesRes.data || []);
      setScreenings(screeningsRes.data || []);
    } catch (err) {
      toast(err.message || "Could not load interview data.", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh the newest link card until the candidate finishes.
  useEffect(() => {
    if (!activeInterview?.id || activeInterview.status !== "in_progress") return undefined;
    const timer = window.setInterval(async () => {
      try {
        const data = await apiFetch(`/api/interviews/${activeInterview.id}`);
        if (data.interview) {
          setActiveInterview((prev) => (prev?.id === data.interview.id ? { ...prev, ...data.interview } : prev));
          setPast((items) => items.map((item) => (item.id === data.interview.id ? { ...item, ...data.interview } : item)));
        }
      } catch {
        /* keep polling quietly */
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [activeInterview?.id, activeInterview?.status]);

  const candidateScreenings = useMemo(
    () => screenings.filter((item) => String(item.candidate_id) === String(form.candidate_id)),
    [screenings, form.candidate_id]
  );

  async function startInterview(event) {
    event.preventDefault();
    setSetupError("");
    if (!form.candidate_id && !form.candidate_name.trim()) return setSetupError("Select a candidate or type the candidate's name.");
    if (!form.job_id && form.jd_text.trim().length < 30) return setSetupError("Select a job or paste the job description.");
    setStarting(true);
    try {
      const selectedScreening = screenings.find((item) => String(item.id) === String(form.screening_id));
      const payload = {
        candidate_id: form.candidate_id || undefined,
        candidate_name: form.candidate_name.trim() || undefined,
        candidate_notes: form.candidate_notes.trim() || undefined,
        job_id: form.job_id || undefined,
        jd_text: form.job_id ? undefined : form.jd_text.trim(),
        cv_text: form.cv_text.trim() || undefined,
        screening_id: selectedScreening?.id,
      };
      if (selectedScreening) {
        const detail = await apiFetch(`/api/screenings/${selectedScreening.id}`).catch(() => null);
        if (detail?.result?.extracted_text && !payload.cv_text) payload.cv_text = detail.result.extracted_text;
      }
      const data = await apiFetch("/api/interviews", { method: "POST", body: payload });
      const created = data.interview || {};
      setActiveInterview(created);
      resetForm();
      toast("Interview link ready. Copy it and send it to the candidate.", "success", 5000);
      load();
    } catch (err) {
      setSetupError(err.message || "Could not create the interview.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">AI Interview Bot</span>
          <h1 className="page-title">AI video-call interview</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Create an interview and send the link to the candidate. The candidate joins a video call where the AI interviewer asks questions out loud from the job description and CV. Spoken answers become a saved transcript. Camera signals (eyes, lips, expressions) are analysed for cheating and confusion. The candidate never sees the question plan, timer or transcript. Everything is stored here for the recruiter.
          </p>
        </div>
        <RefillButton onReset={resetForm} title="Clear the saved interview setup form and start from scratch" />
      </div>

      {activeInterview ? (
        <section className="card mb-6 border-blue-500/40 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="eyebrow">Candidate link</span>
              <h2 className="text-lg font-bold text-white">{activeInterview.candidate_name} · {activeInterview.role_title}</h2>
              <p className="mt-1 text-xs text-neutral-400">
                {activeInterview.status === "completed"
                  ? "The candidate finished the interview. Open the report for the score, transcript and proctoring analysis."
                  : "Send this private link to the candidate. They can open it on a phone or computer with camera and microphone. This page checks for completion automatically."}
              </p>
            </div>
            <StatusBadge value={activeInterview.status === "completed" ? "Completed" : "Waiting for candidate"} type="plain" />
          </div>
          {activeInterview.candidate_token ? (
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2.5">
                <Link2 className="h-4 w-4 flex-none text-blue-300" aria-hidden="true" />
                <span className="truncate font-mono text-xs text-neutral-200">{candidateLink(activeInterview.candidate_token)}</span>
              </div>
              <CopyLinkButton token={activeInterview.candidate_token} toast={toast} />
              <a
                className="btn btn-primary"
                href={candidateLink(activeInterview.candidate_token)}
                target="_blank"
                rel="noreferrer"
              >
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Open candidate view
              </a>
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {activeInterview.status === "completed" ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setViewingId(activeInterview.id)}>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View report
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  try {
                    const data = await apiFetch(`/api/interviews/${activeInterview.id}`);
                    if (data.interview) {
                      setActiveInterview((prev) => ({ ...prev, ...data.interview }));
                      setPast((items) => items.map((item) => (item.id === data.interview.id ? { ...item, ...data.interview } : item)));
                      toast(data.interview.status === "completed" ? "Interview completed." : "Still waiting for the candidate.", "info", 2500);
                    }
                  } catch (err) {
                    toast(err.message || "Could not refresh the interview.", "error");
                  }
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Check status
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveInterview(null)}>Hide link card</button>
          </div>
        </section>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">Set up an interview</h2>
            </div>
            <RefillButton onReset={resetForm} title="Clear the saved interview setup form and start from scratch" />
          </div>
          <form onSubmit={startInterview} className="space-y-4">
            <div>
              <label htmlFor="iv-candidate" className="label">Candidate from pipeline</label>
              <select id="iv-candidate" className="input" value={form.candidate_id} onChange={(event) => setForm((prev) => ({ ...prev, candidate_id: event.target.value, screening_id: "" }))}>
                <option value="">Type the candidate details below instead</option>
                {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.full_name} · {candidate.stage}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="iv-candidate-name" className="label">Candidate name {form.candidate_id ? "(from selected candidate)" : "*"}</label>
              <input
                id="iv-candidate-name"
                className="input"
                value={form.candidate_name}
                onChange={(event) => setForm((prev) => ({ ...prev, candidate_name: event.target.value }))}
                placeholder="e.g. Priya Sharma"
                maxLength={200}
                disabled={Boolean(form.candidate_id)}
              />
              {!form.candidate_id ? <p className="mt-1.5 text-xs text-neutral-500">Use this when the candidate is not in the pipeline. The interview is saved with the name you type.</p> : null}
            </div>
            <div>
              <label htmlFor="iv-candidate-notes" className="label">Candidate notes / background (optional)</label>
              <textarea
                id="iv-candidate-notes"
                rows={3}
                className="input min-h-[94px]"
                value={form.candidate_notes}
                onChange={(event) => setForm((prev) => ({ ...prev, candidate_notes: event.target.value }))}
                placeholder="Add textual details about the candidate: current role, key projects, strengths, areas to probe…"
                maxLength={6000}
              />
              <p className="mt-1.5 text-xs text-neutral-500">Notes are added to the candidate context for question generation. You can also use this instead of a CV when no candidate is selected.</p>
            </div>
            <div>
              <label htmlFor="iv-job" className="label">Job *</label>
              <select id="iv-job" className="input" value={form.job_id} onChange={(event) => setForm((prev) => ({ ...prev, job_id: event.target.value }))}>
                <option value="">Use a pasted job description</option>
                {jobs.map((job) => <option key={job.id} value={job.id}>{job.role_title} · {job.company_name}</option>)}
              </select>
            </div>
            {!form.job_id ? (
              <div className="space-y-2.5">
                <label htmlFor="iv-jd" className="label">Job description *</label>
                <textarea id="iv-jd" rows={5} className="input min-h-[120px]" value={form.jd_text} onChange={(event) => setForm((prev) => ({ ...prev, jd_text: event.target.value }))} placeholder="Paste the job description here, or upload a JD file below…" maxLength={18000} />
                <TextFileUpload
                  label="Upload job description file (optional)"
                  help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills the box above."
                  maxChars={18000}
                  onText={(text) => setForm((prev) => ({ ...prev, jd_text: text }))}
                  disabled={starting}
                />
              </div>
            ) : null}
            <div>
              <label htmlFor="iv-cv" className="label">CV source</label>
              <select id="iv-cv" className="input" value={form.screening_id} onChange={(event) => setForm((prev) => ({ ...prev, screening_id: event.target.value }))}>
                <option value="">Use the candidate's latest screened CV or profile</option>
                {candidateScreenings.map((item) => <option key={item.id} value={item.id}>Screened CV: {item.filename} · {Number(item.overall_score || 0).toFixed(0)}%</option>)}
              </select>
              <p className="mt-1.5 text-xs text-neutral-500">For best questions, screen the candidate's CV first with the same job.</p>
            </div>
            <div className="space-y-2.5">
              <label htmlFor="iv-cv-text" className="label">Paste or upload CV text (optional override)</label>
              <textarea id="iv-cv-text" rows={4} className="input min-h-[100px]" value={form.cv_text} onChange={(event) => setForm((prev) => ({ ...prev, cv_text: event.target.value }))} placeholder="Leave blank to use the candidate profile or screened CV, or upload a CV file below." maxLength={28000} />
              <TextFileUpload
                label="Upload CV file (optional)"
                help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Works even when no pipeline candidate is selected."
                maxChars={28000}
                onText={(text) => setForm((prev) => ({ ...prev, cv_text: text }))}
                disabled={starting}
              />
            </div>
            {setupError ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{setupError}</div> : null}
            <button type="submit" className="btn btn-primary" disabled={starting}>
              {starting ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Generating questions from JD and CV…</> : <><Play className="h-4 w-4" aria-hidden="true" /> Create interview &amp; get candidate link</>}
            </button>
          </form>
        </section>

        <div className="space-y-6">
          <section className="card p-5 sm:p-6">
            <span className="eyebrow">How the video interview runs</span>
            <h2 className="mb-3 text-lg font-bold text-white">Like a real video call</h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <li>• The candidate opens the private link. No login is needed.</li>
              <li>• The AI interviewer speaks each question aloud, one at a time. The candidate answers out loud.</li>
              <li>• Speech is transcribed and saved. If the candidate stays silent for long, the bot nudges them, then moves on.</li>
              <li>• The candidate does not see the question plan, the timer or the transcript.</li>
              <li>• The candidate's camera is analysed for eyes, lips, facial expressions, looking away, a second face and confusion signals.</li>
              <li>• You get the weighted report, full transcript and proctoring analysis here after the call ends.</li>
            </ul>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5">
              <div>
                <span className="eyebrow">Interview history</span>
                <h2 className="text-lg font-bold text-white">Past AI interviews</h2>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh</button>
            </div>
            {loading ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 w-full" />)}</div>
            ) : past.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                <Video className="h-8 w-8 text-blue-300" aria-hidden="true" />
                <h3 className="text-base font-bold text-white">No interviews yet</h3>
                <p className="text-sm text-neutral-400">Create one on the left and share the link with the candidate.</p>
              </div>
            ) : (
              <ul className="divide-y divide-white/5">
                {past.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-white">{item.candidate_name}</strong>
                        {item.status === "completed" && item.result?.decision ? <StatusBadge value={item.result.decision} type="recommendation" /> : <StatusBadge value={item.status === "completed" ? "Completed" : "Waiting for candidate"} type="plain" />}
                      </div>
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-neutral-400">
                        <Clock3 className="h-3 w-3" aria-hidden="true" /> {item.role_title} · {formatDate(item.created_at, true)} · {mmss(item.duration_seconds || 0)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.result?.weighted_score != null ? <strong className="font-display text-2xl text-white">{Number(item.result.weighted_score).toFixed(0)}%</strong> : null}
                      {item.status !== "completed" && item.candidate_token ? (
                        <CopyLinkButton token={item.candidate_token} toast={toast} compact />
                      ) : null}
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewingId(item.id)}><Eye className="h-3.5 w-3.5" aria-hidden="true" /> View</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {viewingId ? <PastInterviewModal id={viewingId} onClose={() => setViewingId(null)} /> : null}
    </div>
  );
}
