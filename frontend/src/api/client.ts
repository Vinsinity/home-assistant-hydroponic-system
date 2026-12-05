import type { GrowOsState } from "../types";

const TOKEN_KEY = "growasist_api_token";

export function getStoredToken(): string {
  return sessionStorage.getItem(TOKEN_KEY) || "";
}

export function setStoredToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function apiGet<T>(path: string, token: string): Promise<T> {
  const res = await fetch(path, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function apiPost<T>(path: string, body: unknown, token: string): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface ShellyWatchStatus {
  active: boolean;
  host?: string;
  broker?: string;
  state: "waiting" | "connected" | "timeout" | "idle" | string;
  message?: string;
}

export async function startShellyWatch(
  token: string,
  payload: { host: string; name?: string }
): Promise<{ ok: boolean; result: ShellyWatchStatus }> {
  return apiPost("/api/v1/connections/shelly-watch", payload, token);
}

export async function getShellyWatchStatus(token: string): Promise<ShellyWatchStatus> {
  return apiGet("/api/v1/connections/shelly-watch", token);
}

/**
 * Maps live /api/v1/bootstrap + /api/v1/cockpit responses into the unified GrowOsState model.
 */
export function mapBackendToOsState(bootstrap: any, cockpit: any, historySamples: any[] = []): GrowOsState {
  const areaObj = bootstrap?.growing_area || {};
  const areaMap = bootstrap?.tracking?.areas || {};
  const areaId = bootstrap?.tracking?.single_area_id || Object.keys(areaMap)[0] || "";
  const area = Object.keys(areaObj).length ? areaObj : areaMap[areaId] || {};
  const growing = area.growing || {};
  const dims = area.dimensions || {};
  const active = bootstrap?.active_cultivation || null;
  const targets = cockpit?.targets || {};
  const coverage = targets?.environment_coverage || {
    minimum_required: 1,
    recommended_corners: 4,
    external_device_count: 0,
    has_minimum_external: false,
    has_recommended_corners: false,
    coverage_by_metric: { temperature: 0, humidity: 0, co2: 0 },
    ignored_actuator_sources: [],
    devices: [],
  };

  const slotLabels: Record<string, string> = {
    nw: "Kuzey-Batı (KB)",
    ne: "Kuzey-Doğu (KD)",
    sw: "Güney-Batı (GB)",
    se: "Güney-Doğu (GD)",
  };
  const slots: Array<"nw" | "ne" | "sw" | "se"> = ["nw", "ne", "sw", "se"];
  const rawDevices: any[] = coverage.devices || [];

  const corners = slots.map((slot, idx) => {
    const matched =
      rawDevices.find((d) => String(d.corner || "").toLowerCase() === slot) ||
      (!rawDevices[idx]?.corner ? rawDevices[idx] : undefined);
    if (!matched) {
      return {
        corner: slot,
        cornerLabel: slotLabels[slot],
        deviceName: "Atanmadı",
        connectionType: "Combo (T+RH+CO₂)" as const,
        temperature: null,
        humidity: null,
        co2: null,
        quality: "missing" as const,
      };
    }
    const m = matched.metrics || {};
    return {
      corner: slot,
      cornerLabel: slotLabels[slot],
      deviceName: matched.name || matched.device_id,
      connectionType: m.co2 !== undefined ? ("Combo (T+RH+CO₂)" as const) : ("T+RH" as const),
      temperature: m.temperature ?? null,
      humidity: m.humidity ?? null,
      co2: m.co2 ?? null,
      quality: matched.quality === "valid" ? ("valid" as const) : ("missing" as const),
    };
  });

  const activeAlarms = Object.values(cockpit?.alarms?.active || {}).map((a: any) => ({
    id: String(a.id || Math.random()),
    severity: (a.severity || "warning") as "critical" | "warning" | "info",
    title: String(a.title || a.code || "Alarm"),
    detail: String(a.message || ""),
    since: String(a.triggered_at || ""),
    acknowledged: Boolean(a.acknowledged_at),
  }));

  if (!coverage.has_minimum_external) {
    activeAlarms.unshift({
      id: "ext-env-missing",
      severity: "critical",
      title: "Minimum 1 harici ortam sensörü gerekli",
      detail:
        coverage.ignored_actuator_sources?.length > 0
          ? `${coverage.ignored_actuator_sources.join(", ")} aktüatör kaynaklı olduğu için referans dışı bırakıldı. En az 1 harici Sıcaklık+Nem+CO₂ sensörü bağlayın.`
          : "Çadır içi iklim/VPD ölçümü için en az 1 (önerilen 4 köşe) harici Sıcaklık+Nem+CO₂ sensörü bağlayın.",
      since: "Canlı denetim",
      acknowledged: false,
    });
  }

  const devicesList: any[] = Object.values(bootstrap?.device_registry?.devices || {});
  const telemetryList: any[] = Array.isArray(cockpit?.readings)
    ? cockpit.readings
    : Array.isArray(bootstrap?.telemetry)
      ? bootstrap.telemetry
      : [];

  const isTruthyState = (val: unknown): boolean => {
    if (val === true || val === 1) return true;
    if (typeof val === "number") return val > 0;
    const s = String(val ?? "").trim().toLowerCase();
    return s === "on" || s === "true" || s === "1" || s === "open" || s === "active";
  };

  const switches = devicesList
    .filter(
      (d: any) =>
        d.kind === "switch" ||
        d.role === "switch" ||
        d.role === "light_dimmer" ||
        d.role === "light_power" ||
        d.role === "humidifier" ||
        d.role === "outlet_bank" ||
        (d.channels || []).some((c: any) => c.kind === "switch" || c.kind === "light")
    )
    .map((d: any) => {
      const devReadings = telemetryList.filter((r: any) => r.device_id === d.id);
      const switchReading = devReadings.find(
        (r: any) =>
          r.kind === "switch" ||
          ["switch", "state", "power", "on", "output"].includes(String(r.channel_id || "").toLowerCase()) ||
          String(r.channel_id || "").endsWith(".output")
      );
      const dimmerReading = devReadings.find((r: any) =>
        ["brightness", "dimmer", "level"].includes(String(r.channel_id || "").toLowerCase())
      );
      const powerReading = devReadings.find(
        (r: any) => String(r.unit || "").toUpperCase() === "W" || String(r.channel_id || "").includes("apower")
      );
      const swCh = (d.channels || []).find((c: any) => c.kind === "switch" || c.kind === "light");
      const rawVal = switchReading?.value ?? dimmerReading?.value ?? d.state;
      return {
        id: String(d.id),
        channelId: String(switchReading?.channel_id || swCh?.id || "switch"),
        name: String(d.name || d.id),
        adapter: String(d.adapter || d.type || "IoT"),
        role: String(d.role || "Anahtar"),
        state: isTruthyState(rawVal),
        level: typeof dimmerReading?.value === "number" ? dimmerReading.value : undefined,
        powerWatts: typeof powerReading?.value === "number" ? Math.round(powerReading.value) : undefined,
      };
    });

  const i2cEnrolledMap = bootstrap?.i2c_registry?.devices || {};
  const i2cCandidatesMap = bootstrap?.i2c_registry?.candidates || {};
  const hwAssigns: any[] = Array.isArray(bootstrap?.hardware?.device_assignments)
    ? bootstrap.hardware.device_assignments
    : [];
  const candByAddr = new Map<number, any>(
    Object.values(i2cCandidatesMap).map((c: any) => [Number(c.address ?? 0), c])
  );
  const enrolledByAddr = new Map<number, any>();
  for (const d of Object.values(i2cEnrolledMap) as any[]) {
    enrolledByAddr.set(Number(d.address ?? 0), d);
  }
  for (const a of hwAssigns) {
    const addr = Number(a.address ?? 0);
    if (!enrolledByAddr.has(addr)) {
      const cand = candByAddr.get(addr);
      enrolledByAddr.set(addr, {
        id: cand?.id || `hw_${addr}`,
        address: addr,
        hex_address: cand?.address_hex || `0x${addr.toString(16).padStart(2, "0")}`,
        model: a.name || a.model || cand?.model || a.driver || "Atanmış I²C",
        driver: a.driver || cand?.driver || "",
        online: cand ? Boolean(cand.online) : true,
        supported: cand ? Boolean(cand.supported ?? true) : true,
      });
    }
  }
  for (const c of Object.values(i2cCandidatesMap) as any[]) {
    const addr = Number(c.address ?? 0);
    if (c.enrolled && !enrolledByAddr.has(addr)) {
      enrolledByAddr.set(addr, c);
    }
  }
  const i2cDevices = [
    ...Array.from(enrolledByAddr.values()).map((d: any) => ({
      id: String(d.id || `i2c_${d.address}`),
      address: Number(d.address ?? 0),
      hexAddress: String(d.address_hex || d.hex_address || `0x${Number(d.address ?? 0).toString(16).padStart(2, "0")}`),
      model: String(d.name || d.model || d.driver || "I²C Cihaz"),
      driver: String(d.driver || d.suggested_driver || ""),
      status: "enrolled" as const,
      online: Boolean(d.online ?? true),
      supported: Boolean(d.supported ?? true),
    })),
    ...(Object.values(i2cCandidatesMap) as any[])
      .filter((c: any) => !c.enrolled && !enrolledByAddr.has(Number(c.address ?? 0)))
      .map((c: any) => ({
        id: String(c.id || `cand_${c.address}`),
        address: Number(c.address ?? 0),
        hexAddress: String(c.address_hex || c.hex_address || `0x${Number(c.address ?? 0).toString(16).padStart(2, "0")}`),
        model: String(c.name || c.model || c.suggested_driver || "Bulunan I²C Adayı"),
        driver: String(c.suggested_driver || c.driver || ""),
        status: "candidate" as const,
        online: Boolean(c.online ?? true),
        supported: Boolean(c.supported ?? true),
      })),
  ];

  const iotCandidates = Object.values(bootstrap?.device_registry?.candidates || {})
    .map((c: any) => ({
      id: String(c.id),
      name: String(c.name || c.host || c.id),
      vendor: String(c.vendor || "Bilinmeyen"),
      model: String(c.model || ""),
      host: String(c.host || c.ip || ""),
      role: String(c.suggested_role || c.role || "unassigned"),
      protocols: Array.isArray(c.protocols) ? c.protocols.map(String) : [],
    }))
    .sort((a, b) => {
      const score = (v: string) =>
        v === "Shelly" ? 0 : v.includes("TP-Link") || v === "Dreo" || v === "ONVIF" || v === "Camera" ? 1 : v === "Unknown" ? 3 : 2;
      return score(a.vendor) - score(b.vendor) || a.host.localeCompare(b.host);
    });

  const skipChannels = new Set([
    "mode", "fan_speed", "target_temperature", "target_humidity", "mist_level",
    "salinity", "specific_gravity",
  ]);
  const deviceNameById = new Map<string, string>(
    devicesList.map((d: any) => [String(d.id), String(d.name || d.id)])
  );
  const sensorChannels = telemetryList
    .filter((r: any) => {
      if (String(r.kind || "sensor") !== "sensor") return false;
      const ch = String(r.channel_id || "").toLowerCase();
      if (skipChannels.has(ch) || ch.endsWith(".brightness") || ch === "brightness") return false;
      return true;
    })
    .map((r: any) => ({
      deviceId: String(r.device_id || ""),
      deviceName: deviceNameById.get(String(r.device_id || "")) || String(r.device_id || ""),
      channelId: String(r.channel_id || ""),
      channelName: String(r.name || r.channel_id || ""),
      unit: String(r.unit || ""),
      value: typeof r.value === "number" ? r.value : null,
    }));

  const envSensors = devicesList
    .filter((d: any) => {
      const role = String(d.role || "");
      if (role === "environment_sensor") return true;
      if (["switch", "light_dimmer", "light_power", "humidifier", "outlet_bank", "camera", "ac"].includes(role)) return false;
      return (d.channels || []).some((ch: any) => ["air_temperature", "temperature", "humidity", "co2"].includes(String(ch.id || "")));
    })
    .map((d: any) => ({
      id: String(d.id),
      name: String(d.name || d.id),
      host: String(d.host || ""),
      corner: String(d.corner || d.zone || ""),
    }));

  const iotDevices = devicesList
    .filter((d: any) => String(d.adapter || d.transport || "").toLowerCase() !== "i2c")
    .map((d: any) => {
      const devReadings = telemetryList
        .filter((r: any) => r.device_id === d.id)
        .map((r: any) => ({
          channelId: String(r.channel_id || ""),
          name: String(r.name || r.channel_id || ""),
          value: r.value,
          unit: String(r.unit || ""),
          kind: String(r.kind || "sensor"),
          controllable: Boolean(r.controllable),
          quality: String(r.quality || "unavailable"),
        }));
      const conn = (Array.isArray(bootstrap?.connections) ? bootstrap.connections : []).find(
        (c: any) => String(c.id) === String(d.connection_id || "")
      );
      return {
        id: String(d.id),
        name: String(d.name || d.id),
        adapter: String(d.adapter || conn?.type || "iot"),
        model: String(d.model || ""),
        host: String(d.host || conn?.device_host || conn?.host || ""),
        role: String(d.role || "unassigned"),
        corner: String(d.corner || d.zone || ""),
        connectionId: String(d.connection_id || ""),
        online: devReadings.length > 0 ? devReadings.some((r) => r.quality === "valid") : Boolean(d.verified),
        readings: devReadings,
      };
    });

  const connections = (Array.isArray(bootstrap?.connections) ? bootstrap.connections : []).map((c: any) => ({
    id: String(c.id),
    type: String(c.type || ""),
    name: String(c.name || c.host || c.id),
    host: String(c.device_host || c.host || c.url || ""),
  }));

  const cameras = devicesList
    .filter(
      (d: any) =>
        d.kind === "camera" ||
        d.role === "camera" ||
        d.adapter === "camera" ||
        (d.channels || []).some((c: any) => c.kind === "camera")
    )
    .map((d: any) => {
      const camCh = (d.channels || []).find((c: any) => c.kind === "camera") || d.channels?.[0] || {};
      return {
        id: String(d.id),
        name: String(d.name || camCh.name || "Kamera"),
        channelId: String(camCh.id || "snapshot"),
        adapter: String(d.protocol || d.adapter || "ONVIF/HTTP"),
        online: Boolean(d.online ?? d.verified ?? true),
      };
    });

  const i2cEnrolledList: any[] = Object.values(bootstrap?.i2c_registry?.devices || {});
  const hwAssignments: any[] = Array.isArray(bootstrap?.hardware?.device_assignments)
    ? bootstrap.hardware.device_assignments
    : [];
  const pumps: GrowOsState["pumps"] = [];
  const seenPumpIds = new Set<string>();
  const invMapForPumps = bootstrap?.nutrient_inventory?.records || {};
  const formatFluid = (fid?: string) => {
    if (!fid || fid === "unassigned") return "Atanmamış Kanal";
    if (invMapForPumps[fid]?.name) return String(invMapForPumps[fid].name);
    if (fid === "ph_up") return "pH Up";
    if (fid === "ph_down") return "pH Down";
    return fid
      .replace(/^fluid_/, "")
      .split("_")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  };

  for (const d of [...hwAssignments, ...i2cEnrolledList]) {
    const drv = String(d.driver || d.kind || d.role || d.type || "").toLowerCase();
    const mdl = String(d.model || d.name || "").toLowerCase();
    if (!drv.includes("pump") && !drv.includes("pmp") && !drv.includes("motor_hat") && !mdl.includes("pmp")) {
      continue;
    }
    const addrNum = d.address !== undefined ? Number(d.address) : NaN;
    const addrHex = !Number.isNaN(addrNum)
      ? `0x${addrNum.toString(16).padStart(2, "0")}`
      : String(d.address_hex || "");
    const cand = !Number.isNaN(addrNum) ? enrolledByAddr.get(addrNum) : undefined;
    const isOnline = cand !== undefined ? Boolean(cand.online) : Boolean(d.online ?? false);
    const chs = Array.isArray(d.channels) && d.channels.length > 0 ? d.channels : null;
    if (chs && drv.includes("motor_hat")) {
      chs.forEach((ch: any, idx: number) => {
        const chId = String(ch.id || ch.channel || idx + 1);
        const pid = `${d.id || addrHex || "hat"}_${chId}`;
        if (seenPumpIds.has(pid)) return;
        seenPumpIds.add(pid);
        pumps.push({
          id: pid,
          name: `${d.name || addrHex || "Motor HAT"} · ${ch.name || `Kanal ${chId}`}`,
          nutrientName: String(ch.nutrient_name || ch.label || formatFluid(ch.fluid_id)),
          dailyUsedMl: Number(ch.daily_used_ml || 0),
          dailyLimitMl: Number(ch.daily_limit_ml || 50),
          calibrated: Boolean(ch.calibrated ?? (ch.calibration_status === "measured" || ch.calibration_status === "verified")),
          locked: Boolean(ch.locked),
          online: isOnline,
          address: Number.isNaN(addrNum) ? undefined : addrNum,
          channelId: chId,
          fluidId: String(ch.fluid_id || "unassigned"),
          flowMlS: typeof ch.calibration?.flow_ml_s === "number" ? ch.calibration.flow_ml_s : null,
        });
      });
    } else {
      const pid = String(d.id || addrHex || `pmp-${pumps.length}`);
      if (seenPumpIds.has(pid)) continue;
      seenPumpIds.add(pid);
      pumps.push({
        id: pid,
        name: String(d.name || d.model || addrHex || `Pompa ${pumps.length + 1}`),
        nutrientName: String(d.nutrient_name || d.label || formatFluid(d.fluid_id) || "Atanmış Besin"),
        dailyUsedMl: Number(d.daily_used_ml || 0),
        dailyLimitMl: Number(d.daily_limit_ml || 50),
        calibrated: Boolean(d.calibrated ?? true),
        locked: Boolean(d.locked),
        online: isOnline,
      });
    }
  }

  let computedDay = 0;
  const startDateStr = active?.start_date || active?.started_at?.slice(0, 10) || "";
  if (startDateStr) {
    const startMs = Date.parse(`${startDateStr}T00:00:00`);
    if (!Number.isNaN(startMs)) {
      computedDay = Math.max(1, Math.floor((Date.now() - startMs) / 86400000) + 1);
    }
  }

  const cultivarLabel = active
    ? String(
        active.genetics?.strain_name ||
          active.plant_snapshot?.name ||
          active.plant_species ||
          active.plant_name ||
          "Tür belirtilmedi"
      )
    : "Henüz döngü başlatılmadı";

  const stageCode = active?.active_stage || bootstrap?.active_stage || "";
  const resolvedStageLabel = active
    ? active.tracking_mode === "journal" && !stageCode
      ? "Günlük Modu (Aktif)"
      : String(bootstrap?.stage_labels?.[stageCode] || stageCode || "Aktif Döngü")
    : "Hazır · Döngü Bekleniyor";

  const events: any[] = Array.isArray(bootstrap?.events) ? bootstrap.events : [];
  const journal = events
    .slice(-15)
    .reverse()
    .map((e: any) => ({
      id: String(e.id || Math.random()),
      date: String(e.date || e.timestamp || ""),
      type: "note" as const,
      title: String(e.type || "Kayıt"),
      detail: String(e.note || e.summary || ""),
      author: "Kayıt",
    }));

  const plantsObj = bootstrap?.tracking?.plants || {};
  const plants = Object.values(plantsObj)
    .filter((p: any) => p && p.status !== "archived")
    .map((p: any) => {
      const rawStage = String(p.stage || active?.active_stage || "");
      return {
        id: String(p.id),
        name: String(p.name || p.label || p.id),
        cultivar: String(p.cultivar || p.species || "Belirtilmedi"),
        slot: String(p.slot || "Alan"),
        stage: String(bootstrap?.stage_labels?.[rawStage] || rawStage || "—"),
        health: "optimal" as const,
      };
    });

  const activeProfileId =
    active?.identity?.grow_profile_id || active?.grow_profile_snapshot?.id || "";
  const activeProfileName = active?.grow_profile_snapshot?.name || "";
  const activePlanStages: Array<{ stage: string; label: string }> = Array.isArray(active?.plan)
    ? active.plan
        .filter((s: any) => s && s.stage)
        .map((s: any) => ({
          stage: String(s.stage),
          label: String(bootstrap?.stage_labels?.[s.stage] || s.stage),
        }))
    : [];

  const breedersMap = bootstrap?.plant_catalog?.breeders || {};
  const plantRecords = Object.values(bootstrap?.plant_catalog?.records || {}) as any[];
  const genetics: GrowOsState["genetics"] = [];
  for (const p of plantRecords) {
    const cultivars = Array.isArray(p.cultivars) ? p.cultivars : [];
    if (cultivars.length > 0) {
      for (const c of cultivars) {
        if (c.active === false) continue;
        const breederObj = breedersMap[c.breeder_id];
        const cName = String(c.name || c.id);
        const isAuto = c.growth_type === "autoflower";
        const vegDays = Number(c.veg_days ?? (isAuto ? 14 : 28));
        const floweringDays = Number(c.flowering_days ?? (isAuto ? 45 : 56));
        const totalDays = Number(c.total_days ?? (isAuto ? 75 : 90));
        genetics.push({
          id: String(c.id),
          name: cName,
          breeder: String(breederObj?.name || c.breeder_id || p.name || "GrowAsist Katalog"),
          breederId: String(c.breeder_id || ""),
          type: isAuto ? "Autoflower" : "Photoperiod",
          duration: `${totalDays}g toplam (${floweringDays}g çiçek)`,
          dominance: c.dominance ? String(c.dominance) : "",
          ecSensitivity: (["low", "medium", "high"].includes(c.ec_sensitivity) ? c.ec_sensitivity : "medium") as "low" | "medium" | "high",
          stretchFactor: (["low", "medium", "high"].includes(c.stretch_factor) ? c.stretch_factor : "medium") as "low" | "medium" | "high",
          autoStageProgression: c.auto_stage_progression !== undefined ? Boolean(c.auto_stage_progression) : isAuto,
          vegDays,
          floweringDays,
          totalDays,
          recommendedProfileId: String(
            c.recommended_profile_id || (isAuto ? "cannabis_auto_rdwc" : "cannabis_photo_rdwc")
          ),
          referenceUrl: c.reference_url ? String(c.reference_url) : undefined,
          notes: c.notes ? String(c.notes) : "",
          inUse: Boolean(
            active &&
              (active.genetics?.cultivar_id === c.id ||
                String(active.genetics?.cultivar || "").toLowerCase() === cName.toLowerCase())
          ),
          raw: c,
        });
      }
    } else {
      genetics.push({
        id: String(p.id),
        name: String(p.name || p.english_name || p.id),
        breeder: String(p.botanical_name || "GrowAsist Katalog"),
        type:
          p.default_growth_type === "autoflower"
            ? "Autoflower"
            : p.id === "cannabis"
              ? "Photoperiod"
              : "Sebze",
        duration: "Standart",
        inUse: Boolean(active && (active.plant_snapshot?.id === p.id || active.identity?.plant_id === p.id)),
      });
    }
  }
  genetics.sort((a, b) => a.breeder.localeCompare(b.breeder, "tr") || a.name.localeCompare(b.name, "tr"));

  const invRecords = bootstrap?.nutrient_inventory?.records || {};
  const invCatalogIds = new Set(
    (Object.values(invRecords) as any[])
      .map((r: any) => String(r?.catalog_id || r?.id || ""))
      .filter(Boolean)
  );
  const catRecords = Object.values(bootstrap?.nutrient_catalog?.products || {}) as any[];
  const nutrients = catRecords
    .map((n: any) => ({
      id: String(n.id),
      brand: String(n.brand || n.manufacturer || "Üretici"),
      name: String(n.name || n.id),
      category: String(n.category || n.role || "Besin"),
      line: n.line ? String(n.line) : undefined,
      phase: n.phase ? String(n.phase) : undefined,
      medium: n.medium ? String(n.medium) : undefined,
      form: n.form ? String(n.form) : undefined,
      npk: n.npk ? String(n.npk) : undefined,
      description: n.description ? String(n.description) : undefined,
      inInventory: invCatalogIds.has(String(n.id)) || Boolean(invRecords[n.id]),
    }))
    .sort(
      (a, b) =>
        a.brand.localeCompare(b.brand, "tr") ||
        (a.line || "").localeCompare(b.line || "", "tr") ||
        a.name.localeCompare(b.name, "tr")
    );

  const productMap = bootstrap?.nutrient_catalog?.products || {};
  const programRecords = Object.values(bootstrap?.nutrient_catalog?.programs || {}) as any[];
  const nutrientPrograms = programRecords
    .map((pr: any) => {
      const coreIds = Array.isArray(pr.core_product_ids) ? pr.core_product_ids.map(String) : [];
      const optIds = Array.isArray(pr.optional_product_ids) ? pr.optional_product_ids.map(String) : [];
      return {
        id: String(pr.id),
        name: String(pr.name || pr.line || pr.id),
        brand: String(pr.brand || "Üretici"),
        line: String(pr.line || ""),
        mediumClass: String(pr.medium_class || "all"),
        coreProductIds: coreIds,
        optionalProductIds: optIds,
        coreProductNames: coreIds.map((pid: string) => String(productMap[pid]?.name || pid)),
        optionalProductNames: optIds.map((pid: string) => String(productMap[pid]?.name || pid)),
        disclaimer: pr.disclaimer ? String(pr.disclaimer) : undefined,
      };
    })
    .sort((a, b) => a.brand.localeCompare(b.brand, "tr") || a.name.localeCompare(b.name, "tr"));

  const inventoryFluids = (Object.values(invRecords) as any[])
    .filter((r: any) => r && r.id && !["ph_up", "ph_down"].includes(String(r.id)))
    .map((r: any) => ({
      id: String(r.id),
      name: String(r.name || r.id),
      brand: r.brand ? String(r.brand) : undefined,
      phase: r.phase ? String(r.phase) : undefined,
      category: r.category ? String(r.category) : undefined,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));

  const profileRecords = Object.values(bootstrap?.grow_profiles?.records || {}) as any[];
  const profiles = profileRecords.map((pr: any) => {
    const stages = pr.stages || {};
    const vegSt = stages.veg || stages.early_veg || Object.values(stages)[0] || {};
    const bloomSt = stages.bloom || vegSt;
    const sampleStage = (stageCode && stages[stageCode]) || bloomSt;
    const fmtRange = (label: string, s: any) =>
      `${label}: ${s.day_temperature ?? "—"}°C · %${s.humidity ?? "—"} · VPD ${s.vpd ?? "—"} · EC ${s.ec_min ?? "—"}–${s.ec_max ?? "—"} · ${s.photoperiod ?? "—"}s`;
    return {
      id: String(pr.id),
      name: String(pr.name || pr.id),
      method: `${fmtRange("Veg", vegSt)}  |  ${fmtRange("Bloom", bloomSt)}`,
      vpdTarget: sampleStage.vpd !== undefined ? `${sampleStage.vpd} kPa` : "—",
      tempTarget:
        sampleStage.day_temperature !== undefined ? `${sampleStage.day_temperature} °C` : "—",
      rhTarget: sampleStage.humidity !== undefined ? `%${sampleStage.humidity}` : "—",
      phTarget:
        sampleStage.ph_min !== undefined ? `${sampleStage.ph_min}–${sampleStage.ph_max}` : "—",
      ecTarget:
        sampleStage.ec_min !== undefined ? `${sampleStage.ec_min}–${sampleStage.ec_max}` : "—",
      stages,
      raw: pr,
      inUse: Boolean(activeProfileId && activeProfileId === pr.id),
    };
  });

  const buildChart24h = (samples: any[]) => {
    if (!Array.isArray(samples) || samples.length === 0) return [];
    const buckets = new Map<
      string,
      { ts: number; label: string; temp: number[]; rh: number[]; co2: number[]; ph: number[]; ec: number[] }
    >();
    for (const s of samples) {
      if (s?.quality !== "valid" || typeof s?.value !== "number") continue;
      const tMs = Date.parse(String(s.observed_at || s.received_at || ""));
      if (!Number.isFinite(tMs)) continue;
      const bucketMs = Math.floor(tMs / (30 * 60 * 1000)) * (30 * 60 * 1000);
      const d = new Date(bucketMs);
      const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const key = String(bucketMs);
      const entry = buckets.get(key) || { ts: bucketMs, label, temp: [], rh: [], co2: [], ph: [], ec: [] };
      const ch = String(s.channel_id || "").toLowerCase();
      if (ch === "air_temperature" || ch === "temperature") entry.temp.push(s.value);
      else if (ch === "humidity" || ch === "rh") entry.rh.push(s.value);
      else if (ch === "co2") entry.co2.push(s.value);
      else if (ch === "ph") entry.ph.push(s.value);
      else if (ch === "ec") entry.ec.push(s.value);
      buckets.set(key, entry);
    }
    const avg = (arr: number[], fallback: number) =>
      arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : fallback;
    return Array.from(buckets.values())
      .sort((a, b) => a.ts - b.ts)
      .slice(-48)
      .map((b) => {
        const temp = avg(b.temp, 24);
        const rh = avg(b.rh, 55);
        const svp = 0.6108 * Math.exp((17.27 * temp) / (temp + 237.3));
        const vpd = Number((svp * (1 - rh / 100)).toFixed(2));
        return {
          time: b.label,
          temp,
          rh,
          vpd,
          co2: avg(b.co2, 0),
          ph: avg(b.ph, 0),
          ec: avg(b.ec, 0),
        };
      });
  };

  const autoRaw = bootstrap?.automation || {};
  const rawClimateRules = Array.isArray(autoRaw.climate_rules) ? autoRaw.climate_rules : [];
  const METRIC_LABELS_TR: Record<string, string> = {
    air_temperature: "Hava Sıcaklığı",
    humidity: "Bağıl Nem",
    vpd: "VPD",
    co2: "CO₂",
    water_temperature: "Su Sıcaklığı",
    dissolved_oxygen: "Çözünmüş Oksijen",
    ph: "pH",
    ec: "EC",
  };
  const rules: GrowOsState["rules"] = rawClimateRules.map((r: any) => {
    const metricLabel = METRIC_LABELS_TR[String(r.source_metric || "")] || String(r.source_metric || "Sensör");
    const targetDev = devicesList.find((d: any) => d.id === r.target_device_id);
    const targetName = targetDev ? String(targetDev.name) : String(r.target_device_id || "");
    const dir = r.mode === "below_on" ? "Altında Aç" : "Üstünde Aç";
    return {
      id: String(r.id),
      title: String(r.name || metricLabel),
      detail: `${metricLabel} · ${dir} (${r.on_threshold} → ${r.off_threshold}) · Hedef: ${targetName}`,
      badge: r.mode === "below_on" ? `< ${r.on_threshold}` : `> ${r.on_threshold}`,
      enabled: Boolean(r.enabled ?? true),
    };
  });
  const ls = autoRaw.light_schedule || {};
  const engineOn = Boolean(
    autoRaw.lighting_enabled || autoRaw.climate_enabled || autoRaw.dosing_enabled || cockpit?.engine_enabled
  );

  return {
    areaName: String(area.name || "Yetiştirme Alanı"),
    dimensions: dims.width_cm
      ? `${dims.width_cm} × ${dims.depth_cm} × ${dims.height_cm} cm`
      : area.width_cm
        ? `${area.width_cm} × ${area.depth_cm} × ${area.height_cm} cm`
        : "Alan tanımlı",
    method: growing.growing_method
      ? `${growing.growing_method}${growing.working_volume_l ? ` · ${growing.working_volume_l} L` : ""}`
      : String(area.method || bootstrap?.system_profile?.system?.growing_method || "Standalone"),
    hasActiveCycle: Boolean(active),
    cycleId: active?.id ? String(active.id) : undefined,
    cycleName: active ? String(active.title || active.name || startDateStr || active.id) : "Aktif döngü yok",
    cycleStartDate: startDateStr || undefined,
    trackingMode: active?.tracking_mode,
    activeStageCode: stageCode || undefined,
    activeProfileId: activeProfileId || undefined,
    activeProfileName: activeProfileName || undefined,
    activePlanStages,
    cultivar: cultivarLabel,
    stageLabel: resolvedStageLabel,
    dayNumber: Number(active?.day || computedDay),
    totalDays: Number(active?.planned_days || 70),
    engineEnabled: engineOn,
    estopActive: Boolean(cockpit?.automation?.estop_active || autoRaw.emergency_stopped),
    isDay: Boolean(targets?.photoperiod?.is_day ?? true),
    photoperiodText:
      active && targets?.photoperiod
        ? `${targets.photoperiod.photoperiod_hours}s · ${targets.photoperiod.on_time} – ${targets.photoperiod.off_time}`
        : "Profil Bekleniyor",
    metrics: Array.isArray(targets?.metrics) ? targets.metrics : [],
    coverage: {
      ...coverage,
      corners,
    },
    alarms: activeAlarms,
    switches,
    i2cDevices,
    iotCandidates,
    iotDevices,
    sensorChannels,
    envSensors,
    connections,
    cameras,
    pumps,
    inventoryFluids,
    rules,
    automationConfig: {
      lightingEnabled: Boolean(autoRaw.lighting_enabled),
      climateEnabled: Boolean(autoRaw.climate_enabled),
      dosingEnabled: Boolean(autoRaw.dosing_enabled),
      lightSchedule: {
        onTime: String(ls.on_time || "06:00"),
        useProfilePhotoperiod: Boolean(ls.use_profile_photoperiod ?? true),
        photoperiodHours: Number(ls.photoperiod_hours ?? 18),
        manualOverrideMinutes: Number(ls.manual_override_minutes ?? 15),
      },
      rawRules: rawClimateRules,
      dosingConfig: autoRaw.dosing_config || {},
    },
    journal,
    plants,
    photos: [],
    genetics,
    nutrients,
    nutrientPrograms,
    profiles,
    chart24h: buildChart24h(historySamples),
  };
}
