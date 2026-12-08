import { useEffect, useState } from "react";
import { Loader2, Plus, Power, RefreshCw, Trash2, Wifi } from "lucide-react";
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

function classifyDevice(device: IoTDeviceItem): { brand: string; category: string } {
  const a = device.adapter.toLowerCase();
  const n = `${device.name} ${device.model}`.toLowerCase();

  let brand = "Diğer / MQTT";
  if (a === "shelly" || n.includes("shelly") || n.includes("s3sn-")) brand = "Shelly";
  else if (a === "tuya" || n.includes("tuya")) brand = "Tuya";
  else if (a === "dreo" || n.includes("dreo")) brand = "Dreo";
  else if (a === "acfreedom" || n.includes("baymak") || n.includes("ac freedom")) brand = "ACFreedom (Baymak)";
  else if (a === "kasa" || a === "camera" || n.includes("tapo") || n.includes("kasa")) brand = "TP-Link / Tapo";
  else if (a === "home_assistant") brand = "Home Assistant";

  const hasBrightness = device.readings.some((r) => {
    const ch = r.channelId.toLowerCase();
    return ["brightness", "dimmer", "level"].some((k) => ch === k || ch.endsWith(`.${k}`));
  });
  let category = "Priz & Anahtarlar";
  if (a === "camera" || device.role === "camera") category = "Kameralar";
  else if (a === "acfreedom" || device.readings.some((r) => r.channelId === "target_temperature")) category = "Klima";
  else if (a === "dreo" || device.role === "humidifier" || device.readings.some((r) => r.channelId === "target_humidity")) category = "Nemlendirici";
  else if (device.role === "light_dimmer" || hasBrightness || n.includes("0-10v") || n.includes("dimmer")) category = "Dimmer & Işıklar";
  else if (
    device.role === "environment_sensor" ||
    device.readings.some((r) => ["air_temperature", "temperature", "humidity", "co2"].includes(r.channelId))
  ) {
    category = "Ortam Sensörleri";
  }

  return { brand, category };
}

function CompactDeviceRow({
  device,
  category,
  onDiscoverConnection,
  onRemoveDevice,
  onSwitchDevice,
  onControlDevice,
  onAssignCorner,
}: {
  device: IoTDeviceItem;
  category: string;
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

  const isDimmer = category === "Dimmer & Işıklar";
  const isAC = category === "Klima";
  const isDreo = category === "Nemlendirici";
  const isEnvSensor = category === "Ortam Sensörleri";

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
  const [busy, setBusy] = useState(false);

  const runAction = async (fn: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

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

  const sensorReadings = device.readings.filter((r) => {
    const ch = r.channelId.toLowerCase();
    const isBright = ["brightness", "dimmer", "level"].some((k) => ch === k || ch.endsWith(`.${k}`));
    return (
      r.kind !== "switch" &&
      !isBright &&
      !["target_temperature", "mode", "fan_speed", "target_humidity"].includes(ch)
    );
  });

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 12px",
        borderRadius: 10,
        background: "rgba(255,255,255,0.025)",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {/* Left: Identity + status dot */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 200 }}>
        <span
          title={device.online ? "Çevrimiçi" : "Bekleniyor"}
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            flexShrink: 0,
            background: device.online ? "#34d399" : "#fbbf24",
            boxShadow: device.online ? "0 0 8px rgba(52,211,153,0.6)" : "none",
          }}
        />
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{device.name}</div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {device.host || device.adapter}
            {device.model ? ` · ${device.model}` : ""}
          </div>
        </div>
      </div>

      {/* Middle: Compact inline entity controls */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, flex: 1, justifyContent: "flex-end" }}>
        {switchReadings.map((sw) => {
          const on = isTruthy(sw.value);
          return (
            <button
              key={sw.channelId}
              className={`btn btn-sm ${on ? "btn-primary" : ""}`}
              onClick={() => onSwitchDevice(device.id, sw.channelId, !on)}
            >
              <Power size={11} />
              {switchReadings.length > 1 ? `${sw.name}: ` : ""}
              {on ? "Açık" : "Kapalı"}
            </button>
          );
        })}

        {isDimmer && (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              style={{ width: 110 }}
            />
            <span style={{ fontSize: 12, fontWeight: 600, minWidth: 34, textAlign: "right" }}>
              %{Math.round(brightness)}
            </span>
            <button
              className="btn btn-sm"
              onClick={() => onControlDevice(device.id, { brightness })}
            >
              Uygula
            </button>
          </div>
        )}

        {isDreo && (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Hedef Nem</span>
            <input
              type="range"
              min={30}
              max={90}
              step={1}
              value={targetHum}
              onChange={(e) => setTargetHum(Number(e.target.value))}
              style={{ width: 95 }}
            />
            <span style={{ fontSize: 12, fontWeight: 600, minWidth: 32 }}>%{Math.round(targetHum)}</span>
            <button
              className="btn btn-sm"
              onClick={() => onControlDevice(device.id, { target_humidity: targetHum })}
            >
              Uygula
            </button>
          </div>
        )}

        {isAC && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <input
              className="input"
              type="number"
              min={16}
              max={32}
              step={0.5}
              value={targetTemp}
              onChange={(e) => setTargetTemp(Number(e.target.value))}
              style={{ width: 64, padding: "4px 6px", fontSize: 12 }}
              title="Hedef Sıcaklık (°C)"
            />
            <select
              className="input"
              value={acMode}
              onChange={(e) => setAcMode(Number(e.target.value))}
              style={{ width: 96, padding: "4px 6px", fontSize: 12 }}
            >
              <option value={0}>Auto</option>
              <option value={1}>Soğutma</option>
              <option value={2}>Nem Alma</option>
              <option value={3}>Fan</option>
              <option value={4}>Isıtma</option>
            </select>
            <select
              className="input"
              value={fanSpeed}
              onChange={(e) => setFanSpeed(Number(e.target.value))}
              style={{ width: 82, padding: "4px 6px", fontSize: 12 }}
            >
              <option value={0}>Fan Auto</option>
              <option value={1}>Düşük</option>
              <option value={2}>Orta</option>
              <option value={3}>Yüksek</option>
              <option value={4}>Turbo</option>
              <option value={5}>Sessiz</option>
            </select>
            <button
              className="btn btn-sm"
              onClick={() =>
                onControlDevice(device.id, {
                  target_temperature: targetTemp,
                  mode: acMode,
                  fan_speed: fanSpeed,
                })
              }
            >
              Uygula
            </button>
          </div>
        )}

        {sensorReadings.map((r) => (
          <span
            key={r.channelId}
            className="pill"
            style={{ fontSize: 11.5, padding: "3px 8px", background: "rgba(255,255,255,0.05)" }}
          >
            {r.value === null || r.value === undefined ? `${r.name}: —` : `${r.value}${r.unit ? ` ${r.unit}` : ""}`}
          </span>
        ))}

        {isEnvSensor && (
          <select
            className="input"
            style={{ width: 130, padding: "4px 8px", fontSize: 11.5 }}
            value={device.corner.toLowerCase()}
            onChange={(e) => onAssignCorner(device.id, e.target.value as CornerSlot | "")}
            title="Kabin Köşe Ataması"
          >
            <option value="">Köşe: Atanmadı</option>
            <option value="nw">Kuzey-Batı (KB)</option>
            <option value="ne">Kuzey-Doğu (KD)</option>
            <option value="sw">Güney-Batı (GB)</option>
            <option value="se">Güney-Doğu (GD)</option>
          </select>
        )}
      </div>

      {/* Right: Actions */}
      <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
        {busy && <Loader2 size={13} className="spin" style={{ color: "var(--accent-green)", marginRight: 2 }} />}
        {device.connectionId && (
          <button
            className="btn btn-sm"
            disabled={busy}
            title="Entityleri Yeniden Tara"
            onClick={() => runAction(() => onDiscoverConnection(device.connectionId))}
          >
            <RefreshCw size={12} className={busy ? "spin" : ""} />
          </button>
        )}
        <button
          className="btn btn-sm"
          disabled={busy}
          style={{ color: "var(--accent-red)" }}
          title="Cihazı Kaldır"
          onClick={() => runAction(() => onRemoveDevice(device.id, device.connectionId))}
        >
          <Trash2 size={12} />
        </button>
      </div>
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
  const [sectionTab, setSectionTab] = useState<"devices" | "setup">("devices");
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

  const brandOrder = ["Shelly", "Tuya", "Dreo", "ACFreedom (Baymak)", "TP-Link / Tapo", "Home Assistant", "Diğer / MQTT"];
  const categoryOrder = ["Dimmer & Işıklar", "Ortam Sensörleri", "Nemlendirici", "Klima", "Priz & Anahtarlar", "Kameralar"];

  const byCategory = new Map<string, Map<string, IoTDeviceItem[]>>();
  for (const dev of data.iotDevices) {
    const { brand, category } = classifyDevice(dev);
    if (!byCategory.has(category)) byCategory.set(category, new Map());
    const brandMap = byCategory.get(category)!;
    brandMap.set(brand, [...(brandMap.get(brand) || []), dev]);
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="subtabs" role="group" aria-label="IoT cihaz bölümleri">
        <button className={`subtab ${sectionTab === "devices" ? "active" : ""}`} onClick={() => setSectionTab("devices")} aria-pressed={sectionTab === "devices"}>
          Cihazlar ({data.iotDevices.length})
        </button>
        <button className={`subtab ${sectionTab === "setup" ? "active" : ""}`} onClick={() => setSectionTab("setup")} aria-pressed={sectionTab === "setup"}>
          Keşfet ve Ekle{data.iotCandidates.length > 0 ? ` (${data.iotCandidates.length})` : ""}
        </button>
      </div>

      {sectionTab === "setup" && <>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>
              <Wifi size={16} />
              Ağ Cihazı Keşfi ve Bağlantı Kurulumu
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
              Yeni cihazları tarayın veya bağlantı bilgileriyle sisteme ekleyin.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn btn-sm"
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
              <RefreshCw size={12} className={scanningNet ? "spin" : ""} />
              {scanningNet ? "Taranıyor..." : "Ağı Tara"}
            </button>
            <button className="btn btn-sm btn-primary" onClick={() => setConnOpen(true)}>
              <Plus size={12} /> Yeni IoT Cihazı Ekle
            </button>
          </div>
        </div>
      </div>

      {data.iotCandidates.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>Ağda Bulunan Adaylar · Henüz Eklenmedi ({data.iotCandidates.length})</h3>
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
      {data.iotCandidates.length === 0 && (
        <div className="card"><p style={{ margin: 0, color: "var(--text-muted)" }}>Bekleyen cihaz adayı yok. Ağı tarayın veya cihazı bağlantı bilgileriyle ekleyin.</p></div>
      )}
      </>}

      {sectionTab === "devices" && <>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3><Wifi size={16} /> Ekli Cihazlar ({data.iotDevices.length})</h3>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>Bağlı cihazların durum ve çalışma kontrolleri.</p>
          </div>
        </div>
      </div>
      {data.iotDevices.length === 0 ? (
        <div className="card">
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Henüz ekli IoT cihazı yok. Yukarıdan "Ağı Tara" veya "Yeni IoT Cihazı Ekle" ile başlayın.
          </p>
        </div>
      ) : (
        [
          ...categoryOrder.filter((c) => byCategory.has(c)),
          ...Array.from(byCategory.keys()).filter((c) => !categoryOrder.includes(c)),
        ].map((cat) => {
          const brandMap = byCategory.get(cat)!;
          const total = Array.from(brandMap.values()).reduce((sum, arr) => sum + arr.length, 0);
          const orderedBrands = [
            ...brandOrder.filter((b) => brandMap.has(b)),
            ...Array.from(brandMap.keys()).filter((b) => !brandOrder.includes(b)),
          ];
          return (
            <div key={cat} className="card" style={{ display: "grid", gap: 14 }}>
              <div className="card-head" style={{ marginBottom: 0 }}>
                <h3 style={{ fontSize: 14 }}>
                  {cat} <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>({total})</span>
                </h3>
              </div>
              {orderedBrands.map((brand) => (
                <div key={brand} style={{ display: "grid", gap: 6 }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      color: "var(--text-muted)",
                      paddingLeft: 2,
                    }}
                  >
                    {brand} ({brandMap.get(brand)!.length})
                  </div>
                  {brandMap.get(brand)!.map((dev) => (
                    <CompactDeviceRow
                      key={dev.id}
                      device={dev}
                      category={cat}
                      onDiscoverConnection={onDiscoverConnection}
                      onRemoveDevice={onRemoveDevice}
                      onSwitchDevice={onSwitchDevice}
                      onControlDevice={onControlDevice}
                      onAssignCorner={onAssignCorner}
                    />
                  ))}
                </div>
              ))}
            </div>
          );
        })
      )}
      </>}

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
            <option value="tuya">Tuya (Yerel Wi-Fi)</option>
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
              {connAdapter === "tuya" ? "Device ID" : "Kullanıcı Adı / E-posta (Opsiyonel)"}
              <input className="input" value={connUser} onChange={(e) => setConnUser(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              {connAdapter === "tuya" ? "Local Key (16 karakter)" : "Parola / Token (Opsiyonel)"}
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
