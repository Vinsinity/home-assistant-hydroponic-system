/* Daily use has one area context. Configuration stays in the secondary navigation. */
const gaPlantsUI = { query: '', status: 'active' };

function gaAreaPlants() {
  return Object.values(gaTrackingRecords().plants || {}).filter(p => p.status === 'active');
}
function gaAvailableCyclePlants() {
  return Object.values(gaTrackingRecords().plants || {}).filter(p => p.status === 'active' && !p.cultivation_id);
}
function gaOpenHistory({cycle = '', plant = '', day = ''} = {}) {
  gaTrackingUI.cultivationId = cycle; gaTrackingUI.plantId = plant; gaTrackingUI.day = day;
  gaTrackingUI.initialized = true; gaDailyUI.category = 'care'; gaDailyUI.limit = 100;
  navigateTo('journal');
}
function openStartDialog() {
  const area = gaGrowingArea(), environment = gaGrowingSettings();
  if (!area || !environment) { showToast('Alan ayarları yüklenemedi; sayfayı yenile.',true); return; }
  if (state.active_cultivation) { navigateTo('cycles'); return; }
  const available = gaAvailableCyclePlants(), requestId = id(), today = gaAreaDay();
  openDialog({kicker:area.name,title:'Döngü başlat',submitLabel:'Döngüyü başlat',body:`
    <p class="dialog-note">Notlarını, ölçümlerini ve bitki gelişimini bu döngüde takip edebilirsin.</p>
    <div class="dialog-grid"><label class="full"><span>Döngü adı</span><input name="name" maxlength="80" value="${html(area.name + ' · ' + today)}" required></label>
    <label class="full"><span>Bitkiler</span><select name="plant_mode" data-cycle-mode>${available.length ? '<option value="existing">Kayıtlı bitkilerimden seç</option>' : ''}<option value="new">Yeni bitkiler oluştur</option></select></label>
    <fieldset class="full ga-cycle-picks" data-existing-plants><legend>Döngüye katılacak bitkiler</legend>${available.map(p=>`<label class="ga-checkbox"><input type="checkbox" name="tracked_plant_ids" value="${html(p.id)}" checked><span>${html(p.label)}<small>${html(p.species || 'Tür belirtilmedi')} · ${html(p.slot || 'Kova / saksı belirtilmedi')}</small></span></label>`).join('')}</fieldset>
    <div class="dialog-grid full" data-new-plants><label><span>Bitki türü</span><input name="plant_species" list="ga-start-species" maxlength="96" value="Cannabis / Marijuana" placeholder="Cannabis / Marijuana"><datalist id="ga-start-species">${plantOptions().map(p=>`<option value="${html(p.name)}">`).join('')}</datalist></label><label><span>Kaç bitki?</span><input name="plant_count" type="number" min="1" max="10000" step="1" value="1"></label><label><span>Büyüme tipi</span><select name="growth_type"><option value="photoperiod">Photoperiod</option><option value="autoflower">Autoflower</option></select></label><label><span>Bitki etiketlerinin başlangıcı · isteğe bağlı</span><input name="plant_label_prefix" maxlength="48" placeholder="Örn. Kova → Kova-01, Kova-02"></label></div>
    <label><span>Başlangıç günü</span><input name="start_date" type="date" max="${today}" value="${today}" required></label><label><span>Şu anki aşama</span><select name="initial_stage">${optionRows(stageOrder.map(s=>[s,state.stage_labels?.[s] || s]),'veg')}</select></label>${gaDialogError()}</div>
    <details class="advanced-settings"><summary>Hedef profili ve besin programı kullan</summary><p class="ga-field-note">İsteğe bağlı. Aşama süreleri ve hedef değerlerle planlamak istersen ayrıntılı başlatma ekranını aç.</p><button type="button" class="secondary-button" data-planned-start>Profil ile başlat…</button></details>`,onSubmit:async data => gaSaveDialog(async () => {
      const create = data.get('plant_mode') === 'new';
      const selected = create ? [] : data.getAll('tracked_plant_ids');
      if (!create && !selected.length) throw new Error('Döngüye katılacak en az bir bitki seç.');
      const species = [...new Set(available.filter(p=>selected.includes(p.id)).map(p=>p.species).filter(Boolean))];
      const payload = {cultivation_id:requestId,expected_area_id:area.id,expected_environment_id:environment.id,tracking_mode:'journal',name:data.get('name'),start_date:data.get('start_date'),initial_stage:data.get('initial_stage'),register_plants:create,tracked_plant_ids:selected,plant_count:create ? Number(data.get('plant_count')) : selected.length,plant_id:'cannabis',growth_type:data.get('growth_type') || 'photoperiod',plant_species:create ? data.get('plant_species') : species.length === 1 ? species[0] : species.length ? 'Karışık dikim' : 'Cannabis / Marijuana',plant_label_prefix:data.get('plant_label_prefix') || data.get('plant_species')};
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
  const links = [['area','Alan ayarları','Çadır, yöntem ve ışıklar'],['monitoring','İzleme','Canlı ölçümler ve geçmiş'],['photos','Fotoğraflar','Bitkilerin fotoğraf arşivi'],['dosing','Dozaj','Sıvı eşlemeleri ve dozaj'],['setup/plants','Bitki türleri','Tür ve çeşit kütüphanesi'],['setup/profiles','Hedef profilleri','İsteğe bağlı yetiştirme planları'],['setup/nutrients','Besinler','Ürün kütüphanesi'],['setup/hardware','Yerel donanım','Kablolu kartlar ve kalibrasyon'],['setup/iot','IoT cihazları','Ağ cihazlarını bul ve bağla']];
  viewContent.innerHTML = `<div class="ga-more-list">${links.map(([route,label,detail])=>`<button class="ga-more-link" data-more-route="${route}"><span><b>${label}</b><small>${detail}</small></span><span>→</span></button>`).join('')}<button class="text-button" data-more-lock>Oturumu kilitle</button></div>`;
  viewContent.querySelectorAll('[data-more-route]').forEach(b => b.onclick = () => {const [view,sub] = b.dataset.moreRoute.split('/');navigateTo(view,sub);});
  viewContent.querySelector('[data-more-lock]').onclick = () => document.querySelector('[data-lock]').click();
}
