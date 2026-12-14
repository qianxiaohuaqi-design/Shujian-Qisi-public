"""Local teacher assessment imports; follows the app's existing auth and scope."""
import asyncio
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field

from deeptutor.services.assessment_import import (
    AssessmentImportService, COLUMNS, MAX_BYTES, MAX_ROWS, parse_assessment, template_bytes,
)
from deeptutor.services.assessment_analytics import AssessmentAnalyticsService

router = APIRouter()


class AssessmentFilters(BaseModel):
    class_name: str | None = Field(default=None, max_length=200)
    student_id: str | None = Field(default=None, max_length=200)
    assessment_id: str | None = Field(default=None, max_length=200)
    assessment_type: Literal["作业", "周测", "月考", "模拟考"] | None = None
    date_from: str | None = None
    date_to: str | None = None
    question_id: str | None = Field(default=None, max_length=200)
    subquestion_id: str | None = Field(default=None, max_length=200)
    question_type: Literal["单选", "多选", "填空", "解答", "选做"] | None = None
    knowledge_point: str | None = Field(default=None, max_length=80)
    error_code: str | None = Field(default=None, max_length=200)


@router.get("/report")
async def report(filters: AssessmentFilters = Depends()):
    service = AssessmentAnalyticsService()
    try:
        return await asyncio.to_thread(service.report, filters.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc


@router.get("/evidence")
async def evidence(filters: AssessmentFilters = Depends(), offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=500)):
    service = AssessmentAnalyticsService()
    try:
        return await asyncio.to_thread(service.evidence, filters.model_dump(exclude_none=True), offset, limit)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc


@router.get("/options")
async def options():
    return await asyncio.to_thread(AssessmentAnalyticsService().options)


@router.get("/template")
async def template(format: Literal["csv", "xlsx"] = "csv"):
    media = "text/csv; charset=utf-8" if format == "csv" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return Response(await asyncio.to_thread(template_bytes, format), media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="assessment-template.{format}"'})


async def _parse(file: UploadFile):
    try:
        content = await file.read(MAX_BYTES + 1)
        return await asyncio.to_thread(parse_assessment, file.filename or "", content)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc
    finally:
        await file.close()


@router.post("/preview")
async def preview(file: UploadFile = File(...)):
    parsed = await _parse(file)
    service = AssessmentImportService()
    result = service.preview(parsed)
    result["limits"] = {"bytes": MAX_BYTES, "rows": MAX_ROWS, "worksheets": 1}
    result["columns"] = COLUMNS
    return result


@router.post("/imports")
async def import_file(file: UploadFile = File(...), fingerprint: str = Form(...)):
    parsed = await _parse(file)
    service = AssessmentImportService()
    try:
        return await asyncio.to_thread(service.commit, file.filename or "", parsed, fingerprint)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc


@router.get("/imports")
async def list_imports():
    return {"items": await asyncio.to_thread(AssessmentImportService().list_batches)}


@router.delete("/imports/{batch_id}")
async def delete_import(batch_id: str):
    if not await asyncio.to_thread(AssessmentImportService().delete_batch, batch_id):
        raise HTTPException(404, detail="导入批次不存在")
    return {"deleted": True, "batch_id": batch_id}
