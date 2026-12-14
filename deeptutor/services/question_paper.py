"""Small, deterministic paper builder over existing notebook entries."""

from __future__ import annotations

from collections import Counter
import random
from typing import Any


def _metadata(entry: dict[str, Any]) -> dict[str, Any]:
    value = entry.get("metadata")
    return value if isinstance(value, dict) else {}


def _number(value: Any, fallback: float) -> float:
    try:
        number = float(value)
        return number if number > 0 else fallback
    except (TypeError, ValueError):
        return fallback


def build_question_paper(
    entries: list[dict[str, Any]],
    *,
    question_count: int,
    seed: int,
    points_per_question: float,
    entry_ids: set[int] | None = None,
    knowledge_points: set[str] | None = None,
    question_types: set[str] | None = None,
    difficulties: set[str] | None = None,
) -> dict[str, Any]:
    """Select a stable sample and report unmet constraints instead of inventing rows."""
    candidates = []
    for entry in entries:
        meta = _metadata(entry)
        if entry_ids and int(entry.get("id", 0)) not in entry_ids:
            continue
        if knowledge_points and str(meta.get("knowledge_point") or "") not in knowledge_points:
            continue
        if question_types and str(entry.get("question_type") or "") not in question_types:
            continue
        if difficulties and str(entry.get("difficulty") or "") not in difficulties:
            continue
        candidates.append(entry)

    candidates.sort(key=lambda item: int(item.get("id", 0)))
    random.Random(seed).shuffle(candidates)
    selected = candidates[: max(1, min(question_count, 100))]
    warnings: list[str] = []
    if len(selected) < question_count:
        warnings.append(f"符合条件的题目只有 {len(selected)} 道，少于要求的 {question_count} 道。")

    knowledge = [str(_metadata(item).get("knowledge_point") or "未标注") for item in selected]
    scores = [_number(_metadata(item).get("score"), points_per_question) for item in selected]
    minutes = [_number(_metadata(item).get("estimated_minutes"), 5) for item in selected]
    total_score = float(sum(scores))
    total_minutes = float(sum(minutes))
    return {
        "entry_ids": [int(item["id"]) for item in selected],
        "items": selected,
        "warnings": warnings,
        "summary": {
            "question_count": len(selected),
            "total_score": int(total_score) if total_score.is_integer() else total_score,
            "estimated_minutes": int(total_minutes)
            if total_minutes.is_integer()
            else total_minutes,
            "knowledge_points": sorted(set(knowledge)),
            "knowledge_coverage": dict(sorted(Counter(knowledge).items())),
            "question_type_distribution": dict(
                sorted(Counter(str(item.get("question_type") or "未标注") for item in selected).items())
            ),
            "difficulty_distribution": dict(
                sorted(Counter(str(item.get("difficulty") or "未标注") for item in selected).items())
            ),
        },
    }
