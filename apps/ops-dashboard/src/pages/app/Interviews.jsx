import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock3,
  Eye,
  LoaderCircle,
  Mic,
  PhoneOff,
  Play,
  RefreshCw,
  Square,
  Video,
} from "lucide-react";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import TextFileUpload from "../../components/TextFileUpload";
import { useToast } from "../../components/Toast";
import { apiFetch } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { INTERVIEW_WEIGHT_LABELS, formatDate } from "../../utils/constants";

const INTERVIEW_SECONDS = 7 * 60;

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const options = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
  return options.find((type) => MediaRecorder.isTypeSupported?.(type)) || "";
}

function extFor(mime) {
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

function mmss(total) {
  const safe = Math.max(0, Math.floor(total));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function ScoreBar({ label, value }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-neutral-300">{label}</span>
        <span className="font-semibold text-white">{Number(value || 0).toFixed(1)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function InterviewReport({ result }) {
  if (!result || !Object.keys(result).length) return null;
  const dims = result.dimension_scores || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Weighted interview score</span>
          <strong className="block font-display text-4xl leading-none text-white">{Number(result.weighted_score || 0).toFixed(1)}%</strong>
        </div>
        <div className="ml-auto flex flex-col items-end gap-1.5">
          <StatusBadge value={result.decision || "—"} type="recommendation" />
          <span className="text-[11px] text-neutral-500">Threshold: {result.score_weights?.threshold ?? 60}%</span>
        </div>
      </div>

      <div>
        <h3 className="mb-1.5 text-sm font-bold text-white">Executive summary</h3>
        <p className="text-sm leading-relaxed text-neutral-200">{result.executive_summary || "—"}</p>
      </div>
      <div>
        <h3 className="mb-1.5 text-sm font-bold text-white">Match reasoning</h3>
        <p className="text-sm leading-relaxed text-neutral-300">{result.match_reasoning || "—"}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(INTERVIEW_WEIGHT_LABELS).map((key) => (
          <ScoreBar key={key} label={`${INTERVIEW_WEIGHT_LABELS[key]} (${result.score_weights?.weights?.[key] ?? 0}%)`} value={dims[key]} />
        ))}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span className="font-semibold text-neutral-200">Requirement Saturation</span>
          <strong className="text-white">{Number(result.requirement_saturation_pct || 0).toFixed(0)}%</strong>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-300" style={{ width: `${Number(result.requirement_saturation_pct || 0)}%` }} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {[
          ["Strengths", result.strengths, "text-blue-200"],
          ["Concerns", result.concerns, "text-neutral-200"],
          ["Behavioral red flags", result.behavioral_red_flags, "text-neutral-200"],
          ["Skill gaps / next round focus", [...(result.skill_gaps || []), ...(result.next_round_focus || [])], "text-neutral-200"],
        ].map(([title, items, tone]) => (
          <div key={title} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">{title}</h4>
            {items?.length ? (
              <ul className={`space-y-1 text-sm ${tone}`}>{items.map((item, index) => <li key={index}>• {item}</li>)}</ul>
            ) : <p className="text-xs text-neutral-500">None recorded.</p>}
          </div>
        ))}
      </div>

      {result.question_scores?.length ? (
        <div>
          <h3 className="mb-2 text-sm font-bold text-white">Question-by-question assessment</h3>
          <ul className="space-y-2">
            {result.question_scores.map((item, index) => (
              <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold text-neutral-100">{item.question}</p>
                  <strong className="whitespace-nowrap font-display text-xl text-white">{Number(item.answer_quality || 0).toFixed(0)}</strong>
                </div>
                {item.comment ? <p className="mt-1 text-xs text-neutral-400">{item.comment}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function PastInterviewModal({ id, onClose }) {
  const [interview, setInterview] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    apiFetch(`/api/interviews/${id}`)
      .then((data) => setInterview(data.interview))
      .catch((err) => setError(err.message || "Could not load the interview."));
  }, [id]);
  return (
    <Modal open onClose={onClose} size="xl" title={interview?.candidate_name || "Interview"} subtitle={interview ? `${interview.role_title || "Role"} · ${formatDate(interview.created_at, true)} · ${mmss(interview.duration_seconds || 0)}` : "Loading…"} footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}>
      {error ? <p className="text-sm text-neutral-200">{error}</p> : null}
      {!interview && !error ? <div className="skeleton h-40 w-full" /> : null}
      {interview ? (
        <div className="space-y-5">
          <InterviewReport result={interview.result || {}} />
          {interview.transcript?.length ? (
            <div>
              <h3 className="mb-2 text-sm font-bold text-white">Transcript</h3>
              <ol className="space-y-2">
                {interview.transcript.map((entry, index) => (
                  <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-sm">
                    <p className="font-semibold text-neutral-100">{entry.question}</p>
                    <p className="mt-1 whitespace-pre-wrap text-neutral-300">{entry.answer}</p>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

export default function Interviews() {
  const { toast } = useToast();
  const [jobs, setJobs] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [screenings, setScreenings] = useState([]);
  const [past, setPast] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingId, setViewingId] = useState(null);

  const [form, setForm] = useState({ candidate_id: "", candidate_name: "", candidate_notes: "", job_id: "", jd_text: "", cv_text: "", screening_id: "" });
  const [starting, setStarting] = useState(false);
  const [setupError, setSetupError] = useState("");

  const [interview, setInterview] = useState(null);
  const [stream, setStream] = useState(null);
  const [mediaError, setMediaError] = useState("");
  const [phase, setPhase] = useState("lobby"); // lobby | live | done
  const [remaining, setRemaining] = useState(INTERVIEW_SECONDS);
  const [qIndex, setQIndex] = useState(0);
  const [answerDraft, setAnswerDraft] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [report, setReport] = useState(null);
  const [transcript, setTranscript] = useState([]);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const mimeRef = useRef("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsData, interviewsData, candidatesRes, screeningsRes] = await Promise.all([
        apiFetch("/api/jobs"),
        apiFetch("/api/interviews"),
        supabase.from("candidates").select("id,full_name,applied_designation,stage").order("full_name"),
        supabase.from("screening_results").select("id,candidate_id,candidate_name,filename,overall_score,job_id,created_at").order("created_at", { ascending: false }).limit(100),
      ]);
      setJobs(jobsData.jobs || []);
      setPast(interviewsData.interviews || []);
      setCandidates(candidatesRes.data || []);
      setScreenings(screeningsRes.data || []);
    } catch (err) {
      toast(err.message || "Could not load interview data.", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Attach camera preview and release devices when the session ends.
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream, phase, interview]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    try { recorderRef.current?.state === "recording" && recorderRef.current.stop(); } catch (_) { /* noop */ }
  }, []);

  // 7-minute countdown while the interview is live.
  useEffect(() => {
    if (phase !== "live") return undefined;
    const timer = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const candidateScreenings = useMemo(
    () => screenings.filter((item) => String(item.candidate_id) === String(form.candidate_id)),
    [screenings, form.candidate_id]
  );

  const questions = interview?.questions || [];
  const currentQuestion = questions[qIndex];

  async function enableMedia() {
    setMediaError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError("This browser does not support camera and microphone access. You can still type the candidate's answers manually.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = media;
      setStream(media);
    } catch (err) {
      const message = err?.name === "NotAllowedError"
        ? "Camera or microphone permission was denied. Allow both in the browser, or type answers manually."
        : "Could not open the camera or microphone. Check that no other app is using them.";
      setMediaError(message);
    }
  }

  async function startInterview(event) {
    event.preventDefault();
    setSetupError("");
    if (!form.candidate_id && !form.candidate_name.trim()) return setSetupError("Select a candidate or type the candidate's name.");
    if (!form.job_id && form.jd_text.trim().length < 30) return setSetupError("Select a job or paste the job description.");
    setStarting(true);
    try {
      const selectedScreening = screenings.find((item) => String(item.id) === String(form.screening_id));
      const payload = {
        candidate_id: form.candidate_id || undefined,
        candidate_name: form.candidate_name.trim() || undefined,
        candidate_notes: form.candidate_notes.trim() || undefined,
        job_id: form.job_id || undefined,
        jd_text: form.job_id ? undefined : form.jd_text.trim(),
        cv_text: form.cv_text.trim() || undefined,
        screening_id: selectedScreening?.id,
      };
      if (selectedScreening) {
        // Let the backend reuse the screened CV text through a direct lookup if needed.
        const detail = await apiFetch(`/api/screenings/${selectedScreening.id}`).catch(() => null);
        if (detail?.result?.extracted_text && !payload.cv_text) payload.cv_text = detail.result.extracted_text;
      }
      const data = await apiFetch("/api/interviews", { method: "POST", body: payload });
      const created = data.interview || {};
      if (data.interview?.opening) created.opening = data.interview.opening;
      else created.opening = `Hello ${created.candidate_name || "there"}, let's begin your interview.`;
      setInterview(created);
      setTranscript([]);
      setReport(null);
      setQIndex(0);
      setAnswerDraft("");
      setRemaining(INTERVIEW_SECONDS);
      setPhase("lobby");
      toast("Interview created. Enable camera and microphone to start.", "success", 4000);
      load();
    } catch (err) {
      setSetupError(err.message || "Could not start the interview.");
    } finally {
      setStarting(false);
    }
  }

  function beginLive() {
    setPhase("live");
    setRemaining(INTERVIEW_SECONDS);
    setQIndex(0);
    setAnswerDraft("");
  }

  function startRecording() {
    if (!streamRef.current) {
      toast("Enable the microphone first, or type the answer.", "info");
      return;
    }
    const audioTracks = streamRef.current.getAudioTracks();
    if (!audioTracks.length) {
      toast("No microphone track found. Type the answer instead.", "error");
      return;
    }
    try {
      const audioStream = new MediaStream(audioTracks);
      const mime = pickMime();
      mimeRef.current = mime;
      const recorder = mime ? new MediaRecorder(audioStream, { mimeType: mime }) : new MediaRecorder(audioStream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data?.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        setRecording(false);
        const type = mimeRef.current || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        if (!blob.size) {
          toast("No audio was captured. Try again or type the answer.", "error");
          return;
        }
        setTranscribing(true);
        try {
          const formData = new FormData();
          formData.append("audio", blob, `answer.${extFor(type)}`);
          const data = await apiFetch(`/api/interviews/${interview.id}/transcribe`, { method: "POST", formData });
          setAnswerDraft((prev) => (prev ? `${prev} ${data.text}` : data.text));
          toast("Answer transcribed. You can edit it before saving.", "success", 2500);
        } catch (err) {
          toast(`${err.message || "Transcription failed."} You can type the answer.`, "error", 6000);
        } finally {
          setTranscribing(false);
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch (err) {
      toast("Could not start recording. Type the answer instead.", "error");
    }
  }

  function stopRecording() {
    try {
      if (recorderRef.current && recorderRef.current.state === "recording") recorderRef.current.stop();
    } catch (_) { /* noop */ }
  }

  async function saveAnswer(goNext = true) {
    const answer = answerDraft.trim();
    if (!answer) {
      toast("Record or type the candidate's answer first.", "info");
      return false;
    }
    if (!currentQuestion) return false;
    setSavingAnswer(true);
    try {
      const data = await apiFetch(`/api/interviews/${interview.id}/answers`, {
        method: "POST",
        body: { question_index: qIndex, question: currentQuestion.question, answer },
      });
      setTranscript(data.transcript || [...transcript, { question: currentQuestion.question, answer }]);
      setAnswerDraft("");
      if (goNext && qIndex < questions.length - 1) {
        setQIndex(qIndex + 1);
      } else if (goNext) {
        toast("All questions answered. Finish to generate the report.", "success", 3500);
      }
      return true;
    } catch (err) {
      toast(err.message || "Could not save the answer.", "error");
      return false;
    } finally {
      setSavingAnswer(false);
    }
  }

  async function finishInterview() {
    if (recording) stopRecording();
    // Save any unsaved draft answer first.
    if (answerDraft.trim() && currentQuestion) {
      const saved = await saveAnswer(false);
      if (!saved) return;
    }
    setFinishing(true);
    try {
      const data = await apiFetch(`/api/interviews/${interview.id}/complete`, {
        method: "POST",
        body: { duration_seconds: INTERVIEW_SECONDS - remaining },
      });
      setReport(data.result);
      setPhase("done");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setStream(null);
      toast(data.stage_moved ? "Report ready. Candidate moved to Online Interview Cleared." : "Interview report ready.", "success", 5000);
      load();
    } catch (err) {
      toast(err.message || "Could not generate the interview report.", "error");
    } finally {
      setFinishing(false);
    }
  }

  function resetInterview() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    setInterview(null);
    setReport(null);
    setTranscript([]);
    setPhase("lobby");
    setMediaError("");
    setAnswerDraft("");
  }

  const timeLow = remaining <= 60;

  return (
    <div>
      <div className="mb-6">
        <span className="eyebrow">AI Interview Bot</span>
        <h1 className="page-title">7-minute AI interview</h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-400">
          Pick a candidate and job. The bot asks questions based only on the job description and the candidate's CV, uses the camera and microphone, records answers as a transcript and generates an intelligence report with a weighted ACCEPTED / REJECTED decision.
        </p>
      </div>

      {!interview ? (
        <div className="grid items-start gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <section className="card p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <Video className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">Set up an interview</h2>
            </div>
            <form onSubmit={startInterview} className="space-y-4">
              <div>
                <label htmlFor="iv-candidate" className="label">Candidate from pipeline</label>
                <select id="iv-candidate" className="input" value={form.candidate_id} onChange={(event) => setForm((prev) => ({ ...prev, candidate_id: event.target.value, screening_id: "" }))}>
                  <option value="">Type the candidate details below instead</option>
                  {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.full_name} · {candidate.stage}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="iv-candidate-name" className="label">Candidate name {form.candidate_id ? "(from selected candidate)" : "*"}</label>
                <input
                  id="iv-candidate-name"
                  className="input"
                  value={form.candidate_name}
                  onChange={(event) => setForm((prev) => ({ ...prev, candidate_name: event.target.value }))}
                  placeholder="e.g. Priya Sharma"
                  maxLength={200}
                  disabled={Boolean(form.candidate_id)}
                />
                {!form.candidate_id ? <p className="mt-1.5 text-xs text-neutral-500">Use this when the candidate is not in the pipeline. The interview is saved with the name you type.</p> : null}
              </div>
              <div>
                <label htmlFor="iv-candidate-notes" className="label">Candidate notes / background (optional)</label>
                <textarea
                  id="iv-candidate-notes"
                  rows={3}
                  className="input min-h-[94px]"
                  value={form.candidate_notes}
                  onChange={(event) => setForm((prev) => ({ ...prev, candidate_notes: event.target.value }))}
                  placeholder="Add textual details about the candidate: current role, key projects, strengths, areas to probe…"
                  maxLength={6000}
                />
                <p className="mt-1.5 text-xs text-neutral-500">Notes are added to the candidate context for question generation. You can also use this instead of a CV when no candidate is selected.</p>
              </div>
              <div>
                <label htmlFor="iv-job" className="label">Job *</label>
                <select id="iv-job" className="input" value={form.job_id} onChange={(event) => setForm((prev) => ({ ...prev, job_id: event.target.value }))}>
                  <option value="">Use a pasted job description</option>
                  {jobs.map((job) => <option key={job.id} value={job.id}>{job.role_title} · {job.company_name}</option>)}
                </select>
              </div>
              {!form.job_id ? (
                <div className="space-y-2.5">
                  <label htmlFor="iv-jd" className="label">Job description *</label>
                  <textarea id="iv-jd" rows={5} className="input min-h-[120px]" value={form.jd_text} onChange={(event) => setForm((prev) => ({ ...prev, jd_text: event.target.value }))} placeholder="Paste the job description here, or upload a JD file below…" maxLength={18000} />
                  <TextFileUpload
                    label="Upload job description file (optional)"
                    help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Extracted text fills the box above."
                    maxChars={18000}
                    onText={(text) => setForm((prev) => ({ ...prev, jd_text: text }))}
                    disabled={starting}
                  />
                </div>
              ) : null}
              <div>
                <label htmlFor="iv-cv" className="label">CV source</label>
                <select id="iv-cv" className="input" value={form.screening_id} onChange={(event) => setForm((prev) => ({ ...prev, screening_id: event.target.value }))}>
                  <option value="">Use the candidate's latest screened CV or profile</option>
                  {candidateScreenings.map((item) => <option key={item.id} value={item.id}>Screened CV: {item.filename} · {Number(item.overall_score || 0).toFixed(0)}%</option>)}
                </select>
                <p className="mt-1.5 text-xs text-neutral-500">For best questions, screen the candidate's CV first with the same job.</p>
              </div>
              <div className="space-y-2.5">
                <label htmlFor="iv-cv-text" className="label">Paste or upload CV text (optional override)</label>
                <textarea id="iv-cv-text" rows={4} className="input min-h-[100px]" value={form.cv_text} onChange={(event) => setForm((prev) => ({ ...prev, cv_text: event.target.value }))} placeholder="Leave blank to use the candidate profile or screened CV, or upload a CV file below." maxLength={28000} />
                <TextFileUpload
                  label="Upload CV file (optional)"
                  help="PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Works even when no pipeline candidate is selected."
                  maxChars={28000}
                  onText={(text) => setForm((prev) => ({ ...prev, cv_text: text }))}
                  disabled={starting}
                />
              </div>
              {setupError ? <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-sm text-neutral-100" role="alert">{setupError}</div> : null}
              <button type="submit" className="btn btn-primary" disabled={starting}>
                {starting ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Generating questions from JD and CV…</> : <><Play className="h-4 w-4" aria-hidden="true" /> Generate interview questions</>}
              </button>
            </form>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5">
              <div>
                <span className="eyebrow">Interview history</span>
                <h2 className="text-lg font-bold text-white">Past AI interviews</h2>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh</button>
            </div>
            {loading ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 w-full" />)}</div>
            ) : past.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                <Video className="h-8 w-8 text-blue-300" aria-hidden="true" />
                <h3 className="text-base font-bold text-white">No interviews yet</h3>
                <p className="text-sm text-neutral-400">Create one on the left. Completed interviews show their score, decision and report.</p>
              </div>
            ) : (
              <ul className="divide-y divide-white/5">
                {past.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-white">{item.candidate_name}</strong>
                        {item.status === "completed" && item.result?.decision ? <StatusBadge value={item.result.decision} type="recommendation" /> : <StatusBadge value={item.status === "completed" ? "Completed" : "In progress"} type="plain" />}
                      </div>
                      <span className="mt-1 block truncate text-xs text-neutral-400">{item.role_title} · {formatDate(item.created_at, true)} · {mmss(item.duration_seconds || 0)}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {item.result?.weighted_score != null ? <strong className="font-display text-2xl text-white">{Number(item.result.weighted_score).toFixed(0)}%</strong> : null}
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewingId(item.id)}><Eye className="h-3.5 w-3.5" aria-hidden="true" /> View</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}

      {interview && phase !== "done" ? (
        <div className="grid items-start gap-6 xl:grid-cols-[1fr_1fr]">
          <section className="card p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="eyebrow">Live session</span>
                <h2 className="text-lg font-bold text-white">{interview.candidate_name}</h2>
                <p className="text-xs text-neutral-400">{interview.role_title}</p>
              </div>
              <div className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-lg font-bold ${phase === "live" ? (timeLow ? "border-white/40 bg-white/10 text-white" : "border-blue-400/40 bg-blue-600/15 text-blue-100") : "border-white/10 bg-white/[0.04] text-neutral-300"}`}>
                <Clock3 className="h-4 w-4" aria-hidden="true" /> {mmss(remaining)}
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/60 aspect-video">
              <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              {!stream ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <Camera className="h-8 w-8 text-neutral-500" aria-hidden="true" />
                  <p className="max-w-xs text-sm text-neutral-300">Camera and microphone are off. Enable them so the bot can see and hear the candidate. Answers can also be typed manually.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={enableMedia}><Camera className="h-3.5 w-3.5" aria-hidden="true" /> Enable camera &amp; microphone</button>
                </div>
              ) : null}
            </div>
            {mediaError ? (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-3 text-xs text-neutral-200" role="alert">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" /> {mediaError}
              </div>
            ) : null}

            {phase === "lobby" ? (
              <div className="mt-5 space-y-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-neutral-300">
                  <strong className="block text-white">Before you start</strong>
                  <p className="mt-1 leading-relaxed">The interview lasts 7 minutes and has {questions.length} questions. The bot asks each question; the candidate answers out loud. Record each answer to get a live transcript. Speak clearly and keep answers under one minute each.</p>
                </div>
                <button type="button" className="btn btn-primary w-full" onClick={beginLive}>
                  <Play className="h-4 w-4" aria-hidden="true" /> Start 7-minute interview
                </button>
                <button type="button" className="btn btn-ghost w-full" onClick={resetInterview}>Cancel interview</button>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-blue-500/35 bg-blue-600/10 p-4">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-blue-200">
                    <span>Question {qIndex + 1} of {questions.length}</span>
                    <span>{currentQuestion?.focus || ""}</span>
                  </div>
                  <p className="text-lg font-semibold leading-snug text-white">{currentQuestion?.question}</p>
                  {qIndex === 0 ? <p className="mt-3 text-sm italic text-blue-100">{interview.opening}</p> : null}
                  {currentQuestion?.look_for ? <p className="mt-2.5 text-xs text-neutral-400"><strong className="text-neutral-300">Listen for:</strong> {currentQuestion.look_for}</p> : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {recording ? (
                    <button type="button" className="btn btn-primary" onClick={stopRecording}>
                      <Square className="h-4 w-4" aria-hidden="true" /> Stop recording &amp; transcribe
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={startRecording} disabled={transcribing || finishing}>
                      <Mic className="h-4 w-4" aria-hidden="true" /> {transcribing ? "Transcribing…" : "Record answer"}
                    </button>
                  )}
                  {recording ? <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200"><span className="h-2 w-2 animate-pulse rounded-full bg-blue-400" aria-hidden="true" /> Recording…</span> : null}
                  {transcribing ? <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400"><LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Transcribing with Whisper…</span> : null}
                </div>

                <div>
                  <label htmlFor="iv-answer" className="label">Answer transcript (editable)</label>
                  <textarea id="iv-answer" rows={5} className="input min-h-[130px]" value={answerDraft} onChange={(event) => setAnswerDraft(event.target.value)} placeholder="Recorded speech appears here. You can also type or correct the candidate's answer." maxLength={8000} />
                </div>

                <div className="flex flex-wrap gap-2">
                  {qIndex < questions.length - 1 ? (
                    <>
                      <button type="button" className="btn btn-primary" onClick={() => saveAnswer(true)} disabled={savingAnswer || recording || transcribing || !answerDraft.trim()}>
                        {savingAnswer ? "Saving…" : "Save answer & next question"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button" className="btn btn-secondary" onClick={() => saveAnswer(true)} disabled={savingAnswer || recording || transcribing || !answerDraft.trim()}>
                        Skip answer
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={finishInterview} disabled={finishing || recording || transcribing}>
                      {finishing ? <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Generating intelligence report…</> : <><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Finish &amp; generate report</>}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-neutral-500">
                  <span>{transcript.length} answer(s) saved</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={finishInterview} disabled={finishing || recording || transcribing || !transcript.length}>
                    {finishing ? "Finishing…" : <><PhoneOff className="h-3.5 w-3.5" aria-hidden="true" /> End interview &amp; analyse</>}
                  </button>
                </div>
                {remaining === 0 ? (
                  <div className="rounded-xl border border-blue-500/40 bg-blue-600/15 px-3.5 py-3 text-sm text-blue-100" role="status">
                    Time is up. Click "Finish &amp; generate report" to score the interview.
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section className="card p-5 sm:p-6">
            <span className="eyebrow">Live transcript</span>
            <h2 className="mb-3 text-lg font-bold text-white">Recorded answers</h2>
            {transcript.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-5 text-sm text-neutral-400">No answers saved yet. Recorded answers appear here as text and are used for the final report.</p>
            ) : (
              <ol className="space-y-3">
                {transcript.map((entry, index) => (
                  <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Q{index + 1}</p>
                    <p className="mt-1 text-sm font-semibold text-neutral-100">{entry.question}</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">{entry.answer}</p>
                  </li>
                ))}
              </ol>
            )}
            {interview.questions?.length ? (
              <div className="mt-5 border-t border-white/10 pt-4">
                <h3 className="mb-2 text-sm font-bold text-white">Question plan</h3>
                <ol className="space-y-1.5 text-xs text-neutral-400">
                  {interview.questions.map((q, index) => (
                    <li key={q.id || index} className={index === qIndex && phase === "live" ? "font-semibold text-blue-200" : index < qIndex ? "text-neutral-500 line-through" : ""}>{index + 1}. {q.question}</li>
                  ))}
                </ol>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {interview && phase === "done" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="eyebrow">AI Interview Intelligence</span>
              <h2 className="font-display text-3xl text-white">{interview.candidate_name} · Interview report</h2>
              <p className="text-sm text-neutral-400">{interview.role_title}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary" onClick={resetInterview}><RefreshCw className="h-4 w-4" aria-hidden="true" /> New interview</button>
            </div>
          </div>
          <section className="card p-5 sm:p-6">
            <InterviewReport result={report || {}} />
          </section>
          {transcript.length ? (
            <section className="card p-5 sm:p-6">
              <h3 className="mb-3 text-lg font-bold text-white">Recorded transcript</h3>
              <ol className="space-y-3">
                {transcript.map((entry, index) => (
                  <li key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Q{index + 1}</p>
                    <p className="mt-1 text-sm font-semibold text-neutral-100">{entry.question}</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">{entry.answer}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
      ) : null}

      {viewingId ? <PastInterviewModal id={viewingId} onClose={() => setViewingId(null)} /> : null}
    </div>
  );
}
