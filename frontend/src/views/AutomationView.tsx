import { useState } from "react";
import { AlertOctagon, FlaskConical, Play, Plus, ShieldCheck, Sliders, Sparkles, Sun, Trash2 } from "lucide-react";
import type { DosingPump, GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onToggleEngine: () => void;
  onSaveAutomationConfig: (payload: Record<string, any>) => void;
  onTriggerEstop: () => void;
  onToggleRule: (ruleId: string) => void;
  onDosePump: (pump: DosingPump, ml: number) => Promise<void> | void;
  onAssignPumpFluid: (pump: DosingPump, fluidId: string) => Promise<void> | void;
  onStartCalibration: (pump: DosingPump, seconds: number, speed: number) => Promise<string | null>;
  onCompleteCalibration: (runToken: string, measuredMl: number) => Promise<void> | void;
}

export function AutomationView({
  data,
  onToggleEngine,
  onSaveAutomationConfig,
  onTriggerEstop,
  onToggleRule,
  onDosePump,
  onAssignPumpFluid,
  onStartCalibration,
  onCompleteCalibration,
}: Props) {
  const [calPump, setCalPump] = useState<DosingPump | null>(null);
  const [c1, setC1] = useState(false);
  const [c2, setC2] = useState(false);
  const [c3, setC3] = useState(false);
  const [calSeconds, setCalSeconds] = useState("10");
  const [calSpeed, setCalSpeed] = useState("80");
  const [calToken, setCalToken] = useState<string | null>(null);
  const [calBusy, setCalBusy] = useState(false);
  const [measuredMl, setMeasuredMl] = useState("10.0");

  const [ruleOpen, setRuleOpen] = useState(false);
  const [rName, setRName] = useState("Yüksek Nem Egzoz / Nem Alma");
  const [rMetric, setRMetric] = useState("humidity");
  const [rMode, setRMode] = useState<"above_on" | "below_on">("above_on");
  const [rOn, setROn] = useState("65");
  const [rOff, setROff] = useState("58");
  const [rTargetDev, setRTargetDev] = useState(data.switches[0]?.id || "");

  const [lsOpen, setLsOpen] = useState(false);
  const ls = data.automationConfig?.lightSchedule;
  const [onTime, setOnTime] = useState(ls?.onTime || "06:00");
  const [photoHours, setPhotoHours] = useState(String(ls?.photoperiodHours ?? 18));
  const [useProfPhoto, setUseProfPhoto] = useState(ls?.useProfilePhotoperiod ?? true);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div
        className="card"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 14,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={18} style={{ color: "var(--accent-green)" }} />
            Otonom Motor & Güvenlik Kilitleri
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
            Harici ortam sensörü doğrulaması olmadan iklim/VPD kuralları, 3 aşamalı kalibrasyon ve günlük limit
            olmadan dozaj pompaları çalışmaz.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            className={`btn ${data.engineEnabled ? "btn-primary" : ""}`}
            onClick={onToggleEngine}
            disabled={!data.coverage.has_minimum_external}
            title={!data.coverage.has_minimum_external ? "Önce en az 1 harici ortam sensörü bağlayın" : ""}
          >
            {data.engineEnabled ? "Otonom Motor: Aktif" : "Otonom Motoru Başlat"}
          </button>
          <button className="btn btn-estop" onClick={onTriggerEstop}>
            <AlertOctagon size={14} /> E-STOP
          </button>
        </div>
      </div>

      <div className="grid-equal-2">
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
            <h3>
              <Sun size={16} />
              Işık &amp; İklim Histerezis Kuralları
            </h3>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <button
                className="btn btn-sm"
                onClick={() => {
                  setOnTime(ls?.onTime || "06:00");
                  setPhotoHours(String(ls?.photoperiodHours ?? 18));
                  setUseProfPhoto(ls?.useProfilePhotoperiod ?? true);
                  setLsOpen(true);
                }}
              >
                {data.photoperiodText}
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  const existing = Array.isArray(data.automationConfig?.rawRules)
                    ? [...data.automationConfig.rawRules]
                    : [];
                  const humMetric = data.metrics.find((m) => m.key === "humidity");
                  const tempMetric = data.metrics.find((m) => m.key === "air_temperature");
                  const targetHum = Number(humMetric?.target_ideal ?? 58);
                  const targetTemp = Number(tempMetric?.target_ideal ?? 25);

                  const humSwitch = data.switches.find(
                    (s) =>
                      s.role === "humidifier" ||
                      s.name.toLowerCase().includes("nem") ||
                      s.name.toLowerCase().includes("dreo")
                  );
                  const acSwitch = data.switches.find(
                    (s) =>
                      s.name.toLowerCase().includes("klima") ||
                      s.name.toLowerCase().includes("baymak") ||
                      s.name.toLowerCase().includes("ac")
                  );

                  const generated: any[] = [];
                  if (humSwitch && !existing.some((r: any) => r.target_device_id === humSwitch.id)) {
                    generated.push({
                      id: `rule_hum_${Date.now()}`,
                      name: `${humSwitch.name} · Profil Nem Kontrolü`,
                      enabled: true,
                      source_metric: "humidity",
                      mode: "below_on",
                      on_threshold: Math.max(20, Number((targetHum - 3).toFixed(1))),
                      off_threshold: Math.min(90, Number((targetHum + 2).toFixed(1))),
                      target_device_id: humSwitch.id,
                      target_channel_id: humSwitch.channelId || "switch",
                      min_dwell_seconds: 60,
                      fail_safe: "off",
                      respect_photoperiod: "always",
                    });
                  }
                  if (acSwitch && !existing.some((r: any) => r.target_device_id === acSwitch.id)) {
                    generated.push({
                      id: `rule_temp_${Date.now() + 1}`,
                      name: `${acSwitch.name} · Profil Sıcaklık Kontrolü`,
                      enabled: true,
                      source_metric: "air_temperature",
                      mode: "above_on",
                      on_threshold: Number((targetTemp + 1.5).toFixed(1)),
                      off_threshold: Number((targetTemp - 0.5).toFixed(1)),
                      target_device_id: acSwitch.id,
                      target_channel_id: acSwitch.channelId || "switch",
                      min_dwell_seconds: 120,
                      fail_safe: "off",
                      respect_photoperiod: "always",
                    });
                  }
                  if (generated.length > 0) {
                    onSaveAutomationConfig({ climate_rules: [...existing, ...generated] });
                  }
                }}
                title="Aktif profil hedeflerine göre nemlendirici ve klima kurallarını otomatik oluştur"
              >
                <Sparkles size={12} /> Profilden Oluştur
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setRTargetDev(data.switches[0]?.id || "");
                  setRuleOpen(true);
                }}
              >
                <Plus size={12} /> Kural Ekle
              </button>
            </div>
          </div>
          {!data.hasActiveCycle ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
              Aktif yetiştirme profili bekleniyor. <strong>Yetiştirme → + Döngü Başlat</strong> ile profil seçtiğinizde ışık, iklim ve dozaj hedefleri profilden otomatik gelir.
            </p>
          ) : data.rules.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
              Henüz iklim/VPD histerezis kuralı tanımlanmamış. "Kural Ekle" ile nemlendirici, klima veya fan kuralı ekleyebilirsiniz.
            </p>
          ) : (
            data.rules.map((r) => (
              <div key={r.id} className="list-row">
                <div>
                  <strong style={{ fontSize: 13.5 }}>{r.title}</strong>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{r.detail}</div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <span className={`pill ${r.enabled ? "ok" : ""}`}>{r.badge}</span>
                  <button
                    className={`btn btn-sm ${r.enabled ? "btn-primary" : ""}`}
                    onClick={() => onToggleRule(r.id)}
                  >
                    {r.enabled ? "Açık" : "Kapalı"}
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ color: "var(--accent-red)" }}
                    onClick={() => {
                      const next = (data.automationConfig?.rawRules || []).filter((item: any) => item.id !== r.id);
                      onSaveAutomationConfig({ climate_rules: next });
                    }}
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
              <FlaskConical size={16} />
              Atlas EZO-PMP / Motor HAT Dozaj Kanalları
            </h3>
            <span className="pill">15 dk karışım kilidi</span>
          </div>
          {data.pumps.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
              Kayıtlı dozaj pompası veya Motor HAT kanalı bulunamadı. Yerel I²C Cihazları sekmesinden pompa ekleyebilirsiniz.
            </p>
          ) : (
            data.pumps.map((p) => {
            const pct = Math.min(100, Math.round((p.dailyUsedMl / Math.max(1, p.dailyLimitMl)) * 100));
            return (
              <div key={p.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 13.5 }}>{p.nutrientName}</strong>
                      <span className={`pill ${p.online === false ? "warn" : "ok"}`} style={{ fontSize: 10 }}>
                        {p.online === false ? "Çevrimdışı" : "Aktif"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {p.name} · Günlük: {p.dailyUsedMl} / {p.dailyLimitMl} mL ·{" "}
                      {p.flowMlS ? `${p.flowMlS.toFixed(2)} mL/sn` : "Kalibrasyon Gerekli"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <select
                      className="input"
                      style={{ fontSize: 12, padding: "5px 8px", minWidth: 185, maxWidth: 230 }}
                      value={p.fluidId || "unassigned"}
                      onChange={(e) => void onAssignPumpFluid(p, e.target.value)}
                      title="Bu motor kanalına bağlı sıvıyı/besini seçin"
                    >
                      <option value="unassigned">Atanmamış</option>
                      <option value="ph_up">pH Up</option>
                      <option value="ph_down">pH Down</option>
                      {(data.inventoryFluids || []).map((fl) => (
                        <option key={fl.id} value={fl.id}>
                          {fl.name}{fl.phase ? ` (${fl.phase})` : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn btn-sm"
                      onClick={() => void onDosePump(p, 2)}
                      disabled={p.online === false || p.dailyUsedMl + 2 > p.dailyLimitMl || data.estopActive}
                      title={p.online === false ? "Cihaz çevrimdışı" : p.address !== undefined ? "2 sn güvenli pompa testi" : "Güvenli 2 mL test dozu uygula"}
                    >
                      <Play size={11} /> {p.address !== undefined ? "Test (2 sn)" : "+2 mL"}
                    </button>
                    <button
                      className="btn btn-sm"
                      disabled={p.online === false}
                      onClick={() => {
                        setCalPump(p);
                        setC1(false);
                        setC2(false);
                        setC3(false);
                        setCalToken(null);
                        setCalSeconds("10");
                        setCalSpeed("80");
                        setMeasuredMl("10.0");
                      }}
                    >
                      <Sliders size={12} /> Kalibre Et
                    </button>
                  </div>
                </div>
                <div className="band-bar" style={{ marginTop: 8 }}>
                  <div className="band-zone" style={{ left: 0, width: `${pct}%`, background: "var(--accent-cyan)" }} />
                </div>
              </div>
            );
          }))}
        </div>
      </div>

      {/* Pump Calibration Modal */}
      <ActionModal
        open={calPump !== null}
        title={calPump ? `Pompa Kalibrasyonu · ${calPump.nutrientName}` : "Kalibrasyon"}
        subtitle="Fiziksel dozaj güvenliği için 3 ön koşulun da işaretlenmesi zorunludur."
        onClose={() => setCalPump(null)}
      >
        <div style={{ display: "grid", gap: 10, fontSize: 13 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={c1} onChange={(e) => setC1(e.target.checked)} />
            Hortumda yalnızca temiz su var (besin şişesi bağlı değil)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={c2} onChange={(e) => setC2(e.target.checked)} />
            Hortum havasız ve sıvı ile tamamen dolu (primed)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={c3} onChange={(e) => setC3(e.target.checked)} />
            Çıkış ucu ayrı bir dereceli ölçüm kabına yönlendirildi
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 4 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Çalıştırma Süresi (sn)
              <input className="input" type="number" min={2} max={30} value={calSeconds} onChange={(e) => setCalSeconds(e.target.value)} disabled={Boolean(calToken)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Motor Hızı (%)
              <input className="input" type="number" min={20} max={100} value={calSpeed} onChange={(e) => setCalSpeed(e.target.value)} disabled={Boolean(calToken)} />
            </label>
          </div>
          {calToken && (
            <label style={{ display: "grid", gap: 5, fontSize: 12, marginTop: 4 }}>
              Ölçülen Gerçek Hacim (mL)
              <input className="input" value={measuredMl} onChange={(e) => setMeasuredMl(e.target.value)} />
            </label>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setCalPump(null)}>İptal</button>
          {!calToken ? (
            <button
              className="btn btn-primary"
              disabled={!(c1 && c2 && c3) || calBusy}
              onClick={async () => {
                if (!calPump) return;
                setCalBusy(true);
                try {
                  const tok = await onStartCalibration(calPump, Number(calSeconds) || 10, Number(calSpeed) || 80);
                  if (tok) setCalToken(tok);
                } finally {
                  setCalBusy(false);
                }
              }}
            >
              {calBusy ? "Pompa Çalışıyor..." : "1. Pompayı Çalıştır (Ölçüm)"}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={calBusy}
              onClick={async () => {
                setCalBusy(true);
                try {
                  await onCompleteCalibration(calToken, Number(measuredMl) || 10);
                  setCalPump(null);
                } finally {
                  setCalBusy(false);
                }
              }}
            >
              2. Kalibrasyonu Kaydet
            </button>
          )}
        </div>
      </ActionModal>

      <ActionModal
        open={ruleOpen}
        title="Yeni İklim / VPD Histerezis Kuralı"
        subtitle="Harici sensör eşiğine göre anahtar / aktüatör otomatik açılıp kapatılır."
        onClose={() => setRuleOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Kural Adı
          <input className="input" value={rName} onChange={(e) => setRName(e.target.value)} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Kaynak Metrik
            <select className="input" value={rMetric} onChange={(e) => setRMetric(e.target.value)}>
              <option value="humidity">Bağıl Nem (%)</option>
              <option value="air_temperature">Hava Sıcaklığı (°C)</option>
              <option value="vpd">VPD (kPa)</option>
              <option value="co2">CO₂ (ppm)</option>
              <option value="water_temperature">Su Sıcaklığı (°C)</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Tetikleme Modu
            <select className="input" value={rMode} onChange={(e) => setRMode(e.target.value as "above_on" | "below_on")}>
              <option value="above_on">Üstüne Çıkınca Aç</option>
              <option value="below_on">Altına İnince Aç</option>
            </select>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Açma Eşiği
            <input className="input" type="number" step="0.1" value={rOn} onChange={(e) => setROn(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Kapatma Eşiği (Histerezis)
            <input className="input" type="number" step="0.1" value={rOff} onChange={(e) => setROff(e.target.value)} />
          </label>
        </div>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Hedef Aktüatör / Anahtar
          <select className="input" value={rTargetDev} onChange={(e) => setRTargetDev(e.target.value)}>
            {data.switches.map((sw) => (
              <option key={sw.id} value={sw.id}>
                {sw.name} ({sw.role})
              </option>
            ))}
          </select>
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setRuleOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            disabled={!rTargetDev || !rName.trim()}
            onClick={() => {
              const targetSw = data.switches.find((s) => s.id === rTargetDev);
              const nextRules = [
                ...(data.automationConfig?.rawRules || []),
                {
                  name: rName.trim(),
                  enabled: true,
                  source_metric: rMetric,
                  mode: rMode,
                  on_threshold: Number(rOn),
                  off_threshold: Number(rOff),
                  target_device_id: rTargetDev,
                  target_channel_id: targetSw?.channelId || "power",
                  min_dwell_seconds: 60,
                  fail_safe: "off",
                  respect_photoperiod: "always",
                },
              ];
              onSaveAutomationConfig({ climate_rules: nextRules });
              setRuleOpen(false);
            }}
          >
            Kuralı Kaydet
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={lsOpen}
        title="Işık Takvimi Ayarları"
        subtitle="Günlük ışık açılış saatini ve fotoperiyot kaynağını ayarlayın."
        onClose={() => setLsOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Açılış Saati (SS:DD)
          <input className="input" type="time" value={onTime} onChange={(e) => setOnTime(e.target.value)} />
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
          <input type="checkbox" checked={useProfPhoto} onChange={(e) => setUseProfPhoto(e.target.checked)} />
          Aktif profilin fotoperiyot saatini kullan
        </label>
        {!useProfPhoto && (
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Işık Süresi (Saat)
            <input className="input" type="number" min={0} max={24} step={0.5} value={photoHours} onChange={(e) => setPhotoHours(e.target.value)} />
          </label>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setLsOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onSaveAutomationConfig({
                light_schedule: {
                  on_time: onTime,
                  use_profile_photoperiod: useProfPhoto,
                  photoperiod_hours: Number(photoHours) || 18,
                  manual_override_minutes: ls?.manualOverrideMinutes ?? 15,
                },
              });
              setLsOpen(false);
            }}
          >
            Takvimi Kaydet
          </button>
        </div>
      </ActionModal>
    </div>
  );
}
