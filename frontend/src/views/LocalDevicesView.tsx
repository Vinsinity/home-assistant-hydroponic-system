import { useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, Play, Plus, RefreshCw, Sliders, Trash2 } from "lucide-react";
import type { GrowOsState, I2CDeviceItem, MotorChannelItem } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onDiscoverI2C: () => Promise<void> | void;
  onEnrollI2C: (candidateId: string, driver: string) => Promise<void> | void;
  onRemoveI2C: (address: number) => Promise<void> | void;
  onCalibrateI2C: (address: number, operation: string, value?: number) => Promise<void> | void;
  onTestMotorChannel: (address: number, channelId: string, modelName: string) => Promise<void> | void;
  onStartPumpCalibration: (address: number, channelId: string, seconds: number, speed: number, label: string, suctionHoseCm: number, dischargeHoseCm: number) => Promise<string | null>;
  onCompletePumpCalibration: (runToken: string, measuredMl: number) => Promise<void> | void;
}

function classifyI2C(dev: I2CDeviceItem): { category: string; brand: string } {
  const d = `${dev.driver} ${dev.model}`.toLowerCase();

  let brand = "Diğer · I²C";
  if (d.includes("atlas") || d.includes("ezo")) brand = "Atlas Scientific · I²C";
  else if (d.includes("waveshare")) brand = "WaveShare · I²C";
  else if (d.includes("scd4") || d.includes("sht")) brand = "Sensirion · I²C";

  let category = "Diğer Modüller";
  if (d.includes("waveshare") || d.includes("motor") || d.includes("pmp")) {
    category = "Dozaj Pompaları & Motor Kartları";
  } else if (d.includes("scd4") || d.includes("sht")) {
    category = "Ortam Sensörleri";
  } else if (d.includes("ph") || d.includes("ec") || d.includes("do") || d.includes("rtd") || d.includes("ezo")) {
    category = "Su Probları";
  }

  return { category, brand };
}

function formatCalLabel(dev: I2CDeviceItem): { text: string; tone: "ok" | "warn" | "info" | "" } | null {
  const raw = (dev.calibrationStatus || "").toUpperCase();
  if (!raw && !dev.calibrationState) return null;
  if (raw.includes("CAL,3")) return { text: "3 Nokta Kalibreli", tone: "ok" };
  if (raw.includes("CAL,2")) return { text: "2 Nokta Kalibreli", tone: "ok" };
  if (raw.includes("CAL,1")) return { text: "1 Nokta Kalibreli", tone: "ok" };
  if (raw.includes("CAL,0") || dev.calibrationState === "uncalibrated") {
    if (dev.driver === "atlas_rtd") return { text: "Fabrika PT1000 (?CAL,0)", tone: "info" };
    return { text: "Kalibrasyonsuz (?CAL,0)", tone: "warn" };
  }
  return { text: raw || dev.calibrationState || "", tone: "" };
}

export function LocalDevicesView({
  data,
  onDiscoverI2C,
  onEnrollI2C,
  onRemoveI2C,
  onCalibrateI2C,
  onTestMotorChannel,
  onStartPumpCalibration,
  onCompletePumpCalibration,
}: Props) {
  const [sectionTab, setSectionTab] = useState<"devices" | "discovery">("devices");
  const [scanning, setScanning] = useState(false);
  const [driverDrafts, setDriverDrafts] = useState<Record<string, string>>({});

  // Atlas EZO Probe Calibration Wizard Modal State
  const [calDev, setCalDev] = useState<I2CDeviceItem | null>(null);
  const [calBusy, setCalBusy] = useState(false);
  const [confirmedReady, setConfirmedReady] = useState(false);
  const [phMidVal, setPhMidVal] = useState("7.00");
  const [phLowVal, setPhLowVal] = useState("4.00");
  const [phHighVal, setPhHighVal] = useState("10.00");
  const [ecOneVal, setEcOneVal] = useState("1413");
  const [ecLowVal, setEcLowVal] = useState("1413");
  const [ecHighVal, setEcHighVal] = useState("12880");
  const [rtdRefVal, setRtdRefVal] = useState("21.0");

  // Motor HAT Channel Flow Calibration Modal State
  const [pumpCalTarget, setPumpCalTarget] = useState<{ dev: I2CDeviceItem; ch: MotorChannelItem } | null>(null);
  const [pc1, setPc1] = useState(false);
  const [pc2, setPc2] = useState(false);
  const [pc3, setPc3] = useState(false);
  const [pcSeconds, setPcSeconds] = useState("10");
  const [pcSpeed, setPcSpeed] = useState("80");
  const [pcSuctionHoseCm, setPcSuctionHoseCm] = useState("60");
  const [pcDischargeHoseCm, setPcDischargeHoseCm] = useState("20");
  const [pcToken, setPcToken] = useState<string | null>(null);
  const [pcBusy, setPcBusy] = useState(false);
  const [pcMeasuredMl, setPcMeasuredMl] = useState("10.0");

  const enrolled = data.i2cDevices.filter((d) => d.status === "enrolled");
  const candidates = data.i2cDevices.filter((d) => d.status === "candidate");

  const categoryOrder = ["Su Probları", "Dozaj Pompaları & Motor Kartları", "Ortam Sensörleri", "Diğer Modüller"];
  const brandOrder = ["Atlas Scientific · I²C", "WaveShare · I²C", "Sensirion · I²C", "Diğer · I²C"];

  const byCategory = new Map<string, Map<string, I2CDeviceItem[]>>();
  for (const dev of enrolled) {
    const { category, brand } = classifyI2C(dev);
    if (!byCategory.has(category)) byCategory.set(category, new Map());
    const brandMap = byCategory.get(category)!;
    brandMap.set(brand, [...(brandMap.get(brand) || []), dev]);
  }

  const runCalOp = async (operation: string, value?: number) => {
    if (!calDev) return;
    setCalBusy(true);
    try {
      await onCalibrateI2C(calDev.address, operation, value);
    } finally {
      setCalBusy(false);
    }
  };

  const liveModalDev = calDev ? enrolled.find((d) => d.address === calDev.address) || calDev : null;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="subtabs" role="group" aria-label="Yerel cihaz bölümleri">
        <button className={`subtab ${sectionTab === "devices" ? "active" : ""}`} onClick={() => setSectionTab("devices")} aria-pressed={sectionTab === "devices"}>
          Ekli Cihazlar ({enrolled.length})
        </button>
        <button className={`subtab ${sectionTab === "discovery" ? "active" : ""}`} onClick={() => setSectionTab("discovery")} aria-pressed={sectionTab === "discovery"}>
          Keşfet ve Ekle{candidates.length > 0 ? ` (${candidates.length})` : ""}
        </button>
      </div>

      {sectionTab === "discovery" && <>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>
              <Cpu size={16} />
              I²C Veri Yolu Keşfi
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
              Yeni bağlanan yerel sensörleri ve motor kartlarını tarayıp sisteme ekleyin.
            </p>
          </div>
          <button
            className="btn btn-sm btn-primary"
            disabled={scanning}
            onClick={async () => {
              setScanning(true);
              try {
                await onDiscoverI2C();
              } finally {
                setScanning(false);
              }
            }}
          >
            <RefreshCw size={12} className={scanning ? "spin" : ""} />
            {scanning ? "Taranıyor..." : "I²C Veri Yolunu Tara"}
          </button>
        </div>
      </div>

      {candidates.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h3>Yeni Keşfedilen Adaylar · Henüz Eklenmedi ({candidates.length})</h3>
          </div>
          {candidates.map((cand) => {
            const selectedDriver = driverDrafts[cand.id] ?? (cand.driver || "atlas_ph");
            return (
              <div key={cand.id} className="list-row">
                <div>
                  <strong style={{ fontSize: 13 }}>{cand.model}</strong>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    Adres: {cand.hexAddress} {cand.driver ? `· Önerilen: ${cand.driver}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select
                    className="input"
                    style={{ width: 195, padding: "5px 8px", fontSize: 12 }}
                    value={selectedDriver}
                    onChange={(e) => setDriverDrafts({ ...driverDrafts, [cand.id]: e.target.value })}
                  >
                    <option value="atlas_ph">Atlas EZO pH</option>
                    <option value="atlas_ec">Atlas EZO EC</option>
                    <option value="atlas_do">Atlas EZO DO</option>
                    <option value="atlas_rtd">Atlas EZO RTD (Sıcaklık)</option>
                    <option value="atlas_pmp">Atlas EZO-PMP (Pompa)</option>
                    <option value="waveshare_motor_hat">WaveShare Motor HAT</option>
                    <option value="scd41">Sensirion SCD41 (CO₂)</option>
                    <option value="sht31">Sensirion SHT31 / SHT40</option>
                  </select>
                  <button className="btn btn-sm btn-primary" onClick={() => onEnrollI2C(cand.id, selectedDriver)}>
                    <Plus size={12} /> Sisteme Ekle
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="card"><p style={{ margin: 0, color: "var(--text-muted)" }}>Yeni I²C cihazı bulunamadı. Tarama yaptığınızda bulunan cihazlar burada listelenir.</p></div>}
      </>}

      {sectionTab === "devices" && (enrolled.length === 0 ? (
        <div className="card">
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: "0 0 12px" }}>Henüz sisteme eklenmiş yerel cihaz yok.</p>
          <button className="btn btn-sm btn-primary" onClick={() => setSectionTab("discovery")}>Cihazları Keşfet</button>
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
                <div key={brand} style={{ display: "grid", gap: 8 }}>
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
                  {brandMap.get(brand)!.map((dev) => {
                    const calBadge = formatCalLabel(dev);
                    const isAtlasSensor = ["atlas_ph", "atlas_ec", "atlas_do", "atlas_rtd", "atlas_orp"].includes(dev.driver);
                    const motorChannels = dev.motorChannels || [];
                    const calMotorCount = motorChannels.filter((m) => m.calibrated).length;

                    return (
                      <div
                        key={dev.id}
                        style={{
                          display: "grid",
                          gap: 10,
                          padding: "12px 14px",
                          borderRadius: 10,
                          background: "rgba(255,255,255,0.025)",
                          border: `1px solid ${calBadge?.tone === "warn" ? "rgba(245,158,11,0.45)" : "rgba(255,255,255,0.06)"}`,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 220 }}>
                            <span
                              title={dev.online ? "Çevrimiçi" : "Çevrimdışı"}
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                flexShrink: 0,
                                background: dev.online ? "#34d399" : "#fbbf24",
                                boxShadow: dev.online ? "0 0 8px rgba(52,211,153,0.6)" : "none",
                              }}
                            />
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <span style={{ fontSize: 13.5, fontWeight: 600 }}>{dev.model}</span>
                                {dev.liveValue !== undefined && dev.liveValue !== null && (
                                  <span className="pill info" style={{ fontSize: 11.5, fontWeight: 600 }}>
                                    {dev.driver === "atlas_ec" && dev.liveUnit === "µS/cm"
                                      ? `${dev.liveValue} µS/cm (${(Number(dev.liveValue) / 1000).toFixed(2)} mS)`
                                      : `${dev.liveValue} ${dev.liveUnit || ""}`}
                                  </span>
                                )}
                                {calBadge && (
                                  <span className={`pill ${calBadge.tone}`} style={{ fontSize: 11 }}>
                                    {calBadge.tone === "warn" ? (
                                      <AlertTriangle size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                                    ) : calBadge.tone === "ok" ? (
                                      <CheckCircle2 size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                                    ) : null}
                                    {calBadge.text}
                                  </span>
                                )}
                                {motorChannels.length > 0 && (
                                  <span
                                    className={`pill ${calMotorCount === motorChannels.length ? "ok" : "warn"}`}
                                    style={{ fontSize: 11 }}
                                  >
                                    {calMotorCount}/{motorChannels.length} Kanal Kalibreli
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                                {dev.hexAddress} · {dev.driver || "—"}
                                {dev.compensationTempC !== undefined && ` · Kompanzasyon: ${dev.compensationTempC}°C`}
                                {dev.probeK && ` · ${dev.probeK.replace("?", "")}`}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span className={`pill ${dev.online ? "ok" : "warn"}`} style={{ fontSize: 11.5 }}>
                              {dev.online ? "Çevrimiçi" : "Çevrimdışı"}
                            </span>
                            {isAtlasSensor && (
                              <button
                                className={`btn btn-sm ${calBadge?.tone === "warn" ? "btn-primary" : ""}`}
                                onClick={() => {
                                  setCalDev(dev);
                                  setConfirmedReady(false);
                                  if (dev.driver === "atlas_rtd" && dev.liveValue) {
                                    setRtdRefVal(String(Number(dev.liveValue).toFixed(1)));
                                  }
                                }}
                              >
                                <Sliders size={12} /> Prob Kalibrasyonu
                              </button>
                            )}
                            <button
                              className="btn btn-sm"
                              style={{ color: "var(--accent-red)" }}
                              title="Cihazı Kaldır"
                              onClick={() => onRemoveI2C(dev.address)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        {/* WaveShare Motor HAT Physical Channels (Motor A & Motor B) */}
                        {motorChannels.length > 0 && (
                          <div
                            style={{
                              display: "grid",
                              gap: 6,
                              paddingTop: 8,
                              borderTop: "1px solid var(--border-subtle)",
                            }}
                          >
                            {motorChannels.map((ch) => (
                              <div
                                key={ch.id}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  flexWrap: "wrap",
                                  gap: 8,
                                  padding: "7px 10px",
                                  borderRadius: 8,
                                  background: "rgba(0,0,0,0.18)",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <strong style={{ fontSize: 12.5 }}>{ch.name}</strong>
                                  {ch.calibrated && ch.flowMlS ? (
                                    <span className="pill ok" style={{ fontSize: 10.5 }}>
                                      <CheckCircle2 size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                                      {ch.flowMlS.toFixed(2)} mL/sn (%{ch.speed} hız)
                                    </span>
                                  ) : (
                                    <span className="pill warn" style={{ fontSize: 10.5 }}>
                                      Kalibrasyon Gerekli
                                    </span>
                                  )}
                                  {ch.fluidName && (
                                    <span className="pill info" style={{ fontSize: 10.5 }}>
                                      Atanan: {ch.fluidName}
                                    </span>
                                  )}
                                </div>

                                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                                  <button
                                    className="btn btn-sm"
                                    disabled={!dev.online || data.estopActive}
                                    onClick={() => void onTestMotorChannel(dev.address, ch.id, `${dev.model} · ${ch.name}`)}
                                    title="Hortumu doldurmak veya dönüş yönünü doğrulamak için 2 sn çalıştır"
                                  >
                                    <Play size={11} /> Hortum Test (2 sn)
                                  </button>
                                  <button
                                    className={`btn btn-sm ${!ch.calibrated ? "btn-primary" : ""}`}
                                    disabled={!dev.online || data.estopActive}
                                    onClick={() => {
                                      setPumpCalTarget({ dev, ch });
                                      setPc1(false);
                                      setPc2(false);
                                      setPc3(false);
                                      setPcToken(null);
                                      setPcSeconds(ch.seconds ? String(ch.seconds) : "10");
                                      setPcSpeed(String(ch.speed || 80));
                                      setPcSuctionHoseCm(String(ch.suctionHoseCm ?? 60));
                                      setPcDischargeHoseCm(String(ch.dischargeHoseCm ?? 20));
                                      setPcMeasuredMl(ch.volumeMl ? String(ch.volumeMl) : "10.0");
                                    }}
                                  >
                                    <Sliders size={12} /> Akış Kalibrasyonu (mL/sn)
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          );
        })
      ))}

      {/* Motor HAT Physical Flow Calibration Modal */}
      <ActionModal
        open={pumpCalTarget !== null}
        title={
          pumpCalTarget
            ? `Motor Akış Kalibrasyonu · ${pumpCalTarget.dev.model} · ${pumpCalTarget.ch.name}`
            : "Motor Akış Kalibrasyonu"
        }
        subtitle="Ölçülen hacim ve süreyle debiyi hesaplayın. Varsayılan hortumlar: çekiş 60 cm, çıkış 20 cm. Hortum değişirse değerleri güncelleyip yeniden kalibre edin."
        onClose={() => setPumpCalTarget(null)}
      >
        <div style={{ display: "grid", gap: 10, fontSize: 13 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={pc1} onChange={(e) => setPc1(e.target.checked)} />
            Hortumda yalnızca temiz su var (besin veya pH şişesi bağlı değil)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={pc2} onChange={(e) => setPc2(e.target.checked)} />
            Hortum havasız ve sıvı ile tamamen dolu (primed)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={pc3} onChange={(e) => setPc3(e.target.checked)} />
            Çıkış ucu tanka değil, ayrı bir dereceli ölçüm kabına yönlendirildi
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 4 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Çalıştırma Süresi (sn)
              <input
                className="input"
                type="number"
                min={2}
                max={30}
                value={pcSeconds}
                onChange={(e) => setPcSeconds(e.target.value)}
                disabled={Boolean(pcToken)}
              />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Motor PWM Hızı (%)
              <input
                className="input"
                type="number"
                min={20}
                max={100}
                value={pcSpeed}
                onChange={(e) => setPcSpeed(e.target.value)}
                disabled={Boolean(pcToken)}
              />
            </label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Çekiş hortumu
              <div style={{ position: "relative" }}>
                <input className="input" type="number" min={0} max={1000} step={0.1} value={pcSuctionHoseCm} onChange={(e) => setPcSuctionHoseCm(e.target.value)} disabled={Boolean(pcToken)} />
                <small style={{ position: "absolute", right: 10, top: 10, color: "var(--text-muted)" }}>cm</small>
              </div>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Çıkış hortumu
              <div style={{ position: "relative" }}>
                <input className="input" type="number" min={0} max={1000} step={0.1} value={pcDischargeHoseCm} onChange={(e) => setPcDischargeHoseCm(e.target.value)} disabled={Boolean(pcToken)} />
                <small style={{ position: "absolute", right: 10, top: 10, color: "var(--text-muted)" }}>cm</small>
              </div>
            </label>
          </div>
          {pcToken && (
            <label style={{ display: "grid", gap: 5, fontSize: 12, marginTop: 4 }}>
              Ölçüm Kabında Biriken Gerçek Hacim (mL)
              <input className="input" value={pcMeasuredMl} onChange={(e) => setPcMeasuredMl(e.target.value)} />
            </label>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setPumpCalTarget(null)}>
            İptal
          </button>
          {!pcToken ? (
            <button
              className="btn btn-primary"
              disabled={!(pc1 && pc2 && pc3) || pcBusy}
              onClick={async () => {
                if (!pumpCalTarget) return;
                setPcBusy(true);
                try {
                  const tok = await onStartPumpCalibration(
                    pumpCalTarget.dev.address,
                    pumpCalTarget.ch.id,
                    Number(pcSeconds) || 10,
                    Number(pcSpeed) || 80,
                    `${pumpCalTarget.dev.model} · ${pumpCalTarget.ch.name}`,
                    Number(pcSuctionHoseCm),
                    Number(pcDischargeHoseCm)
                  );
                  if (tok) setPcToken(tok);
                } finally {
                  setPcBusy(false);
                }
              }}
            >
              {pcBusy ? "Pompa Çalışıyor..." : "1. Pompayı Çalıştır (Ölçüm)"}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={pcBusy}
              onClick={async () => {
                setPcBusy(true);
                try {
                  await onCompletePumpCalibration(pcToken, Number(pcMeasuredMl) || 10);
                  setPumpCalTarget(null);
                } finally {
                  setPcBusy(false);
                }
              }}
            >
              2. Akış Kalibrasyonunu Kaydet
            </button>
          )}
        </div>
      </ActionModal>

      {/* Atlas Scientific EZO Probe Calibration Wizard Modal */}
      <ActionModal
        open={liveModalDev !== null}
        title={liveModalDev ? `Atlas EZO Kalibrasyon Sihirbazı · ${liveModalDev.model} (${liveModalDev.hexAddress})` : "Kalibrasyon"}
        subtitle={
          liveModalDev
            ? `Canlı Okuma: ${liveModalDev.liveValue ?? "—"} ${liveModalDev.liveUnit || ""} · Durum: ${liveModalDev.calibrationStatus || "—"}`
            : ""
        }
        onClose={() => setCalDev(null)}
      >
        {liveModalDev && (
          <div style={{ display: "grid", gap: 12, fontSize: 13 }}>
            <label
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(52, 211, 153, 0.08)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <input
                type="checkbox"
                checked={confirmedReady}
                onChange={(e) => setConfirmedReady(e.target.checked)}
              />
              <span>
                Probu RO/saf su ile duruladım, ilgili kalibrasyon ortamına yerleştirdim ve okumanın sabitlenmesini (1–2 dk) bekledim.
              </span>
            </label>

            {liveModalDev.driver === "atlas_ph" && (
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  <strong>Önemli Atlas pH Sırası:</strong> Önce mutlaka <strong>1. Mid (pH 7.00)</strong> yapılmalıdır (önceki kalibrasyonu sıfırlar), ardından <strong>2. Low (pH 4.00)</strong> ve istenirse <strong>3. High (pH 10.00)</strong> uygulanır.
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    1. Orta Nokta (Mid Buffer — Zorunlu İlk Adım)
                    <input className="input" type="number" step="0.01" value={phMidVal} onChange={(e) => setPhMidVal(e.target.value)} />
                  </label>
                  <button
                    className="btn btn-primary"
                    disabled={!confirmedReady || calBusy}
                    onClick={() => void runCalOp("mid", Number(phMidVal) || 7.0)}
                  >
                    1. Mid Kalibre Et ({phMidVal})
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    2. Alt Nokta (Low Buffer — Hidroponik için Kritik)
                    <input className="input" type="number" step="0.01" value={phLowVal} onChange={(e) => setPhLowVal(e.target.value)} />
                  </label>
                  <button
                    className="btn btn-primary"
                    disabled={!confirmedReady || calBusy}
                    onClick={() => void runCalOp("low", Number(phLowVal) || 4.0)}
                  >
                    2. Low Kalibre Et ({phLowVal})
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    3. Üst Nokta (High Buffer — Opsiyonel)
                    <input className="input" type="number" step="0.01" value={phHighVal} onChange={(e) => setPhHighVal(e.target.value)} />
                  </label>
                  <button
                    className="btn"
                    disabled={!confirmedReady || calBusy}
                    onClick={() => void runCalOp("high", Number(phHighVal) || 10.0)}
                  >
                    3. High Kalibre Et ({phHighVal})
                  </button>
                </div>
              </div>
            )}

            {liveModalDev.driver === "atlas_do" && (
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-muted)" }}>
                  <span>
                    <strong>Sıvısız Atmosferik Kalibrasyon:</strong> DO probunu tanktan çıkarın, ucundaki su damlasını kağıt havluyla hafifçe alın (membrana bastırmayın) ve <strong>açık havada 45–60 saniye</strong> bekledikten sonra aşağıdaki butona basın.
                  </span>
                </div>
                <button
                  className="btn btn-primary"
                  disabled={!confirmedReady || calBusy}
                  onClick={() => void runCalOp("atmospheric")}
                >
                  1. Atmosferik Hava Kalibrasyonu Yap (Önerilen)
                </button>
                <button
                  className="btn"
                  disabled={!confirmedReady || calBusy}
                  onClick={() => void runCalOp("zero")}
                >
                  2. Sıfır Oksijen (0 mg/L Çözeltisi — Opsiyonel)
                </button>
              </div>
            )}

            {liveModalDev.driver === "atlas_ec" && (
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  <strong>Atlas EC Sırası:</strong> Önce prob tamamen kuruyken <strong>1. Dry (Kuru Hava)</strong> yapılır; ardından ya tek nokta (<strong>1413 µS/cm</strong>) ya da 2 nokta (<strong>Low 1413 → High 12880 µS/cm</strong>) uygulanır.
                </div>
                <button
                  className="btn"
                  disabled={!confirmedReady || calBusy}
                  onClick={() => void runCalOp("dry")}
                >
                  1. Kuru Hava Sıfırlaması (Cal,dry — İlk Adım)
                </button>

                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    Tek Nokta Kalibrasyon (µS/cm)
                    <input className="input" type="number" value={ecOneVal} onChange={(e) => setEcOneVal(e.target.value)} />
                  </label>
                  <button
                    className="btn btn-primary"
                    disabled={!confirmedReady || calBusy}
                    onClick={() => void runCalOp("one", Number(ecOneVal) || 1413)}
                  >
                    Tek Nokta ({ecOneVal} µS)
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    2 Nokta · Low (µS/cm)
                    <input className="input" type="number" value={ecLowVal} onChange={(e) => setEcLowVal(e.target.value)} />
                  </label>
                  <button
                    className="btn"
                    disabled={!confirmedReady || calBusy}
                    onClick={() => void runCalOp("low", Number(ecLowVal) || 1413)}
                  >
                    Low ({ecLowVal} µS)
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    2 Nokta · High (µS/cm)
                    <input className="input" type="number" value={ecHighVal} onChange={(e) => setEcHighVal(e.target.value)} />
                  </label>
                  <button
                    className="btn"
                    disabled={!confirmedReady || calBusy}
                    onClick={() => void runCalOp("high", Number(ecHighVal) || 12880)}
                  >
                    High ({ecHighVal} µS)
                  </button>
                </div>
              </div>
            )}

            {liveModalDev.driver === "atlas_rtd" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  Referans Termometre Sıcaklığı (°C)
                  <input className="input" type="number" step="0.1" value={rtdRefVal} onChange={(e) => setRtdRefVal(e.target.value)} />
                </label>
                <button
                  className="btn btn-primary"
                  disabled={!confirmedReady || calBusy}
                  onClick={() => void runCalOp("reference", Number(rtdRefVal) || 20.0)}
                >
                  Referans Kalibre Et ({rtdRefVal}°C)
                </button>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
              <button
                className="btn btn-sm"
                style={{ color: "var(--accent-red)" }}
                disabled={!confirmedReady || calBusy}
                onClick={() => void runCalOp("clear")}
              >
                Kalibrasyon Hafızasını Sil (Cal,clear)
              </button>
              <button className="btn" onClick={() => setCalDev(null)}>
                Kapat
              </button>
            </div>
          </div>
        )}
      </ActionModal>
    </div>
  );
}
