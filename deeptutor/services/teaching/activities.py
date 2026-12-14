import json
import math
from .repository import encode, fail, text, uid
from .grading import validate_questions, grade_answer


def feedback_visible(release, activity, now):
    return (
        bool(release["feedback"])
        or activity["feedback_policy"] == "immediate"
        or (activity["feedback_policy"] == "after_due" and now >= activity["due_at"])
    )


class ActivitiesMixin:
    def activity_payload(self, data):
        mode = data.get("mode", "assignment")
        if mode not in ("assignment", "practice", "test"):
            fail(422, "活动用途无效")
        duration = data.get("duration_minutes")
        if mode == "test" and (type(duration) is not int or not 1 <= duration <= 180):
            fail(422, "测试时长须为 1 至 180 分钟")
        due = data.get("due_at")
        if due is not None and (
            not isinstance(due, (int, float))
            or isinstance(due, bool)
            or not math.isfinite(due)
            or due <= self.clock()
        ):
            fail(422, "截止时间应在未来")
        policy = data.get("feedback_policy") or (
            "immediate" if mode == "practice" else ("after_due" if due else "manual")
        )
        if policy not in ("immediate", "after_due", "manual") or (
            policy == "after_due" and not due
        ):
            fail(422, "反馈规则无效")
        return {
            "title": text(data.get("title")),
            "body": text(data.get("body", ""), 20000, False),
            "mode": mode,
            "due_at": due,
            "feedback_policy": "immediate" if mode == "practice" else policy,
            "questions": validate_questions(data.get("questions")),
            "group": text(data.get("group", ""), 100, False),
            **({"duration_minutes": duration} if mode == "test" else {}),
        }

    def publish_activity(self, course_id, data):
        payload = self.activity_payload(data)
        with self.connect(True) as db:
            self.owner(db, course_id)
            # Optional teaching material is copied, not linked to a private URL.
            if data.get("resource_id"):
                source = db.execute(
                    "SELECT data FROM resources WHERE id=? AND course_id=?",
                    (text(data["resource_id"], 100), course_id),
                ).fetchone()
                if not source:
                    fail(422, "附带学习材料不存在")
                material = json.loads(source["data"])
                if material.get("draft_type") == "activity":
                    fail(422, "请选择学习材料")
                payload["material_body"] = material["body"]
                payload["images"] = material.get("images", [])
                if material.get("html"):
                    payload["html"] = material["html"]
            payload["synthetic"] = bool(data.get("synthetic", False))
            return self.publish(db, course_id, payload, data.get("class_ids"), "activity")

    def open_activity(self, db, activity_id, received_at=None, *, starting=False):
        row, cls, data = self.release_access(db, activity_id)
        if row["kind"] != "activity":
            fail()
        if not db.execute(
            "SELECT 1 FROM audience WHERE release_id=? AND user_id=?", (activity_id, self.user.id)
        ).fetchone():
            fail()
        if row["withdrawn"] or cls["archived"]:
            fail(409, "活动已撤回或教学班已归档")
        now = self.clock() if received_at is None else received_at
        if data.get("due_at") and now >= data["due_at"]:
            fail(409, "已超过截止时间")
        if (
            data["mode"] in ("assignment", "test")
            and db.execute(
                "SELECT 1 FROM attempts WHERE release_id=? AND user_id=?",
                (activity_id, self.user.id),
            ).fetchone()
        ):
            fail(409, "已完成正式提交")
        if data["mode"] == "test" and not starting:
            session = self.test_session(db, activity_id)
            if not session:
                fail(409, "请先开始测试")
            if now >= session["deadline"]:
                fail(409, "测试时间已到")
        return row, cls, data

    def test_session(self, db, activity_id):
        return db.execute(
            "SELECT started,deadline FROM test_sessions WHERE release_id=? AND user_id=?",
            (activity_id, self.user.id),
        ).fetchone()

    def start_test(self, activity_id):
        with self.connect(True) as db:
            now = self.clock()
            _, _, data = self.open_activity(db, activity_id, now, starting=True)
            if data["mode"] != "test":
                fail(422, "只有限时测试可开始计时")
            session = self.test_session(db, activity_id)
            if session:
                if now >= session["deadline"]:
                    fail(409, "测试时间已到，请查看交卷回执")
                return dict(session)
            deadline = now + data["duration_minutes"] * 60
            if data.get("due_at"):
                deadline = min(deadline, data["due_at"])
            db.execute("INSERT INTO test_sessions VALUES(?,?,?,?)", (activity_id, self.user.id, now, deadline))
            return {"started": now, "deadline": deadline}

    def test_status(self, activity_id):
        with self.connect() as db:
            row, cls, data = self.release_access(db, activity_id)
            if row["kind"] != "activity" or data["mode"] != "test":
                fail()
            archived = bool(cls["archived"])
            session = self.test_session(db, activity_id)
            if not archived and session and session["deadline"] <= self.clock():
                self.settle_tests(release_id=activity_id, user_id=self.user.id)
            attempt = db.execute(
                "SELECT id FROM attempts WHERE release_id=? AND user_id=?",
                (activity_id, self.user.id),
            ).fetchone()
            return {"archived": archived, "attempt_id": attempt["id"] if attempt else None}

    def record_attempt(self, db, activity_id, user_id, data, answers, request_key, created):
        results = [grade_answer(q, answers.get(q["id"], "")) for q in data["questions"]]
        payload = {
            "answers": answers,
            "results": results,
            "score": sum(r["score_cents"] for r in results) / 100,
            "maximum": sum(q["points"] for q in data["questions"]),
        }
        key = uid()
        db.execute(
            "INSERT INTO attempts VALUES(?,?,?,?,?,?)",
            (key, activity_id, user_id, request_key, created, encode(payload)),
        )
        db.execute(
            "INSERT INTO drafts VALUES(?,?,1,'{}') ON CONFLICT(release_id,user_id) DO UPDATE SET revision=revision+1,data='{}'",
            (activity_id, user_id),
        )
        self.audit(db, "submit", key, actor=user_id)
        return key

    def settle_tests(self, *, release_id=None, user_id=None, class_id=None, transaction=None):
        conditions = ["s.deadline<=?", "r.withdrawn=0", "c.archived=0"]
        params = [self.clock()]
        if release_id is not None:
            conditions.append("s.release_id=?")
            params.append(release_id)
        if user_id is not None:
            conditions.append("s.user_id=?")
            params.append(user_id)
        if class_id is not None:
            conditions.append("r.class_id=?")
            params.append(class_id)
        query = """
            FROM test_sessions s JOIN releases r ON r.id=s.release_id
            JOIN classes c ON c.id=r.class_id
            JOIN members m ON m.class_id=r.class_id AND m.user_id=s.user_id AND m.active=1
            LEFT JOIN drafts d ON d.release_id=s.release_id AND d.user_id=s.user_id
            WHERE """ + " AND ".join(conditions) + """
            AND NOT EXISTS (
                SELECT 1 FROM attempts a WHERE a.release_id=s.release_id AND a.user_id=s.user_id
            )
        """
        if transaction is not None:
            # Archive settles tests that have already ended before closing the class.
            self._settle_pending_tests(transaction, query, params)
            return
        with self.connect() as db:
            if not db.execute("SELECT 1 " + query + " LIMIT 1", params).fetchone():
                return
        with self.connect(True) as db:
            self._settle_pending_tests(db, query, params)

    def _settle_pending_tests(self, db, query, params):
        rows = db.execute(
            "SELECT s.*,r.data AS activity,d.data AS answers " + query, params
        ).fetchall()
        for row in rows:
            self.record_attempt(
                db, row["release_id"], row["user_id"], json.loads(row["activity"]),
                json.loads(row["answers"] or "{}"), "test-timeout", row["deadline"],
            )

    def answer_payload(self, data, answers):
        if not isinstance(answers, dict) or len(answers) > 100:
            fail(422, "答案格式错误")
        valid = {q["id"] for q in data["questions"]}
        if set(answers) - valid or any(
            not isinstance(v, str) or len(v) > 1000 for v in answers.values()
        ):
            fail(422, "答案包含未知题目或超长文本")
        return answers

    def save_draft(self, activity_id, answers, revision):
        if type(revision) is not int or revision < 0:
            fail(422, "草稿版本号无效")
        with self.connect(True) as db:
            _, _, data = self.open_activity(db, activity_id)
            self.answer_payload(data, answers)
            current = db.execute(
                "SELECT revision FROM drafts WHERE release_id=? AND user_id=?",
                (activity_id, self.user.id),
            ).fetchone()
            actual = current["revision"] if current else 0
            if revision != actual:
                fail(409, "草稿已在其他页面更新，请重新载入")
            db.execute(
                "INSERT INTO drafts VALUES(?,?,?,?) ON CONFLICT(release_id,user_id) DO UPDATE SET revision=excluded.revision,data=excluded.data",
                (activity_id, self.user.id, actual + 1, encode(answers)),
            )
            return {"revision": actual + 1, "saved_at": self.clock()}

    def submit(self, activity_id, answers, request_key):
        received_at = getattr(self, "received_at", None)
        if received_at is None:
            received_at = self.clock()
        request_key = text(request_key, 100)
        with self.connect(True) as db:
            # Revalidate membership even for retries; never return a removed member's record.
            self.release_access(db, activity_id)
            existing = db.execute(
                "SELECT id,data FROM attempts WHERE release_id=? AND user_id=? AND request_key=?",
                (activity_id, self.user.id, request_key),
            ).fetchone()
            if existing:
                if json.loads(existing["data"])["answers"] != answers:
                    fail(409, "此请求已接受另一份答案，请返回活动查看提交回执")
                key = existing["id"]
            else:
                _, _, data = self.open_activity(db, activity_id, received_at)
                self.answer_payload(data, answers)
                if request_key == "test-timeout":
                    fail(422, "请求编号不可用")
                key = self.record_attempt(
                    db, activity_id, self.user.id, data, answers, request_key, self.clock()
                )
        return self.attempt_detail(key)

    def attempt_detail(self, attempt_id):
        with self.connect() as db:
            attempt = db.execute("SELECT * FROM attempts WHERE id=?", (attempt_id,)).fetchone()
            if not attempt:
                fail()
            row, cls, data = self.release_access(db, attempt["release_id"])
            if not cls["can_manage"] and attempt["user_id"] != self.user.id:
                fail()
            visible = cls["can_manage"] or feedback_visible(row, data, self.clock())
            payload = json.loads(attempt["data"])
            result = {
                "id": attempt["id"],
                "activity_id": row["id"],
                "student_id": attempt["user_id"],
                "title": data["title"],
                "created": attempt["created"],
                "feedback_visible": bool(visible),
                "answers": payload["answers"],
            }
            if attempt["request_key"] == "test-timeout":
                result["auto_submitted"] = True
            if visible:
                result.update(payload, questions=data["questions"])
            else:
                result["feedback_message"] = (
                    "截止后公布反馈"
                    if data["feedback_policy"] == "after_due"
                    else "等待教师公布反馈"
                )
            return result

    def release_feedback(self, activity_id):
        with self.connect(True) as db:
            row, _, _ = self.release_access(db, activity_id, True)
            if row["kind"] != "activity":
                fail()
            db.execute("UPDATE releases SET feedback=1 WHERE id=?", (activity_id,))
            self.audit(db, "release_feedback", activity_id)
        return {"released": True}

    def add_audience(self, activity_id, students):
        if (
            not isinstance(students, list)
            or not 1 <= len(students) <= 100
            or any(not isinstance(s, str) for s in students)
        ):
            fail(422, "请选择成员")
        with self.connect(True) as db:
            row, cls, data = self.release_access(db, activity_id, True)
            if (
                row["kind"] != "activity"
                or cls["archived"]
                or row["withdrawn"]
                or (data.get("due_at") and self.clock() >= data["due_at"])
            ):
                fail(409, "活动已关闭")
            for student in students:
                member = db.execute(
                    "SELECT name FROM members WHERE class_id=? AND user_id=? AND active=1",
                    (cls["id"], student),
                ).fetchone()
                if not member:
                    fail(422, "所选用户不是当前班级成员")
                db.execute(
                    "INSERT OR IGNORE INTO audience VALUES(?,?,?)",
                    (activity_id, student, member["name"]),
                )
            self.audit(db, "add_audience", activity_id)
        return {"added": True}
