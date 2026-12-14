"""Static quality checks for analytic-geometry lesson data."""

from __future__ import annotations

import math
import re
from typing import Any

VALIDATION_MARKER = "edulab-analytic-geometry:validated-v1"

_IDENTIFIER = re.compile(r"[A-Za-z_$][A-Za-z0-9_$]*")
_VALID_NAME = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")
_MATH_NAMES = {
    "PI",
    "abs",
    "acos",
    "asin",
    "atan",
    "atan2",
    "cbrt",
    "ceil",
    "cos",
    "exp",
    "floor",
    "hypot",
    "log",
    "max",
    "min",
    "pow",
    "sign",
    "sin",
    "sqrt",
    "tan",
}


def _point_names(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [str(item) for item in value if str(item)]
    return []


def validate_lesson_data(data: dict[str, Any]) -> None:
    """Reject lesson data that would silently render missing dynamic objects."""

    errors: list[str] = []
    if not isinstance(data, dict):
        raise ValueError("lesson data 必须是 JSON 对象")
    for key in ("lesson", "steps", "board"):
        if key not in data:
            errors.append(f"缺少顶层字段 {key}")
    board = data.get("board")
    if not isinstance(board, dict):
        raise ValueError("课件数据校验失败：board 必须是对象")

    param = board.get("param") or {}
    param_name = str(param.get("name") or "")
    if param_name and not _VALID_NAME.fullmatch(param_name):
        # Non-identifier display names (for example θ) still use alias p.
        param_name = ""
    allowed = set(_MATH_NAMES) | {"p"}
    if param_name:
        allowed.add(param_name)

    def check_expr(value: Any, where: str) -> None:
        if not isinstance(value, str):
            return
        expression = value.replace("@param", "p")
        unknown = sorted(set(_IDENTIFIER.findall(expression)) - allowed)
        if unknown:
            errors.append(f"{where} 引用了未定义变量：{', '.join(unknown)}")

    if param:
        try:
            minimum = float(param["min"])
            maximum = float(param["max"])
            value = float(param.get("value", minimum))
            standard = float(param.get("standard", param.get("value", minimum)))
            step = float(param.get("step", 0))
            if not minimum < maximum:
                errors.append("board.param 必须满足 min < max")
            if not minimum <= value <= maximum:
                errors.append("board.param.value 必须位于滑块范围内")
            if not minimum <= standard <= maximum:
                errors.append("board.param.standard 必须位于滑块范围内")
            numeric_values = (minimum, maximum, value, standard, step)
            if step <= 0 or not all(math.isfinite(v) for v in numeric_values):
                errors.append("board.param 的范围、初值、标准值必须有限，步长必须为正数")
            elif any(
                not math.isclose(
                    (candidate - minimum) / step,
                    round((candidate - minimum) / step),
                    rel_tol=1e-9,
                    abs_tol=1e-9,
                )
                for candidate in (value, standard)
            ):
                errors.append("board.param.value/standard 必须能由 min + n*step 精确到达")
        except (KeyError, TypeError, ValueError):
            errors.append("board.param 必须提供有效的 min/max/value/standard/step")

    for index, scalar in enumerate(board.get("scalars") or []):
        if not isinstance(scalar, dict):
            errors.append(f"board.scalars[{index}] 必须是对象")
            continue
        check_expr(scalar.get("expr"), f"board.scalars[{index}].expr")
        name = str(scalar.get("name") or "")
        if not _VALID_NAME.fullmatch(name):
            errors.append(f"board.scalars[{index}].name 不是合法变量名")
        else:
            allowed.add(name)

    points = set()
    for name, point in (board.get("points") or {}).items():
        points.add(str(name))
        xy = point if isinstance(point, list) else point.get("xy") if isinstance(point, dict) else None
        if not isinstance(xy, list) or len(xy) != 2:
            errors.append(f"点 {name} 必须提供二维 xy 坐标")
            continue
        check_expr(xy[0], f"点 {name}.x")
        check_expr(xy[1], f"点 {name}.y")

    conics = {
        str(item.get("name"))
        for item in (board.get("conics") or [])
        if isinstance(item, dict) and item.get("name")
    }
    for index, conic in enumerate(board.get("conics") or []):
        if not isinstance(conic, dict):
            errors.append(f"board.conics[{index}] 必须是对象")
            continue
        for field in ("a", "b", "c", "r", "p"):
            check_expr(conic.get(field), f"board.conics[{index}].{field}")
        for axis, value in enumerate(conic.get("center") or []):
            check_expr(value, f"board.conics[{index}].center[{axis}]")

    lines: set[str] = set()

    def need(name: Any, registry: set[str], where: str) -> None:
        if not isinstance(name, str) or name not in registry:
            errors.append(f"{where} 引用了不存在的对象 {name!r}")

    point_outputs = {
        "point_on_conic",
        "intersect_line_conic",
        "intersect_line_line",
        "midpoint",
        "foot_perp",
        "reflect",
        "point_reflect",
    }
    line_outputs = {
        "line_through_angle",
        "line_through_slope",
        "line_x_eq_my_c",
        "line_through_points",
        "line_through_point_dir",
        "tangent_at",
    }
    for index, item in enumerate(board.get("derived") or []):
        if not isinstance(item, dict):
            errors.append(f"board.derived[{index}] 必须是对象")
            continue
        kind = str(item.get("type") or "")
        where = f"board.derived[{index}]({kind})"
        if kind in {"line_through_angle", "line_through_slope", "line_through_point_dir"}:
            need(item.get("point"), points, where)
        elif kind == "line_through_points":
            need(item.get("a"), points, where)
            need(item.get("b"), points, where)
        elif kind == "intersect_line_conic":
            need(item.get("line"), lines, where)
            need(item.get("conic"), conics, where)
        elif kind == "intersect_line_line":
            need(item.get("a"), lines, where)
            need(item.get("b"), lines, where)
        elif kind in {"midpoint", "segment", "vector"}:
            need(item.get("a", item.get("from")), points, where)
            need(item.get("b", item.get("to")), points, where)
        elif kind in {"foot_perp", "reflect"}:
            need(item.get("point"), points, where)
            need(item.get("line"), lines, where)
        elif kind == "point_reflect":
            need(item.get("of"), points, where)
        elif kind == "tangent_at":
            need(item.get("point"), points, where)
            need(item.get("conic"), conics, where)
        elif kind == "polygon":
            for point_name in item.get("pts") or []:
                need(point_name, points, where)
        for field in ("angle", "slope", "m", "c", "t"):
            check_expr(item.get(field), f"{where}.{field}")
        for axis, value in enumerate(item.get("dir") or []):
            check_expr(value, f"{where}.dir[{axis}]")
        if kind in point_outputs:
            points.update(_point_names(item.get("name")))
        if kind in line_outputs and item.get("name"):
            lines.add(str(item["name"]))

    for name in points:
        allowed.update({f"{name}_x", f"{name}_y"})

    for index, readout in enumerate(board.get("readouts") or []):
        if not isinstance(readout, dict):
            errors.append(f"board.readouts[{index}] 必须是对象")
            continue
        kind = str(readout.get("type") or "")
        where = f"board.readouts[{index}]({kind})"
        if kind == "coord":
            need(readout.get("of"), points, where)
            axis = readout.get("axis")
            if axis not in (None, "x", "y"):
                errors.append(f"{where}.axis 只能是 x 或 y")
        elif kind in {"expr", "status"}:
            check_expr(readout.get("expr"), f"{where}.expr")

    if errors:
        raise ValueError("课件数据校验失败：\n- " + "\n- ".join(errors))


__all__ = ["VALIDATION_MARKER", "validate_lesson_data"]
