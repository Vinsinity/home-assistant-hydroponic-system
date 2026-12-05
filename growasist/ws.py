"""Minimal RFC 6455 WebSocket helper for stdlib BaseHTTPRequestHandler."""

from __future__ import annotations

import base64
import hashlib
import socket
import struct


_WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def accept_websocket(handler) -> bool:
    """Complete RFC 6455 handshake on a BaseHTTPRequestHandler; return False if invalid."""
    key = handler.headers.get("Sec-WebSocket-Key", "").strip()
    if not key:
        return False
    accept = base64.b64encode(
        hashlib.sha1((key + _WS_MAGIC).encode("ascii")).digest()
    ).decode("ascii")
    handler.send_response(101, "Switching Protocols")
    handler.send_header("Upgrade", "websocket")
    handler.send_header("Connection", "Upgrade")
    handler.send_header("Sec-WebSocket-Accept", accept)
    handler.end_headers()
    return True


def _encode_frame(opcode: int, payload: bytes) -> bytes:
    header = bytearray([0x80 | (opcode & 0x0F)])
    length = len(payload)
    if length < 126:
        header.append(length)
    elif length < 65536:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload


def send_ws_text(sock: socket.socket, text: str) -> None:
    sock.sendall(_encode_frame(0x1, text.encode("utf-8")))


def send_ws_pong(sock: socket.socket, payload: bytes = b"") -> None:
    sock.sendall(_encode_frame(0xA, payload[:125]))


def send_ws_close(sock: socket.socket) -> None:
    try:
        sock.sendall(_encode_frame(0x8, b""))
    except OSError:
        pass


def poll_ws_control(sock: socket.socket, timeout: float = 10.0) -> bool:
    """Wait up to `timeout` seconds for incoming control frames; return False if closed."""
    sock.settimeout(timeout)
    try:
        first2 = sock.recv(2)
    except socket.timeout:
        return True
    except OSError:
        return False
    if len(first2) < 2:
        return False
    opcode = first2[0] & 0x0F
    masked = bool(first2[1] & 0x80)
    length = first2[1] & 0x7F
    try:
        if length == 126:
            length = struct.unpack("!H", sock.recv(2))[0]
        elif length == 127:
            length = struct.unpack("!Q", sock.recv(8))[0]
        mask = sock.recv(4) if masked else b""
        payload = sock.recv(min(length, 65536)) if length else b""
    except OSError:
        return False
    if opcode == 0x8:  # close
        send_ws_close(sock)
        return False
    if opcode == 0x9:  # ping
        if masked and len(mask) == 4:
            unmasked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        else:
            unmasked = payload
        send_ws_pong(sock, unmasked)
    return True
