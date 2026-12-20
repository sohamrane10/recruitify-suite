import { useCallback, useEffect, useState } from "react";
import { BriefcaseBusiness, Eye, LoaderCircle, Plus, Sparkles } from "lucide-react";
import Modal from "../../components/Modal";
import RefillButton from "../../components/RefillButton";
import TextFileUpload from "../../components/TextFileUpload";
import { useToast } from "../../components/Toast";
import { useFormDraft } from "../../hooks/useFormDraft";
import { apiFetch } from "../../lib/api";
import { formatDate } from "../../utils/constants";

const EMPTY = {
  role_title: "",
  company_name: "",
  location: "",
  seniority: "",
  salary_range: "",
  reporting_line: "",
  tech_stack: "",
  key_deliverables: "",
  company_summary: "",
};

function JobModal({ job, onClose }) {
  const [tab, setTab] = useState("jd");
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={job.role_title}
      subtitle={`${job.company_name || "Company"}${job.location ? ` · ${job.location}` : ""}`}
      footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}
    >
      <div className="mb-4 flex gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-1.5">
        {[
          ["jd", "Job Description"],
          ["outreach", "Outreach Email"],
          ["linkedin", "LinkedIn Post"],
        ].map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`btn btn-sm ${tab === key ? "btn-primary" : "btn-ghost"}`}>{label}</button>
        ))}
      </div>
      {tab === "jd" ? (
        <div className="jd-content space-y-2.5 text-sm leading-relaxed text-neutral-200 [&_h1]:font-display [&_h1]:text-3xl [&_h1]:text-white [&_h2]:mt-5 [&_h2]:font-display [&_h2]:text-xl [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc [&_p]:text-neutral-300 [&_strong]:text-white" dangerouslySetInnerHTML={{ __html: job.jd_html || "" }} />
      ) : (
        <pre className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-relaxed text-neutral-200">{tab === "outreach" ? job.outreach_email : job.linkedin_post || "Not generated."}</pre>
      )}
    </Modal>
  );
}

export default function Jobs() {
  const { toast } = useToast();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm, resetForm] = useFormDraft("jobs-form", EMPTY);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/api/jobs");
      setJobs(data.jobs || []);
    } catch (err) {
      toast(err.message || "Could not load jobs.", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  function update(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!form.role_title.trim() || !form.company_name.trim()) {
      setError("Role title and company name are required.");
      return;
    }
    setGenerating(true);
    try {
      const data = await apiFetch("/api/jobs", { method: "POST", body: form });
      toast(data.notice || "Job created.", "success", 5000);
      resetForm();
      setViewing(data.job);
      await load();
    } catch (err) {
      setError(err.message || "Could not generate the job.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Job Architect</span>
          <h1 className="page-title">Create a job in one pass</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Enter the mandate and AI generates a ready-to-publish job description, a candidate outreach email and a LinkedIn post. All jobs feed CV screening and AI interviews.
          </p>
        </div>
        <RefillButton onReset={resetForm} title="Clear the saved job form and start from scratch" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">New mandate</h2>
            </div>
            <RefillButton onReset={resetForm} />
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="job-title" className="label">Role title *</label><input id="job-title" name="role_title" className="input" value={form.role_title} onChange={update} placeholder="e.g. Senior Data Analyst" maxLength={180} /></div>
              <div><label htmlFor="job-company" className="label">Company name *</label><input id="job-company" name="company_name" className="input" value={form.company_name} onChange={update} placeholder="Client or company" maxLength={180} /></div>
              <div><label htmlFor="job-location" className="label">Location</label><input id="job-location" name="location" className="input" value={form.location} onChange={update} placeholder="City / Remote" maxLength={180} /></div>
              <div><label htmlFor="job-seniority" className="label">Seniority</label><input id="job-seniority" name="seniority" className="input" value={form.seniority} onChange={update} placeholder="e.g. Mid-Senior (5+ yrs)" maxLength={100} /></div>
              <div><label htmlFor="job-salary" className="label">Salary range</label><input id="job-salary" name="salary_range" className="input" value={form.salary_range} onChange={update} placeholder="e.g. INR 18–24 LPA" maxLength={180} /></div>
              <div><label htmlFor="job-reporting" className="label">Reporting line</label><input id="job-reporting" name="reporting_line" className="input" value={form.reporting_line} onChange={update} placeholder="e.g. Head of Analytics" maxLength={180} /></div>
            </div>
            <div><label htmlFor="job-stack" className="label">Tech stack / tools (comma separated)</label><input id="job-stack" name="tech_stack" className="input" value={form.tech_stack} onChange={update} placeholder="SQL, Power BI, Tableau, Python" maxLength={500} /></div>
            <div className="space-y-2.5">
              <label htmlFor="job-deliverables" className="label">Key deliverables</label>
              <textarea id="job-deliverables" name="key_deliverables" rows={3} className="input min-h-[90px]" value={form.key_deliverables} onChange={update} placeholder="What the person will own and deliver, or upload an existing JD file below…" maxLength={4000} />
              <TextFileUpload
                label="Upload existing JD / brief file (optional)"
                help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills Key deliverables; edit it after upload."
                maxChars={4000}
                onText={(text) => setForm((prev) => ({ ...prev, key_deliverables: text }))}
                disabled={generating}
              />
            </div>
            <div><label htmlFor="job-summary" className="label">Company summary (optional)</label><textarea id="job-summary" name="company_summary" rows={3} className="input min-h-[90px]" value={form.company_summary} onChange={update} placeholder="Leave blank to try live research if configured" maxLength={4000} /></div>
            {error ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{error}</div> : null}
            <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={generating}>
              {generating ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Generating JD, email and post…</> : <><Sparkles className="h-4 w-4" aria-hidden="true" /> Generate job</>}
            </button>
          </form>
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5">
            <div>
              <span className="eyebrow">Mandates</span>
              <h2 className="text-lg font-bold text-white">Saved jobs</h2>
            </div>
            <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-bold text-neutral-200">{jobs.length}</span>
          </div>
          {loading ? (
            <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 w-full" />)}</div>
          ) : jobs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <BriefcaseBusiness className="h-8 w-8 text-blue-300" aria-hidden="true" />
              <h3 className="text-base font-bold text-white">No jobs yet</h3>
              <p className="text-sm text-neutral-400">Generate your first mandate. It appears here for screening and interviews.</p>
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {jobs.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <strong className="block truncate text-sm text-white">{job.role_title}</strong>
                    <span className="block truncate text-xs text-neutral-400">{job.company_name}{job.location ? ` · ${job.location}` : ""} · {formatDate(job.created_at)}</span>
                    <span className="mt-1 inline-block rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-neutral-300">{job.status}</span>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewing(job)}>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Open
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {viewing ? <JobModal job={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}
