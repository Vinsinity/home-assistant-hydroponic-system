#!/usr/bin/env python3
"""One-time safe SQLite compaction and legacy cleanup for GrowAsist Pi database.

Usage (with growasist service stopped):
    PYTHONPATH=/opt/growasist/current python3 scripts/compact_db.py /var/lib/growasist/growasist.db
"""

from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path

from custom_components.hydroponic_system.journal import journal_checksum
from custom_components.hydroponic_system.nutrient_catalog import NUTRIENT_CATALOG_VERSION

from growasist.storage import GrowAsistStore, MAX_STATE_REVISIONS


ORPHAN_AREA_ID = "ddd175dab8b7445bbdf66e688ee4c3c3"
ORPHAN_CIRCUIT_ID = "5fbc37d15bf94cedb25f94a305146a12"


def compact_database(db_path: Path, backup_path: Path) -> dict[str, int | float]:
    if not db_path.exists():
        raise FileNotFoundError(f"Database not found: {db_path}")

    size_before = db_path.stat().st_size
    store = GrowAsistStore(db_path)
    store.backup(backup_path)

    state = store.load_state()
    tracking = state.get("tracking") or {}
    if isinstance(tracking, dict):
        for key in ("areas", "environments"):
            bucket = tracking.get(key)
            if isinstance(bucket, dict):
                bucket.pop(ORPHAN_AREA_ID, None)
                bucket.pop(ORPHAN_CIRCUIT_ID, None)
        circuits = tracking.get("circuits")
        if isinstance(circuits, dict):
            circuits.pop(ORPHAN_CIRCUIT_ID, None)
            circuits.pop(ORPHAN_AREA_ID, None)

    reg = state.get("device_registry") or {}
    if isinstance(reg, dict):
        reg["candidates"] = {}
        devices = reg.get("devices")
        if isinstance(devices, dict):
            for dev in devices.values():
                if isinstance(dev, dict):
                    dev.pop("connection_candidates", None)
                    dev.pop("candidates", None)

    # Save cleaned state through GrowAsistStore (strips static nutrient_catalog & prunes revisions to 25)
    store.save_state(state)

    with sqlite3.connect(db_path, timeout=30, isolation_level=None) as conn:
        conn.execute("DROP TRIGGER IF EXISTS state_revisions_no_delete")
        conn.execute(
            """
            DELETE FROM state_revisions
            WHERE revision NOT IN (
                SELECT revision FROM state_revisions
                ORDER BY revision DESC
                LIMIT ?
            )
            """,
            (MAX_STATE_REVISIONS,),
        )
        # Ensure remaining revisions are also compact if needed
        rows = conn.execute("SELECT revision, payload FROM state_revisions").fetchall()
        conn.execute("DROP TRIGGER IF EXISTS state_revisions_no_update")
        for rev_id, raw_payload in rows:
            doc = json.loads(raw_payload)
            if isinstance(doc, dict) and isinstance(doc.get("nutrient_catalog"), dict) and "products" in doc["nutrient_catalog"]:
                doc["nutrient_catalog"] = {"catalog_version": NUTRIENT_CATALOG_VERSION}
                compact_text = json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
                checksum = journal_checksum(doc)
                conn.execute(
                    "UPDATE state_revisions SET payload = ?, checksum = ? WHERE revision = ?",
                    (compact_text, checksum, rev_id),
                )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS state_revisions_no_update
            BEFORE UPDATE ON state_revisions
            BEGIN
                SELECT RAISE(ABORT, 'state revisions are immutable');
            END;
            """
        )
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        conn.execute("VACUUM")
        rev_count = int(conn.execute("SELECT COUNT(*) FROM state_revisions").fetchone()[0])
        event_count = int(conn.execute("SELECT COUNT(*) FROM journal_events").fetchone()[0])

    size_after = db_path.stat().st_size
    return {
        "size_before_mb": round(size_before / (1024 * 1024), 2),
        "size_after_mb": round(size_after / (1024 * 1024), 2),
        "revisions_kept": rev_count,
        "journal_events_kept": event_count,
    }


def main() -> int:
    db_path = Path(sys.argv[1] if len(sys.argv) > 1 else "/var/lib/growasist/growasist.db")
    backup_path = Path(
        sys.argv[2] if len(sys.argv) > 2 else "/var/backups/growasist/pre-backbone-compact.db"
    )
    stats = compact_database(db_path, backup_path)
    print(json.dumps(stats, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
