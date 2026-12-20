"""Sanitising and summarising browser-side interview proctoring signals.

The candidate's browser measures face presence, gaze, head direction, lip
movement and facial expressions with MediaPipe Face Landmarker and sends
counters plus alert events. This module stores a bounded, clean snapshot and
builds a recruiter-facing summary with heuristic risk flags.
"""

from __future__ import annotations

from datetime import datetime, timezone

ALERT_LIMIT = 100
TIMELINE_LIMIT = 300
ALERT_TYPES = {
    "multiple_faces",
    "face_missing",
    "looking_away",
    "eyes_off_screen",
    "lip_movement_while_speaking",
    "camera_off",
    "vision_unavailable",
    "confused",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _int_stat(value, default: int = 0, limit: int = 1_000_000) -> int:
    if isinstance(value, bool):
        return default
    try:
        number = int(float(value))
    except (TypeError, ValueError):
        return default
    return max(0, min(number, limit))


def _text(value, limit: int = 300) -> str:
    return str(value or "").replace("\x00", "").strip()[:limit]


def sanitize_proctoring(raw) -> dict:
    """Return a bounded, validated proctoring snapshot."""
    if not isinstance(raw, dict):
        raw = {}
    out = {
        "available": bool(raw.get("available", False)),
        "camera": bool(raw.get("camera", False)),
        "elapsed_seconds": _int_stat(raw.get("elapsed_seconds"), 0, 86_400),
        "frames": _int_stat(raw.get("frames")),
        "face_frames": _int_stat(raw.get("face_frames")),
        "no_face_frames": _int_stat(raw.get("no_face_frames")),
        "looking_away_frames": _int_stat(raw.get("looking_away_frames")),
        "eyes_off_frames": _int_stat(raw.get("eyes_off_frames")),
        "multiple_face_frames": _int_stat(raw.get("multiple_face_frames")),
        "lip_moving_frames": _int_stat(raw.get("lip_moving_frames")),
        "lip_moving_while_bot_speaking_frames": _int_stat(
            raw.get("lip_moving_while_bot_speaking_frames")
        ),
        "smiling_frames": _int_stat(raw.get("smiling_frames")),
        "confused_frames": _int_stat(raw.get("confused_frames")),
        "neutral_frames": _int_stat(raw.get("neutral_frames")),
        "eyes_closed_frames": _int_stat(raw.get("eyes_closed_frames")),
        "nudges": _int_stat(raw.get("nudges"), 0, 100),
        "updated_at": _now_iso(),
    }

    alerts = []
    seen = set()
    raw_alerts = raw.get("alerts")
    if isinstance(raw_alerts, list):
        for item in raw_alerts[: ALERT_LIMIT * 2]:
            if not isinstance(item, dict):
                continue
            kind = _text(item.get("type"), 60)
            detail = _text(item.get("detail"), 300)
            if kind not in ALERT_TYPES or not detail:
                continue
            at = _int_stat(item.get("at"), 0, 86_400)
            key = (kind, at, detail)
            if key in seen:
                continue
            seen.add(key)
            alerts.append({"type": kind, "detail": detail, "at": at})
            if len(alerts) >= ALERT_LIMIT:
                break
    out["alerts"] = alerts

    timeline = []
    raw_timeline = raw.get("timeline")
    if isinstance(raw_timeline, list):
        step = max(1, len(raw_timeline) // TIMELINE_LIMIT)
        for item in raw_timeline[::step][:TIMELINE_LIMIT]:
            if not isinstance(item, dict):
                continue
            timeline.append(
                {
                    "t": _int_stat(item.get("t"), 0, 86_400),
                    "face": bool(item.get("face")),
                    "away": bool(item.get("away")),
                    "eyes": bool(item.get("eyes")),
                    "multi": bool(item.get("multi")),
                    "lips": bool(item.get("lips")),
                    "mood": _text(item.get("mood"), 30),
                }
            )
    out["timeline"] = timeline
    return out


def summarize_proctoring(proctoring) -> dict:
    """Build a recruiter-facing summary and heuristic risk assessment."""
    p = proctoring if isinstance(proctoring, dict) else {}
    frames = _int_stat(p.get("frames"))
    face = _int_stat(p.get("face_frames"))
    no_face = _int_stat(p.get("no_face_frames"))
    away_frames = _int_stat(p.get("looking_away_frames"))
    eyes_frames = _int_stat(p.get("eyes_off_frames"))
    multi_frames = _int_stat(p.get("multiple_face_frames"))
    lip_bot = _int_stat(p.get("lip_moving_while_bot_speaking_frames"))
    smiling = _int_stat(p.get("smiling_frames"))
    confused = _int_stat(p.get("confused_frames"))
    neutral = _int_stat(p.get("neutral_frames"))
    eyes_closed = _int_stat(p.get("eyes_closed_frames"))
    nudges = _int_stat(p.get("nudges"), 0, 100)
    camera = bool(p.get("camera", False))
    available = bool(p.get("available", False))
    alerts = p.get("alerts") if isinstance(p.get("alerts"), list) else []

    def pct(count: int) -> float:
        if frames <= 0:
            return 0.0
        return round(max(0.0, min(100.0, (float(count) / frames) * 100.0)), 1)

    visible = pct(face)
    away = pct(away_frames)
    eyes_off = pct(eyes_frames)
    smiling_pct = pct(smiling)
    confused_pct = pct(confused)
    neutral_pct = pct(neutral)
    eyes_closed_pct = pct(eyes_closed)
    eye_contact = round(max(0.0, 100.0 - away - eyes_off), 1) if frames else 0.0
    multi_alerts = sum(1 for a in alerts if isinstance(a, dict) and a.get("type") == "multiple_faces")
    multi_incidents = multi_alerts if multi_alerts else (1 if multi_frames > 0 else 0)
    lip_alert_count = sum(
        1
        for a in alerts
        if isinstance(a, dict) and a.get("type") == "lip_movement_while_speaking"
    )

    flags: list[str] = []
    positives: list[str] = []
    risk = 0

    if not camera:
        flags.append("The camera was not active, so no facial monitoring was captured.")
        risk += 25
    if camera and not available:
        flags.append(
            "Facial analysis could not start in the candidate's browser. Expressions were not measured."
        )
    if camera and available and frames < 5:
        flags.append(
            "Too few usable face frames were captured (camera covered, poor light, or face out of frame)."
        )
        risk += 20
    if multi_incidents > 0:
        flags.append(
            "Another face was visible in the frame during the interview. Possible cheating or assistance risk."
        )
        risk += 45
    if frames >= 10 and visible < 65:
        flags.append(
            f"The candidate was in frame for only {visible:.0f}% of the monitored time."
        )
        risk += 20
    if frames >= 10 and away > 30:
        flags.append(f"The candidate looked away from the camera often ({away:.0f}% of frames).")
        risk += 15
    if frames >= 10 and eyes_off > 25 and away <= 30:
        flags.append(
            f"Eye gaze was off-screen for {eyes_off:.0f}% of frames, which can indicate reading notes."
        )
        risk += 10
    lip_threshold = max(2, int(frames * 0.02))
    if frames >= 10 and lip_bot >= lip_threshold and lip_alert_count > 0:
        flags.append(
            "Lip movement was detected while the AI interviewer was speaking. This can indicate prompting by another person."
        )
        risk += 30
    if frames >= 10 and confused_pct > 25:
        flags.append(
            f"Confused or tense expressions appeared in {confused_pct:.0f}% of frames."
        )
        risk += 10
    if nudges >= 3:
        flags.append("The candidate needed several prompts before answering.")
        risk += 5

    if frames >= 1 and visible >= 90:
        positives.append("The candidate stayed in frame for almost the whole interview.")
    if frames >= 10 and eye_contact >= 70:
        positives.append("The candidate kept good eye contact with the camera.")
    if frames >= 10 and smiling_pct >= 25:
        positives.append("The candidate smiled often and looked engaged.")
    if frames >= 10 and not flags:
        positives.append("No significant proctoring concerns were detected.")
    if not positives and frames >= 10:
        positives.append("Facial signals stayed within normal ranges for most of the interview.")

    if frames < 1:
        risk_level = "Not assessed"
    elif risk >= 65:
        risk_level = "High"
    elif risk >= 35:
        risk_level = "Elevated"
    elif risk >= 15:
        risk_level = "Moderate"
    else:
        risk_level = "Low"

    metrics = {
        "face_visibility_pct": visible,
        "eye_contact_pct": eye_contact,
        "looking_away_pct": away,
        "eyes_off_screen_pct": eyes_off,
        "out_of_frame_frames": no_face,
        "multiple_face_incidents": multi_incidents,
        "multiple_face_frames": multi_frames,
        "lip_movement_frames": _int_stat(p.get("lip_moving_frames")),
        "lip_movement_while_interviewer_speaking": lip_bot,
        "smiling_pct": smiling_pct,
        "confused_or_tense_pct": confused_pct,
        "neutral_pct": neutral_pct,
        "eyes_closed_pct": eyes_closed_pct,
        "frames_analysed": frames,
        "monitored_seconds": _int_stat(p.get("elapsed_seconds"), 0, 86_400),
        "nudges": nudges,
        "camera_active": camera,
        "vision_available": available,
    }

    if risk_level == "Not assessed":
        conclusion = (
            "Facial monitoring data is limited or unavailable for this interview. "
            "Review the transcript and recording notes."
        )
    else:
        conclusion = f"Proctoring risk level: {risk_level}."
        if flags:
            conclusion += " " + " ".join(flags[:2])
        elif positives:
            conclusion += " " + positives[0]

    return {
        "risk_level": risk_level,
        "risk_score": min(100, risk),
        "metrics": metrics,
        "flags": flags,
        "positives": positives[:4],
        "conclusion": conclusion,
        "generated_at": _now_iso(),
    }
