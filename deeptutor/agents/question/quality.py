"""Deterministic, local-only similarity risk checks for generated questions."""

from __future__ import annotations

from difflib import SequenceMatcher
import re
from typing import Any
import unicodedata


DIMENSIONS = ("stem", "conditions", "ask", "solution_strategy")


def _metadata(entry: dict[str, Any]) -> dict[str, Any]:
    value = entry.get("metadata")
    return value if isinstance(value, dict) else {}


def _normalize(value: Any) -> str:
    text = unicodedata.normalize("NFKC", str(value or "")).lower()
    text = re.sub(r"\d+(?:\.\d+)?", "#", text)
    return "".join(ch for ch in text if ch.isalnum() or ch in "#+-=<>√")[:4000]


def _ngrams(text: str, size: int = 3) -> set[str]:
    if not text:
        return set()
    if len(text) <= size:
        return {text}
    return {text[i : i + size] for i in range(len(text) - size + 1)}


def _jaccard(left: set[str], right: set[str]) -> float:
    union = left | right
    return len(left & right) / len(union) if union else 0.0


def _similarity(left: Any, right: Any) -> float:
    a, b = _normalize(left), _normalize(right)
    if not a or not b:
        return 0.0
    sequence = SequenceMatcher(None, a, b, autojunk=False).ratio()
    return round(max(sequence, _jaccard(_ngrams(a), _ngrams(b))), 4)


def _combined_fingerprint(entry: dict[str, Any]) -> set[str]:
    meta = _metadata(entry)
    combined = "".join(str(meta.get(key) or "") for key in DIMENSIONS)
    if not combined:
        combined = str(entry.get("question") or "")
    return _ngrams(_normalize(combined))


def evaluate_similarity_risk(
    target: dict[str, Any],
    candidates: list[dict[str, Any]],
    *,
    max_candidates: int = 50,
) -> dict[str, Any]:
    """Compare four teaching dimensions and return risk, never an originality claim."""
    target_meta = _metadata(target)
    missing = [key for key in DIMENSIONS if not str(target_meta.get(key) or "").strip()]
    target_fp = _combined_fingerprint(target)
    ranked = sorted(
        (
            (_jaccard(target_fp, _combined_fingerprint(item)), item)
            for item in candidates
            if item.get("id") != target.get("id")
        ),
        key=lambda pair: (-pair[0], str(pair[1].get("id", ""))),
    )[: max(1, min(max_candidates, 100))]

    best_scores = {key: 0.0 for key in DIMENSIONS}
    best_overall = 0.0
    best_id: Any = None
    for _prefilter_score, candidate in ranked:
        candidate_meta = _metadata(candidate)
        scores = {
            key: _similarity(target_meta.get(key), candidate_meta.get(key))
            for key in DIMENSIONS
        }
        overall = round(sum(scores.values()) / len(DIMENSIONS), 4)
        if overall > best_overall:
            best_scores, best_overall, best_id = scores, overall, candidate.get("id")

    if missing:
        level = "incomplete"
    elif best_overall >= 0.75:
        level = "high"
    elif best_overall >= 0.45:
        level = "medium"
    else:
        level = "low"
    return {
        "scope": "local_question_bank",
        "claim": "risk_only_not_originality_proof",
        "dimensions": best_scores,
        "overall_risk": best_overall,
        "risk_level": level,
        "reference_entry_id": best_id,
        "review_required": bool(missing) or level == "high",
        "missing_dimensions": missing,
        "candidate_count": len(ranked),
    }
