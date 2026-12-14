"""Teaching APIs use authenticated identities, never client-selected owners."""

from fastapi import APIRouter, Body, Depends, Request
from fastapi.responses import HTMLResponse, Response
from deeptutor.api.routers.auth import require_auth
from deeptutor.multi_user.context import get_current_user
from deeptutor.multi_user.identity import get_user_by_id
from deeptutor.services.teaching.service import TeachingService
from deeptutor.services.teaching.repository import fail
from deeptutor.services.teaching.content import CONTENT_POLICY


async def service(request: Request, _=Depends(require_auth)):
    if request.method not in ("GET", "HEAD"):
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            fail(415, "请使用 JSON 请求")
    result = TeachingService(get_current_user())
    result.received_at = getattr(request.state, "teaching_received_at", None)
    return result


router = APIRouter(prefix="/api/v1/teaching", tags=["teaching"])


@router.get("/me")
async def me(s=Depends(service)):
    return s.home()


@router.get("/access")
async def access(s=Depends(service)):
    with s.connect() as db:
        return s.classroom_access(db)


@router.get("/personal-analytics")
async def personal_analytics(s=Depends(service)):
    return s.personal_analytics()


@router.get("/publications")
async def publications(s=Depends(service)):
    return s.publication_workspace()


@router.post("/publication-drafts")
async def create_publication_draft(payload: dict = Body(...), s=Depends(service)):
    return s.save_publication_draft(payload)


@router.get("/publication-drafts/{draft_id}")
async def publication_draft(draft_id: str, s=Depends(service)):
    return s.publication_draft(draft_id)


@router.put("/publication-drafts/{draft_id}")
async def update_publication_draft(draft_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.save_publication_draft(payload, draft_id)


@router.get("/publication-drafts/{draft_id}/html")
async def publication_html(draft_id: str, revision: int, s=Depends(service)):
    return html_response(s.publication_draft(draft_id, revision=revision, html=True))


@router.post("/publication-drafts/{draft_id}/preview")
async def preview_publication(draft_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.publish_draft(draft_id, payload, preview=True)


@router.post("/publication-drafts/{draft_id}/publish")
async def publish_publication(draft_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.publish_draft(draft_id, payload)


@router.get("/papers")
async def teaching_papers(s=Depends(service)):
    return s.list_teaching_papers()


@router.get("/papers/{paper_id}")
async def teaching_paper(paper_id: str, s=Depends(service)):
    return s.teaching_paper(paper_id)


@router.get("/admin/teachers")
async def teachers(s=Depends(service)):
    if not s.user.is_admin:
        fail(403)
    with s.connect() as db:
        return [dict(r) for r in db.execute("SELECT * FROM teacher_entitlements")]


@router.put("/admin/users/{user_id}/teacher")
async def set_teacher(user_id: str, payload: dict = Body(...), s=Depends(service)):
    if not s.user.is_admin:
        fail(403)
    if not get_user_by_id(user_id):
        fail(404, "用户不存在")
    if not isinstance(payload.get("enabled"), bool):
        fail(422, "enabled 必须是布尔值")
    return s.set_teacher(user_id, payload["enabled"])


@router.post("/courses")
async def create_course(payload: dict = Body(...), s=Depends(service)):
    return s.create_course(payload)


@router.get("/courses/{course_id}")
async def course(course_id: str, s=Depends(service)):
    return s.course_detail(course_id)


@router.patch("/courses/{course_id}/groups")
async def groups(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.groups(course_id, payload.get("groups"))


@router.post("/courses/{course_id}/classes")
async def create_class(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.create_class(course_id, payload)


@router.post("/join")
async def join(payload: dict = Body(...), s=Depends(service)):
    return s.join(payload.get("invite"))


@router.get("/classes/{class_id}")
async def classroom(class_id: str, s=Depends(service)):
    return s.class_detail(class_id)


@router.patch("/classes/{class_id}")
async def update_class(class_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.update_class(class_id, payload)


@router.post("/classes/{class_id}/invite/rotate")
async def rotate(class_id: str, s=Depends(service)):
    return s.class_action(class_id, "rotate")


@router.delete("/classes/{class_id}/invite")
async def close_invite(class_id: str, s=Depends(service)):
    return s.class_action(class_id, "close_invite")


@router.delete("/classes/{class_id}/members/{user_id}")
async def remove(class_id: str, user_id: str, s=Depends(service)):
    return s.class_action(class_id, "remove", user_id)


@router.post("/classes/{class_id}/archive")
async def archive(class_id: str, s=Depends(service)):
    return s.class_action(class_id, "archive")


@router.post("/courses/{course_id}/resources")
async def resource(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.save_resource(course_id, payload)


@router.post("/courses/{course_id}/releases")
async def publish(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.publish_resource(course_id, payload.get("resource_id"), payload.get("class_ids"))


@router.get("/releases/{release_id}")
async def release(release_id: str, s=Depends(service)):
    return s.release_detail(release_id)


@router.get("/releases/{release_id}/html")
async def html(release_id: str, s=Depends(service)):
    return html_response(s.html(release_id))


@router.get("/resources/{resource_id}/html")
async def draft_html(resource_id: str, s=Depends(service)):
    return html_response(s.resource_html(resource_id))


def html_response(content):
    return HTMLResponse(
        content,
        headers={
            "Cache-Control": "no-store",
            "Content-Security-Policy": CONTENT_POLICY,
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
        },
    )


@router.post("/releases/{release_id}/withdraw")
async def withdraw(release_id: str, s=Depends(service)):
    return s.withdraw(release_id)


@router.post("/courses/{course_id}/activities/publish")
async def activity(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.publish_activity(course_id, payload)


@router.post("/courses/{course_id}/activities")
async def activity_draft(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.save_activity_draft(course_id, payload)


@router.patch("/courses/{course_id}/resources/order")
async def resource_order(course_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.resource_order(course_id, payload.get("ids"))


@router.put("/activities/{activity_id}/draft")
async def draft(activity_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.save_draft(activity_id, payload.get("answers"), payload.get("revision"))


@router.post("/activities/{activity_id}/start")
async def start_test(activity_id: str, s=Depends(service)):
    return s.start_test(activity_id)

@router.get("/activities/{activity_id}/test-status")
async def test_status(activity_id: str, s=Depends(service)):
    return s.test_status(activity_id)


@router.post("/activities/{activity_id}/submissions")
async def submit(activity_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.submit(activity_id, payload.get("answers"), payload.get("request_key"))


@router.get("/attempts/{attempt_id}")
async def attempt(attempt_id: str, s=Depends(service)):
    return s.attempt_detail(attempt_id)


@router.post("/activities/{activity_id}/feedback/release")
async def feedback(activity_id: str, s=Depends(service)):
    return s.release_feedback(activity_id)


@router.post("/activities/{activity_id}/audience")
async def audience(activity_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.add_audience(activity_id, payload.get("students"))


@router.get("/activities/{activity_id}/results")
async def results(activity_id: str, s=Depends(service)):
    return s.results(activity_id)


@router.post("/activities/{activity_id}/review-drafts")
async def create_review_draft(activity_id: str, payload: dict = Body(...), s=Depends(service)):
    return s.create_review_draft(activity_id, payload.get("knowledge"))


@router.get("/activities/{activity_id}/export")
async def export(activity_id: str, s=Depends(service)):
    return Response(
        s.export(activity_id),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="grades.csv"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/classes/{class_id}/analytics")
async def analytics(class_id: str, s=Depends(service)):
    return s.class_analytics(class_id)
