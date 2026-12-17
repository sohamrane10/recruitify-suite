"""Landing page and staff operations console."""

from __future__ import annotations

from flask import Blueprint, current_app, redirect, render_template, url_for

from services.security import auth_required
from services.supabase_client import SupabaseNotConfigured, get_admin_client, unwrap

pages_bp = Blueprint("pages", __name__)


@pages_bp.route("/")
def landing():
    return render_template("landing.html", standalone=True)


@pages_bp.route("/dashboard")
@auth_required
def dashboard():
    kpis = {"active_jobs": 0, "total_screened": 0, "average_score": 0.0}
    recent_jobs: list[dict] = []
    recent_screenings: list[dict] = []
    data_error = None

    try:
        admin = get_admin_client()
        jobs = unwrap(
            admin.table("jobs")
            .select("id,role_title,company_name,location,status,created_at")
            .order("created_at", desc=True)
            .execute()
        ) or []
        screenings = unwrap(
            admin.table("screening_results")
            .select("id,candidate_name,filename,overall_score,category,recommendation,created_at,job_id")
            .order("created_at", desc=True)
            .execute()
        ) or []

        job_map = {str(job.get("id")): job for job in jobs}
        scores = []
        for row in screenings:
            try:
                scores.append(float(row.get("overall_score")))
            except (TypeError, ValueError):
                continue

        kpis = {
            "active_jobs": sum(1 for job in jobs if job.get("status") == "Active"),
            "total_screened": len(screenings),
            "average_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
        }
        recent_jobs = jobs[:5]
        for row in screenings[:5]:
            item = dict(row)
            job = job_map.get(str(row.get("job_id"))) if row.get("job_id") else None
            item["job_title"] = job.get("role_title") if job else "Custom JD"
            item["company_name"] = job.get("company_name") if job else ""
            recent_screenings.append(item)
    except SupabaseNotConfigured:
        data_error = "Database access is not configured. Add the Supabase service keys to the AI platform environment."
    except Exception:
        current_app.logger.exception("Dashboard data load failed.")
        data_error = "Could not load live metrics. Check the database connection and migrations."

    return render_template(
        "dashboard.html",
        kpis=kpis,
        recent_jobs=recent_jobs,
        recent_screenings=recent_screenings,
        data_error=data_error,
    )


@pages_bp.route("/settings")
@auth_required
def settings():
    return redirect(url_for("pages.dashboard") + "#profile")
