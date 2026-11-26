/* Autonomous Grow Cockpit, Target Comparison, Alarms, and Automation Rules */

const metricLabels = {
  air_temperature: "Hava sıcaklığı",
  humidity: "Bağıl nem",
  vpd: "VPD",
  co2: "CO₂",
  water_temperature: "Su sıcaklığı",
  dissolved_oxygen: "Çözünmüş oksijen",
  ph: "pH",
  ec: "EC",
};

const statusBadge = {
  ok: ["Hedefte", "ok"],
  low: ["Düşük", "warn"],
  high: ["Yüksek", "danger"],
  attention: ["Kontrol gerekli", "warn"],
  missing: ["Veri yok", ""],
};

function targetBandPosition(item) {
  if (item.value == null || item.target_min == null || item.target_max == null) return null;
  const span = Math.max(0.001, item.target_max - item.target_min);
  const low = item.target_min - span * 0.35;
  const high = item.target_max + span * 0.35;
  const pct = ((item.value - low) / (high - low)) * 100;
  return Math.max(4, Math.min(96, pct));
}

function controllableSwitches() {
  const devices = state.device_registry?.devices || {};
  return (state.telemetry || [])
    .filter((r) => r.kind === "switch" && r.controllable)
    .map((r) => ({ ...r, device: devices[r.device_id] }))
    .filter((r) => r.device);
}

function cockpitDevicesByAdapter(adapter) {
  const devices = Object.values(state.device_registry?.devices || {});
  const readings = state.telemetry || [];
  return devices
    .filter((d) => d && d.status === "enrolled" && d.adapter === adapter)
    .map((d) => {
      const map = {};
      readings.filter((r) => r.device_id === d.id).forEach((r) => { map[r.channel_id] = r; });
      return { device: d, readings: map };
    });
}

function renderCockpitPlantsSection(grow) {
  if (!grow) return "";
  const plants = Object.values(gaTrackingRecords().plants || {})
    .filter((p) => p && p.status === "active" && p.cultivation_id === grow.id)
    .sort((a, b) => String(a.slot || a.label).localeCompare(String(b.slot || b.label), "tr"));
  const stage = grow.active_stage || state.active_stage;
  const stageLabel = state.stage_labels?.[stage] || stage || "";
  return `<section aria-label="Döngüdeki bitkiler">
    <div class="cockpit-section-head">
      <h3>Döngüdeki Bitkiler (${plants.length})</h3>
      <div class="cockpit-camera-actions">
        <button type="button" class="secondary-button compact" data-cockpit-add-plant>+ Bitki ekle</button>
        <button type="button" class="text-button" data-nb-view="cycles">Döngü detayı →</button>
      </div>
    </div>
    ${plants.length ? `<div class="cockpit-plant-grid">${plants.map((p) => `<article class="cockpit-panel cockpit-plant-card">
      <div class="cockpit-plant-head">
        <div>
          <b>${html(p.label)}</b>
          <small>${html(p.cultivar || p.species || "Cannabis")}</small>
        </div>
        <span class="cockpit-pill ok">${html(p.slot || "Konum yok")}</span>
      </div>
      <div class="cockpit-plant-meta">
        <span>${html(stageLabel)}</span>
        <span>${nbDays(grow.start_date)}. gün</span>
      </div>
      <div class="cockpit-plant-actions">
        <button type="button" class="secondary-button compact" data-cockpit-plant-obs="${html(p.id)}">Gözlem</button>
        <button type="button" class="secondary-button compact" data-cockpit-plant-photo="${html(p.id)}">Fotoğraf</button>
        <button type="button" class="text-button" data-nb-plant="${html(p.id)}">Detay →</button>
      </div>
    </article>`).join("")}</div>` : `<div class="cockpit-panel"><p class="ga-muted">Bu döngüye henüz bitki bağlanmadı.</p></div>`}
  </section>`;
}

function renderClimateControlSection() {
  const acs = cockpitDevicesByAdapter("acfreedom");
  const dreos = cockpitDevicesByAdapter("dreo");
  const lights = cockpitDevicesByAdapter("shelly").filter((x) => x.readings["light:0"]);
  if (!acs.length && !dreos.length && !lights.length) return "";
  const acModes = [[0, "Otomatik"], [1, "Soğutma"], [2, "Nem Alma"], [3, "Fan"], [4, "Isıtma"]];
  const acFans = [[0, "Otomatik"], [1, "Düşük"], [2, "Orta"], [3, "Yüksek"], [4, "Turbo"], [5, "Sessiz"]];
  return `<section aria-label="İklim ve aydınlatma kontrolü">
    <div class="cockpit-section-head">
      <h3>İklim &amp; Aydınlatma Kontrolü</h3>
      <small>Klima, nemlendirici ve dimmer ayarlarını doğrudan uygula</small>
    </div>
    <div class="climate-control-grid">
      ${acs.map(({ device, readings }) => {
        const pwr = Boolean(readings.power?.value);
        const temp = readings.target_temperature?.value ?? 23;
        const envTemp = readings.temperature?.value;
        const mode = Number(readings.mode?.value ?? 1);
        const fan = Number(readings.fan_speed?.value ?? 0);
        return `<article class="cockpit-panel climate-card" data-ctrl-card="${html(device.id)}">
          <div class="cockpit-panel-head">
            <div><b>${html(device.name || "Baymak Klima")}</b><small>${envTemp != null ? `Ortam: ${html(envTemp)} °C · ` : ""}Hedef: ${html(temp)} °C</small></div>
            <button type="button" class="secondary-button compact" data-ctrl-power="${html(device.id)}" data-next-power="${pwr ? "0" : "1"}">${pwr ? "Kapat" : "Aç"}</button>
          </div>
          <div class="climate-fields">
            <label><span>Hedef (°C)</span><input type="number" min="16" max="32" step="1" data-ac-temp value="${html(temp)}"></label>
            <label><span>Mod</span><select data-ac-mode>${acModes.map(([v, l]) => `<option value="${v}" ${mode === v ? "selected" : ""}>${html(l)}</option>`).join("")}</select></label>
            <label><span>Fan</span><select data-ac-fan>${acFans.map(([v, l]) => `<option value="${v}" ${fan === v ? "selected" : ""}>${html(l)}</option>`).join("")}</select></label>
          </div>
          <div class="climate-card-foot">
            <span class="cockpit-pill ${pwr ? "ok" : ""}">${pwr ? "Açık" : "Kapalı"}</span>
            <button type="button" class="primary-button compact" data-ac-apply="${html(device.id)}">Klimayı uygula</button>
          </div>
        </article>`;
      }).join("")}
      ${dreos.map(({ device, readings }) => {
        const pwr = Boolean(readings.power?.value);
        const rh = readings.humidity?.value;
        const targetRh = readings.target_humidity?.value ?? 60;
        const mist = Number(readings.mist_level?.value ?? 3);
        return `<article class="cockpit-panel climate-card" data-ctrl-card="${html(device.id)}">
          <div class="cockpit-panel-head">
            <div><b>${html(device.name || "Dreo Nemlendirici")}</b><small>${rh != null ? `Ortam: %${html(rh)} · ` : ""}Hedef: %${html(targetRh)}</small></div>
            <button type="button" class="secondary-button compact" data-ctrl-power="${html(device.id)}" data-next-power="${pwr ? "0" : "1"}">${pwr ? "Kapat" : "Aç"}</button>
          </div>
          <div class="climate-fields">
            <label><span>Hedef Nem (%)</span><input type="number" min="30" max="90" step="1" data-dreo-rh value="${html(targetRh)}"></label>
            <label><span>Buhar (1–6)</span><select data-dreo-fog>${[1,2,3,4,5,6].map((v) => `<option value="${v}" ${mist === v ? "selected" : ""}>Seviye ${v}</option>`).join("")}</select></label>
          </div>
          <div class="climate-card-foot">
            <span class="cockpit-pill ${pwr ? "ok" : ""}">${pwr ? "Açık" : "Kapalı"}</span>
            <button type="button" class="primary-button compact" data-dreo-apply="${html(device.id)}">Nem ayarını uygula</button>
          </div>
        </article>`;
      }).join("")}
      ${lights.length ? `<article class="cockpit-panel climate-card climate-lights-card">
        <div class="cockpit-panel-head">
          <div><b>Shelly 0-10V Işıklar</b><small>${lights.filter((x) => x.readings["light:0"]?.value).length} / ${lights.length} açık</small></div>
          <div class="climate-light-controls">
            <button type="button" class="secondary-button compact" data-lights-all="1">Hepsini Aç</button>
            <button type="button" class="secondary-button compact" data-lights-all="0">Hepsini Kapat</button>
          </div>
        </div>
        <div class="climate-lights-bulk">
          <small>Toplu dim (%)</small>
          <div class="climate-light-controls">
            <input type="number" min="0" max="100" step="5" data-lights-bulk-bright value="${html(lights[0]?.readings["light:0.brightness"]?.value ?? 50)}" aria-label="Tüm ışıklar parlaklık">
            <button type="button" class="primary-button compact" data-lights-bulk-apply>Hepsine Uygula</button>
          </div>
        </div>
        <div class="climate-lights-list">${lights.map(({ device, readings }) => {
          const pwr = Boolean(readings["light:0"]?.value);
          const bright = readings["light:0.brightness"]?.value ?? 0;
          return `<div class="climate-light-row" data-ctrl-card="${html(device.id)}">
            <div class="climate-light-info"><b>${html(device.name || device.id)}</b><small>${pwr ? "Açık" : "Kapalı"} · %${html(bright)}</small></div>
            <div class="climate-light-controls">
              <input type="number" min="0" max="100" step="5" data-shelly-bright value="${html(bright)}" aria-label="${html(device.name)} parlaklık">
              <button type="button" class="secondary-button compact" data-shelly-apply="${html(device.id)}">%</button>
              <button type="button" class="secondary-button compact" data-ctrl-power="${html(device.id)}" data-next-power="${pwr ? "0" : "1"}">${pwr ? "Kapat" : "Aç"}</button>
            </div>
          </div>`;
        }).join("")}</div>
      </article>` : ""}
    </div>
  </section>`;
}

const cockpitCameraBlobs = new Map();

function cockpitCameras() {
  const devices = Object.values(state.device_registry?.devices || {});
  return devices
    .filter((d) => d && d.status === "enrolled" && (
      d.adapter === "camera"
      || (Array.isArray(d.capabilities) && d.capabilities.includes("camera"))
      || (Array.isArray(d.channels) && d.channels.some((c) => c.kind === "camera"))
    ))
    .map((d) => ({
      device: d,
      channelId: d.channels?.find((c) => c.kind === "camera")?.id || d.channels?.[0]?.id || "rtsp",
    }));
}

async function loadCockpitCameraFrame(card, deviceId, channelId) {
  const frame = card?.querySelector("[data-cam-frame]");
  const stamp = card?.querySelector("[data-cam-time]");
  const btn = card?.querySelector("[data-cam-refresh]");
  if (!frame || !token) return;
  if (btn) { btn.disabled = true; btn.textContent = "Alınıyor…"; }
  try {
    const response = await fetch(
      `/api/v1/camera/snapshot?${new URLSearchParams({ device_id: deviceId, channel_id: channelId })}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) throw new Error("Kare alınamadı");
    const blob = await response.blob();
    const prev = cockpitCameraBlobs.get(deviceId);
    if (prev?.url) { URL.revokeObjectURL(prev.url); workspaceBlobs.delete(prev.url); }
    const url = URL.createObjectURL(blob);
    workspaceBlobs.add(url);
    const timeLabel = new Date().toLocaleTimeString("tr-TR");
    cockpitCameraBlobs.set(deviceId, { url, timeLabel });
    if (frame.isConnected) {
      frame.innerHTML = `<img class="cockpit-camera-img" src="${html(url)}" alt="${html(deviceId)}">`;
    }
    if (stamp?.isConnected) stamp.textContent = timeLabel;
  } catch (err) {
    if (frame.isConnected && !cockpitCameraBlobs.has(deviceId)) {
      frame.innerHTML = `<p class="ga-muted">${html(err.message || "Görüntü alınamadı")}</p>`;
    }
  } finally {
    if (btn?.isConnected) { btn.disabled = false; btn.textContent = "Yenile"; }
  }
}

function sensorChannels() {
  return (state.telemetry || []).filter((r) => r.kind === "sensor");
}

function activeAlarmsList() {
  const active = Object.values(state.alarms?.active || {});
  return active.sort((a, b) => (a.severity === "critical" ? -1 : 1) - (b.severity === "critical" ? -1 : 1));
}

function renderTargetCard(item) {
  const [label, tone] = statusBadge[item.status] || ["—", ""];
  const pos = targetBandPosition(item);
  const valText = item.value != null
    ? Number(item.value).toLocaleString("tr-TR", { maximumFractionDigits: item.key === "tds" ? 0 : 2 })
    : "—";
  const hasRange = item.target_min != null || item.target_max != null;
  const rangeText = item.target_min != null && item.target_max != null
    ? `${item.target_min} – ${item.target_max} ${item.unit}`
    : item.target_min != null ? `≥ ${item.target_min} ${item.unit}` : item.target_max != null ? `≤ ${item.target_max} ${item.unit}` : "Hedef profili yok";

  return `<article class="target-card ${html(item.status)}">
    <div class="target-card-top">
      <span>${html(item.label)}</span>
      <span class="cockpit-pill ${tone}">${html(label)}</span>
    </div>
    <div class="target-value-row">
      <strong>${html(valText)}</strong>
      <small>${html(item.unit)}</small>
    </div>
    ${hasRange ? `<div class="target-band">
      ${pos != null ? `<div class="target-band-bar"><i></i><span class="target-band-marker ${item.status === "ok" ? "" : "out"}" style="left:${pos.toFixed(1)}%"></span></div>` : ""}
      <div class="target-band-labels"><span>Hedef</span><span>${html(rangeText)}</span></div>
    </div>` : `<div class="target-band-labels"><span>${item.computed ? "Hava + nemden hesaplandı" : "Hedefsiz izleme"}</span></div>`}
    <div class="target-card-foot">
      <span>${item.observed_at ? html(readingAge(item)) : "Bekleniyor"}</span>
      ${item.device_id && !item.computed ? `<button type="button" class="text-button" data-cockpit-history="${html(item.device_id)}" data-channel="${html(item.channel_id)}">Grafik ↗</button>` : ""}
    </div>
  </article>`;
}

function renderCockpit() {
  const area = gaGrowingArea();
  const grow = state.active_cultivation;
  const targets = state.targets || { photoperiod: {}, metrics: [] };
  const windowInfo = targets.photoperiod || {};
  const auto = state.automation || {};
  const engineOn = Boolean(state.engine_enabled);
  const alarms = activeAlarmsList();
  const switches = controllableSwitches();
  const cameras = cockpitCameras();
  const rules = auto.climate_rules || [];
  const drt = auto.dosing_runtime || {};
  const dc = auto.dosing_config || {};
  const dayEvents = (state.events || []).slice(-5).reverse();

  const cycleTitle = grow
    ? `${grow.name} · ${nbDays(grow.start_date)}. gün (${state.stage_labels?.[grow.active_stage || state.active_stage] || grow.active_stage || ""})`
    : `${area?.name || "Yetiştirme alanı"} · Aktif döngü yok`;

  const pumpChannels = (state.hardware?.device_assignments || [])
    .filter((d) => d.driver === "waveshare_motor_hat")
    .flatMap((d) => d.channels || []);
  const onlineHats = (state.hardware?.device_assignments || [])
    .filter((d) => d.driver === "waveshare_motor_hat" && (state.i2c_candidates || []).some((c) => Number(c.address) === Number(d.address) && c.online));
  const assignedPumps = pumpChannels.filter((c) => c.fluid_id && c.fluid_id !== "unassigned").length;
  const calibratedPumps = pumpChannels.filter((c) => c.calibration_status === "measured").length;
  const showDosingMeters = Boolean(auto.dosing_enabled || onlineHats.length > 0 || (drt.daily_nutrient_ml || 0) > 0 || (drt.daily_ph_ml || 0) > 0);
  const extraSwitches = switches.filter((sw) => !["acfreedom", "dreo"].includes(sw.device?.adapter) && !(sw.device?.adapter === "shelly" && sw.channel_id === "light:0"));
  const nutPct = dc.max_daily_nutrient_ml > 0 ? Math.min(100, ((drt.daily_nutrient_ml || 0) / dc.max_daily_nutrient_ml) * 100) : 0;
  const phPct = dc.max_daily_ph_ml > 0 ? Math.min(100, ((drt.daily_ph_ml || 0) / dc.max_daily_ph_ml) * 100) : 0;

  viewContent.innerHTML = `<section class="cockpit-workspace">
    <header class="cockpit-bar">
      <div class="cockpit-bar-info">
        <div class="cockpit-bar-title">
          <h2>${html(cycleTitle)}</h2>
        </div>
        <div class="cockpit-pills">
          <span class="cockpit-pill ${windowInfo.is_day ? "ok" : ""}">${windowInfo.is_day ? "Gündüz" : "Gece"} · ${html(windowInfo.on_time || "06:00")}–${html(windowInfo.off_time || "00:00")} (${html(windowInfo.photoperiod_hours ?? 18)} sa)</span>
          <span class="cockpit-pill ${auto.emergency_stopped || auto.fault_locked ? "danger" : engineOn ? "ok" : "warn"}">${auto.emergency_stopped ? "ACİL DURDURMA" : auto.fault_locked ? "Güvenlik Kilidi" : engineOn ? "Otomasyon Aktif" : "Manuel Mod"}</span>
          <span class="cockpit-pill ${alarms.length ? "danger" : "ok"}">${alarms.length ? `${alarms.length} aktif alarm` : "Alarm yok"}</span>
        </div>
      </div>
      <div class="cockpit-bar-actions">
        <button type="button" class="secondary-button" data-cockpit-cycle>${grow ? "Döngü" : "+ Döngü başlat"}</button>
        <button type="button" class="secondary-button" data-cockpit-refresh>Şimdi oku</button>
        <button type="button" class="secondary-button" data-nb-view="automation">Otomasyon</button>
        <button type="button" class="estop-button" data-cockpit-estop>ACİL DURDUR</button>
      </div>
    </header>

    ${(auto.emergency_stopped || auto.fault_locked) ? `<div class="cockpit-alert-banner" role="alert">
      <span><b>${auto.emergency_stopped ? "Acil durdurma etkin:" : "Dozaj güvenlik kilidi:"}</b> ${html(auto.fault_reason || "Tüm otomatik kontroller durduruldu.")}</span>
      <button type="button" class="secondary-button compact" data-nb-view="automation">Kilidi incele ve sıfırla →</button>
    </div>` : ""}

    ${(grow && !grow.grow_profile_snapshot) ? `<div class="cockpit-alert-banner">
      <span><b>Hedef profili atanmamış:</b> Aktif döngü için pH, EC, sıcaklık, nem ve fotoperiyot hedeflerini açmak için profil ata.</span>
      <button type="button" class="primary-button compact" data-cockpit-assign-profile>Profil &amp; Aşama Ata →</button>
    </div>` : ""}

    ${alarms.length ? `<section aria-label="Aktif alarmlar">
      <div class="cockpit-section-head"><h3>Aktif Alarmlar</h3><small>${alarms.length} kayıt</small></div>
      <div class="cockpit-alarms">${alarms.map((a) => `<article class="alarm-card ${a.severity === "critical" ? "critical" : ""}">
        <div class="alarm-card-body">
          <b>${html(a.title)}</b>
          <small>${html(a.message)}${a.acknowledged_at ? " · Onaylandı" : ""}</small>
        </div>
        <div class="alarm-card-actions">
          ${!a.acknowledged_at ? `<button type="button" class="secondary-button compact" data-alarm-ack="${html(a.id)}">Onayla</button>` : ""}
          <button type="button" class="secondary-button compact" data-alarm-silence="${html(a.id)}">1 sa sustur</button>
        </div>
      </article>`).join("")}</div>
    </section>` : ""}

    <section aria-label="Canlı sensörler ve hedefler">
      <div class="cockpit-section-head">
        <h3>Canlı Sensörler & Hedef Bantları</h3>
        <small>${targets.has_stage_targets ? "Aktif aşama profiline göre değerlendiriliyor" : "Hedef bandı için profil seçili bir döngü başlat veya Dozaj hedeflerini kullan"}</small>
      </div>
      ${(targets.metrics || []).length ? `<div class="target-grid">${targets.metrics.map(renderTargetCard).join("")}</div>` : `<div class="cockpit-panel"><p class="ga-muted">Henüz sensör ölçümü yok. Yerel donanım veya IoT cihazlarından sensör bağla.</p><div class="ga-actions"><button type="button" class="secondary-button" data-nb-view="setup/hardware">Yerel donanım</button><button type="button" class="secondary-button" data-nb-view="setup/iot">IoT cihazları</button></div></div>`}
    </section>

    ${cameras.length ? `<section aria-label="Canlı kameralar">
      <div class="cockpit-section-head">
        <h3>Canlı Kameralar</h3>
        <small>${cameras.length} aktif kamera</small>
      </div>
      <div class="cockpit-camera-grid">${cameras.map(({ device, channelId }) => {
        const cached = cockpitCameraBlobs.get(device.id);
        return `<article class="cockpit-camera-card" data-cam-card="${html(device.id)}" data-cam-channel="${html(channelId)}">
          <div class="cockpit-camera-head">
            <div><b>${html(device.name || device.id)}</b><small>${html(device.host || "")}${cached ? ` · <span data-cam-time>${html(cached.timeLabel)}</span>` : ` · <span data-cam-time>Yükleniyor…</span>`}</small></div>
            <div class="cockpit-camera-actions">
              <button type="button" class="secondary-button compact" data-cam-refresh="${html(device.id)}">Yenile</button>
              <button type="button" class="secondary-button compact" data-camera="${html(device.id)}" data-channel="${html(channelId)}">Büyüt</button>
            </div>
          </div>
          <div class="cockpit-camera-frame" data-cam-frame="${html(device.id)}">
            ${cached ? `<img class="cockpit-camera-img" src="${html(cached.url)}" alt="${html(device.name || device.id)}">` : `<p class="ga-muted">Kare alınıyor…</p>`}
          </div>
        </article>`;
      }).join("")}</div>
    </section>` : ""}

    ${renderCockpitPlantsSection(grow)}

    ${renderClimateControlSection()}

    <div class="cockpit-subsystems">
      <section class="cockpit-panel">
        <div class="cockpit-panel-head">
          <h3>Son Hareketler &amp; Günlük</h3>
          <div class="cockpit-camera-actions">
            <button type="button" class="secondary-button compact" data-cockpit-note>+ Hızlı not</button>
            <button type="button" class="text-button" data-nb-view="journal">Günlüğü aç →</button>
          </div>
        </div>
        ${dayEvents.length ? dayEvents.map(eventRow).join("") : `<p class="ga-muted">Henüz kayıtlı hareket yok.</p>`}
      </section>

      <section class="cockpit-panel">
        <div class="cockpit-panel-head">
          <h3>Alarmlar &amp; Otomasyon Özeti</h3>
          <span class="cockpit-pill ${state.alarms?.enabled !== false ? "ok" : "warn"}">${state.alarms?.enabled !== false ? "Alarmlar Aktif" : "Alarmlar Kapalı"}</span>
        </div>
        <div class="cockpit-summary-rows">
          <div class="cockpit-summary-row"><span>Işık Zamanlaması</span><b>${engineOn && auto.lighting_enabled ? "Otomatik" : "Manuel"} · ${html(windowInfo.on_time || "06:00")}–${html(windowInfo.off_time || "00:00")}</b></div>
          <div class="cockpit-summary-row"><span>İklim Kuralları</span><b>${rules.length ? `${rules.filter((r) => r.enabled).length} / ${rules.length} etkin` : "Kural eklenmedi"}</b></div>
          <div class="cockpit-summary-row"><span>Alarm Gecikmesi</span><b>${html(state.alarms?.hold_seconds ?? 120)} sn eşik</b></div>
        </div>
        ${extraSwitches.length ? `<div class="switch-list" style="margin-top:8px;">${extraSwitches.map((sw) => `<div class="switch-row">
          <div>
            <b>${html(sw.device?.name || sw.device_id)} · ${html(sw.name)}</b>
            <small>${sw.quality === "valid" ? (sw.value ? "Açık" : "Kapalı") : qualityLabel(sw.quality)} · ${html(readingAge(sw))}</small>
          </div>
          <button type="button" class="secondary-button compact" data-switch="${html(sw.device_id)}" data-channel="${html(sw.channel_id)}" ${sw.quality === "valid" ? "" : "disabled"}>${sw.value ? "Kapat" : "Aç"}</button>
        </div>`).join("")}</div>` : ""}
        ${showDosingMeters ? `<div class="budget-meter">
          <div class="budget-meter-head"><span>Günlük besin kotası</span><span>${html(drt.daily_nutrient_ml || 0)} / ${html(dc.max_daily_nutrient_ml || 50)} ml</span></div>
          <div class="budget-meter-track"><i style="width:${nutPct.toFixed(1)}%"></i></div>
        </div>
        <div class="budget-meter">
          <div class="budget-meter-head"><span>Günlük pH kotası</span><span>${html(drt.daily_ph_ml || 0)} / ${html(dc.max_daily_ph_ml || 10)} ml</span></div>
          <div class="budget-meter-track"><i style="width:${phPct.toFixed(1)}%"></i></div>
        </div>` : `<p class="ga-muted" style="margin-top:6px;">Otonom dozaj donanımı bağlı değil — sistem şu an izleme, alarm ve uzaktan iklim/ışık kontrolü modunda.${assignedPumps ? ` (${assignedPumps} pompa profili kayıtlı, ${calibratedPumps} kalibreli.)` : ""}</p>`}
        <div class="cockpit-card-actions-end"><button type="button" class="secondary-button compact" data-nb-view="automation">Alarm &amp; Otomasyon Ayarları →</button></div>
      </section>
    </div>
  </section>`;

  viewContent.querySelector("[data-cockpit-cycle]").onclick = () => {
    if (state.active_cultivation) navigateTo("cycles");
    else openPlannedStartDialog();
  };

  viewContent.querySelector("[data-cockpit-refresh]").onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Okunuyor…";
    try {
      await api("/api/v1/telemetry/refresh", { method: "POST", body: "{}" });
      await refreshCockpit();
      showToast("Sensörler güncellendi.");
    } catch (err) { showToast(err.message, true); }
    finally { btn.disabled = false; btn.textContent = "Şimdi oku"; }
  };

  viewContent.querySelector("[data-cockpit-estop]").onclick = () => {
    openDialog({
      kicker: "Güvenlik",
      title: "Acil Durdurma (E-STOP)",
      submitLabel: "Tüm otomasyonu durdur",
      body: `<p class="dialog-note">Aktif pompa işlemlerini iptal eder ve tüm otonom kontrolü kapatır.</p>
        <label class="ga-checkbox"><input type="checkbox" name="turn_off_switches"><span>Açık IoT anahtarlarını (priz/ışık/nemlendirici) da kapat</span></label>`,
      onSubmit: async (data) => {
        await api("/api/v1/automation/estop", { method: "POST", body: JSON.stringify({ turn_off_switches: data.get("turn_off_switches") === "on" }) });
        dialog.close();
        await loadState();
        showToast("Acil durdurma uygulandı.");
      },
    });
  };

  viewContent.querySelectorAll("[data-cockpit-history]").forEach((b) => b.onclick = () => openReadingHistory(b.dataset.cockpitHistory, b.dataset.channel));
  viewContent.querySelectorAll("[data-alarm-ack]").forEach((b) => b.onclick = async () => {
    await api("/api/v1/alarms/acknowledge", { method: "POST", body: JSON.stringify({ alarm_id: b.dataset.alarmAck }) });
    await refreshCockpit();
  });
  viewContent.querySelectorAll("[data-alarm-silence]").forEach((b) => b.onclick = async () => {
    await api("/api/v1/alarms/silence", { method: "POST", body: JSON.stringify({ alarm_id: b.dataset.alarmSilence, minutes: 60 }) });
    await refreshCockpit();
    showToast("Alarm 1 saat susturuldu.");
  });
  viewContent.querySelectorAll("[data-cam-card]").forEach((card) => {
    const devId = card.dataset.camCard;
    const chId = card.dataset.camChannel || "rtsp";
    if (!cockpitCameraBlobs.has(devId)) loadCockpitCameraFrame(card, devId, chId);
    card.querySelector("[data-cam-refresh]")?.addEventListener("click", () => loadCockpitCameraFrame(card, devId, chId));
  });
  const sendControl = async (btn, deviceId, values, okMsg) => {
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = "…";
    try {
      await api("/api/v1/devices/control", { method: "POST", body: JSON.stringify({ device_id: deviceId, values }) });
      await refreshCockpit();
      showToast(okMsg);
    } catch (err) { showToast(err.message, true); }
    finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = orig; } }
  };
  viewContent.querySelectorAll("[data-ctrl-power]").forEach((btn) => {
    btn.onclick = () => sendControl(btn, btn.dataset.ctrlPower, { power: btn.dataset.nextPower === "1" }, "Cihaz gücü güncellendi.");
  });
  viewContent.querySelectorAll("[data-ac-apply]").forEach((btn) => {
    btn.onclick = () => {
      const card = btn.closest("[data-ctrl-card]");
      sendControl(btn, btn.dataset.acApply, {
        target_temperature: Number(card.querySelector("[data-ac-temp]").value),
        mode: Number(card.querySelector("[data-ac-mode]").value),
        fan_speed: Number(card.querySelector("[data-ac-fan]").value),
      }, "Klima ayarları uygulandı.");
    };
  });
  viewContent.querySelectorAll("[data-dreo-apply]").forEach((btn) => {
    btn.onclick = () => {
      const card = btn.closest("[data-ctrl-card]");
      sendControl(btn, btn.dataset.dreoApply, {
        target_humidity: Number(card.querySelector("[data-dreo-rh]").value),
        mist_level: Number(card.querySelector("[data-dreo-fog]").value),
      }, "Nemlendirici ayarları uygulandı.");
    };
  });
  viewContent.querySelectorAll("[data-shelly-apply]").forEach((btn) => {
    btn.onclick = () => {
      const card = btn.closest("[data-ctrl-card]");
      sendControl(btn, btn.dataset.shellyApply, {
        brightness: Number(card.querySelector("[data-shelly-bright]").value),
      }, "Işık parlaklığı güncellendi.");
    };
  });
  const lightIds = cockpitDevicesByAdapter("shelly").filter((x) => x.readings["light:0"]).map((x) => x.device.id);
  const sendBulkLights = async (btn, values, okMsg) => {
    const orig = btn.textContent; btn.disabled = true; btn.textContent = "…";
    try {
      await Promise.all(lightIds.map((id) => api("/api/v1/devices/control", { method: "POST", body: JSON.stringify({ device_id: id, values }) })));
      await refreshCockpit(); showToast(okMsg);
    } catch (err) { showToast(err.message, true); }
    finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = orig; } }
  };
  viewContent.querySelectorAll("[data-lights-all]").forEach((btn) => {
    btn.onclick = () => sendBulkLights(btn, { power: btn.dataset.lightsAll === "1" }, btn.dataset.lightsAll === "1" ? "Tüm ışıklar açıldı." : "Tüm ışıklar kapatıldı.");
  });
  viewContent.querySelector("[data-lights-bulk-apply]")?.addEventListener("click", (e) => {
    const bright = Number(viewContent.querySelector("[data-lights-bulk-bright]")?.value ?? 50);
    sendBulkLights(e.currentTarget, { brightness: bright }, `Tüm ışıklar %${bright} olarak ayarlandı.`);
  });
  viewContent.querySelector("[data-cockpit-assign-profile]")?.addEventListener("click", () => nbAssignProfileDialog());
  viewContent.querySelector("[data-cockpit-note]")?.addEventListener("click", () => openJournalDialog("user_note"));
  viewContent.querySelector("[data-cockpit-add-plant]")?.addEventListener("click", () => gaOpenPlantDialog());
  viewContent.querySelectorAll("[data-cockpit-plant-obs]").forEach((btn) => {
    btn.onclick = () => {
      const p = gaTrackingRecords().plants?.[btn.dataset.cockpitPlantObs];
      if (p) gaOpenObservationDialog(p);
    };
  });
  viewContent.querySelectorAll("[data-cockpit-plant-photo]").forEach((btn) => {
    btn.onclick = () => {
      const p = gaTrackingRecords().plants?.[btn.dataset.cockpitPlantPhoto];
      if (p) openPhotoDialog({ plant_id: p.id, cultivation_id: p.cultivation_id, circuit_id: p.circuit_id });
    };
  });
  bindMonitoringActions(viewContent);
}

async function refreshCockpit() {
  if (!token || !state || workspaceRefreshPending) return;
  workspaceRefreshPending = true;
  try {
    const snap = await api("/api/v1/cockpit");
    state.telemetry = snap.readings;
    state.monitoring = snap.monitoring;
    state.targets = snap.targets;
    state.alarms = snap.alarms;
    state.automation = snap.automation;
    state.engine_enabled = snap.engine_enabled;
    if (!dialog.open && currentView === "cockpit") renderCockpit();
  } finally {
    workspaceRefreshPending = false;
  }
}

function renderAutomation() {
  const auto = state.automation || {};
  const ls = auto.light_schedule || {};
  const dc = auto.dosing_config || {};
  const rules = auto.climate_rules || [];
  const notifications = state.notifications || [];
  const switches = controllableSwitches();
  const sensors = sensorChannels();

  viewContent.innerHTML = `<form class="automation-workspace" data-automation-form>
    <section class="automation-section">
      <header>
        <div><h3>Otomasyon Denetimi & Güvenlik</h3><p>Ana anahtar kapalıyken hiçbir ışık, priz veya pompa kendiliğinden çalışmaz.</p></div>
        <div class="automation-actions">
          <button type="button" class="secondary-button" data-auto-eval>Şimdi değerlendir</button>
          <button type="submit" class="primary-button">Ayarları kaydet</button>
        </div>
      </header>
      ${(auto.emergency_stopped || auto.fault_locked) ? `<div class="cockpit-alert-banner">
        <span>${auto.emergency_stopped ? "Acil durdurma kilidi etkin." : `Dozaj kilidi: ${html(auto.fault_reason)}`}</span>
        <div class="ga-actions">
          ${auto.emergency_stopped ? `<button type="button" class="secondary-button compact" data-clear-estop>Acil durdurmayı kaldır</button>` : ""}
          ${auto.fault_locked ? `<button type="button" class="secondary-button compact" data-clear-fault>Dozaj kilidini sıfırla</button>` : ""}
        </div>
      </div>` : ""}
      <div class="automation-toggles">
        <label class="toggle-card"><input type="checkbox" name="engine_enabled" ${state.engine_enabled ? "checked" : ""}><span><b>Ana Otomasyon Motoru</b><small>Tüm alt sistemler için ana izin anahtarı.</small></span></label>
        <label class="toggle-card"><input type="checkbox" name="lighting_enabled" ${auto.lighting_enabled ? "checked" : ""}><span><b>Işık Zamanlayıcısı</b><small>Alan ışıklarına bağlı IoT anahtarlarını programa göre yönetir.</small></span></label>
        <label class="toggle-card"><input type="checkbox" name="climate_enabled" ${auto.climate_enabled ? "checked" : ""}><span><b>İklim Kuralları</b><small>Sıcaklık, nem, VPD veya CO₂ eşiklerine göre Shelly/Tapo anahtarları açar.</small></span></label>
        <label class="toggle-card"><input type="checkbox" name="dosing_enabled" ${auto.dosing_enabled ? "checked" : ""}><span><b>Güvenlik Kilitli Dozaj</b><small>Kalibreli pompa ve taze sensör doğrulamasıyla sınırlı pH/besin uygular.</small></span></label>
      </div>
    </section>

    <section class="automation-section">
      <header><div><h3>Işık Programı</h3><p>Alan ayarlarında bağlı cihaz seçilmiş armatürleri kontrol eder.</p></div></header>
      <div class="automation-form-grid">
        <label><span>Açılış saati</span><input type="time" name="ls.on_time" value="${html(ls.on_time || "06:00")}" required></label>
        <label><span>Özel ışık süresi · saat/gün</span><input type="number" name="ls.photoperiod_hours" min="0" max="24" step="0.5" value="${html(ls.photoperiod_hours ?? 18)}"></label>
        <label><span>Manuel müdahale bekleme · dk</span><input type="number" name="ls.manual_override_minutes" min="0" max="240" step="1" value="${html(ls.manual_override_minutes ?? 15)}"></label>
      </div>
      <label class="ga-checkbox"><input type="checkbox" name="ls.use_profile_photoperiod" ${ls.use_profile_photoperiod !== false ? "checked" : ""}><span>Aktif aşama profilindeki fotoperyot süresini kullan</span></label>
    </section>

    <section class="automation-section">
      <header>
        <div><h3>İklim & Ekipman Kuralları</h3><p>Her kuralda histerezis (açma/kapatma farkı) ve sensör kesintisi güvenliği zorunludur.</p></div>
        <button type="button" class="secondary-button" data-add-rule ${switches.length ? "" : "disabled"}>+ Kural ekle</button>
      </header>
      ${!switches.length ? `<p class="ga-muted">Kural ekleyebilmek için önce IoT cihazlarından kontrol edilebilir bir Shelly, Tapo veya MQTT anahtarı doğrulayın.</p>` : ""}
      <div class="rule-list">${rules.length ? rules.map((r, idx) => `<div class="rule-row">
        <div>
          <b>${html(r.name)} ${r.enabled ? "" : "· Pasif"}</b>
          <small>${html(metricLabels[r.source_metric] || r.sensor_channel_id)} · ${r.mode === "above_on" ? `≥ ${r.on_threshold} aç, ≤ ${r.off_threshold} kapat` : `≤ ${r.on_threshold} aç, ≥ ${r.off_threshold} kapat`} · Min ${r.min_dwell_seconds} sn · Arıza: ${r.fail_safe === "off" ? "Kapat" : "Koru"}</small>
        </div>
        <div class="ga-actions">
          <button type="button" class="text-button" data-edit-rule="${idx}">Düzenle</button>
          <button type="button" class="text-button" data-delete-rule="${idx}">Sil</button>
        </div>
      </div>`).join("") : `<p class="ga-muted">Henüz iklim kuralı tanımlanmadı.</p>`}</div>
    </section>

    <section class="automation-section">
      <header><div><h3>Otonom Dozaj Sınırları</h3><p>Tek doz ve karışım bekleme süreleri Dozaj sayfasından alınır; günlük kotalar ve kilitleme burada yönetilir.</p></div></header>
      <div class="automation-form-grid">
        <label><span>Hedef kaynağı</span><select name="dc.target_source">${optionRows([["profile", "Aktif aşama profili"], ["custom", "Özel pH / EC aralığı"]], dc.target_source || "profile")}</select></label>
        <label><span>Günlük maks besin · ml</span><input type="number" name="dc.max_daily_nutrient_ml" min="0" max="2000" step="0.5" value="${html(dc.max_daily_nutrient_ml ?? 50)}"></label>
        <label><span>Günlük maks pH · ml</span><input type="number" name="dc.max_daily_ph_ml" min="0" max="500" step="0.5" value="${html(dc.max_daily_ph_ml ?? 10)}"></label>
        <label><span>Özel pH alt</span><input type="number" name="dc.ph_min" min="2" max="11" step="0.1" value="${html(dc.ph_min ?? 5.6)}"></label>
        <label><span>Özel pH üst</span><input type="number" name="dc.ph_max" min="2" max="11" step="0.1" value="${html(dc.ph_max ?? 6.2)}"></label>
        <label><span>Özel EC alt · mS/cm</span><input type="number" name="dc.ec_min" min="0.05" max="10" step="0.05" value="${html(dc.ec_min ?? 1.0)}"></label>
        <label><span>Özel EC üst · mS/cm</span><input type="number" name="dc.ec_max" min="0.05" max="10" step="0.05" value="${html(dc.ec_max ?? 2.0)}"></label>
        <label><span>Su seviyesi / kaçak kilidi</span><select name="dc.water_level_sensor">${optionRows([["", "Kilitleme sensörü yok"], ...sensors.map((s) => [`${s.device_id}|${s.channel_id}`, `${deviceLabel(s.device_id)} · ${s.name}`])], dc.water_level_device_id ? `${dc.water_level_device_id}|${dc.water_level_channel_id}` : "")}</select></label>
      </div>
    </section>

    <section class="automation-section">
      <header>
        <div><h3>Dış Bildirim Kanalları</h3><p>Kritik veya uyarı alarmları tetiklendiğinde Webhook, ntfy.sh veya Telegram ile bildirim alır.</p></div>
        <button type="button" class="secondary-button" data-add-notification>+ Bildirim kanalı</button>
      </header>
      <div class="rule-list">${notifications.length ? notifications.map((n) => `<div class="rule-row">
        <div><b>${html(n.name)}</b><small>${html(n.type.toUpperCase())} · ${n.enabled ? "Etkin" : "Pasif"} · Min önem: ${n.min_severity === "critical" ? "Kritik" : "Uyarı"}</small></div>
        <div class="ga-actions">
          <button type="button" class="secondary-button compact" data-test-notif="${html(n.id)}">Test gönder</button>
          <button type="button" class="text-button" data-del-notif="${html(n.id)}">Sil</button>
        </div>
      </div>`).join("") : `<p class="ga-muted">Kayıtlı dış bildirim kanalı yok; alarmlar yalnızca panelde gösterilir.</p>`}</div>
    </section>
  </form>`;

  const form = viewContent.querySelector("[data-automation-form]");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = new FormData(form);
    const wl = String(d.get("dc.water_level_sensor") || "").split("|");
    const payload = {
      engine_enabled: d.get("engine_enabled") === "on",
      lighting_enabled: d.get("lighting_enabled") === "on",
      climate_enabled: d.get("climate_enabled") === "on",
      dosing_enabled: d.get("dosing_enabled") === "on",
      light_schedule: {
        on_time: d.get("ls.on_time"),
        use_profile_photoperiod: d.get("ls.use_profile_photoperiod") === "on",
        photoperiod_hours: Number(d.get("ls.photoperiod_hours")),
        manual_override_minutes: Number(d.get("ls.manual_override_minutes")),
      },
      dosing_config: {
        target_source: d.get("dc.target_source"),
        max_daily_nutrient_ml: Number(d.get("dc.max_daily_nutrient_ml")),
        max_daily_ph_ml: Number(d.get("dc.max_daily_ph_ml")),
        ph_min: Number(d.get("dc.ph_min")),
        ph_max: Number(d.get("dc.ph_max")),
        ec_min: Number(d.get("dc.ec_min")),
        ec_max: Number(d.get("dc.ec_max")),
        water_level_device_id: wl[0] || "",
        water_level_channel_id: wl[1] || "",
      },
    };
    try {
      await api("/api/v1/automation/config", { method: "POST", body: JSON.stringify(payload) });
      await loadState();
      showToast("Otomasyon ayarları kaydedildi.");
    } catch (err) { showToast(err.message, true); }
  };

  form.querySelector("[data-auto-eval]").onclick = async () => {
    try {
      const r = await api("/api/v1/automation/evaluate", { method: "POST", body: "{}" });
      await loadState();
      showToast(r.result?.running ? "Otomasyon değerlendirildi." : (r.result?.reason || "Otomasyon kapalı."));
    } catch (err) { showToast(err.message, true); }
  };

  form.querySelector("[data-clear-estop]")?.addEventListener("click", async () => {
    await api("/api/v1/automation/config", { method: "POST", body: JSON.stringify({ clear_estop: true }) });
    await loadState();
    showToast("Acil durdurma kilidi kaldırıldı.");
  });

  form.querySelector("[data-clear-fault]")?.addEventListener("click", async () => {
    await api("/api/v1/automation/config", { method: "POST", body: JSON.stringify({ clear_fault: true }) });
    await loadState();
    showToast("Dozaj güvenlik kilidi sıfırlandı.");
  });

  form.querySelector("[data-add-rule]")?.addEventListener("click", () => openClimateRuleDialog());
  form.querySelectorAll("[data-edit-rule]").forEach((b) => b.onclick = () => openClimateRuleDialog(rules[Number(b.dataset.editRule)], Number(b.dataset.editRule)));
  form.querySelectorAll("[data-delete-rule]").forEach((b) => b.onclick = async () => {
    const next = rules.filter((_, i) => i !== Number(b.dataset.deleteRule));
    await api("/api/v1/automation/config", { method: "POST", body: JSON.stringify({ climate_rules: next }) });
    await loadState();
    showToast("Kural silindi.");
  });

  form.querySelector("[data-add-notification]").onclick = () => openNotificationDialog();
  form.querySelectorAll("[data-test-notif]").forEach((b) => b.onclick = async () => {
    try {
      await api("/api/v1/notifications/test", { method: "POST", body: JSON.stringify({ id: b.dataset.testNotif }) });
      showToast("Test bildirimi gönderildi.");
    } catch (err) { showToast(err.message, true); }
  });
  form.querySelectorAll("[data-del-notif]").forEach((b) => b.onclick = async () => {
    await api("/api/v1/notifications/remove", { method: "POST", body: JSON.stringify({ id: b.dataset.delNotif }) });
    await loadState();
    showToast("Bildirim kanalı kaldırıldı.");
  });
}

function openClimateRuleDialog(existing = null, index = -1) {
  const switches = controllableSwitches();
  if (!switches.length) return;
  const swOptions = switches.map((s) => [`${s.device_id}|${s.channel_id}`, `${s.device?.name || s.device_id} · ${s.name}`]);
  const selectedSw = existing ? `${existing.target_device_id}|${existing.target_channel_id}` : swOptions[0][0];
  openDialog({
    kicker: "İklim kuralı",
    title: existing ? "Kuralı düzenle" : "Yeni iklim kuralı",
    submitLabel: "Kuralı kaydet",
    body: `<div class="dialog-grid">
      <label class="full"><span>Kural adı</span><input name="name" value="${html(existing?.name || "")}" placeholder="Örn. Egzoz fanı, Nemlendirici" required></label>
      <label><span>Kaynak sensör metriği</span><select name="source_metric">${optionRows(Object.entries(metricLabels), existing?.source_metric || "air_temperature")}</select></label>
      <label><span>Çalışma yönü</span><select name="mode">${optionRows([["above_on", "Üstüne çıkınca aç (soğut/egzoz)"], ["below_on", "Altına inince aç (ısıt/nemlendir/CO₂)"]], existing?.mode || "above_on")}</select></label>
      <label><span>Açma eşiği</span><input name="on_threshold" type="number" step="any" value="${html(existing?.on_threshold ?? 27)}" required></label>
      <label><span>Kapatma eşiği (histerezis)</span><input name="off_threshold" type="number" step="any" value="${html(existing?.off_threshold ?? 25)}" required></label>
      <label class="full"><span>Hedef anahtar (Shelly / Tapo / MQTT)</span><select name="target">${optionRows(swOptions, selectedSw)}</select></label>
      <label><span>Min bekleme · sn</span><input name="min_dwell_seconds" type="number" min="10" max="3600" value="${html(existing?.min_dwell_seconds ?? 60)}" required></label>
      <label><span>Fotoperyot</span><select name="respect_photoperiod">${optionRows([["always", "Her zaman"], ["day_only", "Yalnız gündüz"], ["night_only", "Yalnız gece"]], existing?.respect_photoperiod || "always")}</select></label>
      <label class="full"><span>Sensör kesintisinde</span><select name="fail_safe">${optionRows([["off", "Anahtarı kapat (güvenli)"], ["keep", "Son durumu koru"]], existing?.fail_safe || "off")}</select></label>
      <label class="ga-checkbox full"><input type="checkbox" name="enabled" ${existing?.enabled !== false ? "checked" : ""}><span>Kural etkin</span></label>
    </div>`,
    onSubmit: async (data) => {
      const [target_device_id, target_channel_id] = String(data.get("target") || "").split("|");
      const rule = {
        id: existing?.id || id(),
        name: String(data.get("name") || "").trim(),
        enabled: data.get("enabled") === "on",
        source_metric: data.get("source_metric"),
        mode: data.get("mode"),
        on_threshold: Number(data.get("on_threshold")),
        off_threshold: Number(data.get("off_threshold")),
        target_device_id,
        target_channel_id,
        min_dwell_seconds: Number(data.get("min_dwell_seconds")),
        respect_photoperiod: data.get("respect_photoperiod"),
        fail_safe: data.get("fail_safe"),
      };
      const rules = JSON.parse(JSON.stringify(state.automation?.climate_rules || []));
      if (index >= 0) rules[index] = rule;
      else rules.push(rule);
      await api("/api/v1/automation/config", { method: "POST", body: JSON.stringify({ climate_rules: rules }) });
      dialog.close();
      await loadState();
      showToast("İklim kuralı kaydedildi.");
    },
  });
}

function openNotificationDialog() {
  openDialog({
    kicker: "Alarmlar",
    title: "Bildirim kanalı ekle",
    submitLabel: "Kanalı kaydet",
    body: `<div class="dialog-grid">
      <label><span>Kanal adı</span><input name="name" placeholder="Örn. Telefonum" required></label>
      <label><span>Tür</span><select name="type" data-notif-type>${optionRows([["ntfy", "ntfy.sh"], ["webhook", "Webhook (JSON POST)"], ["telegram", "Telegram Bot"]], "ntfy")}</select></label>
      <label class="full" data-notif-url><span>URL veya ntfy konusu</span><input name="url" placeholder="https://ntfy.sh/growasist-odam"></label>
      <label data-notif-tg hidden><span>Telegram Bot Token</span><input name="bot_token" type="password"></label>
      <label data-notif-tg hidden><span>Telegram Chat ID</span><input name="chat_id"></label>
      <label class="full"><span>Önem filtresi</span><select name="min_severity">${optionRows([["warning", "Uyarı ve Kritik"], ["critical", "Yalnız Kritik"]], "warning")}</select></label>
    </div>`,
    onSubmit: async (data) => {
      const type = data.get("type");
      const payload = {
        name: data.get("name"),
        type,
        enabled: true,
        min_severity: data.get("min_severity"),
        url: data.get("url"),
        bot_token: data.get("bot_token"),
        chat_id: data.get("chat_id"),
      };
      await api("/api/v1/notifications/save", { method: "POST", body: JSON.stringify(payload) });
      dialog.close();
      await loadState();
      showToast("Bildirim kanalı eklendi.");
    },
  });
  const sel = dialogBody.querySelector("[data-notif-type]");
  const update = () => {
    const tg = sel.value === "telegram";
    dialogBody.querySelector("[data-notif-url]").hidden = tg;
    dialogBody.querySelectorAll("[data-notif-tg]").forEach((n) => n.hidden = !tg);
  };
  sel.onchange = update;
  update();
}
