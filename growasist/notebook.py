"""Atomic notebook entries, retaining the existing typed journal facts.

A photo is staged on disk, then its metadata and all journal components commit
in the same SQLite transaction. Request hashes make an unknown-outcome retry
safe. Nothing here actuates hardware or treats a manual value as telemetry.
"""
from copy import deepcopy
import hashlib
import json

from .journal_workflows import scope_for
from .tracking import _identifier, _text


def save_entry(service, payload):
    request_id = _identifier(payload.get("request_id"), "İşlem kimliği")
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    state = service.store.load_state()
    existing = [e for e in state.get("events", []) if e.get("data", {}).get("entry_group_id") == request_id]
    if existing:
        if any(e["data"].get("entry_group_hash") != digest for e in existing):
            raise ValueError("Bu işlem kimliği daha önce farklı bir kayıt için kullanıldı")
        return {"entry_id": request_id, "events": deepcopy(existing)}

    note = _text(payload.get("note"), "Not", 4000)
    readings = payload.get("measurements", {})
    action = payload.get("action", {})
    photo = payload.get("photo")
    if not isinstance(readings, dict) or not isinstance(action, dict):
        raise ValueError("Ölçüm ve işlem değerleri nesne olmalı")
    if photo is not None and (not isinstance(photo, dict) or not photo.get("data")):
        raise ValueError("Fotoğraf verisi geçersiz")
    if not (note or readings or action or photo):
        raise ValueError("Bir not, ölçüm, fotoğraf veya işlem ekleyin")

    # Resolve placement and membership at the occurrence time, never at upload time.
    scope, when = scope_for(state, payload)
    common = {**scope, "occurred_at": when["occurred_at"]}
    components = []
    if readings:
        components.append(("manual_measurement", {"measurements": readings}))
    if action:
        kind = action.get("type")
        if kind not in {"water_added", "water_changed", "nutrient_dose", "ph_dose", "reservoir_volume", "maintenance", "calibration"}:
            raise ValueError("Günlük işlem türü geçersiz")
        components.append((kind, action.get("values", {})))
    if not components and not photo:
        components.append(("plant_observation" if scope["plant_id"] else "user_note", {}))

    events = []
    for index, (kind, values) in enumerate(components):
        child_id = hashlib.sha256(f"{request_id}:{index}".encode()).hexdigest()
        event = service.journal.apply("entry", {**common, "request_id": child_id,
            "type": kind, "note": note, "values": values}, _state=state)
        # apply returns a copy; attach grouping to the in-memory immutable event
        # before its first persistence, not to a previously stored record.
        event = next(e for e in state["events"] if e["id"] == event["id"])
        event["data"].update(timezone=when["timezone"], time_precision=when["time_precision"])
        event["local_date"] = when["local_date"]
        events.append(event)

    prepared = None
    try:
        if photo:
            prepared = service.media.prepare({"data": photo["data"], "note": note,
                **scope, **when})
            event = service.tracking._event(state, "media_attachment", scope["cultivation_id"], when,
                note or "Fotoğraf eklendi", {**scope, "media_id": prepared["id"]})
            event = next(e for e in state["events"] if e["id"] == event["id"])
            events.append(event)
        for event in events:
            event["data"].update(entry_group_id=request_id, entry_group_hash=digest,
                                  entry_group_note=note)
        service.store.save_state(state, media_assets=(prepared,) if prepared else ())
    except Exception:
        if prepared:
            service.media.discard_prepared(prepared)
        raise
    return {"entry_id": request_id, "events": deepcopy(events)}
