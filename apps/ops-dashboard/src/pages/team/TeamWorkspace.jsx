import { useState } from "react";
import { ListChecks, UserPlus } from "lucide-react";
import AddDataTab from "./AddDataTab";
import StatusTracker from "./StatusTracker";

export default function TeamWorkspace() {
  const [tab, setTab] = useState("add");
  const [refreshTick, setRefreshTick] = useState(0);

  function selectTab(nextTab) {
    setTab(nextTab);
    if (nextTab === "tracker") setRefreshTick((value) => value + 1);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">Team workspace</span>
          <h1 className="page-title">Candidate &amp; client operations</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Add candidates and clients, then move every candidate through the pipeline with clear approvals and comments.
          </p>
        </div>

        <div
          className="inline-flex rounded-2xl border border-white/10 bg-white/[0.03] p-1.5"
          role="tablist"
          aria-label="Team workspace sections"
        >
          <button
            type="button"
            role="tab"
            id="tab-add-data"
            aria-selected={tab === "add"}
            aria-controls="panel-add-data"
            onClick={() => selectTab("add")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
              tab === "add"
                ? "bg-gradient-to-br from-violet-500 to-violet-700 text-white shadow-lg shadow-violet-950/40"
                : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" /> Add Data
          </button>
          <button
            type="button"
            role="tab"
            id="tab-status-tracker"
            aria-selected={tab === "tracker"}
            aria-controls="panel-status-tracker"
            onClick={() => selectTab("tracker")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
              tab === "tracker"
                ? "bg-gradient-to-br from-violet-500 to-violet-700 text-white shadow-lg shadow-violet-950/40"
                : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <ListChecks className="h-4 w-4" aria-hidden="true" /> Status Tracker
          </button>
        </div>
      </div>

      {tab === "add" ? (
        <div id="panel-add-data" role="tabpanel" aria-labelledby="tab-add-data">
          <AddDataTab onDataChanged={() => setRefreshTick((value) => value + 1)} />
        </div>
      ) : (
        <div id="panel-status-tracker" role="tabpanel" aria-labelledby="tab-status-tracker">
          <StatusTracker refreshTick={refreshTick} />
        </div>
      )}
    </div>
  );
}
