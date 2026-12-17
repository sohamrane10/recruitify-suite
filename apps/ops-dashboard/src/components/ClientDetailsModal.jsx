import { useEffect, useState } from "react";
import { BriefcaseBusiness, Building2, Mail, MapPin, Phone, Save, UsersRound } from "lucide-react";
import Modal from "./Modal";
import StatusBadge from "./StatusBadge";
import { useToast } from "./Toast";
import { getErrorMessage, supabase } from "../lib/supabase";
import { CLIENT_STATUS_OPTIONS, formatDate } from "../utils/constants";
import { validateVacancies } from "../utils/validators";

function InfoRow({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-violet-300">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-slate-500">{label}</p>
        <div className="mt-0.5 break-words text-sm leading-relaxed text-slate-200">{children}</div>
      </div>
    </div>
  );
}

export default function ClientDetailsModal({ client, onClose, editable = false, onUpdated }) {
  const { toast } = useToast();
  const [vacancies, setVacancies] = useState("1");
  const [status, setStatus] = useState("Active");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!client) return;
    setVacancies(String(client.vacant_positions ?? 1));
    setStatus(client.status || "Active");
    setError("");
  }, [client]);

  if (!client) return null;

  const statusOptions = Array.from(new Set([...CLIENT_STATUS_OPTIONS, status].filter(Boolean)));

  async function handleSave() {
    setError("");
    const vacancyError = validateVacancies(vacancies);
    if (vacancyError) {
      setError(vacancyError);
      return;
    }
    setSaving(true);
    try {
      const { data, error: updateError } = await supabase
        .from("active_clients")
        .update({ vacant_positions: Number(vacancies), status })
        .eq("id", client.id)
        .select()
        .single();
      if (updateError) throw updateError;
      onUpdated?.(data);
      toast(`${data.company_name} updated.`, "success");
      onClose?.();
    } catch (err) {
      const message = getErrorMessage(err, "Could not update the client.");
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
      size="lg"
      title={client.company_name}
      subtitle="Active client details and vacancy allocation"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Close
          </button>
          {editable ? (
            <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" /> Save changes
                </>
              )}
            </button>
          ) : null}
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge value={status} type="client" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-slate-200">
            <UsersRound className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            {vacancies} vacant {Number(vacancies) === 1 ? "position" : "positions"}
          </span>
          <span className="text-xs text-slate-500">Added {formatDate(client.created_at)}</span>
        </div>

        <div className="grid gap-4 rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:grid-cols-2 sm:p-5">
          <InfoRow icon={Building2} label="Company">{client.company_name}</InfoRow>
          <InfoRow icon={MapPin} label="Location">{client.location || "—"}</InfoRow>
          <InfoRow icon={Phone} label="Contact number">{client.contact_number || "—"}</InfoRow>
          <InfoRow icon={Mail} label="Email">
            {client.email ? (
              <a href={`mailto:${client.email}`} className="text-violet-300 underline decoration-violet-400/40 underline-offset-2 hover:text-white">
                {client.email}
              </a>
            ) : (
              "—"
            )}
          </InfoRow>
          <div className="sm:col-span-2">
            <InfoRow icon={BriefcaseBusiness} label="Requirement">
              <span className="whitespace-pre-wrap">{client.requirement || "No requirement description was added."}</span>
            </InfoRow>
          </div>
        </div>

        {editable ? (
          <div className="rounded-2xl border border-violet-400/25 bg-violet-500/[0.06] p-4 sm:p-5">
            <span className="eyebrow">Vacancy allocation</span>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="client-vacancies" className="label">Vacant positions</label>
                <input
                  id="client-vacancies"
                  type="number"
                  min="0"
                  step="1"
                  className="input"
                  value={vacancies}
                  onChange={(event) => setVacancies(event.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">Set to 0 to pause offers for this client.</p>
              </div>
              <div>
                <label htmlFor="client-status" className="label">Status</label>
                <select id="client-status" className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
                  {statusOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">Inactive clients stay listed but are hidden from Sourcing.</p>
              </div>
            </div>
            {error ? (
              <p className="mt-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}

        <p className="text-xs text-slate-500">Last updated {formatDate(client.updated_at, true)}</p>
      </div>
    </Modal>
  );
}
