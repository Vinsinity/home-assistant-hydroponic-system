"""SQLite-backed user authentication, session tokens, and RBAC for GrowAsist."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
from pathlib import Path
import secrets
import sqlite3
from typing import Any
from uuid import uuid4


ROLES = ("admin", "operator", "viewer")
ROLE_RANK = {"viewer": 1, "operator": 2, "admin": 3}
SESSION_TTL_DAYS = 30
_PBKDF2_ITERS = 120_000


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    if len(password) < 4:
        raise ValueError("Şifre en az 4 karakter olmalıdır")
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERS)
    return f"pbkdf2_sha256${_PBKDF2_ITERS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        scheme, iters_s, salt_hex, hash_hex = encoded.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
    return hmac.compare_digest(actual, expected)


class AuthManager:
    """Manages local GrowAsist users, sessions, and role-based access control."""

    def __init__(self, database_path: Path | str) -> None:
        self.database_path = Path(database_path)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.database_path, timeout=10)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as db:
            db.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT UNIQUE NOT NULL,
                    display_name TEXT NOT NULL,
                    role TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL
                )
                """
            )
            db.execute(
                """
                CREATE TABLE IF NOT EXISTS user_sessions (
                    token TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL
                )
                """
            )
            count = db.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            if count == 0:
                default_pw = os.environ.get("GROWASIST_DEFAULT_ADMIN_PASSWORD") or "admin123"
                db.execute(
                    "INSERT INTO users(id, username, display_name, role, password_hash, active, created_at) VALUES(?,?,?,?,?,?,?)",
                    (
                        f"usr-{uuid4().hex[:10]}",
                        "admin",
                        "Sistem Yöneticisi",
                        "admin",
                        hash_password(default_pw),
                        1,
                        _now_utc().isoformat(),
                    ),
                )

    def authenticate_token(self, token: str, api_token: str = "") -> dict[str, Any] | None:
        supplied = str(token or "").strip()
        if not supplied:
            return None
        if api_token and hmac.compare_digest(supplied.encode("utf-8"), api_token.encode("utf-8")):
            return {
                "id": "api-token",
                "username": "api-token",
                "display_name": "API Anahtarı",
                "role": "admin",
                "auth_type": "api_token",
            }
        now_iso = _now_utc().isoformat()
        with self._connect() as db:
            row = db.execute(
                """
                SELECT u.id, u.username, u.display_name, u.role, u.active, s.expires_at
                FROM user_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ?
                """,
                (supplied,),
            ).fetchone()
            if not row or not row["active"]:
                return None
            if str(row["expires_at"]) <= now_iso:
                db.execute("DELETE FROM user_sessions WHERE token = ?", (supplied,))
                return None
            return {
                "id": row["id"],
                "username": row["username"],
                "display_name": row["display_name"],
                "role": row["role"] if row["role"] in ROLES else "viewer",
                "auth_type": "session",
            }

    def login(self, username: str, password: str) -> dict[str, Any]:
        clean_user = str(username or "").strip().lower()
        if not clean_user or not password:
            raise ValueError("Kullanıcı adı ve şifre zorunludur")
        with self._connect() as db:
            row = db.execute(
                "SELECT id, username, display_name, role, password_hash, active FROM users WHERE lower(username) = ?",
                (clean_user,),
            ).fetchone()
            if not row or not row["active"] or not verify_password(password, row["password_hash"]):
                raise ValueError("Kullanıcı adı veya şifre hatalı")
            token = secrets.token_urlsafe(32)
            now = _now_utc()
            expires = now + timedelta(days=SESSION_TTL_DAYS)
            db.execute(
                "INSERT INTO user_sessions(token, user_id, created_at, expires_at) VALUES(?,?,?,?)",
                (token, row["id"], now.isoformat(), expires.isoformat()),
            )
            return {
                "token": token,
                "expires_at": expires.isoformat(),
                "user": {
                    "id": row["id"],
                    "username": row["username"],
                    "display_name": row["display_name"],
                    "role": row["role"],
                },
            }

    def logout(self, token: str) -> dict[str, Any]:
        if token:
            with self._connect() as db:
                db.execute("DELETE FROM user_sessions WHERE token = ?", (token,))
        return {"ok": True}

    def list_users(self) -> list[dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute(
                "SELECT id, username, display_name, role, active, created_at FROM users ORDER BY created_at ASC"
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "display_name": r["display_name"],
                    "role": r["role"],
                    "active": bool(r["active"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    def save_user(self, payload: dict[str, Any]) -> dict[str, Any]:
        user_id = str(payload.get("id") or "").strip()
        username = str(payload.get("username") or "").strip().lower()
        display_name = str(payload.get("display_name") or username).strip()
        role = str(payload.get("role") or "viewer").strip().lower()
        active = bool(payload.get("active", True))
        password = str(payload.get("password") or "")

        if not username or len(username) < 2:
            raise ValueError("Kullanıcı adı en az 2 karakter olmalıdır")
        if role not in ROLES:
            raise ValueError("Geçersiz rol; admin, operator veya viewer seçilmelidir")

        with self._connect() as db:
            existing = None
            if user_id:
                existing = db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not existing:
                dup = db.execute("SELECT id FROM users WHERE lower(username) = ?", (username,)).fetchone()
                if dup and dup["id"] != user_id:
                    raise ValueError("Bu kullanıcı adı zaten kayıtlı")
                if not password:
                    raise ValueError("Yeni kullanıcı için şifre zorunludur")
                new_id = user_id or f"usr-{uuid4().hex[:10]}"
                db.execute(
                    "INSERT INTO users(id, username, display_name, role, password_hash, active, created_at) VALUES(?,?,?,?,?,?,?)",
                    (new_id, username, display_name, role, hash_password(password), 1 if active else 0, _now_utc().isoformat()),
                )
            else:
                if existing["role"] == "admin" and (role != "admin" or not active):
                    other_admins = db.execute(
                        "SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id != ?",
                        (existing["id"],),
                    ).fetchone()[0]
                    if other_admins == 0:
                        raise ValueError("Son aktif admin kullanıcısının yetkisi düşürülemez veya kapatılamaz")
                pw_hash = hash_password(password) if password else existing["password_hash"]
                db.execute(
                    "UPDATE users SET username=?, display_name=?, role=?, password_hash=?, active=? WHERE id=?",
                    (username, display_name, role, pw_hash, 1 if active else 0, existing["id"]),
                )
                if not active:
                    db.execute("DELETE FROM user_sessions WHERE user_id = ?", (existing["id"],))
        return {"users": self.list_users()}

    def remove_user(self, payload: dict[str, Any]) -> dict[str, Any]:
        user_id = str(payload.get("id") or "").strip()
        if not user_id:
            raise ValueError("Silinecek kullanıcı kimliği gerekli")
        with self._connect() as db:
            existing = db.execute("SELECT id, role, active FROM users WHERE id = ?", (user_id,)).fetchone()
            if not existing:
                raise ValueError("Kullanıcı bulunamadı")
            if existing["role"] == "admin" and existing["active"]:
                other_admins = db.execute(
                    "SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id != ?",
                    (user_id,),
                ).fetchone()[0]
                if other_admins == 0:
                    raise ValueError("Son aktif admin kullanıcısı silinemez")
            db.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_id,))
            db.execute("DELETE FROM users WHERE id = ?", (user_id,))
        return {"users": self.list_users()}


def has_role(user: dict[str, Any] | None, required_role: str) -> bool:
    if not user:
        return False
    return ROLE_RANK.get(str(user.get("role") or "viewer"), 0) >= ROLE_RANK.get(required_role, 99)
