import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Home,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Video,
  X,
} from "lucide-react";
import type { CameraDevice } from "../types";

interface Props {
  cameras: CameraDevice[];
  token: string;
  canControl?: boolean;
  onOpenNetworkDiscover?: () => void;
}

function findSequence(haystack: Uint8Array, needle: Uint8Array, start = 0): number {
  outer: for (let i = start; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

const HEADER_END = new Uint8Array([13, 10, 13, 10]); // \r\n\r\n

export function CameraGridCard({ cameras, token, canControl = true, onOpenNetworkDiscover }: Props) {
  const [frames, setFrames] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [streaming, setStreaming] = useState<boolean>(true);
  const [fpsMap, setFpsMap] = useState<Record<string, number>>({});
  const [fullscreenCam, setFullscreenCam] = useState<CameraDevice | null>(null);
  const [ptzBusy, setPtzBusy] = useState<Record<string, boolean>>({});
  const [camNotice, setCamNotice] = useState<string>("");
  const urlsRef = useRef<Record<string, string>>({});

  async function sendPtz(camId: string, action: "move" | "home", pan = 0, tilt = 0) {
    if (!canControl) return;
    setPtzBusy((p) => ({ ...p, [camId]: true }));
    setCamNotice("");
    try {
      const res = await fetch("/api/v1/camera/ptz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ device_id: camId, action, pan, tilt, duration: 0.45 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "PTZ komutu başarısız");
    } catch (err: any) {
      setCamNotice(err?.message || "PTZ komutu gönderilemedi");
    } finally {
      setPtzBusy((p) => ({ ...p, [camId]: false }));
    }
  }

  useEffect(() => {
    if (!token || cameras.length === 0 || !streaming) return;

    const controllers: AbortController[] = [];
    let active = true;

    async function readMjpegStream(cam: CameraDevice, controller: AbortController) {
      while (active && !controller.signal.aborted) {
        try {
          const url = `/api/v1/camera/stream?device_id=${encodeURIComponent(
            cam.id
          )}&channel_id=${encodeURIComponent(cam.channelId)}`;
          const res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
            cache: "no-store",
          });
          if (!res.ok || !res.body) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.message || `HTTP ${res.status}`);
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder("ascii");
          let buf = new Uint8Array(0);
          let frameCount = 0;
          let windowStart = performance.now();

          while (active && !controller.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value || value.length === 0) continue;

            const merged = new Uint8Array(buf.length + value.length);
            merged.set(buf);
            merged.set(value, buf.length);
            buf = merged;

            // Parse complete multipart JPEG frames
            while (true) {
              const hdrEnd = findSequence(buf, HEADER_END);
              if (hdrEnd === -1) break;
              const hdrText = decoder.decode(buf.subarray(0, hdrEnd));
              const match = /Content-Length:\s*(\d+)/i.exec(hdrText);
              if (!match) {
                buf = buf.subarray(hdrEnd + 4);
                continue;
              }
              const len = Number(match[1]);
              const bodyStart = hdrEnd + 4;
              if (buf.length < bodyStart + len) break;

              const jpegBytes = buf.slice(bodyStart, bodyStart + len);
              buf = buf.subarray(bodyStart + len);

              const blob = new Blob([jpegBytes], { type: "image/jpeg" });
              const nextUrl = URL.createObjectURL(blob);
              const prevUrl = urlsRef.current[cam.id];
              urlsRef.current[cam.id] = nextUrl;
              if (prevUrl) {
                setTimeout(() => URL.revokeObjectURL(prevUrl), 250);
              }

              if (active) {
                setFrames((prev) => ({ ...prev, [cam.id]: nextUrl }));
                setErrors((prev) => ({ ...prev, [cam.id]: "" }));
                frameCount += 1;
                const elapsed = performance.now() - windowStart;
                if (elapsed >= 1000) {
                  const fps = Math.round((frameCount * 1000) / elapsed);
                  setFpsMap((prev) => ({ ...prev, [cam.id]: fps }));
                  frameCount = 0;
                  windowStart = performance.now();
                }
              }
            }
          }
        } catch (err: any) {
          if (!active || controller.signal.aborted) break;
          setErrors((prev) => ({ ...prev, [cam.id]: err?.message || "Akış kesildi, yeniden bağlanıyor..." }));
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    }

    cameras.forEach((cam) => {
      const ctrl = new AbortController();
      controllers.push(ctrl);
      void readMjpegStream(cam, ctrl);
    });

    return () => {
      active = false;
      controllers.forEach((c) => c.abort());
    };
  }, [cameras, token, streaming]);

  useEffect(() => {
    return () => {
      Object.values(urlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  return (
    <div className="card">
      <div className="card-head" style={{ flexWrap: "wrap" }}>
        <h3>
          <Video size={16} />
          Canlı ONVIF / RTSP Kameralar ({cameras.length})
        </h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {cameras.length > 0 && (
            <>
              <span className={`pill ${streaming ? "ok" : ""}`}>
                {streaming ? "● CANLI YAYIN" : "Duraklatıldı"}
              </span>
              <button className="btn btn-sm" onClick={() => setStreaming((s) => !s)}>
                {streaming ? <><Pause size={12} /> Duraklat</> : <><Play size={12} /> Canlı İzle</>}
              </button>
            </>
          )}
          {onOpenNetworkDiscover && (
            <button className="btn btn-sm btn-primary" onClick={onOpenNetworkDiscover}>
              <RefreshCw size={12} /> Kamera Keşfet
            </button>
          )}
        </div>
      </div>

      {cameras.length === 0 ? (
        <div className="alert-banner" style={{ alignItems: "center" }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <Camera size={18} style={{ color: "var(--accent-amber)", flexShrink: 0 }} />
            <div>
              <strong style={{ fontSize: 13 }}>Kayıtlı kamera bulunamadı</strong>
              <p style={{ margin: "3px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
                ONVIF veya RTSP kameranızı canlı izlemek için <strong>İzleme &amp; Donanım → Ağı Keşfet</strong>{" "}
                bölümünden kamerayı sisteme ekleyin.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid-equal-2">
          {cameras.map((cam) => {
            const src = frames[cam.id];
            const fps = fpsMap[cam.id];
            return (
              <div key={cam.id} className="corner-box active" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ position: "relative", background: "#090d0e", height: 220 }}>
                  {src ? (
                    <img
                      src={src}
                      alt={cam.name}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  ) : (
                    <div
                      style={{
                        height: "100%",
                        display: "grid",
                        placeItems: "center",
                        padding: 16,
                        textAlign: "center",
                        color: errors[cam.id] ? "var(--accent-amber)" : "var(--text-muted)",
                        fontSize: 12.5,
                      }}
                    >
                      {errors[cam.id] || "RTSP canlı akış başlatılıyor..."}
                    </div>
                  )}

                  {src && (
                    <button
                      className="btn btn-sm"
                      style={{
                        position: "absolute",
                        top: 10,
                        right: 10,
                        background: "rgba(9,13,14,0.75)",
                        backdropFilter: "blur(6px)",
                      }}
                      onClick={() => setFullscreenCam(cam)}
                      aria-label="Tam ekran"
                    >
                      <Maximize2 size={12} />
                    </button>
                  )}

                  {streaming && src && (
                    <span
                      className="pill ok tabular"
                      style={{
                        position: "absolute",
                        bottom: 10,
                        left: 10,
                        background: "rgba(9,13,14,0.8)",
                        fontSize: 10.5,
                      }}
                    >
                      {fps && fps > 0 ? `CANLI · ${fps} fps` : "CANLI · Akış"}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    padding: "10px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>{cam.name}</strong>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {cam.adapter} · {cam.channelId}
                      </div>
                    </div>
                    <span className={`pill ${errors[cam.id] ? "danger" : cam.online ? "ok" : "warn"}`} style={{ fontSize: 10.5 }}>
                      {errors[cam.id] ? "Yeniden Bağlanıyor" : cam.online ? "Aktif" : "Beklemede"}
                    </span>
                  </div>

                  {canControl && (
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <button className="btn btn-sm" disabled={ptzBusy[cam.id]} onClick={() => void sendPtz(cam.id, "move", -0.5, 0)} title="Sola Çevir">
                        <ArrowLeft size={12} />
                      </button>
                      <button className="btn btn-sm" disabled={ptzBusy[cam.id]} onClick={() => void sendPtz(cam.id, "move", 0, 0.5)} title="Yukarı">
                        <ArrowUp size={12} />
                      </button>
                      <button className="btn btn-sm" disabled={ptzBusy[cam.id]} onClick={() => void sendPtz(cam.id, "home")} title="Merkez (Home)">
                        <Home size={12} />
                      </button>
                      <button className="btn btn-sm" disabled={ptzBusy[cam.id]} onClick={() => void sendPtz(cam.id, "move", 0, -0.5)} title="Aşağı">
                        <ArrowDown size={12} />
                      </button>
                      <button className="btn btn-sm" disabled={ptzBusy[cam.id]} onClick={() => void sendPtz(cam.id, "move", 0.5, 0)} title="Sağa Çevir">
                        <ArrowRight size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {camNotice && (
        <div className="muted" style={{ marginTop: 10, fontSize: 12, color: "var(--accent-amber)" }}>
          {camNotice}
        </div>
      )}

      {fullscreenCam && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            background: "rgba(5, 8, 9, 0.92)",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
          onClick={() => setFullscreenCam(null)}
        >
          <div style={{ position: "relative", width: "min(1100px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <strong>{fullscreenCam.name} — Canlı Yayın ({fpsMap[fullscreenCam.id] ?? "—"} fps)</strong>
              <button className="btn btn-sm" onClick={() => setFullscreenCam(null)}>
                <X size={14} /> Kapat
              </button>
            </div>
            {frames[fullscreenCam.id] && (
              <img
                src={frames[fullscreenCam.id]}
                alt={fullscreenCam.name}
                style={{ width: "100%", maxHeight: "82vh", objectFit: "contain", borderRadius: 12, background: "#000" }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
