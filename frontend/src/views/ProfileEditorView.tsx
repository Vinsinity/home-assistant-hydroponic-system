import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Copy,
  Droplets,
  FlaskConical,
  Link2,
  Plus,
  Save,
  Sliders,
  Sparkles,
  Sun,
  Table2,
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
      ppfd_target: 160,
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
      ppfd_target: 220,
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
      ppfd_target: 420,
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
      ppfd_target: 650,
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
    label: "Ön Çiçeklenme / Stretch",
    short: "Ön Çiçek (Stretch)",
    defaultDays: 14,
    defaultPhoto: 12,
    defaultEnabled: false,
    defaults: {
      light_intensity: 85,
      ppfd_target: 800,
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
      ppfd_target: 950,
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
    label: "Peak Bloom (Ana Şişme)",
    short: "Peak Bloom",
    defaultDays: 28,
    defaultPhoto: 12,
    defaultEnabled: true,
    defaults: {
      light_intensity: 95,
      ppfd_target: 1050,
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
      ppfd_target: 820,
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
      light_intensity: 65,
      ppfd_target: 550,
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
      ppfd_target: 0,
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
      ppfd_target: 0,
      day_temperature: 18.0,
      night_temperature: 17.0,
      humidity: 58,
      vpd: 0.85,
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

function normalizeFromProfile(prof?: GrowProfileItem): {
  stages: Record<string, Record<string, any>>;
  order: string[];
} {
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
      ppfd_target: 600,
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
      ppfd_target: src.ppfd_target ?? fb.ppfd_target ?? 0,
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
      notes: src.notes || "",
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
  const [showTplBar, setShowTplBar] = useState<boolean>(false);
  const [showProfileSettings, setShowProfileSettings] = useState<boolean>(isNew);
  const [showAddStageBar, setShowAddStageBar] = useState<boolean>(false);
  const [workspaceTab, setWorkspaceTab] = useState<"targets" | "recipe" | "matrix">("targets");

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
      if (firstEnabled) {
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
    setShowAddStageBar(false);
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
    const base = {
      ...(stages[activeStage] || buildDefaultState().stages.veg),
      enabled: true,
      label,
      planned_days: 7,
    };
    setStages((prev) => ({ ...prev, [key]: base }));
    setStageOrder((prev) => [...prev, key]);
    setActiveStage(key);
    setCustomStageName("");
    setShowAddStageBar(false);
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

  const handleApplyTemplate = () => {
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
    setShowTplBar(false);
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

  const activeTimelineRow = timeline.find((t) => t.key === activeStage) || timeline[0];
  const activeIdx = enabledKeys.indexOf(activeStage);
  const activeRecipe: any[] = Array.isArray(st.nutrient_recipe) ? st.nutrient_recipe : [];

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
    <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14 }}>
      {/* 1. Üst Komut Çubuğu */}
      <div className="card" style={{ padding: "14px 20px", display: "grid", gap: 12 }}>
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
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 15.5 }}>
                {isNew ? "Yeni Yetiştirme Profili" : name || profile?.name || "Profil Düzenle"}
              </strong>
              <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>{profileType} · {targetMethod}</span>
              {profile?.inUse && <span className="pill ok">Aktif Döngüde</span>}
              <span className="pill">
                {enabledKeys.length} evre · {totalDays} gün
              </span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={() => setShowProfileSettings((value) => !value)} aria-expanded={showProfileSettings}>
              <Sliders size={13} /> {showProfileSettings ? "Temel Ayarları Gizle" : "Temel Ayarlar"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setShowTplBar((v) => !v)}>
              <Sparkles size={13} /> Şablondan Doldur
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!inventoryFluids || inventoryFluids.length === 0}
              title="Envanterinizdeki besinleri tüm evrelere AN kurallarına göre dağıtır"
              onClick={() => {
                const { nextStages } = buildSmartStageRecipes(enabledKeys, stages, inventoryFluids || []);
                setStages(nextStages);
              }}
            >
              <FlaskConical size={13} /> Akıllı Reçete Dağıt
            </button>
            {!isNew && profile && hasActiveCycle && !profile.inUse && onApplyToCycle && (
              <button type="button" className="btn btn-sm" onClick={() => onApplyToCycle(profile.id)}>
                <Link2 size={13} /> Döngüye Bağla
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={14} /> {saving ? "Kaydediliyor..." : isNew ? "Profili Oluştur" : "Kaydet"}
            </button>
          </div>
        </div>

        {showTplBar && (
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
              padding: "10px 12px",
              borderRadius: 8,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Hazır Uzman Şablon:</span>
            <select
              className="input"
              style={{ width: "auto", flex: 1, minWidth: 240, fontSize: 12.5 }}
              value={selectedTplId}
              onChange={(e) => setSelectedTplId(e.target.value)}
            >
              {MASTER_PROFILE_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.badge})
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm btn-primary" onClick={handleApplyTemplate}>
              Evreleri Uygula
            </button>
          </div>
        )}
      </div>

      {/* 2. Kimlik & Otonom Sürüş Politikası (Temiz 2 Sütun) */}
      {showProfileSettings && <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: 14,
        }}
      >
        <div className="card" style={{ padding: "16px 20px", display: "grid", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
            <Sliders size={15} style={{ color: "var(--accent-green)" }} />
            <span>Program Kimliği</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)", gridColumn: "1 / -1" }}>
              Profil Adı
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: Cannabis · Photoperiod (RDWC)"
                required
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
              Program Karakteri
              <select className="input" value={profileType} onChange={(e) => setProfileType(e.target.value)}>
                <option value="photoperiod">Photoperiod (18/6 → 12/12)</option>
                <option value="autoflower">Autoflower (20/4 · Oto-Evre)</option>
                <option value="propagation">Klon &amp; Genç Bitki</option>
                <option value="finishing">Bitiriş, Flush &amp; Kurutma</option>
                <option value="custom">Özel Program</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
              Hedef Sistem
              <select className="input" value={targetMethod} onChange={(e) => setTargetMethod(e.target.value)}>
                <option value="RDWC">RDWC (Sirkülasyonlu Derin Su)</option>
                <option value="DWC">DWC</option>
                <option value="Coco">Coco / Damla Sulama</option>
                <option value="Soil">Toprak / Organik</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)", gridColumn: "1 / -1" }}>
              Kısa Açıklama (Opsiyonel)
              <input
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Örn: Kademeli Stretch + Peak Bloom + 6g Flush"
              />
            </label>
          </div>
        </div>

        <div className="card" style={{ padding: "16px 20px", display: "grid", gap: 12, alignContent: "start" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
            <Zap size={15} style={{ color: "var(--accent-green)" }} />
            <span>Otonom Sürüş Direktifleri</span>
          </div>
          <div style={{ display: "grid", gap: 10, fontSize: 12.5 }}>
            <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={autoStageAdvance}
                onChange={(e) => setAutoStageAdvance(e.target.checked)}
              />
              <span>Planlanan gün dolduğunda sonraki evreye otomatik geç</span>
            </label>
            <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={ecRampMode === "linear_ramp"}
                onChange={(e) => setEcRampMode(e.target.checked ? "linear_ramp" : "step")}
              />
              <span>Günlük doğrusal rampa (EC, sıcaklık, nem ve dimmer yumuşak geçiş)</span>
            </label>
            <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={autoClimateSync}
                onChange={(e) => setAutoClimateSync(e.target.checked)}
              />
              <span>Gündüz/Gece klima (°C) ve nemlendirici (%RH) hedeflerini otomatik senkronla</span>
            </label>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={autoDimmer} onChange={(e) => setAutoDimmer(e.target.checked)} />
                <span>LED Dimmer % hedefini otonom uygula</span>
              </label>
              <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
                <span style={{ color: "var(--text-muted)" }}>Gün doğumu/batımı:</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={120}
                  style={{ width: 64, padding: "4px 8px", fontSize: 12 }}
                  value={sunriseMin}
                  onChange={(e) => setSunriseMin(e.target.value)}
                />
                <span style={{ color: "var(--text-muted)" }}>dk</span>
              </label>
            </div>
          </div>
        </div>
      </div>}

      {/* 3. Tek Birleşik Evre Zaman Çizelgesi + Seçili Evre Çalışma Alanı */}
      <div className="card" style={{ padding: "16px 20px", display: "grid", gap: 14 }}>
        {/* Zaman Çizelgesi Başlığı */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Calendar size={15} style={{ color: "var(--accent-green)" }} />
            <strong style={{ fontSize: 14 }}>
              Evre Akışı ({enabledKeys.length} evre · {totalDays} gün)
            </strong>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm ${workspaceTab === "matrix" ? "btn-primary" : ""}`}
              onClick={() => setWorkspaceTab((prev) => (prev === "matrix" ? "targets" : "matrix"))}
            >
              <Table2 size={13} />
              {workspaceTab === "matrix" ? "Evre Düzenleyiciye Dön" : "Tüm Evreleri Tabloda Gör"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setShowAddStageBar((v) => !v)}>
              <Plus size={13} /> Evre Ekle
            </button>
          </div>
        </div>

        {/* Evre Ekleme Çekmecesi (Sadece tıklandığında açılır) */}
        {showAddStageBar && (
          <div
            style={{
              display: "flex",
              gap: 10,
              alignItems: "center",
              flexWrap: "wrap",
              padding: "10px 12px",
              borderRadius: 8,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {disabledDefs.length > 0 && (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select
                  className="input"
                  style={{ width: "auto", minWidth: 200, fontSize: 12.5 }}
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
                  Hazır Evre Ekle
                </button>
              </div>
            )}
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                className="input"
                style={{ width: 180, fontSize: 12.5 }}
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
                Özel Ekle
              </button>
            </div>
          </div>
        )}

        {/* Orantılı Renkli Gün Çubuğu */}
        <div
          style={{
            display: "flex",
            height: 7,
            borderRadius: 999,
            overflow: "hidden",
            gap: 2,
            background: "rgba(255,255,255,0.06)",
          }}
        >
          {timeline.map((t) => (
            <div
              key={t.key}
              onClick={() => {
                setActiveStage(t.key);
                if (workspaceTab === "matrix") setWorkspaceTab("targets");
              }}
              style={{
                flex: t.days,
                background: stageColor(t.key),
                opacity: activeStage === t.key ? 1 : 0.45,
                cursor: "pointer",
                transition: "opacity 0.15s",
              }}
              title={`${t.label} (${t.days} gün)`}
            />
          ))}
        </div>

        {/* Tek Satır Yatay Kaydırılabilir Evre Seçici Sekmeler (Çift ızgara yerine tek temiz şerit) */}
        <div
          style={{
            display: "flex",
            gap: 8,
            overflowX: "auto",
            paddingBottom: 4,
          }}
        >
          {timeline.map((t, idx) => {
            const selected = activeStage === t.key && workspaceTab !== "matrix";
            const col = stageColor(t.key);
            const recLen = Array.isArray(t.item.nutrient_recipe) ? t.item.nutrient_recipe.length : 0;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveStage(t.key);
                  if (workspaceTab === "matrix") setWorkspaceTab("targets");
                }}
                style={{
                  flex: "1 0 148px",
                  textAlign: "left",
                  cursor: "pointer",
                  padding: "10px 12px",
                  borderRadius: 9,
                  background: selected ? "rgba(52, 211, 153, 0.10)" : "var(--bg-elevated)",
                  border: selected ? `1.5px solid ${col}` : "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  display: "grid",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-block",
                        width: 7,
                        height: 7,
                        borderRadius: 99,
                        background: col,
                        marginRight: 6,
                        verticalAlign: 1,
                      }}
                    />
                    {idx + 1}. {t.label}
                  </span>
                  <span className="tabular" style={{ fontSize: 11, color: col, fontWeight: 600, flexShrink: 0 }}>
                    {t.days}g
                  </span>
                </div>
                <div className="tabular" style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                  Gün {t.startDay}–{t.endDay} · EC {t.item.ec_max ?? 0} · %{t.item.light_intensity ?? 0}
                  {recLen > 0 ? ` · ${recLen} besin` : ""}
                </div>
              </button>
            );
          })}
        </div>

        {/* Görünüm A: Tüm Evreler Karşılaştırma Tablosu */}
        {workspaceTab === "matrix" ? (
          <div
            style={{
              overflowX: "auto",
              borderRadius: 10,
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-elevated)",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, whiteSpace: "nowrap" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)", color: "var(--text-muted)", fontSize: 11, textAlign: "left" }}>
                  <th style={{ padding: "9px 12px" }}>Evre</th>
                  <th style={{ padding: "9px 10px" }}>Gün Planı</th>
                  <th style={{ padding: "9px 10px" }}>Işık / Dimmer</th>
                  <th style={{ padding: "9px 10px" }}>Gündüz / Gece</th>
                  <th style={{ padding: "9px 10px" }}>Nem &amp; VPD</th>
                  <th style={{ padding: "9px 10px" }}>CO₂</th>
                  <th style={{ padding: "9px 10px" }}>pH</th>
                  <th style={{ padding: "9px 10px" }}>EC Hedefi</th>
                  <th style={{ padding: "9px 12px", textAlign: "right" }}>Reçete</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {timeline.map((t) => {
                  const recLen = Array.isArray(t.item.nutrient_recipe) ? t.item.nutrient_recipe.length : 0;
                  return (
                    <tr
                      key={t.key}
                      onClick={() => {
                        setActiveStage(t.key);
                        setWorkspaceTab("targets");
                      }}
                      style={{
                        cursor: "pointer",
                        borderBottom: "1px solid rgba(255,255,255,0.04)",
                        background: activeStage === t.key ? "rgba(52,211,153,0.06)" : "transparent",
                      }}
                    >
                      <td style={{ padding: "9px 12px", fontWeight: 600 }}>
                        <span
                          style={{
                            display: "inline-block",
                            width: 8,
                            height: 8,
                            borderRadius: 99,
                            background: stageColor(t.key),
                            marginRight: 8,
                          }}
                        />
                        {t.label}
                      </td>
                      <td style={{ padding: "9px 10px", color: "var(--text-secondary)" }}>
                        Gün {t.startDay}–{t.endDay} ({t.days}g)
                      </td>
                      <td style={{ padding: "9px 10px" }}>
                        {t.item.photoperiod}s · %{t.item.light_intensity}
                        {Number(t.item.ppfd_target) > 0 ? ` (${t.item.ppfd_target} PPFD)` : ""}
                      </td>
                      <td style={{ padding: "9px 10px" }}>
                        {t.item.day_temperature}°C / {t.item.night_temperature}°C
                      </td>
                      <td style={{ padding: "9px 10px" }}>
                        %{t.item.humidity} · {t.item.vpd} kPa
                      </td>
                      <td style={{ padding: "9px 10px" }}>{t.item.co2} ppm</td>
                      <td style={{ padding: "9px 10px" }}>
                        {t.item.ph_min} – {t.item.ph_max}
                      </td>
                      <td style={{ padding: "9px 10px", color: "var(--accent-cyan)", fontWeight: 600 }}>
                        {t.item.ec_min} – {t.item.ec_max} mS
                      </td>
                      <td style={{ padding: "9px 12px", textAlign: "right" }}>
                        {recLen > 0 ? (
                          <span className="pill ok" style={{ fontSize: 10.5 }}>
                            {recLen} besin
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>Sade Su</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Görünüm B: Seçili Evre Odaklı Çalışma Alanı */
          <div
            style={{
              borderTop: "1px solid var(--border-subtle)",
              paddingTop: 14,
              display: "grid",
              gap: 14,
            }}
          >
            {/* Seçili Evre Üst Çubuğu: Alt Sekmeler + Sıralama / Silme */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 14.5 }}>
                  {stageDisplayLabel(activeStage, st)}
                </strong>
                {activeTimelineRow && (
                  <span className="pill" style={{ fontSize: 11 }}>
                    Gün {activeTimelineRow.startDay}–{activeTimelineRow.endDay} ({activeTimelineRow.days} gün)
                  </span>
                )}
                <div
                  style={{
                    display: "inline-flex",
                    padding: 3,
                    borderRadius: 8,
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    gap: 3,
                  }}
                >
                  <button
                    type="button"
                    className={`btn btn-sm ${workspaceTab === "targets" ? "btn-primary" : ""}`}
                    style={{ border: "none" }}
                    onClick={() => setWorkspaceTab("targets")}
                  >
                    <Thermometer size={12} /> İklim, Su &amp; Işık Hedefleri
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${workspaceTab === "recipe" ? "btn-primary" : ""}`}
                    style={{ border: "none" }}
                    onClick={() => setWorkspaceTab("recipe")}
                  >
                    <FlaskConical size={12} /> Besin Reçetesi ({activeRecipe.length})
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={activeIdx <= 0}
                  title="Bu evreyi bir önceki sıraya taşı"
                  onClick={() => moveStage(activeStage, -1)}
                >
                  <ArrowLeft size={12} /> Öne Al
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={activeIdx < 0 || activeIdx >= enabledKeys.length - 1}
                  title="Bu evreyi bir sonraki sıraya taşı"
                  onClick={() => moveStage(activeStage, 1)}
                >
                  Sona Al <ArrowRight size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleCopyStageToAll}
                  title="İklim ve su hedeflerini diğer tüm evrelere kopyala"
                >
                  <Copy size={12} /> Tümüne Kopyala
                </button>
                {enabledKeys.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "var(--accent-red)" }}
                    onClick={() => handleRemoveStage(activeStage)}
                    title="Bu evreyi profilden çıkar"
                  >
                    <Trash2 size={12} /> Evreyi Çıkar
                  </button>
                )}
              </div>
            </div>

            {workspaceTab === "targets" ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))",
                  gap: 14,
                }}
              >
                {/* Kart 1: İklim */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 10,
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    display: "grid",
                    gap: 12,
                    alignContent: "start",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13 }}>
                    <Thermometer size={14} style={{ color: "var(--accent-amber)" }} />
                    <span>İklim, VPD &amp; CO₂</span>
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
                      Hesaplanan teorik VPD:{" "}
                      <strong style={{ color: "var(--accent-cyan)" }}>{estimatedVpd} kPa</strong>
                    </div>
                  )}
                </div>

                {/* Kart 2: Su & Dozaj */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 10,
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    display: "grid",
                    gap: 12,
                    alignContent: "start",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13 }}>
                    <Droplets size={14} style={{ color: "var(--accent-cyan)" }} />
                    <span>RDWC Su, pH / EC &amp; Oksijen</span>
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
                      Min. DO (mg/L)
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

                {/* Kart 3: Aydınlatma & Evre Süresi */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 10,
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    display: "grid",
                    gap: 12,
                    alignContent: "start",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13 }}>
                    <Sun size={14} style={{ color: "var(--accent-green)" }} />
                    <span>Aydınlatma, PPFD &amp; Süre</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)", gridColumn: "1 / -1" }}>
                      Evre Görünen Adı
                      <input
                        className="input"
                        value={st.label ?? stageDisplayLabel(activeStage, st)}
                        onChange={(e) => updateField("label", e.target.value)}
                      />
                    </label>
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
                    <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                      LED Dimmer (%)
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
                    <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
                      Hedef PPFD (µmol/m²/s)
                      <input
                        className="input"
                        type="number"
                        min={0}
                        max={2500}
                        step="25"
                        value={st.ppfd_target ?? 0}
                        onChange={(e) => updateField("ppfd_target", Math.max(0, Number(e.target.value) || 0))}
                      />
                    </label>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    Karanlık süresi: <strong>{Math.max(0, 24 - Number(st.photoperiod ?? 18))} saat</strong>
                  </div>
                </div>
              </div>
            ) : (
              /* Sekme 2: Bu Evrenin Otonom Besin Reçetesi (Temiz Tablo Düzeni) */
              <div
                style={{
                  padding: 16,
                  borderRadius: 10,
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  display: "grid",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>
                      {stageDisplayLabel(activeStage, st)} — Çoklu Kanal Besin Reçetesi
                    </strong>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                      EC düştüğünde <strong>EC Orantılı</strong> ürünler karıştırma sırasıyla dozlanır; <strong>Takvim</strong> ürünleri günlük/haftalık eklenir.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={!inventoryFluids || inventoryFluids.length === 0}
                    onClick={() => {
                      const curRecipe: any[] = Array.isArray(st.nutrient_recipe) ? [...st.nutrient_recipe] : [];
                      const usedIds = new Set(curRecipe.map((r) => r.fluid_id));
                      const nextFluid =
                        (inventoryFluids || []).find((f) => !usedIds.has(f.id)) || (inventoryFluids || [])[0];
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
                    <Plus size={13} /> Ürün Ekle
                  </button>
                </div>

                {activeRecipe.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: "8px 0" }}>
                    Bu evrede besin tanımlı değil (Flush, Karanlık veya Kurutma evreleri sade su ile çalışır).
                  </div>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--border-subtle)", color: "var(--text-muted)", fontSize: 11, textAlign: "left" }}>
                          <th style={{ padding: "6px 8px" }}>Envanter Ürünü</th>
                          <th style={{ padding: "6px 8px", width: 130 }}>Dozaj (mL/L)</th>
                          <th style={{ padding: "6px 8px", width: 220 }}>Çalışma Modu</th>
                          <th style={{ padding: "6px 8px", width: 190 }}>Karışım Sırası</th>
                          <th style={{ padding: "6px 8px", width: 44 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {activeRecipe.map((row, rIdx) => (
                          <tr key={`${row.fluid_id}_${rIdx}`} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                            <td style={{ padding: "6px 8px" }}>
                              <select
                                className="input"
                                style={{ fontSize: 12.5 }}
                                value={row.fluid_id}
                                onChange={(e) => {
                                  const next = [...activeRecipe];
                                  next[rIdx] = { ...next[rIdx], fluid_id: e.target.value };
                                  updateField("nutrient_recipe", next);
                                }}
                              >
                                {(inventoryFluids || []).map((fl) => (
                                  <option key={fl.id} value={fl.id}>
                                    {fl.name}
                                    {fl.brand ? ` · ${fl.brand}` : ""}
                                  </option>
                                ))}
                                {!(inventoryFluids || []).some((fl) => fl.id === row.fluid_id) && (
                                  <option value={row.fluid_id}>{row.fluid_id}</option>
                                )}
                              </select>
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              <input
                                className="input tabular"
                                type="number"
                                min={0}
                                max={50}
                                step="0.1"
                                style={{ fontSize: 12.5 }}
                                value={row.ml_per_l}
                                onChange={(e) => {
                                  const next = [...activeRecipe];
                                  next[rIdx] = {
                                    ...next[rIdx],
                                    ml_per_l: Math.max(0, Number(e.target.value) || 0),
                                  };
                                  updateField("nutrient_recipe", next);
                                }}
                              />
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              <select
                                className="input"
                                style={{ fontSize: 12 }}
                                value={row.mode || "ec_proportional"}
                                onChange={(e) => {
                                  const next = [...activeRecipe];
                                  next[rIdx] = { ...next[rIdx], mode: e.target.value };
                                  updateField("nutrient_recipe", next);
                                }}
                              >
                                <option value="ec_proportional">EC Orantılı (Ana / PK)</option>
                                <option value="daily_schedule">Günlük Takvim</option>
                                <option value="weekly_schedule">Haftalık Takvim</option>
                              </select>
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              <select
                                className="input"
                                style={{ fontSize: 12 }}
                                value={row.mix_order ?? 3}
                                onChange={(e) => {
                                  const next = [...activeRecipe];
                                  next[rIdx] = { ...next[rIdx], mix_order: Number(e.target.value) || 3 };
                                  updateField("nutrient_recipe", next);
                                }}
                              >
                                <option value={1}>1. Sıra (Silika)</option>
                                <option value={2}>2. Sıra (Cal-Mag)</option>
                                <option value={3}>3. Sıra (Part A)</option>
                                <option value={4}>4. Sıra (Part B)</option>
                                <option value={5}>5. Sıra (PK / Booster)</option>
                                <option value={6}>6. Sıra (Mikrop / Enzim)</option>
                              </select>
                            </td>
                            <td style={{ padding: "6px 8px", textAlign: "right" }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ color: "var(--accent-red)" }}
                                onClick={() => {
                                  const next = activeRecipe.filter((_, i) => i !== rIdx);
                                  updateField("nutrient_recipe", next);
                                }}
                                title="Reçeteden çıkar"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
