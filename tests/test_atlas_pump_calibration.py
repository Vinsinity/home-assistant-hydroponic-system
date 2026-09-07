"""Manufacturer water-cup calibration protocol, with no physical I2C access."""

from __future__ import annotations

from threading import Event

import pytest

from custom_components.hydroponic_system.hardware.atlas_ezo import AtlasDevice, AtlasProtocolError
from growasist.atlas_catalog import ATLAS_MODELS
from growasist.hardware_gateway import I2CHardwareGateway, allow_hardware_operations, cancel_active_operations
import growasist.hardware_gateway as gateway_module


class PumpFixture:
    def __init__(self, model="PMP"):
        self.model, self.address = model, 0x67 if model == "PMP" else 0x6D
        self.calls = []
        self.calibration = "0"
        self.last_volume = "0"
        self.running = False
        self.close_count = 0
        self.never_completes = False
        self.reject_calibration = False

    def identify(self, address):
        self.calls.append("i")
        return AtlasDevice(address, self.model, "3.0")

    def command(self, address, command, **kwargs):
        self.calls.append(command)
        if command == "Dstart,?":
            return "?Dstart,0"
        if command == "Cal,?":
            return "?Cal," + self.calibration
        if command.startswith("Cal,"):
            if self.reject_calibration:
                raise OSError("Acknowledgement lost")
            self.calibration = "2"
            return ""
        if command == "D,?":
            return f"?D,{self.last_volume},{int(self.running)}"
        if command.startswith("D,"):
            self.last_volume = command.split(",")[1]
            self.running = self.never_completes
            return ""
        if command == "X":
            self.running = False
            return ""
        raise AssertionError(command)

    def close(self):
        self.close_count += 1

    @property
    def assignment(self):
        return {"address": self.address, "driver": ATLAS_MODELS[self.model].driver}

    def gateway(self):
        return I2CHardwareGateway(atlas_factory=lambda _: self)


@pytest.fixture(autouse=True)
def reset_calibrations(monkeypatch):
    allow_hardware_operations()
    gateway_module._PUMP_CALIBRATIONS.clear()
    monkeypatch.setattr(Event, "wait", lambda self, timeout=None: False)
    yield
    gateway_module._PUMP_CALIBRATIONS.clear()
    allow_hardware_operations()


def trial(fixture):
    return fixture.gateway().run_atlas_pump_calibration(
        fixture.assignment, confirmed=True, water_only=True, tubing_ready=True)


@pytest.mark.parametrize("model,volume,actual", [("PMP", 10, 9.8), ("PMPL", 150, 146.2)])
def test_uncalibrated_water_trial_then_measured_volume_commit(model, volume, actual):
    fixture = PumpFixture(model)
    receipt = trial(fixture)
    assert receipt["requested_volume_ml"] == volume
    assert receipt["seconds"] == 30
    assert receipt["stopped"] is True
    assert f"D,{volume},0.5" in fixture.calls
    assert fixture.calls[-3:] == ["D,?", "X", "D,?"]
    assert not any(command.startswith("Cal,") and command != "Cal,?" for command in fixture.calls)
    # HTTP requests can construct new gateways; the receipt belongs to this bus/device.
    result = fixture.gateway().complete_atlas_pump_calibration(
        fixture.assignment, receipt["run_token"], actual, confirmed=True)
    assert result["calibration_status"] == "?Cal,2"
    assert result["measured_volume_ml"] == actual
    assert f"Cal,{actual}" in fixture.calls
    assert fixture.close_count == 2
    with pytest.raises(ValueError, match="Geçerli"):
        fixture.gateway().complete_atlas_pump_calibration(
            fixture.assignment, receipt["run_token"], actual, confirmed=True)


@pytest.mark.parametrize("missing", ["confirmed", "water_only", "tubing_ready"])
def test_trial_requires_every_physical_precondition_before_opening_bus(missing):
    gateway = I2CHardwareGateway(atlas_factory=lambda _: pytest.fail("Must not open bus"))
    args = dict(confirmed=True, water_only=True, tubing_ready=True)
    args[missing] = False
    with pytest.raises(ValueError, match="onayı"):
        gateway.run_atlas_pump_calibration({"address": 0x67, "driver": "atlas_pmp"}, **args)


@pytest.mark.parametrize("measured", [float("nan"), 0, 1, 16, True])
def test_invalid_measurement_does_not_write_or_consume_good_trial(measured):
    fixture = PumpFixture()
    receipt = trial(fixture)
    before = list(fixture.calls)
    with pytest.raises(ValueError):
        fixture.gateway().complete_atlas_pump_calibration(
            fixture.assignment, receipt["run_token"], measured, confirmed=True)
    assert fixture.calls == before
    assert gateway_module._PUMP_CALIBRATIONS


def test_trial_timeout_cannot_calibrate_a_host_stopped_partial_dose():
    fixture = PumpFixture()
    fixture.never_completes = True
    with pytest.raises(AtlasProtocolError, match="durduğu"):
        trial(fixture)
    assert fixture.calls[-1] == "X"
    assert fixture.running is False
    assert not gateway_module._PUMP_CALIBRATIONS


def test_shutdown_interrupts_trial_without_issuing_a_commit_token(monkeypatch):
    fixture = PumpFixture()
    monkeypatch.setattr(Event, "wait", lambda self, timeout=None: cancel_active_operations(shutdown=True))
    with pytest.raises(RuntimeError, match="yarım"):
        trial(fixture)
    assert fixture.calls[-1] == "X"
    assert not gateway_module._PUMP_CALIBRATIONS


def test_expired_or_forged_token_cannot_open_hardware(monkeypatch):
    fixture = PumpFixture()
    receipt = trial(fixture)
    gateway = I2CHardwareGateway(atlas_factory=lambda _: pytest.fail("Must not open bus"))
    with pytest.raises(ValueError, match="Geçerli"):
        gateway.complete_atlas_pump_calibration(fixture.assignment, "forged", 9.8, confirmed=True)
    monkeypatch.setattr(gateway_module, "monotonic", lambda: float("inf"))
    with pytest.raises(ValueError, match="Geçerli"):
        gateway.complete_atlas_pump_calibration(fixture.assignment, receipt["run_token"], 9.8, confirmed=True)


@pytest.mark.parametrize("change", ["another_trial", "another_dose", "last_volume", "calibration", "shutdown"])
def test_intervening_changes_invalidate_trial(change):
    fixture = PumpFixture()
    fixture.calibration = "2"
    receipt = trial(fixture)
    if change == "another_trial":
        trial(fixture)
    elif change == "another_dose":
        fixture.gateway().run_atlas_pump(fixture.assignment, 1, 5, confirmed=True)
    elif change == "last_volume":
        fixture.last_volume = "0"  # Includes a power-cycle clearing the last dispense.
    elif change == "calibration":
        fixture.calibration = "3"
    else:
        cancel_active_operations(shutdown=True)
        allow_hardware_operations()
    with pytest.raises((ValueError, AtlasProtocolError)):
        fixture.gateway().complete_atlas_pump_calibration(
            fixture.assignment, receipt["run_token"], 9.8, confirmed=True)
    assert not any(command == "Cal,9.8" for command in fixture.calls)


def test_uncertain_calibration_write_cannot_be_replayed():
    fixture = PumpFixture()
    receipt = trial(fixture)
    fixture.reject_calibration = True
    with pytest.raises(OSError):
        fixture.gateway().complete_atlas_pump_calibration(
            fixture.assignment, receipt["run_token"], 9.8, confirmed=True)
    with pytest.raises(ValueError):
        fixture.gateway().complete_atlas_pump_calibration(
            fixture.assignment, receipt["run_token"], 9.8, confirmed=True)
    assert fixture.calls.count("Cal,9.8") == 1


def test_pmp_l_cannot_receive_subminimum_or_fractional_dose():
    gateway = I2CHardwareGateway(atlas_factory=lambda _: pytest.fail("Must not open bus"))
    for volume in (0.5, 1, 9, 9.5, 10.5):
        with pytest.raises(ValueError):
            gateway.run_atlas_pump({"address": 0x6D, "driver": "atlas_pmp_l"}, volume, 10, confirmed=True)
    caps = ATLAS_MODELS["PMPL"].capabilities()
    assert caps["min_volume_ml"] == 10
    assert caps["max_volume_ml"] == 10
    assert caps["integer_volume"] is True
    assert caps["calibration_trial"]["volume_ml"] == 150
