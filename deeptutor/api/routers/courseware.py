"""Courseware API router for managing and rendering interactive EduLab HTML courseware.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from deeptutor.services.courseware.service import (
    MAX_COURSEWARE_IMPORT_BYTES,
    get_courseware_service,
)

logger = logging.getLogger("deeptutor.api.routers.courseware")

router = APIRouter(prefix="/api/v1/courseware", tags=["courseware"])


class SaveCoursewareRequest(BaseModel):
  title: str
  domain: str = "geometry"
  question_text: str
  html_content: str
  solution_markdown: str = ""
  session_id: str = ""
  turn_id: str = ""


@router.get("/list")
async def list_courseware(domain: Optional[str] = Query(None)):
  service = get_courseware_service()
  return {"items": service.list_coursewares(domain=domain)}


@router.get("/{item_id}")
async def get_courseware_detail(item_id: str):
  service = get_courseware_service()
  item = service.get_courseware(item_id)
  if not item:
    raise HTTPException(status_code=404, detail="Courseware item not found")
  return item


@router.get("/files/{filename}")
async def get_courseware_file(filename: str):
  service = get_courseware_service()
  file_path = service.get_file_path(filename)
  if file_path is None:
    raise HTTPException(status_code=404, detail="Courseware HTML file not found")
  return FileResponse(
      file_path,
      media_type="text/html",
      headers={
          "Cache-Control": "no-store",
          "Content-Security-Policy": "sandbox allow-scripts",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
      },
  )


@router.post("/save")
async def save_courseware(req: SaveCoursewareRequest):
  service = get_courseware_service()
  try:
    item = service.save_courseware(
        title=req.title,
        domain=req.domain,
        question_text=req.question_text,
        html_content=req.html_content,
        solution_markdown=req.solution_markdown,
        session_id=req.session_id,
        turn_id=req.turn_id,
    )
  except ValueError as exc:
    raise HTTPException(status_code=422, detail=str(exc)) from exc
  return {"success": True, "item": item}


@router.post("/import")
async def import_courseware(
    file: UploadFile = File(...),
    domain: str = Form(...),
):
  service = get_courseware_service()
  try:
    item = service.import_courseware(
        filename=file.filename or "",
        domain=domain,
        content=await file.read(MAX_COURSEWARE_IMPORT_BYTES + 1),
    )
  except ValueError as exc:
    raise HTTPException(status_code=422, detail=str(exc)) from exc
  return {"success": True, "item": item}


@router.delete("/{item_id}")
async def delete_courseware(item_id: str):
  service = get_courseware_service()
  success = service.delete_courseware(item_id)
  if not success:
    raise HTTPException(status_code=404, detail="Courseware item not found")
  return {"success": True, "deleted_id": item_id}
