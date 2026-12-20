import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, FileText, LoaderCircle, ScanSearch, UploadCloud } from "lucide-react";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import TextFileUpload from "../../components/TextFileUpload";
import { useToast } from "../../components/Toast";
import { useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { formatDate } from "../../utils/constants";

export default function Screening() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [screenings, setScreenings] = useState([]);
  const [draft, setDraft, resetDraft] = useFormDraft("screening-form", { jobId: "", jdText: "", candidateId: "" });
  const { jobId, jdText, candidateId } = draft;
  const setJobId = (value) => setDraft((prev) => ({ ...prev, jobId: value }));
  const setJdText = (value) => setDraft((prev) => ({ ...prev, jdText: value }));
  const setCandidateId = (value) => setDraft((prev) => ({ ...prev, candidateId: value }));
  const [files, setFiles] = useState([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsData, screeningData, candidatesRes] = await Promise.all([
        apiFetch("/api/jobs"),
        apiFetch("/api/screenings"),
        supabase.from("candidates").select("id,full_name,applied_designation,stage").order("full_name"),
      ]);
      setJobs(jobsData.jobs || []);
      setScreenings(screeningData.screenings || []);
      setCandidates(candidatesRes.data || []);
    } catch (err) {
      toast(err.message || "Could not load screening data.", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!jobId && jdText.trim().length < 30) {
      setError("Select a saved job or paste a job description.");
      return;
    }
    if (!files.length) {
      setError("Choose at least one CV file.");
      return;
    }
    const formData = new FormData();
    if (jobId) formData.append("job_id", jobId);
    if (jdText.trim()) formData.append("jd_text", jdText.trim());
    if (candidateId) formData.append("candidate_id", candidateId);
    files.forEach((file) => formData.append("cvs", file, file.name));
    setRunning(true);
    try {
      const data = await apiFetch("/api/screen", { method: "POST", formData });
      toast(`${data.screenings?.length || 0} CV(s) screened. Opening the top result.`, "success");
      if (data.errors?.length) {
        toast(`${data.errors.length} file(s) failed: ${data.errors[0].filename} — ${data.errors[0].error}`, "info", 7000);
      }
      const top = [...(data.screenings || [])].sort((a, b) => Number(b.overall_score || 0) - Number(a.overall_score || 0))[0];
      setFiles([]);
      resetDraft();
      await load();
      if (top?.id) navigate(`/app/screening/${top.id}`);
    } catch (err) {
      setError(err.message || "Screening failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">CV Screening · Decision Engine</span>
          <h1 className="page-title">Screen CVs against a job</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Upload one or many CVs. Each gets a weighted ACCEPTED / REJECTED decision, match reasoning, requirement saturation, skill gap buckets, an Interview Architect script and recruiter notes.
          </p>
        </div>
        <RefillButton onReset={resetDraft} title="Clear the saved screening form and start from scratch" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">New screening</h2>
            </div>
            <RefillButton onReset={resetDraft} />
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label htmlFor="screen-job" className="label">Saved job</label>
              <select id="screen-job" className="input" value={jobId} onChange={(event) => setJobId(event.target.value)}>
                <option value="">Use a pasted job description</option>
                {jobs.map((job) => <option key={job.id} value={job.id}>{job.role_title} · {job.company_name}</option>)}
              </select>
            </div>
            {!jobId ? (
              <div className="space-y-2.5">
                <label htmlFor="screen-jd" className="label">Job description *</label>
                <textarea id="screen-jd" rows={6} className="input min-h-[140px]" value={jdText} onChange={(event) => setJdText(event.target.value)} placeholder="Paste the job description here, or upload a file below…" maxLength={18000} />
                <TextFileUpload
                  label="Upload job description file (optional)"
                  help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills the box above."
                  maxChars={18000}
                  onText={(text) => setJdText(text)}
                  disabled={running}
                />
              </div>
            ) : null}
            <div>
              <label htmlFor="screen-candidate" className="label">Link to pipeline candidate (optional)</label>
              <select id="screen-candidate" className="input" value={candidateId} onChange={(event) => setCandidateId(event.target.value)}>
                <option value="">Do not link · keep screening only</option>
                {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.full_name} · {candidate.stage}</option>)}
              </select>
              <p className="mt-1.5 text-xs text-neutral-500">Linking attaches the result to the candidate and moves them to Screening.</p>
            </div>
            <div>
              <label htmlFor="screen-files" className="label">CV files * (PDF, Word .docx, TXT, JPG, JPEG, PNG or WEBP)</label>
              <input id="screen-files" type="file" multiple accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp" className="input file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white" onChange={(event) => setFiles(Array.from(event.target.files || []))} />
              {files.length ? <p className="mt-1.5 text-xs text-neutral-400">{files.length} file(s) selected: {files.map((file) => file.name).join(", ")}</p> : null}
            </div>
            {error ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{error}</div> : null}
            <button type="submit" className="btn btn-primary" disabled={running}>
              {running ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Screening CVs… this can take up to a minute per CV</> : <><UploadCloud className="h-4 w-4" aria-hidden="true" /> Run screening</>}
            </button>
          </form>
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5">
            <div>
              <span className="eyebrow">Screening history</span>
              <h2 className="text-lg font-bold text-white">Ranked candidates</h2>
            </div>
            <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-bold text-neutral-200">{screenings.length}</span>
          </div>
          {loading ? (
            <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 w-full" />)}</div>
          ) : screenings.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <FileText className="h-8 w-8 text-blue-300" aria-hidden="true" />
              <h3 className="text-base font-bold text-white">No screening results yet</h3>
              <p className="text-sm text-neutral-400">Run your first screening on the left. Results appear here with their full report.</p>
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {screenings.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-white">{row.candidate_name || row.filename}</strong>
                      <StatusBadge value={row.recommendation || "—"} type="recommendation" />
                      <StatusBadge value={row.category || "—"} type="category" />
                    </div>
                    <span className="mt-1 block truncate text-xs text-neutral-400">
                      {row.job_title}{row.company_name ? ` · ${row.company_name}` : ""} · {formatDate(row.created_at)}
                    </span>
                    <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{row.executive_summary}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <strong className="block font-display text-2xl text-white">{Number(row.overall_score || 0).toFixed(0)}%</strong>
                      <span className="text-[10px] uppercase tracking-wider text-neutral-500">Match score</span>
                    </div>
                    <Link to={`/app/screening/${row.id}`} className="btn btn-secondary btn-sm">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Report
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
