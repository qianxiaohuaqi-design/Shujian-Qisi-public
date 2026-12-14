import json
import secrets
from .repository import encode, fail, text, uid


class CoursesMixin:
    def set_teacher(self, user_id, enabled):
        if not self.user.is_admin:
            fail(403, "仅管理员可以开通教师功能")
        with self.connect(True) as db:
            db.execute(
                "INSERT INTO teacher_entitlements VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled",
                (user_id, int(enabled)),
            )
            self.audit(db, "teacher_enable" if enabled else "teacher_disable", user_id)
        return {"user_id": user_id, "enabled": enabled}

    def home(self):
        self.settle_tests(user_id=self.user.id)
        with self.connect() as db:
            access = self.classroom_access(db)
            courses = (
                [
                    dict(r) | json.loads(r["data"])
                    for r in db.execute(
                        "SELECT p.id,p.owner,p.name,p.data,"
                        "(SELECT count(*) FROM classes c WHERE c.course_id=p.id AND c.archived=0)"
                        " active_class_count,"
                        "(SELECT count(*) FROM classes c WHERE c.course_id=p.id AND c.archived=1)"
                        " archived_class_count FROM courses p WHERE p.owner=?",
                        (self.user.id,),
                    )
                ]
                if access["teacher"]
                else []
            )
            classes = [
                dict(r)
                for r in db.execute(
                    "SELECT c.id,c.name,c.term,c.archived,p.name course_name FROM members m JOIN classes c ON c.id=m.class_id JOIN courses p ON p.id=c.course_id WHERE m.user_id=? AND m.active=1",
                    (self.user.id,),
                )
            ]
            tasks = []
            for cls in classes:
                for r in db.execute(
                    """
                    SELECT r.id, r.data, r.created,
                           EXISTS(SELECT 1 FROM attempts t WHERE t.release_id=r.id AND t.user_id=a.user_id) submitted,
                           EXISTS(SELECT 1 FROM drafts d WHERE d.release_id=r.id AND d.user_id=a.user_id AND d.data<>'{}') has_draft,
                           (SELECT s.deadline FROM test_sessions s WHERE s.release_id=r.id AND s.user_id=a.user_id) test_deadline
                    FROM releases r JOIN audience a ON a.release_id=r.id
                    WHERE r.class_id=? AND a.user_id=? AND r.kind='activity' AND r.withdrawn=0
                    """,
                    (cls["id"], self.user.id),
                ):
                    data = json.loads(r["data"])
                    tasks.append(
                        {
                            "id": r["id"],
                            "title": data["title"],
                            "class_id": cls["id"],
                            "class_name": cls["name"],
                            "created": r["created"],
                            "mode": data.get("mode", "assignment"),
                            "duration_minutes": data.get("duration_minutes"),
                            "test_deadline": r["test_deadline"],
                            "due_at": data.get("due_at"),
                            "submitted": bool(r["submitted"]),
                            "has_draft": bool(r["has_draft"]),
                            "archived": bool(cls["archived"]),
                        }
                    )
            return {
                **access,
                "user_id": self.user.id,
                "courses": courses,
                "classes": classes,
                "tasks": tasks,
            }

    def create_course(self, data):
        name = text(data.get("name"))
        payload = {
            k: text(data.get(k, ""), limit=2000 if k == "description" else 100, required=False)
            for k in ("stage", "subject", "grade", "description")
        }
        payload["groups"] = []
        with self.connect(True) as db:
            if not self.teacher(db):
                fail(403, "请联系管理员开通教师功能")
            key = uid()
            db.execute(
                "INSERT INTO courses VALUES(?,?,?,?)", (key, self.user.id, name, encode(payload))
            )
            self.audit(db, "create_course", key)
        return self.course_detail(key)

    def course_detail(self, course_id):
        with self.connect() as db:
            row = self.owner(db, course_id)
            data = json.loads(row["data"])
            resources = [
                {"id": r["id"], **json.loads(r["data"])}
                for r in db.execute("SELECT * FROM resources WHERE course_id=?", (course_id,))
            ]
            order = data.get("resource_order", [])
            resources.sort(key=lambda r: order.index(r["id"]) if r["id"] in order else len(order))
            return {
                "id": row["id"],
                "name": row["name"],
                **data,
                "classes": [
                    dict(r)
                    for r in db.execute("SELECT * FROM classes WHERE course_id=?", (course_id,))
                ],
                "resources": resources,
            }

    def groups(self, course_id, groups):
        if not isinstance(groups, list) or len(groups) > 100:
            fail(422, "最多100个内容分组")
        values = [text(g, 100) for g in groups]
        if len(set(values)) != len(values):
            fail(422, "分组名称不可重复")
        with self.connect(True) as db:
            row = self.owner(db, course_id)
            data = json.loads(row["data"])
            data["groups"] = values
            db.execute("UPDATE courses SET data=? WHERE id=?", (encode(data), course_id))
        return self.course_detail(course_id)

    def create_class(self, course_id, data):
        with self.connect(True) as db:
            self.owner(db, course_id)
            key = uid()
            db.execute(
                "INSERT INTO classes(id,course_id,name,term,invite) VALUES(?,?,?,?,?)",
                (
                    key,
                    course_id,
                    text(data.get("name")),
                    text(data.get("term", ""), 100, False),
                    secrets.token_hex(6),
                ),
            )
            self.audit(db, "create_class", key)
        return self.class_detail(key)

    def join(self, invite):
        invite = text(invite, 100)
        with self.connect(True) as db:
            rate = db.execute(
                "SELECT * FROM join_limits WHERE user_id=?", (self.user.id,)
            ).fetchone()
            now = self.clock()
            if rate and now - rate["started"] < 60 and rate["count"] >= 20:
                fail(429, "尝试过于频繁，请稍后再试")
            started = rate["started"] if rate and now - rate["started"] < 60 else now
            count = rate["count"] + 1 if rate and now - rate["started"] < 60 else 1
            db.execute(
                "INSERT OR REPLACE INTO join_limits VALUES(?,?,?)", (self.user.id, started, count)
            )
        with self.connect(True) as db:
            row = db.execute(
                "SELECT * FROM classes WHERE invite=? AND archived=0", (invite,)
            ).fetchone()
            if not row:
                fail(404, "邀请码无效或已关闭")
            joined = db.execute(
                "INSERT INTO members VALUES(?,?,?,1) "
                "ON CONFLICT(class_id,user_id) DO UPDATE SET name=excluded.name WHERE members.active=1",
                (row["id"], self.user.id, self.user.display_name or self.user.username),
            )
            if joined.rowcount == 0:
                fail(403, "你已被移出该教学班，无法通过邀请码重新加入")
            self.audit(db, "join", row["id"])
            key = row["id"]
        return self.class_detail(key)

    def class_detail(self, class_id):
        with self.connect() as db:
            cls = self.classroom(db, class_id)
            resources = []
            for row in db.execute(
                "SELECT * FROM releases WHERE class_id=? ORDER BY created DESC", (class_id,)
            ):
                if row["withdrawn"] and not cls["can_manage"]:
                    continue
                if (
                    row["kind"] == "activity"
                    and not cls["can_manage"]
                    and not db.execute(
                        "SELECT 1 FROM audience WHERE release_id=? AND user_id=?",
                        (row["id"], self.user.id),
                    ).fetchone()
                ):
                    continue
                data = json.loads(row["data"])
                resources.append(
                    {
                        "id": row["id"],
                        "kind": row["kind"],
                        "title": data["title"],
                        "group": data.get("group", ""),
                        "created": row["created"],
                        "withdrawn": bool(row["withdrawn"]),
                        "due_at": data.get("due_at"),
                        "mode": data.get("mode"),
                        "duration_minutes": data.get("duration_minutes"),
                    }
                )
            cls["releases"] = resources
            if cls["can_manage"]:
                cls["members"] = [
                    dict(r)
                    for r in db.execute(
                        "SELECT user_id,name,active FROM members WHERE class_id=?", (class_id,)
                    )
                ]
            return cls

    def class_action(self, class_id, action, user_id=None):
        with self.connect(True) as db:
            cls = self.classroom(db, class_id, True)
            if action == "archive":
                if not cls["archived"]:
                    self.settle_tests(class_id=class_id, transaction=db)
                db.execute("UPDATE classes SET archived=1,invite=NULL WHERE id=?", (class_id,))
            elif action == "remove":
                db.execute(
                    "UPDATE members SET active=0 WHERE class_id=? AND user_id=?",
                    (class_id, user_id),
                )
            elif action in ("rotate", "close_invite"):
                if cls["archived"]:
                    fail(409, "教学班已归档")
                db.execute(
                    "UPDATE classes SET invite=? WHERE id=?",
                    (secrets.token_hex(6) if action == "rotate" else None, class_id),
                )
            else:
                fail(422, "未知操作")
            self.audit(db, action, class_id)
        return self.class_detail(class_id)

    def update_class(self, class_id, data):
        with self.connect(True) as db:
            cls = self.classroom(db, class_id, True)
            db.execute(
                "UPDATE classes SET name=?,term=? WHERE id=?",
                (
                    text(data.get("name", cls["name"])),
                    text(data.get("term", cls["term"]), 100, False),
                    class_id,
                ),
            )
            self.audit(db, "update_class", class_id)
        return self.class_detail(class_id)
