"""Continuous RTSP NVR recording manager using PyAV packet remuxing."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re
import threading
import time
from typing import Any
from urllib.parse import quote, urlsplit, urlunsplit


SEGMENT_SECONDS = 600  # 10-minute MP4 segments
MAX_TOTAL_BYTES = 4 * 1024 * 1024 * 1024  # 4 GB retention cap
MAX_AGE_SECONDS = 72 * 3600  # 72 hours retention cap
_SAFE_ID_RE = re.compile(r"[^A-Za-z0-9._-]+")
_SAFE_FILE_RE = re.compile(r"^[A-Za-z0-9._-]+\.mp4$")


def _safe_id(value: str) -> str:
    cleaned = _SAFE_ID_RE.sub("_", str(value or "").strip()).strip("._")
    return cleaned or "camera"


def _auth_rtsp_url(url: str, username: str | None, password: str | None) -> str:
    if not username:
        return url
    parts = urlsplit(url)
    host = parts.hostname or ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    port = f":{parts.port}" if parts.port else ""
    auth = quote(str(username), safe="")
    if password:
        auth = f"{auth}:{quote(str(password), safe='')}"
    return urlunsplit((parts.scheme, f"{auth}@{host}{port}", parts.path, parts.query, parts.fragment))


class NvrManager:
    """Manages continuous segmented MP4 recording for RTSP cameras without re-encoding."""

    def __init__(self, data_dir: Path | str, segment_seconds: int = SEGMENT_SECONDS) -> None:
        self.root = Path(data_dir) / "recordings"
        self.root.mkdir(parents=True, exist_ok=True)
        self.config_path = self.root / "nvr_config.json"
        self.segment_seconds = max(30, int(segment_seconds))
        self._lock = threading.Lock()
        self._workers: dict[str, dict[str, Any]] = {}

    def _load_enabled_ids(self) -> list[str]:
        if not self.config_path.exists():
            return []
        try:
            data = json.loads(self.config_path.read_text(encoding="utf-8"))
            return [str(x) for x in data.get("enabled_devices", []) if x]
        except (OSError, ValueError, TypeError):
            return []

    def _save_enabled_ids(self, device_ids: list[str]) -> None:
        try:
            self.config_path.write_text(
                json.dumps({"enabled_devices": sorted(set(device_ids))}, indent=2),
                encoding="utf-8",
            )
        except OSError:
            pass

    def enabled_device_ids(self) -> list[str]:
        return self._load_enabled_ids()

    def status(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            result: dict[str, dict[str, Any]] = {}
            for dev_id, worker in self._workers.items():
                thread = worker.get("thread")
                alive = bool(thread and thread.is_alive())
                result[dev_id] = {
                    "recording": alive and not worker["stop_event"].is_set(),
                    "started_at": worker.get("started_at"),
                    "current_file": worker.get("current_file"),
                    "error": worker.get("error"),
                }
            return result

    def is_recording(self, device_id: str) -> bool:
        with self._lock:
            worker = self._workers.get(device_id)
            if not worker:
                return False
            thread = worker.get("thread")
            return bool(thread and thread.is_alive() and not worker["stop_event"].is_set())

    def start_recording(
        self,
        device_id: str,
        rtsp_url: str,
        username: str | None = None,
        password: str | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            existing = self._workers.get(device_id)
            if existing and existing.get("thread") and existing["thread"].is_alive() and not existing["stop_event"].is_set():
                return {
                    "device_id": device_id,
                    "recording": True,
                    "started_at": existing.get("started_at"),
                    "current_file": existing.get("current_file"),
                }
            stop_event = threading.Event()
            started_at = datetime.now(timezone.utc).isoformat()
            worker: dict[str, Any] = {
                "stop_event": stop_event,
                "started_at": started_at,
                "current_file": None,
                "error": None,
                "thread": None,
            }
            thread = threading.Thread(
                target=self._record_loop,
                args=(device_id, rtsp_url, username, password, worker),
                name=f"nvr-{_safe_id(device_id)}",
                daemon=True,
            )
            worker["thread"] = thread
            self._workers[device_id] = worker
            enabled = self._load_enabled_ids()
            if device_id not in enabled:
                enabled.append(device_id)
                self._save_enabled_ids(enabled)
            thread.start()
            return {"device_id": device_id, "recording": True, "started_at": started_at}

    def stop_recording(self, device_id: str) -> dict[str, Any]:
        with self._lock:
            worker = self._workers.get(device_id)
            if worker:
                worker["stop_event"].set()
            enabled = [x for x in self._load_enabled_ids() if x != device_id]
            self._save_enabled_ids(enabled)
        if worker and worker.get("thread"):
            worker["thread"].join(timeout=3.0)
        return {"device_id": device_id, "recording": False}

    def stop_all(self) -> None:
        with self._lock:
            workers = list(self._workers.values())
            for w in workers:
                w["stop_event"].set()
        for w in workers:
            t = w.get("thread")
            if t and t.is_alive():
                t.join(timeout=2.0)

    def _record_loop(
        self,
        device_id: str,
        rtsp_url: str,
        username: str | None,
        password: str | None,
        worker: dict[str, Any],
    ) -> None:
        try:
            import av
        except ImportError:
            worker["error"] = "PyAV (av) paketi yüklü değil"
            return

        stop_event: threading.Event = worker["stop_event"]
        cam_dir = self.root / _safe_id(device_id)
        cam_dir.mkdir(parents=True, exist_ok=True)
        full_url = _auth_rtsp_url(rtsp_url, username, password)

        while not stop_event.is_set():
            in_container = None
            out_container = None
            try:
                in_container = av.open(
                    full_url,
                    options={"rtsp_transport": "tcp", "stimeout": "5000000"},
                    timeout=6.0,
                )
                video_stream = next((s for s in in_container.streams if s.type == "video"), None)
                if video_stream is None:
                    worker["error"] = "RTSP video akışı bulunamadı"
                    stop_event.wait(5.0)
                    continue

                worker["error"] = None
                seg_start = time.monotonic()
                seg_name = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S") + ".mp4"
                seg_path = cam_dir / seg_name
                out_container = av.open(str(seg_path), mode="w")
                out_stream = out_container.add_stream(template=video_stream)
                worker["current_file"] = seg_name

                base_pts: int | None = None
                base_dts: int | None = None
                last_dts = -1
                saw_keyframe = False

                for packet in in_container.demux(video_stream):
                    if stop_event.is_set():
                        break
                    if packet.dts is None:
                        continue
                    if not saw_keyframe:
                        if not packet.is_keyframe and (time.monotonic() - seg_start) < 4.0:
                            continue
                        saw_keyframe = True

                    if (time.monotonic() - seg_start) >= self.segment_seconds and packet.is_keyframe:
                        out_container.close()
                        out_container = None
                        self._enforce_retention()
                        seg_start = time.monotonic()
                        seg_name = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S") + ".mp4"
                        seg_path = cam_dir / seg_name
                        out_container = av.open(str(seg_path), mode="w")
                        out_stream = out_container.add_stream(template=video_stream)
                        worker["current_file"] = seg_name
                        base_pts = None
                        base_dts = None
                        last_dts = -1

                    if base_dts is None:
                        base_dts = int(packet.dts)
                        base_pts = int(packet.pts if packet.pts is not None else packet.dts)

                    dts = max(last_dts + 1, int(packet.dts) - base_dts)
                    pts = int(packet.pts) - base_pts if packet.pts is not None and base_pts is not None else dts
                    if pts < dts:
                        pts = dts
                    last_dts = dts
                    packet.dts = dts
                    packet.pts = pts
                    packet.stream = out_stream
                    out_container.mux(packet)

            except Exception as exc:
                worker["error"] = str(exc)[:180]
            finally:
                if out_container is not None:
                    try:
                        out_container.close()
                    except Exception:
                        pass
                if in_container is not None:
                    try:
                        in_container.close()
                    except Exception:
                        pass
                self._enforce_retention()
            if not stop_event.is_set():
                stop_event.wait(3.0)
        worker["current_file"] = None

    def _enforce_retention(self) -> None:
        now = time.time()
        files: list[tuple[float, int, Path]] = []
        total_bytes = 0
        for path in self.root.glob("*/*.mp4"):
            try:
                st = path.stat()
            except OSError:
                continue
            if now - st.st_mtime > MAX_AGE_SECONDS:
                try:
                    path.unlink()
                except OSError:
                    pass
                continue
            total_bytes += st.st_size
            files.append((st.st_mtime, st.st_size, path))

        if total_bytes <= MAX_TOTAL_BYTES:
            return
        files.sort(key=lambda item: item[0])
        for _, size, path in files:
            if total_bytes <= MAX_TOTAL_BYTES:
                break
            try:
                path.unlink()
                total_bytes -= size
            except OSError:
                pass

    def list_recordings(self, device_id: str | None = None) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        dirs = [self.root / _safe_id(device_id)] if device_id else [p for p in self.root.iterdir() if p.is_dir()]
        for cam_dir in dirs:
            if not cam_dir.exists():
                continue
            dev_key = cam_dir.name
            for path in cam_dir.glob("*.mp4"):
                try:
                    st = path.stat()
                except OSError:
                    continue
                if st.st_size < 1024:
                    continue
                rows.append({
                    "device_id": dev_key,
                    "filename": path.name,
                    "size_bytes": st.st_size,
                    "created_at": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
                    "mtime": st.st_mtime,
                })
        rows.sort(key=lambda item: item["mtime"], reverse=True)
        for row in rows:
            row.pop("mtime", None)
        return rows

    def get_recording_path(self, device_id: str, filename: str) -> Path:
        if not _SAFE_FILE_RE.match(str(filename or "")):
            raise ValueError("Geçersiz kayıt dosya adı")
        cam_dir = (self.root / _safe_id(device_id)).resolve()
        target = (cam_dir / filename).resolve()
        if target.parent != cam_dir or not target.exists():
            raise FileNotFoundError("Kayıt dosyası bulunamadı")
        return target

    def delete_recording(self, device_id: str, filename: str) -> bool:
        target = self.get_recording_path(device_id, filename)
        target.unlink()
        return True
