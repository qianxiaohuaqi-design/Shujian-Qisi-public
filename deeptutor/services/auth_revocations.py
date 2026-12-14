"""Persistent, single-token logout for the local JWT authentication mode."""

from contextlib import closing, contextmanager
import hashlib
import os
import sqlite3
import time

from deeptutor.multi_user import identity


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@contextmanager
def _database():
    path = identity.AUTH_DIR / "revoked_tokens.sqlite3"
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(path, os.O_CREAT | os.O_RDWR, 0o600)
    os.close(descriptor)
    with closing(sqlite3.connect(path, timeout=5)) as connection, connection:
        # Readers also initialize the schema: another worker may see the file
        # just after first creation, before the first writer has made a table.
        connection.execute(
            "CREATE TABLE IF NOT EXISTS revoked_tokens ("
            "token_digest TEXT PRIMARY KEY, expires_at REAL NOT NULL)"
        )
        yield connection


def is_revoked(token: str) -> bool:
    """Use a fresh connection so workers and restarted processes agree."""
    path = identity.AUTH_DIR / "revoked_tokens.sqlite3"
    if not path.exists():
        return False
    with _database() as connection:
        return connection.execute(
            "SELECT 1 FROM revoked_tokens WHERE token_digest = ?",
            (_digest(token),),
        ).fetchone() is not None


def revoke(token: str, expires_at: float) -> None:
    """Commit before returning; persist only a digest, never a bearer token."""
    with _database() as connection:
        # python-jose accepts a JWT throughout the integer second equal to exp.
        # Keep the digest until that entire boundary second has ended.
        connection.execute("DELETE FROM revoked_tokens WHERE expires_at < ?", (int(time.time()),))
        connection.execute(
            "INSERT OR REPLACE INTO revoked_tokens (token_digest, expires_at) VALUES (?, ?)",
            (_digest(token), expires_at),
        )
