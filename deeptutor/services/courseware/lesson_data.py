"""Validate model-authored geometry before handing it to the shipped browser templates."""

from __future__ import annotations

import ast
import html
import math
import re


_MATH_FUNCTIONS = set("sqrt cbrt abs sin cos tan asin acos atan atan2 exp log pow min max sign floor ceil hypot".split())
_MATH_NODES = (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Name, ast.Load, ast.Call, ast.Constant,
               ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.UAdd, ast.USub)
_RESERVED = set(("constructor prototype __proto__ toString valueOf hasOwnProperty toLocaleString "
                 "isPrototypeOf propertyIsEnumerable arguments eval this await break case catch class "
                 "const continue debugger default delete do else enum export extends false finally for "
                 "function if implements import in instanceof interface let new null package private "
                 "protected public return static super switch throw true try typeof var void while with yield").split())


def _fields(value, allowed, required=""):
    if not isinstance(value, dict):
        raise ValueError("需要 JSON 对象")
    missing = set(required.split()) - value.keys()
    extra = value.keys() - set(allowed.split())
    if missing or extra:
        raise ValueError(f"缺少字段 {sorted(missing)}；不支持的字段 {sorted(extra)}")
    return value


def _name(value):
    if (not isinstance(value, str) or not re.fullmatch(r"[^\W\d]\w{0,39}", value)
            or value.startswith("_") or value in _RESERVED):
        raise ValueError(f"几何对象名无效：{str(value)[:45]}")
    return value


def _number(value):
    if type(value) not in (float, int) or not -1e6 <= value <= 1e6:
        raise ValueError("几何坐标及参数必须为范围内的有限数字")
    return value


def _expression(value):
    if not isinstance(value, str):
        return _number(value)
    if value == "@param":
        return
    if len(value) > 240 or not re.fullmatch(r"[A-Za-z0-9_+*/().,\s^−-]+", value):
        raise ValueError("动态坐标仅支持参数、数字、算术运算及数学函数")
    try:
        tree = ast.parse(value.replace("^", "**").strip(), mode="eval")
    except (SyntaxError, ValueError) as exc:
        raise ValueError("动态坐标算式格式错误") from exc
    for node in ast.walk(tree):
        if not isinstance(node, _MATH_NODES):
            raise ValueError("动态坐标包含不支持的运算")
        if isinstance(node, ast.Call) and (not isinstance(node.func, ast.Name)
                                           or node.func.id not in _MATH_FUNCTIONS or node.keywords):
            raise ValueError("动态坐标仅支持指定的数学函数")
        if isinstance(node, ast.Name):
            _name(node.id)
        if isinstance(node, ast.Constant):
            _number(node.value)


def _vector(value, count, check=_number):
    if not isinstance(value, list) or len(value) != count:
        raise ValueError(f"坐标必须包含 {count} 个分量")
    for item in value:
        check(item)


def _items(value):
    if not isinstance(value, list):
        raise ValueError("元素须放入 JSON 数组")
    return value


def _text(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("标题、答案和每一步讲解均须填写")


def _sanitize(value, budget, depth=0):
    """Copy the bounded JSON tree, escaping text used by legacy template HTML sinks."""
    budget[0] -= 1
    if depth > 12 or budget[0] < 0 or budget[1] < 0:
        raise ValueError("课件数据超过大小或嵌套限制")
    if isinstance(value, (dict, list)) and len(value) > 96:
        raise ValueError("单项几何集合最多支持 96 个成员")
    if isinstance(value, dict):
        output = {}
        for key, item in value.items():
            _name(key)
            if key in ("color", "stroke") and (not isinstance(item, str) or not re.fullmatch(
                r"(?:[A-Za-z][A-Za-z0-9]{0,23}|#[A-Fa-f0-9]{3,8})", item
            )):
                raise ValueError("请使用语义颜色名或十六进制颜色")
            if key in ("id", "name"):
                for name in item if isinstance(item, list) else [item]:
                    _name(name)
            output[key] = _sanitize(item, budget, depth + 1)
        return output
    if isinstance(value, list):
        return [_sanitize(item, budget, depth + 1) for item in value]
    if isinstance(value, str):
        budget[1] -= len(value)
        if len(value) > 5000 or budget[1] < 0 or re.search(
            r"\\(?:href|url|require|class|cssId|style|html\w+|includegraphics|newcommand|def|unicode)\b",
            value, re.I,
        ):
            raise ValueError("课件文字过长或使用了不支持的排版命令")
        if re.search(r"</?[A-Za-z][^>]*>", value):
            raise ValueError("请使用纯文本及 LaTeX，勿传入 HTML")
        return html.escape(value, quote=True)
    if value is None or type(value) is bool:
        return value
    return _number(value)


def _validate_solid(model, steps):
    _fields(model, "points spheres edges elements target initialCamera draggable mathPoints scale", "points")
    points = model["points"]
    if not isinstance(points, dict) or len(points) < 2:
        raise ValueError("三维模型至少需要两个命名点")
    for xyz in points.values():
        _vector(xyz, 3)

    def point(name):
        if _name(name) not in points:
            raise ValueError(f"缺少三维点 {name}")

    for field in ("target", "initialCamera"):
        if field in model:
            _vector(model[field], 3)
    model.setdefault("spheres", list(points))
    for name in _items(model["spheres"]):
        point(name)
    if "draggable" in model:
        _validate_draggable(model)
    objects = set()
    for edge in _items(model.setdefault("edges", [])):
        _fields(edge, "a b name color dashed", "a b")
        point(edge["a"])
        point(edge["b"])
        if "name" in edge:
            objects.add(edge["name"])
    elements = model.setdefault("elements", {})
    if not isinstance(elements, dict):
        raise ValueError("model.elements 应为命名对象")
    objects.update(elements)
    for element in elements.values():
        kind = element.get("type")
        if kind in ("line", "measure"):
            _fields(element, "type a b color dashed depthTest label offset", "a b")
            point(element["a"])
            point(element["b"])
        elif kind == "plane":
            _fields(element, "type pts color", "pts")
            if not 3 <= len(_items(element["pts"])) <= 4:
                raise ValueError("平面需要三或四个点")
            for name in element["pts"]:
                point(name)
        elif kind == "arrow":
            _fields(element, "type origin dir length color head", "origin dir length")
            origin = element["origin"]
            if isinstance(origin, list):
                _vector(origin, 3)
            else:
                point(origin)
            _vector(element["dir"], 3)
            _number(element["length"])
            if "head" in element:
                _vector(element["head"], 2)
        elif kind == "sphere":
            _fields(element, "type center radius opacity color", "center radius")
            center = element["center"]
            if isinstance(center, list):
                _vector(center, 3)
            else:
                point(center)
            if _number(element["radius"]) <= 0 or not 0 <= _number(element.get("opacity", 0.12)) <= 1:
                raise ValueError("球半径须为正，不透明度须在 [0,1] 内")
        elif kind == "axes":
            _fields(element, "type size", "size")
            _number(element["size"])
        else:
            raise ValueError(f"未知三维元素 {kind}")
    for step in steps:
        for name in _items(step.get("highlight", [])):
            if _name(name) not in objects:
                raise ValueError(f"高亮引用不存在的对象 {name}")
        if "cameraPos" in step:
            camera = _fields(step["cameraPos"], "x y z", "x y z")
            for value in camera.values():
                _number(value)


def _validate_draggable(model):
    drag = _fields(model["draggable"], "point along t standardLabel dependent readouts", "point along t")
    coords = model.get("mathPoints")
    if not isinstance(coords, dict) or not coords:
        raise ValueError("拖拽场景需要 model.mathPoints 里的数学坐标")
    scale = _number(model.get("scale", 1))
    if scale <= 0 or not 0 <= _number(drag["t"]) <= 1:
        raise ValueError("model.scale 必须为正，拖动初值 t 须在 [0,1] 内")
    for name, xyz in coords.items():
        _vector(xyz, 3)
        if name not in model["points"]:
            raise ValueError(f"缺少对应的三维点 {name}")
        expected = [scale * xyz[0], scale * xyz[2], scale * xyz[1]]
        if not all(math.isclose(a, b, rel_tol=1e-4, abs_tol=1e-5)
                   for a, b in zip(model["points"][name], expected)):
            raise ValueError(f"{name} 的三维坐标应为 scale 乘以数学坐标 (x,z,y)")

    def math_point(name):
        if _name(name) not in coords:
            raise ValueError(f"缺少数学坐标 {name}")

    math_point(drag["point"])
    if drag["point"] not in model["spheres"]:
        raise ValueError("拖动点必须在可选中的 spheres 点集中")
    _vector(drag["along"], 2, math_point)
    if coords[drag["along"][0]] == coords[drag["along"][1]]:
        raise ValueError("拖动线段的端点必须不同")
    for item in _items(drag.get("dependent", [])):
        _fields(item, "kind name of", "kind name of")
        if item["kind"] != "midpoint":
            raise ValueError("拖动依赖仅支持 midpoint")
        math_point(item["name"])
        _vector(item["of"], 2, math_point)
    for item in _items(drag.get("readouts", [])):
        _fields(item, "type pts line plane label", "type label")
        if item["type"] in ("length", "volume_tetra"):
            _vector(item["pts"], 2 if item["type"] == "length" else 4, math_point)
        elif item["type"] == "line_plane_angle_sin":
            _vector(item["line"], 2, math_point)
            _vector(item["plane"], 3, math_point)
        else:
            raise ValueError("未知三维动态读数")


def _validate_board(board):
    # The skill's render_html additionally verifies references, slider stops and
    # scalar dependencies. Here we validate the inputs read as JS expressions
    # and cap the canvas grid before reaching that renderer.
    _fields(board, "points param view conics scalars derived readouts legend")
    points = board.get("points", {})
    conics = _items(board.get("conics", []))
    if not isinstance(points, dict) or not (points or conics):
        raise ValueError("二维场景须包含题目对应的点或曲线")
    if "view" in board:
        for extent in _fields(board["view"], "xRange yRange", "xRange yRange").values():
            _vector(extent, 2)
            if not -500 <= extent[0] < extent[1] <= 500:
                raise ValueError("二维可视区域须递增，并位于 [-500,500]")
    if "param" in board:
        param = _fields(board["param"], "name label min max step value standard unit ticks", "name min max step value")
        for key in ("min", "max", "step", "value", "standard"):
            if key in param:
                _number(param[key])
        if param["step"] <= 0 or (param["max"] - param["min"]) / param["step"] > 100000:
            raise ValueError("滑块范围或步长不合理")
    for scalar in _items(board.get("scalars", [])):
        _fields(scalar, "name expr", "name expr")
        _expression(scalar["expr"])
    for item in points.values():
        if isinstance(item, dict):
            _fields(item, "xy color label hidden emphasis", "xy")
            item = item["xy"]
        _vector(item, 2, _expression)
    for curve in conics:
        dimensions = {"ellipse": ("a", "b"), "circle": ("r",), "parabola": ("p",),
                      "hyperbola": ("a", "b")}.get(curve.get("kind"))
        if not dimensions:
            raise ValueError("仅支持椭圆、圆、抛物线和双曲线")
        _fields(curve, "kind name center orient axis label color legend " + " ".join(dimensions), "kind name")
        for field in dimensions:
            _expression(curve[field])
            if not isinstance(curve[field], str) and (curve[field] == 0 or (field != "p" and curve[field] < 0)):
                raise ValueError("曲线参数退化")
        if "center" in curve:
            _vector(curve["center"], 2, _expression)
    derived = {"line_through_angle": "point angle", "line_through_slope": "point slope",
               "line_x_eq_my_c": "m c", "line_through_points": "a b", "line_through_point_dir": "point dir",
               "intersect_line_conic": "line conic", "intersect_line_line": "a b", "point_on_conic": "conic t",
               "foot_perp": "point line", "reflect": "point line", "tangent_at": "point conic",
               "vector": "from to", "segment": "a b", "midpoint": "a b", "polygon": "pts"}
    known_points = set(points)
    known_lines = set()
    known_vectors = set()
    curve_names = {curve["name"] for curve in conics}
    for item in _items(board.get("derived", [])):
        fields = derived.get(item.get("type"))
        if fields is None:
            raise ValueError(f"未知二维构造 {item.get('type')}")
        _fields(item, "type name color dashed label emphasis " + fields, "name " + fields)
        if item["type"] == "intersect_line_conic":
            _vector(item["name"], 2, _name)
        else:
            _name(item["name"])
        kind = item["type"]
        if "conic" in item and item["conic"] not in curve_names:
            raise ValueError(f"引用未知曲线 {item['conic']}")
        for key in fields.split():
            if key in ("angle", "slope", "m", "c", "t"):
                _expression(item[key])
            elif key == "dir":
                _vector(item[key], 2)
            elif key == "pts":
                for name in _items(item[key]):
                    _name(name)
            else:
                _name(item[key])
        if kind.startswith("line_") or kind == "tangent_at":
            known_lines.add(item["name"])
        elif kind == "intersect_line_conic":
            known_points.update(item["name"])
        elif kind in ("intersect_line_line", "midpoint", "point_on_conic", "foot_perp", "reflect"):
            known_points.add(item["name"])
        elif kind == "vector":
            known_vectors.add(item["name"])
    for item in _items(board.get("readouts", [])):
        _fields(item, "id type label color of axis a b expr pts point line highlight", "id type label")
        if item["type"] == "expr":
            _expression(item["expr"])
        elif item["type"] in ("coord", "slope"):
            target = known_points if item["type"] == "coord" else known_lines
            if _name(item["of"]) not in target:
                raise ValueError(f"读数引用未知对象 {item['of']}")
        elif item["type"] == "area_triangle":
            _vector(item["pts"], 3, _name)
            if not set(item["pts"]) <= known_points:
                raise ValueError("面积读数引用未知三角形顶点")
        elif item["type"] == "distance_point_line":
            if _name(item["point"]) not in known_points or _name(item["line"]) not in known_lines:
                raise ValueError("距离读数引用未知点或直线")
        elif item["type"] == "length" and "of" in item:
            if _name(item["of"]) not in known_vectors:
                raise ValueError("长度读数引用未知向量")
        elif item["type"] in ("distance", "length", "dot"):
            target = known_vectors if item["type"] == "dot" else known_points
            if not {_name(item["a"]), _name(item["b"])} <= target:
                raise ValueError("读数引用未知几何对象")
        else:
            raise ValueError("未知二维读数类型")
    for item in _items(board.get("legend", [])):
        _fields(item, "text color", "text color")


def validated_custom_lesson(raw, domain):
    data = _sanitize(raw, [2200, 60_000])
    solid = domain == "edu-solid-geometry"
    scene = "model" if solid else "board"
    _fields(data, f"lesson steps {scene}", f"lesson steps {scene}")
    lesson = _fields(data["lesson"], "title meta language problem answerLabel answerValue answer", "title")
    _text(lesson["title"])
    _text(lesson.get("answerValue" if solid else "answer"))
    steps = _items(data["steps"])
    if not 1 <= len(steps) <= 20:
        raise ValueError("课件需要 1 至 20 个解题步骤")
    for step in steps:
        _fields(step, "title content highlight cameraPos" if solid else "title content", "title content")
        _text(step["title"])
        _text(step["content"])
    if solid:
        _validate_solid(data[scene], steps)
    else:
        _validate_board(data[scene])
    return data
