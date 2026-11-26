/* Daily journal records belong to this growing area. */
const gaDailyUI = { category: 'care', limit: 100 };
const gaEntryTypes = [['user_note','Not'],['manual_measurement','Elle ölçüm'],['plant_observation','Bitki gözlemi'],['water_added','Su ekleme'],['water_changed','Su değişimi'],['nutrient_dose','Besin uygulaması'],['ph_dose','pH uygulaması'],['reservoir_volume','Ölçülen su hacmi'],['maintenance','Bakım'],['calibration','Kalibrasyon']];
const gaEntryUnits = {water_added:'L',water_changed:'L',nutrient_dose:'ml',ph_dose:'ml',reservoir_volume:'L'};
Object.assign(eventLabels, {manual_measurement:'Elle ölçüm',plant_observation:'Bitki gözlemi',care_task_created:'Bakım planlandı',care_task_completed:'Bakım tamamlandı',care_task_cancelled:'Bakım iptal edildi',journal_voided:'Kayıt iptal edildi',plant_harvest:'Hasat',plant_outcome:'Bitki sonucu',plant_moved:'Bitki taşındı',plant_registered:'Bitki kaydedildi',plant_cycle_started:'Bitki döngüye katıldı',plant_cycle_finished:'Bitki döngüsü tamamlandı',media_attachment:'Fotoğraf',area_updated:'Alan güncellendi',circuit_updated:'Ortam güncellendi',plant_updated:'Bitki güncellendi',plant_archived:'Bitki arşivlendi'});
const gaHealthLabels = {unassessed:'Değerlendirilmedi',healthy:'İyi görünüyor',watch:'Takip gerekiyor',problem:'Sorun gözlendi'};
const gaOutcomeLabels = {partial:'Kısmi hasat',harvested:'Son hasat',lost:'Bitki kaybı',removed:'Yetiştirmeden çıkarıldı',continue:'Bitki yaşamaya devam ediyor'};
function gaAreaDay() {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:gaGrowingArea()?.timezone || 'Europe/Istanbul'}).format(new Date());
}
function gaEventInScope(event, {cycle = '', plant = ''} = {}) {
  const data = event.data || {};
  if (plant) return data.plant_id === plant && (!cycle || [event.cultivation_id,data.source_cultivation_id,data.target_cultivation_id].includes(cycle));
  if (cycle) return [event.cultivation_id,data.source_cultivation_id,data.target_cultivation_id].includes(cycle);
  return true;
}
function gaVoidIds() { return new Set((state.events || []).filter(e => e.type === 'journal_voided').map(e => e.data.target_event_id)); }
function gaActualPlantCount(cycleId) { return Object.values(gaTrackingRecords().plants || {}).filter(p => p.status === 'active' && p.cultivation_id === cycleId).length; }
function gaJournalSelection() { return {cycle:gaTrackingUI.cultivationId,plant:gaTrackingUI.plantId}; }
function gaDailyEventRow(event) {
  const data = event.type === 'plant_harvest' ? gaHarvestData(event) : event.data || {}, voided = gaVoidIds().has(event.id);
  const scope = [gaTrackingRecords().plants?.[data.plant_id]?.label].filter(Boolean).join(' · ');
  const values = Object.entries(data.measurements || {}).map(([k,v]) => `${state.manual_metrics?.[k]?.label || k}: ${gaNumber(v.value)} ${v.unit}`).join(' · ');
  const details = [values,data.health ? gaHealthLabels[data.health] : '',data.product_name,data.amount != null ? `${gaNumber(data.amount)} ${data.unit || ''}` : '',data.removed_l != null ? `${gaNumber(data.removed_l)} L boşaltıldı` : '',data.solution_volume_l ? `${gaNumber(data.solution_volume_l)} L karışıma uygulandı` : '',data.outcome ? gaOutcomeLabels[data.outcome] : '',data.harvest_form].filter(Boolean).join(' · ');
  const time = data.time_precision === 'day' ? 'Saat belirtilmedi' : new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:data.timezone || gaGrowingArea()?.timezone || 'Europe/Istanbul'}).format(new Date(event.occurred_at || event.created_at));
  const cancel = !voided && event.source !== 'hardware' && ['manual_measurement','plant_observation','user_note','water_added','water_changed','nutrient_dose','ph_dose','reservoir_volume','maintenance','calibration'].includes(event.type);
  return `<article class="ga-diary-entry ${voided ? 'ga-voided' : ''}"><time>${html(time)}</time><div><b>${html(eventLabels[event.type] || event.type)}${voided ? ' · İptal edilmiş kayıt' : ''}${data !== event.data && event.type === 'plant_harvest' ? ' · Düzeltilmiş miktar' : ''}</b>${details ? `<p>${html(details)}</p>` : ''}${data !== event.data && event.type === 'plant_harvest' ? `<small>İlk kayıt: ${gaNumber(event.data.amount)} ${html(event.data.unit)} · ${html(event.data.harvest_form || '')}</small>` : ''}<p class="ga-entry-note">${html(event.type === 'stage_transition' ? state.stage_labels?.[event.data?.stage || event.note] || event.note : event.note || '')}</p><small>${html(scope || 'Genel kayıt')}${data.measurement_source === 'manual' ? ' · Elle girildi' : ''}</small></div>${event.type === 'plant_harvest' ? `<button class="text-button" data-harvest-correct="${html(event.id)}">Miktarı düzelt</button>` : ''}${cancel ? `<button class="text-button" data-journal-void="${html(event.id)}">Kaydı iptal et</button>` : ''}</article>`;
}
function gaWaterSummary(selection, day) {
  const voided=gaVoidIds(), matching=(state.events || []).filter(e=>gaEventInScope(e,selection)&&!voided.has(e.id));
  const row={added:0,removed:0,products:{}};let level=null, hasEntries=false;
  for(const e of matching) {
    if(day&&e.local_date!==day)continue;
    if(!['water_added','water_changed','nutrient_dose','ph_dose'].includes(e.type))continue;
    hasEntries=true;
    if(['water_added','water_changed'].includes(e.type))row.added+=e.data.amount || 0;
    if(e.type==='water_changed')row.removed+=e.data.removed_l ?? e.data.amount ?? 0;
    if(['nutrient_dose','ph_dose'].includes(e.type)){const key=(e.data.product_name || 'Ürün belirtilmemiş')+' · '+(e.data.unit || 'ml');row.products[key]=(row.products[key] || 0)+(e.data.amount || 0);}
  }
  for(const e of [...matching].sort((a,b)=>String(a.occurred_at).localeCompare(String(b.occurred_at)))){
    if(day&&e.local_date>day)continue;
    const value=e.type==='reservoir_volume'?e.data.amount:e.type==='manual_measurement'?e.data.measurements?.water_volume?.value:null;
    if(value!=null)level={value,day:e.local_date};
  }
  if(!hasEntries&&!level)return '';
  return `<details class="ga-water-summary"><summary>Su ve besin özeti · ${day || 'Tüm günler'}</summary><article><p>${gaNumber(row.added)} L eklendi · ${gaNumber(row.removed)} L boşaltıldı${level?` · Son ölçülen hacim: ${gaNumber(level.value)} L (${level.day})`:' · Su hacmi ölçülmemiş'}</p>${Object.entries(row.products).map(([p,v])=>`<p>${html(p)}: ${gaNumber(v)}</p>`).join('')}</article><p class="ga-field-note">Eklenen ve boşaltılan miktarlar işlem toplamıdır. Güncel su hacmini ayrıca ölçerek kaydet.</p></details>`;
}
function gaScopeFields(context = {}) {
  const plant = gaTrackingRecords().plants[context.plant_id], cycle = context.cultivation_id || '';
  const grow = gaCultivations().find(g => g.id === cycle);
  const env = context.environment_id || grow?.environment_id || (plant ? '' : gaGrowingSettings()?.id || '');
  return `<details class="ga-entry-context full"><summary><b data-scope-summary></b><span>Değiştir</span><small>Kaydın ekleneceği yer</small></summary><div class="dialog-grid"><label><span>Döngü</span><select name="cultivation_id" data-daily-cycle>${gaCultivationOptions(cycle)}</select></label><label><span>Bitki · isteğe bağlı</span><select name="plant_id" data-daily-plant>${gaPlantOptions(context.plant_id || '',cycle)}</select></label><input type="hidden" data-daily-environment name="environment_id" value="${html(gaGrowingSettings()?.id || env)}"><p class="ga-field-note full" data-daily-scope-note>Bitki seçilirse kayıt, o tarihteki yetiştirme döngüsüne bağlanır.</p></div></details>`;
}
function gaBindScopeFields() {
  const plant = dialogBody.querySelector('[data-daily-plant]'), cycle = dialogBody.querySelector('[data-daily-cycle]'), env = dialogBody.querySelector('[name="environment_id"]');
  const updatePlant = () => {
    env.disabled=Boolean(plant.value);dialogBody.querySelector('[data-daily-environment]').hidden=Boolean(plant.value);
    const p=gaTrackingRecords().plants[plant.value], g=gaCultivations().find(g=>g.id===cycle.value);
    dialogBody.querySelector('[data-scope-summary]').textContent = p ? `${p.label} · Bitki günlüğü` : [g?.name || 'Genel günlük'].filter(Boolean).join(' · ');
  };
  plant.onchange=updatePlant; updatePlant();
  cycle.onchange=() => {plant.innerHTML=gaPlantOptions('',cycle.value);updatePlant();};
}
function gaFormScope(data, capturedArea) {
  if (data.get('plant_id')) return {plant_id:data.get('plant_id'),cultivation_id:data.get('cultivation_id') || ''};
  const environment_id=gaGrowingSettings()?.id || '', area_id=capturedArea || gaGrowingArea()?.id;
  return {area_id,environment_id,cultivation_id:data.get('cultivation_id') || '',plant_id:''};
}
function gaJournalTimeField() {
  if (currentView === 'journal' && gaTrackingUI.day && gaTrackingUI.day !== gaAreaDay()) return `<label><span>Gerçekleştiği gün</span><input type="date" name="local_date" value="${html(gaTrackingUI.day)}" max="${gaAreaDay()}" required><small>Saat belirtilmeden kaydedilir</small></label>`;
  return gaTimeField();
}
function gaEntryTime(data) { return data.has('local_date') ? {local_date:data.get('local_date')} : {occurred_at:gaOccurredAt(data)}; }
function gaOpenEntry(type='user_note', context={}) {
  const area=gaGrowingArea()?.id || '', request_id=id();
  openDialog({kicker:'Yetiştirme günlüğü',title:'Günlüğe kayıt ekle',submitLabel:'Kaydı ekle',body:`<div class="dialog-grid">${gaScopeFields(context)}<label><span>Kayıt türü</span><select name="type" data-daily-type>${optionRows(gaEntryTypes,type)}</select></label>${gaJournalTimeField()}<div class="full dialog-grid" data-daily-fields></div><label class="full"><span data-entry-note-label>Not / gözlem</span><textarea name="note" maxlength="4000"></textarea></label>${gaDialogError()}</div>`,onSubmit:async data => gaSaveDialog(() => {
    const kind=data.get('type'),values={};
    if (gaEntryUnits[kind]) {values.amount=Number(data.get('amount'));values.unit=gaEntryUnits[kind];}
    if (kind==='water_changed') values.removed_l=Number(data.get('removed_l'));
    if (['nutrient_dose','ph_dose'].includes(kind)) {values.product_name=data.get('product_name');values.solution_volume_l=data.get('solution_volume_l');}
    if (kind==='manual_measurement') {values.measurements={};for(const [key,value] of data.entries()) if(key.startsWith('metric_') && value!=='') values.measurements[key.slice(7)]=Number(value);}
    if (kind==='plant_observation') values.health=data.get('health');
    return api('/api/v1/journal/workflows',{method:'POST',body:JSON.stringify({operation:'entry',request_id,type:kind,...gaFormScope(data,area),...gaEntryTime(data),note:data.get('note'),values})});
  },'Günlük kaydı eklendi.')});
  gaBindScopeFields();
  const update=()=>{
    const kind=dialogBody.querySelector('[data-daily-type]').value, fields=dialogBody.querySelector('[data-daily-fields]');
    let content=gaEntryUnits[kind] ? `<label><span>${kind==='water_changed' ? 'Eklenen yeni su' : 'Miktar'} · ${gaEntryUnits[kind]}</span><input name="amount" type="number" step="0.001" min="${kind==='reservoir_volume' ? '0' : '0.001'}" max="100000" required></label>` : '';
    if(kind==='water_changed') content+='<label><span>Boşaltılan su · L</span><input name="removed_l" type="number" step="0.001" min="0" max="100000" required></label>';
    if(['nutrient_dose','ph_dose'].includes(kind)) content+=`<label><span>Uygulanan ürün</span><input name="product_name" maxlength="160" list="ga-feed-products" required><datalist id="ga-feed-products">${ownedNutrients().map(p=>`<option value="${html(p.name)}">`).join('')}</datalist></label><label><span>Karışımın hacmi · L · isteğe bağlı</span><input name="solution_volume_l" type="number" step="0.001" min="0.001" max="100000"></label><p class="ga-field-note full">Gerçekte uyguladığın miktarı kaydet. Bu işlem pompayı çalıştırmaz.</p>`;
    if(kind==='manual_measurement') content=Object.entries(state.manual_metrics || {}).map(([key,m])=>`<label><span>${html(m.label)} · ${html(m.unit)}</span><input name="metric_${key}" type="number" min="${m.min}" max="${m.max}" step="any" placeholder="Ölçmediysen boş bırak"></label>`).join('')+'<p class="ga-field-note full">En az bir ölçüm gir. Elle girilen değerler sensörün bağlantı durumunu değiştirmez.</p>';
    if(kind==='plant_observation') { const scope=dialogBody.querySelector('.ga-entry-context'); if(!dialogBody.querySelector('[data-daily-plant]').value) scope.open=true; }
    if(kind==='plant_observation') content=`<label><span>Bitkinin durumu</span><select name="health">${optionRows(Object.entries(gaHealthLabels),'unassessed')}</select></label><div class="full ga-quick-tags">${['Topping','LST / Eğitim','Defoliation','Lollipopping','Flush','Kök Kontrolü','Yaprak Spreyi'].map(tag=>`<button type="button" class="secondary-button compact" data-ga-tag="${tag}">+ ${tag}</button>`).join('')}</div>`;
    fields.innerHTML=content;
    fields.querySelectorAll('[data-ga-tag]').forEach(btn=>btn.onclick=()=>{const ta=dialogBody.querySelector('[name="note"]');const prefix=`[${btn.dataset.gaTag}] `;if(!ta.value.includes(prefix))ta.value=prefix+ta.value;ta.focus();});
    const required=['user_note','plant_observation','maintenance','calibration'].includes(kind);
    dialogBody.querySelector('[name="note"]').required=required;
    dialogBody.querySelector('[data-entry-note-label]').textContent=required ? 'Not / gözlem' : 'Not · isteğe bağlı';
  };
  dialogBody.querySelector('[data-daily-type]').onchange=update;update();
}
function gaOpenTask() {
  const area=gaGrowingArea()?.id || '',request_id=id();
  openDialog({kicker:'Bakım planı',title:'Yapılacak iş ekle',submitLabel:'Planla',body:`<div class="dialog-grid">${gaScopeFields({})}<label class="full"><span>Yapılacak iş</span><input name="title" maxlength="160" placeholder="Örn. Depodaki su seviyesini kontrol et" required></label><label><span>Yapılacağı gün</span><input name="due_date" type="date" value="${gaAreaDay()}" required></label><label><span>Tekrar</span><select name="repeat_days">${optionRows([[0,'Bir kez'],[1,'Her gün'],[2,'2 günde bir'],[7,'Haftada bir'],[14,'2 haftada bir'],[30,'30 günde bir']],0)}</select></label><p class="ga-field-note full">İşi tamamladığında günlüğe işlenir. Tekrarlı işin sonraki tarihi o zaman açılır; hatırlatmalar bu ekranda gösterilir.</p>${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/journal/workflows',{method:'POST',body:JSON.stringify({operation:'task',request_id,...gaFormScope(data,area),title:data.get('title'),due_date:data.get('due_date'),repeat_days:Number(data.get('repeat_days'))})}),'Bakım planlandı.')});gaBindScopeFields();
}
function gaCloseTask(task_id, completed) {
  const task=(state.care_tasks || []).find(t=>t.task_id===task_id),request_id=id();
  openDialog({kicker:task?.title || 'Bakım',title:completed ? 'Bakımı tamamla' : 'Bakım planını iptal et',submitLabel:completed ? 'Tamamlandı olarak kaydet' : 'Planı iptal et',body:`<div class="dialog-grid">${gaTimeField()}<label class="full"><span>${completed ? 'Yapılan işlem · isteğe bağlı' : 'İptal nedeni'}</span><textarea name="note" maxlength="4000" ${completed ? '' : 'required'}></textarea></label>${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/journal/workflows',{method:'POST',body:JSON.stringify({operation:completed ? 'complete_task' : 'cancel_task',request_id,task_id,occurred_at:gaOccurredAt(data),note:data.get('note')})}),'Bakım günlüğü güncellendi.')});
}
function gaVoidEntry(target_event_id) {
  const request_id=id();
  openDialog({kicker:'Günlük düzeltmesi',title:'Hatalı kaydı iptal et',submitLabel:'Kaydı iptal et',body:`<p class="dialog-note">Kayıt özetlerden çıkarılır. Asıl kayıt ve iptal nedeni “Tüm kayıtlar” görünümünde saklanır. Doğru değeri yeni bir kayıt olarak ekleyebilirsin.</p><div class="dialog-grid"><label class="full"><span>İptal nedeni</span><textarea name="note" maxlength="4000" required></textarea></label>${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/journal/workflows',{method:'POST',body:JSON.stringify({operation:'void',request_id,target_event_id,note:data.get('note')})}),'Hatalı kayıt özetlerden çıkarıldı.')});
}
function gaOutcomeFields(prefix='', initial='partial') {
  return `<label><span>Sonuç</span><select name="${prefix}outcome" data-outcome="${prefix}">${optionRows(Object.entries(gaOutcomeLabels),initial)}</select></label><div class="dialog-grid full" data-outcome-fields="${prefix}"><label><span>Hasat miktarı</span><input name="${prefix}amount" type="number" min="0.001" max="1000000" step="0.001"></label><label><span>Birim</span><select name="${prefix}unit">${optionRows([['g','g'],['kg','kg'],['adet','adet']],'g')}</select></label><label class="full"><span>Ürün / tartım biçimi</span><input name="${prefix}harvest_form" maxlength="120" placeholder="Örn. Taze meyve, kuru yaprak"></label></div><label class="full"><span>Not / kayıp nedeni</span><textarea name="${prefix}note" maxlength="4000"></textarea></label>`;
}
function gaBindOutcomes(finish=false) {
  dialogBody.querySelectorAll('[data-outcome]').forEach(select=>{
    if(!finish) select.querySelector('[value="continue"]')?.remove();
    const update=()=>{const prefix=select.dataset.outcome,harvest=['partial','harvested'].includes(select.value),fields=dialogBody.querySelector(`[data-outcome-fields="${prefix}"]`);fields.hidden=!harvest;fields.querySelectorAll('input').forEach(i=>i.required=harvest);dialogBody.querySelector(`[name="${prefix}note"]`).required=['lost','removed'].includes(select.value);};select.onchange=update;update();
  });
}
function gaReadOutcome(data,prefix='') {return {outcome:data.get(prefix+'outcome'),amount:data.get(prefix+'amount'),unit:data.get(prefix+'unit'),harvest_form:data.get(prefix+'harvest_form'),note:data.get(prefix+'note')};}
function gaOpenHarvest(plant) {
  const request_id=id();
  openDialog({kicker:plant.label,title:'Hasat veya bitki sonucu',submitLabel:'Sonucu kaydet',body:`<p class="dialog-note">Kısmi hasatta bitki yetiştirmeye devam eder. Son hasat, kayıp veya çıkarma seçilirse bitki arşivlenir; geçmişi korunur.</p><div class="dialog-grid">${gaTimeField()}${gaOutcomeFields()}${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/journal/workflows',{method:'POST',body:JSON.stringify({operation:'harvest',request_id,plant_id:plant.id,occurred_at:gaOccurredAt(data),...gaReadOutcome(data)})}),'Bitki sonucu günlüğe eklendi.')});gaBindOutcomes();
}
function gaFinishCycle() {
  const grow=state.active_cultivation,area=gaGrowingArea()?.id || '';
  const plants=Object.values(gaTrackingRecords().plants || {}).filter(p=>p.cultivation_id===grow?.id && p.status==='active');
  openDialog({kicker:grow?.name || 'Döngü',title:'Yetiştirmeyi tamamla',submitLabel:'Döngüyü tamamla',body:`<p class="dialog-note">Her bitkinin sonucunu kaydet. Yaşamaya devam eden bitkiler sonraki döngüde tekrar seçilebilir. Günlük ve fotoğraflar korunur.</p><div class="dialog-grid">${gaTimeField()}${plants.map(p=>`<fieldset class="full ga-finish-plant"><legend>${html(p.label)}</legend><div class="dialog-grid">${gaOutcomeFields(p.id+'_','continue')}</div></fieldset>`).join('')}${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/cultivations/finish',{method:'POST',body:JSON.stringify({cultivation_id:grow.id,expected_area_id:area,occurred_at:gaOccurredAt(data),plant_outcomes:plants.map(p=>({plant_id:p.id,...gaReadOutcome(data,p.id+'_')}))})}),'Döngü tamamlandı; bitki geçmişleri korundu.')});gaBindOutcomes(true);
}
function gaPlantProgress(plant) {
  const voided=gaVoidIds(), events=(state.events || []).filter(e=>e.data?.plant_id===plant.id && !voided.has(e.id)).sort((a,b)=>String(a.occurred_at).localeCompare(String(b.occurred_at)));
  const health=events.filter(e=>e.type==='plant_observation' && e.data.health).at(-1), harvests={};
  for(const e of events.filter(e=>e.type==='plant_harvest')) {const d=gaHarvestData(e), k=(d.harvest_form || 'Hasat')+' · '+(d.unit==='kg' ? 'g' : d.unit);harvests[k]=(harvests[k] || 0)+d.amount*(d.unit==='kg' ? 1000 : 1);}
  return `${plant.outcome ? `<small>${html(gaOutcomeLabels[plant.outcome] || plant.outcome)}</small>` : ''}${health ? `<small>${html(gaHealthLabels[health.data.health])} · ${html(health.local_date)}</small>` : ''}${Object.entries(harvests).map(([key,value])=>`<small>${html(key)}: ${gaNumber(value)}</small>`).join('')}`;
}

Object.assign(eventLabels, {harvest_corrected:'Hasat miktarı düzeltildi'});
function gaHarvestData(event) {
  const correction=(state.events || []).filter(e=>e.type==='harvest_corrected' && e.data.target_event_id===event.id).at(-1);
  return correction ? {...event.data, amount:correction.data.amount,unit:correction.data.unit,harvest_form:correction.data.harvest_form} : event.data;
}
function gaCorrectHarvest(eventId) {
  const event=(state.events || []).find(e=>e.id===eventId),data=gaHarvestData(event),request_id=id();
  openDialog({kicker:'Hasat düzeltmesi',title:'Hasat miktarını düzelt',submitLabel:'Düzeltmeyi kaydet',body:`<p class="dialog-note">Bitkinin son durumu korunur. Yeni miktar hasat toplamında kullanılır; asıl kayıt ve düzeltme nedeni geçmişte saklanır.</p><div class="dialog-grid"><label><span>Doğru miktar</span><input name="amount" type="number" step="0.001" min="0.001" max="1000000" value="${data.amount}" required></label><label><span>Birim</span><select name="unit">${optionRows([['g','g'],['kg','kg'],['adet','adet']],data.unit)}</select></label><label class="full"><span>Ürün / tartım biçimi</span><input name="harvest_form" maxlength="120" value="${html(data.harvest_form || '')}" required></label><label class="full"><span>Düzeltme nedeni</span><textarea name="note" maxlength="4000" required></textarea></label>${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/journal/workflows',{method:'POST',body:JSON.stringify({operation:'correct_harvest',request_id,target_event_id:eventId,amount:Number(data.get('amount')),unit:data.get('unit'),harvest_form:data.get('harvest_form'),note:data.get('note')})}),'Hasat miktarı düzeltildi.')});
}
