"""TP-Link/Tapo/Kasa through python-kasa's qualified feature interface."""
from __future__ import annotations

import asyncio

from .common import AdapterError, reading, timeout


async def _operation(device: dict, connection: dict, command: tuple[str, bool] | None = None):
    try:
        from kasa import Discover, Feature
    except ImportError:
        raise AdapterError("dependency_missing") from None
    host = str(connection.get("host") or device.get("host") or "")
    if not host or any(character in host for character in "/@?#"):
        raise AdapterError("invalid_configuration")
    remote = None
    try:
        remote = await Discover.discover_single(
            host, username=connection.get("username"), password=connection.get("password"),
            discovery_timeout=2, timeout=int(timeout(connection)),
        )
        if remote is None:
            raise AdapterError("unavailable")
        await remote.update()
        nodes = [("main", remote)] + [(str(child.device_id), child) for child in remote.children]
        if command is not None:
            channel_id, on = command
            matched = False
            for key, node in nodes:
                feature = node.features.get("state")
                if channel_id != f"{key}:state" or feature is None or feature.type != Feature.Type.Switch:
                    continue
                matched = True
                await feature.set_value(on)
                await remote.update()
                if feature.value is not on:
                    raise AdapterError("command_unconfirmed")
                return {"ok": True, "confirmed": True, "channel_id": channel_id, "value": on}
            if not matched:
                raise AdapterError("unsupported")
        result = []
        for key, node in nodes:
            for feature_id, feature in node.features.items():
                # Never expose credential/configuration/debug features or arbitrary actions.
                is_switch = feature_id == "state" and feature.type == Feature.Type.Switch
                if not is_switch and feature.type not in (Feature.Type.Sensor, Feature.Type.BinarySensor):
                    continue
                try:
                    value = feature.value
                    if value is not None and not isinstance(value, (bool, int, float)):
                        continue
                    unit = feature.unit or ""
                except (ValueError, AttributeError):
                    continue
                result.append(reading(device, f"{key}:{feature_id}",
                                      f"{node.alias or device.get('name') or key} · {feature.name}",
                                      value, unit=unit, kind="switch" if is_switch else "sensor",
                                      controllable=is_switch, quality="unavailable" if value is None else "valid",
                                      error_code="unavailable" if value is None else ""))
        if not result:
            raise AdapterError("unsupported")
        return result
    except AdapterError:
        raise
    except Exception as exc:
        name = type(exc).__name__.lower()
        code = "credentials_required" if "auth" in name else "unsupported" if "unsupported" in name else "unavailable"
        raise AdapterError(code) from None
    finally:
        if remote is not None:
            try:
                await remote.disconnect()
            except Exception:
                pass


def _run(device: dict, connection: dict, command: tuple[str, bool] | None = None):
    # Each operation creates and closes its device inside this same event loop.
    # No aiohttp/kasa object is shared across background-worker calls.
    async def bounded():
        return await asyncio.wait_for(_operation(device, connection, command), timeout=timeout(connection) * 3)
    try:
        return asyncio.run(bounded())
    except TimeoutError:
        raise AdapterError("unavailable") from None


def poll(device: dict, connection: dict) -> list[dict]:
    return _run(device, connection)


def set_switch(device: dict, connection: dict, channel_id: str, on: bool) -> dict:
    return _run(device, connection, (channel_id, on))
