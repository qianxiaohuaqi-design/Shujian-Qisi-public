import hashlib
import json

from .content import images
from .grading import validate_questions
from .repository import encode, fail, text, uid
from .resources import capture_courseware


def public_draft(row, payload):
    return {
        **{key: payload[key] for key in payload if key != "html"},
        "id": row["id"],
        "title": row["title"],
        "revision": row["revision"],
        "has_html": bool(payload.get("html")),
    }


class PublicationsMixin:
    def require_teacher(self, db):
        if not self.teacher(db):
            fail(403, "请联系管理员开通教师功能")

    def publication_workspace(self):
        with self.connect() as db:
            self.require_teacher(db)
            owner = self.user.id
            return {
                "drafts": [
                    dict(row)
                    for row in db.execute(
                        "SELECT id,title,revision,updated FROM publication_drafts "
                        "WHERE owner=? ORDER BY updated DESC",
                        (owner,),
                    )
                ],
                "course_drafts": [
                    dict(row)
                    for row in db.execute(
                        "SELECT r.id,r.course_id,json_extract(r.data, '$.title') title,p.name course_name "
                        "FROM resources r JOIN courses p ON p.id=r.course_id WHERE p.owner=?",
                        (owner,),
                    )
                ],
                "releases": [
                    dict(row) | {"withdrawn": bool(row["withdrawn"])}
                    for row in db.execute(
                        "SELECT r.id,r.kind,r.created,r.withdrawn,"
                        "json_extract(r.data, '$.title') title,json_extract(r.data, '$.mode') mode,c.id class_id,"
                        "c.name class_name,p.id course_id,p.name course_name "
                        "FROM releases r JOIN classes c ON c.id=r.class_id "
                        "JOIN courses p ON p.id=c.course_id WHERE p.owner=? ORDER BY r.created DESC",
                        (owner,),
                    )
                ],
            }

    def _publication_draft(self, db, key):
        row = db.execute(
            "SELECT * FROM publication_drafts WHERE id=? AND owner=?", (key, self.user.id)
        ).fetchone()
        if not row or not self.teacher(db):
            fail()
        return row, json.loads(row["data"])

    def publication_draft(self, key, revision=None, html=False):
        with self.connect() as db:
            row, payload = self._publication_draft(db, key)
            if revision is not None and revision != row["revision"]:
                fail(409, "草稿已更新，请重新预览")
            if html:
                if not payload.get("html"):
                    fail()
                return payload["html"]
            return public_draft(row, payload)

    def _write_publication_draft(self, db, key, title, revision, payload):
        db.execute(
            "INSERT INTO publication_drafts VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE "
            "SET title=excluded.title,revision=excluded.revision,updated=excluded.updated,data=excluded.data",
            (key, self.user.id, title, revision, self.clock(), encode(payload)),
        )
        return public_draft({"id": key, "title": title, "revision": revision}, payload)

    def save_publication_draft(self, data, key=None):
        with self.connect(True) as db:
            previous = {}
            if key:
                row, previous = self._publication_draft(db, key)
                revision = data.get("revision")
                if type(revision) is not int or revision != row["revision"]:
                    fail(409, "草稿已更新，请重新打开后编辑")
                revision += 1
            else:
                self.require_teacher(db)
                key, revision = uid(), 1
            title = text(data.get("title"))
            questions = data.get("questions", [])
            payload = {
                "body": text(data.get("body", ""), 100000, False),
                "notes": text(data.get("notes", ""), 20000, False),
                "paper_title": text(data.get("paper_title", ""), 200, False),
                "images": images(data.get("images", [])),
                "questions": [] if questions == [] else validate_questions(questions),
            }
            if data.get("courseware_id"):
                payload.update(capture_courseware(text(data["courseware_id"], 100), previous))
            if "review_source" in previous:
                payload["review_source"] = previous["review_source"]
            return self._write_publication_draft(db, key, title, revision, payload)

    def _find_review_draft(self, db, activity_id, name):
        return db.execute(
            """
            SELECT * FROM publication_drafts WHERE owner=?
            AND json_extract(data, '$.review_source.activity_id')=?
            AND json_extract(data, '$.review_source.knowledge')=?
            ORDER BY updated DESC LIMIT 1
            """,
            (self.user.id, activity_id, name),
        ).fetchone()

    def create_review_draft(self, activity_id, raw_knowledge):
        name = text(raw_knowledge, 200)
        with self.connect() as db:
            self.release_access(db, activity_id, True)
            existing = self._find_review_draft(db, activity_id, name)
            if existing:
                return public_draft(existing, json.loads(existing["data"]))
        report = self.results(activity_id, settle=False)
        wrong = {
            q["id"]: q["correct_count"]
            for q in report["questions"]
            if q["knowledge"] == name and q["correct_count"] < report["submitted"]
        }
        if not wrong:
            fail(422, "这个知识点还没有可用于讲评的错题")
        with self.connect(True) as db:
            _, cls, activity = self.release_access(db, activity_id, True)
            existing = self._find_review_draft(db, activity_id, name)
            if existing:
                return public_draft(existing, json.loads(existing["data"]))
            questions = [(i, q) for i, q in enumerate(activity["questions"], 1) if q["id"] in wrong]
            body = [f"## {name} · 课堂讲评", "先独立复做下面的题，再对照课堂推导检查关键步骤。"]
            notes = [f"来源：{cls['name']} · {report['title']}。统计范围为 {report['submitted']} 份已提交作答。"]
            for index, question in questions:
                body.append(f"### 原活动第 {index} 题\n\n{question['prompt']}")
                if question.get("options"):
                    body.append("\n".join(f"- {key}：{value}" for key, value in question["options"].items()))
                answer = question["answer"]
                if isinstance(answer, list):
                    answer = " / ".join(answer)
                if question.get("options"):
                    answer = question["options"].get(answer, answer)
                count = wrong[question["id"]]
                notes.append(
                    f"第 {index} 题：答对 {count}/{report['submitted']} 人。"
                    f"参考答案：{answer}。{question.get('explanation', '')}"
                )
            payload = {
                "body": "\n\n".join(body)[:100000],
                "notes": "\n\n".join(notes)[:20000],
                "questions": [q for _, q in questions],
                "paper_title": "",
                "images": activity.get("images", []),
                "review_source": {
                    "activity_id": activity_id, "knowledge": name,
                    "course_id": cls["course_id"], "class_id": cls["id"],
                },
            }
            if activity.get("html"):
                payload.update(html=activity["html"], source_courseware_id=f"review-snapshot:{activity_id}")
            return self._write_publication_draft(db, uid(), f"讲评 · {name}"[:200], 1, payload)

    def publish_draft(self, key, data, *, preview=False):
        course_id = text(data.get("course_id"), 100)
        request_key = None if preview else text(data.get("request_key"), 100)
        fields = (
            "course_id",
            "class_ids",
            "revision",
            "type",
            "group",
            "due_at",
            "feedback_policy",
        )
        if data.get("type") == "test":
            fields += ("duration_minutes",)
        signature = (
            hashlib.sha256(
                json.dumps([key, {field: data.get(field) for field in fields}]).encode()
            ).hexdigest()
            if request_key
            else None
        )
        with self.connect(not preview) as db:
            self.owner(db, course_id)
            row, draft = self._publication_draft(db, key)
            if request_key:
                receipt = db.execute(
                    "SELECT signature,result FROM publication_requests WHERE owner=? AND request_key=?",
                    (self.user.id, request_key),
                ).fetchone()
                if receipt:
                    if signature != receipt["signature"]:
                        fail(409, "此发布请求已用于不同的内容")
                    return json.loads(receipt["result"])
            rev = data.get("revision")
            if type(rev) is not int or rev != row["revision"]:
                fail(409, "草稿已更新，请重新预览")
            kind = data.get("type")
            content = {
                "title": row["title"],
                "body": draft["body"],
                "group": text(data.get("group", ""), 100, False),
            }
            if kind == "material":
                if not (draft["body"] or draft["images"] or draft.get("html")):
                    fail(422, "请添加学习说明、配图或课件")
                payload = content | {"draft_type": "material"}
            elif kind in ("practice", "assignment", "test"):
                if kind == "assignment" and data.get("due_at") is None:
                    fail(422, "请设置作业截止时间")
                payload = self.activity_payload(
                    content
                    | {
                        "mode": kind,
                        "questions": draft["questions"],
                        "due_at": data.get("due_at"),
                        "duration_minutes": data.get("duration_minutes"),
                        "feedback_policy": data.get("feedback_policy"),
                    }
                )
            else:
                fail(422, "请选择发布类型")
            payload["images"] = draft["images"]
            if draft.get("html"):
                payload["html"] = draft["html"]
            class_ids = data.get("class_ids")
            if preview:
                targets = self.publication_targets(db, course_id, class_ids)
                return {
                    "title": payload["title"],
                    "body": payload["body"],
                    "images": payload["images"],
                    "has_html": bool(payload.get("html")),
                    "targets": [{"id": cls["id"], "name": cls["name"]} for cls in targets],
                    "questions": [
                        {k: q[k] for k in ("id", "prompt", "points", "options") if k in q}
                        for q in payload.get("questions", [])
                    ],
                    "feedback_policy": payload.get("feedback_policy"),
                    "due_at": payload.get("due_at"),
                    "duration_minutes": payload.get("duration_minutes"),
                }
            result = self.publish(
                db, course_id, payload, class_ids, "material" if kind == "material" else "activity"
            )
            db.execute(
                "INSERT INTO publication_requests VALUES(?,?,?,?)",
                (self.user.id, request_key, signature, encode(result)),
            )
            return result

    def list_teaching_papers(self):
        with self.connect() as db:
            self.require_teacher(db)
            return [
                dict(row)
                for row in db.execute(
                    "SELECT id,title,updated FROM teaching_papers WHERE owner=? ORDER BY updated DESC",
                    (self.user.id,),
                )
            ]

    def teaching_paper(self, key):
        with self.connect() as db:
            row = db.execute(
                "SELECT * FROM teaching_papers WHERE id=? AND owner=?", (key, self.user.id)
            ).fetchone()
            if not row or not self.teacher(db):
                fail()
            return {"id": row["id"], "title": row["title"], **json.loads(row["data"])}

    def save_teaching_paper(self, paper):
        selected = paper.get("items")
        if not isinstance(selected, list) or not 1 <= len(selected) <= 100:
            fail(422, "试卷需要1至100道题")
        title = text(paper.get("title"))
        data = encode({k: paper[k] for k in ("items", "entry_ids", "summary", "warnings")})
        if len(data.encode("utf-8")) > 5 * 1024 * 1024:
            fail(422, "试卷内容超过5MB")
        with self.connect(True) as db:
            self.require_teacher(db)
            key = uid()
            db.execute(
                "INSERT INTO teaching_papers VALUES(?,?,?,?,?)",
                (key, self.user.id, title, self.clock(), data),
            )
        return {"id": key, "title": title}
