"""AC Freedom / AUX SmartHomeCS Cloud API adapter for Baymak and AUX air conditioners."""
from __future__ import annotations

import base64
import hashlib
import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .common import AdapterError, reading, timeout

_TIMESTAMP_KEY = "kdixkdqp54545^#*"
_PASSWORD_SALT = "4969fj#k23#"
_BODY_KEY = "xgx3d*fe3478$ukx"
_AES_IV = bytes(
    [(b + 256) % 256 for b in [
        -22, -86, -86, 58, -69, 88, 98, -94,
        25, 24, -75, 119, 29, 22, 21, -86,
    ]]
)
_LICENSE = (
    "PAFbJJ3WbvDxH5vvWezXN5BujETtH/iuTtIIW5CE/SeHN7oNKqnEajgljTcL0fBQQWM0XAAAAAAnBhJyhMi7zIQMsUcwR/"
    "PEwGA3uB5HLOnr+xRrci+FwHMkUtK7v4yo0ZHa+jPvb6djelPP893k7SagmffZmOkLSOsbNs8CAqsu8HuIDs2mDQAAAAA="
)
_LICENSE_ID = "3c015b249dd66ef0f11f9bef59ecd737"
_COMPANY_ID = "48eb1b36cf0202ab2ef07b880ecda60d"
_APP_VERSION = "2.2.10.456537160"
_USER_AGENT = "Dalvik/2.1.0 (Linux; U; Android 12; SM-G991B Build/SP1A.210812.016)"

_API_URLS = {
    "EU": "https://app-service-deu-f0e9ebbb.smarthomecs.de",
    "TR": "https://app-service-deu-f0e9ebbb.smarthomecs.de",
    "US": "https://app-service-usa-fd7cc04c.smarthomecs.com",
    "USA": "https://app-service-usa-fd7cc04c.smarthomecs.com",
    "NA": "https://app-service-usa-fd7cc04c.smarthomecs.com",
    "CN": "https://app-service-chn-31a93883.ibroadlink.com",
    "RU": "https://app-service-rus-b8bbc3be.smarthomecs.com",
    "RUS": "https://app-service-rus-b8bbc3be.smarthomecs.com",
}

_SESSION_CACHE: dict[tuple[str, str], dict[str, Any]] = {}
_DEVICE_CACHE: dict[str, dict[str, Any]] = {}


def _encrypt_aes_cbc_zero_padding(iv: bytes, key: bytes, data: bytes) -> bytes:
    try:
        from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    except ImportError:
        raise AdapterError("dependency_missing") from None
    pad_len = 16 - (len(data) % 16)
    padded = data + (b"\x00" * pad_len)
    cipher = Cipher(algorithms.AES(key), modes.CBC(iv))
    encryptor = cipher.encryptor()
    return encryptor.update(padded) + encryptor.finalize()


def _base_url(connection: dict) -> str:
    region = str(connection.get("region") or connection.get("url") or "EU").strip().upper()
    if region.startswith("HTTP"):
        return region.rstrip("/")
    return _API_URLS.get(region, _API_URLS["EU"])


def _headers(session: dict[str, Any] | None = None, **extra: str) -> dict[str, str]:
    sess = session or {}
    return {
        "Content-Type": "application/x-java-serialized-object",
        "licenseId": _LICENSE_ID,
        "lid": _LICENSE_ID,
        "language": "en",
        "appVersion": _APP_VERSION,
        "User-Agent": _USER_AGENT,
        "system": "android",
        "appPlatform": "android",
        "loginsession": str(sess.get("loginsession") or ""),
        "userid": str(sess.get("userid") or ""),
        **extra,
    }


def _request(
    base: str,
    endpoint: str,
    *,
    headers: dict[str, str],
    data: dict[str, Any] | None = None,
    data_raw: bytes | str | None = None,
    params: dict[str, str] | None = None,
    req_timeout: float = 10.0,
) -> dict[str, Any]:
    url = f"{base}/{endpoint}"
    if params:
        url = f"{url}{'&' if '?' in url else '?'}{urllib.parse.urlencode(params)}"
    if data_raw is not None:
        body = data_raw.encode("utf-8") if isinstance(data_raw, str) else data_raw
    elif data is not None:
        body = json.dumps(data, separators=(",", ":")).encode("utf-8")
    else:
        body = None
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=req_timeout, context=ctx) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in {401, 403}:
            raise AdapterError("credentials_required") from None
        raise AdapterError("unavailable") from None
    except AdapterError:
        raise
    except Exception:
        raise AdapterError("unavailable") from None


def _login(connection: dict, *, force: bool = False) -> dict[str, Any]:
    email = str(connection.get("username") or "").strip()
    password = str(connection.get("password") or "")
    if not email or not password:
        raise AdapterError("credentials_required")
    base = _base_url(connection)
    key = (base, email)
    if not force:
        cached = _SESSION_CACHE.get(key)
        if cached and cached.get("expires_at", 0) > time.time():
            return cached
    ts = time.time()
    sha_pw = hashlib.sha1(f"{password}{_PASSWORD_SALT}".encode("utf-8")).hexdigest()
    payload = {
        "email": email,
        "password": sha_pw,
        "companyid": _COMPANY_ID,
        "lid": _LICENSE_ID,
    }
    body_json = json.dumps(payload, separators=(",", ":"))
    token = hashlib.md5(f"{body_json}{_BODY_KEY}".encode("utf-8")).hexdigest()
    aes_key = hashlib.md5(f"{ts}{_TIMESTAMP_KEY}".encode("utf-8")).digest()
    encrypted = _encrypt_aes_cbc_zero_padding(_AES_IV, aes_key, body_json.encode("utf-8"))
    result = _request(
        base,
        "account/login",
        headers=_headers(timestamp=f"{ts}", token=token),
        data_raw=encrypted,
        req_timeout=timeout(connection),
    )
    if result.get("status") != 0 or not result.get("loginsession") or not result.get("userid"):
        raise AdapterError("credentials_required")
    session = {
        "base": base,
        "loginsession": str(result["loginsession"]),
        "userid": str(result["userid"]),
        "expires_at": time.time() + 3600,
    }
    _SESSION_CACHE[key] = session
    return session


def _fetch_cloud_devices(session: dict[str, Any], connection: dict) -> list[dict[str, Any]]:
    base = session["base"]
    req_t = timeout(connection)
    fam_res = _request(
        base,
        "appsync/group/member/getfamilylist",
        headers=_headers(session),
        req_timeout=req_t,
    )
    if fam_res.get("status") != 0:
        raise AdapterError("unavailable")
    families = (fam_res.get("data") or {}).get("familyList") or []
    found: list[dict[str, Any]] = []
    seen: set[str] = set()
    for fam in families:
        fid = str(fam.get("familyid") or "")
        if not fid:
            continue
        for ep, raw in (
            ("appsync/group/dev/query?action=select", '{"pids":[]}'),
            ("appsync/group/sharedev/querylist?querytype=shared", '{"endpointId":""}'),
        ):
            res = _request(
                base,
                ep,
                headers=_headers(session, familyid=fid),
                data_raw=raw,
                req_timeout=req_t,
            )
            if res.get("status") != 0:
                continue
            data = res.get("data") or {}
            items = data.get("endpoints") or [
                d.get("devinfo") for d in (data.get("shareFromOther") or []) if isinstance(d, dict) and d.get("devinfo")
            ]
            for dev in items or []:
                did = str(dev.get("endpointId") or "")
                if did and did not in seen:
                    seen.add(did)
                    _DEVICE_CACHE[did] = dev
                    found.append(dev)
    return found


def _ensure_cloud_device(external_id: str, session: dict[str, Any], connection: dict) -> dict[str, Any]:
    dev = _DEVICE_CACHE.get(external_id)
    if dev is not None:
        return dev
    for item in _fetch_cloud_devices(session, connection):
        if str(item.get("endpointId") or "") == external_id:
            return item
    raise AdapterError("unavailable")


def _act_params(
    session: dict[str, Any],
    dev: dict[str, Any],
    act: str,
    params: list[str] | None = None,
    vals: list[Any] | None = None,
    req_timeout: float = 10.0,
) -> dict[str, Any]:
    params = params or []
    vals = vals or []
    cookie = json.loads(base64.b64decode(str(dev["cookie"]).encode("utf-8")))
    mapped_cookie = base64.b64encode(json.dumps({
        "device": {
            "id": cookie["terminalid"],
            "key": cookie["aeskey"],
            "devSession": dev["devSession"],
            "aeskey": cookie["aeskey"],
            "did": dev["endpointId"],
            "pid": dev["productId"],
            "mac": dev["mac"],
        }
    }, separators=(",", ":")).encode("utf-8")).decode("utf-8")
    ts = int(time.time())
    payload = {
        "directive": {
            "header": {
                "namespace": "DNA.KeyValueControl",
                "name": "KeyValueControl",
                "interfaceVersion": "2",
                "senderId": "sdk",
                "messageId": f"{dev['endpointId']}-{ts}",
            },
            "endpoint": {
                "devicePairedInfo": {
                    "did": dev["endpointId"],
                    "pid": dev["productId"],
                    "mac": dev["mac"],
                    "devicetypeflag": dev.get("devicetypeFlag", 0),
                    "cookie": mapped_cookie,
                },
                "endpointId": dev["endpointId"],
                "cookie": {},
                "devSession": dev["devSession"],
            },
            "payload": {
                "act": act,
                "params": params,
                "vals": vals,
                "did": dev["endpointId"],
            },
        }
    }
    if len(params) == 1 and act == "get":
        payload["directive"]["payload"]["vals"] = [[{"val": 0, "idx": 1}]]
    result = _request(
        session["base"],
        "device/control/v2/sdkcontrol",
        headers=_headers(session),
        data=payload,
        params={"license": _LICENSE},
        req_timeout=req_timeout,
    )
    evt = result.get("event") or {}
    if (evt.get("payload") or {}).get("data") and (evt.get("header") or {}).get("name") == "Response":
        parsed = json.loads(evt["payload"]["data"])
        return {
            parsed["params"][i]: parsed["vals"][i][0]["val"]
            for i in range(len(parsed["params"]))
        }
    raise AdapterError("unavailable")


def list_devices(connection: dict) -> list[dict]:
    session = _login(connection)
    cloud_devices = _fetch_cloud_devices(session, connection)
    devices = []
    for dev in cloud_devices:
        did = str(dev.get("endpointId") or "").strip()
        if not did:
            continue
        name = str(dev.get("friendlyName") or dev.get("name") or "AC Freedom Klima")[:120]
        mac = str(dev.get("mac") or "")
        devices.append({
            "id": did,
            "external_id": did,
            "adapter": "acfreedom",
            "name": name,
            "model": "AC Freedom",
            "vendor": "AC Freedom / AUX",
            "mac": mac,
            "kind": "switch",
            "capabilities": ["switch", "sensor"],
            "channels": [
                {"id": "power", "name": "Klima Gücü", "kind": "switch", "controllable": True},
                {"id": "temperature", "name": "Ortam Sıcaklığı", "kind": "sensor", "unit": "°C", "controllable": False},
                {"id": "target_temperature", "name": "Hedef Sıcaklık", "kind": "sensor", "unit": "°C", "controllable": False},
            ],
        })
    if not devices:
        raise AdapterError("unsupported")
    return devices


def poll(device: dict, connection: dict) -> list[dict]:
    did = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not did:
        raise AdapterError("invalid_configuration")
    session = _login(connection)
    dev = _ensure_cloud_device(did, session, connection)
    params = _act_params(session, dev, "get", req_timeout=timeout(connection))
    result = []
    if "pwr" in params:
        result.append(reading(device, "power", "Klima Gücü", bool(params["pwr"]), kind="switch", controllable=True))
    if isinstance(params.get("envtemp"), (int, float)) and params["envtemp"] > 0:
        result.append(reading(device, "temperature", "Ortam Sıcaklığı", round(float(params["envtemp"]) / 10.0, 1), unit="°C"))
    if isinstance(params.get("temp"), (int, float)) and params["temp"] > 0:
        result.append(reading(device, "target_temperature", "Hedef Sıcaklık", round(float(params["temp"]) / 10.0, 1), unit="°C"))
    if isinstance(params.get("ac_mode"), (int, float)):
        result.append(reading(device, "mode", "Klima Modu", int(params["ac_mode"]), unit=""))
    if isinstance(params.get("ac_mark"), (int, float)):
        result.append(reading(device, "fan_speed", "Fan Hızı", int(params["ac_mark"]), unit=""))
    if not result:
        raise AdapterError("unsupported")
    return result


def set_control(device: dict, connection: dict, values: dict[str, Any]) -> dict:
    did = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not did:
        raise AdapterError("invalid_configuration")
    updates: dict[str, int] = {}
    if "power" in values:
        updates["pwr"] = 1 if bool(values["power"]) else 0
    if "target_temperature" in values:
        temp_c = max(16.0, min(32.0, float(values["target_temperature"])))
        updates["temp"] = int(round(temp_c * 10))
    if "mode" in values:
        updates["ac_mode"] = max(0, min(4, int(values["mode"])))
    if "fan_speed" in values:
        updates["ac_mark"] = max(0, min(5, int(values["fan_speed"])))
    if not updates:
        raise AdapterError("invalid_configuration")
    session = _login(connection)
    dev = _ensure_cloud_device(did, session, connection)
    _act_params(
        session,
        dev,
        "set",
        list(updates.keys()),
        [[{"idx": 1, "val": v}] for v in updates.values()],
        req_timeout=timeout(connection),
    )
    return {"ok": True, "confirmed": True, "values": values}


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    if channel_id != "power":
        raise AdapterError("unsupported")
    did = str(device.get("external_id") or device.get("entity_id") or device.get("id") or "")
    if not did:
        raise AdapterError("invalid_configuration")
    session = _login(connection)
    dev = _ensure_cloud_device(did, session, connection)
    _act_params(session, dev, "set", ["pwr"], [[{"idx": 1, "val": 1 if on else 0}]], req_timeout=timeout(connection))
    return {"ok": True, "confirmed": True, "channel_id": channel_id, "value": bool(on)}
