"""Plant instances retain their journal and historical reservoir membership."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone

import pytest

from custom_components.hydroponic_system.journal import (
    finish_cultivation, make_event, new_cultivation, start_cultivation,
)
from growasist.storage import GrowAsistStore
from growasist.tracking import TrackingService


def stamp(days_ago):
    return (datetime.now(timezone.utc) - timedelta(days=days_ago)).replace(
        hour=10, minute=0, second=0, microsecond=0
    ).isoformat()


@pytest.fixture
def tracking(tmp_path):
    store = GrowAsistStore(tmp_path / "tracking.db")
    state = store.load_state()
    record = new_cultivation(
        name="Cannabis partisi", start_date=stamp(12)[:10],
        identity={"plant_species": "Cannabis / Marijuana", "cultivar": "Northern Lights"},
        plan=[{"stage": "veg", "planned_days": 30}],
        initial_stage="veg", cultivation_id="grow_1", timestamp=stamp(12),
    )
    start_cultivation(state, record)
    store.save_state(state)
    service = TrackingService(store)
    service.save_settings({'timezone':'Europe/Istanbul','growing':{'working_volume_l':80}})
    return service


def register(tracking, **overrides):
    return tracking.upsert_plant({"plant_id": "plant_1", "cultivation_id": "grow_1",
        "label": "T-01", "circuit_id": "grow_environment", "slot": "Kova 1",
        "catalog_plant_id": "cannabis", "occurred_at": stamp(10), **overrides})


def test_instances_restart_without_changing_catalog_or_cultivation(tracking):
    before = tracking.store.load_state()
    plant = register(tracking)
    reopened = TrackingService(GrowAsistStore(tracking.store.database_path)).overview("grow_1")
    after = tracking.store.load_state()
    assert plant["id"] == "plant_1"
    assert plant["species"] == "Cannabis / Marijuana"
    assert reopened["plants"]["plant_1"]["catalog_plant_id"] == "cannabis"
    assert reopened["bindings"]["grow_environment"][0]["plant_id"] == "plant_1"
    assert after["plant_catalog"] == before["plant_catalog"]
    assert after["cultivations"] == before["cultivations"]


def test_movement_preserves_placement_and_observation_context(tracking):
    register(tracking)
    original = deepcopy(tracking.overview()["placements"][0])
    before_events = deepcopy(tracking.store.load_state()["events"])
    moved = tracking.move_plant({"plant_id": "plant_1", "circuit_id": "grow_environment",
                                 "slot": "Kova 3", "occurred_at": stamp(6)})
    old_note = tracking.record_observation({"plant_id": "plant_1", "note": "Eski kök gözlemi",
                                           "occurred_at": stamp(8)})
    new_note = tracking.record_observation({"plant_id": "plant_1", "note": "Yeni kök gözlemi",
                                           "occurred_at": stamp(4)})
    view = tracking.overview()
    assert moved["circuit_id"] == "grow_environment"
    assert view["placements"][0]["id"] == original["id"]
    assert view["placements"][0]["started_at"] == original["started_at"]
    assert view["placements"][0]["ended_at"] == stamp(6)
    assert old_note["data"]["circuit_id"] == "grow_environment"
    assert new_note["data"]["circuit_id"] == "grow_environment"
    assert view["bindings"]["grow_environment"][0]["slot"] == "Kova 3"
    assert tracking.store.load_state()["events"][:len(before_events)] == before_events


def test_archived_plant_and_party_accept_late_observation(tracking):
    register(tracking)
    tracking.archive_plant({"plant_id": "plant_1", "occurred_at": stamp(4)})
    state = tracking.store.load_state()
    finish_cultivation(state, local_date=stamp(3)[:10])
    tracking.store.save_state(state)
    archived = deepcopy(tracking.store.load_state()["cultivations"]["records"]["grow_1"])
    event = tracking.record_observation({"plant_id": "plant_1", "occurred_at": stamp(5),
        "note": "Hasat öncesi unutulan gözlem", "attachments": [{"media_id": "photo_1"}]})
    assert event["occurred_at"] == stamp(5)
    assert event["created_at"] > event["occurred_at"]
    assert event["data"]["circuit_id"] == "grow_environment"
    assert event["data"]["attachments"][0]["cultivation_id"] == "grow_1"
    assert tracking.overview()["plants"]["plant_1"]["status"] == "archived"
    assert tracking.overview()["bindings"]["grow_environment"] == []
    assert tracking.store.load_state()["cultivations"]["records"]["grow_1"] == archived


def test_date_only_observation_records_local_day_and_precision(tracking):
    register(tracking)
    local_day = stamp(8)[:10]
    event = tracking.record_observation({"plant_id": "plant_1", "local_date": local_day, "note": "Günlük not"})
    assert event["local_date"] == local_day
    assert event["data"]["time_precision"] == "day"
    assert datetime.fromisoformat(event["occurred_at"]).hour == 21
    assert event["created_at"] > event["occurred_at"]


def test_occupied_bucket_rejected_without_partial_save(tracking):
    register(tracking)
    before = tracking.store.load_state()
    with pytest.raises(ValueError, match="başka bir bitkiye"):
        register(tracking, plant_id="plant_2", label="T-02")
    assert tracking.store.load_state() == before


def test_backdated_placement_cannot_overlap_old_closed_bucket(tracking):
    register(tracking)
    tracking.move_plant({"plant_id": "plant_1", "circuit_id": "grow_environment", "slot": "Kova 2", "occurred_at": stamp(6)})
    with pytest.raises(ValueError, match="başka bir bitkiye"):
        register(tracking, plant_id="plant_2", label="T-02", occurred_at=stamp(8))
    second = register(tracking, plant_id="plant_2", label="T-02", occurred_at=stamp(4))
    assert second["circuit_id"] == "grow_environment"


def test_backdated_movement_after_detach_cannot_rewrite_history(tracking):
    register(tracking)
    tracking.move_plant({"plant_id": "plant_1", "circuit_id": "", "occurred_at": stamp(6)})
    with pytest.raises(ValueError, match="önceki yerleşim"):
        tracking.move_plant({"plant_id": "plant_1", "circuit_id": "grow_environment", "occurred_at": stamp(8)})


def test_location_updates_require_move_and_label_is_unique_within_party(tracking):
    register(tracking)
    with pytest.raises(ValueError, match="taşıma"):
        tracking.upsert_plant({"plant_id": "plant_1", "slot": "Kova 9"})
    with pytest.raises(ValueError, match="etiketi"):
        register(tracking, plant_id="plant_2", slot="Kova 2")


def test_area_cannot_be_archived_even_after_all_plants_finish(tracking):
    register(tracking)
    with pytest.raises(ValueError, match='arşivlenemez'):
        tracking.save_settings({'status':'archived'})
    tracking.archive_plant({'plant_id':'plant_1','occurred_at':stamp(4)})
    with pytest.raises(ValueError, match='arşivlenemez'):
        tracking.save_settings({'status':'archived'})


@pytest.mark.parametrize("volume", [-1, float("nan"), float("inf"), True, "wrong"])
def test_circuit_volume_is_validated(tracking, volume):
    with pytest.raises(ValueError, match="hacmi"):
        tracking.save_settings({"growing":{"working_volume_l":volume}})


def test_observation_references_must_agree(tracking):
    register(tracking)
    with pytest.raises(ValueError):
        tracking.record_observation({"plant_id": "plant_1", "circuit_id": "missing", "note": "Wrong", "occurred_at": stamp(8)})
    with pytest.raises(ValueError, match="kapsamıyla"):
        tracking.record_observation({"plant_id": "plant_1", "note": "Wrong", "occurred_at": stamp(8),
            "attachments": [{"media_id": "photo_1", "plant_id": "different"}]})
    with pytest.raises(ValueError, match="bulunamadı"):
        tracking.record_observation({"cultivation_id": "missing", "note": "Wrong"})


def test_invalid_dates_and_times_rejected(tracking):
    register(tracking)
    for values in ({"occurred_at": "2099-01-01T00:00:00+00:00"},
                   {"occurred_at": "2020-01-01T00:00:00"},
                   {"local_date": "not-a-date"},
                   {"occurred_at": stamp(8), "local_date": stamp(7)[:10]}):
        with pytest.raises(ValueError):
            tracking.record_observation({"plant_id": "plant_1", "note": "Wrong", **values})
    with pytest.raises(ValueError, match="başlangıcından önce"):
        tracking.record_observation({"plant_id": "plant_1", "note": "Wrong", "occurred_at": stamp(13)})


def test_settings_changes_keep_previous_growing_values_in_journal(tracking):
    tracking.save_settings({'growing':{'working_volume_l':100}})
    event=tracking.store.load_state()['events'][-1]
    assert event['data']['previous_growing']['working_volume_l']==80
    assert event['data']['growing']['working_volume_l']==100


def test_shared_media_event_accepts_attachment_scope():
    event = make_event(event_type="media_attachment", cultivation_id="grow_1",
        local_date=stamp(1)[:10], data={"media_id": "photo_1", "plant_id": "plant_1", "circuit_id": "grow_environment"})
    assert event["data"]["media_id"] == "photo_1"


def test_tracking_and_channel_bindings_export_import_roundtrip(tracking, tmp_path):
    register(tracking)
    state = tracking.store.load_state()
    state["channel_bindings"] = {"test-sensor/ph": {"device_id": "test-sensor", "channel_id": "ph",
                                                    "circuit_id": "grow_environment", "updated_at": stamp(8)}}
    tracking.store.save_state(state)
    export = tracking.store.export_journal()
    target = GrowAsistStore(tmp_path / "imported.db")
    imported = target.import_home_assistant_export(export)
    assert imported["tracking"] == export["tracking"]
    assert imported["channel_bindings"] == export["channel_bindings"]
    assert target.import_home_assistant_export(export)["tracking"] == imported["tracking"]


def test_stale_tracking_import_cannot_rewind_plant_location(tracking):
    register(tracking)
    export = tracking.store.export_journal()
    tracking.move_plant({"plant_id": "plant_1", "circuit_id": "grow_environment", "slot": "Kova 2", "occurred_at": stamp(6)})
    current = tracking.store.load_state()
    with pytest.raises(ValueError, match="çakışması"):
        tracking.store.import_home_assistant_export(export)
    assert tracking.store.load_state() == current


def test_tracking_import_rejects_dangling_reference_atomically(tracking, tmp_path):
    from custom_components.hydroponic_system.journal import journal_checksum
    register(tracking)
    export = tracking.store.export_journal()
    export["tracking"]["plants"]["plant_1"]["cultivation_id"] = "missing_grow"
    export.pop("checksum")
    export["checksum"] = journal_checksum(export)
    target = GrowAsistStore(tmp_path / "invalid_import.db")
    original = target.load_state()
    with pytest.raises(ValueError, match="bulunamadı"):
        target.import_home_assistant_export(export)
    assert target.load_state() == original


def test_automatic_plant_registration_and_finish_use_one_commit(tmp_path):
    from growasist.service import GrowAsistService
    store = GrowAsistStore(tmp_path / "batch.db")
    tracking = TrackingService(store)
    tracking.save_settings({"growing":{"working_volume_l":80},"timezone":"UTC"})
    service = GrowAsistService(store)
    payload = {"cultivation_id": "first", "name": "İlk parti", "plant_id": "cannabis",
               "growth_type": "photoperiod",
               "grow_profile_id": "photoperiod_18_12", "plant_count": 2,
               "register_plants": True, "circuit_id": "grow_environment", "plant_label_prefix": "T"}
    before = store.health()["revision_count"]
    service.start_cultivation(payload)
    assert store.health()["revision_count"] == before + 1
    plants = tracking.overview()["plants"]
    assert sorted(item["label"] for item in plants.values()) == ["T-01", "T-02"]
    assert sorted(item["slot"] for item in plants.values()) == ["", ""]
    before_finish = store.health()["revision_count"]
    service.finish_cultivation({})
    finished = tracking.overview()
    assert store.health()["revision_count"] == before_finish + 1
    assert all(item["status"] == "active" and not item["cultivation_id"] for item in finished["plants"].values())
    assert len([item for item in finished["placements"] if item["ended_at"]]) == 2
    assert len([item for item in finished["placements"] if not item["ended_at"] and not item["cultivation_id"]]) == 2
    service.start_cultivation({**payload, "cultivation_id": "second", "name": "İkinci parti"})
    assert len(tracking.overview()["plants"]) == 4
    assert len(tracking.overview()["bindings"]["grow_environment"]) == 4


@pytest.mark.parametrize("invalid", [{"plant_count": 0}, {"plant_count": 1.5}, {"register_plants": "true"}, {"circuit_id": "missing"}])
def test_invalid_auto_registration_never_starts_partial_party(tmp_path, invalid):
    from growasist.service import GrowAsistService
    store = GrowAsistStore(tmp_path / "failed_batch.db")
    service = GrowAsistService(store)
    before = store.load_state()
    with pytest.raises(ValueError):
        service.start_cultivation({"cultivation_id": "failed", "plant_id": "cannabis", "grow_profile_id": "photoperiod_18_12",
                                   "plant_count": 2, "register_plants": True, **invalid})
    assert store.load_state() == before


def test_auto_batch_does_not_invent_occupied_bucket_positions(tracking):
    from growasist.service import GrowAsistService
    register(tracking)
    state = tracking.store.load_state()
    finish_cultivation(state, local_date=stamp(2)[:10])
    tracking.store.save_state(state)
    GrowAsistService(tracking.store).start_cultivation({"cultivation_id": "next", "plant_id": "cannabis",
        "growth_type": "photoperiod",
        "grow_profile_id": "photoperiod_18_12", "plant_count": 2, "register_plants": True})
    view = tracking.overview()
    assert view["plants"]["plant_1"]["slot"] == "Kova 1"
    assert all(p["slot"] == "" for p in view["plants"].values() if p["id"] != "plant_1")
