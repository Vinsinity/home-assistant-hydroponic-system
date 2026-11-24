"""Read-only compatibility for archived operator reports.

These reports no longer change new readings or their environment bindings.
Historical samples and report events retain their original meaning.
"""
from copy import deepcopy

PROBE_DRIVERS = frozenset({"atlas_ph", "atlas_ec", "atlas_do", "atlas_orp", "atlas_rtd"})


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
