"""AI Job Architect: enrichment, deterministic generation and job result view."""

from __future__ import annotations

from datetime import datetime, timezone

from flask import Blueprint, abort, current_app, g, jsonify, render_template, request, url_for

from config import Config
from services import llm_service, research_service
from services.llm_service import LLMConfigurationError, LLMError
from services.research_service import ResearchError
from services.security import auth_required, sanitize_html
from services.supabase_client import SupabaseNotConfigured, get_admin_client, unwrap

jobs_bp = Blueprint("jobs", __name__)

REQUIRED_JD_SECTIONS = (
    "Role Overview",
    "Responsibilities",
    "Required Stack",
    "Nice-to-Have",
    "Compensation & Reporting",
    "Culture & Benefits",
    "How to Apply",
)

JOB_ARCHITECT_SYSTEM_PROMPT = f"""
You are {Config.BRAND_NAME}'s employer-brand architect and technical copywriter. You turn a hiring
mandate into three ready-to-publish assets. Return ONLY one valid JSON object with exactly
these string keys: "jd_html", "outreach_email", "linkedin_post".

1) jd_html: clean, semantic, ready-to-publish HTML. Use an <h1> for the role title and then
   these exact <h2> sections in this order:
   Role Overview, Responsibilities, Required Stack, Nice-to-Have, Compensation & Reporting,
   Culture & Benefits, How to Apply.
   Use <p>, <ul>, <li>, <strong> only. No inline styles, no scripts, no images, no links with
   invented URLs, no markdown fences. Make it specific to the supplied mandate.
   Required Stack must be grounded in the supplied tech stack and deliverables.
   Nice-to-Have should be plausible adjacent skills, clearly framed as optional.
   Compensation & Reporting must state only the supplied salary range and reporting line. If a
   value is missing, say it is not disclosed and will be discussed during the process.
   Culture & Benefits must use only the company summary/research supplied. If the summary is
   "NOT_PROVIDED", do not invent history, culture, benefits, funding, size or clients; say that
   details will be shared during the hiring process.
   How to Apply must say: "Apply through {Config.BRAND_NAME} or reply to this posting." Do not
   invent contact emails, phone numbers or application URLs.

2) outreach_email: a cold outreach email for a passive candidate. Start with "Subject: ...".
   Keep it 120-180 words, personal and specific, with a clear low-friction call to action.
   Sign as "{Config.BRAND_NAME} Talent Team". Do not invent facts beyond the inputs.

3) linkedin_post: an engagement-optimized LinkedIn post, 120-180 words, with a strong hook,
   role highlights, a clear call to action and 3-5 relevant hashtags. Do not invent facts.

STRICT RULES:
- Never fabricate company history, benefits, funding, client names, salary figures, contact
  details or URLs. Unknown details must be omitted or described as not disclosed.
- Write in professional, inclusive, plain English. Avoid empty hype and cliches.
- The outgoing JSON must contain only valid JSON, no markdown fences or commentary.
""".strip()


def _clean_text(value, max_len: int = 4000) -> str:
    return " ".join(str(value or "").split())[:max_len]


def _clean_long_text(value, max_len: int = 4000) -> str:
    text = str(value or "").replace("\x00", "").strip()
    return text[:max_len]


def _parse_tech_stack(value) -> list[str]:
    if isinstance(value, list):
        raw_items = value
    else:
        raw_items = str(value or "").replace("\n", ",").split(",")
    seen: set[str] = set()
    result: list[str] = []
    for item in raw_items:
        text = _clean_text(item, 60)
        key = text.lower()
        if text and key not in seen:
            seen.add(key)
            result.append(text)
        if len(result) >= 30:
            break
    return result


def _validate_payload(payload: dict) -> tuple[dict, dict]:
    fields: dict[str, str] = {}
    role_title = _clean_text(payload.get("role_title"), 180)
    company_name = _clean_text(payload.get("company_name"), 180)
    company_summary = _clean_long_text(payload.get("company_summary"), 4000)
    salary_range = _clean_text(payload.get("salary_range"), 180)
    reporting_line = _clean_text(payload.get("reporting_line"), 180)
    location = _clean_text(payload.get("location"), 180)
    seniority = _clean_text(payload.get("seniority"), 100)
    key_deliverables = _clean_long_text(payload.get("key_deliverables"), 4000)
    tech_stack = _parse_tech_stack(payload.get("tech_stack"))

    if not role_title:
        fields["role_title"] = "Role title is required."
    if not company_name:
        fields["company_name"] = "Company name is required."
    return (
        {
            "role_title": role_title,
            "company_name": company_name,
            "company_summary": company_summary,
            "salary_range": salary_range,
            "tech_stack": tech_stack,
            "reporting_line": reporting_line,
            "location": location,
            "seniority": seniority,
            "key_deliverables": key_deliverables,
        },
        fields,
    )


def _mandate_prompt(data: dict) -> str:
    summary = data["company_summary"] or "NOT_PROVIDED"
    deliverables = data["key_deliverables"] or "Not separately specified; infer reasonable deliverables only from the role title, seniority and stack."
    lines = [
        f"Brand: {Config.BRAND_NAME}",
        f"Role title: {data['role_title']}",
        f"Company name: {data['company_name']}",
        f"Company summary / research: {summary}",
        f"Salary range: {data['salary_range'] or 'Not disclosed'}",
        f"Tech stack: {', '.join(data['tech_stack']) if data['tech_stack'] else 'Not specified'}",
        f"Reporting line: {data['reporting_line'] or 'Not disclosed'}",
        f"Location: {data['location'] or 'Not disclosed'}",
        f"Seniority: {data['seniority'] or 'Not specified'}",
        f"Key deliverables: {deliverables}",
        "",
        "Create the JSON object with jd_html, outreach_email and linkedin_post now.",
    ]
    return "\n".join(lines)


def _mandate_shape_valid(data: dict) -> bool:
    if not isinstance(data, dict):
        return False
    html = data.get("jd_html")
    outreach = data.get("outreach_email")
    linkedin = data.get("linkedin_post")
    if not all(isinstance(v, str) and v.strip() for v in (html, outreach, linkedin)):
        return False
    section_hits = sum(1 for section in REQUIRED_JD_SECTIONS if section.lower() in html.lower())
    return len(html) >= 200 and section_hits >= 6 and len(outreach.strip()) >= 60 and len(linkedin.strip()) >= 60


def _generate_mandate(data: dict) -> dict:
    prompt = _mandate_prompt(data)
    raw = llm_service.complete_json(
        JOB_ARCHITECT_SYSTEM_PROMPT,
        prompt,
        model=Config.GROQ_MODEL_DEEP,
        temperature=0.15,
        max_tokens=4096,
        timeout=(15, 150),
    )
    if not _mandate_shape_valid(raw):
        raw = llm_service.complete_json(
            JOB_ARCHITECT_SYSTEM_PROMPT,
            prompt
            + "\n\nIMPORTANT: Your previous answer did not include all three non-empty keys "
              "and the seven required <h2> sections. Return a complete JSON object now.",
            model=Config.GROQ_MODEL_DEEP,
            temperature=0.1,
            max_tokens=4096,
            timeout=(15, 150),
        )
    if not _mandate_shape_valid(raw):
        raise LLMError("The AI could not produce a complete job description, outreach email and LinkedIn post.")

    jd_html = sanitize_html(raw.get("jd_html"))
    if len(jd_html) < 120:
        raise LLMError("The generated job description was empty after sanitization.")

    return {
        "jd_html": jd_html,
        "outreach_email": str(raw.get("outreach_email") or "").strip()[:12000],
        "linkedin_post": str(raw.get("linkedin_post") or "").strip()[:6000],
    }


def _enrich_company(data: dict) -> tuple[str, bool, dict]:
    """Return company_summary, enrichment_used, enrichment_sources."""
    if data["company_summary"]:
        return (
            data["company_summary"],
            False,
            {
                "provider": "perplexity",
                "status": "not_requested",
                "reason": "Company summary supplied by the user.",
            },
        )

    if not Config.is_research_configured():
        return (
            "",
            False,
            {
                "provider": "perplexity",
                "status": "skipped",
                "reason": "PERPLEXITY_API_KEY is not configured.",
            },
        )

    try:
        research = research_service.research_company(data["company_name"], data["role_title"])
        sources = {"provider": "perplexity", "status": "used"}
        sources.update(research)
        return research["summary"], True, sources
    except ResearchError as exc:
        current_app.logger.info("Company research skipped: %s", exc)
        return (
            "",
            False,
            {
                "provider": "perplexity",
                "status": "failed",
                "error": str(exc)[:300],
                "attempted_at": datetime.now(timezone.utc).isoformat(),
            },
        )
    except Exception:
        current_app.logger.exception("Unexpected company research failure.")
        return (
            "",
            False,
            {
                "provider": "perplexity",
                "status": "failed",
                "error": "Unexpected research error.",
                "attempted_at": datetime.now(timezone.utc).isoformat(),
            },
        )


def enrichment_notice(job: dict) -> str:
    sources = job.get("enrichment_sources") if isinstance(job.get("enrichment_sources"), dict) else {}
    status = sources.get("status")
    if job.get("enrichment_used") or status == "used":
        return "Live company research from Perplexity Sonar was added to this mandate."
    if status == "skipped":
        return "Company summary was left blank. Live company research is not configured, so this mandate was generated from your inputs for review."
    if status == "failed":
        return "Live company research was unavailable. This mandate was generated from your inputs; add a company summary and regenerate for richer culture copy."
    return ""


@jobs_bp.route("/create", methods=["GET"])
@auth_required
def create_page():
    return render_template(
        "create.html",
        research_configured=Config.is_research_configured(),
    )


@jobs_bp.route("/create", methods=["POST"])
@auth_required
def create_submit():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Send the mandate as a JSON object.", "code": "INVALID_BODY"}), 400

    data, field_errors = _validate_payload(payload)
    if field_errors:
        return jsonify({"error": "Please fix the highlighted fields.", "code": "VALIDATION_ERROR", "fields": field_errors}), 400

    if not Config.is_ai_configured():
        return (
            jsonify(
                {
                    "error": "Job generation is not configured. Add GROQ_API_KEY to the AI platform environment.",
                    "code": "AI_NOT_CONFIGURED",
                }
            ),
            503,
        )

    summary, enrichment_used, enrichment_sources = _enrich_company(data)

    try:
        generated = _generate_mandate({**data, "company_summary": summary})
    except LLMConfigurationError as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except LLMError as exc:
        return jsonify({"error": str(exc), "code": "AI_ERROR"}), 502

    row = {
        "created_by": g.user["id"],
        "role_title": data["role_title"],
        "company_name": data["company_name"],
        "company_summary": summary or None,
        "salary_range": data["salary_range"] or None,
        "tech_stack": data["tech_stack"],
        "reporting_line": data["reporting_line"] or None,
        "location": data["location"] or None,
        "jd_html": generated["jd_html"],
        "outreach_email": generated["outreach_email"],
        "linkedin_post": generated["linkedin_post"],
        "enrichment_used": enrichment_used,
        "enrichment_sources": enrichment_sources,
        "status": "Active",
    }

    try:
        admin = get_admin_client()
        inserted = unwrap(admin.table("jobs").insert(row).execute()) or []
    except SupabaseNotConfigured:
        return jsonify({"error": "Database access is not configured on the AI platform.", "code": "DB_NOT_CONFIGURED"}), 503
    except Exception:
        current_app.logger.exception("Could not save generated job.")
        return jsonify({"error": "The mandate was generated but could not be saved. Please try again.", "code": "DB_ERROR"}), 500

    if not inserted:
        return jsonify({"error": "The mandate was generated but no job record was returned.", "code": "DB_ERROR"}), 500

    job_id = inserted[0].get("id")
    notice = enrichment_notice(inserted[0])
    return jsonify(
        {
            "ok": True,
            "id": job_id,
            "redirect_url": url_for("jobs.job_result", job_id=job_id),
            "enrichment_used": enrichment_used,
            "notice": notice,
        }
    ), 201


@jobs_bp.route("/jobs/<uuid:job_id>", methods=["GET"])
@auth_required
def job_result(job_id):
    try:
        admin = get_admin_client()
        rows = unwrap(admin.table("jobs").select("*").eq("id", str(job_id)).limit(1).execute()) or []
    except SupabaseNotConfigured:
        abort(503)
    except Exception:
        current_app.logger.exception("Could not load job %s", job_id)
        abort(500)

    if not rows:
        abort(404)
    job = rows[0]
    job_payload = {
        "role_title": job.get("role_title") or "",
        "company_name": job.get("company_name") or "",
        "jd_html": job.get("jd_html") or "",
        "outreach_email": job.get("outreach_email") or "",
        "linkedin_post": job.get("linkedin_post") or "",
    }
    return render_template(
        "result.html",
        job=job,
        job_payload=job_payload,
        enrichment_notice=enrichment_notice(job),
    )
