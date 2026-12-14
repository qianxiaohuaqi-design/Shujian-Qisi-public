"""Public request contracts and config validators for built-in capabilities."""

from __future__ import annotations

from typing import Any, Callable, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from deeptutor.agents.math_animator.request_config import (
    MathAnimatorRequestConfig,
    validate_math_animator_request_config,
)
from deeptutor.agents.research.request_config import (
    DeepResearchRequestConfig,
    validate_research_request_config,
)

_RUNTIME_ONLY_KEYS = {
    "_persist_user_message",
    "followup_question_context",
    # Per-turn subagent consult budget (composer stepper). Not part of any
    # capability's public config schema; stripped here so it never trips
    # ``extra="forbid"`` (turn_runtime carries it through to the turn config).
    "subagent_consult_budget",
}


class ChatRequestConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Optional delivery contract for bounded artifact-producing chat turns.
    # Defaults preserve ordinary chat behavior exactly.
    min_loop_rounds: int = Field(default=0, ge=0, le=100)
    required_artifact_suffix: Literal["", ".html"] = ""
    courseware_domain: Literal["", "edu-solid-geometry", "edu-analytic-geometry", "auto"] = ""
    courseware_preset: Literal["", "preset-a", "preset-b"] = ""
    required_artifact_marker: Literal["", "edulab-analytic-geometry:validated-v1"] = ""
    artifact_recovery_rounds: int = Field(default=0, ge=0, le=5)
    artifact_recovery_extension_rounds: int = Field(default=0, ge=0, le=30)
    artifact_recovery_max_extensions: int = Field(default=0, ge=0, le=10)
    artifact_recovery_auto_extend: bool = Field(default=False)

    @model_validator(mode="after")
    def validate_courseware_selection(self):
        domains = {"preset-a": "edu-solid-geometry", "preset-b": "edu-analytic-geometry"}
        if self.courseware_preset and domains[self.courseware_preset] != self.courseware_domain:
            raise ValueError("The selected courseware preset belongs to a different geometry domain")
        return self


class DeepSolveRequestConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")


class DeepQuestionRequestConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["custom", "mimic"] = "custom"
    topic: str = ""
    num_questions: int = Field(default=1, ge=1, le=50)
    difficulty: Literal[
        "", "foundation", "improvement", "gaokao_simulation", "olympiad"
    ] = ""
    # Allowed-types whitelist. Empty list means "any type — let the
    # planner pick per question". Frontend sends the user's multi-select.
    question_types: list[str] = Field(default_factory=list)
    # Optional per-type quantity targets. When non-empty, sum must equal
    # ``num_questions`` (frontend keeps them in sync). Empty dict means
    # "no per-type targets — distribute freely across allowed types".
    per_type_counts: dict[str, int] = Field(default_factory=dict)
    paper_path: str = ""
    max_questions: int = Field(default=10, ge=1, le=100)
    knowledge_point: str = Field(default="", max_length=200)
    exam_direction: str = Field(default="", max_length=300)
    proposition_angle: str = Field(default="", max_length=300)
    generation_kind: Literal["original", "variant", "comprehensive"] = "original"
    source_question_id: str = Field(default="", max_length=200)
    multi_part: bool = False
    score: float | None = Field(default=None, gt=0, le=150)
    estimated_minutes: int | None = Field(default=None, ge=1, le=300)

    @field_validator("difficulty", mode="before")
    @classmethod
    def normalize_legacy_difficulty(cls, value: Any) -> str:
        normalized = str(value or "").strip().lower()
        return {
            "auto": "",
            "easy": "foundation",
            "medium": "improvement",
            "hard": "gaokao_simulation",
        }.get(normalized, normalized)

    @field_validator("question_types", mode="before")
    @classmethod
    def normalize_question_types(cls, value: Any) -> list[str]:
        if value in (None, ""):
            return []
        if not isinstance(value, list):
            raise ValueError("question_types must be a list")
        aliases = {
            "single_choice": "choice",
            "single-choice": "choice",
            "multiple-choice": "multiple_choice",
            "fill_blank": "fill_in_blank",
            "solution": "written",
            "optional_question": "optional",
        }
        allowed = {
            "choice",
            "multiple_choice",
            "concept",
            "fill_in_blank",
            "short_answer",
            "written",
            "optional",
            "coding",
        }
        normalized: list[str] = []
        for item in value:
            key = str(item or "").strip().lower().replace(" ", "_")
            key = aliases.get(key, key)
            if key not in allowed:
                raise ValueError(f"unsupported question type: {item}")
            if key not in normalized:
                normalized.append(key)
        return normalized

    @model_validator(mode="after")
    def validate_generation_kind(self) -> "DeepQuestionRequestConfig":
        if self.mode == "custom" and self.generation_kind == "variant":
            if not self.source_question_id.strip():
                raise ValueError("variant generation requires source_question_id")
        if self.mode == "custom" and self.generation_kind == "comprehensive":
            if not self.multi_part:
                raise ValueError("comprehensive generation requires multi_part=true")
        return self


class VisualizeRequestConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    render_mode: Literal[
        "auto",
        "svg",
        "chartjs",
        "mermaid",
        "html",
        "manim_video",
        "manim_image",
    ] = "auto"
    # Only meaningful when the routed render_type is manim_video / manim_image
    # (either chosen explicitly or selected by AnalysisAgent in auto mode).
    # Mirrors MathAnimatorRequestConfig defaults so the auto path stays
    # zero-config.
    quality: Literal["low", "medium", "high"] = "medium"
    style_hint: str = Field(default="", max_length=500)


def _clean_public_config(raw_config: dict[str, Any] | None) -> dict[str, Any]:
    if raw_config is None:
        return {}
    if not isinstance(raw_config, dict):
        raise ValueError("Capability config must be an object.")
    cleaned = dict(raw_config)
    for key in _RUNTIME_ONLY_KEYS:
        cleaned.pop(key, None)
    return cleaned


def _validate_model(
    model_type: type[BaseModel],
    raw_config: dict[str, Any] | None,
    *,
    label: str,
) -> BaseModel:
    cleaned = _clean_public_config(raw_config)
    try:
        return model_type.model_validate(cleaned)
    except ValidationError as exc:
        details = "; ".join(
            f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
            for error in exc.errors()
        )
        raise ValueError(f"Invalid {label} config: {details}") from exc


def validate_chat_request_config(raw_config: dict[str, Any] | None) -> ChatRequestConfig:
    return _validate_model(ChatRequestConfig, raw_config, label="chat")


def validate_deep_solve_request_config(
    raw_config: dict[str, Any] | None,
) -> DeepSolveRequestConfig:
    return _validate_model(DeepSolveRequestConfig, raw_config, label="deep solve")


def validate_deep_question_request_config(
    raw_config: dict[str, Any] | None,
) -> DeepQuestionRequestConfig:
    return _validate_model(DeepQuestionRequestConfig, raw_config, label="deep question")


def validate_visualize_request_config(
    raw_config: dict[str, Any] | None,
) -> VisualizeRequestConfig:
    return _validate_model(VisualizeRequestConfig, raw_config, label="visualize")


def build_request_schema(model_type: type[BaseModel]) -> dict[str, Any]:
    return model_type.model_json_schema(mode="validation")


CAPABILITY_CONFIG_VALIDATORS: dict[str, Callable[[dict[str, Any] | None], Any]] = {
    "chat": validate_chat_request_config,
    "deep_solve": validate_deep_solve_request_config,
    "deep_question": validate_deep_question_request_config,
    "deep_research": validate_research_request_config,
    "math_animator": validate_math_animator_request_config,
    "visualize": validate_visualize_request_config,
}

CAPABILITY_REQUEST_SCHEMAS: dict[str, dict[str, Any]] = {
    "chat": build_request_schema(ChatRequestConfig),
    "deep_solve": build_request_schema(DeepSolveRequestConfig),
    "deep_question": build_request_schema(DeepQuestionRequestConfig),
    "deep_research": build_request_schema(DeepResearchRequestConfig),
    "math_animator": build_request_schema(MathAnimatorRequestConfig),
    "visualize": build_request_schema(VisualizeRequestConfig),
}


def validate_capability_config(
    capability: str, raw_config: dict[str, Any] | None
) -> dict[str, Any]:
    validator = CAPABILITY_CONFIG_VALIDATORS.get(capability)
    if validator is None:
        return _clean_public_config(raw_config)
    model = validator(raw_config)
    if isinstance(model, BaseModel):
        return model.model_dump(exclude_none=True)
    return _clean_public_config(raw_config)


def get_capability_request_schema(capability: str) -> dict[str, Any]:
    return dict(CAPABILITY_REQUEST_SCHEMAS.get(capability, {}))


__all__ = [
    "CAPABILITY_CONFIG_VALIDATORS",
    "CAPABILITY_REQUEST_SCHEMAS",
    "ChatRequestConfig",
    "DeepQuestionRequestConfig",
    "DeepSolveRequestConfig",
    "VisualizeRequestConfig",
    "build_request_schema",
    "get_capability_request_schema",
    "validate_capability_config",
    "validate_chat_request_config",
    "validate_deep_question_request_config",
    "validate_deep_solve_request_config",
    "validate_visualize_request_config",
]
