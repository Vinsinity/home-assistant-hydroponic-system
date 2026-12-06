import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  Droplets,
  Link2,
  Plus,
  Save,
  Sun,
  Thermometer,
  Trash2,
} from "lucide-react";
import type { GrowProfileItem } from "../types";

export const PROFILE_STAGE_DEFS = [
  { key: "germination", label: "Çimlenme", short: "Çimlenme", defaultDays: 7, defaultPhoto: 18, defaultEnabled: true },
  { key: "early_veg", label: "Erken Veg", short: "Erken Veg", defaultDays: 14, defaultPhoto: 18, defaultEnabled: true },
  { key: "veg", label: "Veg (Gelişim)", short: "Veg", defaultDays: 21, defaultPhoto: 18, defaultEnabled: true },
  { key: "bloom", label: "Çiçeklenme (Bloom)", short: "Bloom", defaultDays: 56, defaultPhoto: 12, defaultEnabled: true },
  { key: "darkness", label: "Karanlık (Darkness / Flush)", short: "Karanlık", defaultDays: 2, defaultPhoto: 0, defaultEnabled: false },
  { key: "harvest", label: "Hasat / Kurutma", short: "Hasat", defaultDays: 7, defaultPhoto: 0, defaultEnabled: false },
] as const;

type StageKey = (typeof PROFILE_STAGE_DEFS)[number]["key"];

function buildDefaultStages(): Record<string, Record<string, any>> {
  return {
    germination: {
      enabled: true,
      planned_days: 7,
      photoperiod: 18,
      light_intensity: 35,
      day_temperature: 25.0,
      night_temperature: 21.5,
      humidity: 72,
      vpd: 0.85,
      co2: 600,
      ph_min: 5.7,
      ph_max: 6.1,
      ec_min: 0.6,
      ec_max: 1.0,
      water_temperature: 20.0,
      do_minimum: 6.5,
    },
    early_veg: {
      enabled: true,
      planned_days: 14,
      photoperiod: 18,
      light_intensity: 55,
      day_temperature: 25.0,
      night_temperature: 21.0,
      humidity: 65,
      vpd: 1.0,
      co2: 800,
      ph_min: 5.7,
      ph_max: 6.1,
      ec_min: 1.1,
      ec_max: 1.5,
      water_temperature: 19.5,
      do_minimum: 6.5,
    },
    veg: {
      enabled: true,
      planned_days: 21,
      photoperiod: 18,
      light_intensity: 75,
      day_temperature: 25.5,
      night_temperature: 20.5,
      humidity: 58,
      vpd: 1.15,
      co2: 1000,
      ph_min: 5.6,
      ph_max: 6.1,
      ec_min: 1.5,
      ec_max: 1.9,
      water_temperature: 19.5,
      do_minimum: 6.5,
    },
    bloom: {
      enabled: true,
      planned_days: 56,
      photoperiod: 12,
      light_intensity: 95,
      day_temperature: 24.0,
      night_temperature: 19.5,
      humidity: 50,
      vpd: 1.35,
      co2: 1100,
      ph_min: 5.7,
      ph_max: 6.2,
      ec_min: 1.8,
      ec_max: 2.3,
      water_temperature: 19.0,
      do_minimum: 7.0,
    },
    darkness: {
      enabled: false,
      planned_days: 2,
      photoperiod: 0,
      light_intensity: 0,
      day_temperature: 19.0,
      night_temperature: 18.0,
      humidity: 45,
      vpd: 1.2,
      co2: 450,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 0.0,
      ec_max: 0.4,
      water_temperature: 18.0,
      do_minimum: 7.0,
    },
    harvest: {
      enabled: false,
      planned_days: 7,
      photoperiod: 0,
      light_intensity: 0,
      day_temperature: 19.0,
      night_temperature: 18.0,
      humidity: 55,
      vpd: 0.95,
      co2: 450,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 0.0,
      ec_max: 0.2,
      water_temperature: 18.5,
      do_minimum: 6.0,
    },
  };
}

function normalizeStagesFromProfile(prof?: GrowProfileItem): Record<string, Record<string, any>> {
  const defaults = buildDefaultStages();
  if (!prof?.raw?.stages) return defaults;
  const rawStages = prof.raw.stages as Record<string, Record<string, any>>;
  const out: Record<string, Record<string, any>> = {};
  for (const def of PROFILE_STAGE_DEFS) {
    const src = rawStages[def.key] || {};
    const fb = defaults[def.key];
    out[def.key] = {
      enabled: src.enabled ?? fb.enabled,
      planned_days: src.planned_days ?? src.days ?? fb.planned_days,
      photoperiod: src.photoperiod ?? fb.photoperiod,
      light_intensity: src.light_intensity ?? fb.light_intensity,
      day_temperature: src.day_temperature ?? fb.day_temperature,
      night_temperature: src.night_temperature ?? fb.night_temperature,
      humidity: src.humidity ?? fb.humidity,
      vpd: src.vpd ?? fb.vpd,
      co2: src.co2 ?? fb.co2,
      ph_min: src.ph_min ?? fb.ph_min,
      ph_max: src.ph_max ?? fb.ph_max,
      ec_min: src.ec_min ?? fb.ec_min,
      ec_max: src.ec_max ?? fb.ec_max,
      water_temperature: src.water_temperature ?? fb.water_temperature,
      do_minimum: src.do_minimum ?? fb.do_minimum,
    };
  }
  return out;
}

interface Props {
  profile?: GrowProfileItem;
  isNew: boolean;
  hasActiveCycle: boolean;
  onBack: () => void;
  onSave: (profileId: string, values: { name: string; description?: string; stages: Record<string, Record<string, any>> }) => Promise<void> | void;
  onApplyToCycle?: (profileId: string) => void;
}

export function ProfileEditorView({
  profile,
  isNew,
  hasActiveCycle,
  onBack,
  onSave,
  onApplyToCycle,
}: Props) {
  const [name, setName] = useState(isNew ? "Cannabis · Özel RDWC" : profile?.name || "");
  const [description, setDescription] = useState(isNew ? "" : String(profile?.raw?.description || ""));
  const [stages, setStages] = useState<Record<string, Record<string, any>>>(() =>
    normalizeStagesFromProfile(profile)
  );
  const [activeStage, setActiveStage] = useState<StageKey>("veg");
  const [addStageKey, setAddStageKey] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) {
      setName("Cannabis · Özel RDWC");
      setDescription("");
      setStages(buildDefaultStages());
      setActiveStage("veg");
    } else if (profile) {
      setName(profile.name);
      setDescription(String(profile.raw?.description || ""));
      const norm = normalizeStagesFromProfile(profile);
      setStages(norm);
      const firstEnabled = PROFILE_STAGE_DEFS.find((d) => norm[d.key]?.enabled !== false);
      if (firstEnabled && norm[activeStage]?.enabled === false) {
        setActiveStage(firstEnabled.key);
      }
    }
  }, [isNew, profile]);

  const enabledDefs = PROFILE_STAGE_DEFS.filter((d) => stages[d.key]?.enabled !== false);
  const disabledDefs = PROFILE_STAGE_DEFS.filter((d) => stages[d.key]?.enabled === false);

  useEffect(() => {
    if (disabledDefs.length > 0 && !disabledDefs.some((d) => d.key === addStageKey)) {
      setAddStageKey(disabledDefs[0].key);
    } else if (disabledDefs.length === 0) {
      setAddStageKey("");
    }
  }, [disabledDefs, addStageKey]);

  const st = stages[activeStage] || buildDefaultStages().veg;

  const updateField = (field: string, value: number | boolean, targetKey: StageKey = activeStage) => {
    setStages((prev) => ({
      ...prev,
      [targetKey]: {
        ...(prev[targetKey] || {}),
        [field]: value,
      },
    }));
  };

  const handleAddStage = () => {
    if (!addStageKey) return;
    const key = addStageKey as StageKey;
    updateField("enabled", true, key);
    setActiveStage(key);
  };

  const handleRemoveStage = (key: StageKey) => {
    if (enabledDefs.length <= 1) return;
    updateField("enabled", false, key);
    if (activeStage === key) {
      const next = enabledDefs.find((d) => d.key !== key);
      if (next) setActiveStage(next.key);
    }
  };

  const handleCopyStageToAll = () => {
    const current = stages[activeStage];
    setStages((prev) => {
      const next: Record<string, Record<string, any>> = {};
      for (const def of PROFILE_STAGE_DEFS) {
        next[def.key] = {
          ...(prev[def.key] || {}),
          day_temperature: current.day_temperature,
          night_temperature: current.night_temperature,
          humidity: current.humidity,
          vpd: current.vpd,
          co2: current.co2,
          ph_min: current.ph_min,
          ph_max: current.ph_max,
          ec_min: current.ec_min,
          ec_max: current.ec_max,
          water_temperature: current.water_temperature,
          do_minimum: current.do_minimum,
        };
      }
      return next;
    });
  };

  const estimatedVpd = (() => {
    const t = Number(st.day_temperature);
    const rh = Number(st.humidity);
    if (!Number.isFinite(t) || !Number.isFinite(rh)) return null;
    const svp = 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
    return Number((svp * (1 - rh / 100)).toFixed(2));
  })();

  let runningDay = 1;
  const timeline = enabledDefs.map((def) => {
    const days = Math.max(1, Number(stages[def.key]?.planned_days || def.defaultDays));
    const startDay = runningDay;
    const endDay = runningDay + days - 1;
    runningDay = endDay + 1;
    return { def, days, startDay, endDay, item: stages[def.key] || {} };
  });
  const totalDays = runningDay - 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enabledDefs.length === 0) return;
    setSaving(true);
    try {
      const targetId = isNew ? `prof_${Date.now()}` : profile?.id || `prof_${Date.now()}`;
      await onSave(targetId, {
        name: name.trim() || "Cannabis Profili",
        description: description.trim(),
        stages,
      });
      onBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: "grid", gap: 18 }}>
      <div className="card" style={{ padding: "16px 20px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={onBack}>
              <ArrowLeft size={14} /> Profillere Dön
            </button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 16 }}>
                  {isNew ? "Yeni Yetiştirme Profili" : profile?.name || "Profil Düzenle"}
                </strong>
                {profile?.inUse && <span className="pill ok">Aktif Döngüde</span>}
                <span className="pill">{enabledDefs.length} evre · Toplam {totalDays} gün</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Kokpit hedef bantları, VPD ve otonom dozaj limitleri aktif döngüde bu profilin evre hedeflerinden beslenir.
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {!isNew && profile && hasActiveCycle && !profile.inUse && onApplyToCycle && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onApplyToCycle(profile.id)}
              >
                <Link2 size={13} /> Aktif Döngüye Bağla
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={14} /> {saving ? "Kaydediliyor..." : isNew ? "Profili Oluştur" : "Değişiklikleri Kaydet"}
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: 14,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
            Profil Adı
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn: Cannabis · Photoperiod (RDWC)"
              required
            />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
            Açıklama / Not (Opsiyonel)
            <input
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Örn: 8 haftalık çiçeklenme + 2 gün karanlık flush planı"
            />
          </label>
        </div>
      </div>

      {/* Evre Ekleme & Gün Planlama Zaman Çizelgesi */}
      <div className="card" style={{ display: "grid", gap: 14 }}>
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10, marginBottom: 0 }}>
          <h3>
            <Calendar size={16} style={{ color: "var(--accent-green)" }} />
            Evre Planı &amp; Gün Takvimi ({enabledDefs.length} evre · {totalDays} gün)
          </h3>

          {disabledDefs.length > 0 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <select
                className="input"
                style={{ width: "auto", minWidth: 200 }}
                value={addStageKey}
                onChange={(e) => setAddStageKey(e.target.value)}
              >
                {disabledDefs.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label} ({stages[d.key]?.planned_days ?? d.defaultDays} gün)
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-sm btn-primary" onClick={handleAddStage}>
                <Plus size={13} /> Evre Ekle
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))",
            gap: 12,
          }}
        >
          {timeline.map(({ def, days, startDay, endDay, item }) => {
            const selected = activeStage === def.key;
            return (
              <div
                key={def.key}
                onClick={() => setActiveStage(def.key)}
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setActiveStage(def.key);
                }}
                style={{
                  cursor: "pointer",
                  padding: "13px 15px",
                  display: "grid",
                  gap: 6,
                  borderColor: selected ? "rgba(52, 211, 153, 0.6)" : undefined,
                  background: selected ? "rgba(52, 211, 153, 0.09)" : "var(--bg-elevated)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>{def.short}</strong>
                  <span className={`pill ${selected ? "ok" : ""}`} style={{ fontSize: 11 }}>
                    Gün {startDay}–{endDay} ({days}g)
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }} className="tabular">
                  {item.day_temperature}°C / {item.night_temperature}°C · %{item.humidity} · VPD {item.vpd}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }} className="tabular">
                    pH {item.ph_min}–{item.ph_max} · EC {item.ec_min}–{item.ec_max} · {item.photoperiod}s
                  </span>
                  {enabledDefs.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 6px", color: "var(--accent-red)" }}
                      title="Bu evreyi profilden çıkar"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveStage(def.key);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Seçili Evre Detay Düzenleme */}
      <div className="card" style={{ display: "grid", gap: 16 }}>
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <h3>
            <CheckCircle2 size={16} style={{ color: "var(--accent-green)" }} />
            {PROFILE_STAGE_DEFS.find((d) => d.key === activeStage)?.label} — Hedef Parametreler
          </h3>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleCopyStageToAll}
            title="İklim ve su hedeflerini diğer evrelere kopyala (ışık saati ve gün korunur)"
          >
            <Copy size={12} /> İklim/Su Hedeflerini Tüm Evrelere Kopyala
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 16,
          }}
        >
          {/* Kart 1: İklim & VPD */}
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
              <Thermometer size={15} style={{ color: "var(--accent-amber)" }} />
              <span>İklim, VPD &amp; CO₂ Hedefleri</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Gündüz Sıcaklık (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.day_temperature ?? 25}
                  onChange={(e) => updateField("day_temperature", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Gece Sıcaklık (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.night_temperature ?? 20.5}
                  onChange={(e) => updateField("night_temperature", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Bağıl Nem (%)
                <input
                  className="input"
                  type="number"
                  step="1"
                  value={st.humidity ?? 58}
                  onChange={(e) => updateField("humidity", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Hedef VPD (kPa)
                <input
                  className="input"
                  type="number"
                  step="0.05"
                  value={st.vpd ?? 1.2}
                  onChange={(e) => updateField("vpd", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)", gridColumn: "1 / -1" }}>
                Hedef CO₂ (ppm)
                <input
                  className="input"
                  type="number"
                  step="50"
                  min={0}
                  max={5000}
                  value={st.co2 ?? 900}
                  onChange={(e) => updateField("co2", Number(e.target.value))}
                />
              </label>
            </div>
            {estimatedVpd !== null && (
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }} className="tabular">
                Seçilen gündüz sıcaklık ({st.day_temperature}°C) ve nem (%{st.humidity}) için teorik VPD:{" "}
                <strong style={{ color: "var(--accent-cyan)" }}>{estimatedVpd} kPa</strong>
              </div>
            )}
          </div>

          {/* Kart 2: Su & Besin */}
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
              <Droplets size={15} style={{ color: "var(--accent-cyan)" }} />
              <span>Su &amp; Besin (Dozaj Hedefleri)</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                pH Min
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ph_min ?? 5.6}
                  onChange={(e) => updateField("ph_min", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                pH Maks
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ph_max ?? 6.1}
                  onChange={(e) => updateField("ph_max", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                EC Min (mS/cm)
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ec_min ?? 1.4}
                  onChange={(e) => updateField("ec_min", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                EC Maks (mS/cm)
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ec_max ?? 2.0}
                  onChange={(e) => updateField("ec_max", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Su Sıcaklığı (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.water_temperature ?? 19.5}
                  onChange={(e) => updateField("water_temperature", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Min. Çözünmüş Oksijen (mg/L)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  min={0}
                  max={20}
                  value={st.do_minimum ?? 6.5}
                  onChange={(e) => updateField("do_minimum", Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          {/* Kart 3: Aydınlatma & Süre */}
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 12,
              alignContent: "start",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
              <Sun size={15} style={{ color: "var(--accent-green)" }} />
              <span>Aydınlatma &amp; Evre Gün Planı</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Planlanan Süre (Gün)
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={365}
                  value={st.planned_days ?? 14}
                  onChange={(e) => updateField("planned_days", Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Fotoperiyot (Saat/Gün)
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={24}
                  step="0.5"
                  value={st.photoperiod ?? 18}
                  onChange={(e) => updateField("photoperiod", Math.max(0, Math.min(24, Number(e.target.value))))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)", gridColumn: "1 / -1" }}>
                Işık Şiddeti (%)
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={100}
                  step="5"
                  value={st.light_intensity ?? 75}
                  onChange={(e) => updateField("light_intensity", Math.max(0, Math.min(100, Number(e.target.value))))}
                />
              </label>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              Karanlık süresi otomatik olarak <strong>{Math.max(0, 24 - Number(st.photoperiod ?? 18))} saat</strong> uygulanır.
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
