"""Adapter protocol and failure checks; no real equipment is addressed."""
from __future__ import annotations

import json
import io
import base64
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
import threading
import time

import pytest

from growasist import iot
from growasist.adapters import camera, common, home_assistant, kasa, mqtt, shelly
from growasist.adapters import rtsp_worker
from growasist.discovery import NetworkDiscovery, _onvif_candidate


@pytest.fixture(autouse=True)
def clear_ha_snapshots():
    home_assistant.close_connections()
    yield
    home_assistant.close_connections()


def test_shelly_gen2_reads_real_components_and_checks_switch_result(monkeypatch):
    switch = {"output": False, "apower": 8.4, "aenergy": {"total": 1200}}
    calls = []

    def request(url, connection, **kwargs):
        calls.append((url, kwargs))
        if url.endswith("/shelly"):
            return {"gen": 3, "mac": "ABC", "app": "PlugS"}
        if url.endswith("Switch.Set"):
            switch["output"] = kwargs["data"]["on"]
            return {"was_on": False}
        return {"switch:0": switch, "temperature:0": {"tC": 24.5}, "humidity:0": {"rh": 61}}

    monkeypatch.setattr(shelly, "http_json", request)
    device = {"id": "plug", "host": "192.0.2.4", "port": 8081}
    readings = iot.poll_device(device, {"type": "shelly"})
    assert next(row for row in readings if row["channel_id"] == "switch:0.energy")["value"] == 1.2
    assert next(row for row in readings if row["channel_id"] == "humidity:0.rh")["unit"] == "%"
    assert not any("Set" in url for url, _ in calls)
    result = iot.set_switch(device, {"type": "shelly"}, "switch:0", True)
    assert result["confirmed"] and result["value"] is True
    assert all(url.startswith("http://192.0.2.4:8081/") for url, _ in calls)
    with pytest.raises(common.AdapterError, match="desteklenmiyor"):
        iot.set_switch(device, {"type": "shelly"}, "switch:99", True)


def test_shelly_gen1_sensor_invalid_is_not_reported_as_real_measurement(monkeypatch):
    monkeypatch.setattr(shelly, "http_json", lambda url, connection, **kwargs:
                        {"type": "SHHT-1", "mac": "ABC"} if url.endswith("/shelly") else
                        {"tmp": {"tC": 125, "is_valid": False}, "hum": {"value": 58, "is_valid": True},
                         "relays": [{"ison": False}], "meters": [{"power": 1.5}]})
    readings = iot.poll_device({"id": "ht", "host": "192.0.2.1"}, {"type": "shelly"})
    assert next(row for row in readings if row["channel_id"] == "tmp")["value"] is None
    assert next(row for row in readings if row["channel_id"] == "tmp")["quality"] == "invalid"
    assert next(row for row in readings if row["channel_id"] == "hum")["value"] == 58


def test_poll_never_exposes_connection_secrets_or_exception_text(monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("http://admin:super-secret@192.0.2.1/?token=private")
    monkeypatch.setattr(shelly, "poll", broken)
    result = iot.poll_device({"id": "a", "channels": [{"id": "temp", "kind": "sensor"}]},
                             {"type": "shelly", "password": "super-secret"})
    assert result[0]["quality"] == "unavailable"
    assert "super-secret" not in json.dumps(result)
    assert "private" not in json.dumps(result)
    with pytest.raises(common.AdapterError) as caught:
        iot.list_devices({"type": "shelly", "password": "super-secret"})
    assert "super-secret" not in str(caught.value)


def test_ha_discovery_preserves_only_safe_identity_and_polls_unavailable(monkeypatch):
    state = {"entity_id": "sensor.ph", "state": "6.1", "attributes":
             {"friendly_name": "pH", "unit_of_measurement": "pH", "access_token": "secret"}}
    calls = []
    def request(url, connection, **kwargs):
        calls.append((url, kwargs))
        return [state, {"entity_id": "automation.feed", "state": "on"}] if url.endswith("/api/states") else state
    monkeypatch.setattr(home_assistant, "http_json", request)
    connection = {"type": "home_assistant", "url": "http://192.0.2.8:8123", "token": "private"}
    devices = iot.list_devices(connection)
    assert len(devices) == 1 and devices[0]["entity_id"] == "sensor.ph"
    assert "secret" not in json.dumps(devices) and "private" not in json.dumps(devices)
    assert iot.poll_device(devices[0], connection)[0]["value"] == 6.1
    state["state"] = "unavailable"
    home_assistant.close_connections()
    assert iot.poll_device(devices[0], connection)[0]["quality"] == "unavailable"
    assert all(not kwargs.get("method") for _, kwargs in calls)


def test_ha_switch_only_targets_enrolled_entity(monkeypatch):
    calls = []
    def request(url, connection, **kwargs):
        calls.append((url, kwargs))
        return [] if "/services/" in url else [{"entity_id": "switch.fan", "state": "on", "attributes": {}}]
    monkeypatch.setattr(home_assistant, "http_json", request)
    device = {"id": "fan", "adapter": "home_assistant", "entity_id": "switch.fan"}
    connection = {"url": "http://192.0.2.8", "token": "secret"}
    assert iot.set_switch(device, connection, "switch.fan", True)["confirmed"]
    assert calls[0][1]["data"] == {"entity_id": "switch.fan"}
    before = len(calls)
    with pytest.raises(common.AdapterError):
        iot.set_switch(device, connection, "switch.doser", True)
    assert len(calls) == before


def test_camera_onvif_profile_and_snapshot_uris_never_escape_device_host(monkeypatch):
    requests = []
    def transport(url, connection, **kwargs):
        requests.append((url, kwargs))
        body = kwargs.get("body", b"")
        if b"GetCapabilities" in body:
            return b'<Envelope><Media><XAddr>http://192.0.2.6:8081/media</XAddr></Media></Envelope>', "application/xml"
        if b"GetProfiles" in body:
            return b'<Envelope><Profiles token="profile1"><Name>Main</Name></Profiles></Envelope>', "application/xml"
        if b"GetSnapshotUri" in body:
            return b'<Envelope><Uri>http://192.0.2.6:8082/photo.jpg</Uri></Envelope>', "application/xml"
        return b"\xff\xd8\xffphoto", "application/octet-stream"
    monkeypatch.setattr(camera, "http_bytes", transport)
    connection = {"type": "camera", "onvif_url": "http://192.0.2.6/onvif/device_service",
                  "username": "admin", "password": "camera-secret"}
    devices = iot.list_devices(connection)
    assert devices[0]["channels"][0]["id"] == "profile1"
    assert "camera-secret" not in json.dumps(devices)
    raw, mime = iot.snapshot(devices[0], connection, "profile1")
    assert raw.startswith(b"\xff\xd8\xff") and mime == "image/jpeg"
    assert any(b"PasswordDigest" in kwargs.get("body", b"") for _, kwargs in requests)
    assert all(b"camera-secret" not in kwargs.get("body", b"") for _, kwargs in requests)
    with pytest.raises(common.AdapterError):
        common.same_camera_host("http://192.0.2.6/onvif", "http://attacker.example/snapshot")


def test_camera_proxy_rejects_html_and_embedded_url_credentials():
    with pytest.raises(common.AdapterError):
        common.image_bytes(b"<html>login</html>", "image/jpeg")
    with pytest.raises(common.AdapterError):
        common.checked_url("http://admin:secret@192.0.2.1/snapshot")
    with pytest.raises(common.AdapterError):
        common._NoRedirect().redirect_request(None, None, 302, "", {}, "http://other.example/")


def test_non_finite_values_cannot_be_used_as_valid_telemetry():
    row = common.reading({"id": "a"}, "temperature", "Sıcaklık", float("nan"))
    assert row["quality"] == "invalid" and row["value"] is None


def test_onvif_discovery_accepts_only_same_host_endpoint():
    packet = b'<Envelope><ProbeMatch><Types>dn:NetworkVideoTransmitter</Types><XAddrs>http://192.0.2.7/onvif/device_service</XAddrs></ProbeMatch></Envelope>'
    item = _onvif_candidate(packet, "192.0.2.7")
    assert item["adapter"] == "camera" and item["capabilities"] == ["camera"]
    assert _onvif_candidate(packet, "192.0.2.8") is None
    assert _onvif_candidate(packet.replace(b"http://", b"http://admin:secret@"), "192.0.2.7") is None


def test_shelly_discovery_honors_mdns_endpoint_port(monkeypatch):
    calls = []
    discovery = NetworkDiscovery.__new__(NetworkDiscovery)
    monkeypatch.setattr(discovery, "_http_json", lambda host, path, port=80:
                        (calls.append((host, path, port)) or ({"gen": 2, "mac": "ABC"}, 200, {})))
    discovery._probe_shelly("192.0.2.2", 8181)
    assert calls[0][2] == 8181


class FakeMqttSession:
    def __init__(self, messages):
        self.messages = messages
        self.connected = threading.Event()
        self.connected.set()
        self.changed = threading.Event()
        self.error = ""
    def get(self, topic):
        return self.messages.get(topic)


def test_mqtt_json_mapping_stale_data_and_availability(monkeypatch):
    session = FakeMqttSession({"grow/state": (b'{"water":{"ph":6.2}}', time.monotonic(), common.now()),
                               "grow/online": (b"online", time.monotonic(), common.now())})
    monkeypatch.setattr(mqtt, "_session", lambda connection, channels: session)
    device = {"id": "mqtt", "channels": [{"id": "ph", "state_topic": "grow/state", "value_path": "water.ph",
                                           "unit": "pH", "availability_topic": "grow/online", "max_age": 30}]}
    assert iot.poll_device(device, {"type": "mqtt"})[0]["value"] == 6.2
    session.messages["grow/state"] = (b'{"water":{"ph":6.2}}', time.monotonic() - 60, common.now())
    assert iot.poll_device(device, {"type": "mqtt"})[0]["error_code"] == "stale"
    session.messages["grow/state"] = (b'{"water":{"ph":6.2}}', time.monotonic(), common.now())
    session.messages["grow/online"] = (b"offline", time.monotonic(), common.now())
    assert iot.poll_device(device, {"type": "mqtt"})[0]["quality"] == "unavailable"


def test_mqtt_command_is_not_retained_and_requires_fresh_state_confirmation(monkeypatch):
    session = FakeMqttSession({"switch/state": (b"OFF", time.monotonic(), common.now())})
    published = []
    def publish(topic, payload, qos, retain):
        published.append((topic, payload, qos, retain))
        session.messages["switch/state"] = (payload.encode(), time.monotonic(), common.now())
        return SimpleNamespace(wait_for_publish=lambda timeout: None)
    session.client = SimpleNamespace(publish=publish)
    monkeypatch.setattr(mqtt, "_session", lambda connection, channels: session)
    device = {"id": "relay", "channels": [{"id": "power", "kind": "switch", "state_topic": "switch/state",
                                            "command_topic": "switch/set"}]}
    assert iot.set_switch(device, {"type": "mqtt"}, "power", True)["confirmed"]
    assert published == [("switch/set", "ON", 1, False)]
    with pytest.raises(common.AdapterError):
        iot.set_switch(device, {"type": "mqtt"}, "unknown", True)


def test_kasa_real_feature_api_shape_and_connection_lifecycle(monkeypatch):
    library = pytest.importorskip("kasa")
    closed = []
    state = SimpleNamespace(type=library.Feature.Type.Switch, name="State", value=False, unit=None)
    async def set_value(value):
        state.value = value
    state.set_value = set_value
    async def nothing():
        pass
    async def disconnect():
        closed.append(True)
    device = SimpleNamespace(children=[], alias="Grow plug", features={"state": state,
                               "voltage": SimpleNamespace(type=library.Feature.Type.Sensor, value=230, name="Voltage", unit="V"),
                               "password": SimpleNamespace(type=library.Feature.Type.Choice, value="private")},
                               update=nothing, disconnect=disconnect)
    async def discover(host, **kwargs):
        assert host == "192.0.2.4"
        return device
    monkeypatch.setattr(library.Discover, "discover_single", discover)
    readings = iot.poll_device({"id": "plug", "host": "192.0.2.4"}, {"type": "kasa"})
    assert len(readings) == 2 and "private" not in json.dumps(readings)
    assert iot.set_switch({"id": "plug", "host": "192.0.2.4"}, {"type": "kasa"}, "main:state", True)["confirmed"]
    assert len(closed) == 2


def test_unknown_adapters_report_unsupported_and_do_not_fall_back_to_commands():
    result = iot.poll_device({"id": "x", "vendor": "Tuya"}, {})
    assert result[0]["error_code"] == "unsupported"
    with pytest.raises(common.AdapterError):
        iot.set_switch({"id": "x"}, {"type": "tuya"}, "1", True)


def test_http_transport_handles_authentication_and_rejects_redirects():
    expected = "Basic " + base64.b64encode(b"admin:fixture-password").decode()
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/redirect":
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1:1/leak")
                self.end_headers()
                return
            if self.headers.get("Authorization") != expected:
                self.send_response(401)
                self.send_header("WWW-Authenticate", 'Basic realm="camera"')
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"temperature":24.5}')
        def log_message(self, *args):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    connection = {"username": "admin", "password": "fixture-password"}
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        assert common.http_json(url + "/status", connection)["temperature"] == 24.5
        with pytest.raises(common.AdapterError):
            common.http_bytes(url + "/redirect", {"token": "fixture-token"})
    finally:
        server.shutdown()
        server.server_close()


def test_shelly_sha256_digest_works_on_supported_python_versions():
    from urllib.request import parse_http_list, parse_keqv_list
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            header = self.headers.get("Authorization", "")
            valid = False
            if header.startswith("Digest "):
                fields = parse_keqv_list(parse_http_list(header[7:]))
                digest = lambda value: hashlib.sha256(value.encode()).hexdigest()
                expected = digest(f"{digest('admin:shelly:fixture-password')}:fixture-nonce:{fields['nc']}:{fields['cnonce']}:auth:{digest('GET:/status')}")
                valid = fields.get("response") == expected and fields.get("algorithm") == "SHA-256"
            if not valid:
                self.send_response(401)
                self.send_header("WWW-Authenticate", 'Digest realm="shelly",nonce="fixture-nonce",qop="auth",algorithm="SHA-256"')
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"output":false}')
        def log_message(self, *args):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        result = common.http_json(f"http://127.0.0.1:{server.server_port}/status", {"username": "admin", "password": "fixture-password"})
        assert result == {"output": False}
    finally:
        server.shutdown()
        server.server_close()


def test_rtsp_snapshot_credentials_use_stdin_not_process_arguments(monkeypatch):
    seen = []
    def run(arguments, **kwargs):
        seen.append((arguments, kwargs))
        return SimpleNamespace(returncode=0, stdout=b"\xff\xd8\xffjpeg")
    monkeypatch.setattr(camera.subprocess, "run", run)
    raw, mime = camera._rtsp_snapshot({"rtsp_url": "rtsp://192.0.2.9/live", "username": "admin", "password": "secret-camera"})
    assert mime == "image/jpeg"
    assert "secret-camera" not in str(seen[0][0])
    assert "rtsp://" not in str(seen[0][0])
    assert json.loads(seen[0][1]["input"])["password"] == "secret-camera"
    assert 6 <= seen[0][1]["timeout"] <= 15


def test_rtsp_worker_encodes_real_jpeg_and_emits_no_credentials(monkeypatch):
    av = pytest.importorskip("av")
    original_open = av.open
    frame = av.VideoFrame(16, 16, "rgb24")
    frame.planes[0].update(bytes(frame.planes[0].buffer_size))
    class FakeSource:
        streams = SimpleNamespace(video=[SimpleNamespace(width=16, height=16)])
        def __enter__(self):
            return self
        def __exit__(self, *args):
            pass
        def decode(self, **kwargs):
            return iter([frame])
    def open_source(value, *args, **kwargs):
        if isinstance(value, str) and value.startswith("rtsp:"):
            assert "admin:fixture-password@" in value
            return FakeSource()
        return original_open(value, *args, **kwargs)
    monkeypatch.setattr(av, "open", open_source)
    payload = json.dumps({"url": "rtsp://192.0.2.9/live", "username": "admin", "password": "fixture-password"}).encode()
    output = io.BytesIO()
    monkeypatch.setattr(rtsp_worker.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(payload)))
    monkeypatch.setattr(rtsp_worker.sys, "stdout", SimpleNamespace(buffer=output))
    assert rtsp_worker.main() == 0
    assert output.getvalue().startswith(b"\xff\xd8\xff")
    assert b"fixture-password" not in output.getvalue()


def test_ha_concurrent_entity_reads_share_one_server_request(monkeypatch):
    requests = []
    def transport(url, connection, **kwargs):
        requests.append(url)
        time.sleep(0.03)
        return [{"entity_id": f"sensor.water_{index}", "state": str(index), "attributes": {"access_token": "never-cache-this"}}
                for index in range(100)]
    monkeypatch.setattr(home_assistant, "http_json", transport)
    connection = {"type": "home_assistant", "url": "http://192.0.2.80:8123", "token": "concurrent-secret"}
    def poll(index):
        return iot.poll_device({"id": str(index), "entity_id": f"sensor.water_{index}"}, connection)[0]
    with ThreadPoolExecutor(max_workers=16) as pool:
        rows = list(pool.map(poll, range(100)))
    assert len(requests) == 1 and requests[0].endswith("/api/states")
    assert [row["value"] for row in rows] == list(range(100))
    assert "never-cache-this" not in repr([entry.states for entry in home_assistant._SNAPSHOTS.values()])
    assert all(len(key) == 64 for key in home_assistant._SNAPSHOTS)
    assert "concurrent-secret" not in repr(home_assistant._SNAPSHOTS)


def test_ha_failure_cache_bounds_disconnected_server_work_for_all_entities(monkeypatch):
    requests = []
    def transport(url, connection, **kwargs):
        requests.append(url)
        time.sleep(0.03)
        raise RuntimeError("timeout at http://admin:private-key@192.0.2.80")
    monkeypatch.setattr(home_assistant, "http_json", transport)
    connection = {"type": "home_assistant", "url": "http://192.0.2.80:8123", "token": "private-key"}
    with ThreadPoolExecutor(max_workers=16) as pool:
        rows = list(pool.map(lambda index: iot.poll_device({"id": str(index), "entity_id": f"sensor.water_{index}"}, connection), range(100)))
    assert len(requests) == 1
    assert all(group[0]["quality"] == "unavailable" for group in rows)
    assert "private-key" not in json.dumps(rows)


def test_ha_credentials_are_part_of_cache_identity_and_clear_releases_cache(monkeypatch):
    requests = []
    def transport(url, connection, **kwargs):
        requests.append(connection["token"])
        return [{"entity_id": "sensor.water", "state": "1" if connection["token"] == "first" else "2"}]
    monkeypatch.setattr(home_assistant, "http_json", transport)
    device = {"id": "ha", "entity_id": "sensor.water"}
    first = {"type": "home_assistant", "url": "http://192.0.2.80", "token": "first"}
    second = {**first, "token": "second"}
    assert iot.poll_device(device, first)[0]["value"] == 1
    assert iot.poll_device(device, second)[0]["value"] == 2
    assert requests == ["first", "second"]
    iot.close_connections()
    assert not home_assistant._SNAPSHOTS


def test_ha_switch_verification_bypasses_cached_state(monkeypatch):
    state = {"entity_id": "switch.fan", "state": "off"}
    requests = []
    def transport(url, connection, **kwargs):
        requests.append(url)
        if "/services/" in url:
            state["state"] = "on"
            return []
        return [dict(state)]
    monkeypatch.setattr(home_assistant, "http_json", transport)
    connection = {"type": "home_assistant", "url": "http://192.0.2.81", "token": "secret"}
    device = {"id": "fan", "entity_id": "switch.fan"}
    assert iot.poll_device(device, connection)[0]["value"] is False
    assert iot.set_switch(device, connection, "switch.fan", True)["confirmed"]
    assert sum(url.endswith("/api/states") for url in requests) == 2


def test_ha_failure_cache_expires_and_resumes_real_readings(monkeypatch):
    failures = [True]
    requests = []
    def transport(url, connection, **kwargs):
        requests.append(url)
        if failures[0]:
            raise common.AdapterError("unavailable")
        return [{"entity_id": "sensor.water", "state": "22.8"}]
    monkeypatch.setattr(home_assistant, "http_json", transport)
    connection = {"type": "home_assistant", "url": "http://192.0.2.82", "token": "secret"}
    device = {"id": "water", "entity_id": "sensor.water"}
    assert iot.poll_device(device, connection)[0]["quality"] == "unavailable"
    failures[0] = False
    assert iot.poll_device(device, connection)[0]["quality"] == "unavailable"
    assert len(requests) == 1
    for entry in home_assistant._SNAPSHOTS.values():
        entry.expires = 0
    assert iot.poll_device(device, connection)[0]["value"] == 22.8
    assert len(requests) == 2
