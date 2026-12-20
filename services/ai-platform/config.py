"""Central configuration for the Recruitify AI Platform."""

from __future__ import annotations

import json
import os

from dotenv import load_dotenv

load_dotenv()


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be an integer.") from exc


def _float_env(name: str, default: float) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be a number.") from exc


def _bool_env(name: str, default: bool = False) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


DEFAULT_SCORE_WEIGHTS = {
    "technical_stack": 40.0,
    "relevant_experience": 25.0,
    "role_domain_alignment": 15.0,
    "career_continuity_currency": 10.0,
    "communication_clarity": 10.0,
}

WEIGHT_LABELS = {
    "technical_stack": "Technical Stack",
    "relevant_experience": "Relevant Experience",
    "role_domain_alignment": "Role / Domain Alignment",
    "career_continuity_currency": "Career Continuity & Currency",
    "communication_clarity": "Communication / Clarity",
}

CATEGORY_BUCKETS = {
    "Elite": (90.0, 100.0),
    "Strong": (75.0, 89.9999),
    "Considerations": (50.0, 74.9999),
    "Irrelevant": (0.0, 49.9999),
}


def load_score_weights() -> dict[str, float]:
    """Load optional SCORE_WEIGHTS_JSON and require an exact 100% total."""
    raw = os.getenv("SCORE_WEIGHTS_JSON", "").strip()
    weights = dict(DEFAULT_SCORE_WEIGHTS)
    if raw:
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError("SCORE_WEIGHTS_JSON must be valid JSON.") from exc
        if not isinstance(parsed, dict):
            raise RuntimeError("SCORE_WEIGHTS_JSON must be a JSON object.")
        missing = [k for k in DEFAULT_SCORE_WEIGHTS if k not in parsed]
        extra = [k for k in parsed if k not in DEFAULT_SCORE_WEIGHTS]
        if missing or extra:
            raise RuntimeError(
                "SCORE_WEIGHTS_JSON must contain exactly these keys: "
                + ", ".join(DEFAULT_SCORE_WEIGHTS)
            )
        weights = {}
        for key in DEFAULT_SCORE_WEIGHTS:
            value = parsed[key]
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise RuntimeError(f"Score weight '{key}' must be a number.")
            if value < 0:
                raise RuntimeError(f"Score weight '{key}' cannot be negative.")
            weights[key] = float(value)

    total = sum(weights.values())
    if abs(total - 100.0) > 0.001:
        raise RuntimeError(f"Score weights must add up to 100%. Current total: {total}.")
    return weights


class Config:
    FLASK_ENV = os.getenv("FLASK_ENV", "development").strip().lower()
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me").strip()
    BRAND_NAME = os.getenv("BRAND_NAME", "Recruitify").strip() or "Recruitify"

    SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
    SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "").strip()
    SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
    GROQ_BASE_URL = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
    GROQ_MODEL_DEEP = os.getenv("GROQ_MODEL_DEEP", "openai/gpt-oss-120b").strip()
    GROQ_MODEL_FAST = os.getenv("GROQ_MODEL_FAST", "openai/gpt-oss-20b").strip()
    GROQ_MODEL_VISION = os.getenv("GROQ_MODEL_VISION", "qwen/qwen3.8-27b").strip()
    GROQ_MODEL_TRANSCRIBE = os.getenv("GROQ_MODEL_TRANSCRIBE", "whisper-large-v3-turbo").strip()

    PERPLEXITY_API_KEY = os.getenv("PERPLEXITY_API_KEY", "").strip()
    PERPLEXITY_MODEL = os.getenv("PERPLEXITY_MODEL", "sonar").strip()
    PERPLEXITY_URL = "https://api.perplexity.ai/chat/completions"

    MAX_UPLOAD_MB = max(1, _int_env("MAX_UPLOAD_MB", 10))
    MAX_BATCH_FILES = max(1, _int_env("MAX_BATCH_FILES", 12))
    OCR_MIN_CHARS = max(1, _int_env("OCR_MIN_CHARS", 120))
    OCR_MAX_PAGES = max(1, _int_env("OCR_MAX_PAGES", 4))

    OPS_DASHBOARD_ORIGIN = os.getenv("OPS_DASHBOARD_ORIGIN", "http://localhost:5173").strip().rstrip("/")
    INTERNAL_API_TOKEN = os.getenv("INTERNAL_API_TOKEN", "").strip()

    SCORE_WEIGHTS = load_score_weights()
    ACCEPT_THRESHOLD = _float_env("ACCEPT_THRESHOLD", 75.0)
    if not 0 <= ACCEPT_THRESHOLD <= 100:
        raise RuntimeError("ACCEPT_THRESHOLD must be between 0 and 100.")
    INTERVIEW_ACCEPT_THRESHOLD = _float_env("INTERVIEW_ACCEPT_THRESHOLD", 60.0)
    if not 0 <= INTERVIEW_ACCEPT_THRESHOLD <= 100:
        raise RuntimeError("INTERVIEW_ACCEPT_THRESHOLD must be between 0 and 100.")
    MAX_AUDIO_MB = max(1, _int_env("MAX_AUDIO_MB", 20))

    COOKIE_SECURE = _bool_env("COOKIE_SECURE", FLASK_ENV == "production")
    ACCESS_COOKIE_MAX_AGE = max(300, _int_env("ACCESS_COOKIE_MAX_AGE", 3600))
    REFRESH_COOKIE_MAX_AGE = max(3600, _int_env("REFRESH_COOKIE_MAX_AGE", 60 * 60 * 24 * 30))

    JD_TEXT_LIMIT = 18000
    CV_TEXT_LIMIT = 28000

    @classmethod
    def is_supabase_configured(cls) -> bool:
        return bool(cls.SUPABASE_URL and cls.SUPABASE_ANON_KEY and cls.SUPABASE_SERVICE_ROLE_KEY)

    @classmethod
    def is_ai_configured(cls) -> bool:
        return bool(cls.GROQ_API_KEY)

    @classmethod
    def is_research_configured(cls) -> bool:
        return bool(cls.PERPLEXITY_API_KEY)

    @classmethod
    def allowed_origins(cls) -> set[str]:
        return {o.strip().rstrip("/") for o in cls.OPS_DASHBOARD_ORIGIN.split(",") if o.strip()}
