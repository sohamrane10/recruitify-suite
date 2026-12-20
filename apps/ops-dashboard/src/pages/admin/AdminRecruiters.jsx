import { useCallback, useEffect, useState } from "react";
import { KeyRound, RefreshCw, ShieldCheck, UserPlus, UserRoundCog, UsersRound } from "lucide-react";
import Modal from "../../components/Modal";
import RefillButton from "../../components/RefillButton";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { useFormDraft } from "../../hooks/useFormDraft";
import { createTempAuthClient, getErrorMessage, supabase } from "../../lib/supabase";
import { formatDate, ROLE_LABELS } from "../../utils/constants";
import { validateStaff } from "../../utils/validators";

const EMPTY_STAFF_DRAFT = { role: "recruiter", full_name: "", email: "" };

export default function AdminRecruiters() {
  const { toast } = useToast();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm, resetForm] = useFormDraft("admin-staff-form", EMPTY_STAFF_DRAFT);
  const [password, setPassword] = useState("");
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [managersRes, recruitersRes] = await Promise.all([
        supabase.from("authorized_managers").select("id,auth_user_id,email,full_name,active,created_at").order("created_at", { ascending: false }),
        supabase.from("authorized_recruiters").select("id,auth_user_id,email,full_name,active,created_at").order("created_at", { ascending: false }),
      ]);
      const firstError = managersRes.error || recruitersRes.error;
      if (firstError) throw firstError;
      const combined = [
        ...(managersRes.data || []).map((row) => ({ ...row, role: "manager" })),
        ...(recruitersRes.data || []).map((row) => ({ ...row, role: "recruiter" })),
      ].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      setStaff(combined);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load staff accounts."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  function openCreate() {
    setFormErrors({});
    setCreateOpen(true);
  }

  function resetStaffForm() {
    resetForm();
    setPassword("");
    setFormErrors({});
  }

  async function handleCreate(event) {
    event.preventDefault();
    setFormErrors({});
    const check = validateStaff({ ...form, password });
    if (!check.valid) {
      setFormErrors(check.errors);
      return;
    }
    const email = form.email.trim().toLowerCase();
    const fullName = form.full_name.trim();
    if (staff.some((member) => (member.email || "").toLowerCase() === email)) {
      setFormErrors({ email: "This email already has an authorized staff row." });
      return;
    }

    setSubmitting(true);
    try {
      const authClient = createTempAuthClient();
      const { data: signUpData, error: signUpError } = await authClient.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (signUpError) throw new Error(getErrorMessage(signUpError, "Could not create the Auth user."));
      const authUser = signUpData?.user;
      if (!authUser?.id) throw new Error("Supabase Auth did not return a user for the new account.");
      if (Array.isArray(authUser.identities) && authUser.identities.length === 0) {
        throw new Error("A Supabase Auth account already exists for this email. Use another email, or restore its staff authorization row.");
      }

      const table = form.role === "manager" ? "authorized_managers" : "authorized_recruiters";
      const { error: insertError } = await supabase.from(table).insert({
        auth_user_id: authUser.id,
        email,
        full_name: fullName,
        active: true,
      });
      if (insertError) {
        throw new Error(`${insertError.message} The Auth user may have been created; check Supabase Auth before retrying.`);
      }

      toast(
        signUpData?.session
          ? `${fullName} was authorized as a ${ROLE_LABELS[form.role]} and can sign in now.`
          : `${fullName} was authorized as a ${ROLE_LABELS[form.role]}. If email confirmation is enabled, they must confirm before signing in.`,
        "success",
        6500
      );
      setCreateOpen(false);
      resetStaffForm();
      await load(true);
    } catch (err) {
      setFormErrors({ form: getErrorMessage(err, "Could not create the staff member.") });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle() {
    if (!toggleTarget) return;
    setToggling(true);
    const table = toggleTarget.role === "manager" ? "authorized_managers" : "authorized_recruiters";
    const nextActive = !toggleTarget.active;
    try {
      const { error: updateError } = await supabase.from(table).update({ active: nextActive }).eq("id", toggleTarget.id);
      if (updateError) throw updateError;
      toast(`${toggleTarget.full_name || toggleTarget.email} ${nextActive ? "reactivated" : "deactivated"}.`, "success");
      setToggleTarget(null);
      await load(true);
    } catch (err) {
      toast(getErrorMessage(err, "Could not change staff access."), "error");
    } finally {
      setToggling(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Staff access</span>
          <h1 className="page-title">Recruiters &amp; managers</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Create manager and recruiter accounts, then activate or deactivate access. Roles are enforced by Supabase Auth and the staff authorization tables.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <RefillButton onReset={resetStaffForm} title="Clear the saved staff form and start from scratch" />
          <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <UserPlus className="h-4 w-4" aria-hidden="true" /> Add staff
          </button>
        </div>
      </div>

      {error ? (
        <div className="mb-5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
          {error}
        </div>
      ) : null}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="border-b border-white/10 bg-white/[0.02]">
              <tr>
                <th className="th">Staff member</th>
                <th className="th">Role</th>
                <th className="th">Status</th>
                <th className="th">Added</th>
                <th className="th text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading
                ? Array.from({ length: 4 }).map((_, index) => (
                    <tr key={index}>
                      <td className="td"><div className="skeleton h-4 w-48" /><div className="skeleton mt-2 h-3 w-36" /></td>
                      <td className="td"><div className="skeleton h-6 w-24 rounded-full" /></td>
                      <td className="td"><div className="skeleton h-6 w-20 rounded-full" /></td>
                      <td className="td"><div className="skeleton h-4 w-24" /></td>
                      <td className="td"><div className="skeleton ml-auto h-8 w-24" /></td>
                    </tr>
                  ))
                : staff.map((member) => (
                    <tr key={`${member.role}-${member.id}`} className="transition hover:bg-white/[0.025]">
                      <td className="td">
                        <strong className="block text-white">{member.full_name || "Unnamed staff member"}</strong>
                        <span className="mt-0.5 block text-xs text-slate-400">{member.email}</span>
                      </td>
                      <td className="td"><StatusBadge value={member.role} type="role" /></td>
                      <td className="td">
                        <StatusBadge value={member.active ? "Active" : "Inactive"} type="client" />
                      </td>
                      <td className="td whitespace-nowrap text-xs text-slate-400">{formatDate(member.created_at)}</td>
                      <td className="td text-right">
                        <button
                          type="button"
                          className={`btn btn-sm ${member.active ? "btn-secondary" : "btn-success"}`}
                          onClick={() => setToggleTarget(member)}
                        >
                          {member.active ? "Deactivate" : "Reactivate"}
                        </button>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {!loading && !error && staff.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <UsersRound className="h-8 w-8 text-violet-300" aria-hidden="true" />
            <h3 className="text-base font-bold text-white">No managers or recruiters yet</h3>
            <p className="max-w-md text-sm text-slate-400">Add your first staff member. Masters are managed directly in Supabase Auth and the authorized_masters table.</p>
            <button type="button" className="btn btn-primary mt-2" onClick={openCreate}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Add staff
            </button>
          </div>
        ) : null}
      </div>

      {createOpen ? (
        <Modal
          open
          onClose={submitting ? () => {} : () => setCreateOpen(false)}
          title="Add a staff member"
          subtitle="Create the Supabase Auth user and authorize their role."
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" form="create-staff-form" className="btn btn-primary" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                    Creating account…
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" aria-hidden="true" /> Create staff account
                  </>
                )}
              </button>
            </>
          }
        >
          <form id="create-staff-form" onSubmit={handleCreate} className="space-y-4" noValidate>
            <div className="flex justify-end">
              <RefillButton onReset={resetStaffForm} title="Clear the saved staff details and start from scratch" />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="check-card">
                <input type="radio" name="staff-role" value="recruiter" checked={form.role === "recruiter"} onChange={() => setForm((prev) => ({ ...prev, role: "recruiter" }))} />
                <span>
                  <span className="flex items-center gap-2 text-sm font-semibold text-white"><UserRoundCog className="h-4 w-4 text-emerald-300" aria-hidden="true" /> Recruiter</span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-400">Add candidates, source to clients, view clients.</span>
                </span>
              </label>
              <label className="check-card">
                <input type="radio" name="staff-role" value="manager" checked={form.role === "manager"} onChange={() => setForm((prev) => ({ ...prev, role: "manager" }))} />
                <span>
                  <span className="flex items-center gap-2 text-sm font-semibold text-white"><ShieldCheck className="h-4 w-4 text-sky-300" aria-hidden="true" /> Manager</span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-400">Approve shortlists, manage clients and candidate stages.</span>
                </span>
              </label>
            </div>
            {formErrors.role ? <span className="field-error">{formErrors.role}</span> : null}

            <div>
              <label htmlFor="staff-name" className="label">Full name</label>
              <input id="staff-name" type="text" className="input" value={form.full_name} onChange={(event) => setForm((prev) => ({ ...prev, full_name: event.target.value }))} placeholder="e.g. Priya Sharma" disabled={submitting} />
              {formErrors.full_name ? <span className="field-error">{formErrors.full_name}</span> : null}
            </div>
            <div>
              <label htmlFor="staff-email" className="label">Work email</label>
              <input id="staff-email" type="email" className="input" value={form.email} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} placeholder="name@company.com" autoComplete="off" disabled={submitting} />
              {formErrors.email ? <span className="field-error">{formErrors.email}</span> : null}
            </div>
            <div>
              <label htmlFor="staff-password" className="label">Temporary password</label>
              <input id="staff-password" type="text" className="input font-mono text-xs" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters, with a letter and a number" autoComplete="new-password" disabled={submitting} />
              {formErrors.password ? <span className="field-error">{formErrors.password}</span> : null}
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                The password goes only to Supabase Auth. It is never stored in the application database. Share it with the staff member through a secure channel and ask them to change it after first sign-in.
              </p>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-sky-400/25 bg-sky-500/[0.07] px-3.5 py-3 text-xs leading-relaxed text-sky-100">
              <KeyRound className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              <span>If email confirmation is enabled in Supabase Auth, the user must confirm their email before the first sign-in. The master session stays signed in.</span>
            </div>

            {formErrors.form ? (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-3 text-sm leading-relaxed text-rose-100" role="alert">
                {formErrors.form}
              </div>
            ) : null}
          </form>
        </Modal>
      ) : null}

      {toggleTarget ? (
        <Modal
          open
          onClose={toggling ? () => {} : () => setToggleTarget(null)}
          size="sm"
          title={`${toggleTarget.active ? "Deactivate" : "Reactivate"} ${toggleTarget.full_name || toggleTarget.email}?`}
          subtitle={toggleTarget.active ? "They will lose workspace access immediately." : "They will regain access with their existing role."}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setToggleTarget(null)} disabled={toggling}>
                Cancel
              </button>
              <button type="button" className={`btn ${toggleTarget.active ? "btn-danger" : "btn-success"}`} onClick={handleToggle} disabled={toggling}>
                {toggling ? "Updating…" : toggleTarget.active ? "Deactivate access" : "Reactivate access"}
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-300">
            {toggleTarget.active
              ? "The active flag is cleared, so every role check and RLS policy stops granting access to this account."
              : "The active flag is set again, so this account can use the workspace with its existing role."}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
