"""Authenticated local photo storage; image bytes never enter state revisions."""

from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import re
from uuid import uuid4

from .telemetry import TelemetryStore, utc_now


class MediaStore:
    MAX_BYTES = 8 * 1024 * 1024

    def __init__(self, telemetry: TelemetryStore) -> None:
        self.db = telemetry
        self.directory = telemetry.database_path.parent / "media"

    @staticmethod
    def content_type(data: bytes) -> tuple[str, str]:
        if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) > 32:
            return "image/png", ".png"
        if data.startswith(b"\xff\xd8\xff") and len(data) > 32 and data.endswith(b"\xff\xd9"):
            return "image/jpeg", ".jpg"
        if data.startswith(b"RIFF") and data[8:12] == b"WEBP" and len(data) > 32:
            return "image/webp", ".webp"
        raise ValueError("JPEG, PNG veya WebP fotoğraf seçin")

    def prepare(self, payload: dict) -> dict:
        """Write image bytes; the caller commits its metadata with the journal."""
        try:
            raw = base64.b64decode(str(payload.get("data") or ""), validate=True)
        except (ValueError, TypeError):
            raise ValueError("Fotoğraf verisi geçersiz") from None
        if not raw or len(raw) > self.MAX_BYTES:
            raise ValueError("Fotoğraf en fazla 8 MB olabilir")
        content_type, suffix = self.content_type(raw)
        media_id = uuid4().hex
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = self.directory / (media_id + suffix)
        with path.open("xb") as target:
            target.write(raw)
            target.flush()
            os.fsync(target.fileno())
        os.chmod(path, 0o600)
        item = {
            "id": media_id, "filename": path.name, "content_type": content_type, "size": len(raw),
            "sha256": hashlib.sha256(raw).hexdigest(), "created_at": utc_now(),
            "occurred_at": str(payload.get("occurred_at") or utc_now()),
            "local_date": str(payload.get("local_date") or ""),
            "timezone": str(payload.get("timezone") or ""),
            "time_precision": str(payload.get("time_precision") or "instant"),
            "note": str(payload.get("note") or "")[:2000],
            "cultivation_id": str(payload.get("cultivation_id") or ""),
            "plant_id": str(payload.get("plant_id") or ""), "circuit_id": str(payload.get("circuit_id") or ""),
        }
        return item

    def save(self, payload: dict) -> dict:
        item = self.prepare(payload)
        try:
            with self.db.connection() as db:
                db.execute("INSERT INTO media_assets VALUES(?,?,?,?,?,?)",
                           (item["id"], item["cultivation_id"], item["plant_id"], item["circuit_id"],
                            item["created_at"], json.dumps(item, ensure_ascii=False)))
        except Exception:
            self.discard_prepared(item)
            raise
        return self.public(item)

    def discard_prepared(self, item: dict) -> None:
        path = self.directory / item["filename"]
        if path.parent.resolve() != self.directory.resolve():
            raise ValueError("Fotoğraf yolu geçersiz")
        path.unlink(missing_ok=True)

    @staticmethod
    def public(item: dict) -> dict:
        return {key: value for key, value in item.items() if key != "filename"}

    def list(self, *, cultivation_id: str = "", plant_id: str = "", limit: int = 200) -> list[dict]:
        clauses, args = [], []
        for key, value in (("cultivation_id", cultivation_id), ("plant_id", plant_id)):
            if value:
                clauses.append(key + "=?")
                args.append(value)
        query = "SELECT payload FROM media_assets"
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " ORDER BY created_at DESC LIMIT ?"
        with self.db.connection() as db:
            rows = db.execute(query, (*args, max(1, min(1000, int(limit))))).fetchall()
        return [self.public(json.loads(row["payload"])) for row in rows]

    def read(self, media_id: str) -> tuple[bytes, str]:
        if not re.fullmatch(r"[a-f0-9]{32}", media_id):
            raise ValueError("Fotoğraf kimliği geçersiz")
        with self.db.connection() as db:
            row = db.execute("SELECT payload FROM media_assets WHERE id=?", (media_id,)).fetchone()
        if row is None:
            raise ValueError("Fotoğraf bulunamadı")
        item = json.loads(row["payload"])
        path = self.directory / item["filename"]
        if path.parent.resolve() != self.directory.resolve():
            raise ValueError("Fotoğraf yolu geçersiz")
        return path.read_bytes(), item["content_type"]

    def discard_uncommitted(self, media_id: str) -> None:
        with self.db.connection() as db:
            row = db.execute("SELECT payload FROM media_assets WHERE id=?", (media_id,)).fetchone()
            if row:
                item = json.loads(row["payload"])
                (self.directory / item["filename"]).unlink(missing_ok=True)
                db.execute("DELETE FROM media_assets WHERE id=?", (media_id,))
