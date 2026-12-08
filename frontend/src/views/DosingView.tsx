import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Droplets,
  FlaskConical,
  Package,
  Play,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Thermometer,
} from "lucide-react";
import type { DosingPump, GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onDosePump: (pump: DosingPump, ml: number) => Promise<void> | void;
  onAssignPumpFluid: (pump: DosingPump, fluidId: string) => Promise<void> | void;
  onSaveChannelConfig: (
    pump: DosingPump,
    payload: { daily_limit_ml?: number; bottle_capacity_ml?: number; bottle_remaining_ml?: number | null; refill?: boolean; bottle_number?: number | null }
  ) => Promise<void> | void;
  onStartCalibration?: (pump: DosingPump, seconds: number, speed: number) => Promise<string | null>;
  onCompleteCalibration?: (runToken: string, measuredMl: number) => Promise<void> | void;
  onSaveAutomationConfig: (payload: Record<string, any>) => Promise<void> | void;
  onEvaluateNow: () => Promise<void> | void;
  onLinkRtd: (enabled: boolean) => Promise<void> | void;
  onNavigateLocal?: () => void;
}

export function DosingView({
  data,
  onDosePump,
  onAssignPumpFluid,
  onSaveChannelConfig,
  onSaveAutomationConfig,
  onEvaluateNow,
  onLinkRtd,
  onNavigateLocal,
}: Props) {
  const autoCfg = data.automationConfig;
  const dc = autoCfg?.dosingConfig || {};
  const pol = autoCfg?.dosingPolicy || {};
  const rt = autoCfg?.dosingRuntime;
  const dualEc = autoCfg?.dualEc;
  const rtd = autoCfg?.rtdCompensation;
  const stageRecipe = autoCfg?.activeStageRecipe || [];
  const dosingEnabled = Boolean(autoCfg?.dosingEnabled && data.engineEnabled);

  // Channel Stock & Quota modal state
  const [stockPump, setStockPump] = useState<DosingPump | null>(null);
  const [stDailyLimit, setStDailyLimit] = useState("50");
  const [stBottleCap, setStBottleCap] = useState("1000");
  const [stBottleRem, setStBottleRem] = useState("1000");
  const motorChannelPumps = data.pumps.filter((pump) => pump.address !== undefined && Boolean(pump.channelId));
  const otherPumps = data.pumps.filter((pump) => !motorChannelPumps.some((channel) => channel.id === pump.id));
  const openStockEditor = (pump: DosingPump) => {
    setStockPump(pump);
    setStDailyLimit(String(pump.dailyLimitMl ?? 50));
    setStBottleCap(String(pump.bottleCapacityMl && pump.bottleCapacityMl > 0 ? pump.bottleCapacityMl : 1000));
    setStBottleRem(String(
      pump.bottleRemainingMl !== null && pump.bottleRemainingMl !== undefined
        ? pump.bottleRemainingMl
        : pump.bottleCapacityMl && pump.bottleCapacityMl > 0
          ? pump.bottleCapacityMl
          : 1000
    ));
  };

  // RDWC Dosing Policy modal state
  const [policyOpen, setPolicyOpen] = useState(false);
  const [targetSource, setTargetSource] = useState<"profile" | "custom">(
    dc.target_source === "custom" ? "custom" : "profile"
  );
  const [phMin, setPhMin] = useState(String(dc.ph_min ?? 5.6));
  const [phMax, setPhMax] = useState(String(dc.ph_max ?? 6.2));
  const [ecMin, setEcMin] = useState(String(dc.ec_min ?? 1.2));
  const [ecMax, setEcMax] = useState(String(dc.ec_max ?? 2.0));
  const [maxDailyNut, setMaxDailyNut] = useState(String(dc.max_daily_nutrient_ml ?? 150));
  const [maxDailyPh, setMaxDailyPh] = useState(String(dc.max_daily_ph_ml ?? 20));
  const [maxNutOnce, setMaxNutOnce] = useState(String(pol.max_nutrient_dose_ml ?? 10));
  const [maxPhOnce, setMaxPhOnce] = useState(String(pol.max_ph_dose_ml ?? 1.5));
  const [mixWaitMin, setMixWaitMin] = useState(String(pol.mixing_wait_minutes ?? 15));
  const [nutIntervalMin, setNutIntervalMin] = useState(String(pol.nutrient_interval_minutes ?? 180));
  const [phIntervalMin, setPhIntervalMin] = useState(String(pol.ph_interval_minutes ?? 30));
  const [phDeadband, setPhDeadband] = useState(String(pol.ph_deadband ?? 0.1));
  const [phLockHours, setPhLockHours] = useState(String(dc.ph_lock_hours ?? 12));
  const [maxEcDrift, setMaxEcDrift] = useState(String(dc.max_ec_probe_drift ?? 0.35));
  const [interPumpSec, setInterPumpSec] = useState(String(dc.inter_pump_delay_seconds ?? 3));
  const [autoStage, setAutoStage] = useState(Boolean(dc.auto_stage_progression ?? true));
  const [forceAutoStage, setForceAutoStage] = useState(Boolean(dc.force_auto_stage ?? false));
  const [roEnabled, setRoEnabled] = useState(Boolean(dc.ro_enabled ?? false));
  const [roDeviceKey, setRoDeviceKey] = useState(
    dc.ro_device_id ? `${dc.ro_device_id}|${dc.ro_channel_id || "switch:0"}` : ""
  );
  const [roDeadband, setRoDeadband] = useState(String(dc.ro_ec_deadband ?? 0.15));

  const openPolicyModal = () => {
    setTargetSource(dc.target_source === "custom" ? "custom" : "profile");
    setPhMin(String(dc.ph_min ?? 5.6));
    setPhMax(String(dc.ph_max ?? 6.2));
    setEcMin(String(dc.ec_min ?? 1.2));
    setEcMax(String(dc.ec_max ?? 2.0));
    setMaxDailyNut(String(dc.max_daily_nutrient_ml ?? 150));
    setMaxDailyPh(String(dc.max_daily_ph_ml ?? 20));
    setMaxNutOnce(String(pol.max_nutrient_dose_ml ?? 10));
    setMaxPhOnce(String(pol.max_ph_dose_ml ?? 1.5));
    setMixWaitMin(String(pol.mixing_wait_minutes ?? 15));
    setNutIntervalMin(String(pol.nutrient_interval_minutes ?? 180));
    setPhIntervalMin(String(pol.ph_interval_minutes ?? 30));
    setPhDeadband(String(pol.ph_deadband ?? 0.1));
    setPhLockHours(String(dc.ph_lock_hours ?? 12));
    setMaxEcDrift(String(dc.max_ec_probe_drift ?? 0.35));
    setInterPumpSec(String(dc.inter_pump_delay_seconds ?? 3));
    setAutoStage(Boolean(dc.auto_stage_progression ?? true));
    setForceAutoStage(Boolean(dc.force_auto_stage ?? false));
    setRoEnabled(Boolean(dc.ro_enabled ?? false));
    setRoDeviceKey(dc.ro_device_id ? `${dc.ro_device_id}|${dc.ro_channel_id || "switch:0"}` : "");
    setRoDeadband(String(dc.ro_ec_deadband ?? 0.15));
    setPolicyOpen(true);
  };

  const fluidNameById = (fid: string) => {
    const found = (data.inventoryFluids || []).find((f) => f.id === fid);
    return found ? found.name : fid;
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Safety / Fault Banners */}
      {data.estopActive && (
        <div
          className="card"
          style={{
            borderColor: "rgba(239, 68, 68, 0.5)",
            background: "rgba(239, 68, 68, 0.08)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ShieldAlert size={18} style={{ color: "var(--accent-red)", flexShrink: 0 }} />
            <div style={{ fontSize: 13 }}>
              <strong>E-STOP Aktif!</strong> Tüm dozaj pompaları, RO su valfi ve manuel test komutları kilitlendi.
            </div>
          </div>
          <button
            className="btn btn-sm"
            onClick={() => void onSaveAutomationConfig({ clear_estop: true })}
          >
            E-STOP Kilidini Kaldır
          </button>
        </div>
      )}

      {autoCfg?.faultLocked && (
        <div
          className="card"
          style={{
            borderColor: "rgba(239, 68, 68, 0.45)",
            background: "rgba(239, 68, 68, 0.07)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertTriangle size={18} style={{ color: "var(--accent-red)", flexShrink: 0 }} />
            <div style={{ fontSize: 13 }}>
              <strong>Dozaj Güvenlik Kilidi:</strong> {autoCfg.faultReason || "Pompa hatası algılandı."}
            </div>
          </div>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => void onSaveAutomationConfig({ clear_fault: true })}
          >
            Hatayı Onayla &amp; Kilidi Sıfırla
          </button>
        </div>
      )}

      {/* Autonomous RDWC Dosing Engine & Intelligence Card */}
      <div className="card" style={{ display: "grid", gap: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 16 }}>
              <ShieldCheck size={18} style={{ color: dosingEnabled ? "var(--accent-green)" : "var(--text-muted)" }} />
              RDWC Otonom Besin &amp; pH Motoru
              <span className={`pill ${dosingEnabled ? "ok" : ""}`}>
                {dosingEnabled ? "Otonom Aktif" : "Beklemede"}
              </span>
            </h3>
            <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 3 }}>
              {rt?.lastDecision
                ? `Son Karar: ${rt.lastDecision}`
                : "Çoklu besin reçetesi, çift EC doğrulaması, RTD kompanzasyonu, RO seyreltme ve pH salınım koruması."}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button className="btn btn-sm" onClick={openPolicyModal}>
              <Settings2 size={13} /> Politika &amp; RO Ayarları
            </button>
            <button
              className="btn btn-sm"
              onClick={() => void onEvaluateNow()}
              disabled={!dosingEnabled || data.estopActive}
              title="Beklemeden anlık otonom değerlendirme çalıştır"
            >
              <RefreshCw size={13} /> Şimdi Değerlendir
            </button>
            <button
              className={`btn ${dosingEnabled ? "btn-primary" : ""}`}
              disabled={data.estopActive || Boolean(autoCfg?.faultLocked)}
              onClick={() =>
                void onSaveAutomationConfig({
                  engine_enabled: true,
                  dosing_enabled: !dosingEnabled,
                })
              }
            >
              {dosingEnabled ? "Otonom Dozajı Durdur" : "Otonom Dozajı Başlat"}
            </button>
          </div>
        </div>

        {/* Live Telemetry & Guardrails Row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 10,
          }}
        >
          {/* Dual EC Sanity Card */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: `1px solid ${dualEc && !dualEc.ok ? "rgba(239,68,68,0.45)" : "var(--border-subtle)"}`,
              display: "grid",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 5 }}>
                <Activity size={13} /> Çift EC Prob Doğrulaması
              </span>
              <span className={`pill ${!dualEc || dualEc.probeCount === 0 ? "" : dualEc.ok ? "ok" : "warn"}`} style={{ fontSize: 10.5 }}>
                {!dualEc || dualEc.probeCount === 0
                  ? "Sensör Yok"
                  : dualEc.probeCount >= 2
                    ? dualEc.ok
                      ? `${dualEc.probeCount} Prob Uyumlu`
                      : "Sapma Kilidi!"
                    : "Tek Prob"}
              </span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {dualEc?.consensusMs !== null && dualEc?.consensusMs !== undefined
                ? `${dualEc.consensusMs.toFixed(2)} mS/cm`
                : "—"}{" "}
              {dualEc && dualEc.probeCount >= 2 && (
                <span style={{ fontSize: 11.5, fontWeight: 400, color: "var(--text-muted)" }}>
                  (Δ {dualEc.driftMs.toFixed(2)} mS/cm)
                </span>
              )}
            </div>
          </div>

          {/* EZO RTD Temperature Compensation Card */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 5 }}>
                <Thermometer size={13} /> RTD Sıcaklık Kompanzasyonu
              </span>
              {rtd?.available ? (
                <button
                  className={`btn btn-sm ${rtd.active ? "btn-primary" : ""}`}
                  style={{ padding: "2px 8px", fontSize: 11 }}
                  onClick={() => void onLinkRtd(!rtd.active)}
                >
                  {rtd.active ? "Aktif ✓" : "RTD Bağla"}
                </button>
              ) : (
                <span className="pill" style={{ fontSize: 10.5 }}>RTD Yok</span>
              )}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {rtd?.available
                ? `${rtd.linkedCount} / ${rtd.totalProbes} EZO probu (${rtd.rtdDeviceId}) ile kompanze`
                : "Su sıcaklığı kompanzasyonu için EZO RTD ekleyin"}
            </div>
          </div>

          {/* Daily Budget & Mixing Lock Card */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span style={{ color: "var(--text-secondary)" }}>Günlük Bütçe &amp; Faz</span>
              <span className={`pill ${rt?.phase === "mixing" ? "info" : "ok"}`} style={{ fontSize: 10.5 }}>
                {rt?.phase === "mixing" ? "Karışım Kilidinde" : "Hazır (Idle)"}
              </span>
            </div>
            <div style={{ fontSize: 12.5 }}>
              Besin: <strong>{(rt?.dailyNutrientMl ?? 0).toFixed(1)}</strong> / {dc.max_daily_nutrient_ml ?? 50} mL · pH:{" "}
              <strong>{(rt?.dailyPhMl ?? 0).toFixed(1)}</strong> / {dc.max_daily_ph_ml ?? 10} mL
            </div>
          </div>

          {/* pH Ping-Pong Lock & RO Dilution Status */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 5 }}>
                <Droplets size={13} /> pH Yön Kilidi &amp; RO Su
              </span>
              {rt?.lastPhDirection ? (
                <button
                  className="btn btn-sm"
                  style={{ padding: "2px 7px", fontSize: 10.5 }}
                  onClick={() => void onSaveAutomationConfig({ reset_ph_lock: true })}
                  title="Ters yön pH kilidini sıfırla"
                >
                  Sıfırla ({rt.lastPhDirection === "ph_down" ? "pH−" : "pH+"})
                </button>
              ) : (
                <span className="pill" style={{ fontSize: 10.5 }}>Serbest</span>
              )}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              RO Seyreltme: <strong>{dc.ro_enabled ? "Aktif" : "Kapalı"}</strong> · Oto-Evre:{" "}
              <strong>{dc.force_auto_stage ? "Tümü" : dc.auto_stage_progression !== false ? "Auto" : "Kapalı"}</strong>
            </div>
          </div>
        </div>

        {/* Active Stage Multi-Part Recipe Strip */}
        {data.hasActiveCycle && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "rgba(52, 211, 153, 0.05)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12.5 }}>
              <strong>Aktif Evre Reçetesi ({data.stageLabel || "Evre"}):</strong>{" "}
              {stageRecipe.length === 0 ? (
                <span style={{ color: "var(--text-muted)" }}>
                  Bu evrede özel reçete tanımlı değil (Yetiştirme Profilleri → Düzenle ekranından mL/L oranları ekleyebilirsiniz).
                </span>
              ) : (
                stageRecipe
                  .slice()
                  .sort((a, b) => (a.mix_order || 3) - (b.mix_order || 3))
                  .map((r, i) => {
                    const mappedPump = data.pumps.find((p) => p.fluidId === r.fluid_id && p.calibrated);
                    return (
                      <span
                        key={`${r.fluid_id}_${i}`}
                        className={`pill ${mappedPump ? "ok" : "warn"}`}
                        style={{ marginLeft: 6 }}
                        title={mappedPump ? `Kalibreli kanal hazır: ${mappedPump.name}` : "Bu besin için kalibreli pompa atanmamış!"}
                      >
                        {r.mix_order}. {fluidNameById(r.fluid_id)} · {r.ml_per_l} mL/L
                        {r.mode === "daily_schedule" ? " (Günlük)" : r.mode === "weekly_schedule" ? " (Haftalık)" : ""}
                        {mappedPump ? " ✓" : " ⚠"}
                      </span>
                    );
                  })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Peristaltic / Atlas EZO-PMP Channels Card */}
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
          <h3>
            <FlaskConical size={16} />
            Atlas EZO-PMP / Motor HAT Dozaj Kanalları ({data.pumps.length})
          </h3>
          <span className="pill">{pol.mixing_wait_minutes ?? 20} dk karışım kilidi</span>
        </div>

        <section style={{ padding: "12px 0 18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>Şişe yuvaları ve motor kanalları</strong>
            <span className="pill">{motorChannelPumps.length} Motor kanalı · 14 şişe yuvası</span>
          </div>
          <p style={{ margin: "0 0 12px", color: "var(--text-muted)", fontSize: 11.5 }}>
            Her şişe yuvasında bağlı çıkışı, içeriği, stok ve kalibrasyon durumunu birlikte görün. Kanalı taşımak için önce eski yuvasından kaldırın.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(245px, 1fr))", gap: 8 }}>
            {Array.from({ length: 14 }, (_, index) => {
              const bottleNumber = index + 1;
              const pump = motorChannelPumps.find((item) => item.bottleNumber === bottleNumber);
              const unassigned = motorChannelPumps.filter((item) => item.bottleNumber == null);
              const address = pump?.address === undefined ? "" : `0x${pump.address.toString(16).toUpperCase().padStart(2, "0")}`;
              const dailyPct = pump ? Math.min(100, Math.round((pump.dailyUsedMl / Math.max(1, pump.dailyLimitMl)) * 100)) : 0;
              const hasBottle = Boolean(pump?.bottleCapacityMl && pump.bottleCapacityMl > 0 && pump.bottleRemainingMl !== null && pump.bottleRemainingMl !== undefined);
              const bottlePct = hasBottle && pump
                ? Math.min(100, Math.max(0, Math.round(((pump.bottleRemainingMl || 0) / Math.max(1, pump.bottleCapacityMl || 1)) * 100)))
                : null;
              const emptyStock = hasBottle && (pump?.bottleRemainingMl || 0) < 0.5;
              const lowStock = hasBottle && (bottlePct! <= 15 || (pump?.bottleRemainingMl || 0) < 80);
              return (
                <div key={bottleNumber} style={{ display: "grid", alignContent: "start", gap: 8, padding: 11, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-elevated)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 14 }}>Şişe #{bottleNumber}</strong>
                    <span className={`pill ${pump ? (pump.online === false ? "warn" : "ok") : ""}`} style={{ fontSize: 9.5 }}>
                      {pump ? (pump.online === false ? "Kart çevrimdışı" : "Motor bağlı") : "Boş yuva"}
                    </span>
                  </div>
                  {pump ? (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                        <strong style={{ fontSize: 12.5 }}>{address} · Motor {pump.channelId}</strong>
                        <span className={`pill ${pump.calibrated ? "info" : "warn"}`} style={{ fontSize: 9.5 }}>
                          {pump.calibrated ? (pump.flowMlS ? `${pump.flowMlS.toFixed(2)} mL/sn` : "Kalibre") : "Kalibrasyon gerekli"}
                        </span>
                      </div>
                      <label style={{ display: "grid", gap: 4, fontSize: 10.5, color: "var(--text-muted)" }}>
                        Şişe içeriği
                        <select
                          className="input"
                          style={{ fontSize: 11.5, padding: "6px 8px" }}
                          value={pump.fluidId || "unassigned"}
                          onChange={(event) => void onAssignPumpFluid(pump, event.target.value)}
                        >
                          <option value="unassigned">İçerik atanmadı</option>
                          <option value="ph_up">pH Up</option>
                          <option value="ph_down">pH Down</option>
                          {(data.inventoryFluids || [])
                            .filter((fluid) => fluid.id !== "ph_up" && fluid.id !== "ph_down")
                            .map((fluid) => <option key={fluid.id} value={fluid.id}>{fluid.name}{fluid.phase ? ` (${fluid.phase})` : ""}</option>)}
                        </select>
                      </label>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                        {hasBottle
                          ? `Stok: ${pump.bottleRemainingMl ?? "—"} / ${pump.bottleCapacityMl} mL`
                          : "Stok miktarı girilmemiş"}
                        {emptyStock ? " · Şişe bitti" : lowStock ? " · Stok az" : ""}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                        {pump.suctionHoseCm != null && pump.dischargeHoseCm != null
                          ? `Hortum: çekiş ${pump.suctionHoseCm} cm · çıkış ${pump.dischargeHoseCm} cm`
                          : "Hortum: kalibrasyonda 20 / 60 cm girilecek"}
                      </div>
                    </>
                  ) : (
                    <div style={{ minHeight: 34, fontSize: 10.5, color: "var(--text-muted)" }}>
                      {unassigned.length ? "Bu yuvaya bağlı bir motor kanalı yok." : "İleride motor kanalı eklenince atanabilir."}
                    </div>
                  )}
                  <select
                    className="input"
                    style={{ fontSize: 11, padding: "5px 7px" }}
                    value={pump?.id || ""}
                    aria-label={`Şişe ${bottleNumber} motor kanalı`}
                    onChange={(event) => {
                      const selectedId = event.target.value;
                      if (selectedId === "") {
                        if (pump) void onSaveChannelConfig(pump, { bottle_number: null });
                        return;
                      }
                      const selected = motorChannelPumps.find((item) => item.id === selectedId);
                      if (selected) void onSaveChannelConfig(selected, { bottle_number: bottleNumber });
                    }}
                  >
                    <option value="">Motor kanalı atanmamış</option>
                    {(pump ? [pump] : unassigned).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.address === undefined ? item.name : `0x${item.address.toString(16).toUpperCase().padStart(2, "0")} · Motor ${item.channelId}`}
                      </option>
                    ))}
                  </select>
                  {pump && (
                    <>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button className="btn btn-sm" onClick={() => openStockEditor(pump)}>
                          <Package size={11} /> Stok &amp; Kota
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={() => void onDosePump(pump, 2)}
                          disabled={!pump.calibrated || pump.online === false || pump.dailyUsedMl + 2 > pump.dailyLimitMl || data.estopActive || emptyStock}
                          title={!pump.calibrated ? "Önce kanalı kalibre edin" : "2 saniyelik motor testi"}
                        >
                          <Play size={11} /> Test (2 sn)
                        </button>
                        {!pump.calibrated && onNavigateLocal && (
                          <button className="btn btn-sm btn-primary" onClick={onNavigateLocal}>
                            <Sliders size={11} /> Kalibre et
                          </button>
                        )}
                      </div>
                      <div className="band-bar" title={`Günlük kullanım: %${dailyPct}`}>
                        <div className="band-zone" style={{ left: 0, width: `${dailyPct}%`, background: "var(--accent-cyan)" }} />
                      </div>
                      {hasBottle && (
                        <div className="band-bar" title={`Şişede kalan: %${bottlePct}`}>
                          <div className="band-zone" style={{ left: 0, width: `${bottlePct}%`, background: emptyStock ? "var(--accent-red)" : lowStock ? "var(--accent-amber)" : "var(--accent-green)" }} />
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {otherPumps.length > 0 && (
          <section style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12 }}>
            <div className="card-head"><h3><FlaskConical size={15} /> Atlas EZO-PMP Kanalları ({otherPumps.length})</h3></div>
            {otherPumps.map((p) => {
            const dailyPct = Math.min(100, Math.round((p.dailyUsedMl / Math.max(1, p.dailyLimitMl)) * 100));
            const hasBottle = Boolean(p.bottleCapacityMl && p.bottleCapacityMl > 0 && p.bottleRemainingMl !== null && p.bottleRemainingMl !== undefined);
            const bottlePct = hasBottle
              ? Math.min(100, Math.max(0, Math.round(((p.bottleRemainingMl || 0) / Math.max(1, p.bottleCapacityMl || 1)) * 100)))
              : null;
            const lowStock = hasBottle && (bottlePct! <= 15 || (p.bottleRemainingMl || 0) < 80);
            const emptyStock = hasBottle && (p.bottleRemainingMl || 0) < 0.5;

            return (
              <div key={p.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 13.5 }}>{p.nutrientName}</strong>
                      <span className={`pill ${p.online === false ? "warn" : "ok"}`} style={{ fontSize: 10 }}>
                        {p.online === false ? "Çevrimdışı" : "Aktif"}
                      </span>
                      {p.calibrated ? (
                        <span className="pill info" style={{ fontSize: 10 }}>
                          <CheckCircle2 size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                          {p.flowMlS ? `${p.flowMlS.toFixed(2)} mL/sn` : "Kalibreli"}
                        </span>
                      ) : (
                        <span className="pill warn" style={{ fontSize: 10 }}>Kalibrasyon Gerekli</span>
                      )}
                      {emptyStock ? (
                        <span className="pill warn" style={{ fontSize: 10, color: "var(--accent-red)" }}>Şişe Bitti!</span>
                      ) : lowStock ? (
                        <span className="pill warn" style={{ fontSize: 10 }}>Stok Azaldı (%{bottlePct})</span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {p.bottleNumber ? `Şişe #${p.bottleNumber} · ` : "Şişe numarası atanmamış · "}{p.name} · Günlük: <strong>{p.dailyUsedMl}</strong> / {p.dailyLimitMl} mL
                      {hasBottle && (
                        <>
                          {" "}· Şişe Stoku: <strong>{p.bottleRemainingMl}</strong> / {p.bottleCapacityMl} mL (%{bottlePct})
                        </>
                      )}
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
                      {(data.inventoryFluids || [])
                        .filter((fl) => fl.id !== "ph_up" && fl.id !== "ph_down")
                        .map((fl) => (
                          <option key={fl.id} value={fl.id}>
                            {fl.name}{fl.phase ? ` (${fl.phase})` : ""}
                          </option>
                        ))}
                    </select>
                    <button
                      className="btn btn-sm"
                      onClick={() => openStockEditor(p)}
                      title="Günlük mL kotası ve şişe stok takibi"
                    >
                      <Package size={12} /> Stok &amp; Kota
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => void onDosePump(p, 2)}
                      disabled={!p.calibrated || p.online === false || p.dailyUsedMl + 2 > p.dailyLimitMl || data.estopActive || emptyStock}
                      title={
                        !p.calibrated
                          ? "Önce Yerel Cihazlar sekmesinden bu kanalın akış kalibrasyonunu yapın"
                          : p.online === false
                            ? "Cihaz çevrimdışı"
                            : p.address !== undefined
                              ? "2 sn güvenli pompa testi"
                              : "Güvenli 2 mL test dozu uygula"
                      }
                    >
                      <Play size={11} /> {p.address !== undefined ? "Test (2 sn)" : "+2 mL"}
                    </button>
                    {!p.calibrated && onNavigateLocal && (
                      <button
                        className="btn btn-sm btn-primary"
                        onClick={onNavigateLocal}
                        title="Fiziksel akış (mL/sn) kalibrasyonunu Yerel Cihazlar sekmesinde yapın"
                      >
                        <Sliders size={12} /> Yerel Cihazlar'da Kalibre Et
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: hasBottle ? "1fr 1fr" : "1fr", gap: 8, marginTop: 8 }}>
                  <div className="band-bar" title={`Günlük kullanım: %${dailyPct}`}>
                    <div className="band-zone" style={{ left: 0, width: `${dailyPct}%`, background: "var(--accent-cyan)" }} />
                  </div>
                  {hasBottle && (
                    <div className="band-bar" title={`Şişede kalan: %${bottlePct}`}>
                      <div
                        className="band-zone"
                        style={{
                          left: 0,
                          width: `${bottlePct}%`,
                          background: emptyStock ? "var(--accent-red)" : lowStock ? "var(--accent-amber)" : "var(--accent-green)",
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
            })}
          </section>
        )}
      </div>

      {/* Channel Stock & Daily Limit Modal */}
      <ActionModal
        open={stockPump !== null}
        title={stockPump ? `Stok & Günlük Kota · ${stockPump.nutrientName}` : "Stok & Kota"}
        subtitle="Şişe hacmini girerek kalan mL takibini ve şişe bittiğinde kuru çalışma korumasını aktif edin."
        onClose={() => setStockPump(null)}
      >
        <div style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12.5 }}>
            Kanal Günlük Maks. Dozaj Kotası (mL)
            <input
              className="input"
              type="number"
              min={1}
              max={5000}
              value={stDailyLimit}
              onChange={(e) => setStDailyLimit(e.target.value)}
            />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12.5 }}>
              Şişe Toplam Kapasitesi (mL · 0=Kapalı)
              <input
                className="input"
                type="number"
                min={0}
                max={50000}
                value={stBottleCap}
                onChange={(e) => setStBottleCap(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12.5 }}>
              Şişede Kalan Miktar (mL)
              <input
                className="input"
                type="number"
                min={0}
                max={50000}
                value={stBottleRem}
                onChange={(e) => setStBottleRem(e.target.value)}
              />
            </label>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
            <button
              className="btn btn-sm"
              onClick={async () => {
                if (!stockPump) return;
                const cap = Math.max(100, Number(stBottleCap) || 1000);
                await onSaveChannelConfig(stockPump, {
                  daily_limit_ml: Math.max(1, Number(stDailyLimit) || 50),
                  bottle_capacity_ml: cap,
                  bottle_remaining_ml: cap,
                  refill: true,
                });
                setStockPump(null);
              }}
            >
              Şişeyi Tam Doldur ({Number(stBottleCap) || 1000} mL)
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn" onClick={() => setStockPump(null)}>İptal</button>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  if (!stockPump) return;
                  const cap = Math.max(0, Number(stBottleCap) || 0);
                  await onSaveChannelConfig(stockPump, {
                    daily_limit_ml: Math.max(1, Number(stDailyLimit) || 50),
                    bottle_capacity_ml: cap,
                    bottle_remaining_ml: cap > 0 ? Math.max(0, Number(stBottleRem) || 0) : null,
                  });
                  setStockPump(null);
                }}
              >
                Kaydet
              </button>
            </div>
          </div>
        </div>
      </ActionModal>

      {/* RDWC Dosing Policy, RO Dilution & Stage Automation Modal */}
      <ActionModal
        open={policyOpen}
        title="RDWC Otonom Dozaj Politikası & Koruma Ayarları"
        subtitle="Çoklu pompa sınırları, karışım beklemesi, çift EC sapma kilidi, RO seyreltme ve otonom evre geçişi."
        onClose={() => setPolicyOpen(false)}
      >
        <div style={{ display: "grid", gap: 12, maxHeight: "68vh", overflowY: "auto", paddingRight: 4 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12.5 }}>
            pH / EC Hedef Kaynağı
            <select
              className="input"
              value={targetSource}
              onChange={(e) => setTargetSource(e.target.value as "profile" | "custom")}
            >
              <option value="profile">Aktif Yetiştirme Profili &amp; Evresi (Önerilen)</option>
              <option value="custom">Özel Sabit pH / EC Aralığı</option>
            </select>
          </label>

          {targetSource === "custom" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
                pH Min
                <input className="input" type="number" step="0.1" value={phMin} onChange={(e) => setPhMin(e.target.value)} />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
                pH Maks
                <input className="input" type="number" step="0.1" value={phMax} onChange={(e) => setPhMax(e.target.value)} />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
                EC Min
                <input className="input" type="number" step="0.1" value={ecMin} onChange={(e) => setEcMin(e.target.value)} />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
                EC Maks
                <input className="input" type="number" step="0.1" value={ecMax} onChange={(e) => setEcMax(e.target.value)} />
              </label>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Günlük Toplam Besin Kotası (mL)
              <input className="input" type="number" value={maxDailyNut} onChange={(e) => setMaxDailyNut(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Günlük Toplam pH Kotası (mL)
              <input className="input" type="number" value={maxDailyPh} onChange={(e) => setMaxDailyPh(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Tek Seferde Maks. Kanal Besin (mL)
              <input className="input" type="number" step="0.5" value={maxNutOnce} onChange={(e) => setMaxNutOnce(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Tek Seferde Maks. pH (mL)
              <input className="input" type="number" step="0.1" value={maxPhOnce} onChange={(e) => setMaxPhOnce(e.target.value)} />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Karışım Kilidi (dk)
              <input className="input" type="number" min={5} max={180} value={mixWaitMin} onChange={(e) => setMixWaitMin(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Besin Aralığı (dk)
              <input className="input" type="number" min={30} max={1440} value={nutIntervalMin} onChange={(e) => setNutIntervalMin(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              pH Aralığı (dk)
              <input className="input" type="number" min={10} max={360} value={phIntervalMin} onChange={(e) => setPhIntervalMin(e.target.value)} />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              pH Deadband
              <input className="input" type="number" step="0.05" value={phDeadband} onChange={(e) => setPhDeadband(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              pH Yön Kilidi (saat)
              <input className="input" type="number" min={0} max={72} value={phLockHours} onChange={(e) => setPhLockHours(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Çift EC Fark (mS)
              <input className="input" type="number" step="0.05" value={maxEcDrift} onChange={(e) => setMaxEcDrift(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
              Kanal Arası (sn)
              <input className="input" type="number" min={0} max={30} value={interPumpSec} onChange={(e) => setInterPumpSec(e.target.value)} />
            </label>
          </div>

          <div
            style={{
              padding: 10,
              borderRadius: 8,
              border: "1px solid var(--border-subtle)",
              background: "rgba(255,255,255,0.02)",
              display: "grid",
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 12.5 }}>Yüksek EC RO / Temiz Su Seyreltme (Dilution)</strong>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}>
              <input type="checkbox" checked={roEnabled} onChange={(e) => setRoEnabled(e.target.checked)} />
              EC üst sınırı aştığında RO solenoid valfini / temiz su pompasını otomatik aç
            </label>
            {roEnabled && (
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
                  RO Su Anahtarı (Shelly / IoT Röle)
                  <select className="input" value={roDeviceKey} onChange={(e) => setRoDeviceKey(e.target.value)}>
                    <option value="">Cihaz Seçin...</option>
                    {data.switches.map((sw) => (
                      <option key={`${sw.id}|${sw.channelId || "switch:0"}`} value={`${sw.id}|${sw.channelId || "switch:0"}`}>
                        {sw.name} ({sw.channelId || "switch"})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 11.5 }}>
                  EC Aşım Toleransı (+mS)
                  <input className="input" type="number" step="0.05" value={roDeadband} onChange={(e) => setRoDeadband(e.target.value)} />
                </label>
              </div>
            )}
          </div>

          <div
            style={{
              padding: 10,
              borderRadius: 8,
              border: "1px solid var(--border-subtle)",
              background: "rgba(255,255,255,0.02)",
              display: "grid",
              gap: 6,
            }}
          >
            <strong style={{ fontSize: 12.5 }}>Otonom Evre Geçişi (Takvim Bazlı Reçete Değişimi)</strong>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}>
              <input type="checkbox" checked={autoStage} onChange={(e) => setAutoStage(e.target.checked)} />
              Autoflower / Oto-Evre genetiklerde planlanan gün dolduğunda sonraki evreye otomatik geç
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}>
              <input type="checkbox" checked={forceAutoStage} onChange={(e) => setForceAutoStage(e.target.checked)} />
              Photoperiod dahil TÜM döngülerde profil gün planına göre tam otonom evre geçişini zorla
            </label>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button className="btn" onClick={() => setPolicyOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              const [roDevId, roChId] = roDeviceKey ? roDeviceKey.split("|") : ["", ""];
              await onSaveAutomationConfig({
                dosing_config: {
                  target_source: targetSource,
                  ph_min: Number(phMin) || 5.6,
                  ph_max: Number(phMax) || 6.2,
                  ec_min: Number(ecMin) || 1.2,
                  ec_max: Number(ecMax) || 2.0,
                  max_daily_nutrient_ml: Number(maxDailyNut) || 150,
                  max_daily_ph_ml: Number(maxDailyPh) || 20,
                  ph_lock_hours: Number(phLockHours) || 0,
                  max_ec_probe_drift: Number(maxEcDrift) || 0.35,
                  inter_pump_delay_seconds: Number(interPumpSec) || 0,
                  auto_stage_progression: autoStage,
                  force_auto_stage: forceAutoStage,
                  ro_enabled: roEnabled,
                  ro_device_id: roDevId || "",
                  ro_channel_id: roChId || "",
                  ro_ec_deadband: Number(roDeadband) || 0.15,
                },
                dosing_policy: {
                  max_nutrient_dose_ml: Number(maxNutOnce) || 10,
                  max_ph_dose_ml: Number(maxPhOnce) || 1.5,
                  mixing_wait_minutes: Number(mixWaitMin) || 15,
                  nutrient_interval_minutes: Number(nutIntervalMin) || 180,
                  ph_interval_minutes: Number(phIntervalMin) || 30,
                  ph_deadband: Number(phDeadband) || 0.1,
                },
              });
              setPolicyOpen(false);
            }}
          >
            Politikayı Kaydet
          </button>
        </div>
      </ActionModal>
    </div>
  );
}
