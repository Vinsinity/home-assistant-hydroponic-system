"""Persistent MQTT subscriptions for explicitly mapped sensor/switch topics."""
from __future__ import annotations

import atexit
import hashlib
import json
import threading
import time

from .common import AdapterError, now, reading, timeout


def _topic(value: object) -> str:
    topic = str(value or "")
    if not topic or any(char in topic for char in ("#", "+", "\x00")) or len(topic.encode()) > 1024:
        raise AdapterError("invalid_configuration")
    return topic


def _channels(device: dict, connection: dict) -> list[dict]:
    channels = device.get("channels") or connection.get("channels") or []
    if not isinstance(channels, list) or not 1 <= len(channels) <= 128:
        raise AdapterError("invalid_configuration")
    ids = set()
    for channel in channels:
        if not isinstance(channel, dict):
            raise AdapterError("invalid_configuration")
        key = str(channel.get("id") or channel.get("channel_id") or "")
        if not key or key in ids or channel.get("kind", "sensor") not in ("sensor", "switch"):
            raise AdapterError("invalid_configuration")
        ids.add(key)
        _topic(channel.get("state_topic"))
        for field in ("command_topic", "availability_topic"):
            if channel.get(field):
                _topic(channel[field])
    return channels


class _Session:
    def __init__(self, connection: dict, channels: list[dict]) -> None:
        try:
            import paho.mqtt.client as mqtt
        except ImportError:
            raise AdapterError("dependency_missing") from None
        self.messages: dict[str, tuple[bytes, float, str]] = {}
        self.lock = threading.Lock()
        self.changed = threading.Event()
        self.connected = threading.Event()
        self.error = "unavailable"
        self.topics = {_topic(channel["state_topic"]) for channel in channels}
        self.topics.update(_topic(channel["availability_topic"]) for channel in channels if channel.get("availability_topic"))
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        if connection.get("username") or connection.get("password"):
            self.client.username_pw_set(str(connection.get("username") or ""), str(connection.get("password") or ""))
        if connection.get("tls"):
            self.client.tls_set()  # Default CA verification; no insecure downgrade.
        self.client.on_connect = self._connect
        self.client.on_disconnect = self._disconnect
        self.client.on_message = self._message
        self.client.reconnect_delay_set(min_delay=1, max_delay=30)
        try:
            host = str(connection.get("host") or "")
            port = int(connection.get("port") or (8883 if connection.get("tls") else 1883))
            if not host or any(char in host for char in "/@?#") or not 1 <= port <= 65535:
                raise ValueError
            self.client.connect_async(host, port, keepalive=30)
            self.client.loop_start()
        except (OSError, ValueError):
            raise AdapterError("invalid_configuration") from None

    def _connect(self, client, userdata, flags, reason_code, properties):
        if reason_code == 0:
            self.error = ""
            client.subscribe([(topic, 1) for topic in self.topics])
            self.connected.set()
        else:
            self.error = "credentials_required" if getattr(reason_code, "value", 0) in (4, 5, 134, 135) else "unavailable"
            self.connected.clear()
        self.changed.set()

    def _disconnect(self, client, userdata, flags, reason_code, properties):
        self.connected.clear()
        self.error = "unavailable"
        self.changed.set()

    def _message(self, client, userdata, message):
        if message.topic not in self.topics or len(message.payload) > 65536:
            return
        with self.lock:
            self.messages[message.topic] = (bytes(message.payload), time.monotonic(), now())
        self.changed.set()

    def get(self, topic: str):
        with self.lock:
            return self.messages.get(topic)

    def close(self):
        self.client.disconnect()
        self.client.loop_stop()


_SESSIONS: dict[str, _Session] = {}
_LOCK = threading.Lock()


def _session(connection: dict, channels: list[dict]) -> _Session:
    # Credentials enter only a one-way, process-local key, never diagnostics.
    key = hashlib.sha256(json.dumps({"connection": connection, "channels": channels}, sort_keys=True).encode()).hexdigest()
    with _LOCK:
        if key not in _SESSIONS:
            if len(_SESSIONS) >= 16:
                old = _SESSIONS.pop(next(iter(_SESSIONS)))
                old.close()
            _SESSIONS[key] = _Session(connection, channels)
        session = _SESSIONS[key]
    if not session.connected.is_set():
        session.changed.wait(min(timeout(connection), 2))
    return session


def close_connections() -> None:
    with _LOCK:
        sessions = list(_SESSIONS.values())
        _SESSIONS.clear()
    for session in sessions:
        session.close()


atexit.register(close_connections)


def _value(payload: bytes, channel: dict):
    try:
        value = payload.decode("utf-8")
        path = str(channel.get("value_path") or "")
        if path:
            value = json.loads(value)
            for part in path.split("."):
                value = value[int(part)] if isinstance(value, list) else value[part]
        if channel.get("kind") == "switch":
            if value == channel.get("payload_on", "ON") or value is True:
                return True
            if value == channel.get("payload_off", "OFF") or value is False:
                return False
            raise ValueError
        if isinstance(value, bool):
            return value
        return float(value)
    except (UnicodeDecodeError, ValueError, KeyError, TypeError, IndexError):
        raise AdapterError("invalid_response") from None


def poll(device: dict, connection: dict) -> list[dict]:
    channels = _channels(device, connection)
    session = _session(connection, channels)
    result = []
    # On first connection give retained/subsequent state a bounded opportunity.
    deadline = time.monotonic() + min(timeout(connection), 1)
    while session.connected.is_set() and any(session.get(channel["state_topic"]) is None for channel in channels) and time.monotonic() < deadline:
        session.changed.clear()
        session.changed.wait(max(0, deadline - time.monotonic()))
    for channel in channels:
        key = str(channel.get("id") or channel.get("channel_id"))
        kind = channel.get("kind", "sensor")
        age_limit = max(5, min(86400, float(channel.get("max_age", 300))))
        value, code, observed = None, "", now()
        try:
            if not session.connected.is_set():
                raise AdapterError(session.error or "unavailable")
            message = session.get(channel["state_topic"])
            if message is None:
                raise AdapterError("stale")
            payload, received, observed = message
            if time.monotonic() - received > age_limit:
                raise AdapterError("stale")
            if channel.get("availability_topic"):
                availability = session.get(channel["availability_topic"])
                expected = str(channel.get("payload_available", "online")).encode()
                if not availability or availability[0] != expected:
                    raise AdapterError("unavailable")
            value = _value(payload, channel)
        except AdapterError as exc:
            code = exc.code
        item = reading(
            device,
            key,
            channel.get("name") or key,
            value,
            unit=channel.get("unit", ""),
            kind=kind,
            controllable=kind == "switch" and bool(channel.get("command_topic")),
            quality="invalid" if code == "invalid_response" else "stale" if code == "stale" else "unavailable" if code else "valid",
            error_code=code,
            observed_at=observed,
        )
        item["stale_after_seconds"] = int(age_limit)
        result.append(item)
    return result


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    channels = _channels(device, connection)
    channel = next((item for item in channels if str(item.get("id") or item.get("channel_id")) == channel_id), None)
    if not channel or channel.get("kind") != "switch" or not channel.get("command_topic"):
        raise AdapterError("unsupported")
    session = _session(connection, channels)
    if not session.connected.is_set():
        raise AdapterError(session.error or "unavailable")
    sent = time.monotonic()
    payload = channel.get("payload_on", "ON") if on else channel.get("payload_off", "OFF")
    if not isinstance(payload, (str, int, float, bool)):
        raise AdapterError("invalid_configuration")
    message = session.client.publish(channel["command_topic"], str(payload), qos=1, retain=False)
    try:
        message.wait_for_publish(timeout=timeout(connection))
    except (ValueError, RuntimeError):
        raise AdapterError("command_unconfirmed") from None
    deadline = time.monotonic() + timeout(connection)
    while time.monotonic() < deadline:
        session.changed.clear()
        state = session.get(channel["state_topic"])
        if state and state[1] >= sent and _value(state[0], channel) is on:
            return {"ok": True, "confirmed": True, "channel_id": channel_id, "value": on}
        session.changed.wait(max(0, deadline - time.monotonic()))
    raise AdapterError("command_unconfirmed")


def list_devices(connection: dict) -> list[dict]:
    channels = _channels({}, connection)
    session = _session(connection, channels)
    if not session.connected.is_set():
        raise AdapterError(session.error or "unavailable")
    return [{"id": str(connection.get("id") or "mqtt"), "name": str(connection.get("name") or "MQTT cihazı"),
             "adapter": "mqtt", "vendor": "MQTT", "adapter_available": True,
             "channels": [{key: channel[key] for key in ("id", "name", "kind", "unit", "state_topic", "value_path",
                           "command_topic", "payload_on", "payload_off", "availability_topic", "payload_available", "max_age") if key in channel}
                          for channel in channels]}]
