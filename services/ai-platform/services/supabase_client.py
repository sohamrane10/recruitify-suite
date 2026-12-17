"""Supabase access helpers.

The service-role client is backend-only. User auth operations always use a
fresh anonymous client so one user's session can never bleed into another.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from supabase import Client, create_client

from config import Config

STAFF_TABLES = (
    ("authorized_masters", "master"),
    ("authorized_managers", "manager"),
    ("authorized_recruiters", "recruiter"),
)


class SupabaseNotConfigured(RuntimeError):
    """Raised when required Supabase environment variables are missing."""


def _require_supabase() -> None:
    if not Config.SUPABASE_URL or not Config.SUPABASE_ANON_KEY:
        raise SupabaseNotConfigured("Supabase URL and anon key are not configured.")


@lru_cache(maxsize=1)
def get_admin_client() -> Client:
    if not Config.is_supabase_configured():
        raise SupabaseNotConfigured(
            "SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are required."
        )
    return create_client(Config.SUPABASE_URL, Config.SUPABASE_SERVICE_ROLE_KEY)


def new_auth_client() -> Client:
    """Return a fresh anon client for a single auth operation."""
    _require_supabase()
    return create_client(Config.SUPABASE_URL, Config.SUPABASE_ANON_KEY)


def unwrap(response: Any) -> Any:
    """Return response data or raise a readable error if the client exposes one."""
    error = getattr(response, "error", None)
    if error:
        raise RuntimeError(getattr(error, "message", None) or str(error))
    return getattr(response, "data", None)


def resolve_staff_role(
    auth_user_id: str | None,
    email: str | None = None,
    link_pending: bool = False,
) -> str | None:
    """Resolve the active staff role for a Supabase Auth user.

    If an active authorization row has no auth_user_id yet and the email
    matches, it can be linked to the authenticated user's UUID.
    """
    if not auth_user_id:
        return None

    admin = get_admin_client()

    for table, role in STAFF_TABLES:
        response = (
            admin.table(table)
            .select("id,auth_user_id,active")
            .eq("auth_user_id", auth_user_id)
            .eq("active", True)
            .limit(1)
            .execute()
        )
        if unwrap(response):
            return role

    if not email:
        return None

    normalized_email = email.strip().lower()
    for table, role in STAFF_TABLES:
        response = (
            admin.table(table)
            .select("id,auth_user_id,active")
            .ilike("email", normalized_email)
            .eq("active", True)
            .limit(1)
            .execute()
        )
        rows = unwrap(response) or []
        if not rows:
            continue
        row = rows[0]
        if row.get("auth_user_id") == auth_user_id:
            return role
        if link_pending and row.get("auth_user_id") is None:
            update_response = (
                admin.table(table)
                .update({"auth_user_id": auth_user_id})
                .eq("id", row["id"])
                .is_("auth_user_id", "null")
                .execute()
            )
            if unwrap(update_response):
                return role
    return None
