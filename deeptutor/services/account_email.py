"""Email challenges for the built-in account system."""

from contextlib import closing, contextmanager
from dataclasses import dataclass
import hmac
import importlib.util
import json
import logging
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from urllib.parse import urlsplit

import httpx

from deeptutor.multi_user import identity
from deeptutor.services.file_io import atomic_write_json

logger = logging.getLogger(__name__)
REGISTER_ACTION = "account-register"
RECOVERY_ACTION = "account-recovery"
BIND_ACTION = "account-bind"
EMAIL_ERROR = "Enter a valid email address"


class EmailFlowError(Exception):
    def __init__(self, status: int, detail: str):
        self.status = status
        self.detail = detail


def canonical_email(value: str) -> str:
    email = value.strip()
    if len(email) > 254 or email.count("@") != 1:
        raise ValueError(EMAIL_ERROR)
    local, domain = email.rsplit("@", 1)
    try:
        domain = domain.encode("idna").decode("ascii").lower()
    except UnicodeError:
        raise ValueError(EMAIL_ERROR) from None
    labels = domain.split(".")
    if (
        len(labels) < 2
        or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)
        or not re.fullmatch(r"[A-Za-z0-9!#$%&'*+=?^_`{|}~.-]{1,64}", local)
        or local.startswith(".")
        or local.endswith(".")
        or ".." in local
        or len(local) + len(domain) + 1 > 254
    ):
        raise ValueError(EMAIL_ERROR)
    return f"{local.lower()}@{domain}"


@dataclass(frozen=True)
class EmailSettings:
    mode: str
    origin: str
    sitekey: str = ""
    turnstile_secret: str = ""
    turnstile_host: str = "challenges.cloudflare.com"
    ses_region: str = ""
    ses_from: str = ""
    ses_id: str = ""
    ses_secret: str = ""
    registration_template: str = ""
    recovery_template: str = ""

    @classmethod
    def load(cls):
        env = os.environ
        mode = env.get("SHUJIAN_EMAIL_MODE", "closed").strip().lower()
        origin = env.get("SHUJIAN_ACCOUNT_ORIGIN", "").strip().rstrip("/")
        if mode == "legacy":
            return cls(mode, "")
        try:
            url = urlsplit(origin)
            if not url.hostname or url.path or url.query or url.fragment or url.username:
                return cls("closed", "")
        except ValueError:
            return cls("closed", "")
        if mode == "preview" and url.scheme == "http" and (
            url.hostname in {"localhost", "127.0.0.1"} or url.hostname.endswith(".localhost")
        ):
            return cls(mode, origin)
        if mode != "ses" or url.scheme != "https":
            return cls("closed", "")
        settings = cls(
            mode, origin,
            sitekey=env.get("SHUJIAN_TURNSTILE_SITEKEY", "").strip(),
            turnstile_secret=env.get("SHUJIAN_TURNSTILE_SECRET", "").strip(),
            turnstile_host=(
                "challenges.cloudflare-cn.com"
                if env.get("SHUJIAN_TURNSTILE_CHINA") == "1" else "challenges.cloudflare.com"
            ),
            ses_region=env.get("SHUJIAN_SES_REGION", "").strip(),
            ses_from=env.get("SHUJIAN_SES_FROM", "").strip(),
            ses_id=env.get("SHUJIAN_SES_SECRET_ID", "").strip(),
            ses_secret=env.get("SHUJIAN_SES_SECRET_KEY", "").strip(),
            registration_template=env.get("SHUJIAN_SES_CODE_TEMPLATE", "").strip(),
            recovery_template=env.get("SHUJIAN_SES_RECOVERY_TEMPLATE", "").strip(),
        )
        if (
            not all((settings.ses_region, settings.ses_from, settings.ses_id, settings.ses_secret,
                     settings.sitekey, settings.turnstile_secret))
            or not all(value.isdecimal() and len(value) < 10 for value in (
                settings.registration_template, settings.recovery_template
            ))
            or not importlib.util.find_spec("tencentcloud")
            or not importlib.util.find_spec("tencentcloud.ses")
        ):
            return cls("closed", "")
        return settings

    async def check_human(self, token: str, action: str):
        if self.mode == "preview":
            return
        if self.mode != "ses" or not token:
            raise EmailFlowError(400, "Complete the human verification")
        try:
            async with httpx.AsyncClient(timeout=6, trust_env=False) as http:
                response = await http.post(
                    f"https://{self.turnstile_host}/turnstile/v0/siteverify",
                    json={"secret": self.turnstile_secret, "response": token},
                )
                response.raise_for_status()
                result = response.json()
        except (httpx.HTTPError, ValueError):
            raise EmailFlowError(503, "Human verification is temporarily unavailable") from None
        if not (
            isinstance(result, dict)
            and result.get("success") is True
            and result.get("hostname") == urlsplit(self.origin).hostname
            and result.get("action") == action
        ):
            raise EmailFlowError(400, "Complete the human verification")

    def send(self, email: str, purpose: str, value: str):
        if self.mode == "preview":
            directory = identity.AUTH_DIR / "preview-mailbox"
            directory.mkdir(parents=True, exist_ok=True)
            atomic_write_json(directory / f"{time.time_ns()}-{secrets.token_hex(4)}.json", {
                "email": email, "purpose": purpose, "value": value,
            })
            return
        try:
            from tencentcloud.common.credential import Credential
            from tencentcloud.common.profile.client_profile import ClientProfile
            from tencentcloud.common.profile.http_profile import HttpProfile
            from tencentcloud.ses.v20201002.models import SendEmailRequest
            from tencentcloud.ses.v20201002.ses_client import SesClient

            http_profile = HttpProfile()
            http_profile.endpoint = "ses.tencentcloudapi.com"
            http_profile.reqTimeout = 8
            client_profile = ClientProfile()
            client_profile.httpProfile = http_profile
            client = SesClient(
                Credential(self.ses_id, self.ses_secret),
                self.ses_region,
                client_profile,
            )
            reset = purpose == "reset"
            request = SendEmailRequest()
            request.from_json_string(json.dumps({
                "FromEmailAddress": self.ses_from,
                "Destination": [email],
                "Subject": "数见·启思密码重置" if reset else "数见·启思邮箱验证码",
                "Template": {
                    "TemplateID": int(self.recovery_template if reset else self.registration_template),
                    "TemplateData": json.dumps({"link" if reset else "code": value}),
                },
            }))
            client.SendEmail(request)
        except Exception as exc:
            logger.warning("Account mail delivery failed (%s)", type(exc).__name__)
            raise EmailFlowError(503, "Email delivery is temporarily unavailable") from None


class EmailChallenges:
    """Single-use challenges and persistent send limits in the auth workspace."""

    def __init__(self, secret: str, directory: Path, clock=time.time):
        self.secret = secret.encode()
        self.clock = clock
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "email-challenges.sqlite3"
        with self.database() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS sends(
                    purpose TEXT NOT NULL, email TEXT NOT NULL, ip TEXT NOT NULL, at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS sends_recent ON sends(at);
                CREATE TABLE IF NOT EXISTS challenges(
                    id TEXT PRIMARY KEY, purpose TEXT NOT NULL, email TEXT NOT NULL,
                    reference TEXT NOT NULL, digest TEXT NOT NULL, expires REAL NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0, consumed INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX IF NOT EXISTS challenge_email ON challenges(purpose,email);
            """)

    @contextmanager
    def database(self, *, write: bool = False):
        with closing(sqlite3.connect(self.path, timeout=10)) as db, db:
            db.row_factory = sqlite3.Row
            if write:
                db.execute("BEGIN IMMEDIATE")
            yield db

    def reserve_send(self, purpose: str, email: str, ip: str):
        now = self.clock()
        with self.database(write=True) as db:
            db.execute("DELETE FROM sends WHERE at<=?", (now - 3600,))
            db.execute("DELETE FROM challenges WHERE expires<=?", (now,))
            recent, total = db.execute(
                "SELECT MAX(at),COUNT(*) FROM sends WHERE purpose=? AND email=?", (purpose, email)
            ).fetchone()
            ip_total = db.execute("SELECT COUNT(*) FROM sends WHERE ip=?", (ip,)).fetchone()[0]
            if (recent is not None and now - recent < 60) or total >= 5 or ip_total >= 120:
                raise EmailFlowError(429, "Too many email requests. Try again later.")
            db.execute("INSERT INTO sends VALUES(?,?,?,?)", (purpose, email, ip, now))

    def issue(self, purpose: str, email: str, reference: str = "") -> tuple[str, str]:
        identifier = secrets.token_hex(16)
        value = (
            f"{identifier}.{secrets.token_urlsafe(32)}"
            if purpose == "reset" else f"{secrets.randbelow(1_000_000):06d}"
        )
        with self.database(write=True) as db:
            db.execute(
                "INSERT INTO challenges(id,purpose,email,reference,digest,expires,consumed) "
                "VALUES(?,?,?,?,?,?,1)",
                (identifier, purpose, email, reference, self.digest(identifier, value),
                 self.clock() + (1800 if purpose == "reset" else 600)),
            )
        return identifier, value

    def activate(self, identifier: str):
        with self.database(write=True) as db:
            row = db.execute(
                "SELECT rowid,* FROM challenges WHERE id=?", (identifier,)
            ).fetchone()
            if row:
                newer = db.execute(
                    "SELECT 1 FROM challenges WHERE purpose=? AND email=? AND reference=? AND rowid>?",
                    (row["purpose"], row["email"], row["reference"], row["rowid"]),
                ).fetchone()
                if newer:
                    return
                db.execute(
                    "UPDATE challenges SET consumed=1 WHERE purpose=? AND email=? AND reference=? "
                    "AND rowid<?",
                    (row["purpose"], row["email"], row["reference"], row["rowid"]),
                )
                db.execute("UPDATE challenges SET consumed=0 WHERE id=?", (identifier,))

    def digest(self, identifier: str, value: str) -> str:
        return hmac.digest(self.secret, f"email:{identifier}:{value}".encode(), "sha256").hex()

    def discard(self, identifier: str):
        with self.database(write=True) as db:
            db.execute("DELETE FROM challenges WHERE id=?", (identifier,))

    def redeem(self, purpose: str, value: str, *, email: str = "", reference: str = "") -> str:
        with self.database(write=True) as db:
            if purpose == "reset":
                row = db.execute(
                    "SELECT * FROM challenges WHERE purpose=? AND id=?",
                    (purpose, value.partition(".")[0]),
                ).fetchone()
            else:
                row = db.execute(
                    "SELECT * FROM challenges WHERE purpose=? AND email=? AND reference=? AND consumed=0",
                    (purpose, email, reference),
                ).fetchone()
            valid = bool(row and not row["consumed"] and row["expires"] > self.clock() and row["attempts"] < 5)
            matched = valid and hmac.compare_digest(row["digest"], self.digest(row["id"], value))
            if matched:
                db.execute("UPDATE challenges SET consumed=1 WHERE id=?", (row["id"],))
                return row["reference"]
            if valid:
                db.execute("UPDATE challenges SET attempts=attempts+1 WHERE id=?", (row["id"],))
        raise EmailFlowError(400, "The verification code or link is invalid or expired")
