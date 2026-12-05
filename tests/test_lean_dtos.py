"""Tests for storage state caching, revision pruning, SQL batch charts, and lean DTOs."""

from __future__ import annotations

import json
import sqlite3
import urllib.request

from growasist.dto import (
    build_automation_dto,
    build_cockpit_dto,
    build_grow_dto,
    build_iot_devices_dto,
    build_journal_entries_dto,
    build_local_devices_dto,
    build_nutrients_catalog_dto,
    build_plants_catalog_dto,
)
from growasist.server import build_handler
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore, MAX_STATE_REVISIONS
from http.server import ThreadingHTTPServer
from threading import Thread


def test_storage_revision_window_and_cache_invalidation(tmp_path) -> None:
    store = GrowAsistStore(tmp_path / "growasist.db")
    store.initialize()

    # Save more than MAX_STATE_REVISIONS times; table must stay bounded
    for idx in range(MAX_STATE_REVISIONS + 5):
        state = store.load_state()
        state["alarms"]["hold_seconds"] = 60 + idx
        store.save_state(state)

    with sqlite3.connect(store.database_path) as db:
        rev_count = db.execute("SELECT COUNT(*) FROM state_revisions").fetchone()[0]
        raw_payload = db.execute("SELECT payload FROM current_state WHERE singleton = 1").fetchone()[0]

    assert rev_count == MAX_STATE_REVISIONS
    stored_json = json.loads(raw_payload)
    # Read-only nutrient products should not be duplicated in SQLite payload
    assert "products" not in stored_json["nutrient_catalog"]

    # Hydrated peek_state() / load_state() still exposes full manufacturer catalog
    peeked = store.peek_state()
    assert len(peeked["nutrient_catalog"]["products"]) >= 367
    assert peeked["alarms"]["hold_seconds"] == 60 + MAX_STATE_REVISIONS + 4


def test_batch_charts_aggregates_multiple_channels_in_one_query(tmp_path) -> None:
    store = GrowAsistStore(tmp_path / "growasist.db")
    store.initialize()
    service = GrowAsistService(store)

    service.telemetry.record([
        {"device_id": "probe_ph", "channel_id": "ph", "value": 5.8, "quality": "valid", "kind": "sensor"},
        {"device_id": "probe_ph", "channel_id": "ph", "value": 6.0, "quality": "valid", "kind": "sensor"},
        {"device_id": "probe_ec", "channel_id": "ec", "value": 1.6, "quality": "valid", "kind": "sensor"},
    ])

    charts = service.telemetry.batch_charts(
        [("probe_ph", "ph"), ("probe_ec", "ec")],
        hours=24,
        points=48,
        ttl_seconds=0,
    )
    assert len(charts["probe_ph:ph"]) == 1
    assert charts["probe_ph:ph"][0]["value"] == 5.9
    assert len(charts["probe_ec:ec"]) == 1
    assert charts["probe_ec:ec"][0]["value"] == 1.6


def test_lean_dtos_exclude_internal_database_fields(tmp_path) -> None:
    store = GrowAsistStore(tmp_path / "growasist.db")
    service = GrowAsistService(store)
    state = store.load_state()
    state["device_registry"]["candidates"]["cand_1"] = {
        "id": "cand_1",
        "name": "Test Candidate",
        "host": "10.1.30.99",
        "vendor": "Shelly",
    }
    state["device_registry"]["devices"]["dev_1"] = {
        "id": "dev_1",
        "name": "Corner NW",
        "adapter": "shelly",
        "role": "environment_sensor",
        "corner": "nw",
        "connection_id": "conn_1",
        "connection_candidates": [{"stale": True}],
        "channels": [{"id": "air_temperature", "kind": "sensor"}],
    }
    store.save_state(state)

    cockpit = build_cockpit_dto(service)
    assert "plant_catalog" not in cockpit
    assert "nutrient_catalog" not in cockpit
    assert "device_registry" not in cockpit
    assert "counts" in cockpit

    iot = build_iot_devices_dto(service)
    assert len(iot["iotDevices"]) == 1
    assert "connection_candidates" not in iot["iotDevices"][0]
    assert len(iot["iotCandidates"]) == 1

    grow = build_grow_dto(service)
    assert "nutrient_catalog" not in grow
    assert "plant_catalog" not in grow

    journal = build_journal_entries_dto(store.peek_state(), category="all", limit=10)
    assert "journal" in journal

    auto = build_automation_dto(service)
    assert "pumps" in auto and "rules" in auto

    local = build_local_devices_dto(service)
    assert "i2cDevices" in local

    plants = build_plants_catalog_dto(store.peek_state())
    assert len(plants["genetics"]) > 0

    nutrients = build_nutrients_catalog_dto(store.peek_state())
    assert len(nutrients["nutrients"]) >= 367


def test_split_view_endpoints_over_http(tmp_path) -> None:
    store = GrowAsistStore(tmp_path / "growasist.db")
    store.initialize()
    handler = build_handler(store, api_token="test-token")
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    bg = Thread(target=server.serve_forever, daemon=True)
    bg.start()
    try:
        base = f"http://127.0.0.1:{server.server_port}"
        for route in (
            "/api/v1/views/cockpit",
            "/api/v1/views/grow",
            "/api/v1/journal/entries?limit=10",
            "/api/v1/views/automation",
            "/api/v1/views/local-devices",
            "/api/v1/views/iot-devices",
            "/api/v1/views/profiles",
            "/api/v1/catalogs/plants",
            "/api/v1/catalogs/nutrients",
            "/api/v1/telemetry/charts?hours=24&points=48",
        ):
            req = urllib.request.Request(
                f"{base}{route}",
                headers={"Authorization": "Bearer test-token"},
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                assert resp.status == 200
                body = json.loads(resp.read().decode("utf-8"))
                assert isinstance(body, dict)
    finally:
        server.shutdown()
        server.server_close()
