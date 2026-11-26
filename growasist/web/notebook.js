/* Approved area notebook, using the existing local API and immutable journal. */
const nbIcons = {
  leaf:'<path d="M5 4c13-1 17 10 8 14C6 21 4 12 5 4Z"/><path d="m8 9 10 12M12 13V8"/>',
  book:'<path d="M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15"/>',
  area:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M10 10v10"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  sensor:'<path d="M9 5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z"/><path d="M12 8v9M18 7h2M18 11h2"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2l-1.5 1v2M12 17h.01"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  left:'<path d="m15 5-7 7 7 7"/>',
  location:'<path d="M18 10c0 5-6 10-6 10S6 15 6 10a6 6 0 1 1 12 0Z"/><circle cx="12" cy="10" r="2"/>',
  cycle:'<path d="M4 9a8 8 0 0 1 14-3l2 2M20 3v5h-5M20 15a8 8 0 0 1-14 3l-2-2M4 21v-5h5"/>',
  settings:'<path d="M4 7h16M4 17h16"/><rect x="7" y="4" width="4" height="6" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="14" width="4" height="6" rx="1" fill="currentColor" stroke="none"/>',
  note:'<path d="M5 4h10l4 4v12H5Z"/><path d="M14 4v5h5M8 12h8M8 16h5"/>',
  photo:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 4 3 4-6 4 7"/>',
  drop:'<path d="M12 3c-1 3-7 8-7 12a7 7 0 0 0 14 0c0-4-6-9-7-12Z"/><path d="M8 15a4 4 0 0 0 4 4"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  power:'<path d="M12 3v9M7 5a9 9 0 1 0 10 0"/>',
  wifi:'<path d="M3 8a15 15 0 0 1 18 0M6 12a10 10 0 0 1 12 0M9 16a5 5 0 0 1 6 0M12 20h.01"/>'
};
const nbIcon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${nbIcons[name] || nbIcons.leaf}</svg>`;
Object.assign(nbIcons, {
  chip:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  network:'<circle cx="12" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><path d="M12 8v5H5v3m7-3h7v3"/>',
  flask:'<path d="M9 3h6m-5 0v7L5 19q-1 2 2 2h10q3 0 2-2l-5-9V3M8 15h8"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>'
});
const nbUI = {week:'', area:'', drafts:new Map(), draftReady:false, draftError:'', busy:false};
const nbCoreViews = ['cockpit','today','journal','tracking','cycles','area'];
const nbDate = day => new Date(`${day}T12:00:00`);
function nbDateLabel(day, opts={day:'numeric',month:'long'}) { return day ? nbDate(day).toLocaleDateString('tr-TR',opts) : ''; }
function nbShift(day,n) { const d=nbDate(day); d.setDate(d.getDate()+n); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function nbDays(start) { return Math.max(1,Math.round((nbDate(gaAreaDay())-nbDate(start))/86400000)+1); }
function nbIconsRender(root=document) { root.querySelectorAll('[data-nb-icon]').forEach(n=>n.innerHTML=nbIcon(n.dataset.nbIcon)); }
function nbRoute(route) { const [view,sub]=route.split('/'); nbCloseMenu(); navigateTo(view,sub); }
function nbRenderShell() {
  const a=gaGrowingArea(), env=gaGrowingSettings(), grow=state.active_cultivation;
  const core=nbCoreViews.includes(currentView);
  const selectedRoute=currentView==='setup'?`setup/${currentSetupView}`:currentView;
  document.querySelectorAll('[data-nb-view]').forEach(b=>b.classList.toggle('current',b.dataset.nbView===(selectedRoute==='today'?'journal':selectedRoute)));
  document.querySelector('[data-nb-areas]').innerHTML=a?`<div class="area-item nb-single-area"><span class="area-icon">${nbIcon('area')}</span><span><b>${html(a.name)}</b><small>${gaAreaPlants().length} bitki</small></span></div>`:'';
  const titles={plants:'Bitki kütüphanesi',profiles:'Profiller',nutrients:'Besinler',hardware:'Yerel donanım',iot:'IoT cihazları',overview:'Alan ayarları'};
  const workspaceTitles={cockpit:'Kokpit',today:'Günlük',journal:'Günlük',tracking:'Bitkiler',cycles:'Döngü',area:'Alan ayarları'};
  viewTitle.textContent=core?workspaceTitles[currentView]:currentView==='setup'?titles[currentSetupView]:viewMeta[currentView]?.[1] || 'GrowAsist';
  viewKicker.textContent=a?.name || 'Yetiştirme alanı';
  document.querySelector('[data-nb-area-status]').innerHTML=core&&grow?'<span class="pill"><span class="status-dot"></span>Yetiştirme sürüyor</span>':'';
  document.querySelector('[data-nb-area-subtitle]').textContent='';
  document.querySelector('[data-nb-mobile-area]').textContent=a?.name || '';
  document.querySelector('[data-area-context]').innerHTML='';
  const tabs=document.querySelector('[data-nb-tabs]'); tabs.hidden=true; tabs.innerHTML='';
  const buildSuffix=state.build?.commit?` (${state.build.commit})`:'';
  document.querySelector('[data-nb-system]').textContent=`Yerel sistem · ${state.version || 'GrowAsist'}${buildSuffix}`;
  viewContent.classList.toggle('nb-secondary-view',!core || currentView==='area');
  nbIconsRender();
}

// Drafts include a stable pending request so retries after reload keep their identity.
const nbDraftDB = new Promise((resolve,reject)=>{
  const request=indexedDB.open('growasist-notebook-drafts',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('drafts',{keyPath:'key'});
  request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
});
async function nbDraftWrite(d) {
  const db=await nbDraftDB;
  await new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').put(structuredClone(d));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
}
async function nbDraftDelete(key) {
  const db=await nbDraftDB;
  await new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
}
function nbDraftKey() {
  const scope=[gaTrackingUI.day || gaAreaDay(),gaTrackingUI.cultivationId,gaTrackingUI.plantId].join(':');
  if(nbUI.openDraftKey && nbUI.drafts.has(nbUI.openDraftKey) && nbUI.openDraftKey.split(':').slice(1).join(':')===scope)return nbUI.openDraftKey;
  nbUI.openDraftKey='';
  return [gaGrowingArea()?.id || '',scope].join(':');
}
function nbSavedDrafts() {
  const current=nbDraftKey();
  const drafts=[...nbUI.drafts.values()].filter(d=>d.key!==current&&(d.note||d.photo||d.action||d.pending||Object.values(d.metrics || {}).some(v=>v!=='')));
  return drafts.length?`<details class="nb-journal-filters"><summary>Kaydedilmemiş taslaklar · ${drafts.length}</summary>${drafts.map(d=>`<button class="text-button" data-nb-draft="${html(d.key)}">${html(nbDateLabel(d.key.split(':')[1]))} · ${html(d.note?.slice(0,60) || 'Not, ölçüm veya fotoğraf')} — Taslağı aç</button>`).join('')}</details>`:'';
}
function nbDraft() {
  const key=nbDraftKey();
  if(!nbUI.drafts.has(key))nbUI.drafts.set(key,{key,note:'',measure:false,metrics:{},action:'',values:{},photo:null,plant:gaTrackingUI.plantId || '',pending:null});
  return nbUI.drafts.get(key);
}
function nbSaveDraft(d) { nbDraftWrite(d).catch(()=>{const n=viewContent.querySelector('[data-nb-draft-status]');if(n)n.textContent='Taslak bu cihazda saklanamadı; sayfayı kapatma.';}); }
nbDraftDB.then(db=>new Promise((resolve,reject)=>{const r=db.transaction('drafts').objectStore('drafts').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);})).then(rows=>rows.forEach(d=>nbUI.drafts.set(d.key,d))).catch(()=>{nbUI.draftError='Taslak saklama kullanılamıyor. Kaydetmeden sayfayı kapatma.';}).finally(()=>{nbUI.draftReady=true;if(state&&['today','journal'].includes(currentView))nbRenderJournal();});

function nbJournalGroups() {
  const selection=gaJournalSelection(), voided=gaVoidIds(), category=gaDailyUI.category;
  const system=new Set(['area_updated','circuit_updated','plant_updated','probe_setup_changed','care_task_created','care_task_cancelled','journal_voided','harvest_corrected']);
  const grouped=new Map();
  for(const e of state.events || []) {
    if(!gaEventInScope(e,selection))continue;
    const key=e.data?.entry_group_id || e.id;
    if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(e);
  }
  return [...grouped.values()].filter(events=>{
    if(category==='all')return true;
    if(events.every(e=>voided.has(e.id)))return false;
    if(category==='measurements')return events.some(e=>['manual_measurement','reservoir_volume'].includes(e.type));
    if(category==='water')return events.some(e=>Object.hasOwn(gaEntryUnits,e.type));
    if(category==='plants')return events.some(e=>['plant_observation','plant_harvest','plant_outcome','plant_moved','media_attachment'].includes(e.type));
    return events.some(e=>!system.has(e.type));
  }).sort((a,b)=>String(b[0].local_date).localeCompare(String(a[0].local_date)) || String(b[0].occurred_at || b[0].created_at).localeCompare(String(a[0].occurred_at || a[0].created_at)));
}
function nbRenderJournal() {
  const generation=gaBeginWorkspace(), a=gaGrowingArea();

  if(nbUI.area!==a?.id){nbUI.week=gaAreaDay();nbUI.area=a?.id;}
  if(gaTrackingUI.day)nbUI.week=gaTrackingUI.day;
  const today=gaAreaDay(), anchor=nbUI.week || today, monday=nbShift(anchor,-((nbDate(anchor).getDay()+6)%7));
  const groups=nbJournalGroups(), day=gaTrackingUI.day, rows=groups.filter(es=>!day || es[0].local_date===day);
  const days=Array.from({length:7},(_,i)=>nbShift(monday,i));
  const filtered=gaTrackingUI.plantId||gaTrackingUI.cultivationId||gaDailyUI.category!=='care';
  viewContent.innerHTML=`<div class="workspace-grid "><section class="journal-main" aria-label="Yetiştirme günlüğü"><div class="journal-toolbar"><div class="month-control"><label class="nb-date-picker"><strong>${nbDateLabel(anchor,{month:'long',year:'numeric'})}</strong><input type="date" value="${day||today}" max="${today}" aria-label="Tarihe git" data-nb-date></label><button class="icon-button" data-nb-action="previous-week" aria-label="Önceki hafta">${nbIcon('left')}</button><button class="icon-button" data-nb-action="next-week" aria-label="Sonraki hafta" ${nbShift(monday,7)>today?'disabled':''}>${nbIcon('chevron')}</button></div><div class="toolbar-right"><button class="subtle-button" data-nb-action="today">Bugün</button><button class="text-button" data-nb-action="all-days">Tüm günler ${nbIcon('chevron')}</button></div></div>
    <div class="week" aria-label="Gün seç">${days.map(d=>`<button class="day ${day===d?'active':''}" data-nb-day="${d}" aria-label="${nbDateLabel(d)}" aria-pressed="${day===d}" ${d>today?'disabled':''}><span>${nbDateLabel(d,{weekday:'short'})}</span><b>${nbDate(d).getDate()}</b>${groups.some(es=>es[0].local_date===d)?'<i aria-label="Kayıt var"></i>':''}</button>`).join('')}</div>
    <details class="nb-journal-filters" ${filtered?'open':''}><summary>${nbIcon('settings')} ${filtered?'Seçili kayıtlar':'Kayıtları filtrele'}</summary><div class="nb-filter-fields"><label>Döngü<select data-nb-cycle-filter>${gaCultivationOptions(gaTrackingUI.cultivationId,true)}</select></label><label>Bitki<select data-nb-plant-filter>${gaPlantOptions(gaTrackingUI.plantId,gaTrackingUI.cultivationId,true)}</select></label><label>Kayıt türü<select data-nb-category>${optionRows([['care','Günlük kayıtları'],['measurements','Ölçümler'],['water','Su ve besin'],['plants','Bitki gelişimi'],['all','Tüm hareketler ve iptaller']],gaDailyUI.category)}</select></label><button class="text-button" data-nb-action="reset-filters">Filtreleri temizle</button></div></details>
    <div class="day-title"><h2>${day===today?'Bugün':day?nbDateLabel(day):'Tüm günler'}</h2><span>${day?`${nbDateLabel(day,{day:'numeric',month:'long',weekday:'long'})} · `:''}${rows.length} kayıt</span></div>
    ${nbSavedDrafts()}${nbComposer()}
    ${!groups.length&&!filtered?nbEmptyJournal():rows.length?nbTimeline(rows.slice(0,gaDailyUI.limit)): `<div class="no-records">${nbIcon('book')}<h3>Bu sayfada kayıt yok</h3><p>Farklı bir gün seçebilir veya tüm günleri açabilirsin.</p><button class="text-button" data-nb-action="all-days">Tüm günleri göster ${nbIcon('arrow')}</button></div>`}
    ${rows.length>gaDailyUI.limit?'<button class="secondary" data-nb-action="more-records">Daha fazla kayıt göster</button>':''}
    <details class="nb-daily-summary"><summary>${day?'Günün sensör ve su özeti':'Ölçüm geçmişi'}</summary>${gaWaterSummary(gaJournalSelection(),day)}<div data-ga-summary></div></details></section><aside class="inspector" aria-label="Alan özeti">${nbInspector()}</aside></div>`;
  nbBindComposer();
  viewContent.querySelector('[data-nb-date]').onchange=e=>{if(e.target.value&&e.target.value<=today){gaTrackingUI.day=e.target.value;nbRenderJournal();}};
  viewContent.querySelector('[data-nb-cycle-filter]').onchange=e=>{gaTrackingUI.cultivationId=e.target.value;gaTrackingUI.plantId='';nbRenderJournal();};
  viewContent.querySelector('[data-nb-plant-filter]').onchange=e=>{gaTrackingUI.plantId=e.target.value;nbRenderJournal();};
  viewContent.querySelector('[data-nb-category]').onchange=e=>{gaDailyUI.category=e.target.value;nbRenderJournal();};
  const media=groups.flatMap(es=>es.filter(e=>e.data?.media_id).map(e=>({id:e.data.media_id,plant_id:e.data.plant_id,note:e.note})));
  gaHydrateImages(viewContent,generation,media);
  const summary=viewContent.querySelector('.nb-daily-summary');
  summary.ontoggle=()=>{if(summary.open){if(day)gaLoadDailySummary(generation);else gaLoadMeasurementDays(generation);}};
}
function nbEmptyJournal() {
  const a=gaGrowingArea(), env=gaGrowingSettings(), plants=gaAreaPlants();
  return `<div class="empty-welcome"><h2>${html(a.name)} günlüğü hazır.</h2><p>Hazırlıkları da kaydedebilirsin. İlk notun için döngü başlatman gerekmiyor.</p><ol class="empty-steps"><li class="empty-step"><span class="step-number">${nbIcon('check')}</span><div><h3>Yetiştirme alanın kayıtlı</h3><p>${html(env?.growing_method || '')}</p></div></li><li class="empty-step"><span class="step-number">2</span><div><h3>${plants.length?'Bitkilerin kayıtlı':'Bitkilerini tanımla'}</h3><p>${plants.length?`${plants.length} bitki bu alanda`:'Her bitkinin kendi geçmişi olsun.'}</p></div><button class="text-button" data-nb-action="add-plant">${plants.length?'Bitki ekle':'İlk bitkini ekle'} ${nbIcon('arrow')}</button></li></ol><p class="onboarding-note">Döngüyü hazır olduğunda “Döngü” sekmesinden başlatabilirsin.</p></div>`;
}
function nbTimeline(groups) { let previous='';return `<div class="timeline">${groups.map(es=>{let header='';if(!gaTrackingUI.day&&previous!==es[0].local_date){previous=es[0].local_date;header=`<div class="history-separator">${html(nbDateLabel(previous,{day:'numeric',month:'long',weekday:'long'}))}</div>`;}return header+nbEntry(es);}).join('')}</div>`; }
function nbMetricValues(values) {return `<div class="measure-values">${Object.entries(values).map(([key,value])=>`<div><small>${html(state.manual_metrics?.[key]?.label || key)}</small><b>${html(gaNumber(value.value))} <em>${html(value.unit || '')}</em></b></div>`).join('')}</div>`;}
function nbEntry(events) {
  const main=events.find(e=>Object.hasOwn(gaEntryUnits,e.type)) || events.find(e=>e.type==='manual_measurement') || events[0];
  const photos=events.filter(e=>e.data?.media_id), measures=events.find(e=>e.data?.measurements), data=main.type==='plant_harvest'?gaHarvestData(main):main.data || {};
  const grouped=Boolean(data.entry_group_id), voided=events.every(e=>gaVoidIds().has(e.id));
  const note=grouped?data.entry_group_note:main.type==='stage_transition'?(state.stage_labels?.[main.data?.stage || main.note] || main.note):main.note;
  const title=main.type==='plant_harvest'?`${gaOutcomeLabels[data.outcome] || 'Hasat'} · ${gaNumber(data.amount)} ${data.unit}`:Object.hasOwn(gaEntryUnits,main.type)?`${eventLabels[main.type]} · ${gaNumber(data.amount)} ${data.unit || ''}`:eventLabels[main.type] || main.type;
  const when=data.time_precision==='day'?'Saat yok':new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:data.timezone || gaGrowingArea()?.timezone || 'Europe/Istanbul'}).format(new Date(main.occurred_at || main.created_at));
  const scope=[gaTrackingRecords().plants?.[data.plant_id]?.label].filter(Boolean).join(' · ');
  return `<article class="entry ${voided?'nb-voided':''}"><span class="entry-icon">${nbIcon(photos.length?'photo':measures?'sensor':Object.hasOwn(gaEntryUnits,main.type)?'drop':main.type.startsWith('plant_')?'leaf':'note')}</span><div class="entry-body"><header class="entry-header"><h3><button class="nb-entry-title" data-nb-entry="${html(main.id)}">${html(title)}${voided?' · İptal edildi':''}</button></h3><time datetime="${html(main.occurred_at)}">${html(when)}</time></header>${note?`<p>${html(note).replace(/\n/g,'<br>')}</p>`:''}${data.product_name?`<p>${html(data.product_name)}${data.solution_volume_l?` · ${gaNumber(data.solution_volume_l)} L karışıma`:''}</p>`:''}${data.removed_l!=null?`<p>${gaNumber(data.removed_l)} L su boşaltıldı.</p>`:''}${data.health?`<p>${html(gaHealthLabels[data.health] || '')}</p>`:''}${photos.map(e=>`<button class="photo-record" data-ga-media-id="${html(e.data.media_id)}" aria-label="Fotoğrafı aç"><img alt="${html(e.note || 'Yetiştirme fotoğrafı')}" hidden loading="lazy"><span class="ga-image-status">Fotoğraf yükleniyor…</span><span class="photo-count">${nbIcon('photo')}Fotoğraf</span></button>`).join('')}${measures?nbMetricValues(measures.data.measurements):''}<div class="entry-meta"><span>${html(scope || 'Genel kayıt')}</span>${measures?'<span>· Elle ölçüldü</span>':''}<button data-nb-entry="${html(main.id)}">Ayrıntı ${nbIcon('chevron')}</button></div></div></article>`;
}
function nbComposer() {
  if(!nbUI.draftReady)return '<p class="muted">Günlüğün hazırlanıyor…</p>';
  const d=nbDraft(), pending=Boolean(d.pending), a=gaGrowingArea();
  const plants=Object.values(gaTrackingRecords().plants || {}).filter(p=>p.status==='active' || p.id===d.plant);
  return `<form class="composer ${d.note||d.measure||d.action||d.photo?'expanded':''}" data-nb-composer><fieldset ${pending?'disabled':''}><div class="composer-head"><span class="composer-avatar">${nbIcon('leaf')}</span><textarea name="note" aria-label="Günlük notu" placeholder="${gaTrackingUI.day&&gaTrackingUI.day!==gaAreaDay()?'Bu gün neler oldu?':'Bugün neler değişti?'}" maxlength="4000">${html(d.note)}</textarea></div><div class="composer-details">${nbComposerDetails(d)}</div><div class="nb-composer-scope"><select name="plant" aria-label="Kaydın bitkisi"><option value="">Alan geneli</option>${plants.map(p=>`<option value="${html(p.id)}" ${d.plant===p.id?'selected':''}>${html(p.label)}</option>`).join('')}</select><span class="nb-entry-day">${gaTrackingUI.day ? '' : 'Bugüne kayıt'}</span><span data-nb-draft-status>${html(nbUI.draftError || '')}</span></div></fieldset><div class="composer-footer"><button class="attach-button" type="button" data-nb-action="attach-photo" ${pending?'disabled':''}>${nbIcon('photo')}Fotoğraf</button><button class="attach-button" type="button" data-nb-action="attach-measure" aria-pressed="${d.measure}" ${pending?'disabled':''}>${nbIcon('sensor')}Ölçüm</button><button class="attach-button" type="button" data-nb-action="attach-action" ${pending?'disabled':''}>${nbIcon('drop')}İşlem</button><button class="primary" type="submit" ${nbUI.busy?'disabled':''}>${nbUI.busy?'Kaydediliyor…':pending?'Yeniden dene':'Kaydet'} ${nbIcon('arrow')}</button></div><p class="nb-composer-error" data-nb-composer-error role="alert">${pending?'Önceki kaydın sonucu bekleniyor. Aynı kaydı güvenle yeniden deneyebilirsin.':''}</p><input type="file" data-nb-photo-input accept="image/jpeg,image/png,image/webp" hidden></form>`;
}
function nbComposerDetails(d) {
  const primary=['ph','ec','water_temperature'];
  const metric=key=>{const m=state.manual_metrics[key];return `<label>${html(m.label)} · ${html(m.unit)}<input name="metric_${key}" type="number" min="${m.min}" max="${m.max}" step="any" value="${html(d.metrics[key]??'')}" placeholder="—"></label>`;};
  return `${d.measure?`<div class="measurement-fields">${primary.map(metric).join('')}</div><details class="nb-more-measures"><summary>Diğer ölçümler</summary><div class="measurement-fields">${Object.keys(state.manual_metrics).filter(k=>!primary.includes(k)).map(metric).join('')}</div></details>`:''}${d.action?`<div class="nb-action-fields"><label>İşlem<select name="action">${optionRows(gaEntryTypes.filter(([key])=>!['user_note','manual_measurement','plant_observation'].includes(key)),d.action)}</select></label>${gaEntryUnits[d.action]?`<label>${d.action==='water_changed'?'Eklenen yeni su':'Miktar'} · ${gaEntryUnits[d.action]}<input name="amount" type="number" min="${d.action==='reservoir_volume'?'0':'0.001'}" max="100000" step="any" value="${html(d.values.amount??'')}" required></label>`:''}${d.action==='water_changed'?`<label>Boşaltılan su · L<input name="removed_l" type="number" min="0" max="100000" step="any" value="${html(d.values.removed_l??'')}" required></label>`:''}${['nutrient_dose','ph_dose'].includes(d.action)?`<label>Ürün adı<input name="product_name" maxlength="160" list="nb-products" value="${html(d.values.product_name??'')}" required><datalist id="nb-products">${ownedNutrients().map(p=>`<option value="${html(p.name)}">`).join('')}</datalist></label><label>Karışım hacmi · L · isteğe bağlı<input name="solution_volume_l" type="number" min="0.001" max="100000" step="any" value="${html(d.values.solution_volume_l??'')}"></label>`:''}<button type="button" class="text-button" data-nb-action="remove-action">İşlemi kaldır</button></div>`:''}${d.photo?`<div class="attachment"><img src="data:${html(d.photo.type)};base64,${html(d.photo.data)}" alt="Eklenecek fotoğraf"><span>${html(d.photo.name)}</span><button class="icon-button" type="button" data-nb-action="remove-photo" aria-label="Fotoğrafı kaldır">${nbIcon('close')}</button></div>`:''}`;
}
function nbBindComposer() {
  const form=viewContent.querySelector('[data-nb-composer]');if(!form)return;
  const d=nbDraft();
  form.querySelector('textarea').onfocus=()=>form.classList.add('expanded');
  form.oninput=e=>{const n=e.target.name;if(d.pending)return;if(n==='note')d.note=e.target.value;else if(n.startsWith('metric_'))d.metrics[n.slice(7)]=e.target.value;else if(n==='plant')d.plant=e.target.value;else if(n!=='action')d.values[n]=e.target.value;nbSaveDraft(d);};
  form.onchange=e=>{if(e.target.name==='action'){d.action=e.target.value;d.values={};form.querySelector('.composer-details').innerHTML=nbComposerDetails(d);nbSaveDraft(d);}};
  form.onsubmit=e=>{e.preventDefault();nbSubmitComposer(d,form);};
  form.querySelector('[data-nb-photo-input]').onchange=async e=>{
    try{const file=e.target.files[0];gaValidatePhoto(file);const encoded=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(new Error('Fotoğraf okunamadı.'));r.readAsDataURL(file);});d.photo={name:file.name,type:file.type,data:encoded};await nbDraftWrite(d);if(form.isConnected)form.querySelector('.composer-details').innerHTML=nbComposerDetails(d);}
    catch(error){if(form.isConnected)form.querySelector('[data-nb-composer-error]').textContent=error.message;}
  };
}
function nbScopeForDraft(d) {
  const a=gaGrowingArea(), day=gaTrackingUI.day || gaAreaDay();
  let cycle=gaCultivations().find(g=>g.id===gaTrackingUI.cultivationId);
  if(!cycle){const active=state.active_cultivation;if(active&&day>=active.start_date)cycle=active;}
  const scope={area_id:d.plant?'':a?.id || '',environment_id:d.plant?'':cycle?.environment_id || gaGrowingSettings()?.id || '',cultivation_id:cycle?.id || '',plant_id:d.plant || ''};
  // A plant's historical environment/membership is resolved by the server.
  if(d.plant&&!gaTrackingUI.cultivationId)scope.cultivation_id='';
  return {...scope,...(day===gaAreaDay()?{occurred_at:new Date().toISOString()}:{local_date:day})};
}
async function nbSubmitComposer(d,form) {
  if(nbUI.busy)return;
  const errorNode=form.querySelector('[data-nb-composer-error]');errorNode.textContent='';
  try{
    if(!d.pending){
      const measurements=d.measure?Object.fromEntries(Object.entries(d.metrics).filter(([,v])=>v!=='').map(([k,v])=>[k,Number(v)])):{};
      if(!d.note.trim()&&!Object.keys(measurements).length&&!d.action&&!d.photo)throw new Error('Bir not, fotoğraf, ölçüm veya işlem ekle.');
      const values={...d.values};if(gaEntryUnits[d.action]){values.unit=gaEntryUnits[d.action];values.amount=Number(values.amount);}
      d.pending={request_id:id(),...nbScopeForDraft(d),note:d.note.trim(),measurements,action:d.action?{type:d.action,values}:{},photo:d.photo?{data:d.photo.data}:null};
    }
    // Every attempt must persist first, including retries after a storage error.
    // Never send an unpersisted request that could duplicate after a reload.
    await nbDraftWrite(d);
    nbUI.busy=true;form.querySelector('fieldset').disabled=true;form.querySelector('button[type=submit]').disabled=true;
    await api('/api/v1/journal/notebook',{method:'POST',body:JSON.stringify(d.pending)});
    await nbDraftDelete(d.key);nbUI.drafts.delete(d.key);nbUI.busy=false;
    try{await loadState();showToast('Günlüğe kaydedildi.');}catch{showToast('Kayıt saklandı. Görünümü güncellemek için sayfayı yenile.',true);}
  }catch(error){
    nbUI.busy=false;
    if(error.status&&error.status>=400&&error.status<500){d.pending=null;nbSaveDraft(d);}
    if(form.isConnected){form.querySelector('fieldset').disabled=Boolean(d.pending);form.querySelector('button[type=submit]').disabled=false;form.querySelector('button[type=submit]').textContent=d.pending?'Yeniden dene':'Kaydet';errorNode.textContent=error.message+(d.pending?' · Aynı kaydı yeniden deneyebilirsin.':'');}
  }
}
function nbCycleSummary() {
  const g=state.active_cultivation;if(!g)return `<div class="context-empty">${nbIcon('cycle')}<p>Aktif döngü yok.<br>Günlüğün yine de açık.</p><button class="secondary" data-nb-action="start-cycle">Döngü oluştur ${nbIcon('arrow')}</button></div>`;
  const stage=g.active_stage || state.active_stage, steps=g.plan || [], index=steps.findIndex(s=>s.stage===stage), count=gaActualPlantCount(g.id);
  return `<span class="cycle-eyebrow">${nbDays(g.start_date)}. GÜN</span><h3 class="cycle-title">${html(g.name)}</h3><div class="cycle-meta"><span class="status-dot"></span>${html(state.stage_labels?.[stage] || stage)}</div><div class="cycle-stages" aria-label="${html(state.stage_labels?.[stage] || stage)}">${steps.map((s,i)=>`<span class="${i<index?'done':i===index?'current':''}" title="${html(state.stage_labels?.[s.stage] || s.stage)}"></span>`).join('')}</div><div class="cycle-labels"><span>${html(state.stage_labels?.[steps[0]?.stage] || '')}</span><span class="current">${html(state.stage_labels?.[stage] || stage)}</span><span>${html(state.stage_labels?.[steps.at(-1)?.stage] || '')}</span></div><div class="cycle-foot"><div class="mini-plants">${Array.from({length:Math.min(count,3)},()=>`<span>${nbIcon('leaf')}</span>`).join('')}${count>3?`<span>+${count-3}</span>`:''}</div><button class="text-button" data-nb-view="tracking">${count} bitkiyi gör ${nbIcon('chevron')}</button></div>`;
}
function nbReadings() {
  const readings=(state.telemetry || []).filter(r=>r.kind==='sensor').slice(0,6);
  return readings.length?`<div class="sensor-reading-grid">${readings.map(r=>`<div class="reading"><small>${html(r.name || r.channel_id)}</small><b class="${r.quality==='valid'?'':'nb-reading-attention'}">${html(measurementValue(r))}</b><em>${html(r.unit || '')}</em><small class="nb-reading-meta">${html(r.quality==='valid'?readingAge(r):qualityLabel(r.quality))}</small></div>`).join('')}</div><div class="sensor-foot">${html(state.monitoring?.last_error || 'Sensörlerden alınan son ölçümler')}</div>`:`<p class="weatherless">Bu alana bağlı bir ölçüm yok. Elle yaptığın ölçümleri günlüğüne ekleyebilirsin.</p><button class="text-button" data-nb-view="monitoring">Sensörleri görüntüle ${nbIcon('chevron')}</button>`;
}
function nbInspector() {
  const tasks=(state.care_tasks || []).filter(t=>t.status==='open'&&t.area_id===gaGrowingArea()?.id).sort((a,b)=>a.due_date.localeCompare(b.due_date));
  return `<section class="context-section"><div class="context-heading"><h2>Yetiştirme döngüsü</h2><button class="icon-button" data-nb-view="cycles" aria-label="Döngüyü aç">${nbIcon('arrow')}</button></div>${nbCycleSummary()}</section><section class="context-section"><div class="context-heading"><h2>Ortam ölçümleri</h2><button class="icon-button" data-nb-view="monitoring" aria-label="Sensörleri aç">${nbIcon('arrow')}</button></div><div data-nb-readings>${nbReadings()}</div></section><section class="context-section task-list"><div class="context-heading"><h2>Yaklaşan işler</h2><small>${tasks.length} açık</small></div>${tasks.length?tasks.map(t=>`<div class="task"><button class="nb-task-check" data-nb-task="${html(t.task_id)}" aria-label="${html(t.title)} tamamlandı olarak kaydet"></button><div><b>${html(t.title)}</b><small>${t.due_date===gaAreaDay()?'Bugün':html(nbDateLabel(t.due_date))}${t.due_date<gaAreaDay()?' · Gecikmiş':''}${t.repeat_days?` · ${t.repeat_days} günde bir`:''}</small></div><button class="text-button nb-task-cancel" data-nb-cancel-task="${html(t.task_id)}" aria-label="${html(t.title)} işini iptal et">İptal</button></div>`).join(''):'<p class="weatherless">Planlanmış iş yok.</p>'}<button class="text-button" data-nb-action="add-task">${nbIcon('plus')}İş planla</button></section>`;
}
function nbRenderPlants() {
  gaBeginWorkspace();const a=gaGrowingArea(), voided=gaVoidIds();
  const plants=Object.values(gaTrackingRecords().plants || {}).filter(p=>{
    return (gaPlantsUI.status==='all'||p.status===gaPlantsUI.status)&&[p.label,p.species,p.cultivar].join(' ').toLocaleLowerCase('tr').includes(gaPlantsUI.query.toLocaleLowerCase('tr'));
  });
  viewContent.innerHTML=`<section><div class="section-toolbar"><div><h2>Bitkiler</h2><p>${plants.length} kayıt · Her bitkinin ayrı geçmişi</p></div><button class="primary" data-nb-action="add-plant">${nbIcon('plus')}Bitki ekle</button></div><div class="nb-plant-filters"><input type="search" data-nb-plant-query aria-label="Bitki ara" placeholder="Bitki ara" value="${html(gaPlantsUI.query)}"><select data-nb-plant-status aria-label="Bitki durumu">${optionRows([['active','Yaşayan bitkiler'],['archived','Arşiv'],['all','Tümü']],gaPlantsUI.status)}</select></div>${plants.length?`<table class="plant-table"><thead><tr><th>Bitki</th><th>Konum</th><th>Döngü</th><th>Son gözlem</th><th></th></tr></thead><tbody>${plants.map(p=>{
    const latest=(state.events || []).filter(e=>e.data?.plant_id===p.id&&!voided.has(e.id)&&['plant_observation','media_attachment','manual_measurement'].includes(e.type)).sort((x,y)=>String(y.occurred_at).localeCompare(String(x.occurred_at)))[0];
    return `<tr><td><div class="plant-name"><span class="plant-avatar">${nbIcon('leaf')}</span><span><b>${html(p.label)}</b><small>${html(p.cultivar || p.species || 'Tür belirtilmedi')}${p.status==='archived'?' · Arşiv':''}</small></span></div></td><td>${html(p.slot || 'Belirtilmedi')}</td><td>${html(gaCultivations().find(g=>g.id===p.cultivation_id)?.name || 'Döngü dışında')}</td><td>${latest?html(nbDateLabel(latest.local_date)):'Henüz yok'}</td><td><button class="text-button" data-nb-plant="${html(p.id)}">İncele ${nbIcon('arrow')}</button></td></tr>`;
  }).join('')}</tbody></table>`:`<div class="no-records">${nbIcon('leaf')}<h3>Bu seçimde bitki yok</h3><p>Bitki ekleyebilir veya arama ve durum filtresini değiştirebilirsin.</p></div>`}</section>`;
  viewContent.querySelector('[data-nb-plant-query]').oninput=e=>{gaPlantsUI.query=e.target.value;nbRenderPlants();const input=viewContent.querySelector('[data-nb-plant-query]');input.focus();};
  viewContent.querySelector('[data-nb-plant-status]').onchange=e=>{gaPlantsUI.status=e.target.value;nbRenderPlants();};
}
function nbPlantDetail(plantId) {
  const p=gaTrackingRecords().plants?.[plantId];if(!p)return;
  const active=p.status!=='archived';
  openDialog({kicker:gaAreaName(),title:p.label,submitLabel:'Günlüğünü aç',secondaryLabel:'Kapat',body:`<div class="nb-plant-detail"><span class="plant-avatar">${nbIcon('leaf')}</span><p>${html([p.species,p.cultivar].filter(Boolean).join(' · '))}</p><dl><dt>Konum</dt><dd>${html(p.slot || 'Belirtilmedi')}</dd><dt>Döngü</dt><dd>${html(gaCultivations().find(g=>g.id===p.cultivation_id)?.name || 'Döngü dışında')}</dd><dt>Durum</dt><dd>${active?'Yaşıyor':'Arşiv'}</dd></dl><div class="nb-plant-progress">${gaPlantProgress(p)}</div><div class="nb-detail-actions">${[['observe','Gözlem ekle'],['photo','Fotoğraf ekle'],...(active?[['move','Konum / döngü'],['edit','Bilgileri düzenle'],['harvest','Hasat / sonuç'],['archive','Arşivle']]:[])].map(([key,label])=>`<button type="button" class="secondary-button" data-nb-plant-action="${key}" data-plant-id="${html(p.id)}">${label}</button>`).join('')}</div></div>`,onSubmit:async()=>{dialog.close();gaOpenHistory({plant:p.id});}});
}
function nbRenderCycle() {
  gaBeginWorkspace();const a=gaGrowingArea(), g=state.active_cultivation;
  const cycles=gaCultivations().filter(c=>!c.active).sort((x,y)=>y.start_date.localeCompare(x.start_date));
  const stage=g?.active_stage || state.active_stage;
  const allPlants=Object.values(gaTrackingRecords().plants || {}).filter(p=>p.status==='active');
  const cyclePlants=g?allPlants.filter(p=>p.cultivation_id===g.id):[];
  const unlinkedPlants=g?allPlants.filter(p=>!p.cultivation_id):[];
  const stageTarget=g?.grow_profile_snapshot?.stages?.[stage];
  const targetHtml=stageTarget?`<div class="cycle-targets">
    <div><small>Sıcaklık</small><b>${html(stageTarget.day_temperature)} / ${html(stageTarget.night_temperature)} °C</b></div>
    <div><small>Bağıl Nem</small><b>%${html(stageTarget.humidity)}</b></div>
    <div><small>Fotoperiyot</small><b>${html(stageTarget.photoperiod)} sa · %${html(stageTarget.light_intensity)}</b></div>
    <div><small>pH / EC</small><b>${html(stageTarget.ph_min)}–${html(stageTarget.ph_max)} · ${html(stageTarget.ec_min)}–${html(stageTarget.ec_max)}</b></div>
  </div>`:'';
  const plantsHtml=g?`<div class="cycle-plants-section">
    <div class="section-toolbar"><div><h2>Döngüdeki bitkiler (${cyclePlants.length})</h2><p>Her bitkinin durumu, kovası ve hızlı bakım işlemleri</p></div><button class="secondary" data-nb-action="add-plant">+ Bitki ekle</button></div>
    ${cyclePlants.length?`<div class="cycle-plant-grid">${cyclePlants.map(p=>`<article class="cycle-plant-card">
      <div class="cycle-plant-head">
        <div><b>${html(p.label)}</b><small>${html(p.cultivar || p.species || 'Cannabis')}</small></div>
        <span class="pill">${html(p.slot || 'Kova belirtilmedi')}</span>
      </div>
      <div class="cycle-plant-actions">
        <button type="button" class="text-button" data-nb-plant="${html(p.id)}">Detay</button>
        <button type="button" class="text-button" data-nb-plant-action="observe" data-plant-id="${html(p.id)}">Gözlem</button>
        <button type="button" class="text-button" data-nb-plant-action="photo" data-plant-id="${html(p.id)}">Fotoğraf</button>
        <button type="button" class="text-button" data-nb-plant-action="move" data-plant-id="${html(p.id)}">Kova</button>
      </div>
    </article>`).join('')}</div>`:'<p class="weatherless">Bu döngüye henüz bitki bağlanmadı. Sağ üstten “+ Bitki ekle” ile ekleyebilirsin.</p>'}
    ${unlinkedPlants.length?`<div class="cycle-unlinked"><b>Döngü dışı aktif bitkiler (${unlinkedPlants.length}):</b> ${unlinkedPlants.map(p=>`<button type="button" class="secondary-button compact" data-nb-link-plant="${html(p.id)}">+ ${html(p.label)} bağla</button>`).join(' ')}</div>`:''}
  </div>`:'';
  viewContent.innerHTML=`<section class="cycle-page">${g?`<div class="cycle-banner"><div><span class="cycle-eyebrow">DEVAM EDİYOR</span><h2>${html(g.name)}</h2><p>${html(g.environment_snapshot?.name || gaTrackingRecords().circuits?.[g.environment_id]?.name || '')} · ${gaActualPlantCount(g.id)} bitki · ${html(nbDateLabel(g.start_date))} başlangıç</p></div><div class="cycle-day"><b>${nbDays(g.start_date)}</b><small>gün</small></div></div><div class="section-toolbar"><div><h2>${html(state.stage_labels?.[stage] || stage || 'Aşama seçilmedi')}</h2><p>${html(g.grow_profile_snapshot?.name || 'Hedef profili atanmadı — pH/EC/Nem hedefleri pasif')}</p></div><div class="ga-actions"><button class="secondary" data-nb-assign-profile>${g.grow_profile_snapshot?'Profili değiştir':'Profil & hedef ata'}</button>${g.plan?.length?'<button class="secondary" data-nb-action="change-stage">Aşamayı değiştir</button>':''}</div></div>${targetHtml}<div class="nb-cycle-actions"><button class="primary" data-nb-cycle-history="${html(g.id)}">Döngü günlüğü ${nbIcon('arrow')}</button><button class="secondary" data-nb-action="add-plant">Bitki ekle</button><button class="text-button" data-nb-action="finish-cycle">Döngüyü tamamla</button></div>${plantsHtml}<div class="cycle-history">${(g.transitions || []).map(t=>`<article><time>${html(t.local_date || String(t.occurred_at || t.created_at || '').slice(0,10))}</time><div><h3>${html(state.stage_labels?.[t.stage] || t.stage)}</h3><p>${html(t.note || '')}</p></div></article>`).join('')}</div><details class="nb-cycle-plan"><summary>Plan ve başlangıç bilgileri</summary><ol>${(g.plan || []).map(s=>`<li>${html(state.stage_labels?.[s.stage] || s.stage)}${s.planned_days?` · ${s.planned_days} gün planlandı`:''}</li>`).join('')}</ol><p>${html(g.identity?.notes || '')}</p></details>`:`<div class="section-toolbar"><div><h2>Aktif döngü yok</h2><p>Çadırındaki bitkiler için yeni bir yetiştirme dönemi başlat.</p></div><button class="primary" data-nb-action="start-cycle">${nbIcon('plus')}Döngü oluştur</button></div><p class="weatherless">Birlikte yetiştirdiğin bitkiler için bir dönem açabilirsin. Bitki kayıtların sonraki döngülerde de kalır.</p>`}<div class="nb-archive-cycles"><h2>Tamamlanan döngüler</h2>${cycles.length?cycles.map(c=>`<article class="ga-cycle-archive"><div><b>${html(c.name)}</b><small>${html(c.start_date)} → ${html(String(c.completed_at || '').slice(0,10))}</small></div><button class="text-button" data-nb-cycle-history="${html(c.id)}">Günlüğü aç ${nbIcon('arrow')}</button></article>`).join(''):'<p class="weatherless">Tamamlanan döngüler günlükleriyle birlikte burada kalır.</p>'}</div></section>`;
  viewContent.querySelector('[data-nb-assign-profile]')?.addEventListener('click',()=>nbAssignProfileDialog());
  viewContent.querySelectorAll('[data-nb-link-plant]').forEach(btn=>btn.onclick=async()=>{
    const p=gaTrackingRecords().plants?.[btn.dataset.nbLinkPlant];if(!p||!g)return;
    btn.disabled=true;
    try{
      await api('/api/v1/tracking/plants/move',{method:'POST',body:JSON.stringify({plant_id:p.id,target_cultivation_id:g.id,circuit_id:p.circuit_id||gaGrowingSettings()?.id||'',slot:p.slot||'',occurred_at:new Date().toISOString()})});
      await loadState();showToast(`${p.label} döngüye bağlandı.`);
    }catch(err){showToast(err.message,true);btn.disabled=false;}
  });
}
function nbRenderAreaSettings() {
  gaBeginWorkspace();const a=gaGrowingArea();
  const env=gaGrowingSettings();
  viewContent.innerHTML=`<section class="settings-layout"><div class="settings-group"><h2>Alan bilgileri</h2><dl><dt>Alan adı</dt><dd>${html(a.name)}</dd><dt>Konum</dt><dd>${html(a.location || 'Belirtilmedi')}</dd><dt>Ölçüler</dt><dd>${html(gaDimensionText(a))}</dd><dt>Saat dilimi</dt><dd>${html(a.timezone)}</dd><dt>Aydınlatma</dt><dd>${(a.lights || []).map(l=>`${html([l.brand,l.model].filter(Boolean).join(' ') || 'Armatür')} · ${l.fixture_count || 1} adet${l.power_w_each?` × ${l.power_w_each} W`:''}`).join('<br>') || 'Belirtilmedi'}</dd></dl><button class="text-button" data-nb-action="edit-area">Alan ayarlarını düzenle ${nbIcon('arrow')}</button></div><div class="settings-group"><h2>Yetiştirme ayarları</h2><dl><dt>Yöntem</dt><dd>${html(env?.growing_method || 'RDWC')}</dd><dt>Medya</dt><dd>${html(growingMedia.find(([key])=>key===env?.growing_medium)?.[1] || env?.growing_medium || 'Belirtilmedi')}</dd><dt>Çalışma hacmi</dt><dd>${env?.working_volume_l ? html(env.working_volume_l)+' L' : 'Belirtilmedi'}</dd></dl></div></section>`;

}
function nbEntryDetail(eventId) {
  const selected=(state.events || []).find(e=>e.id===eventId);if(!selected)return;
  const events=selected.data?.entry_group_id?(state.events || []).filter(e=>e.data?.entry_group_id===selected.data.entry_group_id):[selected];
  const voided=gaVoidIds(), canVoid=!voided.has(selected.id)&&selected.source!=='hardware'&&(selected.data?.entry_group_id||['manual_measurement','plant_observation','user_note','water_added','water_changed','nutrient_dose','ph_dose','reservoir_volume','maintenance','calibration'].includes(selected.type));
  openDialog({kicker:nbDateLabel(selected.local_date,{day:'numeric',month:'long',year:'numeric'}),title:'Günlük kaydı',submitLabel:'Kapat',body:`<div class="nb-entry-detail">${events.map(gaDailyEventRow).join('')}</div>${canVoid?`<button type="button" class="text-button nb-cancel-record" data-nb-void="${html(selected.id)}">${events.length>1?'Bu kaydın tamamını iptal et':'Hatalı kaydı iptal et'}</button>`:''}`,onSubmit:async()=>dialog.close()});
  dialogBody.querySelectorAll('[data-harvest-correct]').forEach(b=>b.onclick=()=>{dialog.close();gaCorrectHarvest(b.dataset.harvestCorrect);});
}
function nbChangeStage() {
  const g=state.active_cultivation;if(!g)return;
  if(!g.plan?.length){nbAssignProfileDialog();return;}
  openDialog({kicker:g.name,title:'Aşamayı değiştir',submitLabel:'Değişikliği kaydet',body:`<label><span>Yeni aşama</span><select name="stage">${optionRows(g.plan.map(p=>[p.stage,state.stage_labels?.[p.stage] || p.stage]),g.active_stage || state.active_stage)}</select></label>${gaDialogError()}`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/cultivations/stage',{method:'POST',body:JSON.stringify({stage:data.get('stage'),cultivation_id:g.id,expected_area_id:gaGrowingArea()?.id || ''})}),'Aşama kaydedildi.')});
}
function nbAssignProfileDialog() {
  const g=state.active_cultivation;if(!g)return;
  const profiles=growProfileOptions();
  const currentPid=g.grow_profile_snapshot?.id || profiles[0]?.id || '';
  openDialog({kicker:g.name,title:'Yetiştirme profili & aşama ata',submitLabel:'Hedefleri kaydet',body:`<p class="dialog-note">Seçilen profilin aşama hedefleri (pH, EC, sıcaklık, nem, fotoperiyot) bu aktif döngüye uygulanır.</p><div class="dialog-grid"><label class="full"><span>Yetiştirme profili</span><select name="grow_profile_id" data-assign-profile>${profiles.map(p=>`<option value="${html(p.id)}" ${p.id===currentPid?'selected':''}>${html(p.name)}</option>`).join('')}</select></label><label class="full"><span>Aktif aşama</span><select name="stage" data-assign-stage></select></label>${gaDialogError()}</div>`,onSubmit:async data=>gaSaveDialog(()=>api('/api/v1/cultivations/profile',{method:'POST',body:JSON.stringify({cultivation_id:g.id,grow_profile_id:data.get('grow_profile_id'),stage:data.get('stage')})}),'Profil ve aşama hedefleri döngüye uygulandı.')});
  const syncStages=()=>{
    const pid=dialogBody.querySelector('[data-assign-profile]').value;
    const stages=state.grow_profiles?.records?.[pid]?.stages || {};
    const cur=g.active_stage || state.active_stage || 'veg';
    const opts=stageOrder.filter(s=>stages[s]?.enabled).map(s=>`<option value="${html(s)}" ${s===cur?'selected':''}>${html(state.stage_labels?.[s]||s)}</option>`).join('');
    dialogBody.querySelector('[data-assign-stage]').innerHTML=opts;
  };
  dialogBody.querySelector('[data-assign-profile]').onchange=syncStages;syncStages();
}
function nbCloseMenu() {document.body.classList.remove('nav-open');document.querySelector('[data-nb-action=menu]')?.setAttribute('aria-expanded','false');nbMenuAccessibility();}
function nbMenuAccessibility() {const rail=document.querySelector('.sidebar');if(rail)rail.inert=matchMedia('(max-width:700px)').matches&&!document.body.classList.contains('nav-open');}
matchMedia('(max-width:700px)').addEventListener('change',nbMenuAccessibility);nbMenuAccessibility();
document.addEventListener('keydown',e=>{if(e.key==='Escape')nbCloseMenu();});
document.querySelector('.nav-scrim').onclick=nbCloseMenu;
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  try{
    if(b.dataset.nbView){if(b.dataset.nbView==='journal'){nbRenderShell();}nbRoute(b.dataset.nbView);return;}
    if(b.dataset.nbDay){gaTrackingUI.day=b.dataset.nbDay;nbRenderJournal();return;}
    if(b.dataset.nbDraft){const parts=b.dataset.nbDraft.split(':');nbUI.openDraftKey=b.dataset.nbDraft;gaTrackingUI.day=parts[1];gaTrackingUI.cultivationId=parts[2];gaTrackingUI.plantId=parts[3];nbRenderJournal();return;}
    if(b.dataset.nbEntry){nbEntryDetail(b.dataset.nbEntry);return;}
    if(b.dataset.nbPlant){nbPlantDetail(b.dataset.nbPlant);return;}
    if(b.dataset.nbCycleHistory){gaOpenHistory({cycle:b.dataset.nbCycleHistory});return;}
    if(b.dataset.nbTask){gaCloseTask(b.dataset.nbTask,true);return;}
    if(b.dataset.nbCancelTask){gaCloseTask(b.dataset.nbCancelTask,false);return;}
    if(b.dataset.nbVoid){dialog.close();gaVoidEntry(b.dataset.nbVoid);return;}
    if(b.dataset.nbPlantAction){const p=gaTrackingRecords().plants[b.dataset.plantId];dialog.close();const actions={observe:gaOpenObservationDialog,photo:p=>openPhotoDialog({plant_id:p.id,cultivation_id:p.cultivation_id,circuit_id:p.circuit_id}),move:gaOpenMoveDialog,edit:gaOpenPlantDialog,harvest:gaOpenHarvest,archive:gaOpenArchiveDialog};actions[b.dataset.nbPlantAction](p);return;}
    const action=b.dataset.nbAction;
    if(action==='menu'){document.body.classList.toggle('nav-open');b.setAttribute('aria-expanded',document.body.classList.contains('nav-open'));nbMenuAccessibility();}
    if(action==='edit-area')gaOpenAreaDialog(gaGrowingArea());
    if(action==='add-plant')gaOpenPlantDialog();
    if(action==='start-cycle')openStartDialog();
    if(action==='add-task')gaOpenTask();
    if(action==='change-stage')nbChangeStage();
    if(action==='finish-cycle')gaFinishCycle();
    if(action==='previous-week'||action==='next-week'){const delta=action==='previous-week'?-7:7;nbUI.week=nbShift(nbUI.week || gaAreaDay(),delta);gaTrackingUI.day=nbUI.week>gaAreaDay()?gaAreaDay():nbUI.week;nbRenderJournal();}
    if(action==='today'){gaTrackingUI.day=gaAreaDay();nbUI.week=gaAreaDay();nbRenderJournal();}
    if(action==='all-days'){gaTrackingUI.day='';nbRenderJournal();}
    if(action==='reset-filters'){gaTrackingUI.cultivationId='';gaTrackingUI.plantId='';gaDailyUI.category='care';nbRenderJournal();}
    if(action==='more-records'){gaDailyUI.limit+=100;nbRenderJournal();}
    if(action==='attach-photo')viewContent.querySelector('[data-nb-photo-input]').click();
    if(['attach-measure','attach-action','remove-action','remove-photo'].includes(action)){
      const d=nbDraft();if(d.pending)return;
      if(action==='attach-measure')d.measure=!d.measure;
      if(action==='attach-action')d.action=d.action || 'water_added';
      if(action==='remove-action'){d.action='';d.values={};}
      if(action==='remove-photo')d.photo=null;
      const form=viewContent.querySelector('[data-nb-composer]');form.querySelector('.composer-details').innerHTML=nbComposerDetails(d);form.classList.add('expanded');form.querySelector('[data-nb-action=attach-measure]').setAttribute('aria-pressed',d.measure);nbSaveDraft(d);
    }
  }catch(error){b.disabled=false;showToast(error.message,true);}
});
