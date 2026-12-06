"""Real local HTTP boundaries for the feature layer; hardware is never used."""
from __future__ import annotations

import base64
from datetime import datetime
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from threading import Thread
from unittest.mock import Mock

import pytest

from growasist.server import build_handler
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore


TOKEN = "feature-http-fixture-token"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr8sAAAAASUVORK5CYII=")


def test_only_single_growing_area_settings_can_be_changed(feature_http):
    _, service = feature_http
    original = service.bootstrap()['growing_area']
    payload = {'name': 'Çadırım', 'growing': {'growing_method': 'DWC',
               'growing_medium': 'Expanded clay', 'working_volume_l': 80}}
    path = '/api/v1/settings/growing-area'
    assert request(feature_http, 'POST', path, payload, authorized=False)[0] == 401
    assert service.bootstrap()['growing_area'] == original
    assert request(feature_http, 'POST', path, payload)[0] == 200
    saved = service.bootstrap()['growing_area']
    assert saved['id'] == original['id'] and saved['environment_id'] == original['environment_id']
    assert saved['name'] == 'Çadırım' and saved['growing']['working_volume_l'] == 80
    assert request(feature_http, 'POST', path, {'id': 'another_tent'})[0] == 400
    for retired in ('tracking/areas/save', 'tracking/areas/select',
                    'tracking/environments/save', 'tracking/environments/select',
                    'tracking/circuits/save', 'telemetry/bind', 'system-profile'):
        assert request(feature_http, 'POST', '/api/v1/' + retired, {})[0] == 404
    assert service.bootstrap()['growing_area'] == saved


def test_notebook_http_auth_scope_and_retry(feature_http):
    _, service = feature_http
    area = service.bootstrap()['growing_area']
    payload = {'request_id': 'http_notebook', 'area_id': area['id'],
        'environment_id': area['environment_id'], 'note': 'HTTP journal',
        'measurements': {'ph': 6}, 'photo': {'data': base64.b64encode(PNG).decode()}}
    status, _, _ = request(feature_http, 'POST', '/api/v1/journal/notebook', payload, authorized=False)
    assert status == 401
    status, _, first = request(feature_http, 'POST', '/api/v1/journal/notebook', payload)
    assert status == 200
    status, _, retry = request(feature_http, 'POST', '/api/v1/journal/notebook', payload)
    assert status == 200 and json.loads(retry) == json.loads(first)
    assert len(service.media.list()) == 1


def test_chart_assets_are_public_but_readings_require_auth(feature_http):
    from pathlib import Path
    assets_dir = Path(__file__).resolve().parent.parent / "growasist" / "web_v2" / "assets"
    public_assets = [p.name for p in assets_dir.iterdir() if p.suffix in {".js", ".css"}]
    assert public_assets
    for asset in public_assets:
        status, _, content = request(feature_http, 'GET', '/assets/' + asset, authorized=False)
        assert status == 200 and content
    path = '/api/v1/telemetry/chart?device_id=missing&channel_id=ec&hours=720'
    assert request(feature_http, 'GET', path, authorized=False)[0] == 401
    status, _, content = request(feature_http, 'GET', path)
    assert status == 200 and json.loads(content)['summary']['count'] == 0
    assert request(feature_http, 'GET', path.replace('hours=720', 'hours=nan'))[0] == 400


@pytest.fixture
def feature_http(tmp_path):
    store = GrowAsistStore(tmp_path / "growasist.db")
    service = GrowAsistService(store)
    server = ThreadingHTTPServer(("127.0.0.1", 0), build_handler(store, TOKEN, service))
    server.daemon_threads = True
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server.server_address, service
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def request(fixture, method, path, payload=None, *, authorized=True, headers=None, raw=None):
    address, _ = fixture
    outgoing = dict(headers or {})
    if authorized:
        outgoing["Authorization"] = f"Bearer {TOKEN}"
    body = raw
    if payload is not None:
        body = json.dumps(payload).encode()
        outgoing["Content-Type"] = "application/json"
    connection = HTTPConnection(*address, timeout=4)
    try:
        connection.request(method, path, body=body, headers=outgoing)
        response = connection.getresponse()
        return response.status, response.headers, response.read()
    finally:
        connection.close()


def start_grow(service):
    return service.start_cultivation({
        "cultivation_id": "http_grow", "name": "HTTP fixture", "plant_id": "cannabis",
        "growth_type": "photoperiod",
        "grow_profile_id": "photoperiod_18_12", "start_date": datetime.now().date().isoformat(),
        "plant_count": 1, "growing_method": "RDWC", "growing_medium": "Expanded clay",
    })


@pytest.mark.parametrize("path", [
    "/api/v1/bootstrap", "/api/v1/telemetry/latest", "/api/v1/telemetry/history",
    "/api/v1/telemetry/summary", "/api/v1/connections", "/api/v1/media",
    "/api/v1/camera/snapshot", "/api/v1/tracking", "/api/v1/telemetry/chart",
])
def test_feature_reads_require_authentication(feature_http, path):
    status, headers, body = request(feature_http, "GET", path, authorized=False)
    assert status == 401
    assert headers["Cache-Control"] == "no-store"
    assert TOKEN.encode() not in body


def test_mutation_authorization_precedes_body_and_operation(feature_http, monkeypatch):
    _, service = feature_http
    calls = []
    monkeypatch.setattr(service, "save_connection", lambda payload: calls.append(payload))
    status, _, _ = request(feature_http, "POST", "/api/v1/connections/save",
                           {"type": "shelly", "host": "192.0.2.3"}, authorized=False)
    assert status == 401 and calls == []


def test_retired_probe_setup_rejects_stale_clients_without_masking_readings(feature_http):
    _, service = feature_http
    service.update_hardware({"device_assignments": [{"address": 99, "driver": "atlas_ph", "name": "pH"}]})
    service.telemetry.record([{"device_id": "i2c_1_63", "channel_id": "ph", "value": 6.7}])
    path = "/api/v1/telemetry/probe-setup"
    payload = {"device_id": "i2c_1_63", "status": "disconnected"}
    assert request(feature_http, "POST", path, payload, authorized=False)[0] == 401
    assert request(feature_http, "POST", path, payload)[0] == 400
    status, _, body = request(feature_http, "GET", "/api/v1/telemetry/latest")
    assert status == 200
    reading = json.loads(body)["readings"][0]
    assert reading["quality"] == "valid" and reading["value"] == 6.7
    assert "operator_setup" not in reading.get("metadata", {})


@pytest.mark.parametrize("method,path", [("GET", "/api/v1/connections"), ("POST", "/api/v1/connections/save")])
def test_malformed_non_ascii_token_is_unauthorized_not_a_server_failure(feature_http, method, path):
    status, _, _ = request(feature_http, method, path, {} if method == "POST" else None,
                           authorized=False, headers={"Authorization": "Bearer yanl\u0131s\u015f".encode("utf-8").decode("latin1")})
    assert status == 401


def test_connection_save_returns_result_wrapper_and_never_returns_credentials(feature_http, monkeypatch):
    _, service = feature_http
    status, _, body = request(feature_http, "POST", "/api/v1/connections/save", {
        "type": "home_assistant", "url": "http://192.0.2.10:8123", "token": "fixture-ha-secret", "name": "HA",
    })
    assert status == 200
    saved = json.loads(body)
    assert saved["ok"] is True and saved["result"]["token_configured"] is True
    assert "fixture-ha-secret" not in body.decode()
    connection_id = saved["result"]["id"]
    assert service.connections.get(connection_id)["token"] == "fixture-ha-secret"
    for path in ("/api/v1/bootstrap", "/api/v1/connections"):
        status, _, body = request(feature_http, "GET", path)
        assert status == 200 and b"fixture-ha-secret" not in body
    def failed_adapter(_connection):
        raise RuntimeError("http://admin:fixture-ha-secret@192.0.2.10/?token=fixture-ha-secret")
    monkeypatch.setattr("growasist.iot.list_devices", failed_adapter)
    status, _, body = request(feature_http, "POST", "/api/v1/connections/discover", {"connection_id": connection_id})
    assert status == 400 and b"fixture-ha-secret" not in body


@pytest.mark.parametrize("path,limit", [
    ("/api/v1/connections/save", 1_048_576),
    ("/api/v1/media/upload", 12 * 1024 * 1024),
])
def test_oversized_body_is_rejected_before_reading_or_writing(feature_http, path, limit):
    _, service = feature_http
    before = service.store.health()["revision_count"]
    status, _, body = request(feature_http, "POST", path, headers={"Content-Length": str(limit + 1)}, raw=b"")
    assert status == 400 and "çok büyük" in body.decode()
    assert service.store.health()["revision_count"] == before
    assert service.connections.list() == [] and service.media.list() == []


@pytest.mark.parametrize("raw", [b"[]", b"null", b"{", b'"text"'])
def test_feature_mutations_require_a_json_object(feature_http, raw):
    status, _, _ = request(feature_http, "POST", "/api/v1/connections/save", raw=raw,
                           headers={"Content-Type": "application/json"})
    assert status == 400


def test_live_readings_are_empty_until_measured_and_preserve_invalid_channel(feature_http, monkeypatch):
    _, service = feature_http
    status, _, body = request(feature_http, "GET", "/api/v1/telemetry/latest")
    assert status == 200 and json.loads(body)["readings"] == []
    connection = service.save_connection({"type": "shelly", "host": "192.0.2.22"})
    state = service.store.load_state()
    state["device_registry"]["devices"]["water"] = {"id": "water", "connection_id": connection["id"],
                                                        "channels": [{"id": "temperature", "kind": "sensor"}]}
    service.store.save_state(state)
    sample = {"device_id": "water", "channel_id": "temperature", "name": "Su sıcaklığı", "unit": "°C",
              "kind": "sensor", "value": -1023, "quality": "invalid", "error": "Prob geçersiz"}
    monkeypatch.setattr("growasist.iot.poll_device", lambda *_: [dict(sample)])
    status, _, body = request(feature_http, "POST", "/api/v1/telemetry/refresh", {})
    assert status == 200 and json.loads(body)["ok"] is True
    _, _, body = request(feature_http, "GET", "/api/v1/telemetry/latest")
    row = json.loads(body)["readings"][0]
    assert row["channel_id"] == "temperature" and row["quality"] == "invalid" and row["value"] is None
    sample.update(value=22.8, quality="valid", error="")
    request(feature_http, "POST", "/api/v1/telemetry/refresh", {})
    _, _, body = request(feature_http, "GET", "/api/v1/telemetry/latest")
    assert json.loads(body)["readings"][0]["value"] == 22.8
    def lost_device(*_):
        raise RuntimeError("private-device-password")
    monkeypatch.setattr("growasist.iot.poll_device", lost_device)
    request(feature_http, "POST", "/api/v1/telemetry/refresh", {})
    _, _, body = request(feature_http, "GET", "/api/v1/telemetry/latest")
    row = json.loads(body)["readings"][0]
    assert row["value"] is None and row["quality"] == "unavailable"
    assert b"private-device-password" not in body


def test_uploaded_photo_is_private_durable_media_and_browser_can_display_blobs(feature_http):
    _, service = feature_http
    grow = start_grow(service)
    status, _, body = request(feature_http, "POST", "/api/v1/media/upload", {
        "cultivation_id": grow["id"], "data": base64.b64encode(PNG).decode(), "note": "İlk yaprak",
    })
    assert status == 200
    photo = json.loads(body)["result"]
    assert "filename" not in photo
    path = f"/api/v1/media/{photo['id']}"
    assert request(feature_http, "GET", path, authorized=False)[0] == 401
    status, headers, raw = request(feature_http, "GET", path)
    assert status == 200 and raw == PNG and headers["Content-Type"] == "image/png"
    assert headers["Cache-Control"] == "no-store"
    _, page_headers, _ = request(feature_http, "GET", "/", authorized=False)
    image_policy = next(part for part in page_headers["Content-Security-Policy"].split(";") if part.strip().startswith("img-src"))
    assert "blob:" in image_policy
    status, _, body = request(feature_http, "GET", "/api/v1/media/..%2Fgrowasist.db")
    assert status == 400
    assert any(event.get("data", {}).get("media_id") == photo["id"] for event in service.store.load_state()["events"])


def test_camera_requires_authentication_and_proxy_errors_do_not_expose_uris(feature_http, monkeypatch):
    _, service = feature_http
    connection = service.save_connection({"type": "camera", "host": "192.0.2.33", "password": "camera-private"})
    state = service.store.load_state()
    state["device_registry"]["devices"]["camera"] = {"id": "camera", "connection_id": connection["id"],
                                                         "channels": [{"id": "profile1", "kind": "camera"}]}
    service.store.save_state(state)
    calls = []
    monkeypatch.setattr("growasist.iot.snapshot", lambda *args: calls.append(args) or (PNG, "image/png"))
    path = "/api/v1/camera/snapshot?device_id=camera&channel_id=profile1"
    assert request(feature_http, "GET", path, authorized=False)[0] == 401 and calls == []
    status, headers, raw = request(feature_http, "GET", path)
    assert status == 200 and raw == PNG and headers["Content-Type"] == "image/png"
    assert len(calls) == 1 and calls[0][2] == "profile1"
    def failed_snapshot(*args):
        raise RuntimeError("rtsp://admin:camera-private@192.0.2.33/live")
    monkeypatch.setattr("growasist.iot.snapshot", failed_snapshot)
    status, _, body = request(feature_http, "GET", path)
    assert status == 400 and b"camera-private" not in body and b"rtsp://" not in body


PUMP_RUN_PATH = "/api/v1/dosing/atlas/calibration/run"
PUMP_COMPLETE_PATH = "/api/v1/dosing/atlas/calibration/complete"


@pytest.fixture
def calibration_gateway(feature_http, monkeypatch):
    """Only the HTTP/service contract runs; no I2C gateway can be constructed."""
    _, service = feature_http
    assignment = {"address": 103, "driver": "atlas_pmp", "name": "Fixture pump"}
    state = service.store.load_state()
    state["hardware"].update(i2c_bus=7, device_assignments=[assignment])
    service.store.save_state(state)
    gateway = Mock()
    gateway.run_atlas_pump_calibration.return_value = {
        "device_id": "i2c_7_67", "model": "PMP", "run_token": "fixture-one-use-run",
        "mode": "volume_time", "requested_volume_ml": 10, "seconds": 30,
        "stopped": True, "measured_volume_min_ml": 5, "measured_volume_max_ml": 15,
        "expires_after_seconds": 900,
    }
    gateway.complete_atlas_pump_calibration.return_value = {
        "device_id": "i2c_7_67", "model": "PMP", "mode": "volume_time",
        "measured_volume_ml": 9.75, "calibration_status": "?Cal,2",
        "calibration_state": "calibrated", "stopped": True,
    }
    factory = Mock(return_value=gateway)
    monkeypatch.setattr("growasist.features.I2CHardwareGateway", factory)
    return factory, gateway, assignment


def calibration_payload(**overrides):
    return {"address": 103, "confirmed": True, "water_only": True, "tubing_ready": True,
            "request_id": "fixture-calibration-request", **overrides}


def receipt_status(service, request_id="fixture-calibration-request"):
    with service.telemetry.connection() as db:
        row = db.execute("SELECT status FROM command_receipts WHERE id=?", (request_id,)).fetchone()
    return row["status"] if row else None


@pytest.mark.parametrize("path", [PUMP_RUN_PATH, PUMP_COMPLETE_PATH])
def test_atlas_calibration_http_requires_auth_before_gateway(feature_http, calibration_gateway, path):
    factory, _, _ = calibration_gateway
    assert request(feature_http, "POST", path, calibration_payload(), authorized=False)[0] == 401
    factory.assert_not_called()


@pytest.mark.parametrize("field", ["confirmed", "water_only", "tubing_ready"])
@pytest.mark.parametrize("value", [None, False, 1, "true"])
def test_atlas_calibration_requires_three_literal_confirmations(feature_http, calibration_gateway, field, value):
    factory, _, _ = calibration_gateway
    status, _, _ = request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload(**{field: value}))
    assert status == 400
    factory.assert_not_called()


@pytest.mark.parametrize("request_id", [None, "", "x" * 97])
def test_atlas_calibration_requires_bounded_replay_identity(feature_http, calibration_gateway, request_id):
    factory, _, _ = calibration_gateway
    status, _, _ = request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload(request_id=request_id))
    assert status == 400
    factory.assert_not_called()


def test_atlas_calibration_forwards_saved_hardware_and_wraps_receipt_for_ui(feature_http, calibration_gateway):
    _, service = feature_http
    factory, gateway, assignment = calibration_gateway
    # Client-provided bus, model, volume and duration cannot override the qualified trial.
    status, _, body = request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload(
        i2c_bus=99, assignment={"address": 12, "driver": "atlas_pmp_l"}, volume_ml=1000, seconds=999,
    ))
    assert status == 200
    assert json.loads(body) == {"ok": True, "result": gateway.run_atlas_pump_calibration.return_value}
    factory.assert_called_once_with(7)
    gateway.run_atlas_pump_calibration.assert_called_once_with(
        assignment, confirmed=True, water_only=True, tubing_ready=True,
    )
    assert receipt_status(service) == "completed"
    assert request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload())[0] == 400
    # A process/service restart cannot erase the physical-command replay guard.
    restarted = GrowAsistService(GrowAsistStore(service.store.database_path))
    with pytest.raises(ValueError, match="tekrar çalıştırılmadı"):
        restarted.run_atlas_pump_calibration(calibration_payload())
    assert gateway.run_atlas_pump_calibration.call_count == 1


def test_atlas_calibration_pending_receipt_blocks_concurrent_retry(feature_http, calibration_gateway):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    _, service = feature_http
    _, gateway, _ = calibration_gateway
    entered, release = Event(), Event()
    result = gateway.run_atlas_pump_calibration.return_value

    def in_progress(*args, **kwargs):
        entered.set()
        assert release.wait(3), "Test did not release the mocked trial"
        return result

    gateway.run_atlas_pump_calibration.side_effect = in_progress
    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(request, feature_http, "POST", PUMP_RUN_PATH, calibration_payload())
        try:
            assert entered.wait(2)
            assert receipt_status(service) == "pending"
            assert request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload())[0] == 400
        finally:
            release.set()
        assert first.result(timeout=3)[0] == 200
    assert gateway.run_atlas_pump_calibration.call_count == 1
    assert receipt_status(service) == "completed"


def test_atlas_calibration_uncertain_failure_cannot_repeat_physical_trial(feature_http, calibration_gateway):
    _, service = feature_http
    _, gateway, _ = calibration_gateway
    gateway.run_atlas_pump_calibration.side_effect = RuntimeError("Fixture communication interrupted")
    assert request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload())[0] == 500
    assert receipt_status(service) == "failed_or_uncertain"
    assert request(feature_http, "POST", PUMP_RUN_PATH, calibration_payload())[0] == 400
    assert gateway.run_atlas_pump_calibration.call_count == 1


@pytest.mark.parametrize("confirmed", [None, False, 1, "true"])
def test_atlas_calibration_completion_requires_literal_confirmation(feature_http, calibration_gateway, confirmed):
    factory, _, _ = calibration_gateway
    status, _, _ = request(feature_http, "POST", PUMP_COMPLETE_PATH, {
        "address": 103, "run_token": "fixture-one-use-run", "measured_volume_ml": 9.75,
        "confirmed": confirmed,
    })
    assert status == 400
    factory.assert_not_called()


def test_atlas_calibration_completion_forwards_receipt_measurement_and_saved_assignment(feature_http, calibration_gateway):
    factory, gateway, assignment = calibration_gateway
    status, _, body = request(feature_http, "POST", PUMP_COMPLETE_PATH, {
        "address": 103, "run_token": "fixture-one-use-run", "measured_volume_ml": "9.75",
        "confirmed": True, "i2c_bus": 99, "assignment": {"address": 12},
    })
    assert status == 200
    assert json.loads(body) == {"ok": True, "result": gateway.complete_atlas_pump_calibration.return_value}
    factory.assert_called_once_with(7)
    gateway.complete_atlas_pump_calibration.assert_called_once_with(
        assignment, "fixture-one-use-run", 9.75, confirmed=True,
    )


@pytest.mark.parametrize("path", [PUMP_RUN_PATH, PUMP_COMPLETE_PATH])
def test_atlas_calibration_cannot_address_unregistered_hardware(feature_http, calibration_gateway, path):
    factory, _, _ = calibration_gateway
    status, _, _ = request(feature_http, "POST", path, calibration_payload(address=104))
    assert status == 400
    factory.assert_not_called()


def test_atlas_calibration_completion_preserves_gateway_replay_rejection(feature_http, calibration_gateway):
    _, gateway, _ = calibration_gateway
    gateway.complete_atlas_pump_calibration.side_effect = ValueError("Deneme kimliği tüketildi veya geçersiz")
    status, _, body = request(feature_http, "POST", PUMP_COMPLETE_PATH, {
        "address": 103, "run_token": "consumed-token", "measured_volume_ml": 9.75, "confirmed": True,
    })
    assert status == 400 and json.loads(body)["error"] == "ValueError"
    assert "Deneme kimliği" in json.loads(body)["message"]
    assert gateway.complete_atlas_pump_calibration.call_args.args[1] == "consumed-token"
