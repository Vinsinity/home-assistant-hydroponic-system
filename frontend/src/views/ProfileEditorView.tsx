import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Copy,
  Droplets,
  FlaskConical,
  Link2,
  Plus,
  Save,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
  Zap,
} from "lucide-react";
import type { GrowProfileItem } from "../types";
import {
  MASTER_PROFILE_TEMPLATES,
  buildSmartStageRecipes,
  stageColor,
} from "../data/profileTemplates";

export interface StagePresetDef {
  key: string;
  label: string;
  short: string;
  defaultDays: number;
  defaultPhoto: number;
  defaultEnabled: boolean;
  defaults: Record<string, any>;
}

export const PROFILE_STAGE_DEFS: StagePresetDef[] = [
  {
    key: "clone",
    label: "Klon / Köklendirme",
    short: "Klon",
    defaultDays: 10,
    defaultPhoto: 18,
    defaultEnabled: false,
    defaults: {
      light_intensity: 25,
      day_temperature: 24.5,
      night_temperature: 22.0,
      humidity: 78,
      vpd: 0.7,
      co2: 500,
      ph_min: 5.6,
      ph_max: 6.0,
      ec_min: 0.4,
      ec_max: 0.7,
      water_temperature: 20.5,
      do_minimum: 6.5,
    },
  },
  {
    key: "germination",
    label: "Çimlenme",
    short: "Çimlenme",
    defaultDays: 7,
    defaultPhoto: 18,
    defaultEnabled: true,
    defaults: {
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
  },
  {
    key: "early_veg",
    label: "Erken Veg (Fide)",
    short: "Erken Veg",
    defaultDays: 14,
    defaultPhoto: 18,
    defaultEnabled: true,
    defaults: {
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
  },
  {
    key: "veg",
    label: "Ana Veg (Gelişim)",
    short: "Ana Veg",
    defaultDays: 21,
    defaultPhoto: 18,
    defaultEnabled: true,
    defaults: {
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
  },
  {
    key: "pre_flower",
    label: "Ön Çiçeklenme / Stretch (1–2. Hf)",
    short: "Stretch",
    defaultDays: 14,
    defaultPhoto: 12,
    defaultEnabled: false,
    defaults: {
      light_intensity: 85,
      day_temperature: 25.0,
      night_temperature: 20.0,
      humidity: 55,
      vpd: 1.2,
      co2: 1050,
      ph_min: 5.7,
      ph_max: 6.1,
      ec_min: 1.6,
      ec_max: 2.0,
      water_temperature: 19.5,
      do_minimum: 6.8,
    },
  },
  {
    key: "early_bloom",
    label: "Erken Bloom (Tomurcuklanma)",
    short: "Erken Bloom",
    defaultDays: 14,
    defaultPhoto: 12,
    defaultEnabled: false,
    defaults: {
      light_intensity: 90,
      day_temperature: 24.5,
      night_temperature: 19.5,
      humidity: 52,
      vpd: 1.3,
      co2: 1100,
      ph_min: 5.7,
      ph_max: 6.2,
      ec_min: 1.8,
      ec_max: 2.2,
      water_temperature: 19.0,
      do_minimum: 7.0,
    },
  },
  {
    key: "bloom",
    label: "Ana Bloom (Şişme / Peak)",
    short: "Ana Bloom",
    defaultDays: 28,
    defaultPhoto: 12,
    defaultEnabled: true,
    defaults: {
      light_intensity: 95,
      day_temperature: 24.0,
      night_temperature: 19.0,
      humidity: 48,
      vpd: 1.4,
      co2: 1150,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 1.9,
      ec_max: 2.4,
      water_temperature: 19.0,
      do_minimum: 7.0,
    },
  },
  {
    key: "late_bloom",
    label: "Geç Bloom (Olgunlaşma)",
    short: "Geç Bloom",
    defaultDays: 10,
    defaultPhoto: 12,
    defaultEnabled: false,
    defaults: {
      light_intensity: 85,
      day_temperature: 22.5,
      night_temperature: 18.0,
      humidity: 45,
      vpd: 1.45,
      co2: 900,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 1.2,
      ec_max: 1.6,
      water_temperature: 18.5,
      do_minimum: 7.0,
    },
  },
  {
    key: "flush",
    label: "Flush (Sade Su / Temizlik)",
    short: "Flush",
    defaultDays: 7,
    defaultPhoto: 12,
    defaultEnabled: false,
    defaults: {
      light_intensity: 75,
      day_temperature: 21.5,
      night_temperature: 17.5,
      humidity: 45,
      vpd: 1.35,
      co2: 500,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 0.0,
      ec_max: 0.4,
      water_temperature: 18.0,
      do_minimum: 7.0,
    },
  },
  {
    key: "darkness",
    label: "Karanlık (48s Hasat Öncesi)",
    short: "Karanlık",
    defaultDays: 2,
    defaultPhoto: 0,
    defaultEnabled: false,
    defaults: {
      light_intensity: 0,
      day_temperature: 19.0,
      night_temperature: 18.0,
      humidity: 45,
      vpd: 1.2,
      co2: 450,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 0.0,
      ec_max: 0.2,
      water_temperature: 18.0,
      do_minimum: 7.0,
    },
  },
  {
    key: "harvest",
    label: "Hasat / Kurutma",
    short: "Hasat",
    defaultDays: 10,
    defaultPhoto: 0,
    defaultEnabled: false,
    defaults: {
      light_intensity: 0,
      day_temperature: 19.0,
      night_temperature: 18.0,
      humidity: 58,
      vpd: 0.9,
      co2: 450,
      ph_min: 5.8,
      ph_max: 6.2,
      ec_min: 0.0,
      ec_max: 0.0,
      water_temperature: 18.5,
      do_minimum: 6.0,
    },
  },
];

const PRESET_MAP = new Map(PROFILE_STAGE_DEFS.map((d) => [d.key, d]));

export function stageDisplayLabel(key: string, stageObj?: Record<string, any>): string {
  if (stageObj?.label) return String(stageObj.label);
  return PRESET_MAP.get(key)?.short || PRESET_MAP.get(key)?.label || key;
}

function buildDefaultState(): { stages: Record<string, Record<string, any>>; order: string[] } {
  const stages: Record<string, Record<string, any>> = {};
  for (const def of PROFILE_STAGE_DEFS) {
    stages[def.key] = {
      enabled: def.defaultEnabled,
      planned_days: def.defaultDays,
      photoperiod: def.defaultPhoto,
      label: def.short,
      ...def.defaults,
    };
  }
  return {
    stages,
    order: PROFILE_STAGE_DEFS.map((d) => d.key),
  };
}

function normalizeFromProfile(prof?: GrowProfileItem): { stages: Record<string, Record<string, any>>; order: string[] } {
  const base = buildDefaultState();
  if (!prof?.raw?.stages) return base;
  const rawStages = prof.raw.stages as Record<string, Record<string, any>>;
  const stages: Record<string, Record<string, any>> = { ...base.stages };

  for (const [key, src] of Object.entries(rawStages)) {
    if (!src || typeof src !== "object") continue;
    const fb = base.stages[key] || {
      enabled: true,
      planned_days: 14,
      photoperiod: 18,
      light_intensity: 75,
      day_temperature: 25.0,
      night_temperature: 20.5,
      humidity: 58,
      vpd: 1.2,
      co2: 900,
      ph_min: 5.6,
      ph_max: 6.1,
      ec_min: 1.4,
      ec_max: 2.0,
      water_temperature: 19.5,
      do_minimum: 6.5,
    };
    stages[key] = {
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
      label: src.label || fb.label || key,
      nutrient_recipe: Array.isArray(src.nutrient_recipe) ? src.nutrient_recipe : [],
    };
  }

  const rawOrder: string[] = Array.isArray(prof.raw?.stage_order)
    ? prof.raw.stage_order.map(String)
    : PROFILE_STAGE_DEFS.map((d) => d.key);
  const order = Array.from(new Set([...rawOrder, ...Object.keys(stages)])).filter((k) => k in stages);
  return { stages, order };
}

interface Props {
  profile?: GrowProfileItem;
  isNew: boolean;
  hasActiveCycle: boolean;
  inventoryFluids?: Array<{ id: string; name: string; brand?: string; phase?: string; category?: string }>;
  onBack: () => void;
  onSave: (
    profileId: string,
    values: {
      name: string;
      description?: string;
      profile_type?: string;
      target_method?: string;
      automation_policy?: Record<string, any>;
      stages: Record<string, Record<string, any>>;
      stage_order: string[];
    }
  ) => Promise<void> | void;
  onApplyToCycle?: (profileId: string) => void;
}

export function ProfileEditorView({
  profile,
  isNew,
  hasActiveCycle,
  inventoryFluids,
  onBack,
  onSave,
  onApplyToCycle,
}: Props) {
  const [name, setName] = useState(isNew ? "Photoperiod · Grand Master RDWC" : profile?.name || "");
  const [description, setDescription] = useState(isNew ? "" : String(profile?.raw?.description || ""));
  const [profileType, setProfileType] = useState<string>(String(profile?.raw?.profile_type || "photoperiod"));
  const [targetMethod, setTargetMethod] = useState<string>(String(profile?.raw?.target_method || "RDWC"));
  const [autoStageAdvance, setAutoStageAdvance] = useState<boolean>(
    Boolean(profile?.raw?.automation_policy?.auto_stage_advance ?? false)
  );
  const [ecRampMode, setEcRampMode] = useState<"step" | "linear_ramp">(
    profile?.raw?.automation_policy?.ec_ramp_mode === "step" ? "step" : "linear_ramp"
  );
  const [autoDimmer, setAutoDimmer] = useState<boolean>(
    Boolean(profile?.raw?.automation_policy?.auto_dimmer_control ?? true)
  );
  const [sunriseMin, setSunriseMin] = useState<string>(
    String(profile?.raw?.automation_policy?.sunrise_sunset_minutes ?? 20)
  );
  const [autoClimateSync, setAutoClimateSync] = useState<boolean>(
    Boolean(profile?.raw?.automation_policy?.auto_climate_setpoints ?? true)
  );
  const [selectedTplId, setSelectedTplId] = useState<string>(MASTER_PROFILE_TEMPLATES[0].id);
  const [stages, setStages] = useState<Record<string, Record<string, any>>>(() => normalizeFromProfile(profile).stages);
  const [stageOrder, setStageOrder] = useState<string[]>(() => normalizeFromProfile(profile).order);
  const [activeStage, setActiveStage] = useState<string>("veg");
  const [addStageKey, setAddStageKey] = useState<string>("");
  const [customStageName, setCustomStageName] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) {
      const tpl = MASTER_PROFILE_TEMPLATES[0];
      const def = buildDefaultState();
      const nextStages: Record<string, Record<string, any>> = {};
      for (const k of Object.keys(def.stages)) {
        nextStages[k] = { ...def.stages[k], enabled: false };
      }
      for (const [k, v] of Object.entries(tpl.stages)) {
        nextStages[k] = { ...(def.stages[k] || {}), ...v, enabled: true };
      }
      setName(tpl.title);
      setDescription(tpl.subtitle);
      setProfileType(tpl.profile_type);
      setTargetMethod(tpl.target_method);
      setAutoStageAdvance(tpl.automation_policy.auto_stage_advance);
      setEcRampMode(tpl.automation_policy.ec_ramp_mode);
      setAutoDimmer(tpl.automation_policy.auto_dimmer_control);
      setSunriseMin(String(tpl.automation_policy.sunrise_sunset_minutes));
      setAutoClimateSync(tpl.automation_policy.auto_climate_setpoints);
      setStages(nextStages);
      setStageOrder(Array.from(new Set([...tpl.stage_order, ...def.order])));
      setActiveStage(tpl.stage_order[0] || "veg");
    } else if (profile) {
      const norm = normalizeFromProfile(profile);
      const pol = profile.raw?.automation_policy || {};
      setName(profile.name);
      setDescription(String(profile.raw?.description || ""));
      setProfileType(String(profile.raw?.profile_type || "photoperiod"));
      setTargetMethod(String(profile.raw?.target_method || "RDWC"));
      setAutoStageAdvance(Boolean(pol.auto_stage_advance ?? false));
      setEcRampMode(pol.ec_ramp_mode === "step" ? "step" : "linear_ramp");
      setAutoDimmer(Boolean(pol.auto_dimmer_control ?? true));
      setSunriseMin(String(pol.sunrise_sunset_minutes ?? 20));
      setAutoClimateSync(Boolean(pol.auto_climate_setpoints ?? true));
      setStages(norm.stages);
      setStageOrder(norm.order);
      const firstEnabled = norm.order.find((k) => norm.stages[k]?.enabled !== false);
      if (firstEnabled && norm.stages[activeStage]?.enabled === false) {
        setActiveStage(firstEnabled);
      }
    }
  }, [isNew, profile]);

  const enabledKeys = stageOrder.filter((k) => stages[k]?.enabled !== false);
  const disabledDefs = PROFILE_STAGE_DEFS.filter((d) => stages[d.key]?.enabled === false);

  useEffect(() => {
    if (disabledDefs.length > 0 && !disabledDefs.some((d) => d.key === addStageKey)) {
      setAddStageKey(disabledDefs[0].key);
    } else if (disabledDefs.length === 0) {
      setAddStageKey("");
    }
  }, [disabledDefs, addStageKey]);

  const st = stages[activeStage] || buildDefaultState().stages.veg;

  const updateField = (field: string, value: any, targetKey: string = activeStage) => {
    setStages((prev) => ({
      ...prev,
      [targetKey]: {
        ...(prev[targetKey] || {}),
        [field]: value,
      },
    }));
  };

  const handleAddPresetStage = () => {
    if (!addStageKey) return;
    updateField("enabled", true, addStageKey);
    if (!stageOrder.includes(addStageKey)) {
      setStageOrder((prev) => [...prev, addStageKey]);
    }
    setActiveStage(addStageKey);
  };

  const handleAddCustomStage = () => {
    const label = customStageName.trim();
    if (!label) return;
    const slug = label
      .toLowerCase()
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);
    const key = `custom_${slug || "evre"}_${Date.now().toString().slice(-4)}`;
    const base = { ...(stages[activeStage] || buildDefaultState().stages.veg), enabled: true, label, planned_days: 7 };
    setStages((prev) => ({ ...prev, [key]: base }));
    setStageOrder((prev) => [...prev, key]);
    setActiveStage(key);
    setCustomStageName("");
  };

  const handleRemoveStage = (key: string) => {
    if (enabledKeys.length <= 1) return;
    updateField("enabled", false, key);
    if (activeStage === key) {
      const next = enabledKeys.find((k) => k !== key);
      if (next) setActiveStage(next);
    }
  };

  const moveStage = (key: string, dir: -1 | 1) => {
    const idx = enabledKeys.indexOf(key);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= enabledKeys.length) return;
    const swapKey = enabledKeys[targetIdx];
    setStageOrder((prev) => {
      const next = [...prev];
      const a = next.indexOf(key);
      const b = next.indexOf(swapKey);
      if (a >= 0 && b >= 0) {
        [next[a], next[b]] = [next[b], next[a]];
      }
      return next;
    });
  };

  const handleCopyStageToAll = () => {
    const current = stages[activeStage];
    setStages((prev) => {
      const next: Record<string, Record<string, any>> = {};
      for (const key of Object.keys(prev)) {
        next[key] = {
          ...(prev[key] || {}),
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
  const timeline = enabledKeys.map((key) => {
    const item = stages[key] || {};
    const days = Math.max(1, Number(item.planned_days || 7));
    const startDay = runningDay;
    const endDay = runningDay + days - 1;
    runningDay = endDay + 1;
    return { key, label: stageDisplayLabel(key, item), days, startDay, endDay, item };
  });
  const totalDays = runningDay - 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enabledKeys.length === 0) return;
    setSaving(true);
    try {
      const targetId = isNew ? `prof_${Date.now()}` : profile?.id || `prof_${Date.now()}`;
      await onSave(targetId, {
        name: name.trim() || "Cannabis Profili",
        description: description.trim(),
        profile_type: profileType,
        target_method: targetMethod,
        automation_policy: {
          auto_stage_advance: autoStageAdvance,
          ec_ramp_mode: ecRampMode,
          auto_dimmer_control: autoDimmer,
          sunrise_sunset_minutes: Math.max(0, Math.min(120, Number(sunriseMin) || 0)),
          auto_climate_setpoints: autoClimateSync,
        },
        stages,
        stage_order: stageOrder,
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
                <span className="pill">{enabledKeys.length} evre · Toplam {totalDays} gün</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Kokpit hedef bantları, VPD ve otonom dozaj limitleri aktif döngüde bu profilin evre hedeflerinden beslenir.
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {!isNew && profile && hasActiveCycle && !profile.inUse && onApplyToCycle && (
              <button type="button" className="btn btn-sm" onClick={() => onApplyToCycle(profile.id)}>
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
              placeholder="Örn: 2 hf Stretch + 4 hf Peak Bloom + 7g Flush"
            />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
            Program Karakteri
            <select className="input" value={profileType} onChange={(e) => setProfileType(e.target.value)}>
              <option value="photoperiod">Photoperiod (18/6 → 12/12)</option>
              <option value="autoflower">Autoflower (20/4 · Oto-Evre)</option>
              <option value="propagation">Klon &amp; Genç Bitki Hazırlık</option>
              <option value="finishing">Bitiriş, Flush &amp; Kurutma</option>
              <option value="custom">Özel Program</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
            Hedef Sistem
            <select className="input" value={targetMethod} onChange={(e) => setTargetMethod(e.target.value)}>
              <option value="RDWC">RDWC (Sirkülasyonlu Derin Su)</option>
              <option value="DWC">DWC</option>
              <option value="Coco">Coco / Damla Sulama</option>
              <option value="Soil">Toprak / Organik</option>
            </select>
          </label>
        </div>

        {/* Uzman Şablon Yükleyici + Akıllı Reçete Üretici + Otonom Direktifler */}
        <div
          style={{
            marginTop: 14,
            padding: "12px 14px",
            borderRadius: 10,
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
            display: "grid",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
              <Zap size={14} style={{ color: "var(--accent-green)" }} />
              Otonom Sistem Direktifleri &amp; Akıllı Kurulum
            </strong>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select
                className="input"
                style={{ width: "auto", fontSize: 12, padding: "5px 8px" }}
                value={selectedTplId}
                onChange={(e) => setSelectedTplId(e.target.value)}
              >
                {MASTER_PROFILE_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    Şablon: {t.title} ({t.badge})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const tpl = MASTER_PROFILE_TEMPLATES.find((t) => t.id === selectedTplId);
                  if (!tpl) return;
                  const def = buildDefaultState();
                  const nextStages: Record<string, Record<string, any>> = {};
                  for (const k of Object.keys(def.stages)) {
                    nextStages[k] = { ...def.stages[k], enabled: false };
                  }
                  for (const [k, v] of Object.entries(tpl.stages)) {
                    nextStages[k] = { ...(def.stages[k] || {}), ...v, enabled: true };
                  }
                  setProfileType(tpl.profile_type);
                  setTargetMethod(tpl.target_method);
                  setAutoStageAdvance(tpl.automation_policy.auto_stage_advance);
                  setEcRampMode(tpl.automation_policy.ec_ramp_mode);
                  setAutoDimmer(tpl.automation_policy.auto_dimmer_control);
                  setSunriseMin(String(tpl.automation_policy.sunrise_sunset_minutes));
                  setAutoClimateSync(tpl.automation_policy.auto_climate_setpoints);
                  if (isNew) {
                    setName(tpl.title);
                    setDescription(tpl.subtitle);
                  }
                  setStages(nextStages);
                  setStageOrder(Array.from(new Set([...tpl.stage_order, ...def.order])));
                  setActiveStage(tpl.stage_order[0] || "veg");
                }}
              >
                <Sparkles size={12} /> Evreleri Şablondan Doldur
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!inventoryFluids || inventoryFluids.length === 0}
                title="Envanterinizdeki A+B, Cal-Mag, Silika, Bud Ignitor, Big Bud, Overdrive, B-52 ve Flawless Finish ürünlerini uygun evrelere otomatik dağıtır"
                onClick={() => {
                  const { nextStages } = buildSmartStageRecipes(enabledKeys, stages, inventoryFluids || []);
                  setStages(nextStages);
                }}
              >
                <FlaskConical size={12} /> Envanterimden Tüm Evrelere Akıllı Reçete Dağıt
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))", gap: 10, fontSize: 12 }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={autoStageAdvance}
                onChange={(e) => setAutoStageAdvance(e.target.checked)}
              />
              <span>Gün dolduğunda sonraki evreye otonom geç</span>
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={ecRampMode === "linear_ramp"}
                onChange={(e) => setEcRampMode(e.target.checked ? "linear_ramp" : "step")}
              />
              <span>Yumuşak günlük rampa (EC/VPD/Işık interpolasyonu)</span>
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={autoDimmer} onChange={(e) => setAutoDimmer(e.target.checked)} />
              <span>LED Dimmer % hedefini otonom uygula</span>
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={autoClimateSync}
                onChange={(e) => setAutoClimateSync(e.target.checked)}
              />
              <span>Gündüz/Gece klima (°C) &amp; Dreo (%RH) senkronu</span>
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>Gün Doğumu/Batımı:</span>
              <input
                className="input"
                type="number"
                min={0}
                max={120}
                style={{ width: 70, padding: "4px 7px", fontSize: 12 }}
                value={sunriseMin}
                onChange={(e) => setSunriseMin(e.target.value)}
              />
              <span style={{ color: "var(--text-muted)" }}>dk</span>
            </label>
          </div>
        </div>
      </div>

      {/* Görsel Çoklu Parametre Eğri Önizlemesi (EC / VPD / Dimmer / Sıcaklık) */}
      <div className="card" style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <strong style={{ fontSize: 13.5 }}>
            Program Eğri Haritası (EC · VPD · Işık Dimmer · Reçete Yoğunluğu)
          </strong>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            Evre kutusuna tıklayarak o evreyi aşağıda düzenleyebilirsiniz
          </span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.max(1, timeline.length)}, minmax(92px, 1fr))`,
            gap: 8,
            overflowX: "auto",
          }}
        >
          {timeline.map((t) => {
            const s = t.item;
            const ecMax = Math.min(3.0, Math.max(0, Number(s.ec_max ?? 0)));
            const vpdVal = Math.min(2.0, Math.max(0, Number(s.vpd ?? 0)));
            const dimVal = Math.min(100, Math.max(0, Number(s.light_intensity ?? 0)));
            const recLen = Array.isArray(s.nutrient_recipe) ? s.nutrient_recipe.length : 0;
            const isSel = activeStage === t.key;
            const col = stageColor(t.key);
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveStage(t.key)}
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  padding: "9px 10px",
                  borderRadius: 10,
                  background: isSel ? "rgba(52,211,153,0.10)" : "var(--bg-elevated)",
                  border: isSel ? `1.5px solid ${col}` : "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  display: "grid",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                  <strong style={{ fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {t.label}
                  </strong>
                  <span style={{ fontSize: 10.5, color: col, fontWeight: 600 }}>{t.days}g</span>
                </div>
                {/* Mini Vertical Bars: EC, VPD, Dimmer */}
                <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 42, paddingTop: 4 }}>
                  <div style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", background: "rgba(255,255,255,0.04)", borderRadius: 4 }}>
                    <div
                      style={{ width: "100%", height: `${Math.round((ecMax / 2.6) * 100)}%`, background: "var(--accent-cyan)", borderRadius: 4 }}
                      title={`EC Maks: ${s.ec_max}`}
                    />
                  </div>
                  <div style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", background: "rgba(255,255,255,0.04)", borderRadius: 4 }}>
                    <div
                      style={{ width: "100%", height: `${Math.round((vpdVal / 1.7) * 100)}%`, background: "var(--accent-amber)", borderRadius: 4 }}
                      title={`VPD: ${s.vpd} kPa`}
                    />
                  </div>
                  <div style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", background: "rgba(255,255,255,0.04)", borderRadius: 4 }}>
                    <div
                      style={{ width: "100%", height: `${dimVal}%`, background: "var(--accent-green)", borderRadius: 4 }}
                      title={`Işık: %${dimVal}`}
                    />
                  </div>
                </div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)", lineHeight: 1.35 }}>
                  EC {s.ec_max} · VPD {s.vpd} · %{dimVal}
                  <br />
                  {s.day_temperature}°/{s.night_temperature}°C · {recLen > 0 ? `${recLen} besin` : "reçetesiz"}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Evre Ekleme & Gün Planlama Zaman Çizelgesi */}
      <div className="card" style={{ display: "grid", gap: 14 }}>
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10, marginBottom: 0 }}>
          <h3>
            <Calendar size={16} style={{ color: "var(--accent-green)" }} />
            Evre Planı &amp; Gün Takvimi ({enabledKeys.length} evre · {totalDays} gün)
          </h3>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {disabledDefs.length > 0 && (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select
                  className="input"
                  style={{ width: "auto", minWidth: 210 }}
                  value={addStageKey}
                  onChange={(e) => setAddStageKey(e.target.value)}
                >
                  {disabledDefs.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label} ({d.defaultDays}g)
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-sm btn-primary" onClick={handleAddPresetStage}>
                  <Plus size={13} /> Evre Ekle
                </button>
              </div>
            )}
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                className="input"
                style={{ width: 170 }}
                value={customStageName}
                onChange={(e) => setCustomStageName(e.target.value)}
                placeholder="Özel evre adı..."
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleAddCustomStage}
                disabled={!customStageName.trim()}
              >
                <Plus size={13} /> Özel Ekle
              </button>
            </div>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
          }}
        >
          {timeline.map(({ key, label, days, startDay, endDay, item }, idx) => {
            const selected = activeStage === key;
            return (
              <div
                key={key}
                onClick={() => setActiveStage(key)}
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setActiveStage(key);
                }}
                style={{
                  cursor: "pointer",
                  padding: "12px 14px",
                  display: "grid",
                  gap: 6,
                  borderColor: selected ? "rgba(52, 211, 153, 0.6)" : undefined,
                  background: selected ? "rgba(52, 211, 153, 0.09)" : "var(--bg-elevated)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: 13 }}>{label}</strong>
                  <span className={`pill ${selected ? "ok" : ""}`} style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                    Gün {startDay}–{endDay} ({days}g)
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }} className="tabular">
                  {item.day_temperature}°C / {item.night_temperature}°C · %{item.humidity} · VPD {item.vpd}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }} className="tabular">
                    pH {item.ph_min}–{item.ph_max} · EC {item.ec_min}–{item.ec_max} · {item.photoperiod}s
                  </span>
                  <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
                    {idx > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 5px" }}
                        title="Önceki sıraya taşı"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveStage(key, -1);
                        }}
                      >
                        <ArrowLeft size={11} />
                      </button>
                    )}
                    {idx < timeline.length - 1 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 5px" }}
                        title="Sonraki sıraya taşı"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveStage(key, 1);
                        }}
                      >
                        <ArrowRight size={11} />
                      </button>
                    )}
                    {enabledKeys.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 5px", color: "var(--accent-red)" }}
                        title="Bu evreyi profilden çıkar"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveStage(key);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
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
            {stageDisplayLabel(activeStage, st)} — Hedef Parametreler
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

        {/* Stage Nutrient Recipe (Multi-Part RDWC Feed Chart) */}
        <div
          style={{
            marginTop: 14,
            padding: 16,
            borderRadius: 12,
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
            display: "grid",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                <FlaskConical size={15} style={{ color: "var(--accent-green)" }} />
                <span>Bu Evrenin Otonom Besin Reçetesi (Çoklu Kanal mL/L &amp; Karışım Sırası)</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                Motor bu evrede EC düştüğünde <strong>EC Orantılı</strong> ürünleri oranlarını koruyarak sırayla basar; <strong>Takvim Bazlı</strong> katkıları (B-52, Voodoo Juice vb.) EC'den bağımsız günlük/haftalık dozlar.
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!inventoryFluids || inventoryFluids.length === 0}
              title={!inventoryFluids || inventoryFluids.length === 0 ? "Önce Besin Kataloğu → Envanterim sekmesinden ürün ekleyin" : ""}
              onClick={() => {
                const curRecipe: any[] = Array.isArray(st.nutrient_recipe) ? [...st.nutrient_recipe] : [];
                const usedIds = new Set(curRecipe.map((r) => r.fluid_id));
                const nextFluid = (inventoryFluids || []).find((f) => !usedIds.has(f.id)) || (inventoryFluids || [])[0];
                if (!nextFluid) return;
                const isBio = nextFluid.category === "biostimulant" || nextFluid.category === "conditioner";
                curRecipe.push({
                  fluid_id: nextFluid.id,
                  ml_per_l: isBio ? 1.0 : 2.0,
                  mode: isBio ? "weekly_schedule" : "ec_proportional",
                  mix_order: isBio ? 6 : 3,
                });
                updateField("nutrient_recipe", curRecipe);
              }}
            >
              <Plus size={13} /> Reçeteye Besin Ekle
            </button>
          </div>

          {!Array.isArray(st.nutrient_recipe) || st.nutrient_recipe.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: "6px 0" }}>
              Bu evre için özel besin reçetesi tanımlanmadı (Flush evresi için boş bırakabilirsiniz; diğer evrelerde envanterinizdeki A+B ve katkıları ekleyerek çoklu pompa oranlarını belirleyin).
            </div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {(st.nutrient_recipe as any[]).map((row, rIdx) => (
                <div
                  key={`${row.fluid_id}_${rIdx}`}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(180px, 2fr) minmax(110px, 0.9fr) minmax(180px, 1.4fr) minmax(160px, 1.2fr) auto",
                    gap: 8,
                    alignItems: "center",
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(255,255,255,0.02)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <select
                    className="input"
                    style={{ fontSize: 12.5 }}
                    value={row.fluid_id}
                    onChange={(e) => {
                      const next = [...(st.nutrient_recipe as any[])];
                      next[rIdx] = { ...next[rIdx], fluid_id: e.target.value };
                      updateField("nutrient_recipe", next);
                    }}
                  >
                    {(inventoryFluids || []).map((fl) => (
                      <option key={fl.id} value={fl.id}>
                        {fl.name}{fl.brand ? ` · ${fl.brand}` : ""}
                      </option>
                    ))}
                    {!(inventoryFluids || []).some((fl) => fl.id === row.fluid_id) && (
                      <option value={row.fluid_id}>{row.fluid_id}</option>
                    )}
                  </select>

                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={50}
                      step="0.1"
                      style={{ fontSize: 12.5 }}
                      value={row.ml_per_l}
                      onChange={(e) => {
                        const next = [...(st.nutrient_recipe as any[])];
                        next[rIdx] = { ...next[rIdx], ml_per_l: Math.max(0, Number(e.target.value) || 0) };
                        updateField("nutrient_recipe", next);
                      }}
                    />
                    <span style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>mL/L</span>
                  </label>

                  <select
                    className="input"
                    style={{ fontSize: 12 }}
                    value={row.mode || "ec_proportional"}
                    onChange={(e) => {
                      const next = [...(st.nutrient_recipe as any[])];
                      next[rIdx] = { ...next[rIdx], mode: e.target.value };
                      updateField("nutrient_recipe", next);
                    }}
                  >
                    <option value="ec_proportional">EC Orantılı (Ana/PK)</option>
                    <option value="daily_schedule">Günlük Takvim (Katkı)</option>
                    <option value="weekly_schedule">Haftalık Takvim (Mikrop/Enzim)</option>
                  </select>

                  <select
                    className="input"
                    style={{ fontSize: 12 }}
                    value={row.mix_order ?? 3}
                    onChange={(e) => {
                      const next = [...(st.nutrient_recipe as any[])];
                      next[rIdx] = { ...next[rIdx], mix_order: Number(e.target.value) || 3 };
                      updateField("nutrient_recipe", next);
                    }}
                  >
                    <option value={1}>1. Sıra (Silika)</option>
                    <option value={2}>2. Sıra (Cal-Mag)</option>
                    <option value={3}>3. Sıra (Part A)</option>
                    <option value={4}>4. Sıra (Part B)</option>
                    <option value={5}>5. Sıra (PK / Booster)</option>
                    <option value={6}>6. Sıra (Biyostimülan / Enzim)</option>
                  </select>

                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "var(--accent-red)" }}
                    onClick={() => {
                      const next = (st.nutrient_recipe as any[]).filter((_, i) => i !== rIdx);
                      updateField("nutrient_recipe", next);
                    }}
                    title="Reçeteden çıkar"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
