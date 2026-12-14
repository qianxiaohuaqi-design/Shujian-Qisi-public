"""Versioned, recoverable structure for high-school math answer diagnosis."""

from __future__ import annotations

import json
import re
from typing import Any


def parse_diagnosis(text: str) -> dict[str, Any]:
    """Extract a model diagnosis while retaining useful prose on malformed output."""
    raw = text.strip()
    match = re.search(r"<diagnosis_json>\s*(.*?)\s*</diagnosis_json>", raw, re.DOTALL)
    payload: dict[str, Any] = {}
    if match:
        try:
            value = json.loads(match.group(1))
            if isinstance(value, dict):
                payload = value
        except json.JSONDecodeError:
            pass
    summary = re.sub(r"<diagnosis_json>.*?</diagnosis_json>", "", raw, flags=re.DOTALL).strip()
    if not payload:
        return {
            "version": 1,
            "status": "unstructured",
            "summary": summary or raw,
            "recognized_solution_text": "",
            "subquestions": [],
            "steps": [],
            "diagram_notes": [],
            "error_codes": [],
            "knowledge_points": [],
            "confidence": 0.0,
            "needs_confirmation": True,
        }

    def strings(key: str) -> list[str]:
        value = payload.get(key)
        return [str(item) for item in value if str(item).strip()] if isinstance(value, list) else []

    steps = payload.get("steps") if isinstance(payload.get("steps"), list) else []
    try:
        confidence = float(payload.get("confidence") or 0)
    except (TypeError, ValueError):
        confidence = 0.0
    return {
        "version": 1,
        "status": "structured",
        "summary": summary,
        "recognized_solution_text": str(payload.get("recognized_solution_text") or ""),
        "subquestions": strings("subquestions"),
        "steps": [item for item in steps if isinstance(item, dict)],
        "diagram_notes": strings("diagram_notes"),
        "error_codes": strings("error_codes"),
        "knowledge_points": strings("knowledge_points"),
        "confidence": max(0.0, min(confidence, 1.0)),
        "needs_confirmation": bool(payload.get("needs_confirmation")),
    }
