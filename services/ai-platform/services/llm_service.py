"""Groq Cloud client with JSON parsing, validation and one repair retry."""

from __future__ import annotations

import base64
import json
import re
import time
from typing import Any

import requests

from config import Config


class LLMError(RuntimeError):
    """Raised when the AI provider fails or returns unusable content."""


class LLMConfigurationError(LLMError):
    """Raised when GROQ_API_KEY is missing."""


def _api_key() -> str:
    if not Config.GROQ_API_KEY:
        raise LLMConfigurationError(
            "AI features are not configured. Add GROQ_API_KEY to the AI platform environment."
        )
    return Config.GROQ_API_KEY


def _post_chat(payload: dict, timeout: tuple[int, int] = (10, 120)) -> dict:
    key = _api_key()
    url = f"{Config.GROQ_BASE_URL}/chat/completions"
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }

    last_error = "Groq request failed."
    for attempt in range(2):
        try:
            response = requests.post(url, headers=headers, json=payload, timeout=timeout)
        except requests.Timeout as exc:
            raise LLMError("The AI provider timed out. Please try again.") from exc
        except requests.RequestException as exc:
            last_error = "Could not reach the AI provider."
            if attempt == 0:
                time.sleep(1.0)
                continue
            raise LLMError(last_error) from exc

        if response.status_code == 429:
            last_error = "The AI provider is rate limiting requests. Please wait a moment and try again."
            if attempt == 0:
                retry_after = response.headers.get("Retry-After", "")
                try:
                    delay = min(float(retry_after), 5.0)
                except ValueError:
                    delay = 1.5
                time.sleep(max(delay, 0.5))
                continue
            raise LLMError(last_error)

        if response.status_code >= 500:
            last_error = "The AI provider is temporarily unavailable."
            if attempt == 0:
                time.sleep(1.0)
                continue
            raise LLMError(last_error)

        if response.status_code >= 400:
            detail = ""
            try:
                detail = str(response.json().get("error", {}).get("message", ""))[:240]
            except Exception:
                detail = ""
            if response.status_code in (401, 403):
                raise LLMError("The AI provider rejected the configured API key.")
            suffix = f" ({detail})" if detail else ""
            raise LLMError(f"The AI provider rejected the request{suffix}.")

        try:
            return response.json()
        except ValueError as exc:
            raise LLMError("The AI provider returned a non-JSON response.") from exc

    raise LLMError(last_error)


def _message_content(data: dict) -> str:
    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMError("The AI provider returned an unexpected response.") from exc
    if not isinstance(content, str) or not content.strip():
        raise LLMError("The AI provider returned an empty response.")
    return content.strip()


def chat_completion(
    messages: list[dict],
    model: str,
    temperature: float = 0.2,
    max_tokens: int = 1200,
    response_format: dict | None = None,
    timeout: tuple[int, int] = (10, 120),
) -> str:
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if response_format:
        payload["response_format"] = response_format
    return _message_content(_post_chat(payload, timeout=timeout))


def extract_json(text: str) -> Any:
    """Parse JSON, tolerating markdown fences and leading/trailing prose."""
    candidate = (text or "").strip()
    if candidate.startswith("```"):
        candidate = re.sub(r"^```(?:json)?\s*", "", candidate, flags=re.IGNORECASE)
        candidate = re.sub(r"\s*```$", "", candidate)
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        pass

    start = candidate.find("{")
    end = candidate.rfind("}")
    if start != -1 and end > start:
        return json.loads(candidate[start : end + 1])
    raise ValueError("No JSON object found in the model response.")


def _request_json_content(
    messages: list[dict],
    model_name: str,
    temperature: float,
    max_tokens: int,
    timeout: tuple[int, int],
) -> str:
    """Request JSON-mode output, falling back to plain text if the provider rejects it.

    Groq's strict JSON mode sometimes rejects long valid-looking output with
    "Failed to generate JSON" (often when the reply is cut at the token limit).
    A plain completion with more room usually succeeds and extract_json can still
    pull out the object.
    """
    try:
        return chat_completion(
            messages,
            model=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
            timeout=timeout,
        )
    except LLMError as exc:
        if "failed to generate json" not in str(exc).lower():
            raise
        return chat_completion(
            messages,
            model=model_name,
            temperature=temperature,
            max_tokens=max(max_tokens + 2000, 9000),
            timeout=timeout,
        )


def complete_json(
    system_prompt: str,
    user_prompt: str,
    model: str | None = None,
    temperature: float = 0.1,
    max_tokens: int = 5000,
    timeout: tuple[int, int] = (10, 120),
) -> dict:
    """Request a JSON object and repair one failed parse automatically."""
    model_name = model or Config.GROQ_MODEL_DEEP
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]
    content = _request_json_content(messages, model_name, temperature, max_tokens, timeout)
    try:
        parsed = extract_json(content)
        if not isinstance(parsed, dict):
            raise ValueError("The JSON root must be an object.")
        return parsed
    except (ValueError, json.JSONDecodeError) as first_error:
        repair_messages = messages + [
            {"role": "assistant", "content": content[:12000]},
            {
                "role": "user",
                "content": (
                    "Your previous response was not valid JSON "
                    f"({type(first_error).__name__}: {first_error}). "
                    "Return ONLY a corrected, complete JSON object matching the requested schema. "
                    "Do not add markdown fences or commentary."
                ),
            },
        ]
        repaired = _request_json_content(repair_messages, model_name, 0.0, max_tokens, timeout)
        try:
            parsed = extract_json(repaired)
        except (ValueError, json.JSONDecodeError) as second_error:
            raise LLMError("The AI returned invalid JSON after a repair attempt.") from second_error
        if not isinstance(parsed, dict):
            raise LLMError("The AI returned a JSON value that was not an object.")
        return parsed


def transcribe_audio(audio_bytes: bytes, filename: str = "answer.webm", mime_type: str = "audio/webm", model: str | None = None) -> str:
    """Transcribe a recorded interview answer with Groq Whisper."""
    key = _api_key()
    url = f"{Config.GROQ_BASE_URL}/audio/transcriptions"
    headers = {"Authorization": f"Bearer {key}"}
    data = {"model": model or Config.GROQ_MODEL_TRANSCRIBE, "response_format": "json", "language": "en"}
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", filename or "answer.webm") or "answer.webm"
    try:
        response = requests.post(
            url,
            headers=headers,
            data=data,
            files={"file": (safe_name, audio_bytes, mime_type or "audio/webm")},
            timeout=(10, 90),
        )
    except requests.Timeout as exc:
        raise LLMError("Audio transcription timed out.") from exc
    except requests.RequestException as exc:
        raise LLMError("Could not reach the transcription service.") from exc

    if response.status_code == 429:
        raise LLMError("The transcription service is rate limiting requests. Try again in a moment.")
    if response.status_code >= 400:
        if response.status_code in (401, 403):
            raise LLMError("The AI provider rejected the configured API key.")
        raise LLMError(f"The transcription service rejected the audio (HTTP {response.status_code}).")
    try:
        payload = response.json()
    except ValueError as exc:
        raise LLMError("The transcription service returned a non-JSON response.") from exc
    text = str(payload.get("text") or "").strip()
    if not text:
        raise LLMError("No speech was detected in this recording.")
    return text[:8000]


def vision_ocr(image_bytes: bytes, mime_type: str = "image/jpeg", model: str | None = None) -> str:
    """Transcribe text from an image with Groq Vision."""
    _api_key()
    encoded = base64.b64encode(image_bytes).decode("ascii")
    data_url = f"data:{mime_type};base64,{encoded}"
    messages = [
        {
            "role": "system",
            "content": (
                "You are a precise OCR engine. Transcribe every readable character from the "
                "document image in natural reading order. Preserve headings, bullet points, "
                "tables as plain lines and contact details. Do not summarize, explain or invent. "
                "Return only the transcribed text."
            ),
        },
        {
            "role": "user",
            "content": [
                {"type": "text", "text": "Transcribe all readable text from this document page."},
                {"type": "image_url", "image_url": {"url": data_url}},
            ],
        },
    ]
    return chat_completion(
        messages,
        model=model or Config.GROQ_MODEL_VISION,
        temperature=0.0,
        max_tokens=2500,
        timeout=(15, 120),
    )
