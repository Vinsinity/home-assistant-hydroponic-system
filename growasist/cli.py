"""Command-line entry point for standalone GrowAsist."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import sqlite3
import stat
import tarfile
import tempfile

from .server import serve
from .storage import GrowAsistStore


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="growasist")
    parser.add_argument(
        "--data-dir",
        default=os.environ.get("GROWASIST_DATA_DIR", "growasist-data"),
        help="Persistent data directory (default: growasist-data)",
    )
    commands = parser.add_subparsers(dest="command", required=True)

    serve_command = commands.add_parser("serve", help="Run the standalone API")
    serve_command.add_argument("--host", default="127.0.0.1")
    serve_command.add_argument("--port", type=int, default=8080)
    serve_command.add_argument(
        "--api-token",
        default=os.environ.get("GROWASIST_API_TOKEN", ""),
        help="Bearer token; required when listening on the LAN",
    )

    commands.add_parser("check", help="Verify SQLite and journal integrity")

    backup_command = commands.add_parser("backup", help="Create a consistent DB backup")
    backup_command.add_argument("destination")
    bundle_command = commands.add_parser(
        "backup-bundle", help="Back up SQLite and all referenced photos in a tar.gz archive")
    bundle_command.add_argument("destination")

    import_command = commands.add_parser(
        "import-ha", help="Merge a checksummed Home Assistant journal export"
    )
    import_command.add_argument("export_file")
    return parser


def backup_bundle(store: GrowAsistStore, destination: str | Path) -> Path:
    """Archive one SQLite snapshot and its immutable media, or fail atomically."""
    target = Path(destination).expanduser().absolute()
    if target.resolve() == store.database_path.resolve():
        raise ValueError("Backup destination cannot be the live database")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".growasist-backup-", dir=target.parent) as scratch:
        workspace = Path(scratch)
        snapshot = store.backup(workspace / "growasist.db")
        with sqlite3.connect(snapshot) as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("Database snapshot failed its integrity check")
            has_media = db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='media_assets'"
            ).fetchone()
            assets = [json.loads(row[0]) for row in db.execute(
                "SELECT payload FROM media_assets ORDER BY id")] if has_media else []
        manifest = {
            "format": "growasist-backup", "version": 1,
            "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "files": [],
        }
        archive_path = workspace / "backup.tar.gz"
        with tarfile.open(archive_path, "w:gz") as archive:
            with snapshot.open("rb") as source:
                digest = hashlib.file_digest(source, "sha256").hexdigest()
            manifest["files"].append({
                "path": "growasist.db", "size": snapshot.stat().st_size, "sha256": digest})
            member = archive.gettarinfo(str(snapshot), arcname="growasist.db")
            member.mode, member.uid, member.gid = 0o600, 0, 0
            member.uname = member.gname = ""
            with snapshot.open("rb") as source:
                archive.addfile(member, source)
            seen = set()
            media_directory = store.database_path.parent / "media"
            if assets and media_directory.is_symlink():
                raise ValueError("Media directory must not be a symbolic link")
            for item in assets:
                filename = str(item.get("filename") or "")
                if (not filename or Path(filename).name != filename
                        or filename in {".", ".."} or filename in seen):
                    raise ValueError("Invalid or duplicate photo filename in database")
                seen.add(filename)
                path = media_directory / filename
                # Media are immutable, bounded files. Never follow a substituted symlink.
                descriptor = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
                with os.fdopen(descriptor, "rb") as source:
                    info = os.fstat(source.fileno())
                    if not stat.S_ISREG(info.st_mode) or info.st_size > 8 * 1024 * 1024:
                        raise ValueError(f"Invalid photo file: {filename}")
                    content = source.read(8 * 1024 * 1024 + 1)
                digest = hashlib.sha256(content).hexdigest()
                if digest != item.get("sha256") or len(content) != item.get("size"):
                    raise ValueError(f"Photo checksum mismatch: {filename}")
                member = tarfile.TarInfo("media/" + filename)
                member.size, member.mode = len(content), 0o600
                archive.addfile(member, io.BytesIO(content))
                manifest["files"].append({
                    "path": member.name, "size": member.size, "sha256": digest})
            content = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
            member = tarfile.TarInfo("manifest.json")
            member.size, member.mode = len(content), 0o600
            archive.addfile(member, io.BytesIO(content))
        os.chmod(archive_path, 0o600)
        with archive_path.open("rb") as source:
            os.fsync(source.fileno())
        os.replace(archive_path, target)
    return target


def main(argv: list[str] | None = None) -> int:
    """Run one standalone command."""
    args = _parser().parse_args(argv)
    data_dir = Path(args.data_dir).expanduser().resolve()
    store = GrowAsistStore(data_dir / "growasist.db")

    if args.command == "serve":
        serve(
            store,
            host=args.host,
            port=args.port,
            api_token=args.api_token,
        )
        return 0
    if args.command == "check":
        health = store.health()
        print(json.dumps(health, ensure_ascii=False, indent=2))
        return 0 if health.get("ok") else 1
    if args.command == "backup":
        print(store.backup(args.destination))
        return 0
    if args.command == "backup-bundle":
        print(backup_bundle(store, args.destination))
        return 0
    if args.command == "import-ha":
        with Path(args.export_file).open(encoding="utf-8") as export_file:
            payload = json.load(export_file)
        state = store.import_home_assistant_export(payload)
        print(
            json.dumps(
                {
                    "cultivations": len(state["cultivations"]["records"]),
                    "events": len(state["events"]),
                    "engine_enabled": state["engine_enabled"],
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0
    return 2
