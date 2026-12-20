import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BrainCircuit, Eye, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import TextFileUpload from "../../components/TextFileUpload";
import { useToast } from "../../components/Toast";
import { useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { formatDate } from "../../utils/constants";

export default function Psychometric() {
  const { toast } = useToast();
  const [jobs, setJobs] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm, resetForm] = useFormDraft("psychometric-form", { candidate_id: "", candidate_name: "", candidate_notes: "", job_id: "", role_title: "", jd_text: "" });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsData, psychData, candidatesRes] = await Promise.all([
        apiFetch("/api/jobs"),
        apiFetch("/api/psychometric"),
        supabase.from("candidates").select("id,full_name,applied_designation,stage").order("full_name"),
      ]);
      setJobs(jobsData.jobs || []);
      setAssessments(psychData.assessments || []);
      setCandidates(candidatesRes.data || []);
    } catch (err) {
      toast(err.message || "Could not load psychometric data.", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function generate(event) {
    event.preventDefault();
    setError("");
    if (!form.candidate_id && !form.role_title.trim() && !form.jd_text.trim()) {
      setError("Select a candidate, or enter a role title / job description.");
      return;
    }
    setGenerating(true);
    try {
      const data = await apiFetch("/api/psychometric", {
        method: "POST",
        body: {
          candidate_id: form.candidate_id || undefined,
          candidate_name: form.candidate_name.trim() || undefined,
          cv_summary: form.candidate_notes.trim() || undefined,
          job_id: form.job_id || undefined,
          role_title: form.role_title.trim() || undefined,
          jd_text: form.job_id ? undefined : form.jd_text.trim() || undefined,
        },
      });
      toast("Tailored psychometric questionnaire ready.", "success", 3000);
      resetForm();
      window.location.assign(`/app/psychometric/${data.assessment.id}`);
    } catch (err) {
      setError(err.message || "Could not generate the questionnaire.");
      setGenerating(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Psychometric Intelligence</span>
          <h1 className="page-title">Tailored psychometric tests</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Dynamic questionnaires that measure cultural fit, cognitive thinking, critical thinking, communication, leadership and soft skills — then recommend the roles that suit the candidate best.
          </p>
        </div>
        <RefillButton onReset={resetForm} title="Clear the saved psychometric form and start from scratch" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BrainCircuit className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">New assessment</h2>
            </div>
            <RefillButton onReset={resetForm} />
          </div>
          <form onSubmit={generate} className="space-y-4">
            <div>
              <label htmlFor="psy-candidate" className="label">Candidate from pipeline</label>
              <select id="psy-candidate" className="input" value={form.candidate_id} onChange={(event) => setForm((prev) => ({ ...prev, candidate_id: event.target.value }))}>
                <option value="">No candidate selected — type details below</option>
                {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.full_name} · {candidate.stage}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="psy-name" className="label">Candidate name {form.candidate_id ? "(from selected candidate)" : "(optional)"}</label>
              <input
                id="psy-name"
                className="input"
                value={form.candidate_name}
                onChange={(event) => setForm((prev) => ({ ...prev, candidate_name: event.target.value }))}
                placeholder="e.g. Priya Sharma"
                maxLength={200}
                disabled={Boolean(form.candidate_id)}
              />
            </div>
            <div className="space-y-2.5">
              <label htmlFor="psy-notes" className="label">Candidate background / notes (optional)</label>
              <textarea
                id="psy-notes"
                rows={3}
                className="input min-h-[94px]"
                value={form.candidate_notes}
                onChange={(event) => setForm((prev) => ({ ...prev, candidate_notes: event.target.value }))}
                placeholder="Add textual details about the candidate, or upload a CV file below…"
                maxLength={3000}
              />
              <TextFileUpload
                label="Upload candidate CV file (optional)"
                help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills the candidate background box."
                maxChars={3000}
                onText={(text) => setForm((prev) => ({ ...prev, candidate_notes: text }))}
                disabled={generating}
              />
            </div>
            <div>
              <label htmlFor="psy-job" className="label">Job (optional)</label>
              <select id="psy-job" className="input" value={form.job_id} onChange={(event) => setForm((prev) => ({ ...prev, job_id: event.target.value }))}>
                <option value="">No saved job</option>
                {jobs.map((job) => <option key={job.id} value={job.id}>{job.role_title} · {job.company_name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="psy-role" className="label">Role title (used when no job is selected)</label>
              <input id="psy-role" className="input" value={form.role_title} onChange={(event) => setForm((prev) => ({ ...prev, role_title: event.target.value }))} placeholder="e.g. Product Manager, Data Analyst" maxLength={200} />
            </div>
            {!form.job_id ? (
              <div className="space-y-2.5">
                <label htmlFor="psy-jd" className="label">Job description or role context (optional)</label>
                <textarea id="psy-jd" rows={4} className="input min-h-[100px]" value={form.jd_text} onChange={(event) => setForm((prev) => ({ ...prev, jd_text: event.target.value }))} placeholder="Paste the JD to tailor the questions more closely, or upload a JD file below…" maxLength={18000} />
                <TextFileUpload
                  label="Upload job description file (optional)"
                  help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills the box above."
                  maxChars={18000}
                  onText={(text) => setForm((prev) => ({ ...prev, jd_text: text }))}
                  disabled={generating}
                />
              </div>
            ) : null}
            {error ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{error}</div> : null}
            <button type="submit" className="btn btn-primary" disabled={generating}>
              {generating ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Building a tailored 12-question test…</> : <><Sparkles className="h-4 w-4" aria-hidden="true" /> Generate questionnaire</>}
            </button>
            <p className="text-xs leading-relaxed text-neutral-500">
              Questions mix situational judgement, cognitive reasoning, critical thinking, culture fit, leadership and communication. This is an AI-inferred work-style profile, not a clinical assessment.
            </p>
          </form>
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5">
            <div>
              <span className="eyebrow">Assessment history</span>
              <h2 className="text-lg font-bold text-white">Psychometric reports</h2>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh</button>
          </div>
          {loading ? (
            <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 w-full" />)}</div>
          ) : assessments.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <BrainCircuit className="h-8 w-8 text-blue-300" aria-hidden="true" />
              <h3 className="text-base font-bold text-white">No assessments yet</h3>
              <p className="text-sm text-neutral-400">Generate a questionnaire on the left and share the screen with the candidate to collect answers.</p>
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {assessments.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-white">{item.candidate_name || item.role_title}</strong>
                      {item.status === "completed" && item.result?.scores?.overall != null
                        ? <StatusBadge value={`${Number(item.result.scores.overall).toFixed(0)}% overall`} type="plain" />
                        : <StatusBadge value="In progress" type="plain" />}
                    </div>
                    <span className="mt-1 block truncate text-xs text-neutral-400">{item.role_title} · {formatDate(item.created_at)}</span>
                    {item.result?.recommended_role ? <span className="mt-1 block text-xs text-blue-200">Best fit: {item.result.recommended_role}</span> : null}
                  </div>
                  <Link to={`/app/psychometric/${item.id}`} className="btn btn-secondary btn-sm">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" /> {item.status === "completed" ? "View report" : "Open test"}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
