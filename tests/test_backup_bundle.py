"""Backups preserve one database/media snapshot and never publish partial data."""

from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path
import sqlite3
import tarfile

import pytest

from growasist.cli import backup_bundle, main
from growasist.media import MediaStore
from growasist.storage import GrowAsistStore
from growasist.telemetry import TelemetryStore


def _stores(tmp_path: Path):
    store = GrowAsistStore(tmp_path / "data" / "growasist.db")
    store.initialize()
    telemetry = TelemetryStore(store.database_path)
    media = MediaStore(telemetry)
    raw = b"\x89PNG\r\n\x1a\n" + b"fixture" * 10
    item = media.save({"data": base64.b64encode(raw).decode(), "cultivation_id": "test-grow"})
    return store, telemetry, media, item, raw


def test_bundle_contains_consistent_database_and_only_referenced_photos(tmp_path: Path) -> None:
    store, telemetry, media, item, raw = _stores(tmp_path)
    telemetry.record([{"device_id": "probe", "channel_id": "ph", "value": 5.9}])
    (media.directory / "orphan.jpg").write_bytes(b"orphan")
    target = backup_bundle(store, tmp_path / "backup.tar.gz")
    assert target.stat().st_mode & 0o777 == 0o600
    with tarfile.open(target) as archive:
        assert set(archive.getnames()) == {"growasist.db", "manifest.json", "media/" + item["id"] + ".png"}
        manifest = json.load(archive.extractfile("manifest.json"))
        for entry in manifest["files"]:
            content = archive.extractfile(entry["path"]).read()
            assert len(content) == entry["size"]
            assert hashlib.sha256(content).hexdigest() == entry["sha256"]
        snapshot = tmp_path / "restored.db"
        snapshot.write_bytes(archive.extractfile("growasist.db").read())
        assert archive.extractfile("media/" + item["id"] + ".png").read() == raw
    with sqlite3.connect(snapshot) as db:
        assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert db.execute("SELECT COUNT(*) FROM telemetry_samples").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM media_assets").fetchone()[0] == 1
    assert not list(tmp_path.glob(".growasist-backup-*"))


@pytest.mark.parametrize("damage", ["missing", "changed", "symlink", "traversal"])
def test_damaged_photo_fails_atomically_and_preserves_existing_bundle(tmp_path: Path, damage: str) -> None:
    store, telemetry, media, item, raw = _stores(tmp_path)
    photo = media.directory / (item["id"] + ".png")
    if damage == "missing":
        photo.unlink()
    elif damage == "changed":
        photo.write_bytes(b"changed")
    elif damage == "symlink":
        alternate = tmp_path / "private.png"
        alternate.write_bytes(raw)
        photo.unlink()
        photo.symlink_to(alternate)
    else:
        with telemetry.connection() as db:
            row = db.execute("SELECT payload FROM media_assets").fetchone()
            payload = json.loads(row["payload"])
            payload["filename"] = "../private.png"
            db.execute("UPDATE media_assets SET payload=?", (json.dumps(payload),))
    target = tmp_path / "backup.tar.gz"
    target.write_bytes(b"previous verified backup")
    with pytest.raises((ValueError, OSError)):
        backup_bundle(store, target)
    assert target.read_bytes() == b"previous verified backup"
    assert not list(tmp_path.glob(".growasist-backup-*"))


def test_backup_bundle_supports_legacy_database_without_media_table(tmp_path: Path) -> None:
    store = GrowAsistStore(tmp_path / "data" / "growasist.db")
    target = backup_bundle(store, tmp_path / "legacy.tar.gz")
    with tarfile.open(target) as archive:
        assert set(archive.getnames()) == {"growasist.db", "manifest.json"}


def test_db_backup_cli_stays_compatible_and_bundle_cli_is_separate(tmp_path: Path, capsys) -> None:
    store, *_ = _stores(tmp_path)
    db_backup, bundle = tmp_path / "snapshot.db", tmp_path / "snapshot.tar.gz"
    assert main(["--data-dir", str(store.database_path.parent), "backup", str(db_backup)]) == 0
    assert db_backup.read_bytes().startswith(b"SQLite format 3\0")
    assert main(["--data-dir", str(store.database_path.parent), "backup-bundle", str(bundle)]) == 0
    assert tarfile.is_tarfile(bundle)
    assert str(bundle) in capsys.readouterr().out


def test_bundle_refuses_to_replace_live_database(tmp_path: Path) -> None:
    store = GrowAsistStore(tmp_path / "growasist.db")
    with pytest.raises(ValueError, match="live database"):
        backup_bundle(store, store.database_path)


def test_failed_database_health_check_fails_preflight(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(GrowAsistStore, "health", lambda self: {"ok": False})
    assert main(["--data-dir", str(tmp_path), "check"]) == 1
