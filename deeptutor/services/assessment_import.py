"""Bounded, two-step assessment imports using the existing scoped session SQLite."""
from __future__ import annotations

import csv
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import hashlib
from io import BytesIO, StringIO
import json
from pathlib import Path
import sqlite3
from typing import Any
import uuid
from xml.etree.ElementTree import iterparse
from zipfile import ZipFile

from deeptutor.services.session import get_sqlite_session_store

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 5000
MAX_UNPACKED_BYTES = 32 * 1024 * 1024
COLUMNS = (
    "assessment_id", "assessment_name", "question_id", "question_label", "subquestion_id",
    "student_id", "class_name", "assessment_type", "date", "knowledge_points",
    "question_type", "score", "max_score", "error_code",
)
ASSESSMENT_TYPES = ("作业", "周测", "月考", "模拟考")
QUESTION_TYPES = ("单选", "多选", "填空", "解答", "选做")
IDENTITY = ("assessment_id", "class_name", "student_id", "question_id", "subquestion_id")
STORED_COLUMNS = tuple(c for c in COLUMNS if c not in ("score", "max_score")) + ("score_cents", "max_score_cents")


def template_bytes(format: str = "csv") -> bytes:
    rows = [list(COLUMNS), [
        "demo-ellipse-01", "椭圆单元周测", "Q1", "椭圆弦中点", "1", "S001",
        "高二演示班", "周测", "2026-09-01", '["椭圆","韦达定理"]', "解答", 4, 6, "calculation",
    ]]
    if format == "xlsx":
        from openpyxl import Workbook
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "data"
        for row in rows:
            sheet.append(row)
        output = BytesIO()
        workbook.save(output)
        workbook.close()
        return output.getvalue()
    if format != "csv":
        raise ValueError("仅支持 csv 或 xlsx 模板")
    output = StringIO(newline="")
    csv.writer(output).writerows(rows)
    return output.getvalue().encode("utf-8-sig")


def _spreadsheet_rows(content: bytes) -> list[list[Any]]:
    if content.startswith(bytes.fromhex("D0CF11E0")):
        raise ValueError("不支持加密或旧版 Excel，请取消密码并另存为 .xlsx")
    try:
        with ZipFile(BytesIO(content)) as archive:
            members = archive.infolist()
            if len(members) > 256 or sum(m.file_size for m in members) > MAX_UNPACKED_BYTES:
                raise ValueError("工作簿解压体积或内部文件数超限，请拆分文件")
            for member in members:
                if member.flag_bits & 1:
                    raise ValueError("不支持加密工作簿，请取消密码后导入")
                if member.file_size > max(1, member.compress_size) * 200:
                    raise ValueError("工作簿压缩比例异常，请另存为 CSV 后导入")
                if member.filename.endswith(".xml"):
                    xml = archive.read(member)
                    # Reject UTF-16 entity declarations as well as ordinary UTF-8 XML.
                    declarations = xml.replace(b"\x00", b"").upper()
                    if b"<!DOCTYPE" in declarations or b"<!ENTITY" in declarations:
                        raise ValueError("工作簿包含不支持的 XML 实体，请另存为 CSV")
                    if member.filename.startswith("xl/worksheets/"):
                        count = 0
                        for _, element in iterparse(BytesIO(xml), events=("end",)):
                            if element.tag.rsplit("}", 1)[-1] == "row":
                                count += 1
                                row_number = element.attrib.get("r", str(count))
                                if not row_number.isdigit() or int(row_number) > MAX_ROWS + 1 or count > MAX_ROWS + 1:
                                    raise ValueError(f"数据超过 {MAX_ROWS} 行或行号异常，请拆分文件")
                            element.clear()
        from openpyxl import load_workbook
        workbook = load_workbook(BytesIO(content), read_only=True, data_only=False, keep_links=False)
        try:
            if len(workbook.sheetnames) != 1 or len(workbook.worksheets) != 1:
                raise ValueError("模板仅支持一个数据工作表，请删除多余工作表或分开导入")
            sheet = workbook.worksheets[0]
            if sheet.max_row and sheet.max_row > MAX_ROWS + 1:
                raise ValueError(f"数据超过 {MAX_ROWS} 行，请拆分文件")
            sheet.reset_dimensions()
            rows = []
            for cells in sheet.iter_rows(max_row=MAX_ROWS + 2):
                if any(cell.data_type == "f" for cell in cells):
                    raise ValueError("工作簿含公式单元格，请复制并粘贴为数值后导入")
                rows.append([cell.value for cell in cells])
            return rows
        finally:
            workbook.close()
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("无法读取工作簿，文件可能损坏或已加密；请另存为标准 .xlsx 或 CSV") from exc


def _money(value: Any, label: str) -> int:
    try:
        amount = Decimal(str(value).strip())
        if not amount.is_finite() or amount < 0 or amount > 10000 or amount * 100 != (amount * 100).to_integral_value():
            raise ValueError()
        return int(amount * 100)
    except (InvalidOperation, ValueError):
        raise ValueError(f"{label}须为 0–10000 之间、最多两位小数的分数") from None


def _normalize(raw: dict[str, Any]) -> dict[str, Any]:
    row = {}
    for key in COLUMNS:
        if key in ("score", "max_score", "knowledge_points"):
            continue
        value = raw[key]
        if key == "date" and isinstance(value, (date, datetime)):
            value = value.strftime("%Y-%m-%d")
        text = str(value).strip() if value is not None else ""
        if len(text) > 200 or (not text and key not in ("subquestion_id", "error_code")):
            raise ValueError(f"{key} 不能为空且不得超过 200 字（小问编号、错因可留空）")
        row[key] = text
    try:
        if date.fromisoformat(row["date"]).isoformat() != row["date"]:
            raise ValueError()
    except ValueError:
        raise ValueError("date 请填写 YYYY-MM-DD 格式的有效日期") from None
    if row["assessment_type"] not in ASSESSMENT_TYPES:
        raise ValueError("assessment_type 仅支持作业、周测、月考、模拟考")
    if row["question_type"] not in QUESTION_TYPES:
        raise ValueError("question_type 仅支持单选、多选、填空、解答、选做")
    try:
        points = json.loads(str(raw["knowledge_points"]))
        if not isinstance(points, list) or not 1 <= len(points) <= 20:
            raise ValueError()
        if any(not isinstance(p, str) or not p.strip() or len(p) > 80 for p in points):
            raise ValueError()
    except (ValueError, TypeError):
        raise ValueError('knowledge_points 请填写非空 JSON 字符串数组，如 ["椭圆","韦达定理"]') from None
    row["knowledge_points"] = sorted(set(p.strip() for p in points))
    row["score_cents"] = _money(raw["score"], "score")
    row["max_score_cents"] = _money(raw["max_score"], "max_score")
    if row["max_score_cents"] == 0 or row["score_cents"] > row["max_score_cents"]:
        raise ValueError("max_score 必须大于 0，score 不得超过 max_score")
    return row


def parse_assessment(filename: str, content: bytes) -> dict[str, Any]:
    if not content or len(content) > MAX_BYTES:
        raise ValueError("文件为空或超过 5 MB，请检查或拆分文件")
    suffix = Path(filename).suffix.lower()
    if suffix == ".csv":
        try:
            reader = csv.reader(StringIO(content.decode("utf-8-sig"), newline=""), strict=True)
            rows = []
            for row in reader:
                rows.append(row)
                if len(rows) > MAX_ROWS + 1:
                    raise ValueError(f"数据超过 {MAX_ROWS} 行，请拆分文件")
        except (UnicodeError, csv.Error) as exc:
            raise ValueError("CSV 格式无法读取，请保存为 UTF-8 CSV 并检查引号与分隔符") from exc
    elif suffix == ".xlsx":
        rows = _spreadsheet_rows(content)
    else:
        raise ValueError("仅支持 .csv 和 .xlsx 文件")
    # Ignore trailing empty spreadsheet cells, but never silently drop populated columns.
    header = [str(c).strip() if c is not None else "" for c in (rows[0] if rows else [])]
    while header and not header[-1]:
        header.pop()
    if len(header) != len(set(header)) or set(header) != set(COLUMNS):
        raise ValueError("列名不匹配或重复，请下载模板并保留全部列名：" + ", ".join(COLUMNS))
    normalized, errors, warnings = [], [], []
    seen, parents, assessments, questions = set(), {}, {}, {}
    for number, cells in enumerate(rows[1:], 2):
        if not any(c is not None and str(c).strip() for c in cells):
            continue
        if number > MAX_ROWS + 1:
            raise ValueError(f"数据超过 {MAX_ROWS} 行，请拆分文件")
        try:
            if any(c is not None and str(c).strip() for c in cells[len(header):]):
                raise ValueError("存在未命名的额外列，请按模板整理")
            raw = dict(zip(header, (cells + [None] * len(header))[:len(header)]))
            row = _normalize(raw)
            key = tuple(row[c] for c in IDENTITY)
            if key in seen:
                raise ValueError("同一测评、班级、学生、题号和小问重复，请保留一条")
            parts = parents.setdefault(key[:-1], set())
            if parts and (not key[-1] or "" in parts):
                raise ValueError("同一道题不能同时导入总分行和小问行，否则会重复计分")
            assessment_key = (row["assessment_id"], row["class_name"])
            assessment_spec = tuple(row[c] for c in ("assessment_name", "assessment_type", "date"))
            question_key = (*assessment_key, row["question_id"], row["subquestion_id"])
            question_spec = (row["question_label"], row["question_type"], row["max_score_cents"], row["knowledge_points"])
            if assessment_key in assessments and assessments[assessment_key] != assessment_spec:
                raise ValueError("同一测评和班级的名称、类型、日期必须一致")
            if question_key in questions and questions[question_key] != question_spec:
                raise ValueError("同一题目小问的题型、满分和知识点必须一致")
            seen.add(key)
            parts.add(key[-1])
            assessments[assessment_key] = assessment_spec
            questions[question_key] = question_spec
            row["source_row"] = number
            normalized.append(row)
        except ValueError as exc:
            errors.append({"row": number, "message": str(exc)})
            if len(errors) >= 50:
                warnings.append("仅显示前 50 个错误，请修正后重新预检")
                break
    if not normalized and not errors:
        errors.append({"row": 2, "message": "没有可导入的数据行"})
    if any(len(r["knowledge_points"]) > 1 for r in normalized):
        warnings.append("每行分数仅计入总分一次；行内多个知识点按等权分摊。若需不同权重，请拆分有明确分值的小问行。")
    canonical = sorted(({k: v for k, v in r.items() if k != "source_row"} for r in normalized), key=lambda r: tuple(r[c] for c in IDENTITY))
    fingerprint = hashlib.sha256(json.dumps({"version": 1, "rows": canonical}, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    return {"rows": normalized, "errors": errors, "warnings": warnings, "fingerprint": fingerprint}


def public_row(row: dict[str, Any]) -> dict[str, Any]:
    result = dict(row)
    if isinstance(result["knowledge_points"], str):
        result["knowledge_points"] = json.loads(result["knowledge_points"])
    result["score"] = result.pop("score_cents") / 100
    result["max_score"] = result.pop("max_score_cents") / 100
    return result


class AssessmentImportService:
    def __init__(self, store=None):
        self.store = store or get_sqlite_session_store()
        with self.store._connect() as conn:
            conn.execute("""CREATE TABLE IF NOT EXISTS assessment_imports (
                id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL UNIQUE,
                filename TEXT NOT NULL, row_count INTEGER NOT NULL, created_at TEXT NOT NULL
            )""")
            text_columns = ", ".join(f'"{c}" TEXT NOT NULL' for c in STORED_COLUMNS if not c.endswith("_cents"))
            conn.execute(f"""CREATE TABLE IF NOT EXISTS assessment_rows (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                import_id TEXT NOT NULL REFERENCES assessment_imports(id) ON DELETE CASCADE,
                source_row INTEGER NOT NULL, {text_columns},
                score_cents INTEGER NOT NULL CHECK(score_cents >= 0),
                max_score_cents INTEGER NOT NULL CHECK(max_score_cents > 0 AND score_cents <= max_score_cents),
                UNIQUE(assessment_id, class_name, student_id, question_id, subquestion_id)
            )""")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_assessment_class_date ON assessment_rows(class_name, date)")

    def preview(self, parsed: dict[str, Any]) -> dict[str, Any]:
        with self.store._connect() as conn:
            duplicate = conn.execute("SELECT id FROM assessment_imports WHERE fingerprint=?", (parsed["fingerprint"],)).fetchone()
            errors = parsed["errors"] + ([] if duplicate else self._existing_conflicts(conn, parsed))
        return {"valid": not errors, "row_count": len(parsed["rows"]),
                "errors": errors[:50], "warnings": parsed["warnings"],
                "duplicate_batch_id": duplicate["id"] if duplicate else None,
                "fingerprint": parsed["fingerprint"], "rows": [public_row(r) for r in parsed["rows"][:20]]}

    @staticmethod
    def _existing_conflicts(conn, parsed: dict[str, Any]) -> list[dict[str, Any]]:
        ids = sorted({r["assessment_id"] for r in parsed["rows"]})
        existing = []
        for start in range(0, len(ids), 500):
            chunk = ids[start:start + 500]
            existing.extend(dict(r) for r in conn.execute(
                f"SELECT * FROM assessment_rows WHERE assessment_id IN ({','.join('?' for _ in chunk)})", chunk,
            ))
        identities, parents, assessments, questions = set(), {}, {}, {}
        for row in existing:
            key = tuple(row[c] for c in IDENTITY)
            identities.add(key)
            parents.setdefault(key[:-1], set()).add(key[-1])
            assessment_key = (row["assessment_id"], row["class_name"])
            assessments[assessment_key] = tuple(row[c] for c in ("assessment_name", "assessment_type", "date"))
            questions[(*assessment_key, row["question_id"], row["subquestion_id"])] = (
                row["question_label"], row["question_type"], row["max_score_cents"], json.loads(row["knowledge_points"]),
            )
        errors = []
        for row in parsed["rows"]:
            key = tuple(row[c] for c in IDENTITY)
            assessment_key = (row["assessment_id"], row["class_name"])
            question_key = (*assessment_key, row["question_id"], row["subquestion_id"])
            parts = parents.get(key[:-1], set())
            message = ""
            if key in identities:
                message = "该作答已存在于其他批次，请移除重复记录或先删除旧批次"
            elif parts and (not key[-1] or "" in parts):
                message = "已有该题总分或小问记录，不能混合导入造成重复计分"
            elif assessment_key in assessments and assessments[assessment_key] != tuple(row[c] for c in ("assessment_name", "assessment_type", "date")):
                message = "测评名称、类型或日期与已有批次不一致"
            elif question_key in questions and questions[question_key] != (row["question_label"], row["question_type"], row["max_score_cents"], row["knowledge_points"]):
                message = "该小问的题型、满分或知识点与已有批次不一致"
            if message:
                errors.append({"row": row["source_row"], "message": message})
            if len(errors) >= 50:
                break
        return errors

    def commit(self, filename: str, parsed: dict[str, Any], fingerprint: str) -> dict[str, Any]:
        if parsed["errors"]:
            raise ValueError("数据仍有错误，请先完成预检并修正所有错误行")
        if fingerprint != parsed["fingerprint"]:
            raise ValueError("文件已变化，请重新预检后确认导入")
        batch_id = "ai_" + uuid.uuid4().hex[:16]
        try:
            with self.store._connect() as conn:
                conn.execute("BEGIN IMMEDIATE")
                old = conn.execute("SELECT * FROM assessment_imports WHERE fingerprint=?", (fingerprint,)).fetchone()
                if old:
                    return {"batch": dict(old), "duplicate": True}
                conflicts = self._existing_conflicts(conn, parsed)
                if conflicts:
                    raise ValueError(f"第 {conflicts[0]['row']} 行：{conflicts[0]['message']}；本批次未导入")
                conn.execute("INSERT INTO assessment_imports VALUES (?, ?, ?, ?, ?)", (
                    batch_id, fingerprint, Path(filename).name[:200], len(parsed["rows"]), datetime.now(timezone.utc).isoformat(),
                ))
                names = ("import_id", "source_row", *STORED_COLUMNS)
                placeholders = ",".join("?" for _ in names)
                for row in parsed["rows"]:
                    values = [json.dumps(row[c], ensure_ascii=False) if c == "knowledge_points" else row[c] for c in STORED_COLUMNS]
                    conn.execute(f"INSERT INTO assessment_rows ({','.join(names)}) VALUES ({placeholders})", (batch_id, row["source_row"], *values))
                batch = conn.execute("SELECT * FROM assessment_imports WHERE id=?", (batch_id,)).fetchone()
                return {"batch": dict(batch), "duplicate": False}
        except sqlite3.IntegrityError as exc:
            raise ValueError("部分作答已存在于其他批次；本批次未导入。请移除重复记录，或删除旧批次后重新导入。") from exc

    def list_batches(self) -> list[dict[str, Any]]:
        with self.store._connect() as conn:
            return [dict(r) for r in conn.execute("SELECT * FROM assessment_imports ORDER BY created_at DESC")]

    def delete_batch(self, batch_id: str) -> bool:
        with self.store._connect() as conn:
            return conn.execute("DELETE FROM assessment_imports WHERE id=?", (batch_id,)).rowcount > 0
