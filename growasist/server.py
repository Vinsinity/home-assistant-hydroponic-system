"""Authenticated HTTP API and local web application for GrowAsist Core."""

from __future__ import annotations

from copy import deepcopy
import hmac
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib import resources
import json
import signal
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit
from zoneinfo import ZoneInfoNotFoundError

from custom_components.hydroponic_system.journal import active_cultivation

from . import __version__, build_info
from .auth import AuthManager, has_role
from .dto import (
    build_automation_dto,
    build_cockpit_dto,
    build_grow_dto,
    build_iot_devices_dto,
    build_journal_entries_dto,
    build_local_devices_dto,
    build_nutrients_catalog_dto,
    build_plants_catalog_dto,
    build_profiles_dto,
)
from .service import GrowAsistService
from .storage import GrowAsistStore
from .ws import accept_websocket, poll_ws_control, send_ws_close, send_ws_text


def _system_summary(state: dict[str, Any]) -> dict[str, Any]:
    active = active_cultivation(state)
    cultivations = state.get("cultivations", {})
    info = build_info()
    return {
        "mode": "standalone",
        "version": __version__,
        "commit": info["commit"],
        "release": info["release"],
        "engine_enabled": bool(state.get("engine_enabled", False)),
        "active_stage": state.get("active_stage"),
        "active_cultivation": deepcopy(active),
        "cultivation_count": len(cultivations.get("records", {})),
        "journal_event_count": len(state.get("events", [])),
    }


def build_handler(
    store: GrowAsistStore, api_token: str, service: GrowAsistService | None = None
):
    """Create a request handler bound to one store and token."""
    application = service or GrowAsistService(store)
    auth = AuthManager(store.database_path)
    web_root = resources.files("growasist.web")
    web_v2_root = resources.files("growasist.web_v2")
    assets = {
        "/legacy": (web_root / "index.html", "text/html; charset=utf-8"),
        "/assets/app.css": (web_root / "app.css", "text/css; charset=utf-8"),
        "/assets/app.js": (web_root / "app.js", "text/javascript; charset=utf-8"),
        "/assets/icon.svg": (web_root / "icon.svg", "image/svg+xml"),
        "/assets/workspaces.js": (web_root / "workspaces.js", "text/javascript; charset=utf-8"),
        "/assets/workspaces.css": (web_root / "workspaces.css", "text/css; charset=utf-8"),
        "/assets/tracking.js": (web_root / "tracking.js", "text/javascript; charset=utf-8"),
        "/assets/daily.js": (web_root / "daily.js", "text/javascript; charset=utf-8"),
        "/assets/areas.js": (web_root / "areas.js", "text/javascript; charset=utf-8"),
        "/assets/garden.js": (web_root / "garden.js", "text/javascript; charset=utf-8"),
        "/assets/garden.css": (web_root / "garden.css", "text/css; charset=utf-8"),
        "/assets/notebook.js": (web_root / "notebook.js", "text/javascript; charset=utf-8"),
        "/assets/notebook.css": (web_root / "notebook.css", "text/css; charset=utf-8"),
        "/assets/trends.js": (web_root / "trends.js", "text/javascript; charset=utf-8"),
        "/assets/trends.css": (web_root / "trends.css", "text/css; charset=utf-8"),
        "/assets/tracking.css": (web_root / "tracking.css", "text/css; charset=utf-8"),
        "/assets/cockpit.js": (web_root / "cockpit.js", "text/javascript; charset=utf-8"),
        "/assets/cockpit.css": (web_root / "cockpit.css", "text/css; charset=utf-8"),
    }

    class GrowAsistHandler(BaseHTTPRequestHandler):
        server_version = "GrowAsistCore"

        def _send_bytes(
            self, status: HTTPStatus, body: bytes, content_type: str, cache_control: str = "no-store"
        ) -> None:
            accept_enc = self.headers.get("Accept-Encoding", "")
            compressible = content_type.startswith(("text/", "application/javascript", "application/json", "image/svg+xml"))
            use_gzip = compressible and len(body) > 1024 and "gzip" in accept_enc
            if use_gzip:
                import gzip
                body = gzip.compress(body, compresslevel=6)
            self.send_response(status.value)
            self.send_header("Content-Type", content_type)
            if use_gzip:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache_control)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self'; "
                "connect-src 'self'; img-src 'self' data: blob:; "
                "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            )
            self.end_headers()
            self.wfile.write(body)

        def _send_json(self, status: HTTPStatus, value: Any) -> None:
            body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
            self._send_bytes(status, body, "application/json; charset=utf-8")

        def _bearer_token(self, query_token: str = "") -> str:
            supplied = self.headers.get("Authorization", "")
            if supplied.startswith("Bearer "):
                return supplied[7:].strip()
            return str(query_token or "").strip()

        def _current_user(self, query_token: str = "") -> dict[str, Any] | None:
            return auth.authenticate_token(self._bearer_token(query_token), api_token)

        def _authorized(self) -> bool:
            return self._current_user() is not None

        def _read_json(self, maximum_bytes: int = 1_048_576) -> dict[str, Any]:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError as error:
                raise ValueError("Geçersiz Content-Length") from error
            if not 0 < length <= maximum_bytes:
                raise ValueError("İstek gövdesi boş veya çok büyük")
            try:
                value = json.loads(self.rfile.read(length))
            except json.JSONDecodeError as error:
                raise ValueError("Geçerli bir JSON nesnesi gönderin") from error
            if not isinstance(value, dict):
                raise ValueError("JSON gövdesi bir nesne olmalı")
            return value

        def _require_authorization(self, required_role: str = "viewer", query_token: str = "") -> dict[str, Any] | None:
            user = self._current_user(query_token)
            if not user:
                self._send_json(
                    HTTPStatus.UNAUTHORIZED,
                    {"error": "Geçerli bir oturum veya Bearer token gerekli"},
                )
                return None
            if not has_role(user, required_role):
                self._send_json(
                    HTTPStatus.FORBIDDEN,
                    {"error": "forbidden", "message": "Bu işlem için yetkiniz yok"},
                )
                return None
            return user

        def do_GET(self) -> None:  # noqa: N802 - stdlib handler API
            self.connection.settimeout(60)
            request_url = urlsplit(self.path)
            path = request_url.path
            query = {key: values[-1] for key, values in parse_qs(request_url.query).items()}
            try:
                if path == "/" and (web_v2_root / "index.html").is_file():
                    self._send_bytes(HTTPStatus.OK, (web_v2_root / "index.html").read_bytes(), "text/html; charset=utf-8")
                    return
                if (
                    not path.startswith("/api/")
                    and not path.startswith("/assets/")
                    and path != "/legacy"
                    and "." not in path.rsplit("/", 1)[-1]
                    and (web_v2_root / "index.html").is_file()
                ):
                    self._send_bytes(HTTPStatus.OK, (web_v2_root / "index.html").read_bytes(), "text/html; charset=utf-8")
                    return
                if path.startswith("/assets/"):
                    rel_name = path.removeprefix("/assets/")
                    if "/" not in rel_name and (web_v2_root / "assets" / rel_name).is_file():
                        ctype = "text/css; charset=utf-8" if rel_name.endswith(".css") else "text/javascript; charset=utf-8" if rel_name.endswith(".js") else "image/svg+xml" if rel_name.endswith(".svg") else "application/octet-stream"
                        cache = "public, max-age=31536000, immutable" if rel_name.startswith("index-") else "no-store"
                        self._send_bytes(HTTPStatus.OK, (web_v2_root / "assets" / rel_name).read_bytes(), ctype, cache_control=cache)
                        return
                if path in assets:
                    asset, content_type = assets[path]
                    self._send_bytes(HTTPStatus.OK, asset.read_bytes(), content_type)
                    return
                if path == "/api/v1/health":
                    health = store.health()
                    info = build_info()
                    public = {
                        "ok": health["ok"],
                        "service": "growasist-core",
                        "version": __version__,
                        "commit": info["commit"],
                        "release": info["release"],
                    }
                    self._send_json(
                        HTTPStatus.OK if health["ok"] else HTTPStatus.SERVICE_UNAVAILABLE,
                        public,
                    )
                    return
                if not self._require_authorization("viewer", query.get("token", "")):
                    return
                if path == "/api/v1/auth/me":
                    self._send_json(HTTPStatus.OK, {"user": self._current_user(query.get("token", ""))})
                    return
                if path == "/api/v1/users":
                    if not self._require_authorization("admin"):
                        return
                    self._send_json(HTTPStatus.OK, {"users": auth.list_users()})
                    return
                if path == "/api/v1/views/cockpit":
                    self._send_json(HTTPStatus.OK, build_cockpit_dto(application))
                    return
                if path == "/api/v1/views/grow":
                    self._send_json(HTTPStatus.OK, build_grow_dto(application))
                    return
                if path == "/api/v1/journal/entries":
                    self._send_json(
                        HTTPStatus.OK,
                        build_journal_entries_dto(
                            store.peek_state(),
                            category=query.get("category", "all"),
                            limit=int(query.get("limit", 30)),
                            offset=int(query.get("offset", 0)),
                        ),
                    )
                    return
                if path == "/api/v1/views/automation":
                    self._send_json(HTTPStatus.OK, build_automation_dto(application))
                    return
                if path == "/api/v1/views/local-devices":
                    self._send_json(HTTPStatus.OK, build_local_devices_dto(application))
                    return
                if path == "/api/v1/views/iot-devices":
                    self._send_json(HTTPStatus.OK, build_iot_devices_dto(application))
                    return
                if path == "/api/v1/views/profiles":
                    self._send_json(HTTPStatus.OK, build_profiles_dto(store.peek_state()))
                    return
                if path == "/api/v1/catalogs/plants":
                    self._send_json(HTTPStatus.OK, build_plants_catalog_dto(store.peek_state()))
                    return
                if path == "/api/v1/catalogs/nutrients":
                    self._send_json(HTTPStatus.OK, build_nutrients_catalog_dto(store.peek_state()))
                    return
                if path == "/api/v1/telemetry/charts":
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "charts": application.all_charts(
                                hours=float(query.get("hours", 24)),
                                points=int(query.get("points", 72)),
                            )
                        },
                    )
                    return
                if path == "/api/v1/catalogs":
                    self._send_json(HTTPStatus.OK, application.catalogs())
                    return
                if path == "/api/v1/tracking/overview":
                    self._send_json(HTTPStatus.OK, application.tracking_overview_state())
                    return
                if path == "/api/v1/devices/state":
                    self._send_json(HTTPStatus.OK, application.devices_state())
                    return
                if path == "/api/v1/automation/state":
                    self._send_json(HTTPStatus.OK, application.automation_state())
                    return
                if path == "/api/v1/journal/recent":
                    limit = int(query.get("limit", 100))
                    self._send_json(HTTPStatus.OK, application.journal_recent(limit))
                    return
                if path == "/api/v1/bootstrap":
                    boot = application.bootstrap(lite=query.get("lite") == "1")
                    boot["current_user"] = self._current_user(query.get("token", ""))
                    self._send_json(HTTPStatus.OK, boot)
                    return
                if path == "/api/v1/system":
                    self._send_json(HTTPStatus.OK, _system_summary(store.peek_state()))
                    return
                if path == "/api/v1/journal/export":
                    self._send_json(HTTPStatus.OK, store.export_journal())
                    return
                if path == "/api/v1/telemetry/latest":
                    self._send_json(HTTPStatus.OK, {
                        "readings": application.latest_readings(),
                        "monitoring": dict(application.monitoring.status),
                    })
                    return
                if path == "/api/v1/telemetry/history":
                    self._send_json(HTTPStatus.OK, {"samples": application.telemetry.history(
                        device_id=query.get("device_id", ""), channel_id=query.get("channel_id", ""),
                        circuit_id=query.get("circuit_id", ""), cultivation_id=query.get("cultivation_id", ""),
                        hours=float(query.get("hours", 24)), limit=int(query.get("limit", 1600)),
                    )})
                    return
                if path == "/api/v1/telemetry/chart":
                    self._send_json(HTTPStatus.OK, application.telemetry.chart(
                        device_id=query.get("device_id", ""), channel_id=query.get("channel_id", ""),
                        hours=float(query.get("hours", 24)), points=int(query.get("points", 480)),
                        unit=query.get("unit"),
                    ))
                    return
                if path == "/api/v1/telemetry/days":
                    self._send_json(HTTPStatus.OK, application.telemetry.days(
                        area_id=query.get("area_id", ""),
                        timezone_name=query.get("timezone", "Europe/Istanbul"), cultivation_id=query.get("cultivation_id", ""),
                        before=query.get("before", ""), placements=application.telemetry_placements(query.get("plant_id", "")),
                    ))
                    return
                if path == "/api/v1/telemetry/summary":
                    from datetime import datetime
                    from zoneinfo import ZoneInfo
                    zone = query.get("timezone", "Europe/Istanbul")
                    selected_day = query.get("day") or datetime.now(ZoneInfo(zone)).date().isoformat()
                    self._send_json(HTTPStatus.OK, application.telemetry.daily_summary(
                        selected_day, timezone_name=zone, placements=application.telemetry_placements(query.get("plant_id", "")), circuit_id=query.get("circuit_id", ""),
                        area_id=query.get("area_id", ""),
                        cultivation_id=query.get("cultivation_id", ""),
                    ))
                    return
                if path == "/api/v1/tracking":
                    self._send_json(HTTPStatus.OK, application.tracking.overview(query.get("cultivation_id")))
                    return
                if path.startswith("/api/v1/cultivations/"):
                    self._send_json(HTTPStatus.OK, application.cultivation_detail(unquote(path.rsplit("/", 1)[-1])))
                    return
                if path == "/api/v1/connections":
                    self._send_json(HTTPStatus.OK, {"connections": application.connections.list()})
                    return
                if path == "/api/v1/connections/shelly-watch":
                    self._send_json(HTTPStatus.OK, application.shelly_ht_watch_status())
                    return
                if path == "/api/v1/notifications":
                    self._send_json(HTTPStatus.OK, {"notifications": application.notifications.list()})
                    return
                if path == "/api/v1/cockpit":
                    self._send_json(HTTPStatus.OK, application.cockpit_snapshot())
                    return
                if path in {"/api/v1/ws/charts", "/api/v1/ws/live"}:
                    if not accept_websocket(self):
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "WebSocket upgrade required"})
                        return
                    import time
                    hours = float(query.get("hours", 24))
                    points = int(query.get("points", 48))
                    st = store.peek_state()
                    rows = application.latest_readings(st)
                    cockpit_dto = build_cockpit_dto(application, st, rows)
                    # Frame 1: Instant lean cockpit DTO (~4.5 KB, < 10 ms)
                    send_ws_text(
                        self.connection,
                        json.dumps({"type": "cockpit", "data": cockpit_dto}, ensure_ascii=False, separators=(",", ":")),
                    )
                    # Frame 2: C-level SQL batch 24h charts (~18 KB, < 50 ms)
                    charts = application.all_charts(hours=hours, points=points, readings=rows)
                    send_ws_text(
                        self.connection,
                        json.dumps({"type": "charts", "charts": charts}, ensure_ascii=False, separators=(",", ":")),
                    )
                    # Live 10s ticks: lean cockpit DTO + valid sensor point deltas
                    while poll_ws_control(self.connection, timeout=10.0):
                        st = store.peek_state()
                        rows = application.latest_readings(st)
                        cockpit_dto = build_cockpit_dto(application, st, rows)
                        point_deltas = [
                            {
                                "device_id": r.get("device_id"),
                                "channel_id": r.get("channel_id"),
                                "value": r.get("value"),
                            }
                            for r in rows
                            if r.get("kind", "sensor") == "sensor"
                            and r.get("quality") == "valid"
                            and isinstance(r.get("value"), (int, float))
                            and not isinstance(r.get("value"), bool)
                        ]
                        send_ws_text(
                            self.connection,
                            json.dumps(
                                {
                                    "type": "tick",
                                    "timestamp": int(time.time()),
                                    "data": cockpit_dto,
                                    "points": point_deltas,
                                },
                                ensure_ascii=False,
                                separators=(",", ":"),
                            ),
                        )
                    send_ws_close(self.connection)
                    return
                if path == "/api/v1/events":
                    import time
                    self.connection.settimeout(None)
                    self.send_response(HTTPStatus.OK.value)
                    self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Connection", "keep-alive")
                    self.send_header("X-Accel-Buffering", "no")
                    self.end_headers()
                    last_payload = ""
                    last_ping = 0.0
                    try:
                        while True:
                            payload = json.dumps(application.cockpit_snapshot(), ensure_ascii=False, separators=(",", ":"))
                            now_ts = time.monotonic()
                            if payload != last_payload:
                                self.wfile.write(f"event: cockpit\ndata: {payload}\n\n".encode("utf-8"))
                                self.wfile.flush()
                                last_payload = payload
                                last_ping = now_ts
                            elif now_ts - last_ping >= 15.0:
                                self.wfile.write(b": keepalive\n\n")
                                self.wfile.flush()
                                last_ping = now_ts
                            time.sleep(3.0)
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        pass
                    return
                if path == "/api/v1/media":
                    self._send_json(HTTPStatus.OK, {"media": application.media.list(
                        cultivation_id=query.get("cultivation_id", ""), plant_id=query.get("plant_id", ""),
                    )})
                    return
                if path.startswith("/api/v1/media/"):
                    data, mime = application.media.read(path.rsplit("/", 1)[-1])
                    self._send_bytes(HTTPStatus.OK, data, mime)
                    return
                if path == "/api/v1/camera/recordings":
                    self._send_json(HTTPStatus.OK, application.camera_recordings(query.get("device_id", "")))
                    return
                if path == "/api/v1/camera/recordings/file":
                    file_path = application.camera_recording_file(query.get("device_id", ""), query.get("filename", ""))
                    self._send_bytes(HTTPStatus.OK, file_path.read_bytes(), "video/mp4")
                    return
                if path == "/api/v1/camera/snapshot":
                    data, mime = application.camera_snapshot(query.get("device_id", ""), query.get("channel_id", ""))
                    self._send_bytes(HTTPStatus.OK, data, mime)
                    return
                if path == "/api/v1/camera/stream":
                    frames = application.camera_stream(query.get("device_id", ""), query.get("channel_id", ""))
                    self.send_response(HTTPStatus.OK.value)
                    self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.end_headers()
                    for frame in frames:
                        header = (
                            f"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: {len(frame)}\r\n\r\n"
                        ).encode("ascii")
                        self.wfile.write(header)
                        self.wfile.write(frame)
                        self.wfile.write(b"\r\n")
                        self.wfile.flush()
                    return
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
            except (BrokenPipeError, ConnectionResetError):
                return
            except (ValueError, ZoneInfoNotFoundError) as error:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_request", "message": str(error)})
            except Exception as error:  # Keep health failures observable to the caller.
                self._send_json(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": type(error).__name__, "message": str(error)},
                )

        def do_POST(self) -> None:  # noqa: N802 - stdlib handler API
            self.connection.settimeout(60)
            path = urlsplit(self.path).path
            if path == "/api/v1/auth/login":
                try:
                    payload = self._read_json(16_384)
                    result = auth.login(str(payload.get("username") or ""), str(payload.get("password") or ""))
                    self._send_json(HTTPStatus.OK, {"ok": True, "result": result})
                except ValueError as error:
                    self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "auth_failed", "message": str(error)})
                return
            if path == "/api/v1/auth/logout":
                if not self._require_authorization("viewer"):
                    return
                self._send_json(HTTPStatus.OK, {"ok": True, "result": auth.logout(self._bearer_token())})
                return
            admin_only_paths = {
                "/api/v1/users/save",
                "/api/v1/users/remove",
                "/api/v1/automation/config",
                "/api/v1/automation/estop",
                "/api/v1/automation/evaluate",
                "/api/v1/dosing/test",
                "/api/v1/dosing/assign-fluid",
                "/api/v1/dosing/calibration/start",
                "/api/v1/dosing/calibration/complete",
                "/api/v1/dosing/atlas",
                "/api/v1/dosing/atlas/calibration/run",
                "/api/v1/dosing/atlas/calibration/complete",
                "/api/v1/settings/growing-area",
                "/api/v1/grow-profiles",
                "/api/v1/grow-profiles/remove",
                "/api/v1/hardware",
                "/api/v1/i2c/discover",
                "/api/v1/i2c/enroll",
                "/api/v1/i2c/remove",
                "/api/v1/i2c/calibrate",
                "/api/v1/network/discover",
                "/api/v1/network/enroll",
                "/api/v1/network/remove",
                "/api/v1/connections/save",
                "/api/v1/connections/discover",
                "/api/v1/connections/enroll",
                "/api/v1/connections/bind",
                "/api/v1/connections/remove",
                "/api/v1/telemetry/probe-setup",
                "/api/v1/notifications/save",
                "/api/v1/notifications/remove",
            }
            required_role = "admin" if path in admin_only_paths else "operator"
            if not self._require_authorization(required_role):
                return
            try:
                payload = self._read_json(12 * 1024 * 1024 if path in {"/api/v1/media/upload", "/api/v1/journal/notebook"} else 1_048_576)
                routes = {
                    "/api/v1/cultivations/start": application.start_cultivation,
                    "/api/v1/cultivations/finish": application.finish_cultivation,
                    "/api/v1/cultivations/stage": application.select_stage,
                    "/api/v1/cultivations/profile": application.assign_cultivation_profile,
                    "/api/v1/journal/events": application.append_journal_event,
                    "/api/v1/journal/workflows": application.journal_operation,
                    "/api/v1/journal/notebook": application.save_notebook_entry,
                    "/api/v1/grow-profiles": application.update_grow_profile,
                    "/api/v1/grow-profiles/remove": application.remove_grow_profile,
                    "/api/v1/plants": application.update_plant,
                    "/api/v1/nutrients/catalog/add": application.add_catalog_nutrient,
                    "/api/v1/nutrients/inventory": application.update_nutrient_inventory,
                    "/api/v1/nutrients/inventory/remove": application.remove_inventory_nutrient,
                    "/api/v1/nutrient-programs/add": application.add_nutrient_program,
                    "/api/v1/hardware": application.update_hardware,
                    "/api/v1/i2c/discover": application.discover_i2c,
                    "/api/v1/i2c/enroll": application.enroll_i2c_device,
                    "/api/v1/i2c/remove": application.remove_i2c_device,
                    "/api/v1/network/discover": application.discover_network,
                    "/api/v1/network/enroll": application.enroll_network_device,
                    "/api/v1/network/remove": application.remove_network_device,
                    "/api/v1/dosing/test": application.test_pump,
                    "/api/v1/dosing/assign-fluid": application.assign_pump_fluid,
                    "/api/v1/dosing/calibration/start": application.start_pump_calibration,
                    "/api/v1/dosing/calibration/complete": application.complete_pump_calibration,
                    "/api/v1/settings/growing-area": lambda p: application.tracking_operation("save_settings", p),
                    "/api/v1/tracking/plants/save": lambda p: application.tracking_operation("upsert_plant", p),
                    "/api/v1/tracking/plants/move": lambda p: application.tracking_operation("move_plant", p),
                    "/api/v1/tracking/plants/archive": lambda p: application.tracking_operation("archive_plant", p),
                    "/api/v1/tracking/plants/remove": lambda p: application.tracking_operation("delete_plant", p),
                    "/api/v1/tracking/observations": lambda p: application.tracking_operation("record_observation", p),
                    "/api/v1/media/upload": application.upload_photo,
                    "/api/v1/connections/save": application.save_connection,
                    "/api/v1/connections/discover": application.discover_connection,
                    "/api/v1/connections/enroll": application.enroll_connection_devices,
                    "/api/v1/connections/bind": application.bind_connection,
                    "/api/v1/connections/remove": application.remove_connection,
                    "/api/v1/connections/shelly-watch": application.start_shelly_ht_watch,
                    "/api/v1/devices/corner": application.assign_device_corner,
                    "/api/v1/devices/switch": application.switch_device,
                    "/api/v1/devices/control": application.control_device,
                    "/api/v1/telemetry/refresh": lambda p: application.monitoring.poll_once(),
                    "/api/v1/telemetry/probe-setup": application.save_probe_setup,
                    "/api/v1/i2c/calibrate": application.calibrate_probe,
                    "/api/v1/dosing/atlas": application.run_atlas_pump,
                    "/api/v1/dosing/atlas/calibration/run": application.run_atlas_pump_calibration,
                    "/api/v1/dosing/atlas/calibration/complete": application.complete_atlas_pump_calibration,
                    "/api/v1/automation/config": application.update_automation,
                    "/api/v1/automation/estop": application.trigger_estop,
                    "/api/v1/automation/evaluate": application.evaluate_automation_now,
                    "/api/v1/alarms/acknowledge": application.acknowledge_alarm,
                    "/api/v1/alarms/silence": application.silence_alarm,
                    "/api/v1/notifications/save": application.save_notification,
                    "/api/v1/notifications/remove": application.remove_notification,
                    "/api/v1/notifications/test": application.test_notification,
                    "/api/v1/camera/ptz": application.camera_ptz,
                    "/api/v1/camera/recording": application.toggle_camera_recording,
                    "/api/v1/camera/recordings/delete": application.delete_camera_recording,
                    "/api/v1/users/save": auth.save_user,
                    "/api/v1/users/remove": auth.remove_user,
                }
                operation = routes.get(path)
                if operation is None:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
                    return
                result = operation(payload)
                self._send_json(HTTPStatus.OK, {"ok": True, "result": result})
            except ValueError as error:
                self._send_json(
                    HTTPStatus.BAD_REQUEST,
                    {"error": type(error).__name__, "message": str(error)},
                )
            except (BrokenPipeError, ConnectionResetError):
                return
            except Exception as error:
                self._send_json(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": type(error).__name__, "message": str(error)},
                )

        def log_message(self, message: str, *args: Any) -> None:
            print(f"{self.address_string()} - {message % args}")

    return GrowAsistHandler


def serve(
    store: GrowAsistStore,
    *,
    host: str,
    port: int,
    api_token: str,
) -> None:
    """Run the standalone HTTP service until interrupted."""
    if not api_token:
        raise ValueError("A non-empty API token is required")
    store.initialize()
    service = GrowAsistService(store)
    # Consolidate before any background worker can read or write area context.
    from .hardware_gateway import allow_hardware_operations
    allow_hardware_operations()
    try:
        service.discover_i2c({"automatic": True})
    except Exception as error:
        # Hardware availability must remain observable in the UI without making
        # the journal application unavailable.
        print(f"I2C startup discovery failed: {type(error).__name__}: {error}")
    server = ThreadingHTTPServer(
        (host, port), build_handler(store, api_token, service)
    )
    # Allow in-flight, bounded hardware requests to execute their stop paths.
    server.daemon_threads = False
    application = service
    application.start_monitoring()

    def _request_stop(_signal_number: int, _frame: Any) -> None:
        from .hardware_gateway import cancel_active_operations
        cancel_active_operations(shutdown=True)
        raise KeyboardInterrupt

    previous_sigterm = signal.signal(signal.SIGTERM, _request_stop)
    print(f"GrowAsist Core {__version__} listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        from .hardware_gateway import cancel_active_operations
        from .iot import close_connections
        cancel_active_operations(shutdown=True)
        application.stop_monitoring()
        application.nvr.stop_all()
        close_connections()
        signal.signal(signal.SIGTERM, previous_sigterm)
        server.server_close()
