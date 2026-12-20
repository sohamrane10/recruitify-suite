/**
 * Browser-side interview proctoring with MediaPipe Face Landmarker.
 *
 * Measures face presence, multiple faces, gaze/head direction, lip movement
 * and facial expressions from the candidate's camera while the interview runs.
 * All inference happens in the browser. Only compact counters, alerts and a
 * downsampled timeline are sent to the backend for the recruiter report.
 */

const VISION_VERSION = "0.10.14";
const BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const SAMPLE_INTERVAL_MS = 500;
const ALERT_COOLDOWN_MS = 7000;
const TIMELINE_INTERVAL_S = 5;
const MAX_TIMELINE = 360;
const MAX_ALERTS = 100;

let landmarkerPromise = null;

async function loadLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = await import(/* @vite-ignore */ BUNDLE_URL);
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      return vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numFaces: 2,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      });
    })().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

function blendshapeMap(result) {
  const categories = result?.faceBlendshapes?.[0]?.categories || [];
  const map = {};
  for (const item of categories) {
    if (item && item.categoryName) map[item.categoryName] = Number(item.score) || 0;
  }
  return map;
}

function landmark(result, index) {
  const points = result?.faceLandmarks?.[0];
  if (!points || !points[index]) return null;
  return points[index];
}

function average(map, names) {
  let sum = 0;
  let count = 0;
  for (const name of names) {
    if (typeof map[name] === "number") {
      sum += map[name];
      count += 1;
    }
  }
  return count ? sum / count : 0;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export async function createProctor({ video, isBotSpeaking = () => false }) {
  const stats = {
    available: false,
    camera: true,
    elapsed_seconds: 0,
    frames: 0,
    face_frames: 0,
    no_face_frames: 0,
    looking_away_frames: 0,
    eyes_off_frames: 0,
    multiple_face_frames: 0,
    lip_moving_frames: 0,
    lip_moving_while_bot_speaking_frames: 0,
    smiling_frames: 0,
    confused_frames: 0,
    neutral_frames: 0,
    eyes_closed_frames: 0,
    nudges: 0,
  };
  const alerts = [];
  const timeline = [];
  const lastAlertAt = {};
  let startedAt = Date.now();
  let timer = null;
  let running = false;
  let lastTimelineAt = -TIMELINE_INTERVAL_S;
  let baselinePitch = [];
  let pitchBaseline = null;
  let landmarker = null;
  let lastVideoTime = -1;

  function pushAlert(type, detail) {
    const now = Date.now();
    const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));
    if (lastAlertAt[type] != null && now - lastAlertAt[type] < ALERT_COOLDOWN_MS) return;
    lastAlertAt[type] = now;
    if (alerts.length >= MAX_ALERTS) return;
    alerts.push({ type, detail, at: elapsed });
  }

  function addTimeline(sample) {
    if (sample.t - lastTimelineAt < TIMELINE_INTERVAL_S) return;
    lastTimelineAt = sample.t;
    timeline.push(sample);
    if (timeline.length > MAX_TIMELINE) timeline.splice(0, timeline.length - MAX_TIMELINE);
  }

  function analyse() {
    if (!running || !video || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    stats.elapsed_seconds = elapsed;

    let result = null;
    try {
      result = landmarker.detectForVideo(video, performance.now());
    } catch {
      return;
    }

    stats.frames += 1;
    const faces = result?.faceLandmarks?.length || 0;
    const botSpeaking = Boolean(isBotSpeaking());
    const t = Math.max(0, Math.round((Date.now() - startedAt) / 1000));

    if (faces === 0) {
      stats.no_face_frames += 1;
      pushAlert("face_missing", "No face was visible in the camera frame.");
      addTimeline({ t, face: false, away: false, eyes: false, multi: false, lips: false, mood: "away" });
      return;
    }

    stats.face_frames += 1;
    let faceTracked = faces >= 1;

    if (faces >= 2) {
      stats.multiple_face_frames += 1;
      pushAlert("multiple_faces", "A second face appeared in the camera frame.");
    }

    const map = blendshapeMap(result);
    const jawOpen = map.jawOpen || 0;
    const lipsMoving = jawOpen > 0.13;
    if (lipsMoving) {
      stats.lip_moving_frames += 1;
      if (botSpeaking) {
        stats.lip_moving_while_bot_speaking_frames += 1;
        if (stats.lip_moving_while_bot_speaking_frames >= 2) {
          pushAlert(
            "lip_movement_while_speaking",
            "Lip movement was detected while the AI interviewer was speaking."
          );
        }
      }
    }

    const leftEye = landmark(result, 33);
    const rightEye = landmark(result, 263);
    const nose = landmark(result, 1);
    let away = false;
    let eyesAway = false;
    if (leftEye && rightEye && nose) {
      const eyeMidX = (leftEye.x + rightEye.x) / 2;
      const eyeMidY = (leftEye.y + rightEye.y) / 2;
      const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 0.001;
      const yawRatio = (nose.x - eyeMidX) / eyeDist;
      const pitchRatio = (nose.y - eyeMidY) / eyeDist;
      if (faces === 1) {
        if (baselinePitch.length < 12) baselinePitch.push(pitchRatio);
        if (pitchBaseline == null && baselinePitch.length >= 8) pitchBaseline = median(baselinePitch);
      }
      const pitchOff =
        pitchBaseline != null
          ? Math.abs(pitchRatio - pitchBaseline) > 0.16
          : pitchRatio > 0.62 || pitchRatio < 0.14;
      if (Math.abs(yawRatio) > 0.24 || pitchOff) away = true;
    }

    const gazeHorizontal =
      (map.eyeLookInLeft || 0) +
      (map.eyeLookOutLeft || 0) +
      (map.eyeLookInRight || 0) +
      (map.eyeLookOutRight || 0);
    const gazeVertical =
      (map.eyeLookUpLeft || 0) + (map.eyeLookUpRight || 0) + (map.eyeLookDownLeft || 0) + (map.eyeLookDownRight || 0);
    if (gazeHorizontal > 1.1 || gazeVertical > 0.9) eyesAway = true;

    const blink = average(map, ["eyeBlinkLeft", "eyeBlinkRight"]);
    const smile = average(map, ["mouthSmileLeft", "mouthSmileRight"]);
    const browDown = average(map, ["browDownLeft", "browDownRight"]);
    const browUp = map.browInnerUp || 0;
    const frown = average(map, ["mouthFrownLeft", "mouthFrownRight"]);
    const eyesClosed = blink > 0.62;
    const confused = browDown > 0.32 || (browUp > 0.45 && frown > 0.2) || frown > 0.35;

    if (eyesClosed) stats.eyes_closed_frames += 1;
    if (confused && !lipsMoving) {
      stats.confused_frames += 1;
      if (stats.confused_frames >= 6) {
        pushAlert("confused", "Confused or tense facial expressions were detected.");
      }
    } else if (smile > 0.32 && !eyesClosed) {
      stats.smiling_frames += 1;
    } else if (!eyesClosed) {
      stats.neutral_frames += 1;
    }
    if (eyesClosed) faceTracked = faces >= 1;

    if (faceTracked && away) {
      stats.looking_away_frames += 1;
      if (stats.looking_away_frames >= 8) {
        pushAlert("looking_away", "The candidate looked away from the camera.");
      }
    }
    if (faceTracked && eyesAway) {
      stats.eyes_off_frames += 1;
      if (stats.eyes_off_frames >= 10) {
        pushAlert("eyes_off_screen", "Eye gaze moved away from the screen.");
      }
    }

    const mood = eyesClosed ? "eyes closed" : smile > 0.32 ? "smiling" : confused ? "confused" : "neutral";
    if (faceTracked) {
      addTimeline({
        t,
        face: true,
        away,
        eyes: eyesAway,
        multi: faces >= 2,
        lips: lipsMoving,
        mood,
      });
    }
  }

  return {
    async start() {
      startedAt = Date.now();
      stats.elapsed_seconds = 0;
      running = true;
      try {
        landmarker = await loadLandmarker();
        stats.available = true;
      } catch {
        stats.available = false;
        pushAlert(
          "vision_unavailable",
          "Facial analysis could not start in the browser."
        );
        addTimeline({ t: 0, face: false, away: false, eyes: false, multi: false, lips: false, mood: "unavailable" });
        return false;
      }
      timer = window.setInterval(analyse, SAMPLE_INTERVAL_MS);
      return true;
    },
    setCamera(on) {
      stats.camera = Boolean(on);
      if (!on) pushAlert("camera_off", "The camera was turned off during the interview.");
    },
    addNudge() {
      stats.nudges += 1;
    },
    available() {
      return stats.available;
    },
    snapshot() {
      stats.elapsed_seconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      return {
        ...stats,
        alerts: alerts.slice(),
        timeline: timeline.slice(),
      };
    },
    stop() {
      running = false;
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    },
  };
}
