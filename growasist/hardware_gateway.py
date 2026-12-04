"""Standalone Raspberry Pi hardware discovery and guarded pump operations."""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from functools import wraps
import math
import shutil
import subprocess
from threading import Event, Lock, RLock
from time import monotonic, sleep
from typing import Any, Callable
from uuid import uuid4

from custom_components.hydroponic_system.hardware.atlas_ezo import (
    DEFAULT_ADDRESSES,
    AtlasProtocolError,
    AtlasEzoBus,
)
from .atlas_catalog import ATLAS_DRIVERS, AtlasModel, lookup_model
from custom_components.hydroponic_system.hardware.motor_hat import (
    MotorHatInventory,
    WaveshareMotorHatController,
)


_BUS_LOCKS: dict[int, Any] = {}
_LOCK_GUARD = Lock()
_ACTIVE_RUNS: set[Event] = set()
_SHUTDOWN = Event()
_PUMP_CALIBRATIONS: dict[tuple[int, int], dict[str, Any]] = {}


def _bus_lock(bus_number: int):
    with _LOCK_GUARD:
        return _BUS_LOCKS.setdefault(bus_number, RLock())


def _serialized(method):
    @wraps(method)
    def wrapped(self, *args, **kwargs):
        with self._lock:
            return method(self, *args, **kwargs)
    return wrapped


def cancel_active_operations(*, shutdown: bool = False) -> int:
    """Ask active bounded runs to stop; the server must then join its workers.

    This is cooperative shutdown, not a substitute for a physical power cutoff
    when the process or the I2C bus itself fails.
    """
    with _LOCK_GUARD:
        if shutdown:
            _SHUTDOWN.set()
            _PUMP_CALIBRATIONS.clear()
        active = tuple(_ACTIVE_RUNS)
    for event in active:
        event.set()
    return len(active)


def allow_hardware_operations() -> None:
    """Reset the shutdown latch when starting a new service lifecycle."""
    _SHUTDOWN.clear()


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class I2CHardwareGateway:
    """Own real I2C discovery and bounded motor actions for the appliance."""

    def __init__(
        self,
        bus_number: int = 1,
        *,
        device_path: str | Path | None = None,
        atlas_factory: Callable[[int], Any] = AtlasEzoBus,
        motor_inventory_factory: Callable[[int], Any] = MotorHatInventory,
        motor_controller_factory: Callable[..., Any] = WaveshareMotorHatController,
    ) -> None:
        self.bus_number = int(bus_number)
        self._lock = _bus_lock(self.bus_number)
        self.device_path = Path(device_path or f"/dev/i2c-{self.bus_number}")
        self._atlas_factory = atlas_factory
        self._motor_inventory_factory = motor_inventory_factory
        self._motor_controller_factory = motor_controller_factory
        self._last_i2c_recovery_at = 0.0

    @staticmethod
    def _candidate_id(bus_number: int, address: int) -> str:
        return f"i2c_{bus_number}_{address:02x}"

    def _base_candidate(self, address: int) -> dict[str, Any]:
        return {
            "id": self._candidate_id(self.bus_number, address),
            "transport": "i2c",
            "bus": self.bus_number,
            "path": str(self.device_path),
            "address": address,
            "address_hex": f"0x{address:02X}",
            "online": True,
            "supported": True,
            "last_seen": _utc_now(),
            "enrolled": False,
            "configured": False,
            "status": "detected",
        }

    @_serialized
    def scan(self, assignments: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        """Query identities/registers without changing configuration or outputs.

        I2C identity requests necessarily write the read-only ASCII 'i' command.
        We do not probe every address with commands intended for another model.
        """
        configured = {
            int(item["address"]): item
            for item in assignments or []
            if isinstance(item, dict) and isinstance(item.get("address"), int)
        }
        health = {
            "available": self.device_path.exists(),
            "path": str(self.device_path),
            "error": "" if self.device_path.exists() else f"{self.device_path} bulunamadı",
        }
        candidates: dict[str, dict[str, Any]] = {}
        warnings: list[str] = []

        if self.device_path.exists():
            atlas_addresses = set(DEFAULT_ADDRESSES)
            atlas_addresses.update(
                address
                for address, item in configured.items()
                if str(item.get("driver", "")).startswith("atlas_")
            )
            atlas = None
            try:
                atlas = self._atlas_factory(self.bus_number)
                for device in atlas.discover(sorted(atlas_addresses)):
                    model = lookup_model(device.device_type)
                    driver = model.driver if model else ""
                    candidate = self._base_candidate(device.address)
                    candidate.update({
                        "chip": "Atlas Scientific EZO",
                        "model": f"EZO {str(device.device_type).upper()}",
                        "firmware": device.firmware or "",
                        "suggested_driver": driver,
                        "driver_locked": True,
                        "identity_verified": True,
                        "requires_driver_confirmation": False,
                        "supported": model is not None,
                        "kind": model.kind if model else "unknown",
                        "capabilities": model.capabilities() if model else {"identify": True, "read": False},
                        "unsupported_reason": "" if model else "Atlas modeli tanındı ancak bu model için sürücü yok",
                    })
                    candidates[candidate["id"]] = candidate
            except (OSError, AtlasProtocolError, UnicodeError) as error:
                health["available"] = False
                health["error"] = str(error)
                warnings.append(f"Atlas taraması: {error}")
            finally:
                if atlas is not None:
                    atlas.close()

            inventory = None
            try:
                inventory = self._motor_inventory_factory(self.bus_number)
                known_atlas = {item["address"] for item in candidates.values()}
                known_atlas.update(address for address, item in configured.items()
                                   if str(item.get("driver", "")).startswith("atlas_"))
                for hat in inventory.discover([address for address in range(0x40, 0x60)
                                               if address not in known_atlas]):
                    candidate = self._base_candidate(hat.address)
                    candidate.update({
                        "chip": "PCA9685 uyumlu yanıt",
                        "model": "PWM denetleyici adayı",
                        "firmware": "",
                        "mode1": hat.mode1,
                        "prescale": hat.prescale,
                        "suggested_driver": "pca9685_generic",
                        "driver_locked": False,
                        "identity_verified": False,
                        "requires_driver_confirmation": True,
                    })
                    candidates[candidate["id"]] = candidate
            except OSError as error:
                health["available"] = False
                health["error"] = str(error)
                warnings.append(f"Motor kartı taraması: {error}")
            finally:
                if inventory is not None:
                    inventory.close()

        for address, assignment in configured.items():
            candidate_id = self._candidate_id(self.bus_number, address)
            candidate = candidates.get(candidate_id)
            if candidate is None:
                candidate = self._base_candidate(address)
                candidate.update({
                    "chip": "Yapılandırılmış cihaz",
                    "model": str(assignment.get("name") or f"I²C 0x{address:02X}"),
                    "firmware": "",
                    "suggested_driver": str(assignment.get("driver") or ""),
                    "driver_locked": str(assignment.get("driver", "")).startswith("atlas_"),
                    "identity_verified": False,
                    "requires_driver_confirmation": str(assignment.get("driver")) in {
                        "waveshare_motor_hat", "pca9685_generic",
                    },
                    "online": False,
                    "last_seen": "",
                    "status": "offline",
                })
                candidates[candidate_id] = candidate
            candidate.update({
                "configured": True,
                "enrolled": True,
                "driver": str(assignment.get("driver") or ""),
                "name": str(assignment.get("name") or candidate.get("model") or ""),
                "status": "online" if candidate.get("online") else "offline",
            })

        return {
            "health": health,
            "candidates": candidates,
            "last_scan": {
                "finished_at": _utc_now(),
                "candidate_count": len(candidates),
                "online_count": sum(bool(item.get("online")) for item in candidates.values()),
                "warnings": warnings,
            },
        }

    @_serialized
    def verify_motor_hat(self, address: int) -> dict[str, int]:
        """Fresh read-only register check immediately before a motor action."""
        inventory = self._motor_inventory_factory(self.bus_number)
        try:
            devices = inventory.discover([int(address)])
        finally:
            inventory.close()
        if not devices:
            raise ValueError(f"0x{int(address):02X} adresindeki motor kartı yanıt vermiyor")
        return {"mode1": devices[0].mode1, "prescale": devices[0].prescale}

    @_serialized
    def run_pump(self, address: int, channel: str, seconds: float, speed: int) -> None:
        """Verify the assigned controller and run once with cooperative shutdown."""
        if _SHUTDOWN.is_set():
            raise RuntimeError("Servis kapanıyor; yeni motor işlemi başlatılamaz")
        self.verify_motor_hat(address)
        controller = self._motor_controller_factory(
            bus_number=self.bus_number,
            address=int(address),
        )
        cancelled = Event()
        controller.stop_event = cancelled
        with _LOCK_GUARD:
            if _SHUTDOWN.is_set():
                controller.close()
                raise RuntimeError("Servis kapanıyor; yeni motor işlemi başlatılamaz")
            _ACTIVE_RUNS.add(cancelled)
        try:
            controller.timed_run(str(channel).upper(), float(seconds), int(speed))
        finally:
            try:
                controller.close()
            finally:
                with _LOCK_GUARD:
                    _ACTIVE_RUNS.discard(cancelled)

    @staticmethod
    def _setting(bus, address: int, command: str) -> str:
        response = bus.command(address, command, processing_time=0.3)
        fields = [part.strip() for part in response.lstrip("?,").split(",")]
        expected = command.split(",", 1)[0].upper()
        if len(fields) != 2 or fields[0].upper() != expected or not fields[1]:
            raise AtlasProtocolError(f"{command}: beklenmeyen yanıt {response!r}")
        return fields[1]

    def _row(self, assignment, channel, value, quality, error, metadata):
        return {
            "device_id": self._candidate_id(self.bus_number, int(assignment["address"])),
            "channel_id": channel.channel_id,
            "name": f"{assignment.get('name') or metadata.get('model', 'Atlas')} · {channel.name}",
            "value": value,
            "unit": channel.unit,
            "quality": quality,
            "error": error,
            "observed_at": _utc_now(),
            "kind": "sensor",
            "metadata": deepcopy(metadata),
        }

    @staticmethod
    def _numeric_fields(model: AtlasModel, output_parameters: tuple[str, ...], response: str):
        """Parse only a proven output shape, including named HUM/RGB markers."""
        tokens = [part.strip() for part in response.split(",")]
        groups = model.outputs or (("", tuple(c.channel_id for c in model.channels)),)
        parsed = {}
        for parameter, channel_ids in groups:
            if model.outputs and parameter not in output_parameters:
                continue
            # HUM emits 'Dew,<value>'; RGB variants can identify LUX/CIE groups.
            if parameter in {"DEW", "LUX", "CIE"} and tokens and tokens[0].upper() == parameter:
                tokens.pop(0)
            for channel_id in channel_ids:
                if not tokens:
                    raise AtlasProtocolError("Açık çıkışlar ile ölçüm alanı sayısı uyuşmuyor")
                try:
                    parsed[channel_id] = float(tokens.pop(0))
                except ValueError as error:
                    raise AtlasProtocolError(f"Sayısal olmayan ölçüm: {response!r}") from error
        if tokens or not parsed:
            raise AtlasProtocolError("Açık çıkışlar ile ölçüm alanı sayısı uyuşmuyor")
        return parsed

    def _read_probe(self, assignment: dict, model: AtlasModel, temperatures: dict[str, float]):
        address = int(assignment["address"])
        metadata = {"address": address, "bus": self.bus_number, "model": model.model,
                    "driver": model.driver, "firmware": "", "calibration_status": None}
        bus = None
        try:
            bus = self._atlas_factory(self.bus_number)
            device = bus.identify(address)
            actual = lookup_model(device.device_type)
            if actual is None or actual.driver != model.driver:
                raise AtlasProtocolError(f"Atanan model {model.model}; bulunan model {device.device_type}. Yeniden eşleştirin.")
            metadata["firmware"] = device.firmware or ""
            outputs = ()
            if model.outputs:
                outputs = bus.output_parameters(device)
                allowed = {parameter for parameter, _ in model.outputs}
                if not outputs or not set(outputs) <= allowed:
                    raise AtlasProtocolError(f"Desteklenmeyen çıkış yapılandırması: {outputs}")
                metadata["output_parameters"] = list(outputs)
            scale = "C"
            if model.model == "RTD":
                scale = self._setting(bus, address, "S,?").upper()
                if scale not in {"C", "F", "K"}:
                    raise AtlasProtocolError("RTD sıcaklık ölçeği doğrulanamadı")
                metadata["native_scale"] = scale
            if model.model == "PRS":
                unit = self._setting(bus, address, "U,?").lower()
                if unit not in {"psi", "atm", "bar", "kpa", "inh2o", "cmh2o"}:
                    raise AtlasProtocolError("Basınç birimi doğrulanamadı")
                metadata["native_unit"] = unit
            if model.model == "FLO":
                period = self._setting(bus, address, "Frp,?").lower()
                if period not in {"s", "m", "h"}:
                    raise AtlasProtocolError("Akış zaman birimi doğrulanamadı")
                metadata["flow_period"] = period
                metadata["conversion_factor"] = self._setting(bus, address, "CF,?")
                # Custom K tables can encode any physical volume unit. CF=1 does
                # not prove liters, so never guess units from the device address.
                volume_unit = assignment.get("flow_volume_unit")
                if volume_unit not in {"L", "mL", "gal"}:
                    raise AtlasProtocolError("Akış metre K tanımının hacim birimini ayarlayın: L, mL veya gal")
                metadata["volume_unit"] = volume_unit
            if model.model in {"PH", "EC", "DO"}:
                source = str(assignment.get("temperature_source_id") or "")
                if source:
                    if source not in temperatures:
                        raise AtlasProtocolError("Sıcaklık kompanzasyonu için eşlenen RTD ölçümü geçersiz veya çevrimdışı")
                    temperature = temperatures[source]
                    if not -20 <= temperature <= 100:
                        raise AtlasProtocolError("Kompanzasyon sıcaklığı izin verilen aralığın dışında")
                    bus.command(address, f"T,{temperature:g}", processing_time=0.3)
                    metadata["temperature_source_id"] = source
                    metadata["compensation_temperature_c"] = temperature
                    metadata["compensation_mode"] = "mapped_rtd"
                else:
                    metadata["compensation_mode"] = "device_setting"
            # Diagnostic queries must not make an otherwise sound numeric read
            # disappear; their own failures stay visible in metadata.
            queries = {}
            if model.calibration_query:
                queries["calibration_status"] = model.calibration_query
            if model.model in {"PH", "EC", "DO"}:
                queries["temperature_setting"] = "T,?"
            if model.model == "PH":
                queries["extended_scale"] = "pHext,?"
            if model.model == "EC":
                queries.update({"probe_k": "K,?", "tds_factor": "TDS,?"})
            if model.model == "DO":
                queries.update({"salinity_setting": "S,?", "pressure_setting": "P,?"})
            for name, query in queries.items():
                try:
                    metadata[name] = bus.command(address, query, processing_time=0.3)
                except (OSError, ValueError, RuntimeError, UnicodeError) as error:
                    metadata.setdefault("diagnostic_errors", {})[name] = str(error)
            calibration = str(metadata.get("calibration_status") or "")
            parts = calibration.lstrip("?,").split(",")
            metadata["calibration_state"] = (
                "calibrated" if len(parts) == 2 and parts[1].isdigit() and int(parts[1]) > 0
                else "uncalibrated" if len(parts) == 2 and parts[1] == "0" else "unknown"
            )
            if metadata["calibration_state"] == "uncalibrated" and model.model in {"CO2", "O2", "HUM", "PRS"}:
                metadata["calibration_state"] = "factory"
            response = bus.command(address, "R", processing_time=model.processing_time, response_length=96)
            metadata["raw_response"] = response
            if model.model == "PRS":
                parts = response.split(",")
                if len(parts) == 2:
                    if parts[1].strip().lower() != metadata["native_unit"]:
                        raise AtlasProtocolError("Basınç yanıtındaki birim U,? ile uyuşmuyor")
                    response = parts[0]
            parsed = self._numeric_fields(model, outputs, response)
            rows = []
            for channel in model.channels:
                if channel.channel_id not in parsed:
                    continue
                value = parsed[channel.channel_id]
                from .probe_diagnostics import interpret
                row_metadata = deepcopy(metadata)
                quality, error = interpret(model.model, value, row_metadata)
                if model.model == "RTD" and quality != "invalid":
                    if scale == "F":
                        value = (value - 32) * 5 / 9
                    elif scale == "K":
                        value -= 273.15
                minimum, maximum = channel.minimum, channel.maximum
                if model.model == "PH" and row_metadata.get("measurement_range", {}).get("verified"):
                    minimum = row_metadata["measurement_range"]["minimum"]
                    maximum = row_metadata["measurement_range"]["maximum"]
                if not math.isfinite(value):
                    error = "Ölçüm sonlu bir sayı değil"
                elif minimum is not None and value < minimum:
                    error = error or "Ölçüm sensör aralığının altında"
                elif maximum is not None and value > maximum:
                    error = "Ölçüm sensör aralığının üstünde"
                row = self._row(assignment, channel, None if error else round(value, 6),
                                "invalid" if error and quality != "suspect" else quality, error, row_metadata)
                if model.model == "PRS":
                    row["unit"] = {"kpa": "kPa", "inh2o": "inH₂O", "cmh2o": "cmH₂O"}.get(metadata["native_unit"], metadata["native_unit"])
                if model.model == "FLO":
                    row["unit"] = metadata["volume_unit"]
                    if channel.channel_id == "flow_rate":
                        row["unit"] += "/" + {"s": "s", "m": "min", "h": "h"}[metadata["flow_period"]]
                rows.append(row)
            return rows
        except (OSError, ValueError, RuntimeError, UnicodeError) as error:
            quality = "unavailable" if isinstance(error, OSError) else "invalid"
            channels = model.channels
            if "output_parameters" in metadata:
                enabled = {channel for parameter, group in model.outputs
                           if parameter in metadata["output_parameters"] for channel in group}
                channels = tuple(channel for channel in channels if channel.channel_id in enabled)
            return [self._row(assignment, channel, None, quality, str(error), metadata) for channel in channels]
        finally:
            if bus is not None:
                try:
                    bus.close()
                except OSError:
                    # A failed close must not erase other devices' measurements.
                    pass

    def _recover_i2c_bus(self) -> bool:
        """Pulse SCL (GPIO3) 16 times via pinctrl to release a stuck SDA line on /dev/i2c-1."""
        if self.bus_number != 1 or self.device_path != Path("/dev/i2c-1"):
            return False
        now = monotonic()
        if now - self._last_i2c_recovery_at < 30.0:
            return False
        pinctrl = shutil.which("pinctrl")
        if not pinctrl:
            return False
        self._last_i2c_recovery_at = now
        try:
            subprocess.run([pinctrl, "set", "3", "op", "dh"], check=False, timeout=2, capture_output=True)
            for _ in range(16):
                subprocess.run([pinctrl, "set", "3", "op", "dl"], check=False, timeout=2, capture_output=True)
                sleep(0.002)
                subprocess.run([pinctrl, "set", "3", "op", "dh"], check=False, timeout=2, capture_output=True)
                sleep(0.002)
            subprocess.run([pinctrl, "set", "2", "a3", "pu"], check=False, timeout=2, capture_output=True)
            subprocess.run([pinctrl, "set", "3", "a3", "pu"], check=False, timeout=2, capture_output=True)
            return True
        except Exception:
            return False

    @_serialized
    def read_devices(self, assignments: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Read enrolled sensors with fresh identities and per-probe quality.

        No output enabling, calibration or actuator command is sent here. A
        temperature assignment explicitly authorizes the corresponding T,n
        compensation update; RTD values must be valid in this same read cycle.
        """
        selected = [item for item in assignments if isinstance(item, dict)
                    and item.get("driver") in ATLAS_DRIVERS
                    and ATLAS_DRIVERS[item["driver"]].kind == "sensor"]
        selected.sort(key=lambda item: item["driver"] != "atlas_rtd")

        def _poll_once() -> list[dict[str, Any]]:
            out = []
            temperatures: dict[str, float] = {}
            for item in selected:
                model = ATLAS_DRIVERS[item["driver"]]
                current = self._read_probe(item, model, temperatures)
                out.extend(current)
                for row in current:
                    if row["channel_id"] == "water_temperature" and row["quality"] == "valid":
                        temperatures[row["device_id"]] = row["value"]
            return out

        rows = _poll_once()
        if selected and rows and all(
            r.get("quality") == "unavailable"
            and any(tag in str(r.get("error", "")) for tag in ("Input/output error", "Connection timed out", "Errno 5", "Errno 110"))
            for r in rows
        ):
            if self._recover_i2c_bus():
                rows = _poll_once()
        return rows

    @_serialized
    def calibrate_probe(self, assignment: dict, operation: str, value=None, *, confirmed=False):
        """Apply only a supported, confirmed calibration to a fresh identity."""
        if confirmed is not True:
            raise ValueError("Prob kalibrasyonu için fiziksel onay gerekli")
        model = ATLAS_DRIVERS.get(assignment.get("driver"))
        if model is None or operation not in model.calibration_operations:
            raise ValueError("Bu model için kalibrasyon işlemi desteklenmiyor")
        bus = self._atlas_factory(self.bus_number)
        try:
            device = bus.identify(int(assignment["address"]))
            if lookup_model(device.device_type) != model:
                raise ValueError("Prob kimliği atanan sürücüyle uyuşmuyor")
            if model.model == "RTD" and operation == "reference":
                if value is None or isinstance(value, bool) or not math.isfinite(float(value)) or not -126 <= float(value) <= 1254:
                    raise ValueError("RTD referansı geçerli bir Celsius sıcaklığı olmalı")
                scale = self._setting(bus, device.address, "S,?").upper()
                value = {"C": lambda v: v, "F": lambda v: v * 9 / 5 + 32,
                         "K": lambda v: v + 273.15}.get(scale, lambda v: None)(float(value))
                if value is None:
                    raise ValueError("RTD sıcaklık ölçeği doğrulanamadı")
            result = bus.calibrate(device, operation, value)
            status = bus.command(device.address, model.calibration_query, processing_time=0.3)
            return {"result": result, "calibration_status": status, "model": model.model, "observed_at": _utc_now()}
        finally:
            bus.close()

    @_serialized
    def run_atlas_pump(self, assignment: dict, volume_ml: float, seconds: float, *, confirmed=False):
        """Use the EZO's own finite-volume/timed mode plus a host-side stop.

        No continuous, reverse or startup dispense command is accepted. The
        circuit must already have a volume/time calibration and startup pumping
        must be disabled. Actual dispensed volume needs physical measurement.
        """
        if confirmed is not True:
            raise ValueError("Pompa çalıştırmak için fiziksel onay gerekli")
        if _SHUTDOWN.is_set():
            raise RuntimeError("Servis kapanıyor; yeni pompa işlemi başlatılamaz")
        if isinstance(volume_ml, bool) or isinstance(seconds, bool):
            raise ValueError("Hacim ve süre sayı olmalı")
        model = ATLAS_DRIVERS.get(assignment.get("driver"))
        if model is None or model.kind != "pump":
            raise ValueError("Atanan cihaz desteklenen bir EZO pompa değil")
        volume_ml, seconds = float(volume_ml), float(seconds)
        minimum = model.capabilities()["min_volume_ml"]
        if not math.isfinite(volume_ml) or not minimum <= volume_ml <= 10:
            raise ValueError(f"EZO {model.model} pompa hacmi {minimum}–10 ml arasında olmalı")
        if model.model == "PMPL" and not volume_ml.is_integer():
            raise ValueError("EZO PMPL pompa hacmi tam sayı olmalı")
        if not math.isfinite(seconds) or not 2 <= seconds <= 30:
            raise ValueError("EZO pompa süresi 2–30 saniye arasında olmalı")
        bus = self._atlas_factory(self.bus_number)
        cancelled = Event()
        try:
            device = bus.identify(int(assignment["address"]))
            if lookup_model(device.device_type) != model:
                raise ValueError("EZO pompa kimliği atamayla uyuşmuyor")
            calibrated = self._setting(bus, device.address, "Cal,?")
            if calibrated not in {"2", "3"}:
                raise ValueError("Pompanın hacim/zaman kalibrasyonu tamamlanmalı")
            if self._setting(bus, device.address, "Dstart,?").lower() not in {"0", "0.00", "off"}:
                raise ValueError("Pompanın açılışta dozaj ayarı önce kapatılmalı")
            _PUMP_CALIBRATIONS.pop((self.bus_number, device.address), None)
            bus.command(device.address, "X", processing_time=0.3)
            with _LOCK_GUARD:
                if _SHUTDOWN.is_set():
                    raise RuntimeError("Servis kapanıyor; yeni pompa işlemi başlatılamaz")
                _ACTIVE_RUNS.add(cancelled)
            try:
                # Both amount and time survive a loss of the host process.
                if cancelled.is_set():
                    raise RuntimeError("Pompa işlemi kapanış nedeniyle iptal edildi")
                result = bus.command(device.address, f"D,{volume_ml:g},{seconds / 60:.6f}", processing_time=0.3)
                if result.strip() not in {"", "*OK"}:
                    raise AtlasProtocolError(f"Pompa doz komutunu kabul etmedi: {result}")
                cancelled.wait(seconds)
            finally:
                bus.command(device.address, "X", processing_time=0.3)
            status = bus.command(device.address, "D,?", processing_time=0.3)
            fields = status.lstrip("?,").split(",")
            if len(fields) != 3 or fields[0].upper() != "D" or fields[-1].strip() != "0":
                raise AtlasProtocolError("Pompanın durduğu doğrulanamadı")
            return {"requested_volume_ml": volume_ml, "seconds": seconds, "stopped": True,
                    "interrupted": cancelled.is_set(), "observed_at": _utc_now()}
        finally:
            with _LOCK_GUARD:
                _ACTIVE_RUNS.discard(cancelled)
            bus.close()

    @staticmethod
    def _pump_stopped(bus, address: int, expected_volume: float | None = None) -> str:
        status = bus.command(address, "D,?", processing_time=0.3)
        fields = status.lstrip("?,").split(",")
        if len(fields) != 3 or fields[0].upper() != "D" or fields[-1].strip() != "0":
            raise AtlasProtocolError("Pompanın durduğu doğrulanamadı")
        if expected_volume is not None:
            try:
                volume = float(fields[1])
            except ValueError:
                volume = float("nan")
            if not math.isfinite(volume) or not math.isclose(volume, expected_volume):
                raise AtlasProtocolError("Pompanın son denemesi değişmiş; kalibrasyon denemesini tekrarlayın")
        return status

    @_serialized
    def run_atlas_pump_calibration(self, assignment: dict, *, confirmed=False,
                                   water_only=False, tubing_ready=False) -> dict[str, Any]:
        """Run one fixed, finite water trial before accepting a measured volume.

        Atlas specifies water and primed tubing, with independent volume/time
        calibration via D,ml,min then Cal,actual_ml. An uncalibrated circuit can
        run this finite mode. PMP-L needs a much larger trial than the small PMP.
        """
        if any(value is not True for value in (confirmed, water_only, tubing_ready)):
            raise ValueError("Ayrı ölçüm kabı, temiz su ve suyla dolu havasız hortum onayı gerekli")
        if _SHUTDOWN.is_set():
            raise RuntimeError("Servis kapanıyor; kalibrasyon denemesi başlatılamaz")
        model = ATLAS_DRIVERS.get(assignment.get("driver"))
        if model is None or model.kind != "pump":
            raise ValueError("Atanan cihaz desteklenen bir EZO pompa değil")
        volume = 150 if model.model == "PMPL" else 10
        seconds = 30
        key = (self.bus_number, int(assignment["address"]))
        _PUMP_CALIBRATIONS.pop(key, None)
        bus = self._atlas_factory(self.bus_number)
        cancelled = Event()
        try:
            device = bus.identify(key[1])
            if lookup_model(device.device_type) != model:
                raise ValueError("EZO pompa kimliği atamayla uyuşmuyor")
            self._pump_stopped(bus, device.address)
            if self._setting(bus, device.address, "Dstart,?").lower() not in {"0", "0.00", "off"}:
                raise ValueError("Pompanın açılışta dozaj ayarı önce kapatılmalı")
            calibration_before = self._setting(bus, device.address, "Cal,?")
            if calibration_before not in {"0", "1", "2", "3"}:
                raise AtlasProtocolError("Pompanın kalibrasyon durumu doğrulanamadı")
            with _LOCK_GUARD:
                if _SHUTDOWN.is_set():
                    raise RuntimeError("Servis kapanıyor; kalibrasyon denemesi başlatılamaz")
                _ACTIVE_RUNS.add(cancelled)
            try:
                if cancelled.is_set():
                    raise RuntimeError("Kalibrasyon denemesi iptal edildi")
                result = bus.command(device.address, f"D,{volume},0.5", processing_time=0.3)
                if result.strip() not in {"", "*OK"}:
                    raise AtlasProtocolError(f"Pompa deneme komutunu kabul etmedi: {result}")
                cancelled.wait(seconds)
                if cancelled.is_set():
                    raise RuntimeError("Kalibrasyon denemesi yarım kaldı; ölçüm kaydedilemez")
                # Completion must be natural; a host stop must not calibrate a partial dose.
                self._pump_stopped(bus, device.address, volume)
            finally:
                bus.command(device.address, "X", processing_time=0.3)
            self._pump_stopped(bus, device.address, volume)
            receipt = {
                "run_token": uuid4().hex, "device_id": self._candidate_id(*key),
                "model": model.model, "firmware": device.firmware or "",
                "requested_volume_ml": volume, "seconds": seconds, "stopped": True,
                "mode": "volume_time", "measured_volume_min_ml": volume * 0.5,
                "measured_volume_max_ml": volume * 1.5, "expires_after_seconds": 900,
                "observed_at": _utc_now(),
            }
            with _LOCK_GUARD:
                if _SHUTDOWN.is_set() or cancelled.is_set():
                    raise RuntimeError("Kalibrasyon denemesi kapanış nedeniyle geçersiz")
                _PUMP_CALIBRATIONS[key] = {
                    **receipt, "expires_monotonic": monotonic() + 900,
                    "calibration_before": calibration_before,
                }
            return receipt
        finally:
            with _LOCK_GUARD:
                _ACTIVE_RUNS.discard(cancelled)
            bus.close()

    @_serialized
    def complete_atlas_pump_calibration(self, assignment: dict, run_token: str,
                                        measured_volume_ml: float, *, confirmed=False) -> dict[str, Any]:
        """Commit the cup measurement to exactly one recent completed trial."""
        if confirmed is not True:
            raise ValueError("Ölçülen hacmi kaydetmek için fiziksel onay gerekli")
        if _SHUTDOWN.is_set():
            raise RuntimeError("Servis kapanıyor; kalibrasyon kaydedilemez")
        model = ATLAS_DRIVERS.get(assignment.get("driver"))
        key = (self.bus_number, int(assignment["address"]))
        pending = _PUMP_CALIBRATIONS.get(key)
        if (model is None or model.kind != "pump" or not pending
                or not isinstance(run_token, str) or pending["run_token"] != run_token
                or pending["model"] != model.model or monotonic() > pending["expires_monotonic"]):
            raise ValueError("Geçerli bir kalibrasyon denemesi bulunamadı; denemeyi tekrarlayın")
        if isinstance(measured_volume_ml, bool):
            raise ValueError("Ölçülen hacim sayı olmalı")
        measured = float(measured_volume_ml)
        if (not math.isfinite(measured)
                or not pending["measured_volume_min_ml"] <= measured <= pending["measured_volume_max_ml"]):
            raise ValueError("Ölçüm beklenen aralığın dışında; suyu, hortumu ve ölçüm kabını kontrol edin")
        # Consume before any write: a lost I2C acknowledgement must not allow replay.
        _PUMP_CALIBRATIONS.pop(key, None)
        bus = self._atlas_factory(self.bus_number)
        try:
            device = bus.identify(key[1])
            if lookup_model(device.device_type) != model or (device.firmware or "") != pending["firmware"]:
                raise ValueError("Kalibrasyon denemesindeki pompa kimliği değişmiş")
            self._pump_stopped(bus, device.address, pending["requested_volume_ml"])
            if self._setting(bus, device.address, "Cal,?") != pending["calibration_before"]:
                raise AtlasProtocolError("Pompa kalibrasyonu denemeden sonra değişmiş")
            result = bus.command(device.address, f"Cal,{measured:g}", processing_time=0.3)
            if result.strip() not in {"", "*OK"}:
                raise AtlasProtocolError(f"Pompa kalibrasyonu kabul etmedi: {result}")
            status = self._setting(bus, device.address, "Cal,?")
            if status not in {"2", "3"}:
                raise AtlasProtocolError("Hacim/zaman kalibrasyonu pompadan doğrulanamadı")
            return {"device_id": pending["device_id"], "model": model.model,
                    "mode": "volume_time", "measured_volume_ml": measured,
                    "calibration_status": "?Cal," + status, "calibration_state": "calibrated",
                    "stopped": True, "observed_at": _utc_now()}
        finally:
            bus.close()
