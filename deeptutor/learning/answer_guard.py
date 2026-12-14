"""Server-side answer leakage guard for guided mathematics tutoring."""

from __future__ import annotations

import ast
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from fractions import Fraction
import re
from typing import Iterable

from deeptutor.core.context import UnifiedContext


_LATEX_FRAC = re.compile(r"\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}")
_LATEX_SQRT = re.compile(r"\\sqrt\s*\{([^{}]+)\}")
_CONCLUSION = re.compile(
    r"(?:答案|正确选项|结果|最终|所以|故|因此|可得|解得|answer|therefore|thus|hence)",
    re.IGNORECASE,
)
_STEP_MARKER = re.compile(
    r"(?:第[一二三四五六七八九十\d]+步|首先|其次|然后|接着|最后|step\s*\d+)",
    re.IGNORECASE,
)


@dataclass(frozen=True, slots=True)
class AnswerGuardDecision:
    text: str
    blocked: bool = False


def _plain_math(value: str) -> str:
    text = str(value or "").strip().lower()
    previous = None
    while previous != text:
        previous = text
        text = _LATEX_FRAC.sub(r"((\1)/(\2))", text)
        text = _LATEX_SQRT.sub(r"sqrt(\1)", text)
    return (
        text.replace("$", "")
        .replace("\\(", "")
        .replace("\\)", "")
        .replace("\\[", "")
        .replace("\\]", "")
        .replace("\\cdot", "*")
        .replace("−", "-")
        .replace("–", "-")
        .replace("^", "**")
        .replace("，", ",")
        .strip()
    )


def _expression(value: str):
    text = _answer_core(value)
    if not text or len(text) > 120:
        return None
    # ``sympify`` evaluates Python-like syntax. Accept only the small algebraic
    # alphabet needed for high-school answers; quotes, brackets, underscores,
    # attributes and other executable syntax are rejected before parsing.
    if not re.fullmatch(r"[0-9a-zA-Z+\-*/().,\s]+", text):
        return None
    for exponent in re.findall(r"\*\*\s*(-?\d+)", text):
        if abs(int(exponent)) > 20:
            return None
    try:
        from sympy import simplify, sympify

        return simplify(sympify(text, evaluate=True))
    except Exception:
        return None


def _answer_core(value: str) -> str:
    text = _plain_math(value)
    if "=" in text:
        left, right = text.rsplit("=", 1)
        if re.fullmatch(r"[a-z][a-z0-9_]*", left.strip()):
            return right.strip()
    return text


def _numeric_value(value: str) -> Fraction | None:
    """Evaluate a numeric expression with a tiny, non-executable AST walker."""
    text = _answer_core(value)
    try:
        root = ast.parse(text, mode="eval").body
    except (SyntaxError, ValueError):
        return None

    def evaluate(node: ast.AST) -> Fraction:
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return Fraction(str(node.value))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            result = evaluate(node.operand)
            return result if isinstance(node.op, ast.UAdd) else -result
        if isinstance(node, ast.BinOp):
            left, right = evaluate(node.left), evaluate(node.right)
            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
            if isinstance(node.op, ast.Div):
                return left / right
            if (
                isinstance(node.op, ast.Pow)
                and right.denominator == 1
                and abs(right.numerator) <= 20
            ):
                return left ** right.numerator
        raise ValueError("unsupported numeric expression")

    try:
        return evaluate(root)
    except (ValueError, ZeroDivisionError, OverflowError):
        return None


Polynomial = dict[tuple[tuple[str, int], ...], Fraction]


def _polynomial(value: str) -> Polynomial | None:
    """Canonicalise a bounded polynomial without requiring SymPy at runtime."""
    try:
        root = ast.parse(_answer_core(value), mode="eval").body
    except (SyntaxError, ValueError):
        return None

    def clean(poly: Polynomial) -> Polynomial:
        return {term: coefficient for term, coefficient in poly.items() if coefficient}

    def add(left: Polynomial, right: Polynomial, sign: int = 1) -> Polynomial:
        result = dict(left)
        for term, coefficient in right.items():
            result[term] = result.get(term, Fraction(0)) + sign * coefficient
        return clean(result)

    def multiply(left: Polynomial, right: Polynomial) -> Polynomial:
        result: Polynomial = {}
        for left_term, left_coefficient in left.items():
            for right_term, right_coefficient in right.items():
                powers: dict[str, int] = dict(left_term)
                for name, exponent in right_term:
                    powers[name] = powers.get(name, 0) + exponent
                if sum(powers.values()) > 12:
                    raise ValueError("polynomial degree too large")
                term = tuple(sorted(powers.items()))
                result[term] = result.get(term, Fraction(0)) + (
                    left_coefficient * right_coefficient
                )
        return clean(result)

    def evaluate(node: ast.AST) -> Polynomial:
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return {(): Fraction(str(node.value))}
        if isinstance(node, ast.Name) and len(node.id) <= 12:
            return {((node.id, 1),): Fraction(1)}
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            value = evaluate(node.operand)
            return value if isinstance(node.op, ast.UAdd) else {
                term: -coefficient for term, coefficient in value.items()
            }
        if isinstance(node, ast.BinOp):
            left, right = evaluate(node.left), evaluate(node.right)
            if isinstance(node.op, ast.Add):
                return add(left, right)
            if isinstance(node.op, ast.Sub):
                return add(left, right, -1)
            if isinstance(node.op, ast.Mult):
                return multiply(left, right)
            if isinstance(node.op, ast.Div) and set(right) <= {()} and right.get(()) != 0:
                return {term: coefficient / right[()] for term, coefficient in left.items()}
            if isinstance(node.op, ast.Pow) and set(right) <= {()}:
                exponent = right.get((), Fraction(-1))
                if exponent.denominator == 1 and 0 <= exponent.numerator <= 8:
                    result: Polynomial = {(): Fraction(1)}
                    for _ in range(exponent.numerator):
                        result = multiply(result, left)
                    return result
        raise ValueError("unsupported polynomial expression")

    try:
        return clean(evaluate(root))
    except (ValueError, ZeroDivisionError, OverflowError):
        return None


def mathematically_equivalent(left: str, right: str) -> bool:
    """Return exact mathematical equivalence when both inputs are parseable."""
    left_text = _plain_math(left)
    right_text = _plain_math(right)
    if not left_text or not right_text:
        return False
    if re.sub(r"\s+", "", left_text) == re.sub(r"\s+", "", right_text):
        return True
    left_number, right_number = _numeric_value(left), _numeric_value(right)
    if left_number is not None and right_number is not None:
        return left_number == right_number
    left_poly, right_poly = _polynomial(left), _polynomial(right)
    if left_poly is not None and right_poly is not None:
        return left_poly == right_poly
    left_expr, right_expr = _expression(left_text), _expression(right_text)
    if left_expr is not None and right_expr is not None:
        try:
            from sympy import simplify

            return simplify(left_expr - right_expr) == 0
        except Exception:
            return False
    try:
        return Decimal(left_text) == Decimal(right_text)
    except InvalidOperation:
        return False


def _answer_variants(answer: str) -> set[str]:
    plain = re.sub(r"\s+", "", _plain_math(answer))
    variants = {plain} if plain else set()
    expr = _expression(answer)
    if expr is not None:
        variants.add(re.sub(r"\s+", "", str(expr)))
        try:
            variants.add(str(float(expr)).rstrip("0").rstrip("."))
        except (TypeError, ValueError):
            pass
    number = _numeric_value(answer)
    if number is not None:
        variants.add(str(number))
        variants.add(str(float(number)).rstrip("0").rstrip("."))
        sign = "-" if number.numerator < 0 else ""
        numerator = abs(number.numerator)
        variants.add(f"{sign}(({numerator})/({number.denominator}))")
        variants.add(f"{sign}({numerator})/({number.denominator})")
    return {
        item
        for item in variants
        if len(item) >= 2 or re.fullmatch(r"[a-d]|\d", item, re.IGNORECASE)
    }


def contains_expected_answer(text: str, expected_answers: Iterable[str]) -> bool:
    """Detect a stored answer in a tutor conclusion without fuzzy matching."""
    compact = re.sub(r"\s+", "", _plain_math(text))
    for answer in expected_answers:
        variants = _answer_variants(answer)
        for variant in variants:
            if re.fullmatch(r"[a-d]", variant, re.IGNORECASE):
                choice = re.compile(
                    rf"(?:答案|正确选项|选择|选|answer)(?:是|为|:|：)?[（(]?{re.escape(variant)}[)）]?(?:$|[。,.，])",
                    re.IGNORECASE,
                )
                if choice.search(compact):
                    return True
            elif re.fullmatch(r"[-+]?\d+(?:\.\d+)?", variant):
                numeric = re.compile(rf"(?<![\d.]){re.escape(variant)}(?![\d.])")
                if _CONCLUSION.search(text) and numeric.search(compact):
                    return True
            elif _CONCLUSION.search(text) and variant in compact:
                return True
    return False


def _looks_like_full_solution(text: str) -> bool:
    """Conservatively catch long end-to-end derivations even without a secret."""
    equation_count = len(re.findall(r"(?:=|⇒|=>|\\Rightarrow)", text))
    step_count = len(_STEP_MARKER.findall(text))
    return (
        bool(_CONCLUSION.search(text))
        and equation_count >= 4
        and (len(text) >= 300 or step_count >= 3)
    )


def mastery_expected_answers(context: UnifiedContext) -> tuple[str, ...]:
    answers = context.metadata.get("_mastery_guard_answers") or []
    if isinstance(answers, str):
        answers = [answers]
    return tuple(str(answer).strip() for answer in answers if str(answer).strip())


def guard_mastery_text(
    text: str,
    context: UnifiedContext,
    *,
    final: bool,
) -> AnswerGuardDecision:
    """Block direct conclusions while retaining ordinary Socratic guidance."""
    expected_answers = mastery_expected_answers(context)
    bare_final_answer = final and any(
        mathematically_equivalent(text.strip("。.!！"), answer)
        for answer in expected_answers
    )
    if (
        not contains_expected_answer(text, expected_answers)
        and not bare_final_answer
        and not _looks_like_full_solution(text)
    ):
        return AnswerGuardDecision(text=text)
    if not final:
        return AnswerGuardDecision(text="", blocked=True)
    language = str(context.language or "zh").lower()
    safe = (
        "我们先不直接公布答案。请你只完成当前这一步：写出题目中已知条件对应的关系式，"
        "并说明你准备使用哪个定理或公式？"
        if language.startswith("zh")
        else "Let's not reveal the answer yet. First write the relation implied by the given "
        "conditions and name the theorem or formula you would use."
    )
    return AnswerGuardDecision(text=safe, blocked=True)


__all__ = [
    "AnswerGuardDecision",
    "contains_expected_answer",
    "guard_mastery_text",
    "mathematically_equivalent",
    "mastery_expected_answers",
]
