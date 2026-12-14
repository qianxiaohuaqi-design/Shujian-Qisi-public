"""Courseware service: Persistent local storage, indexing, generation, and deletion

for EduLab interactive HTML courseware files.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import uuid
from collections.abc import Iterator
from datetime import datetime, timezone
from functools import lru_cache
from html import unescape
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger("deeptutor.services.courseware")

MAX_COURSEWARE_IMPORT_BYTES = 20 * 1024 * 1024
SUPPORTED_COURSEWARE_DOMAINS = {
    "edu-analytic-geometry",
    "edu-solid-geometry",
}
EXAMPLES_DIR = Path(__file__).with_name("examples")


@lru_cache(maxsize=1)
def _default_lessons() -> tuple[dict, ...]:
  return tuple(json.loads((EXAMPLES_DIR / "index.json").read_text(encoding="utf-8")))


class CoursewareService:

  def __init__(self, data_dir: Optional[Path] = None):
    if data_dir is None:
      from deeptutor.multi_user.paths import get_current_path_service

      data_dir = get_current_path_service().user_data_dir / "courseware"

    self.data_dir = data_dir
    self.data_dir.mkdir(parents=True, exist_ok=True)
    self.index_file = self.data_dir / "index.json"
    self._ensure_index()

  def _ensure_index(self) -> None:
    if not self.index_file.exists():
      self._save_index([])

  def _load_index(self) -> List[Dict[str, Any]]:
    try:
      if self.index_file.exists():
        with open(self.index_file, "r", encoding="utf-8") as f:
          return json.load(f)
    except Exception as e:
      logger.error(f"Failed to read courseware index: {e}")
    return []

  def _save_index(self, items: List[Dict[str, Any]]) -> None:
    try:
      temp_file = self.index_file.with_suffix(".json.tmp")
      with open(temp_file, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
      temp_file.replace(self.index_file)
    except Exception as e:
      logger.error(f"Failed to write courseware index: {e}")

  def _matching_example_id(self, item: dict) -> Optional[str]:
    # Earlier imports received a fresh UUID. Keep that ID and its references
    # when the file is still the exact lesson we now ship by default.
    for example in _default_lessons():
      if item.get("id") == example["id"]:
        return example["id"]
      if (item.get("question_text") != f"导入课件：{example['html_filename']}"
          and item.get("title") != example["title"]):
        continue
      filename = item.get("html_filename")
      if not filename or Path(filename).name != filename:
        return None
      try:
        content = (self.data_dir / filename).read_text(encoding="utf-8").strip().encode("utf-8")
      except (OSError, UnicodeError):
        return None
      if hashlib.sha256(content).hexdigest() == example["original_sha256"]:
        return example["id"]
    return None

  def _entries(self, *, omit_duplicate_examples: bool = False) -> Iterator[tuple[dict, Path]]:
    examples = _default_lessons()
    example_ids = {example["id"] for example in examples}
    represented = set()
    for item in self._load_index():
      # Legacy installations can have a catalog entry without the matching HTML.
      if item.get("id") in example_ids and not (self.data_dir / (item.get("html_filename") or "")).is_file():
        continue
      yield item, self.data_dir
      if omit_duplicate_examples:
        represented.add(self._matching_example_id(item))
    for example in examples:
      if example["id"] in represented:
        continue
      public = dict(example)
      public.pop("original_sha256")
      public["is_default"] = True
      yield public, EXAMPLES_DIR

  def list_coursewares(self, domain: Optional[str] = None) -> List[Dict[str, Any]]:
    items = [item for item, _ in self._entries(omit_duplicate_examples=True)]
    if domain and domain != "all":
      items = [i for i in items if i.get("domain") == domain]
    # Sort by created_at descending
    items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    return items

  def get_courseware(self, item_id: str) -> Optional[Dict[str, Any]]:
    for item, directory in self._entries():
      if item.get("id") == item_id:
        # Load HTML content if file exists
        html_file = directory / item.get("html_filename", "")
        if html_file.is_file():
          item["html_content"] = html_file.read_text(encoding="utf-8")
        else:
          item["html_content"] = ""
        return item
    return None

  def get_file_path(self, filename: str) -> Optional[Path]:
    if not filename or Path(filename).name != filename:
      return None
    for item, directory in self._entries():
      if item.get("html_filename") == filename:
        candidate = directory / filename
        return candidate if candidate.is_file() else None
    return None

  def save_courseware(
      self,
      title: str,
      domain: str,
      question_text: str,
      html_content: str,
      solution_markdown: str = "",
      session_id: str = "",
      turn_id: str = "",
  ) -> Dict[str, Any]:
    normalized_html = html_content.strip()
    if not re.search(r"<html(?:\s|>)", normalized_html, re.IGNORECASE) or not re.search(
        r"</html>\s*$", normalized_html, re.IGNORECASE
    ):
      raise ValueError("Courseware output must be a complete HTML document")

    item_id = f"cw_{uuid.uuid4().hex[:10]}"
    timestamp = datetime.now(timezone.utc).isoformat()
    html_filename = f"{item_id}.html"

    # Save HTML file locally
    html_file = self.data_dir / html_filename
    html_file.write_text(normalized_html, encoding="utf-8")

    item = {
        "id": item_id,
        "title": title or "未命名课件",
        "domain": domain or "geometry",
        "question_text": question_text,
        "html_filename": html_filename,
        "solution_markdown": solution_markdown,
        "created_at": timestamp,
        "file_size": len(normalized_html.encode("utf-8")),
        "session_id": session_id,
        "turn_id": turn_id,
    }

    items = self._load_index()
    items.append(item)
    self._save_index(items)

    item["html_content"] = normalized_html
    return item

  def import_courseware(
      self,
      *,
      filename: str,
      domain: str,
      content: bytes,
  ) -> Dict[str, Any]:
    safe_filename = Path(filename or "").name
    if not safe_filename.lower().endswith(".html"):
      raise ValueError("仅支持导入 .html 格式的课件文件")
    if domain not in SUPPORTED_COURSEWARE_DOMAINS:
      raise ValueError("课件分类必须是解析几何或立体几何")
    if not content:
      raise ValueError("课件 HTML 文件为空")
    if len(content) > MAX_COURSEWARE_IMPORT_BYTES:
      raise ValueError("课件 HTML 文件超过 20 MB 限制")
    try:
      html_content = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
      raise ValueError("课件 HTML 文件必须使用 UTF-8 编码") from exc
    normalized_html = html_content.strip()
    if not re.search(r"<html(?:\s|>)", normalized_html, re.IGNORECASE) or not re.search(
        r"</html>\s*$", normalized_html, re.IGNORECASE
    ):
      raise ValueError("导入文件必须是完整的 HTML 文档")

    return self.save_courseware(
        title=self._extract_import_title(normalized_html, safe_filename),
        domain=domain,
        question_text=f"导入课件：{safe_filename}",
        html_content=normalized_html,
    )

  @staticmethod
  def _extract_import_title(html_content: str, filename: str) -> str:
    lesson_data = re.search(
        r'<script[^>]*\bid=["\']lesson-data["\'][^>]*>([\s\S]*?)</script>',
        html_content,
        re.IGNORECASE,
    )
    if lesson_data:
      try:
        payload = json.loads(lesson_data.group(1))
        lesson_title = payload.get("lesson", {}).get("title")
        if isinstance(lesson_title, str) and lesson_title.strip():
          return CoursewareService._normalize_title(lesson_title)
      except (AttributeError, json.JSONDecodeError):
        pass

    document_title = re.search(
        r"<title[^>]*>([\s\S]*?)</title>", html_content, re.IGNORECASE
    )
    if document_title:
      normalized = CoursewareService._normalize_title(document_title.group(1))
      if normalized:
        return normalized
    return Path(filename).stem[:80] or "未命名课件"

  @staticmethod
  def _normalize_title(value: str) -> str:
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]*>", " ", value))).strip()[:80]

  def delete_courseware(self, item_id: str) -> bool:
    items = self._load_index()
    target = None
    new_items = []

    for item in items:
      if item.get("id") == item_id:
        target = item
      else:
        new_items.append(item)

    if not target:
      return False

    # Physical deletion from disk
    html_filename = target.get("html_filename")
    if html_filename:
      file_path = self.data_dir / html_filename
      if file_path.exists():
        try:
          file_path.unlink()
          logger.info(f"Physical file deleted: {file_path}")
        except Exception as e:
          logger.error(f"Failed to delete html file {file_path}: {e}")

    self._save_index(new_items)
    return True


def get_courseware_service() -> CoursewareService:
  """Resolve each call in the current account; never cache one global scope."""
  return CoursewareService()
