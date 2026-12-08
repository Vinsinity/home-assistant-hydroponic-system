import { useState } from "react";
import {
  AlertOctagon,
  Droplets,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
} from "lucide-react";
import type { GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onToggleEngine: () => void;
  onSaveAutomationConfig: (payload: Record<string, any>) => void;
  onTriggerEstop: () => void;
  onToggleRule: (ruleId: string) => void;
}

export function AutomationView({
  data,
  onToggleEngine,
  onSaveAutomationConfig,
  onTriggerEstop,
  onToggleRule,
}: Props) {
  const [sectionTab, setSectionTab] = useState<"control" | "lighting" | "climate">("control");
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
  const [selectedLightIds, setSelectedLightIds] = useState<string[]>([]);

  const lightCapableSwitches = data.switches.filter(
    (s) =>
      String(s.channelId || "").startsWith("light:") ||
      s.role === "light_dimmer" ||
      s.role === "light_power" ||
      s.name.toLowerCase().includes("ışık") ||
      s.name.toLowerCase().includes("isik") ||
      s.name.toLowerCase().includes("led")
  );
  const allCandidateLights = lightCapableSwitches.length > 0 ? lightCapableSwitches : data.switches;

  const openLightScheduleModal = () => {
    setOnTime(ls?.onTime || "06:00");
    setPhotoHours(String(ls?.photoperiodHours ?? 18));
    setUseProfPhoto(ls?.useProfilePhotoperiod ?? true);
    const savedIds = ls?.lightDeviceIds || [];
    if (savedIds.length > 0) {
      setSelectedLightIds(savedIds);
    } else {
      setSelectedLightIds(lightCapableSwitches.map((s) => s.id));
    }
    setLsOpen(true);
  };

  const lightingOn = Boolean(data.automationConfig?.lightingEnabled);
  const climateOn = Boolean(data.automationConfig?.climateEnabled);
  const dosingOn = Boolean(data.automationConfig?.dosingEnabled);
  const faultLocked = Boolean(data.automationConfig?.faultLocked);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="subtabs" role="group" aria-label="Otomasyon bölümleri">
        <button className={`subtab ${sectionTab === "control" ? "active" : ""}`} onClick={() => setSectionTab("control")} aria-pressed={sectionTab === "control"}>
          Sistem Kontrolü
        </button>
        <button className={`subtab ${sectionTab === "lighting" ? "active" : ""}`} onClick={() => setSectionTab("lighting")} aria-pressed={sectionTab === "lighting"}>
          Işık Takvimi
        </button>
        <button className={`subtab ${sectionTab === "climate" ? "active" : ""}`} onClick={() => setSectionTab("climate")} aria-pressed={sectionTab === "climate"}>
          İklim Kuralları ({data.rules.length})
        </button>
      </div>

      {/* Ana Otonom Şalter + E-STOP + Alt Sistem Anahtarları */}
      <div className="card" style={{ display: "grid", gap: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16.5, display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={18} style={{ color: "var(--accent-green)" }} />
              Otonom Motor &amp; Alt Sistem Şalterleri
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
              Ana motoru tek tuşla başlatabilir veya Işık, İklim ve RDWC Dozaj katmanlarını birbirinden bağımsız yönetebilirsiniz.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {data.estopActive && (
              <button
                className="btn btn-sm"
                onClick={() => onSaveAutomationConfig({ clear_estop: true })}
                title="Acil durdurma kilidini kaldır"
              >
                <RotateCcw size={13} /> E-STOP Kilidini Kaldır
              </button>
            )}
            <button
              className={`btn ${data.engineEnabled ? "btn-primary" : ""}`}
              onClick={onToggleEngine}
              disabled={!data.coverage.has_minimum_external || data.estopActive}
              title={
                data.estopActive
                  ? "Önce E-STOP kilidini kaldırın"
                  : !data.coverage.has_minimum_external
                    ? "Önce en az 1 harici ortam sensörü bağlayın"
                    : ""
              }
            >
              {data.engineEnabled ? "Otonom Motor: Aktif" : "Otonom Motoru Başlat"}
            </button>
            <button className="btn btn-estop" onClick={onTriggerEstop}>
              <AlertOctagon size={14} /> E-STOP
            </button>
          </div>
        </div>

        {/* 3 Bağımsız Modül Şalteri */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 10,
            paddingTop: 12,
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: lightingOn ? "1px solid rgba(52, 211, 153, 0.45)" : "1px solid var(--border-subtle)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13 }}>
                <Sun size={14} style={{ color: "var(--accent-green)" }} />
                <span>Işık &amp; Dimmer Otomasyonu</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                {ls?.lightDeviceIds && ls.lightDeviceIds.length > 0
                  ? `${ls.lightDeviceIds.length} seçili ışık kanalı`
                  : `${lightCapableSwitches.length} otomatik algılanan ışık`}
              </div>
            </div>
            <button
              className={`btn btn-sm ${lightingOn ? "btn-primary" : ""}`}
              disabled={data.estopActive}
              onClick={() =>
                onSaveAutomationConfig({
                  lighting_enabled: !lightingOn,
                  ...(!lightingOn ? { engine_enabled: true } : {}),
                })
              }
            >
              {lightingOn ? "Açık" : "Kapalı"}
            </button>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: climateOn ? "1px solid rgba(52, 211, 153, 0.45)" : "1px solid var(--border-subtle)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13 }}>
                <Thermometer size={14} style={{ color: "var(--accent-amber)" }} />
                <span>İklim &amp; Setpoint Senkronu</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                Gündüz/gece klima (°C), Dreo (%RH) &amp; {data.rules.length} kural
              </div>
            </div>
            <button
              className={`btn btn-sm ${climateOn ? "btn-primary" : ""}`}
              disabled={data.estopActive || !data.coverage.has_minimum_external}
              onClick={() =>
                onSaveAutomationConfig({
                  climate_enabled: !climateOn,
                  ...(!climateOn ? { engine_enabled: true } : {}),
                })
              }
            >
              {climateOn ? "Açık" : "Kapalı"}
            </button>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: dosingOn ? "1px solid rgba(52, 211, 153, 0.45)" : "1px solid var(--border-subtle)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13 }}>
                <Droplets size={14} style={{ color: "var(--accent-cyan)" }} />
                <span>RDWC pH / EC Dozaj</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                {faultLocked
                  ? "Güvenlik kilidinde (Dozaj sekmesinden inceleyin)"
                  : `${data.pumps.filter((p) => p.calibrated && p.fluidId && p.fluidId !== "unassigned").length}/${data.pumps.length} kanal dozaja hazır`}
              </div>
            </div>
            <button
              className={`btn btn-sm ${dosingOn ? "btn-primary" : ""}`}
              disabled={data.estopActive || faultLocked}
              onClick={() =>
                onSaveAutomationConfig({
                  dosing_enabled: !dosingOn,
                  ...(!dosingOn ? { engine_enabled: true } : {}),
                })
              }
            >
              {dosingOn ? "Açık" : "Kapalı"}
            </button>
          </div>
        </div>
      </div>

      {sectionTab === "lighting" && (
        <div className="card">
          <div className="card-head" style={{ marginBottom: 8 }}>
            <h3><Sun size={16} /> Işık Takvimi</h3>
            <span className={`pill ${lightingOn ? "ok" : ""}`}>{data.photoperiodText}</span>
          </div>
          <p style={{ margin: "0 0 14px", color: "var(--text-secondary)", fontSize: 12.5 }}>
            Fotoperiyot ve otomatik dimmer için kullanılacak cihazları burada eşleştirin.
          </p>
          <button className="btn btn-primary" onClick={openLightScheduleModal}>
            <Sun size={13} /> Işık ve Dimmer Takvimini Düzenle
          </button>
        </div>
      )}

      {/* İklim Histerezis Kuralları */}
      {sectionTab === "climate" && (
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
          <h3>
            <Thermometer size={16} />
            İklim Histerezis Kuralları
          </h3>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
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
                    s.adapter.toLowerCase() === "dreo" ||
                    s.role === "humidifier" ||
                    s.name.toLowerCase().includes("nem") ||
                    s.name.toLowerCase().includes("dreo")
                );
                const acSwitch = data.switches.find(
                  (s) =>
                    s.adapter.toLowerCase() === "acfreedom" ||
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
                    target_channel_id: humSwitch.channelId || "power",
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
                    target_channel_id: acSwitch.channelId || "power",
                    min_dwell_seconds: 120,
                    fail_safe: "off",
                    respect_photoperiod: "always",
                  });
                }
                if (generated.length > 0) {
                  onSaveAutomationConfig({ climate_rules: [...existing, ...generated] });
                }
              }}
              title="Aktif profil hedeflerine göre Dreo nemlendirici ve Baymak klima kurallarını otomatik oluştur"
            >
              <Sparkles size={12} /> Profilden İklim Kuralları Oluştur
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
        {!data.hasActiveCycle && data.rules.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Aktif yetiştirme döngüsü başlatıldığında ışık fotoperiyodu, dimmer % rampası ve gündüz/gece klima-nem hedefleri profilden otomatik okunur. İsterseniz manuel histerezis kuralı da ekleyebilirsiniz.
          </p>
        ) : data.rules.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Henüz anahtar bazlı iklim histerezis kuralı yok. Yukarıdan <strong>Profilden İklim Kuralları Oluştur</strong> veya <strong>Kural Ekle</strong> ile anında oluşturabilirsiniz.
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
      )}

      <ActionModal
        open={ruleOpen}
        title="Yeni İklim / VPD / Su Histerezis Kuralı"
        subtitle="Harici sensör eşiğine göre klima, nemlendirici, egzoz fanı veya su soğutucu (chiller) otomatik açılıp kapatılır."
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
                {sw.name} ({sw.adapter})
              </option>
            ))}
          </select>
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setRuleOpen(false)}>
            İptal
          </button>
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
        title="Işık Takvimi & Dimmer Cihaz Eşleştirmesi"
        subtitle="Günlük ışık açılış saatini ve otonom sürülecek Shelly / LED dimmer cihazlarını seçin."
        onClose={() => setLsOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Işık Açılış Saati (SS:DD)
          <input className="input" type="time" value={onTime} onChange={(e) => setOnTime(e.target.value)} />
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
          <input type="checkbox" checked={useProfPhoto} onChange={(e) => setUseProfPhoto(e.target.checked)} />
          Aktif yetiştirme profilinin fotoperiyot saatini kullan
        </label>
        {!useProfPhoto && (
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Sabit Işık Süresi (Saat)
            <input
              className="input"
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={photoHours}
              onChange={(e) => setPhotoHours(e.target.value)}
            />
          </label>
        )}

        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600 }}>
            Otonom Sürülecek Işık / Dimmer Cihazları ({selectedLightIds.length} seçili)
          </span>
          <div
            style={{
              display: "grid",
              gap: 6,
              maxHeight: 200,
              overflowY: "auto",
              padding: "8px 10px",
              borderRadius: 8,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {allCandidateLights.length === 0 ? (
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Henüz kayıtlı anahtar/dimmer cihazı yok.
              </span>
            ) : (
              allCandidateLights.map((sw) => {
                const checked = selectedLightIds.includes(sw.id);
                return (
                  <label
                    key={sw.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12.5,
                      cursor: "pointer",
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedLightIds((prev) =>
                            e.target.checked ? [...prev, sw.id] : prev.filter((id) => id !== sw.id)
                          );
                        }}
                      />
                      <strong>{sw.name}</strong>
                    </span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {sw.adapter}
                      {typeof sw.level === "number" ? ` · %${sw.level}` : ""}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setLsOpen(false)}>
            İptal
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onSaveAutomationConfig({
                light_schedule: {
                  on_time: onTime,
                  use_profile_photoperiod: useProfPhoto,
                  photoperiod_hours: Number(photoHours) || 18,
                  manual_override_minutes: ls?.manualOverrideMinutes ?? 15,
                  light_device_ids: selectedLightIds,
                },
              });
              setLsOpen(false);
            }}
          >
            Takvimi &amp; Cihazları Kaydet
          </button>
        </div>
      </ActionModal>
    </div>
  );
}
