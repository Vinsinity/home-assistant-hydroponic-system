"""Standalone network-device API used by the Core worker and guarded actions.

Connections contain credentials and must live in the server's protected store.
Device inventory, readings, catalogues, errors and commands never return them.
No discovery/enrolment/polling function sends an actuator command.
"""
from __future__ import annotations

from .adapters import acfreedom, camera, dreo, home_assistant, kasa, mqtt, shelly, shelly_cloud
from .adapters.common import AdapterError, reading


def connector_catalog() -> list[dict]:
    return [
        {"type": "shelly", "name": "Shelly yerel", "kinds": ["sensor", "switch"], "local": True,
         "fields": ["host", "port", "username", "password"], "credential_fields": ["password"],
         "qualification": "Gen1 HTTP ve Gen2+ RPC; cihazın döndürdüğü kanallar"},
        {"type": "shelly_cloud", "name": "Shelly Cloud (H&T Gen3 / Pilli Sensörler)", "kinds": ["sensor"], "local": False,
         "fields": ["url", "token"], "credential_fields": ["token"],
         "qualification": "Butona basmadan Shelly Cloud Auth Key üzerinden H&T Gen3 sıcaklık ve nem verisi çeker"},
        {"type": "kasa", "name": "TP-Link / Tapo / Kasa", "kinds": ["sensor", "switch"], "local": True,
         "fields": ["host", "username", "password"], "credential_fields": ["username", "password"],
         "qualification": "python-kasa tarafından tanınan model ve firmware; bazı cihazlarda hesap bilgisi gerekir"},
        {"type": "home_assistant", "name": "Home Assistant köprüsü", "kinds": ["sensor", "switch", "camera"], "local": True,
         "fields": ["url", "token", "entity_ids"], "credential_fields": ["token"],
         "qualification": "İsteğe bağlı HA sunucusundaki seçili entity'ler; cihazın yerel/bulut bağımlılığı korunur"},
        {"type": "mqtt", "name": "MQTT", "kinds": ["sensor", "switch"], "local": True,
         "fields": ["host", "port", "username", "password", "tls", "channels"], "credential_fields": ["password"],
         "qualification": "Açıkça eşlenen durum/komut topic'leri; sayısal JSON alanı veya yalın değer"},
        {"type": "camera", "name": "ONVIF / HTTP kamera", "kinds": ["camera"], "local": True,
         "fields": ["host", "onvif_url", "snapshot_url", "rtsp_url", "username", "password", "profile_token"],
         "credential_fields": ["password", "snapshot_url", "rtsp_url"],
         "qualification": "ONVIF Media1 GetSnapshotUri, HTTP JPEG/PNG/WebP veya süresi sınırlı RTSP kare alımı"},
        {"type": "dreo", "name": "Dreo (Nemlendirici / Fan)", "kinds": ["sensor", "switch"], "local": False,
         "fields": ["username", "password", "region"],
         "credential_fields": ["password"],
         "qualification": "Dreo bulut hesabı üzerinden nem okuma ve aç/kapa kontrolü"},
        {"type": "acfreedom", "name": "AC Freedom (Baymak / AUX Klima)", "kinds": ["sensor", "switch"], "local": False,
         "fields": ["username", "password", "region"],
         "credential_fields": ["password"],
         "qualification": "AC Freedom bulut hesabı üzerinden klima sıcaklık okuma ve aç/kapa kontrolü"},
    ]


def _type(device: dict, connection: dict) -> str:
    explicit = str(connection.get("type") or connection.get("adapter") or device.get("adapter") or "").lower()
    aliases = {"ha": "home_assistant", "tplink": "kasa", "tapo": "kasa", "onvif": "camera", "rtsp": "camera"}
    if explicit:
        return aliases.get(explicit, explicit)
    vendor = str(device.get("vendor") or "").lower()
    if "shelly" in vendor:
        return "shelly"
    if "tapo" in vendor or "tp-link" in vendor or "kasa" in vendor:
        return "kasa"
    return ""


_ADAPTERS = {"shelly": shelly, "shelly_cloud": shelly_cloud, "kasa": kasa, "home_assistant": home_assistant, "mqtt": mqtt, "camera": camera, "dreo": dreo, "acfreedom": acfreedom}


def _adapter(device: dict, connection: dict):
    result = _ADAPTERS.get(_type(device, connection))
    if result is None:
        raise AdapterError("unsupported")
    return result


def poll_device(device: dict, connection: dict) -> list[dict]:
    try:
        return _adapter(device, connection).poll(device, connection)
    except Exception as exc:
        code = exc.code if isinstance(exc, AdapterError) else "unavailable"
        channels = device.get("channels") or [{"id": device.get("entity_id") or "connection", "name": device.get("name") or "Bağlantı"}]
        return [reading(device, str(channel.get("id") or channel.get("channel_id") or "connection"),
                        channel.get("name") or device.get("name") or "Bağlantı", None,
                        kind=channel.get("kind") or device.get("kind") or "sensor", quality="unavailable", error_code=code)
                for channel in channels]


def list_devices(connection: dict) -> list[dict]:
    """Authenticate and enumerate configured endpoints without enrolling them."""
    try:
        adapter = _adapter({}, connection)
        if hasattr(adapter, "list_devices"):
            return adapter.list_devices(connection)
        device = {"id": str(connection.get("id") or connection.get("host") or "device"),
                  "host": str(connection.get("host") or ""), "adapter": _type({}, connection),
                  "name": str(connection.get("name") or connection.get("host") or "Cihaz")}
        measurements = adapter.poll(device, connection)
        device.update({"adapter_available": True, "verified": True,
                       "capabilities": sorted({item["kind"] for item in measurements}),
                       "channels": [{"id": item["channel_id"], "name": item["name"], "kind": item["kind"],
                                     "unit": item["unit"], "controllable": item["controllable"]} for item in measurements]})
        return [device]
    except AdapterError:
        raise
    except Exception:
        raise AdapterError("unavailable") from None


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    """Called only after Core checks enrolment, role, interlocks and confirmation."""
    if not isinstance(on, bool):
        raise AdapterError("invalid_configuration")
    try:
        adapter = _adapter(device, connection)
        if not hasattr(adapter, "set_switch"):
            raise AdapterError("unsupported")
        return adapter.set_switch(device, connection, str(channel_id), on)
    except AdapterError:
        raise
    except Exception:
        raise AdapterError("command_unconfirmed") from None


def set_control(device: dict, connection: dict, values: dict) -> dict:
    """Called only after Core checks enrolment and payload."""
    if not isinstance(values, dict) or not values:
        raise AdapterError("invalid_configuration")
    try:
        adapter = _adapter(device, connection)
        if not hasattr(adapter, "set_control"):
            raise AdapterError("unsupported")
        return adapter.set_control(device, connection, values)
    except AdapterError:
        raise
    except Exception:
        raise AdapterError("command_unconfirmed") from None


def snapshot(device: dict, connection: dict, channel_id: str = "snapshot") -> tuple[bytes, str]:
    try:
        adapter = _adapter(device, connection)
        if not hasattr(adapter, "snapshot"):
            raise AdapterError("unsupported")
        return adapter.snapshot(device, connection, str(channel_id))
    except AdapterError:
        raise
    except Exception:
        raise AdapterError("snapshot_unavailable") from None


def close_connections() -> None:
    """Release persistent MQTT subscriptions when the Core worker shuts down."""
    mqtt.close_connections()
    home_assistant.close_connections()
