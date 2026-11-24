"""Individual plants and dated reservoir placements for standalone GrowAsist.

Call mutations while holding GrowAsistService._mutation_lock. The store commits
the tracking projection and its immutable journal event together; this module
does not own a second lock or interact with hardware.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime, time, timezone
import math
import re
from typing import Any, TYPE_CHECKING
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from custom_components.hydroponic_system.journal import append_event, make_event
from .areas import migrate_areas, sync_selected_area, validate_area, number, canonical_area, consolidate_area, consolidate_environment

if TYPE_CHECKING:
    from .storage import GrowAsistStore


TRACKING_SCHEMA_VERSION = 1
_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def empty_tracking() -> dict[str, Any]:
    """Return a fresh projection; existing cultivations need no destructive migration."""
    return {"schema_version": TRACKING_SCHEMA_VERSION, "circuits": {}, "plants": {}, "placements": [], "memberships": [], "selected_environment_id": "", "domain_version": 3, "areas": {}, "selected_area_id": ""}


def _identifier(value: Any, field: str, *, optional: bool = False) -> str:
    value = str(value or "")
    if not value and optional:
        return ""
    if not _ID.fullmatch(value):
        raise ValueError(f"{field}: 1–64 harf, rakam, alt çizgi veya tire kullanın")
    return value


def _text(value: Any, field: str, maximum: int = 120, *, required: bool = False) -> str:
    if value is not None and not isinstance(value, str):
        raise ValueError(f"{field} metin olmalı")
    result = (value or "").strip()
    if len(result) > maximum or (required and not result):
        raise ValueError(f"{field} {'1–' if required else 'en fazla '}{maximum} karakter olmalı")
    return result


def _payload(payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("Bir JSON nesnesi gerekli")
    values = payload.get("values", {})
    if not isinstance(values, dict):
        raise ValueError("values bir nesne olmalı")
    return {**payload, **values}


def _tracking(state: dict[str, Any]) -> dict[str, Any]:
    tracking = state.setdefault("tracking", empty_tracking())
    if not isinstance(tracking, dict) or tracking.get("schema_version", 1) != TRACKING_SCHEMA_VERSION:
        raise ValueError("Desteklenmeyen bitki takip şeması")
    for key, default in empty_tracking().items():
        tracking.setdefault(key, deepcopy(default))
    if not isinstance(tracking['areas'], dict):
        raise ValueError('Alan kayıtları geçersiz')
    if not isinstance(tracking["circuits"], dict) or not isinstance(tracking["plants"], dict) or not isinstance(tracking["placements"], list) or not isinstance(tracking["memberships"], list):
        raise ValueError("Bitki takip verisi geçersiz")
    # Keep legacy circuit identifiers so existing telemetry, photos and journal
    # references remain valid. They now describe reusable growing environments.
    for environment in tracking["circuits"].values():
        environment.setdefault("growing_method", "RDWC")
        environment.setdefault("growing_medium", "Water only")
    if not tracking.get("memberships_migrated"):
        for plant in tracking["plants"].values():
            if plant.get("cultivation_id"):
                cultivation = state.get("cultivations", {}).get("records", {}).get(plant["cultivation_id"], {})
                tracking["memberships"].append({"id": "legacy_" + plant["id"], "plant_id": plant["id"],
                    "cultivation_id": plant["cultivation_id"], "environment_id": plant.get("circuit_id", ""),
                    "started_at": plant["registered_at"], "ended_at": plant.get("archived_at") or
                    (cultivation.get("updated_at") if not cultivation.get("active", True) else None)})
                if not cultivation.get("active", True) and plant.get("status") != "archived":
                    plant["cultivation_id"] = ""
        tracking["memberships_migrated"] = True
    migrate_areas(state, tracking)
    return tracking


def plant_in_cultivation(tracking, plant, cultivation_id):
    return bool(cultivation_id and (plant.get("cultivation_id") == cultivation_id or any(
        m["plant_id"] == plant["id"] and m["cultivation_id"] == cultivation_id for m in tracking.get("memberships", []))))


def _zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, TypeError) as error:
        raise ValueError("Geçerli bir tesis saat dilimi gerekli") from error


def _when(payload: dict[str, Any], zone_name: str = "UTC") -> dict[str, str]:
    """Keep occurrence and recording times distinct, including date-only notes."""
    now = datetime.now(timezone.utc)
    zone = _zone(zone_name)
    local_date = payload.get("local_date")
    try:
        supplied_date = date.fromisoformat(str(local_date)) if local_date else None
        if payload.get("occurred_at"):
            occurred = datetime.fromisoformat(str(payload["occurred_at"]).replace("Z", "+00:00"))
            if occurred.tzinfo is None:
                raise ValueError("Gerçekleşme zamanı saat dilimi içermeli")
            precision = "timestamp"
        elif supplied_date:
            occurred = datetime.combine(supplied_date, time.min, tzinfo=zone)
            precision = "day"
        else:
            occurred = now
            precision = "timestamp"
    except (ValueError, TypeError) as error:
        raise ValueError(f"Geçerli tarih/zaman gerekli: {error}") from error
    actual_date = occurred.astimezone(zone).date()
    if supplied_date and supplied_date != actual_date:
        raise ValueError("Tarih ve gerçekleşme zamanı tesis saat diliminde uyuşmuyor")
    if occurred > now:
        raise ValueError("Gerçekleşme zamanı gelecekte olamaz")
    return {
        "occurred_at": occurred.astimezone(timezone.utc).isoformat(),
        "created_at": now.isoformat(),
        "local_date": actual_date.isoformat(),
        "time_precision": precision,
        "timezone": zone_name,
    }


def _cultivation(state: dict[str, Any], cultivation_id: str) -> dict[str, Any]:
    record = state.get("cultivations", {}).get("records", {}).get(cultivation_id)
    if not isinstance(record, dict):
        raise ValueError("Yetiştirme partisi bulunamadı")
    return record


def _circuit(tracking: dict[str, Any], circuit_id: str, *, active: bool = False) -> dict[str, Any]:
    record = tracking["circuits"].get(circuit_id)
    if not isinstance(record, dict):
        raise ValueError("Yetiştirme ortamı bulunamadı")
    if active and record.get("status") == "archived":
        raise ValueError("Arşivlenmiş ortama bitki yerleştirilemez")
    return record


def _plant(tracking: dict[str, Any], plant_id: str) -> dict[str, Any]:
    record = tracking["plants"].get(plant_id)
    if not isinstance(record, dict):
        raise ValueError("Bitki etiketi bulunamadı")
    return record


def _placement_at(tracking: dict[str, Any], plant_id: str, occurred_at: str) -> dict[str, Any] | None:
    return next((item for item in reversed(tracking["placements"])
                 if item["plant_id"] == plant_id and item["started_at"] <= occurred_at
                 and (not item.get("ended_at") or occurred_at < item["ended_at"])), None)


class TrackingService:
    """State-backed tracking operations serialized by the owning application."""

    def __init__(self, store: GrowAsistStore) -> None:
        self.store = store

    def _event(self, state, kind, cultivation_id, when, note, data, event_id=None):
        event = make_event(event_type=kind, cultivation_id=cultivation_id or None,
                           local_date=when["local_date"], note=note, data={**data,
                           "time_precision": when["time_precision"], "timezone": when["timezone"]},
                           source="tracking", created_by="standalone_ui", event_id=event_id,
                           created_at=when["created_at"])
        event["occurred_at"] = when["occurred_at"]
        append_event(state, event)
        return event

    def use_single_area(self):
        """Apply the non-destructive appliance migration atomically and once."""
        state = self.store.load_state()
        tracking = _tracking(state)
        if consolidate_area(state, tracking):
            self.store.save_state(state)
        return deepcopy(tracking['areas'][tracking['single_area_id']])

    def use_single_environment(self):
        """Initialize the appliance's single tent and reusable growing settings."""
        state = self.store.load_state()
        tracking = _tracking(state)
        area_changed = consolidate_area(state, tracking)
        environment_changed = consolidate_environment(state, tracking)
        if area_changed or environment_changed:
            self.store.save_state(state)
        return deepcopy(tracking['circuits'][tracking['single_environment_id']])

    def upsert_area(self, payload: dict[str, Any]) -> dict[str, Any]:
        values = _payload(payload)
        state = self.store.load_state()
        tracking = _tracking(state)
        area_id = _identifier(values.get("area_id") or values.get("id") or uuid4().hex, "Alan kimliği")
        if tracking.get('single_area_id') and area_id != tracking['single_area_id']:
            raise ValueError('Tek yetiştirme alanı kullanılıyor; mevcut alanı düzenleyin')
        if tracking.get('single_area_id') and values.get('status') == 'archived':
            raise ValueError('Tek yetiştirme alanı arşivlenemez')
        previous = deepcopy(tracking["areas"].get(area_id, {}))
        merged = {**previous, **values}
        when = _when({}, merged.get("timezone", "Europe/Istanbul"))
        dimensions = merged.get("dimensions", {})
        if not isinstance(dimensions, dict):
            raise ValueError("Alan ölçüleri bir nesne olmalı")
        record = {"id": area_id, "name": _text(merged.get("name"), "Alan adı", required=True),
            "kind": merged.get("kind", "tent"), "location": _text(merged.get("location"), "Konum"),
            "dimensions": {k: number(dimensions.get(k), label, 10000) for k,label in
                (("width_cm","Genişlik"),("depth_cm","Derinlik"),("height_cm","Yükseklik"))},
            "timezone": when["timezone"], "lights": [], "status": merged.get("status", "active"),
            "selected_environment_id": previous.get("selected_environment_id", ""),
            "created_at": previous.get("created_at", when["created_at"]), "updated_at": when["created_at"]}
        if not isinstance(record["status"], str) or record["status"] not in {"active", "archived"}:
            raise ValueError("Alan durumu geçersiz")
        if any(a["id"] != area_id and a["name"].casefold() == record["name"].casefold() for a in tracking["areas"].values()):
            raise ValueError("Bu alan adı zaten kullanılıyor")
        if record["status"] == "archived":
            if any(g.get("active") and g.get("area_id") == area_id for g in state.get("cultivations", {}).get("records", {}).values()):
                raise ValueError("Alanı arşivlemeden önce döngüsünü tamamlayın")
            if any(e.get("area_id") == area_id and e.get("status") != "archived" for e in tracking["circuits"].values()):
                raise ValueError("Alanı arşivlemeden önce ortamlarını taşıyın veya arşivleyin")
        lights = merged.get("lights", [])
        if not isinstance(lights, list) or len(lights) > 100:
            raise ValueError("Işıklar liste olmalı; en fazla 100 grup eklenebilir")
        for light in lights:
            if not isinstance(light, dict):
                raise ValueError("Işık kaydı geçersiz")
            record["lights"].append({**deepcopy(light), "id": _identifier(light.get("id") or uuid4().hex, "Işık kimliği"),
                **{k: _text(light.get(k), k, 128) for k in ("device_id","brand","model")},
                "fixture_count": number(light.get("fixture_count", 1), "Armatür sayısı", 1000, integer=True) or 1,
                "power_w_each": number(light.get("power_w_each"), "Armatür gücü", 100000),
                "height_cm": number(light.get("height_cm"), "Işık uzaklığı", 10000)})
        validate_area(record, tracking, state)
        tracking["areas"][area_id] = record
        for environment in tracking["circuits"].values():
            if environment.get("area_id") == area_id:
                environment["area"] = record["name"]
        self._event(state, "area_updated", None, when, record["name"],
            {"area_id": area_id, "previous": previous, "current": deepcopy(record)})
        if values.get("environment") is not None:
            if previous or not isinstance(values["environment"], dict):
                raise ValueError("İlk ortam yalnızca yeni alanla birlikte eklenebilir")
            if any(values["environment"].get(k) for k in ("id", "environment_id", "circuit_id")):
                raise ValueError("Yeni alanla birlikte yeni bir ortam oluşturun; mevcut ortamı Düzenle ile taşıyın")
            environment = {**values["environment"], "area_id": area_id,
                "name": values["environment"].get("name") or record["name"] + " ortamı", "timezone": record["timezone"]}
            self.upsert_circuit(environment, _state=state)
        if record["status"] == "active" and (values.get("select_after_save") is True or not tracking.get("selected_area_id")):
            tracking["selected_area_id"] = area_id
        elif record["status"] == "archived" and tracking.get("selected_area_id") == area_id:
            tracking["selected_area_id"] = ""
        sync_selected_area(state, tracking)
        self.store.save_state(state)
        return deepcopy(tracking["areas"][area_id])

    def select_area(self, payload: dict[str, Any]) -> dict[str, Any]:
        state = self.store.load_state()
        tracking = _tracking(state)
        area_id = _identifier(payload.get("area_id"), "Alan kimliği")
        area_id = canonical_area(tracking, area_id)
        area = tracking["areas"].get(area_id)
        if not area or area.get("status") == "archived":
            raise ValueError("Aktif bir yetiştirme alanı seçin")
        tracking["selected_area_id"] = area_id
        sync_selected_area(state, tracking)
        self.store.save_state(state)
        return deepcopy(area)

    def upsert_circuit(self, payload: dict[str, Any], *, _state=None) -> dict[str, Any]:
        values = _payload(payload)
        state = _state if _state is not None else self.store.load_state()
        tracking = _tracking(state)
        circuit_id = _identifier(values.get("environment_id") or values.get("circuit_id") or values.get("id") or uuid4().hex, "Devre kimliği")
        single = tracking.get('single_environment_id')
        if single and (circuit_id != single or values.get('status') == 'archived'):
            raise ValueError('Tek yetiştirme ortamı kullanılıyor; mevcut yetiştirme ayarlarını düzenleyin')
        previous = deepcopy(tracking["circuits"].get(circuit_id, {}))
        merged = {**previous, **values}
        area_id = _identifier(merged.get("area_id"), "Alan kimliği", optional=True)
        area_id = canonical_area(tracking, area_id) or tracking.get('single_area_id', '')
        area = tracking["areas"].get(area_id, {})
        if area_id and (not area or area.get("status") == "archived"):
            raise ValueError("Aktif bir yetiştirme alanı seçin")
        if previous and area_id != previous.get("area_id", "") and (
                any(g.get("active") and g.get("environment_id") == circuit_id for g in state.get("cultivations", {}).get("records", {}).values())
                or any(p.get("circuit_id") == circuit_id and not p.get("ended_at") for p in tracking["placements"])):
            raise ValueError("Kullanımdaki ortamı başka alana taşımadan önce döngüyü ve yerleşimleri tamamlayın")
        zone_name = _text(merged.get("timezone", area.get("timezone", "UTC")), "Saat dilimi", required=True)
        when = _when(values, zone_name)
        try:
            volume = float(merged.get("working_volume_l") or 0)
        except (ValueError, TypeError) as error:
            raise ValueError("Çalışma hacmi litre olarak gerekli") from error
        if isinstance(merged.get("working_volume_l"), bool) or not math.isfinite(volume) or not 0 <= volume <= 100000:
            raise ValueError("Çalışma hacmi 0–100000 L arasında olmalı; bilinmiyorsa boş bırakın")
        status = merged.get("status", "active")
        if not isinstance(status, str) or status not in {"active", "archived"}:
            raise ValueError("Geçersiz devre durumu")
        if status == "archived" and any(c.get("active") and c.get("environment_id") == circuit_id for c in state.get("cultivations", {}).get("records", {}).values()):
            raise ValueError("Ortamı arşivlemeden önce aktif döngüyü tamamlayın")
        if status == "archived" and any(item["circuit_id"] == circuit_id and not item.get("ended_at") for item in tracking["placements"]):
            raise ValueError("Devreyi arşivlemeden önce bitkileri taşıyın veya arşivleyin")
        record = {"id": circuit_id, "name": _text(merged.get("name"), "Devre adı", required=True),
                  "area_id": area_id, "area": area.get("name") or _text(merged.get("area"), "Alan"), "working_volume_l": round(volume, 3),
                  "timezone": zone_name, "status": status,
                  "growing_method": _text(merged.get("growing_method", "RDWC"), "Yöntem", 64, required=True),
                  "growing_medium": _text(merged.get("growing_medium", "Water only"), "Medya", 96),
                  "created_at": previous.get("created_at", when["created_at"]), "updated_at": when["created_at"]}
        event = self._event(state, "circuit_updated", None, when, f"Devre: {record['name']}",
                            {"circuit_id": circuit_id, "previous": previous, "current": record}, values.get("event_id"))
        record["last_event_id"] = event["id"]
        tracking["circuits"][circuit_id] = record
        if status == "archived" and tracking.get("selected_environment_id") == circuit_id:
            tracking["selected_environment_id"] = ""
        elif status == "active" and not tracking.get("selected_environment_id"):
            tracking["selected_environment_id"] = circuit_id
        if area_id and status == "active" and not area.get("selected_environment_id"):
            area["selected_environment_id"] = circuit_id
        for a in tracking["areas"].values():
            if a.get("selected_environment_id") == circuit_id and (a["id"] != area_id or status == "archived"):
                a["selected_environment_id"] = next((e["id"] for e in tracking["circuits"].values() if e.get("area_id") == a["id"] and e.get("status") != "archived" and e["id"] != circuit_id), "")
        sync_selected_area(state, tracking)
        if _state is None:
            self.store.save_state(state)
        return deepcopy(record)

    def select_environment(self, payload: dict[str, Any]) -> dict[str, Any]:
        state = self.store.load_state()
        tracking = _tracking(state)
        environment_id = _identifier(payload.get("environment_id"), "Ortam kimliği")
        record = _circuit(tracking, environment_id, active=True)
        tracking["selected_environment_id"] = environment_id
        area_id = record.get("area_id")
        if area_id:
            area = tracking["areas"].get(area_id)
            if not area or area.get("status") == "archived":
                raise ValueError("Ortamın alanı aktif değil")
            area["selected_environment_id"] = environment_id
            tracking["selected_area_id"] = area_id
            sync_selected_area(state, tracking)
        self.store.save_state(state)
        return deepcopy(record)

    def _place(self, tracking, plant, circuit_id, slot, when, event_id):
        if when["occurred_at"] < plant.get("location_changed_at", plant["registered_at"]):
            raise ValueError("Konum değişikliği önceki yerleşim işleminden önce olamaz")
        for item in tracking["placements"]:
            if item["plant_id"] == plant["id"] and not item.get("ended_at"):
                if when["occurred_at"] < item["started_at"]:
                    raise ValueError("Taşınma son yerleşimden önce olamaz")
                item["ended_at"] = when["occurred_at"]
                item["ended_by_event_id"] = event_id
        # Check all historical intervals, not only currently occupied slots.
        if circuit_id:
            for item in tracking["placements"]:
                if slot and item["circuit_id"] == circuit_id and item["slot"] == slot and item["plant_id"] != plant["id"] and (not item.get("ended_at") or item["ended_at"] > when["occurred_at"]):
                    raise ValueError("Bu kova/konum belirtilen tarihte başka bir bitkiye ayrılmış")
            tracking["placements"].append({"id": uuid4().hex, "plant_id": plant["id"],
                "cultivation_id": plant["cultivation_id"], "circuit_id": circuit_id, "slot": slot,
                "started_at": when["occurred_at"], "ended_at": None, "event_id": event_id})
        plant.update(circuit_id=circuit_id, slot=slot, updated_at=when["created_at"],
                     location_changed_at=when["occurred_at"])

    def upsert_plant(self, payload: dict[str, Any], *, _state: dict[str, Any] | None = None) -> dict[str, Any]:
        values = _payload(payload)
        state = _state if _state is not None else self.store.load_state()
        tracking = _tracking(state)
        plant_id = _identifier(values.get("plant_id") or values.get("id") or uuid4().hex, "Bitki kimliği")
        previous = deepcopy(tracking["plants"].get(plant_id, {}))
        merged = {**previous, **values}
        cultivation_id = _identifier(merged.get("cultivation_id"), "Parti kimliği", optional=True)
        cultivation = _cultivation(state, cultivation_id) if cultivation_id else {}
        if not previous and cultivation and not cultivation.get("active"):
            raise ValueError("Yeni bitki tamamlanmış döngüye eklenemez")
        if previous and previous["cultivation_id"] != cultivation_id:
            raise ValueError("Bitkinin parti kimliği değiştirilemez")
        if previous.get("status") == "archived":
            raise ValueError("Arşivlenmiş bitki değiştirilemez; gözlem ekleyebilirsiniz")
        circuit_id = _identifier(merged.get("circuit_id") or (tracking.get("single_environment_id") if not previous else ""), "Devre kimliği", optional=True)
        circuit = _circuit(tracking, circuit_id, active=True) if circuit_id else {}
        if circuit and cultivation.get("active") and cultivation.get("area_id") and circuit.get("area_id") != cultivation["area_id"]:
            raise ValueError("Bitkinin ortamı aktif döngüsünün alanında olmalı")
        slot = _text(merged.get("slot"), "Kova/konum", 64)
        if slot and not circuit_id:
            raise ValueError("Kova/konum için devre seçin")
        if previous and (circuit_id != previous.get("circuit_id", "") or slot != previous.get("slot", "")):
            raise ValueError("Konumu değiştirmek için bitki taşıma işlemini kullanın")
        when = _when(values, circuit.get("timezone", previous.get("timezone", "UTC")))
        if cultivation and when["local_date"] < cultivation["start_date"]:
            raise ValueError("Bitki kaydı parti başlangıcından önce olamaz")
        status = merged.get("status", "active")
        if not isinstance(status, str) or status not in {"active", "archived"}:
            raise ValueError("Geçersiz bitki durumu")
        if not previous and status != "active":
            raise ValueError("Yeni bitki aktif olarak kaydedilmeli")
        if previous and status == "archived" and when["occurred_at"] < previous.get("location_changed_at", previous["registered_at"]):
            raise ValueError("Arşivleme önceki yerleşim işleminden önce olamaz")
        label = _text(merged.get("label"), "Bitki etiketi", 64, required=True)
        if any(item["id"] != plant_id and item["label"].casefold() == label.casefold() for item in tracking["plants"].values()):
            raise ValueError("Bu bitki etiketi zaten kullanılıyor")
        catalog_plant_id = _identifier(merged.get("catalog_plant_id"), "Katalog kimliği", optional=True)
        if catalog_plant_id and catalog_plant_id not in state.get("plant_catalog", {}).get("records", {}):
            raise ValueError("Katalog bitkisi bulunamadı")
        record = {"id": plant_id, "cultivation_id": cultivation_id, "label": label,
            "catalog_plant_id": catalog_plant_id,
            "species": _text(merged.get("species", cultivation.get("identity", {}).get("plant_species", "")), "Tür"),
            "cultivar": _text(merged.get("cultivar", cultivation.get("identity", {}).get("cultivar", "")), "Çeşit"),
            "status": status, "circuit_id": "" if status == "archived" else circuit_id,
            "slot": "" if status == "archived" else slot, "timezone": when["timezone"],
            "registered_at": previous.get("registered_at", when["occurred_at"]),
            "location_changed_at": when["occurred_at"] if status == "archived" else previous.get("location_changed_at", when["occurred_at"]),
            "created_at": previous.get("created_at", when["created_at"]), "updated_at": when["created_at"],
            "archived_at": when["occurred_at"] if status == "archived" else None}
        kind = "plant_archived" if status == "archived" else "plant_updated" if previous else "plant_registered"
        event = self._event(state, kind, cultivation_id, when, _text(values.get("note"), "Not", 4000) or label,
                            {"plant_id": plant_id, "circuit_id": circuit_id, "previous": previous, "current": record}, values.get("event_id"))
        tracking["plants"][plant_id] = record
        if not previous and cultivation_id:
            tracking["memberships"].append({"id": uuid4().hex, "plant_id": plant_id, "cultivation_id": cultivation_id,
                "environment_id": circuit_id, "started_at": when["occurred_at"], "ended_at": None})
        if status == "archived":
            for membership in tracking["memberships"]:
                if membership["plant_id"] == plant_id and not membership.get("ended_at"):
                    membership["ended_at"] = when["occurred_at"]
        if not previous or status == "archived":
            self._place(tracking, record, "" if status == "archived" else circuit_id,
                        "" if status == "archived" else slot, when, event["id"])
        if _state is None:
            self.store.save_state(state)
        return deepcopy(record)

    def archive_plant(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self.upsert_plant({**_payload(payload), "values": {}, "status": "archived"})

    def register_cultivation_plants(self, state: dict[str, Any], cultivation: dict[str, Any], payload: dict[str, Any]) -> None:
        """Validate a whole plant batch in memory; the caller commits it once."""
        selected_ids = payload.get("tracked_plant_ids", [])
        if not isinstance(selected_ids, list) or len(selected_ids) > 10000 or any(not isinstance(i, str) for i in selected_ids):
            raise ValueError("Seçilen bitkiler liste olmalı")
        if len(set(selected_ids)) != len(selected_ids):
            raise ValueError("Bir bitki iki kez seçilemez")
        tracking = _tracking(state)
        environment_id = cultivation.get("environment_id") or payload.get("circuit_id") or ""
        if environment_id:
            _circuit(tracking, environment_id, active=True)
        now = datetime.now(timezone.utc).isoformat()
        for plant_id in selected_ids:
            plant = _plant(tracking, _identifier(plant_id, "Bitki kimliği"))
            if plant.get("status") != "active" or plant.get("cultivation_id"):
                raise ValueError("Seçilen bitki arşivlenmiş veya başka bir döngüde")
            source = tracking["circuits"].get(plant.get("circuit_id"), {})
            if source.get("area_id") and source["area_id"] != cultivation.get("area_id"):
                raise ValueError("Başka alandaki bitkiyi önce Taşı işlemiyle bu alana alın")
            plant["cultivation_id"] = cultivation["id"]
            when = _when({"occurred_at": now}, plant.get("timezone", "Europe/Istanbul"))
            membership = {"id": uuid4().hex, "plant_id": plant_id, "cultivation_id": cultivation["id"],
                "environment_id": environment_id, "started_at": now, "ended_at": None}
            tracking["memberships"].append(membership)
            event = self._event(state, "plant_cycle_started", cultivation["id"], when, plant["label"],
                {"plant_id": plant_id, "environment_id": environment_id, "membership_id": membership["id"]})
            slot = plant.get("slot", "") if plant.get("circuit_id") == environment_id else ""
            self._place(tracking, plant, environment_id, slot, when, event["id"])
        enabled = payload.get("register_plants", False)
        if not isinstance(enabled, bool):
            raise ValueError("Bitki kaydı seçimi doğru/yanlış olmalı")
        if not enabled:
            return
        raw_count = payload.get("plant_count", 1)
        try:
            count = int(raw_count)
            valid_count = not isinstance(raw_count, bool) and float(raw_count) == count and 1 <= count <= 10000
        except (ValueError, TypeError, OverflowError):
            valid_count = False
        if not valid_count:
            raise ValueError("Bitki sayısı 1–10000 arasında tam sayı olmalı")
        circuit_id = _identifier(environment_id, "Ortam kimliği", optional=True)
        candidate = deepcopy(state)
        tracking = _tracking(candidate)
        zone_name = "UTC"
        if circuit_id:
            zone_name = _circuit(tracking, circuit_id, active=True).get("timezone", "UTC")
        prefix = _text(payload.get("plant_label_prefix") or cultivation["name"][:48] or "Bitki", "Etiket öneki", 48, required=True)
        identity = cultivation.get("identity", {})
        width = max(2, len(str(count)))
        if payload.get("plant_registered_at"):
            registration = {"occurred_at": payload["plant_registered_at"]}
        elif cultivation["start_date"] == datetime.now(_zone(zone_name)).date().isoformat():
            registration = {"occurred_at": datetime.now(timezone.utc).isoformat()}
        else:
            registration = {"local_date": cultivation["start_date"]}
        used_labels = {p["label"].casefold() for p in tracking["plants"].values()}
        serial = 0
        for index in range(1, count + 1):
            while True:
                serial += 1
                label = f"{prefix}-{serial:0{width}d}"
                if label.casefold() not in used_labels:
                    used_labels.add(label.casefold())
                    break
            self.upsert_plant({
                "cultivation_id": cultivation["id"], "label": label,
                "catalog_plant_id": identity.get("plant_id", ""),
                "species": identity.get("plant_species", ""), "cultivar": identity.get("cultivar", ""),
                "circuit_id": circuit_id, "slot": "",
                **registration,
            }, _state=candidate)
        state.clear()
        state.update(candidate)

    def finish_cultivation_plants(self, state: dict[str, Any], cultivation_id: str, *, occurred_at: str | None = None, preserve_locations=False) -> None:
        """Finish memberships; independent plant identities stay active."""
        tracking = _tracking(state)
        when = _when({"occurred_at": occurred_at} if occurred_at else {}, "Europe/Istanbul")
        for membership in tracking["memberships"]:
            if membership["cultivation_id"] == cultivation_id and not membership.get("ended_at"):
                if when["occurred_at"] < membership["started_at"]:
                    raise ValueError("Döngü bitişi bitkinin döngüye katılmasından önce olamaz")
                membership["ended_at"] = when["occurred_at"]
        for plant in tracking["plants"].values():
            if plant.get("cultivation_id") == cultivation_id:
                event = self._event(state, "plant_cycle_finished", cultivation_id, when, plant["label"],
                    {"plant_id": plant["id"], "circuit_id": plant.get("circuit_id", "")})
                circuit_id, slot = plant.get("circuit_id", ""), plant.get("slot", "")
                plant["cultivation_id"] = ""
                self._place(tracking, plant, circuit_id if preserve_locations else "", slot if preserve_locations else "", when, event["id"])

    def move_plant(self, payload: dict[str, Any]) -> dict[str, Any]:
        values = _payload(payload)
        state = self.store.load_state()
        tracking = _tracking(state)
        plant = _plant(tracking, _identifier(values.get("plant_id"), "Bitki kimliği"))
        if plant["status"] != "active":
            raise ValueError("Arşivlenmiş bitki taşınamaz")
        circuit_id = _identifier(values.get("circuit_id") or tracking.get("single_environment_id"), "Devre kimliği", optional=True)
        circuit = _circuit(tracking, circuit_id, active=True) if circuit_id else tracking["circuits"].get(plant.get("circuit_id"), {})
        cultivation = state.get("cultivations", {}).get("records", {}).get(plant.get("cultivation_id"), {})
        target_id = _identifier(values.get("target_cultivation_id", plant.get("cultivation_id")), "Hedef döngü", optional=True)
        target = _cultivation(state, target_id) if target_id else {}
        if circuit_id and cultivation.get("active") and cultivation.get("area_id") and circuit.get("area_id") != cultivation["area_id"] and "target_cultivation_id" not in values:
            raise ValueError("Aktif döngüdeki bitkiyi başka bir alana taşımadan önce döngüsünü tamamlayın")
        if target and (not target.get("active") or ("target_cultivation_id" in values and not circuit_id) or (circuit_id and target.get("area_id") and target["area_id"] != circuit.get("area_id"))):
            raise ValueError("Hedef döngü aktif ve yeni ortamla aynı alanda olmalı")
        slot = _text(values.get("slot"), "Kova/konum", 64)
        if slot and not circuit_id:
            raise ValueError("Kova/konum için devre seçin")
        when = _when(values, circuit.get("timezone", plant.get("timezone", "UTC")))
        if when["occurred_at"] < plant["registered_at"]:
            raise ValueError("Taşınma bitki kaydından önce olamaz")
        if target and when["local_date"] < target["start_date"]:
            raise ValueError("Taşıma hedef döngünün başlangıcından önce olamaz")
        source_id = plant.get("cultivation_id", "")
        previous = {"circuit_id": plant.get("circuit_id", ""), "slot": plant.get("slot", ""), "cultivation_id": source_id}
        if target_id != source_id:
            for membership in tracking["memberships"]:
                if membership["plant_id"] == plant["id"] and not membership.get("ended_at"):
                    if when["occurred_at"] < membership["started_at"]:
                        raise ValueError("Taşıma önceki döngüye katılıştan önce olamaz")
                    membership["ended_at"] = when["occurred_at"]
            plant["cultivation_id"] = target_id
            if target_id:
                tracking["memberships"].append({"id": uuid4().hex, "plant_id": plant["id"], "cultivation_id": target_id,
                    "environment_id": circuit_id, "started_at": when["occurred_at"], "ended_at": None})
        event = self._event(state, "plant_moved", plant["cultivation_id"], when,
                            _text(values.get("note"), "Not", 4000) or f"{plant['label']} taşındı",
                            {"plant_id": plant["id"], "circuit_id": circuit_id, "area_id": circuit.get("area_id", ""),
                             "source_cultivation_id": source_id, "target_cultivation_id": target_id,
                             "source_area_id": tracking["circuits"].get(previous["circuit_id"], {}).get("area_id", ""), "previous": previous,
                             "current": {"circuit_id": circuit_id, "slot": slot}}, values.get("event_id"))
        self._place(tracking, plant, circuit_id, slot, when, event["id"])
        plant["timezone"] = when["timezone"]
        self.store.save_state(state)
        return deepcopy(plant)

    def record_observation(self, payload: dict[str, Any]) -> dict[str, Any]:
        values = _payload(payload)
        state = self.store.load_state()
        tracking = _tracking(state)
        plant_id = _identifier(values.get("plant_id"), "Bitki kimliği", optional=True)
        plant = _plant(tracking, plant_id) if plant_id else None
        cultivation_id = _identifier(values.get("cultivation_id", (plant or {}).get("cultivation_id")), "Parti kimliği", optional=True)
        cultivation = _cultivation(state, cultivation_id) if cultivation_id else {}
        if plant and cultivation_id and not plant_in_cultivation(tracking, plant, cultivation_id):
            raise ValueError("Bitki bu partiye ait değil")
        circuit_id = _identifier(values.get("circuit_id") or tracking.get("single_environment_id"), "Devre kimliği", optional=True)
        circuit = _circuit(tracking, circuit_id) if circuit_id else tracking["circuits"].get((plant or {}).get("circuit_id"), {})
        when = _when(values, circuit.get("timezone", values.get("timezone", (plant or {}).get("timezone", "UTC"))))
        if cultivation and when["local_date"] < cultivation["start_date"]:
            raise ValueError("Gözlem parti başlangıcından önce olamaz")
        placement = _placement_at(tracking, plant_id, when["occurred_at"]) if plant else None
        if plant and circuit_id and (not placement or placement["circuit_id"] != circuit_id):
            raise ValueError("Bitki bu tarihte seçilen devrede değildi")
        circuit_id = circuit_id or (placement or {}).get("circuit_id", "")
        attachments = values.get("attachments", [])
        if not isinstance(attachments, list) or len(attachments) > 20:
            raise ValueError("En fazla 20 fotoğraf bağlantısı eklenebilir")
        clean_attachments = []
        for attachment in attachments:
            if not isinstance(attachment, dict):
                raise ValueError("Fotoğraf bağlantısı bir nesne olmalı")
            for key, expected in (("plant_id", plant_id), ("cultivation_id", cultivation_id), ("circuit_id", circuit_id)):
                if attachment.get(key) and attachment[key] != expected:
                    raise ValueError("Fotoğraf bağlantısı gözlem kapsamıyla uyuşmuyor")
            clean_attachments.append({"media_id": _identifier(attachment.get("media_id"), "Fotoğraf kimliği"),
                                      "plant_id": plant_id or None, "cultivation_id": cultivation_id,
                                      "circuit_id": circuit_id or None})
        event = self._event(state, "plant_observation", cultivation_id, when,
                            _text(values.get("note"), "Gözlem notu", 4000, required=True),
                            {"plant_id": plant_id or None, "circuit_id": circuit_id or None,
                             "placement_id": (placement or {}).get("id"), "attachments": clean_attachments}, values.get("event_id"))
        self.store.save_state(state)
        return deepcopy(event)

    def overview(self, cultivation_id: str | None = None, *, _state=None) -> dict[str, Any]:
        state = _state if _state is not None else self.store.load_state()
        tracking = deepcopy(_tracking(state))
        if cultivation_id:
            _cultivation(state, _identifier(cultivation_id, "Parti kimliği"))
            tracking["plants"] = {key: value for key, value in tracking["plants"].items() if plant_in_cultivation(tracking, value, cultivation_id)}
            tracking["placements"] = [item for item in tracking["placements"] if item["cultivation_id"] == cultivation_id]
            tracking["memberships"] = [item for item in tracking["memberships"] if item["cultivation_id"] == cultivation_id]
        bindings = {circuit_id: [] for circuit_id in tracking["circuits"]}
        for item in tracking["placements"]:
            if not item.get("ended_at"):
                bindings.setdefault(item["circuit_id"], []).append({key: item[key] for key in ("plant_id", "cultivation_id", "slot", "started_at") } | {"placement_id": item["id"]})
        tracking["bindings"] = bindings
        tracking["environments"] = deepcopy(tracking["circuits"])
        return tracking


def merge_tracking_import(state: dict[str, Any], incoming: Any, incoming_bindings: Any = None) -> None:
    """Merge compatible identities; refuse conflicts rather than rewind locations.

    A full database restore remains the way to replace an installation. Journal
    import may add missing identities, but never silently changes an existing
    plant's placement or a channel's reservoir association.
    """
    if not isinstance(incoming, dict):
        raise ValueError("İçe aktarılan takip verisi bir nesne olmalı")
    current = deepcopy(_tracking(state))
    other = deepcopy(_tracking({**deepcopy(state), "tracking": deepcopy(incoming)}))
    for key in ('single_area_id', 'area_archive', 'area_aliases', 'single_environment_id', 'environment_aliases'):
        if key in other:
            if key in current and current[key] != other[key]:
                raise ValueError('İçe aktarma çakışması: tek alan geçmişi korunuyor')
            current.setdefault(key, deepcopy(other[key]))
    if current.get('single_area_id'):
        current['domain_version'] = 4
    for key in ("areas", "circuits", "plants"):
        for record_id, record in other[key].items():
            if record_id in current[key] and current[key][record_id] != record:
                raise ValueError(f"İçe aktarma çakışması: {key}/{record_id}; mevcut takip kaydı korunuyor")
            current[key].setdefault(record_id, deepcopy(record))
    placements = {item.get("id"): item for item in current["placements"] if isinstance(item, dict)}
    for placement in other["placements"]:
        if not isinstance(placement, dict):
            raise ValueError("İçe aktarılan yerleşim kaydı geçersiz")
        placement_id = _identifier(placement.get("id"), "Yerleşim kimliği")
        if placement_id in placements and placements[placement_id] != placement:
            raise ValueError(f"İçe aktarma çakışması: yerleşim/{placement_id}; mevcut konum korunuyor")
        if placement_id not in placements:
            current["placements"].append(deepcopy(placement))
            placements[placement_id] = placement
    memberships = {m["id"]: m for m in current["memberships"]}
    for membership in other["memberships"]:
        key = _identifier(membership.get("id"), "Döngü bağlantısı")
        if key in memberships and memberships[key] != membership:
            raise ValueError("Döngü bağlantısı içe aktarma çakışması")
        if key not in memberships:
            current["memberships"].append(deepcopy(membership))
    if not current.get("selected_environment_id"):
        current["selected_environment_id"] = other.get("selected_environment_id", "")
    if not current.get("selected_area_id"):
        current["selected_area_id"] = other.get("selected_area_id", "")
    _validate_tracking_import(current, state)
    bindings = deepcopy(state.get("channel_bindings", {}))
    if not isinstance(bindings, dict) or (incoming_bindings is not None and not isinstance(incoming_bindings, dict)):
        raise ValueError("Kanal eşleştirmeleri bir nesne olmalı")
    for key, record in (incoming_bindings or {}).items():
        if not isinstance(key, str) or not key or len(key) > 512 or not isinstance(record, dict):
            raise ValueError("Kanal eşleştirmesi geçersiz")
        device_id = _text(record.get("device_id"), "Cihaz kimliği", 256, required=True)
        channel_id = _text(record.get("channel_id"), "Kanal kimliği", 128)
        if key != device_id + ("/" + channel_id if channel_id else ""):
            raise ValueError("Kanal eşleştirmesi kimliği uyuşmuyor")
        if record.get("circuit_id") and record["circuit_id"] not in current["circuits"]:
            raise ValueError("Kanal eşleştirmesinin devresi bulunamadı")
        if key in bindings and bindings[key] != record:
            raise ValueError(f"İçe aktarma çakışması: kanal/{key}; mevcut eşleştirme korunuyor")
        bindings.setdefault(key, deepcopy(record))
    state["tracking"] = current
    state["channel_bindings"] = bindings
    sync_selected_area(state, current)


def _validate_tracking_import(tracking: dict[str, Any], state: dict[str, Any]) -> None:
    if tracking.get('single_area_id'):
        if set(tracking['areas']) != {tracking['single_area_id']}:
            raise ValueError('Tek yetiştirme alanına ikinci bir alan içe aktarılamaz')
        if tracking['areas'][tracking['single_area_id']].get('status') != 'active':
            raise ValueError('Tek yetiştirme alanı aktif olmalı')
    if tracking.get('single_environment_id'):
        single = tracking['single_environment_id']
        if set(tracking['circuits']) != {single} or tracking['circuits'][single].get('status') != 'active':
            raise ValueError('Tek yetiştirme ortamına ikinci bir ortam içe aktarılamaz')
    def timestamp(value):
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                raise ValueError()
            return parsed
        except (ValueError, TypeError):
            raise ValueError("Yerleşim zamanı geçersiz") from None

    for key, area in tracking["areas"].items():
        if not isinstance(area, dict) or area.get("id") != _identifier(key, "Alan kimliği"):
            raise ValueError("Alan kimliği uyuşmuyor")
        _text(area.get("name"), "Alan adı", required=True)
        _zone(area.get("timezone", "Europe/Istanbul"))
        validate_area(area, tracking, state, importing=True)
    for grow in state.get("cultivations", {}).get("records", {}).values():
        if grow.get("area_id") and grow["area_id"] not in tracking["areas"]:
            raise ValueError("Döngünün alanı bulunamadı")
        env = tracking["circuits"].get(grow.get("environment_id"), {})
        if grow.get("active") and grow.get("area_id") and env and env.get("area_id") != grow["area_id"]:
            raise ValueError("Aktif döngünün ortamı ve alanı uyuşmuyor")
    if tracking.get("selected_area_id") and tracking["selected_area_id"] not in tracking["areas"]:
        raise ValueError("Seçili alan bulunamadı")
    for key, circuit in tracking["circuits"].items():
        if circuit.get("area_id") and circuit["area_id"] not in tracking["areas"]:
            raise ValueError("Ortamın alanı bulunamadı")
        if not isinstance(circuit, dict) or circuit.get("id") != _identifier(key, "Devre kimliği"):
            raise ValueError("Devre kaydı kimliği uyuşmuyor")
        _text(circuit.get("name"), "Devre adı", required=True)
        _zone(circuit.get("timezone", "UTC"))
        volume = circuit.get("working_volume_l")
        if isinstance(volume, bool) or not isinstance(volume, (int, float)) or not math.isfinite(volume) or not 0 <= volume <= 100000:
            raise ValueError("Devre çalışma hacmi geçersiz")
        if circuit.get("status") not in ("active", "archived"):
            raise ValueError("Devre durumu geçersiz")
    membership_ids = set()
    for membership in tracking["memberships"]:
        if not isinstance(membership, dict):
            raise ValueError("Döngü bağlantısı geçersiz")
        membership_id = _identifier(membership.get("id"), "Döngü bağlantısı")
        if membership_id in membership_ids:
            raise ValueError("Yinelenen döngü bağlantısı")
        membership_ids.add(membership_id)
        _plant(tracking, membership.get("plant_id"))
        _cultivation(state, membership.get("cultivation_id"))
        if membership.get("environment_id"):
            _circuit(tracking, membership["environment_id"])
        start = timestamp(membership.get("started_at"))
        if membership.get("ended_at") and timestamp(membership["ended_at"]) < start:
            raise ValueError("Döngü bağlantısının tarihleri geçersiz")
    selected = tracking.get("selected_environment_id")
    if selected:
        _circuit(tracking, selected, active=True)
    labels = set()
    for key, plant in tracking["plants"].items():
        if not isinstance(plant, dict) or plant.get("id") != _identifier(key, "Bitki kimliği"):
            raise ValueError("Bitki kaydı kimliği uyuşmuyor")
        cultivation_id = _identifier(plant.get("cultivation_id"), "Parti kimliği", optional=True)
        if cultivation_id:
            _cultivation(state, cultivation_id)
        label = _text(plant.get("label"), "Bitki etiketi", 64, required=True)
        if (cultivation_id, label.casefold()) in labels:
            raise ValueError("İçe aktarma aynı partide yinelenen bitki etiketi oluşturur")
        labels.add((cultivation_id, label.casefold()))
        if plant.get("status") not in ("active", "archived"):
            raise ValueError("Bitki durumu geçersiz")
        timestamp(plant.get("registered_at"))
        _text(plant.get("slot"), "Kova/konum", 64)
        if plant.get("circuit_id"):
            _circuit(tracking, plant["circuit_id"], active=True)
    intervals = {}
    open_placements = {}
    seen_ids = set()
    for item in tracking["placements"]:
        if not isinstance(item, dict):
            raise ValueError("Yerleşim kaydı geçersiz")
        placement_id = _identifier(item.get("id"), "Yerleşim kimliği")
        if placement_id in seen_ids:
            raise ValueError("Yinelenen yerleşim kimliği")
        seen_ids.add(placement_id)
        plant = _plant(tracking, _identifier(item.get("plant_id"), "Bitki kimliği"))
        _circuit(tracking, _identifier(item.get("circuit_id"), "Devre kimliği"))
        if item.get("cultivation_id") and not plant_in_cultivation(tracking, plant, item["cultivation_id"]):
            raise ValueError("Yerleşim ve bitkinin parti bilgisi uyuşmuyor")
        _text(item.get("slot"), "Kova/konum", 64)
        start = timestamp(item.get("started_at"))
        end = timestamp(item["ended_at"]) if item.get("ended_at") else datetime.max.replace(tzinfo=timezone.utc)
        if end < start:
            raise ValueError("Yerleşim bitişi başlangıçtan önce olamaz")
        interval_keys = [("plant", plant["id"])]
        if item.get("slot"):
            interval_keys.append(("slot", item["circuit_id"], item["slot"]))
        for key in interval_keys:
            intervals.setdefault(key, []).append((start, end))
        if not item.get("ended_at"):
            if plant["id"] in open_placements:
                raise ValueError("Bitki aynı anda iki devreye yerleştirilemez")
            open_placements[plant["id"]] = item
    for values in intervals.values():
        last_end = None
        for start, end in sorted(values):
            if last_end is not None and start < last_end:
                raise ValueError("İçe aktarılan bitki/kova yerleşimleri çakışıyor")
            last_end = end
    for plant in tracking["plants"].values():
        current = open_placements.get(plant["id"])
        if current:
            if plant["status"] != "active" or plant.get("circuit_id") != current["circuit_id"] or plant.get("slot", "") != current.get("slot", ""):
                raise ValueError("Bitkinin güncel konumu yerleşim geçmişiyle uyuşmuyor")
        elif plant.get("circuit_id"):
            raise ValueError("Bitkinin güncel devresi için açık yerleşim bulunamadı")
