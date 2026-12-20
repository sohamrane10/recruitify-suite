"""Security helpers: JWT/session handling, upload validation and sanitization."""

from __future__ import annotations

import hmac
import logging
import os
import re
import tempfile
import uuid
from contextlib import contextmanager
from functools import wraps
from pathlib import Path
from typing import Iterable

import bleach
from flask import g, jsonify, redirect, request, url_for

from config import Config
from services.supabase_client import (
    SupabaseNotConfigured,
    new_auth_client,
    resolve_staff_role,
)

logger = logging.getLogger(__name__)

ACCESS_COOKIE = "rf_access"
REFRESH_COOKIE = "rf_refresh"

ALLOWED_TAGS = [
    "h1", "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "b", "i",
    "a", "br", "hr", "blockquote", "table", "thead", "tbody", "tr", "th", "td",
    "section", "article", "div", "span",
]
ALLOWED_ATTRIBUTES = {
    "a": ["href", "title"],
    "th": ["colspan", "rowspan"],
    "td": ["colspan", "rowspan"],
}
ALLOWED_PROTOCOLS = ["http", "https", "mailto"]

SCRIPT_STYLE_RE = re.compile(r"(?is)<(script|style)[^>]*>.*?</\1>")
HTML_COMMENT_RE = re.compile(r"(?s)<!--.*?-->")

MIME_BY_EXTENSION = {
    "pdf": {"application/pdf"},
    "docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip"},
    "txt": {"text/plain"},
    "png": {"image/png"},
    "jpg": {"image/jpeg", "image/jpg"},
    "jpeg": {"image/jpeg", "image/jpg"},
    "webp": {"image/webp"},
}
GENERIC_MIMES = {"", "application/octet-stream"}

CV_EXTENSIONS = {"pdf", "docx", "txt", "png", "jpg", "jpeg", "webp"}
JD_EXTENSIONS = {"pdf", "docx", "txt"}
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}


class AuthError(RuntimeError):
    """Raised when a token cannot be verified."""


class UploadValidationError(ValueError):
    """Raised when an uploaded file fails validation."""


# ---------------------------------------------------------------------------
# HTML sanitization
# ---------------------------------------------------------------------------
def sanitize_html(html: str | None) -> str:
    """Remove active content and keep only allow-listed semantic HTML."""
    if not html:
        return ""
    cleaned = SCRIPT_STYLE_RE.sub("", str(html))
    cleaned = HTML_COMMENT_RE.sub("", cleaned)
    return bleach.clean(
        cleaned,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        protocols=ALLOWED_PROTOCOLS,
        strip=True,
        strip_comments=True,
    ).strip()


def strip_html(html: str | None) -> str:
    """Convert JD HTML to readable plain text for evaluation prompts."""
    if not html:
        return ""
    without_blocks = SCRIPT_STYLE_RE.sub("", str(html))
    text = bleach.clean(without_blocks, tags=[], attributes={}, strip=True)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


# ---------------------------------------------------------------------------
# Upload validation and temp storage
# ---------------------------------------------------------------------------
def _extension(filename: str) -> str:
    return os.path.splitext(filename)[1].lower().lstrip(".")


def validate_upload(file_storage, allowed_extensions: Iterable[str], max_mb: int, label: str = "File"):
    """Validate extension, MIME type and size. Returns file metadata."""
    allowed = {e.lower() for e in allowed_extensions}
    original_name = os.path.basename((getattr(file_storage, "filename", "") or "").replace("\\", "/"))
    original_name = re.sub(r"[\x00-\x1f\x7f]", "", original_name).strip()
    if not original_name:
        raise UploadValidationError(f"{label} has no filename.")

    extension = _extension(original_name)
    if extension not in allowed:
        raise UploadValidationError(
            f"{label} type '.{extension or 'unknown'}' is not allowed. Allowed: "
            + ", ".join(sorted(allowed))
        )

    mime_type = (getattr(file_storage, "mimetype", "") or "").split(";")[0].strip().lower()
    allowed_mimes = MIME_BY_EXTENSION.get(extension, set())
    if mime_type not in GENERIC_MIMES and mime_type not in allowed_mimes:
        raise UploadValidationError(
            f"{label} content type '{mime_type}' does not match '.{extension}'."
        )

    try:
        stream = file_storage.stream
        stream.seek(0, os.SEEK_END)
        size = stream.tell()
        stream.seek(0)
    except Exception:
        data = file_storage.read()
        size = len(data)
        try:
            file_storage.stream.seek(0)
        except Exception:
            pass

    if size <= 0:
        raise UploadValidationError(f"{label} '{original_name}' is empty.")
    max_bytes = max_mb * 1024 * 1024
    if size > max_bytes:
        raise UploadValidationError(f"{label} '{original_name}' exceeds the {max_mb} MB limit.")
    if len(original_name) > 255:
        original_name = original_name[:255]

    return {
        "original_name": original_name,
        "extension": extension,
        "mime_type": mime_type or "application/octet-stream",
        "size": size,
    }


def copy_to_temp(file_storage, directory: str | Path, extension: str) -> Path:
    """Save an upload under a random UUID filename inside the given directory."""
    target = Path(directory) / f"{uuid.uuid4().hex}.{extension}"
    try:
        file_storage.stream.seek(0)
    except Exception:
        pass
    target.write_bytes(file_storage.read())
    return target


@contextmanager
def temp_upload_dir():
    """Create an isolated temporary directory and always remove it."""
    directory = tempfile.mkdtemp(prefix="recruitify_upload_")
    try:
        yield Path(directory)
    finally:
        import shutil

        shutil.rmtree(directory, ignore_errors=True)


# ---------------------------------------------------------------------------
# Supabase Auth tokens and sessions
# ---------------------------------------------------------------------------
def _user_to_dict(user) -> dict:
    metadata = getattr(user, "user_metadata", None) or {}
    email = getattr(user, "email", "") or ""
    return {
        "id": str(getattr(user, "id", "")),
        "email": email,
        "full_name": metadata.get("full_name") or email.split("@")[0] if email else "Staff",
    }


def verify_access_token(access_token: str) -> dict:
    if not access_token:
        raise AuthError("Missing access token.")
    try:
        client = new_auth_client()
        response = client.auth.get_user(access_token)
        user = getattr(response, "user", None)
        if user is None:
            raise AuthError("Invalid access token.")
        return _user_to_dict(user)
    except AuthError:
        raise
    except SupabaseNotConfigured:
        raise
    except Exception as exc:
        raise AuthError("Access token is invalid or expired.") from exc


def refresh_session(refresh_token: str) -> dict | None:
    """Exchange a refresh token. Returns tokens and user info, or None."""
    if not refresh_token:
        return None
    try:
        client = new_auth_client()
        response = client.auth.refresh_session(refresh_token)
        session = getattr(response, "session", None)
        user = getattr(response, "user", None)
        if session is None or user is None:
            return None
        return {
            "access_token": session.access_token,
            "refresh_token": session.refresh_token,
            "expires_in": getattr(session, "expires_in", None) or Config.ACCESS_COOKIE_MAX_AGE,
            "user": _user_to_dict(user),
        }
    except Exception as exc:
        logger.info("Session refresh failed: %s", type(exc).__name__)
        return None


def apply_session_cookies(response, access_token: str, refresh_token: str, expires_in: int | None = None):
    max_age = int(expires_in or Config.ACCESS_COOKIE_MAX_AGE)
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=max_age,
        httponly=True,
        secure=Config.COOKIE_SECURE,
        samesite="Lax",
        path="/",
    )
    if refresh_token:
        response.set_cookie(
            REFRESH_COOKIE,
            refresh_token,
            max_age=Config.REFRESH_COOKIE_MAX_AGE,
            httponly=True,
            secure=Config.COOKIE_SECURE,
            samesite="Lax",
            path="/",
        )
    return response


def clear_session_cookies(response):
    for name in (ACCESS_COOKIE, REFRESH_COOKIE):
        response.delete_cookie(
            name,
            path="/",
            secure=Config.COOKIE_SECURE,
            httponly=True,
            samesite="Lax",
        )
    return response


def resolve_session_from_request() -> dict | None:
    """Load the signed-in staff member from cookies, refreshing when needed."""
    if not Config.is_supabase_configured():
        return None

    access_token = request.cookies.get(ACCESS_COOKIE)
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    user = None
    cookies = None

    if access_token:
        try:
            user = verify_access_token(access_token)
        except SupabaseNotConfigured:
            return None
        except AuthError:
            user = None
        except Exception:
            logger.info("Access token verification failed.")

    if user is None and refresh_token:
        refreshed = refresh_session(refresh_token)
        if refreshed:
            user = refreshed["user"]
            cookies = {
                "access_token": refreshed["access_token"],
                "refresh_token": refreshed["refresh_token"],
                "expires_in": refreshed["expires_in"],
            }

    if user is None:
        if access_token or refresh_token:
            g.clear_session = True
        return None

    try:
        role = resolve_staff_role(user["id"], user.get("email"), link_pending=True)
    except Exception:
        logger.exception("Could not resolve staff role.")
        return None

    if not role:
        g.clear_session = True
        return None

    return {"user": user, "role": role, "cookies": cookies}


def auth_required(view):
    """Require an authorized staff session. Pages redirect; API calls get JSON."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        session = resolve_session_from_request()
        if not session:
            wants_json = (
                request.path.startswith("/api/")
                or request.is_json
                or request.method != "GET"
                or "application/json" in request.headers.get("Accept", "")
            )
            if wants_json:
                return jsonify({"error": "Authentication required.", "code": "UNAUTHORIZED"}), 401
            return redirect(url_for("auth.login", next=request.full_path.rstrip("?")))

        g.user = session["user"]
        g.role = session["role"]
        if session.get("cookies"):
            g.refresh_cookies = session["cookies"]
        return view(*args, **kwargs)

    return wrapped


def internal_or_jwt_required(view):
    """Allow server-to-server token auth or a Supabase staff JWT."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        if request.method == "OPTIONS":
            return "", 204

        internal_header = request.headers.get("X-Internal-Token", "")
        if (
            Config.INTERNAL_API_TOKEN
            and internal_header
            and hmac.compare_digest(internal_header, Config.INTERNAL_API_TOKEN)
        ):
            g.api_auth = "internal-token"
            return view(*args, **kwargs)

        authorization = request.headers.get("Authorization", "")
        bearer = (
            authorization[7:].strip()
            if authorization.lower().startswith("bearer ")
            else ""
        )
        if bearer:
            try:
                user = verify_access_token(bearer)
            except SupabaseNotConfigured:
                return (
                    jsonify(
                        {
                            "error": "Authentication service is not configured on the AI platform.",
                            "code": "AUTH_NOT_CONFIGURED",
                        }
                    ),
                    503,
                )
            except AuthError:
                return jsonify({"error": "Invalid or expired access token.", "code": "UNAUTHORIZED"}), 401

            try:
                role = resolve_staff_role(user["id"], user.get("email"), link_pending=False)
            except SupabaseNotConfigured:
                role = None
            except Exception:
                logger.exception("Could not resolve staff role for API request.")
                return jsonify({"error": "Could not verify staff access.", "code": "AUTH_ERROR"}), 503

            if not role:
                return (
                    jsonify(
                        {
                            "error": "This account is not an active staff member.",
                            "code": "FORBIDDEN",
                        }
                    ),
                    403,
                )
            g.user = user
            g.role = role
            g.api_auth = "supabase-jwt"
            return view(*args, **kwargs)

        return jsonify({"error": "Authentication required.", "code": "UNAUTHORIZED"}), 401

    return wrapped


def session_or_jwt_required(view):
    """Allow a Supabase staff JWT (Authorization: Bearer) or a cookie session."""
    bearer_view = internal_or_jwt_required(view)

    @wraps(view)
    def wrapped(*args, **kwargs):
        authorization = request.headers.get("Authorization", "")
        if authorization.lower().startswith("bearer "):
            return bearer_view(*args, **kwargs)
        return auth_required(view)(*args, **kwargs)

    return wrapped
