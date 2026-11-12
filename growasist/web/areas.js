/* Physical areas own dimensions, lights and reusable environments. */
const gaAreaKinds = [["tent","Çadır"],["room","Oda"],["greenhouse","Sera"],["outdoor","Açık alan"],["rack","Raf"],["other","Diğer"]];
function gaAreas() { return Object.values(gaTrackingRecords().areas || {}).sort((a,b) => (a.created_at || "").localeCompare(b.created_at || "") || a.name.localeCompare(b.name,"tr")); }
function gaSelectedArea() { return gaTrackingRecords().areas?.[gaTrackingRecords().selected_area_id]; }
function gaAreaName(id) { return gaTrackingRecords().areas?.[id]?.name || "Alan atanmamış"; }
function gaAreaCycle(id) { return gaCultivations().find((g) => g.area_id === id && g.active); }
function gaDimensionText(area) {
  const d = area.dimensions || {};
  return [d.width_cm, d.depth_cm, d.height_cm].some(Boolean) ? `${d.width_cm || "—"} × ${d.depth_cm || "—"} × ${d.height_cm || "—"} cm` : "Ölçü girilmedi";
}
async function gaUseArea(areaId) {
  await api("/api/v1/tracking/areas/select", {method:"POST", body:JSON.stringify({area_id:areaId})});
  gaTrackingUI.cultivationId = "";
  gaPlantsUI.scope = "area";
  gaTrackingUI.plantId = "";
  gaDailyUI.allAreas = false;
  await loadState();
  gaTrackingUI.day = gaAreaDay();
  render();
}
function gaRenderAreaSelector() {
  const host = document.querySelector("[data-area-context]");
  const areas = gaAreas().filter((a) => a.status !== "archived");
  const area = gaSelectedArea(), environment = gaSelectedEnvironment();
  host.innerHTML = areas.length ? `<label><span>Seçili alan</span><select data-area-switch aria-label="Seçili alan">${!area ? '<option value="">Alan seçin</option>' : ""}${optionRows(areas.map((a) => [a.id, a.name]), area?.id)}</select></label><small>${html(environment?.name || "Bu alana ortam ekleyin")}</small>` : '<button class="secondary-button compact" data-area-first>İlk alanını ekle</button>';
  host.querySelector("[data-area-first]")?.addEventListener("click", () => gaOpenAreaDialog());
  host.querySelector("[data-area-switch]")?.addEventListener("change", async (e) => {
    e.target.disabled = true;
    try { await gaUseArea(e.target.value); } catch (error) { gaRenderAreaSelector(); showToast(error.message, true); }
  });
}
function gaEnvironmentRow(env, area) {
  const selected = area?.selected_environment_id === env.id;
  return `<div class="ga-area-environment"><div><b>${html(env.name)}</b><small>${html(env.growing_method)} · ${html(growingMedia.find(([v]) => v === env.growing_medium)?.[1] || env.growing_medium || "Medya belirtilmedi")}${env.working_volume_l ? ` · ${html(env.working_volume_l)} L` : ""}</small></div><div class="ga-actions"><button class="text-button" data-ga-select-environment="${html(env.id)}" ${selected || env.status === "archived" ? "disabled" : ""}>${env.status === "archived" ? "Arşiv" : selected ? "Varsayılan ortam ✓" : "Varsayılan yap"}</button><button class="text-button" data-ga-edit-environment="${html(env.id)}">Düzenle</button></div></div>`;
}
function renderAreasWorkspace(panel = viewContent) {
  gaBeginWorkspace();
  const areas = gaAreas(), environments = Object.values(gaTrackingRecords().circuits || {}), selected = gaSelectedArea();
  const unassigned = environments.filter((e) => !e.area_id);
  panel.innerHTML = `<div class="ga-workspace ga-areas"><div class="page-actions"><div><strong>Yetiştirme alanların</strong><p>Her çadır veya oda kendi ölçülerini, ışıklarını, ortamlarını ve döngüsünü saklar.</p></div><button class="primary-button" data-ga-add-area>Alan ekle</button></div>
    ${areas.map((area) => {
      const cycle = gaAreaCycle(area.id), active = area.status !== "archived";
      const lights = area.lights || [], envs = environments.filter((e) => e.area_id === area.id);
      return `<section class="ga-area ${selected?.id === area.id ? "is-selected" : ""}" data-area-id="${html(area.id)}"><header class="ga-section-head"><div><span class="ga-area-kind">${html(gaAreaKinds.find(([id]) => id === area.kind)?.[1] || "Alan")}${selected?.id === area.id ? " · Seçili alan" : ""}${!active ? " · Arşiv" : ""}</span><h2>${html(area.name)}</h2><p>${html(gaDimensionText(area))}${area.location ? ` · ${html(area.location)}` : ""}</p></div><div class="ga-actions">${active ? `<button class="secondary-button" data-ga-use-area="${html(area.id)}" ${selected?.id === area.id ? "disabled" : ""}>${selected?.id === area.id ? "Seçili alan ✓" : "Bu alanı kullan"}</button>` : ""}<button class="text-button" data-ga-edit-area="${html(area.id)}">Alanı düzenle</button></div></header>
        <details class="ga-area-settings"><summary>Ortamlar ve ışıklar · ${envs.length} ortam</summary><div class="ga-area-lights"><b>Işıklar</b>${lights.length ? lights.map((light) => `<span>${html([light.brand,light.model].filter(Boolean).join(" ") || "Armatür")} · ${html(light.fixture_count || 1)} adet${light.power_w_each ? ` × ${html(light.power_w_each)} W` : ""}${light.device_id ? ` · ${html(state.device_registry?.devices?.[light.device_id]?.name || "Bağlı cihaz bulunamadı")}` : ""}</span>`).join("") : '<span>Işık eklenmedi</span>'}</div>
        <div class="ga-section-head"><h3>Yetiştirme ortamları</h3>${active ? `<button class="text-button" data-ga-area-environment="${html(area.id)}">+ Ortam ekle</button>` : ""}</div>${envs.map((e) => gaEnvironmentRow(e, area)).join("") || '<p class="ga-muted">Bu alanda henüz ortam yok. RDWC, coco veya toprak ortamını ekle.</p>'}
        </details><footer class="ga-area-cycle"><div><b>${cycle ? html(cycle.name) : "Aktif döngü yok"}</b><small>${cycle ? `${html(state.stage_labels?.[cycle.active_stage] || cycle.active_stage || "")} · ${html(cycle.start_date)}` : "Varsayılan ortam sonraki döngüde otomatik kullanılır."}</small></div>${active ? `<button class="${cycle ? "secondary" : "primary"}-button compact" data-ga-area-grow="${html(area.id)}" ${!cycle && !area.selected_environment_id ? "disabled" : ""}>${cycle ? "Döngüyü aç →" : "Döngü başlat"}</button>` : ""}</footer></section>`;
    }).join("") || '<div class="ga-empty"><h2>İlk yetiştirme alanını oluştur</h2><p>Bir çadır, oda, sera veya raf ekle. Ölçülerini ve ışıklarını bu alana özel kaydet.</p></div>'}
    ${unassigned.length ? `<section class="ga-area"><h2>Alan atanmamış ortamlar</h2><p class="ga-muted">Mevcut kayıtlar korundu. Düzenle ile bir alana bağlayabilirsin.</p>${unassigned.map((e) => gaEnvironmentRow(e)).join("")}</section>` : ""}</div>`;
  panel.querySelector("[data-ga-add-area]").onclick = () => gaOpenAreaDialog();
  panel.querySelectorAll("[data-ga-edit-area]").forEach((b) => b.onclick = () => gaOpenAreaDialog(gaTrackingRecords().areas[b.dataset.gaEditArea]));
  panel.querySelectorAll("[data-ga-use-area]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await gaUseArea(b.dataset.gaUseArea); } catch (e) { b.disabled = false; showToast(e.message, true); }
  });
  panel.querySelectorAll("[data-ga-area-grow]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await gaUseArea(b.dataset.gaAreaGrow); navigateTo(state.active_cultivation ? "cycles" : "today"); if (!state.active_cultivation) openStartDialog(); }
    catch (e) { b.disabled = false; showToast(e.message, true); }
  });
  panel.querySelectorAll("[data-ga-area-environment]").forEach((b) => b.onclick = () => gaOpenCircuitDialog({}, b.dataset.gaAreaEnvironment));
  panel.querySelectorAll("[data-ga-edit-environment]").forEach((b) => b.onclick = () => gaOpenCircuitDialog(gaTrackingRecords().circuits[b.dataset.gaEditEnvironment]));
  panel.querySelectorAll("[data-ga-select-environment]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await api("/api/v1/tracking/environments/select", {method:"POST", body:JSON.stringify({environment_id:b.dataset.gaSelectEnvironment})}); await loadState(); showToast("Bu alanın varsayılan ortamı kaydedildi."); }
    catch (e) { b.disabled = false; showToast(e.message, true); }
  });
}
function gaLightFields(light, index) {
  const choices = [["","Cihaz bağlamadan kaydet"], ...Object.values(state.device_registry?.devices || {}).filter((d) => ["light_power","light_dimmer"].includes(d.role)).map((d) => [d.id,d.name || d.model || d.host])];
  if (light.device_id && !choices.some(([id]) => id === light.device_id)) choices.push([light.device_id,"Önceki cihaz · şu an tanımlı değil"]);
  const input = (key,label,type="text",extra="") => `<label><span>${label}</span><input name="light.${index}.${key}" type="${type}" value="${html(light[key] ?? "")}" ${extra}></label>`;
  return `<fieldset class="ga-light-fields" data-light-index="${index}"><legend>Işık grubu</legend><input type="hidden" name="light.${index}.id" value="${html(light.id || "")}"><div class="dialog-grid">${input("brand","Marka","text",'maxlength="128"')}${input("model","Model / armatür adı","text",'maxlength="128"')}${input("fixture_count","Adet","number",'min="1" max="1000" step="1" required')}${input("power_w_each","Her birinin gücü · W","number",'min="0.001" max="100000" step="0.001"')}${input("height_cm","Bitkiye uzaklığı · cm","number",'min="0.001" max="10000" step="0.001"')}<label><span>Bağlı ışık kontrolü</span><select name="light.${index}.device_id">${optionRows(choices,light.device_id || "")}</select></label></div><button type="button" class="text-button" data-remove-light>Işık grubunu kaldır</button></fieldset>`;
}
function gaOpenAreaDialog(area = {}) {
  let nextLight = (area.lights || []).length;
  const d = area.dimensions || {};
  openDialog({kicker:"Çadır, oda veya yetiştirme alanı",title:area.id ? "Alanı düzenle" : "Alan ekle",submitLabel:area.id ? "Değişiklikleri kaydet" : "Alanı oluştur",
    body:`<div class="dialog-grid"><label><span>Alan adı</span><input name="name" value="${html(area.name || "")}" maxlength="120" placeholder="Örn. Büyük çadır" required></label><label><span>Alan türü</span><select name="kind">${optionRows(gaAreaKinds,area.kind || "tent")}</select></label><label class="full"><span>Konum · isteğe bağlı</span><input name="location" value="${html(area.location || "")}" maxlength="120" placeholder="Örn. Üst kat, yetiştirme odası"></label></div>
      <details class="ga-area-form-section"><summary>Alan ölçüleri · isteğe bağlı</summary><p class="ga-muted">Bilmiyorsan boş bırakabilirsin.</p><div class="ga-dimensions">${[["width_cm","Genişlik"],["depth_cm","Derinlik"],["height_cm","Yükseklik"]].map(([k,l]) => `<label><span>${l} · cm</span><input name="${k}" type="number" min="0.001" max="10000" step="0.001" value="${html(d[k] ?? "")}"></label>`).join("")}</div></details>
      <details class="ga-area-form-section"><summary>Işıklar · isteğe bağlı</summary><div class="ga-section-head"><h3>Bu alanın ışıkları</h3><button type="button" class="secondary-button compact" data-add-light>+ Işık ekle</button></div><p class="ga-muted">Farklı modelleri ayrı gruplar olarak ekleyebilirsin. Cihaz bağlantısı isteğe bağlı.</p><div data-area-lights>${(area.lights || []).map(gaLightFields).join("")}</div></details>
      ${!area.id ? `<section class="ga-area-form-section"><label class="ga-checkbox"><input type="checkbox" name="add_environment" checked data-first-environment><span>İlk yetiştirme ortamını da oluştur</span></label><fieldset data-first-environment-fields class="ga-first-environment"><div class="dialog-grid"><label class="full"><span>Ortam adı · isteğe bağlı</span><input name="environment_name" maxlength="120" placeholder="Boş bırakırsan alan adıyla oluşturulur"></label><label><span>Yetiştirme yöntemi</span><select name="growing_method" data-area-method>${optionRows(cultivationMethods,"RDWC")}</select></label><label><span>Medya</span><select name="growing_medium">${optionRows(growingMedia,"Water only")}</select></label><label><span>Çalışma hacmi · L · isteğe bağlı</span><input name="working_volume_l" type="number" min="0" max="100000" step="0.001"></label></div></fieldset></section>` : ""}
      <details class="advanced-settings"><summary>Diğer ayarlar</summary><div class="dialog-grid"><label><span>Saat dilimi</span><input name="timezone" value="${html(area.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Istanbul")}" required></label>${area.id ? `<label><span>Durum</span><select name="status">${optionRows([["active","Aktif"],["archived","Arşiv"]],area.status)}</select></label>` : ""}</div></details>${gaDialogError()}`,
    onSubmit:async (data) => gaSaveDialog(() => {
      const lights = [...dialogBody.querySelectorAll("[data-light-index]")].map((node) => {
        const index = node.dataset.lightIndex;
        const original = (area.lights || []).find((l) => l.id === data.get(`light.${index}.id`)) || {};
        return {...original,...Object.fromEntries(["id","brand","model","fixture_count","power_w_each","height_cm","device_id"].map((k) => [k,data.get(`light.${index}.${k}`)]))};
      });
      const payload = {area_id:area.id,name:data.get("name"),kind:data.get("kind"),location:data.get("location"),timezone:data.get("timezone"),status:data.get("status") || "active",lights,dimensions:Object.fromEntries(["width_cm","depth_cm","height_cm"].map((k) => [k,data.get(k)])),select_after_save:!area.id};
      if (data.get("add_environment") === "on") payload.environment = {name:data.get("environment_name"),growing_method:data.get("growing_method"),growing_medium:data.get("growing_medium"),working_volume_l:data.get("working_volume_l")};
      return api("/api/v1/tracking/areas/save",{method:"POST",body:JSON.stringify(payload)});
    },area.id ? "Alan güncellendi." : "Alan ve seçtiğin kurulum kaydedildi.")});
  const bindRemove = () => dialogBody.querySelectorAll("[data-remove-light]").forEach((b) => b.onclick = () => b.closest("[data-light-index]").remove());
  bindRemove();
  dialogBody.querySelector("[data-add-light]").onclick = () => {
    dialogBody.querySelector("[data-area-lights]").insertAdjacentHTML("beforeend",gaLightFields({fixture_count:1},nextLight++)); bindRemove();
  };
  dialogBody.querySelector("[data-first-environment]")?.addEventListener("change",(e) => {
    const fields = dialogBody.querySelector("[data-first-environment-fields]"); fields.disabled = !e.target.checked; fields.hidden = !e.target.checked;
  });
  dialogBody.querySelector("[data-area-method]")?.addEventListener("change",(e) => {
    dialogBody.querySelector('[name="growing_medium"]').value = e.target.value === "Soil" ? "Soil" : e.target.value === "Coco" ? "Coco coir" : "Water only";
  });
}
