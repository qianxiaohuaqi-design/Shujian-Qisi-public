"""Reproducible assessment metrics; no model calls or guessed student facts."""
from __future__ import annotations

from collections import defaultdict
from datetime import date
import json
from typing import Any

from deeptutor.services.assessment_import import AssessmentImportService, public_row

MAX_REPORT_ROWS = 50000
MAX_REPORT_POINTS = 100000
WEAK_RATE = 60


def _attempt(row):
    return tuple(row[c] for c in ("assessment_id", "class_name", "student_id", "question_id"))


def _student(row):
    return row["class_name"], row["student_id"]


def _rate(score, maximum):
    return round(100 * score / maximum, 2) if maximum else None


def _metrics(rows: list[dict[str, Any]]) -> dict[str, Any]:
    earned = sum(r["score_cents"] for r in rows)
    maximum = sum(r["max_score_cents"] for r in rows)
    attempts: dict[tuple, list] = defaultdict(list)
    for row in rows:
        attempts[_attempt(row)].append(row)
    incorrect = sum(any(r["score_cents"] < r["max_score_cents"] for r in group) for group in attempts.values())
    return {
        "row_count": len(rows), "attempt_count": len(attempts),
        "student_count": len({_student(r) for r in rows}),
        "score": earned / 100, "max_score": maximum / 100, "lost_score": (maximum - earned) / 100,
        "score_rate": _rate(earned, maximum), "incorrect_attempts": incorrect,
        "incorrect_rate": _rate(incorrect, len(attempts)),
        "evidence_row_ids": [r["id"] for r in rows[:20]], "evidence_truncated": len(rows) > 20,
    }


def _groups(rows, keys):
    groups = defaultdict(list)
    for row in rows:
        groups[tuple(row[k] for k in keys)].append(row)
    return [dict(zip(keys, key), **_metrics(group)) for key, group in sorted(groups.items())]


def _knowledge_rows(rows):
    allocated = []
    for row in rows:
        points = sorted(set(row["knowledge_points"]))
        if not points:
            points = ["未标注知识点"]
        score, score_extra = divmod(row["score_cents"], len(points))
        maximum, max_extra = divmod(row["max_score_cents"], len(points))
        for i, point in enumerate(points):
            allocated.append({**row, "knowledge_point": point,
                              "score_cents": score + int(i < score_extra),
                              "max_score_cents": maximum + int(i < max_extra)})
    return allocated


def build_report(rows: list[dict[str, Any]], filters: dict[str, Any] | None = None) -> dict[str, Any]:
    # Historical/corrupt zero-denominator records must not fabricate a percentage.
    usable = [r for r in rows if r["max_score_cents"] > 0 and 0 <= r["score_cents"] <= r["max_score_cents"]]
    if sum(max(1, len(r["knowledge_points"])) for r in usable) > MAX_REPORT_POINTS:
        raise ValueError("知识点关联数量超过统计上限，请按班级、测评或日期缩小范围")
    allocated = _knowledge_rows(usable)
    points = sorted(_groups(allocated, ("knowledge_point",)), key=lambda g: (g["score_rate"] if g["score_rate"] is not None else 101, g["knowledge_point"]))
    students = _groups(usable, ("class_name", "student_id"))
    student_points = _groups(allocated, ("class_name", "student_id", "knowledge_point"))
    weak_by_student = defaultdict(list)
    weak_count_by_point = defaultdict(int)
    for group in student_points:
        if group["score_rate"] is not None and group["score_rate"] < WEAK_RATE:
            weak_by_student[(group["class_name"], group["student_id"])].append(group)
            weak_count_by_point[group["knowledge_point"]] += 1
    for student in students:
        student["weak_points"] = sorted(weak_by_student[(student["class_name"], student["student_id"])], key=lambda g: g["score_rate"])
    summary = _metrics(usable)
    summary.update({
        "assessment_count": len({(r["assessment_id"], r["class_name"]) for r in usable}),
        "question_count": len({(r["assessment_id"], r["class_name"], r["question_id"]) for r in usable}),
        "date_from": min((r["date"] for r in usable), default=None),
        "date_to": max((r["date"] for r in usable), default=None),
        "updated_at": max((r.get("imported_at", "") for r in usable), default=None),
        "excluded_rows": len(rows) - len(usable),
    })
    questions = _groups(usable, ("assessment_id", "class_name", "question_id", "question_label"))
    questions.sort(key=lambda g: (-g["incorrect_attempts"], -g["lost_score"], g["question_id"]))
    mistakes = [{**r, "error_code": r["error_code"] or "unclassified"} for r in usable if r["score_cents"] < r["max_score_cents"]]
    errors = sorted(_groups(mistakes, ("error_code",)), key=lambda g: (-g["lost_score"], g["error_code"]))
    common = []
    for point in points:
        affected = weak_count_by_point[point["knowledge_point"]]
        if affected >= 2 and affected / point["student_count"] >= 0.3:
            common.append({**point, "weak_student_count": affected})
    report = {
        "schema_version": 1, "filters": filters or {}, "summary": summary,
        "knowledge_points": points, "question_types": _groups(usable, ("question_type",)),
        "classes": _groups(usable, ("class_name",)),
        "errors": errors, "questions": questions, "students": students, "common_weaknesses": common,
        "rules": {
            "score_rate": "得分合计 / 满分合计 × 100；按原始分值加权，不是学生百分比的简单平均。",
            "incorrect_attempt": "同一测评、班级、学生、题号为一次作答；任一小问失分算一次非满分作答。",
            "knowledge_allocation": "每行分值在知识点间等分；百分之一分余数按知识点名称排序分配。总分只计算原始行一次。",
            "common_weakness": "知识点得分率低于 60% 的学生至少 2 人且占该知识点样本学生至少 30%。",
            "evidence": "指标附前 20 个原始行编号；完整明细可按相同条件下钻。样本仅代表已导入作答，不推断缺考或未提交。",
        },
    }
    report["advice"] = _advice(report)
    return report


def _advice(report):
    if not report["summary"]["row_count"]:
        return [{"kind": "data", "text": "当前范围没有有效作答，请先导入数据或调整筛选条件。", "metric": "summary.row_count", "evidence_row_ids": []}]
    low = [p for p in report["knowledge_points"] if p["score_rate"] is not None and p["score_rate"] < WEAK_RATE]
    question = next((q for q in report["questions"] if q["incorrect_attempts"]), None)
    weak_students = [s for s in report["students"] if s["weak_points"]]
    advanced = [s for s in report["students"] if s["score_rate"] is not None and s["score_rate"] >= 85]
    advice = []
    if low:
        p = low[0]
        advice.append({"kind": "review", "text": f"优先复习“{p['knowledge_point']}”：已导入样本得分率 {p['score_rate']}%，涉及 {p['student_count']} 名学生。先核对典型失分步骤，再安排同类变式。", "metric": "knowledge_points", "knowledge_point": p["knowledge_point"], "evidence_row_ids": p["evidence_row_ids"]})
    else:
        advice.append({"kind": "review", "text": "当前样本中没有得分率低于 60% 的知识点，可维持复习进度，并由教师检查样本覆盖是否充分。", "metric": "knowledge_points", "evidence_row_ids": report["summary"]["evidence_row_ids"]})
    advice.append({"kind": "differentiation", "text": f"分层练习：{len(weak_students)} 名学生存在知识点薄弱项，可从个人明细选择补差题；{len(advanced)} 名学生总得分率达到 85%，可尝试拓展或一题多解。以上仅基于当前导入范围。", "metric": "students", "evidence_row_ids": list(dict.fromkeys(i for s in (weak_students + advanced) for i in s["evidence_row_ids"]))[:20]})
    if question:
        advice.append({"kind": "paper_review", "text": f"讲评优先关注“{question['question_label']}”（{question['assessment_id']} / {question['class_name']}）：{question['incorrect_attempts']} 次作答未满分，累计失分 {question['lost_score']} 分。先展示共性错因，再分小问讨论。", "metric": "questions", "assessment_id": question["assessment_id"], "class_name": question["class_name"], "question_id": question["question_id"], "evidence_row_ids": question["evidence_row_ids"]})
    else:
        advice.append({"kind": "paper_review", "text": "当前样本作答均为满分，可在讲评中比较不同解法；不能据此推断未导入题目或学生的表现。", "metric": "questions", "evidence_row_ids": report["summary"]["evidence_row_ids"]})
    return advice


def _where(filters):
    clauses, values = [], []
    for key in ("class_name", "student_id", "assessment_id", "assessment_type", "question_id", "subquestion_id", "question_type"):
        if filters.get(key) is not None:
            clauses.append(f"r.{key}=?")
            values.append(filters[key])
    for key, operator in (("date_from", ">="), ("date_to", "<=")):
        if filters.get(key):
            try:
                parsed = date.fromisoformat(filters[key])
                if parsed.isoformat() != filters[key]:
                    raise ValueError()
            except ValueError:
                raise ValueError("日期筛选须为 YYYY-MM-DD") from None
            clauses.append(f"r.date {operator} ?")
            values.append(parsed.isoformat())
    if filters.get("date_from") and filters.get("date_to") and filters["date_from"] > filters["date_to"]:
        raise ValueError("开始日期不能晚于结束日期")
    if filters.get("knowledge_point"):
        clauses.append("EXISTS (SELECT 1 FROM json_each(r.knowledge_points) WHERE value=?)")
        values.append(filters["knowledge_point"])
    if filters.get("error_code"):
        clauses.append("r.score_cents < r.max_score_cents AND COALESCE(NULLIF(r.error_code, ''), 'unclassified')=?")
        values.append(filters["error_code"])
    return (" WHERE " + " AND ".join(clauses) if clauses else ""), values


class AssessmentAnalyticsService:
    def __init__(self, imports: AssessmentImportService | None = None):
        self.imports = imports or AssessmentImportService()

    def report(self, filters: dict[str, Any]) -> dict[str, Any]:
        where, values = _where(filters)
        with self.imports.store._connect() as conn:
            rows = [dict(r) for r in conn.execute(
                "SELECT r.*, b.created_at AS imported_at FROM assessment_rows r JOIN assessment_imports b ON b.id=r.import_id" + where + " ORDER BY r.id LIMIT ?", (*values, MAX_REPORT_ROWS + 1),
            )]
        if len(rows) > MAX_REPORT_ROWS:
            raise ValueError("统计范围超过 50000 行，请按班级、测评或日期缩小范围")
        for row in rows:
            row["knowledge_points"] = json.loads(row["knowledge_points"])
        return build_report(rows, filters)

    def evidence(self, filters, offset=0, limit=100):
        where, values = _where(filters)
        with self.imports.store._connect() as conn:
            total = conn.execute("SELECT COUNT(*) FROM assessment_rows r" + where, values).fetchone()[0]
            rows = conn.execute("SELECT r.* FROM assessment_rows r" + where + " ORDER BY r.id LIMIT ? OFFSET ?", (*values, limit, offset)).fetchall()
        return {"total": total, "offset": offset, "limit": limit, "items": [public_row(dict(r)) for r in rows]}

    def options(self):
        with self.imports.store._connect() as conn:
            classes = [r[0] for r in conn.execute("SELECT DISTINCT class_name FROM assessment_rows ORDER BY class_name")]
            assessments = [dict(r) for r in conn.execute("SELECT DISTINCT assessment_id, assessment_name, class_name, assessment_type, date FROM assessment_rows ORDER BY date DESC, assessment_id")]
        return {"classes": classes, "assessments": assessments}
