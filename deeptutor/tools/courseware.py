"""Render structured geometry lessons with the packaged, domain-specific templates."""

from __future__ import annotations

import asyncio
from importlib import import_module
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

from deeptutor.core.tool_protocol import BaseTool, ToolDefinition, ToolParameter, ToolResult

SOLID = "edu-solid-geometry"
ANALYTIC = "edu-analytic-geometry"
PRESET_DOMAINS = {"preset-a": SOLID, "preset-b": ANALYTIC}


class RenderCoursewareTool(BaseTool):
    def __init__(self, domain: str, preset: str, turn_key: str):
        self.domain = domain
        self.preset = preset
        self.turn_key = turn_key

    def get_definition(self) -> ToolDefinition:
        return ToolDefinition(
            name="render_courseware",
            description=(
                "Produce this turn’s downloadable EduLab geometry HTML with a trusted template. "
                "For an exact workbench preset call with {}. For a custom exercise read its geometry "
                "skill's references/problem-schema.md, then supply domain and lesson_data as JSON. "
                "Use plain text/LaTeX for lesson and steps, model for solid geometry, board for "
                "analytic geometry. Never supply source code, HTML or paths."
                ' Minimal solid shape: {"lesson":{"title":"...","answerValue":"..."},'
                '"steps":[{"title":"...","content":"..."}],"model":{"points":{"A":[0,0,0],'
                '"B":[1,0,0]},"edges":[{"a":"A","b":"B"}]}}. Minimal analytic shape: '
                '{"lesson":{"title":"...","answer":"..."},"steps":[{"title":"...","content":"..."}],'
                '"board":{"points":{"A":[0,0],"B":[1,0]},"derived":[{"type":"segment","name":"AB",'
                '"a":"A","b":"B"}]}}. Replace example coordinates and text with the actual solution. '
                'Optional solid draggable requires mathPoints, point, along and t. Analytic readouts '
                'include coord, expr, length, distance, slope, dot, area_triangle, distance_point_line.'
            ),
            parameters=[
                ToolParameter("domain", "string", "The domain of the exercise.", required=False,
                              enum=[SOLID, ANALYTIC]),
                ToolParameter("lesson_data", "object", "Exercise-specific lesson, steps, and model or board.",
                              required=False),
            ],
        )

    async def execute(self, *, domain=None, lesson_data=None, event_sink=None) -> ToolResult:
        from deeptutor.multi_user.context import get_current_user_or_none
        from deeptutor.multi_user.paths import get_current_path_service
        from deeptutor.services.sandbox.artifacts import collect_public_artifacts

        selected, preset, turn_key = self.domain, self.preset, self.turn_key
        domain = domain or selected
        data = lesson_data
        if selected not in (SOLID, ANALYTIC, "auto") or not re.fullmatch(r"[\w-]{1,150}", turn_key):
            return ToolResult(success=False, content="请从课件工作台启动本次生成。")
        if domain not in (SOLID, ANALYTIC) or selected not in (domain, "auto"):
            return ToolResult(success=False, content="请提供正确的几何领域 domain 和结构化 lesson_data。")
        if preset and (PRESET_DOMAINS.get(preset) != domain or data is not None):
            return ToolResult(success=False, content="预设题请按已选领域无参数调用 render_courseware。")

        if get_current_user_or_none() is None:
            return ToolResult(success=False, content="无法确认当前账户的课件工作区。")
        service = get_current_path_service()
        workspace = service.get_task_workspace("chat", turn_key)
        folder = workspace / "courseware"
        expected = service.user_data_dir.resolve() / folder.relative_to(service.user_data_dir)
        if folder.resolve() != expected:
            raise ValueError("课件目录超出本账户范围")
        try:
            await asyncio.to_thread(_render, domain, preset, data, folder)
        except (ValueError, TypeError, KeyError, AttributeError, IndexError, RecursionError) as exc:
            return ToolResult(success=False, content=f"课件数据未通过校验：{str(exc)[:600]}")
        artifacts = collect_public_artifacts(folder, path_service=service)
        sources = [
            {"type": "artifact", **item.to_dict()} for item in artifacts
            if Path(item.path) == (folder / "solution.html").resolve()
        ]
        if not sources:
            raise RuntimeError("课件已渲染但无法登记为本轮下载文件")
        return ToolResult(
            content="已生成可下载的交互课件 solution.html。",
            sources=sources, terminate_turn=True,
            metadata={"domain": domain, "renderer": "edulab", "artifacts": sources},
        )


def _render(domain, preset, data, folder: Path) -> None:
    generator = import_module(f"deeptutor.skills.builtin.{domain}.scripts.generate")
    if preset == "preset-a":
        data = generator.build_data(base_edge=2, height=1)
        answer = data.pop("_answer")
        if answer not in data["steps"][-1]["content"] or answer not in data["lesson"]["answerValue"]:
            raise ValueError("答案与计算结果不符")
    elif preset == "preset-b":
        data = generator.build_focus_chord_tangency()
    else:
        from deeptutor.services.courseware.lesson_data import validated_custom_lesson

        data = validated_custom_lesson(data, domain)
    folder.mkdir(parents=True, exist_ok=True)
    # Publish only after the skill renderer and its checks have returned. Parallel
    # calls see a complete file, and there is only one public artifact per turn.
    with NamedTemporaryFile(dir=folder, prefix=".render-", delete=False) as handle:
        temp = Path(handle.name)
    try:
        generator.render_html(data, temp)
        os.replace(temp, folder / "solution.html")
    finally:
        temp.unlink(missing_ok=True)
