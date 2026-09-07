"""An optional Home Assistant bridge; Core never imports Home Assistant code."""
from __future__ import annotations

import re
import hashlib
import json
import threading
import time
from urllib.parse import quote

from .common import AdapterError, endpoint, http_bytes, http_json, image_bytes, reading


_DOMAINS = {"sensor", "binary_sensor", "switch", "light", "fan", "camera", "humidifier", "input_boolean"}
_SWITCHES = {"switch", "light", "fan", "humidifier", "input_boolean"}
_CACHE_SECONDS = 5.0
_FAILURE_CACHE_SECONDS = 10.0


class _StateSnapshot:
    def __init__(self):
        self.lock = threading.Lock()
        self.expires = 0.0
        self.states: dict[str, dict] = {}
        self.failure = ""


_SNAPSHOTS: dict[str, _StateSnapshot] = {}
_SNAPSHOT_LOCK = threading.Lock()


def close_connections() -> None:
    with _SNAPSHOT_LOCK:
        _SNAPSHOTS.clear()


def _states(connection: dict, *, fresh: bool = False) -> dict[str, dict]:
    """Coalesce parallel entity reads into one bounded request per HA server.

Failures are also cached briefly so 1,000 entities on one unavailable server
do not each spend a full connection timeout. Commands explicitly bypass both
caches for their verification; discovery also requests a fresh inventory.
"""
    base = _connection(connection)
    key = hashlib.sha256(json.dumps([base, connection.get("token"), connection.get("username"),
                                    connection.get("password")], ensure_ascii=False).encode()).hexdigest()
    with _SNAPSHOT_LOCK:
        if key not in _SNAPSHOTS:
            if len(_SNAPSHOTS) >= 32:
                _SNAPSHOTS.pop(next(iter(_SNAPSHOTS)))
            _SNAPSHOTS[key] = _StateSnapshot()
        entry = _SNAPSHOTS[key]
    with entry.lock:
        if not fresh and entry.expires > time.monotonic():
            if entry.failure:
                raise AdapterError(entry.failure)
            return entry.states
        try:
            payload = http_json(f"{base}/api/states", connection, limit=8_000_000)
            if not isinstance(payload, list):
                raise AdapterError("invalid_response")
            states = {}
            for item in payload:
                if not isinstance(item, dict):
                    continue
                entity = str(item.get("entity_id") or "")
                if entity.split(".")[0] not in _DOMAINS:
                    continue
                attributes = item.get("attributes") or {}
                if not isinstance(attributes, dict):
                    continue
                # Never retain camera tokens, pictures or integration diagnostics.
                states[entity] = {
                    "entity_id": entity, "state": item.get("state"),
                    "attributes": {key: attributes[key] for key in ("friendly_name", "unit_of_measurement") if key in attributes},
                }
            entry.states = states
            entry.failure = ""
            entry.expires = time.monotonic() + _CACHE_SECONDS
            return states
        except Exception as exc:
            entry.states = {}
            entry.failure = exc.code if isinstance(exc, AdapterError) else "unavailable"
            entry.expires = time.monotonic() + _FAILURE_CACHE_SECONDS
            raise AdapterError(entry.failure) from None


def _entity_id(value: str) -> str:
    if not re.fullmatch(r"[a-z_]+\.[a-z0-9_]+", value) or value.split(".")[0] not in _DOMAINS:
        raise AdapterError("unsupported")
    return value


def _connection(connection: dict) -> str:
    if not connection.get("token"):
        raise AdapterError("credentials_required")
    return endpoint(connection)


def list_devices(connection: dict) -> list[dict]:
    states = _states(connection, fresh=True).values()
    allowed = connection.get("entity_ids")
    result = []
    for item in states:
        if not isinstance(item, dict):
            continue
        entity = str(item.get("entity_id") or "")
        if entity.split(".")[0] not in _DOMAINS or (allowed and entity not in allowed):
            continue
        _entity_id(entity)
        domain = entity.split(".")[0]
        kind = "camera" if domain == "camera" else "switch" if domain in _SWITCHES else "sensor"
        attributes = item.get("attributes") or {}
        result.append({
            "id": f"ha_{entity}", "external_id": entity, "entity_id": entity,
            "adapter": "home_assistant", "vendor": "Home Assistant", "kind": kind,
            "name": str(attributes.get("friendly_name") or entity)[:160],
            "capabilities": [kind], "adapter_available": True,
            "channels": [{"id": entity, "name": str(attributes.get("friendly_name") or entity)[:160],
                          "kind": kind, "unit": str(attributes.get("unit_of_measurement") or "")[:32]}],
        })
    return result


def _entities(device: dict) -> list[str]:
    if device.get("entity_id") or device.get("external_id"):
        return [_entity_id(str(device.get("entity_id") or device["external_id"]))]
    return [_entity_id(str(item.get("id") or item.get("channel_id") or "")) for item in device.get("channels", [])]


def poll(device: dict, connection: dict, *, fresh: bool = False) -> list[dict]:
    entities = _entities(device)
    if not entities:
        raise AdapterError("invalid_configuration")
    states = _states(connection, fresh=fresh)
    result = []
    for entity in entities:
        item = states.get(entity) or {"state": "unavailable", "attributes": {}}
        attributes = item.get("attributes") or {}
        value = item.get("state")
        unavailable = value in (None, "unknown", "unavailable")
        domain = entity.split(".")[0]
        kind = "camera" if domain == "camera" else "switch" if domain in _SWITCHES else "sensor"
        if unavailable:
            value = None
        elif domain in _SWITCHES or domain == "binary_sensor":
            if value not in ("on", "off"):
                value, unavailable = None, True
            else:
                value = value == "on"
        elif kind == "sensor":
            try:
                value = float(value)
            except (TypeError, ValueError):
                value = str(value)[:160]
        result.append(reading(device, entity, attributes.get("friendly_name") or entity, value,
                              kind=kind, controllable=domain in _SWITCHES,
                              unit=attributes.get("unit_of_measurement") or "",
                              quality="unavailable" if unavailable else "valid",
                              error_code="unavailable" if unavailable else ""))
    return result


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    entity = _entity_id(channel_id)
    domain = entity.split(".")[0]
    if entity not in _entities(device) or domain not in _SWITCHES:
        raise AdapterError("unsupported")
    http_json(f"{_connection(connection)}/api/services/{domain}/turn_{'on' if on else 'off'}",
              connection, method="POST", data={"entity_id": entity})
    after = next((item for item in poll(device, connection, fresh=True) if item["channel_id"] == entity), None)
    if not after or after["value"] is not on:
        raise AdapterError("command_unconfirmed")
    return {"ok": True, "confirmed": True, "channel_id": entity, "value": on}


def snapshot(device: dict, connection: dict, channel_id: str) -> tuple[bytes, str]:
    if channel_id not in _entities(device) or not channel_id.startswith("camera."):
        raise AdapterError("unsupported")
    raw, mime = http_bytes(f"{_connection(connection)}/api/camera_proxy/{quote(channel_id, safe='')}",
                           connection, limit=8_000_000)
    return image_bytes(raw, mime)
