"""Local Tuya Wi-Fi v3.3 adapter over TCP port 6668 using cryptography."""
from __future__ import annotations

import json
import socket
import struct
import time
import zlib

from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from .common import AdapterError, reading, timeout


def _encrypt_ecb(key: bytes, data: bytes) -> bytes:
    padder = padding.PKCS7(128).padder()
    padded = padder.update(data) + padder.finalize()
    enc = Cipher(algorithms.AES(key), modes.ECB()).encryptor()
    return enc.update(padded) + enc.finalize()


def _decrypt_ecb(key: bytes, data: bytes) -> bytes:
    dec = Cipher(algorithms.AES(key), modes.ECB()).decryptor()
    padded = dec.update(data) + dec.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    return unpadder.update(padded) + unpadder.finalize()


def _credentials(device: dict, connection: dict) -> tuple[str, int, str, bytes]:
    host = str(connection.get("host") or device.get("host") or "").strip()
    port = int(connection.get("port") or device.get("port") or 6668)
    dev_id = str(
        device.get("external_id")
        or device.get("entity_id")
        or connection.get("username")
        or ""
    ).strip()
    local_key_str = str(connection.get("password") or connection.get("token") or "").strip()
    if not host or not dev_id or len(local_key_str) != 16:
        raise AdapterError("invalid_configuration")
    return host, port, dev_id, local_key_str.encode("utf-8")


def _query_dps(host: str, port: int, dev_id: str, local_key: bytes, req_timeout: float) -> dict:
    payload = json.dumps(
        {"gwId": dev_id, "devId": dev_id, "uid": dev_id, "t": str(int(time.time()))},
        separators=(",", ":"),
    ).encode("utf-8")
    body = _encrypt_ecb(local_key, payload)
    pkt = struct.pack(">IIII", 0x000055AA, 1, 0x0A, len(body) + 8) + body
    crc = zlib.crc32(pkt) & 0xFFFFFFFF
    pkt += struct.pack(">II", crc, 0x0000AA55)

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(max(2.0, min(10.0, req_timeout)))
    try:
        sock.connect((host, port))
        sock.sendall(pkt)
        resp = sock.recv(4096)
    except OSError:
        raise AdapterError("unavailable") from None
    finally:
        sock.close()

    if len(resp) < 28 or struct.unpack(">I", resp[:4])[0] != 0x000055AA:
        raise AdapterError("invalid_response")
    plen = struct.unpack(">I", resp[12:16])[0]
    raw_pay = resp[20 : 16 + plen - 8]
    if raw_pay.startswith(b"3.3"):
        raw_pay = raw_pay[15:]
    try:
        decrypted = _decrypt_ecb(local_key, raw_pay).decode("utf-8")
        data = json.loads(decrypted)
    except Exception:
        raise AdapterError("credentials_required") from None
    dps = data.get("dps")
    if not isinstance(dps, dict):
        raise AdapterError("invalid_response")
    return dps


def list_devices(connection: dict) -> list[dict]:
    host, port, dev_id, local_key = _credentials({}, connection)
    dps = _query_dps(host, port, dev_id, local_key, timeout(connection))
    channels = []
    if "2" in dps:
        channels.append({"id": "co2", "name": "CO₂", "kind": "sensor", "unit": "ppm", "controllable": False})
    if "18" in dps:
        channels.append({"id": "air_temperature", "name": "Ortam Sıcaklığı", "kind": "sensor", "unit": "°C", "controllable": False})
    if "19" in dps:
        channels.append({"id": "humidity", "name": "Bağıl Nem", "kind": "sensor", "unit": "%", "controllable": False})
    if not channels:
        raise AdapterError("unsupported")
    name = str(connection.get("name") or f"Tuya ({host})")[:120]
    return [{
        "id": dev_id,
        "external_id": dev_id,
        "adapter": "tuya",
        "name": name,
        "model": "Tuya Wi-Fi v3.3",
        "vendor": "Tuya",
        "host": host,
        "port": port,
        "kind": "sensor",
        "capabilities": ["sensor"],
        "channels": channels,
    }]


def poll(device: dict, connection: dict) -> list[dict]:
    host, port, dev_id, local_key = _credentials(device, connection)
    dps = _query_dps(host, port, dev_id, local_key, timeout(connection))
    result = []
    if isinstance(dps.get("2"), (int, float)) and not isinstance(dps.get("2"), bool):
        result.append(reading(device, "co2", "CO₂", float(dps["2"]), unit="ppm"))
    if isinstance(dps.get("18"), (int, float)) and not isinstance(dps.get("18"), bool):
        result.append(reading(device, "air_temperature", "Ortam Sıcaklığı", round(float(dps["18"]) / 10.0, 1), unit="°C"))
    if isinstance(dps.get("19"), (int, float)) and not isinstance(dps.get("19"), bool):
        result.append(reading(device, "humidity", "Bağıl Nem", float(dps["19"]), unit="%"))
    if not result:
        raise AdapterError("unsupported")
    return result
