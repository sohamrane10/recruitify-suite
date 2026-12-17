import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Eye, RefreshCw, Search, UsersRound } from "lucide-react";
import CandidateModal from "../../components/CandidateModal";
import StatusBadge from "../../components/StatusBadge";
import { useToast } from "../../components/Toast";
import { getErrorMessage, supabase } from "../../lib/supabase";
import { formatDate, STAGES } from "../../utils/constants";

const CSV_COLUMNS = [
  ["ID", "id"],
  ["Full Name", "full_name"],
  ["Applied Designation", "applied_designation"],
  ["Age", "age"],
  ["Total Experience", "total_experience"],
  ["Relevant Experience", "relevant_experience"],
  ["Current Organization", "current_organization"],
  ["Reason for Leaving", "reason_for_leaving"],
  ["Previous Employment", "previous_employment"],
  ["Qualifications", "qualifications"],
  ["Reporting To", "reporting_to"],
  ["Direct Reportees", "direct_reportees"],
  ["Current Salary CTC", "current_salary_ctc"],
  ["Expected Salary CTC", "expected_salary_ctc"],
  ["Notice Period", "notice_period"],
  ["Relocation Allowed", "relocation_allowed"],
  ["Assigned Client", "assigned_client_name"],
  ["Stage", "stage"],
  ["Internal Comments", "internal_comments"],
  ["Client Feedback", "client_feedback"],
  ["Created At", "created_at"],
  ["Updated At", "updated_at"],
];

function csvCell(value) {
  if (value === null || value === undefined) return '""';
  return `"${String(value).replace(/"/g, '""')}"`;
}

export default function AdminCandidates() {
  const { toast } = useToast();
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: fetchError } = await supabase.from("candidates").select("*").order("created_at", { ascending: false });
      if (fetchError) throw fetchError;
      setCandidates(data || []);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load candidates."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return candidates.filter((candidate) => {
      if (stageFilter !== "All" && candidate.stage !== stageFilter) return false;
      if (!query) return true;
      return [
        candidate.full_name,
        candidate.applied_designation,
        candidate.current_organization,
        candidate.assigned_client_name,
        candidate.email,
        candidate.stage,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [candidates, search, stageFilter]);

  function exportCsv() {
    if (!filtered.length) {
      toast("There are no candidates in the current view to export.", "info");
      return;
    }
    const header = CSV_COLUMNS.map(([label]) => csvCell(label)).join(",");
    const lines = filtered.map((candidate) => CSV_COLUMNS.map(([, key]) => csvCell(candidate[key])).join(","));
    const csv = `\uFEFF${[header, ...lines].join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `recruitify-candidates-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast(`Exported ${filtered.length} candidate${filtered.length === 1 ? "" : "s"} to CSV.`, "success");
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Global directory</span>
          <h1 className="page-title">Candidates</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">Search every candidate, filter by stage and export the current view to CSV.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={exportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
          </button>
        </div>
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
            <label htmlFor="candidate-search" className="sr-only">Search candidates</label>
            <input id="candidate-search" type="search" className="input pl-10" placeholder="Search name, role, company, client…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="candidate-stage-filter" className="text-xs font-semibold text-slate-400">Stage</label>
            <select id="candidate-stage-filter" className="input w-auto min-w-[180px]" value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}>
              <option value="All">All stages</option>
              {STAGES.map((stage) => (
                <option key={stage} value={stage}>{stage}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px]">
            <thead className="border-b border-white/10 bg-white/[0.02]">
              <tr>
                <th className="th">Candidate</th>
                <th className="th">Experience</th>
                <th className="th">Current organization</th>
                <th className="th">Assigned client</th>
                <th className="th">Stage</th>
                <th className="th">Updated</th>
                <th className="th text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading
                ? Array.from({ length: 6 }).map((_, index) => (
                    <tr key={index}>
                      <td className="td"><div className="skeleton h-4 w-40" /><div className="skeleton mt-2 h-3 w-28" /></td>
                      <td className="td"><div className="skeleton h-4 w-20" /></td>
                      <td className="td"><div className="skeleton h-4 w-32" /></td>
                      <td className="td"><div className="skeleton h-4 w-32" /></td>
                      <td className="td"><div className="skeleton h-6 w-28 rounded-full" /></td>
                      <td className="td"><div className="skeleton h-4 w-24" /></td>
                      <td className="td"><div className="skeleton ml-auto h-8 w-16" /></td>
                    </tr>
                  ))
                : filtered.map((candidate) => (
                    <tr key={candidate.id} className="transition hover:bg-white/[0.025]">
                      <td className="td">
                        <strong className="block text-white">{candidate.full_name}</strong>
                        <span className="mt-0.5 block text-xs text-slate-400">{candidate.applied_designation || "No designation"}</span>
                      </td>
                      <td className="td whitespace-nowrap">
                        {candidate.total_experience != null ? `${candidate.total_experience} yrs total` : "—"}
                        <span className="mt-0.5 block text-xs text-slate-400">
                          {candidate.relevant_experience != null ? `${candidate.relevant_experience} yrs relevant` : "Relevant not set"}
                        </span>
                      </td>
                      <td className="td">{candidate.current_organization || "—"}</td>
                      <td className="td">{candidate.assigned_client_name || <span className="text-slate-500">Not assigned</span>}</td>
                      <td className="td"><StatusBadge value={candidate.stage} type="stage" /></td>
                      <td className="td whitespace-nowrap text-xs text-slate-400">{formatDate(candidate.updated_at || candidate.created_at)}</td>
                      <td className="td text-right">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(candidate)}>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                        </button>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>

        {!loading && !error && filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <UsersRound className="h-8 w-8 text-violet-300" aria-hidden="true" />
            <h3 className="text-base font-bold text-white">{candidates.length ? "No candidates match these filters" : "No candidates yet"}</h3>
            <p className="max-w-md text-sm text-slate-400">
              {candidates.length ? "Try a different search or set the stage filter back to All." : "Candidates added from the Team Workspace will appear here."}
            </p>
            {candidates.length ? (
              <button type="button" className="btn btn-secondary btn-sm mt-1" onClick={() => { setSearch(""); setStageFilter("All"); }}>
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}

        {!loading ? (
          <div className="border-t border-white/10 px-4 py-3 text-xs text-slate-500 sm:px-5">
            Showing <strong className="text-slate-300">{filtered.length}</strong> of <strong className="text-slate-300">{candidates.length}</strong> candidates
          </div>
        ) : null}
      </div>

      {selected ? <CandidateModal candidate={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}
