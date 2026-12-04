"""Tests for external environment sensor requirement and Dreo actuator exclusion."""

from __future__ import annotations

from growasist.targets import evaluate_targets


def test_dreo_humidity_is_excluded_from_environment_reference() -> None:
    state = {
        "device_registry": {
            "devices": {
                "dreo-1": {"id": "dreo-1", "name": "Dreo HM713S", "adapter": "dreo", "role": "humidifier"},
            }
        }
    }
    readings = [
        {
            "device_id": "dreo-1",
            "channel_id": "humidity",
            "name": "Dreo Nem",
            "kind": "sensor",
            "quality": "valid",
            "value": 78.4,
            "unit": "%",
        },
        {
            "device_id": "dreo-1",
            "channel_id": "air_temperature",
            "name": "Dreo Sıcaklık",
            "kind": "sensor",
            "quality": "valid",
            "value": 24.5,
            "unit": "°C",
        },
    ]

    result = evaluate_targets(state, readings)
    coverage = result["environment_coverage"]
    assert coverage["has_minimum_external"] is False
    assert coverage["external_device_count"] == 0
    assert "Dreo HM713S" in coverage["ignored_actuator_sources"]
    assert "humidity" not in result["live_map"]
    assert "vpd" not in result["live_map"]


def test_four_corner_external_sensors_meet_recommended_coverage() -> None:
    devices = {
        f"ext-{i}": {"id": f"ext-{i}", "name": f"SCD41-{corner}", "role": "environment_sensor", "corner": corner}
        for i, corner in enumerate(("nw", "ne", "sw", "se"), start=1)
    }
    readings = []
    for i in range(1, 5):
        dev_id = f"ext-{i}"
        readings.extend([
            {"device_id": dev_id, "channel_id": "air_temperature", "kind": "sensor", "quality": "valid", "value": 25.0, "unit": "°C"},
            {"device_id": dev_id, "channel_id": "humidity", "kind": "sensor", "quality": "valid", "value": 56.0, "unit": "%"},
            {"device_id": dev_id, "channel_id": "co2", "kind": "sensor", "quality": "valid", "value": 950, "unit": "ppm"},
        ])

    result = evaluate_targets({"device_registry": {"devices": devices}}, readings)
    coverage = result["environment_coverage"]
    assert coverage["has_minimum_external"] is True
    assert coverage["has_recommended_corners"] is True
    assert coverage["external_device_count"] == 4
    assert "vpd" in result["live_map"]
