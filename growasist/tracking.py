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

if TYPE_CHECKING:
    from .storage import GrowAsistStore


TRACKING_SCHEMA_VERSION = 1
_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def empty_tracking() -> dict[str, Any]:
    """Return a fresh projection; existing cultivations need no destructive migration."""
    return {"schema_version": TRACKING_SCHEMA_VERSION, "circuits": {}, "plants": {}, "placements": []}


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
    if not isinstance(tracking["circuits"], dict) or not isinstance(tracking["plants"], dict) or not isinstance(tracking["placements"], list):
        raise ValueError("Bitki takip verisi geçersiz")
    return tracking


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
        raise ValueError("RDWC devresi bulunamadı")
    if active and record.get("status") == "archived":
        raise ValueError("Arşivlenmiş devreye bitki yerleştirilemez")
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

    def upsert_circuit(self, payload: dict[str, Any]) -> dict[str, Any]:
        values = _payload(payload)
        state = self.store.load_state()
        tracking = _tracking(state)
        circuit_id = _identifier(values.get("circuit_id") or values.get("id") or uuid4().hex, "Devre kimliği")
        previous = deepcopy(tracking["circuits"].get(circuit_id, {}))
        merged = {**previous, **values}
        zone_name = _text(merged.get("timezone", "UTC"), "Saat dilimi", required=True)
        when = _when(values, zone_name)
        try:
            volume = float(merged.get("working_volume_l"))
        except (ValueError, TypeError) as error:
            raise ValueError("Çalışma hacmi litre olarak gerekli") from error
        if isinstance(merged.get("working_volume_l"), bool) or not math.isfinite(volume) or not 0 < volume <= 100000:
            raise ValueError("Çalışma hacmi 0'dan büyük ve en fazla 100000 L olmalı")
        status = merged.get("status", "active")
        if not isinstance(status, str) or status not in {"active", "archived"}:
            raise ValueError("Geçersiz devre durumu")
        if status == "archived" and any(item["circuit_id"] == circuit_id and not item.get("ended_at") for item in tracking["placements"]):
            raise ValueError("Devreyi arşivlemeden önce bitkileri taşıyın veya arşivleyin")
        record = {"id": circuit_id, "name": _text(merged.get("name"), "Devre adı", required=True),
                  "area": _text(merged.get("area"), "Alan"), "working_volume_l": round(volume, 3),
                  "timezone": zone_name, "status": status,
                  "created_at": previous.get("created_at", when["created_at"]), "updated_at": when["created_at"]}
        event = self._event(state, "circuit_updated", None, when, f"Devre: {record['name']}",
                            {"circuit_id": circuit_id, "previous": previous, "current": record}, values.get("event_id"))
        record["last_event_id"] = event["id"]
        tracking["circuits"][circuit_id] = record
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
        cultivation_id = _identifier(merged.get("cultivation_id"), "Parti kimliği")
        cultivation = _cultivation(state, cultivation_id)
        if previous and previous["cultivation_id"] != cultivation_id:
            raise ValueError("Bitkinin parti kimliği değiştirilemez")
        if previous.get("status") == "archived":
            raise ValueError("Arşivlenmiş bitki değiştirilemez; gözlem ekleyebilirsiniz")
        circuit_id = _identifier(merged.get("circuit_id"), "Devre kimliği", optional=True)
        circuit = _circuit(tracking, circuit_id, active=True) if circuit_id else {}
        slot = _text(merged.get("slot"), "Kova/konum", 64)
        if slot and not circuit_id:
            raise ValueError("Kova/konum için devre seçin")
        if previous and (circuit_id != previous.get("circuit_id", "") or slot != previous.get("slot", "")):
            raise ValueError("Konumu değiştirmek için bitki taşıma işlemini kullanın")
        when = _when(values, circuit.get("timezone", previous.get("timezone", "UTC")))
        if when["local_date"] < cultivation["start_date"]:
            raise ValueError("Bitki kaydı parti başlangıcından önce olamaz")
        status = merged.get("status", "active")
        if not isinstance(status, str) or status not in {"active", "archived"}:
            raise ValueError("Geçersiz bitki durumu")
        if not previous and status != "active":
            raise ValueError("Yeni bitki aktif olarak kaydedilmeli")
        if previous and status == "archived" and when["occurred_at"] < previous.get("location_changed_at", previous["registered_at"]):
            raise ValueError("Arşivleme önceki yerleşim işleminden önce olamaz")
        label = _text(merged.get("label"), "Bitki etiketi", 64, required=True)
        if any(item["id"] != plant_id and item["cultivation_id"] == cultivation_id and item["label"].casefold() == label.casefold() for item in tracking["plants"].values()):
            raise ValueError("Bu parti içinde bitki etiketi zaten kullanılıyor")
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
        circuit_id = _identifier(payload.get("circuit_id"), "Devre kimliği", optional=True)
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
        for index in range(1, count + 1):
            self.upsert_plant({
                "cultivation_id": cultivation["id"], "label": f"{prefix}-{index:0{width}d}",
                "catalog_plant_id": identity.get("plant_id", ""),
                "species": identity.get("plant_species", ""), "cultivar": identity.get("cultivar", ""),
                "circuit_id": circuit_id, "slot": f"Kova {index}" if circuit_id else "",
                **registration,
            }, _state=candidate)
        state.clear()
        state.update(candidate)

    def archive_cultivation_plants(self, state: dict[str, Any], cultivation_id: str, *, occurred_at: str | None = None) -> None:
        """Close every open placement in the same transaction as party finish."""
        candidate = deepcopy(state)
        tracking = _tracking(candidate)
        timestamp = occurred_at or datetime.now(timezone.utc).isoformat()
        for plant in list(tracking["plants"].values()):
            if plant["cultivation_id"] == cultivation_id and plant["status"] != "archived":
                self.upsert_plant({"plant_id": plant["id"], "status": "archived", "occurred_at": timestamp,
                                   "note": "Yetiştirme tamamlandı; bitki arşivlendi."}, _state=candidate)
        state.clear()
        state.update(candidate)

    def move_plant(self, payload: dict[str, Any]) -> dict[str, Any]:
        values = _payload(payload)
        state = self.store.load_state()
        tracking = _tracking(state)
        plant = _plant(tracking, _identifier(values.get("plant_id"), "Bitki kimliği"))
        if plant["status"] != "active":
            raise ValueError("Arşivlenmiş bitki taşınamaz")
        circuit_id = _identifier(values.get("circuit_id"), "Devre kimliği", optional=True)
        circuit = _circuit(tracking, circuit_id, active=True) if circuit_id else tracking["circuits"].get(plant.get("circuit_id"), {})
        slot = _text(values.get("slot"), "Kova/konum", 64)
        if slot and not circuit_id:
            raise ValueError("Kova/konum için devre seçin")
        when = _when(values, circuit.get("timezone", plant.get("timezone", "UTC")))
        if when["occurred_at"] < plant["registered_at"]:
            raise ValueError("Taşınma bitki kaydından önce olamaz")
        previous = {"circuit_id": plant.get("circuit_id", ""), "slot": plant.get("slot", "")}
        event = self._event(state, "plant_moved", plant["cultivation_id"], when,
                            _text(values.get("note"), "Not", 4000) or f"{plant['label']} taşındı",
                            {"plant_id": plant["id"], "circuit_id": circuit_id, "previous": previous,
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
        cultivation_id = _identifier(values.get("cultivation_id") or (plant or {}).get("cultivation_id"), "Parti kimliği")
        cultivation = _cultivation(state, cultivation_id)
        if plant and plant["cultivation_id"] != cultivation_id:
            raise ValueError("Bitki bu partiye ait değil")
        circuit_id = _identifier(values.get("circuit_id"), "Devre kimliği", optional=True)
        circuit = _circuit(tracking, circuit_id) if circuit_id else tracking["circuits"].get((plant or {}).get("circuit_id"), {})
        when = _when(values, circuit.get("timezone", values.get("timezone", (plant or {}).get("timezone", "UTC"))))
        if when["local_date"] < cultivation["start_date"]:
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

    def overview(self, cultivation_id: str | None = None) -> dict[str, Any]:
        state = self.store.load_state()
        tracking = deepcopy(_tracking(state))
        if cultivation_id:
            _cultivation(state, _identifier(cultivation_id, "Parti kimliği"))
            tracking["plants"] = {key: value for key, value in tracking["plants"].items() if value["cultivation_id"] == cultivation_id}
            tracking["placements"] = [item for item in tracking["placements"] if item["cultivation_id"] == cultivation_id]
        bindings = {circuit_id: [] for circuit_id in tracking["circuits"]}
        for item in tracking["placements"]:
            if not item.get("ended_at"):
                bindings.setdefault(item["circuit_id"], []).append({key: item[key] for key in ("plant_id", "cultivation_id", "slot", "started_at") } | {"placement_id": item["id"]})
        tracking["bindings"] = bindings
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
    other = deepcopy(_tracking({"tracking": incoming}))
    for key in ("circuits", "plants"):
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


def _validate_tracking_import(tracking: dict[str, Any], state: dict[str, Any]) -> None:
    def timestamp(value):
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                raise ValueError()
            return parsed
        except (ValueError, TypeError):
            raise ValueError("Yerleşim zamanı geçersiz") from None

    for key, circuit in tracking["circuits"].items():
        if not isinstance(circuit, dict) or circuit.get("id") != _identifier(key, "Devre kimliği"):
            raise ValueError("Devre kaydı kimliği uyuşmuyor")
        _text(circuit.get("name"), "Devre adı", required=True)
        _zone(circuit.get("timezone", "UTC"))
        volume = circuit.get("working_volume_l")
        if isinstance(volume, bool) or not isinstance(volume, (int, float)) or not math.isfinite(volume) or not 0 < volume <= 100000:
            raise ValueError("Devre çalışma hacmi geçersiz")
        if circuit.get("status") not in ("active", "archived"):
            raise ValueError("Devre durumu geçersiz")
    labels = set()
    for key, plant in tracking["plants"].items():
        if not isinstance(plant, dict) or plant.get("id") != _identifier(key, "Bitki kimliği"):
            raise ValueError("Bitki kaydı kimliği uyuşmuyor")
        cultivation_id = _identifier(plant.get("cultivation_id"), "Parti kimliği")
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
        if plant["cultivation_id"] != item.get("cultivation_id"):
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
