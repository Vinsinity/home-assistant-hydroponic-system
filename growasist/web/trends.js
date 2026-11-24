/* One chart surface for live monitoring and channel history. No external CDN. */
const trendPeriods = [[1,'1 saat'],[6,'6 saat'],[24,'24 saat'],[168,'7 gün'],[720,'30 gün']];
const trendKey = r => JSON.stringify([r.device_id,r.channel_id]);
const trendPreferences = {hours:24,primary:'',compare:''};
try { const saved=JSON.parse(localStorage.getItem('growasist.trends') || '{}'); if(trendPeriods.some(([h])=>h===saved.hours))trendPreferences.hours=saved.hours; trendPreferences.primary=String(saved.primary || ''); } catch (_) {}
let monitoringTrend = null;
function trendLabel(row) { return `${deviceLabel(row.device_id)} · ${monitoringChannelLabel(row)}`; }
function trendTime(epoch, date=false) {
  return new Intl.DateTimeFormat('tr-TR',{timeZone:gaGrowingArea()?.timezone || 'Europe/Istanbul',...(date?{day:'2-digit',month:'2-digit'}:{}),hour:'2-digit',minute:'2-digit'}).format(new Date(epoch*1000));
}
function trendNumber(n) { return Number.isFinite(n)?new Intl.NumberFormat('tr-TR',{maximumFractionDigits:3}).format(n):'—'; }
class ReadingTrend {
  constructor(root, initial={}) {
    this.root=root; this.options={...trendPreferences,...initial}; this.serial=0; this.loadedAt=0;
    const rows=(state.telemetry || []).filter(r=>r.kind==='sensor');
    this.rows=new Map(rows.map(r=>[trendKey(r),r]));
    if(!this.rows.has(this.options.primary))this.options.primary=trendKey(rows.find(r=>r.channel_id==='tds') || rows[0] || {});
    if(!rows.length){root.innerHTML='<p class="ga-empty">Grafik için ilk sensör ölçümü bekleniyor.</p>';return;}
    root.innerHTML=`<header class="trend-heading"><div><h2>Ölçüm grafiği</h2><p>Zaman içindeki değişimi ve sensörler arasındaki farkı izle.</p></div><span class="trend-updated" data-trend-updated></span></header><div class="trend-toolbar"><label>Ölçüm<select data-trend-primary aria-label="Grafikteki ölçüm">${optionRows([...this.rows].map(([k,r])=>[k,trendLabel(r)]),this.options.primary)}</select></label><label>Karşılaştır<select data-trend-compare aria-label="Karşılaştırılacak sensör"></select></label><div class="trend-periods" role="group" aria-label="Grafik zaman aralığı">${trendPeriods.map(([h,l])=>`<button type="button" data-trend-period="${h}" aria-pressed="${h===this.options.hours}">${l}</button>`).join('')}</div></div><div class="trend-content" data-trend-content aria-live="polite"></div>`;
    this.content=root.querySelector('[data-trend-content]');
    root.querySelector('[data-trend-primary]').onchange=e=>{this.options.primary=e.target.value;this.options.compare='';this.updateCompare();this.load();};
    root.querySelector('[data-trend-compare]').onchange=e=>{this.options.compare=e.target.value;this.load();};
    root.querySelectorAll('[data-trend-period]').forEach(b=>b.onclick=()=>{this.options.hours=Number(b.dataset.trendPeriod);root.querySelectorAll('[data-trend-period]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));this.load();});
    this.resize=new ResizeObserver(()=>{if(!root.isConnected){this.resize.disconnect();return;}if(this.series&&Math.abs(root.clientWidth-(this.drawWidth || 0))>1)this.draw();});
    this.resize.observe(root);
    this.updateCompare();this.load();
  }
  updateCompare(){
    const primary=this.rows.get(this.options.primary), select=this.root.querySelector('[data-trend-compare]');
    const candidates=[...this.rows].filter(([k,r])=>k!==this.options.primary&&r.channel_id===primary.channel_id&&r.unit===primary.unit);
    if(!candidates.some(([k])=>k===this.options.compare))this.options.compare='';
    select.innerHTML=optionRows([['',candidates.length?'Karşılaştırma yok':'Başka sensör yok'],...candidates.map(([k,r])=>[k,trendLabel(r)])],this.options.compare);
    select.disabled=!candidates.length;
  }
  choose(deviceId,channelId){
    const key=JSON.stringify([deviceId,channelId]);if(!this.rows.has(key))return;
    this.options.primary=key;this.options.compare='';this.root.querySelector('[data-trend-primary]').value=key;this.updateCompare();this.load();
  }
  async load(){
    if(!this.root.isConnected||!this.content)return;
    this.abort?.abort();const controller=this.abort=new AbortController(), serial=++this.serial;
    this.content.setAttribute('aria-busy','true');
    if(!this.content.children.length)this.content.innerHTML='<p class="trend-empty">Ölçümler yükleniyor…</p>';
    this.root.querySelector('[data-trend-updated]').textContent='Güncelleniyor…';
    Object.assign(trendPreferences,this.options);
    try{localStorage.setItem('growasist.trends',JSON.stringify({hours:this.options.hours,primary:this.options.primary}));}catch(_){}
    const rows=[this.rows.get(this.options.primary),this.rows.get(this.options.compare)].filter(Boolean);
    try {
      const series=await Promise.all(rows.map(async row=>({row,...await api('/api/v1/telemetry/chart?'+new URLSearchParams({device_id:row.device_id,channel_id:row.channel_id,unit:row.unit || '',hours:this.options.hours,points:480}),{signal:controller.signal})})));
      if(serial!==this.serial||!this.root.isConnected)return;
      this.series=series;this.draw();this.loadedAt=Date.now();
      this.root.querySelector('[data-trend-updated]').textContent='Güncellendi '+trendTime(this.loadedAt/1000);
    }catch(e){if(e.name==='AbortError'||serial!==this.serial||!this.root.isConnected)return;this.content.innerHTML=`<div class="trend-empty" role="alert">Grafik yüklenemedi: ${html(e.message)} <button type="button" class="text-button" data-trend-retry>Yeniden dene</button></div>`;this.content.querySelector('[data-trend-retry]').onclick=()=>this.load();this.root.querySelector('[data-trend-updated]').textContent='Bağlantı bekleniyor';}
    finally{if(serial===this.serial)this.content.removeAttribute('aria-busy');}
  }
  draw(){
    const series=this.series, points=series.flatMap(s=>s.points), unit=series[0].unit;
    if(!points.length){this.content.innerHTML='<div class="trend-empty">Bu zaman aralığında sayısal ölçüm yok. Daha uzun bir aralık seçebilirsin.</div>';return;}
    const rawLow=Math.min(...points.map(p=>p.min)),rawHigh=Math.max(...points.map(p=>p.max));
    const padding=(rawHigh-rawLow)*.1 || Math.max(Math.abs(rawHigh)*.05,.1),low=rawLow-padding,high=rawHigh+padding;
    const start=Math.min(...series.map(s=>s.from)),end=Math.max(...series.map(s=>s.to));
    this.drawWidth=this.root.clientWidth;
    const width=Math.max(300,Math.min(1100,this.drawWidth)),plotWidth=width-80;
    const tickCount=width<600?3:6;
    const x=t=>64+(t-start)/(end-start)*plotWidth,y=v=>258-(v-low)/(high-low)*224;
    this.axis={x,y,start,end,plotWidth};
    const paths=series.map((s,i)=>{
      const segments=[];let segment=[],previous=null;
      for(const p of s.points){if(p.break_before||previous?.break_after){if(segment.length)segments.push(segment);segment=[];}segment.push(p);previous=p;}
      if(segment.length)segments.push(segment);
      return `<g class="trend-series trend-series-${i}">${s.points.map(p=>p.min!==p.max?`<line class="trend-range" x1="${x(p.timestamp)}" x2="${x(p.timestamp)}" y1="${y(p.min)}" y2="${y(p.max)}"/>`:'').join('')}${segments.map(seg=>seg.length>1?`<polyline points="${seg.map(p=>`${x(p.timestamp)},${y(p.value)}`).join(' ')}"/>`:`<circle cx="${x(seg[0].timestamp)}" cy="${y(seg[0].value)}" r="3"/>`).join('')}</g>`;
    }).join('');
    this.content.innerHTML=`<div class="trend-legend">${series.map((s,i)=>`<span class="trend-legend-${i}"><i></i>${html(trendLabel(s.row))}<b>${trendNumber(s.summary.last?.value)} <small>${html(unit)}</small></b></span>`).join('')}</div><div class="trend-stats">${series.map((s,i)=>`<div><span class="trend-stat-label">${series.length>1?html(deviceLabel(s.row.device_id)):'Seçili aralık'}</span><span>En düşük <b>${trendNumber(s.summary.min)}</b></span><span>Ortalama <b>${trendNumber(s.summary.mean)}</b></span><span>En yüksek <b>${trendNumber(s.summary.max)}</b></span><small>${trendNumber(s.summary.count)} ölçüm</small></div>`).join('')}</div><div class="trend-plot"><svg viewBox="0 0 ${width} 300" role="img" aria-label="${html(monitoringChannelLabel(series[0].row))} zaman grafiği; veri kesintileri boş bırakılır">${[0,1,2,3,4].map(i=>{const value=low+(high-low)*i/4,yy=y(value);return `<line class="trend-gridline" x1="64" x2="${width-16}" y1="${yy}" y2="${yy}"/><text x="54" y="${yy+4}" text-anchor="end">${trendNumber(value)}</text>`;}).join('')}<text x="64" y="18">${html(unit)}</text>${Array.from({length:tickCount},(_,i)=>i).map(i=>{const t=start+(end-start)*i/(tickCount-1);return `<text x="${x(t)}" y="283" text-anchor="${i===0?'start':i===tickCount-1?'end':'middle'}">${html(trendTime(t,this.options.hours>24))}</text>`;}).join('')}${paths}<line data-trend-cursor class="trend-cursor" x1="64" x2="64" y1="25" y2="258" hidden/></svg></div><div class="trend-inspect" data-trend-inspect role="status">Grafik üzerinde gezinerek veya aşağıdaki zaman çubuğuyla değerleri incele.</div><input class="trend-scrubber" type="range" min="0" max="1000" value="1000" aria-label="Grafikte zamanı incele" data-trend-scrubber><div class="trend-footnote"><span>Çizgi: ölçüm ortalaması · Soluk aralık: en düşük–en yüksek · Kesintiler birleştirilmez</span><span>${html(gaGrowingArea()?.timezone || 'Europe/Istanbul')}${series.some(s=>s.summary.invalid_count)?' · Geçersiz okumalar çizilmez':''}${series.some(s=>s.summary.excluded_unit_count)?' · Farklı birimdeki eski kayıtlar hariç':''}</span></div>`;
    const inspect=ratio=>this.inspect(start+Math.max(0,Math.min(1,ratio))*(end-start));
    const svg=this.content.querySelector('svg');
    svg.onpointermove=e=>{const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());inspect((point.x-64)/this.axis.plotWidth);};
    this.content.querySelector('[data-trend-scrubber]').oninput=e=>inspect(Number(e.target.value)/1000);
  }
  inspect(time){
    const cursor=this.content.querySelector('[data-trend-cursor]');cursor.removeAttribute('hidden');cursor.setAttribute('x1',this.axis.x(time));cursor.setAttribute('x2',this.axis.x(time));
    const values=this.series.map(s=>{
      const p=s.points.find(p=>time>=p.from&&time<=p.to);
      return `<span>${html(deviceLabel(s.row.device_id))}: <b>${p?trendNumber(p.value)+' '+html(s.unit):'Veri yok'}</b>${p?` <small>${html(trendTime(p.first_timestamp,true))}${p.count>1?' – '+html(trendTime(p.timestamp))+' · '+p.count+' ölçüm · '+trendNumber(p.min)+'–'+trendNumber(p.max):''}</small>`:''}</span>`;
    });
    this.content.querySelector('[data-trend-inspect]').innerHTML=`<time>${html(trendTime(time,true))}</time>${values.join('')}`;
  }
}
function focusMonitoringTrend(deviceId,channelId){
  if(!monitoringTrend?.root.isConnected)return false;
  monitoringTrend.choose(deviceId,channelId);
  monitoringTrend.root.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});
  return true;
}
