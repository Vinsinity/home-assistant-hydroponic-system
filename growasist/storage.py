"""Crash-resistant standalone persistence for cultivation state and journals."""

from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import shutil
import sqlite3
from typing import Any

from custom_components.hydroponic_system.const import (
    DEFAULT_DOSING_POLICY,
)
from custom_components.hydroponic_system.grow_profile import (
    DEFAULT_ASSISTANT_SETTINGS,
    DEFAULT_SYSTEM_PROFILE,
    normalize_assistant_settings,
    normalize_system_profile,
)
from custom_components.hydroponic_system.grow_profile_catalog import (
    GROW_PROFILE_SCHEMA_VERSION,
    default_grow_profile_catalog,
    normalize_grow_profile_catalog,
)
from custom_components.hydroponic_system.journal import (
    JOURNAL_SCHEMA_VERSION,
    active_cultivation,
    empty_cultivations,
    journal_checksum,
    merge_journal_recovery,
    migrate_journal,
    utc_now,
)
from custom_components.hydroponic_system.nutrient_catalog import (
    NUTRIENT_CATALOG_VERSION,
    default_nutrient_catalog,
)
from custom_components.hydroponic_system.plant_catalog import (
    PLANT_IDENTITY_SCHEMA_VERSION,
    default_plant_identity_catalog,
    normalize_plant_identity_catalog,
)

from .nutrient_inventory import (
    NUTRIENT_INVENTORY_SCHEMA_VERSION,
    default_nutrient_inventory,
    normalize_nutrient_inventory,
)


DATABASE_SCHEMA_VERSION = 1


class StorageError(RuntimeError):
    """Base error for standalone persistence failures."""


class JournalConflictError(StorageError):
    """Raised when an immutable event ID is reused with different content."""


class ImportChecksumError(StorageError):
    """Raised when an imported journal does not match its checksum."""


def default_state() -> dict[str, Any]:
    """Return a complete initial state without an active cultivation."""
    return {
        "schema_version": JOURNAL_SCHEMA_VERSION,
        "active_stage": None,
        "engine_enabled": False,
        "system_profile": deepcopy(DEFAULT_SYSTEM_PROFILE),
        "assistant_settings": deepcopy(DEFAULT_ASSISTANT_SETTINGS),
        "plant_catalog": default_plant_identity_catalog(),
        "grow_profiles": default_grow_profile_catalog(),
        "nutrient_catalog": default_nutrient_catalog(),
        "nutrient_inventory": default_nutrient_inventory(),
        "cultivations": empty_cultivations(),
        "events": [],
        "tracking": {"schema_version": 1, "circuits": {}, "plants": {}, "placements": []},
        "channel_bindings": {},
        "probe_setups": {},
        "hardware": {
            "i2c_bus": 1,
            "poll_interval": 30,
            "dosing_policy": deepcopy(DEFAULT_DOSING_POLICY),
            "device_assignments": [],
        },
        "device_registry": {
            "schema_version": 3,
            "devices": {},
            "candidates": {},
            "assignments": {},
            "identity_overrides": {},
            "last_scan": None,
        },
        "i2c_registry": {
            "schema_version": 1,
            "health": {
                "available": False,
                "path": "/dev/i2c-1",
                "error": "Henüz taranmadı",
            },
            "candidates": {},
            "last_scan": None,
            "retired_assignments": [],
        },
        "automation": {
            "schema_version": 1,
            "lighting_enabled": False,
            "climate_enabled": False,
            "dosing_enabled": False,
            "emergency_stopped": False,
            "emergency_stopped_at": "",
            "fault_locked": False,
            "fault_reason": "",
            "light_schedule": {
                "on_time": "06:00",
                "use_profile_photoperiod": True,
                "photoperiod_hours": 18.0,
                "manual_override_minutes": 15,
            },
            "climate_rules": [],
            "dosing_config": {
                "target_source": "profile",
                "ph_min": 5.6,
                "ph_max": 6.2,
                "ec_min": 1.0,
                "ec_max": 2.0,
                "max_daily_nutrient_ml": 50.0,
                "max_daily_ph_ml": 10.0,
                "water_level_device_id": "",
                "water_level_channel_id": "",
                "water_level_ok_value": True,
            },
            "dosing_runtime": {
                "phase": "idle",
                "phase_until": "",
                "last_nutrient_dose_at": "",
                "last_ph_dose_at": "",
                "last_ph_direction": "",
                "daily_date": "",
                "daily_nutrient_ml": 0.0,
                "daily_ph_ml": 0.0,
                "last_decision": "",
            },
            "rule_runtime": {},
            "manual_overrides": {},
            "last_evaluated_at": "",
        },
        "alarms": {
            "schema_version": 1,
            "enabled": True,
            "hold_seconds": 120,
            "active": {},
            "silenced_until": {},
            "custom_limits": {},
        },
    }


def _json_text(value: dict[str, Any]) -> str:
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )


class GrowAsistStore:
    """SQLite state store with immutable revisions and journal events."""

    def __init__(self, database_path: str | Path) -> None:
        self.database_path = Path(database_path).expanduser().resolve()

    def initialize(self) -> None:
        """Create the database and seed it without replacing an existing state."""
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            self._create_schema(connection)
            exists = connection.execute(
                "SELECT 1 FROM current_state WHERE singleton = 1"
            ).fetchone()
        if exists is None:
            self.save_state(default_state())
            return
        with self._connect() as connection:
            state = self._load_state_from_connection(connection)
        catalog = state.get("nutrient_catalog") if isinstance(state, dict) else None
        profiles = state.get("grow_profiles") if isinstance(state, dict) else None
        plants = state.get("plant_catalog") if isinstance(state, dict) else None
        inventory = state.get("nutrient_inventory") if isinstance(state, dict) else None
        hardware = state.get("hardware") if isinstance(state, dict) else None
        nutrient_upgrade = (
            not isinstance(catalog, dict)
            or catalog.get("catalog_version") != NUTRIENT_CATALOG_VERSION
        )
        profile_upgrade = (
            not isinstance(profiles, dict)
            or profiles.get("schema_version") != GROW_PROFILE_SCHEMA_VERSION
        )
        plant_upgrade = (
            not isinstance(plants, dict)
            or plants.get("identity_schema_version")
            != PLANT_IDENTITY_SCHEMA_VERSION
            or any(
                isinstance(record, dict) and "profile" in record
                for record in (
                    plants.get("records", {}).values()
                    if isinstance(plants.get("records"), dict)
                    else []
                )
            )
        )
        inventory_upgrade = (
            not isinstance(inventory, dict)
            or inventory.get("schema_version") != NUTRIENT_INVENTORY_SCHEMA_VERSION
            or (isinstance(hardware, dict) and "dosing_fluids" in hardware)
        )
        if nutrient_upgrade or profile_upgrade or plant_upgrade or inventory_upgrade:
            state = state if isinstance(state, dict) else default_state()
            # The manufacturer catalogue is versioned application data.  User
            # products live in a separate inventory and are never replaced.
            if nutrient_upgrade:
                state["nutrient_catalog"] = default_nutrient_catalog()
            if not isinstance(profiles, dict):
                state["grow_profiles"] = default_grow_profile_catalog(
                    state.get("plant_catalog")
                )
            elif profile_upgrade:
                state["grow_profiles"] = normalize_grow_profile_catalog(profiles)
            if plant_upgrade:
                state["plant_catalog"] = normalize_plant_identity_catalog(
                    state.get("plant_catalog")
                )
            self.save_state(state)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(
            self.database_path,
            timeout=5,
            isolation_level=None,
        )
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA synchronous=FULL")
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=5000")
        return connection

    @staticmethod
    def _create_schema(connection: sqlite3.Connection) -> None:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS schema_metadata (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            INSERT INTO schema_metadata(key, value)
                VALUES ('database_schema_version', '1')
                ON CONFLICT(key) DO NOTHING;

            CREATE TABLE IF NOT EXISTS state_revisions (
                revision INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                checksum TEXT NOT NULL,
                payload TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS current_state (
                singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
                revision INTEGER NOT NULL REFERENCES state_revisions(revision),
                updated_at TEXT NOT NULL,
                checksum TEXT NOT NULL,
                payload TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS journal_events (
                sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                event_id TEXT NOT NULL UNIQUE,
                cultivation_id TEXT,
                created_at TEXT NOT NULL,
                checksum TEXT NOT NULL,
                payload TEXT NOT NULL
            );

            CREATE TRIGGER IF NOT EXISTS journal_events_no_update
            BEFORE UPDATE ON journal_events
            BEGIN
                SELECT RAISE(ABORT, 'journal events are immutable');
            END;

            CREATE TRIGGER IF NOT EXISTS journal_events_no_delete
            BEFORE DELETE ON journal_events
            BEGIN
                SELECT RAISE(ABORT, 'journal events are immutable');
            END;

            CREATE TRIGGER IF NOT EXISTS state_revisions_no_update
            BEFORE UPDATE ON state_revisions
            BEGIN
                SELECT RAISE(ABORT, 'state revisions are immutable');
            END;

            CREATE TRIGGER IF NOT EXISTS state_revisions_no_delete
            BEFORE DELETE ON state_revisions
            BEGIN
                SELECT RAISE(ABORT, 'state revisions are immutable');
            END;
            """
        )

    @staticmethod
    def _decode_checked(payload: str, expected_checksum: str) -> dict[str, Any]:
        value = json.loads(payload)
        if not isinstance(value, dict) or journal_checksum(value) != expected_checksum:
            raise StorageError("Stored state checksum mismatch")
        return value

    def _load_state_from_connection(
        self, connection: sqlite3.Connection
    ) -> dict[str, Any] | None:
        row = connection.execute(
            "SELECT payload, checksum FROM current_state WHERE singleton = 1"
        ).fetchone()
        if row is None:
            return None
        try:
            return self._decode_checked(row["payload"], row["checksum"])
        except (json.JSONDecodeError, StorageError):
            revisions = connection.execute(
                "SELECT payload, checksum FROM state_revisions ORDER BY revision DESC"
            ).fetchall()
            for revision in revisions:
                try:
                    return self._decode_checked(
                        revision["payload"], revision["checksum"]
                    )
                except (json.JSONDecodeError, StorageError):
                    continue
            raise StorageError("No valid state revision remains")

    def load_state(self) -> dict[str, Any]:
        """Load and verify the latest complete state."""
        self.initialize()
        with self._connect() as connection:
            state = self._load_state_from_connection(connection)
        if state is None:
            raise StorageError("Standalone state was not initialized")
        from .tracking import _tracking
        from .areas import sync_workspace
        tracking = _tracking(state)
        if tracking.get("single_environment_id"):
            sync_workspace(state, tracking)
        return state

    @staticmethod
    def _journal_part(state: dict[str, Any]) -> dict[str, Any]:
        journal, _ = migrate_journal(state)
        return journal

    @staticmethod
    def _normalize_state(value: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(value, dict):
            raise StorageError("State must be a JSON object")
        result = deepcopy(default_state())
        result.update(deepcopy(value))
        journal, _ = migrate_journal(value)
        result.update(journal)
        result["system_profile"] = normalize_system_profile(
            value.get("system_profile")
        )
        result["assistant_settings"] = normalize_assistant_settings(
            value.get("assistant_settings")
        )
        raw_plant_catalog = value.get("plant_catalog")
        raw_grow_profiles = value.get("grow_profiles")
        result["grow_profiles"] = (
            normalize_grow_profile_catalog(raw_grow_profiles)
            if isinstance(raw_grow_profiles, dict)
            else default_grow_profile_catalog(raw_plant_catalog)
        )
        result["plant_catalog"] = normalize_plant_identity_catalog(raw_plant_catalog)
        # Built-in manufacturer facts are read-only and upgraded as a unit.
        # Imported state must not be able to replace official catalogue data.
        result["nutrient_catalog"] = default_nutrient_catalog()
        raw_hardware = value.get("hardware") if isinstance(value.get("hardware"), dict) else {}
        result["nutrient_inventory"] = normalize_nutrient_inventory(
            value.get("nutrient_inventory"),
            legacy_fluids=raw_hardware.get("dosing_fluids"),
        )
        normalized_hardware = deepcopy(default_state()["hardware"])
        normalized_hardware.update(deepcopy(raw_hardware))
        result["hardware"] = normalized_hardware
        result["hardware"].pop("dosing_fluids", None)
        # The retired standalone `profiles` field mixed targets with legacy
        # product ids. Only the independent grow_profiles catalogue survives.
        result.pop("profiles", None)
        active = active_cultivation(result)
        transitions = active.get("transitions", []) if active else []
        result["active_stage"] = (
            transitions[-1].get("stage") if transitions else None
        )
        # Preserve explicit automation arming while imports reset it below.
        result["engine_enabled"] = bool(value.get("engine_enabled", False))
        base_auto = deepcopy(default_state()["automation"])
        raw_auto = value.get("automation")
        if isinstance(raw_auto, dict):
            for key in ("lighting_enabled", "climate_enabled", "dosing_enabled", "emergency_stopped", "fault_locked"):
                if key in raw_auto:
                    base_auto[key] = bool(raw_auto[key])
            for key in ("emergency_stopped_at", "fault_reason", "last_evaluated_at"):
                if key in raw_auto:
                    base_auto[key] = str(raw_auto.get(key) or "")[:240]
            if isinstance(raw_auto.get("light_schedule"), dict):
                base_auto["light_schedule"].update(deepcopy(raw_auto["light_schedule"]))
            if isinstance(raw_auto.get("climate_rules"), list):
                base_auto["climate_rules"] = deepcopy(raw_auto["climate_rules"])
            if isinstance(raw_auto.get("dosing_config"), dict):
                base_auto["dosing_config"].update(deepcopy(raw_auto["dosing_config"]))
            if isinstance(raw_auto.get("dosing_runtime"), dict):
                base_auto["dosing_runtime"].update(deepcopy(raw_auto["dosing_runtime"]))
            if isinstance(raw_auto.get("rule_runtime"), dict):
                base_auto["rule_runtime"] = deepcopy(raw_auto["rule_runtime"])
            if isinstance(raw_auto.get("manual_overrides"), dict):
                base_auto["manual_overrides"] = deepcopy(raw_auto["manual_overrides"])
        result["automation"] = base_auto
        base_alarms = deepcopy(default_state()["alarms"])
        raw_alarms = value.get("alarms")
        if isinstance(raw_alarms, dict):
            for key in ("enabled",):
                if key in raw_alarms:
                    base_alarms[key] = bool(raw_alarms[key])
            if "hold_seconds" in raw_alarms:
                try:
                    base_alarms["hold_seconds"] = max(0, min(3600, int(raw_alarms["hold_seconds"])))
                except (TypeError, ValueError):
                    pass
            for key in ("active", "silenced_until", "custom_limits"):
                if isinstance(raw_alarms.get(key), dict):
                    base_alarms[key] = deepcopy(raw_alarms[key])
        result["alarms"] = base_alarms
        return result

    def save_state(self, value: dict[str, Any], *, media_assets: tuple = ()) -> dict[str, Any]:
        """Atomically save state while retaining every prior event and revision."""
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        incoming = self._normalize_state(value)
        with self._connect() as connection:
            self._create_schema(connection)
            connection.execute("BEGIN IMMEDIATE")
            try:
                # A notebook's photo and typed events become visible together.
                for item in media_assets:
                    connection.execute("INSERT INTO media_assets VALUES(?,?,?,?,?,?)",
                        (item["id"], item["cultivation_id"], item["plant_id"], item["circuit_id"],
                         item["created_at"], _json_text(item)))
                current = self._load_state_from_connection(connection)
                if current is not None:
                    merged, _ = merge_journal_recovery(
                        self._journal_part(incoming), self._journal_part(current)
                    )
                    incoming.update(merged)
                    active = active_cultivation(incoming)
                    transitions = active.get("transitions", []) if active else []
                    incoming["active_stage"] = (
                        transitions[-1].get("stage") if transitions else None
                    )

                for event in incoming.get("events", []):
                    event_id = str(event.get("id") or "")
                    if not event_id:
                        raise StorageError("Journal event id is required")
                    event_checksum = journal_checksum(event)
                    existing = connection.execute(
                        "SELECT checksum FROM journal_events WHERE event_id = ?",
                        (event_id,),
                    ).fetchone()
                    if existing is not None:
                        if existing["checksum"] != event_checksum:
                            raise JournalConflictError(
                                f"Journal event {event_id} cannot be changed"
                            )
                        continue
                    connection.execute(
                        """
                        INSERT INTO journal_events(
                            event_id, cultivation_id, created_at, checksum, payload
                        ) VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            event_id,
                            event.get("cultivation_id"),
                            str(event.get("created_at") or utc_now()),
                            event_checksum,
                            _json_text(event),
                        ),
                    )

                saved_at = utc_now()
                payload = _json_text(incoming)
                checksum = journal_checksum(incoming)
                cursor = connection.execute(
                    """
                    INSERT INTO state_revisions(created_at, checksum, payload)
                    VALUES (?, ?, ?)
                    """,
                    (saved_at, checksum, payload),
                )
                revision = int(cursor.lastrowid)
                connection.execute(
                    """
                    INSERT INTO current_state(
                        singleton, revision, updated_at, checksum, payload
                    ) VALUES (1, ?, ?, ?, ?)
                    ON CONFLICT(singleton) DO UPDATE SET
                        revision = excluded.revision,
                        updated_at = excluded.updated_at,
                        checksum = excluded.checksum,
                        payload = excluded.payload
                    """,
                    (revision, saved_at, checksum, payload),
                )
                connection.commit()
            except Exception:
                connection.rollback()
                raise
        return deepcopy(incoming)

    def import_home_assistant_export(
        self, export: dict[str, Any]
    ) -> dict[str, Any]:
        """Merge a checksummed HA export without replacing local history."""
        if not isinstance(export, dict):
            raise ImportChecksumError("Import must be a JSON object")
        supplied_checksum = str(export.get("checksum") or "")
        unsigned = deepcopy(export)
        unsigned.pop("checksum", None)
        if not supplied_checksum or journal_checksum(unsigned) != supplied_checksum:
            raise ImportChecksumError("Home Assistant export checksum mismatch")

        state = self.load_state()
        incoming_journal, _ = migrate_journal(export)
        merged, _ = merge_journal_recovery(
            self._journal_part(state), incoming_journal
        )
        state.update(merged)
        if "current_system_profile" in export:
            state["system_profile"] = normalize_system_profile(
                export.get("current_system_profile")
            )
        if "plant_catalog" in export:
            state["plant_catalog"] = normalize_plant_identity_catalog(
                export.get("plant_catalog")
            )
        if isinstance(export.get("grow_profiles"), dict):
            state["grow_profiles"] = normalize_grow_profile_catalog(
                export["grow_profiles"]
            )
        if isinstance(export.get("hardware"), dict):
            state["hardware"] = deepcopy(export["hardware"])
        if isinstance(export.get("nutrient_inventory"), dict):
            state["nutrient_inventory"] = normalize_nutrient_inventory(
                export["nutrient_inventory"]
            )
        elif isinstance(export.get("hardware"), dict):
            state["nutrient_inventory"] = normalize_nutrient_inventory(
                None, legacy_fluids=export["hardware"].get("dosing_fluids")
            )
        if isinstance(export.get("assistant_settings"), dict):
            state["assistant_settings"] = deepcopy(export["assistant_settings"])
        if "tracking" in export or "channel_bindings" in export:
            from .tracking import merge_tracking_import
            merge_tracking_import(state, export.get("tracking", {}), export.get("channel_bindings"))
        # Automatic control cannot be enabled by an import or migration.
        state["engine_enabled"] = False
        if isinstance(state.get("automation"), dict):
            state["automation"].update(lighting_enabled=False, climate_enabled=False, dosing_enabled=False)
        return self.save_state(state)

    def export_journal(self) -> dict[str, Any]:
        """Return a Home Assistant-compatible, checksummed journal export."""
        state = self.load_state()
        payload = {
            "export_version": 1,
            "schema_version": JOURNAL_SCHEMA_VERSION,
            "generated_at": utc_now(),
            "cultivations": deepcopy(state.get("cultivations", empty_cultivations())),
            "events": deepcopy(state.get("events", [])),
            "current_system_profile": deepcopy(state.get("system_profile", {})),
            "plant_catalog": deepcopy(state.get("plant_catalog", {})),
            "grow_profiles": deepcopy(state.get("grow_profiles", {})),
            "nutrient_inventory": deepcopy(state.get("nutrient_inventory", {})),
            "hardware": deepcopy(state.get("hardware", {})),
            "assistant_settings": deepcopy(state.get("assistant_settings", {})),
            "tracking": deepcopy(state.get("tracking", {})),
            "channel_bindings": deepcopy(state.get("channel_bindings", {})),
        }
        return {**payload, "checksum": journal_checksum(payload)}

    def health(self) -> dict[str, Any]:
        """Return storage integrity and durable record counts."""
        self.initialize()
        with self._connect() as connection:
            integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
            revision_count = connection.execute(
                "SELECT COUNT(*) FROM state_revisions"
            ).fetchone()[0]
            event_count = connection.execute(
                "SELECT COUNT(*) FROM journal_events"
            ).fetchone()[0]
            state = self._load_state_from_connection(connection)
        active = active_cultivation(state or {})
        return {
            "ok": integrity == "ok" and state is not None,
            "database": str(self.database_path),
            "sqlite_integrity": integrity,
            "journal_schema_version": JOURNAL_SCHEMA_VERSION,
            "database_schema_version": DATABASE_SCHEMA_VERSION,
            "revision_count": int(revision_count),
            "event_count": int(event_count),
            "active_cultivation_id": active.get("id") if active else None,
            "engine_enabled": bool((state or {}).get("engine_enabled", False)),
        }

    def backup(self, destination: str | Path) -> Path:
        """Create a consistent SQLite backup while the service is running."""
        self.initialize()
        target = Path(destination).expanduser().resolve()
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.with_suffix(f"{target.suffix}.partial")
        if temporary.exists():
            temporary.unlink()
        with self._connect() as source, sqlite3.connect(temporary) as backup:
            source.backup(backup)
        shutil.move(temporary, target)
        return target
