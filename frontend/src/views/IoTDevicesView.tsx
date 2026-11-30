import { useEffect, useState } from "react";
import { Plus, Power, RefreshCw, Sliders, Trash2, Wifi } from "lucide-react";
import type { CornerSlot, GrowOsState, IoTDeviceItem } from "../types";
import { ActionModal } from "../components/ActionModal";
import { getShellyWatchStatus, startShellyWatch, type ShellyWatchStatus } from "../api/client";

interface Props {
  data: GrowOsState;
  token: string;
  onDiscoverNetwork: () => Promise<void> | void;
  onEnrollNetwork: (candidateId: string, role: string) => Promise<void> | void;
  onRemoveDevice: (deviceId: string, connectionId?: string) => Promise<void> | void;
  onSaveConnection: (payload: Record<string, any>) => Promise<void> | void;
  onDiscoverConnection: (connectionId: string) => Promise<void> | void;
  onSwitchDevice: (deviceId: string, channelId: string, on: boolean) => Promise<void> | void;
  onControlDevice: (deviceId: string, values: Record<string, any>) => Promise<void> | void;
  onAssignCorner: (deviceId: string, corner: CornerSlot | "") => Promise<void> | void;
}

const isTruthy = (val: unknown): boolean => {
  if (val === true || val === 1) return true;
  if (typeof val === "number") return val > 0;
  const s = String(val ?? "").trim().toLowerCase();
  return s === "on" || s === "true" || s === "1" || s === "open" || s === "active";
};

function DeviceCard({
  device,
  onDiscoverConnection,
  onRemoveDevice,
  onSwitchDevice,
  onControlDevice,
  onAssignCorner,
}: {
  device: IoTDeviceItem;
  onDiscoverConnection: (connectionId: string) => Promise<void> | void;
  onRemoveDevice: (deviceId: string, connectionId?: string) => Promise<void> | void;
  onSwitchDevice: (deviceId: string, channelId: string, on: boolean) => Promise<void> | void;
  onControlDevice: (deviceId: string, values: Record<string, any>) => Promise<void> | void;
  onAssignCorner: (deviceId: string, corner: CornerSlot | "") => Promise<void> | void;
}) {
  const switchReadings = device.readings.filter((r) => r.kind === "switch" && r.controllable);
  const brightnessReading = device.readings.find((r) => {
    const ch = r.channelId.toLowerCase();
    return ["brightness", "dimmer", "level"].some((k) => ch === k || ch.endsWith(`.${k}`));
  });
  const targetTempReading = device.readings.find((r) => r.channelId === "target_temperature");
  const modeReading = device.readings.find((r) => r.channelId === "mode");
  const fanReading = device.readings.find((r) => r.channelId === "fan_speed");
  const targetHumReading = device.readings.find((r) => r.channelId === "target_humidity");

  const isLightDimmer =
    device.role === "light_dimmer" ||
    brightnessReading !== undefined ||
    device.model.toLowerCase().includes("0-10v") ||
    device.model.toLowerCase().includes("dimmer");
  const isAC = device.adapter === "acfreedom" || targetTempReading !== undefined || modeReading !== undefined;
  const isDreo = device.adapter === "dreo" || targetHumReading !== undefined;
  const isEnvSensor =
    !isAC &&
    !isDreo &&
    !isLightDimmer &&
    device.adapter !== "camera" &&
    !["switch", "light_power", "outlet_bank", "humidifier", "ac", "camera"].includes(device.role) &&
    (device.role === "environment_sensor" ||
      device.readings.some((r) => ["air_temperature", "temperature", "humidity", "co2"].includes(r.channelId)));

  const [brightness, setBrightness] = useState<number>(
    typeof brightnessReading?.value === "number" ? brightnessReading.value : 50
  );
  const [targetTemp, setTargetTemp] = useState<number>(
    typeof targetTempReading?.value === "number" ? targetTempReading.value : 24
  );
  const [acMode, setAcMode] = useState<number>(
    typeof modeReading?.value === "number" ? modeReading.value : 1
  );
  const [fanSpeed, setFanSpeed] = useState<number>(
    typeof fanReading?.value === "number" ? fanReading.value : 0
  );
  const [targetHum, setTargetHum] = useState<number>(
    typeof targetHumReading?.value === "number" ? targetHumReading.value : 60
  );

  useEffect(() => {
    if (typeof brightnessReading?.value === "number") setBrightness(brightnessReading.value);
  }, [brightnessReading?.value]);
  useEffect(() => {
    if (typeof targetTempReading?.value === "number") setTargetTemp(targetTempReading.value);
  }, [targetTempReading?.value]);
  useEffect(() => {
    if (typeof modeReading?.value === "number") setAcMode(modeReading.value);
  }, [modeReading?.value]);
  useEffect(() => {
    if (typeof fanReading?.value === "number") setFanSpeed(fanReading.value);
  }, [fanReading?.value]);
  useEffect(() => {
    if (typeof targetHumReading?.value === "number") setTargetHum(targetHumReading.value);
  }, [targetHumReading?.value]);

  const sensorReadings = device.readings.filter(
    (r) =>
      r.kind !== "switch" &&
      !["brightness", "dimmer", "level", "target_temperature", "mode", "fan_speed", "target_humidity"].includes(
        r.channelId.toLowerCase()
      )
  );

  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <strong style={{ fontSize: 14 }}>{device.name}</strong>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {device.adapter}
            {device.model ? ` · ${device.model}` : ""}
            {device.host ? ` · ${device.host}` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className={`pill ${device.online ? "ok" : "warn"}`}>
            {device.online ? "Çevrimiçi" : "Bekleniyor"}
          </span>
          {device.connectionId && (
            <button
              className="btn btn-sm"
              title="Cihaz Entitylerini Yeniden Tara"
              onClick={() => onDiscoverConnection(device.connectionId)}
            >
              <RefreshCw size={12} />
            </button>
          )}
          <button
            className="btn btn-sm"
            style={{ color: "var(--accent-red)" }}
            title="Cihazı Kaldır"
            onClick={() => onRemoveDevice(device.id, device.connectionId)}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {switchReadings.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {switchReadings.map((sw) => {
            const on = isTruthy(sw.value);
            return (
              <button
                key={sw.channelId}
                className={`btn btn-sm ${on ? "btn-primary" : ""}`}
                onClick={() => onSwitchDevice(device.id, sw.channelId, !on)}
              >
                <Power size={12} />
                {sw.name || sw.channelId}: {on ? "Açık" : "Kapalı"}
              </button>
            );
          })}
        </div>
      )}

      {isLightDimmer && (
        <div style={{ display: "grid", gap: 6, padding: "10px 12px", borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span>
              <Sliders size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />
              Parlaklık / Dimmer
            </span>
            <strong>%{Math.round(brightness)}</strong>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              style={{ flex: 1 }}
            />
            <button
              className="btn btn-sm btn-primary"
              onClick={() => onControlDevice(device.id, { brightness })}
            >
              Uygula
            </button>
          </div>
        </div>
      )}

      {isAC && (
        <div style={{ display: "grid", gap: 8, padding: "10px 12px", borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Hedef (°C)
              <input
                className="input"
                type="number"
                min={16}
                max={32}
                step={0.5}
                value={targetTemp}
                onChange={(e) => setTargetTemp(Number(e.target.value))}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Mod
              <select className="input" value={acMode} onChange={(e) => setAcMode(Number(e.target.value))}>
                <option value={0}>Auto</option>
                <option value={1}>Soğutma</option>
                <option value={2}>Nem Alma</option>
                <option value={3}>Fan</option>
                <option value={4}>Isıtma</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Fan Hızı
              <select className="input" value={fanSpeed} onChange={(e) => setFanSpeed(Number(e.target.value))}>
                <option value={0}>Auto</option>
                <option value={1}>Düşük</option>
                <option value={2}>Orta</option>
                <option value={3}>Yüksek</option>
                <option value={4}>Turbo</option>
                <option value={5}>Sessiz</option>
              </select>
            </label>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              className="btn btn-sm btn-primary"
              onClick={() =>
                onControlDevice(device.id, {
                  target_temperature: targetTemp,
                  mode: acMode,
                  fan_speed: fanSpeed,
                })
              }
            >
              Klima Ayarını Uygula
            </button>
          </div>
        </div>
      )}

      {isDreo && (
        <div style={{ display: "grid", gap: 6, padding: "10px 12px", borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span>Hedef Nem</span>
            <strong>%{Math.round(targetHum)}</strong>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="range"
              min={30}
              max={90}
              step={1}
              value={targetHum}
              onChange={(e) => setTargetHum(Number(e.target.value))}
              style={{ flex: 1 }}
            />
            <button
              className="btn btn-sm btn-primary"
              onClick={() => onControlDevice(device.id, { target_humidity: targetHum })}
            >
              Uygula
            </button>
          </div>
        </div>
      )}

      {isEnvSensor && (
        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
          <span style={{ color: "var(--text-secondary)" }}>Kabin Köşe Ataması</span>
          <select
            className="input"
            style={{ width: 170 }}
            value={device.corner.toLowerCase()}
            onChange={(e) => onAssignCorner(device.id, e.target.value as CornerSlot | "")}
          >
            <option value="">Atanmadı</option>
            <option value="nw">Kuzey-Batı (KB)</option>
            <option value="ne">Kuzey-Doğu (KD)</option>
            <option value="sw">Güney-Batı (GB)</option>
            <option value="se">Güney-Doğu (GD)</option>
          </select>
        </label>
      )}

      {sensorReadings.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {sensorReadings.map((r) => (
            <span
              key={r.channelId}
              className="pill"
              style={{ fontSize: 11.5, background: "rgba(255,255,255,0.05)" }}
            >
              {r.name}:{" "}
              <strong style={{ marginLeft: 4 }}>
                {r.value === null || r.value === undefined ? "—" : String(r.value)}
                {r.unit ? ` ${r.unit}` : ""}
              </strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function IoTDevicesView({
  data,
  token,
  onDiscoverNetwork,
  onEnrollNetwork,
  onRemoveDevice,
  onSaveConnection,
  onDiscoverConnection,
  onSwitchDevice,
  onControlDevice,
  onAssignCorner,
}: Props) {
  const [scanningNet, setScanningNet] = useState(false);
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

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>
              <Wifi size={16} />
              Wi-Fi &amp; Ağ IoT Cihazları ({data.iotDevices.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
              Shelly ışık/priz/sensör, Baymak (ACFreedom), Dreo, Tapo ve kameraları buradan ekleyin ve tüm entitylerini yönetin.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn"
              disabled={scanningNet}
              onClick={async () => {
                setScanningNet(true);
                try {
                  await onDiscoverNetwork();
                } finally {
                  setScanningNet(false);
                }
              }}
            >
              <RefreshCw size={13} className={scanningNet ? "spin" : ""} />
              {scanningNet ? "Ağ Taranıyor..." : "Ağı Tara"}
            </button>
            <button className="btn btn-primary" onClick={() => setConnOpen(true)}>
              <Plus size={13} /> Yeni IoT Cihazı Ekle
            </button>
          </div>
        </div>
      </div>

      {data.iotCandidates.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>Ağda Bulunan Adaylar ({data.iotCandidates.length})</h3>
          </div>
          {data.iotCandidates.map((cand) => (
            <div key={cand.id} className="list-row">
              <div>
                <strong style={{ fontSize: 13 }}>{cand.name}</strong>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                  {cand.vendor} {cand.model ? `· ${cand.model}` : ""} · {cand.host}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select
                  className="input"
                  style={{ width: 155, padding: "5px 8px", fontSize: 12 }}
                  value={roleDrafts[cand.id] ?? (cand.role === "unassigned" ? "environment_sensor" : cand.role)}
                  onChange={(e) => setRoleDrafts({ ...roleDrafts, [cand.id]: e.target.value })}
                >
                  <option value="environment_sensor">Ortam Sensörü</option>
                  <option value="light_dimmer">Işık Dimmer</option>
                  <option value="light_power">Işık Güç</option>
                  <option value="humidifier">Nemlendirici</option>
                  <option value="outlet_bank">Priz / Anahtar</option>
                  <option value="camera">Kamera</option>
                </select>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    onEnrollNetwork(
                      cand.id,
                      roleDrafts[cand.id] ?? (cand.role === "unassigned" ? "environment_sensor" : cand.role)
                    )
                  }
                >
                  Ekle
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {data.iotDevices.length === 0 ? (
        <div className="card">
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Henüz kayıtlı IoT cihazı yok. Yukarıdan "Ağı Tara" veya "Yeni IoT Cihazı Ekle" ile başlayın.
          </p>
        </div>
      ) : (
        (() => {
          const brandOf = (d: IoTDeviceItem): string => {
            const a = d.adapter.toLowerCase();
            const n = `${d.name} ${d.model}`.toLowerCase();
            if (a === "shelly" || n.includes("shelly") || n.includes("s3sn-")) return "Shelly";
            if (a === "dreo" || n.includes("dreo")) return "Dreo";
            if (a === "acfreedom" || n.includes("baymak") || n.includes("ac freedom")) return "ACFreedom (Baymak)";
            if (a === "kasa" || a === "camera" || n.includes("tapo") || n.includes("kasa")) return "TP-Link / Tapo";
            if (a === "home_assistant") return "Home Assistant";
            return "Diğer / MQTT";
          };
          const order = ["Shelly", "Dreo", "ACFreedom (Baymak)", "TP-Link / Tapo", "Home Assistant", "Diğer / MQTT"];
          const grouped = new Map<string, IoTDeviceItem[]>();
          for (const d of data.iotDevices) {
            const b = brandOf(d);
            grouped.set(b, [...(grouped.get(b) || []), d]);
          }
          const groups = order
            .filter((b) => (grouped.get(b)?.length || 0) > 0)
            .map((b) => [b, grouped.get(b)!] as const);
          return (
            <div style={{ display: "grid", gap: 18 }}>
              {groups.map(([brand, items]) => (
                <div key={brand} style={{ display: "grid", gap: 10 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-secondary)", paddingLeft: 2 }}>
                    {brand} ({items.length})
                  </div>
                  <div className="grid-equal-2">
                    {items.map((dev) => (
                      <DeviceCard
                        key={dev.id}
                        device={dev}
                        onDiscoverConnection={onDiscoverConnection}
                        onRemoveDevice={onRemoveDevice}
                        onSwitchDevice={onSwitchDevice}
                        onControlDevice={onControlDevice}
                        onAssignCorner={onAssignCorner}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })()
      )}

      <ActionModal
        open={connOpen}
        title="Yeni IoT Cihazı Ekle"
        subtitle="Shelly, Shelly H&T Gen3, Dreo, ACFreedom (Baymak), Tapo/Kasa, Kamera veya MQTT ekleyin."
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
            <option value="dreo">Dreo (Nemlendirici / Fan)</option>
            <option value="acfreedom">ACFreedom (Baymak Klima)</option>
            <option value="kasa">TP-Link / Tapo / Kasa</option>
            <option value="camera">ONVIF / HTTP / RTSP Kamera</option>
            <option value="mqtt">MQTT Broker</option>
            <option value="home_assistant">Home Assistant Köprüsü</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Cihaz Adı
          <input
            className="input"
            placeholder={
              connAdapter === "shelly_watch"
                ? "Örn: Kuzey-Batı H&T (Opsiyonel)"
                : "Örn: Kabin Işık Shelly veya Baymak"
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
                : "Örn: 10.1.30.20 veya rtsp://..."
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
            </div>
            {watchError && <div style={{ fontSize: 12, color: "#f87171" }}>{watchError}</div>}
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
              Kullanıcı Adı / E-posta (Opsiyonel)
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
              Kaydet ve Ekle
            </button>
          )}
        </div>
      </ActionModal>
    </div>
  );
}
