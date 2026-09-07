/* Plant instances, archived journals and authenticated local photographs. */
const gaTrackingUI = {
  initialized: false, cultivationId: "", plantId: "", day: "", showArchived: false,
  generation: 0, objectURLs: new Set(), observer: null, abort: null,
};

function gaTrackingRecords() { return state?.tracking || { circuits: {}, plants: {}, placements: [], bindings: {} }; }
function gaPlantInCycle(plant, cycleId) {
  return !cycleId || plant.cultivation_id === cycleId || (gaTrackingRecords().memberships || []).some((m) => m.plant_id === plant.id && m.cultivation_id === cycleId);
}
function gaSelectedEnvironment() { const t = gaTrackingRecords(); return t.circuits?.[t.selected_environment_id]; }
function gaCultivations() { return Array.isArray(state?.cultivations) ? state.cultivations : []; }
function gaInitializeSelection() {
  if (!gaTrackingUI.initialized) {
    gaTrackingUI.cultivationId = "";
    gaTrackingUI.day = localDate();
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
  if (!["tracking", "journal", "photos"].includes(view)) gaReleaseImages();
});
window.addEventListener("pagehide", gaReleaseImages);
document.querySelector("[data-lock]")?.addEventListener("click", gaReleaseImages);

function gaCultivationOptions(selected, includeAll = false) {
  return `${includeAll ? `<option value="" ${!selected ? "selected" : ""}>Tüm partiler</option>` : `<option value="" ${!selected ? "selected" : ""}>Döngüden bağımsız</option>`}${gaCultivations().map((item) =>
    `<option value="${html(item.id)}" ${item.id === selected ? "selected" : ""}>${html(item.name)}${item.active ? " · Aktif" : " · Arşiv"}</option>`).join("")}`;
}

function gaPlantOptions(selected, cultivationId, includeAll = false) {
  const plants = Object.values(gaTrackingRecords().plants || {}).filter((item) => !cultivationId || gaPlantInCycle(item, cultivationId));
  return `<option value="">${includeAll ? "Tüm bitkiler" : "Genel kayıt"}</option>${plants.map((item) =>
    `<option value="${html(item.id)}" ${item.id === selected ? "selected" : ""}>${html(item.label)}${item.status === "archived" ? " · Arşiv" : ""}</option>`).join("")}`;
}

function gaCircuitOptions(selected, activeOnly = false) {
  return `<option value="">Ortam seçilmedi</option>${Object.values(gaTrackingRecords().circuits || {})
    .filter((item) => !activeOnly || item.status !== "archived" || item.id === selected)
    .map((item) => `<option value="${html(item.id)}" ${item.id === selected ? "selected" : ""}>${html(item.name)}${item.status === "archived" ? " · Arşiv" : ""}</option>`).join("")}`;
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
    <label><span>Yetiştirme partisi</span><select data-ga-cultivation>${gaCultivationOptions(gaTrackingUI.cultivationId, true)}</select></label>
    ${plants ? `<label><span>Bitki</span><select data-ga-plant-filter>${gaPlantOptions(gaTrackingUI.plantId, gaTrackingUI.cultivationId, true)}</select></label>` : ""}
    ${day ? `<label><span>Gün</span><input type="date" data-ga-day value="${html(gaTrackingUI.day)}" max="${localDate()}"></label><div class="ga-actions"><button class="secondary-button" data-ga-today aria-pressed="${gaTrackingUI.day === localDate()}">Bugün</button><button class="secondary-button ga-clear-day" data-ga-all-days aria-pressed="${!gaTrackingUI.day}">Tüm günler${!gaTrackingUI.day ? " ✓" : ""}</button></div>` : ""}
  </div>`;
}

function gaBindFilters(renderWorkspace) {
  viewContent.querySelector("[data-ga-cultivation]")?.addEventListener("change", (event) => {
    gaTrackingUI.cultivationId = event.target.value;
    gaTrackingUI.plantId = "";
    if (renderWorkspace === renderJournalWorkspace && gaCultivations().some((item) => item.id === event.target.value && !item.active)) gaTrackingUI.day = "";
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
  viewContent.querySelector("[data-ga-today]")?.addEventListener("click", () => { gaTrackingUI.day = localDate(); renderWorkspace(); });
  viewContent.querySelector("[data-ga-all-days]")?.addEventListener("click", () => {
    gaTrackingUI.day = "";
    renderWorkspace();
  });
}

function renderEnvironmentsWorkspace() {
  gaBeginWorkspace();
  const tracking = gaTrackingRecords();
  const selected = gaSelectedEnvironment();
  const environments = Object.values(tracking.circuits || {});
  viewContent.innerHTML = `<div class="ga-workspace"><div class="page-actions"><div><strong>Yetiştirme ortamları</strong><p>Yöntem, medya ve alan burada saklanır. Seçili ortam yeni döngülerde otomatik kullanılır.</p></div><button class="primary-button" data-ga-add-environment>Ortam ekle</button></div>
    <p class="ga-environment-selection">Seçili ortam: <b>${html(selected?.name || "Henüz seçilmedi")}</b></p>
    ${environments.map((environment) => `<section class="ga-circuit"><header class="ga-section-head"><div><h2>${html(environment.name)}</h2><p>${html(environment.growing_method)} · ${html(environment.growing_medium || "Medya belirtilmedi")} · ${html(environment.area || "Alan belirtilmedi")}${environment.working_volume_l ? ` · ${html(environment.working_volume_l)} L` : ""}</p></div><div class="ga-actions"><button class="secondary-button" data-ga-select-environment="${html(environment.id)}" ${environment.status === "archived" || selected?.id === environment.id ? "disabled" : ""}>${selected?.id === environment.id ? "Seçili ortam ✓" : environment.status === "archived" ? "Arşiv" : "Bu ortamı kullan"}</button><button class="text-button" data-ga-edit-environment="${html(environment.id)}">Düzenle</button></div></header></section>`).join("") || '<p class="ga-empty">İlk ortamını bir kez tanımla; her döngüde yeniden girmen gerekmez.</p>'}</div>`;
  viewContent.querySelector("[data-ga-add-environment]").onclick = () => gaOpenCircuitDialog();
  viewContent.querySelectorAll("[data-ga-edit-environment]").forEach((b) => b.onclick = () => gaOpenCircuitDialog(tracking.circuits[b.dataset.gaEditEnvironment]));
  viewContent.querySelectorAll("[data-ga-select-environment]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await api("/api/v1/tracking/environments/select", {method:"POST", body:JSON.stringify({environment_id:b.dataset.gaSelectEnvironment})}); await loadState(); showToast("Seçili ortam kaydedildi. Yeni döngüler bu ortamı kullanacak."); }
    catch (error) { b.disabled = false; showToast(error.message, true); }
  });
}

function renderTrackingWorkspace() {
  gaBeginWorkspace();
  const tracking = gaTrackingRecords();
  const plants = Object.values(tracking.plants || {}).filter((item) => gaPlantInCycle(item, gaTrackingUI.cultivationId) && (gaTrackingUI.showArchived || item.status !== "archived"));
  viewContent.innerHTML = `<div class="ga-workspace"><div class="page-actions"><div><strong>Bitki kayıtları</strong><p>Bitkilerini döngü başlatmadan kaydet. Gözlem ve fotoğrafları bitkinin tüm geçmişinde saklanır.</p></div><button class="primary-button" data-ga-add-plant>Bitki ekle</button></div>
    ${gaFilterBar()}<label class="ga-checkbox"><input type="checkbox" data-ga-show-archived ${gaTrackingUI.showArchived ? "checked" : ""}> Arşivlenmiş bitkileri göster</label>
    <div class="ga-plant-list">${plants.map(gaPlantRow).join("") || '<p class="ga-empty">Bu seçimde bitki yok. İlk bitkini ekleyebilirsin.</p>'}</div></div>`;
  gaBindFilters(renderTrackingWorkspace);
  viewContent.querySelector("[data-ga-add-plant]").onclick = () => gaOpenPlantDialog();
  viewContent.querySelector("[data-ga-show-archived]").onchange = (event) => { gaTrackingUI.showArchived = event.target.checked; renderTrackingWorkspace(); };
  const actions = { edit: gaOpenPlantDialog, move: gaOpenMoveDialog, observe: gaOpenObservationDialog, archive: gaOpenArchiveDialog,
    photo: (plant) => openPhotoDialog({ plant_id: plant.id, cultivation_id: plant.cultivation_id, circuit_id: plant.circuit_id }),
    history: (plant) => { gaTrackingUI.plantId = plant.id; gaTrackingUI.cultivationId = ""; gaTrackingUI.day = ""; navigateTo("journal"); } };
  viewContent.querySelectorAll("[data-ga-plant-action]").forEach((button) => button.onclick = () => actions[button.dataset.gaPlantAction](tracking.plants[button.dataset.gaPlantId]));
}

function gaPlantRow(plant) {
  const active = plant.status !== "archived";
  const action = (key, label) => `<button class="text-button" data-ga-plant-action="${key}" data-ga-plant-id="${html(plant.id)}">${label}</button>`;
  return `<article class="ga-plant-row"><div class="ga-plant-label"><b>${html(plant.label)}</b><small>${html([gaTrackingRecords().circuits?.[plant.circuit_id]?.name, plant.slot].filter(Boolean).join(" · ") || (active ? "Henüz ortama yerleştirilmedi" : "Arşiv"))}</small></div>
    <div class="ga-plant-identity"><strong>${html(plant.cultivar || plant.species || "Bitki")}</strong><small>${html(plant.species || "")}</small></div>
    <div class="ga-plant-actions">${action("history", "Geçmiş")}${action("observe", "Gözlem")}${action("photo", "Fotoğraf")}${active ? `${action("move", "Taşı")}${action("edit", "Düzenle")}${action("archive", "Arşivle")}` : '<span class="ga-muted">Arşivlendi</span>'}</div></article>`;
}

function gaOpenCircuitDialog(circuit = {}) {
  openDialog({ kicker: "Yetiştirme ortamı", title: circuit.id ? "Ortamı düzenle" : "Ortam ekle", submitLabel: "Kaydet",
    body: `<div class="dialog-grid">
      <label><span>Ortam adı</span><input name="name" value="${html(circuit.name || "")}" maxlength="120" placeholder="RDWC 1" required></label>
      <label><span>Alan / çadır</span><input name="area" value="${html(circuit.area || "")}" maxlength="120" placeholder="Yetiştirme odası"></label>
      <label><span>Yetiştirme yöntemi</span><select name="growing_method">${optionRows(cultivationMethods, circuit.growing_method || "RDWC")}</select></label>
      <label><span>Medya</span><select name="growing_medium">${optionRows(growingMedia, circuit.growing_medium || "Water only")}</select></label>
      <label><span>Çalışma hacmi · L · isteğe bağlı</span><input name="working_volume_l" type="number" min="0" max="100000" step="0.001" value="${html(circuit.working_volume_l || "")}"></label>
      <label><span>Saat dilimi</span><input name="timezone" value="${html(circuit.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")}" placeholder="Europe/Istanbul" required></label>
      ${circuit.id ? `<label><span>Durum</span><select name="status"><option value="active" ${circuit.status !== "archived" ? "selected" : ""}>Aktif</option><option value="archived" ${circuit.status === "archived" ? "selected" : ""}>Arşiv</option></select></label>` : ""}
      ${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => api("/api/v1/tracking/environments/save", { method: "POST", body: JSON.stringify({
      growing_method: data.get("growing_method"), growing_medium: data.get("growing_medium"), circuit_id: circuit.id, name: data.get("name"), area: data.get("area"), working_volume_l: Number(data.get("working_volume_l")), timezone: data.get("timezone"), status: data.get("status") || "active",
    }) }), "Ortam kaydedildi.") });
}

function gaOpenPlantDialog(plant = {}) {
  openDialog({ kicker: "Bağımsız bitki kaydı", title: plant.id ? `${plant.label} · Düzenle` : "Bitki ekle", submitLabel: "Kaydet",
    body: `<p class="dialog-note">Döngü başlatırken bu bitkiyi seçili ortamına dahil edebilirsin.</p><div class="dialog-grid">
      <label><span>Bitki etiketi</span><input name="label" maxlength="64" value="${html(plant.label || "")}" placeholder="T-01" required></label>
      <label><span>Tür</span><input name="species" maxlength="120" value="${html(plant.species || "")}" list="ga-species"><datalist id="ga-species">${plantOptions().map((p) => `<option value="${html(p.name)}">`).join("")}</datalist></label>
      <label><span>Çeşit</span><input name="cultivar" maxlength="120" value="${html(plant.cultivar || "")}"></label>
      ${plant.id ? `<p class="ga-field-note full">Konum: ${html(gaTrackingRecords().circuits?.[plant.circuit_id]?.name || "Henüz yerleştirilmedi")}. Yer değişikliğini “Taşı” ile kaydedin.</p>` : gaTimeField()}
      ${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => {
      const payload = {plant_id:plant.id, label:data.get("label"), species:data.get("species"), cultivar:data.get("cultivar")};
      if (!plant.id) payload.occurred_at = gaOccurredAt(data);
      gaTrackingUI.cultivationId = "";
      return api("/api/v1/tracking/plants/save", {method:"POST", body:JSON.stringify(payload)});
    }, "Bitki kaydedildi.") });
}

function gaOpenMoveDialog(plant) {
  openDialog({ kicker: plant.label, title: "Bitkiyi taşı", submitLabel: "Taşınmayı kaydet",
    body: `<p class="dialog-note">Önceki konum ve o ortamdaki ölçüm geçmişi korunur.</p><div class="dialog-grid">
      <label><span>Yeni ortam</span><select name="circuit_id">${gaCircuitOptions(plant.circuit_id, true)}</select></label>
      <label><span>Yeni kova / konum</span><input name="slot" maxlength="64" value="${html(plant.slot || "")}"></label>
      ${gaTimeField()}<label class="full"><span>Not · isteğe bağlı</span><textarea name="note" maxlength="4000"></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => api("/api/v1/tracking/plants/move", { method: "POST", body: JSON.stringify({
      plant_id: plant.id, circuit_id: data.get("circuit_id"), slot: data.get("circuit_id") ? data.get("slot") : "", note: data.get("note"), occurred_at: gaOccurredAt(data),
    }) }), "Bitkinin yeni konumu kaydedildi.") });
}

function gaOpenArchiveDialog(plant) {
  openDialog({ kicker: plant.label, title: "Bitkiyi arşivle", submitLabel: "Arşivle",
    body: `<p class="dialog-note">Bitki bulunduğu kovadan çıkarılır. Geçmişi korunur; daha sonra gözlem ve fotoğraf ekleyebilirsiniz.</p><div class="dialog-grid">${gaTimeField()}<label class="full"><span>Not · isteğe bağlı</span><textarea name="note" maxlength="4000" placeholder="Hasat edildi, ortamdan çıkarıldı…"></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => api("/api/v1/tracking/plants/archive", { method: "POST", body: JSON.stringify({ plant_id: plant.id, occurred_at: gaOccurredAt(data), note: data.get("note") }) }), "Bitki arşivlendi.") });
}

function gaOpenObservationDialog(plant = {}) {
  const cultivationId = plant.id ? (gaTrackingUI.cultivationId || plant.cultivation_id || "") : gaTrackingUI.cultivationId;
  openDialog({ kicker: plant.label || "Yetiştirme günlüğü", title: "Gözlem ekle", submitLabel: "Gözlemi kaydet",
    body: `<div class="dialog-grid"><label><span>Yetiştirme partisi</span><select name="cultivation_id" data-ga-observation-cultivation>${gaCultivationOptions(cultivationId)}</select></label>
      <label><span>Bitki</span><select name="plant_id" data-ga-observation-plant ${plant.id ? "disabled" : ""}>${gaPlantOptions(plant.id || "", cultivationId)}</select></label>
      ${gaTimeField()}<label class="full"><span>Gözlem</span><textarea name="note" maxlength="4000" placeholder="Yaprak, kök veya gelişimde ne gözlemlediniz?" required></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => api("/api/v1/tracking/observations", { method: "POST", body: JSON.stringify({
      cultivation_id: data.get("cultivation_id"), plant_id: plant.id || data.get("plant_id") || "", occurred_at: gaOccurredAt(data), note: data.get("note"),
    }) }), "Gözlem günlüğe eklendi.") });
  document.querySelector("[data-ga-observation-cultivation]")?.addEventListener("change", (event) => {
    if (!plant.id) document.querySelector("[data-ga-observation-plant]").innerHTML = gaPlantOptions("", event.target.value);
  });
}

function gaJournalEventRow(event) {
  const labels = { circuit_updated: "Ortam güncellendi", plant_cycle_started: "Bitki döngüye katıldı", plant_cycle_finished: "Bitkinin döngüsü tamamlandı", plant_registered: "Bitki eklendi", plant_updated: "Bitki güncellendi", plant_moved: "Bitki taşındı", plant_archived: "Bitki arşivlendi", plant_observation: "Bitki gözlemi", media_attachment: "Fotoğraf eklendi" };
  const plant = gaTrackingRecords().plants?.[event.data?.plant_id];
  const grow = gaCultivations().find((item) => item.id === event.cultivation_id);
  const circuit = gaTrackingRecords().circuits?.[event.data?.circuit_id];
  const scope = [plant?.label, circuit?.name, !gaTrackingUI.cultivationId && grow?.name].filter(Boolean).join(" · ");
  if (!labels[event.type]) return `<div class="ga-event-wrap">${eventRow(event)}${scope ? `<p class="ga-event-scope">${html(scope)}</p>` : ""}</div>`;
  return `<article class="event-row ga-event-row"><span class="event-symbol">${event.type === "media_attachment" ? "□" : "•"}</span><span><b>${html(labels[event.type])}</b><small>${html(event.note || "")}</small>${scope ? `<small class="ga-event-scope">${html(scope)}</small>` : ""}</span><time datetime="${html(event.occurred_at || event.local_date)}">${html(event.local_date)}</time></article>`;
}

function renderJournalWorkspace() {
  const generation = gaBeginWorkspace();
  const events = (state.events || []).filter((event) => (!gaTrackingUI.cultivationId || event.cultivation_id === gaTrackingUI.cultivationId)
    && (!gaTrackingUI.plantId || event.data?.plant_id === gaTrackingUI.plantId)
    && (!gaTrackingUI.day || event.local_date === gaTrackingUI.day));
  const groups = {};
  [...events].sort((left, right) => String(right.occurred_at || right.created_at).localeCompare(String(left.occurred_at || left.created_at)))
    .forEach((event) => (groups[event.local_date] ||= []).push(event));
  const canAdd = true;
  viewContent.innerHTML = `<div class="ga-workspace"><div class="page-actions"><div><strong>Yetiştirme günlüğü</strong><p>Gözlemler, yapılan işlemler ve ölçümler aynı yerde.</p></div><div class="ga-actions">
    <button class="secondary-button" data-ga-journal-photo ${canAdd ? "" : "disabled"}>Fotoğraf ekle</button><button class="primary-button" data-ga-journal-add ${canAdd ? "" : "disabled"}>${gaTrackingUI.plantId ? "Gözlem ekle" : "Günlüğe ekle"}</button></div></div>
    ${gaFilterBar({ day: true, plants: true })}<section data-ga-archive-context class="ga-archive-context"></section>
    <section class="ga-daily-summary" data-ga-summary aria-live="polite"><p class="ga-muted">Ölçüm günleri yükleniyor…</p></section>
    <div class="ga-section-head"><h2>${gaTrackingUI.day ? html(gaTrackingUI.day) : "Tüm günler"}</h2><span class="ga-muted">${events.length} kayıt</span></div>
    <section class="journal-sheet">${Object.keys(groups).sort().reverse().map((day) => `<div class="journal-day"><div class="journal-date"><b>${html(day.slice(8, 10))}</b>${html(day.slice(0, 7))}</div><div class="event-list">${groups[day].map(gaJournalEventRow).join("")}</div></div>`).join("") || '<p class="ga-empty">Bu seçimde yazılı kayıt yok. Gözlem veya günlük notu ekleyebilirsin; ölçümler yukarıda ayrı gösterilir.</p>'}</section>
    <section data-ga-journal-photos></section></div>`;
  gaBindFilters(renderJournalWorkspace);
  viewContent.querySelector("[data-ga-journal-add]").addEventListener("click", () => gaTrackingUI.plantId ? gaOpenObservationDialog(gaTrackingRecords().plants[gaTrackingUI.plantId]) : gaOpenJournalDialog());
  viewContent.querySelector("[data-ga-journal-photo]").addEventListener("click", () => openPhotoDialog({ cultivation_id: gaTrackingUI.cultivationId, plant_id: gaTrackingUI.plantId }));
  gaRenderArchiveContext(generation);
  if (gaTrackingUI.day) gaLoadDailySummary(generation); else gaLoadMeasurementDays(generation);
  gaLoadGallery(viewContent.querySelector("[data-ga-journal-photos]"), generation, true);
}

async function gaRenderArchiveContext(generation) {
  const node = viewContent.querySelector("[data-ga-archive-context]");
  const cultivationId = gaTrackingUI.cultivationId;
  if (!node || !cultivationId) return;
  try {
    const response = state.active_cultivation?.id === cultivationId ? state.active_cultivation : await api(`/api/v1/cultivations/${encodeURIComponent(cultivationId)}`, { signal: gaTrackingUI.abort.signal });
    if (generation !== gaTrackingUI.generation || !node.isConnected) return;
    const grow = response.cultivation || response;
    node.innerHTML = `<details><summary>${html(grow.name)} <span>${grow.active ? "Aktif parti" : "Arşivlenmiş parti"}</span></summary><dl class="ga-context-grid"><div><dt>Başlangıç</dt><dd>${html(grow.start_date || "—")}</dd></div><div><dt>Bitki</dt><dd>${html(grow.identity?.plant_species || "—")} · ${html(grow.identity?.cultivar || "Çeşit belirtilmedi")}</dd></div><div><dt>Kullanılan profil</dt><dd>${html(grow.grow_profile_snapshot?.name || grow.identity?.grow_profile_name || "—")}</dd></div><div><dt>Son aşama</dt><dd>${html(state.stage_labels?.[grow.transitions?.at(-1)?.stage] || "—")}</dd></div></dl></details>`;
  } catch (error) {
    if (generation === gaTrackingUI.generation && node.isConnected && error.name !== "AbortError") node.innerHTML = `<p class="ga-error" role="alert">Parti ayrıntıları yüklenemedi: ${html(error.message)}</p>`;
  }
}

async function gaLoadMeasurementDays(generation, before = "") {
  const node = viewContent.querySelector("[data-ga-summary]");
  const params = new URLSearchParams({cultivation_id:gaTrackingUI.cultivationId, before});
  // Plant-specific history may span several environments. Never attribute the
  // whole installation's readings to an unplaced plant.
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
    node.querySelectorAll("[data-ga-measurement-day]").forEach((b) => b.onclick = () => {gaTrackingUI.day = b.dataset.gaMeasurementDay; renderJournalWorkspace();});
  } catch (error) { if (generation === gaTrackingUI.generation && error.name !== "AbortError") node.innerHTML = `<p class="ga-error">Ölçüm günleri yüklenemedi: ${html(error.message)}</p>`; }
}

function gaNumber(value) { return value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—"; }
async function gaLoadDailySummary(generation) {
  const node = viewContent.querySelector("[data-ga-summary]");
  if (!node) return;
  const params = new URLSearchParams({ day: gaTrackingUI.day });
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

function gaOpenJournalDialog() {
  const selectedId = gaTrackingUI.cultivationId;
  const types = [["user_note", "Not"], ["water_added", "Su ekleme"], ["water_changed", "Su değişimi"], ["nutrient_dose", "Besin uygulaması"], ["ph_dose", "pH uygulaması"], ["reservoir_volume", "Rezervuar hacmi"], ["maintenance", "Bakım"], ["calibration", "Kalibrasyon"]];
  const units = { water_added: "L", water_changed: "L", reservoir_volume: "L", nutrient_dose: "ml", ph_dose: "ml" };
  openDialog({ kicker: "Yetiştirme günlüğü", title: "Günlüğe ekle", submitLabel: "Kaydı ekle",
    body: `<div class="dialog-grid"><label><span>Yetiştirme partisi</span><select name="cultivation_id">${gaCultivationOptions(selectedId)}</select></label><label><span>Kayıt türü</span><select name="type" data-ga-event-type>${types.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
      <label><span>Gün</span><input name="local_date" type="date" value="${html(gaTrackingUI.day || localDate())}" max="${localDate()}" required></label>
      <label data-ga-amount hidden><span>Miktar · <i data-ga-unit></i></span><input name="amount" type="number" min="0.001" step="0.001" max="100000"></label>
      <label class="full"><span>Not</span><textarea name="note" maxlength="4000" required></textarea></label>${gaDialogError()}</div>`,
    onSubmit: async (data) => gaSaveDialog(() => {
      const type = data.get("type");
      return api("/api/v1/journal/events", { method: "POST", body: JSON.stringify({ cultivation_id: data.get("cultivation_id"), type, local_date: data.get("local_date"), note: data.get("note"),
        values: units[type] ? { amount: Number(data.get("amount")), unit: units[type] } : {} }) });
    }, "Kayıt günlüğe eklendi.") });
  document.querySelector("[data-ga-event-type]").addEventListener("change", (event) => {
    const unit = units[event.target.value];
    const field = document.querySelector("[data-ga-amount]");
    field.hidden = !unit;
    field.querySelector("input").required = Boolean(unit);
    field.querySelector("input").min = event.target.value === "reservoir_volume" ? "0" : "0.001";
    document.querySelector("[data-ga-unit]").textContent = unit || "";
  });
}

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
    let media = response.media || [];
    if (journal && gaTrackingUI.day) media = media.filter((item) => {
      const event = (state.events || []).find((event) => event.data?.media_id === (item.id || item.media_id));
      return (item.local_date || event?.local_date || (item.occurred_at ? new Date(new Date(item.occurred_at).getTime() - new Date(item.occurred_at).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "")) === gaTrackingUI.day;
    });
    media.sort((a, b) => String(b.occurred_at || b.created_at).localeCompare(String(a.occurred_at || a.created_at)));
    node.innerHTML = `${journal && media.length ? '<h2 class="ga-gallery-title">Günün fotoğrafları</h2>' : ""}${media.length ? `<div class="ga-gallery">${media.map((item) => {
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

function openPhotoDialog({ plant_id = "", cultivation_id = "", circuit_id = "" } = {}) {
  const selectedId = plant_id ? (cultivation_id || "") : (cultivation_id || gaTrackingUI.cultivationId);
  let previewURL = null;
  openDialog({ kicker: "Fotoğraf günlüğü", title: "Fotoğraf ekle", submitLabel: "Fotoğrafı kaydet",
    body: `<div class="dialog-grid"><label><span>Yetiştirme partisi</span><select name="cultivation_id" data-ga-photo-cultivation ${plant_id ? "disabled" : ""}>${gaCultivationOptions(selectedId)}</select></label>
      <label><span>Bitki</span><select name="plant_id" data-ga-photo-plant ${plant_id ? "disabled" : ""}>${gaPlantOptions(plant_id, selectedId)}</select></label>
      ${gaTimeField()}<label><span>Fotoğraf · en fazla 8 MB</span><input type="file" name="photo" data-ga-photo-file accept="image/jpeg,image/png,image/webp" required><small>JPEG, PNG veya WebP</small></label>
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
        plant_id: chosenPlant, circuit_id: chosenPlant ? "" : circuit_id, note: data.get("note"), occurred_at: gaOccurredAt(data) }) });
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
