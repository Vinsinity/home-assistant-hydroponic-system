/* Daily use has one area context. Configuration stays in the secondary navigation. */
const gaPlantsUI = { scope: 'area', query: '', status: 'active' };

function gaPlantArea(plant) {
  const tracking = gaTrackingRecords();
  const placement = plant.status === 'archived' ? [...(tracking.placements || [])].reverse().find(p => p.plant_id === plant.id && p.circuit_id) : null;
  return tracking.circuits?.[plant.circuit_id || placement?.circuit_id]?.area_id || '';
}
function gaAreaPlants(areaId = gaSelectedArea()?.id) {
  return Object.values(gaTrackingRecords().plants || {}).filter(p => p.status === 'active' && (gaTrackingRecords().single_area_id || gaPlantArea(p) === areaId));
}
function gaAvailableCyclePlants() {
  return Object.values(gaTrackingRecords().plants || {}).filter(p => p.status === 'active' && !p.cultivation_id && (!gaPlantArea(p) || gaPlantArea(p) === gaSelectedArea()?.id));
}
function gaOpenHistory({cycle = '', plant = '', day = ''} = {}) {
  gaTrackingUI.cultivationId = cycle; gaTrackingUI.plantId = plant; gaTrackingUI.day = day;
  gaTrackingUI.initialized = true; gaDailyUI.allAreas = false; gaDailyUI.category = 'care'; gaDailyUI.limit = 100;
  navigateTo('journal');
}
function gaCycleSummary(grow) {
  const stage = grow.active_stage || grow.transitions?.at(-1)?.stage;
  return `<div class="ga-cycle-summary"><div><span class="ga-eyebrow">Devam eden döngü</span><h2>${html(grow.name)}</h2><p>${html(state.stage_labels?.[stage] || stage)} · ${dayNumber(grow.start_date)}. gün · ${gaActualPlantCount(grow.id)} bitki</p></div><button class="secondary-button" data-garden-route="cycles">Döngüyü yönet →</button></div>`;
}
function gaBindGardenRoutes() {
  viewContent.querySelectorAll('[data-garden-route]').forEach(b => b.onclick = () => navigateTo(b.dataset.gardenRoute));
  viewContent.querySelectorAll('[data-start-grow]').forEach(b => b.onclick = openStartDialog);
  viewContent.querySelectorAll('[data-ga-add-plant]').forEach(b => b.onclick = () => gaOpenPlantDialog());
  viewContent.querySelectorAll('[data-add-area]').forEach(b => b.onclick = () => gaOpenAreaDialog());
  viewContent.querySelectorAll('[data-add-environment]').forEach(b => b.onclick = () => gaOpenCircuitDialog());
  viewContent.querySelectorAll('[data-cycle-history]').forEach(b => b.onclick = () => gaOpenHistory({cycle:b.dataset.cycleHistory}));
}
function renderToday() {
  gaBeginWorkspace();
  const area = gaSelectedArea(), env = gaSelectedEnvironment(), grow = state.active_cultivation;
  if (!area) {
    viewContent.innerHTML = `<section class="ga-onboarding"><span class="ga-eyebrow">Başlangıç</span><h2>Önce yetiştirme alanını ekle</h2><p>Çadırını, odanı veya rafını bir kez kaydet. Sonra bitkilerini ekleyebilir, her gün not ve fotoğraf tutabilirsin.</p><ol><li><b>Alan</b><span>Bitkilerin bulunduğu çadır veya oda.</span></li><li><b>Bitkiler</b><span>Her bitkinin ayrı kaydı ve geçmişi.</span></li><li><b>Döngü</b><span>Birlikte takip ettiğin yetiştirme dönemi.</span></li></ol><button class="primary-button" data-add-area>İlk alanını ekle</button>${gaAreas().length ? '<button class="text-button" data-garden-route="environments">Kayıtlı alanları aç</button>' : ''}</section>`;
    gaBindGardenRoutes(); return;
  }
  const plants = gaAreaPlants(), voided = gaVoidIds();
  const recent = (state.events || []).filter(e => gaEventInScope(e,{area:area.id}) && !voided.has(e.id) && !['area_updated','circuit_updated','plant_updated','journal_voided','probe_setup_changed'].includes(e.type)).sort((a,b) => String(b.occurred_at || b.created_at).localeCompare(String(a.occurred_at || a.created_at))).slice(0,4);
  viewContent.innerHTML = `<div class="ga-workspace ga-garden">
    ${grow ? gaCycleSummary(grow) : `<section class="ga-cycle-summary"><div><span class="ga-eyebrow">${html(area.name)}</span><h2>${env ? 'Yeni döngüye hazır' : 'Yetiştirme yöntemini ekle'}</h2><p>${env ? `${plants.length} bitki bu alanda. Döngü başlamadan da günlük tutabilirsin.` : 'Toprak, coco veya su sistemi bilgisi bu alanda saklanır.'}</p></div><button class="primary-button" ${env ? 'data-start-grow' : 'data-add-environment'}>${env ? 'Döngü başlat' : 'Ortam ekle'}</button></section>`}
    ${gaDailyPanel()}
    <div class="ga-garden-columns"><section><header class="ga-section-head"><div><h2>Bu alandaki bitkiler</h2><p>${plants.length} aktif bitki</p></div><button class="text-button" data-ga-add-plant>+ Bitki ekle</button></header>
      ${plants.slice(0,6).map(p => `<article class="ga-garden-plant"><div><b>${html(p.label)}</b><small>${html([p.species,gaTrackingRecords().circuits[p.circuit_id]?.name].filter(Boolean).join(' · '))}</small></div><button class="secondary-button compact" data-plant-observe="${html(p.id)}">Gözlem ekle</button></article>`).join('') || '<p class="ga-empty">Henüz bu alana bitki eklenmedi. Bitkini kaydet veya kayıtlı bitkilerinden birini buraya taşı.</p>'}
      <button class="text-button" data-garden-route="tracking">Bitkileri aç →</button></section>
    <section><header class="ga-section-head"><h2>Son günlük kayıtları</h2><button class="text-button" data-garden-history>Geçmiş →</button></header>${recent.length ? recent.map(eventRow).join('') : '<p class="ga-empty">İlk notunu, ölçümünü veya fotoğrafını yukarıdan ekleyebilirsin.</p>'}</section></div>
    ${monitoringStrip()}</div>`;
  gaBindGardenRoutes(); gaBindDailyPanel();
  viewContent.querySelector('[data-garden-history]').onclick = () => gaOpenHistory();
  viewContent.querySelector('[data-open-monitor]').onclick = () => navigateTo('monitoring');
  viewContent.querySelectorAll('[data-plant-observe]').forEach(b => b.onclick = () => gaOpenObservationDialog(gaTrackingRecords().plants[b.dataset.plantObserve]));
}

function renderCyclesWorkspace() {
  gaBeginWorkspace();
  const area = gaSelectedArea(), grow = state.active_cultivation;
  const cycles = gaCultivations().filter(g => g.area_id === area?.id).sort((a,b) => b.start_date.localeCompare(a.start_date));
  const stage = grow?.active_stage || grow?.transitions?.at(-1)?.stage;
  viewContent.innerHTML = `<div class="ga-workspace"><div class="page-actions"><div><h2>${html(area?.name || 'Alan seç')} · Döngüler</h2><p>Bir alanın açık döngüsü ve tamamlanan yetiştirme dönemleri.</p></div>${!grow && area ? '<button class="primary-button" data-start-grow>Döngü başlat</button>' : ''}</div>
    ${grow ? `<section class="ga-cycle-detail"><span class="ga-eyebrow">Devam ediyor · ${dayNumber(grow.start_date)}. gün</span><h2>${html(grow.name)}</h2><p>${html(grow.environment_snapshot?.name || gaTrackingRecords().circuits[grow.environment_id]?.name)} · ${gaActualPlantCount(grow.id)} aktif bitki · Başlangıç ${html(grow.start_date)}</p>
      <div class="ga-stage-current"><div><small>Şu anki aşama</small><h3>${html(state.stage_labels?.[stage] || stage)}</h3></div><button class="secondary-button" data-cycle-stage>Aşamayı değiştir</button></div>
      <div class="ga-actions"><button class="primary-button" data-cycle-history="${html(grow.id)}">Döngü günlüğünü aç</button><button class="secondary-button" data-ga-add-plant>Bitki ekle</button><button class="text-button" data-cycle-finish>Döngüyü tamamla</button></div>
      <details class="ga-cycle-plan"><summary>Plan ve başlangıç bilgileri</summary><p>${grow.grow_profile_snapshot?.name ? html(grow.grow_profile_snapshot.name) : 'Günlük takibi · hedef profili kullanılmıyor'}</p><p>${html(grow.identity?.notes || '')}</p><ol>${(grow.plan || []).map(item => `<li>${html(state.stage_labels?.[item.stage] || item.stage)}${item.planned_days != null ? ` · ${item.planned_days} gün planlandı` : ''}</li>`).join('')}</ol></details></section>` : `<p class="ga-empty">${area ? 'Bu alanda henüz devam eden döngü yok. Bitkilerini kaydedip döngüyü hazır olduğunda başlatabilirsin.' : 'Önce bir alan ekle veya üstten alanını seç.'}</p>`}
    <section><header class="ga-section-head"><h2>Tamamlanan döngüler</h2></header>${cycles.filter(g=>!g.active).map(g=>`<article class="ga-cycle-archive"><div><b>${html(g.name)}</b><small>${html(g.start_date)} → ${html(String(g.completed_at || '').slice(0,10))}</small></div><button class="secondary-button" data-cycle-history="${html(g.id)}">Günlüğü aç</button></article>`).join('') || '<p class="ga-empty">Tamamladığın döngüler günlükleriyle birlikte burada kalır.</p>'}</section></div>`;
  gaBindGardenRoutes();
  viewContent.querySelector('[data-cycle-stage]')?.addEventListener('click', () => {
    openDialog({kicker:grow.name,title:'Aşamayı değiştir',submitLabel:'Değişikliği kaydet',body:`<label><span>Yeni aşama</span><select name="stage">${optionRows(grow.plan.map(p=>[p.stage,state.stage_labels?.[p.stage] || p.stage]),stage)}</select></label><p class="ga-field-note">Aşama değişikliği bugünün günlüğüne kaydedilir.</p>${gaDialogError()}`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/cultivations/stage',{method:'POST',body:JSON.stringify({stage:data.get('stage'),cultivation_id:grow.id,expected_area_id:area.id})}),'Aşama kaydedildi.')});
  });
  viewContent.querySelector('[data-cycle-finish]')?.addEventListener('click',gaFinishCycle);
}

function openStartDialog() {
  const area = gaSelectedArea(), environment = gaSelectedEnvironment();
  if (!area) { gaOpenAreaDialog(); return; }
  if (!environment) { gaOpenCircuitDialog(); return; }
  if (state.active_cultivation) { navigateTo('cycles'); return; }
  const available = gaAvailableCyclePlants(), requestId = id(), today = gaAreaDay();
  openDialog({kicker:`${area.name} · ${environment.name}`,title:'Döngü başlat',submitLabel:'Döngüyü başlat',body:`
    <p class="dialog-note">${html(environment.name)} ortamı kullanılacak. Notlarını, ölçümlerini ve bitki gelişimini bu döngüde takip edebilirsin.</p>
    <div class="dialog-grid"><label class="full"><span>Döngü adı</span><input name="name" maxlength="80" value="${html(area.name + ' · ' + today)}" required></label>
    <label class="full"><span>Bitkiler</span><select name="plant_mode" data-cycle-mode>${available.length ? '<option value="existing">Kayıtlı bitkilerimden seç</option>' : ''}<option value="new">Yeni bitkiler oluştur</option></select></label>
    <fieldset class="full ga-cycle-picks" data-existing-plants><legend>Döngüye katılacak bitkiler</legend>${available.map(p=>`<label class="ga-checkbox"><input type="checkbox" name="tracked_plant_ids" value="${html(p.id)}" ${gaPlantArea(p) === area.id ? 'checked' : ''}><span>${html(p.label)}<small>${html(p.species || 'Tür belirtilmedi')} · ${html(gaTrackingRecords().circuits[p.circuit_id]?.name || 'Henüz yerleştirilmedi')}</small></span></label>`).join('')}</fieldset>
    <div class="dialog-grid full" data-new-plants><label><span>Bitki türü</span><input name="plant_species" list="ga-start-species" maxlength="96" placeholder="Örn. Domates"><datalist id="ga-start-species">${plantOptions().map(p=>`<option value="${html(p.name)}">`).join('')}</datalist></label><label><span>Kaç bitki?</span><input name="plant_count" type="number" min="1" max="10000" step="1" value="1"></label><label class="full"><span>Bitki etiketlerinin başlangıcı · isteğe bağlı</span><input name="plant_label_prefix" maxlength="48" placeholder="Örn. Domates → Domates-01, Domates-02"></label></div>
    <label><span>Başlangıç günü</span><input name="start_date" type="date" max="${today}" value="${today}" required></label><label><span>Şu anki aşama</span><select name="initial_stage">${optionRows(stageOrder.map(s=>[s,state.stage_labels?.[s] || s]),'veg')}</select></label>${gaDialogError()}</div>
    <details class="advanced-settings"><summary>Hedef profili ve besin programı kullan</summary><p class="ga-field-note">İsteğe bağlı. Aşama süreleri ve hedef değerlerle planlamak istersen ayrıntılı başlatma ekranını aç.</p><button type="button" class="secondary-button" data-planned-start>Profil ile başlat…</button></details>`,onSubmit:async data => gaSaveDialog(async () => {
      const create = data.get('plant_mode') === 'new';
      const selected = create ? [] : data.getAll('tracked_plant_ids');
      if (!create && !selected.length) throw new Error('Döngüye katılacak en az bir bitki seç.');
      const species = [...new Set(available.filter(p=>selected.includes(p.id)).map(p=>p.species).filter(Boolean))];
      const payload = {cultivation_id:requestId,expected_area_id:area.id,expected_environment_id:environment.id,tracking_mode:'journal',name:data.get('name'),start_date:data.get('start_date'),initial_stage:data.get('initial_stage'),register_plants:create,tracked_plant_ids:selected,plant_count:create ? Number(data.get('plant_count')) : selected.length,plant_species:create ? data.get('plant_species') : species.length === 1 ? species[0] : species.length ? 'Karışık dikim' : 'Bitki',plant_label_prefix:data.get('plant_label_prefix') || data.get('plant_species')};
      await api('/api/v1/cultivations/start',{method:'POST',body:JSON.stringify(payload)});
      gaTrackingUI.cultivationId = ''; gaTrackingUI.plantId = '';
    },'Döngü başladı. Günlüğün hazır.')});
  const update = () => {
    const create = dialogBody.querySelector('[data-cycle-mode]').value === 'new';
    const existing = dialogBody.querySelector('[data-existing-plants]'); existing.hidden = create; existing.disabled = create;
    dialogBody.querySelector('[data-new-plants]').hidden = !create;
    dialogBody.querySelectorAll('[data-new-plants] input').forEach(i => {i.disabled = !create; i.required = create && i.name !== 'plant_label_prefix';});
  };
  dialogBody.querySelector('[data-cycle-mode]').onchange = update; update();
  dialogBody.querySelector('[data-planned-start]').onclick = () => {
    const draft = new FormData(dialogForm), create = draft.get('plant_mode') === 'new';
    const picked = draft.getAll('tracked_plant_ids');
    const species = create ? draft.get('plant_species') : available.find(p=>picked.includes(p.id))?.species;
    dialog.close(); openPlannedStartDialog();
    for (const key of ['name','start_date','plant_count']) {
      const input = dialogBody.querySelector(`[name="${key}"]`); if (draft.get(key)) input.value = draft.get(key);
    }
    const register = dialogBody.querySelector('[name="register_plants"]');
    register.checked = create; register.dispatchEvent(new Event('change'));
    dialogBody.querySelectorAll('[name="tracked_plant_ids"]').forEach(i=>{i.checked=!create && picked.includes(i.value);});
    if (species) {
      const catalog = plantOptions().find(p=>p.name.toLocaleLowerCase('tr')===species.toLocaleLowerCase('tr'));
      dialogBody.querySelector('[data-plant-select]').value=catalog?.id || '';
      updateStartPlantFields();
      if (!catalog) dialogBody.querySelector('[name="plant_species"]').value=species;
    }
    const stage=dialogBody.querySelector('[data-initial-stage]');
    if ([...stage.options].some(o=>o.value===draft.get('initial_stage'))) {stage.value=draft.get('initial_stage');updateStartProfilePreview();}
  };
}

function renderMoreWorkspace() {
  const links = [['area','Alan ayarları','Ortamlar ve ışıklar'],['monitoring','İzleme','Canlı okumalar ve prob ayarları'],['photos','Fotoğraflar','Bitkilerin fotoğraf arşivi'],['connections','Bağlantılar','Yerel cihaz bağlantıları'],['dosing','Dozaj','Pompa ayarları ve kalibrasyon'],['setup/plants','Bitki türleri','Tür ve çeşit kütüphanesi'],['setup/profiles','Hedef profilleri','İsteğe bağlı yetiştirme planları'],['setup/nutrients','Besinler','Ürün kütüphanesi'],['setup/hardware','Yerel donanım','Kablolu kartlar'],['setup/iot','IoT cihazları','Ağdaki cihazlar']];
  viewContent.innerHTML = `<div class="ga-more-list">${links.map(([route,label,detail])=>`<button class="ga-more-link" data-more-route="${route}"><span><b>${label}</b><small>${detail}</small></span><span>→</span></button>`).join('')}<button class="text-button" data-more-lock>Oturumu kilitle</button></div>`;
  viewContent.querySelectorAll('[data-more-route]').forEach(b => b.onclick = () => {const [view,sub] = b.dataset.moreRoute.split('/');navigateTo(view,sub);});
  viewContent.querySelector('[data-more-lock]').onclick = () => document.querySelector('[data-lock]').click();
}
