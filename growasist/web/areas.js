/* Physical areas own dimensions, lights and reusable environments. */
const gaAreaKinds = [["tent","Çadır"],["room","Oda"],["greenhouse","Sera"],["outdoor","Açık alan"],["rack","Raf"],["other","Diğer"]];
function gaAreas() { return Object.values(gaTrackingRecords().areas || {}).sort((a,b) => (a.created_at || "").localeCompare(b.created_at || "") || a.name.localeCompare(b.name,"tr")); }
function gaSelectedArea() { return gaTrackingRecords().areas?.[gaTrackingRecords().selected_area_id]; }
function gaAreaName(id) { const t=gaTrackingRecords(); return (t.areas?.[id] || t.area_archive?.[id])?.name || "Yetiştirme alanı"; }
function gaAreaCycle(id) { return gaCultivations().find((g) => g.area_id === id && g.active); }
function gaDimensionText(area) {
  const d = area.dimensions || {};
  return [d.width_cm, d.depth_cm, d.height_cm].some(Boolean) ? `${d.width_cm || "—"} × ${d.depth_cm || "—"} × ${d.height_cm || "—"} cm` : "Ölçü girilmedi";
}
function gaRenderAreaSelector() { /* One area: no switching control. */ }
function gaEnvironmentRow(env, area) {
  const selected = area?.selected_environment_id === env.id;
  return `<div class="ga-area-environment"><div><b>${html(env.name)}</b><small>${html(env.growing_method)} · ${html(growingMedia.find(([v]) => v === env.growing_medium)?.[1] || env.growing_medium || "Medya belirtilmedi")}${env.working_volume_l ? ` · ${html(env.working_volume_l)} L` : ""}</small></div><div class="ga-actions"><button class="text-button" data-ga-select-environment="${html(env.id)}" ${selected || env.status === "archived" ? "disabled" : ""}>${env.status === "archived" ? "Arşiv" : selected ? "Varsayılan ortam ✓" : "Varsayılan yap"}</button><button class="text-button" data-ga-edit-environment="${html(env.id)}">Düzenle</button></div></div>`;
}
function renderAreasWorkspace() { nbRenderAreaSettings(); }
function nbAreaArchive() {
  const areas=Object.values(gaTrackingRecords().area_archive || {});
  if(areas.length<2)return '';
  return `<details class="nb-area-archive"><summary>Önceki alan bilgileri</summary><p class="ga-muted">Birleştirme öncesindeki ölçüler ve ışıklar. Günlükler ortak geçmişte korunur.</p>${areas.map(a=>`<article><h3>${html(a.name)}</h3><p>${html(gaDimensionText(a))}${a.location?` · ${html(a.location)}`:''}</p>${(a.lights || []).map(l=>`<p>${html([l.brand,l.model].filter(Boolean).join(' ') || 'Armatür')} · ${html(l.fixture_count || 1)} adet${l.power_w_each?` × ${html(l.power_w_each)} W`:''}</p>`).join('')}</article>`).join('')}</details>`;
}
function gaLightFields(light, index) {
  const choices = [["","Cihaz bağlamadan kaydet"], ...Object.values(state.device_registry?.devices || {}).filter((d) => ["light_power","light_dimmer"].includes(d.role)).map((d) => [d.id,d.name || d.model || d.host])];
  if (light.device_id && !choices.some(([id]) => id === light.device_id)) choices.push([light.device_id,"Önceki cihaz · şu an tanımlı değil"]);
  const input = (key,label,type="text",extra="") => `<label><span>${label}</span><input name="light.${index}.${key}" type="${type}" value="${html(light[key] ?? "")}" ${extra}></label>`;
  return `<fieldset class="ga-light-fields" data-light-index="${index}"><legend>Işık grubu</legend><input type="hidden" name="light.${index}.id" value="${html(light.id || "")}"><div class="dialog-grid">${input("brand","Marka","text",'maxlength="128"')}${input("model","Model / armatür adı","text",'maxlength="128"')}${input("fixture_count","Adet","number",'min="1" max="1000" step="1" required')}${input("power_w_each","Her birinin gücü · W","number",'min="0.001" max="100000" step="0.001"')}${input("height_cm","Bitkiye uzaklığı · cm","number",'min="0.001" max="10000" step="0.001"')}<label><span>Bağlı ışık kontrolü</span><select name="light.${index}.device_id">${optionRows(choices,light.device_id || "")}</select></label></div><button type="button" class="text-button" data-remove-light>Işık grubunu kaldır</button></fieldset>`;
}
function gaOpenAreaDialog(area = gaSelectedArea() || {}) {
  let nextLight = (area.lights || []).length;
  const d = area.dimensions || {};
  openDialog({kicker:"Çadır, oda veya yetiştirme alanı",title:area.id ? "Alanı düzenle" : "Alan ekle",submitLabel:area.id ? "Değişiklikleri kaydet" : "Alanı oluştur",
    body:`<div class="dialog-grid"><label><span>Alan adı</span><input name="name" value="${html(area.name || "")}" maxlength="120" placeholder="Örn. Büyük çadır" required></label><label><span>Alan türü</span><select name="kind">${optionRows(gaAreaKinds,area.kind || "tent")}</select></label><label class="full"><span>Konum · isteğe bağlı</span><input name="location" value="${html(area.location || "")}" maxlength="120" placeholder="Örn. Üst kat, yetiştirme odası"></label></div>
      <details class="ga-area-form-section"><summary>Alan ölçüleri · isteğe bağlı</summary><p class="ga-muted">Bilmiyorsan boş bırakabilirsin.</p><div class="ga-dimensions">${[["width_cm","Genişlik"],["depth_cm","Derinlik"],["height_cm","Yükseklik"]].map(([k,l]) => `<label><span>${l} · cm</span><input name="${k}" type="number" min="0.001" max="10000" step="0.001" value="${html(d[k] ?? "")}"></label>`).join("")}</div></details>
      <details class="ga-area-form-section"><summary>Işıklar · isteğe bağlı</summary><div class="ga-section-head"><h3>Bu alanın ışıkları</h3><button type="button" class="secondary-button compact" data-add-light>+ Işık ekle</button></div><p class="ga-muted">Farklı modelleri ayrı gruplar olarak ekleyebilirsin. Cihaz bağlantısı isteğe bağlı.</p><div data-area-lights>${(area.lights || []).map(gaLightFields).join("")}</div></details>
      ${!area.id ? `<section class="ga-area-form-section"><label class="ga-checkbox"><input type="checkbox" name="add_environment" checked data-first-environment><span>İlk yetiştirme ortamını da oluştur</span></label><fieldset data-first-environment-fields class="ga-first-environment"><div class="dialog-grid"><label class="full"><span>Ortam adı · isteğe bağlı</span><input name="environment_name" maxlength="120" placeholder="Boş bırakırsan alan adıyla oluşturulur"></label><label><span>Yetiştirme yöntemi</span><select name="growing_method" data-area-method>${optionRows(cultivationMethods,"RDWC")}</select></label><label><span>Medya</span><select name="growing_medium">${optionRows(growingMedia,"Water only")}</select></label><label><span>Çalışma hacmi · L · isteğe bağlı</span><input name="working_volume_l" type="number" min="0" max="100000" step="0.001"></label></div></fieldset></section>` : ""}
      <details class="advanced-settings"><summary>Diğer ayarlar</summary><div class="dialog-grid"><label><span>Saat dilimi</span><input name="timezone" value="${html(area.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Istanbul")}" required></label></div></details>${gaDialogError()}`,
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
