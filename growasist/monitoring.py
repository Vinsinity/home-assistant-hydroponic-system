"""Continuous, read-only monitoring of enrolled hardware and IoT channels."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Event, Lock, Thread
from zoneinfo import ZoneInfo

from .hardware_gateway import I2CHardwareGateway
from .telemetry import utc_now


class MonitoringWorker:
    def __init__(self, service) -> None:
        self.service = service
        self._stop = Event()
        self._poll_lock = Lock()
        self._thread: Thread | None = None
        self.status = {"running": False, "last_poll": None, "sample_count": 0, "error": ""}
        self._rollup_day = ""

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = Thread(target=self._run, name="growasist-monitor", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=20)
        self.status["running"] = False

    def _run(self) -> None:
        self.status["running"] = True
        while not self._stop.is_set():
            try:
                self.poll_once()
                state = self.service.store.load_state()
                interval = max(10, min(300, int(state.get("hardware", {}).get("poll_interval") or 30)))
            except Exception as error:
                # No adapter exception or URL is logged: it could contain a credential.
                self.status["error"] = f"İzleme yenilenemedi ({type(error).__name__})"
                interval = 30
            self._stop.wait(interval)

    @staticmethod
    def _context(item: dict, state: dict, interval: int) -> dict:
        item = dict(item)
        tracking = state.get('tracking', {})
        item['circuit_id'] = item['environment_id'] = tracking.get('single_environment_id', '')
        item['area_id'] = tracking.get('single_area_id', '')
        collection = state.get('cultivations', {})
        active = collection.get('records', {}).get(collection.get('active_id'), {})
        item['cultivation_id'] = active.get('id', '') if active.get('active') else ''
        item.setdefault("stale_after_seconds", interval * 3)
        return item

    def poll_once(self) -> dict:
        if not self._poll_lock.acquire(blocking=False):
            return {**self.status, "busy": True}
        try:
            state = self.service.store.load_state()
            hardware = state.get("hardware", {})
            interval = max(10, min(300, int(hardware.get("poll_interval") or 30)))
            samples = []
            assignments = hardware.get("device_assignments", [])
            if assignments:
                try:
                    samples.extend(I2CHardwareGateway(int(hardware.get("i2c_bus", 1))).read_devices(assignments))
                except Exception as error:
                    for assignment in assignments:
                        if str(assignment.get("driver", "")).startswith("atlas_"):
                            device_id = f"i2c_{int(hardware.get('i2c_bus', 1))}_{int(assignment['address']):02x}"
                            samples.extend(self.service.telemetry.mark_unavailable(device_id, f"I²C okunamadı ({type(error).__name__})"))
            devices = list(state.get("device_registry", {}).get("devices", {}).values())
            connected = [item for item in devices if item.get("connection_id")]
            if connected:
                with ThreadPoolExecutor(max_workers=4, thread_name_prefix="growasist-iot") as pool:
                    for batch in pool.map(self._poll_network, connected):
                        samples.extend(batch)
            # Environment bindings may change during slow I/O. Read the final
            # context under the mutation lock; quality comes from the driver.
            with self.service._mutation_lock:
                state = self.service.store.load_state()
                enriched = [self._context(item, state, interval) for item in samples]
                count = self.service.telemetry.record(enriched)
            self.status.update(last_poll=utc_now(), sample_count=count, error="")
            day = datetime.now(ZoneInfo("Europe/Istanbul")).date()
            if self._rollup_day != day.isoformat():
                previous_day = (day - timedelta(days=1)).isoformat()
                self.service.telemetry.daily_summary(previous_day)
                for circuit_id, circuit in state.get("tracking", {}).get("circuits", {}).items():
                    zone = circuit.get("timezone") or "Europe/Istanbul"
                    circuit_day = (datetime.now(ZoneInfo(zone)).date() - timedelta(days=1)).isoformat()
                    self.service.telemetry.daily_summary(circuit_day, circuit_id=circuit_id, timezone_name=zone)
                self.service.telemetry.prune_old_samples(90)
                self._rollup_day = day.isoformat()
            self._post_poll()
            return dict(self.status)
        finally:
            self._poll_lock.release()

    def _post_poll(self) -> None:
        from .alarms import dispatch_notifications, evaluate_alarms
        from .automation import evaluate_automation
        readings = self.service.latest_readings()
        outgoing = []
        with self.service._mutation_lock:
            state = self.service.store.load_state()
            changed, outgoing = evaluate_alarms(state, readings, notifications=self.service.notifications)
            if changed:
                self.service.store.save_state(state)
        if outgoing:
            dispatch_notifications(self.service.notifications, outgoing)
        try:
            evaluate_automation(self.service, readings)
        except Exception as error:
            self.status["error"] = f"Otomasyon değerlendirmesi başarısız ({type(error).__name__})"

    def _poll_network(self, device: dict) -> list[dict]:
        from .iot import poll_device
        try:
            connection = self.service.connections.get(device["connection_id"])
            rows = poll_device(device, connection)
            if not rows:
                return self.service.telemetry.mark_unavailable(device["id"], "Cihazdan veri alınamadı")
            return [{**item, "device_id": device["id"]} for item in rows]
        except Exception as error:
            return self.service.telemetry.mark_unavailable(device["id"], f"Bağlantı kurulamadı ({type(error).__name__})")
