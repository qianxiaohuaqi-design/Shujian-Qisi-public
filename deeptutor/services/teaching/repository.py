from contextlib import contextmanager
import json
import sqlite3
import time
from uuid import uuid4

from fastapi import HTTPException

SCHEMA = """
CREATE TABLE IF NOT EXISTS teacher_entitlements(user_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), name TEXT NOT NULL, term TEXT NOT NULL, invite TEXT UNIQUE, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(class_id TEXT REFERENCES classes(id), user_id TEXT, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(class_id,user_id));
CREATE TABLE IF NOT EXISTS resources(id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, class_id TEXT NOT NULL REFERENCES classes(id), kind TEXT NOT NULL, data TEXT NOT NULL, created REAL NOT NULL, withdrawn INTEGER NOT NULL DEFAULT 0, feedback INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS audience(release_id TEXT REFERENCES releases(id), user_id TEXT, name TEXT NOT NULL, PRIMARY KEY(release_id,user_id));
CREATE TABLE IF NOT EXISTS drafts(release_id TEXT REFERENCES releases(id), user_id TEXT, revision INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(release_id,user_id));
CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, release_id TEXT NOT NULL REFERENCES releases(id), user_id TEXT NOT NULL, request_key TEXT NOT NULL, created REAL NOT NULL, data TEXT NOT NULL, UNIQUE(release_id,user_id,request_key));
CREATE INDEX IF NOT EXISTS attempt_lookup ON attempts(release_id,user_id);
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS join_limits(user_id TEXT PRIMARY KEY, started REAL NOT NULL, count INTEGER NOT NULL);
"""

PUBLICATION_SCHEMA = """
CREATE TABLE IF NOT EXISTS publication_drafts(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL,
    revision INTEGER NOT NULL, updated REAL NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS publication_draft_owner ON publication_drafts(owner,updated);
CREATE TABLE IF NOT EXISTS publication_requests(
    owner TEXT NOT NULL, request_key TEXT NOT NULL, signature TEXT NOT NULL, result TEXT NOT NULL,
    PRIMARY KEY(owner,request_key)
);
CREATE TABLE IF NOT EXISTS teaching_papers(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, updated REAL NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS teaching_paper_owner ON teaching_papers(owner,updated);
"""

TEST_SCHEMA = """
CREATE TABLE IF NOT EXISTS test_sessions(
    release_id TEXT NOT NULL REFERENCES releases(id),
    user_id TEXT NOT NULL,
    started REAL NOT NULL,
    deadline REAL NOT NULL,
    PRIMARY KEY(release_id, user_id)
);
CREATE INDEX IF NOT EXISTS test_sessions_deadline ON test_sessions(deadline);
"""


def uid():
    return uuid4().hex


def fail(code=404, detail="内容不存在或无权访问"):
    raise HTTPException(code, detail)


def encode(data):
    try:
        return json.dumps(data, ensure_ascii=False, allow_nan=False)
    except (ValueError, TypeError):
        fail(422, "内容不是有效的JSON数据")


def text(value, limit=200, required=True):
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        fail(422, "文字为空或超过长度限制")
    return value.strip()


class BaseService:
    def __init__(self, user, root=None, clock=time.time):
        from deeptutor.multi_user import paths

        self.user, self.clock = user, clock
        self.root = root or paths.SYSTEM_ROOT / "teaching"
        self.root.mkdir(parents=True, exist_ok=True)
        self.db = self.root / "teaching.sqlite3"
        with self.connect() as db:
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if version > 3:
                fail(503, "教学数据库版本高于当前程序，请勿降级写入")
            if version < 3:
                db.executescript(
                    "BEGIN IMMEDIATE;"
                    + (SCHEMA + PUBLICATION_SCHEMA if version < 2 else "")
                    + TEST_SCHEMA
                    + "PRAGMA user_version=3;COMMIT;"
                )

    @contextmanager
    def connect(self, write=False):
        db = sqlite3.connect(self.db, timeout=20)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            if write:
                db.execute("BEGIN IMMEDIATE")
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def teacher(self, db):
        row = db.execute(
            "SELECT enabled FROM teacher_entitlements WHERE user_id=?", (self.user.id,)
        ).fetchone()
        return bool(row and row["enabled"])

    def classroom_access(self, db):
        from deeptutor.multi_user.identity import get_user

        teacher = self.teacher(db)
        admin = self.user.is_admin
        account = get_user(self.user.username) if not teacher and not admin else None
        pending = bool(
            account
            and account["id"] == self.user.id
            and account.get("registration_intent") == "teacher"
        )
        return {"teacher": teacher, "teacher_pending": pending, "admin": admin}

    def owner(self, db, course_id):
        row = db.execute("SELECT * FROM courses WHERE id=?", (course_id,)).fetchone()
        if not row or row["owner"] != self.user.id or not self.teacher(db):
            fail()
        return dict(row)

    def classroom(self, db, class_id, manage=False):
        row = db.execute(
            "SELECT c.*,p.owner,p.name course_name FROM classes c JOIN courses p ON p.id=c.course_id WHERE c.id=?",
            (class_id,),
        ).fetchone()
        if not row:
            fail()
        result = dict(row)
        own = result["owner"] == self.user.id and self.teacher(db)
        member = db.execute(
            "SELECT 1 FROM members WHERE class_id=? AND user_id=? AND active=1",
            (class_id, self.user.id),
        ).fetchone()
        if not own and (manage or not member):
            fail()
        result["can_manage"] = bool(own)
        if not own:
            result.pop("invite", None)
        return result

    def audit(self, db, action, target, *, actor=None):
        db.execute(
            "INSERT INTO audit VALUES(?,?,?,?,?)",
            (uid(), actor or self.user.id, action, target, self.clock()),
        )
