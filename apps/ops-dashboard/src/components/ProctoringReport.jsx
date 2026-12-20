import { AlertTriangle, CheckCircle2, Eye, ScanFace, ShieldAlert } from "lucide-react";

const RISK_TONE = {
  Low: "border-blue-500/40 bg-blue-600/10 text-blue-100",
  Moderate: "border-white/20 bg-white/[0.05] text-neutral-100",
  Elevated: "border-white/30 bg-white/[0.08] text-white",
  High: "border-white/40 bg-white/[0.12] text-white",
  "Not assessed": "border-white/15 bg-white/[0.03] text-neutral-300",
};

function Metric({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
      <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500">{label}</span>
      <strong className="mt-1 block font-display text-2xl leading-none text-white">{value}</strong>
      {hint ? <span className="mt-1 block text-[11px] text-neutral-500">{hint}</span> : null}
    </div>
  );
}

export default function ProctoringReport({ proctoring }) {
  if (!proctoring || typeof proctoring !== "object" || !Object.keys(proctoring).length) return null;
  const summary = proctoring.summary && typeof proctoring.summary === "object" ? proctoring.summary : null;
  const metrics = summary?.metrics || {};
  const flags = summary?.flags || [];
  const positives = summary?.positives || [];
  const risk = summary?.risk_level || "Not assessed";
  const frames = Number(metrics.frames_analysed || proctoring.frames || 0);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ScanFace className="h-4 w-4 text-blue-300" aria-hidden="true" />
          <h3 className="text-base font-bold text-white">Computer vision proctoring</h3>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${RISK_TONE[risk] || RISK_TONE["Not assessed"]}`}>
          {risk === "Low" ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
          Risk: {risk}
        </span>
      </div>

      {summary?.conclusion ? <p className="mb-4 text-sm leading-relaxed text-neutral-200">{summary.conclusion}</p> : null}

      {frames > 0 || metrics.camera_active ? (
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Metric label="Face in frame" value={`${Number(metrics.face_visibility_pct || 0).toFixed(0)}%`} hint="of monitored time" />
          <Metric label="Eye contact" value={`${Number(metrics.eye_contact_pct || 0).toFixed(0)}%`} hint="camera gaze estimate" />
          <Metric label="Looking away" value={`${Number(metrics.looking_away_pct || 0).toFixed(0)}%`} hint="head turned from screen" />
          <Metric label="Second face" value={metrics.multiple_face_incidents ?? 0} hint="incidents detected" />
          <Metric label="Gaze off-screen" value={`${Number(metrics.eyes_off_screen_pct || 0).toFixed(0)}%`} hint="eyes not on camera" />
          <Metric label="Lips while AI speaks" value={metrics.lip_movement_while_interviewer_speaking ?? 0} hint="possible prompting" />
          <Metric label="Smiling" value={`${Number(metrics.smiling_pct || 0).toFixed(0)}%`} hint="of analysed frames" />
          <Metric label="Confused / tense" value={`${Number(metrics.confused_or_tense_pct || 0).toFixed(0)}%`} hint="of analysed frames" />
        </div>
      ) : (
        <p className="mb-4 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-3 text-sm text-neutral-400">
          No usable camera frames were analysed for this interview.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">Behaviour flags</h4>
          {flags.length ? (
            <ul className="space-y-1.5 text-sm text-neutral-200">
              {flags.map((item, index) => (
                <li key={index} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none text-blue-300" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-neutral-500">No behaviour flags were raised.</p>
          )}
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Positive signals
          </h4>
          {positives.length ? (
            <ul className="space-y-1.5 text-sm text-neutral-300">
              {positives.map((item, index) => (
                <li key={index}>• {item}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-neutral-500">None recorded.</p>
          )}
        </div>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-neutral-500">
        Facial expressions, eye movement, lip movement and face presence were estimated in the candidate's browser during the video call.
        These are indicative signals, not proof. Confirm them with the transcript and a human interview.
        {metrics.vision_available === false ? " Facial analysis was unavailable in the candidate's browser for part or all of this interview." : ""}
        {metrics.camera_active === false ? " The camera was not active." : ""}
      </p>
    </section>
  );
}
