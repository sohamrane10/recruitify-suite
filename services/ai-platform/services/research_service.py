"""Perplexity Sonar Online company enrichment."""

from __future__ import annotations

from datetime import datetime, timezone

import requests

from config import Config


class ResearchError(RuntimeError):
    """Raised when live company research is unavailable."""


def research_company(company_name: str, role_title: str = "") -> dict:
    """Research a company and return a summary plus citations.

    Raises ResearchError so callers can gracefully continue without enrichment.
    """
    if not Config.PERPLEXITY_API_KEY:
        raise ResearchError("Live company research is not configured.")

    prompt = (
        f"Research the company '{company_name}' for a job description"
        + (f" for the role '{role_title}'." if role_title else ".")
        + " Return a concise, factual company summary of 140-220 words covering what the "
        "company does, its scale, culture, relevant history and publicly supported employee "
        "benefits. Use neutral language, avoid marketing hype, and do not invent facts. "
        "If public information is limited, state that clearly. Return plain prose only."
    )
    payload = {
        "model": Config.PERPLEXITY_MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a careful company research analyst. Use current public web sources "
                    "and never fabricate facts, figures or benefits."
                ),
            },
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 700,
    }
    headers = {
        "Authorization": f"Bearer {Config.PERPLEXITY_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        response = requests.post(Config.PERPLEXITY_URL, headers=headers, json=payload, timeout=(10, 45))
    except requests.Timeout as exc:
        raise ResearchError("Company research timed out.") from exc
    except requests.RequestException as exc:
        raise ResearchError("Company research service could not be reached.") from exc

    if response.status_code >= 400:
        raise ResearchError(f"Company research returned HTTP {response.status_code}.")

    try:
        data = response.json()
        summary = data["choices"][0]["message"]["content"].strip()
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        raise ResearchError("Company research returned an unexpected response.") from exc

    if not summary:
        raise ResearchError("Company research returned an empty summary.")

    citations = data.get("citations") or []
    if not isinstance(citations, list):
        citations = [str(citations)]
    citations = [str(c) for c in citations if c][:8]

    search_results = []
    for item in (data.get("search_results") or [])[:8]:
        if isinstance(item, dict):
            search_results.append(
                {
                    "title": str(item.get("title", ""))[:200],
                    "url": str(item.get("url", ""))[:500],
                    "date": str(item.get("date", ""))[:80] if item.get("date") else None,
                }
            )

    return {
        "summary": summary[:3000],
        "citations": citations,
        "search_results": search_results,
        "model": Config.PERPLEXITY_MODEL,
        "researched_at": datetime.now(timezone.utc).isoformat(),
    }
