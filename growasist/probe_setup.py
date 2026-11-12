"""Operator-reported probe placement, separate from circuit diagnostics.

Reports apply prospectively. A placement change never promotes an old reading
or rewrites measurement history. Test-container samples retain their numbers
but cannot enter a cultivation or its daily statistics.
"""
from copy import deepcopy
from datetime import datetime

PROBE_DRIVERS = frozenset({"atlas_ph", "atlas_ec", "atlas_do", "atlas_orp", "atlas_rtd"})
SETUP_LABELS = {
    "unknown": "Kurulum belirtilmedi",
    "disconnected": "Prob takılı değil",
    "idle": "Takılı, ölçümde değil",
    "test": "Deneme kabında",
    "measuring": "Yetiştirme ortamında",
}


def probe_devices(state):
    hardware = state.get("hardware", {})
    return {f"i2c_{int(hardware.get('i2c_bus', 1))}_{int(a['address']):02x}": a
            for a in hardware.get("device_assignments", []) if a.get("driver") in PROBE_DRIVERS}


def current_setup(state, device_id):
    assignment = probe_devices(state).get(device_id)
    setup = state.get("probe_setups", {}).get(device_id, {})
    if not assignment or setup.get("driver") != assignment["driver"]:
        return {}
    return deepcopy(setup)


def apply_setup(reading, state):
    item = deepcopy(reading)
    setup = current_setup(state, item.get("device_id"))
    if not setup:
        return item
    meta = item.setdefault("metadata", {})
    meta["operator_setup"] = setup
    status = setup["status"]
    if status == "test":
        # Preserve configured bindings for later reuse, never attach bench tests
        # to plants which happen to be in the previously selected environment.
        for key in ("circuit_id", "environment_id", "area_id", "cultivation_id"):
            item[key] = ""
    if item.get("quality", "valid") not in {"valid", "test"}:
        return item
    meta.setdefault("raw_value", item.get("value"))
    if status in {"disconnected", "idle"}:
        item.update(quality="not_ready", value=None,
                    error=SETUP_LABELS[status] + " · kullanıcı bildirimi")
        return item
    try:
        observed = datetime.fromisoformat(item["observed_at"].replace("Z", "+00:00"))
        changed = datetime.fromisoformat(setup["updated_at"].replace("Z", "+00:00"))
        if observed < changed:
            item.update(quality="not_ready", value=None, error="Kurulum değişti; yeni okuma bekleniyor")
            return item
    except (KeyError, ValueError, TypeError):
        item.update(quality="not_ready", value=None, error="Ölçüm zamanı doğrulanamadı")
        return item
    if status == "test":
        item.update(quality="test", error="Deneme kabı; yetiştirme ortalamalarına katılmaz")
    return item
