"""
SpineAgent
==========

Stage 2 of the BookEngine pipeline. Given an approved ``BookProposal`` and
optional source material from the learner's knowledge bases, produce a
``Spine`` of chapters that the user can review and edit before compilation.
"""

from __future__ import annotations

from typing import Any

from deeptutor.agents.base_agent import BaseAgent
from deeptutor.services.prompt import get_prompt_manager
from deeptutor.utils.json_parser import parse_json_response

from ..models import (
    BookPreset,
    BookProposal,
    Chapter,
    ConceptEdge,
    ConceptNode,
    ContentType,
    ExplorationReport,
    LessonPlanType,
    SourceAnchor,
    SourceChunk,
    Spine,
)


def _clip(text: str, limit: int) -> str:
    text = (text or "").strip()
    if len(text) <= limit:
        return text
    return text[:limit].rstrip() + "…"


def _lesson_plan_spec() -> dict[str, Any]:
    return get_prompt_manager().load_prompts(
        module_name="book",
        agent_name="lesson_plan",
        language="zh",
    )


def lesson_plan_guidance(proposal: BookProposal) -> str:
    """Render the optional lesson preset into the existing spine prompt."""
    if proposal.preset != BookPreset.HIGH_SCHOOL_MATH_LESSON:
        return ""
    spec = _lesson_plan_spec()
    lesson_type = proposal.lesson_type or LessonPlanType.NEW_LESSON
    lesson_types = spec.get("lesson_types") or {}
    section_pairs = [
        f"{str(item.get('key') or '').strip()}={str(item.get('title') or '').strip()}"
        for item in spec.get("required_sections") or []
        if isinstance(item, dict)
        and str(item.get("key") or "").strip()
        and str(item.get("title") or "").strip()
    ]
    return "\n".join(
        [
            "preset: high_school_math_lesson",
            f"lesson_type: {lesson_type.value}",
            f"lesson_hours: {proposal.lesson_hours}；按总课时分配教学活动，不要将每个模块当作一课时。",
            f"lesson_type_note: {lesson_types.get(lesson_type.value, '')}",
            str(spec.get("prompt") or "").strip(),
            "required_sections: " + "; ".join(section_pairs),
        ]
    ).strip()


def ensure_lesson_plan_sections(
    spine: Spine,
    proposal: BookProposal,
    exploration: ExplorationReport | None = None,
) -> Spine:
    """Keep generated chapters and deterministically add only missing lesson sections."""
    if proposal.preset != BookPreset.HIGH_SCHOOL_MATH_LESSON:
        return spine

    spec = _lesson_plan_spec()
    sections = [item for item in spec.get("required_sections") or [] if isinstance(item, dict)]
    anchors = _exploration_anchors(exploration)
    claimed: set[str] = set()
    ordered: list[Chapter] = []

    for item in sections:
        key = str(item.get("key") or "").strip()
        title = str(item.get("title") or key).strip()
        aliases = [title, *[str(v) for v in item.get("aliases") or []]]
        chapter = next(
            (
                candidate
                for candidate in spine.chapters
                if candidate.id not in claimed
                and (
                    candidate.lesson_section == key
                    or _title_matches(candidate.title, aliases)
                )
            ),
            None,
        )
        if chapter is None:
            chapter = Chapter(
                title=title,
                learning_objectives=[str(item.get("objective") or title).strip()],
                content_type=_content_type(item.get("content_type")),
                source_anchors=list(anchors),
                summary=str(item.get("objective") or "").strip(),
                lesson_section=key,
            )
        else:
            chapter.lesson_section = key
            if not chapter.source_anchors and anchors:
                chapter.source_anchors = list(anchors)
        claimed.add(chapter.id)
        ordered.append(chapter)

    ordered.extend(chapter for chapter in spine.chapters if chapter.id not in claimed)
    for index, chapter in enumerate(ordered):
        chapter.order = index
    spine.chapters = ordered
    spine.preset = BookPreset.HIGH_SCHOOL_MATH_LESSON
    spine.lesson_type = proposal.lesson_type or LessonPlanType.NEW_LESSON
    _ensure_lesson_graph(spine, ordered[: len(sections)])
    return spine


def _title_matches(title: str, aliases: list[str]) -> bool:
    normalized = _normalized_title(title)
    return any(_normalized_title(alias) in normalized for alias in aliases if alias.strip())


def _normalized_title(value: str) -> str:
    return "".join(char.lower() for char in value if char.isalnum())


def _content_type(value: Any) -> ContentType:
    try:
        return ContentType(str(value or ContentType.THEORY.value))
    except ValueError:
        return ContentType.THEORY


def _exploration_anchors(exploration: ExplorationReport | None) -> list[SourceAnchor]:
    if not exploration:
        return []
    ranked = sorted(exploration.chunks, key=lambda item: -item.score)
    anchors: list[SourceAnchor] = []
    seen: set[tuple[str, str]] = set()

    def append(chunk: SourceChunk) -> None:
        identity = (chunk.source, chunk.ref)
        if identity in seen or not chunk.text.strip():
            return
        seen.add(identity)
        anchors.append(
            SourceAnchor(
                kind=chunk.source or "manual",
                kb_name=chunk.kb_name,
                ref=chunk.ref,
                snippet=_clip(chunk.text, 300),
            )
        )

    for source in ("questions", "kb", "notebook", "chat"):
        candidate = next((chunk for chunk in ranked if chunk.source == source), None)
        if candidate is not None:
            append(candidate)
        if len(anchors) == 4:
            return anchors

    for chunk in ranked:
        append(chunk)
        if len(anchors) == 4:
            return anchors
    return anchors


def _ensure_lesson_graph(spine: Spine, sections: list[Chapter]) -> None:
    """Add missing lesson nodes without rebuilding or discarding the generated graph."""
    node_by_chapter = {node.chapter_id: node for node in spine.concept_graph.nodes}
    used_ids = {node.id for node in spine.concept_graph.nodes}
    ordered_nodes: list[ConceptNode] = []
    for chapter in sections:
        node = node_by_chapter.get(chapter.id)
        if node is None:
            base = f"lesson_{chapter.lesson_section}"
            node_id = base
            suffix = 2
            while node_id in used_ids:
                node_id = f"{base}_{suffix}"
                suffix += 1
            node = ConceptNode(
                id=node_id,
                label=chapter.title,
                chapter_id=chapter.id,
                description=chapter.summary,
            )
            spine.concept_graph.nodes.append(node)
            used_ids.add(node_id)
        ordered_nodes.append(node)

    existing_edges = {(edge.src, edge.dst) for edge in spine.concept_graph.edges}
    for previous, current in zip(ordered_nodes, ordered_nodes[1:]):
        if (previous.id, current.id) not in existing_edges:
            spine.concept_graph.edges.append(
                ConceptEdge(src=previous.id, dst=current.id, relation="related")
            )


class SpineAgent(BaseAgent):
    """LLM call that designs the chapter tree of a book."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        api_version: str | None = None,
        language: str = "en",
        # None, not "openai": BaseAgent falls back to the configured
        # provider only when this is falsy. Hard-coding it forced every
        # user onto the OpenAI wire format. Matches the pattern in
        # deeptutor/agents/research/pipeline.py:403.
        binding: str | None = None,
    ) -> None:
        super().__init__(
            module_name="book",
            agent_name="spine_agent",
            api_key=api_key,
            base_url=base_url,
            api_version=api_version,
            language=language,
            binding=binding,
        )

    async def process(
        self,
        *,
        book_id: str,
        proposal: BookProposal,
        source_material: str = "",
    ) -> Spine:
        system_prompt = self.get_prompt("system") or _FALLBACK_SYSTEM
        user_template = self.get_prompt("user_template") or _FALLBACK_USER
        proposal_block = (
            f"title: {proposal.title}\n"
            f"description: {proposal.description}\n"
            f"scope: {proposal.scope}\n"
            f"target_level: {proposal.target_level}\n"
            f"estimated_chapters: {proposal.estimated_chapters}\n"
            f"rationale: {proposal.rationale}"
        )
        guidance = lesson_plan_guidance(proposal)
        if guidance:
            proposal_block += f"\n\n{guidance}"
        user_prompt = user_template.format(
            proposal_block=proposal_block,
            source_material=source_material.strip() or "(no extra material provided)",
        )

        chunks: list[str] = []
        async for chunk in self.stream_llm(
            user_prompt=user_prompt,
            system_prompt=system_prompt,
            response_format={"type": "json_object"},
            stage="spine",
        ):
            chunks.append(chunk)
        raw = "".join(chunks)

        payload = parse_json_response(raw, logger_instance=self.logger, fallback={})
        if not isinstance(payload, dict):
            payload = {}

        chapters = self._coerce_chapters(payload.get("chapters"))
        if not chapters:
            # Fallback: fabricate a minimal spine so the pipeline can keep going
            chapters = [
                Chapter(
                    title=f"{proposal.title} – Overview",
                    learning_objectives=[
                        "Understand the scope of this book",
                        "Identify the key topics it will cover",
                    ],
                    content_type=ContentType.THEORY,
                    summary=proposal.description or "Overview chapter.",
                    order=0,
                )
            ]

        # Guarantee deterministic order field
        for idx, chapter in enumerate(chapters):
            chapter.order = idx

        return Spine(book_id=book_id, chapters=chapters)

    # ------------------------------------------------------------------ #
    # JSON → models
    # ------------------------------------------------------------------ #

    def _coerce_chapters(self, raw: Any) -> list[Chapter]:
        if not isinstance(raw, list):
            return []
        chapters: list[Chapter] = []
        seen_titles: set[str] = set()
        for item in raw:
            if not isinstance(item, dict):
                continue
            title = _clip(str(item.get("title") or ""), 160)
            if not title or title.lower() in seen_titles:
                continue
            seen_titles.add(title.lower())

            objectives_raw = item.get("learning_objectives") or []
            if not isinstance(objectives_raw, list):
                objectives_raw = []
            objectives = [_clip(str(o), 200) for o in objectives_raw if str(o or "").strip()][:6]

            anchors = self._coerce_anchors(item.get("source_anchors"))
            content_type = self._coerce_content_type(item.get("content_type"))

            prereq_raw = item.get("prerequisites") or []
            if not isinstance(prereq_raw, list):
                prereq_raw = []
            prerequisites = [_clip(str(p), 160) for p in prereq_raw if str(p or "").strip()][:4]

            chapters.append(
                Chapter(
                    title=title,
                    learning_objectives=objectives,
                    content_type=content_type,
                    source_anchors=anchors,
                    prerequisites=prerequisites,
                    summary=_clip(str(item.get("summary") or ""), 400),
                    lesson_section=_clip(str(item.get("lesson_section") or ""), 80),
                )
            )
        return chapters

    @staticmethod
    def _coerce_content_type(raw: Any) -> ContentType:
        try:
            return ContentType(str(raw or "theory").strip().lower())
        except ValueError:
            return ContentType.THEORY

    @staticmethod
    def _coerce_anchors(raw: Any) -> list[SourceAnchor]:
        if not isinstance(raw, list):
            return []
        anchors: list[SourceAnchor] = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            anchors.append(
                SourceAnchor(
                    kind=_clip(str(item.get("kind") or "manual"), 32),
                    kb_name=_clip(str(item.get("kb_name") or ""), 120),
                    ref=_clip(str(item.get("ref") or ""), 200),
                    snippet=_clip(str(item.get("snippet") or ""), 300),
                )
            )
        return anchors[:6]


_FALLBACK_SYSTEM = (
    "Design a chapter tree for the approved BookProposal. "
    'Output JSON: {"chapters": [{"title", "learning_objectives", "content_type", '
    '"source_anchors", "prerequisites", "summary"}]}.'
)
_FALLBACK_USER = (
    "Proposal:\n{proposal_block}\n\n"
    "Material:\n{source_material}\n\nRespond with the JSON object only."
)


__all__ = ["SpineAgent", "ensure_lesson_plan_sections", "lesson_plan_guidance"]
