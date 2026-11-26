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
  openPlannedStartDialog();
}

function renderMoreWorkspace() {
  const links = [['area','Alan ayarları','Çadır, yöntem ve ışıklar'],['monitoring','İzleme','Canlı ölçümler ve geçmiş'],['photos','Fotoğraflar','Bitkilerin fotoğraf arşivi'],['dosing','Dozaj','Sıvı eşlemeleri ve dozaj'],['setup/plants','Bitki türleri','Tür ve çeşit kütüphanesi'],['setup/profiles','Hedef profilleri','İsteğe bağlı yetiştirme planları'],['setup/nutrients','Besinler','Ürün kütüphanesi'],['setup/hardware','Yerel donanım','Kablolu kartlar ve kalibrasyon'],['setup/iot','IoT cihazları','Ağ cihazlarını bul ve bağla']];
  viewContent.innerHTML = `<div class="ga-more-list">${links.map(([route,label,detail])=>`<button class="ga-more-link" data-more-route="${route}"><span><b>${label}</b><small>${detail}</small></span><span>→</span></button>`).join('')}<button class="text-button" data-more-lock>Oturumu kilitle</button></div>`;
  viewContent.querySelectorAll('[data-more-route]').forEach(b => b.onclick = () => {const [view,sub] = b.dataset.moreRoute.split('/');navigateTo(view,sub);});
  viewContent.querySelector('[data-more-lock]').onclick = () => document.querySelector('[data-lock]').click();
}
