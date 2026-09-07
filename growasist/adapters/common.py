"""Bounded HTTP transport and the shared telemetry contract.

Only fixed, secret-free error descriptions cross this module's public boundary.
Remote responses and exception messages can contain passwords or access tokens.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import hashlib
import math
from typing import Any
from urllib import error, parse, request


ERRORS = {
    "credentials_required": "Bağlantı bilgileri gerekli veya doğrulanamadı",
    "unavailable": "Cihaza ulaşılamadı",
    "unsupported": "Bu cihaz veya kanal adaptör tarafından desteklenmiyor",
    "invalid_response": "Cihaz geçerli bir yanıt vermedi",
    "invalid_configuration": "Bağlantı ayarları geçersiz",
    "dependency_missing": "Bu bağlantının çalışma zamanı bağımlılığı kurulu değil",
    "stale": "Yeni ölçüm bekleniyor; son veri güncel değil",
    "command_unconfirmed": "Komutun cihazda uygulandığı doğrulanamadı",
    "snapshot_unavailable": "Kamera anlık görüntüsü alınamadı",
}


class AdapterError(ValueError):
    def __init__(self, code: str = "unavailable") -> None:
        self.code = code if code in ERRORS else "unavailable"
        super().__init__(ERRORS[self.code])


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def timeout(connection: dict) -> float:
    try:
        value = float(connection.get("timeout", 5))
        return max(1.0, min(15.0, value)) if math.isfinite(value) else 5.0
    except (TypeError, ValueError):
        return 5.0


def endpoint(connection: dict, device: dict | None = None) -> str:
    if connection.get("url"):
        return checked_url(str(connection["url"])).rstrip("/")
    host = str(connection.get("host") or (device or {}).get("host") or "").strip()
    if not host or any(char in host for char in "/@?#\\"):
        raise AdapterError("invalid_configuration")
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    try:
        port = int(connection.get("port") or (device or {}).get("port") or 80)
        if not 1 <= port <= 65535:
            raise ValueError
    except (TypeError, ValueError):
        raise AdapterError("invalid_configuration") from None
    return checked_url(f"http://{host}:{port}")


def checked_url(url: str, *, schemes: tuple[str, ...] = ("http", "https")) -> str:
    try:
        parts = parse.urlsplit(url)
        if (parts.scheme not in schemes or not parts.hostname or parts.username is not None
                or parts.password is not None or parts.fragment or any(ord(c) < 32 for c in url)):
            raise ValueError
        if parts.port is not None and not 1 <= parts.port <= 65535:
            raise ValueError
    except (ValueError, TypeError):
        raise AdapterError("invalid_configuration") from None
    return url


def same_camera_host(base: str, target: str) -> str:
    checked_url(target)
    if parse.urlsplit(base).hostname != parse.urlsplit(target).hostname:
        raise AdapterError("invalid_response")
    return target


class _NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Never forward camera/HA credentials or tokens to a redirected target.
        raise AdapterError("invalid_response")


class _DigestAuth(request.HTTPDigestAuthHandler):
    def get_algorithm_impls(self, algorithm):
        # SHA-256 only entered stdlib urllib in Python 3.14. The appliance also
        # supports Python 3.11–3.13 and Shelly Gen2+ requires this RFC7616 mode.
        if algorithm.upper() == "SHA-256":
            def digest(value):
                return hashlib.sha256(value.encode("utf-8")).hexdigest()
            return digest, lambda secret, data: digest(f"{secret}:{data}")
        return super().get_algorithm_impls(algorithm)


def http_bytes(url: str, connection: dict, *, method: str = "GET", body: bytes | None = None,
               headers: dict | None = None, limit: int = 2_000_000) -> tuple[bytes, str]:
    checked_url(url)
    handlers = [_NoRedirect(), request.ProxyHandler({})]
    if connection.get("username") or connection.get("password"):
        manager = request.HTTPPasswordMgrWithDefaultRealm()
        manager.add_password(None, url, str(connection.get("username") or "admin"),
                             str(connection.get("password") or ""))
        handlers.extend([_DigestAuth(manager), request.HTTPBasicAuthHandler(manager)])
    outgoing = {"User-Agent": "GrowAsist", **(headers or {})}
    if connection.get("token"):
        outgoing["Authorization"] = f"Bearer {connection['token']}"
    try:
        req = request.Request(url, data=body, method=method, headers=outgoing)
        with request.build_opener(*handlers).open(req, timeout=timeout(connection)) as response:
            value = response.read(limit + 1)
            if len(value) > limit:
                raise AdapterError("invalid_response")
            return value, response.headers.get_content_type()
    except error.HTTPError as exc:
        raise AdapterError("credentials_required" if exc.code in (401, 403) else
                           "unsupported" if exc.code == 404 else "unavailable") from None
    except AdapterError:
        raise
    except (OSError, ValueError, error.URLError):
        raise AdapterError("unavailable") from None


def http_json(url: str, connection: dict, *, method: str = "GET", data: Any = None, limit: int = 2_000_000) -> Any:
    body = json.dumps(data).encode() if data is not None else None
    raw, _ = http_bytes(url, connection, method=method, body=body,
                        headers={"Accept": "application/json", "Content-Type": "application/json"}, limit=limit)
    try:
        return json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        raise AdapterError("invalid_response") from None


def reading(device: dict, channel_id: str, name: str, value: Any, *, unit: str = "",
            kind: str = "sensor", controllable: bool = False, quality: str = "valid",
            error_code: str = "", observed_at: str | None = None) -> dict:
    if isinstance(value, float) and not math.isfinite(value):
        value, quality, error_code = None, "invalid", "invalid_response"
    if isinstance(value, (dict, list, tuple)):
        value, quality, error_code = None, "invalid", "invalid_response"
    return {
        "device_id": str(device.get("id") or ""), "channel_id": str(channel_id),
        "name": str(name)[:160], "value": value, "unit": str(unit or "")[:32],
        "kind": kind, "controllable": bool(controllable), "quality": quality,
        "error": ERRORS.get(error_code, ""), "error_code": error_code,
        "observed_at": observed_at or now(),
    }


def image_bytes(raw: bytes, mime: str) -> tuple[bytes, str]:
    if raw.startswith(b"\xff\xd8\xff"):
        return raw, "image/jpeg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return raw, "image/png"
    if len(raw) > 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return raw, "image/webp"
    # HTML and SVG are never returned through the authenticated camera proxy.
    raise AdapterError("snapshot_unavailable")
