import { useEffect, useState } from "react";
import { Activity, Cpu, Link2, Plus, RefreshCw, Sliders, Trash2, Wifi } from "lucide-react";
import type { CornerSlot, GrowOsState } from "../types";
import { CornerCoverageCard } from "../components/CornerCoverageCard";
import { TelemetryChart } from "../components/TelemetryChart";
import { CameraGridCard } from "../components/CameraGridCard";
import { ActionModal } from "../components/ActionModal";
import { getShellyWatchStatus, startShellyWatch, type ShellyWatchStatus } from "../api/client";

interface Props {
  data: GrowOsState;
  token: string;
  activeTab: "telemetry" | "devices";
  onTabChange: (tab: "telemetry" | "devices") => void;
  onAssignCornerSensor: (
    corner: CornerSlot,
    deviceName: string,
    connectionType: "Combo (T+RH+CO₂)" | "Ayrı Sensörler (T + RH + CO₂)" | "T+RH"
  ) => void;
  onToggleSwitch: (id: string) => void;
  onDiscoverI2C: () => Promise<void> | void;
  onEnrollI2C: (candidateId: string, driver: string) => Promise<void> | void;
  onRemoveI2C: (address: number) => Promise<void> | void;
  onCalibrateI2C: (address: number) => Promise<void> | void;
  onDiscoverNetwork: () => Promise<void> | void;
  onEnrollNetwork: (candidateId: string, role: string) => Promise<void> | void;
  onRemoveNetwork: (deviceId: string) => Promise<void> | void;
  onSaveConnection: (payload: Record<string, any>) => Promise<void> | void;
  onDiscoverConnection: (connectionId: string) => Promise<void> | void;
  onRemoveConnection: (connectionId: string) => Promise<void> | void;
}

export function MonitoringView({
  data,
  token,
  activeTab,
  onTabChange,
  onAssignCornerSensor,
  onToggleSwitch,
  onDiscoverI2C,
  onEnrollI2C,
  onRemoveI2C,
  onCalibrateI2C,
  onDiscoverNetwork,
  onEnrollNetwork,
  onRemoveNetwork,
  onSaveConnection,
  onDiscoverConnection,
  onRemoveConnection,
}: Props) {
  const tab = activeTab;
  const setTab = onTabChange;
  const [scanningI2c, setScanningI2c] = useState(false);
  const [scanningNet, setScanningNet] = useState(false);

  const [editCorner, setEditCorner] = useState<CornerSlot | null>(null);
  const [devName, setDevName] = useState("Sensirion SCD41 Combo");
  const [connType] = useState<
    "Combo (T+RH+CO₂)" | "Ayrı Sensörler (T + RH + CO₂)" | "T+RH"
  >("Combo (T+RH+CO₂)");

  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [connOpen, setConnOpen] = useState(false);
  const [connAdapter, setConnAdapter] = useState("shelly");
  const [connName, setConnName] = useState("");
  const [connHost, setConnHost] = useState("");
  const [connUser, setConnUser] = useState("");
  const [connPass, setConnPass] = useState("");
  const [watchStatus, setWatchStatus] = useState<ShellyWatchStatus | null>(null);
  const [watchError, setWatchError] = useState<string | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);

  useEffect(() => {
    if (!connOpen || connAdapter !== "shelly_watch") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const st = await getShellyWatchStatus(token);
        if (cancelled) return;
        setWatchStatus(st);
        if (st.state === "connected") {
          void onDiscoverNetwork();
        }
      } catch {
        // ignore transient poll errors
      }
    };
    void poll();
    if (!watchStatus?.active) return;
    const id = window.setInterval(() => {
      void poll();
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [connOpen, connAdapter, watchStatus?.active, token, onDiscoverNetwork]);

  const runI2cScan = async () => {
    setScanningI2c(true);
    try {
      await onDiscoverI2C();
    } finally {
      setScanningI2c(false);
    }
  };

  const runNetScan = async () => {
    setScanningNet(true);
    try {
      await onDiscoverNetwork();
    } finally {
      setScanningNet(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="subtabs">
        <button className={`subtab ${tab === "telemetry" ? "active" : ""}`} onClick={() => setTab("telemetry")}>
          <Activity size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Canlı Telemetri &amp; Kameralar
        </button>
        <button className={`subtab ${tab === "devices" ? "active" : ""}`} onClick={() => setTab("devices")}>
          <Cpu size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Yerel I²C &amp; IoT Cihazları ({data.i2cDevices.length + data.switches.length + data.iotCandidates.length})
        </button>
      </div>

      {tab === "telemetry" ? (
        <div style={{ display: "grid", gap: 18 }}>
          <TelemetryChart data={data.chart24h} />
          <CornerCoverageCard coverage={data.coverage} onOpenDevices={() => setTab("devices")} />
          <CameraGridCard cameras={data.cameras} token={token} onOpenNetworkDiscover={() => setTab("devices")} />
        </div>
      ) : (
        <div style={{ display: "grid", gap: 18 }}>
          <div className="grid-equal-2">
            {/* Local I2C Hardware Management */}
            <div className="card">
              <div className="card-head">
                <h3>
                  <Cpu size={16} />
                  Yerel I²C Donanım ({data.i2cDevices.length})
                </h3>
                <button className="btn btn-sm btn-primary" onClick={runI2cScan} disabled={scanningI2c}>
                  <RefreshCw size={12} /> {scanningI2c ? "Taranıyor..." : "I²C Tara"}
                </button>
              </div>
              {data.i2cDevices.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
                  Henüz I²C cihazı bulunamadı. Fiziksel veri yolunu taramak için <strong>I²C Tara</strong> butonuna basın.
                </p>
              ) : (
                data.i2cDevices.map((dev) => (
                  <div key={dev.id} className="list-row">
                    <div>
                      <strong style={{ fontSize: 13.5 }}>
                        <span className="mono">{dev.hexAddress}</span> · {dev.model}
                      </strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        Sürücü: {dev.driver || "Otomatik"} · {dev.online ? "Çevrimiçi" : "Çevrimdışı"}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      {dev.status === "candidate" ? (
                        <button
                          className="btn btn-sm btn-primary"
                          disabled={!dev.online || !dev.supported}
                          onClick={() => onEnrollI2C(dev.id, dev.driver)}
                        >
                          <Plus size={12} /> Sisteme Ekle
                        </button>
                      ) : (
                        <>
                          <span className="pill ok">Kayıtlı</span>
                          <button className="btn btn-sm" onClick={() => onCalibrateI2C(dev.address)}>
                            <Sliders size={12} /> Kalibre Et
                          </button>
                          <button
                            className="btn btn-sm"
                            style={{ color: "var(--accent-red)" }}
                            onClick={() => onRemoveI2C(dev.address)}
                            aria-label="Kaldır"
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* IoT Discovery & Enrolled Network Devices */}
            <div className="card">
              <div className="card-head" style={{ flexWrap: "wrap" }}>
                <h3>
                  <Wifi size={16} />
                  IoT Cihazları &amp; Ağ Keşfi
                </h3>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="btn btn-sm" onClick={() => setConnOpen(true)}>
                    <Plus size={12} /> Bağlantı Ekle
                  </button>
                  <button className="btn btn-sm btn-primary" onClick={runNetScan} disabled={scanningNet}>
                    <RefreshCw size={12} /> {scanningNet ? "Taranıyor..." : "Ağı Keşfet"}
                  </button>
                </div>
              </div>

              {data.iotCandidates.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11.5, color: "var(--accent-cyan)", fontWeight: 600, marginBottom: 6 }}>
                    Keşfedilen Adaylar ({data.iotCandidates.length}) · Pilli Shelly H&amp;T uykudaysa düğmesine 1 kez basıp tarayın
                  </div>
                  {data.iotCandidates.map((cand) => (
                    <div key={cand.id} className="list-row">
                      <div>
                        <strong style={{ fontSize: 13 }}>{cand.name}</strong>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {cand.vendor} {cand.model} · {cand.host}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <select
                          className="input"
                          style={{ width: "auto", padding: "4px 6px", fontSize: 11.5 }}
                          value={roleDrafts[cand.id] || cand.role || "switch"}
                          onChange={(e) => setRoleDrafts((p) => ({ ...p, [cand.id]: e.target.value }))}
                        >
                          <option value="switch">Anahtar / Priz</option>
                          <option value="light_dimmer">Işık / Dimmer</option>
                          <option value="environment_sensor">Harici Ortam Sensörü</option>
                          <option value="co2_sensor">CO₂ Sensörü</option>
                          <option value="humidifier">Nemlendirici</option>
                          <option value="camera">Kamera</option>
                        </select>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => onEnrollNetwork(cand.id, roleDrafts[cand.id] || cand.role || "switch")}
                        >
                          Ekle
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {data.switches.map((sw) => (
                <div key={sw.id} className="list-row">
                  <div>
                    <strong style={{ fontSize: 13.5 }}>{sw.name}</strong>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {sw.adapter} · {sw.role}
                      {sw.level !== undefined ? ` · %${sw.level}` : ""}
                      {sw.powerWatts !== undefined ? ` · ${sw.powerWatts} W` : ""}
                      {sw.adapter.toLowerCase().includes("dreo") ? " · Dahili nem referans dışı" : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button
                      className={`btn btn-sm ${sw.state ? "btn-primary" : ""}`}
                      onClick={() => onToggleSwitch(sw.id)}
                    >
                      {sw.state ? "Açık" : "Kapalı"}
                    </button>
                    <button
                      className="btn btn-sm"
                      style={{ color: "var(--accent-red)" }}
                      onClick={() => onRemoveNetwork(sw.id)}
                      aria-label="Cihazı Kaldır"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Saved Connections & Corner Sensor Mapping */}
          <div className="grid-equal-2">
            <div className="card">
              <div className="card-head">
                <h3>
                  <Link2 size={16} />
                  Kayıtlı Bağlantılar ({data.connections.length})
                </h3>
                <button className="btn btn-sm btn-primary" onClick={() => setConnOpen(true)}>
                  <Plus size={12} /> Yeni Bağlantı
                </button>
              </div>
              {data.connections.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
                  Henüz manuel bağlantı eklenmedi (Shelly, Tapo, Dreo, ONVIF, MQTT).
                </p>
              ) : (
                data.connections.map((c) => (
                  <div key={c.id} className="list-row">
                    <div>
                      <strong style={{ fontSize: 13 }}>{c.name}</strong>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {c.type} · {c.host}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="btn btn-sm" onClick={() => onDiscoverConnection(c.id)}>
                        Cihazları Bul
                      </button>
                      <button
                        className="btn btn-sm"
                        style={{ color: "var(--accent-red)" }}
                        onClick={() => onRemoveConnection(c.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <h3>
                  <Cpu size={16} />
                  4 Köşe Harici Ortam Sensör Atamaları
                </h3>
              </div>
              {data.coverage.corners.map((c) => (
                <div key={c.corner} className="list-row">
                  <div>
                    <strong style={{ fontSize: 13 }}>{c.cornerLabel}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {c.deviceName} · {c.connectionType}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className={`pill ${c.quality === "valid" ? "ok" : "warn"}`}>
                      {c.quality === "valid"
                        ? "Çevrimiçi"
                        : c.deviceName !== "Atanmadı"
                        ? "Veri Bekleniyor"
                        : "Boş"}
                    </span>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        const current = data.envSensors.find(
                          (s) => s.corner.toLowerCase() === c.corner || s.name === c.deviceName
                        );
                        setEditCorner(c.corner);
                        setDevName(current?.id || data.envSensors[0]?.id || "");
                      }}
                    >
                      <Plus size={12} /> Ata
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ActionModal
        open={editCorner !== null}
        title={`Köşe Sensörü Ata · ${editCorner?.toUpperCase()}`}
        subtitle="Kayıtlı harici ortam sensörlerinden birini seçin."
        onClose={() => setEditCorner(null)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Kayıtlı Ortam Sensörü
          {data.envSensors.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Henüz kayıtlı harici ortam sensörü yok. Önce sol taraftan sensör ekleyin.
            </div>
          ) : (
            <select className="input" value={devName} onChange={(e) => setDevName(e.target.value)}>
              {data.envSensors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.host ? ` (${s.host})` : ""}{s.corner ? ` · [${s.corner.toUpperCase()}]` : ""}
                </option>
              ))}
            </select>
          )}
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setEditCorner(null)}>İptal</button>
          <button
            className="btn btn-primary"
            disabled={!devName.trim()}
            onClick={() => {
              if (editCorner && devName.trim()) {
                onAssignCornerSensor(editCorner, devName.trim(), connType);
              }
              setEditCorner(null);
            }}
          >
            Kaydet
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={connOpen}
        title="Yeni IoT / Kamera Bağlantısı Ekle"
        subtitle="Shelly, TP-Link Tapo/Kasa, Dreo, ONVIF/RTSP Kamera veya MQTT bağlantısı ekleyin."
        onClose={() => setConnOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Cihaz / Protokol Tipi
          <select
            className="input"
            value={connAdapter}
            onChange={(e) => {
              setConnAdapter(e.target.value);
              setWatchError(null);
            }}
          >
            <option value="shelly">Shelly (Gen1 / Gen2+)</option>
            <option value="shelly_watch">Shelly H&amp;T Gen3 (Tek Tuşla Yakala)</option>
            <option value="kasa">TP-Link / Tapo / Kasa</option>
            <option value="dreo">Dreo (Nemlendirici / Fan)</option>
            <option value="camera">ONVIF / HTTP / RTSP Kamera</option>
            <option value="mqtt">MQTT Broker</option>
            <option value="home_assistant">Home Assistant Köprüsü</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Bağlantı Adı
          <input
            className="input"
            placeholder={
              connAdapter === "shelly_watch"
                ? "Örn: Üst Köşe H&T (Opsiyonel)"
                : "Örn: Kabin Işık Shelly veya Tapo C210"
            }
            value={connName}
            onChange={(e) => setConnName(e.target.value)}
          />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          {connAdapter === "shelly_watch" ? "Sensör IP Adresi" : "IP Adresi / Host / RTSP URL"}
          <input
            className="input"
            placeholder={
              connAdapter === "shelly_watch"
                ? "Örn: 10.1.30.40"
                : "Örn: 10.1.30.50 veya rtsp://..."
            }
            value={connHost}
            onChange={(e) => setConnHost(e.target.value)}
          />
        </label>
        {connAdapter === "shelly_watch" ? (
          <div style={{ display: "grid", gap: 8 }}>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: "rgba(34, 197, 94, 0.08)",
                border: "1px solid rgba(34, 197, 94, 0.25)",
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              Sensörün IP adresini yazıp <strong>Yakalamayı Başlat</strong> butonuna basın, ardından
              sensörün üzerindeki reset/eşleştirme tuşuna 1 kez basın (veya kendi uyanmasını bekleyin).
              Uyandığı anda yerel MQTT otomatik ayarlanıp sensör eklenecektir.
            </div>
            {watchError && (
              <div style={{ fontSize: 12, color: "#f87171" }}>{watchError}</div>
            )}
            {watchStatus && watchStatus.state !== "idle" && (
              <div
                style={{
                  fontSize: 12,
                  color:
                    watchStatus.state === "connected"
                      ? "#4ade80"
                      : watchStatus.state === "timeout"
                      ? "#fbbf24"
                      : "#93c5fd",
                }}
              >
                {watchStatus.message || `Durum: ${watchStatus.state}`}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Kullanıcı Adı (Opsiyonel)
              <input className="input" value={connUser} onChange={(e) => setConnUser(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Parola / Token (Opsiyonel)
              <input className="input" type="password" value={connPass} onChange={(e) => setConnPass(e.target.value)} />
            </label>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setConnOpen(false)}>
            {connAdapter === "shelly_watch" && watchStatus?.state === "connected" ? "Kapat" : "İptal"}
          </button>
          {connAdapter === "shelly_watch" ? (
            <button
              className="btn btn-primary"
              disabled={watchBusy || !connHost.trim()}
              onClick={async () => {
                setWatchError(null);
                setWatchBusy(true);
                try {
                  const res = await startShellyWatch(token, {
                    host: connHost.trim(),
                    name: connName.trim() || undefined,
                  });
                  setWatchStatus(res.result);
                  if (res.result?.state === "connected") {
                    void onDiscoverNetwork();
                  }
                } catch (err) {
                  setWatchError(err instanceof Error ? err.message : "Yakalama başlatılamadı");
                } finally {
                  setWatchBusy(false);
                }
              }}
            >
              {watchBusy
                ? "Başlatılıyor..."
                : watchStatus?.active
                ? "Yeniden Başlat"
                : "Yakalamayı Başlat"}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => {
                onSaveConnection({
                  type: connAdapter,
                  name: connName.trim() || connHost.trim(),
                  host: connHost.trim(),
                  username: connUser.trim() || undefined,
                  password: connPass || undefined,
                });
                setConnOpen(false);
                setConnName("");
                setConnHost("");
                setConnUser("");
                setConnPass("");
              }}
            >
              Bağlantıyı Kaydet
            </button>
          )}
        </div>
      </ActionModal>
    </div>
  );
}
