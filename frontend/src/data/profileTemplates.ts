export interface MasterProfileTemplate {
  id: string;
  title: string;
  badge: string;
  subtitle: string;
  profile_type: "photoperiod" | "autoflower" | "propagation" | "finishing" | "custom";
  target_method: string;
  automation_policy: {
    auto_stage_advance: boolean;
    ec_ramp_mode: "step" | "linear_ramp";
    auto_dimmer_control: boolean;
    sunrise_sunset_minutes: number;
    auto_climate_setpoints: boolean;
  };
  stage_order: string[];
  stages: Record<string, Record<string, any>>;
}

export function stageColor(key: string): string {
  const k = key.toLowerCase();
  if (k.includes("clone") || k.includes("klon")) return "#38bdf8";
  if (k.includes("germ")) return "#94a3b8";
  if (k.includes("early_veg") || k.includes("fide")) return "#4ade80";
  if (k === "veg" || k.includes("veg")) return "#10b981";
  if (k.includes("pre_flower") || k.includes("stretch")) return "#facc15";
  if (k.includes("early_bloom")) return "#fb923c";
  if (k === "bloom" || k.includes("peak")) return "#f97316";
  if (k.includes("late_bloom") || k.includes("ripen")) return "#ec4899";
  if (k.includes("flush")) return "#06b6d4";
  if (k.includes("dark")) return "#6366f1";
  if (k.includes("dry") || k.includes("harvest")) return "#a855f7";
  return "#34d399";
}

export const PROFILE_TYPE_LABELS: Record<string, string> = {
  photoperiod: "Photoperiod",
  autoflower: "Autoflower · Oto-Evre",
  propagation: "Klon & Genç Bitki",
  finishing: "Bitiriş, Flush & Kurutma",
  custom: "Özel Program",
};

export const MASTER_PROFILE_TEMPLATES: MasterProfileTemplate[] = [
  {
    id: "tpl_photo_grandmaster_rdwc",
    title: "Photoperiod · Grand Master RDWC",
    badge: "9 Evre · 98 Gün",
    subtitle: "Kademeli Stretch, Erken/Peak/Ripen Bloom, CO₂ 1200 ppm, yumuşak EC rampası ve tam otonom dimmer/iklim.",
    profile_type: "photoperiod",
    target_method: "RDWC",
    automation_policy: {
      auto_stage_advance: false,
      ec_ramp_mode: "linear_ramp",
      auto_dimmer_control: true,
      sunrise_sunset_minutes: 25,
      auto_climate_setpoints: true,
    },
    stage_order: [
      "germination",
      "early_veg",
      "veg",
      "pre_flower",
      "early_bloom",
      "bloom",
      "late_bloom",
      "flush",
      "darkness",
    ],
    stages: {
      germination: {
        enabled: true, label: "Çimlenme", planned_days: 5, photoperiod: 18, light_intensity: 30, ppfd_target: 220,
        day_temperature: 25.0, night_temperature: 22.0, humidity: 74, vpd: 0.72, co2: 450,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.3, ec_max: 0.6, water_temperature: 20.5, do_minimum: 7.0,
      },
      early_veg: {
        enabled: true, label: "Erken Veg", planned_days: 10, photoperiod: 18, light_intensity: 50, ppfd_target: 420,
        day_temperature: 25.5, night_temperature: 21.5, humidity: 66, vpd: 0.92, co2: 650,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.8, ec_max: 1.2, water_temperature: 20.0, do_minimum: 7.0,
      },
      veg: {
        enabled: true, label: "Ana Veg", planned_days: 21, photoperiod: 18, light_intensity: 75, ppfd_target: 650,
        day_temperature: 25.5, night_temperature: 21.0, humidity: 60, vpd: 1.12, co2: 850,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.3, ec_max: 1.7, water_temperature: 19.5, do_minimum: 7.5,
      },
      pre_flower: {
        enabled: true, label: "Ön Çiçek (Stretch)", planned_days: 14, photoperiod: 12, light_intensity: 85, ppfd_target: 800,
        day_temperature: 25.0, night_temperature: 21.0, humidity: 56, vpd: 1.22, co2: 1000,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.6, ec_max: 1.9, water_temperature: 19.5, do_minimum: 7.5,
      },
      early_bloom: {
        enabled: true, label: "Erken Bloom", planned_days: 14, photoperiod: 12, light_intensity: 95, ppfd_target: 950,
        day_temperature: 24.5, night_temperature: 20.0, humidity: 52, vpd: 1.30, co2: 1150,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.8, ec_max: 2.1, water_temperature: 19.0, do_minimum: 8.0,
      },
      bloom: {
        enabled: true, label: "Peak Bloom", planned_days: 14, photoperiod: 12, light_intensity: 100, ppfd_target: 1050,
        day_temperature: 24.0, night_temperature: 19.5, humidity: 48, vpd: 1.38, co2: 1200,
        ph_min: 5.8, ph_max: 6.2, ec_min: 2.0, ec_max: 2.3, water_temperature: 19.0, do_minimum: 8.0,
      },
      late_bloom: {
        enabled: true, label: "Geç Bloom (Overdrive)", planned_days: 12, photoperiod: 12, light_intensity: 85, ppfd_target: 850,
        day_temperature: 22.5, night_temperature: 18.0, humidity: 44, vpd: 1.45, co2: 800,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.5, ec_max: 1.9, water_temperature: 18.5, do_minimum: 8.0,
      },
      flush: {
        enabled: true, label: "Flush (Temizlik)", planned_days: 6, photoperiod: 12, light_intensity: 65, ppfd_target: 600,
        day_temperature: 21.0, night_temperature: 17.5, humidity: 44, vpd: 1.40, co2: 450,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.1, ec_max: 0.35, water_temperature: 18.5, do_minimum: 8.0,
      },
      darkness: {
        enabled: true, label: "48s Karanlık", planned_days: 2, photoperiod: 0, light_intensity: 0, ppfd_target: 0,
        day_temperature: 18.5, night_temperature: 17.0, humidity: 45, vpd: 1.15, co2: 420,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.0, ec_max: 0.2, water_temperature: 18.0, do_minimum: 7.5,
      },
    },
  },
  {
    id: "tpl_auto_rdwc_75",
    title: "Autoflower · Hızlı RDWC 20/4",
    badge: "7 Evre · 75 Gün · Oto-Evre",
    subtitle: "Autoflower kök yanmasını önleyen kontrollü EC tavanı (1.8 mS), 20/4 ışık rejimi ve gün bazlı tam otonom evre geçişi.",
    profile_type: "autoflower",
    target_method: "RDWC",
    automation_policy: {
      auto_stage_advance: true,
      ec_ramp_mode: "linear_ramp",
      auto_dimmer_control: true,
      sunrise_sunset_minutes: 30,
      auto_climate_setpoints: true,
    },
    stage_order: ["germination", "early_veg", "veg", "pre_flower", "bloom", "late_bloom", "flush"],
    stages: {
      germination: {
        enabled: true, label: "Çimlenme", planned_days: 5, photoperiod: 20, light_intensity: 30, ppfd_target: 220,
        day_temperature: 25.0, night_temperature: 22.0, humidity: 74, vpd: 0.72, co2: 450,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.3, ec_max: 0.5, water_temperature: 20.5, do_minimum: 7.0,
      },
      early_veg: {
        enabled: true, label: "Fide / Erken Veg", planned_days: 10, photoperiod: 20, light_intensity: 45, ppfd_target: 380,
        day_temperature: 25.0, night_temperature: 21.5, humidity: 66, vpd: 0.90, co2: 600,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.6, ec_max: 0.9, water_temperature: 20.0, do_minimum: 7.0,
      },
      veg: {
        enabled: true, label: "Hızlı Oto-Veg", planned_days: 12, photoperiod: 20, light_intensity: 65, ppfd_target: 550,
        day_temperature: 25.0, night_temperature: 21.0, humidity: 60, vpd: 1.08, co2: 750,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.0, ec_max: 1.35, water_temperature: 19.5, do_minimum: 7.5,
      },
      pre_flower: {
        enabled: true, label: "Oto-Stretch", planned_days: 10, photoperiod: 20, light_intensity: 80, ppfd_target: 700,
        day_temperature: 24.5, night_temperature: 20.5, humidity: 55, vpd: 1.20, co2: 900,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.25, ec_max: 1.55, water_temperature: 19.5, do_minimum: 7.5,
      },
      bloom: {
        enabled: true, label: "Peak Oto-Bloom", planned_days: 21, photoperiod: 20, light_intensity: 90, ppfd_target: 820,
        day_temperature: 24.0, night_temperature: 19.5, humidity: 48, vpd: 1.35, co2: 1000,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.4, ec_max: 1.8, water_temperature: 19.0, do_minimum: 8.0,
      },
      late_bloom: {
        enabled: true, label: "Olgunlaşma (Ripen)", planned_days: 11, photoperiod: 18, light_intensity: 75, ppfd_target: 680,
        day_temperature: 22.5, night_temperature: 18.0, humidity: 44, vpd: 1.42, co2: 650,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.1, ec_max: 1.45, water_temperature: 18.5, do_minimum: 8.0,
      },
      flush: {
        enabled: true, label: "Flush", planned_days: 6, photoperiod: 18, light_intensity: 55, ppfd_target: 450,
        day_temperature: 21.0, night_temperature: 17.5, humidity: 44, vpd: 1.38, co2: 450,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.1, ec_max: 0.3, water_temperature: 18.5, do_minimum: 8.0,
      },
    },
  },
  {
    id: "tpl_indica_dense_resin",
    title: "Indica Dominant · Yoğun Reçine & Küf Korumalı",
    badge: "8 Evre · 88 Gün",
    subtitle: "Sıkı sömekli Indica'lar için düşük geç-bloom nemi (%42 RH), soğuk gece terpen şoku (17.5°C) ve yüksek EC besleme.",
    profile_type: "photoperiod",
    target_method: "RDWC",
    automation_policy: {
      auto_stage_advance: false,
      ec_ramp_mode: "linear_ramp",
      auto_dimmer_control: true,
      sunrise_sunset_minutes: 20,
      auto_climate_setpoints: true,
    },
    stage_order: ["germination", "early_veg", "veg", "pre_flower", "early_bloom", "bloom", "late_bloom", "flush"],
    stages: {
      germination: {
        enabled: true, label: "Çimlenme", planned_days: 5, photoperiod: 18, light_intensity: 30, ppfd_target: 220,
        day_temperature: 24.5, night_temperature: 21.5, humidity: 72, vpd: 0.75, co2: 450,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.4, ec_max: 0.7, water_temperature: 20.0, do_minimum: 7.0,
      },
      early_veg: {
        enabled: true, label: "Erken Veg", planned_days: 10, photoperiod: 18, light_intensity: 55, ppfd_target: 450,
        day_temperature: 25.0, night_temperature: 21.0, humidity: 64, vpd: 0.95, co2: 650,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.9, ec_max: 1.3, water_temperature: 19.5, do_minimum: 7.5,
      },
      veg: {
        enabled: true, label: "Kompakt Veg", planned_days: 21, photoperiod: 18, light_intensity: 80, ppfd_target: 680,
        day_temperature: 25.0, night_temperature: 20.5, humidity: 58, vpd: 1.15, co2: 850,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.4, ec_max: 1.8, water_temperature: 19.5, do_minimum: 7.5,
      },
      pre_flower: {
        enabled: true, label: "Kısa Stretch", planned_days: 10, photoperiod: 12, light_intensity: 85, ppfd_target: 820,
        day_temperature: 24.5, night_temperature: 20.5, humidity: 52, vpd: 1.28, co2: 1000,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.6, ec_max: 2.0, water_temperature: 19.0, do_minimum: 8.0,
      },
      early_bloom: {
        enabled: true, label: "Erken Bloom", planned_days: 12, photoperiod: 12, light_intensity: 95, ppfd_target: 950,
        day_temperature: 24.0, night_temperature: 19.5, humidity: 48, vpd: 1.38, co2: 1150,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.8, ec_max: 2.15, water_temperature: 19.0, do_minimum: 8.0,
      },
      bloom: {
        enabled: true, label: "Yoğun Sömek (Peak)", planned_days: 14, photoperiod: 12, light_intensity: 100, ppfd_target: 1050,
        day_temperature: 23.5, night_temperature: 18.5, humidity: 44, vpd: 1.46, co2: 1200,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.9, ec_max: 2.25, water_temperature: 18.5, do_minimum: 8.0,
      },
      late_bloom: {
        enabled: true, label: "Soğuk Reçine / Ripen", planned_days: 10, photoperiod: 12, light_intensity: 80, ppfd_target: 800,
        day_temperature: 21.5, night_temperature: 17.5, humidity: 42, vpd: 1.50, co2: 700,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.4, ec_max: 1.75, water_temperature: 18.0, do_minimum: 8.5,
      },
      flush: {
        enabled: true, label: "Flush", planned_days: 6, photoperiod: 12, light_intensity: 60, ppfd_target: 550,
        day_temperature: 20.5, night_temperature: 17.0, humidity: 42, vpd: 1.45, co2: 450,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.1, ec_max: 0.3, water_temperature: 18.0, do_minimum: 8.5,
      },
    },
  },
  {
    id: "tpl_sativa_stretch_control",
    title: "Sativa / Haze · Uzun Çiçek & Stretch Kontrolü",
    badge: "8 Evre · 112 Gün",
    subtitle: "Kısa veg (16g), düşük gündüz-gece farkı ile boğum kontrolü, 77 günlük 4 kademeli çiçeklenme ve son 2 hafta 11/13 olgunlaştırma.",
    profile_type: "photoperiod",
    target_method: "RDWC",
    automation_policy: {
      auto_stage_advance: false,
      ec_ramp_mode: "linear_ramp",
      auto_dimmer_control: true,
      sunrise_sunset_minutes: 30,
      auto_climate_setpoints: true,
    },
    stage_order: ["germination", "early_veg", "veg", "pre_flower", "early_bloom", "bloom", "late_bloom", "flush"],
    stages: {
      germination: {
        enabled: true, label: "Çimlenme", planned_days: 5, photoperiod: 18, light_intensity: 30, ppfd_target: 240,
        day_temperature: 25.5, night_temperature: 23.0, humidity: 72, vpd: 0.78, co2: 450,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.3, ec_max: 0.6, water_temperature: 20.5, do_minimum: 7.0,
      },
      early_veg: {
        enabled: true, label: "Erken Veg", planned_days: 8, photoperiod: 18, light_intensity: 55, ppfd_target: 450,
        day_temperature: 26.0, night_temperature: 23.5, humidity: 65, vpd: 0.98, co2: 650,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.7, ec_max: 1.1, water_temperature: 20.0, do_minimum: 7.0,
      },
      veg: {
        enabled: true, label: "Kısa Veg (SCROG)", planned_days: 14, photoperiod: 18, light_intensity: 75, ppfd_target: 680,
        day_temperature: 26.0, night_temperature: 23.5, humidity: 60, vpd: 1.15, co2: 850,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.1, ec_max: 1.5, water_temperature: 19.5, do_minimum: 7.5,
      },
      pre_flower: {
        enabled: true, label: "Agresif Stretch Kontrolü", planned_days: 18, photoperiod: 12, light_intensity: 90, ppfd_target: 850,
        day_temperature: 25.0, night_temperature: 23.5, humidity: 56, vpd: 1.22, co2: 1050,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.4, ec_max: 1.7, water_temperature: 19.5, do_minimum: 7.5,
      },
      early_bloom: {
        enabled: true, label: "Erken Sativa Bloom", planned_days: 21, photoperiod: 12, light_intensity: 100, ppfd_target: 1000,
        day_temperature: 25.5, night_temperature: 21.5, humidity: 52, vpd: 1.32, co2: 1200,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.5, ec_max: 1.85, water_temperature: 19.0, do_minimum: 8.0,
      },
      bloom: {
        enabled: true, label: "Ana Sativa Bloom", planned_days: 24, photoperiod: 12, light_intensity: 100, ppfd_target: 1100,
        day_temperature: 25.0, night_temperature: 20.5, humidity: 48, vpd: 1.40, co2: 1200,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.6, ec_max: 1.95, water_temperature: 19.0, do_minimum: 8.0,
      },
      late_bloom: {
        enabled: true, label: "11/13 Tropikal Olgunlaşma", planned_days: 15, photoperiod: 11, light_intensity: 85, ppfd_target: 820,
        day_temperature: 23.5, night_temperature: 19.0, humidity: 45, vpd: 1.45, co2: 750,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.2, ec_max: 1.55, water_temperature: 18.5, do_minimum: 8.0,
      },
      flush: {
        enabled: true, label: "Flush", planned_days: 7, photoperiod: 11, light_intensity: 60, ppfd_target: 550,
        day_temperature: 22.0, night_temperature: 18.5, humidity: 45, vpd: 1.40, co2: 450,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.1, ec_max: 0.3, water_temperature: 18.5, do_minimum: 8.0,
      },
    },
  },
  {
    id: "tpl_clone_propagation_28",
    title: "Klon Köklendirme & Genç Bitki Hazırlık",
    badge: "4 Evre · 28 Gün",
    subtitle: "Yüksek nem (%80→%62), düşük ışık (%25→%70) ve hassas EC (0.4→1.4) ile klondan RDWC transferine hazırlık.",
    profile_type: "propagation",
    target_method: "RDWC",
    automation_policy: {
      auto_stage_advance: true,
      ec_ramp_mode: "linear_ramp",
      auto_dimmer_control: true,
      sunrise_sunset_minutes: 15,
      auto_climate_setpoints: true,
    },
    stage_order: ["clone", "germination", "early_veg", "veg"],
    stages: {
      clone: {
        enabled: true, label: "Kesim & Kallus (Kubbe)", planned_days: 7, photoperiod: 18, light_intensity: 25, ppfd_target: 150,
        day_temperature: 25.0, night_temperature: 23.0, humidity: 80, vpd: 0.58, co2: 450,
        ph_min: 5.5, ph_max: 5.9, ec_min: 0.3, ec_max: 0.5, water_temperature: 21.0, do_minimum: 7.5,
      },
      germination: {
        enabled: true, label: "Kök Ucu Çıkışı", planned_days: 7, photoperiod: 18, light_intensity: 35, ppfd_target: 250,
        day_temperature: 25.0, night_temperature: 22.5, humidity: 74, vpd: 0.72, co2: 500,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.5, ec_max: 0.8, water_temperature: 20.5, do_minimum: 7.5,
      },
      early_veg: {
        enabled: true, label: "Sertleştirme (Hardening)", planned_days: 7, photoperiod: 18, light_intensity: 55, ppfd_target: 400,
        day_temperature: 25.0, night_temperature: 21.5, humidity: 66, vpd: 0.92, co2: 650,
        ph_min: 5.6, ph_max: 6.0, ec_min: 0.8, ec_max: 1.15, water_temperature: 20.0, do_minimum: 7.5,
      },
      veg: {
        enabled: true, label: "Ana Tank Transfer Hazır", planned_days: 7, photoperiod: 18, light_intensity: 70, ppfd_target: 550,
        day_temperature: 25.0, night_temperature: 21.0, humidity: 60, vpd: 1.10, co2: 800,
        ph_min: 5.7, ph_max: 6.1, ec_min: 1.2, ec_max: 1.5, water_temperature: 19.5, do_minimum: 7.5,
      },
    },
  },
  {
    id: "tpl_finishing_flush_cure_26",
    title: "Bitiriş, Ripening, Flush & 60/60 Kurutma",
    badge: "4 Evre · 26 Gün",
    subtitle: "Son 26 gün protokolü: Overdrive olgunlaştırma, Flawless Flush, 48s soğuk karanlık ve 16°C / %58 RH yavaş kurutma.",
    profile_type: "finishing",
    target_method: "RDWC",
    automation_policy: {
      auto_stage_advance: true,
      ec_ramp_mode: "step",
      auto_dimmer_control: true,
      sunrise_sunset_minutes: 20,
      auto_climate_setpoints: true,
    },
    stage_order: ["late_bloom", "flush", "darkness", "drying"],
    stages: {
      late_bloom: {
        enabled: true, label: "Overdrive & Terpen Yoğunlaştırma", planned_days: 10, photoperiod: 12, light_intensity: 85, ppfd_target: 820,
        day_temperature: 22.0, night_temperature: 17.5, humidity: 44, vpd: 1.45, co2: 700,
        ph_min: 5.8, ph_max: 6.2, ec_min: 1.4, ec_max: 1.8, water_temperature: 18.5, do_minimum: 8.0,
      },
      flush: {
        enabled: true, label: "Flawless Flush", planned_days: 7, photoperiod: 12, light_intensity: 60, ppfd_target: 520,
        day_temperature: 20.5, night_temperature: 17.0, humidity: 44, vpd: 1.38, co2: 450,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.05, ec_max: 0.3, water_temperature: 18.0, do_minimum: 8.0,
      },
      darkness: {
        enabled: true, label: "48s Soğuk Karanlık", planned_days: 2, photoperiod: 0, light_intensity: 0, ppfd_target: 0,
        day_temperature: 18.0, night_temperature: 16.5, humidity: 46, vpd: 1.10, co2: 420,
        ph_min: 5.7, ph_max: 6.1, ec_min: 0.0, ec_max: 0.2, water_temperature: 17.5, do_minimum: 7.5,
      },
      drying: {
        enabled: true, label: "60/60 Yavaş Kurutma", planned_days: 7, photoperiod: 0, light_intensity: 0, ppfd_target: 0,
        day_temperature: 16.0, night_temperature: 16.0, humidity: 58, vpd: 0.76, co2: 420,
        ph_min: 0.0, ph_max: 0.0, ec_min: 0.0, ec_max: 0.0, water_temperature: 18.0, do_minimum: 0.0,
      },
    },
  },
];

export function buildSmartStageRecipes(
  enabledStageKeys: string[],
  currentStages: Record<string, Record<string, any>>,
  inventoryFluids: Array<{ id: string; name: string; brand?: string; phase?: string; category?: string }>
): { nextStages: Record<string, Record<string, any>>; populatedCount: number } {
  const validFluids = inventoryFluids.filter(
    (f) => f.id !== "ph_up" && f.id !== "ph_down" && !f.name.startsWith("nut_")
  );

  const findBy = (pred: (f: typeof validFluids[number], low: string) => boolean) =>
    validFluids.filter((f) => pred(f, `${f.name} ${f.category || ""} ${f.phase || ""}`.toLowerCase()));

  const silica = findBy((_, s) => s.includes("rhino") || s.includes("silic"))[0];
  const calmag = findBy((_, s) => s.includes("cal mag") || s.includes("cal-mag") || s.includes("calmag"))[0];
  const growBases = findBy((f, s) => (f.category === "base" || s.includes("grow")) && (s.includes("grow") || f.phase === "veg"));
  const bloomBases = findBy((f, s) => (f.category === "base" || s.includes("bloom")) && (s.includes("bloom") || f.phase === "bloom"));
  const genericBases = findBy((f) => f.category === "base");

  const microbes = findBy((_, s) => s.includes("voodoo") || s.includes("piranha") || s.includes("tarantula"));
  const b52 = findBy((_, s) => s.includes("b-52") || s.includes("b52"))[0];
  const ignitor = findBy((_, s) => s.includes("ignitor"))[0];
  const bigBud = findBy((_, s) => s.includes("big bud"))[0];
  const overdrive = findBy((_, s) => s.includes("overdrive"))[0];
  const budCandy = findBy((_, s) => s.includes("candy"))[0];
  const budFactor = findBy((_, s) => s.includes("factor x"))[0];
  const nirvana = findBy((_, s) => s.includes("nirvana"))[0];
  const sensizym = findBy((_, s) => s.includes("sensizym") || s.includes("zym") || s.includes("enzym"))[0];
  const flushCleaner = findBy((f, s) => f.category === "cleaner" || s.includes("flawless") || s.includes("flush"))[0];

  const nextStages: Record<string, Record<string, any>> = { ...currentStages };
  let populatedCount = 0;

  for (const key of enabledStageKeys) {
    const st = { ...(nextStages[key] || {}) };
    const k = key.toLowerCase();
    const rec: Array<{ fluid_id: string; ml_per_l: number; mode: string; mix_order: number }> = [];
    const add = (item: typeof validFluids[number] | undefined, ml: number, mode: "ec_proportional" | "daily_schedule" | "weekly_schedule", order: number) => {
      if (!item || ml <= 0) return;
      if (!rec.some((r) => r.fluid_id === item.id)) {
        rec.push({ fluid_id: item.id, ml_per_l: ml, mode, mix_order: order });
      }
    };

    if (k.includes("dark") || k.includes("dry") || k.includes("harvest")) {
      st.nutrient_recipe = [];
      nextStages[key] = st;
      continue;
    }

    if (k.includes("flush")) {
      add(flushCleaner, 2.0, "weekly_schedule", 5);
      st.nutrient_recipe = rec;
      if (rec.length > 0) populatedCount++;
      nextStages[key] = st;
      continue;
    }

    const isCloneOrGerm = k.includes("clone") || k.includes("germ");
    const isEarlyVeg = k.includes("early_veg");
    const isVeg = !isCloneOrGerm && !isEarlyVeg && k.includes("veg");
    const isPreFlower = k.includes("pre_flower") || k.includes("stretch");
    const isEarlyBloom = k.includes("early_bloom");
    const isLateBloom = k.includes("late_bloom") || k.includes("ripen");
    const isPeakBloom = !isEarlyBloom && !isLateBloom && k.includes("bloom");

    if (isCloneOrGerm) {
      add(calmag, 0.5, "ec_proportional", 2);
      const vg = growBases.length > 0 ? growBases : genericBases;
      vg.forEach((b, idx) => add(b, 0.8, "ec_proportional", idx === 0 ? 3 : 4));
      microbes.slice(0, 2).forEach((m) => add(m, 1.0, "weekly_schedule", 6));
    } else if (isEarlyVeg) {
      add(silica, 1.0, "ec_proportional", 1);
      add(calmag, 1.0, "ec_proportional", 2);
      const vg = growBases.length > 0 ? growBases : genericBases;
      vg.forEach((b, idx) => add(b, 1.5, "ec_proportional", idx === 0 ? 3 : 4));
      add(b52, 1.5, "weekly_schedule", 6);
      microbes.forEach((m) => add(m, 1.5, "weekly_schedule", 6));
    } else if (isVeg) {
      add(silica, 1.5, "ec_proportional", 1);
      add(calmag, 1.0, "ec_proportional", 2);
      const vg = growBases.length > 0 ? growBases : genericBases;
      vg.forEach((b, idx) => add(b, 2.5, "ec_proportional", idx === 0 ? 3 : 4));
      add(b52, 2.0, "weekly_schedule", 6);
      add(sensizym, 1.5, "weekly_schedule", 6);
    } else if (isPreFlower) {
      // Official AN rule: Bud Ignitor ON, B-52 PAUSED during Pre-Flower/Stretch!
      add(silica, 1.5, "ec_proportional", 1);
      add(calmag, 1.0, "ec_proportional", 2);
      const bl = bloomBases.length > 0 ? bloomBases : genericBases;
      bl.forEach((b, idx) => add(b, 2.5, "ec_proportional", idx === 0 ? 3 : 4));
      add(ignitor, 2.0, "weekly_schedule", 5);
      add(budCandy, 1.5, "weekly_schedule", 6);
      microbes.slice(0, 2).forEach((m) => add(m, 1.5, "weekly_schedule", 6));
    } else if (isEarlyBloom || isPeakBloom) {
      add(silica, 2.0, "ec_proportional", 1);
      add(calmag, 1.0, "ec_proportional", 2);
      const bl = bloomBases.length > 0 ? bloomBases : genericBases;
      bl.forEach((b, idx) => add(b, isPeakBloom ? 3.2 : 2.8, "ec_proportional", idx === 0 ? 3 : 4));
      add(bigBud, 2.0, "ec_proportional", 5);
      add(budFactor, 1.5, "weekly_schedule", 6);
      add(budCandy, 2.0, "weekly_schedule", 6);
      add(b52, 2.0, "weekly_schedule", 6);
      if (isPeakBloom) add(nirvana, 2.0, "weekly_schedule", 6);
    } else if (isLateBloom) {
      // Late Bloom / Ripening: Overdrive replaces Big Bud!
      add(silica, 1.5, "ec_proportional", 1);
      const bl = bloomBases.length > 0 ? bloomBases : genericBases;
      bl.forEach((b, idx) => add(b, 2.4, "ec_proportional", idx === 0 ? 3 : 4));
      add(overdrive, 2.0, "ec_proportional", 5);
      add(budCandy, 2.0, "weekly_schedule", 6);
      add(sensizym, 2.0, "weekly_schedule", 6);
    }

    st.nutrient_recipe = rec;
    if (rec.length > 0) populatedCount++;
    nextStages[key] = st;
  }

  return { nextStages, populatedCount };
}
