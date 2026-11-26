"""Dreo Cloud API adapter for Dreo humidifiers and smart fans."""
from __future__ import annotations

import hashlib
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .common import AdapterError, reading, timeout

_REGIONS = {
    "US": "https://app-api-us.dreo-tech.com",
    "NA": "https://app-api-us.dreo-tech.com",
    "EU": "https://app-api-eu.dreo-tech.com",
}
_TOKEN_CACHE: dict[tuple[str, str], tuple[str, float]] = {}


def _base_url(connection: dict) -> str:
    region = str(connection.get("region") or connection.get("url") or "US").strip().upper()
    if region.startswith("HTTP"):
        return region.rstrip("/")
    return _REGIONS.get(region, _REGIONS["US"])


def _request(
    base: str,
    path: str,
    *,
    token: str = "",
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    req_timeout: float = 8.0,
) -> dict[str, Any]:
    sep = "&" if "?" in path else "?"
    ts_path = f"{path}{sep}timestamp={int(time.time() * 1000)}"
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "ua": "dreo/2.8.2",
        "lang": "en",
        "content-type": "application/json; charset=UTF-8",
        "user-agent": "okhttp/4.9.1",
        "accept": "application/json",
    }
    if token:
        headers["authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{base}{ts_path}", data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=req_timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in {401, 403}:
            raise AdapterError("credentials_required") from None
        raise AdapterError("unavailable") from None
    except Exception:
        raise AdapterError("unavailable") from None
    if not isinstance(data, dict):
        raise AdapterError("invalid_response")
    code = data.get("code")
    if code not in {None, 0}:
        msg = str(data.get("msg") or "").lower()
        if any(k in msg for k in ("auth", "token", "password", "user", "login")):
            raise AdapterError("credentials_required")
        raise AdapterError("unavailable")
    return data


def _login(connection: dict) -> tuple[str, str]:
    username = str(connection.get("username") or "").strip()
    password = str(connection.get("password") or "")
    if not username or not password:
        raise AdapterError("credentials_required")
    base = _base_url(connection)
    cache_key = (base, username)
    cached = _TOKEN_CACHE.get(cache_key)
    if cached and cached[1] > time.time():
        return base, cached[0]
    pw_md5 = hashlib.md5(password.encode("utf-8")).hexdigest()
    resp = _request(
        base,
        "/api/oauth/login",
        method="POST",
        payload={
            "acceptLanguage": "en",
            "client_id": "7de37c362ee54dcf9c4561812309347a",
            "client_secret": "32dfa0764f25451d99f94e1693498791",
            "email": username,
            "encrypt": "ciphertext",
            "grant_type": "email-password",
            "himei": "faede31549d649f58864093158787ec9",
            "password": pw_md5,
            "scope": "all",
        },
        req_timeout=timeout(connection),
    )
    data = resp.get("data") if isinstance(resp.get("data"), dict) else {}
    token = str(data.get("access_token") or data.get("token") or "")
    if not token:
        raise AdapterError("credentials_required")
    region_code = str(data.get("region") or "").strip().upper()
    if region_code in _REGIONS and _REGIONS[region_code] != base:
        base = _REGIONS[region_code]
        _TOKEN_CACHE[(base, username)] = (token, time.time() + 3600)
        return base, token
    _TOKEN_CACHE[(base, username)] = (token, time.time() + 3600)
    return base, token


def list_devices(connection: dict) -> list[dict]:
    base, token = _login(connection)
    resp = _request(base, "/api/v2/user-device/device/list?method=devices&pageNo=1&pageSize=100", token=token, req_timeout=timeout(connection))
    data = resp.get("data")
    raw_list = data.get("list") if isinstance(data, dict) else data
    if not isinstance(raw_list, list):
        raise AdapterError("invalid_response")
    devices = []
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        sn = str(item.get("deviceSn") or item.get("sn") or "").strip()
        if not sn:
            continue
        name = str(item.get("deviceName") or item.get("name") or item.get("model") or sn)[:120]
        model = str(item.get("model") or "Dreo")
        devices.append({
            "id": sn,
            "external_id": sn,
            "adapter": "dreo",
            "name": name,
            "model": model,
            "vendor": "Dreo",
            "kind": "switch",
            "capabilities": ["switch", "sensor"],
            "channels": [
                {"id": "power", "name": "Güç", "kind": "switch", "controllable": True},
                {"id": "humidity", "name": "Ortam Nemi", "kind": "sensor", "unit": "%", "controllable": False},
                {"id": "target_humidity", "name": "Hedef Nem", "kind": "sensor", "unit": "%", "controllable": False},
            ],
        })
    if not devices:
        raise AdapterError("unsupported")
    return devices


def _device_state(base: str, token: str, sn: str, req_timeout: float) -> dict[str, Any]:
    query = urllib.parse.urlencode({"deviceSn": sn})
    resp = _request(base, f"/api/user-device/device/state?{query}", token=token, req_timeout=req_timeout)
    data = resp.get("data")
    if not isinstance(data, dict):
        raise AdapterError("invalid_response")
    return data.get("mixed") if isinstance(data.get("mixed"), dict) else data


def _extract_val(state: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        node = state.get(key)
        if isinstance(node, dict) and "state" in node:
            return node["state"]
        if node is not None:
            return node
    return None


def poll(device: dict, connection: dict) -> list[dict]:
    sn = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not sn:
        raise AdapterError("invalid_configuration")
    base, token = _login(connection)
    state = _device_state(base, token, sn, timeout(connection))
    result = []
    power = _extract_val(state, "poweron", "power")
    if isinstance(power, bool):
        result.append(reading(device, "power", "Güç", power, kind="switch", controllable=True))
    rh = _extract_val(state, "rh", "humidity", "ambient_humidity")
    if isinstance(rh, (int, float)):
        result.append(reading(device, "humidity", "Ortam Nemi", float(rh), unit="%"))
    target = _extract_val(state, "rhautolevel", "target_humidity", "humidity_target")
    if isinstance(target, (int, float)):
        result.append(reading(device, "target_humidity", "Hedef Nem", float(target), unit="%"))
    mist = _extract_val(state, "foglevel", "mistlevel", "mist_level")
    if isinstance(mist, (int, float)):
        result.append(reading(device, "mist_level", "Buhar Seviyesi", float(mist), unit=""))
    if not result:
        raise AdapterError("unsupported")
    return result


def set_control(device: dict, connection: dict, values: dict[str, Any]) -> dict:
    sn = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not sn:
        raise AdapterError("invalid_configuration")
    desired: dict[str, Any] = {}
    if "power" in values:
        desired["poweron"] = bool(values["power"])
    if "target_humidity" in values:
        desired["rhautolevel"] = max(30, min(90, int(round(float(values["target_humidity"])))))
    if "mist_level" in values:
        desired["foglevel"] = max(1, min(6, int(values["mist_level"])))
    if not desired:
        raise AdapterError("invalid_configuration")
    base, token = _login(connection)
    _request(
        base,
        "/api/user-device/device/control",
        token=token,
        method="POST",
        payload={"deviceSn": sn, "desired": desired},
        req_timeout=timeout(connection),
    )
    return {"ok": True, "confirmed": True, "values": values}


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    if channel_id != "power":
        raise AdapterError("unsupported")
    sn = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not sn:
        raise AdapterError("invalid_configuration")
    base, token = _login(connection)
    _request(
        base,
        "/api/user-device/device/control",
        token=token,
        method="POST",
        payload={"deviceSn": sn, "desired": {"poweron": bool(on)}},
        req_timeout=timeout(connection),
    )
    return {"ok": True, "confirmed": True, "channel_id": channel_id, "value": bool(on)}
