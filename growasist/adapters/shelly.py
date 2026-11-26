"""Shelly Gen1 and Gen2+ local status, with explicit switch commands only."""
from __future__ import annotations

from .common import AdapterError, endpoint, http_json, reading


def _status(device: dict, connection: dict) -> tuple[int, dict]:
    base = endpoint(connection, device)
    info = http_json(f"{base}/shelly", connection)
    if not isinstance(info, dict) or not any(key in info for key in ("mac", "type", "gen", "app")):
        raise AdapterError("invalid_response")
    generation = int(info.get("gen") or 1)
    status = http_json(f"{base}/rpc/Shelly.GetStatus" if generation >= 2 else f"{base}/status", connection)
    if not isinstance(status, dict) or "error" in status:
        raise AdapterError("invalid_response")
    return generation, status


def poll(device: dict, connection: dict) -> list[dict]:
    generation, status = _status(device, connection)
    result = []
    if generation >= 2:
        fields = {
            "tC": ("Sıcaklık", "°C"), "rh": ("Nem", "%"),
            "apower": ("Güç", "W"), "voltage": ("Gerilim", "V"),
            "current": ("Akım", "A"), "freq": ("Frekans", "Hz"),
            "brightness": ("Parlaklık", "%"), "illuminance": ("Aydınlık", "lx"),
            "battery": ("Pil", "%"), "percent": ("Seviye", "%"),
        }
        for component, values in status.items():
            if not isinstance(values, dict) or ":" not in component:
                continue
            family = component.split(":", 1)[0]
            valid = not bool(values.get("errors"))
            quality = "valid" if valid else "invalid"
            error_code = "" if valid else "invalid_response"
            if family in {"switch", "light", "rgb", "rgbw"} and isinstance(values.get("output"), bool):
                result.append(reading(device, component, component, values["output"] if valid else None, kind="switch",
                                      controllable=True, quality=quality, error_code=error_code))
            for key, (name, unit) in fields.items():
                if isinstance(values.get(key), (int, float)):
                    result.append(reading(device, f"{component}.{key}", f"{component} · {name}", values[key] if valid else None,
                                          unit=unit, quality=quality, error_code=error_code))
            energy = values.get("aenergy", {})
            if isinstance(energy, dict) and isinstance(energy.get("total"), (int, float)):
                result.append(reading(device, f"{component}.energy", f"{component} · Enerji", energy["total"] / 1000 if valid else None,
                                      unit="kWh", quality=quality, error_code=error_code))
    else:
        for category in ("relays", "lights"):
            for index, item in enumerate(status.get(category, [])):
                if isinstance(item, dict) and isinstance(item.get("ison"), bool):
                    channel = f"{'relay' if category == 'relays' else 'light'}:{index}"
                    result.append(reading(device, channel, channel, item["ison"], kind="switch", controllable=True))
        for category in ("meters", "emeters"):
            for index, item in enumerate(status.get(category, [])):
                if not isinstance(item, dict):
                    continue
                for key, unit in (("power", "W"), ("voltage", "V"), ("current", "A")):
                    if isinstance(item.get(key), (int, float)):
                        result.append(reading(device, f"{category}:{index}.{key}", f"{category} {index} · {key}", item[key], unit=unit))
        for category, field, name, unit in (("tmp", "tC", "Sıcaklık", "°C"), ("hum", "value", "Nem", "%"),
                                             ("lux", "value", "Aydınlık", "lx"), ("bat", "value", "Pil", "%")):
            item = status.get(category, {})
            if isinstance(item, dict) and isinstance(item.get(field), (int, float)):
                valid = item.get("is_valid", True) is not False
                result.append(reading(device, category, name, item[field] if valid else None, unit=unit,
                                      quality="valid" if valid else "invalid", error_code="" if valid else "invalid_response"))
        if isinstance(status.get("temperature"), (int, float)):
            result.append(reading(device, "temperature", "Cihaz sıcaklığı", status["temperature"], unit="°C"))
    if not result:
        raise AdapterError("unsupported")
    return result


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    # Verify this exact channel against live status before addressing it.
    channels = {item["channel_id"]: item for item in poll(device, connection)}
    channel = channels.get(channel_id)
    if not channel or not channel["controllable"] or channel["kind"] != "switch" or channel["quality"] != "valid":
        raise AdapterError("unsupported")
    family, number = channel_id.split(":", 1)
    if not number.isdigit():
        raise AdapterError("unsupported")
    base = endpoint(connection, device)
    if family in {"relay", "light"} and channel_id.startswith("relay:"):
        response = http_json(f"{base}/relay/{number}?turn={'on' if on else 'off'}", connection)
    elif family == "light":
        # Gen1 light uses /light/N, Gen2+ uses Light.Set.
        info = http_json(f"{base}/shelly", connection)
        if int(info.get("gen") or 1) < 2:
            response = http_json(f"{base}/light/{number}?turn={'on' if on else 'off'}", connection)
        else:
            response = http_json(f"{base}/rpc/Light.Set", connection, method="POST", data={"id": int(number), "on": on})
    else:
        method = {"switch": "Switch.Set", "rgb": "RGB.Set", "rgbw": "RGBW.Set"}.get(family)
        if not method:
            raise AdapterError("unsupported")
        response = http_json(f"{base}/rpc/{method}", connection, method="POST", data={"id": int(number), "on": on})
    if isinstance(response, dict) and "error" in response:
        raise AdapterError("command_unconfirmed")
    after = next((item for item in poll(device, connection) if item["channel_id"] == channel_id), None)
    if not after or after["value"] is not on:
        raise AdapterError("command_unconfirmed")
    return {"ok": True, "confirmed": True, "channel_id": channel_id, "value": on}


def set_control(device: dict, connection: dict, values: dict) -> dict:
    base = endpoint(connection, device)
    info = http_json(f"{base}/shelly", connection)
    gen = int(info.get("gen") or 1)
    if "brightness" in values:
        brightness = max(0, min(100, int(round(float(values["brightness"])))))
        if gen >= 2:
            payload = {"id": 0, "brightness": brightness}
            if "power" in values:
                payload["on"] = bool(values["power"])
            response = http_json(f"{base}/rpc/Light.Set", connection, method="POST", data=payload)
        else:
            turn = f"&turn={'on' if values['power'] else 'off'}" if "power" in values else ""
            response = http_json(f"{base}/light/0?brightness={brightness}{turn}", connection)
        if isinstance(response, dict) and "error" in response:
            raise AdapterError("command_unconfirmed")
    elif "power" in values:
        return set_switch(device, connection, "light:0", bool(values["power"]))
    else:
        raise AdapterError("invalid_configuration")
    return {"ok": True, "confirmed": True, "values": values}
