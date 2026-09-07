"""HTTP snapshots and ONVIF Media1 profiles, without exposing secret URIs.

RTSP decoding runs in an isolated process with credentials sent over stdin,
never on the process command line or in a returned camera URL.
"""
from __future__ import annotations

import base64
import hashlib
import json
import secrets
import subprocess
import sys
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

from .common import AdapterError, checked_url, endpoint, http_bytes, image_bytes, now, reading, same_camera_host, timeout


_SOAP = "http://www.w3.org/2003/05/soap-envelope"
_DEVICE = "http://www.onvif.org/ver10/device/wsdl"
_MEDIA = "http://www.onvif.org/ver10/media/wsdl"


def _security(connection: dict) -> str:
    if not connection.get("username") and not connection.get("password"):
        return ""
    nonce = secrets.token_bytes(20)
    created = now().replace("+00:00", "Z")
    digest = base64.b64encode(hashlib.sha1(nonce + created.encode() + str(connection.get("password") or "").encode()).digest()).decode()
    return (
        '<wsse:Security xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd" '
        'xmlns:wsu="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">'
        f'<wsse:UsernameToken><wsse:Username>{escape(str(connection.get("username") or ""))}</wsse:Username>'
        '<wsse:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">'
        f'{digest}</wsse:Password><wsse:Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">'
        f'{base64.b64encode(nonce).decode()}</wsse:Nonce><wsu:Created>{created}</wsu:Created>'
        '</wsse:UsernameToken></wsse:Security>'
    )


def _soap(url: str, connection: dict, namespace: str, action: str, body: str = "") -> ET.Element:
    envelope = (f'<s:Envelope xmlns:s="{_SOAP}"><s:Header>{_security(connection)}</s:Header>'
                f'<s:Body><m:{action} xmlns:m="{namespace}">{body}</m:{action}></s:Body></s:Envelope>')
    raw, _ = http_bytes(url, connection, method="POST", body=envelope.encode(),
                        headers={"Content-Type": f'application/soap+xml; charset=utf-8; action="{namespace}/{action}"'},
                        limit=1_000_000)
    if b"<!DOCTYPE" in raw or b"<!ENTITY" in raw:
        raise AdapterError("invalid_response")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        raise AdapterError("invalid_response") from None
    if root.find(f".//{{{_SOAP}}}Fault") is not None:
        # SOAP fault text is not returned: cameras may echo the request/token.
        raise AdapterError("credentials_required" if any("NotAuthorized" in (element.text or "") for element in root.iter()) else "unsupported")
    return root


def _media(connection: dict, device: dict) -> tuple[str, str]:
    base = str(connection.get("onvif_url") or device.get("onvif_url") or f"{endpoint(connection, device)}/onvif/device_service")
    checked_url(base)
    root = _soap(base, connection, _DEVICE, "GetCapabilities", "<m:Category>Media</m:Category>")
    for element in root.iter():
        if element.tag.rsplit("}", 1)[-1] == "Media":
            for child in element:
                if child.tag.rsplit("}", 1)[-1] == "XAddr" and child.text:
                    return base, same_camera_host(base, child.text.strip())
    raise AdapterError("unsupported")


def list_devices(connection: dict) -> list[dict]:
    device = {"id": str(connection.get("id") or "camera"), "host": connection.get("host"), "kind": "camera"}
    if connection.get("snapshot_url"):
        checked_url(str(connection["snapshot_url"]))
        raw, mime = http_bytes(str(connection["snapshot_url"]), connection, limit=8_000_000)
        image_bytes(raw, mime)
        return [{**device, "adapter": "camera", "name": "Kamera", "channels": [{"id": "snapshot", "kind": "camera", "name": "Kamera"}]}]
    if connection.get("rtsp_url") and not connection.get("onvif_url"):
        checked_url(str(connection["rtsp_url"]), schemes=("rtsp", "rtsps"))
        _rtsp_snapshot(connection)
        return [{**device, "adapter": "camera", "name": "RTSP kamera", "protocol": "rtsp",
                 "snapshot_supported": True, "channels": [{"id": "rtsp", "kind": "camera", "name": "RTSP kamera"}]}]
    _, media_url = _media(connection, device)
    root = _soap(media_url, connection, _MEDIA, "GetProfiles")
    channels = []
    for profile in root.iter():
        if profile.tag.rsplit("}", 1)[-1] != "Profiles" or not profile.get("token"):
            continue
        name = next((child.text for child in profile if child.tag.rsplit("}", 1)[-1] == "Name"), None)
        channels.append({"id": profile.get("token"), "name": name or "Kamera", "kind": "camera"})
    if not channels:
        raise AdapterError("unsupported")
    return [{**device, "adapter": "camera", "name": "ONVIF kamera", "protocol": "onvif", "channels": channels[:8]}]


def _rtsp_snapshot(connection: dict) -> tuple[bytes, str]:
    url = checked_url(str(connection.get("rtsp_url") or ""), schemes=("rtsp", "rtsps"))
    payload = json.dumps({"url": url, "username": connection.get("username"), "password": connection.get("password")}).encode()
    if len(payload) > 16000:
        raise AdapterError("invalid_configuration")
    try:
        result = subprocess.run([sys.executable, "-m", "growasist.adapters.rtsp_worker"], input=payload,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=max(6, min(15, timeout(connection) + 6)), check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise AdapterError("snapshot_unavailable") from None
    if result.returncode == 3:
        raise AdapterError("dependency_missing")
    if result.returncode != 0 or len(result.stdout) > 8_000_000:
        raise AdapterError("snapshot_unavailable")
    return image_bytes(result.stdout, "image/jpeg")


def snapshot(device: dict, connection: dict, channel_id: str) -> tuple[bytes, str]:
    channels = {str(item.get("id") or item.get("channel_id")) for item in device.get("channels", [])}
    if channels and channel_id not in channels:
        raise AdapterError("unsupported")
    url = connection.get("snapshot_url")
    if not url:
        if connection.get("rtsp_url") and not connection.get("onvif_url"):
            return _rtsp_snapshot(connection)
        base, media_url = _media(connection, device)
        token = str(connection.get("profile_token") or channel_id)
        root = _soap(media_url, connection, _MEDIA, "GetSnapshotUri", f"<m:ProfileToken>{escape(token)}</m:ProfileToken>")
        url = next((element.text for element in root.iter() if element.tag.rsplit("}", 1)[-1] == "Uri"), None)
        if not url:
            raise AdapterError("snapshot_unavailable")
        url = same_camera_host(base, str(url).strip())
    raw, mime = http_bytes(str(url), connection, limit=8_000_000)
    return image_bytes(raw, mime)


def poll(device: dict, connection: dict) -> list[dict]:
    channels = device.get("channels") or [{"id": connection.get("profile_token") or "snapshot", "name": device.get("name") or "Kamera"}]
    result = []
    for channel in channels:
        channel_id = str(channel.get("id") or channel.get("channel_id") or "snapshot")
        try:
            snapshot(device, connection, channel_id)
            result.append(reading(device, channel_id, channel.get("name") or "Kamera", "available", kind="camera"))
        except AdapterError as exc:
            result.append(reading(device, channel_id, channel.get("name") or "Kamera", None, kind="camera",
                                  quality="unavailable", error_code=exc.code))
    return result
