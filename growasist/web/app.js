const app = document.querySelector("[data-app]");
const authGate = document.querySelector("[data-auth-gate]");
const authForm = document.querySelector("[data-auth-form]");
const authMessage = document.querySelector("[data-auth-message]");
const viewContent = document.querySelector("[data-view-content]");
const viewTitle = document.querySelector("[data-view-title]");
const viewKicker = document.querySelector("[data-view-kicker]");
const dialog = document.querySelector("[data-dialog]");
const dialogForm = document.querySelector("[data-dialog-form]");
const dialogKicker = document.querySelector("[data-dialog-kicker]");
const dialogTitle = document.querySelector("[data-dialog-title]");
const dialogBody = document.querySelector("[data-dialog-body]");
const dialogActions = document.querySelector("[data-dialog-actions]");
const toast = document.querySelector("[data-toast]");

const TOKEN_KEY = "growasist_api_token";
const eventLabels = {
  cultivation_started: "Yetiştirme başladı",
  cultivation_finished: "Yetiştirme tamamlandı",
  stage_transition: "Aşama değişti",
  user_note: "Not",
  water_added: "Su eklendi",
  water_changed: "Su değiştirildi",
  nutrient_dose: "Besin verildi",
  ph_dose: "pH düzenlendi",
  reservoir_volume: "Rezervuar ölçüldü",
  calibration: "Kalibrasyon",
  probe_setup_changed: "Prob kurulumu",
  maintenance: "Bakım",
  photo: "Fotoğraf",
  alarm: "Alarm",
  ai_recommendation: "Grow Assistant önerisi",
  plant_registered: "Bitki eklendi", plant_updated: "Bitki güncellendi", plant_moved: "Bitki taşındı", plant_archived: "Bitki arşivlendi", plant_observation: "Bitki gözlemi", media_attachment: "Fotoğraf", area_updated: "Alan güncellendi", circuit_updated: "Ortam güncellendi",
};
const eventSymbols = {
  cultivation_started: "↗", cultivation_finished: "■", stage_transition: "→",
  user_note: "N", water_added: "+", water_changed: "↻", nutrient_dose: "mL",
  ph_dose: "pH", reservoir_volume: "L", calibration: "C", maintenance: "M",
  photo: "□", alarm: "!", ai_recommendation: "✦",
};
const stageOrder = ["germination", "early_veg", "veg", "bloom", "darkness", "harvest"];
const cultivationMethods = [["RDWC","RDWC"],["DWC","DWC"],["NFT","NFT"],["Ebb and Flow","Ebb & Flow"],["Drip","Damla sulama"],["Aeroponics","Aeroponik"],["Kratky","Kratky"],["Coco","Coco"],["Soil","Toprak"]];
const growingMedia = [["","Seçin"],["Expanded clay","Kil bilyesi"],["Rockwool","Taş yünü"],["Coco coir","Coco coir"],["Perlite","Perlit"],["Soil","Toprak"],["Water only","Yalnız su"],["Mixed","Karışım"]];
const viewMeta = {
  cockpit: ["Yetiştirme", "Kokpit"],
  automation: ["Cihazlar", "Otomasyon"],
  today: ["Yetiştirme", "Bugün"],
  area: ["Yetiştirme", "Alan ayarları"],
  cycles: ["Yetiştirme", "Döngüler"], more: ["GrowAsist", "Diğer bölümler"],
  journal: ["Yetiştirme", "Günlük"],
  monitoring: ["Cihazlar", "İzleme"], tracking: ["Yetiştirme", "Bitkiler"], environments: ["Yetiştirme", "Alan ayarları"], photos: ["Yetiştirme", "Fotoğraf arşivi"],
  dosing: ["Yetiştirme", "Dozaj"],
  setup: ["Sistem", "Alan ve ışık"],
};
const setupViewIds = new Set(["overview", "plants", "profiles", "nutrients", "hardware", "iot"]);

let token = sessionStorage.getItem(TOKEN_KEY) || "";
let state = null;
let currentView = "cockpit";
let currentSetupView = "overview";
let selectedPlantId = "cannabis";
let selectedBreederId = "all";
let selectedProfileId = "";
let nutrientCatalogBrand = "all";
let nutrientLibraryView = "products";
let toastTimer = null;

function html(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[character]);
}

function id() {
  if (crypto.randomUUID) return crypto.randomUUID().replaceAll("-", "");
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function ownedNutrients() {
  const inventory = state?.nutrient_inventory || {};
  return (inventory.order || []).map((productId) => inventory.records?.[productId]).filter(Boolean);
}

function dayNumber(start) {
  if (!start) return 0;
  const first = new Date(`${start}T00:00:00`);
  const today = new Date(`${localDate()}T00:00:00`);
  return Math.max(1, Math.floor((today - first) / 86400000) + 1);
}

function showToast(message, error = false) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast show${error ? " error" : ""}`;
  toastTimer = setTimeout(() => { toast.className = "toast"; }, 3200);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { ...options, headers });
  let payload = {};
  try { payload = await response.json(); } catch (_) { /* Empty response. */ }
  if (response.status === 401) {
    sessionStorage.removeItem(TOKEN_KEY);
    token = "";
    showAuth("Erişim anahtarı kabul edilmedi.");
    throw new Error("Yetkisiz erişim");
  }
  if (!response.ok) {
    const error = new Error(payload.message || payload.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function showAuth(message = "") {
  authGate.hidden = false;
  app.hidden = true;
  authMessage.textContent = message;
  setTimeout(() => authForm.elements.token.focus(), 30);
}

async function loadState() {
  state = await api("/api/v1/bootstrap");
  authGate.hidden = true;
  app.hidden = false;
  applyRoute();
  render();
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = authForm.querySelector("button");
  token = authForm.elements.token.value.trim();
  if (!token) return;
  button.disabled = true;
  authMessage.textContent = "Bağlanıyor…";
  try {
    await loadState();
    sessionStorage.setItem(TOKEN_KEY, token);
    authForm.reset();
  } catch (error) {
    token = "";
    authMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.querySelector("[data-lock]").addEventListener("click", () => {
  sessionStorage.removeItem(TOKEN_KEY);
  token = "";
  state = null;
  showAuth("Oturum kilitlendi.");
});

function applyRoute() {
  let [view, setupView] = window.location.hash.replace(/^#/, "").split("/");
  if (view === "connections") {
    view = "setup"; setupView = "iot";
    history.replaceState(null, "", "#setup/iot");
  }
  currentView = ["cockpit", "automation", "journal", "today", "dosing", "setup", "monitoring", "tracking", "environments", "photos", "cycles", "more", "area"].includes(view) ? view : "cockpit";
  if (currentView === "environments" || (currentView === "setup" && (!setupView || setupView === "overview"))) {
    currentView = "area";
    history.replaceState(null, "", "#area");
  }
  if (currentView === "setup") {
    currentSetupView = setupViewIds.has(setupView) ? setupView : "overview";
  }
}

function syncNavigation() {
  nbRenderShell();
}

function navigateTo(view, setupView = null) {
  const nextHash = view === "setup" ? `#setup/${setupView || currentSetupView}` : `#${view}`;
  if (window.location.hash === nextHash) {
    applyRoute();
    window.scrollTo(0, 0);
    render();
  } else {
    window.location.hash = nextHash;
  }
}

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => navigateTo(button.dataset.view)));
document.querySelectorAll("[data-setup-shortcut]").forEach((button) => button.addEventListener("click", () => navigateTo("setup", button.dataset.setupShortcut)));
window.addEventListener("hashchange", () => {
  applyRoute();
  window.scrollTo(0, 0);
  render();
});

function render() {
  if (!state) return;
  syncNavigation();
  document.title = `${viewTitle.textContent} · GrowAsist`;
  if (typeof cleanupWorkspaceMedia === "function") cleanupWorkspaceMedia();
  if (currentView === "cockpit") renderCockpit();
  else if (currentView === "automation") renderAutomation();
  else if (currentView === "journal" || currentView === "today") nbRenderJournal();
  else if (currentView === "area") nbRenderAreaSettings();
  else if (currentView === "tracking") nbRenderPlants();
  else if (currentView === "photos") renderPhotosWorkspace();
  else if (currentView === "monitoring") renderMonitoringWorkspace();
  else if (currentView === "dosing") renderDosing(viewContent);
  else if (currentView === "setup") renderSetup();
  else if (currentView === "cycles") nbRenderCycle();
  else if (currentView === "more") renderMoreWorkspace();
  else nbRenderJournal();
}

function eventRow(event) {
  const amount = event.data?.amount != null ? ` · ${html(event.data.amount)} ${html(event.data.unit || "")}` : "";
  const measurements = Object.entries(event.data?.measurements || {}).map(([key, item]) => `${state.manual_metrics?.[key]?.label || key}: ${gaNumber(item.value)} ${item.unit}`).join(" · ");
  const note = event.type === "stage_transition"
    ? (state.stage_labels[event.data?.stage || event.note] || event.note)
    : (measurements || event.note || event.data?.url || "Açıklama yok");
  return `<article class="event-row">
    <span class="event-symbol">${html(eventSymbols[event.type] || "·")}</span>
    <span><b>${html(eventLabels[event.type] || event.type)}${amount}</b><small>${html(note)}</small></span>
    <time datetime="${html(event.local_date)}">${html(event.local_date)}</time>
  </article>`;
}

function field(section, key, label, value, options = {}) {
  const name = `${section}.${key}`;
  if (options.choices) return `<label><span>${html(label)}</span><select name="${name}">${options.choices.map(([id, text]) => `<option value="${html(id)}" ${value === id ? "selected" : ""}>${html(text)}</option>`).join("")}</select></label>`;
  return `<label class="${options.wide ? "wide" : ""}"><span>${html(label)}</span><input name="${name}" type="${options.type || "text"}" value="${html(value)}" ${options.min != null ? `min="${options.min}"` : ""} ${options.step ? `step="${options.step}"` : ""}></label>`;
}

function optionRows(choices, selected) {
  return choices.map(([value, label]) => `<option value="${html(value)}" ${value === selected ? "selected" : ""}>${html(label)}</option>`).join("");
}

function renderSetup() {
  const titles = {
    overview: "Alan ayarları", plants: "Bitki kütüphanesi", profiles: "Profiller",
    nutrients: "Besinler", hardware: "Yerel donanım", iot: "IoT cihazları",
  };
  const descriptions = {
    overview: ["Sistem", "Çadırının ölçülerini, ışıklarını ve yetiştirme ayarlarını düzenle."],
    plants: ["Kütüphane", "Bitki türlerini, çeşitleri ve kaynakları yönet."],
    profiles: ["Kütüphane", "Profiller, döngü boyunca kullanılacak aşamaları ve ölçüm hedeflerini saklar."],
    nutrients: ["Kütüphane", "Marka ürünlerini incele ve gerçekten kullandıklarını kendi listene ekle."],
    hardware: ["Sistem", "Kablolu kartları tanımla; kalibrasyon ve kart ayarlarını buradan yönet."],
    iot: ["Sistem", "Ağdaki cihazları bul, bağla ve yönet."],
  };
  const [group, description] = descriptions[currentSetupView] || descriptions.overview;
  const title = titles[currentSetupView] || "Kurulum";
  viewKicker.textContent = group;
  viewTitle.textContent = title;
  document.title = `${title} · GrowAsist`;
  viewContent.innerHTML = `<section class="setup-context"><p>${html(description)}</p></section>
    <div data-setup-panel></div>`;
  const panel = viewContent.querySelector("[data-setup-panel]");
  if (currentSetupView === "plants") renderPlants(panel);
  else if (currentSetupView === "profiles") renderProfiles(panel);
  else if (currentSetupView === "nutrients") renderNutrients(panel);
  else if (currentSetupView === "hardware") renderHardware(panel);
  else if (currentSetupView === "iot") renderIoT(panel);
  else renderSetupOverview(panel);
}

function renderSetupOverview(panel) {
  nbRenderAreaSettings();
}

function stageTargetFields(stage, target) {
  const fieldInput = (key, label, min, max, step) => `<label><span>${label}</span><input name="stage.${stage}.${key}" type="number" min="${min}" max="${max}" step="${step}" value="${html(target?.[key] ?? 0)}"></label>`;
  const basic = [
    fieldInput("planned_days", "Süre · gün", 1, 365, 1),
    fieldInput("photoperiod", "Işık · saat", 0, 24, .5),
    fieldInput("day_temperature", "Sıcaklık · °C", 0, 60, .1),
    fieldInput("humidity", "Nem · %", 0, 100, 1),
  ].join("");
  const advanced = [
    fieldInput("light_intensity", "Işık gücü · %", 0, 100, 1),
    fieldInput("night_temperature", "Gece sıcaklığı · °C", 0, 60, .1),
    fieldInput("vpd", "VPD · kPa", 0, 5, .01),
    fieldInput("co2", "CO₂ · ppm", 0, 5000, 10),
    fieldInput("water_temperature", "Su sıcaklığı · °C", 0, 40, .1),
    fieldInput("do_minimum", "Minimum DO · mg/L", 0, 30, .1),
  ].join("");
  return `${basic}<label><span>pH alt</span><input name="stage.${stage}.ph_min" type="number" min="0" max="14" step=".1" value="${html(target.ph_min)}"></label><label><span>pH üst</span><input name="stage.${stage}.ph_max" type="number" min="0" max="14" step=".1" value="${html(target.ph_max)}"></label><label><span>EC alt</span><input name="stage.${stage}.ec_min" type="number" min="0" max="10" step=".01" value="${html(target.ec_min)}"></label><label><span>EC üst</span><input name="stage.${stage}.ec_max" type="number" min="0" max="10" step=".01" value="${html(target.ec_max)}"></label><details class="advanced-settings full"><summary>Diğer hedefler</summary><div class="field-grid compact-grid">${advanced}</div></details>`;
}

const HIDDEN_CROPS = new Set(["tomato", "lettuce", "basil", "strawberry", "pepper", "cucumber"]);

function renderPlants(panel) {
  const plants = plantOptions();
  if (!selectedPlantId || !state.plant_catalog?.records?.[selectedPlantId] || HIDDEN_CROPS.has(selectedPlantId)) {
    selectedPlantId = plants.find((p) => p.id === "cannabis")?.id || plants[0]?.id || "";
  }
  const plant = state.plant_catalog?.records?.[selectedPlantId];
  if (!plant) {
    panel.innerHTML = '<p class="empty-list">Bitki kütüphanesi boş.</p>';
    return;
  }
  const breeders = state.plant_catalog?.breeders || {};
  const cultivars = plant.cultivars || [];
  const breederStats = Object.values(breeders)
    .map((b) => ({
      ...b,
      count: cultivars.filter((c) => c.breeder_id === b.id).length,
    }))
    .filter((b) => b.count > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  if (selectedBreederId !== "all" && !breederStats.some((b) => b.id === selectedBreederId)) {
    selectedBreederId = "all";
  }
  const activeBreeder = selectedBreederId === "all" ? null : breeders[selectedBreederId];
  panel.innerHTML = `<div class="library-layout">
    <aside class="library-index">
      <div class="library-tools">
        <input type="search" data-breeder-search placeholder="Marka / breeder ara">
        <button class="secondary-button compact" type="button" data-add-cultivar>+ Çeşit</button>
      </div>
      <div data-breeder-list>
        <button type="button" class="library-item ${selectedBreederId === "all" ? "active" : ""}" data-breeder-id="all" data-search="tüm markalar breeder hepsi">
          <span><b>Tüm markalar</b><small>${html(plant.name)} · tüm katalog</small></span>
          <em>${html(cultivars.length)}</em>
        </button>
        ${breederStats.map((b) => `<button type="button" class="library-item ${selectedBreederId === b.id ? "active" : ""}" data-breeder-id="${html(b.id)}" data-search="${html(`${b.name} ${b.country || ""}`.toLowerCase())}"><span><b>${html(b.name)}</b><small>${html(b.country || "Tohum bankası")}</small></span><em>${html(b.count)}</em></button>`).join("")}
      </div>
    </aside>
    <div class="library-detail">
      <div class="record-heading">
        <div>
          <span class="record-type">${activeBreeder ? html(activeBreeder.country || "Breeder") : "Cannabis Kütüphanesi"}</span>
          <h3>${activeBreeder ? html(activeBreeder.name) : "Tüm Cannabis Markaları"}</h3>
          <p>${activeBreeder ? `${html(activeBreeder.notes || "Tohum bankası çeşitleri")} · ${html(cultivars.filter((c) => c.breeder_id === activeBreeder.id).length)} çeşit` : `${html(cultivars.length)} çeşit · ${html(breederStats.length)} breeder · katalog ${html(state.plant_catalog.catalog_version || "yerel")}`}</p>
        </div>
        <button class="secondary-button" type="button" data-add-cultivar-top>+ Özel çeşit ekle</button>
      </div>
      <section class="cultivar-library">
        <header>
          <div>
            <h3>Çeşit / strain listesi</h3>
            <p>Markaya göre filtrelenmiş Photoperiod &amp; Autoflower çeşitleri.</p>
          </div>
          <div class="cultivar-filters">
            <label><span>Büyüme tipi</span>
              <select data-cultivar-growth>
                <option value="">Tümü (Photo + Auto)</option>
                <option value="photoperiod">Photoperiod</option>
                <option value="autoflower">Autoflower</option>
              </select>
            </label>
            <label><span>Çeşit ara</span>
              <input type="search" data-cultivar-search placeholder="Çeşit veya breeder ara">
            </label>
          </div>
        </header>
        <div class="cultivar-rows" data-cultivar-list>${cultivarRows(plant, breeders, "", selectedBreederId === "all" ? "" : selectedBreederId)}</div>
      </section>
      <details class="plant-identity-section">
        <summary style="cursor:pointer;font-weight:600;margin-bottom:8px;">Bitki temel bilgileri (${html(plant.name)})</summary>
        <form data-plant-form>
          <div class="field-grid">
            ${field("plant","name","Görünen ad",plant.name)}${field("plant","english_name","İngilizce ad",plant.english_name)}${field("plant","botanical_name","Botanik ad",plant.botanical_name)}
            ${field("plant","category","Kategori",plant.category)}<label class="wide"><span>Not</span><textarea name="plant.notes">${html(plant.notes)}</textarea></label>
          </div>
          <div class="toolbar-actions" style="margin-top:10px;"><button class="primary-button" type="submit">Bitkiyi kaydet</button></div>
        </form>
      </details>
    </div>
  </div>`;
  panel.querySelectorAll("[data-breeder-id]").forEach((button) => button.addEventListener("click", () => {
    selectedBreederId = button.dataset.breederId;
    renderSetup();
  }));
  panel.querySelector("[data-breeder-search]").addEventListener("input", (event) => {
    const query = event.target.value.trim().toLowerCase();
    panel.querySelectorAll("[data-breeder-id]").forEach((item) => {
      item.hidden = Boolean(query) && item.dataset.breederId !== "all" && !item.dataset.search.includes(query);
    });
  });
  panel.querySelector("[data-add-cultivar]")?.addEventListener("click", () => openAddCultivarDialog(plant, breeders));
  panel.querySelector("[data-add-cultivar-top]")?.addEventListener("click", () => openAddCultivarDialog(plant, breeders));
  panel.querySelector("[data-plant-form]")?.addEventListener("submit", savePlant);
  const filterCultivars = () => {
    const q = panel.querySelector("[data-cultivar-search]")?.value || "";
    const g = panel.querySelector("[data-cultivar-growth]")?.value || "";
    panel.querySelector("[data-cultivar-list]").innerHTML = cultivarRows(
      plant,
      breeders,
      q,
      selectedBreederId === "all" ? "" : selectedBreederId,
      g,
    );
  };
  panel.querySelector("[data-cultivar-search]")?.addEventListener("input", filterCultivars);
  panel.querySelector("[data-cultivar-growth]")?.addEventListener("change", filterCultivars);
}

function profilePlanSummary(profile) {
  const enabled = Object.values(profile.stages || {}).filter(stage => stage.enabled);
  const days = enabled.reduce((total, stage) => total + (Number(stage.planned_days) || 0), 0);
  return enabled.length ? `${enabled.length} aşama · ${days} gün plan` : "Etkin aşama yok";
}

function renderProfiles(panel) {
  const profiles = growProfileOptions();
  if (!selectedProfileId || !state.grow_profiles?.records?.[selectedProfileId]) selectedProfileId = profiles[0]?.id || "";
  const profile = state.grow_profiles?.records?.[selectedProfileId];
  if (!profile) {
    panel.innerHTML = `<section class="empty-profile-library"><span class="record-type">Profil kütüphanesi</span><h3>Henüz profil yok</h3><p>Aşama planını ve ölçüm hedeflerini bir profile kaydet; döngü başlatırken bu profili seç.</p><button class="primary-button" type="button" data-add-profile>Yeni profil oluştur</button></section>`;
    panel.querySelector("[data-add-profile]").addEventListener("click", openAddProfileDialog);
    return;
  }
  const stages = profile.stages || {};
  panel.innerHTML = `<div class="library-layout profile-workspace">
    <aside class="library-index"><div class="profile-library-heading"><h3>Kayıtlı profiller</h3><button class="secondary-button compact" type="button" data-add-profile>+ Yeni profil</button></div>
      <div>${profiles.map((item) => `<button type="button" class="library-item ${item.id === profile.id ? "active" : ""}" data-profile-id="${html(item.id)}"><span><b>${html(item.name)}</b><small>${html(profilePlanSummary(item))}</small></span></button>`).join("")}</div>
    </aside>
    <form class="library-detail" data-profile-form>
      <div class="record-heading"><div><span class="record-type">${profile.starter ? "Hazır şablon" : "Kendi profilin"}</span><h3>${html(profile.name)}</h3><p data-profile-summary>${html(profilePlanSummary(profile))}</p></div><div class="record-actions"><button class="secondary-button compact" type="button" data-duplicate-profile>Kopyala</button><button class="danger-button" type="button" data-delete-profile>Sil</button><button class="primary-button" type="submit">Kaydet</button></div></div>
      <section class="profile-identity"><div class="field-grid simple-grid"><label><span>Profil adı</span><input name="profile.name" value="${html(profile.name)}" maxlength="96" required></label><label class="wide"><span>Kullanım amacı ve notlar</span><textarea name="profile.description" maxlength="1200" aria-describedby="profile-purpose-help">${html(profile.description)}</textarea><small id="profile-purpose-help" class="profile-help">Bu profili hangi amaçla kullanacağını belirt.</small></label></div></section>
      <details class="profile-guide"><summary>Profil hakkında</summary><p>Profil, aşama sürelerini ve ölçüm hedeflerini saklar. Bitki türüyle otomatik eşleştirme yapmaz; başlamış döngülerin ayarlarını değiştirmez.</p><p>Ürünleri Besinler, pompa ve doz ayarlarını Dozaj bölümünden yönetebilirsin.</p></details>
      <section class="target-ledger"><header><div><h3>Aşamalar</h3><p>Ayarlarını görmek için bir aşamayı aç.</p></div></header>
        ${stageOrder.map((stage) => { const target = stages[stage] || {}; return `<details class="target-row"><summary><span><b>${html(state.stage_labels[stage] || stage)}</b><small>${target.enabled ? `${html(target.planned_days)} gün · Işık ${html(target.photoperiod)} saat/gün` : "Planda kapalı"}</small></span><label class="inline-check"><input name="stage.${stage}.enabled" type="checkbox" ${target.enabled ? "checked" : ""}> Plana dahil</label></summary><div class="field-grid compact-grid">
          ${stageTargetFields(stage, target)}
        </div></details>`; }).join("")}
      </section>
    </form>
  </div>`;
  panel.querySelectorAll("[data-profile-id]").forEach((button) => button.addEventListener("click", () => { selectedProfileId = button.dataset.profileId; renderSetup(); }));
  if (window.matchMedia("(max-width: 760px)").matches) {
    const active = panel.querySelector("[data-profile-id].active");
    const list = active?.parentElement;
    if (list) list.scrollLeft += active.getBoundingClientRect().left - list.getBoundingClientRect().left;
  }
  panel.querySelector("[data-add-profile]").addEventListener("click", openAddProfileDialog);
  panel.querySelector("[data-duplicate-profile]").addEventListener("click", duplicateSelectedProfile);
  panel.querySelector("[data-delete-profile]").addEventListener("click", deleteSelectedProfile);
  panel.querySelector("[data-profile-form]").addEventListener("submit", saveProfile);
}

function cultivarRows(plant, breeders, query = "", breederId = "", growthType = "") {
  const search = query.trim().toLowerCase();
  const rows = (plant.cultivars || [])
    .filter((item) => item.active !== false)
    .filter((item) => !breederId || item.breeder_id === breederId)
    .filter((item) => !growthType || item.growth_type === growthType)
    .filter((item) => !search || `${item.name} ${item.growth_type} ${breeders[item.breeder_id]?.name || ""}`.toLowerCase().includes(search))
    .sort((a, b) => (breeders[a.breeder_id]?.name || "").localeCompare(breeders[b.breeder_id]?.name || "", "tr") || a.name.localeCompare(b.name, "tr"));
  return rows.length ? rows.map((item) => `<div class="cultivar-row"><b>${html(item.name)}</b><span>${html(item.growth_type === "autoflower" ? "Autoflower" : "Photoperiod")}</span><small>${html(breeders[item.breeder_id]?.name || "Kaynak belirtilmedi")}</small></div>`).join("") : '<p class="empty-list">Eşleşen çeşit yok.</p>';
}

function openAddCultivarDialog(plant, breeders) {
  const breederOpts = Object.values(breeders).map((b) => [b.id, b.name]);
  openDialog({
    kicker: "Cannabis Genetik Kütüphanesi", title: "Yeni çeşit ekle", submitLabel: "Çeşidi ekle",
    body: `<div class="dialog-grid">
      <label class="full"><span>Çeşit / Strain adı</span><input name="name" maxlength="96" required placeholder="Örn. Blue Dream"></label>
      <label><span>Marka / Breeder</span><select name="breeder_id">${optionRows(breederOpts, selectedBreederId !== "all" ? selectedBreederId : breederOpts[0]?.[0] || "")}</select></label>
      <label><span>Büyüme tipi</span><select name="growth_type"><option value="photoperiod">Photoperiod</option><option value="autoflower">Autoflower</option></select></label>
    </div>`,
    onSubmit: async (data) => {
      const updated = JSON.parse(JSON.stringify(plant));
      const name = String(data.get("name") || "").trim();
      const cultivarId = `custom_${id().slice(0, 16)}`;
      updated.cultivars = [...(updated.cultivars || []), {
        id: cultivarId,
        name,
        breeder_id: data.get("breeder_id"),
        growth_type: data.get("growth_type"),
        active: true,
        built_in: false,
      }];
      await api("/api/v1/plants", { method: "POST", body: JSON.stringify({ plant_id: plant.id, values: updated }) });
      dialog.close(); await loadState(); currentSetupView = "plants"; showToast(`${name} kütüphaneye eklendi.`);
    },
  });
}

function openAddPlantDialog() {
  openDialog({
    kicker: "Bitki kütüphanesi", title: "Yeni bitki ekle", submitLabel: "Bitkiyi oluştur",
    body: `<div class="dialog-grid"><label class="full"><span>Bitki adı</span><input name="name" maxlength="96" required></label><label><span>İngilizce ad</span><input name="english_name" maxlength="96"></label><label><span>Kategori</span><input name="category" maxlength="32" placeholder="Yapraklı, meyveli, aromatik…"></label></div>`,
    onSubmit: async (data) => {
      const name = String(data.get("name") || "").trim();
      selectedPlantId = `custom_${id().slice(0, 16)}`;
      await api("/api/v1/plants", { method: "POST", body: JSON.stringify({ plant_id: selectedPlantId, values: { name, english_name: data.get("english_name") || name, category: data.get("category") || "custom" } }) });
      dialog.close(); await loadState(); currentSetupView = "plants"; showToast("Bitki kütüphaneye eklendi.");
    },
  });
}

async function savePlant(event) {
  event.preventDefault();
  const plant = JSON.parse(JSON.stringify(state.plant_catalog.records[selectedPlantId]));
  const data = new FormData(event.currentTarget);
  for (const key of ["name", "english_name", "botanical_name", "category", "notes"]) plant[key] = data.get(`plant.${key}`) || "";
  await api("/api/v1/plants", { method: "POST", body: JSON.stringify({ plant_id: selectedPlantId, values: plant }) });
  await loadState(); currentSetupView = "plants"; showToast("Bitki kaydedildi.");
}

async function saveProfile(event) {
  event.preventDefault();
  const profile = JSON.parse(JSON.stringify(state.grow_profiles.records[selectedProfileId]));
  const data = new FormData(event.currentTarget);
  profile.name = String(data.get("profile.name") || "").trim();
  profile.description = String(data.get("profile.description") || "").trim();
  profile.stages ||= {};
  for (const stage of stageOrder) {
    const target = profile.stages[stage] ||= {};
    target.enabled = data.has(`stage.${stage}.enabled`);
    for (const key of ["planned_days","photoperiod","light_intensity","day_temperature","night_temperature","humidity","vpd","co2","water_temperature","do_minimum","ph_min","ph_max","ec_min","ec_max"]) target[key] = Number(data.get(`stage.${stage}.${key}`));
  }
  await api("/api/v1/grow-profiles", { method: "POST", body: JSON.stringify({ profile_id: selectedProfileId, values: profile }) });
  await loadState(); currentSetupView = "profiles"; showToast("Yetiştirme profili kaydedildi.");
}

function openAddProfileDialog() {
  const profiles = growProfileOptions();
  const templateOptions = [["", "Temel aşamalarla başla"], ...profiles.map((profile) => [profile.id, `${profile.name} kopyası`])];
  openDialog({
    kicker: "Profiller", title: "Yeni profil oluştur", submitLabel: "Profili oluştur",
    body: `<div class="dialog-grid"><label class="full"><span>Profil adı</span><input name="name" maxlength="96" required placeholder="Örn. Hızlı gelişim, Yaz RDWC…"></label><label class="full"><span>Başlangıç şablonu</span><select name="template_id">${optionRows(templateOptions, "")}</select></label><label class="full"><span>Açıklama</span><textarea name="description" maxlength="1200" placeholder="Bu profilin amacını yaz"></textarea></label></div>`,
    onSubmit: async (data) => {
      const template = state.grow_profiles?.records?.[data.get("template_id")];
      const values = template ? JSON.parse(JSON.stringify(template)) : {};
      values.name = String(data.get("name") || "").trim();
      values.description = String(data.get("description") || "").trim();
      values.starter = false;
      selectedProfileId = `profile_${id().slice(0, 16)}`;
      await api("/api/v1/grow-profiles", { method: "POST", body: JSON.stringify({ profile_id: selectedProfileId, values }) });
      dialog.close(); await loadState(); currentSetupView = "profiles"; showToast("Yeni profil oluşturuldu.");
    },
  });
}

async function duplicateSelectedProfile() {
  const source = state.grow_profiles?.records?.[selectedProfileId];
  if (!source) return;
  const values = JSON.parse(JSON.stringify(source));
  values.name = `${source.name} · Kopya`.slice(0, 96);
  values.starter = false;
  selectedProfileId = `profile_${id().slice(0, 16)}`;
  await api("/api/v1/grow-profiles", { method: "POST", body: JSON.stringify({ profile_id: selectedProfileId, values }) });
  await loadState(); currentSetupView = "profiles"; showToast("Profil kopyalandı.");
}

async function deleteSelectedProfile() {
  const profile = state.grow_profiles?.records?.[selectedProfileId];
  if (!profile || !confirm(`${profile.name} profili silinsin mi? Eski yetiştirme kayıtlarındaki kopyası korunur.`)) return;
  await api("/api/v1/grow-profiles/remove", { method: "POST", body: JSON.stringify({ profile_id: selectedProfileId }) });
  selectedProfileId = "";
  await loadState(); currentSetupView = "profiles"; showToast("Profil silindi; yetiştirme geçmişi korunuyor.");
}

function fluidLabel(fluid) {
  const categories = { ph: "pH düzenleyici", base: "Ana besin", supplement: "Takviye", booster: "Güçlendirici", biostimulant: "Biyostimülan", conditioner: "Ortam düzenleyici", cleaner: "Temizleme / bitiş", other: "Diğer" };
  return categories[fluid.category] || fluid.category || "Diğer";
}

function fluidPhaseLabel(value) {
  const labels = { all: "Tüm aşamalar", germination: "Çimlenme", early_veg: "Erken gelişim", veg: "Gelişim", bloom: "Çiçeklenme", darkness: "Karanlık", harvest: "Hasat / Kurutma" };
  return labels[value] || value || "Tüm aşamalar";
}

function fluidMediumLabel(value) {
  const labels = { all: "Tüm medyalar", "hydro/coco": "Hidroponik / Coco", hydro: "Hidroponik", coco: "Coco", soil: "Toprak" };
  return labels[value] || value || "Tüm medyalar";
}

function renderNutrients(panel) {
  const catalog = state.nutrient_catalog || {};
  const products = catalog.product_order || [];
  const fluids = ownedNutrients();
  const tabs = [
    ["products", "Markalar ve ürünler", `${products.length}`],
    ["mine", "Benim ürünlerim", `${fluids.length}`],
  ];
  panel.innerHTML = `<nav class="library-tabs" aria-label="Besin kütüphanesi bölümleri">${tabs.map(([view,label,count]) => `<button type="button" class="${nutrientLibraryView === view ? "active" : ""}" data-nutrient-view="${view}"><span>${html(label)}</span><small>${html(count)}</small></button>`).join("")}</nav>
    <div data-nutrient-library-panel></div>`;
  panel.querySelectorAll("[data-nutrient-view]").forEach((button) => button.addEventListener("click", () => {
    nutrientLibraryView = button.dataset.nutrientView;
    renderNutrients(panel);
  }));
  const body = panel.querySelector("[data-nutrient-library-panel]");
  if (nutrientLibraryView === "products") renderNutrientProducts(body);
  else renderMyNutrients(body);
}

function nutrientProgramProducts(program, scope = "core") {
  const ids = [...(program?.core_product_ids || [])];
  if (scope === "complete") ids.push(...(program?.optional_product_ids || []));
  return [...new Set(ids)].map((productId) => state.nutrient_catalog?.products?.[productId]).filter(Boolean);
}

function renderNutrientProducts(panel) {
  const fluids = ownedNutrients();
  const catalog = state.nutrient_catalog || {};
  const brands = (catalog.brand_order || []).map((brandId) => catalog.brands?.[brandId]).filter(Boolean);
  const products = (catalog.product_order || []).map((productId) => catalog.products?.[productId]).filter(Boolean);
  const selectedCatalogIds = new Set(fluids.map((fluid) => fluid.catalog_id).filter(Boolean));
  const brandOptions = [["all",`Tüm markalar · ${products.length}`], ...brands.map((brand) => [brand.id, `${brand.name} · ${brand.product_ids?.length || 0}`])];
  panel.innerHTML = `<section class="nutrient-catalog"><header class="catalog-head"><div><span class="record-type">Besin ürünleri</span><h3>${brands.length} marka · ${products.length} ürün</h3><p>Ürünleri incele; gerçekten elinde olanları kendi listene ekle. Yetiştirme profilleri bu katalogdan bağımsızdır.</p></div><button class="secondary-button" type="button" data-add-fluid>Özel ürün ekle</button></header>
    <div class="catalog-tools"><label><span>Ürün ara</span><input type="search" data-catalog-search placeholder="Örn. Sensi, CANNA, CalMag, Bloom…" autocomplete="off"></label><label><span>Marka</span><select data-catalog-brand>${optionRows(brandOptions,nutrientCatalogBrand)}</select></label></div>
    <div class="catalog-results">${products.map((product) => `<button type="button" class="catalog-product ${selectedCatalogIds.has(product.id) ? "selected" : ""}" data-catalog-product="${html(product.id)}" data-catalog-brand-id="${html(product.brand_id)}" data-catalog-search-text="${html(`${product.brand} ${product.name} ${product.line} ${product.part} ${product.npk}`.toLocaleLowerCase("tr"))}"><span class="catalog-brand">${html(product.brand)}</span><span><b>${html(product.name)}</b><small>${html(product.line)}${product.part ? ` · ${html(product.part)}` : ""}</small></span><span><b>${html(fluidLabel(product))}</b><small>${html(fluidPhaseLabel(product.phase))} · ${html(fluidMediumLabel(product.medium))}</small></span><span><b>${html(product.npk || "NPK etikette")}</b><small>${html(product.form === "powder" ? "Toz" : "Sıvı")} · ${html(product.input_type === "organic" ? "Organik" : product.input_type === "biological" ? "Biyolojik" : "Mineral")}</small></span><em>${selectedCatalogIds.has(product.id) ? "Eklendi" : "İncele"}</em></button>`).join("")}</div></section>`;
  panel.querySelector("[data-add-fluid]").addEventListener("click", () => openFluidDialog());
  const search = panel.querySelector("[data-catalog-search]");
  const brand = panel.querySelector("[data-catalog-brand]");
  const applyFilters = () => {
    const query = search.value.trim().toLocaleLowerCase("tr");
    nutrientCatalogBrand = brand.value;
    panel.querySelectorAll("[data-catalog-product]").forEach((row) => {
      row.hidden = (nutrientCatalogBrand !== "all" && row.dataset.catalogBrandId !== nutrientCatalogBrand) || (query && !row.dataset.catalogSearchText.includes(query));
    });
  };
  search.addEventListener("input", applyFilters);
  brand.addEventListener("change", applyFilters);
  applyFilters();
  panel.querySelectorAll("[data-catalog-product]").forEach((button) => button.addEventListener("click", () => openCatalogProductDialog(catalog.products?.[button.dataset.catalogProduct], selectedCatalogIds.has(button.dataset.catalogProduct))));
}

function renderMyNutrients(panel) {
  const fluids = ownedNutrients();
  panel.innerHTML = `<section class="my-nutrients"><header class="catalog-head"><div><span class="record-type">Elindeki ürünler</span><h3>Benim ürünlerim · ${fluids.length}</h3><p>Burada yalnızca sahip olduğun ürünler tutulur. Profil hedefleri Profiller, pompa bağlantısı ve kalibrasyon Dozaj bölümündedir.</p></div><button class="secondary-button" type="button" data-add-fluid>Özel ürün ekle</button></header><div class="record-ledger">${fluids.map((fluid) => `<button type="button" class="record-row" data-fluid-id="${html(fluid.id)}"><span class="record-code">${html(fluid.required ? "pH" : "N")}</span><span><b>${html(fluid.name)}</b><small>${html(fluid.brand || "Belirtilmedi")} · ${html(fluid.line || fluid.part || "Özel ürün")}</small></span><span>${html(fluidLabel(fluid))}</span><small>${html(fluidPhaseLabel(fluid.phase))} · ${html(fluidMediumLabel(fluid.medium))}</small><em>Düzenle</em></button>`).join("") || '<p class="empty-list">Henüz ürün eklenmedi. Markalar ve ürünler bölümünden ekleyebilir veya özel ürün oluşturabilirsin.</p>'}</div></section>`;
  panel.querySelector("[data-add-fluid]").addEventListener("click", () => openFluidDialog());
  panel.querySelectorAll("[data-fluid-id]").forEach((button) => button.addEventListener("click", () => openFluidDialog(fluids.find((item) => item.id === button.dataset.fluidId))));
}

function openCatalogProductDialog(product, selected = false) {
  if (!product) return;
  const typeLabels = { mineral: "Mineral", organic: "Organik", biological: "Biyolojik" };
  openDialog({ kicker: product.brand, title: product.name, submitLabel: selected ? "Kütüphanemde" : "Kütüphaneme ekle", secondaryLabel: "Kapat",
    body: `<div class="catalog-detail-lead"><span>${html(product.line)}${product.part ? ` · ${html(product.part)}` : ""}</span><p>${html(product.description)}</p></div><dl class="catalog-detail-grid"><div><dt>Kategori</dt><dd>${html(fluidLabel(product))}</dd></div><div><dt>Aşama</dt><dd>${html(fluidPhaseLabel(product.phase))}</dd></div><div><dt>Medya</dt><dd>${html(fluidMediumLabel(product.medium))}</dd></div><div><dt>Form</dt><dd>${html(product.form === "powder" ? "Toz" : "Sıvı")}</dd></div><div><dt>İçerik tipi</dt><dd>${html(typeLabels[product.input_type] || product.input_type)}</dd></div><div><dt>NPK</dt><dd>${html(product.npk || "Üretici etiketi/pazara göre kontrol edilmeli")}</dd></div></dl><p class="catalog-source">Ürün kimliği ve sınıflandırma resmi üretici dizininden doğrulandı · ${html(product.verified_on)} · <a href="${html(product.source_url)}" target="_blank" rel="noreferrer">Üretici kaynağı</a></p>`,
    onSubmit: async () => {
      if (selected) { dialog.close(); return; }
      await api("/api/v1/nutrients/catalog/add", { method: "POST", body: JSON.stringify({ catalog_id: product.id }) });
      dialog.close(); await loadState(); currentSetupView = "nutrients"; showToast(`${product.name} ürünlerine eklendi.`);
    },
  });
}

function openFluidDialog(fluid = null) {
  const edit = Boolean(fluid);
  const phaseOptions = [["all","Tüm aşamalar"], ...stageOrder.map((stage) => [stage, state.stage_labels[stage] || stage])];
  const mediumOptions = [["all","Tüm medyalar"],["hydro/coco","Hidroponik / Coco"],["hydro","Hidroponik"],["coco","Coco"],["soil","Toprak"]];
  openDialog({ kicker: "Besinler", title: edit ? "Ürünü düzenle" : "Ürün ekle", submitLabel: "Kaydet",
    body: `<div class="dialog-grid"><label><span>Ürün adı</span><input name="name" value="${html(fluid?.name || "")}" required></label><label><span>Marka</span><input name="brand" value="${html(fluid?.brand || "")}"></label><label><span>Kategori</span><select name="category" ${fluid?.required ? "disabled" : ""}>${[["base","Ana besin"],["supplement","Takviye"],["booster","Güçlendirici"],["biostimulant","Biyostimülan"],["conditioner","Ortam düzenleyici"],["cleaner","Temizleme / bitiş"],["other","Diğer"],["ph","pH düzenleyici"]].map(([id,label]) => `<option value="${id}" ${(fluid?.category || "other") === id ? "selected" : ""}>${label}</option>`).join("")}</select></label></div><details class="advanced-settings dialog-advanced"><summary>Ürün detayları</summary><div class="dialog-grid"><label><span>Seri</span><input name="line" value="${html(fluid?.line || "")}"></label><label><span>Parça</span><input name="part" value="${html(fluid?.part || "")}"></label><label><span>NPK</span><input name="npk" value="${html(fluid?.npk || "")}"></label><label><span>Üreticinin önerdiği aşama</span><select name="phase">${optionRows(phaseOptions, fluid?.phase || "all")}</select></label><label><span>Üreticinin önerdiği medya</span><select name="medium">${optionRows(mediumOptions, fluid?.medium || "all")}</select></label></div></details>`,
    onSubmit: async (data) => {
      const fluids = JSON.parse(JSON.stringify(ownedNutrients()));
      const target = edit ? fluids.find((item) => item.id === fluid.id) : { id: `fluid_${id().slice(0,16)}`, required: false };
      for (const key of ["name","brand","category","line","part","npk","phase","medium"]) if (data.has(key)) target[key] = data.get(key);
      if (edit && target.catalog_id && target.name !== fluid.name) { target.catalog_id = ""; target.official = false; }
      if (!edit) fluids.push(target);
      await api("/api/v1/nutrients/inventory", { method: "POST", body: JSON.stringify({ products: fluids }) });
      dialog.close(); await loadState(); currentSetupView = "nutrients"; showToast("Besin kataloğu kaydedildi.");
    },
  });
}

const driverLabels = { atlas_do: "Atlas EZO DO", atlas_ph: "Atlas EZO pH", atlas_ec: "Atlas EZO EC", atlas_rtd: "Atlas EZO RTD", waveshare_motor_hat: "Waveshare Motor HAT", pca9685_generic: "PCA9685" };

function i2cCandidate(address) {
  return Object.values(state.i2c_registry?.candidates || {}).find((item) => Number(item.address) === Number(address));
}

function i2cStatus(item, candidate) {
  if (!candidate?.online) return ["Bağlantı yok", "limited"];
  if (String(item.driver || "").startsWith("atlas_") && candidate.identity_verified) return ["Bağlı · kimlik doğrulandı", "supported"];
  if (item.driver === "waveshare_motor_hat") return ["Bağlı · kart tipi onaylı", "supported"];
  return ["Bağlı · sürücü tanımlı", "supported"];
}

function renderHardware(panel) {
  const hardware = state.hardware || {};
  const assignments = hardware.device_assignments || [];
  for (const model of state.support_catalog?.atlas || []) driverLabels[model.driver] = model.name;
  const i2cRegistry = state.i2c_registry || {};
  const i2cCandidates = Object.values(i2cRegistry.candidates || {});
  const newI2cCandidates = i2cCandidates.filter((item) => item.online && !item.configured);
  const health = i2cRegistry.health || {};
  const i2cScan = i2cRegistry.last_scan;
  const onlineCount = assignments.filter((item) => i2cCandidate(item.address)?.online).length;
  panel.innerHTML = `<section class="hardware-section wired-hardware compact-controls"><header class="control-toolbar"><div><h3>Bağlı kartlar</h3><small>${onlineCount}/${assignments.length} çevrimiçi${newI2cCandidates.length ? ` · ${newI2cCandidates.length} yeni kart` : ""}</small></div><div class="ga-actions"><button class="text-button" type="button" data-hardware-monitor>Ölçümleri aç →</button><button class="primary-button compact" type="button" data-i2c-scan>Donanımı tara</button></div></header>
    <div class="control-status-line"><span class="${health.available ? "reading-valid" : "reading-attention"}">I²C · ${health.available ? "Hazır" : "Bağlantı yok"}</span><code>${html(health.path || `/dev/i2c-${hardware.i2c_bus ?? 1}`)}</code>${health.error ? `<strong class="reading-attention">${html(health.error)}</strong>` : ""}<small>Son tarama: ${html(i2cScan?.finished_at ? new Date(i2cScan.finished_at).toLocaleString("tr-TR") : "Henüz yapılmadı")}</small></div>
    <div class="record-ledger">${assignments.length ? assignments.map((item) => hardwareAssignmentRow(item, i2cCandidate(item.address))).join("") : '<p class="empty-list">Henüz tanımlı kart yok. Kartı bağladıktan sonra donanımı tara.</p>'}</div>
    ${newI2cCandidates.length ? `<section class="control-new-devices"><div class="subsection-label"><b>Yeni bulunan kartlar</b><small>${newI2cCandidates.length} · Kart tipini doğrula</small></div><div class="record-ledger">${newI2cCandidates.map(hardwareCandidateRow).join("")}</div></section>` : ""}
    <details class="control-details" data-hardware-support><summary>Desteklenen I²C cihaz türleri</summary><div class="control-detail-body"><p>Atlas EZO: ${(state.support_catalog?.atlas || []).map((m)=>html(m.model)).join(" · ")}</p><p>Ölçüm kanalları: ${(state.support_catalog?.atlas || []).flatMap((m)=>m.channels || []).map((c)=>html(c.name)).join(" · ")}</p><p>Waveshare Motor Driver HAT: motor kanalları, sıvı eşleme ve ölçümlü pompa kalibrasyonu.</p><p>Genel PCA9685 kartı tanınır; Waveshare motor bağlantısı ayrıca doğrulanır. Aynı türden birden fazla I²C kartı kullanırken adresleri farklı olmalı.</p><p>Bu liste uygulamadaki sürücüleri gösterir. Her modelin fiziksel doğrulaması bağlı cihazla yapılır.</p></div></details>
    <details class="advanced-settings control-details"><summary>Bağlantı ayarları</summary><form class="hardware-connection-form" data-hardware-base><label><span>I²C veri yolu</span><input name="i2c_bus" type="number" min="0" max="255" value="${html(hardware.i2c_bus ?? 1)}"></label><label><span>Okuma aralığı · saniye</span><input name="poll_interval" type="number" min="10" max="300" value="${html(hardware.poll_interval ?? 30)}"></label><button class="secondary-button" type="submit">Kaydet</button></form></details></section>`;
  panel.querySelector("[data-hardware-monitor]").onclick = () => navigateTo("monitoring");
  panel.querySelector("[data-hardware-base]").addEventListener("submit", saveHardwareBase);
  panel.querySelector("[data-i2c-scan]").addEventListener("click", scanI2C);
  panel.querySelectorAll("[data-hardware-address]").forEach((button) => button.addEventListener("click", () => { const item = assignments.find((entry) => entry.address === Number(button.dataset.hardwareAddress)); openI2CDeviceDialog(i2cCandidate(item.address), item); }));
  panel.querySelectorAll("[data-hardware-calibrate]").forEach((button) => button.onclick = () => openAtlasOperation(Number(button.dataset.hardwareCalibrate)));
  panel.querySelectorAll("[data-i2c-candidate]").forEach((button) => button.addEventListener("click", () => openI2CDeviceDialog(newI2cCandidates.find((item) => item.id === button.dataset.i2cCandidate))));
}

function hardwareAssignmentRow(item, candidate) {
  const [label, statusClass] = i2cStatus(item, candidate);
  const calibration = item.driver?.startsWith("atlas_");
  return `<div class="record-row hardware-row ${candidate?.online ? "" : "offline"}"><span class="record-code">0x${Number(item.address).toString(16).toUpperCase().padStart(2,"0")}</span><span><b>${html(item.name)}</b><small>${html(driverLabels[item.driver] || item.driver)}</small></span><span class="support-state ${statusClass}">${html(label)}</span><div class="hardware-row-actions">${calibration ? `<button type="button" class="text-button" data-hardware-calibrate="${item.address}" aria-label="${html(item.name)} kalibrasyonu">Kalibrasyon</button>` : ""}<button type="button" class="text-button" data-hardware-address="${item.address}" aria-label="${html(item.name)} ayarları">Ayarlar</button></div></div>`;
}

function hardwareCandidateRow(item) {
  return `<button type="button" class="record-row hardware-row discovered" data-i2c-candidate="${html(item.id)}"><span class="record-code">${html(item.address_hex)}</span><span><b>${html(item.model || item.chip)}</b><small>${html(item.chip)}${item.firmware ? ` · ${html(item.firmware)}` : ""}</small></span><span class="support-state supported">Fiziksel olarak bulundu</span><em>Tanımla</em></button>`;
}

const iotListUI = { search: "", filter: "all" };
function renderIoT(panel) {
  const registry = state.device_registry || {};
  const devices = Object.values(registry.devices || {}).sort((a,b) => Number(b.online)-Number(a.online) || String(a.name).localeCompare(String(b.name)));
  const candidates = Object.values(registry.candidates || {}).sort((a,b) => Number(b.online)-Number(a.online) || Number(b.identity_confidence || 0)-Number(a.identity_confidence || 0) || String(a.host).localeCompare(String(b.host),undefined,{numeric:true}));
  const growCandidates = candidates.filter((item) => ["grow_iot","possible_iot"].includes(item.category));
  const inventory = candidates.filter((item) => !["grow_iot","possible_iot"].includes(item.category));
  const scan = registry.last_scan;
  const protocolLabels = {shelly_http:"Shelly",shelly_mdns:"mDNS",tplink_udp:"Tapo",tuya_udp_broadcast:"Tuya",matter_mdns:"Matter",ssdp:"SSDP",upnp_description:"UPnP",arp_neighbor:"Ağ komşuları",tcp_probe:"Yerel portlar",http_mdns:"mDNS",homekit_mdns:"HomeKit"};
  const methods = Object.entries(scan?.protocol_counts || {}).filter(([,count]) => count).map(([method,count]) => `<span>${html(protocolLabels[method] || method)} <b>${html(count)}</b></span>`).join("");
  const group = (title,items,renderer) => `<section class="iot-list-section" data-iot-group><div class="subsection-label"><b>${title}</b><small data-iot-group-count>${items.length}</small></div><div class="record-ledger">${items.map(renderer).join("")}</div></section>`;
  panel.innerHTML = `<section class="iot-workbench compact-controls">
    <header class="control-toolbar"><div><h3>Yerel ağ cihazları</h3><small>${devices.length} tanımlı · ${growCandidates.length} IoT adayı</small></div><div class="ga-actions"><button class="secondary-button" type="button" data-iot-add>Cihaz ekle</button><button class="primary-button" type="button" data-network-scan>${scan ? "Yeniden tara" : "Cihazları bul"}</button></div></header>
    ${connectionSettingsMarkup()}
    <div class="iot-tools"><label><span>Cihaz ara</span><input type="search" placeholder="Ad, marka, model, IP veya MAC" value="${html(iotListUI.search)}" data-iot-search></label><label><span>Göster</span><select data-iot-filter>${optionRows([["all","Tüm cihazlar"],["grow","IoT adayları"],["identified","Kimliği bulunanlar"],["unknown","Kimliği belirsizler"]],iotListUI.filter)}</select></label><label><span>Tarama kapsamı</span><select data-network-mode><option value="iot">IoT keşfi</option><option value="inventory">Geniş ağ envanteri</option></select></label></div>
    <details class="control-details iot-discovery-details"><summary>Keşif ayrıntıları <span>${scan?.finished_at ? html(new Date(scan.finished_at).toLocaleString("tr-TR")) : "Henüz taranmadı"}</span></summary><div class="control-detail-body"><p>IoT keşfi, protokol yanıtlarını kullanır. Geniş ağ envanteri ayrıca ağ adreslerinde port kontrolü yapar.</p><p>Son tarama: ${scan ? (scan.mode === "iot" ? "IoT keşfi" : "Geniş ağ envanteri") : "—"} · ${html(scan?.observed_host_count ?? "—")} cihaz görüldü · ${html(scan?.recognized_count ?? "—")} kimlik bulundu · ${html(scan?.grow_candidate_count ?? "—")} IoT adayı · ${html(scan?.duration_ms ?? "—")} ms</p><div class="protocol-strip">${methods}</div><p>Pilli sensörleri uyandırıp tara; önceki keşif kayıtları korunur. Marka/model bilgisi, cihazın kontrol edilebildiği anlamına gelmez.</p></div></details>
    ${devices.length ? group("Tanımladığım cihazlar",devices,networkDeviceRow) : ""}
    ${growCandidates.length ? group("IoT adayları",growCandidates,networkCandidateRow) : '<p class="empty-list" data-iot-initial-empty>Henüz bir IoT adayı bulunamadı. Cihazı uyandırıp yeniden tara.</p>'}
    <details class="network-inventory" data-iot-inventory><summary><span>Ağdaki diğer cihazlar</span><small data-iot-inventory-count>${inventory.length}</small></summary><div class="record-ledger">${inventory.map(networkCandidateRow).join("") || '<p class="empty-list">Başka ağ cihazı görülmedi.</p>'}</div></details>
    <details class="control-details" data-iot-support><summary>Desteklenen IoT cihaz türleri</summary><div class="control-detail-body"><p><b>Doğrudan yerel bağlantı:</b> Shelly · TP-Link / Tapo / Kasa · ONVIF / HTTP / RTSP kamera. Anahtar, sensör ve kamera kanalları cihazın verdiği yanıttan belirlenir.</p><p><b>İsteğe bağlı bağlantı:</b> MQTT kanalları veya mevcut Home Assistant sunucusundaki cihazlar.</p><p><b>Keşif:</b> Tuya, Matter, HomeKit ve diğer ağ cihazları da kimlik bilgisi verdiğinde listelenir. Keşfedilmesi, doğrudan kontrol sürücüsünün hazır olduğu anlamına gelmez.</p></div></details>
    <p class="empty-list" data-iot-no-results hidden>Bu arama ve filtreye uyan cihaz yok.</p>
  </section>`;
  panel.querySelector("[data-iot-add]").onclick = openIoTAddDialog;
  bindConnectionSettings(panel);
  panel.querySelector("[data-network-scan]").addEventListener("click",scanNetwork);
  panel.querySelectorAll("[data-network-candidate]").forEach((b) => b.onclick = () => openNetworkDeviceDialog(candidates.find((item) => item.id === b.dataset.networkCandidate)));
  panel.querySelectorAll("[data-network-device]").forEach((b) => b.onclick = () => openNetworkDeviceDialog(devices.find((item) => item.id === b.dataset.networkDevice)));
  const applyFilter = () => {
    iotListUI.search = panel.querySelector("input[data-iot-search]").value;
    iotListUI.filter = panel.querySelector("[data-iot-filter]").value;
    const query = iotListUI.search.trim().toLocaleLowerCase("tr"), filter = iotListUI.filter;
    const filtered = Boolean(query || filter !== "all");
    let visible = 0;
    panel.querySelectorAll("[data-iot-row]").forEach((row) => {
      const confidence = Number(row.dataset.iotConfidence || 0), category = row.dataset.iotCategory;
      const match = filter === "all" || (filter === "grow" && ["grow_iot","possible_iot"].includes(category)) || (filter === "identified" && confidence >= 70) || (filter === "unknown" && confidence < 70);
      row.hidden = !((!query || row.dataset.iotSearch.includes(query)) && match);
      if (!row.hidden) visible++;
    });
    panel.querySelectorAll("[data-iot-group]").forEach((section) => {
      const rows = section.querySelectorAll("[data-iot-row]"), count = [...rows].filter((r) => !r.hidden).length;
      section.hidden = !count;
      section.querySelector("[data-iot-group-count]").textContent = filtered ? `${count} / ${rows.length}` : count;
    });
    const other = panel.querySelector("[data-iot-inventory]"), rows = other.querySelectorAll("[data-iot-row]");
    const count = [...rows].filter((r) => !r.hidden).length;
    other.hidden = filtered && !count;
    other.open = filtered && count > 0;
    other.querySelector("[data-iot-inventory-count]").textContent = filtered ? `${count} / ${rows.length}` : rows.length;
    panel.querySelector("[data-iot-no-results]").hidden = !filtered || visible > 0;
    const initialEmpty = panel.querySelector("[data-iot-initial-empty]");
    if (initialEmpty) initialEmpty.hidden = filtered;
  };
  panel.querySelector("input[data-iot-search]").addEventListener("input",applyFilter);
  panel.querySelector("[data-iot-filter]").addEventListener("change",applyFilter);
  applyFilter();
}

function networkCandidateRow(item) {
  const confidence = Number(item.identity_confidence || 0);
  const identitySource = item.identity_source || (["shelly_rpc", "tplink_discovery"].includes(item.protocol) ? "device_response" : "protocol_hint");
  const support = !item.online ? "Son taramada görülmedi · önceki kayıt" : identitySource === "user_confirmed" ? "Kullanıcının tanımı" : identitySource === "device_response" ? "Cihazın bildirdiği kimlik" : "Ürün kimliği doğrulanmadı";
  const mark = item.vendor === "Unknown" ? "?" : (item.vendor || "?").slice(0,2).toUpperCase();
  const search = `${item.name || ""} ${item.vendor || ""} ${item.manufacturer || ""} ${item.model || ""} ${item.host || ""} ${item.mac || ""}`.toLocaleLowerCase("tr");
  return `<button type="button" class="network-row ${item.online ? "" : "offline"}" data-network-candidate="${html(item.id)}" data-iot-row data-iot-search="${html(search)}" data-iot-category="${html(item.category || "unknown")}" data-iot-confidence="${confidence}"><span class="vendor-mark">${html(mark)}</span><span><b>${html(item.name || item.model || item.host)}</b><small>${html(item.vendor === "Unknown" ? "Ürün markası bilinmiyor" : item.vendor)}${item.model ? ` · ${html(item.model)}` : ""}</small></span><span><b>${html(item.host)}</b><small>${html(item.mac || "MAC bilinmiyor")}</small></span><span><span class="support-state ${confidence >= 70 ? "supported" : "limited"}">${html(support)}</span></span><em>${confidence >= 70 ? "İncele ve tanımla" : "Kimliği doğrula"}</em></button>`;
}

function networkDeviceRow(item) {
  const roles = { environment_sensor: "Ortam sensörü", co2_sensor: "CO₂ sensörü", light_dimmer: "Işık dimmeri", light_power: "Işık gücü", outlet_bank: "Priz grubu", humidifier: "Nemlendirici", unassigned: "Rol atanmadı" };
  const connections = { credentials_required: "Giriş bilgisi gerekli", adapter_pending: "Bağlantı seçilmeli", awaiting_telemetry: "İlk okuma bekleniyor", unavailable: "Okunamadı", connected: "Bağlı" };
  const search = `${item.name || ""} ${item.vendor || ""} ${item.model || ""} ${item.host || ""} ${item.mac || ""}`.toLocaleLowerCase("tr");
  return `<button type="button" class="network-row enrolled ${item.online ? "" : "offline"}" data-network-device="${html(item.id)}" data-iot-row data-iot-search="${html(search)}" data-iot-category="${html(item.category || "grow_iot")}" data-iot-confidence="${html(item.identity_confidence || 100)}"><span class="vendor-mark">${html((item.vendor || "?").slice(0,2).toUpperCase())}</span><span><b>${html(item.name || item.model || item.host)}</b><small>${html(item.vendor)} · ${html(roles[item.role] || item.role || "Rol atanmadı")}</small></span><span><b>${html(item.host)}</b><small>${html(item.mac || "MAC bilinmiyor")}</small></span><span class="support-state ${item.connection_status === "connected" ? "supported" : "limited"}">${html(item.online ? (connections[item.connection_status] || "Bağlantı sürücüsü bekliyor") : "Şu anda çevrimdışı")}</span><em>Yönet</em></button>`;
}

async function scanI2C(event) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "Donanım taranıyor…";
  try {
    const payload = await api("/api/v1/i2c/discover", { method: "POST", body: JSON.stringify({}) });
    await loadState(); currentSetupView = "hardware";
    showToast(`${Number(payload.result?.last_scan?.online_count || 0)} kablolu cihaz fiziksel olarak bulundu.`);
  } catch (error) {
    button.disabled = false; button.textContent = "Donanımı tara"; showToast(error.message, true);
  }
}

async function scanNetwork(event) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "Ağ taranıyor…";
  try {
    const payload = await api("/api/v1/network/discover", { method: "POST", body: JSON.stringify({ timeout: 6, mode: document.querySelector("[data-network-mode]")?.value || "iot" }) });
    await loadState(); currentSetupView = "iot";
    const observed = Number(payload.result?.last_scan?.observed_host_count || 0);
    const recognized = Number(payload.result?.last_scan?.recognized_count || 0);
    showToast(`${observed} cihaz görüldü; ${recognized} cihazın kimliği bulundu.`);
  } catch (error) {
    button.disabled = false; button.textContent = "Ağı tara"; showToast(error.message, true);
  }
}

function openNetworkDeviceDialog(item) {
  if (!item) return;
  const edit = item.status === "enrolled";
  const connection = (state.connections || []).find((c) => c.id === item.connection_id);
  const manualIdentity = !item.supported || Number(item.identity_confidence || 0) < 70;
  const roles = [["unassigned","Şimdilik rol verme"],["environment_sensor","Ortam sıcaklık / nem sensörü"],["co2_sensor","CO₂ sensörü"],["light_dimmer","Işık dimmeri"],["light_power","Işık aç / kapat"],["outlet_bank","Priz grubu"],["humidifier","Nemlendirici"],["camera","Kamera"],["sensor","Genel sensör"],["switch","Genel anahtar"]];
  const vendors = ["Shelly","Tuya","TP-Link / Tapo","Dreo","Matter","ONVIF","Camera","Diğer"];
  const selectedVendor = vendors.includes(item.vendor) ? item.vendor : "Diğer";
  const evidence = (item.evidence || []).map((value) => `<li>${html(value)}</li>`).join("");
  openDialog({
    kicker: "Ağ cihazı", title: edit ? "Cihazı düzenle" : "Cihazı tanımla", submitLabel: edit ? "Kaydet" : "Cihaz listesine ekle",
    body: `<div class="device-fingerprint"><span class="vendor-mark large-mark">${html((item.vendor || "?").slice(0,2).toUpperCase())}</span><div><b>${html(item.name || item.model || item.host)}</b><small>${html(item.host)} · ${html(item.mac || "MAC bilinmiyor")} · kimlik güveni ${html(item.identity_confidence || 0)}/100</small></div></div>${manualIdentity ? '<p class="identity-warning">Bu cihaz ağda bulundu fakat ürün kimliği kesin değil. Üzerindeki marka ve modeli bir kez doğruladığınızda sonraki taramalarda hatırlanır.</p>' : ""}<div class="dialog-grid"><label class="full"><span>Cihaz adı</span><input name="name" value="${html(item.name || item.model || item.host)}" required></label><label><span>Ürün markası</span><select name="vendor">${vendors.map((vendor) => `<option value="${html(vendor)}" ${selectedVendor === vendor ? "selected" : ""}>${html(vendor)}</option>`).join("")}</select></label><label><span>Model</span><input name="model" value="${html(item.model || "")}" placeholder="Cihaz üzerindeki model"></label><label class="full"><span>Ne için kullanılacak?</span><select name="role">${roles.map(([role,label]) => `<option value="${role}" ${(item.role || item.suggested_role || "unassigned") === role ? "selected" : ""}>${label}</option>`).join("")}</select></label>${manualIdentity ? '<label class="identity-confirm full"><input name="confirm_identity" type="checkbox" required><span>Üretici ve cihazı kontrol ederek doğruladım</span></label>' : ""}</div><details class="advanced-settings dialog-advanced"><summary>Nasıl bulundu?</summary>${evidence ? `<ul class="evidence-list">${evidence}</ul>` : ""}<dl class="fingerprint-grid"><div><dt>Protokol</dt><dd>${html(item.protocol)}</dd></div><div><dt>Ağ modülü / MAC kayıt sahibi</dt><dd>${html(item.oui_manufacturer || item.manufacturer || "Bilinmiyor")}<small>Bu bilgi ürünün markasını veya modelini kanıtlamaz.</small></dd></div><div><dt>Keşif yöntemleri</dt><dd>${html((item.discovery_methods || []).join(", ") || "Ağ komşusu")}</dd></div><div><dt>Bağlantı</dt><dd>Cihazın erişim bilgilerini bu pencereden düzenle</dd></div></dl></details>${connection ? `<button class="secondary-button" type="button" data-edit-device-connection>Erişim bilgilerini düzenle</button>` : ["Shelly","TP-Link / Tapo","ONVIF","Camera"].includes(item.vendor) && item.category !== "infrastructure" ? '<button class="secondary-button" type="button" data-connect-network>Yerel bağlantı kur ve özelliklerini doğrula</button>' : '<p class="ga-field-note">Bağlantı yöntemini IoT cihazları → Cihaz ekle bölümünden seçebilirsin.</p>'}${edit ? '<button class="danger-button dialog-remove" type="button" data-remove-network>Bu tanımı kaldır</button>' : ""}`,
    onSubmit: async (data) => {
      const vendor = data.get("vendor");
      const model = data.get("model");
      const identityChanged = vendor !== selectedVendor || model !== (item.model || "");
      await api("/api/v1/network/enroll", { method: "POST", body: JSON.stringify({ candidate_id: item.id, name: data.get("name"), vendor, model, role: data.get("role"), confirm_identity: Boolean(data.get("confirm_identity")) || identityChanged }) });
      dialog.close(); await loadState(); currentSetupView = "iot"; showToast(edit ? "IoT cihazı güncellendi." : "Cihaz kimliği kaydedildi.");
    },
  });
  bindMonitoringActions(dialogBody);
  dialogBody.querySelector("[data-edit-device-connection]")?.addEventListener("click", () => openConnectionDialog(connection.type, connection));
  dialogBody.querySelector("[data-connect-network]")?.addEventListener("click", () => {
    dialog.close();
    const type = item.vendor === "Shelly" ? "shelly" : item.vendor === "TP-Link / Tapo" ? "kasa" : ["ONVIF", "Camera"].includes(item.vendor) ? "camera" : "home_assistant";
    openConnectionDialog(type, {host:item.host, name:item.name, onvif_url:item.onvif_url});
  });
  dialogBody.querySelector("[data-remove-network]")?.addEventListener("click", async () => {
    if (!confirm(`${item.name || item.host} cihaz tanımı kaldırılsın mı?`)) return;
    try {
      await api("/api/v1/network/remove", { method: "POST", body: JSON.stringify({ candidate_id: item.id }) });
      dialog.close(); await loadState(); currentSetupView = "iot"; showToast("IoT cihazı tanımı kaldırıldı; keşif kaydı korundu.");
    } catch (error) { showToast(error.message, true); }
  });
}

async function saveHardwareBase(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  await api("/api/v1/hardware", { method: "POST", body: JSON.stringify({ i2c_bus: Number(data.get("i2c_bus")), poll_interval: Number(data.get("poll_interval")) }) });
  await loadState(); currentSetupView = "hardware"; showToast("I²C bağlantı ayarları kaydedildi.");
}

function openI2CDeviceDialog(candidate, item = null) {
  if (!candidate && !item) return;
  const edit = Boolean(item);
  const detected = Boolean(candidate?.online);
  const address = Number(candidate?.address ?? item.address);
  const currentDriver = item?.driver || candidate?.suggested_driver || "pca9685_generic";
  const deviceId = `i2c_${state.hardware.i2c_bus ?? 1}_${address.toString(16).padStart(2,"0")}`;
  const isPca = candidate?.chip === "PCA9685" || ["waveshare_motor_hat","pca9685_generic"].includes(currentDriver);
  const driverControl = isPca && !edit
    ? `<label class="full"><span>Takılı kart</span><select name="driver"><option value="waveshare_motor_hat" ${currentDriver === "waveshare_motor_hat" ? "selected" : ""}>Waveshare Motor Driver HAT</option><option value="pca9685_generic" ${currentDriver === "pca9685_generic" ? "selected" : ""}>Genel PCA9685 kartı</option></select></label>`
    : `<input name="driver" type="hidden" value="${html(currentDriver)}"><div class="locked-driver full"><span>Sürücü</span><b>${html(driverLabels[currentDriver] || currentDriver)}</b><small>${edit ? "Bağlı kanalları korumak için kilitli" : "Cihaz kimliğinden otomatik seçildi"}</small></div>`;
  openDialog({
    kicker: "Kablolu cihaz", title: edit ? "Cihazı yönet" : "Bulunan cihazı tanımla", submitLabel: "Kaydet",
    body: `<div class="device-fingerprint"><span class="record-code large-code">0x${address.toString(16).toUpperCase().padStart(2,"0")}</span><div><b>${html(candidate?.model || item?.name)}</b><small>${html(candidate?.chip || driverLabels[currentDriver])} · ${detected ? "şu anda bağlı" : "şu anda yanıt vermiyor"}</small></div></div><p class="dialog-note">Adres Raspberry Pi tarafından otomatik okundu. Motor kartında yalnızca elinizdeki kart tipini doğrulayın.</p><div class="dialog-grid"><label class="full"><span>Cihaz adı</span><input name="name" value="${html(item?.name || candidate?.model || "")}" required></label>${driverControl}</div>${edit ? `${currentDriver.startsWith("atlas_") ? `<button class="secondary-button" type="button" data-device-calibration>Kalibrasyon ve kart ayarları</button>${hardwareDiagnostics(deviceId)}` : ""}${currentDriver === "waveshare_motor_hat" ? `<section class="device-channel-settings"><h3>Pompa kalibrasyonu</h3>${(item.channels || []).map((channel) => `<div class="device-channel-row"><span>${html(channel.name || channel.id)}<small>${channel.calibration?.flow_ml_s ? html(channel.calibration.flow_ml_s) + " ml/sn" : "Kalibrasyon gerekli"}</small></span><button class="text-button" type="button" data-hardware-pump-calibrate="${html(channel.id)}" ${detected ? "" : "disabled"}>Kalibre et</button></div>`).join("")}</section>` : ""}` : ""}${edit ? '<button class="danger-button dialog-remove" type="button" data-remove-i2c>Bu cihaz tanımını kaldır</button>' : ""}`,
    onSubmit: async (data) => {
      if (edit && !detected) {
        const assignments = JSON.parse(JSON.stringify(state.hardware?.device_assignments || []));
        const target = assignments.find((entry) => Number(entry.address) === address);
        target.name = data.get("name");
        await api("/api/v1/hardware", { method: "POST", body: JSON.stringify({ device_assignments: assignments }) });
      } else {
        await api("/api/v1/i2c/enroll", { method: "POST", body: JSON.stringify({ candidate_id: candidate.id, name: data.get("name"), driver: data.get("driver") }) });
      }
      dialog.close(); await loadState(); currentSetupView = "hardware"; showToast("Kablolu cihaz tanımı kaydedildi.");
    },
  });
  bindMonitoringActions(dialogBody);
  dialogBody.querySelector("[data-device-calibration]")?.addEventListener("click", () => openAtlasOperation(address));
  dialogBody.querySelectorAll("[data-hardware-pump-calibrate]").forEach((b) => b.onclick = () => openPumpCalibrationDialog(address, b.dataset.hardwarePumpCalibrate));
  dialogBody.querySelector("[data-remove-i2c]")?.addEventListener("click", async () => {
    if (!confirm(`${item.name} cihaz tanımı kaldırılsın mı? Sıvı kütüphaneniz silinmez.`)) return;
    try {
      await api("/api/v1/i2c/remove", { method: "POST", body: JSON.stringify({ address }) });
      dialog.close(); await loadState(); currentSetupView = "hardware"; showToast("Kablolu cihaz tanımı kaldırıldı; geçmişi saklandı.");
    } catch (error) { showToast(error.message, true); }
  });
}

function renderDosing(panel) {
  const hardware = state.hardware || {};
  const policy = hardware.dosing_policy || {};
  const fluids = ownedNutrients();
  const hats = (hardware.device_assignments || []).filter((item) => item.driver === "waveshare_motor_hat");
  const atlasPumps = (hardware.device_assignments || []).filter((item) => ["atlas_pmp", "atlas_pmpl"].includes(item.driver));
  const fluidOptions = (selected) => `<option value="unassigned" ${selected === "unassigned" ? "selected" : ""}>Atanmamış</option>${selected && selected !== "unassigned" && !fluids.some((fluid) => fluid.id === selected) ? `<option value="${html(selected)}" selected>Kayıtlı sıvı · ${html(selected)} (kütüphanede yok)</option>` : ""}${fluids.map((fluid) => `<option value="${html(fluid.id)}" ${selected === fluid.id ? "selected" : ""}>${html(fluid.name)} · ${html(fluid.brand || "")}</option>`).join("")}`;
  panel.innerHTML = `<form class="dosing-workspace compact-controls" data-dosing-form><header class="control-toolbar dosing-toolbar"><div><h3>Pompa kanalları</h3><small>${hats.length} motor kartı · ${hats.reduce((n,h) => n + (h.channels || []).length,0)} kanal · ${atlasPumps.length} Atlas pompa</small></div><div class="ga-actions"><button class="secondary-button" type="button" data-nb-view="automation">Otomasyon sınırları</button><button class="primary-button" type="submit">Kurulumu kaydet</button></div></header><section class="hardware-section">${hats.length ? hats.map((hat, hatIndex) => { const online = Boolean(i2cCandidate(hat.address)?.online); return `<div class="motor-hat ${online ? "" : "offline"}"><header><span><b>${html(hat.name)}</b><small>0x${Number(hat.address).toString(16).toUpperCase()} · ${online ? "kart bağlı" : "kart yanıt vermiyor"}</small></span></header>${(hat.channels || []).map((channel, channelIndex) => { const calibration = channel.calibration || {}; const ready = online && channel.fluid_id !== "unassigned" && calibration.flow_ml_s && channel.calibration_status === "measured"; const status = !online ? "Kart bağlantısı yok" : channel.fluid_id === "unassigned" ? "Sıvı seçilmedi" : !calibration.flow_ml_s || channel.calibration_status !== "measured" ? "Ölçümlü kalibrasyon gerekli" : `${calibration.flow_ml_s} ml/sn · hazır`; return `<div class="motor-channel"><div class="channel-name"><span>${html(channel.id)}</span><div><b>${html(channel.name)}</b><small class="${ready ? "ready-text" : ""}">${html(status)}</small></div></div><div class="channel-setup"><label><span>Bağlı sıvı</span><select name="channel.${hatIndex}.${channelIndex}.fluid_id">${fluidOptions(channel.fluid_id)}</select></label><div class="channel-actions"><button class="secondary-button compact" type="button" data-pump-test data-address="${hat.address}" data-channel="${html(channel.id)}" ${online ? "" : "disabled"}>Kısa test</button><button class="secondary-button compact" type="button" data-pump-calibrate data-address="${hat.address}" data-channel="${html(channel.id)}" ${online ? "" : "disabled"}>Donanım ayarları</button></div><details class="advanced-settings channel-settings"><summary>Pompa bilgileri</summary><div class="field-grid simple-grid"><label><span>Pompa markası</span><input name="channel.${hatIndex}.${channelIndex}.pump_brand" value="${html(channel.pump?.brand || "")}"></label><label><span>Pompa modeli</span><input name="channel.${hatIndex}.${channelIndex}.pump_model" value="${html(channel.pump?.model || "")}"></label></div></details></div></div>`; }).join("")}</div>`; }).join("") : ""}${atlasPumps.map((pump, pIndex) => { const online = Boolean(i2cCandidate(pump.address)?.online); return `<div class="motor-hat ${online ? "" : "offline"}"><header><span><b>${html(pump.name)}</b><small>0x${Number(pump.address).toString(16).toUpperCase()} · ${html(driverLabels[pump.driver] || pump.driver)} · ${online ? "kart bağlı" : "kart yanıt vermiyor"}</small></span></header><div class="motor-channel"><div class="channel-name"><span>EZO</span><div><b>${html(pump.name)}</b><small>${pump.fluid_id && pump.fluid_id !== "unassigned" ? "Sıvı eşlendi" : "Sıvı seçilmedi"}</small></div></div><div class="channel-setup"><label><span>Bağlı sıvı</span><select name="atlas.${pIndex}.fluid_id">${fluidOptions(pump.fluid_id || "unassigned")}</select></label><div class="channel-actions"><button class="secondary-button compact" type="button" data-atlas-pump-op="${pump.address}" ${online ? "" : "disabled"}>Kalibrasyon ve test</button></div></div></div></div>`; }).join("")}${!hats.length && !atlasPumps.length ? '<div class="device-empty"><span><b>Dozaj pompası bulunamadı</b><small>Motor kartını veya Atlas pompayı Raspberry Pi üzerine bağlayın ve Donanım bölümünde tarayın.</small></span><button class="secondary-button" type="button" data-go-hardware>Donanıma git</button></div>' : ""}</section>
    <details class="advanced-settings"><summary>Dozaj güvenlik sınırları</summary><div class="field-grid">
      ${field("policy","nutrient_interval_minutes","Besin aralığı · dk",policy.nutrient_interval_minutes,{type:"number",min:30})}${field("policy","mixing_wait_minutes","Karışım bekleme · dk",policy.mixing_wait_minutes,{type:"number",min:5})}${field("policy","remeasure_wait_minutes","Yeniden ölçüm · dk",policy.remeasure_wait_minutes,{type:"number",min:1})}
      ${field("policy","ph_interval_minutes","pH aralığı · dk",policy.ph_interval_minutes,{type:"number",min:10})}${field("policy","ph_deadband","pH toleransı",policy.ph_deadband,{type:"number",min:.02,step:".01"})}${field("policy","max_nutrient_dose_ml","En fazla besin · ml",policy.max_nutrient_dose_ml,{type:"number",min:.1,step:".1"})}${field("policy","max_ph_dose_ml","En fazla pH sıvısı · ml",policy.max_ph_dose_ml,{type:"number",min:.1,step:".1"})}
    </div></details>
    </form>`;
  panel.querySelector("[data-go-hardware]")?.addEventListener("click", () => navigateTo("setup", "hardware"));
  panel.querySelector("[data-dosing-form]").addEventListener("submit", saveDosing);
  panel.querySelectorAll("[data-pump-test]").forEach((button) => button.addEventListener("click", () => openPumpTestDialog(Number(button.dataset.address), button.dataset.channel)));
  panel.querySelectorAll("[data-pump-calibrate]").forEach((button) => button.addEventListener("click", () => { const address = Number(button.dataset.address); navigateTo("setup", "hardware"); openI2CDeviceDialog(i2cCandidate(address), (state.hardware.device_assignments || []).find((a) => a.address === address)); }));
  panel.querySelectorAll("[data-atlas-pump-op]").forEach((button) => button.addEventListener("click", () => openAtlasOperation(Number(button.dataset.atlasPumpOp))));
}

async function saveDosing(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const data = new FormData(form);
    const policy = {};
    for (const key of ["nutrient_interval_minutes","mixing_wait_minutes","remeasure_wait_minutes","ph_interval_minutes","ph_deadband","max_nutrient_dose_ml","max_ph_dose_ml"]) policy[key] = Number(data.get(`policy.${key}`));
    const assignments = JSON.parse(JSON.stringify(state.hardware?.device_assignments || []));
    const hats = assignments.filter((item) => item.driver === "waveshare_motor_hat");
    hats.forEach((hat, hatIndex) => (hat.channels || []).forEach((channel, channelIndex) => {
      const prefix = `channel.${hatIndex}.${channelIndex}`;
      channel.fluid_id = data.get(`${prefix}.fluid_id`);
      channel.pump ||= {}; channel.pump.brand = data.get(`${prefix}.pump_brand`); channel.pump.model = data.get(`${prefix}.pump_model`);
    }));
    const atlasPumps = assignments.filter((item) => ["atlas_pmp", "atlas_pmpl"].includes(item.driver));
    atlasPumps.forEach((pump, pIndex) => {
      const fid = data.get(`atlas.${pIndex}.fluid_id`);
      if (fid != null) pump.fluid_id = fid;
    });
    await api("/api/v1/hardware", { method: "POST", body: JSON.stringify({ dosing_policy: policy, device_assignments: assignments }) });
    await loadState(); showToast("Dozaj eşlemeleri ve emniyet sınırları kaydedildi.");
  } catch (error) { showToast(error.message, true); }
  finally { submit.disabled = false; }
}

function openPumpTestDialog(address, channel) {
  openDialog({ kicker: "Pompa testi", title: `Kanal ${channel} · kısa test`, submitLabel: "Pompayı çalıştır",
    body: `<p class="dialog-note">Çıkış hortumunu güvenli bir kaba yönlendirin. Pompa en fazla 3 saniye çalışır ve ardından durur.</p><div class="dialog-grid"><label><span>Süre · saniye</span><input name="seconds" type="number" min="1" max="3" step=".5" value="1" required></label><label><span>Hız · %</span><input name="speed" type="number" min="20" max="100" value="60" required></label><label class="safety-confirm full"><input name="confirm" type="checkbox" required><span>Hortum güvenli kapta; pompanın çalışmasına hazırım.</span></label></div>`,
    onSubmit: async (data) => {
      await api("/api/v1/dosing/test", { method: "POST", body: JSON.stringify({ address, channel, seconds: Number(data.get("seconds")), speed: Number(data.get("speed")), confirm: data.get("confirm") === "on" }) });
      dialog.close(); showToast(`Kanal ${channel} testi tamamlandı ve pompa durdu.`);
    },
  });
}

function openPumpCalibrationDialog(address, channel) {
  openDialog({ kicker: "Pompa kalibrasyonu", title: `Kanal ${channel} · ölçüm`, submitLabel: "Ölçümü başlat",
    body: `<p class="dialog-note">Boş bir ölçüm kabı hazırlayın. Pompa seçtiğiniz süre boyunca çalışacak; durduktan sonra kaptaki gerçek hacmi gireceksiniz.</p><div class="dialog-grid"><label><span>Ölçüm süresi · saniye</span><input name="seconds" type="number" min="2" max="30" step="1" value="10" required></label><label><span>Pompa hızı · %</span><input name="speed" type="number" min="20" max="100" value="100" required></label><label class="safety-confirm full"><input name="confirm" type="checkbox" required><span>Hortum ölçüm kabında; pompanın çalışmasına hazırım.</span></label></div>`,
    onSubmit: async (data) => {
      const result = await api("/api/v1/dosing/calibration/start", { method: "POST", body: JSON.stringify({ address, channel, seconds: Number(data.get("seconds")), speed: Number(data.get("speed")), confirm: data.get("confirm") === "on" }) });
      dialog.close(); openCalibrationVolumeDialog(result.result);
    },
  });
}

function openCalibrationVolumeDialog(run) {
  openDialog({ kicker: "Pompa kalibrasyonu", title: "Ölçülen hacim", submitLabel: "Kalibrasyonu kaydet",
    body: `<p class="dialog-note">Pompa ${html(run.seconds)} saniye çalıştı ve durdu. Ölçüm kabında gördüğünüz gerçek hacmi girin.</p><div class="dialog-grid"><label class="full"><span>Ölçülen hacim · ml</span><input name="volume_ml" type="number" min=".01" max="500" step=".01" autofocus required></label></div>`,
    onSubmit: async (data) => {
      await api("/api/v1/dosing/calibration/complete", { method: "POST", body: JSON.stringify({ token: run.token, volume_ml: Number(data.get("volume_ml")) }) });
      dialog.close(); await loadState(); showToast(`Kanal ${run.channel} kalibrasyonu ölçümden kaydedildi.`);
    },
  });
}

function openDialog({ kicker, title, body, submitLabel, onSubmit, secondaryLabel = "Vazgeç" }) {
  dialogKicker.textContent = kicker;
  dialogTitle.textContent = title;
  dialogBody.innerHTML = body;
  dialogActions.innerHTML = `<button class="secondary-button" type="button" data-dialog-cancel>${html(secondaryLabel)}</button><button class="primary-button" type="submit">${html(submitLabel)}</button>`;
  dialogActions.querySelector("[data-dialog-cancel]").addEventListener("click", () => dialog.close());
  dialogForm.onsubmit = async (event) => {
    event.preventDefault();
    const submit = dialogActions.querySelector(".primary-button");
    submit.disabled = true;
    try { await onSubmit(new FormData(dialogForm)); } catch (error) { showToast(error.message, true); submit.disabled = false; }
  };
  dialog.showModal();
  dialogBody.scrollTop = 0;
}

function plantOptions() {
  const catalog = state.plant_catalog || {};
  return (catalog.order || [])
    .filter((plantId) => !HIDDEN_CROPS.has(plantId))
    .map((plantId) => catalog.records?.[plantId])
    .filter(Boolean);
}

function growProfileOptions() {
  const catalog = state.grow_profiles || {};
  return (catalog.order || []).map((profileId) => catalog.records?.[profileId]).filter(Boolean);
}

function openPlannedStartDialog() {
  const environment = gaGrowingSettings();
  if (!environment) { navigateTo("area"); showToast("Alan ayarları yüklenemedi; sayfayı yenile."); return; }
  const availablePlants = gaAvailableCyclePlants();
  const plants = plantOptions();
  const profiles = growProfileOptions();
  const today = localDate();
  const system = state.system_profile?.system || {};
  openDialog({
    kicker: "Yeni yetiştirme",
    title: "Yetiştirmeyi başlat",
    submitLabel: "Yetiştirmeyi başlat",
    body: `<p class="start-lead"><b>${html(gaAreaName())}</b> · ${html(environment.growing_method)} · ${html(environment.growing_medium)}. Alan ayarlarındaki yöntem ve medya kullanılacak.</p><input type="hidden" name="expected_area_id" value="${html(gaGrowingArea()?.id || "")}"><input type="hidden" name="expected_environment_id" value="${html(environment.id)}">
      ${availablePlants.length ? `<fieldset class="ga-cycle-plants"><legend>Kayıtlı bitkilerimi dahil et</legend>${availablePlants.map((p) => `<label class="ga-checkbox"><input type="checkbox" name="tracked_plant_ids" value="${html(p.id)}"><span>${html(p.label)} · ${html(p.species)}</span></label>`).join("")}</fieldset>` : ""}
      <div class="dialog-grid start-core">
        <label><span>Döngü planının türü</span><select name="plant_id" data-plant-select>${plants.map((plant) => `<option value="${html(plant.id)}">${html(plant.name)}</option>`).join("")}<option value="">Diğer / kendi bitkim</option></select></label>
        <label data-custom-plant hidden><span>Bitkinin adı</span><input name="plant_species" maxlength="96" placeholder="Tür veya yaygın adı"></label>
        <label><span>Yeni bitki sayısı</span><input name="plant_count" type="number" min="1" value="1" required></label>
        <label class="ga-checkbox full"><input type="checkbox" name="register_plants" ${availablePlants.length ? "" : "checked"}><span>Belirtilen sayıda yeni bitki kaydı oluştur</span></label><label data-cannabis-only hidden><span>Büyüme tipi</span><select name="growth_type" data-growth-type><option value="">Seçin</option><option value="photoperiod">Photoperiod</option><option value="autoflower">Autoflower</option></select></label>
        <label data-cannabis-only hidden class="full"><span>Çeşit / strain</span><input name="cultivar_choice" data-cultivar-input list="start-cultivar-options" autocomplete="off" placeholder="Yazarak ara"><datalist id="start-cultivar-options" data-cultivar-list></datalist></label>
        <label data-non-cannabis-only><span>Çeşit / cultivar</span><input name="cultivar" placeholder="İsteğe bağlı"></label>
        <label><span>Kaynak</span><input name="source" placeholder="Üretici, mağaza veya parti"></label>
        <label><span>Başlangıç tarihi</span><input name="start_date" type="date" max="${today}" value="${today}" required></label>
        <label class="full"><span>Yetiştirme profili</span><select name="grow_profile_id" data-grow-profile-select required>${profiles.length ? profiles.map((profile) => `<option value="${html(profile.id)}">${html(profile.name)}</option>`).join("") : '<option value="">Önce Profiller bölümünden profil oluşturun</option>'}</select></label>
        <label><span>İlk aşama</span><select name="initial_stage" data-initial-stage></select></label>
        <div class="profile-preview full" data-profile-preview></div>
        <input type="hidden" name="growing_method" data-start-method value="${html(environment.growing_method)}"><input type="hidden" name="growing_medium" data-start-medium value="${html(environment.growing_medium)}">
        <section class="start-program-picker full"><header><span>Döngünün ürün listesi</span><small>İsteğe bağlı</small></header><div class="dialog-grid">
          <label><span>Marka</span><select name="nutrient_brand" data-start-nutrient-brand></select></label>
          <label><span>Ürün serisi</span><select name="nutrient_set_id" data-start-nutrient-set></select></label>
          <label class="full"><span>Ürün kapsamı</span><select name="nutrient_set_scope" data-start-nutrient-scope><option value="core">Temel ürünler</option><option value="complete">Yardımcı ürünlerle</option></select></label>
        </div><div class="start-program-preview" data-start-nutrient-preview></div></section>
      </div>
      <details class="advanced-settings start-options"><summary>Diğer bilgiler</summary><div class="dialog-grid">
        <label class="full"><span>Yetiştirme adı</span><input name="name" placeholder="Boş bırakırsan otomatik adlandırılır"></label>
        <label class="full"><span>Not</span><textarea name="notes" placeholder="İsteğe bağlı"></textarea></label>
      </div></details>`,
    onSubmit: submitStartGrow,
  });
  const registerPlants = dialogBody.querySelector('[name="register_plants"]');
  const newCount = dialogBody.querySelector('[name="plant_count"]');
  const updateBatch = () => { newCount.disabled = !registerPlants.checked; newCount.required = registerPlants.checked; };
  registerPlants.addEventListener("change", updateBatch); updateBatch();
  dialogBody.querySelectorAll('[name="tracked_plant_ids"]').forEach((box) => box.addEventListener("change", () => {
    const selectedId = dialogBody.querySelector('[name="tracked_plant_ids"]:checked')?.value;
    const instance = availablePlants.find((p) => p.id === selectedId);
    if (!instance) return;
    const catalog = plants.find((p) => p.id === instance.catalog_plant_id || p.name.toLocaleLowerCase("tr") === instance.species.toLocaleLowerCase("tr"));
    dialogBody.querySelector('[data-plant-select]').value = catalog?.id || "";
    updateStartPlantFields();
    if (!catalog) dialogBody.querySelector('[name="plant_species"]').value = instance.species;
    dialogBody.querySelector('[name="cultivar"]').value = instance.cultivar || "";
  }));
  const plantSelect = dialogBody.querySelector("[data-plant-select]");
  const profileSelect = dialogBody.querySelector("[data-grow-profile-select]");
  const growthSelect = dialogBody.querySelector("[data-growth-type]");
  const stageSelect = dialogBody.querySelector("[data-initial-stage]");
  plantSelect.addEventListener("change", updateStartPlantFields);
  profileSelect.addEventListener("change", updateStartProfileFields);
  growthSelect.addEventListener("change", updateCultivarOptions);
  stageSelect.addEventListener("change", updateStartProfilePreview);
  dialogBody.querySelector("[data-start-method]").addEventListener("change", updateStartNutrientSets);
  dialogBody.querySelector("[data-start-medium]").addEventListener("change", updateStartNutrientSets);
  dialogBody.querySelector("[data-start-nutrient-brand]").addEventListener("change", updateStartNutrientSets);
  dialogBody.querySelector("[data-start-nutrient-set]").addEventListener("change", updateStartNutrientPreview);
  dialogBody.querySelector("[data-start-nutrient-scope]").addEventListener("change", updateStartNutrientPreview);
  updateStartPlantFields();
  updateStartProfileFields();
}

function selectedPlant() {
  const plantId = dialogBody.querySelector("[data-plant-select]")?.value;
  return state.plant_catalog?.records?.[plantId];
}

function selectedGrowProfile() {
  const profileId = dialogBody.querySelector("[data-grow-profile-select]")?.value;
  return state.grow_profiles?.records?.[profileId];
}

function updateStartPlantFields() {
  const plant = selectedPlant();
  const cannabis = plant?.category === "cannabis";
  const custom = !plant;
  dialogBody.querySelectorAll("[data-cannabis-only]").forEach((element) => {
    element.hidden = !cannabis;
    element.querySelectorAll("input,select").forEach((input) => { input.disabled = !cannabis; });
  });
  dialogBody.querySelectorAll("[data-non-cannabis-only]").forEach((element) => {
    element.hidden = cannabis;
    element.querySelectorAll("input,select").forEach((input) => { input.disabled = cannabis; });
  });
  dialogBody.querySelector("[data-growth-type]").required = cannabis;
  dialogBody.querySelectorAll("[data-custom-plant]").forEach((element) => {
    element.hidden = !custom;
    element.querySelector("input").required = custom;
  });
  updateCultivarOptions();
  updateStartNutrientSets();
}

function updateStartProfileFields() {
  const profile = selectedGrowProfile();
  const stageSelect = dialogBody.querySelector("[data-initial-stage]");
  const stages = profile?.stages || {};
  const options = stageOrder.filter((stage) => stages[stage]?.enabled).map((stage) => `<option value="${html(stage)}">${html(state.stage_labels[stage] || stage)}</option>`).join("");
  stageSelect.innerHTML = options || '<option value="">Kullanılabilir aşama yok</option>';
  stageSelect.disabled = !options;
  updateStartProfilePreview();
}

function updateStartProfilePreview() {
  const profile = selectedGrowProfile();
  const stage = dialogBody.querySelector("[data-initial-stage]")?.value;
  const target = profile?.stages?.[stage];
  const preview = dialogBody.querySelector("[data-profile-preview]");
  if (!preview) return;
  if (!target) {
    preview.innerHTML = `<span><b>Yetiştirme profili seç</b><small>Profiller bitki ve besinlerden bağımsızdır.</small></span>`;
    return;
  }
  preview.innerHTML = `<span><b>${html(profile.name)} · ${html(state.stage_labels[stage] || stage)} · ${html(target.planned_days)} gün</b><small>Profilin değişmez kopyası bu yetiştirmeye kaydedilir.</small></span>
    <dl><div><dt>Işık</dt><dd>${html(target.photoperiod)} sa · %${html(target.light_intensity)}</dd></div><div><dt>Ortam</dt><dd>${html(target.day_temperature)} °C · %${html(target.humidity)}</dd></div><div><dt>Kök bölgesi</dt><dd>pH ${html(target.ph_min)}–${html(target.ph_max)} · EC ${html(target.ec_min)}–${html(target.ec_max)}</dd></div></dl>`;
}

function startNutrientEnvironment() {
  const method = String(dialogBody.querySelector("[data-start-method]")?.value || "").toLocaleLowerCase("tr");
  const medium = String(dialogBody.querySelector("[data-start-medium]")?.value || "").toLocaleLowerCase("tr");
  if (method.includes("coco") || medium.includes("coco")) return "coco";
  if (method.includes("soil") || method.includes("toprak") || medium.includes("soil") || medium.includes("toprak")) return "soil";
  return "hydro";
}

function startNutrientSetMatches(program) {
  const environment = startNutrientEnvironment();
  const supported = program?.supported_environments || [];
  return supported.includes("universal") || supported.includes(environment);
}

function updateStartNutrientSets() {
  const catalog = state.nutrient_catalog || {};
  const brandSelect = dialogBody.querySelector("[data-start-nutrient-brand]");
  const programSelect = dialogBody.querySelector("[data-start-nutrient-set]");
  if (!brandSelect || !programSelect) return;
  const programs = (catalog.program_order || []).map((programId) => catalog.programs?.[programId]).filter((program) => program?.cycle_coverage === "complete" && startNutrientSetMatches(program));
  const previousBrand = brandSelect.value;
  const brandIds = [...new Set(programs.map((program) => program.brand_id))];
  brandSelect.innerHTML = `<option value="">Besin seçmeden devam et</option>${brandIds.map((brandId) => `<option value="${html(brandId)}" ${previousBrand === brandId ? "selected" : ""}>${html(catalog.brands?.[brandId]?.name || brandId)}</option>`).join("")}`;
  const brandId = brandSelect.value;
  const previousProgram = programSelect.value;
  const matching = programs.filter((program) => program.brand_id === brandId);
  programSelect.innerHTML = brandId ? matching.map((program) => `<option value="${html(program.id)}" ${program.id === previousProgram ? "selected" : ""}>${html(program.name)}</option>`).join("") : '<option value="">Önce marka seçin</option>';
  programSelect.disabled = !brandId;
  updateStartNutrientPreview();
}

function updateStartNutrientPreview() {
  const programId = dialogBody.querySelector("[data-start-nutrient-set]")?.value;
  const scope = dialogBody.querySelector("[data-start-nutrient-scope]")?.value || "core";
  const program = state.nutrient_catalog?.programs?.[programId];
  const preview = dialogBody.querySelector("[data-start-nutrient-preview]");
  if (!preview) return;
  if (!program) {
    preview.innerHTML = '<p class="start-product-note">Ürün listesi eklemek için marka ve seri seç.</p>';
    return;
  }
  const products = nutrientProgramProducts(program, scope);
  const coreIds = new Set(program.core_product_ids || []);
  const expanded = preview.querySelector(".start-product-more")?.open ?? false;
  const rows = items => items.map(item => `<li><span>${html(item.name)}</span><small>${coreIds.has(item.id) ? "Temel" : "Yardımcı"}</small></li>`).join("");
  preview.innerHTML = `<b class="start-product-count">${products.length} seçili ürün</b><ul class="start-product-list">${rows(products.slice(0, 6))}</ul>${products.length > 6 ? `<details class="start-product-more" ${expanded ? "open" : ""}><summary>Diğer ${products.length - 6} ürünü göster</summary><ul class="start-product-list">${rows(products.slice(6))}</ul></details>` : ""}<p class="start-product-note">Bu liste döngüye kaydedilir. Aşamalara göre kullanım miktarı tanımlı değildir.</p>`;
}

function updateCultivarOptions() {
  const plant = selectedPlant();
  const growth = dialogBody.querySelector("[data-growth-type]")?.value || "";
  const cultivarList = dialogBody.querySelector("[data-cultivar-list]");
  const cultivarInput = dialogBody.querySelector("[data-cultivar-input]");
  if (!cultivarList || !cultivarInput) return;
  const breeders = state.plant_catalog?.breeders || {};
  const cultivars = (plant?.cultivars || []).filter((item) => item.active !== false && (!growth || item.growth_type === growth));
  cultivarInput.value = "";
  cultivarList.innerHTML = cultivars.map((item) => `<option value="${html(item.name)}${breeders[item.breeder_id] ? ` · ${html(breeders[item.breeder_id].name)}` : ""}"></option>`).join("");
}

async function submitStartGrow(formData) {
  const plant = selectedPlant();
  const cultivarChoice = String(formData.get("cultivar_choice") || "").trim();
  const breeders = state.plant_catalog?.breeders || {};
  const cultivar = (plant?.cultivars || []).find((item) => `${item.name}${breeders[item.breeder_id] ? ` · ${breeders[item.breeder_id].name}` : ""}` === cultivarChoice);
  const payload = Object.fromEntries(formData.entries());
  delete payload.cultivar_choice;
  delete payload.nutrient_brand;
  payload.nutrient_ids = [];
  payload.plant_count = Number(payload.plant_count || 1);
  payload.register_plants = formData.get("register_plants") === "on";
  payload.tracked_plant_ids = formData.getAll("tracked_plant_ids");
  payload.cultivation_id = id();
  payload.name ||= `${plant?.name || payload.plant_species || "Yetiştirme"} · ${payload.start_date}`;
  if (cultivar) {
    payload.cultivar_id = cultivar.id;
    payload.growth_type = cultivar.growth_type;
    payload.breeder_id = cultivar.breeder_id;
  } else if (cultivarChoice) {
    payload.cultivar = cultivarChoice;
  }
  await api("/api/v1/cultivations/start", { method: "POST", body: JSON.stringify(payload) });
  gaTrackingUI.cultivationId = payload.cultivation_id;
  dialog.close();
  await loadState();
  showToast("Yetiştirme ve ilk aşama kalıcı günlüğe eklendi.");
}

function openJournalDialog(type = "user_note") {
  gaOpenEntry(type, {cultivation_id:state.active_cultivation?.id || ""});
}

async function changeStage(stage) {
  if (stage === state.active_stage) return;
  const label = state.stage_labels[stage] || stage;
  if (!confirm(`${label} aşamasına geçilsin mi? Bu geçiş günlüğe eklenecek.`)) return;
  try {
    await api("/api/v1/cultivations/stage", { method: "POST", body: JSON.stringify({ stage, local_date: localDate(), cultivation_id:state.active_cultivation?.id, expected_area_id:gaGrowingArea()?.id || "" }) });
    await loadState();
    showToast(`${label} aşamasına geçildi.`);
  } catch (error) { showToast(error.message, true); }
}

function finishGrow() { gaFinishCycle(); }

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
document.querySelector("[data-dialog-close]").addEventListener("click", () => dialog.close());

window.addEventListener("DOMContentLoaded", () => {
  if (token) loadState().catch(() => showAuth("Erişim anahtarını yeniden girin."));
  else showAuth();
});
