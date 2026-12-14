"""Deterministic grading; no model calls and no expression evaluation."""

from decimal import Decimal, InvalidOperation, localcontext
import unicodedata
from .repository import fail, text


def decimal(value):
    value = str(value).strip()
    if len(value) > 100:
        raise ValueError("numeric length")
    try:
        result = Decimal(value)
    except InvalidOperation:
        raise ValueError("not a number") from None
    if not result.is_finite() or (result and not -100 <= result.adjusted() <= 100):
        raise ValueError("nonfinite or out of range")
    return result


def normalized(value):
    return unicodedata.normalize("NFKC", str(value)).strip()


def validate_questions(questions):
    if not isinstance(questions, list) or not 1 <= len(questions) <= 100:
        fail(422, "活动需要1至100道题")
    clean = []
    ids = set()
    for q in questions:
        if not isinstance(q, dict):
            fail(422, "题目格式错误")
        key = text(q.get("id"), 100)
        if key in ids:
            fail(422, "题目编号重复")
        ids.add(key)
        kind = q.get("kind")
        if kind not in ("single", "number", "text"):
            fail(422, "仅支持单选、数值和文本填空")
        try:
            points = decimal(q.get("points", 5))
            if not 0 < points <= 1000 or points != points.quantize(Decimal("0.01")):
                raise ValueError()
        except ValueError:
            fail(422, "分值须为正数且最多两位小数")
        result = {
            "id": key,
            "prompt": text(q.get("prompt"), 20000),
            "kind": kind,
            "points": float(points),
            "knowledge": text(q.get("knowledge", ""), 200, False),
            "explanation": text(q.get("explanation", ""), 20000, False),
            "provenance": text(q.get("provenance", "teacher_authored"), 200, False),
        }
        answer = q.get("answer")
        if kind == "single":
            options = q.get("options")
            if (
                not isinstance(options, dict)
                or not 2 <= len(options) <= 10
                or not isinstance(answer, str)
                or answer not in options
            ):
                fail(422, "单选题必须提供选项和有效答案")
            if any(not isinstance(k, str) or k != k.strip() for k in options):
                fail(422, "选项编号不可带首尾空白")
            result["options"] = {text(k, 20): text(v, 5000) for k, v in options.items()}
            result["answer"] = answer
        elif kind == "number":
            try:
                result["answer"] = str(decimal(answer))
                tol = decimal(q.get("tolerance", "0"))
                if tol < 0:
                    raise ValueError()
                result["tolerance"] = str(tol)
            except ValueError:
                fail(422, "数值答案与误差范围无效")
        else:
            if isinstance(answer, str):
                answer = [answer]
            if not isinstance(answer, list) or not 1 <= len(answer) <= 20:
                fail(422, "文本答案需要明确答案集合")
            result["answer"] = [normalized(text(a, 1000)) for a in answer]
        for k in ("source_url", "source_question", "synthetic", "license", "attribution"):
            if k in q and isinstance(q[k], (str, bool)):
                result[k] = q[k]
        clean.append(result)
    return clean


def grade_answer(question, submitted_value):
    value = normalized(submitted_value)
    correct = False
    if value:
        if question["kind"] == "single":
            correct = value == question["answer"]
        elif question["kind"] == "text":
            correct = value in question["answer"]
        else:
            try:
                with localcontext() as ctx:
                    ctx.prec = 400
                    correct = abs(decimal(value) - decimal(question["answer"])) <= decimal(
                        question["tolerance"]
                    )
            except ValueError:
                pass
    return {
        "question_id": question["id"],
        "answer": value,
        "is_correct": correct,
        "score_cents": int(Decimal(str(question["points"])) * 100) if correct else 0,
    }
