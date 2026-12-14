import json
from .repository import encode, fail, text, uid
from .content import validate_html, images


def capture_courseware(courseware_id, previous):
    from deeptutor.services.courseware.service import get_courseware_service

    if previous.get("source_courseware_id") == courseware_id:
        html = previous.get("html", "")
    else:
        item = get_courseware_service().get_courseware(text(courseware_id, 100))
        if not item:
            fail(422, "个人课件不存在，请重新选择")
        html = item.get("html_content", "")
    if not html or len(html.encode("utf-8")) > 5 * 1024 * 1024:
        fail(422, "课件为空或超过5MB")
    validate_html(html)
    return {"html": html, "source_courseware_id": courseware_id}


class ResourcesMixin:
    def save_resource(self, course_id, data):
        for field in ("id", "courseware_id"):
            if field in data:
                text(data[field], 100)
        payload = {
            "title": text(data.get("title")),
            "body": text(data.get("body", ""), 100000, False),
            "group": text(data.get("group", ""), 100, False),
            "images": images(data.get("images", [])),
            "draft_type": "material",
        }
        with self.connect(True) as db:
            self.owner(db, course_id)
            key = data.get("id")
            previous = {}
            if key:
                row = db.execute(
                    "SELECT data FROM resources WHERE id=? AND course_id=?",
                    (text(key, 100), course_id),
                ).fetchone()
                if not row:
                    fail()
                previous = json.loads(row["data"])
                if previous.get("draft_type") != "material":
                    fail(422, "资源类型不匹配")
            if data.get("courseware_id"):
                payload.update(capture_courseware(data["courseware_id"], previous))
            if key:
                db.execute("UPDATE resources SET data=? WHERE id=?", (encode(payload), key))
            else:
                key = uid()
                db.execute("INSERT INTO resources VALUES(?,?,?)", (key, course_id, encode(payload)))
            self.audit(db, "save_resource", key)
        return {"id": key, **payload}

    def resource_html(self, resource_id):
        with self.connect() as db:
            row = db.execute("SELECT * FROM resources WHERE id=?", (resource_id,)).fetchone()
            if not row:
                fail()
            self.owner(db, row["course_id"])
            data = json.loads(row["data"])
            if not data.get("html"):
                fail()
            return data["html"]

    def publish_resource(self, course_id, resource_id, class_ids):
        resource_id = text(resource_id, 100)
        with self.connect(True) as db:
            self.owner(db, course_id)
            row = db.execute(
                "SELECT * FROM resources WHERE id=? AND course_id=?", (resource_id, course_id)
            ).fetchone()
            if not row:
                fail()
            data = json.loads(row["data"])
            if data.get("draft_type") == "activity":
                fail(422, "请使用活动发布入口")
            return self.publish(db, course_id, data, class_ids, "material")

    def publication_targets(self, db, course_id, class_ids):
        if (
            not isinstance(class_ids, list)
            or not 1 <= len(class_ids) <= 100
            or any(not isinstance(v, str) for v in class_ids)
            or len(set(class_ids)) != len(class_ids)
        ):
            fail(422, "请选择不重复的目标班级")
        targets = []
        for cid in class_ids:
            cls = self.classroom(db, cid, True)
            if cls["course_id"] != course_id or cls["archived"]:
                fail(409, "目标班级不属于课程或已归档")
            targets.append(cls)
        return targets

    def publish(self, db, course_id, data, class_ids, kind):
        results = []
        for cls in self.publication_targets(db, course_id, class_ids):
            cid = cls["id"]
            key = uid()
            db.execute(
                "INSERT INTO releases(id,class_id,kind,data,created) VALUES(?,?,?,?,?)",
                (key, cid, kind, encode(data), self.clock()),
            )
            if kind == "activity":
                db.execute(
                    "INSERT INTO audience SELECT ?,user_id,name FROM members WHERE class_id=? AND active=1",
                    (key, cid),
                )
            self.audit(db, "publish", key)
            results.append({"id": key, "class_id": cid, "title": data["title"], "kind": kind})
        return results

    def release_access(self, db, release_id, manage=False):
        row = db.execute("SELECT * FROM releases WHERE id=?", (release_id,)).fetchone()
        if not row:
            fail()
        cls = self.classroom(db, row["class_id"], manage)
        if not cls["can_manage"]:
            if row["withdrawn"]:
                fail()
            if (
                row["kind"] == "activity"
                and not db.execute(
                    "SELECT 1 FROM audience WHERE release_id=? AND user_id=?",
                    (release_id, self.user.id),
                ).fetchone()
            ):
                fail()
        return dict(row), cls, json.loads(row["data"])

    def release_detail(self, release_id):
        with self.connect() as db:
            row, cls, data = self.release_access(db, release_id)
            if row["kind"] == "activity":
                data = dict(data)
                if data["mode"] == "test":
                    session = self.test_session(db, release_id)
                    if session:
                        self.settle_tests(release_id=release_id, user_id=self.user.id)
                    data["test_session"] = (
                        dict(session) | {"server_now": self.clock()} if session else None
                    )
                    data["question_count"] = len(data["questions"])
                    data["maximum"] = sum(q["points"] for q in data["questions"])
                    if not cls["can_manage"] and not session:
                        data["questions"] = []
                data["questions"] = [
                    {k: v for k, v in q.items() if k not in ("answer", "explanation", "tolerance")}
                    for q in data["questions"]
                ]
                data["attempts"] = [
                    {"id": r["id"], "created": r["created"]}
                    for r in db.execute(
                        "SELECT id,created FROM attempts WHERE release_id=? AND user_id=? ORDER BY created DESC",
                        (release_id, self.user.id),
                    )
                ]
                draft = db.execute(
                    "SELECT * FROM drafts WHERE release_id=? AND user_id=?",
                    (release_id, self.user.id),
                ).fetchone()
                data["draft"] = (
                    {"revision": draft["revision"], "answers": json.loads(draft["data"])}
                    if draft
                    else {"revision": 0, "answers": {}}
                )
            html = data.pop("html", None)
            return {
                "id": row["id"],
                "kind": row["kind"],
                "class_id": cls["id"],
                "class_name": cls["name"],
                "archived": bool(cls["archived"]),
                "can_manage": cls["can_manage"],
                "withdrawn": bool(row["withdrawn"]),
                "has_html": bool(html),
                **data,
            }

    def html(self, release_id):
        with self.connect() as db:
            row, cls, data = self.release_access(db, release_id)
            if not data.get("html"):
                fail()
            return data["html"]

    def withdraw(self, release_id):
        with self.connect(True) as db:
            self.release_access(db, release_id, True)
            db.execute("UPDATE releases SET withdrawn=1 WHERE id=?", (release_id,))
            self.audit(db, "withdraw", release_id)
        return {"withdrawn": True}

    def save_activity_draft(self, course_id, data):
        if "id" in data:
            text(data["id"], 100)
        payload = {
            k: v
            for k, v in data.items()
            if k
            in (
                "title",
                "body",
                "questions",
                "mode",
                "duration_minutes",
                "due_at",
                "feedback_policy",
                "group",
                "resource_id",
            )
        }
        payload["title"] = text(payload.get("title"))
        payload["draft_type"] = "activity"
        if len(encode(payload)) > 200000:
            fail(422, "草稿过大")
        with self.connect(True) as db:
            self.owner(db, course_id)
            key = data.get("id")
            if key:
                key = text(key, 100)
                row = db.execute(
                    "SELECT data FROM resources WHERE id=? AND course_id=?", (key, course_id)
                ).fetchone()
                if not row or json.loads(row["data"]).get("draft_type") != "activity":
                    fail()
                db.execute("UPDATE resources SET data=? WHERE id=?", (encode(payload), key))
            else:
                key = uid()
                db.execute("INSERT INTO resources VALUES(?,?,?)", (key, course_id, encode(payload)))
        return {"id": key, **payload}

    def resource_order(self, course_id, ids):
        with self.connect(True) as db:
            row = self.owner(db, course_id)
            actual = {
                r["id"]
                for r in db.execute("SELECT id FROM resources WHERE course_id=?", (course_id,))
            }
            if (
                not isinstance(ids, list)
                or any(not isinstance(v, str) for v in ids)
                or len(ids) != len(set(ids))
                or set(ids) != actual
            ):
                fail(422, "排序必须包含课程全部资源且不能重复")
            data = json.loads(row["data"])
            data["resource_order"] = ids
            db.execute("UPDATE courses SET data=? WHERE id=?", (encode(data), course_id))
        return self.course_detail(course_id)
