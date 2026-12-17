"""Multi-format CV screening, leaderboard, candidate detail and recruiter notes."""

from __future__ import annotations

import os
import time
import uuid

from flask import Blueprint, abort, current_app, g, jsonify, render_template, request, url_for

from config import Config, WEIGHT_LABELS
from services import evaluator_service, llm_service
from services.llm_service import LLMConfigurationError, LLMError
from services.parser_service import ExtractionError, extract_document
from services.security import (
    CV_EXTENSIONS,
    JD_EXTENSIONS,
    UploadValidationError,
    auth_required,
    copy_to_temp,
    strip_html,
    temp_upload_dir,
    validate_upload,
)
from services.supabase_client import SupabaseNotConfigured, get_admin_client, unwrap

screening_bp = Blueprint("screening", __name__)

MIN_TEXT_CHARS = 20


def _fallback_method(extension: str) -> str:
    return {"pdf": "pypdf", "docx": "python-docx", "txt": "plaintext"}.get(extension, "groq-vision-ocr")


def _extract_extension(filename: str) -> str:
    return os.path.splitext(filename or "")[1].lower().lstrip(".")


def _as_bool(value) -> bool:
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in {"1", "true", "yes", "on"}


def _valid_uuid(value: str) -> str | None:
    try:
        return str(uuid.UUID(str(value).strip()))
    except (ValueError, AttributeError, TypeError):
        return None


@screening_bp.route("/screen", methods=["GET"])
@auth_required
def screen_page():
    jobs: list[dict] = []
    page_error = None
    try:
        admin = get_admin_client()
        jobs = unwrap(
            admin.table("jobs")
            .select("id,role_title,company_name,status,created_at")
            .order("created_at", desc=True)
            .execute()
        ) or []
    except SupabaseNotConfigured:
        page_error = "Database access is not configured. Add the Supabase service keys to the AI platform environment."
    except Exception:
        current_app.logger.exception("Could not load jobs for screening page.")
        page_error = "Could not load existing jobs. You can still paste a custom job description."

    return render_template("screen.html", jobs=jobs, page_error=page_error)


@screening_bp.route("/screen", methods=["POST"])
@auth_required
def run_screening():
    if not Config.is_ai_configured():
        return (
            jsonify(
                {
                    "error": "CV screening is not configured. Add GROQ_API_KEY to the AI platform environment.",
                    "code": "AI_NOT_CONFIGURED",
                }
            ),
            503,
        )

    try:
        admin = get_admin_client()
    except SupabaseNotConfigured:
        return jsonify({"error": "Database access is not configured on the AI platform.", "code": "DB_NOT_CONFIGURED"}), 503

    job_id_raw = (request.form.get("job_id") or "").strip()
    custom_text = (request.form.get("custom_jd") or "").strip()
    jd_file = request.files.get("jd_file")
    uploads = [f for f in request.files.getlist("cvs") if f and f.filename]

    if not uploads:
        return jsonify({"error": "Add at least one CV file to screen.", "code": "NO_FILES"}), 400
    if len(uploads) > Config.MAX_BATCH_FILES:
        return (
            jsonify(
                {
                    "error": f"A batch can contain at most {Config.MAX_BATCH_FILES} CVs. Split the upload into smaller batches.",
                    "code": "TOO_MANY_FILES",
                }
            ),
            400,
        )

    result_ids: list[str] = []
    errors: list[dict] = []

    try:
        with temp_upload_dir() as tmp:
            # -----------------------------------------------------------------
            # Resolve the job description (existing job or custom paste/upload)
            # -----------------------------------------------------------------
            jd_text = ""
            jd_source = ""
            jd_job_id = None

            if job_id_raw:
                jd_job_id = _valid_uuid(job_id_raw)
                if not jd_job_id:
                    return jsonify({"error": "The selected job ID is not valid.", "code": "INVALID_JOB"}), 400
                try:
                    rows = unwrap(
                        admin.table("jobs")
                        .select("id,role_title,company_name,jd_html")
                        .eq("id", jd_job_id)
                        .limit(1)
                        .execute()
                    ) or []
                except Exception:
                    current_app.logger.exception("Could not load selected job.")
                    return jsonify({"error": "Could not load the selected job.", "code": "DB_ERROR"}), 500
                if not rows:
                    return jsonify({"error": "The selected job was not found.", "code": "JOB_NOT_FOUND"}), 404
                job = rows[0]
                jd_text = strip_html(job.get("jd_html"))
                jd_source = f"{job.get('role_title') or 'Job'} at {job.get('company_name') or 'Company'}"
                if len(jd_text) < 30:
                    return jsonify({"error": "The selected job has no usable job description text.", "code": "EMPTY_JD"}), 422
            else:
                if jd_file and jd_file.filename:
                    meta = validate_upload(jd_file, JD_EXTENSIONS, Config.MAX_UPLOAD_MB, "Job description")
                    path = copy_to_temp(jd_file, tmp, meta["extension"])
                    try:
                        parsed_jd = extract_document(path, meta["original_name"], meta["mime_type"])
                    except ExtractionError as exc:
                        return jsonify({"error": f"Could not read the job description file: {exc}", "code": "JD_PARSE_FAILED"}), 422
                    jd_text = (parsed_jd.get("text") or "").strip()
                    jd_source = f"Custom JD ({meta['original_name']})"
                elif custom_text:
                    jd_text = custom_text
                    jd_source = "Custom JD (pasted)"
                else:
                    return (
                        jsonify(
                            {
                                "error": "Select an existing job, paste a job description, or upload a JD file.",
                                "code": "NO_JD",
                            }
                        ),
                        400,
                    )
                if len(jd_text) < 30:
                    return (
                        jsonify(
                            {
                                "error": "The custom job description is too short. Add at least a few lines of requirements.",
                                "code": "EMPTY_JD",
                            }
                        ),
                        422,
                    )

            # -----------------------------------------------------------------
            # Validate and stage every CV before processing
            # -----------------------------------------------------------------
            prepared = []
            for upload in uploads:
                raw_name = os.path.basename((upload.filename or "").replace("\\", "/")) or "CV"
                meta = validate_upload(upload, CV_EXTENSIONS, Config.MAX_UPLOAD_MB, f"CV '{raw_name}'")
                path = copy_to_temp(upload, tmp, meta["extension"])
                prepared.append((meta, path))

            # -----------------------------------------------------------------
            # Extract, log, evaluate and persist each CV
            # -----------------------------------------------------------------
            for meta, path in prepared:
                filename = meta["original_name"]
                extension = meta["extension"]
                mime_type = meta["mime_type"]
                started = time.perf_counter()

                try:
                    try:
                        parsed = extract_document(path, filename, mime_type)
                    except ExtractionError as exc:
                        message = str(exc)[:400]
                        try:
                            unwrap(
                                admin.table("extraction_logs")
                                .insert(
                                    {
                                        "jd_source": jd_source,
                                        "cv_filename": filename,
                                        "mime_type": mime_type,
                                        "extraction_method": _fallback_method(extension),
                                        "ocr_triggered": extension in {"png", "jpg", "jpeg", "webp"},
                                        "char_count": 0,
                                        "duration_ms": int((time.perf_counter() - started) * 1000),
                                        "warnings": [message],
                                    }
                                )
                                .execute()
                            )
                        except Exception:
                            current_app.logger.exception("Could not write failed extraction log.")
                        errors.append({"filename": filename, "error": message})
                        continue

                    log_row = {
                        "jd_source": jd_source,
                        "cv_filename": filename,
                        "mime_type": mime_type,
                        "extraction_method": parsed["extraction_method"],
                        "ocr_triggered": bool(parsed["ocr_triggered"]),
                        "char_count": int(parsed["char_count"]),
                        "duration_ms": int(parsed["duration_ms"]),
                        "warnings": parsed["warnings"],
                    }
                    log_rows = unwrap(admin.table("extraction_logs").insert(log_row).execute()) or []
                    log_id = log_rows[0]["id"] if log_rows else None

                    if parsed["char_count"] < MIN_TEXT_CHARS:
                        errors.append(
                            {
                                "filename": filename,
                                "error": "No readable text was extracted. If this is a scanned PDF, configure Groq Vision OCR and retry.",
                            }
                        )
                        continue

                    try:
                        evaluation = evaluator_service.evaluate_candidate(jd_text, parsed["text"], filename)
                    except LLMConfigurationError as exc:
                        errors.append({"filename": filename, "error": str(exc)[:300]})
                        continue
                    except LLMError as exc:
                        errors.append({"filename": filename, "error": str(exc)[:300]})
                        continue
                    except Exception:
                        current_app.logger.exception("Evaluation failed for %s", filename)
                        errors.append({"filename": filename, "error": "AI evaluation failed for this CV."})
                        continue

                    screening_row = {
                        "job_id": jd_job_id,
                        "candidate_name": evaluation["candidate_name"],
                        "filename": filename,
                        "file_type": extension,
                        "extracted_text": parsed["text"],
                        "overall_score": evaluation["overall_score"],
                        "category": evaluation["category"],
                        "recommendation": evaluation["recommendation"],
                        "executive_summary": evaluation["executive_summary"],
                        "match_reasoning": evaluation["match_reasoning"],
                        "requirement_saturation_pct": evaluation["requirement_saturation_pct"],
                        "career_snapshot": evaluation["career_snapshot"],
                        "ats_analysis": evaluation["ats_analysis"],
                        "ai_content_check": evaluation["ai_content_check"],
                        "skill_buckets": evaluation["skill_buckets"],
                        "interview_script": evaluation["interview_script"],
                        "psychometrics": evaluation["psychometrics"],
                        "score_weights": evaluation["score_weights"],
                        "created_by": g.user["id"],
                    }
                    try:
                        inserted = unwrap(admin.table("screening_results").insert(screening_row).execute()) or []
                    except Exception:
                        current_app.logger.exception("Could not save screening result for %s", filename)
                        errors.append({"filename": filename, "error": "The evaluation could not be saved."})
                        continue

                    if not inserted:
                        errors.append({"filename": filename, "error": "No screening record was returned."})
                        continue

                    screening_id = inserted[0]["id"]
                    if log_id:
                        try:
                            unwrap(
                                admin.table("extraction_logs")
                                .update({"screening_id": screening_id})
                                .eq("id", log_id)
                                .execute()
                            )
                        except Exception:
                            current_app.logger.exception("Could not link extraction log %s", log_id)

                    result_ids.append(str(screening_id))
                except Exception:
                    current_app.logger.exception("Unexpected failure while processing %s", filename)
                    errors.append({"filename": filename, "error": "Processing failed due to an internal error."})

    except UploadValidationError as exc:
        return jsonify({"error": str(exc), "code": "INVALID_UPLOAD"}), 400
    except SupabaseNotConfigured:
        return jsonify({"error": "Database access is not configured on the AI platform.", "code": "DB_NOT_CONFIGURED"}), 503
    except Exception:
        current_app.logger.exception("Screening batch failed before completion.")
        return jsonify({"error": "The screening batch could not be completed. Please try again.", "code": "SCREENING_FAILED"}), 500

    if not result_ids:
        return (
            jsonify(
                {
                    "error": "No CVs could be screened. Review the details and try again.",
                    "code": "SCREENING_FAILED",
                    "errors": errors,
                }
            ),
            502,
        )

    warnings = [f"{item['filename']}: {item['error']}" for item in errors]
    return jsonify(
        {
            "ok": True,
            "screened": len(result_ids),
            "redirect_url": url_for("screening.batch_results", ids=",".join(result_ids)),
            "warnings": warnings,
            "errors": errors,
        }
    )


@screening_bp.route("/screen/results", methods=["GET"])
@auth_required
def batch_results():
    raw_ids = (request.args.get("ids") or "").strip()
    valid_ids: list[str] = []
    if raw_ids:
        for part in raw_ids.split(",")[:50]:
            parsed = _valid_uuid(part)
            if parsed and parsed not in valid_ids:
                valid_ids.append(parsed)

    results: list[dict] = []
    jobs_map: dict[str, dict] = {}
    logs: list[dict] = []
    data_error = None

    try:
        admin = get_admin_client()
        query = admin.table("screening_results").select("*")
        if raw_ids:
            if not valid_ids:
                results = []
            else:
                results = unwrap(query.in_("id", valid_ids).execute()) or []
        else:
            results = unwrap(
                admin.table("screening_results")
                .select("*")
                .order("created_at", desc=True)
                .limit(25)
                .execute()
            ) or []

        results = sorted(results, key=lambda row: float(row.get("overall_score") or 0), reverse=True)
        result_ids = [row["id"] for row in results if row.get("id")]
        job_ids = list({row["job_id"] for row in results if row.get("job_id")})

        if job_ids:
            jobs = unwrap(
                admin.table("jobs")
                .select("id,role_title,company_name,location")
                .in_("id", job_ids)
                .execute()
            ) or []
            jobs_map = {str(job["id"]): job for job in jobs}

        if result_ids:
            logs = unwrap(
                admin.table("extraction_logs")
                .select("*")
                .in_("screening_id", result_ids)
                .order("created_at", desc=True)
                .execute()
            ) or []
    except SupabaseNotConfigured:
        data_error = "Database access is not configured. Add the Supabase service keys to the AI platform environment."
    except Exception:
        current_app.logger.exception("Could not load screening results.")
        data_error = "Could not load screening results. Check the database connection and try again."

    return render_template(
        "screen_result.html",
        mode="batch",
        results=results,
        jobs_map=jobs_map,
        logs=logs,
        data_error=data_error,
        selected_ids=valid_ids,
    )


@screening_bp.route("/screen/results/<uuid:result_id>", methods=["GET"])
@auth_required
def result_detail(result_id):
    try:
        admin = get_admin_client()
        rows = unwrap(
            admin.table("screening_results").select("*").eq("id", str(result_id)).limit(1).execute()
        ) or []
        if not rows:
            abort(404)
        result = rows[0]

        job = None
        if result.get("job_id"):
            job_rows = unwrap(
                admin.table("jobs")
                .select("id,role_title,company_name,location,status")
                .eq("id", result["job_id"])
                .limit(1)
                .execute()
            ) or []
            job = job_rows[0] if job_rows else None

        notes = unwrap(
            admin.table("candidate_notes")
            .select("*")
            .eq("screening_id", str(result_id))
            .order("pinned", desc=True)
            .order("created_at", desc=True)
            .execute()
        ) or []
        logs = unwrap(
            admin.table("extraction_logs")
            .select("*")
            .eq("screening_id", str(result_id))
            .order("created_at", desc=True)
            .execute()
        ) or []
    except SupabaseNotConfigured:
        abort(503)
    except Exception:
        current_app.logger.exception("Could not load screening detail %s", result_id)
        abort(500)

    return render_template(
        "screen_result.html",
        mode="detail",
        result=result,
        job=job,
        notes=notes,
        logs=logs,
        weight_labels=WEIGHT_LABELS,
        current_user_id=g.user["id"],
    )


# ---------------------------------------------------------------------------
# Recruiter notes API
# ---------------------------------------------------------------------------
@screening_bp.route("/api/screenings/<uuid:screening_id>/notes", methods=["POST"])
@auth_required
def add_note(screening_id):
    payload = request.get_json(silent=True) or request.form.to_dict()
    note_text = str(payload.get("note_text") or "").strip()
    if not note_text:
        return jsonify({"error": "Write a note before saving.", "code": "EMPTY_NOTE"}), 400
    if len(note_text) > 4000:
        return jsonify({"error": "Notes are limited to 4000 characters.", "code": "NOTE_TOO_LONG"}), 400

    try:
        admin = get_admin_client()
        exists = unwrap(
            admin.table("screening_results").select("id").eq("id", str(screening_id)).limit(1).execute()
        ) or []
        if not exists:
            return jsonify({"error": "Screening result not found.", "code": "NOT_FOUND"}), 404

        rows = unwrap(
            admin.table("candidate_notes")
            .insert(
                {
                    "screening_id": str(screening_id),
                    "author_id": g.user["id"],
                    "note_text": note_text,
                    "pinned": _as_bool(payload.get("pinned", False)),
                }
            )
            .execute()
        ) or []
    except SupabaseNotConfigured:
        return jsonify({"error": "Database access is not configured.", "code": "DB_NOT_CONFIGURED"}), 503
    except Exception:
        current_app.logger.exception("Could not add note.")
        return jsonify({"error": "Could not save the note.", "code": "DB_ERROR"}), 500

    if not rows:
        return jsonify({"error": "The note was not saved.", "code": "DB_ERROR"}), 500
    return jsonify({"ok": True, "note": rows[0]}), 201


@screening_bp.route("/api/notes/<uuid:note_id>", methods=["PATCH"])
@auth_required
def update_note(note_id):
    payload = request.get_json(silent=True) or {}
    if "pinned" not in payload:
        return jsonify({"error": "Send the pinned value.", "code": "INVALID_INPUT"}), 400
    pinned = _as_bool(payload.get("pinned"))

    try:
        admin = get_admin_client()
        rows = unwrap(
            admin.table("candidate_notes")
            .update({"pinned": pinned})
            .eq("id", str(note_id))
            .execute()
        ) or []
    except SupabaseNotConfigured:
        return jsonify({"error": "Database access is not configured.", "code": "DB_NOT_CONFIGURED"}), 503
    except Exception:
        current_app.logger.exception("Could not update note %s", note_id)
        return jsonify({"error": "Could not update the note.", "code": "DB_ERROR"}), 500

    if not rows:
        return jsonify({"error": "Note not found.", "code": "NOT_FOUND"}), 404
    return jsonify({"ok": True, "note": rows[0]})


@screening_bp.route("/api/notes/<uuid:note_id>", methods=["DELETE"])
@auth_required
def delete_note(note_id):
    try:
        admin = get_admin_client()
        rows = unwrap(
            admin.table("candidate_notes")
            .select("id,author_id")
            .eq("id", str(note_id))
            .limit(1)
            .execute()
        ) or []
        if not rows:
            return jsonify({"error": "Note not found.", "code": "NOT_FOUND"}), 404
        if g.role != "master" and str(rows[0].get("author_id")) != str(g.user["id"]):
            return jsonify({"error": "You can only delete your own notes.", "code": "FORBIDDEN"}), 403
        unwrap(admin.table("candidate_notes").delete().eq("id", str(note_id)).execute())
    except SupabaseNotConfigured:
        return jsonify({"error": "Database access is not configured.", "code": "DB_NOT_CONFIGURED"}), 503
    except Exception:
        current_app.logger.exception("Could not delete note %s", note_id)
        return jsonify({"error": "Could not delete the note.", "code": "DB_ERROR"}), 500
    return jsonify({"ok": True})
