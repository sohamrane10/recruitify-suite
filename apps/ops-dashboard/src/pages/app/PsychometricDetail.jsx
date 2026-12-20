import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BrainCircuit, CheckCircle2, LoaderCircle, Send } from "lucide-react";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { removeDraft, useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { PSYCH_SCORE_LABELS, PSYCH_TYPE_LABELS, formatDate } from "../../utils/constants";

function ScoreBar({ label, value }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-neutral-300">{label}</span>
        <span className="font-semibold text-white">{Number(value || 0).toFixed(1)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function PsychometricDetail() {
  const { id } = useParams();
  const { toast } = useToast();
  const [assessment, setAssessment] = useState(null);
  const [answers, setAnswers, resetAnswers] = useFormDraft(`psychometric-answers-${id}`, {});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch(`/api/psychometric/${id}`);
      setAssessment(data.assessment);
      if (data.assessment?.status === "completed" && Array.isArray(data.assessment.responses)) {
        const restored = {};
        data.assessment.responses.forEach((entry) => {
          restored[String(entry.question_id)] = {
            selected_index: entry.selected_index ?? "",
            answer_text: entry.answer_text || "",
          };
        });
        setAnswers(restored);
      }
    } catch (err) {
      setError(err.message || "Could not load the assessment.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const questions = assessment?.questions || [];
  const completed = assessment?.status === "completed";
  const result = assessment?.result || {};

  const answeredCount = useMemo(
    () => questions.filter((q) => (q.format === "open" ? (answers[String(q.id)]?.answer_text || "").trim() : answers[String(q.id)]?.selected_index !== undefined && answers[String(q.id)]?.selected_index !== "")).length,
    [questions, answers]
  );

  function setAnswer(questionId, patch) {
    setAnswers((prev) => ({ ...prev, [String(questionId)]: { ...(prev[String(questionId)] || {}), ...patch } }));
  }

  async function submit() {
    if (answeredCount < questions.length) {
      const ok = window.confirm(`${questions.length - answeredCount} question(s) are unanswered. Submit anyway?`);
      if (!ok) return;
    }
    setSubmitting(true);
    try {
      const responses = questions.map((q) => {
        const entry = answers[String(q.id)] || {};
        return {
          question_id: q.id,
          selected_index: q.format === "open" ? null : (entry.selected_index === "" || entry.selected_index === undefined ? null : Number(entry.selected_index)),
          answer_text: q.format === "open" ? entry.answer_text || "" : undefined,
        };
      });
      const data = await apiFetch(`/api/psychometric/${id}/submit`, { method: "POST", body: { responses } });
      removeDraft(`psychometric-answers-${id}`);
      setAssessment((prev) => ({ ...prev, ...(data.assessment || {}), result: data.result, status: "completed" }));
      toast("Assessment analysed. Profile and role recommendations ready.", "success", 4000);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast(err.message || "Could not submit the assessment.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="card space-y-4 p-6">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 w-full" />)}</div>;
  }
  if (error || !assessment) {
    return (
      <div className="card p-6">
        <p className="text-sm text-neutral-200">{error || "Assessment not found."}</p>
        <Link to="/app/psychometric" className="btn btn-secondary mt-4"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to psychometrics</Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/psychometric" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to psychometrics
          </Link>
          <span className="eyebrow">Psychometric Intelligence &amp; Dynamic Questionnaire</span>
          <h1 className="page-title">{assessment.title || `${assessment.role_title} Assessment`}</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {assessment.candidate_name || "Candidate"} · {assessment.role_title} · {formatDate(assessment.created_at, true)}
          </p>
        </div>
        {completed && result.scores?.overall != null ? (
          <div className="text-right">
            <strong className="block font-display text-5xl leading-none text-white">{Number(result.scores.overall).toFixed(1)}%</strong>
            <span className="text-[11px] uppercase tracking-wider text-neutral-500">Overall profile score</span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-neutral-300">{answeredCount}/{questions.length} answered</span>
            <RefillButton onReset={resetAnswers} title="Clear the saved answers and start this questionnaire from scratch" />
          </div>
        )}
      </div>

      {completed ? (
        <>
          <section className="card p-5 sm:p-6">
            <span className="eyebrow">Comprehensive personality profile</span>
            <h2 className="mb-3 text-lg font-bold text-white">Executive summary</h2>
            <p className="text-sm leading-relaxed text-neutral-200">{result.executive_summary || "—"}</p>
            {result.personality_summary ? <p className="mt-3 text-sm leading-relaxed text-neutral-300">{result.personality_summary}</p> : null}
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="card p-5 sm:p-6">
              <span className="eyebrow">Soft-skill and thinking scores</span>
              <h2 className="mb-4 text-lg font-bold text-white">Competency profile</h2>
              <div className="space-y-3.5">
                {Object.keys(PSYCH_SCORE_LABELS).filter((key) => key !== "overall").map((key) => (
                  <ScoreBar key={key} label={PSYCH_SCORE_LABELS[key]} value={result.scores?.[key]} />
                ))}
              </div>
            </section>

            <section className="card p-5 sm:p-6">
              <span className="eyebrow">Behavioural heuristics &amp; red flags</span>
              <h2 className="mb-4 text-lg font-bold text-white">Personality profile</h2>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Leadership style</dt><dd className="mt-1 text-sm text-neutral-100">{result.leadership_style || "—"}</dd></div>
                <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Communication style</dt><dd className="mt-1 text-sm text-neutral-100">{result.communication_style || "—"}</dd></div>
                <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Risk index</dt><dd className="mt-1"><StatusBadge value={result.risk_index || "Balanced"} type="recommendation" /></dd></div>
                <div><dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Target role alignment</dt><dd className="mt-1 text-sm text-neutral-100">{result.target_role_alignment || "—"}</dd></div>
              </dl>
              <div className="mt-4 grid gap-4 section-line sm:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">Behavioral red flags</h3>
                  {result.behavioral_red_flags?.length ? <ul className="space-y-1 text-sm text-neutral-200">{result.behavioral_red_flags.map((item, i) => <li key={i}>• {item}</li>)}</ul> : <p className="text-xs text-neutral-500">None detected.</p>}
                </div>
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">Strengths</h3>
                  {result.strengths?.length ? <ul className="space-y-1 text-sm text-neutral-200">{result.strengths.map((item, i) => <li key={i}>• {item}</li>)}</ul> : <p className="text-xs text-neutral-500">None recorded.</p>}
                </div>
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">Development areas</h3>
                  {result.development_areas?.length ? <ul className="space-y-1 text-sm text-neutral-300">{result.development_areas.map((item, i) => <li key={i}>• {item}</li>)}</ul> : <p className="text-xs text-neutral-500">None recorded.</p>}
                </div>
              </div>
              <p className="mt-4 text-[11px] text-neutral-500">AI-inferred work-style indicators, not a clinical or diagnostic assessment.</p>
            </section>
          </div>

          <section className="card p-5 sm:p-6">
            <span className="eyebrow">Target role alignment</span>
            <h2 className="mb-1 text-lg font-bold text-white">Roles that suit this candidate</h2>
            <p className="mb-4 text-sm text-neutral-400">
              Recommended role: <strong className="text-blue-200">{result.recommended_role || "—"}</strong>
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              {(result.best_fit_roles || []).map((role, index) => (
                <div key={index} className={`rounded-2xl border p-4 ${index === 0 ? "border-blue-500/45 bg-blue-600/10" : "border-white/10 bg-white/[0.025]"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-white">{role.role}</strong>
                    <span className="font-display text-2xl text-white">{Number(role.fit_pct || 0).toFixed(0)}%</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-neutral-400">{role.reason}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <span className="eyebrow">Recorded answers</span>
            <h2 className="mb-4 text-lg font-bold text-white">Questionnaire review</h2>
            <ol className="space-y-3">
              {questions.map((q, index) => {
                const entry = answers[String(q.id)] || {};
                return (
                  <li key={q.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">{PSYCH_TYPE_LABELS[q.type] || q.type} · Q{index + 1}</span>
                    <p className="mt-1 text-sm font-semibold text-neutral-100">{q.question}</p>
                    <p className="mt-1.5 text-sm text-blue-200">{entry.answer_text || <span className="text-neutral-500">No answer</span>}</p>
                  </li>
                );
              })}
            </ol>
          </section>

          <div>
            <Link to="/app/psychometric" className="btn btn-primary"><BrainCircuit className="h-4 w-4" aria-hidden="true" /> New assessment</Link>
          </div>
        </>
      ) : (
        <section className="card p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="eyebrow">Questionnaire</span>
              <h2 className="text-lg font-bold text-white">{questions.length} tailored questions</h2>
              <p className="mt-1 text-sm text-neutral-400">The candidate answers each question. Choose the closest option, or type the answer for open questions.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="h-2 w-40 overflow-hidden rounded-full bg-white/[0.06]">
                <div className="h-full rounded-full bg-blue-500" style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }} />
              </div>
              <RefillButton onReset={resetAnswers} title="Clear the saved answers and start this questionnaire from scratch" />
            </div>
          </div>

          <ol className="space-y-4">
            {questions.map((q, index) => {
              const entry = answers[String(q.id)] || {};
              return (
                <li key={q.id} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300">{PSYCH_TYPE_LABELS[q.type] || q.type} · Question {index + 1}</span>
                  <p className="mt-1.5 text-base font-semibold leading-snug text-white">{q.question}</p>
                  {q.format === "open" ? (
                    <textarea
                      rows={4}
                      className="input mt-3 min-h-[100px]"
                      value={entry.answer_text || ""}
                      onChange={(event) => setAnswer(q.id, { answer_text: event.target.value, selected_index: "open" })}
                      placeholder="Type the candidate's answer…"
                      maxLength={2000}
                      aria-label={`Answer to question ${index + 1}`}
                    />
                  ) : (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {(q.options || []).map((option, oi) => {
                        const selected = String(entry.selected_index) === String(oi);
                        return (
                          <label key={oi} className={`check-card ${selected ? "border-blue-500/60 bg-blue-600/10" : ""}`}>
                            <input
                              type="radio"
                              name={`psy-${q.id}`}
                              checked={selected}
                              onChange={() => setAnswer(q.id, { selected_index: oi })}
                            />
                            <span className="text-sm leading-snug text-neutral-200">{option.text}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
            <button type="button" className="btn btn-primary" onClick={submit} disabled={submitting || answeredCount === 0}>
              {submitting ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Analysing answers with AI…</> : <><Send className="h-4 w-4" aria-hidden="true" /> Submit &amp; generate profile</>}
            </button>
            <span className="text-xs text-neutral-500">Answered {answeredCount} of {questions.length}. The AI produces scores, personality profile, red flags and best-fit roles.</span>
          </div>
        </section>
      )}
    </div>
  );
}
