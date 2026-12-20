"""Internal/shared REST API, including POST /api/cv/extract for the Ops Dashboard."""

from __future__ import annotations

import time

from flask import Blueprint, current_app, g, jsonify, request

from config import Config
from services import evaluator_service, llm_service
from services.llm_service import LLMConfigurationError, LLMError
from services.parser_service import ExtractionError, extract_document
from services.security import (
    CV_EXTENSIONS,
    UploadValidationError,
    auth_required,
    copy_to_temp,
    internal_or_jwt_required,
    session_or_jwt_required,
    temp_upload_dir,
    validate_upload,
)
from services.supabase_client import SupabaseNotConfigured, get_admin_client, unwrap

api_bp = Blueprint("api", __name__)

MIN_TEXT_CHARS = 20


def _health_payload() -> dict:
    return {
        "status": "ok",
        "service": "recruitify-ai-platform",
        "brand": Config.BRAND_NAME,
        "ai_configured": Config.is_ai_configured(),
        "research_configured": Config.is_research_configured(),
        "supabase_configured": Config.is_supabase_configured(),
    }


@api_bp.route("/health", methods=["GET"])
@api_bp.route("/api/health", methods=["GET"])
def health():
    return jsonify(_health_payload())


@api_bp.route("/api/me", methods=["GET"])
@session_or_jwt_required
def me():
    return jsonify(
        {
            "user": {
                "id": g.user["id"],
                "email": g.user.get("email"),
                "full_name": g.user.get("full_name"),
            },
            "role": g.role,
            "brand": Config.BRAND_NAME,
        }
    )


@api_bp.route("/api/cv/extract", methods=["POST", "OPTIONS"])
@internal_or_jwt_required
def cv_extract():
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return jsonify({"error": "Attach a CV file in the 'file' form field.", "code": "NO_FILE"}), 400

    if not Config.is_ai_configured():
        return (
            jsonify(
                {
                    "error": "CV auto-fill is not configured. Add GROQ_API_KEY to the AI platform environment.",
                    "code": "AI_NOT_CONFIGURED",
                }
            ),
            503,
        )

    try:
        meta = validate_upload(upload, CV_EXTENSIONS, Config.MAX_UPLOAD_MB, "CV")
    except UploadValidationError as exc:
        return jsonify({"error": str(exc), "code": "INVALID_UPLOAD"}), 400

    extraction_log: dict | None = None
    try:
        with temp_upload_dir() as tmp:
            path = copy_to_temp(upload, tmp, meta["extension"])
            try:
                parsed = extract_document(path, meta["original_name"], meta["mime_type"])
            except ExtractionError as exc:
                return jsonify({"error": str(exc), "code": "EXTRACTION_FAILED"}), 422

            if parsed["char_count"] < MIN_TEXT_CHARS:
                return (
                    jsonify(
                        {
                            "error": "No readable text was found in this file. Try a clearer PDF, DOCX, TXT or image.",
                            "code": "NO_TEXT",
                        }
                    ),
                    422,
                )

            try:
                fields = evaluator_service.extract_cv_fields(parsed["text"], meta["original_name"])
            except LLMConfigurationError as exc:
                return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
            except LLMError as exc:
                return jsonify({"error": str(exc), "code": "AI_ERROR"}), 502

            extraction_log = {
                "filename": meta["original_name"],
                "file_type": meta["extension"],
                "mime_type": meta["mime_type"],
                "extraction_method": parsed["extraction_method"],
                "ocr_triggered": bool(parsed["ocr_triggered"]),
                "char_count": int(parsed["char_count"]),
                "duration_ms": int(parsed["duration_ms"]),
                "warnings": list(parsed["warnings"]),
            }

        # Best-effort diagnostic record. The extraction result is still useful if
        # the log insert fails (for example, during a quick local test).
        try:
            admin = get_admin_client()
            unwrap(
                admin.table("extraction_logs")
                .insert(
                    {
                        "jd_source": "Operations Dashboard CV Auto-Fill",
                        "cv_filename": meta["original_name"],
                        "mime_type": meta["mime_type"],
                        "extraction_method": parsed["extraction_method"],
                        "ocr_triggered": bool(parsed["ocr_triggered"]),
                        "char_count": int(parsed["char_count"]),
                        "duration_ms": int(parsed["duration_ms"]),
                        "warnings": parsed["warnings"],
                    }
                )
                .execute()
            )
        except Exception as exc:
            current_app.logger.info("CV auto-fill extraction log was not saved: %s", type(exc).__name__)
            extraction_log["warnings"].append("Diagnostic log was not saved to the database.")
    except SupabaseNotConfigured:
        extraction_log = extraction_log or {"warnings": ["Diagnostic log was not saved: database is not configured."]}
    except Exception:
        current_app.logger.exception("CV extraction failed.")
        return jsonify({"error": "The CV could not be processed. Please try again.", "code": "EXTRACTION_FAILED"}), 500

    response = {**fields, "extraction_log": extraction_log}
    return jsonify(response)


@api_bp.route("/api/extract-text", methods=["POST"])
@internal_or_jwt_required
def extract_text():
    """Read plain text from an uploaded CV or JD file (PDF, DOCX, TXT, JPG, JPEG, PNG, WEBP)."""
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return jsonify({"error": "Attach a file in the 'file' form field.", "code": "NO_FILE"}), 400
    try:
        meta = validate_upload(upload, CV_EXTENSIONS, Config.MAX_UPLOAD_MB, "Document")
    except UploadValidationError as exc:
        return jsonify({"error": str(exc), "code": "INVALID_UPLOAD"}), 400

    try:
        with temp_upload_dir() as tmp:
            path = copy_to_temp(upload, tmp, meta["extension"])
            try:
                parsed = extract_document(path, meta["original_name"], meta["mime_type"])
            except ExtractionError as exc:
                return jsonify({"error": str(exc), "code": "EXTRACTION_FAILED"}), 422
    except Exception:
        current_app.logger.exception("Text extraction failed.")
        return jsonify({"error": "The file could not be processed. Please try again.", "code": "EXTRACTION_FAILED"}), 500

    if parsed["char_count"] < MIN_TEXT_CHARS:
        return (
            jsonify(
                {
                    "error": "No readable text was found in this file. Try a clearer PDF, DOCX, TXT or image.",
                    "code": "NO_TEXT",
                }
            ),
            422,
        )

    return jsonify(
        {
            "text": parsed["text"],
            "filename": meta["original_name"],
            "file_type": meta["extension"],
            "mime_type": meta["mime_type"],
            "extraction_method": parsed["extraction_method"],
            "ocr_triggered": bool(parsed["ocr_triggered"]),
            "char_count": int(parsed["char_count"]),
            "warnings": list(parsed["warnings"]),
        }
    )
