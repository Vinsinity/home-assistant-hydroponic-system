/* Device workspaces use only authenticated Core endpoints. */
let monitorKind = "all";
let monitorCircuit = "";
let workspaceRefreshPending = false;
const monitoringDetails = new Set();
const workspaceBlobs = new Set();
const monitorColumnsKey = "growasist.monitor.columns";
let monitorColumns = 5;
try {
  const savedColumns = Number(localStorage.getItem(monitorColumnsKey));
  if ([4, 5, 6].includes(savedColumns)) monitorColumns = savedColumns;
} catch (_) { /* The grid remains usable when browser storage is unavailable. */ }

function cleanupWorkspaceMedia() {
  workspaceBlobs.forEach((url) => URL.revokeObjectURL(url));
  workspaceBlobs.clear();
}

function deviceLabel(deviceId) {
  const network = state.device_registry?.devices?.[deviceId];
  if (network) return network.name || deviceId;
  const assignment = (state.hardware?.device_assignments || []).find((item) => `i2c_${state.hardware.i2c_bus ?? 1}_${Number(item.address).toString(16).padStart(2, "0")}` === deviceId);
  return assignment?.name || deviceId;
}

function qualityLabel(quality) {
  return ({valid: "Sayısal okuma", test: "Deneme ölçümü", not_ready: "Ölçüme hazır değil", suspect: "Kontrol gerekli", invalid: "Geçersiz ölçüm", stale: "Ölçüm eskidi", unavailable: "Okunamadı"})[quality] || "Bekleniyor";
}

const probeSetupOptions = [["unknown","Kurulum belirtilmedi"],["disconnected","Prob takılı değil"],["idle","Takılı, ölçümde değil"],["test","Deneme kabında"],["measuring","Yetiştirme ortamında"]];

function hasProbeSetup(deviceId) {
  return Object.hasOwn(state.probe_setups || {}, deviceId);
}

function openProbeSetup(deviceId) {
  const report = state.telemetry?.find((r) => r.device_id === deviceId)?.metadata?.operator_setup || state.probe_setups?.[deviceId] || {};
  openDialog({kicker:deviceLabel(deviceId),title:"Probun kullanım yeri",submitLabel:"Kaydet",body:`<label><span>Şu anki durum</span><select name="status">${optionRows(probeSetupOptions, report.status || "unknown")}</select></label><p class="ga-field-note">Bu bilgi senin bildirimin olarak saklanır. Kart hatası ve kalibrasyon bilgisi ayrıca gösterilir.</p><p class="ga-field-note">Deneme kabındaki sayılar ayrı ölçüm geçmişinde saklanır; yetiştirme ortalamalarına katılmaz. Probu ortama taşıdığında durumu güncelle ve izlediği ortamı seç.</p>${report.updated_at ? `<small class="ga-muted">Son bildirim: ${html(new Date(report.updated_at).toLocaleString("tr-TR"))}</small>` : ""}`,onSubmit:async (data) => {
    await api("/api/v1/telemetry/probe-setup",{method:"POST",body:JSON.stringify({device_id:deviceId,status:data.get("status")})});
    dialog.close(); await loadState(); showToast("Prob kurulumu kaydedildi. Yeni okumaya uygulanacak.");
  }});
}

function readingDiagnostics(item) {
  const meta = item.metadata || {};
  if (!meta.transport_state && !meta.raw_response) return "";
  const fresh = Date.now() - Date.parse(item.observed_at) <= Number(item.stale_after_seconds || 90) * 1000;
  const probe = meta.probe_state === "absent" ? "Kart prob yok kodu bildirdi" : "Kart prob bağlantısını ayrı bildirmiyor";
  const calibration = ({calibrated:"Kalibrasyon kayıtlı", uncalibrated:"Kalibrasyon kaydı yok", factory:"Fabrika kalibrasyonu", unknown:"Kalibrasyon durumu okunamadı"})[meta.calibration_state] || "Kalibrasyon durumu bilinmiyor";
  const report = meta.operator_setup;
  return `<small>${meta.transport_state === "responding" && fresh && item.quality !== "unavailable" ? "Kart yanıtı güncel" : "Güncel kart yanıtı bekleniyor"}</small><small>${html(probe)}</small><small>${html(calibration)}</small>${report ? `<small>Kullanıcı bildirimi: ${html(probeSetupOptions.find(([key]) => key === report.status)?.[1] || "Belirtilmedi")}</small>` : ""}${!["valid","test"].includes(item.quality) ? `<small>Ham yanıt: ${html(meta.raw_response ?? meta.raw_value ?? "—")}</small>` : ""}`;
}

function measurementValue(item) {
  if (!["valid", "test"].includes(item.quality) || item.value == null) return "—";
  if (item.kind === "camera" && item.value === "available") return "Erişilebilir";
  if (typeof item.value === "boolean") return item.value ? "Açık" : "Kapalı";
  return typeof item.value === "number" ? item.value.toLocaleString("tr-TR", {maximumFractionDigits: 3}) : String(item.value);
}

function readingAge(item) {
  const seconds = Math.max(0, (Date.now() - Date.parse(item.observed_at)) / 1000);
  if (!Number.isFinite(seconds)) return "Henüz okunmadı";
  if (seconds < 60) return `${Math.floor(seconds)} sn önce`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} dk önce`;
  return new Date(item.observed_at).toLocaleString("tr-TR");
}

function monitoringStrip() {
  const area = gaSelectedArea();
  const readings = (state.telemetry || []).filter((item) => item.kind === "sensor" && (!area || (item.area_id || state.tracking?.circuits?.[item.circuit_id]?.area_id) === area.id)).slice(0, 5);
  return `<section class="live-strip"><header><span>${area ? html(area.name) + " · " : ""}Canlı ölçümler</span><button class="text-button" data-open-monitor>İzlemeyi aç →</button></header><div class="live-values">${readings.length ? readings.map((item) => `<div><small>${html(item.name)}</small><b class="${item.quality === "valid" ? "" : "muted-reading"}">${html(measurementValue(item))} <em>${html(item.unit || "")}</em></b><small>${html(item.quality === "valid" ? readingAge(item) : qualityLabel(item.quality))}</small></div>`).join("") : '<p class="ga-muted">Ölçümleri görmek için İzleme bölümünden sensörü bu alanın ortamına bağla.</p>'}</div></section>`;
}

function monitoringChannelLabel(item) {
  const label = item.name || item.channel_id;
  const prefix = deviceLabel(item.device_id) + " · ";
  return label.startsWith(prefix) ? label.slice(prefix.length) : label;
}

function monitoringCard(deviceId, rows) {
  const name = deviceLabel(deviceId);
  const hardware = (state.hardware?.device_assignments || []).find((a) =>
    `i2c_${state.hardware.i2c_bus ?? 1}_${Number(a.address).toString(16).padStart(2, "0")}` === deviceId);
  const primary = rows.find((r) => r.channel_id === "tds") || rows.find((r) => r.channel_id === "ec") || rows[0];
  const secondary = rows.filter((r) => r !== primary);
  const qualityOrder = ["unavailable", "invalid", "not_ready", "stale", "suspect", "test", "valid"];
  const quality = qualityOrder.find((value) => rows.some((r) => r.quality === value)) || "unknown";
  const attention = !["valid", "test"].includes(quality);
  const contexts = new Set(rows.map((r) => r.circuit_id || ""));
  const context = rows.every((r) => r.metadata?.operator_setup?.status === "test") ? "Deneme kabı"
    : contexts.size > 1 ? "Birden fazla ortam"
    : state.tracking?.circuits?.[primary.circuit_id]?.name || "Ortam seçilmedi";
  const oldest = rows.reduce((a, b) => Date.parse(a.observed_at) < Date.parse(b.observed_at) ? a : b);
  const error = rows.find((r) => !["valid", "test"].includes(r.quality) && r.error)?.error;
  const uncalibrated = rows.some((r) => r.metadata?.calibration_state === "uncalibrated");
  return `<article class="monitor-card ${attention ? "needs-attention" : ""}" data-monitor-device="${html(deviceId)}">
    <header class="monitor-card-heading"><h2>${html(name)}</h2>${secondary.length ? `<button type="button" class="monitor-card-more" data-monitor-more="${html(deviceId)}" aria-label="${html(name + ' · ' + secondary.length + ' ek ölçümü aç')}">+${secondary.length}</button>` : ""}${hardware ? `<span class="monitor-address">0x${Number(hardware.address).toString(16).toUpperCase()}</span>` : ""}</header>
    <p class="monitor-card-context" title="${html(context)}">${html(context)}</p>
    <div class="monitor-card-readings"><div class="monitor-card-primary" data-monitor-channel="${html(primary.channel_id)}"><span>${html(monitoringChannelLabel(primary))}${primary.channel_id === "tds" ? ` · ${html(primary.unit || "ppm")}` : ""}</span><strong class="${["valid", "test"].includes(primary.quality) ? "" : "reading-attention"}">${html(measurementValue(primary))}${primary.channel_id === "tds" ? "" : `<small>${html(primary.unit || "")}</small>`}</strong></div>
    ${secondary.length ? `<dl class="monitor-card-secondary">${secondary.map((r) => `<div data-monitor-channel="${html(r.channel_id)}" title="${html(monitoringChannelLabel(r) + ' · ' + qualityLabel(r.quality) + ' · ' + readingAge(r))}"><dt>${html(({ec:"EC",salinity:"Tuz",specific_gravity:"SG"})[r.channel_id] || monitoringChannelLabel(r))}</dt><dd class="${["valid", "test"].includes(r.quality) ? "" : "reading-attention"}">${html(measurementValue(r))}${r.unit && r.unit !== "SG" ? ` <small>${html(r.unit)}</small>` : ""}</dd></div>`).join("")}</dl>` : ""}</div>
    ${error ? `<p class="monitor-card-error" title="${html(error)}">${html(error)}</p>` : ""}
    <div class="monitor-card-status"><span class="${quality === "valid" ? "reading-valid" : "reading-attention"}">${html(qualityLabel(quality))}</span>${uncalibrated ? '<small class="reading-attention">Kalibrasyon yok</small>' : ""}</div>
    <footer><small>${html(readingAge(oldest))}</small><div>${primary.kind === "switch" && primary.controllable ? `<button type="button" class="secondary-button compact" data-switch="${html(deviceId)}" data-channel="${html(primary.channel_id)}" ${primary.quality === "valid" ? "" : "disabled"}>${primary.value ? "Kapat" : "Aç"}</button>` : ""}${primary.kind === "camera" ? `<button type="button" class="secondary-button compact" data-camera="${html(deviceId)}" data-channel="${html(primary.channel_id)}">Görüntü al</button>` : ""}<button type="button" class="text-button" data-monitor-open="${html(deviceId)}" aria-label="${html(name + ' ayrıntıları')}">Ayrıntılar <span aria-hidden="true">↗</span></button></div></footer>
  </article>`;
}

function openMonitoringDevice(deviceId) {
  const rows = (state.telemetry || []).filter((r) => r.device_id === deviceId);
  if (!rows.length) { showToast("Bu cihaz için henüz ölçüm yok."); return; }
  openDialog({kicker:"Sensörler ve cihazlar",title:deviceLabel(deviceId),submitLabel:"Kapat",secondaryLabel:"İzlemeye dön",body:`<div class="monitor-device-inspector">${monitoringDevice(deviceId, rows)}</div>`,onSubmit:async () => dialog.close()});
  bindMonitoringActions(dialogBody);
}

function monitoringDevice(deviceId, rows) {
  const name = deviceLabel(deviceId);
  const hardware = (state.hardware?.device_assignments || []).find((a) =>
    `i2c_${state.hardware.i2c_bus ?? 1}_${Number(a.address).toString(16).padStart(2, "0")}` === deviceId);
  const atlas = hardware?.driver?.startsWith("atlas_");
  const test = rows.every((r) => r.metadata?.operator_setup?.status === "test");
  const environments = new Set(rows.map((r) => r.circuit_id || ""));
  const context = test ? "Deneme kabı · yetiştirmeye dahil değil"
    : environments.size > 1 ? "Kanallar farklı ortamlara bağlı"
    : state.tracking?.circuits?.[rows[0].circuit_id]?.name || "Ortam seçilmedi";
  const qualities = [...new Set(rows.map((r) => r.quality))];
  const sharedQuality = qualities.length === 1 ? qualities[0] : null;
  const calibrationStates = [...new Set(rows.map((r) => r.metadata?.calibration_state).filter(Boolean))];
  const calibration = calibrationStates.length === 1 ? ({calibrated:"Kalibrasyon kayıtlı", uncalibrated:"Kalibrasyon yok", factory:"Fabrika kalibrasyonu", unknown:"Kalibrasyon bilinmiyor"})[calibrationStates[0]] : "";
  const open = monitoringDetails.has(deviceId);
  const detailId = `monitor-details-${encodeURIComponent(deviceId)}`;
  const diagnostics = new Map();
  rows.forEach((r) => {
    const content = readingDiagnostics(r);
    if (content) diagnostics.set(content, [...(diagnostics.get(content) || []), monitoringChannelLabel(r)]);
  });
  const rawResponses = [...new Set(rows.map((r) => r.metadata?.raw_response).filter((r) => r != null))];
  const meta = rows[0].metadata || {};
  return `<section class="measurement-device" data-monitor-device="${html(deviceId)}">
    <header class="monitor-device-header">
      <div class="monitor-device-heading"><h2>${html(name)}</h2>${hardware ? `<span class="monitor-address">0x${Number(hardware.address).toString(16).toUpperCase()}</span>` : ""}<small>${html(context)}</small></div>
      <div class="monitor-device-tools">${sharedQuality ? `<span class="reading-quality ${sharedQuality === "valid" ? "reading-valid" : "reading-attention"}">${html(qualityLabel(sharedQuality))}</span>` : ""}${calibration ? `<span class="monitor-calibration ${calibrationStates[0] === "uncalibrated" ? "reading-attention" : ""}">${html(calibration)}</span>` : ""}${hasProbeSetup(deviceId) ? `<button type="button" class="text-button" data-probe-setup="${html(deviceId)}">Prob kurulumu</button>` : ""}${atlas ? `<button type="button" class="text-button" data-monitor-atlas="${hardware.address}">Ayarlar</button>` : ""}<button type="button" class="text-button monitor-details-toggle" data-monitor-details="${html(deviceId)}" aria-expanded="${open}" aria-controls="${html(detailId)}">Tanılama <span aria-hidden="true">⌄</span></button></div>
    </header>
    <div class="monitor-metrics">${rows.map((r) => {
      const attention = !["valid", "test"].includes(r.quality);
      return `<article class="monitor-metric">
        <div class="monitor-metric-label"><b>${html(monitoringChannelLabel(r))}</b><small>${html(readingAge(r))}</small></div>
        <strong class="monitor-value ${attention ? "reading-attention" : ""}">${html(measurementValue(r))} <small>${html(r.unit || "")}</small></strong>
        ${!sharedQuality ? `<span class="reading-quality ${r.quality === "valid" ? "reading-valid" : "reading-attention"}">${html(qualityLabel(r.quality))}</span>` : ""}
        ${attention && r.error ? `<p class="monitor-reading-error">${html(r.error)}</p>` : ""}
        ${environments.size > 1 ? `<small class="monitor-metric-environment">${html(state.tracking?.circuits?.[r.circuit_id]?.name || "Ortam seçilmedi")}</small>` : ""}
        <div class="monitor-metric-actions">${r.kind === "switch" && r.controllable ? `<button type="button" class="secondary-button compact" data-switch="${html(deviceId)}" data-channel="${html(r.channel_id)}" ${r.quality === "valid" ? "" : "disabled"}>${r.value ? "Kapat" : "Aç"}</button>` : ""}${r.kind === "camera" ? `<button type="button" class="secondary-button compact" data-camera="${html(deviceId)}" data-channel="${html(r.channel_id)}">Görüntü al</button>` : ""}${r.kind === "sensor" ? `<button type="button" class="text-button" data-history="${html(deviceId)}" data-channel="${html(r.channel_id)}" aria-label="${html(name + ' · ' + monitoringChannelLabel(r) + ' geçmişi')}">Geçmiş</button>` : ""}<button type="button" class="text-button" data-bind-reading="${html(deviceId)}" data-channel="${html(r.channel_id)}">Ortam seç</button></div>
      </article>`;
    }).join("")}</div>
    <div id="${html(detailId)}" class="monitor-diagnostics" ${open ? "" : "hidden"}>
      ${[...diagnostics].map(([content, channels]) => `<div>${diagnostics.size > 1 ? `<b>${html(channels.join(" · "))}</b>` : ""}${content}</div>`).join("") || '<p class="ga-muted">Bu cihaz ayrıntılı tanılama bildirmiyor.</p>'}
      ${atlas ? `<dl><dt>Yazılım</dt><dd>${html(meta.firmware || "Bilinmiyor")}</dd>${meta.probe_k ? `<dt>Prob K ayarı</dt><dd>${html(meta.probe_k.split(",").slice(1).join(","))}</dd>` : ""}${meta.temperature_setting ? `<dt>Kompanzasyon</dt><dd>${html(meta.temperature_setting.split(",").slice(1).join(","))} °C</dd>` : ""}</dl>` : ""}
      ${rawResponses.length ? `<div class="monitor-raw"><b>Ham yanıt</b>${rawResponses.map((raw) => `<code>${html(raw)}</code>`).join("")}</div>` : ""}
    </div>
  </section>`;
}

function renderMonitoringWorkspace() {
  const circuits = Object.values(state.tracking?.circuits || {}).filter((c) => c.status !== "archived");
  viewContent.innerHTML = `<section class="ga-workspace monitoring-workspace" data-monitor-layout="${monitorColumns}"><div class="ga-toolbar"><label><span>Cihaz türü</span><select data-monitor-kind>${optionRows([["all","Tümü"],["sensor","Sensörler"],["switch","Anahtarlar"],["camera","Kameralar"]], monitorKind)}</select></label><label><span>Ortam</span><select data-monitor-circuit>${optionRows([["","Tüm alanlardaki ortamlar"], ...circuits.map((c) => [c.id,`${c.area_id ? gaAreaName(c.area_id) + " · " : ""}${c.name}`])], monitorCircuit)}</select></label><fieldset class="monitor-layout"><legend>Satırda kart</legend><div>${[4,5,6].map((count) => `<button type="button" data-monitor-columns="${count}" aria-pressed="${count === monitorColumns}" aria-label="Satırda ${count} kart">${count}</button>`).join("")}</div></fieldset><div class="ga-actions"><button class="secondary-button" data-monitor-refresh>Şimdi oku</button><button class="primary-button" data-go-connections>Cihaz bağla</button></div></div><div class="monitor-grid-caption"><p data-monitor-count></p><small>Geçmiş ve ayarlar kart ayrıntılarında</small></div><div class="monitor-grid" data-live-readings></div><div data-monitor-empty></div><details class="monitor-atlas-tools"><summary>Atlas kart ayarları</summary><div class="ga-section-head"><p>Kalibrasyon, kompanzasyon ve pompa işlemleri.</p><button class="text-button" data-go-hardware>Kartları yönet →</button></div><div class="atlas-operations">${(state.hardware?.device_assignments || []).filter((a) => a.driver?.startsWith("atlas_")).map((a) => `<button class="secondary-button" data-atlas-operation="${a.address}">${html(a.name)} · Ayarlar</button>`).join("") || '<p class="ga-muted">Henüz tanımlı Atlas kartı yok.</p>'}</div></details></section>`;
  viewContent.querySelectorAll("[data-monitor-columns]").forEach((button) => button.onclick = () => {
    monitorColumns = Number(button.dataset.monitorColumns);
    try { localStorage.setItem(monitorColumnsKey, String(monitorColumns)); } catch (_) {}
    viewContent.querySelector(".monitoring-workspace").dataset.monitorLayout = String(monitorColumns);
    viewContent.querySelectorAll("[data-monitor-columns]").forEach((item) => item.setAttribute("aria-pressed", String(Number(item.dataset.monitorColumns) === monitorColumns)));
  });
  viewContent.querySelector("[data-monitor-kind]").onchange = (event) => { monitorKind = event.target.value; updateLiveReadings(); };
  viewContent.querySelector("[data-monitor-circuit]").onchange = (event) => { monitorCircuit = event.target.value; updateLiveReadings(); };
  viewContent.querySelector("[data-go-connections]").onclick = () => navigateTo("connections");
  viewContent.querySelector("[data-go-hardware]").onclick = () => navigateTo("setup", "hardware");
  viewContent.querySelector("[data-monitor-refresh]").onclick = async (event) => {
    const button = event.currentTarget; button.disabled = true; button.textContent = "Okunuyor…";
    try { await api("/api/v1/telemetry/refresh", {method: "POST", body: "{}"}); await refreshLiveReadings(); }
    catch (error) { showToast(error.message, true); }
    finally { button.disabled = false; button.textContent = "Şimdi oku"; }
  };
  viewContent.querySelectorAll("[data-atlas-operation]").forEach((button) => button.onclick = () => openAtlasOperation(Number(button.dataset.atlasOperation)));
  updateLiveReadings();
}

function updateLiveReadings() {
  const panel = viewContent.querySelector("[data-live-readings]");
  if (!panel) return;
  const focused = panel.contains(document.activeElement) ? {...document.activeElement.dataset} : null;
  const all = state.telemetry || [];
  const readings = all.filter((r) => (monitorKind === "all" || r.kind === monitorKind) && (!monitorCircuit || r.circuit_id === monitorCircuit));
  const groups = Map.groupBy ? Map.groupBy(readings, (r) => r.device_id) : readings.reduce((m, r) => m.set(r.device_id, [...(m.get(r.device_id) || []), r]), new Map());
  panel.innerHTML = [...groups].map(([deviceId, rows]) => monitoringCard(deviceId, rows)).join("") || '<p class="ga-empty">Bu seçimde ölçüm yok. Cihaz bağlantısını doğrula ve ilk okumanın gelmesini bekle.</p>';
  viewContent.querySelector("[data-monitor-count]").textContent = `${groups.size} cihaz · ${readings.length} ölçüm`;
  const pending = [...Object.keys(state.device_registry?.devices || {}), ...(state.hardware?.device_assignments || []).filter((a) => !a.driver?.includes("pmp") && a.driver !== "waveshare_motor_hat").map((a) => `i2c_${state.hardware.i2c_bus ?? 1}_${Number(a.address).toString(16).padStart(2,"0")}`)].filter((deviceId) => !all.some((r) => r.device_id === deviceId));
  viewContent.querySelector("[data-monitor-empty]").innerHTML = pending.length ? `<p class="ga-muted">Ölçüm beklenen cihazlar: ${pending.map((deviceId) => html(deviceLabel(deviceId))).join(", ")}. Bağlantılar ekranından erişim bilgilerini tamamlayabilirsin.</p>` : "";
  panel.querySelectorAll("[data-monitor-open], [data-monitor-more]").forEach((button) => button.onclick = () => openMonitoringDevice(button.dataset.monitorOpen || button.dataset.monitorMore));
  bindMonitoringActions(panel);
  if (focused) [...panel.querySelectorAll("button")].find((button) => Object.entries(focused).every(([key,value]) => button.dataset[key] === value))?.focus({preventScroll:true});
}

function bindMonitoringActions(panel) {
  panel.querySelectorAll("[data-monitor-details]").forEach((button) => button.onclick = () => {
    const deviceId = button.dataset.monitorDetails;
    const open = !monitoringDetails.has(deviceId);
    if (open) monitoringDetails.add(deviceId); else monitoringDetails.delete(deviceId);
    button.setAttribute("aria-expanded", String(open));
    button.closest("[data-monitor-device]").querySelector(".monitor-diagnostics").hidden = !open;
  });
  panel.querySelectorAll("[data-monitor-atlas]").forEach((button) => button.onclick = () => openAtlasOperation(Number(button.dataset.monitorAtlas)));
  panel.querySelectorAll("[data-probe-setup]").forEach((button) => button.onclick = () => openProbeSetup(button.dataset.probeSetup));
  panel.querySelectorAll("[data-history]").forEach((button) => button.onclick = () => openReadingHistory(button.dataset.history, button.dataset.channel));
  panel.querySelectorAll("[data-bind-reading]").forEach((button) => button.onclick = () => openReadingBinding(button.dataset.bindReading, button.dataset.channel));
  panel.querySelectorAll("[data-switch]").forEach((button) => button.onclick = () => openSwitchConfirmation(button.dataset.switch, button.dataset.channel));
  panel.querySelectorAll("[data-camera]").forEach((button) => button.onclick = () => openCameraSnapshot(button.dataset.camera, button.dataset.channel));
}

async function refreshLiveReadings() {
  if (!token || !state || workspaceRefreshPending) return;
  workspaceRefreshPending = true;
  try {
    const result = await api("/api/v1/telemetry/latest");
    state.telemetry = result.readings; state.monitoring = result.monitoring;
    if (!dialog.open && currentView === "monitoring") updateLiveReadings();
    if (!dialog.open && ["today", "journal"].includes(currentView)) {
      const readings = viewContent.querySelector('[data-nb-readings]');
      if (readings) readings.innerHTML = nbReadings();
      const strip = viewContent.querySelector(".live-strip");
      if (strip) { strip.outerHTML = monitoringStrip(); viewContent.querySelector("[data-open-monitor]").onclick = () => navigateTo("monitoring"); }
    }
  } finally { workspaceRefreshPending = false; }
}
setInterval(() => { if (["today", "journal", "monitoring"].includes(currentView) && !document.hidden) refreshLiveReadings().catch(() => {}); }, 10000);

function openReadingBinding(deviceId, channelId) {
  const key = `${deviceId}/${channelId}`;
  openDialog({kicker:"Ölçüm bağlantısı",title:"Hangi ortamı izliyor?",submitLabel:"Kaydet",body:`<p class="ga-muted">${html(deviceLabel(deviceId))} · ${html(channelId)}</p><label><span>Ortam</span><select name="circuit_id">${optionRows([["","Bağlantıyı kaldır"], ...Object.values(state.tracking?.circuits || {}).filter((c) => c.status !== "archived").map((c) => [c.id,`${c.area_id ? gaAreaName(c.area_id) + " · " : ""}${c.name}`])], state.channel_bindings?.[key]?.circuit_id || "")}</select></label>`,onSubmit:async (data) => {
    await api("/api/v1/telemetry/bind", {method:"POST",body:JSON.stringify({device_id:deviceId,channel_id:channelId,circuit_id:data.get("circuit_id")})}); dialog.close(); await loadState(); showToast("Bağlantı yeni ölçümlere uygulanacak.");
  }});
}

async function openReadingHistory(deviceId, channelId) {
  const initialQuality = state.telemetry?.find((r) => r.device_id === deviceId && r.channel_id === channelId)?.metadata?.operator_setup?.status === "test" ? "test" : "valid";
  openDialog({kicker:deviceLabel(deviceId),title:"Ölçüm geçmişi",submitLabel:"Kapat",body:`<label><span>Zaman aralığı</span><select data-history-period><option value="24">Son 24 saat</option><option value="168">Son 7 gün</option><option value="720">Son 30 gün</option></select></label><label><span>Ölçüm türü</span><select data-history-quality>${optionRows([["valid","Normal ölçümler"],["test","Deneme kabı ölçümleri"]],initialQuality)}</select></label><div data-history-chart><p class="ga-muted">Yükleniyor…</p></div>`,onSubmit:async () => dialog.close()});
  const panel = dialogBody.querySelector("[data-history-chart]");
  const load = async () => {
    const hours = Number(dialogBody.querySelector("[data-history-period]")?.value || 24);
    const result = await api(`/api/v1/telemetry/history?${new URLSearchParams({device_id:deviceId,channel_id:channelId,hours,limit:10000})}`);
    if (!panel.isConnected) return;
    const samples = result.samples;
    const quality = dialogBody.querySelector("[data-history-quality]").value;
    const valid = samples.filter((s) => s.quality === quality && typeof s.value === "number");
    if (!valid.length) { panel.innerHTML = '<p class="ga-empty">Bu türde ve zaman aralığında sayısal ölçüm yok.</p>'; return; }
    const values = valid.map((s) => s.value), low = Math.min(...values), high = Math.max(...values);
    const end = Date.now(), start = end - hours * 3600000;
    const x = (s) => 45 + (Date.parse(s.observed_at) - start) / (end - start) * 710;
    const y = (s) => 210 - (s.value - low) / (high - low || 1) * 165;
    const segments = []; let current = [], previous = null;
    for (const sample of samples) {
      if (sample.quality !== quality || typeof sample.value !== "number" || (previous && Date.parse(sample.observed_at) - Date.parse(previous.observed_at) > Number(previous.stale_after_seconds || 90) * 1000)) { if (current.length) segments.push(current); current = []; }
      if (sample.quality === quality && typeof sample.value === "number") current.push(sample);
      previous = sample;
    }
    if (current.length) segments.push(current);
    panel.innerHTML = `<svg class="history-chart" viewBox="0 0 800 255" role="img" aria-label="${html(channelId)} geçmişi; veri boşlukları kesik bırakılır"><line x1="45" y1="220" x2="755" y2="220"/><text x="45" y="22">${html(high.toFixed(2))} ${html(valid[0].unit || "")}</text><text x="45" y="247">${html(new Date(start).toLocaleString("tr-TR"))}</text><text x="755" y="247" text-anchor="end">Şimdi</text>${segments.map((segment) => segment.length > 1 ? `<polyline points="${segment.map((s) => `${x(s).toFixed(1)},${y(s).toFixed(1)}`).join(" ")}"/>` : `<circle cx="${x(segment[0]).toFixed(1)}" cy="${y(segment[0]).toFixed(1)}" r="3"/>`).join("")}</svg><p class="ga-muted">${valid.length} ${quality === "test" ? "deneme" : "sayısal"} ölçümü · En düşük ${html(low)} · En yüksek ${html(high)} ${html(valid[0].unit || "")}. ${samples.length >= 10000 ? "En yeni 10.000 kayıt gösteriliyor. " : ""}${quality === "test" ? "Deneme ölçümleri yetiştirme ortalamalarına katılmaz." : "Günlük ortalamalar Günlük ekranında; veri olmayan süreler ortalamaya katılmaz."}</p>`;
  };
  for (const selector of ["[data-history-period]", "[data-history-quality]"]) dialogBody.querySelector(selector).onchange = () => load().catch((error) => {panel.textContent = error.message;});
  await load().catch((error) => {panel.textContent = error.message;});
}

function openSwitchConfirmation(deviceId, channelId) {
  const reading = state.telemetry.find((r) => r.device_id === deviceId && r.channel_id === channelId);
  if (!reading) return;
  const on = !reading.value;
  openDialog({kicker:"Cihaz kontrolü",title:`${reading.name} ${on ? "açılsın" : "kapansın"} mı?`,submitLabel:on ? "Aç" : "Kapat",body:`<p>${html(deviceLabel(deviceId))}</p><p class="ga-muted">Bu işlem bağlı cihazı fiziksel olarak ${on ? "açar" : "kapatır"}. Son ölçülen durum: ${html(measurementValue(reading))}.</p>`,onSubmit:async () => {
    await api("/api/v1/devices/switch", {method:"POST",body:JSON.stringify({device_id:deviceId,channel_id:channelId,on,confirmed:true})}); dialog.close(); await loadState(); showToast("Cihazın yeni durumu doğrulandı.");
  }});
}

async function openCameraSnapshot(deviceId, channelId) {
  openDialog({kicker:"Kamera",title:deviceLabel(deviceId),submitLabel:"Kapat",body:'<div data-camera-image><p class="ga-muted">Görüntü alınıyor…</p></div>',onSubmit:async () => dialog.close()});
  const panel = dialogBody.querySelector("[data-camera-image]");
  let url = null;
  dialog.addEventListener("close", () => { if (url) { URL.revokeObjectURL(url); workspaceBlobs.delete(url); } }, {once:true});
  try {
    const response = await fetch(`/api/v1/camera/snapshot?${new URLSearchParams({device_id:deviceId,channel_id:channelId})}`, {headers:{Authorization:`Bearer ${token}`}});
    if (!response.ok) throw new Error("Kamera görüntüsü alınamadı. Bağlantı bilgilerini kontrol et.");
    const blob = await response.blob();
    if (!panel.isConnected || !dialog.open) return;
    url = URL.createObjectURL(blob); workspaceBlobs.add(url);
    panel.innerHTML = `<img class="ga-photo-expanded" src="${html(url)}" alt="${html(deviceLabel(deviceId))} anlık kamera görüntüsü"><p class="ga-muted">${html(new Date().toLocaleString("tr-TR"))} · Anlık kare</p>`;
  } catch (error) { if (panel.isConnected) panel.textContent = error.message; }
}

function renderConnectionsWorkspace() {
  const catalog = state.support_catalog?.iot || [];
  const connections = state.connections || [];
  viewContent.innerHTML = `<section class="ga-workspace"><div class="page-actions"><div><strong>Cihaz bağlantıları</strong><p>Cihazın erişim bilgilerini kaydet, bağlantıyı doğrula ve kullanacağın kanalları seç.</p></div><button class="secondary-button" data-network-open>Ağda cihaz bul</button></div><div class="connection-list">${connections.map((c) => `<article class="connection-row"><div><b>${html(c.name || c.type)}</b><small>${html(catalog.find((item) => item.type === c.type)?.name || c.type)} · ${html(c.host || c.url || "Kamera")}</small></div><div class="ga-actions"><button class="secondary-button" data-discover-connection="${html(c.id)}">Bağlan ve cihazları bul</button><button class="text-button" data-edit-connection="${html(c.id)}">Düzenle</button><button class="text-button" data-remove-connection="${html(c.id)}">Kaldır</button></div></article>`).join("") || '<p class="ga-empty">Henüz bağlantı yok. Aşağıdan cihaz ailesini seç.</p>'}</div><div class="ga-section-head"><h2>Bağlantı ekle</h2></div><div class="connector-catalog">${catalog.map((c) => `<article><h3>${html(c.name)}</h3><p>${html(c.qualification)}</p><small>${c.kinds.map((k) => ({sensor:"Sensör",switch:"Anahtar",camera:"Kamera"})[k]).join(" · ")}</small><button class="secondary-button" data-add-connection="${html(c.type)}">Bağlantı ekle</button></article>`).join("")}</div><details class="advanced-settings"><summary>Destek kapsamı</summary><p class="ga-muted">Shelly ve Tapo/Kasa için cihazın bildirdiği yetenekler kullanılır. Diğer markaları mevcut Home Assistant entegrasyonları veya MQTT üzerinden bağlayabilirsin. Zigbee, Thread ve Bluetooth cihazlarında uygun radyo veya ağ geçidi gerekir. Bir cihazın ağda görünmesi, tüm özelliklerinin çalıştığı anlamına gelmez.</p><p class="ga-muted">Atlas tarafında EZO I²C ailesi desteklenir. UART, USB Complete, OEM ve endüstriyel seriler ayrı taşıma sürücüsü gerektirir. Sürücü testleri fiziksel model doğrulamasından ayrı tutulur.</p></details></section>`;
  viewContent.querySelector("[data-network-open]").onclick = () => navigateTo("setup", "iot");
  viewContent.querySelectorAll("[data-add-connection]").forEach((button) => button.onclick = () => openConnectionDialog(button.dataset.addConnection));
  viewContent.querySelectorAll("[data-edit-connection]").forEach((button) => button.onclick = () => {const c = connections.find((item) => item.id === button.dataset.editConnection); openConnectionDialog(c.type, c);});
  viewContent.querySelectorAll("[data-discover-connection]").forEach((button) => button.onclick = () => discoverConnectionDevices(button.dataset.discoverConnection));
  viewContent.querySelectorAll("[data-remove-connection]").forEach((button) => button.onclick = () => {
    const c = connections.find((item) => item.id === button.dataset.removeConnection);
    openDialog({kicker:"Bağlantı",title:"Bağlantı kaldırılsın mı?",submitLabel:"Kaldır",body:`<p>${html(c.name || c.type)} bağlantısına bağlı cihazların yeni okumaları durur. Geçmiş korunur.</p>`,onSubmit:async () => {await api("/api/v1/connections/remove",{method:"POST",body:JSON.stringify({connection_id:c.id})});dialog.close();await loadState();}});
  });
}

function openConnectionDialog(type, existing = {}) {
  const catalog = state.support_catalog.iot.find((item) => item.type === type);
  if (!catalog) return;
  const labels = {name:"Bağlantı adı",host:"Cihaz / sunucu IP adresi",port:"Bağlantı noktası",username:type === "kasa" ? "Tapo / Kasa hesabı e-postası" : "Kullanıcı adı",password:"Parola",url:"Home Assistant adresi",token:"Uzun ömürlü erişim anahtarı",snapshot_url:"Anlık görüntü adresi",onvif_url:"ONVIF servis adresi",rtsp_url:"RTSP yayın adresi",profile_token:"Kamera profil kimliği"};
  const fields = ["name", ...catalog.fields];
  openDialog({kicker:"Cihaz bağlantısı",title:catalog.name,submitLabel:"Bağlantıyı kaydet",body:`<p class="ga-muted">${html(catalog.qualification)}</p><div class="dialog-grid">${fields.map((key) => {
    if (key === "tls") return `<label class="ga-checkbox"><input type="checkbox" name="tls" ${existing.tls ? "checked" : ""}><span>Şifreli MQTT bağlantısı (TLS)</span></label>`;
    if (key === "entity_ids") return `<label class="full"><span>Home Assistant varlıkları · her satıra bir kimlik</span><textarea name="entity_ids" placeholder="sensor.sera_sicaklik\nswitch.havalandirma\ncamera.sera">${html((existing.entity_ids || []).join("\n"))}</textarea><small class="ga-field-note">Boş bırakırsan erişilebilir desteklenen varlıklar listelenir; sonraki adımda seçersin.</small></label>`;
    if (key === "channels") return `<label class="full"><span>MQTT kanalları</span><textarea name="channels" rows="7" spellcheck="false">${html(JSON.stringify(existing.channels || [{id:"temperature",name:"Sıcaklık",kind:"sensor",state_topic:"grow/temperature",unit:"°C"}],null,2))}</textarea><small class="ga-field-note">Her kanalda id, name, kind ve state_topic gerekir. Anahtar için command_topic, payload_on ve payload_off eklenir.</small></label>`;
    const secret = ["password","token","snapshot_url","rtsp_url","onvif_url"].includes(key);
    const placeholder = secret && existing[`${key}_configured`] ? "Kayıtlı · değiştirmek için doldur" : key === "url" ? "http://homeassistant.local:8123" : "";
    return `<label class="${["url","snapshot_url","rtsp_url","onvif_url"].includes(key) ? "full" : ""}"><span>${html(labels[key] || key)}</span><input name="${html(key)}" type="${["password","token"].includes(key) ? "password" : key === "port" ? "number" : "text"}" value="${secret && existing.id ? "" : html(existing[key] || "")}" placeholder="${html(placeholder)}" autocomplete="${secret ? "new-password" : "off"}" ${key === "port" ? 'min="1" max="65535"' : ""}></label>`;
  }).join("")}</div>`,onSubmit:async (data) => {
    const payload = {type};
    if (existing.id) payload.id = existing.id;
    for (const key of fields) {
      if (key === "tls") payload[key] = data.get(key) === "on";
      else if (key === "entity_ids") payload[key] = String(data.get(key) || "").split(/[\n,]/).map((v) => v.trim()).filter(Boolean);
      else if (key === "channels") { try { payload[key] = JSON.parse(data.get(key) || "[]"); } catch (_) { throw new Error("MQTT kanal tanımları geçerli JSON olmalı."); } }
      else if (key === "port") { if (data.get(key)) payload[key] = Number(data.get(key)); }
      else payload[key] = String(data.get(key) || "").trim();
    }
    await api("/api/v1/connections/save",{method:"POST",body:JSON.stringify(payload)}); dialog.close();await loadState();navigateTo("connections");showToast("Bağlantı kaydedildi. Şimdi cihazları bulabilirsin.");
  }});
}

async function discoverConnectionDevices(connectionId) {
  openDialog({kicker:"Cihaz bağlantısı",title:"Kullanılacak cihazları seç",submitLabel:"Seçilenleri ekle",body:'<div data-connection-candidates><p class="ga-muted">Bağlantı doğrulanıyor…</p></div>',onSubmit:async (data) => {
    const selected = data.getAll("device_ids");
    if (!selected.length) throw new Error("En az bir cihaz seç.");
    await api("/api/v1/connections/enroll",{method:"POST",body:JSON.stringify({connection_id:connectionId,device_ids:selected})});dialog.close();await loadState();navigateTo("monitoring");showToast("Cihazlar eklendi. İlk okumalar hazırlanıyor.");
  }});
  const panel = dialogBody.querySelector("[data-connection-candidates]");
  dialogActions.querySelector('[type="submit"]').disabled = true;
  try {
    const response = await api("/api/v1/connections/discover",{method:"POST",body:JSON.stringify({connection_id:connectionId})});
    if (!panel.isConnected || !dialog.open) return;
    const devices = response.result?.devices || response.devices || [];
    panel.innerHTML = devices.length ? devices.map((d) => `<label class="candidate-check"><input type="checkbox" name="device_ids" value="${html(d.id)}"><span><b>${html(d.name)}</b><small>${html((d.channels || []).map((c) => c.name || c.id).join(" · ") || (d.capabilities || []).join(" · "))}</small></span></label>`).join("") : '<p class="ga-empty">Bu bağlantıda desteklenen cihaz bulunamadı.</p>';
    dialogActions.querySelector('[type="submit"]').disabled = !devices.length;
  } catch (error) { if (panel.isConnected) panel.innerHTML = `<p class="ga-error">${html(error.message)}</p>`; }
}

function openAtlasOperation(address) {
  let pumpRequestId = id();
  const assignment = state.hardware.device_assignments.find((a) => a.address === address);
  const probeId = `i2c_${state.hardware.i2c_bus ?? 1}_${Number(address).toString(16).padStart(2,"0")}`;
  const model = state.support_catalog.atlas.find((m) => m.driver === assignment?.driver);
  if (!model) return;
  const operationLabels = {mid:"Orta nokta (pH 7)",low:"Düşük nokta",high:"Yüksek nokta",clear:"Kalibrasyonu temizle",dry:"Kuru nokta",one:"Tek nokta",atmospheric:"Atmosferik oksijen",zero:"Sıfır oksijen",reference:"Referans değeri",temperature:"Sıcaklık referansı"};
  openDialog({kicker:"Atlas EZO",title:assignment.name,submitLabel:"Kapat",body:`${hasProbeSetup(probeId) ? `<button type="button" class="secondary-button" data-atlas-probe-setup>Prob kurulumu</button>` : ""}<p class="ga-muted">${html(model.notes || "Kartın üreticiye özgü işlemleri.")}</p><p><a href="${html(model.datasheet)}" target="_blank" rel="noreferrer">Üretici kullanım kılavuzu ↗</a></p>${model.capabilities.calibrate.length ? `<section><h3>Prob kalibrasyonu</h3><label><span>Kalibrasyon adımı</span><select data-atlas-cal-operation>${model.capabilities.calibrate.map((o) => `<option value="${html(o)}">${html(operationLabels[o] || o)}</option>`).join("")}</select></label><label><span>Referans değeri · gerektiğinde</span><input type="number" step="any" data-atlas-cal-value></label><p class="ga-field-note">Probu üretici kılavuzundaki referansa yerleştirip kararlı okumayı bekle. Bu işlem kartın kalibrasyonunu değiştirir.</p><button type="button" class="secondary-button" data-atlas-calibrate>Kalibrasyon adımını uygula</button><p data-atlas-result role="status"></p></section>` : ""}${["atlas_ph","atlas_ec","atlas_do"].includes(assignment.driver) ? `<section><h3>Sıcaklık kompanzasyonu</h3><label><span>Su sıcaklığını ölçen RTD</span><select data-atlas-temperature>${optionRows([["","Eşleme yok"], ...state.hardware.device_assignments.filter((a) => a.driver === "atlas_rtd").map((a) => [`i2c_${state.hardware.i2c_bus ?? 1}_${a.address.toString(16).padStart(2,"0")}`,a.name])], assignment.temperature_source_id || "")}</select></label><button type="button" class="secondary-button" data-atlas-save-options>Eşlemeyi kaydet</button></section>` : ""}${assignment.driver === "atlas_flo" ? `<label><span>Akış ölçer kalibrasyonundaki hacim birimi</span><select data-atlas-flow>${optionRows([["","Seçin"],["L","Litre"],["mL","Mililitre"],["gal","Galon"]],assignment.flow_volume_unit || "")}</select></label><button type="button" class="secondary-button" data-atlas-save-options>Birimi kaydet</button>` : ""}${model.kind === "pump" ? `<section><h3>Pompa kalibrasyonu</h3><p class="ga-field-note">Temiz su ve ayrı ölçüm kabıyla hacim/zaman kalibrasyonu yap.</p><button type="button" class="secondary-button" data-atlas-pump-calibration>Ölçümlü kalibrasyon</button></section><section><h3>Sınırlı pompa denemesi</h3><p class="ga-field-note">Hacim ve zaman kalibrasyonu tamamlanmış pompa gerekir. Çıkışı ayrı bir ölçüm kabına al. Bu işlem sıvı pompalar.</p><div class="dialog-grid"><label><span>Hacim · ml</span><input type="number" min="${model.capabilities.min_volume_ml}" max="${model.capabilities.max_volume_ml}" step="${model.capabilities.integer_volume ? 1 : 0.1}" value="${model.capabilities.min_volume_ml}" data-atlas-volume></label><label><span>Süre · saniye</span><input type="number" min="2" max="30" step="1" value="10" data-atlas-seconds></label></div><button type="button" class="secondary-button" data-atlas-pump>Ölçüm kabına pompalamayı başlat</button><p data-atlas-result role="status"></p></section>` : ""}`,onSubmit:async () => dialog.close()});
  dialogBody.querySelector("[data-atlas-probe-setup]")?.addEventListener("click", () => openProbeSetup(probeId));
  dialogBody.querySelector("[data-atlas-save-options]")?.addEventListener("click", async () => {
    try {
      const assignments = structuredClone(state.hardware.device_assignments), target = assignments.find((a) => a.address === address);
      const temp = dialogBody.querySelector("[data-atlas-temperature]"); if (temp) target.temperature_source_id = temp.value;
      const flow = dialogBody.querySelector("[data-atlas-flow]"); if (flow) target.flow_volume_unit = flow.value;
      await api("/api/v1/hardware",{method:"POST",body:JSON.stringify({device_assignments:assignments})}); dialog.close();await loadState();showToast("Prob ayarı kaydedildi.");
    } catch (error) {showToast(error.message,true);}
  });
  dialogBody.querySelector("[data-atlas-pump-calibration]")?.addEventListener("click", () => {dialog.close();openAtlasPumpCalibration(address, model);});
  const operation = async (button, endpoint, payload) => {
    button.disabled = true;
    const result = dialogBody.querySelector("[data-atlas-result]");
    result.textContent = "İşlem sürüyor…";
    try { await api(endpoint,{method:"POST",body:JSON.stringify(payload)});result.textContent = "İşlem kart yanıtıyla doğrulandı."; return true; }
    catch (error) { result.textContent = error.message; return false; }
    finally {button.disabled = false;}
  };
  dialogBody.querySelector("[data-atlas-calibrate]")?.addEventListener("click", (event) => {
    if (!confirm("Referans hazır ve prob kararlı mı? Seçilen kalibrasyon adımı karta uygulanacak.")) return;
    const value = dialogBody.querySelector("[data-atlas-cal-value]").value;
    operation(event.currentTarget,"/api/v1/i2c/calibrate",{address,operation:dialogBody.querySelector("[data-atlas-cal-operation]").value,value:value === "" ? null : Number(value),confirmed:true});
  });
  dialogBody.querySelector("[data-atlas-pump]")?.addEventListener("click", async (event) => {
    if (!confirm("Çıkış ayrı bir ölçüm kabında mı? Pompa şimdi belirtilen miktarda sıvı taşıyacak.")) return;
    const completed = await operation(event.currentTarget,"/api/v1/dosing/atlas",{address,volume_ml:Number(dialogBody.querySelector("[data-atlas-volume]").value),seconds:Number(dialogBody.querySelector("[data-atlas-seconds]").value),request_id:pumpRequestId,confirmed:true});
    if (completed) pumpRequestId = id();
  });
}

window.addEventListener("pagehide", cleanupWorkspaceMedia);
document.querySelector("[data-lock]").addEventListener("click", cleanupWorkspaceMedia);

function openAtlasPumpCalibration(address, model) {
  const requestId = id();
  const trial = model.capabilities.calibration_trial;
  openDialog({kicker:model.name,title:"Ölçüm kabını hazırla",submitLabel:"30 saniyelik ölçümü başlat",body:`<p>Pompa ${html(trial.volume_ml)} ml hedefiyle ${html(trial.seconds)} saniye çalışacak. Toplanan gerçek hacmi sonraki adımda gireceksin.</p><label class="candidate-check"><input name="water_only" type="checkbox" required><span>Temiz su kullanıyorum; çıkış ayrı ve yeterli hacimde bir ölçüm kabında.</span></label><label class="candidate-check"><input name="tubing_ready" type="checkbox" required><span>Hortum suyla dolu ve havasız; bağlantıları kontrol ettim.</span></label><p class="ga-field-note">Başlat düğmesi fiziksel pompayı çalıştırır. Sonuç 15 dakika geçerlidir. Başka pompa işlemi veya yeniden başlatma bu ölçümü geçersiz kılar.</p>`,onSubmit:async (data) => {
    const response = await api("/api/v1/dosing/atlas/calibration/run",{method:"POST",body:JSON.stringify({address,water_only:data.get("water_only") === "on",tubing_ready:data.get("tubing_ready") === "on",confirmed:true,request_id:requestId})});
    const result = response.result;
    dialog.close();
    openDialog({kicker:model.name,title:"Toplanan suyu ölç",submitLabel:"Gerçek hacmi karta kaydet",body:`<p>Pompanın durduğu doğrulandı. Ölçüm kabındaki gerçek miktarı gir.</p><label><span>Gerçek hacim · ml</span><input name="measured_volume_ml" type="number" min="${result.measured_volume_min_ml}" max="${result.measured_volume_max_ml}" step="any" required></label><p class="ga-field-note">Beklenen aralık ${result.measured_volume_min_ml}–${result.measured_volume_max_ml} ml. Fark belirginse hortumu ve kabı kontrol edip yeni deneme yap. Tahmini miktar girme.</p>`,onSubmit:async (measured) => {
      await api("/api/v1/dosing/atlas/calibration/complete",{method:"POST",body:JSON.stringify({address,run_token:result.run_token,measured_volume_ml:Number(measured.get("measured_volume_ml")),confirmed:true})});dialog.close();await loadState();showToast("Hacim/zaman kalibrasyonu karttan doğrulandı.");
    }});
  }});
}
