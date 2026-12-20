import { useState } from "react";
import { AlertTriangle, Building2, ShieldAlert, UserPlus } from "lucide-react";
import CvAutoFillDropzone from "../../components/CvAutoFillDropzone";
import RefillButton from "../../components/RefillButton";
import TextFileUpload from "../../components/TextFileUpload";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../context/AuthContext";
import { useFormDraft } from "../../hooks/useFormDraft";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { canApprove } from "../../utils/constants";
import { validateCandidate, validateClient } from "../../utils/validators";

const EMPTY_CANDIDATE = {
  full_name: "",
  applied_designation: "",
  age: "",
  total_experience: "",
  relevant_experience: "",
  current_organization: "",
  reason_for_leaving: "",
  previous_employment: "",
  qualifications: "",
  reporting_to: "",
  direct_reportees: "0",
  current_salary_ctc: "",
  expected_salary_ctc: "",
  notice_period: "",
  relocation_allowed: false,
};

const EMPTY_CLIENT = {
  company_name: "",
  location: "",
  contact_number: "",
  email: "",
  vacant_positions: "1",
  status: "Active",
  requirement: "",
};

function trimOrNull(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function numberOrNull(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function FieldError({ message }) {
  return message ? <span className="field-error">{message}</span> : null;
}

function CandidateField({ id, label, error, children, className = "" }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      {children}
      <FieldError message={error} />
    </div>
  );
}

export default function AddDataTab({ onDataChanged }) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const canManageClients = canApprove(role);

  const [candidate, setCandidate, resetCandidateDraft] = useFormDraft("team-candidate-form", EMPTY_CANDIDATE);
  const [candidateErrors, setCandidateErrors] = useState({});
  const [candidateSaving, setCandidateSaving] = useState(false);
  const [autofilled, setAutofilled] = useState(false);
  const [autofillLog, setAutofillLog] = useState(null);

  const [client, setClient, resetClientDraft] = useFormDraft("team-client-form", EMPTY_CLIENT);
  const [clientErrors, setClientErrors] = useState({});
  const [clientSaving, setClientSaving] = useState(false);

  function resetCandidateForm() {
    resetCandidateDraft();
    setCandidateErrors({});
    setAutofilled(false);
    setAutofillLog(null);
  }

  function resetClientForm() {
    resetClientDraft();
    setClientErrors({});
  }

  function updateCandidate(event) {
    const { name, type, checked, value } = event.target;
    setCandidate((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    setCandidateErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  function updateClient(event) {
    const { name, value } = event.target;
    setClient((prev) => ({ ...prev, [name]: value }));
    setClientErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  function handleExtracted(data) {
    const adapted = {
      full_name: data.full_name || "",
      applied_designation: data.applied_designation || "",
      age: data.age ?? "",
      total_experience: data.total_experience ?? "",
      relevant_experience: data.relevant_experience ?? "",
      current_organization: data.current_organization || "",
      reason_for_leaving: data.reason_for_leaving || "",
      previous_employment: data.previous_employment || "",
      qualifications: data.qualifications || "",
      reporting_to: data.reporting_to || "",
      direct_reportees: data.direct_reportees ?? "0",
      current_salary_ctc: data.current_salary_ctc || "",
      expected_salary_ctc: data.expected_salary_ctc || "",
      notice_period: data.notice_period || "",
      relocation_allowed: data.relocation_allowed === true,
    };
    setCandidate(adapted);
    setCandidateErrors({});
    setAutofilled(true);
    setAutofillLog(data.extraction_log || null);
    toast("Resume extracted. Review every auto-filled field before submitting.", "success", 6000);
  }

  async function handleCandidateSubmit(event) {
    event.preventDefault();
    setCandidateErrors({});
    const check = validateCandidate(candidate);
    if (!check.valid) {
      setCandidateErrors(check.errors);
      toast("Please fix the highlighted candidate fields.", "error");
      return;
    }

    setCandidateSaving(true);
    try {
      const payload = {
        full_name: candidate.full_name.trim(),
        applied_designation: trimOrNull(candidate.applied_designation),
        age: Number(candidate.age),
        total_experience: numberOrNull(candidate.total_experience),
        relevant_experience: numberOrNull(candidate.relevant_experience),
        current_organization: trimOrNull(candidate.current_organization),
        reason_for_leaving: trimOrNull(candidate.reason_for_leaving),
        previous_employment: trimOrNull(candidate.previous_employment),
        qualifications: trimOrNull(candidate.qualifications),
        reporting_to: trimOrNull(candidate.reporting_to),
        direct_reportees: stringOrZero(candidate.direct_reportees),
        current_salary_ctc: trimOrNull(candidate.current_salary_ctc),
        expected_salary_ctc: trimOrNull(candidate.expected_salary_ctc),
        notice_period: trimOrNull(candidate.notice_period),
        relocation_allowed: Boolean(candidate.relocation_allowed),
        assigned_client_id: null,
        assigned_client_name: null,
        stage: "Yet to be Contacted",
        internal_comments: null,
        client_feedback: null,
        resume_raw_meta: autofillLog ? { source: "ai_cv_autofill", extraction_log: autofillLog } : {},
        created_by: user.id,
      };

      const { data: created, error: insertError } = await supabase
        .from("candidates")
        .insert(payload)
        .select("id,full_name,stage")
        .single();
      if (insertError) throw insertError;

      const { error: historyError } = await supabase.from("candidate_stage_history").insert({
        candidate_id: created.id,
        from_stage: null,
        to_stage: "Yet to be Contacted",
        decision: "Created",
        comment: autofilled ? "Candidate added from Team Workspace after CV auto-fill." : "Candidate added from Team Workspace.",
        actor_email: user?.email || "",
        actor_role: role || "",
      });

      if (historyError) {
        toast(`${created.full_name} was added, but the creation history entry could not be logged.`, "info", 6000);
      } else {
        toast(`${created.full_name} added to the pipeline at Yet to be Contacted.`, "success");
      }

      resetCandidateForm();
      onDataChanged?.();
    } catch (err) {
      toast(getErrorMessage(err, "Could not add the candidate."), "error");
    } finally {
      setCandidateSaving(false);
    }
  }

  async function handleClientSubmit(event) {
    event.preventDefault();
    if (!canManageClients) {
      toast("Only managers and masters can add clients.", "error");
      return;
    }
    setClientErrors({});
    const check = validateClient(client);
    if (!check.valid) {
      setClientErrors(check.errors);
      toast("Please fix the highlighted client fields.", "error");
      return;
    }

    setClientSaving(true);
    try {
      const isActive = client.status === "Active";
      const payload = {
        company_name: client.company_name.trim(),
        location: trimOrNull(client.location),
        contact_number: trimOrNull(client.contact_number),
        email: trimOrNull(client.email),
        requirement: trimOrNull(client.requirement),
        vacant_positions: Number(client.vacant_positions),
        status: isActive ? "Active" : "Pending",
      };

      if (isActive) {
        const { error: insertError } = await supabase.from("active_clients").insert(payload).select("id").single();
        if (insertError) throw insertError;
        toast(`${payload.company_name} added to Active Clients.`, "success");
      } else {
        const { error: insertError } = await supabase
          .from("pending_clients")
          .insert({ ...payload, feedback_report: "" })
          .select("id")
          .single();
        if (insertError) throw insertError;
        toast(`${payload.company_name} added to the Pending BD pipeline.`, "success");
      }

      resetClientForm();
      onDataChanged?.();
    } catch (err) {
      toast(getErrorMessage(err, "Could not add the client."), "error");
    } finally {
      setClientSaving(false);
    }
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      {/* ------------------------------------------------------------------ */}
      {/* Add Candidate                                                       */}
      {/* ------------------------------------------------------------------ */}
      <section className="card p-5 sm:p-6" aria-labelledby="add-candidate-heading">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Recruiter intake</span>
            <h2 id="add-candidate-heading" className="text-xl font-bold text-white">Add candidate</h2>
            <p className="mt-1 text-sm text-slate-400">Drop a resume to auto-fill, then check every field before saving.</p>
          </div>
          <div className="flex flex-none flex-col items-end gap-2">
            <RefillButton onReset={resetCandidateForm} title="Clear the saved candidate form and start from scratch" />
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-200">
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
        </div>

        <CvAutoFillDropzone
          onExtracted={handleExtracted}
          onError={(message) => toast(message, "error", 6500)}
          disabled={candidateSaving}
        />

        {autofilled ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-100" role="status">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            <span><strong>Review all auto-filled fields before submitting.</strong> Missing values stay blank; nothing is guessed.</span>
          </div>
        ) : null}

        <form onSubmit={handleCandidateSubmit} className="mt-5 space-y-5" noValidate>
          <div>
            <h3 className="mb-3 text-sm font-bold text-white">Personal details</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <CandidateField id="cand-full-name" label="Full name *" error={candidateErrors.full_name} className="sm:col-span-2">
                <input id="cand-full-name" name="full_name" type="text" className="input" value={candidate.full_name} onChange={updateCandidate} placeholder="Candidate's full name" maxLength={200} aria-invalid={Boolean(candidateErrors.full_name)} />
              </CandidateField>
              <CandidateField id="cand-designation" label="Applied designation" error={candidateErrors.applied_designation}>
                <input id="cand-designation" name="applied_designation" type="text" className="input" value={candidate.applied_designation} onChange={updateCandidate} placeholder="e.g. Senior Backend Engineer" maxLength={200} />
              </CandidateField>
              <CandidateField id="cand-age" label="Age *" error={candidateErrors.age}>
                <input id="cand-age" name="age" type="number" min="18" max="90" step="1" className="input" value={candidate.age} onChange={updateCandidate} placeholder="18–90" aria-invalid={Boolean(candidateErrors.age)} />
              </CandidateField>
            </div>
          </div>

          <div className="section-line">
            <h3 className="mb-3 text-sm font-bold text-white">Experience</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <CandidateField id="cand-total-exp" label="Total experience (years)" error={candidateErrors.total_experience}>
                <input id="cand-total-exp" name="total_experience" type="number" min="0" max="70" step="0.1" className="input" value={candidate.total_experience} onChange={updateCandidate} placeholder="e.g. 5.5" aria-invalid={Boolean(candidateErrors.total_experience)} />
              </CandidateField>
              <CandidateField id="cand-relevant-exp" label="Relevant experience (years)" error={candidateErrors.relevant_experience}>
                <input id="cand-relevant-exp" name="relevant_experience" type="number" min="0" max="70" step="0.1" className="input" value={candidate.relevant_experience} onChange={updateCandidate} placeholder="e.g. 4.0" aria-invalid={Boolean(candidateErrors.relevant_experience)} />
              </CandidateField>
              <CandidateField id="cand-current-org" label="Current organization" error={candidateErrors.current_organization} className="sm:col-span-2">
                <input id="cand-current-org" name="current_organization" type="text" className="input" value={candidate.current_organization} onChange={updateCandidate} placeholder="Where they work now" maxLength={300} />
              </CandidateField>
            </div>
          </div>

          <div className="section-line">
            <h3 className="mb-3 text-sm font-bold text-white">Organization &amp; tenure</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <CandidateField id="cand-reason" label="Reason for leaving">
                <textarea id="cand-reason" name="reason_for_leaving" rows={2} className="input min-h-[74px]" value={candidate.reason_for_leaving} onChange={updateCandidate} placeholder="Why are they open to a move?" maxLength={1200} />
              </CandidateField>
              <CandidateField id="cand-prev" label="Previous employment">
                <textarea id="cand-prev" name="previous_employment" rows={2} className="input min-h-[74px]" value={candidate.previous_employment} onChange={updateCandidate} placeholder="Immediate last company" maxLength={1200} />
              </CandidateField>
              <CandidateField id="cand-qualifications" label="Qualifications" error={candidateErrors.qualifications}>
                <input id="cand-qualifications" name="qualifications" type="text" className="input" value={candidate.qualifications} onChange={updateCandidate} placeholder="Graduation / Masters, field" maxLength={1200} />
              </CandidateField>
              <CandidateField id="cand-reporting-to" label="Reporting to">
                <input id="cand-reporting-to" name="reporting_to" type="text" className="input" value={candidate.reporting_to} onChange={updateCandidate} placeholder="Current manager's title" maxLength={200} />
              </CandidateField>
              <CandidateField id="cand-reportees" label="Direct reportees" error={candidateErrors.direct_reportees}>
                <input id="cand-reportees" name="direct_reportees" type="number" min="0" step="1" className="input" value={candidate.direct_reportees} onChange={updateCandidate} placeholder="0" aria-invalid={Boolean(candidateErrors.direct_reportees)} />
              </CandidateField>
            </div>
          </div>

          <div className="section-line">
            <h3 className="mb-3 text-sm font-bold text-white">Salary &amp; logistics</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <CandidateField id="cand-current-salary" label="Current salary (annual CTC)">
                <input id="cand-current-salary" name="current_salary_ctc" type="text" className="input" value={candidate.current_salary_ctc} onChange={updateCandidate} placeholder="e.g. INR 28 LPA" maxLength={200} />
              </CandidateField>
              <CandidateField id="cand-expected-salary" label="Expected salary (annual CTC)">
                <input id="cand-expected-salary" name="expected_salary_ctc" type="text" className="input" value={candidate.expected_salary_ctc} onChange={updateCandidate} placeholder="e.g. INR 36 LPA" maxLength={200} />
              </CandidateField>
              <CandidateField id="cand-notice" label="Notice period">
                <input id="cand-notice" name="notice_period" type="text" className="input" value={candidate.notice_period} onChange={updateCandidate} placeholder="e.g. 60 days / 2 months" maxLength={200} />
              </CandidateField>
              <div className="flex items-end">
                <label className="check-card w-full">
                  <input type="checkbox" name="relocation_allowed" checked={candidate.relocation_allowed} onChange={updateCandidate} />
                  <span>
                    <strong className="block text-sm text-white">Open to relocation</strong>
                    <span className="mt-0.5 block text-xs text-slate-400">Tick only when the candidate allows it.</span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="section-line flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={candidateSaving}>
              {candidateSaving ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                  Adding candidate…
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" aria-hidden="true" /> Add candidate
                </>
              )}
            </button>
            <span className="text-xs text-slate-500">Saves with stage <strong className="text-slate-300">Yet to be Contacted</strong>.</span>
          </div>
        </form>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Add Client                                                          */}
      {/* ------------------------------------------------------------------ */}
      <section className="card p-5 sm:p-6" aria-labelledby="add-client-heading">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Business development</span>
            <h2 id="add-client-heading" className="text-xl font-bold text-white">Add client</h2>
            <p className="mt-1 text-sm text-slate-400">Active clients can receive sourced candidates. Pending clients wait in the BD pipeline.</p>
          </div>
          <div className="flex flex-none flex-col items-end gap-2">
            <RefillButton onReset={resetClientForm} title="Clear the saved client form and start from scratch" />
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-200">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
        </div>

        {!canManageClients ? (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-3 text-sm leading-relaxed text-amber-100" role="note">
            <ShieldAlert className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            <span>
              Your recruiter role can read active clients for Sourcing, but only managers and masters can add or change clients. The client form is read-only for you.
            </span>
          </div>
        ) : null}

        <form onSubmit={handleClientSubmit} className="space-y-5" noValidate>
          <fieldset disabled={!canManageClients || clientSaving} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <CandidateField id="client-company" label="Company name *" error={clientErrors.company_name} className="sm:col-span-2">
                <input id="client-company" name="company_name" type="text" className="input" value={client.company_name} onChange={updateClient} placeholder="Client company name" maxLength={200} aria-invalid={Boolean(clientErrors.company_name)} />
              </CandidateField>
              <CandidateField id="client-location" label="Location">
                <input id="client-location" name="location" type="text" className="input" value={client.location} onChange={updateClient} placeholder="City, Country" maxLength={200} />
              </CandidateField>
              <CandidateField id="client-contact" label="Contact number">
                <input id="client-contact" name="contact_number" type="tel" className="input" value={client.contact_number} onChange={updateClient} placeholder="+91 80 5550 0101" maxLength={80} />
              </CandidateField>
              <CandidateField id="client-email" label="Email" error={clientErrors.email}>
                <input id="client-email" name="email" type="email" className="input" value={client.email} onChange={updateClient} placeholder="talent@client.com" maxLength={320} aria-invalid={Boolean(clientErrors.email)} />
              </CandidateField>
              <CandidateField id="client-vacancies" label="Vacant positions *" error={clientErrors.vacant_positions}>
                <input id="client-vacancies" name="vacant_positions" type="number" min="1" step="1" className="input" value={client.vacant_positions} onChange={updateClient} aria-invalid={Boolean(clientErrors.vacant_positions)} />
              </CandidateField>
            </div>

            <fieldset>
              <legend className="label">Status *</legend>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="check-card">
                  <input type="radio" name="status" value="Active" checked={client.status === "Active"} onChange={updateClient} />
                  <span>
                    <strong className="block text-sm text-white">Active</strong>
                    <span className="mt-0.5 block text-xs text-slate-400">Goes straight to Active Clients. Available for Sourcing now.</span>
                  </span>
                </label>
                <label className="check-card">
                  <input type="radio" name="status" value="Pending" checked={client.status === "Pending"} onChange={updateClient} />
                  <span>
                    <strong className="block text-sm text-white">Pending</strong>
                    <span className="mt-0.5 block text-xs text-slate-400">Goes to the BD pipeline. Track feedback and promote later.</span>
                  </span>
                </label>
              </div>
              <FieldError message={clientErrors.status} />
            </fieldset>

            <CandidateField id="client-requirement" label="Requirement description" error={clientErrors.requirement}>
              <textarea id="client-requirement" name="requirement" rows={6} className="input min-h-[140px]" value={client.requirement} onChange={updateClient} placeholder="Roles, must-have skills, experience level, location preference, timeline…" maxLength={4000} />
            </CandidateField>
            <TextFileUpload
              label="Upload JD / requirement file (optional)"
              help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills the requirement box above."
              maxChars={4000}
              onText={(text) => setClient((prev) => ({ ...prev, requirement: text }))}
              disabled={!canManageClients || clientSaving}
            />

            <div className="section-line flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary" disabled={!canManageClients || clientSaving}>
                {clientSaving ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                    Adding client…
                  </>
                ) : (
                  <>
                    <Building2 className="h-4 w-4" aria-hidden="true" /> Add client
                  </>
                )}
              </button>
              <span className="text-xs text-slate-500">
                Saves to <strong className="text-slate-300">{client.status === "Active" ? "active_clients" : "pending_clients"}</strong>.
              </span>
            </div>
          </fieldset>
        </form>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
          <h3 className="text-sm font-bold text-white">How client records move</h3>
          <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-400">
            <li className="flex gap-2.5"><span className="text-violet-300">1.</span><span><strong className="text-slate-200">Pending</strong> clients collect a feedback report in the Status Tracker. The report auto-saves when you leave the field.</span></li>
            <li className="flex gap-2.5"><span className="text-violet-300">2.</span><span><strong className="text-slate-200">Promote to Active</strong> calls one atomic database function that copies the full record, deletes the pending row and returns the new active client.</span></li>
            <li className="flex gap-2.5"><span className="text-violet-300">3.</span><span>Every <strong className="text-slate-200">Offer Stage</strong> move reserves one vacant position on the assigned client. When vacancies reach 0, further offers are refused.</span></li>
          </ol>
        </div>
      </section>
    </div>
  );
}

function stringOrZero(value) {
  const text = String(value ?? "").trim();
  if (text === "") return 0;
  const number = Number(text);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}
