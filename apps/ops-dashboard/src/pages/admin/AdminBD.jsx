import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Eye, Handshake, RefreshCw, Search, Trash2 } from "lucide-react";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { formatDate } from "../../utils/constants";

function Detail({ label, children, wide = false }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[10px] font-bold uppercase tracking-[0.13em] text-slate-500">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">{children}</dd>
    </div>
  );
}

export default function AdminBD() {
  const { toast } = useToast();
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: fetchError } = await supabase.from("pending_clients").select("*").order("created_at", { ascending: false });
      if (fetchError) throw fetchError;
      setPending(data || []);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the business development pipeline."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return pending;
    return pending.filter((client) =>
      [client.company_name, client.location, client.email, client.contact_number, client.requirement, client.feedback_report]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }, [pending, search]);

  async function handleConfirm() {
    if (!confirm) return;
    setSaving(true);
    try {
      if (confirm.type === "promote") {
        const { error: rpcError } = await supabase.rpc("promote_pending_client", { p_pending_id: confirm.client.id });
        if (rpcError) throw rpcError;
        toast(`${confirm.client.company_name} promoted to Active Clients.`, "success");
      } else {
        const { error: deleteError } = await supabase.from("pending_clients").delete().eq("id", confirm.client.id);
        if (deleteError) throw deleteError;
        toast(`${confirm.client.company_name} removed from the BD pipeline.`, "success");
      }
      setConfirm(null);
      await load();
    } catch (err) {
      toast(getErrorMessage(err, "Could not update the pending client."), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Business development</span>
          <h1 className="page-title">BD pipeline</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Oversee pending clients. Promote a signed client atomically into Active Clients, or remove stale leads.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      {error ? (
        <div className="mb-5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
          {error}
        </div>
      ) : null}

      <div className="card overflow-hidden">
        <div className="border-b border-white/10 p-4 sm:p-5">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <label htmlFor="bd-search" className="sr-only">Search pending clients</label>
            <input id="bd-search" type="search" className="input pl-10" placeholder="Search company, location, requirement, feedback…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px]">
            <thead className="border-b border-white/10 bg-white/[0.02]">
              <tr>
                <th className="th">Company</th>
                <th className="th">Location / contact</th>
                <th className="th">Requirement</th>
                <th className="th">Vacant</th>
                <th className="th">Feedback report</th>
                <th className="th">Status</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading
                ? Array.from({ length: 5 }).map((_, index) => (
                    <tr key={index}>
                      {Array.from({ length: 7 }).map((__, cell) => (
                        <td key={cell} className="td"><div className="skeleton h-4 w-24" /></td>
                      ))}
                    </tr>
                  ))
                : filtered.map((client) => (
                    <tr key={client.id} className="transition hover:bg-white/[0.025]">
                      <td className="td">
                        <strong className="block text-white">{client.company_name}</strong>
                        <span className="mt-0.5 block text-xs text-slate-400">Added {formatDate(client.created_at)}</span>
                      </td>
                      <td className="td">
                        {client.location || "—"}
                        <span className="mt-0.5 block text-xs text-slate-400">{client.contact_number || "No phone"}</span>
                        <span className="block text-xs text-slate-400">{client.email || "No email"}</span>
                      </td>
                      <td className="td">
                        <p className="line-clamp-2 max-w-[240px] text-sm text-slate-300">{client.requirement || "—"}</p>
                      </td>
                      <td className="td"><strong className="text-white">{client.vacant_positions}</strong></td>
                      <td className="td">
                        <p className="line-clamp-2 max-w-[220px] text-xs leading-relaxed text-slate-400">{client.feedback_report || "No feedback yet"}</p>
                      </td>
                      <td className="td"><StatusBadge value={client.status || "Pending"} type="client" /></td>
                      <td className="td">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(client)}>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                          </button>
                          <button type="button" className="btn btn-success btn-sm" onClick={() => setConfirm({ type: "promote", client })}>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> Promote
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm text-rose-200 hover:bg-rose-500/10 hover:text-rose-100" onClick={() => setConfirm({ type: "delete", client })} aria-label={`Delete ${client.company_name}`}>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>

        {!loading && !error && filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <Handshake className="h-8 w-8 text-violet-300" aria-hidden="true" />
            <h3 className="text-base font-bold text-white">{pending.length ? "No pending clients match that search" : "The BD pipeline is empty"}</h3>
            <p className="max-w-md text-sm text-slate-400">
              {pending.length ? "Try a different search term." : "Pending clients added from Team Workspace › Add Data will appear here."}
            </p>
          </div>
        ) : null}
      </div>

      {selected ? (
        <Modal
          open
          onClose={() => setSelected(null)}
          size="lg"
          title={selected.company_name}
          subtitle="Pending client details"
          footer={<button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>Close</button>}
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge value={selected.status || "Pending"} type="client" />
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                {selected.vacant_positions} vacant {selected.vacant_positions === 1 ? "position" : "positions"}
              </span>
              <span className="text-xs text-slate-500">Added {formatDate(selected.created_at)}</span>
            </div>
            <dl className="grid gap-x-6 gap-y-4 rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:grid-cols-2 sm:p-5">
              <Detail label="Company">{selected.company_name}</Detail>
              <Detail label="Location">{selected.location || "—"}</Detail>
              <Detail label="Contact number">{selected.contact_number || "—"}</Detail>
              <Detail label="Email">{selected.email || "—"}</Detail>
              <Detail label="Requirement" wide>{selected.requirement || "—"}</Detail>
              <Detail label="Feedback report" wide>{selected.feedback_report || "No feedback report yet."}</Detail>
              <Detail label="Last updated">{formatDate(selected.updated_at, true)}</Detail>
            </dl>
          </div>
        </Modal>
      ) : null}

      {confirm ? (
        <Modal
          open
          onClose={saving ? () => {} : () => setConfirm(null)}
          size="sm"
          title={confirm.type === "promote" ? `Promote ${confirm.client.company_name}?` : `Delete ${confirm.client.company_name}?`}
          subtitle={confirm.type === "promote" ? "This moves the record into Active Clients." : "This removes the pending client from the BD pipeline."}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirm(null)} disabled={saving}>
                Cancel
              </button>
              <button type="button" className={`btn ${confirm.type === "promote" ? "btn-success" : "btn-danger"}`} onClick={handleConfirm} disabled={saving}>
                {saving ? "Working…" : confirm.type === "promote" ? "Promote to Active" : "Delete pending client"}
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-300">
            {confirm.type === "promote"
              ? "The promote_pending_client function copies every field into active_clients with status Active, deletes the pending row and returns the new active client in one transaction."
              : "This action cannot be undone. Candidates are not linked to pending clients, so no candidate records are changed."}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
