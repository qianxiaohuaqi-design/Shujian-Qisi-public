"""Recognize the historical workbench prompt stored with a failed chat turn."""

from __future__ import annotations

# Frozen text emitted by the old workbench. Even a one-character edit is a custom exercise.
_ORIGINAL = {
    "edu-solid-geometry": ("preset-a", "在正四棱锥 P-ABCD 中，底面正方形 ABCD 的边长为 2，高 PO = 1（O 为底面中心），E 为侧棱 PC 的中点。1. 建立适当的空间直角坐标系，写出各顶点的空间坐标；2. 计算侧棱中点 E 的坐标及直线 BE 的方向向量；3. 确定平面 PAC 的法向量；4. 利用空间向量数量积公式，求直线 BE 与平面 PAC 所成角的正弦值；5. 构造 3D 可视化交互场景，动态展示四棱锥几何模型、空间直角坐标系、线面角与法向量投影。"),
    "edu-analytic-geometry": ("preset-b", "已知抛物线标准方程为 y^2 = 4x，其焦点为 F(1, 0)，准线为 l: x = -1。过焦点 F 作倾斜角为 θ 的动直线与抛物线交于 A, B 两点。1. 计算弦长公式与中点坐标；2. 证明以焦点弦 AB 为直径的圆必与准线 l 相切；3. 构建 2D 交互课件：动态调节直线倾斜角 θ，实时观察抛物线、焦点弦 AB、以 AB 为直径的圆以及准线相切切点，直观验证相切几何性质。"),
}
_HEADINGS = {
    "这是由课件工作台发起的【立体几何】交互式课件生成任务。": "edu-solid-geometry",
    "这是由课件工作台发起的【解析几何】交互式课件生成任务。": "edu-analytic-geometry",
    "这是由课件工作台发起的【智能几何（立体/解析自适应）】交互式课件生成任务。": "auto",
}


def legacy_workbench_config(config, message, attachments):
    if config.get("courseware_domain") or config.get("required_artifact_suffix") != ".html":
        return {}
    normalized = str(message or "").replace("\r\n", "\n")
    domain = _HEADINGS.get(normalized.partition("\n")[0])
    if not domain:
        return {}
    before, marker, _ = normalized.rpartition("\n【当前运行环境与最短执行路径】\n")
    _, question_marker, question = before.partition("\n【题目与补充要求】\n")
    if not marker or not question_marker or not question.strip():
        return {}
    preset, original = _ORIGINAL.get(domain, ("", ""))
    return {"courseware_domain": domain,
            "courseware_preset": preset if not attachments and question.strip() == original else ""}
