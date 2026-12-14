"""Canonical identity store for the optional multi-user layer."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import secrets
import threading
from typing import Any
from uuid import uuid4

from deeptutor.services.file_io import atomic_write_json

from .models import RegistrationIntent, Role
from .paths import PROJECT_ROOT, SYSTEM_ROOT, migrate_legacy_multi_user_tree

logger = logging.getLogger(__name__)

# Serialises writes to USERS_FILE so a concurrent burst of /register requests
# cannot all see ``not users`` and each promote themselves to admin. Single-
# process FastAPI deployments (the ``deeptutor start`` launcher) are fully covered;
# multi-worker deployments still race and must rely on an external user store
# (e.g. PocketBase), which is documented in the multi-user README.
_USERS_WRITE_LOCK = threading.Lock()

AUTH_DIR = SYSTEM_ROOT / "auth"
USERS_FILE = AUTH_DIR / "users.json"
SECRET_FILE = AUTH_DIR / "auth_secret"
LEGACY_USERS_FILE = PROJECT_ROOT / "data" / "user" / "auth_users.json"
LEGACY_SECRET_FILE = PROJECT_ROOT / "data" / "user" / "auth_secret"


class AccountAlreadyExists(Exception):
    """A public registration tried to create an existing account."""


class RegistrationClosed(Exception):
    """A verified signup cannot bootstrap an administrator."""


def new_user_id() -> str:
    return f"u_{uuid4().hex}"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _canonical_record(
    username: str,
    value: Any,
    *,
    default_role: Role = "user",
) -> dict[str, Any] | None:
    if isinstance(value, str):
        return {
            "id": new_user_id(),
            "hash": value,
            "role": default_role,
            "created_at": utc_now(),
            "disabled": False,
            "avatar": "",
        }
    if not isinstance(value, dict):
        return None
    hashed = str(value.get("hash") or value.get("password_hash") or "")
    if not hashed:
        return None
    role = str(value.get("role") or default_role)
    if role not in {"admin", "user"}:
        role = default_role
    record = {
        "id": str(value.get("id") or new_user_id()),
        "hash": hashed,
        "role": role,
        "created_at": str(value.get("created_at") or utc_now()),
        "disabled": bool(value.get("disabled", False)),
        "avatar": str(value.get("avatar") or ""),
    }
    intent = value.get("registration_intent")
    if intent == "student" or intent == "teacher":
        record["registration_intent"] = intent
    revision = value.get("auth_revision")
    if type(revision) is int and revision > 0:
        record["auth_revision"] = revision
    for field in ("verified_email", "display_name"):
        if isinstance(value.get(field), str) and value[field]:
            record[field] = value[field]
    return record


def _read_json(path: Path) -> dict[str, Any]:
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
        return loaded if isinstance(loaded, dict) else {}
    except Exception as exc:
        logger.warning("Failed to read %s: %s", path, exc)
        return {}


def _write_users(users: dict[str, dict[str, Any]]) -> None:
    atomic_write_json(USERS_FILE, users)


def _migrate_legacy_users() -> dict[str, dict[str, Any]] | None:
    if USERS_FILE.exists() or not LEGACY_USERS_FILE.exists():
        return None
    legacy = _read_json(LEGACY_USERS_FILE)
    users: dict[str, dict[str, Any]] = {}
    for username, value in legacy.items():
        role: Role = "admin" if not users else "user"
        if isinstance(value, dict) and str(value.get("role") or "") in {"admin", "user"}:
            role = str(value.get("role"))  # type: ignore[assignment]
        record = _canonical_record(username, value, default_role=role)
        if record is not None:
            users[str(username)] = record
    if users:
        _write_users(users)
        logger.info("Migrated auth users from %s to %s", LEGACY_USERS_FILE, USERS_FILE)
        return users
    return None


def _migrate_secret() -> None:
    if SECRET_FILE.exists() or not LEGACY_SECRET_FILE.exists():
        return
    try:
        secret = LEGACY_SECRET_FILE.read_text(encoding="utf-8").strip()
        if secret:
            SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
            SECRET_FILE.write_text(secret, encoding="utf-8")
            try:
                SECRET_FILE.chmod(0o600)
            except OSError:
                pass
            logger.info("Migrated auth secret from %s to %s", LEGACY_SECRET_FILE, SECRET_FILE)
    except Exception as exc:
        logger.warning("Failed to migrate legacy auth secret: %s", exc)


def _env_bootstrap_admin() -> tuple[str, str]:
    """Return ``(username, password_hash)`` for the ``auth.json`` bootstrap admin.

    Both halves are required: the shipped default seeds a username with an
    empty hash, which cannot authenticate and therefore is not an admin. An
    empty tuple entry means "no bootstrap admin configured".

    :mod:`deeptutor.services.auth` is imported lazily because it imports this
    module. Its resolved globals — rather than a fresh settings read — are the
    source of truth on purpose: they are exactly the credentials
    ``authenticate()`` accepts, so the promotion gate in :func:`save_user` and
    the login path can never disagree about whether an admin already exists.
    """
    try:
        from deeptutor.services import auth as auth_service

        username = str(getattr(auth_service, "AUTH_USERNAME", "") or "")
        password_hash = str(getattr(auth_service, "AUTH_PASSWORD_HASH", "") or "")
    except Exception as exc:  # pragma: no cover - auth settings unavailable
        logger.warning("Could not resolve the bootstrap admin credentials: %s", exc)
        return "", ""
    if not username or not password_hash:
        return "", ""
    return username, password_hash


def _env_admin_record(password_hash: str) -> dict[str, Any]:
    """Build the in-memory record representing the bootstrap admin."""
    return {
        "id": "env-admin",
        "hash": password_hash,
        "role": "admin",
        "created_at": "",
        "disabled": False,
        "avatar": "",
    }


def load_users(  # nosec B107 - empty defaults mean "no env fallback supplied".
    env_username: str = "",
    env_password_hash: str = "",
) -> dict[str, dict[str, Any]]:
    """Load canonical users, migrating legacy records and env fallback in memory."""
    migrate_legacy_multi_user_tree()
    users: dict[str, dict[str, Any]] | None = None
    if USERS_FILE.exists():
        users = _read_json(USERS_FILE)
    else:
        users = _migrate_legacy_users()

    if users is None:
        users = {}

    canonical: dict[str, dict[str, Any]] = {}
    changed = False
    for index, (username, value) in enumerate(users.items()):
        role: Role = "admin" if index == 0 else "user"
        if isinstance(value, dict) and str(value.get("role") or "") in {"admin", "user"}:
            role = str(value.get("role"))  # type: ignore[assignment]
        record = _canonical_record(str(username), value, default_role=role)
        if record is None:
            changed = True
            continue
        canonical[str(username)] = record
        changed = changed or record != value

    if USERS_FILE.exists() and changed:
        _write_users(canonical)

    # The bootstrap admin is merged in whenever it is configured, not only when
    # the store is empty. Falling back to it only for an empty store locked the
    # operator who bootstrapped the deployment out of their own instance the
    # moment the first real account was written (#849). A stored record with the
    # same username wins, so the account can later be adopted into the store.
    # The merge is deliberately in-memory only; no write path passes the env
    # arguments, so the bootstrap hash is never persisted into ``users.json``
    # where a rotation of ``auth.json`` could no longer supersede it.
    if env_username and env_password_hash and env_username not in canonical:
        merged = {env_username: _env_admin_record(env_password_hash)}
        merged.update(canonical)
        return merged

    return canonical


def adopt_bootstrap_admin() -> bool:
    """Persist the ``auth.json`` bootstrap admin into the user store.

    The bootstrap admin is deliberately an *in-memory overlay*: :func:`load_users`
    merges it in at read time and no write path ever stores it, so rotating
    ``auth.json`` can always supersede it (see the notes on that merge).

    That design has one gap. Every per-user self-service write — avatar marker,
    avatar image — goes through the *persisted* store, so for the bootstrap
    admin they all failed: the account exists to ``load_users(env...)`` but not
    to ``get_user()``/``set_avatar()``, and the operator saw a bare "用户不存在"
    when changing their own avatar.

    Adopting the admin converts it into a normal stored account: it gains a
    stable ``id`` (missing one is why an uploaded avatar had nowhere to live)
    and becomes editable like any other user. The supplied password hash is
    preserved, so the login credentials do not change.

    Returns ``True`` when an account was written, ``False`` when no bootstrap
    admin is configured or it is already persisted.
    """
    username, password_hash = _env_bootstrap_admin()
    if not username:
        return False

    with _USERS_WRITE_LOCK:
        # Never pass the env arguments here: ``users`` is written back to disk,
        # and the overlay must stay out of the file it is an overlay onto.
        users = load_users()
        existing = users.get(username)
        if existing is not None and str(existing.get("hash") or ""):
            return False  # already a real account; nothing to adopt

        users[username] = {
            "id": str((existing or {}).get("id") or new_user_id()),
            "hash": password_hash,
            "role": "admin",
            "created_at": str((existing or {}).get("created_at") or utc_now()),
            "disabled": bool((existing or {}).get("disabled", False)),
            # Preserve an avatar the overlay may have carried in.
            "avatar": str((existing or {}).get("avatar") or ""),
        }
        _write_users(users)
    logger.info("Adopted the bootstrap admin '%s' into the user store", username)
    return True


def save_user(
    username: str,
    hashed_password: str,
    role: Role = "user",
    *,
    create_only: bool = False,
    registration_intent: RegistrationIntent | None = None,
    verified_email: str = "",
    display_name: str = "",
) -> dict[str, Any]:
    USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    # Read-modify-write must be atomic so concurrent first-time registrations
    # cannot each see an empty store and each promote themselves to admin.
    with _USERS_WRITE_LOCK:
        # Called without the env arguments on purpose: ``users`` is written back
        # to disk below, and the bootstrap admin must stay an in-memory overlay.
        users = load_users()
        env_username, _ = _env_bootstrap_admin()
        if create_only and (username in users or username == env_username):
            raise AccountAlreadyExists(username)
        if verified_email:
            if not env_username and not any(
                u["role"] == "admin" and not u["disabled"] for u in users.values()
            ):
                raise RegistrationClosed
            if _email_claimed(users, verified_email) or env_username.casefold() == verified_email:
                raise AccountAlreadyExists(verified_email)
        elif username not in users and "@" in username:
            login_email = _as_email(username)
            if login_email and any(u.get("verified_email") == login_email for u in users.values()):
                raise AccountAlreadyExists(username)
        # A configured bootstrap admin counts as an existing account, so the
        # first account an operator creates from /admin/users is not silently
        # promoted — that endpoint documents role="user" (#849). Re-saving the
        # bootstrap admin's own username adopts it into the store instead, and
        # must keep the admin role.
        account_exists = bool(users) or (bool(env_username) and env_username != username)
        effective_role: Role = role if account_exists else "admin"
        existing = users.get(username) or {}
        record = {
            "id": str(existing.get("id") or new_user_id()),
            "hash": hashed_password,
            "role": effective_role,
            "created_at": str(existing.get("created_at") or utc_now()),
            "disabled": bool(existing.get("disabled", False)),
            "avatar": str(existing.get("avatar") or ""),
        }
        intent = existing.get("registration_intent")
        if create_only and effective_role == "user":
            intent = registration_intent
        if intent is not None:
            record["registration_intent"] = intent
        if existing:
            revision = existing.get("auth_revision", 0) + int(existing["role"] != effective_role)
            if revision:
                record["auth_revision"] = revision
        for field, supplied in (("verified_email", verified_email), ("display_name", display_name)):
            if value := supplied or existing.get(field):
                record[field] = value
        users[username] = record
        _write_users(users)
    return record


def list_user_info(  # nosec B107 - empty defaults mean "no env fallback supplied".
    env_username: str = "",
    env_password_hash: str = "",
) -> list[dict[str, Any]]:
    return [
        {
            "id": record.get("id", ""),
            "username": username,
            "role": record.get("role", "user"),
            "created_at": record.get("created_at", ""),
            "disabled": bool(record.get("disabled", False)),
            "avatar": str(record.get("avatar") or ""),
            "registration_intent": record.get("registration_intent"),
            "display_name": record.get("display_name", ""),
            "verified_email": record.get("verified_email", ""),
        }
        for username, record in load_users(env_username, env_password_hash).items()
    ]


def get_user(username: str) -> dict[str, Any] | None:
    """Look up one account, including the in-memory bootstrap admin.

    Must consult the env overlay, not just the stored file: the bootstrap admin
    is never persisted, so a plain ``load_users()`` lookup made the operator's
    own account invisible to every caller that used this helper.
    """
    env_username, env_password_hash = _env_bootstrap_admin()
    return load_users(env_username, env_password_hash).get(username)


def get_user_by_id(user_id: str) -> tuple[str, dict[str, Any]] | None:
    for username, record in load_users().items():
        if str(record.get("id") or "") == user_id:
            return username, record
    return None


def _as_email(value: str) -> str:
    from deeptutor.services.account_email import canonical_email

    try:
        return canonical_email(value)
    except ValueError:
        return ""


def _email_claimed(users: dict, email: str, *, except_user: str = "") -> bool:
    for username, record in users.items():
        if username == except_user:
            continue
        if record.get("verified_email") == email or _as_email(username) == email:
            return True
    return False


def bind_verified_email(username: str, user_id: str, revision: int, email: str) -> bool:
    with _USERS_WRITE_LOCK:
        users = load_users()
        record = users.get(username)
        if (
            not record or record["id"] != user_id or record["disabled"]
            or record.get("auth_revision", 0) != revision or record.get("verified_email")
        ):
            return False
        env_username, _ = _env_bootstrap_admin()
        if _email_claimed(users, email, except_user=username) or env_username.casefold() == email:
            raise AccountAlreadyExists(email)
        record["verified_email"] = email
        _write_users(users)
        return True


def reset_verified_password(user_id: str, revision: int, email: str, hashed: str) -> bool:
    with _USERS_WRITE_LOCK:
        users = load_users()
        for record in users.values():
            if (
                record["id"] == user_id and not record["disabled"]
                and record.get("verified_email") == email
                and record.get("auth_revision", 0) == revision
            ):
                record["hash"] = hashed
                record["auth_revision"] = revision + 1
                _write_users(users)
                return True
    return False


def delete_user(username: str) -> bool:
    with _USERS_WRITE_LOCK:
        if not USERS_FILE.exists():
            return False
        users = load_users()
        if username not in users:
            return False
        del users[username]
        _write_users(users)
    return True


def set_avatar(username: str, avatar: str) -> bool:
    """Update the avatar marker for an existing user. Returns True on success."""
    # Do any adoption *before* taking the write lock: ``adopt_bootstrap_admin``
    # takes the same non-reentrant lock, so calling it while holding it would
    # deadlock. A read-only membership check is safe here.
    if username not in load_users():
        adopt_bootstrap_admin()

    with _USERS_WRITE_LOCK:
        users = load_users()
        if username not in users:
            return False
        users[username]["avatar"] = avatar
        _write_users(users)
    return True


# ---------------------------------------------------------------------------
# Avatar image files — stored next to the user store, keyed by user id
# ---------------------------------------------------------------------------

# Extensions are derived from server-side content sniffing, never from the
# uploaded filename, so this list is also the full set of files we may serve.
AVATAR_EXTENSIONS = ("png", "jpg", "webp")


def _avatar_dir() -> Path:
    # Resolved lazily so tests that monkeypatch AUTH_DIR keep avatars isolated.
    return AUTH_DIR / "avatars"


def get_avatar_file(user_id: str) -> Path | None:
    """Return the stored avatar image for ``user_id``, or None."""
    for ext in AVATAR_EXTENSIONS:
        candidate = _avatar_dir() / f"{user_id}.{ext}"
        if candidate.is_file():
            return candidate
    return None


def save_avatar_file(user_id: str, data: bytes, ext: str) -> Path:
    """Atomically persist an avatar image, replacing any previous one."""
    if ext not in AVATAR_EXTENSIONS:
        raise ValueError(f"Unsupported avatar extension: {ext!r}")
    directory = _avatar_dir()
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{user_id}.{ext}"
    tmp = directory / f"{user_id}.{ext}.tmp"
    tmp.write_bytes(data)
    tmp.replace(target)
    # A re-upload may change the extension; drop stale siblings.
    for other in AVATAR_EXTENSIONS:
        if other != ext:
            (directory / f"{user_id}.{other}").unlink(missing_ok=True)
    return target


def delete_avatar_file(user_id: str) -> None:
    for ext in AVATAR_EXTENSIONS:
        (_avatar_dir() / f"{user_id}.{ext}").unlink(missing_ok=True)


def set_role(username: str, role: Role) -> bool:
    if role not in {"admin", "user"}:
        raise ValueError("role must be 'admin' or 'user'")
    with _USERS_WRITE_LOCK:
        if not USERS_FILE.exists():
            return False
        users = load_users()
        record = users.get(username)
        if record is None:
            return False
        if record["role"] != role:
            record["role"] = role
            record["auth_revision"] = record.get("auth_revision", 0) + 1
            _write_users(users)
    return True


def load_or_create_auth_secret() -> str:
    migrate_legacy_multi_user_tree()
    _migrate_secret()
    try:
        if SECRET_FILE.exists():
            existing = SECRET_FILE.read_text(encoding="utf-8").strip()
            if existing:
                return existing
        SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
        generated = secrets.token_hex(32)
        SECRET_FILE.write_text(generated, encoding="utf-8")
        try:
            SECRET_FILE.chmod(0o600)
        except OSError:
            pass
        logger.warning(
            "Auth is enabled and no auth_secret file exists. Generated a stable local secret at %s.",
            SECRET_FILE,
        )
        return generated
    except Exception as exc:
        logger.warning("Failed to load/create auth secret at %s: %s", SECRET_FILE, exc)
        return secrets.token_hex(32)
