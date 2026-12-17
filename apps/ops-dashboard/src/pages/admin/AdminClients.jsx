import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Eye, RefreshCw, Search, Trash2 } from "lucide-react";
import ClientDetailsModal from "../../components/ClientDetailsModal";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { formatDate } from "../../utils/constants";

export default function AdminClients() {
  const { toast } = useToast();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selected, setSelected] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: fetchError } = await supabase.from("active_clients").select("*").order("created_at", { ascending: false });
      if (fetchError) throw fetchError;
      setClients(data || []);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the active clients directory."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return clients.filter((client) => {
      if (statusFilter !== "All" && client.status !== statusFilter) return false;
      if (!query) return true;
      return [client.company_name, client.location, client.email, client.contact_number, client.requirement]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [clients, search, statusFilter]);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error: deleteError } = await supabase.from("active_clients").delete().eq("id", deleteTarget.id);
      if (deleteError) throw deleteError;
      setClients((items) => items.filter((item) => item.id !== deleteTarget.id));
      toast(`${deleteTarget.company_name} deleted.`, "success");
      setDeleteTarget(null);
    } catch (err) {
      toast(getErrorMessage(err, "Could not delete the client."), "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Client directory</span>
          <h1 className="page-title">Active clients</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Review client requirements and adjust vacancy allocation. Vacancies update when a candidate moves to Offer Stage.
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
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 p-4 sm:p-5">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <label htmlFor="client-search" className="sr-only">Search active clients</label>
            <input id="client-search" type="search" className="input pl-10" placeholder="Search company, location, contact…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor="client-status-filter" className="text-xs font-semibold text-slate-400">Status</label>
            <select id="client-status-filter" className="input w-auto min-w-[140px]" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="All">All statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px]">
            <thead className="border-b border-white/10 bg-white/[0.02]">
              <tr>
                <th className="th">Company</th>
                <th className="th">Location</th>
                <th className="th">Contacts</th>
                <th className="th">Requirement</th>
                <th className="th">Vacant positions</th>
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
                : filtered.map((client) => {
                    const vacant = Number(client.vacant_positions || 0);
                    return (
                      <tr key={client.id} className="transition hover:bg-white/[0.025]">
                        <td className="td">
                          <strong className="block text-white">{client.company_name}</strong>
                          <span className="mt-0.5 block text-xs text-slate-400">Added {formatDate(client.created_at)}</span>
                        </td>
                        <td className="td">{client.location || "—"}</td>
                        <td className="td">
                          <span className="block text-sm">{client.contact_number || "—"}</span>
                          <span className="mt-0.5 block text-xs text-slate-400">{client.email || "No email"}</span>
                        </td>
                        <td className="td"><p className="line-clamp-2 max-w-[240px] text-sm text-slate-300">{client.requirement || "—"}</p></td>
                        <td className="td">
                          <span className={`inline-flex min-w-9 items-center justify-center rounded-lg border px-2.5 py-1 text-sm font-bold ${vacant === 0 ? "border-rose-400/35 bg-rose-500/10 text-rose-200" : "border-violet-400/30 bg-violet-500/10 text-violet-100"}`}>
                            {vacant}
                          </span>
                        </td>
                        <td className="td"><StatusBadge value={client.status} type="client" /></td>
                        <td className="td">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(client)}>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View details
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm text-rose-200 hover:bg-rose-500/10 hover:text-rose-100" onClick={() => setDeleteTarget(client)} aria-label={`Delete ${client.company_name}`}>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>

        {!loading && !error && filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <Building2 className="h-8 w-8 text-violet-300" aria-hidden="true" />
            <h3 className="text-base font-bold text-white">{clients.length ? "No clients match these filters" : "No active clients yet"}</h3>
            <p className="max-w-md text-sm text-slate-400">
              {clients.length ? "Try a different search or status filter." : "Add an Active client from Team Workspace › Add Data, or promote a pending client from Business Development."}
            </p>
            {clients.length ? (
              <button type="button" className="btn btn-secondary btn-sm mt-1" onClick={() => { setSearch(""); setStatusFilter("All"); }}>
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {selected ? (
        <ClientDetailsModal
          client={selected}
          editable
          onClose={() => setSelected(null)}
          onUpdated={(updated) => setClients((items) => items.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)))}
        />
      ) : null}

      {deleteTarget ? (
        <Modal
          open
          onClose={deleting ? () => {} : () => setDeleteTarget(null)}
          size="sm"
          title={`Delete ${deleteTarget.company_name}?`}
          subtitle="This cannot be undone."
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete client"}
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-300">
            Candidates assigned to this client keep their history, but their assigned client link is cleared by the database foreign key. Any offer reservations already made are not reversed.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
