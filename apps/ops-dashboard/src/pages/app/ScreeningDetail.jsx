import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  LoaderCircle,
  MessageSquarePlus,
  Pin,
  PinOff,
  Target,
  Trash2,
} from "lucide-react";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../context/AuthContext";
import { useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { SCREENING_WEIGHT_LABELS, formatDate } from "../../utils/constants";

function ListCard({ title, items, empty = "None identified." }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-bold text-white">{title}</h3>
      {items?.length ? (
        <ul className="space-y-1.5 text-sm text-neutral-300">
          {items.map((item, index) => <li key={index} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-blue-400" aria-hidden="true" /><span>{item}</span></li>)}
        </ul>
      ) : <p className="text-sm text-neutral-500">{empty}</p>}
    </div>
  );
}

function Saturation({ value }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className="font-semibold text-neutral-200">Requirement Saturation</span>
        <strong className="text-white">{pct.toFixed(0)}% saturated</strong>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ScoreBar({ label, value, max = 100 }) {
  const pct = Math.max(0, Math.min(100, (Number(value || 0) / max) * 100));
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

export default function ScreeningDetail() {
  const { id } = useParams();
  const { role } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [noteText, setNoteText, resetNote] = useFormDraft(`screening-note-${id}`, "");
  const [savingNote, setSavingNote] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiFetch(`/api/screenings/${id}`);
      setData(result);
    } catch (err) {
      setError(err.message || "Could not load the screening report.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function addNote(event) {
    event.preventDefault();
    const text = noteText.trim();
    if (!text) return;
    setSavingNote(true);
    try {
      await apiFetch(`/api/screenings/${id}/recruiter-notes`, { method: "POST", body: { note_text: text } });
      resetNote();
      await load();
      toast("Recruiter note saved.", "success", 2000);
    } catch (err) {
      toast(err.message || "Could not save the note.", "error");
    } finally {
      setSavingNote(false);
    }
  }

  async function togglePin(note) {
    try {
      await apiFetch(`/api/recruiter-notes/${note.id}`, { method: "PATCH", body: { pinned: !note.pinned } });
      await load();
    } catch (err) {
      toast(err.message || "Could not update the note.", "error");
    }
  }

  async function removeNote(note) {
    try {
      await apiFetch(`/api/recruiter-notes/${note.id}`, { method: "DELETE" });
      await load();
      toast("Note deleted.", "success", 2000);
    } catch (err) {
      toast(err.message || "Could not delete the note.", "error");
    }
  }

  if (loading) {
    return <div className="card space-y-4 p-6">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24 w-full" />)}</div>;
  }
  if (error || !data?.result) {
    return (
      <div className="card p-6">
        <p className="text-sm text-neutral-200">{error || "Screening result not found."}</p>
        <Link to="/app/screening" className="btn btn-secondary mt-4"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to screening</Link>
      </div>
    );
  }

  const { result, job, notes = [], logs = [], candidate } = data;
  const weights = result.score_weights || {};
  const dims = weights.dimension_scores || {};
  const psych = result.psychometrics || {};
  const buckets = result.skill_buckets || {};
  const rounds = result.interview_script?.rounds || [];
  const sjt = psych.situational_judgement_questions || [];
  const ats = result.ats_analysis || {};
  const aiCheck = result.ai_content_check || {};
  const career = result.career_snapshot || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/screening" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to screening
          </Link>
          <span className="eyebrow">Intelligence Summary &amp; Decision Engine</span>
          <h1 className="page-title">{result.candidate_name || result.filename}</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {job ? `${job.role_title} · ${job.company_name}` : "Custom job description"} · {result.filename} · {formatDate(result.created_at, true)}
          </p>
          {candidate ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
              <span>Pipeline candidate:</span>
              <Link to="/app/pipeline" className="font-semibold text-blue-300 hover:text-blue-200">{candidate.full_name}</Link>
              <StatusBadge value={candidate.stage} type="stage" />
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <RefillButton onReset={resetNote} title="Clear the saved recruiter note on this page" />
          <div className="text-right">
            <strong className="block font-display text-5xl leading-none text-white">{Number(result.overall_score || 0).toFixed(1)}%</strong>
            <span className="text-[11px] uppercase tracking-wider text-neutral-500">Weighted match score</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <StatusBadge value={result.recommendation || "—"} type="recommendation" />
            <StatusBadge value={result.category || "—"} type="category" />
          </div>
        </div>
      </div>

      <section className="card p-5 sm:p-6">
        <span className="eyebrow">Executive summary</span>
        <p className="text-base leading-relaxed text-neutral-100">{result.executive_summary || "No summary generated."}</p>
        <div className="mt-5 section-line">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-white"><Target className="h-4 w-4 text-blue-300" aria-hidden="true" /> Match reasoning — the why behind the score</h3>
          <p className="text-sm leading-relaxed text-neutral-300">{result.match_reasoning || "No reasoning recorded."}</p>
        </div>
        <div className="mt-5 section-line">
          <Saturation value={result.requirement_saturation_pct} />
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="card p-5 sm:p-6">
          <span className="eyebrow">Weighted scoring</span>
          <h2 className="mb-4 text-lg font-bold text-white">Dimension breakdown</h2>
          <div className="space-y-3">
            {Object.keys(SCREENING_WEIGHT_LABELS).map((key) => (
              <ScoreBar key={key} label={`${SCREENING_WEIGHT_LABELS[key]} (${weights.weights?.[key] ?? 0}%)`} value={dims[key]} />
            ))}
          </div>
          <p className="mt-4 text-xs text-neutral-500">Decision threshold: {weights.threshold ?? 75}%. {result.recommendation === "ACCEPTED" ? "Candidate is at or above the threshold." : "Candidate is below the threshold."}</p>
        </section>

        <section className="card p-5 sm:p-6">
          <span className="eyebrow">Skill Gap Analysis</span>
          <h2 className="mb-4 text-lg font-bold text-white">Three competency buckets</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-blue-400/25 bg-blue-600/10 p-3.5">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-200"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verified</h3>
              <ul className="space-y-1 text-xs text-neutral-200">{buckets.verified?.length ? buckets.verified.map((s, i) => <li key={i}>• {s}</li>) : <li className="text-neutral-500">None</li>}</ul>
            </div>
            <div className="rounded-xl border border-white/12 bg-white/[0.03] p-3.5">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-300"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Gap (Unsaturated)</h3>
              <ul className="space-y-1 text-xs text-neutral-200">{buckets.gap_unsaturated?.length ? buckets.gap_unsaturated.map((s, i) => <li key={i}>• {s}</li>) : <li className="text-neutral-500">None</li>}</ul>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">Negotiable</h3>
              <ul className="space-y-1 text-xs text-neutral-300">{buckets.negotiable?.length ? buckets.negotiable.map((s, i) => <li key={i}>• {s}</li>) : <li className="text-neutral-500">None</li>}</ul>
            </div>
          </div>
          <div className="mt-4 grid gap-4 section-line sm:grid-cols-2">
            <div>
              <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-400">Career snapshot</h3>
              <p className="text-sm text-neutral-200">{career.current_status || "Not stated"}</p>
              <p className="mt-1 text-xs text-neutral-400">{career.currency_active || ""}</p>
              {career.continuity_gaps?.length ? <p className="mt-1 text-xs text-neutral-400">Gaps: {career.continuity_gaps.join("; ")}</p> : null}
            </div>
            <div>
              <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-400">ATS &amp; AI-content checks</h3>
              <p className="text-sm text-neutral-200">ATS parse score: {ats.parse_score ?? "—"}</p>
              <p className="mt-1 text-xs text-neutral-400">AI-content risk: {aiCheck.risk_level || "—"} ({aiCheck.score ?? 0}/100)</p>
              {ats.issues?.length ? <p className="mt-1 text-xs text-neutral-400">ATS issues: {ats.issues.join("; ")}</p> : null}
              {aiCheck.flagged_phrases?.length ? <p className="mt-1 text-xs text-neutral-400">Flagged phrases: {aiCheck.flagged_phrases.join(", ")}</p> : null}
            </div>
          </div>
        </section>
      </div>

      <section className="card p-5 sm:p-6">
        <span className="eyebrow">Interview Architect (AI driven)</span>
        <h2 className="mb-1 text-lg font-bold text-white">Custom interview script for the next round</h2>
        <p className="mb-4 text-sm text-neutral-400">Each round targets the gaps and strengths found above.</p>
        {rounds.length === 0 ? <p className="text-sm text-neutral-500">No interview script was generated.</p> : (
          <div className="grid gap-4 lg:grid-cols-2">
            {rounds.map((round, index) => (
              <div key={index} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                <h3 className="text-base font-bold text-white">{round.title}</h3>
                {round.focus ? <p className="mt-1 text-xs text-neutral-400">{round.focus}</p> : null}
                <ol className="mt-3 space-y-3">
                  {(round.questions || []).map((q, qi) => (
                    <li key={qi} className="rounded-xl border border-white/10 bg-black/25 p-3">
                      <p className="text-sm font-semibold text-neutral-100">{qi + 1}. {q.question}</p>
                      {q.probe ? <p className="mt-1 text-xs text-neutral-400"><strong className="text-neutral-300">Probe:</strong> {q.probe}</p> : null}
                      {q.strong_signal ? <p className="mt-1 text-xs text-blue-200"><strong>Strong:</strong> {q.strong_signal}</p> : null}
                      {q.weak_signal ? <p className="mt-0.5 text-xs text-neutral-500"><strong>Weak:</strong> {q.weak_signal}</p> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="card p-5 sm:p-6">
          <span className="eyebrow">Psychometric indicators from the CV</span>
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-white"><BarChart3 className="h-4 w-4 text-blue-300" aria-hidden="true" /> Personality &amp; behavioural profile</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Leadership style</dt><dd className="mt-1 text-sm text-neutral-200">{psych.leadership_style || "—"}</dd></div>
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Communication style</dt><dd className="mt-1 text-sm text-neutral-200">{psych.communication_style || "—"}</dd></div>
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Risk index</dt><dd className="mt-1"><StatusBadge value={psych.risk_index || "Balanced"} type="recommendation" /></dd></div>
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Target role alignment</dt><dd className="mt-1 text-sm text-neutral-200">{psych.target_role_alignment || "—"}</dd></div>
          </dl>
          <div className="mt-4 section-line">
            <ListCard title="Behavioral red flags / signals" items={psych.behavioral_red_flags} empty="No strong red flags detected from the CV." />
          </div>
          <p className="mt-3 text-[11px] text-neutral-500">AI-inferred indicators, not a clinical assessment. Confirm them in the interview and psychometric test.</p>
        </section>

        <section className="card p-5 sm:p-6">
          <span className="eyebrow">Dynamic questionnaire</span>
          <h2 className="mb-4 text-lg font-bold text-white">Situational judgement questions</h2>
          {sjt.length === 0 ? <p className="text-sm text-neutral-500">No questions generated.</p> : (
            <ol className="space-y-3">
              {sjt.map((q, index) => (
                <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                  <p className="text-sm font-semibold text-neutral-100">{index + 1}. {q.question}</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-neutral-400">
                    {(q.options || []).map((option, oi) => (
                      <li key={oi}><span className="text-neutral-200">{String.fromCharCode(65 + oi)}. {option.text}</span>{option.signal ? ` — ${option.signal}` : ""}</li>
                    ))}
                  </ul>
                  {q.listen_for ? <p className="mt-2 text-xs text-blue-200"><strong>Listen for:</strong> {q.listen_for}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="eyebrow">Internal recruiter notes</span>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white"><ClipboardList className="h-4 w-4 text-blue-300" aria-hidden="true" /> Shared workspace</h2>
          </div>
          <RefillButton onReset={resetNote} title="Clear the saved recruiter note on this page" />
        </div>
        <form onSubmit={addNote} className="mb-5 space-y-2.5">
          <label htmlFor="note-text" className="sr-only">Add a recruiter note</label>
          <textarea id="note-text" rows={2} className="input min-h-[78px]" maxLength={4000} value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder="Pin a note like: Direct communication style but lacks clarity." />
          <button type="submit" className="btn btn-primary btn-sm" disabled={savingNote || !noteText.trim()}>
            {savingNote ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />} Add note
          </button>
        </form>
        {notes.length === 0 ? <p className="text-sm text-neutral-500">No recruiter notes yet.</p> : (
          <ul className="space-y-2.5">
            {notes.map((note) => (
              <li key={note.id} className={`rounded-xl border p-3.5 ${note.pinned ? "border-blue-500/40 bg-blue-600/10" : "border-white/10 bg-white/[0.025]"}`}>
                <p className="whitespace-pre-wrap text-sm text-neutral-100">{note.note_text}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                  <span>{formatDate(note.created_at, true)}{note.pinned ? " · Pinned" : ""}</span>
                  <div className="flex gap-1.5">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => togglePin(note)}>
                      {note.pinned ? <PinOff className="h-3 w-3" aria-hidden="true" /> : <Pin className="h-3 w-3" aria-hidden="true" />} {note.pinned ? "Unpin" : "Pin"}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeNote(note)} aria-label="Delete note">
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {logs.length ? (
          <p className="mt-4 text-[11px] text-neutral-500">Extraction: {logs[0].extraction_method} · {logs[0].char_count} chars · OCR {logs[0].ocr_triggered ? "used" : "not needed"}</p>
        ) : null}
      </section>
    </div>
  );
}
