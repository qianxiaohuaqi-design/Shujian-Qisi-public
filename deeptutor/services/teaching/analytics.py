import csv
import io
import json
from .activities import feedback_visible
from .repository import fail


class AnalyticsMixin:
    def personal_analytics(self):
        self.settle_tests(user_id=self.user.id)
        with self.connect() as db:
            rows = db.execute(
                """
                SELECT a.id, a.created, a.data AS attempt, r.id AS activity_id,
                       r.data AS activity, r.feedback, c.id AS class_id, c.name AS class_name,
                       p.id AS course_id, p.name AS course_name
                FROM attempts a
                JOIN releases r ON r.id=a.release_id
                JOIN audience u ON u.release_id=r.id AND u.user_id=a.user_id
                JOIN classes c ON c.id=r.class_id
                JOIN courses p ON p.id=c.course_id
                JOIN members m ON m.class_id=c.id AND m.user_id=a.user_id AND m.active=1
                WHERE a.user_id=? AND r.kind='activity' AND r.withdrawn=0
                ORDER BY a.created DESC, a.rowid DESC
                """,
                (self.user.id,),
            )
            attempts = []
            now = self.clock()
            for row in rows:
                activity = json.loads(row["activity"])
                visible = feedback_visible(row, activity, now)
                item = {
                    key: row[key] for key in (
                        "id", "activity_id", "created", "course_id", "course_name",
                        "class_id", "class_name",
                    )
                }
                item.update(title=activity["title"], mode=activity["mode"], feedback_visible=visible)
                if visible:
                    attempt = json.loads(row["attempt"])
                    labels = {q["id"]: q.get("knowledge") for q in activity["questions"]}
                    knowledge = {}
                    for result in attempt["results"]:
                        name = labels.get(result["question_id"])
                        if name:
                            point = knowledge.setdefault(name, {"name": name, "correct": 0, "total": 0})
                            point["correct"] += int(result["is_correct"])
                            point["total"] += 1
                    item.update(score=attempt["score"], maximum=attempt["maximum"], knowledge=list(knowledge.values()))
                attempts.append(item)
        return {"attempts": attempts}

    def results(self, activity_id, *, settle=True):
        with self.connect() as db:
            row, cls, data = self.release_access(db, activity_id, True)
            if row["kind"] != "activity":
                fail()
            if settle and data["mode"] == "test":
                self.settle_tests(release_id=activity_id)
            attempts = [
                dict(r) | json.loads(r["data"])
                for r in db.execute(
                    "SELECT * FROM attempts WHERE release_id=? ORDER BY created,id", (activity_id,)
                )
            ]
            # Practice shows latest attempt per learner, separately labelled and never merged with assignments.
            latest = {r["user_id"]: r for r in attempts}
            students = []
            for member in db.execute(
                "SELECT a.*,m.active FROM audience a LEFT JOIN members m ON m.user_id=a.user_id AND m.class_id=? WHERE a.release_id=? ORDER BY a.user_id",
                (cls["id"], activity_id),
            ):
                attempt = latest.get(member["user_id"])
                students.append(
                    {
                        "user_id": member["user_id"],
                        "name": member["name"],
                        "active": bool(member["active"]),
                        "attempt_id": attempt["id"] if attempt else None,
                        "score": attempt["score"] if attempt else None,
                        "maximum": sum(q["points"] for q in data["questions"]),
                        "attempts": [
                            {"id": r["id"], "created": r["created"], "score": r["score"]}
                            for r in attempts
                            if r["user_id"] == member["user_id"]
                        ],
                        "attempt_count": sum(r["user_id"] == member["user_id"] for r in attempts),
                    }
                )
            questions = []
            knowledge = {}
            for q in data["questions"]:
                kp = q.get("knowledge") or "未标注"
                count = sum(
                    next(r["is_correct"] for r in a["results"] if r["question_id"] == q["id"])
                    for a in latest.values()
                )
                questions.append(
                    {
                        "id": q["id"],
                        "prompt": q["prompt"],
                        "knowledge": kp,
                        "correct_count": count,
                        "correct_rate": round(100 * count / len(latest), 2) if latest else None,
                    }
                )
                item = knowledge.setdefault(kp, {"earned": 0, "maximum": 0})
                item["earned"] += count * q["points"]
                item["maximum"] += len(latest) * q["points"]
            score = sum(a["score"] for a in latest.values())
            return {
                "source": "online_submission",
                "synthetic": bool(data.get("synthetic")),
                "activity_id": activity_id,
                "title": data["title"],
                "mode": data["mode"],
                "attempt_selection": "latest" if data["mode"] == "practice" else "formal",
                "audience": len(students),
                "submitted": len(latest),
                "total_score": score,
                "average_score": round(score / len(latest), 2) if latest else None,
                "completion_rate": round(100 * len(latest) / len(students), 2) if students else 0,
                "students": students,
                "questions": questions,
                "knowledge": [
                    {
                        "name": k,
                        "rate": round(100 * v["earned"] / v["maximum"], 2)
                        if v["maximum"]
                        else None,
                    }
                    for k, v in knowledge.items()
                ],
            }

    def class_analytics(self, class_id):
        with self.connect() as db:
            self.classroom(db, class_id, True)
            ids = [
                r["id"]
                for r in db.execute(
                    "SELECT id FROM releases WHERE class_id=? AND kind='activity' ORDER BY created DESC",
                    (class_id,),
                )
            ]
        reports = [self.results(key) for key in ids]
        return {
            "assignments": [r for r in reports if r["mode"] == "assignment"],
            "practice": [r for r in reports if r["mode"] == "practice"],
            "tests": [r for r in reports if r["mode"] == "test"],
        }

    def export(self, activity_id):
        report = self.results(activity_id)
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["学生编号", "学生名称", "成绩", "满分", "成员状态", "数据来源"])

        def safe(value):
            value = str(value)
            return (
                "'" + value
                if value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r"))
                else value
            )

        for row in report["students"]:
            writer.writerow(
                [
                    safe(row["user_id"]),
                    safe(row["name"]),
                    row["score"] if row["score"] is not None else "未提交",
                    row["maximum"],
                    "在班" if row["active"] else "已退出",
                    "synthetic_online_submission" if report["synthetic"] else "online_submission",
                ]
            )
        return "\ufeff" + output.getvalue()
