import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Eye,
  LoaderCircle,
  Mic,
  PhoneOff,
  ScanFace,
  ShieldCheck,
  Video,
} from "lucide-react";
import { createProctor } from "../../lib/proctoring";

const API_BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/+$/, "");
const MAX_CALL_SECONDS = 7 * 60;
const SILENCE_END_MS = 2200;
const NUDGE_AFTER_MS = 6500;
const MAX_ANSWER_MS = 80000;
const SPEECH_RMS_THRESHOLD = 0.035;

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

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function pickVoice() {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const voices = synth.getVoices() || [];
  const preferred = [
    "Samantha",
    "Google US English",
    "Microsoft Aria",
    "Microsoft Zira",
    "Karen",
    "Moira",
    "Tessa",
    "Sonia",
    "Google UK English Female",
    "Female",
  ];
  const english = voices.filter((voice) => /^en([-_]|$)/i.test(voice.lang || ""));
  for (const name of preferred) {
    const hit = english.find((voice) => (voice.name || "").toLowerCase().includes(name.toLowerCase()));
    if (hit) return hit;
  }
  return english[0] || voices[0] || null;
}

async function publicFetch(path, { method = "GET", body, formData, keepalive = false } = {}) {
  const headers = {};
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload, keepalive });
  } catch {
    const error = new Error("The interview service is unreachable. Check your internet connection and try again.");
    error.code = "NETWORK";
    throw error;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (HTTP ${response.status}).`);
    error.code = data?.code;
    error.status = response.status;
    throw error;
  }
  return data;
}

export default function CandidateInterview() {
  const { token } = useParams();
  const [phase, setPhase] = useState("loading"); // loading | error | intro | connecting | live | processing | recover | complete
  const [session, setSession] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [caption, setCaption] = useState("");
  const [statusText, setStatusText] = useState("");
  const [recoverMessage, setRecoverMessage] = useState("");
  const [botSpeaking, setBotSpeaking] = useState(false);
  const [level, setLevel] = useState(0);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const proctorRef = useRef(null);
  const proctorTimerRef = useRef(null);
  const botSpeakingRef = useRef(false);
  const cancelledRef = useRef(false);
  const runIdRef = useRef(0);
  const callStartRef = useRef(0);
  const retryRef = useRef(null);
  const sessionRef = useRef(null);

  // The candidate page always uses the dark video-call look.
  useEffect(() => {
    const root = document.documentElement;
    const hadLight = root.classList.contains("light");
    root.classList.remove("light");
    return () => {
      if (hadLight) root.classList.add("light");
    };
  }, []);

  const stopMedia = () => {
    cancelledRef.current = true;
    botSpeakingRef.current = false;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    if (proctorTimerRef.current) {
      window.clearInterval(proctorTimerRef.current);
      proctorTimerRef.current = null;
    }
    proctorRef.current?.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    try {
      audioCtxRef.current?.close();
    } catch {
      /* ignore */
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
  };

  useEffect(() => {
    let alive = true;
    setPhase("loading");
    setLoadError("");
    publicFetch(`/api/candidate-interview/${token}`)
      .then((data) => {
        if (!alive) return;
        setSession(data);
        sessionRef.current = data;
        if (data.status === "completed") {
          setPhase("complete");
        } else if (!data.question) {
          setLoadError("This interview has no questions left. Please contact the recruiter.");
          setPhase("error");
        } else {
          setPhase("intro");
        }
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(err.message || "This interview link could not be opened.");
        setPhase("error");
      });
    return () => {
      alive = false;
      runIdRef.current += 1;
      stopMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function postProctor(snapshot, { beacon = false } = {}) {
    if (!snapshot) return;
    try {
      if (beacon && navigator.sendBeacon) {
        navigator.sendBeacon(
          `${API_BASE}/api/candidate-interview/${token}/proctor`,
          new Blob([JSON.stringify(snapshot)], { type: "application/json" })
        );
      } else {
        await publicFetch(`/api/candidate-interview/${token}/proctor`, {
          method: "POST",
          body: snapshot,
          keepalive: true,
        });
      }
    } catch {
      /* proctoring is best effort and never blocks the call */
    }
  }

  useEffect(() => {
    function handleBeforeUnload() {
      if (proctorRef.current) postProctor(proctorRef.current.snapshot(), { beacon: true });
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function speak(text, alive) {
    return new Promise((resolve) => {
      if (!text || !alive()) {
        resolve();
        return;
      }
      setCaption(text);
      setStatusText("");
      setBotSpeaking(true);
      botSpeakingRef.current = true;
      const finish = () => {
        botSpeakingRef.current = false;
        setBotSpeaking(false);
        resolve();
      };
      const synth = window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
        window.setTimeout(finish, Math.min(9000, Math.max(2600, text.length * 55)));
        return;
      }
      try {
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        const voice = pickVoice();
        if (voice) utterance.voice = voice;
        utterance.lang = voice?.lang || "en-US";
        utterance.rate = 0.98;
        utterance.pitch = 1.02;
        utterance.volume = 1;
        let done = false;
        const end = () => {
          if (done) return;
          done = true;
          finish();
        };
        utterance.onend = end;
        utterance.onerror = end;
        synth.speak(utterance);
        window.setTimeout(end, Math.min(22000, Math.max(5000, text.length * 100 + 4000)));
      } catch {
        finish();
      }
    });
  }

  function recordAnswer(alive, { noSpeechLimit }) {
    return new Promise((resolve) => {
      const stream = streamRef.current;
      const audioTracks = stream?.getAudioTracks() || [];
      if (!stream || !audioTracks.length || typeof MediaRecorder === "undefined") {
        resolve({ skip: true });
        return;
      }
      const audioStream = new MediaStream(audioTracks);
      const mime = pickMime();
      let recorder;
      try {
        recorder = mime ? new MediaRecorder(audioStream, { mimeType: mime }) : new MediaRecorder(audioStream);
      } catch {
        resolve({ skip: true });
        return;
      }
      const chunks = [];
      let settled = false;
      let stopReason = "nudge";
      let speechStarted = false;
      let listenStart = performance.now();
      let lastVoiceAt = 0;
      let intervalId = null;
      const buffer = new Uint8Array(analyserRef.current ? analyserRef.current.fftSize : 1024);

      function cleanup() {
        if (intervalId) window.clearInterval(intervalId);
        intervalId = null;
        setLevel(0);
      }
      function settle(result) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      }
      function stopRecorder(reason) {
        if (settled) return;
        stopReason = reason;
        try {
          if (recorder.state !== "inactive") {
            recorder.stop();
            return;
          }
        } catch {
          /* fall through */
        }
        settle(reason === "blob" ? { nudge: true } : { [reason]: true });
      }

      recorder.ondataavailable = (event) => {
        if (event.data?.size) chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (stopReason !== "blob") {
          settle({ [stopReason]: true });
          return;
        }
        const type = mime || "audio/webm";
        const blob = new Blob(chunks, { type });
        if (!speechStarted || !blob.size) {
          settle({ nudge: true });
          return;
        }
        settle({ blob });
      };

      try {
        recorder.start();
      } catch {
        settle({ skip: true });
        return;
      }
      setStatusText("Listening…");

      intervalId = window.setInterval(() => {
        if (!alive()) {
          stopRecorder("skip");
          return;
        }
        const now = performance.now();
        if (analyserRef.current) {
          analyserRef.current.getByteTimeDomainData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            const value = (buffer[i] - 128) / 128;
            sum += value * value;
          }
          const rms = Math.sqrt(sum / buffer.length);
          setLevel(Math.min(1, rms * 6));
          if (rms > SPEECH_RMS_THRESHOLD) {
            speechStarted = true;
            lastVoiceAt = now;
          }
        }
        const callElapsed = (Date.now() - callStartRef.current) / 1000;
        if (callElapsed >= MAX_CALL_SECONDS) {
          stopRecorder(speechStarted ? "blob" : "timeUp");
          return;
        }
        const listeningFor = now - listenStart;
        if (speechStarted) {
          if (now - lastVoiceAt > SILENCE_END_MS || listeningFor > MAX_ANSWER_MS) {
            stopRecorder("blob");
          }
          return;
        }
        if (listeningFor > noSpeechLimit) {
          stopRecorder("skip");
          return;
        }
        if (listeningFor > NUDGE_AFTER_MS) {
          stopRecorder("nudge");
        }
      }, 100);
    });
  }

  async function uploadBlob(blob) {
    const formData = new FormData();
    formData.append("audio", blob, `answer.${extFor(blob.type)}`);
    return publicFetch(`/api/candidate-interview/${token}/answer`, { method: "POST", formData });
  }

  async function finishInterview() {
    runIdRef.current += 1;
    cancelledRef.current = true;
    setPhase("processing");
    setStatusText("Finishing your interview…");
    setCaption("");
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    botSpeakingRef.current = false;
    setBotSpeaking(false);
    try {
      window.clearInterval(proctorTimerRef.current);
      proctorTimerRef.current = null;
    } catch {
      /* ignore */
    }
    const proctor = proctorRef.current;
    if (proctor) {
      proctor.stop();
      await postProctor(proctor.snapshot());
    }
    const duration = Math.max(1, Math.round((Date.now() - callStartRef.current) / 1000));
    try {
      await publicFetch(`/api/candidate-interview/${token}/complete`, {
        method: "POST",
        body: { duration_seconds: duration },
      });
      setPhase("complete");
      setSession((prev) => (prev ? { ...prev, status: "completed" } : prev));
    } catch (err) {
      retryRef.current = () => finishInterview();
      setRecoverMessage(
        err.message || "We could not finish scoring your interview. Your answers are saved. Try again."
      );
      setPhase("recover");
    } finally {
      stopMedia();
    }
  }

  async function drive(startSession, options = {}) {
    const runId = ++runIdRef.current;
    cancelledRef.current = false;
    const alive = () => runIdRef.current === runId && !cancelledRef.current;
    let current = startSession;
    let pendingBlob = options.pendingBlob || null;
    let nudgeCount = options.nudgeCount || 0;

    if (options.opening) {
      const welcome = `Hello ${current.candidate_name || "there"}. I am your AI interviewer for the ${current.role_title || "open"} role. I will ask you a few questions. Please answer out loud. Let us begin.`;
      await speak(welcome, alive);
    }

    while (alive() && current?.question) {
      if ((Date.now() - callStartRef.current) / 1000 >= MAX_CALL_SECONDS) break;
      let blob = pendingBlob;
      pendingBlob = null;

      if (!blob) {
        await speak(current.question.question, alive);
        if (!alive()) return;

        while (alive() && !blob) {
          if ((Date.now() - callStartRef.current) / 1000 >= MAX_CALL_SECONDS) break;
          const noSpeechLimit = nudgeCount >= 2 ? 7000 : 30000;
          const result = await recordAnswer(alive, { noSpeechLimit });
          if (!alive()) return;
          if (result.blob) {
            blob = result.blob;
            break;
          }
          if (result.nudge) {
            nudgeCount += 1;
            proctorRef.current?.addNudge();
            const nudgeText =
              nudgeCount === 1
                ? "Take your time. I am listening. Please answer when you are ready."
                : "I am still listening. Please share your answer when you are ready.";
            await speak(nudgeText, alive);
            continue;
          }
          if (result.skip) {
            try {
              const next = await publicFetch(`/api/candidate-interview/${token}/skip`, {
                method: "POST",
                body: { question_index: current.question.index },
              });
              current = next;
              sessionRef.current = next;
              setSession(next);
              nudgeCount = 0;
              blob = "SKIPPED";
              break;
            } catch (err) {
              retryRef.current = () => {
                setPhase("live");
                drive(current, { nudgeCount });
              };
              setRecoverMessage(err.message || "Connection problem. Your saved answers are safe.");
              setPhase("recover");
              return;
            }
          }
          if (result.timeUp) break;
        }
      }

      if (!alive()) return;
      if (!blob) break; // time is up
      if (blob === "SKIPPED") {
        if (!current.question) break;
        await speak("Let us move to the next question.", alive);
        continue;
      }

      setStatusText("Saving your answer…");
      let next = null;
      let noSpeech = false;
      let uploadError = null;
      for (let attempt = 1; attempt <= 2 && alive(); attempt += 1) {
        try {
          next = await uploadBlob(blob);
          uploadError = null;
          break;
        } catch (err) {
          if (err.code === "NO_SPEECH") {
            noSpeech = true;
            break;
          }
          if (err.code === "INTERVIEW_CLOSED") {
            setPhase("complete");
            stopMedia();
            return;
          }
          uploadError = err;
          if (attempt < 2) await sleep(1200);
        }
      }
      if (!alive()) return;
      if (noSpeech) {
        setStatusText("");
        await speak("I did not catch an answer. Please answer the question again.", alive);
        continue;
      }
      if (uploadError || !next) {
        setStatusText("");
        retryRef.current = () => {
          setPhase("live");
          drive(current, { pendingBlob: blob, nudgeCount });
        };
        setRecoverMessage(
          uploadError?.message || "Connection problem while saving your answer. Your previous answers are safe."
        );
        setPhase("recover");
        return;
      }
      setStatusText("");
      current = next;
      sessionRef.current = next;
      setSession(next);
      nudgeCount = 0;
      if (!current.question) break;
    }

    if (!alive()) return;
    await speak("Thank you. That is the end of the interview. Your answers are saved.", alive);
    if (!alive()) return;
    await finishInterview();
  }

  async function joinCall() {
    if (phase === "connecting") return;
    setMediaError("");
    setPhase("connecting");
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError("This browser does not support camera and microphone access. Open this link in Chrome, Edge or Safari.");
      setPhase("intro");
      return;
    }
    let media;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      const message =
        err?.name === "NotAllowedError" || err?.name === "SecurityError"
          ? "Camera and microphone permission is needed for the video interview. Allow both in your browser and try again."
          : err?.name === "NotFoundError"
            ? "No camera or microphone was found on this device."
            : "Could not open the camera or microphone. Close other apps that use them, then try again.";
      setMediaError(message);
      setPhase("intro");
      return;
    }
    streamRef.current = media;
    if (videoRef.current) {
      videoRef.current.srcObject = media;
      videoRef.current.play().catch(() => {});
    }

    let data;
    try {
      data = await publicFetch(`/api/candidate-interview/${token}/start`, { method: "POST" });
    } catch (err) {
      setMediaError(err.message || "Could not start the interview. Please try again.");
      setPhase("intro");
      stopMedia();
      return;
    }
    if (data.status === "completed") {
      setSession(data);
      setPhase("complete");
      stopMedia();
      return;
    }
    if (!data.question) {
      setSession(data);
      setMediaError("This interview has no questions left. Please contact the recruiter.");
      setPhase("intro");
      stopMedia();
      return;
    }
    setSession(data);
    sessionRef.current = data;
    callStartRef.current = Date.now();
    cancelledRef.current = false;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(media);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.4;
      source.connect(analyser);
      analyserRef.current = analyser;
    } catch {
      analyserRef.current = null;
    }

    try {
      window.speechSynthesis?.getVoices?.();
    } catch {
      /* ignore */
    }

    let proctor = null;
    try {
      proctor = await createProctor({
        video: videoRef.current,
        isBotSpeaking: () => botSpeakingRef.current,
      });
      proctorRef.current = proctor;
      proctor.start().then((available) => {
        if (!available && proctorRef.current === proctor) postProctor(proctor.snapshot());
      });
      proctorTimerRef.current = window.setInterval(() => {
        if (proctorRef.current) postProctor(proctorRef.current.snapshot());
      }, 10000);
    } catch {
      proctorRef.current = null;
    }

    setPhase("live");
    drive(data, { opening: true });
  }

  async function leaveCall() {
    const ok = window.confirm("Leave the interview? Your saved answers are kept. You can open the same link again to continue.");
    if (!ok) return;
    runIdRef.current += 1;
    cancelledRef.current = true;
    const proctor = proctorRef.current;
    if (proctor) {
      proctor.stop();
      await postProctor(proctor.snapshot());
    }
    stopMedia();
    setCaption("");
    setStatusText("");
    try {
      const data = await publicFetch(`/api/candidate-interview/${token}`);
      setSession(data);
      sessionRef.current = data;
      setPhase(data.status === "completed" ? "complete" : data.question ? "intro" : "complete");
    } catch {
      setPhase("intro");
    }
  }

  function handleRetry() {
    const action = retryRef.current;
    retryRef.current = null;
    setRecoverMessage("");
    setPhase("live");
    action?.();
  }

  const candidateName = session?.candidate_name || "";
  const roleTitle = session?.role_title || "the role";
  const isCallVisible = ["live", "processing", "recover", "connecting"].includes(phase);

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#050505] text-white">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`fixed inset-0 h-full w-full object-cover [transform:scaleX(-1)] ${isCallVisible ? "opacity-100" : "opacity-0"}`}
      />
      {isCallVisible ? <div className="fixed inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/55" aria-hidden="true" /> : null}

      {phase === "loading" ? (
        <div className="relative z-10 flex min-h-screen items-center justify-center gap-2.5 px-4 text-sm text-neutral-300">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Opening your interview…
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0c0c0c]/95 p-6 text-center shadow-2xl">
            <AlertTriangle className="mx-auto h-8 w-8 text-blue-300" aria-hidden="true" />
            <h1 className="mt-3 font-display text-3xl text-white">Interview link problem</h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">{loadError}</p>
          </div>
        </div>
      ) : null}

      {phase === "intro" || phase === "connecting" ? (
        <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
          <div className="w-full max-w-xl rounded-3xl border border-white/12 bg-[#0c0c0c]/95 p-6 shadow-2xl sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 font-display text-xl leading-none text-white">R</span>
              <div>
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.2em] text-blue-300">Recruitify AI Interview</span>
                <span className="text-xs text-neutral-400">Private video interview link</span>
              </div>
            </div>

            <h1 className="mt-5 font-display text-4xl leading-tight text-white">
              {candidateName ? `Hello ${candidateName},` : "Hello,"} your video interview is ready
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">
              You will speak with an AI interviewer for the <strong className="text-white">{roleTitle}</strong> role. It works like a normal video call.
            </p>

            <ul className="mt-5 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-relaxed text-neutral-200">
              <li className="flex gap-2.5"><Video className="mt-0.5 h-4 w-4 flex-none text-blue-300" aria-hidden="true" /> The interviewer asks each question out loud. Answer out loud, like a real call.</li>
              <li className="flex gap-2.5"><Mic className="mt-0.5 h-4 w-4 flex-none text-blue-300" aria-hidden="true" /> Your spoken answers are converted to text and saved for the recruiter.</li>
              <li className="flex gap-2.5"><Eye className="mt-0.5 h-4 w-4 flex-none text-blue-300" aria-hidden="true" /> Your camera must stay on. Facial expressions, eyes and lips are analysed during the call.</li>
              <li className="flex gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 flex-none text-blue-300" aria-hidden="true" /> Sit in a quiet, well-lit room. Do not read from notes or get help from another person.</li>
            </ul>

            <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-3 text-xs leading-relaxed text-neutral-400">
              By joining, you agree that your video, audio and facial signals are recorded and analysed for this job application. The interview takes about 7 minutes. If the call drops, reopen this same link and continue where you left off.
            </p>

            {mediaError ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-3.5 py-3 text-sm text-neutral-100" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" /> {mediaError}
              </div>
            ) : null}

            <button type="button" className="btn btn-primary mt-5 w-full" onClick={joinCall} disabled={phase === "connecting"}>
              {phase === "connecting" ? (
                <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Connecting camera and microphone…</>
              ) : (
                <><Camera className="h-4 w-4" aria-hidden="true" /> Join video interview <ArrowRight className="h-4 w-4" aria-hidden="true" /></>
              )}
            </button>
            <p className="mt-3 text-center text-[11px] text-neutral-500">A browser prompt will ask for camera and microphone access. Allow both to join.</p>
          </div>
        </div>
      ) : null}

      {phase === "live" || phase === "processing" || phase === "recover" ? (
        <div className="relative z-10 flex min-h-screen flex-col justify-between p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 rounded-full border border-white/15 bg-black/55 px-3.5 py-2 backdrop-blur-md">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-70" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-500" />
              </span>
              <span className="text-xs font-semibold text-white">AI Interview · {roleTitle}</span>
            </div>
            <button type="button" className="btn btn-secondary btn-sm bg-black/50" onClick={leaveCall}>
              <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" /> Leave
            </button>
          </div>

          <div className="pointer-events-none absolute right-4 top-20 z-20 w-32 overflow-hidden rounded-2xl border border-white/15 bg-[#0c0c0c]/95 shadow-2xl sm:right-6 sm:w-44">
            <div className="relative flex aspect-[4/5] flex-col items-center justify-center gap-3 bg-gradient-to-b from-blue-950/70 to-black">
              <span className={`relative flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 font-display text-3xl text-white ${botSpeaking ? "ring-4 ring-blue-400/50" : ""}`}>
                R
                {botSpeaking ? <span className="absolute -inset-2 animate-ping rounded-full border border-blue-400/60" aria-hidden="true" /> : null}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-300">AI Interviewer</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold text-neutral-200">
              {botSpeaking ? (
                <><span className="flex gap-0.5" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="h-3 w-1 animate-pulse rounded-full bg-blue-400" style={{ animationDelay: `${i * 120}ms` }} />)}</span> Speaking…</>
              ) : (
                <><Mic className="h-3 w-3 text-blue-300" aria-hidden="true" /> Listening</>
              )}
            </div>
          </div>

          <div className="mx-auto w-full max-w-2xl pb-2">
            {phase === "recover" ? (
              <div className="rounded-2xl border border-white/20 bg-[#0c0c0c]/95 p-5 text-center shadow-2xl backdrop-blur-xl">
                <AlertTriangle className="mx-auto h-6 w-6 text-blue-300" aria-hidden="true" />
                <p className="mt-2 text-sm leading-relaxed text-neutral-200">{recoverMessage}</p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleRetry}>Try again</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={leaveCall}>Leave call</button>
                </div>
                <p className="mt-3 text-[11px] text-neutral-500">Your saved answers are kept. You can also reopen this link later.</p>
              </div>
            ) : phase === "processing" ? (
              <div className="rounded-2xl border border-white/12 bg-[#0c0c0c]/90 p-5 text-center backdrop-blur-xl">
                <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-blue-300" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-white">{statusText || "Finishing your interview…"}</p>
                <p className="mt-1 text-xs text-neutral-400">Please keep this window open. This can take up to a minute.</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/12 bg-[#0c0c0c]/85 p-4 backdrop-blur-xl sm:p-5">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-blue-200">
                  <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
                  {botSpeaking ? "AI Interviewer is asking" : statusText || "Listening to you"}
                </div>
                <p className="mt-2 min-h-[3.5rem] text-lg font-semibold leading-snug text-white" aria-live="polite">
                  {caption || (botSpeaking ? "…" : "Please answer out loud. The interviewer listens and moves on when you finish.")}
                </p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-neutral-300">
                    <Mic className="h-4 w-4 text-blue-300" aria-hidden="true" />
                    <span className="flex h-6 items-end gap-1" aria-hidden="true">
                      {[0.35, 0.6, 1, 0.75, 0.45].map((weight, index) => (
                        <span
                          key={index}
                          className="w-1 rounded-full bg-blue-400 transition-all duration-100"
                          style={{ height: `${Math.max(4, Math.round(24 * Math.min(1, level * weight * 2.2)))}px` }}
                        />
                      ))}
                    </span>
                    <span>{botSpeaking ? "Your microphone is paused while the interviewer speaks." : "Speak naturally. Pause when you are done."}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {phase === "complete" ? (
        <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
          <div className="w-full max-w-lg rounded-3xl border border-white/12 bg-[#0c0c0c]/95 p-6 text-center shadow-2xl sm:p-8">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-600">
              <Video className="h-6 w-6 text-white" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-4xl text-white">Interview complete</h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">
              Thank you{candidateName ? `, ${candidateName}` : ""}. Your answers were recorded and shared with the recruiter for the {roleTitle} role.
            </p>
            <p className="mt-3 text-xs leading-relaxed text-neutral-500">
              You can close this window now. The recruiter will review your interview and contact you about the next steps.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
