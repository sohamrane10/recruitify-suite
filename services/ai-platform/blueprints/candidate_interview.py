"""Public candidate video-call interview endpoints.

The candidate opens /interview/<token> without a staff login. The token is the
interview's random candidate_token UUID. These routes only expose the current
question and never return the question plan, transcript, CV/JD text or report.
"""

from __future__ import annotations

from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request

from blueprints.studio import (
    _ApiError,
    _admin,
    _ai_error_response,
    _clean_transcript_entries,
    _evaluate_and_complete_interview,
    _now_iso,
    _require_ai,
    _text,
    _valid_uuid,
)
from config import Config
from services import llm_service
from services.interview_proctoring import sanitize_proctoring
from services.supabase_client import unwrap

candidate_bp = Blueprint("candidate_interview", __name__)


@candidate_bp.errorhandler(_ApiError)
def _handle_api_error(exc: _ApiError):
    return jsonify({"error": exc.message, "code": exc.code, **exc.extra}), exc.status


@candidate_bp.errorhandler(Exception)
def _handle_unexpected(exc: Exception):
    current_app.logger.exception("Unhandled candidate interview API error")
    return jsonify({"error": "Something went wrong on our side. Please try again.", "code": "SERVER_ERROR"}), 500


def _find_interview(admin, token) -> dict:
    token_id = _valid_uuid(token)
    if not token_id:
        raise _ApiError("This interview link is not valid.", "INVALID_LINK", 404)
    rows = (
        unwrap(
            admin.table("interviews")
            .select("*")
            .eq("candidate_token", token_id)
            .limit(1)
            .execute()
        )
        or []
    )
    if not rows:
        raise _ApiError("This interview link was not found. Check the link and try again.", "NOT_FOUND", 404)
    return rows[0]


def _questions(interview) -> list[dict]:
    out = []
    for item in interview.get("questions") or []:
        if isinstance(item, dict) and _text(item.get("question"), 1000):
            out.append(item)
    return out


def _question_view(questions, index):
    if index < 0 or index >= len(questions):
        return None
    question = _text(questions[index].get("question"), 1000)
    if not question:
        return None
    return {"index": index, "question": question}


def _public_state(interview) -> dict:
    questions = _questions(interview)
    transcript = interview.get("transcript") if isinstance(interview.get("transcript"), list) else []
    index = min(len(transcript), len(questions))
    question = _question_view(questions, index)
    status = interview.get("status") or "in_progress"
    return {
        "candidate_name": _text(interview.get("candidate_name"), 200) or "Candidate",
        "role_title": _text(interview.get("role_title"), 200) or "the role",
        "status": status,
        "question_count": len(questions),
        "question_index": index,
        "question": question,
        "done": question is None,
    }


@candidate_bp.route("/api/candidate-interview/<uuid:token>", methods=["GET"])
def get_candidate_interview(token):
    admin = _admin()
    interview = _find_interview(admin, token)
    return jsonify(_public_state(interview))


@candidate_bp.route("/api/candidate-interview/<uuid:token>/start", methods=["POST"])
def start_candidate_interview(token):
    admin = _admin()
    interview = _find_interview(admin, token)
    if interview.get("status") != "in_progress":
        return jsonify(_public_state(interview))
    if not interview.get("started_at"):
        updated = unwrap(
            admin.table("interviews")
            .update({"started_at": _now_iso()})
            .eq("id", str(interview["id"]))
            .execute()
        ) or []
        if updated:
            interview = updated[0]
    return jsonify(_public_state(interview))


@candidate_bp.route("/api/candidate-interview/<uuid:token>/answer", methods=["POST"])
def answer_candidate_interview(token):
    _require_ai()
    admin = _admin()
    interview = _find_interview(admin, token)
    if interview.get("status") == "completed":
        raise _ApiError("This interview is already complete.", "INTERVIEW_CLOSED", 400)
    if interview.get("status") != "in_progress":
        raise _ApiError("This interview is closed.", "INTERVIEW_CLOSED", 400)
    questions = _questions(interview)
    transcript = list(interview.get("transcript") or [])
    index = len(transcript)
    if index >= len(questions):
        raise _ApiError("All questions are already answered.", "INTERVIEW_COMPLETE", 400)

    upload = request.files.get("audio")
    if upload is None:
        raise _ApiError("Attach a recorded audio file in the 'audio' form field.", "NO_AUDIO", 400)
    data = upload.read()
    if not data:
        raise _ApiError("The recording is empty.", "EMPTY_AUDIO", 400)
    if len(data) > Config.MAX_AUDIO_MB * 1024 * 1024:
        raise _ApiError(f"The recording is larger than {Config.MAX_AUDIO_MB} MB.", "AUDIO_TOO_LARGE", 400)
    mime_type = (upload.mimetype or "audio/webm").split(";")[0].strip() or "audio/webm"
    filename = upload.filename or "answer.webm"
    try:
        answer = llm_service.transcribe_audio(data, filename=filename, mime_type=mime_type)
    except Exception as exc:
        if "no speech was detected" in str(exc).lower():
            raise _ApiError(
                "No speech was detected. Please answer the question again.", "NO_SPEECH", 422
            ) from exc
        return _ai_error_response(exc)

    question = _text(questions[index].get("question"), 1000)
    transcript.append(
        {
            "question_index": index,
            "question": question,
            "answer": answer,
            "created_at": _now_iso(),
        }
    )
    updates = {"transcript": transcript}
    if not interview.get("started_at"):
        updates["started_at"] = _now_iso()
    updated = unwrap(
        admin.table("interviews").update(updates).eq("id", str(interview["id"])).execute()
    ) or []
    if updated:
        interview = updated[0]
    else:
        interview = {**interview, **updates}
    return jsonify({"ok": True, **_public_state(interview)})


@candidate_bp.route("/api/candidate-interview/<uuid:token>/skip", methods=["POST"])
def skip_candidate_question(token):
    admin = _admin()
    interview = _find_interview(admin, token)
    if interview.get("status") == "completed":
        raise _ApiError("This interview is already complete.", "INTERVIEW_CLOSED", 400)
    if interview.get("status") != "in_progress":
        raise _ApiError("This interview is closed.", "INTERVIEW_CLOSED", 400)
    payload = request.get_json(silent=True)
    if payload is not None and not isinstance(payload, dict):
        raise _ApiError("Send the request body as a JSON object.", "INVALID_BODY", 400)
    questions = _questions(interview)
    transcript = list(interview.get("transcript") or [])
    index = len(transcript)
    if index < len(questions):
        transcript.append(
            {
                "question_index": index,
                "question": _text(questions[index].get("question"), 1000),
                "answer": "",
                "skipped": True,
                "created_at": _now_iso(),
            }
        )
        updates = {"transcript": transcript}
        if not interview.get("started_at"):
            updates["started_at"] = _now_iso()
        updated = unwrap(
            admin.table("interviews").update(updates).eq("id", str(interview["id"])).execute()
        ) or []
        interview = updated[0] if updated else {**interview, **updates}
    return jsonify({"ok": True, **_public_state(interview)})


@candidate_bp.route("/api/candidate-interview/<uuid:token>/proctor", methods=["POST"])
def proctor_candidate_interview(token):
    admin = _admin()
    interview = _find_interview(admin, token)
    if interview.get("status") == "completed":
        raise _ApiError("This interview is already complete.", "INTERVIEW_CLOSED", 400)
    if interview.get("status") != "in_progress":
        raise _ApiError("This interview is closed.", "INTERVIEW_CLOSED", 400)
    payload = request.get_json(silent=True)
    if payload is not None and not isinstance(payload, dict):
        raise _ApiError("Send the request body as a JSON object.", "INVALID_BODY", 400)
    clean = sanitize_proctoring(payload or {})
    updates = {"proctoring": clean}
    if not interview.get("started_at"):
        updates["started_at"] = _now_iso()
    unwrap(
        admin.table("interviews").update(updates).eq("id", str(interview["id"])).execute()
    )
    return jsonify({"ok": True})


@candidate_bp.route("/api/candidate-interview/<uuid:token>/complete", methods=["POST"])
def complete_candidate_interview(token):
    _require_ai()
    admin = _admin()
    interview = _find_interview(admin, token)
    if interview.get("status") == "completed":
        return jsonify({"ok": True, "status": "completed"})
    if interview.get("status") != "in_progress":
        raise _ApiError("This interview is closed.", "INTERVIEW_CLOSED", 400)
    payload = request.get_json(silent=True)
    if payload is not None and not isinstance(payload, dict):
        raise _ApiError("Send the request body as a JSON object.", "INVALID_BODY", 400)
    payload = payload or {}
    transcript = _clean_transcript_entries(interview.get("transcript") or [])
    if not transcript:
        raise _ApiError(
            "No answers were recorded. Answer at least one question to finish.",
            "EMPTY_TRANSCRIPT",
            400,
        )
    duration_seconds = 0
    try:
        duration_seconds = int(payload.get("duration_seconds") or 0)
    except (TypeError, ValueError):
        duration_seconds = 0
    if duration_seconds <= 0 and interview.get("started_at"):
        try:
            started = datetime.fromisoformat(str(interview["started_at"]).replace("Z", "+00:00"))
            duration_seconds = int((datetime.now(timezone.utc) - started).total_seconds())
        except (TypeError, ValueError):
            duration_seconds = 0
    duration_seconds = max(0, min(duration_seconds, 86400))
    try:
        _evaluate_and_complete_interview(
            admin,
            interview,
            transcript,
            duration_seconds,
            "candidate-interview-link",
            "system",
        )
    except Exception as exc:
        return _ai_error_response(exc)
    return jsonify({"ok": True, "status": "completed"})
