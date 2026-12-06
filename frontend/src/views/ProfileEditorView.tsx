import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Droplets,
  Link2,
  Save,
  Sun,
  Thermometer,
} from "lucide-react";
import type { GrowProfileItem } from "../types";

export const PROFILE_STAGE_DEFS = [
  { key: "germination", label: "Çimlenme", short: "Çimlenme", defaultDays: 7, defaultPhoto: 18 },
  { key: "early_veg", label: "Erken Veg", short: "Erken Veg", defaultDays: 14, defaultPhoto: 18 },
  { key: "veg", label: "Veg (Gelişim)", short: "Veg", defaultDays: 21, defaultPhoto: 18 },
  { key: "bloom", label: "Çiçeklenme (Bloom)", short: "Bloom", defaultDays: 56, defaultPhoto: 12 },
] as const;

type StageKey = (typeof PROFILE_STAGE_DEFS)[number]["key"];

function buildDefaultStages(): Record<string, Record<string, any>> {
  return {
    germination: {
      enabled: true,
      day_temperature: 25.0,
      night_temperature: 21.5,
      humidity: 72,
      vpd: 0.85,
      ph_min: 5.7,
      ph_max: 6.1,
      ec_min: 0.6,
      ec_max: 1.0,
      water_temperature: 20.0,
      photoperiod: 18,
      days: 7,
    },
    early_veg: {
      enabled: true,
      day_temperature: 25.0,
      night_temperature: 21.0,
      humidity: 65,
      vpd: 1.0,
      ph_min: 5.7,
      ph_max: 6.1,
      ec_min: 1.1,
      ec_max: 1.5,
      water_temperature: 19.5,
      photoperiod: 18,
      days: 14,
    },
    veg: {
      enabled: true,
      day_temperature: 25.5,
      night_temperature: 20.5,
      humidity: 58,
      vpd: 1.15,
      ph_min: 5.6,
      ph_max: 6.1,
      ec_min: 1.5,
      ec_max: 1.9,
      water_temperature: 19.5,
      photoperiod: 18,
      days: 21,
    },
    bloom: {
      enabled: true,
      day_temperature: 24.0,
      night_temperature: 19.5,
      humidity: 50,
      vpd: 1.35,
      ph_min: 5.7,
      ph_max: 6.2,
      ec_min: 1.8,
      ec_max: 2.3,
      water_temperature: 19.0,
      photoperiod: 12,
      days: 56,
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
      day_temperature: src.day_temperature ?? fb.day_temperature,
      night_temperature: src.night_temperature ?? fb.night_temperature,
      humidity: src.humidity ?? fb.humidity,
      vpd: src.vpd ?? fb.vpd,
      ph_min: src.ph_min ?? fb.ph_min,
      ph_max: src.ph_max ?? fb.ph_max,
      ec_min: src.ec_min ?? fb.ec_min,
      ec_max: src.ec_max ?? fb.ec_max,
      water_temperature: src.water_temperature ?? fb.water_temperature,
      photoperiod: src.photoperiod ?? fb.photoperiod,
      days: src.days ?? fb.days,
    };
  }
  return out;
}

interface Props {
  profile?: GrowProfileItem;
  isNew: boolean;
  hasActiveCycle: boolean;
  onBack: () => void;
  onSave: (profileId: string, values: { name: string; stages: Record<string, Record<string, any>> }) => Promise<void> | void;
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
  const [stages, setStages] = useState<Record<string, Record<string, any>>>(() =>
    normalizeStagesFromProfile(profile)
  );
  const [activeStage, setActiveStage] = useState<StageKey>("veg");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) {
      setName("Cannabis · Özel RDWC");
      setStages(buildDefaultStages());
    } else if (profile) {
      setName(profile.name);
      setStages(normalizeStagesFromProfile(profile));
    }
  }, [isNew, profile]);

  const st = stages[activeStage] || buildDefaultStages().veg;

  const updateField = (field: string, value: number | boolean) => {
    setStages((prev) => ({
      ...prev,
      [activeStage]: {
        ...(prev[activeStage] || {}),
        [field]: value,
      },
    }));
  };

  const handleCopyStageToAll = () => {
    const current = stages[activeStage];
    setStages((prev) => {
      const next: Record<string, Record<string, any>> = {};
      for (const def of PROFILE_STAGE_DEFS) {
        next[def.key] = {
          ...(prev[def.key] || {}),
          ...current,
          photoperiod: prev[def.key]?.photoperiod ?? def.defaultPhoto,
          days: prev[def.key]?.days ?? def.defaultDays,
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

  const totalDays = PROFILE_STAGE_DEFS.reduce(
    (sum, def) => sum + (stages[def.key]?.enabled !== false ? Number(stages[def.key]?.days || 0) : 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const targetId = isNew ? `prof_${Date.now()}` : profile?.id || `prof_${Date.now()}`;
      await onSave(targetId, {
        name: name.trim() || "Cannabis Profili",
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
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 16 }}>
                  {isNew ? "Yeni Yetiştirme Profili" : profile?.name || "Profil Düzenle"}
                </strong>
                {profile?.inUse && <span className="pill ok">Aktif Döngüde</span>}
                <span className="pill">Toplam {totalDays} gün</span>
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

        <div style={{ marginTop: 14, maxWidth: 480 }}>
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
        </div>
      </div>

      {/* 4 Evre Özet Şeridi */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 12,
        }}
      >
        {PROFILE_STAGE_DEFS.map((def) => {
          const item = stages[def.key] || {};
          const selected = activeStage === def.key;
          const enabled = item.enabled !== false;
          return (
            <button
              key={def.key}
              type="button"
              onClick={() => setActiveStage(def.key)}
              className="card"
              style={{
                textAlign: "left",
                padding: "14px 16px",
                display: "grid",
                gap: 6,
                borderColor: selected ? "rgba(52, 211, 153, 0.55)" : undefined,
                background: selected ? "rgba(52, 211, 153, 0.08)" : undefined,
                opacity: enabled ? 1 : 0.55,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>{def.label}</strong>
                <span className={`pill ${selected ? "ok" : ""}`} style={{ fontSize: 11 }}>
                  {item.days ?? def.defaultDays} gün
                </span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }} className="tabular">
                {item.day_temperature}°C / {item.night_temperature}°C · %{item.humidity} · VPD {item.vpd}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }} className="tabular">
                pH {item.ph_min}–{item.ph_max} · EC {item.ec_min}–{item.ec_max} · {item.photoperiod}s ışık
              </div>
            </button>
          );
        })}
      </div>

      {/* Seçili Evre Detay Düzenleme */}
      <div className="card" style={{ display: "grid", gap: 16 }}>
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h3>
              <CheckCircle2 size={16} style={{ color: "var(--accent-green)" }} />
              {PROFILE_STAGE_DEFS.find((d) => d.key === activeStage)?.label} — Hedef Parametreler
            </h3>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12.5,
                color: "var(--text-secondary)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={st.enabled !== false}
                onChange={(e) => updateField("enabled", e.target.checked)}
              />
              Evre planda aktif
            </label>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleCopyStageToAll}
              title="İklim ve su hedeflerini diğer evrelere kopyala (ışık saati ve gün korunur)"
            >
              <Copy size={12} /> İklim/Su Hedeflerini Tüm Evrelere Kopyala
            </button>
          </div>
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
              <span>İklim &amp; VPD Hedefleri</span>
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
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)", gridColumn: "1 / -1" }}>
                Hedef Su Sıcaklığı (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.water_temperature ?? 19.5}
                  onChange={(e) => updateField("water_temperature", Number(e.target.value))}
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
              <span>Aydınlatma &amp; Evre Süresi</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Fotoperiyot (Saat/Gün)
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={24}
                  step="0.5"
                  value={st.photoperiod ?? 18}
                  onChange={(e) => updateField("photoperiod", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                Evre Süresi (Gün)
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={180}
                  value={st.days ?? 14}
                  onChange={(e) => updateField("days", Number(e.target.value))}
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
