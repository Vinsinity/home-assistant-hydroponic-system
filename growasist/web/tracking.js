/* Plant instances, archived journals and authenticated local photographs. */
const gaTrackingUI = {
  initialized: false, cultivationId: "", plantId: "", day: "", showArchived: false,
  generation: 0, objectURLs: new Set(), observer: null, abort: null,
};

function gaTrackingRecords() { return state?.tracking || { circuits: {}, plants: {}, placements: [], bindings: {} }; }
function gaPlantInCycle(plant, cycleId) {
  return !cycleId || plant.cultivation_id === cycleId || (gaTrackingRecords().memberships || []).some((m) => m.plant_id === plant.id && m.cultivation_id === cycleId);
}
function gaGrowingSettings() { const area=gaGrowingArea(); return area ? {...area.growing,id:area.environment_id,timezone:area.timezone} : null; }
function gaCultivations() { return Array.isArray(state?.cultivations) ? state.cultivations : []; }
function gaInitializeSelection() {
  if (!gaTrackingUI.initialized) {
    gaTrackingUI.cultivationId = "";
    gaTrackingUI.day = gaAreaDay();
    gaTrackingUI.initialized = true;
  }
  if (gaTrackingUI.cultivationId && !gaCultivations().some((item) => item.id === gaTrackingUI.cultivationId)) gaTrackingUI.cultivationId = "";
  const plant = gaTrackingRecords().plants?.[gaTrackingUI.plantId];
  if (!plant || (gaTrackingUI.cultivationId && !gaPlantInCycle(plant, gaTrackingUI.cultivationId))) gaTrackingUI.plantId = "";
}

function gaReleaseImages() {
  gaTrackingUI.generation += 1;
  gaTrackingUI.abort?.abort();
  gaTrackingUI.observer?.disconnect();
  gaTrackingUI.observer = null;
  for (const url of gaTrackingUI.objectURLs) URL.revokeObjectURL(url);
  gaTrackingUI.objectURLs.clear();
}

function gaBeginWorkspace() {
  gaInitializeSelection();
  gaReleaseImages();
  gaTrackingUI.abort = new AbortController();
  return gaTrackingUI.generation;
}

window.addEventListener("hashchange", () => {
  const view = window.location.hash.replace(/^#/, "").split("/")[0];
  if (!["today", "tracking", "journal", "photos"].includes(view)) gaReleaseImages();
});
window.addEventListener("pagehide", gaReleaseImages);
document.querySelector("[data-lock]")?.addEventListener("click", gaReleaseImages);

function gaCultivationOptions(selected, includeAll = false) {
  return `${includeAll ? `<option value="" ${!selected ? "selected" : ""}>Tüm döngüler</option>` : `<option value="" ${!selected ? "selected" : ""}>Döngüden bağımsız</option>`}${gaCultivations().map((item) =>
    `<option value="${html(item.id)}" ${item.id === selected ? "selected" : ""}>${html(item.name)}${item.active ? " · Aktif" : " · Arşiv"}</option>`).join("")}`;
}

function gaPlantOptions(selected, cultivationId, includeAll = false) {
  const plants = Object.values(gaTrackingRecords().plants || {}).filter((item) => !cultivationId || gaPlantInCycle(item, cultivationId));
  return `<option value="">${includeAll ? "Tüm bitkiler" : "Genel kayıt"}</option>${plants.map((item) =>
    `<option value="${html(item.id)}" ${item.id === selected ? "selected" : ""}>${html(item.label)}${item.status === "archived" ? " · Arşiv" : ""}</option>`).join("")}`;
}

function gaDateTimeInput(value = new Date()) {
  const now = value instanceof Date ? value : new Date(value);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function gaOccurredAt(data) {
  const raw = data.get("occurred_at");
  if (!raw || !Number.isFinite(new Date(raw).getTime())) throw new Error("Gerçekleşme zamanı seçin.");
  const input = document.querySelector('[data-dialog-form] [name="occurred_at"]');
  if (input?.dataset.gaInitialTime === raw && input.dataset.gaExactTime) return input.dataset.gaExactTime;
  return new Date(raw).toISOString();
}

function gaTimeField() {
  const now = new Date(), value = gaDateTimeInput(now);
  return `<label><span>Gerçekleşme zamanı</span><input name="occurred_at" type="datetime-local" value="${value}" max="${value}" data-ga-initial-time="${value}" data-ga-exact-time="${now.toISOString()}" required><small>Cihazınızın yerel saati</small></label>`;
}

function gaDialogError() { return '<p class="ga-error full" data-ga-dialog-error role="alert"></p>'; }
async function gaSaveDialog(operation, message) {
  const errorNode = document.querySelector("[data-ga-dialog-error]");
  if (errorNode) errorNode.textContent = "";
  try {
    await operation();
    document.querySelector("[data-dialog]").close();
    await loadState();
    showToast(message);
  } catch (error) {
    if (errorNode) errorNode.textContent = error.message || "İşlem tamamlanamadı.";
    throw error;
  }
}

function gaFilterBar({ day = false, plants = false } = {}) {
  return `<div class="ga-toolbar">
    <label><span>Döngü</span><select data-ga-cultivation>${gaCultivationOptions(gaTrackingUI.cultivationId, true)}</select></label>
    ${plants ? `<label><span>Bitki</span><select data-ga-plant-filter>${gaPlantOptions(gaTrackingUI.plantId, gaTrackingUI.cultivationId, true)}</select></label>` : ""}
    ${day ? `<label><span>Gün</span><input type="date" data-ga-day value="${html(gaTrackingUI.day)}" max="${gaAreaDay()}"></label><div class="ga-actions"><button class="secondary-button" data-ga-today aria-pressed="${gaTrackingUI.day === gaAreaDay()}">Bugün</button><button class="secondary-button ga-clear-day" data-ga-all-days aria-pressed="${!gaTrackingUI.day}">Tüm günler${!gaTrackingUI.day ? " ✓" : ""}</button></div>` : ""}
  </div>`;
}

function gaBindFilters(renderWorkspace) {
  viewContent.querySelector("[data-ga-cultivation]")?.addEventListener("change", (event) => {
    gaTrackingUI.cultivationId = event.target.value;
    gaTrackingUI.plantId = "";
    if (renderWorkspace === nbRenderJournal && gaCultivations().some((item) => item.id === event.target.value && !item.active)) gaTrackingUI.day = "";
    renderWorkspace();
  });
  viewContent.querySelector("[data-ga-plant-filter]")?.addEventListener("change", (event) => {
    gaTrackingUI.plantId = event.target.value;
    renderWorkspace();
  });
  viewContent.querySelector("[data-ga-day]")?.addEventListener("change", (event) => {
    gaTrackingUI.day = event.target.value;
    renderWorkspace();
  });
  viewContent.querySelector("[data-ga-today]")?.addEventListener("click", () => { gaTrackingUI.day = gaAreaDay(); renderWorkspace(); });
  viewContent.querySelector("[data-ga-all-days]")?.addEventListener("click", () => {
    gaTrackingUI.day = "";
    renderWorkspace();
  });
}

function gaOpenPlantDialog(plant = {}) {
  const environment = gaGrowingSettings(), area = gaGrowingArea(), newId = id();
  const cannabis = state.plant_catalog?.records?.cannabis;
  const breeders = state.plant_catalog?.breeders || {};
  const cultivars = (cannabis?.cultivars || []).filter((c) => c.active !== false);
  const breederList = Object.values(breeders)
    .filter((b) => cultivars.some((c) => c.breeder_id === b.id))
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const matchedCultivar = cultivars.find((c) => c.name === plant.cultivar || `${c.name}${breeders[c.breeder_id] ? ` · ${breeders[c.breeder_id].name}` : ""}` === plant.cultivar);
  const initBreeder = matchedCultivar?.breeder_id || "";
  const initGrowth = matchedCultivar?.growth_type || "";
  openDialog({ kicker: area?.name || "Bitkiler", title: plant.id ? `${plant.label} · Düzenle` : "Bitki ekle", submitLabel: "Bitkiyi kaydet",
    body: `<div class="dialog-grid">
      <label><span>Bitki adı / etiketi</span><input name="label" maxlength="64" value="${html(plant.label || "")}" placeholder="Örn. Kova-01" required></label>
      <label><span>Kova / konum</span><input name="slot" maxlength="64" value="${html(plant.slot || "")}" placeholder="Örn. Kova 1" ${plant.id ? "disabled" : ""}></label>
      <label><span>Marka / Breeder</span><select data-plant-breeder><option value="">Tüm markalar</option>${breederList.map((b) => `<option value="${html(b.id)}" ${b.id === initBreeder ? "selected" : ""}>${html(b.name)}</option>`).join("")}</select></label>
      <label><span>Büyüme tipi</span><select data-plant-growth><option value="">Tümü (Photo + Auto)</option><option value="photoperiod" ${initGrowth === "photoperiod" ? "selected" : ""}>Photoperiod</option><option value="autoflower" ${initGrowth === "autoflower" ? "selected" : ""}>Autoflower</option></select></label>
      <label class="full"><span>Çeşit / Strain</span><input name="cultivar" maxlength="120" value="${html(plant.cultivar || "")}" list="ga-cultivars" autocomplete="off" placeholder="Marka seç veya strain ara…"><datalist id="ga-cultivars"></datalist></label>
      <input type="hidden" name="species" value="${html(plant.species || cannabis?.name || "Cannabis / Marijuana")}">
      ${plant.id ? `<p class="ga-field-note full">Kova ve döngü değişikliğini bitki kartındaki “Konum / döngü” menüsünden yapabilirsin.</p>` : `<input type="hidden" name="circuit_id" data-new-plant-environment value="${html(environment?.id || '')}"><label class="ga-checkbox full" data-new-plant-cycle><input type="checkbox" name="join_cycle"><span></span></label><div class="ga-field-note full" data-no-cycle-note hidden>Aktif bir yetiştirme döngüsü yok. Bitkiyi kaydettikten sonra <b>Döngü</b> ekranından döngüye bağlayabilir veya <button type="button" class="text-button" data-open-start-from-plant>yeni döngü başlatabilirsin →</button></div><details class="advanced-settings full"><summary>Kayıt zamanı</summary><div class="dialog-grid">${gaTimeField()}</div></details>`}
      ${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => {
      const payload = {plant_id:plant.id || newId, catalog_plant_id:"cannabis", label:data.get("label"), species:data.get("species"), cultivar:data.get("cultivar")};
      if (!plant.id) {
        payload.occurred_at = gaOccurredAt(data); payload.circuit_id=data.get('circuit_id');
        payload.slot=payload.circuit_id ? data.get('slot') : '';
        const cycle=gaAreaCycle();
        payload.cultivation_id=data.get('join_cycle') === 'on' ? cycle?.id || '' : '';
      }
      return api("/api/v1/tracking/plants/save", {method:"POST", body:JSON.stringify(payload)});
    }, "Bitki kaydedildi.") });
  const refreshCultivars = () => {
    const bId = dialogBody.querySelector("[data-plant-breeder]")?.value || "";
    const gId = dialogBody.querySelector("[data-plant-growth]")?.value || "";
    const list = dialogBody.querySelector("#ga-cultivars");
    if (!list) return;
    list.innerHTML = cultivars
      .filter((c) => (!bId || c.breeder_id === bId) && (!gId || c.growth_type === gId))
      .map((c) => `<option value="${html(c.name)}${!bId && breeders[c.breeder_id] ? ` · ${html(breeders[c.breeder_id].name)}` : ""}"></option>`)
      .join("");
  };
  dialogBody.querySelector("[data-plant-breeder]")?.addEventListener("change", refreshCultivars);
  dialogBody.querySelector("[data-plant-growth]")?.addEventListener("change", refreshCultivars);
  refreshCultivars();
  if (!plant.id) {
    const cycle=gaAreaCycle(), label=dialogBody.querySelector('[data-new-plant-cycle]'), input=label.querySelector('input'), noCycle=dialogBody.querySelector('[data-no-cycle-note]');
    label.hidden=!cycle; input.disabled=!cycle; input.checked=Boolean(cycle);
    if (noCycle) noCycle.hidden = Boolean(cycle);
    label.querySelector('span').textContent=cycle ? `${cycle.name} döngüsüne bağla` : '';
    dialogBody.querySelector('[data-open-start-from-plant]')?.addEventListener('click', () => { dialog.close(); openPlannedStartDialog(); });
  }
}

function gaOpenMoveDialog(plant) {
  openDialog({ kicker: plant.label, title: "Konum ve döngü", submitLabel: "Kaydet",
    body: `<p class="dialog-note">Çadır içindeki kova veya saksı konumunu ve bitkinin döngüsünü düzenle.</p><div class="dialog-grid">
      <input type="hidden" name="circuit_id" value="${html(gaGrowingSettings()?.id || plant.circuit_id)}">
      <label><span>Yetiştirme döngüsü</span><select name="target_cultivation_id"><option value="">Döngü dışında devam et</option>${gaCultivations().filter(g=>g.active).map(g=>`<option value="${html(g.id)}" ${plant.cultivation_id===g.id?'selected':''}>${html(g.name)}</option>`).join('')}</select></label>
      <label><span>Yeni kova / konum</span><input name="slot" maxlength="64" value="${html(plant.slot || "")}"></label>
      ${gaTimeField()}<label class="full"><span>Not · isteğe bağlı</span><textarea name="note" maxlength="4000"></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => api("/api/v1/tracking/plants/move", { method: "POST", body: JSON.stringify({
      plant_id: plant.id, target_cultivation_id:data.get("target_cultivation_id"), circuit_id: data.get("circuit_id"), slot: data.get("circuit_id") ? data.get("slot") : "", note: data.get("note"), occurred_at: gaOccurredAt(data),
    }) }), "Bitkinin yeni konumu kaydedildi.") });

}

function gaOpenArchiveDialog(plant) {
  openDialog({ kicker: plant.label, title: "Bitkiyi arşivle", submitLabel: "Arşivle",
    body: `<p class="dialog-note">Bitki bulunduğu kovadan çıkarılır. Geçmişi korunur; daha sonra gözlem ve fotoğraf ekleyebilirsiniz.</p><div class="dialog-grid">${gaTimeField()}<label class="full"><span>Not · isteğe bağlı</span><textarea name="note" maxlength="4000" placeholder="Hasat edildi, ortamdan çıkarıldı…"></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => api("/api/v1/tracking/plants/archive", { method: "POST", body: JSON.stringify({ plant_id: plant.id, occurred_at: gaOccurredAt(data), note: data.get("note") }) }), "Bitki arşivlendi.") });
}

function gaOpenObservationDialog(plant = {}) { gaOpenEntry("plant_observation", {plant_id:plant.id || ""}); }
function gaJournalEventRow(event) { return gaDailyEventRow(event); }
async function gaRenderArchiveContext(generation) {
  const node = viewContent.querySelector("[data-ga-archive-context]");
  const cultivationId = gaTrackingUI.cultivationId;
  if (!node || !cultivationId) return;
  try {
    const response = state.active_cultivation?.id === cultivationId ? state.active_cultivation : await api(`/api/v1/cultivations/${encodeURIComponent(cultivationId)}`, { signal: gaTrackingUI.abort.signal });
    if (generation !== gaTrackingUI.generation || !node.isConnected) return;
    const grow = response.cultivation || response;
    node.innerHTML = `<details><summary>${html(grow.name)} <span>${grow.active ? "Aktif döngü" : "Tamamlanan döngü"}</span></summary><dl class="ga-context-grid"><div><dt>Başlangıç</dt><dd>${html(grow.start_date || "—")}</dd></div><div><dt>Bitki</dt><dd>${html(grow.identity?.plant_species || "—")} · ${html(grow.identity?.cultivar || "Çeşit belirtilmedi")}</dd></div><div><dt>Kullanılan profil</dt><dd>${html(grow.grow_profile_snapshot?.name || grow.identity?.grow_profile_name || "—")}</dd></div><div><dt>Son aşama</dt><dd>${html(state.stage_labels?.[grow.transitions?.at(-1)?.stage] || "—")}</dd></div></dl></details>`;
  } catch (error) {
    if (generation === gaTrackingUI.generation && node.isConnected && error.name !== "AbortError") node.innerHTML = `<p class="ga-error" role="alert">Döngü ayrıntıları yüklenemedi: ${html(error.message)}</p>`;
  }
}

async function gaLoadMeasurementDays(generation, before = "") {
  const node = viewContent.querySelector("[data-ga-summary]");
  const params = new URLSearchParams({cultivation_id:gaTrackingUI.cultivationId, before});
  params.set("timezone", gaGrowingArea()?.timezone || "Europe/Istanbul");
  // Limit sensor history to the dates when this plant was being tracked.
  if (gaTrackingUI.plantId) params.set("plant_id", gaTrackingUI.plantId);
  try {
    const response = await api(`/api/v1/telemetry/days?${params}`, {signal:gaTrackingUI.abort.signal});
    if (generation !== gaTrackingUI.generation || !node?.isConnected) return;
    const contents = response.days.map((item) => `<button class="secondary-button" data-ga-measurement-day="${html(item.day)}"><b>${html(item.day)}</b> · ${item.samples} okuma · ${item.valid_samples} geçerli</button>`).join("");
    if (!before) node.innerHTML = `<h2>Ölçüm bulunan günler</h2><p class="ga-field-note">Günü açarak ölçüm özetini ve o günün kayıtlarını görebilirsin.</p><div class="ga-day-index">${contents || '<p class="ga-empty ga-empty-small">Bu seçimde henüz ölçüm kaydı yok.</p>'}</div>`;
    else node.querySelector(".ga-day-index").insertAdjacentHTML("beforeend", contents);
    node.querySelector("[data-ga-more-days]")?.remove();
    if (response.next_before) node.insertAdjacentHTML("beforeend", '<button class="text-button" data-ga-more-days>Daha eski günler</button>');
    node.querySelector("[data-ga-more-days]")?.addEventListener("click", () => gaLoadMeasurementDays(generation, response.next_before));
    node.querySelectorAll("[data-ga-measurement-day]").forEach((b) => b.onclick = () => {gaTrackingUI.day = b.dataset.gaMeasurementDay; nbRenderJournal();});
  } catch (error) { if (generation === gaTrackingUI.generation && error.name !== "AbortError") node.innerHTML = `<p class="ga-error">Ölçüm günleri yüklenemedi: ${html(error.message)}</p>`; }
}

function gaNumber(value) { return value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—"; }
async function gaLoadDailySummary(generation) {
  const node = viewContent.querySelector("[data-ga-summary]");
  if (!node) return;
  const params = new URLSearchParams({ day: gaTrackingUI.day });
  params.set("timezone", gaGrowingArea()?.timezone || "Europe/Istanbul");
  if (gaTrackingUI.plantId) params.set("plant_id", gaTrackingUI.plantId);
  if (gaTrackingUI.cultivationId) params.set("cultivation_id", gaTrackingUI.cultivationId);
  try {
    const response = await api(`/api/v1/telemetry/summary?${params}`, { signal: gaTrackingUI.abort.signal });
    if (generation !== gaTrackingUI.generation || !node.isConnected) return;
    const metrics = response.metrics || [];
    node.innerHTML = `<h2>Günün ölçümleri</h2>${gaTrackingUI.plantId ? '<p class="ga-field-note">Ölçümler partinin ortak ortamı ve ölçümlerine aittir.</p>' : ""}${metrics.length ? `<div class="ga-metrics-scroll"><table class="ga-metrics"><thead><tr><th scope="col">Ölçüm</th><th scope="col">Ortalama</th><th scope="col">Min — maks</th><th scope="col">Veri kapsaması</th></tr></thead><tbody>${metrics.map((metric) => `<tr><th scope="row">${html(metric.name)}</th><td>${gaNumber(metric.mean)} ${html(metric.unit)}</td><td>${gaNumber(metric.min)} — ${gaNumber(metric.max)} ${html(metric.unit)}</td><td>${gaNumber(metric.coverage_percent)}%</td></tr>`).join("")}</tbody></table></div><p class="ga-field-note">Kapsama, günün ne kadarında geçerli ölçüm bulunduğunu gösterir.</p>` : '<p class="ga-empty ga-empty-small">Bu gün için ölçüm kaydı yok.</p>'}`;
  } catch (error) {
    if (generation === gaTrackingUI.generation && node.isConnected && error.name !== "AbortError") node.innerHTML = `<p class="ga-error" role="alert">Ölçüm özeti yüklenemedi: ${html(error.message)}</p>`;
  }
}

function gaOpenJournalDialog() { gaOpenEntry("user_note", {cultivation_id:gaTrackingUI.cultivationId,plant_id:gaTrackingUI.plantId}); }

function renderPhotosWorkspace() {
  const generation = gaBeginWorkspace();
  viewContent.innerHTML = `<div class="ga-workspace"><div class="page-actions"><div><strong>Fotoğraf günlüğü</strong><p>Aynı bitkinin gelişimini gün gün izleyin.</p></div><button class="primary-button" data-ga-photo-add >Fotoğraf ekle</button></div>${gaFilterBar({ plants: true })}<section data-ga-gallery aria-live="polite"><p class="ga-muted">Fotoğraflar yükleniyor…</p></section></div>`;
  gaBindFilters(renderPhotosWorkspace);
  viewContent.querySelector("[data-ga-photo-add]").addEventListener("click", () => openPhotoDialog({ cultivation_id: gaTrackingUI.cultivationId, plant_id: gaTrackingUI.plantId }));
  gaLoadGallery(viewContent.querySelector("[data-ga-gallery]"), generation);
}

async function gaLoadGallery(node, generation, journal = false) {
  if (!node) return;
  const params = new URLSearchParams();
  if (gaTrackingUI.cultivationId) params.set("cultivation_id", gaTrackingUI.cultivationId);
  if (gaTrackingUI.plantId) params.set("plant_id", gaTrackingUI.plantId);
  try {
    const response = await api(`/api/v1/media?${params}`, { signal: gaTrackingUI.abort.signal });
    if (generation !== gaTrackingUI.generation || !node.isConnected) return;
    const photoEvents = new Map((state.events || []).filter(e=>e.data?.media_id).map(e=>[e.data.media_id,e]));
    let media = (response.media || []).map(item=>({...item, local_date:item.local_date || photoEvents.get(item.id || item.media_id)?.local_date || new Intl.DateTimeFormat('sv-SE',{timeZone:item.timezone || gaGrowingArea()?.timezone || 'Europe/Istanbul'}).format(new Date(item.occurred_at || item.created_at))}));
    const voided = gaVoidIds();
    media = media.filter(item => !voided.has(photoEvents.get(item.id || item.media_id)?.id));
    if (journal && gaTrackingUI.day) media = media.filter((item) => {
      const event = (state.events || []).find((event) => event.data?.media_id === (item.id || item.media_id));
      return (item.local_date || event?.local_date || (item.occurred_at ? new Date(new Date(item.occurred_at).getTime() - new Date(item.occurred_at).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "")) === gaTrackingUI.day;
    });
    media.sort((a, b) => String(b.occurred_at || b.created_at).localeCompare(String(a.occurred_at || a.created_at)));
    node.innerHTML = `${journal && media.length ? `<h2 class="ga-gallery-title">${gaTrackingUI.day ? 'Günün fotoğrafları' : 'Fotoğraflar'}</h2>` : ""}${media.length ? `<div class="ga-gallery">${media.map((item) => {
      const plant = gaTrackingRecords().plants?.[item.plant_id];
      const label = plant?.label || "Genel kayıt";
      return `<figure class="ga-photo"><button class="ga-photo-image" data-ga-media-id="${html(item.id || item.media_id)}" aria-label="${html(label)} fotoğrafını büyüt"><img alt="${html(item.note || label)}" hidden loading="lazy"><span class="ga-image-status">Fotoğraf yükleniyor…</span></button><figcaption><b>${html(label)}</b><time>${html(item.local_date || String(item.occurred_at || item.created_at || "").slice(0, 10))}</time><p>${html(item.note || "")}</p></figcaption></figure>`;
    }).join("")}</div>` : journal ? "" : '<p class="ga-empty">Bu seçimde fotoğraf yok. İlk fotoğrafı ekleyerek görsel günlüğü başlatın.</p>'}`;
    gaHydrateImages(node, generation, media);
  } catch (error) {
    if (generation === gaTrackingUI.generation && node.isConnected && error.name !== "AbortError") node.innerHTML = `<p class="ga-error" role="alert">Fotoğraflar yüklenemedi: ${html(error.message)}</p>`;
  }
}

function gaHydrateImages(container, generation, media) {
  const load = async (button) => {
    const status = button.querySelector(".ga-image-status");
    try {
      const response = await fetch(`/api/v1/media/${encodeURIComponent(button.dataset.gaMediaId)}`, { headers: { Authorization: `Bearer ${token}` }, signal: gaTrackingUI.abort.signal });
      if (!response.ok) throw new Error(response.status === 401 ? "Oturumu yeniden açın." : `Fotoğraf açılamadı (${response.status}).`);
      const blob = await response.blob();
      if (generation !== gaTrackingUI.generation || !button.isConnected) return;
      const url = URL.createObjectURL(blob);
      gaTrackingUI.objectURLs.add(url);
      const image = button.querySelector("img");
      image.addEventListener("error", () => { status.textContent = "Görsel okunamadı."; status.hidden = false; image.hidden = true; }, { once: true });
      image.src = url;
      image.hidden = false;
      status.hidden = true;
      button.addEventListener("click", () => {
        const item = media.find((record) => (record.id || record.media_id) === button.dataset.gaMediaId);
        openDialog({ kicker: "Fotoğraf günlüğü", title: gaTrackingRecords().plants?.[item?.plant_id]?.label || "Fotoğraf", submitLabel: "Kapat",
          body: `<img class="ga-photo-expanded" src="${html(url)}" alt="${html(item?.note || "Yetiştirme fotoğrafı")}"><p class="ga-photo-caption">${html(item?.note || "")}</p>`, onSubmit: async () => document.querySelector("[data-dialog]").close() });
        document.querySelector("[data-dialog-cancel]").hidden = true;
      });
    } catch (error) {
      if (generation === gaTrackingUI.generation && button.isConnected && error.name !== "AbortError") { status.textContent = error.message; button.disabled = true; }
    }
  };
  const buttons = container.querySelectorAll("[data-ga-media-id]");
  if ("IntersectionObserver" in window) {
    gaTrackingUI.observer?.disconnect();
    gaTrackingUI.observer = new IntersectionObserver((entries, observer) => entries.forEach((entry) => { if (entry.isIntersecting) { observer.unobserve(entry.target); load(entry.target); } }), { rootMargin: "250px" });
    buttons.forEach((button) => gaTrackingUI.observer.observe(button));
  } else buttons.forEach(load);
}

function openPhotoDialog({ plant_id = "", cultivation_id = null, circuit_id = "" } = {}) {
  const selectedId = cultivation_id ?? (plant_id ? "" : ["journal","photos"].includes(currentView) ? gaTrackingUI.cultivationId : state.active_cultivation?.id || "");
  const capturedArea = gaGrowingArea()?.id || "", capturedEnvironment = circuit_id || gaGrowingSettings()?.id || "";
  let previewURL = null;
  openDialog({ kicker: "Fotoğraf günlüğü", title: "Fotoğraf ekle", submitLabel: "Fotoğrafı kaydet",
    body: `<div class="dialog-grid"><label><span>Döngü</span><select name="cultivation_id" data-ga-photo-cultivation ${plant_id ? "disabled" : ""}>${gaCultivationOptions(selectedId)}</select></label>
      <label><span>Bitki</span><select name="plant_id" data-ga-photo-plant ${plant_id ? "disabled" : ""}>${gaPlantOptions(plant_id, selectedId)}</select></label>
      ${gaJournalTimeField()}<label><span>Fotoğraf · en fazla 8 MB</span><input type="file" name="photo" data-ga-photo-file accept="image/jpeg,image/png,image/webp" required><small>JPEG, PNG veya WebP</small></label>
      <img class="ga-upload-preview full" data-ga-upload-preview alt="Seçilen fotoğrafın önizlemesi" hidden>
      <label class="full"><span>Not · isteğe bağlı</span><textarea name="note" maxlength="4000" placeholder="Bu fotoğrafta neyi takip ediyorsunuz?"></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(async () => {
      const file = data.get("photo");
      gaValidatePhoto(file);
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(new Error("Fotoğraf okunamadı."));
        reader.readAsDataURL(file);
      });
      const chosenPlant = plant_id || data.get("plant_id") || "";
      return api("/api/v1/media/upload", { method: "POST", body: JSON.stringify({ data: base64, cultivation_id: plant_id ? selectedId : data.get("cultivation_id"),
        plant_id: chosenPlant, ...(chosenPlant ? {} : {environment_id:gaCultivations().find(g=>g.id===data.get("cultivation_id"))?.environment_id || capturedEnvironment, area_id:gaCultivations().find(g=>g.id===data.get("cultivation_id"))?.area_id || capturedArea}), note: data.get("note"), ...gaEntryTime(data) }) });
    }, "Fotoğraf günlüğe eklendi.") });
  const photoDialog = document.querySelector("[data-dialog]");
  photoDialog.addEventListener("close", () => { if (previewURL) URL.revokeObjectURL(previewURL); }, { once: true });
  document.querySelector("[data-ga-photo-file]").addEventListener("change", (event) => {
    const errorNode = document.querySelector("[data-ga-dialog-error]");
    const preview = document.querySelector("[data-ga-upload-preview]");
    if (previewURL) URL.revokeObjectURL(previewURL);
    preview.hidden = true;
    errorNode.textContent = "";
    try { const file = event.target.files[0]; gaValidatePhoto(file); previewURL = URL.createObjectURL(file); preview.src = previewURL; preview.hidden = false; }
    catch (error) { errorNode.textContent = error.message; event.target.value = ""; }
  });
  document.querySelector("[data-ga-photo-cultivation]").addEventListener("change", (event) => {
    document.querySelector("[data-ga-photo-plant]").innerHTML = gaPlantOptions("", event.target.value);
  });
}

function gaValidatePhoto(file) {
  if (!(file instanceof File) || !file.size) throw new Error("Bir fotoğraf seçin.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("JPEG, PNG veya WebP fotoğraf seçin.");
  if (file.size > 8 * 1024 * 1024) throw new Error("Fotoğraf en fazla 8 MB olabilir.");
}
