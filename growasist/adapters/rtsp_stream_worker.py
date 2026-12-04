"""Isolated continuous RTSP-to-MJPEG stream worker. Credentials arrive on stdin only."""
from __future__ import annotations

import io
import json
import struct
import sys
import time
from urllib.parse import quote, urlsplit, urlunsplit


def main() -> int:
    try:
        import av
    except ImportError:
        return 3
    try:
        av.logging.set_level(av.logging.PANIC)
        config = json.loads(sys.stdin.buffer.read(16384))
        parts = urlsplit(config["url"])
        if parts.scheme not in {"rtsp", "rtsps"} or not parts.hostname or parts.username is not None:
            return 2
        authority = parts.netloc
        if config.get("username") or config.get("password"):
            authority = f"{quote(str(config.get('username') or ''), safe='')}:{quote(str(config.get('password') or ''), safe='')}@{authority}"
        private_url = urlunsplit((parts.scheme, authority, parts.path, parts.query, ""))

        with av.open(
            private_url,
            timeout=(5, 5),
            options={"rtsp_transport": "tcp", "fflags": "nobuffer", "flags": "low_delay", "rw_timeout": "5000000"},
        ) as source:
            if not source.streams.video:
                return 2
            stream = source.streams.video[0]
            if stream.width > 7680 or stream.height > 4320:
                return 2

            last_sent = 0.0
            min_interval = 0.125  # cap at ~8 fps per stream to keep Pi CPU smooth
            for frame in source.decode(video=0):
                now_t = time.monotonic()
                if now_t - last_sent < min_interval:
                    continue
                if frame.width <= 0 or frame.height <= 0 or frame.width * frame.height > 33_177_600:
                    return 2
                width = min(frame.width, 960)
                height = max(2, round(frame.height * width / frame.width))
                width, height = width - width % 2, height - height % 2
                image = frame.reformat(width=width, height=height, format="yuvj420p")
                buffer = io.BytesIO()
                with av.open(buffer, "w", format="mjpeg") as output:
                    target = output.add_stream("mjpeg")
                    target.width, target.height, target.pix_fmt = width, height, "yuvj420p"
                    target.qscale = 7
                    output.mux(target.encode(image))
                    output.mux(target.encode(None))
                payload = buffer.getvalue()
                if not payload or len(payload) > 8_000_000 or not payload.startswith(b"\xff\xd8\xff"):
                    continue
                last_sent = now_t
                sys.stdout.buffer.write(struct.pack(">I", len(payload)))
                sys.stdout.buffer.write(payload)
                sys.stdout.buffer.flush()
    except (BrokenPipeError, OSError):
        return 0
    except Exception:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
