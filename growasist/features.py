"""Product operations joining devices, monitoring, photos and plant tracking."""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

from custom_components.hydroponic_system.journal import active_cultivation, append_event, make_event, utc_now

from .hardware_gateway import I2CHardwareGateway
from .media import MediaStore
from .monitoring import MonitoringWorker
from .nvr import NvrManager
from .telemetry import ConnectionStore, NotificationStore, TelemetryStore
from .tracking import TrackingService, _tracking, plant_in_cultivation
from .areas import workspace
from .journal_workflows import JournalWorkflows, task_projection, METRICS
from .probe_setup import current_setup, probe_devices


class GrowFeatures:
    def _init_features(self) -> None:
        self.telemetry = TelemetryStore(self.store.database_path)
        self.connections = ConnectionStore(self.telemetry)
        self.notifications = NotificationStore(self.telemetry)
        self.media = MediaStore(self.telemetry)
        self.tracking = TrackingService(self.store)
        self.journal = JournalWorkflows(self.store, self.tracking)
        self.monitoring = MonitoringWorker(self)
        self.nvr = NvrManager(Path(self.store.database_path).parent)
        self._resume_nvr_recordings()

    def feature_bootstrap(self, state: dict) -> dict:
        from .atlas_catalog import atlas_catalog
        from .iot import connector_catalog
        from .targets import evaluate_targets
        readings = self.latest_readings(state)
        registry = deepcopy(state.get("device_registry", {}))
        for device_id, device in registry.get("devices", {}).items():
            device_readings = [row for row in readings if row["device_id"] == device_id]
            valid = [row for row in device_readings if row.get("quality") == "valid"]
            if device.get("connection_id"):
                device["verified"] = bool(valid)
                device["online"] = bool(valid)
                device["connection_status"] = "connected" if valid else ("unavailable" if device_readings else "awaiting_telemetry")
                device["verified_capabilities"] = sorted({row.get("kind", "sensor") for row in valid})
        return {
            "tracking": self.tracking.overview(_state=state), "growing_area": workspace(state["tracking"]), "connections": self.connections.list(),
            "notifications": self.notifications.list(),
            "care_tasks": task_projection(state),
            "manual_metrics": {k: {"label": v[0], "unit": v[1], "min": v[2], "max": v[3]} for k, v in METRICS.items()},
            "device_registry": registry, "telemetry": readings,
            "targets": evaluate_targets(state, readings),
            "monitoring": dict(self.monitoring.status),
            "nvr": self.nvr.status(),
            "media": self.media.list(), "channel_bindings": deepcopy(state.get("channel_bindings", {})),
            "probe_setups": {key: current_setup(state, key) for key in probe_devices(state)},
            "support_catalog": {"atlas": atlas_catalog(), "iot": connector_catalog()},
        }

    def latest_readings(self, state=None):
        state = self.store.load_state() if state is None else state
        return self.telemetry.latest(device_ids=self._device_ids(state))

    def all_charts(self, hours: float = 24.0, points: int = 48) -> dict[str, list[dict]]:
        """Return 24h chart series keyed by 'device_id:channel_id' for all active sensor channels."""
        readings = self.latest_readings()
        charts: dict[str, list[dict]] = {}
        skip = {"mode", "fan_speed", "target_temperature", "target_humidity", "mist_level", "salinity", "specific_gravity"}
        for row in readings:
            if row.get("kind", "sensor") != "sensor":
                continue
            dev_id = str(row.get("device_id") or "")
            ch_id = str(row.get("channel_id") or "")
            if not dev_id or not ch_id:
                continue
            ch_low = ch_id.lower()
            if ch_low in skip or ch_low == "brightness" or ch_low.endswith(".brightness"):
                continue
            key = f"{dev_id}:{ch_id}"
            if key in charts:
                continue
            try:
                res = self.telemetry.chart(device_id=dev_id, channel_id=ch_id, hours=hours, points=points)
                pts = [
                    {"timestamp": p["timestamp"], "value": p["value"]}
                    for p in (res.get("points") or [])
                    if p is not None and isinstance(p.get("value"), (int, float))
                ]
                charts[key] = pts
            except Exception:
                charts[key] = []
        return charts

    def save_probe_setup(self, payload):
        # Old browser tabs must not revive a retired override of instrument data.
        raise ValueError("Prob kullanım yeri seçimi kaldırıldı. Sayfayı yenileyin; cihaz ayarları Yerel donanımda.")

    @staticmethod
    def _device_ids(state: dict) -> set[str]:
        hardware = state.get("hardware", {})
        return set(state.get("device_registry", {}).get("devices", {})) | {
            f"i2c_{int(hardware.get('i2c_bus', 1))}_{int(item['address']):02x}"
            for item in hardware.get("device_assignments", [])
        }

    def start_monitoring(self) -> None:
        self.monitoring.start()

    def stop_monitoring(self) -> None:
        self.monitoring.stop()

    def tracking_operation(self, operation: str, payload: dict) -> dict:
        allowed = {"save_settings", "upsert_plant", "move_plant", "archive_plant", "delete_plant", "record_observation"}
        if operation not in allowed:
            raise ValueError("Takip işlemi bulunamadı")
        with self._mutation_lock:
            if operation == "record_observation":
                self._validate_attachments(payload)
            return getattr(self.tracking, operation)(payload)

    def journal_operation(self, payload: dict) -> dict:
        with self._mutation_lock:
            return self.journal.apply(payload.get("operation", "entry"), payload)

    def save_notebook_entry(self, payload: dict) -> dict:
        from .notebook import save_entry
        with self._mutation_lock:
            return save_entry(self, payload)

    def _validate_attachments(self, payload: dict) -> None:
        values = payload.get("values", payload)
        for attachment in values.get("attachments", []):
            media_id = attachment.get("media_id") or attachment.get("id")
            with self.telemetry.connection() as db:
                row = db.execute("SELECT payload FROM media_assets WHERE id=?", (media_id,)).fetchone()
            if row is None:
                raise ValueError("Eklenen fotoğraf bulunamadı")
            item = json.loads(row["payload"])
            for key in ("plant_id", "cultivation_id", "circuit_id"):
                if values.get(key) and item.get(key) and values[key] != item[key]:
                    raise ValueError("Fotoğraf farklı bir bitki veya yetiştirmeye ait")

    def cultivation_detail(self, cultivation_id: str) -> dict:
        state = self.store.load_state()
        record = state.get("cultivations", {}).get("records", {}).get(cultivation_id)
        if record is None:
            raise ValueError("Yetiştirme bulunamadı")
        return {"cultivation": deepcopy(record),
                "events": [e for e in state.get("events", []) if e.get("cultivation_id") == cultivation_id],
                "tracking": self.tracking.overview(cultivation_id),
                "media": self.media.list(cultivation_id=cultivation_id)}

    def upload_photo(self, payload: dict) -> dict:
        with self._mutation_lock:
            state = self.store.load_state()
            from .journal_workflows import scope_for
            chosen = dict(payload)
            if "cultivation_id" not in chosen and not chosen.get("plant_id"):
                chosen["cultivation_id"] = (active_cultivation(state) or {}).get("id", "")
            scope, when = scope_for(state, chosen)
            cultivation_id, plant_id, circuit_id = (scope[k] for k in ("cultivation_id", "plant_id", "circuit_id"))
            occurred_at = when["occurred_at"]
            item = self.media.save({**payload, "cultivation_id": cultivation_id, "plant_id": plant_id,
                                    "circuit_id": circuit_id, "occurred_at": occurred_at,
                                    "local_date": when["local_date"], "timezone": when["timezone"],
                                    "time_precision": when["time_precision"]})
            try:
                event = make_event(
                    event_type="media_attachment", cultivation_id=cultivation_id,
                    local_date=when["local_date"],
                    note=str(payload.get("note") or "Fotoğraf eklendi"),
                    data={"media_id": item["id"], **scope, "timezone": when["timezone"], "time_precision": when["time_precision"]},
                    source="user", created_by="standalone_ui",
                )
                event["occurred_at"] = occurred_at
                append_event(state, event)
                self.store.save_state(state)
            except Exception:
                self.media.discard_uncommitted(item["id"])
                raise
            return item

    def telemetry_placements(self, plant_id: str):
        if not plant_id:
            return None
        tracking = self.tracking.overview()
        if plant_id not in tracking["plants"]:
            raise ValueError("Bitki bulunamadı")
        return [p for p in tracking["placements"] if p["plant_id"] == plant_id]

    def save_connection(self, payload: dict) -> dict:
        with self._mutation_lock:
            return self.connections.save(payload)

    def discover_connection(self, payload: dict) -> dict:
        from .iot import list_devices
        connection = self.connections.get(str(payload.get("connection_id") or ""))
        try:
            found = list_devices(connection)
        except Exception as error:
            raise ValueError(f"Bağlantı doğrulanamadı ({type(error).__name__}); adres ve erişim bilgilerini kontrol edin") from None
        allowed = {"adapter", "name", "kind", "capabilities", "host", "port", "generation", "model",
                   "mac", "entity_id", "external_id", "channels", "profile_token", "manufacturer", "vendor"}
        candidates = []
        for item in found[:1000]:
            external = str(item.get("entity_id") or item.get("external_id") or item.get("id") or item.get("host") or "")
            if not external:
                continue
            candidate = {key: deepcopy(value) for key, value in item.items() if key in allowed}
            candidate["id"] = "connected_" + hashlib.sha256((connection["id"] + ":" + external).encode()).hexdigest()[:24]
            candidate["external_id"] = external
            candidate["connection_id"] = connection["id"]
            candidate["adapter"] = connection["type"]
            candidate["name"] = str(candidate.get("name") or external)[:120]
            candidate["status"] = "candidate"
            candidate["adapter_available"] = True
            candidate["last_seen"] = utc_now()
            candidates.append(candidate)
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("device_registry", {})
            # Reuse an already discovered physical device without collapsing HA
            # entities that share one server address.
            if connection["type"] in {"shelly", "kasa", "camera"}:
                devices = registry.get("devices", {})
                for candidate in candidates:
                    for device_id, device in devices.items():
                        if device.get("connection_id") not in {None, "", connection["id"]}:
                            continue
                        same_host = candidate.get("host") and device.get("host") == candidate["host"]
                        same_mac = candidate.get("mac") and str(device.get("mac", "")).lower() == str(candidate["mac"]).lower()
                        if (same_host or same_mac) and not device.get("entity_id"):
                            candidate["id"] = device_id
                            break
            pending = registry.setdefault("connection_candidates", {})
            pending[connection["id"]] = {item["id"]: item for item in candidates}
            self.store.save_state(state)
        return {"connection_id": connection["id"], "devices": candidates}

    def enroll_connection_devices(self, payload: dict) -> dict:
        connection_id = str(payload.get("connection_id") or "")
        self.connections.get(connection_id)
        selected = payload.get("device_ids")
        if not isinstance(selected, list) or not selected or not all(isinstance(item, str) for item in selected):
            raise ValueError("Eklenecek cihazları seçin")
        with self._mutation_lock:
            state = self.store.load_state()
            registry = state.setdefault("device_registry", {})
            candidates = registry.get("connection_candidates", {}).get(connection_id, {})
            if any(item not in candidates for item in selected):
                raise ValueError("Cihazları bağlantı üzerinden yeniden bulun")
            devices = registry.setdefault("devices", {})
            for device_id in selected:
                previous = devices.get(device_id, {})
                devices[device_id] = {**deepcopy(candidates[device_id]), "status": "enrolled",
                                      "enrolled_at": previous.get("enrolled_at") or utc_now(),
                                      "role": previous.get("role", "unassigned"), "verified": False,
                                      "connection_status": "awaiting_telemetry"}
            self.store.save_state(state)
            return {"device_ids": selected}

    def bind_connection(self, payload: dict) -> dict:
        connection = self.connections.get(str(payload.get("connection_id") or ""))
        device_id = str(payload.get("device_id") or "")
        with self._mutation_lock:
            state = self.store.load_state()
            device = state.get("device_registry", {}).get("devices", {}).get(device_id)
            if device is None:
                raise ValueError("Önce cihazı envantere ekleyin")
            device.update(connection_id=connection["id"], adapter=connection["type"],
                          adapter_available=True, connection_status="awaiting_telemetry")
            self.store.save_state(state)
            return deepcopy(device)

    def start_shelly_ht_watch(self, payload: dict) -> dict:
        import socket, threading, time, urllib.request
        host = str(payload.get("host") or "").strip()
        name = str(payload.get("name") or "").strip()[:80]
        if not host or any(ch in host for ch in "/@?# "):
            raise ValueError("Sensörün IP adresini girin (ör. 10.1.30.40)")
        broker_host = str(payload.get("broker_host") or "").strip()
        if not broker_host:
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.connect((host, 80))
                broker_host = s.getsockname()[0]
                s.close()
            except Exception:
                broker_host = "127.0.0.1"
        watch_state = getattr(self, "_shelly_watch", None)
        if watch_state and watch_state.get("active"):
            watch_state["stop"] = True
        status = {"active": True, "host": host, "broker": f"{broker_host}:1883", "state": "waiting", "message": f"{host} uyanması bekleniyor (butona 1 kez basın)…", "stop": False}
        self._shelly_watch = status

        def _worker():
            deadline = time.monotonic() + 180
            while time.monotonic() < deadline and not status["stop"]:
                try:
                    with urllib.request.urlopen(f"http://{host}/shelly", timeout=1.5) as r:
                        info = json.loads(r.read())
                    if not isinstance(info, dict) or not info.get("id"):
                        time.sleep(1.2)
                        continue
                    cfg_req = urllib.request.Request(f"http://{host}/rpc/MQTT.GetConfig", data=b"{}", headers={"Content-Type": "application/json"}, method="POST")
                    with urllib.request.urlopen(cfg_req, timeout=3) as r:
                        cfg = json.loads(r.read())
                    prefix = str(cfg.get("topic_prefix") or info["id"])
                    set_req = urllib.request.Request(
                        f"http://{host}/rpc/MQTT.SetConfig",
                        data=json.dumps({"config": {"enable": True, "server": f"{broker_host}:1883", "status_ntf": True, "enable_rpc": False, "enable_control": False}}).encode(),
                        headers={"Content-Type": "application/json"},
                        method="POST",
                    )
                    urllib.request.urlopen(set_req, timeout=3).read()
                    try:
                        urllib.request.urlopen(urllib.request.Request(f"http://{host}/rpc/Shelly.Reboot", data=b"{}", headers={"Content-Type": "application/json"}, method="POST"), timeout=2)
                    except Exception:
                        pass
                    dev_name = name or f"Shelly H&T ({host})"
                    channels = [
                        {"id": "air_temperature", "name": "Ortam Sıcaklığı", "kind": "sensor", "state_topic": f"{prefix}/status/temperature:0", "value_path": "tC", "unit": "°C", "max_age": 3600},
                        {"id": "humidity", "name": "Bağıl Nem", "kind": "sensor", "state_topic": f"{prefix}/status/humidity:0", "value_path": "rh", "unit": "%", "max_age": 3600},
                    ]
                    saved = self.save_connection({"type": "mqtt", "name": dev_name, "host": "127.0.0.1", "device_host": host, "port": 1883, "channels": channels})
                    disc = self.discover_connection({"connection_id": saved["id"]})
                    ids = [d["id"] for d in disc["devices"]]
                    if ids:
                        self.enroll_connection_devices({"connection_id": saved["id"], "device_ids": ids})
                        with self._mutation_lock:
                            st = self.store.load_state()
                            dev = st.get("device_registry", {}).get("devices", {}).get(ids[0])
                            if dev:
                                dev["name"] = dev_name
                                dev["role"] = "environment_sensor"
                                dev["host"] = host
                                self.store.save_state(st)
                    status.update(active=False, state="connected", message=f"{dev_name} yakalandı ve MQTT ile bağlandı!")
                    return
                except Exception:
                    time.sleep(1.2)
            if status["active"]:
                status.update(active=False, state="timeout", message=f"{host} 3 dakika içinde uyanmadı.")

        threading.Thread(target=_worker, daemon=True, name="shelly-ht-watch").start()
        return {k: v for k, v in status.items() if k != "stop"}

    def shelly_ht_watch_status(self) -> dict:
        status = getattr(self, "_shelly_watch", None) or {"active": False, "state": "idle", "message": ""}
        return {k: v for k, v in status.items() if k != "stop"}

    def assign_device_corner(self, payload: dict) -> dict:
        device_id = str(payload.get("device_id") or "").strip()
        corner = str(payload.get("corner") or "").strip().lower()
        if corner and corner not in {"nw", "ne", "sw", "se"}:
            raise ValueError("Geçersiz köşe kodu (nw, ne, sw, se)")
        with self._mutation_lock:
            state = self.store.load_state()
            devices = state.get("device_registry", {}).get("devices", {})
            if corner:
                for did, dev in devices.items():
                    if did != device_id and str(dev.get("corner") or "").lower() == corner:
                        dev.pop("corner", None)
            if device_id:
                dev = devices.get(device_id)
                if not dev:
                    raise ValueError("Cihaz bulunamadı")
                if corner:
                    dev["corner"] = corner
                else:
                    dev.pop("corner", None)
            self.store.save_state(state)
        return {"ok": True, "device_id": device_id, "corner": corner}

    def remove_connection(self, payload: dict) -> dict:
        connection_id = str(payload.get("connection_id") or "")
        with self._mutation_lock:
            state = self.store.load_state()
            for device in state.get("device_registry", {}).get("devices", {}).values():
                if device.get("connection_id") == connection_id:
                    device.pop("connection_id", None)
                    device.update(connection_status="credentials_required", verified=False)
            state.get("device_registry", {}).get("connection_candidates", {}).pop(connection_id, None)
            self.store.save_state(state)
            self.connections.delete(connection_id)
        from .iot import close_connections
        close_connections()
        return {"removed": connection_id}

    def switch_device(self, payload: dict) -> dict:
        from .iot import set_switch
        if payload.get("confirmed") is not True or not isinstance(payload.get("on"), bool):
            raise ValueError("Anahtar işlemi açıkça onaylanmalı")
        state = self.store.load_state()
        device_id = str(payload.get("device_id") or "")
        device = state.get("device_registry", {}).get("devices", {}).get(device_id)
        if not device or not device.get("connection_id"):
            raise ValueError("Bağlantısı yapılandırılmış cihaz seçin")
        connection = self.connections.get(device["connection_id"])
        channel_id = str(payload.get("channel_id") or "")
        # Commands require a recently verified switch capability.
        channel = next((item for item in self.telemetry.latest(device_ids={device_id})
                        if item["channel_id"] == channel_id and item.get("kind") == "switch"), None)
        if channel is None or channel.get("quality") != "valid" or not channel.get("controllable"):
            raise ValueError("Önce anahtarın güncel durumu ve kontrol yeteneği doğrulanmalı")
        context = self.monitoring._context({"device_id": device_id, "channel_id": channel_id}, state, 30)
        try:
            result = set_switch(device, connection, channel_id, payload["on"])
        except Exception as error:
            raise ValueError(f"Anahtar işlemi doğrulanamadı ({type(error).__name__})") from None
        self._audit_action("Anahtar açıldı" if payload["on"] else "Anahtar kapatıldı",
                           {"device_id": device_id, "channel_id": channel_id, "on": payload["on"]}, context=context)
        self.telemetry.record([self.monitoring._context(row, state, int(state.get("hardware", {}).get("poll_interval") or 30))
                               for row in self.monitoring._poll_network(device)])
        from .automation import record_manual_override
        record_manual_override(self, device_id, channel_id)
        return result

    def control_device(self, payload: dict) -> dict:
        from .iot import set_control
        values = payload.get("values")
        if not isinstance(values, dict) or not values:
            raise ValueError("Kontrol değerleri geçersiz")
        state = self.store.load_state()
        device_id = str(payload.get("device_id") or "")
        device = state.get("device_registry", {}).get("devices", {}).get(device_id)
        if not device or not device.get("connection_id"):
            raise ValueError("Bağlantısı yapılandırılmış cihaz seçin")
        connection = self.connections.get(device["connection_id"])
        context = self.monitoring._context({"device_id": device_id, "channel_id": "control"}, state, 30)
        try:
            result = set_control(device, connection, values)
        except Exception as error:
            raise ValueError(f"Cihaz komutu uygulanamadı ({type(error).__name__})") from None
        self._audit_action("Cihaz ayarı güncellendi", {"device_id": device_id, "values": values}, context=context)
        self.telemetry.record([self.monitoring._context(row, state, int(state.get("hardware", {}).get("poll_interval") or 30))
                               for row in self.monitoring._poll_network(device)])
        return result

    def cockpit_snapshot(self) -> dict:
        from .targets import evaluate_targets
        state = self.store.load_state()
        readings = self.latest_readings(state)
        return {
            "readings": readings,
            "monitoring": dict(self.monitoring.status),
            "targets": evaluate_targets(state, readings),
            "alarms": deepcopy(state.get("alarms", {})),
            "automation": deepcopy(state.get("automation", {})),
            "engine_enabled": bool(state.get("engine_enabled", False)),
        }

    def update_automation(self, payload: dict) -> dict:
        from .automation import update_automation_config
        return update_automation_config(self, payload)

    def trigger_estop(self, payload: dict) -> dict:
        from .automation import emergency_stop
        return emergency_stop(self, turn_off_switches=bool(payload.get("turn_off_switches")))

    def evaluate_automation_now(self, _payload: dict) -> dict:
        from .automation import evaluate_automation
        return evaluate_automation(self, self.latest_readings())

    def acknowledge_alarm(self, payload: dict) -> dict:
        alarm_id = str(payload.get("alarm_id") or "")
        with self._mutation_lock:
            state = self.store.load_state()
            active = state.setdefault("alarms", {}).setdefault("active", {})
            record = active.get(alarm_id)
            if not record:
                raise ValueError("Onaylanacak aktif alarm bulunamadı")
            record["acknowledged_at"] = utc_now()
            saved = self.store.save_state(state)
            return deepcopy(saved["alarms"])

    def silence_alarm(self, payload: dict) -> dict:
        from datetime import timedelta
        alarm_id = str(payload.get("alarm_id") or "")
        minutes = max(1, min(1440, int(payload.get("minutes") or 60)))
        with self._mutation_lock:
            state = self.store.load_state()
            alarms = state.setdefault("alarms", {})
            until = (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")
            alarms.setdefault("silenced_until", {})[alarm_id] = until
            if alarm_id in alarms.get("active", {}):
                alarms["active"][alarm_id]["acknowledged_at"] = utc_now()
            saved = self.store.save_state(state)
            return deepcopy(saved["alarms"])

    def save_notification(self, payload: dict) -> dict:
        with self._mutation_lock:
            return self.notifications.save(payload)

    def remove_notification(self, payload: dict) -> dict:
        channel_id = str(payload.get("id") or "")
        with self._mutation_lock:
            self.notifications.delete(channel_id)
            return {"removed": channel_id}

    def test_notification(self, payload: dict) -> dict:
        from .alarms import send_test_notification
        channel_id = str(payload.get("id") or "")
        return send_test_notification(self.notifications.get(channel_id))

    def camera_snapshot(self, device_id: str, channel_id: str = "") -> tuple[bytes, str]:
        from .iot import snapshot
        device = self.store.load_state().get("device_registry", {}).get("devices", {}).get(device_id)
        if not device or not device.get("connection_id"):
            raise ValueError("Kamera bağlantısı bulunamadı")
        try:
            return snapshot(device, self.connections.get(device["connection_id"]), channel_id)
        except Exception as error:
            raise ValueError(f"Kamera görüntüsü alınamadı ({type(error).__name__})") from None

    def camera_stream(self, device_id: str, channel_id: str = ""):
        from .adapters.camera import stream_camera_frames
        device = self.store.load_state().get("device_registry", {}).get("devices", {}).get(device_id)
        if not device or not device.get("connection_id"):
            raise ValueError("Kamera bağlantısı bulunamadı")
        return stream_camera_frames(device, self.connections.get(device["connection_id"]), channel_id)

    def _resume_nvr_recordings(self) -> None:
        return None

    def camera_ptz(self, payload: dict) -> dict:
        from .adapters.camera import ptz_control
        device_id = str(payload.get("device_id") or "")
        device = self.store.load_state().get("device_registry", {}).get("devices", {}).get(device_id)
        if not device or not device.get("connection_id"):
            raise ValueError("Kamera bağlantısı bulunamadı")
        conn = self.connections.get(device["connection_id"])
        return ptz_control(
            device,
            conn,
            action=str(payload.get("action") or "move"),
            pan=float(payload.get("pan") or 0.0),
            tilt=float(payload.get("tilt") or 0.0),
            zoom=float(payload.get("zoom") or 0.0),
            duration=float(payload.get("duration") or 0.45),
        )

    def toggle_camera_recording(self, payload: dict) -> dict:
        device_id = str(payload.get("device_id") or "")
        if bool(payload.get("enabled", True)):
            raise ValueError("Pi dahili diskine sürekli video kaydı devre dışı bırakıldı")
        return {"nvr": self.nvr.stop_recording(device_id), "status": self.nvr.status()}

    def camera_recordings(self, device_id: str = "") -> dict:
        return {
            "recordings": self.nvr.list_recordings(device_id or None),
            "status": self.nvr.status(),
        }

    def camera_recording_file(self, device_id: str, filename: str) -> Path:
        return self.nvr.get_recording_path(device_id, filename)

    def delete_camera_recording(self, payload: dict) -> dict:
        device_id = str(payload.get("device_id") or "")
        filename = str(payload.get("filename") or "")
        deleted = self.nvr.delete_recording(device_id, filename)
        return {"deleted": deleted, "recordings": self.nvr.list_recordings(device_id or None)}

    def run_atlas_pump_calibration(self, payload: dict) -> dict:
        assignment, bus = self._hardware_assignment(int(payload.get("address") or -1))
        if any(payload.get(key) is not True for key in ("confirmed", "water_only", "tubing_ready")):
            raise ValueError("Temiz su, havasız dolu hortum ve ayrı ölçüm kabı doğrulanmalı")
        request_id = str(payload.get("request_id") or "")
        if not request_id or len(request_id) > 96:
            raise ValueError("Kalibrasyon denemesi için tek kullanımlık işlem kimliği gerekli")
        with self.telemetry.connection() as db:
            db.execute("CREATE TABLE IF NOT EXISTS command_receipts (id TEXT PRIMARY KEY, status TEXT NOT NULL)")
            if db.execute("SELECT id FROM command_receipts WHERE id=?", (request_id,)).fetchone():
                raise ValueError("Bu kalibrasyon denemesi daha önce alındı; tekrar çalıştırılmadı")
            db.execute("INSERT INTO command_receipts VALUES(?,?)", (request_id, "pending"))
        self._audit_action("Atlas pompa kalibrasyon denemesi başlatıldı", {"address": assignment["address"], "request_id": request_id})
        try:
            result = I2CHardwareGateway(bus).run_atlas_pump_calibration(
                assignment, confirmed=True, water_only=True, tubing_ready=True,
            )
        except Exception as error:
            with self.telemetry.connection() as db:
                db.execute("UPDATE command_receipts SET status='failed_or_uncertain' WHERE id=?", (request_id,))
            self._audit_action("Atlas pompa kalibrasyon denemesi doğrulanamadı", {
                "address": assignment["address"], "request_id": request_id, "error": type(error).__name__,
            })
            raise
        with self.telemetry.connection() as db:
            db.execute("UPDATE command_receipts SET status='completed' WHERE id=?", (request_id,))
        self._audit_action("Atlas pompa kalibrasyon denemesi tamamlandı", {
            "address": assignment["address"], "request_id": request_id,
            "requested_volume_ml": result["requested_volume_ml"], "seconds": result["seconds"],
        })
        return result

    def complete_atlas_pump_calibration(self, payload: dict) -> dict:
        assignment, bus = self._hardware_assignment(int(payload.get("address") or -1))
        if payload.get("confirmed") is not True:
            raise ValueError("Ölçülen gerçek hacim onaylanmalı")
        result = I2CHardwareGateway(bus).complete_atlas_pump_calibration(
            assignment, str(payload.get("run_token") or ""), float(payload.get("measured_volume_ml") or 0), confirmed=True,
        )
        self._audit_action("Atlas pompa ölçüm kalibrasyonu kaydedildi", {
            "address": assignment["address"], "measured_volume_ml": result["measured_volume_ml"],
            "mode": result["mode"], "calibration_state": result["calibration_state"],
        })
        return result

    def _audit_action(self, note: str, data: dict, *, context=None) -> None:
        with self._mutation_lock:
            state = self.store.load_state()
            if context is None:
                device_id = data.get("device_id", "")
                if "address" in data:
                    device_id = f"i2c_{int(state.get('hardware', {}).get('i2c_bus', 1))}_{int(data['address']):02x}"
                context = self.monitoring._context({"device_id": device_id, "channel_id": data.get("channel_id", "")}, state, 30)
            scope = {k: context.get(k, "") for k in ("area_id", "environment_id", "circuit_id", "cultivation_id")}
            zone = state.get("tracking", {}).get("circuits", {}).get(scope["circuit_id"], {}).get("timezone", "Europe/Istanbul")
            event = make_event(event_type="maintenance", cultivation_id=scope["cultivation_id"] or None,
                               local_date=datetime.now(ZoneInfo(zone)).date().isoformat(),
                               note=note, data={**data, **scope}, source="hardware", created_by="standalone_ui")
            append_event(state, event)
            self.store.save_state(state)

    def _hardware_assignment(self, address: int) -> tuple[dict, int]:
        state = self.store.load_state()
        hardware = state.get("hardware", {})
        assignment = next((item for item in hardware.get("device_assignments", []) if item["address"] == address), None)
        if assignment is None:
            raise ValueError("Kayıtlı bir donanım seçin")
        return assignment, int(hardware.get("i2c_bus", 1))

    def calibrate_probe(self, payload: dict) -> dict:
        assignment, bus = self._hardware_assignment(int(payload.get("address") or -1))
        result = I2CHardwareGateway(bus).calibrate_probe(
            assignment, str(payload.get("operation") or ""), payload.get("value"),
            confirmed=payload.get("confirmed") is True,
        )
        self._audit_action("Atlas prob kalibrasyonu", {"address": assignment["address"], "operation": payload.get("operation")})
        return result

    def run_atlas_pump(self, payload: dict) -> dict:
        if payload.get("confirmed") is not True:
            raise ValueError("Pompa işlemi açıkça onaylanmalı")
        assignment, bus = self._hardware_assignment(int(payload.get("address") or -1))
        request_id = str(payload.get("request_id") or "")
        if not request_id or len(request_id) > 96:
            raise ValueError("Pompa işlemi benzersiz bir işlem kimliği içermeli")
        # Persist a receipt before physical execution; replay never repeats a dose.
        with self.telemetry.connection() as db:
            db.execute("CREATE TABLE IF NOT EXISTS command_receipts(id TEXT PRIMARY KEY, status TEXT NOT NULL)")
            previous = db.execute("SELECT status FROM command_receipts WHERE id=?", (request_id,)).fetchone()
            if previous:
                raise ValueError("Bu pompa işlemi daha önce alındı; tekrar çalıştırılmadı")
            db.execute("INSERT INTO command_receipts VALUES(?,?)", (request_id, "pending"))
        try:
            result = I2CHardwareGateway(bus).run_atlas_pump(
                assignment, float(payload.get("volume_ml") or 0), float(payload.get("seconds") or 0), confirmed=True
            )
            with self.telemetry.connection() as db:
                db.execute("UPDATE command_receipts SET status='completed' WHERE id=?", (request_id,))
        except Exception:
            with self.telemetry.connection() as db:
                db.execute("UPDATE command_receipts SET status='failed_or_uncertain' WHERE id=?", (request_id,))
            raise
        self._audit_action("Atlas pompa işlemi", {"address": assignment["address"], "volume_ml": payload["volume_ml"],
                                                "seconds": payload["seconds"], "request_id": request_id})
        return result
