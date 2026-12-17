"""Staff authentication backed by Supabase Auth and authorization tables."""

from __future__ import annotations

import re

from flask import Blueprint, current_app, jsonify, make_response, redirect, render_template, request, url_for

from config import Config
from services.security import (
    apply_session_cookies,
    clear_session_cookies,
    resolve_session_from_request,
)
from services.supabase_client import (
    SupabaseNotConfigured,
    new_auth_client,
    resolve_staff_role,
)

auth_bp = Blueprint("auth", __name__)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _wants_json() -> bool:
    return request.is_json or "application/json" in request.headers.get("Accept", "")


def _payload() -> dict:
    if request.is_json:
        return request.get_json(silent=True) or {}
    return request.form.to_dict()


def _safe_next(value) -> str | None:
    if not isinstance(value, str):
        return None
    candidate = value.strip()
    if candidate.startswith("/") and not candidate.startswith("//") and "\\" not in candidate:
        return candidate[:500]
    return None


@auth_bp.route("/login", methods=["GET"])
def login():
    if resolve_session_from_request():
        target = _safe_next(request.args.get("next")) or url_for("pages.dashboard")
        return redirect(target)
    return render_template(
        "login.html",
        standalone=True,
        next=request.args.get("next", ""),
    )


@auth_bp.route("/login", methods=["POST"])
def login_post():
    payload = _payload()
    email = str(payload.get("email") or "").strip().lower()
    password = str(payload.get("password") or "")
    next_url = _safe_next(payload.get("next"))

    if not EMAIL_RE.match(email) or not password:
        return jsonify({"error": "Enter a valid email address and password.", "code": "INVALID_INPUT"}), 400
    if len(email) > 320 or len(password) > 200:
        return jsonify({"error": "Email or password is too long.", "code": "INVALID_INPUT"}), 400

    if not Config.is_supabase_configured():
        return (
            jsonify(
                {
                    "error": "Supabase is not configured on the AI platform. Add the Supabase keys to the service environment.",
                    "code": "AUTH_NOT_CONFIGURED",
                }
            ),
            503,
        )

    try:
        client = new_auth_client()
        response = client.auth.sign_in_with_password({"email": email, "password": password})
        session = getattr(response, "session", None)
        user = getattr(response, "user", None)
    except Exception as exc:
        current_app.logger.info("Login failed: %s", type(exc).__name__)
        return jsonify({"error": "Invalid email or password.", "code": "INVALID_CREDENTIALS"}), 401

    if session is None or user is None:
        return jsonify({"error": "Invalid email or password.", "code": "INVALID_CREDENTIALS"}), 401

    try:
        role = resolve_staff_role(str(user.id), email, link_pending=True)
    except Exception:
        current_app.logger.exception("Staff role lookup failed during login.")
        return jsonify({"error": "Could not verify staff access. Please try again.", "code": "AUTH_ERROR"}), 503

    if not role:
        try:
            client.auth.sign_out()
        except Exception:
            pass
        return (
            jsonify(
                {
                    "error": "This account is not an authorized Recruitify staff member. Ask a master to add your email.",
                    "code": "NOT_AUTHORIZED",
                }
            ),
            403,
        )

    response = jsonify(
        {
            "ok": True,
            "role": role,
            "redirect": next_url or url_for("pages.dashboard"),
        }
    )
    return apply_session_cookies(
        response,
        session.access_token,
        getattr(session, "refresh_token", "") or "",
        getattr(session, "expires_in", None),
    )


@auth_bp.route("/signup", methods=["POST"])
def signup():
    payload = _payload()
    email = str(payload.get("email") or "").strip().lower()
    password = str(payload.get("password") or "")
    full_name = re.sub(r"\s+", " ", str(payload.get("full_name") or "")).strip()[:120]

    if not EMAIL_RE.match(email):
        return jsonify({"error": "Enter a valid email address.", "code": "INVALID_INPUT"}), 400
    if len(password) < 8:
        return jsonify({"error": "Use a password with at least 8 characters.", "code": "WEAK_PASSWORD"}), 400
    if len(password) > 200:
        return jsonify({"error": "Password is too long.", "code": "INVALID_INPUT"}), 400

    if not Config.is_supabase_configured():
        return (
            jsonify(
                {
                    "error": "Supabase is not configured on the AI platform. Add the Supabase keys to the service environment.",
                    "code": "AUTH_NOT_CONFIGURED",
                }
            ),
            503,
        )

    try:
        client = new_auth_client()
        response = client.auth.sign_up(
            {
                "email": email,
                "password": password,
                "options": {"data": {"full_name": full_name or email.split("@")[0]}},
            }
        )
        user = getattr(response, "user", None)
        session = getattr(response, "session", None)
    except Exception as exc:
        current_app.logger.info("Signup failed: %s", type(exc).__name__)
        return (
            jsonify(
                {
                    "error": "Could not create the account. The email may already be registered, or the password is too weak.",
                    "code": "SIGNUP_FAILED",
                }
            ),
            400,
        )

    if user is None:
        return jsonify({"error": "Could not create the account. Please try again.", "code": "SIGNUP_FAILED"}), 400

    try:
        role = resolve_staff_role(str(user.id), email, link_pending=True)
    except Exception:
        current_app.logger.exception("Staff role lookup failed during signup.")
        role = None

    if session is None:
        return (
            jsonify(
                {
                    "ok": True,
                    "requires_confirmation": True,
                    "message": (
                        "Account created. Check your email to confirm it, then sign in. "
                        "Staff access also requires an active authorization from a master."
                    ),
                }
            ),
            202,
        )

    if not role:
        try:
            client.auth.sign_out()
        except Exception:
            pass
        return (
            jsonify(
                {
                    "error": (
                        "Your account was created, but this email is not authorized for staff access. "
                        "Ask a master to add you, then sign in."
                    ),
                    "code": "NOT_AUTHORIZED",
                }
            ),
            403,
        )

    response = jsonify(
        {
            "ok": True,
            "role": role,
            "redirect": _safe_next(payload.get("next")) or url_for("pages.dashboard"),
        }
    )
    apply_session_cookies(
        response,
        session.access_token,
        getattr(session, "refresh_token", "") or "",
        getattr(session, "expires_in", None),
    )
    response.status_code = 201
    return response


@auth_bp.route("/logout", methods=["GET", "POST"])
def logout():
    if _wants_json() or request.is_json:
        response = jsonify({"ok": True})
    else:
        response = make_response(redirect(url_for("pages.landing")))
    return clear_session_cookies(response)
