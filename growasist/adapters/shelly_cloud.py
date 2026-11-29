"""Shelly Cloud API adapter for sleeping/battery Shelly H&T Gen3 sensors."""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .common import AdapterError, reading, timeout

_ALL_STATUS_CACHE: dict[tuple[str, str], tuple[dict[str, Any], float]] = {}


def _server_url(connection: dict) -> str:
    raw = str(connection.get("url") or connection.get("host") or "").strip().rstrip("/")
    if not raw:
        raise AdapterError("invalid_configuration")
    if not raw.startswith("http://") and not raw.startswith("https://"):
        raw = f"https://{raw}"
    return raw


def _auth_key(connection: dict) -> str:
    key = str(connection.get("token") or connection.get("password") or "").strip()
    if not key:
        raise AdapterError("credentials_required")
    return key


def _all_status(connection: dict, *, force: bool = False) -> dict[str, Any]:
    server = _server_url(connection)
    key = _auth_key(connection)
    cache_key = (server, key)
    if not force:
        cached = _ALL_STATUS_CACHE.get(cache_key)
        if cached and cached[1] > time.time():
            return cached[0]
    body = urllib.parse.urlencode({"auth_key": key}).encode("utf-8")
    req = urllib.request.Request(
        f"{server}/device/all_status",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout(connection)) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in {401, 403}:
            raise AdapterError("credentials_required") from None
        raise AdapterError("unavailable") from None
    except Exception:
        raise AdapterError("unavailable") from None
    if not isinstance(payload, dict) or not payload.get("isok"):
        raise AdapterError("credentials_required" if payload.get("errors") else "unavailable")
    devices = (payload.get("data") or {}).get("devices_status")
    if not isinstance(devices, dict):
        raise AdapterError("invalid_response")
    _ALL_STATUS_CACHE[cache_key] = (devices, time.time() + 20)
    return devices


def _extract_readings(device: dict, status: dict[str, Any]) -> list[dict]:
    result = []
    # Gen2/Gen3 status keys (temperature:0, humidity:0, devicepower:0)
    t0 = status.get("temperature:0")
    if isinstance(t0, dict) and isinstance(t0.get("tC"), (int, float)):
        result.append(reading(device, "air_temperature", "Ortam Sıcaklığı", float(t0["tC"]), unit="°C"))
    h0 = status.get("humidity:0")
    if isinstance(h0, dict) and isinstance(h0.get("rh"), (int, float)):
        result.append(reading(device, "humidity", "Bağıl Nem", float(h0["rh"]), unit="%"))
    p0 = status.get("devicepower:0")
    if isinstance(p0, dict) and isinstance((p0.get("battery") or {}).get("percent"), (int, float)):
        result.append(reading(device, "battery", "Pil", float(p0["battery"]["percent"]), unit="%"))
    # Gen1 fallback (tmp, hum, bat)
    if not result:
        tmp = status.get("tmp")
        if isinstance(tmp, dict) and isinstance(tmp.get("tC"), (int, float)):
            result.append(reading(device, "air_temperature", "Ortam Sıcaklığı", float(tmp["tC"]), unit="°C"))
        hum = status.get("hum")
        if isinstance(hum, dict) and isinstance(hum.get("value"), (int, float)):
            result.append(reading(device, "humidity", "Bağıl Nem", float(hum["value"]), unit="%"))
        bat = status.get("bat")
        if isinstance(bat, dict) and isinstance(bat.get("value"), (int, float)):
            result.append(reading(device, "battery", "Pil", float(bat["value"]), unit="%"))
    return result


def list_devices(connection: dict) -> list[dict]:
    statuses = _all_status(connection, force=True)
    devices = []
    for dev_id, status in statuses.items():
        if not isinstance(status, dict):
            continue
        temp_probe = _extract_readings({"id": dev_id}, status)
        if not temp_probe:
            continue
        dev_info = status.get("_dev_info") if isinstance(status.get("_dev_info"), dict) else {}
        model = str(dev_info.get("code") or status.get("model") or "Shelly")
        name = str(dev_info.get("name") or f"Shelly {dev_id[-6:]}")[:120]
        devices.append({
            "id": str(dev_id),
            "external_id": str(dev_id),
            "adapter": "shelly_cloud",
            "name": name,
            "model": model,
            "vendor": "Shelly",
            "kind": "sensor",
            "capabilities": ["sensor"],
            "channels": [
                {"id": item["channel_id"], "name": item["name"], "kind": "sensor", "unit": item["unit"], "controllable": False}
                for item in temp_probe
            ],
        })
    if not devices:
        raise AdapterError("unsupported")
    return devices


def poll(device: dict, connection: dict) -> list[dict]:
    ext = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not ext:
        raise AdapterError("invalid_configuration")
    statuses = _all_status(connection)
    status = statuses.get(ext)
    if not isinstance(status, dict):
        raise AdapterError("unavailable")
    rows = _extract_readings(device, status)
    if not rows:
        raise AdapterError("unsupported")
    return rows
