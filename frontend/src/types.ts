export type NavSection =
  | "cockpit"
  | "journal"
  | "plants"
  | "gallery"
  | "automation"
  | "dosing"
  | "local"
  | "iot"
  | "profiles"
  | "genetics"
  | "nutrients"
  | "area"
  | "users";

export type CornerSlot = "nw" | "ne" | "sw" | "se";

export type DemoSensorScenario = "4-corner" | "1-external" | "dreo-only";

export interface SensorMetric {
  key: string;
  label: string;
  unit: string;
  value: number | null;
  quality: "valid" | "stale" | "invalid" | "unavailable";
  status: "ok" | "low" | "high" | "attention" | "missing";
  target_min: number | null;
  target_max: number | null;
  target_ideal: number | null;
  device_id?: string;
  computed?: boolean;
}

export interface CornerSensorReading {
  corner: CornerSlot;
  cornerLabel: string;
  deviceName: string;
  connectionType: "Combo (T+RH+CO₂)" | "Ayrı Sensörler (T + RH + CO₂)" | "T+RH";
  temperature: number | null;
  humidity: number | null;
  co2: number | null;
  quality: "valid" | "missing";
}

export interface EnvironmentCoverage {
  minimum_required: number;
  recommended_corners: number;
  external_device_count: number;
  has_minimum_external: boolean;
  has_recommended_corners: boolean;
  coverage_by_metric: {
    temperature: number;
    humidity: number;
    co2: number;
  };
  ignored_actuator_sources: string[];
  corners: CornerSensorReading[];
}

export interface AlarmItem {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
  since: string;
  acknowledged?: boolean;
}

export interface SwitchDevice {
  id: string;
  channelId?: string;
  name: string;
  adapter: string;
  role: string;
  state: boolean;
  level?: number;
  powerWatts?: number;
}

export interface MotorChannelItem {
  id: string;
  name: string;
  calibrated: boolean;
  calibrationStatus: string;
  flowMlS: number | null;
  speed: number;
  seconds: number | null;
  volumeMl: number | null;
  suctionHoseCm?: number | null;
  dischargeHoseCm?: number | null;
  fluidName: string;
}

export interface I2CDeviceItem {
  id: string;
  address: number;
  hexAddress: string;
  model: string;
  driver: string;
  status: "enrolled" | "candidate";
  online: boolean;
  supported: boolean;
  liveValue?: number | null;
  liveUnit?: string;
  liveQuality?: string;
  calibrationStatus?: string;
  calibrationState?: string;
  compensationTempC?: number;
  probeK?: string;
  motorChannels?: MotorChannelItem[];
}

export interface IoTCandidateItem {
  id: string;
  name: string;
  vendor: string;
  model: string;
  host: string;
  role: string;
  protocols: string[];
}

export interface ConnectionItem {
  id: string;
  type: string;
  name: string;
  host: string;
}

export interface DosingPump {
  id: string;
  name: string;
  nutrientName: string;
  dailyUsedMl: number;
  dailyLimitMl: number;
  bottleCapacityMl?: number;
  bottleRemainingMl?: number | null;
  calibrated: boolean;
  locked: boolean;
  online?: boolean;
  address?: number;
  channelId?: string;
  bottleNumber?: number | null;
  fluidId?: string;
  flowMlS?: number | null;
  suctionHoseCm?: number | null;
  dischargeHoseCm?: number | null;
}

export interface StageRecipeItem {
  fluid_id: string;
  ml_per_l: number;
  mode: "ec_proportional" | "daily_schedule" | "weekly_schedule";
  mix_order: number;
}

export interface JournalEntry {
  id: string;
  date: string;
  type: "note" | "measurement" | "dose" | "photo" | "stage" | "alarm";
  title: string;
  detail: string;
  author: string;
}

export interface PlantInstance {
  id: string;
  name: string;
  cultivar: string;
  slot: string;
  stage: string;
  health: "optimal" | "attention";
}

export interface PhotoItem {
  id: string;
  title: string;
  plantName: string;
  stage: string;
  date: string;
  url: string;
}

export interface AutomationRule {
  id: string;
  title: string;
  detail: string;
  enabled: boolean;
  badge: string;
}

export interface GeneticItem {
  id: string;
  name: string;
  breeder: string;
  breederId?: string;
  type: "Autoflower" | "Photoperiod" | "Sebze";
  duration: string;
  dominance?: string;
  ecSensitivity?: "low" | "medium" | "high";
  stretchFactor?: "low" | "medium" | "high";
  autoStageProgression?: boolean;
  vegDays?: number;
  floweringDays?: number;
  totalDays?: number;
  recommendedProfileId?: string;
  referenceUrl?: string;
  notes?: string;
  inUse?: boolean;
  raw?: Record<string, any>;
}

export interface NutrientProgramItem {
  id: string;
  name: string;
  brand: string;
  line: string;
  mediumClass: string;
  coreProductIds: string[];
  optionalProductIds: string[];
  coreProductNames: string[];
  optionalProductNames: string[];
  disclaimer?: string;
}

export interface NutrientCatalogItem {
  id: string;
  brand: string;
  name: string;
  category: string;
  line?: string;
  phase?: string;
  medium?: string;
  form?: string;
  npk?: string;
  description?: string;
  part?: string;
  input_type?: string;
  source_url?: string;
  verified_on?: string;
  official?: boolean;
  lab?: Record<string, any>;
  inInventory: boolean;
}

export interface GrowProfileItem {
  id: string;
  name: string;
  method: string;
  linkedCultivarId?: string;
  linkedProgramId?: string;
  vpdTarget: string;
  tempTarget: string;
  rhTarget: string;
  phTarget: string;
  ecTarget: string;
  stages?: Record<string, any>;
  raw?: any;
  inUse?: boolean;
}

export interface CameraDevice {
  id: string;
  name: string;
  channelId: string;
  adapter: string;
  online: boolean;
}

export interface ChartPoint {
  time: string;
  vpd: number;
  temp: number;
  rh: number;
  co2: number;
  ph: number;
  ec: number;
}

export interface IoTDeviceReading {
  channelId: string;
  name: string;
  value: unknown;
  unit: string;
  kind: string;
  controllable: boolean;
  quality: string;
}

export interface IoTDeviceItem {
  id: string;
  name: string;
  adapter: string;
  model: string;
  host: string;
  role: string;
  corner: string;
  connectionId: string;
  online: boolean;
  readings: IoTDeviceReading[];
}

export interface GrowOsState {
  areaName: string;
  dimensions: string;
  method: string;
  areaConfig?: {
    location: string;
    timezone: string;
    widthCm: number;
    depthCm: number;
    heightCm: number;
    growingMethod: string;
    growingMedium: string;
    workingVolumeL: number;
  };
  hasActiveCycle: boolean;
  cycleId?: string;
  cycleName: string;
  cycleStartDate?: string;
  trackingMode?: string;
  activeStageCode?: string;
  activeProfileId?: string;
  activeProfileName?: string;
  activePlanStages?: Array<{ stage: string; label: string }>;
  cultivar: string;
  stageLabel: string;
  dayNumber: number;
  totalDays: number;
  engineEnabled: boolean;
  estopActive: boolean;
  isDay: boolean;
  photoperiodText: string;
  metrics: SensorMetric[];
  coverage: EnvironmentCoverage;
  alarms: AlarmItem[];
  switches: SwitchDevice[];
  i2cDevices: I2CDeviceItem[];
  iotCandidates: IoTCandidateItem[];
  iotDevices: IoTDeviceItem[];
  sensorChannels: Array<{
    deviceId: string;
    deviceName: string;
    channelId: string;
    channelName: string;
    unit: string;
    value: number | null;
  }>;
  envSensors: Array<{ id: string; name: string; host: string; corner: string }>;
  connections: ConnectionItem[];
  cameras: CameraDevice[];
  pumps: DosingPump[];
  inventoryFluids?: Array<{ id: string; name: string; brand?: string; phase?: string; category?: string }>;
  rules: AutomationRule[];
  automationConfig?: {
    lightingEnabled: boolean;
    climateEnabled: boolean;
    dosingEnabled: boolean;
    faultLocked?: boolean;
    faultReason?: string;
    lightSchedule: {
      onTime: string;
      useProfilePhotoperiod: boolean;
      photoperiodHours: number;
      manualOverrideMinutes: number;
      lightDeviceIds?: string[];
    };
    rawRules: any[];
    dosingConfig: Record<string, any>;
    dosingPolicy?: Record<string, any>;
    dosingRuntime?: {
      phase: string;
      phaseUntil: string;
      dailyNutrientMl: number;
      dailyPhMl: number;
      lastDecision: string;
      lastPhDirection: string;
    };
    dualEc?: {
      probeCount: number;
      ok: boolean;
      consensusMs: number | null;
      driftMs: number;
      probes: Record<string, number>;
      reason: string;
    };
    rtdCompensation?: {
      available: boolean;
      rtdDeviceId: string;
      linkedCount: number;
      totalProbes: number;
      active: boolean;
    };
    activeStageRecipe?: StageRecipeItem[];
  };
  journal: JournalEntry[];
  plants: PlantInstance[];
  photos: PhotoItem[];
  genetics: GeneticItem[];
  nutrients: NutrientCatalogItem[];
  nutrientPrograms: NutrientProgramItem[];
  profiles: GrowProfileItem[];
  chart24h: ChartPoint[];
  dreoRawHumidity?: number;
  counts?: {
    i2cEnrolled: number;
    iotEnrolled: number;
  };
}
