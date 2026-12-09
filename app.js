(() => {
'use strict';
const CFG = window.APP_CONFIG, $ = id => document.getElementById(id);
const LS = { get:(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}}, set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}} };
let lang = LS.get('lang', 'ar');
const t = k => (I18N[lang][k] ?? I18N.en[k] ?? k);
let device = LS.get('device', null) || (() => { const d = (crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now()); LS.set('device', d); return d; })();
const DEMO = !CFG.BACKEND_URL;

const CITIES = [
 ['القاهرة','Cairo',30.0444,31.2357],['الجيزة','Giza',30.0131,31.2089],['القاهرة الجديدة','New Cairo',30.0074,31.4913],['السادس من أكتوبر','6th of October',29.9285,30.9188],
 ['الإسكندرية','Alexandria',31.2001,29.9187],['بورسعيد','Port Said',31.2653,32.3019],['السويس','Suez',29.9668,32.5498],['الإسماعيلية','Ismailia',30.5965,32.2715],
 ['طنطا','Tanta',30.7865,31.0004],['المنصورة','Mansoura',31.0409,31.3785],['الزقازيق','Zagazig',30.5877,31.5020],['دمياط','Damietta',31.4165,31.8133],
 ['الفيوم','Fayoum',29.3084,30.8428],['بني سويف','Beni Suef',29.0661,31.0994],['المنيا','Minya',28.1099,30.7503],['أسيوط','Asyut',27.1809,31.1837],
 ['سوهاج','Sohag',26.5591,31.6948],['قنا','Qena',26.1551,32.7160],['الأقصر','Luxor',25.6872,32.6396],['أسوان','Aswan',24.0889,32.8998],
 ['الغردقة','Hurghada',27.2579,33.8116],['شرم الشيخ','Sharm El-Sheikh',27.9158,34.3300],['مرسى مطروح','Marsa Matruh',31.3543,27.2373],['العين السخنة','Ain Sokhna',29.6000,32.3300]
];

// ---------- geometry helpers ----------
const R = 6371000, rad = d => d*Math.PI/180;
function hav(a,b){const dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]);const s=Math.sin(dLat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(s));}
function bearing(a,b){const y=Math.sin(rad(b[0]-a[0]))*Math.cos(rad(b[1])),x=Math.cos(rad(a[1]))*Math.sin(rad(b[1]))-Math.sin(rad(a[1]))*Math.cos(rad(b[1]))*Math.cos(rad(b[0]-a[0]));return (Math.atan2(y,x)*180/Math.PI+360)%360;}
// project p onto segment a-b, local planar approximation, returns {d: metres from p, f: 0..1}
function projSeg(p,a,b){const k=Math.cos(rad(p[1]))*111320,kk=110540;const ax=(a[0]-p[0])*k,ay=(a[1]-p[1])*kk,bx=(b[0]-p[0])*k,by=(b[1]-p[1])*kk;const dx=bx-ax,dy=by-ay;const L=dx*dx+dy*dy;let f=L?-(ax*dx+ay*dy)/L:0;f=Math.max(0,Math.min(1,f));const x=ax+f*dx,y=ay+f*dy;return {d:Math.hypot(x,y),f};}

// ---------- state ----------
const S = { from:null, to:null, pick:null, routes:[], sel:0, route:null, nav:null, events:[], blocked:LS.get('blocked',[]), voice:LS.get('sound',true), mode:null };
let map, mapReady=false;

// ---------- UI text / language ----------
function applyLang(){
  document.documentElement.lang=lang; document.documentElement.dir=lang==='ar'?'rtl':'ltr';
  $('langBtn').textContent=lang==='ar'?'EN':'ع';
  $('goBtn').textContent=t('go'); $('simBtn').textContent=t('sim'); $('backRouteBtn').setAttribute('aria-label',t('cancelTrip')); $('stopBtn').textContent=t('stop'); $('reportBtn').textContent='⚠'; $('reportBtn').setAttribute('aria-label',t('report')); $('rerBtn').textContent=t('rerouteBtn');
  $('simLbl').textContent=t('speedLbl');
  // v1.0 final: demo banner removed (Salem, 83048188); version lives on the splash and in the info modal
  fillSelects(); renderSummary(); renderSteps();
  if(S.nav) setBanner();
  if(mapReady) setMapLabels();
}
function endLabel(id){ if(S[id]){ const l=(S.lab&&S.lab[id])||t('pinned'); const p=l.split('،').map(x=>x.trim()).filter(Boolean); return p.slice(0,2).join('، '); } return id==='from'?t('from'):t('to'); }
function fillSelects(){
  for(const id of ['from','to']){ const el=$(id); el.innerHTML=''; const o=document.createElement('option'); o.value=''; o.textContent=endLabel(id); el.appendChild(o); }
}
function fetchT(u,o,ms){const c=new AbortController();const t=setTimeout(()=>c.abort(),ms||15000);return fetch(u,Object.assign({},o||{},{signal:c.signal})).finally(()=>clearTimeout(t));}
function toast(msg,ms=2600,act){const el=$('toast');el.onclick=null;el.style.cursor='';el.textContent=msg;if(act){const b=document.createElement('b');b.className='tact';b.textContent=act.label;el.appendChild(b);el.style.cursor='pointer';el.onclick=()=>{el.hidden=true;act.fn();};}el.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>el.hidden=true,ms);}
const fmtDist=m=>m>=1000?(m/1000).toFixed(m>=10000?0:1)+' '+t('km'):Math.round(m/10)*10+' '+t('m');
const fmtTime=s=>{const m=Math.round(s/60);return m>=60?Math.floor(m/60)+' '+t('hr')+' '+(m%60)+' '+t('min'):Math.max(1,m)+' '+t('min');};
const ordinal=n=>[null,t('first'),t('second'),t('third'),t('fourth'),t('fifth')][n]||(t('nth')+' '+n);

// ---------- map ----------
function initMap(){
  try{maplibregl.setRTLTextPlugin('mapbox-gl-rtl-text.js',false);}catch(e){}
  map=new maplibregl.Map({container:'map',style:CFG.STYLE_URL,center:[20,25],zoom:2,minZoom:1.5,attributionControl:false,pixelRatio:Math.min(window.devicePixelRatio||1,1.5),fadeDuration:100,refreshExpiredTiles:false});
  map.addControl(new maplibregl.AttributionControl({compact:true,customAttribution:''}),'bottom-right');
  window.__map=map;
  setTimeout(()=>{ if(!mapReady) toast(t('mapSlow'),8000); },15000);
  map.on('error',e=>{ if(!mapReady) console.log('map error',e&&e.error&&e.error.message); });
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-right');
  map.on('load',()=>{
    mapReady=true; setMapLabels(); try{ if(window.Look) Look.init(map); }catch{}
    map.addSource('route-alt',{type:'geojson',data:empty()}); map.addSource('route',{type:'geojson',data:empty()});
    map.addLayer({id:'route-alt',type:'line',source:'route-alt',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#7d8f8c','line-width':['interpolate',['linear'],['zoom'],8,3,12,5,15,8,17,12,19,18],'line-opacity':.7}});
    // v1.1.61: thicker route line (zoom-scaled), white casing inside a thin dark outline, white direction arrows along the line
    // v1.1.64: Salem's pick - Google/Waze-style slim solid blue line, thin white casing, rounded ends (night: brighter blue, set in look.js)
    map.addLayer({id:'route-casing',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],8,5,12,7.5,15,11,17,15,19,21]}});
    map.addLayer({id:'route',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['coalesce',['get','color'],'#1a73e8'],'line-width':['interpolate',['linear'],['zoom'],8,3.5,12,5.5,15,8.5,17,12.5,19,17.5]}});
    try{ if(window.Look) Look.set(Look.mode()); }catch{}
    try{ const cv=document.createElement('canvas'); cv.width=cv.height=48; const cx=cv.getContext('2d'); cx.fillStyle='#fff'; cx.strokeStyle='rgba(7,70,59,.55)'; cx.lineWidth=3; cx.lineJoin='round'; cx.beginPath(); cx.moveTo(10,10); cx.lineTo(38,24); cx.lineTo(10,38); cx.lineTo(18,24); cx.closePath(); cx.stroke(); cx.fill();
      map.addImage('route-arrow',cx.getImageData(0,0,48,48));
      map.addLayer({id:'route-arrows',type:'symbol',source:'route',minzoom:11.5,layout:{'symbol-placement':'line','symbol-spacing':['interpolate',['linear'],['zoom'],11,90,17,150],'icon-image':'route-arrow','icon-size':['interpolate',['linear'],['zoom'],11,0.3,15,0.45,18,0.6],'icon-allow-overlap':true,'icon-ignore-placement':true,'icon-pitch-alignment':'map'}}); }catch(e){ console.warn('route arrows',e); }
    try{ const LP=window.LOCAL_PLACES||[]; map.addSource('lplaces',{type:'geojson',data:{type:'FeatureCollection',features:LP.map(p=>({type:'Feature',properties:{ar:p.ar,en:p.en},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}))}});
      map.addLayer({id:'lplaces-lbl',type:'symbol',source:'lplaces',minzoom:10,layout:{'text-field':lang==='ar'?['get','ar']:['get','en'],'text-font':['Noto Sans Regular'],'text-size':13,'text-anchor':'center','text-allow-overlap':false},paint:{'text-color':'#333','text-halo-color':'#fff','text-halo-width':1.6}});
      const hide=LP.flatMap(p=>p.hide||[]); if(hide.length) for(const l of map.getStyle().layers){ if(l.type==='symbol'&&l['source-layer']==='place'){ try{ map.setFilter(l.id,['all',l.filter||['has','name'],['!',['in',['get','name'],['literal',hide]]]]); }catch{} } } }catch(e){ console.warn('lplaces',e); }
    map.addSource('ev',{type:'geojson',data:empty()});
    map.addLayer({id:'ev-area',type:'circle',source:'ev',paint:{'circle-radius':['interpolate',['exponential',2],['zoom'],8,2,16,['*',['get','radius'],0.0165*4]],'circle-color':['case',['==',['get','source'],'official'],'#1d5fa8','#e08a14'],'circle-opacity':.14,'circle-stroke-color':['case',['==',['get','source'],'official'],'#1d5fa8','#e08a14'],'circle-stroke-width':1.5,'circle-stroke-opacity':.7}});
    map.addLayer({id:'ev-dot',type:'circle',source:'ev',paint:{'circle-radius':9,'circle-color':['case',['==',['get','source'],'official'],'#1d5fa8',['==',['get','kind'],'closure'],'#c8372d','#e08a14'],'circle-stroke-color':'#fff','circle-stroke-width':3}});
    map.addSource('me',{type:'geojson',data:empty()});
    map.addLayer({id:'me-halo',type:'circle',source:'me',paint:{'circle-radius':18,'circle-color':'#2f80ed','circle-opacity':.2}});
    map.addLayer({id:'me',type:'circle',source:'me',paint:{'circle-radius':8,'circle-color':'#2f80ed','circle-stroke-color':'#fff','circle-stroke-width':3}});
    map.addSource('pts',{type:'geojson',data:empty()});
    map.addLayer({id:'pts',type:'circle',source:'pts',paint:{'circle-radius':9,'circle-color':['get','c'],'circle-stroke-color':'#fff','circle-stroke-width':3}});
    map.on('click','ev-dot',e=>{const f=e.features[0];showCard(S.events.find(x=>x.id===f.properties.id));e.originalEvent.cancelBubble=true;S._evClick=true;});
    map.on('mouseenter','ev-dot',()=>map.getCanvas().style.cursor='pointer'); map.on('mouseleave','ev-dot',()=>map.getCanvas().style.cursor='');
    map.on('click',e=>{ if(S._evClick){S._evClick=false;return;} $('card').hidden=true; if(S.pick) onPick(e.lngLat); });
    map.on('moveend',()=>{clearTimeout(S._mv);S._mv=setTimeout(loadEvents,800);});
    loadCongestion(); loadLiveTraffic(); loadTolls();
    locate(true).then(p=>{if(p)map.jumpTo({center:p,zoom:11});else map.fitBounds([[24.9,22.0],[36.6,31.7]],{padding:20,duration:0});}).finally(()=>restoreTrip());
    drawEvents(); drawPoints(); poiInit(); poiDraw(); poiOvDraw(); initMe(); camInit(); pinInit();
  });
}
const empty=()=>({type:'FeatureCollection',features:[]});
function setMapLabels(){
  const st=map.getStyle(); if(!st) return;
  for(const l of st.layers){ if(l.type!=='symbol'||!l.layout||!l.layout['text-field']) continue;
    map.setLayoutProperty(l.id,'text-field',['coalesce',['get','name:'+lang],['get','name:latin'],['get','name']]); }
}
function drawPoints(){
  if(!mapReady) return; const f=[];
  if(S.from) f.push({type:'Feature',properties:{c:'#0b6b5a'},geometry:{type:'Point',coordinates:S.from}});
  if(S.via&&S.viaTo===JSON.stringify(S.to)) f.push({type:'Feature',properties:{c:'#e08a14'},geometry:{type:'Point',coordinates:S.via}});
  if(S.to) f.push({type:'Feature',properties:{c:'#c8372d'},geometry:{type:'Point',coordinates:S.to}});
  map.getSource('pts').setData({type:'FeatureCollection',features:f});
}
function drawEvents(){
  if(!mapReady) return;
  const feats=S.events.map(e=>({type:'Feature',properties:{id:e.id,source:e.source,kind:e.kind,radius:e.radius||120},geometry:{type:'Point',coordinates:[e.lon,e.lat]}}));
  map.getSource('ev').setData({type:'FeatureCollection',features:feats});
}

// ---------- events data (backend or local demo) ----------
const REAL_NOTICES=[
 {id:'gtm-shawqi-2026-12',source:'official',kind:'closure',title_ar:'غلق كلي بمحور أحمد شوقي باتجاه محور السادات، والتحويل للطريق الخدمي',title_en:'Full closure on Ahmed Shawqi Axis toward El Sadat Axis, diverted to the service road',lat:30.0573,lon:31.4606,radius:400,starts:Date.UTC(2026,10,30,22,5),ends:Date.UTC(2026,11,7,22,5),source_url:'https://alnaharegypt.com/1206819',source_date:'2026-12-01'}];
async function api(path,opt){const r=await fetchT(CFG.BACKEND_URL+path,Object.assign({headers:{'content-type':'application/json'}},opt),12000);if(!r.ok){const e=new Error('http'+r.status);e.status=r.status;throw e;}return r.json();}
function bboxParam(){ const b=new maplibregl.LngLatBounds(); if(mapReady){const v=map.getBounds();b.extend(v.getSouthWest());b.extend(v.getNorthEast());} if(S.route) S.route.geometry.coordinates.forEach(c=>b.extend(c)); const p=0.3; return [b.getWest()-p,b.getSouth()-p,b.getEast()+p,b.getNorth()+p].map(x=>x.toFixed(4)).join(','); }
const inEgypt=p=>p[1]>=21.5&&p[1]<=31.9&&p[0]>=24.5&&p[0]<=36.9;
async function loadEvents(){
  let ev=[];
  if(DEMO){
    ev=REAL_NOTICES.concat(LS.get('demoReports',[]).filter(r=>r.expires>Date.now())); // v1.0: sample notices removed (Salem 83153629)
    if(CFG.NOTICES_URL){
      let remote=null;
      try{ const j=await (await fetchT(CFG.NOTICES_URL+(CFG.NOTICES_URL.includes('?')?'&':'?')+'_='+Date.now(),null,8000)).json(); remote=(j.notices||[]).filter(n=>n&&n.id&&n.source==='official'); LS.set('cacheNotices',remote); }
      catch{ remote=LS.get('cacheNotices',[]); }
      const byId=new Map(ev.map(e=>[e.id,e]));
      remote.forEach(n=>{ const o=byId.get(n.id); byId.set(n.id,Object.assign({},o||{},n,{source:'official'})); });
      ev=[...byId.values()];
    }
    ev=ev.filter(e=>!e.ends||e.ends>Date.now());
  }
  else { try{const j=await api('/api/events?bbox='+bboxParam()); ev=j.notices.concat(j.reports); S.disabled=j.disabled_kinds||[];}catch{ ev=LS.get('cacheEv',[]);} LS.set('cacheEv',ev); }
  S.events=ev.filter(e=>!(e.by&&S.blocked.includes(e.by)));
  drawEvents(); if(S.route) analyseRoutes();
}

// ---------- routing ----------
async function fetchRoutes(from,to){
  const via=(S.via&&S.viaTo===JSON.stringify(to))?S.via:null;
  const viaStr=via?`${via[0]},${via[1]};`:'';
  const u=`${CFG.ROUTER_URL}/route/v1/driving/${from[0]},${from[1]};${viaStr}${to[0]},${to[1]}?steps=true&overview=full&geometries=geojson&alternatives=3`;
  let routes=[];
  try{ const r=await fetchT(u,null,20000); const j=await r.json(); if(j.code!=='Ok') throw new Error(j.code); routes=j.routes||[]; }catch(e){ routes=[]; }
  // fallback engine: top up to 3 alternatives from the Valhalla public demo when OSRM returns fewer
  if(routes.length<3){ try{ routes=routes.concat(await fetchValhalla(from,to,via)); }catch{} }
  if(!routes.length) throw new Error('NoRoute');
  const out=[]; for(const r of routes){ if(out.some(o=>Math.abs(o.distance-r.distance)<0.03*Math.max(r.distance,1)&&Math.abs(o.duration-r.duration)<0.05*Math.max(r.duration,1))) continue; out.push(r); if(out.length>=3) break; }
  return out;
}
// ---------- fallback engine: Valhalla public demo (no key, review use only) ----------
function decodeShape(str){ let i=0,lat=0,lon=0; const coords=[];
  while(i<str.length){ let b,shift=0,res=0; do{ b=str.charCodeAt(i++)-63; res|=(b&0x1f)<<shift; shift+=5; }while(b>=0x20); lat+=(res&1)?~(res>>1):(res>>1);
    shift=0; res=0; do{ b=str.charCodeAt(i++)-63; res|=(b&0x1f)<<shift; shift+=5; }while(b>=0x20); lon+=(res&1)?~(res>>1):(res>>1);
    coords.push([lon/1e6,lat/1e6]); }
  return coords;
}
const VH_MAN={1:['depart',''],2:['depart','right'],3:['depart','left'],4:['arrive',''],5:['arrive','right'],6:['arrive','left'],7:['new name','straight'],8:['continue','straight'],9:['turn','slight right'],10:['turn','right'],11:['turn','sharp right'],12:['turn','uturn'],13:['turn','uturn'],14:['turn','sharp left'],15:['turn','left'],16:['turn','slight left'],17:['on ramp','straight'],18:['on ramp','right'],19:['on ramp','left'],20:['off ramp','right'],21:['off ramp','left'],22:['fork','straight'],23:['fork','right'],24:['fork','left'],25:['merge','straight'],26:['roundabout',''],27:['exit roundabout',''],33:['merge','right'],34:['merge','left'],35:['fork','right'],36:['fork','left']};
function vhRoute(tp){
  const legs=tp.legs||[], coords=[], steps=[];
  legs.forEach(l=>{ const c=decodeShape(l.shape||''); if(coords.length&&c.length) c.shift(); const base=coords.length; coords.push(...c);
    (l.maneuvers||[]).forEach(m=>{ const mm=VH_MAN[m.type]; if(!mm) return; const li=Math.min(m.begin_shape_index||0,Math.max(c.length-1,0));
      steps.push({distance:(m.length||0)*1000,duration:m.time||0,name:(m.street_names&&m.street_names[0])||'',maneuver:{type:mm[0],modifier:mm[1]||undefined,location:c[li]||coords[base]||[0,0]},intersections:[]}); }); });
  const s=tp.summary||{}; return {distance:(s.length||0)*1000,duration:s.time||0,geometry:{type:'LineString',coordinates:coords},legs:[{steps}],_engine:'valhalla'};
}
// ---------- TomTom traffic-aware routing via our Cloudflare proxy (key stays server-side) ----------
// These routes carry REAL live ETAs (traffic=true). They skip the expected/live corridor
// adjustments - their duration is already the traffic-aware one. Honest label shown in summary.
const TT_MOD=a=>{ if(a==null||isNaN(a)) return undefined; const A=Math.abs(a); const mag=A<30?'slight ':A<140?'':'sharp '; return a>0?mag+'right':mag+'left'; };
function ttRoute(rt){
  const coords=[]; (rt.legs||[]).forEach(l=>(l.points||[]).forEach(p=>coords.push([p.longitude,p.latitude])));
  const ins=(rt.guidance&&rt.guidance.instructions)||[]; const sum=rt.summary||{};
  const steps=[];
  for(let i=0;i<ins.length;i++){ const g=ins[i], next=ins[i+1];
    let type='turn', m2=TT_MOD(g.turnAngleInDecimalDegrees);
    if(g.instructionType==='LOCATION_DEPARTURE'){ type='depart'; m2=undefined; }
    else if(g.instructionType==='LOCATION_ARRIVAL'||g.instructionType==='LOCATION_WAYPOINT'){ type=(i===ins.length-1)?'arrive':'new name'; m2=undefined; }
    else if(g.instructionType==='DIRECTION_INFO'){ type='new name'; m2='straight'; }
    else if(g.instructionType==='ROAD_CHANGE'){ type='new name'; }
    else if(g.instructionType==='TURN'&&g.junctionType==='BIFURCATION') type='fork';
    else if(g.instructionType==='TURN'&&/TAKE_EXIT/.test(g.maneuver||'')) type='off ramp'; // v1.1.51: was a plain 'turn right' (voice: "خش يمين") on a straight road
    else if(g.instructionType==='TURN'&&/BEAR_/.test(g.maneuver||'')&&m2&&!/slight/.test(m2)) m2='slight '+(/right/.test(m2)?'right':'left');
    else if(g.instructionType==='TURN'&&g.junctionType==='ROUNDABOUT') type='roundabout';
    const man={type,modifier:m2,location:[g.point.longitude,g.point.latitude]};
    if((g.instructionType==='TURN'||g.instructionType==='ROAD_CHANGE')&&(/TAKE_EXIT|ENTER_MOTORWAY|EXIT_MOTORWAY|KEEP_|MOTORWAY/.test(g.maneuver||'')||g.junctionType==='BIFURCATION')) man.ramp=true; // ramp flag: used only by the camera zoom
    if(g.roundaboutExitNumber!=null) man.exit=g.roundaboutExitNumber;
    if(type==='arrive'){ const mm=/ARRIVE_(LEFT|RIGHT)/.exec(g.maneuver||''); if(mm) man.destSide=mm[1].toLowerCase(); }
    steps.push({distance:Math.max(0,(next?next.routeOffsetInMeters:sum.lengthInMeters||0)-(g.routeOffsetInMeters||0)),
      duration:Math.max(0,(next?next.travelTimeInSeconds:sum.travelTimeInSeconds||0)-(g.travelTimeInSeconds||0)),
      name:g.street||'',mode:'driving',maneuver:man,intersections:[]});
  }
  return {distance:sum.lengthInMeters||0,duration:sum.travelTimeInSeconds||0,
    _ttFree:(sum.noTrafficTravelTimeInSeconds||0),_ttDelay:(sum.trafficDelayInSeconds||0),
    geometry:{type:'LineString',coordinates:coords},legs:[{steps}],_engine:'tomtom',_ttLive:true};
}
async function fetchTomTomRoutes(from,to){
  if(!CFG.TRAFFIC_PROXY_URL) return [];
  try{ const u=`${CFG.TRAFFIC_PROXY_URL}/route?from=${from[0]},${from[1]}&to=${to[0]},${to[1]}&alts=3`;
    const r=await fetchT(u,{headers:{'X-ER-Client':'egypt-roads'}},10000); const j=await r.json();
    if(!j||!j.routes) return [];
    return j.routes.map(ttRoute).filter(r=>r.geometry.coordinates.length>1&&r.distance>0).slice(0,3);
  }catch(e){ return []; }
}
async function fetchValhalla(from,to,via){
  const locs=[{lat:from[1],lon:from[0]}]; if(via) locs.push({lat:via[1],lon:via[0]}); locs.push({lat:to[1],lon:to[0]});
  const q=encodeURIComponent(JSON.stringify({locations:locs,costing:'auto',alternates:2,units:'kilometers'}));
  const r=await fetchT(`${CFG.ROUTER2_URL}/route?json=${q}`,null,20000); const j=await r.json();
  const trips=[]; if(j.trip) trips.push(j.trip); (j.alternates||[]).forEach(a=>{ if(a.trip) trips.push(a.trip); });
  return trips.map(vhRoute).filter(r=>r.geometry.coordinates.length>1);
}
function prepRoute(r){
  const g=r.geometry.coordinates, cum=[0]; for(let i=1;i<g.length;i++) cum.push(cum[i-1]+hav(g[i-1],g[i]));
  r._cum=cum; r._len=cum[cum.length-1]; r._scale=r.distance/(r._len||1);
  const steps=[]; r.legs.forEach(l=>l.steps.forEach(s=>steps.push(s)));
  let acc=0; steps.forEach(s=>{s._at=acc; acc+=s.distance;}); r._steps=steps;
  r._agri=steps.some(st=>AGRI_RE.test(st.name||'')); fixStepDirs(r,g,cum,steps); return r;
}
// v1.1.48: the provider's left/right label is checked against the drawn route itself. Measured: TomTom returned a fork step labelled KEEP_LEFT (angle -45) where the route geometry goes right (+24 deg), so the voice said left while the green line went right.
// Rule: if the label's side contradicts the measured geometry turn by 12 deg or more, the geometry wins (side and size), for every engine.
function fixStepDirs(r,g,cum,steps){
  const NOFIX=/^(depart|arrive|roundabout|rotary|roundabout turn|exit roundabout|exit rotary|rotunda|notification)$/;
  const ptAt=d=>{ d=Math.max(0,Math.min(r._len,d)); let i=0; while(i<g.length-2&&cum[i+1]<d) i++; const f=cum[i+1]>cum[i]?(d-cum[i])/(cum[i+1]-cum[i]):0; return [g[i][0]+(g[i+1][0]-g[i][0])*f,g[i][1]+(g[i+1][1]-g[i][1])*f]; };
  let from=0, fixed=0;
  steps.forEach(s=>{ const m=s.maneuver; if(!m||!m.location||NOFIX.test(m.type)) return;
    const mod=m.modifier||''; const lab=/left/.test(mod)?-1:/right/.test(mod)?1:0; if(!lab) return;
    let bi=from,bd=1e12; for(let i=from;i<g.length;i++){ const dd=hav(g[i],m.location); if(dd<bd){bd=dd;bi=i;} else if(dd>bd+400&&bd<200) break; }
    if(bd>150) return; from=bi; const along=cum[bi]; if(along<30||along>r._len-30) return;
    const b0=bearing(ptAt(along-40),ptAt(along)), b1=bearing(ptAt(along),ptAt(along+60));
    const d=((b1-b0+540)%360)-180; s._geoTurn=Math.round(d);
    if(/^(turn|end of road|new name|continue)$/.test(m.type)&&!/slight/.test(mod)&&Math.abs(d)<15){ s._dirFix={was:mod,now:'straight',deg:Math.round(d)}; m.modifier='straight'; fixed++; return; } // label says a real turn but the drawn route is straight (<15 deg over 100 m): no turn prompt
    if(Math.abs(d)>=12&&Math.sign(d)!==lab){ const A=Math.abs(d); const side=d>0?'right':'left'; const nm=A<30?'slight '+side:A<140?side:'sharp '+side; s._dirFix={was:mod,now:nm,deg:Math.round(d)}; m.modifier=nm; fixed++; } });
  r._dirFixed=fixed;
}
// ---------- tolls: measured from OpenStreetMap toll=yes road geometry (tolls.json), NOT guessed from names ----------
let TOLLS=null, TOLLGRID=null;
async function loadTolls(){ try{ const j=await (await fetchT('tolls.json',null,8000)).json(); TOLLS=j; TOLLGRID=new Map();
  j.ways.forEach((w,wi)=>{ const g=w[1]; for(let i=0;i<g.length-1;i++){ const x0=Math.min(g[i][0],g[i+1][0]),x1=Math.max(g[i][0],g[i+1][0]),y0=Math.min(g[i][1],g[i+1][1]),y1=Math.max(g[i][1],g[i+1][1]);
    for(let cx=Math.floor(x0/0.01);cx<=Math.floor(x1/0.01);cx++) for(let cy=Math.floor(y0/0.01);cy<=Math.floor(y1/0.01);cy++){ const k=cx+','+cy; let a=TOLLGRID.get(k); if(!a){a=[];TOLLGRID.set(k,a);} a.push([wi,i]); } } });
  if(S.routes&&S.routes.length) renderSummary(); }catch{ TOLLS=null; } }
function tollInfo(r){ if(!TOLLS||!r||!r.geometry) return null; if(r._tollInfo) return r._tollInfo;
  const g=r.geometry.coordinates, cum=r._cum; let onM=0; const names=new Map();
  for(let d=0; d<=r._len; d+=40){ let i=0;
    while(i<g.length-2&&cum[i+1]<d) i++; const f=cum[i+1]>cum[i]?(d-cum[i])/(cum[i+1]-cum[i]):0; const pt=[g[i][0]+(g[i+1][0]-g[i][0])*f,g[i][1]+(g[i+1][1]-g[i][1])*f];
    const cx=Math.floor(pt[0]/0.01), cy=Math.floor(pt[1]/0.01); let hit=null;
    for(let dx=-1;dx<=1&&hit==null;dx++) for(let dy=-1;dy<=1&&hit==null;dy++){ const a=TOLLGRID.get((cx+dx)+','+(cy+dy)); if(!a) continue; for(const [wi,si] of a){ const w=TOLLS.ways[wi][1]; if(projSeg(pt,w[si],w[si+1]).d<=25){ hit=wi; break; } } }
    if(hit!=null){ onM+=40; const nm=TOLLS.ways[hit][0]; if(nm) names.set(nm,(names.get(nm)||0)+40); } }
  const GOODTOLL=/الدائري|صحراوي|صحراوى|محور|بنها الحر|السويس|السخنه|السخنة|العلمين|الاسكندرية|الإسكندرية|الاسماعيل|بورسعيد|شرم الشيخ|الفيوم|Ring Road|Desert Road|Expressway|Autostrad/i, BADTOLL=/طيار|الكابتن|الإقلاع|الاقلاع|مطار|الشهيد|captain|airport|takeoff/i;
  r._tollInfo={on:onM>=400, meters:onM, names:[...names.entries()].filter(x=>x[1]>=400&&GOODTOLL.test(x[0])&&!BADTOLL.test(x[0])).sort((a,b)=>b[1]-a[1]).slice(0,1).map(x=>x[0])}; return r._tollInfo; }
const ZOOM1=17.7, ZOOM2=18.7; // staged decision-point zoom (was 17.2 / 18)
const TOLL_RE=/صحراوي|الدائري الإقليمي|الدائري الاقليمي|القاهرة,\s*السويس|القاهرة - السويس|السخنة|الزعفرانة|العلمين/;
const AGRI_RE=/زراع/;
function snap(r,p,from=0){ // returns {along (m, route-geometry), d}
  const g=r.geometry.coordinates; let best={d:1e9,along:0};
  for(let i=Math.max(0,from);i<g.length-1;i++){ if(best.d<200&&r._cum[i]>best.along+1500) break; const q=projSeg(p,g[i],g[i+1]); if(q.d<best.d) best={d:q.d,along:r._cum[i]+q.f*(r._cum[i+1]-r._cum[i]),i};}
  return best;
}
function routeEvents(r){ // closures within their radius of the route, with position along the route
  const out=[]; for(const e of S.events){ const p=[e.lon,e.lat], s=snap(r,p), lim=Math.max(120,e.radius||120); if(s.d<=lim) out.push({e,along:s.along*r._scale,d:s.d}); }
  return out.sort((a,b)=>a.along-b.along);
}
function analyseRoutes(){ S.routes.forEach(r=>{r._hits=routeEvents(r);}); renderSummary(); }
const BLOCKING=['closure','accident','works','flood'];
const blockHits=r=>(r._hits||[]).filter(h=>h.e.source==='official'||BLOCKING.includes(h.e.kind));
function hitLabel(h){ const e=h.e, ar=lang==='ar'; const nm=e.source==='official'?(ar?e.title_ar:e.title_en)||'':(()=>{const k='kind_'+e.kind; const v=t(k); return v&&v!==k?v:(e.kind||'');})();
  let age=''; if(e.source!=='official'&&e.created){ const m=Math.max(1,Math.round((Date.now()-e.created)/60000)); age=m<60?(ar?`قبل ${m} د`:`${m} min ago`):(ar?`قبل ${Math.round(m/60)} س`:`${Math.round(m/60)} h ago`); }
  const tag=e.source==='official'?(ar?'إشعار رسمي':'official notice'):(ar?'بلاغ مستخدم، غير مؤكد':'user report, not verified');
  return `${nm||''}${age?' · '+age:''} · ${tag}${e.demo?(ar?' (عيّنة)':' (demo sample)'):''}`; }
function offerAlt(){ try{
  if(S.nav||!S.routes||S.routes.length<2) return; const cur=S.route, ch=blockHits(cur); if(!ch.length) return;
  let bi=-1; S.routes.forEach((r,i)=>{ if(r===cur) return; const n=blockHits(r).length, adj=x=>x._adj!=null?x._adj:x.duration; if(n<ch.length&&(bi<0||n<blockHits(S.routes[bi]).length||(n===blockHits(S.routes[bi]).length&&adj(r)<adj(S.routes[bi])))) bi=i; });
  if(bi<0) return; const alt=S.routes[bi], ar=lang==='ar', dm=Math.round(((alt._adj!=null?alt._adj:alt.duration)-(cur._adj!=null?cur._adj:cur.duration))/60), dd=alt.distance-cur.distance;
  const dtxt=(dm>=0?'+':'-')+Math.abs(dm)+(ar?' د':' min'); const left=blockHits(alt).length;
  const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>⚑ ${ar?'فيه إغلاق على الطريق ده':'Closure on this route'}</h3><ul>${ch.slice(0,3).map(h=>`<li>${esc(hitLabel(h))}</li>`).join('')}</ul><p>${ar?`المسار البديل ${dtxt} (${fmtDist(Math.abs(dd))} ${dd>=0?'أطول':'أقصر'})، ${left?'وفيه '+left+' بلاغ برضه':'من غير بلاغات إغلاق معروفة'}. ممكن يكون في إغلاقات مش مبلّغ عنها.`:`The alternative is ${dtxt} (${fmtDist(Math.abs(dd))} ${dd>=0?'longer':'shorter'}) and has ${left?left+' report(s) too':'no known closure reports'}. Reports can be incomplete or out of date.`}</p><button class="btn primary" id="altYes">${ar?'استخدم البديل ('+dtxt+')':'Use the alternative ('+dtxt+')'}</button><button class="btn" id="altNo">${ar?'ابقَ على هذا المسار':'Keep this route'}</button>`;
  $('altYes').onclick=()=>{ m.hidden=true; selectRoute(bi,true); };
  $('altNo').onclick=()=>{ m.hidden=true; };
}catch(e){ console.log('offerAlt',e&&e.message); } }
// ---------- live traffic (TomTom, server-side hourly snapshot) ----------
// Sourced from CFG.LIVE_TRAFFIC_URL: an ephemeral corridor snapshot published by a
// server-side job. No bundled copy: showing stale data as "live" would be dishonest.
// Where a corridor has no live coverage (e.g. Upper Egypt), the expected-congestion
// table below stays in charge and says so.
async function loadLiveTraffic(){
  let j=null;
  if(CFG.LIVE_TRAFFIC_URL){ try{ const r=await fetchT(CFG.LIVE_TRAFFIC_URL+(CFG.LIVE_TRAFFIC_URL.includes('?')?'&':'?')+'_='+Date.now(),null,8000); j=await r.json(); if(j&&j.corridors&&j.corridors.length) LS.set('cacheLive',j); else j=null; }catch{ j=null; } }
  if(!j) j=LS.get('cacheLive',null);
  // a cached snapshot older than 3 hours is too stale to call "live"
  if(j&&j.generated_at&&(Date.now()-Date.parse(j.generated_at))>3*3600e3) j=null;
  S.live=j||null;
  if(S.routes&&S.routes.length){ S.routes.forEach(r=>applyCongestion(r)); rankRoutes(S.routes); renderSummary(); }
  if(S.route&&mapReady){ try{ map.getSource('route').setData(routeColored(S.route)); }catch{} }
}
function liveDelay(r){ // live extra minutes from TomTom corridor ratios on the route
  const out={delay:0,zones:[],closed:[],covered:{}};
  if(!S.live||!S.live.corridors||!r||!r._cum) return out;
  for(const c of S.live.corridors){ if(!c.live) continue;
    const s=snap(r,[c.lon,c.lat]); if(s.d>(c.radius||2500)) continue;
    out.covered[c.id]=true;
    if(c.closed){ out.closed.push(lang==='ar'?c.name_ar:c.name_en); continue; }
    if(!c.ratio||!c.freeFlowSpeed||c.ratio>=1) continue;
    const travMin=(2*(c.radius||2500)/1000)/c.freeFlowSpeed*60; // time to cross the zone in free flow
    const add=Math.min(travMin*(1/c.ratio-1),45);
    if(add>=1){ out.delay+=add; out.zones.push(lang==='ar'?c.name_ar:c.name_en); } }
  out.delay=Math.min(Math.round(out.delay),90);
  return out;
}
// ---------- corridor-based route coloring (from the published live snapshot) ----------
// Segments inside a live corridor take that corridor's color; everything else keeps
// the normal route color. Honest scope: colors exist on the main corridors only.
const CONG_COLORS={free:'#22a355',medium:'#e0a514',heavy:'#c8372d',closed:'#7f1d1d'};
function corridorAt(lon,lat){ if(!S.live||!S.live.corridors) return null;
  let best=null,bd=1e18;
  for(const c of S.live.corridors){ if(!c.live) continue;
    const d=Math.hypot((c.lon-lon)*111*Math.cos(lat*Math.PI/180),(c.lat-lat)*111);
    if(d<=((c.radius||2500)/1000)&&d<bd){ bd=d; best=c; } }
  return best; }
function routeColored(r){ // FeatureCollection of same-color runs; color only where a live corridor covers
  const cs=r&&r.geometry&&r.geometry.coordinates||[]; if(cs.length<2) return {type:'FeatureCollection',features:r?[{type:'Feature',properties:{},geometry:r.geometry}]:[] };
  const runs=[]; let cur=null;
  for(let i=0;i<cs.length-1;i++){
    const mid=[(cs[i][0]+cs[i+1][0])/2,(cs[i][1]+cs[i+1][1])/2];
    const c=corridorAt(mid[0],mid[1]);
    const col=!c?null:c.closed?CONG_COLORS.closed:c.ratio==null?null:c.ratio<0.5?CONG_COLORS.heavy:c.ratio<0.8?CONG_COLORS.medium:CONG_COLORS.free;
    if(cur&&cur.color===col){ cur.coords.push(cs[i+1]); }
    else { cur={color:col,coords:[cs[i],cs[i+1]]}; runs.push(cur); } }
  return {type:'FeatureCollection',features:runs.map(x=>({type:'Feature',properties:x.color?{color:x.color}:{},geometry:{type:'LineString',coordinates:x.coords}}))};
}
function anyColored(r){ if(!S.live) return false; const cs=r&&r.geometry&&r.geometry.coordinates||[];
  for(let i=0;i<cs.length;i+=Math.max(1,Math.floor(cs.length/40))){ if(corridorAt(cs[i][0],cs[i][1])) return true; }
  return false; }
// ---------- expected congestion (NOT live traffic): curated chokepoint table ----------
async function loadCongestion(){
  let j=null;
  if(CFG.CONGESTION_URL){ try{ const r=await fetchT(CFG.CONGESTION_URL+(CFG.CONGESTION_URL.includes('?')?'&':'?')+'_='+Date.now(),null,8000); j=await r.json(); if(j&&j.zones&&j.zones.length) LS.set('cacheCong',j); else j=null; }catch{ j=null; } }
  if(!j) j=LS.get('cacheCong',null);
  if(!j){ try{ j=await (await fetchT('congestion.json',null,5000)).json(); }catch{ j=null; } }
  S.cong=(j&&j.zones)?j:null;
  if(S.routes&&S.routes.length){ S.routes.forEach(r=>applyCongestion(r)); rankRoutes(S.routes); renderSummary(); }
}
function congDelay(r,now,skip){ // expected extra minutes from curated chokepoints the route passes; NOT live traffic
  const zs=(S.cong&&S.cong.zones)||[]; if(!zs.length||!r||!r._cum) return {delay:0,zones:[]};
  const d=now||new Date(), day=d.getDay(), kind=day===5?'fri':(day===6?'sat':'work'), hr=d.getHours()+d.getMinutes()/60;
  let delay=0; const names=[];
  for(const zn of zs){ if(skip&&skip[zn.id]) continue; const s=snap(r,[zn.lon,zn.lat]); if(s.d>(zn.radius||2500)) continue;
    const pk=(zn.peaks&&zn.peaks[kind])||[]; let add=0;
    for(const w of pk){ if(hr>=w[0]&&hr<w[1]&&w[2]>add) add=w[2]; }
    if(add>0){ delay+=add; names.push(lang==='ar'?zn.name_ar:zn.name_en); } }
  return {delay:Math.min(delay,60),zones:names};
}
function applyCongestion(r,now){ if(r._ttLive){ r._liveDelay=0;r._liveZones=[];r._liveClosed=[];r._congDelay=0;r._congZones=[];r._adj=r.duration; return r; } const lv=liveDelay(r); r._liveDelay=lv.delay; r._liveZones=lv.zones; r._liveClosed=lv.closed; r._congDelay=0; r._congZones=[]; r._adj=r.duration+lv.delay*60; /* hand-curated expected-congestion table no longer affects ETA (v1.1.47) */ return r; }
function rankRoutes(rs){ return rs.sort((a,b)=>((a._adj!=null?a._adj:a.duration))-((b._adj!=null?b._adj:b.duration))); }

// ---------- corridor anchor candidates: make sure the known Cairo axes are always in the running ----------
// OSRM alternatives collapse to near-identical highway options (airport case). Forcing a
// candidate through each relevant corridor anchor surfaces the routes drivers actually know.
const CAIRO_ANCHORS=[
  {id:'salah-salem',lon:31.2760,lat:30.0620},
  {id:'autostrad',lon:31.3300,lat:30.0500},
  {id:'july26',lon:31.0300,lat:30.0250},
];
const inGC=p=>p[1]>=29.80&&p[1]<=30.30&&p[0]>=30.90&&p[0]<=31.70;
async function anchorCandidates(from,to){
  if(!inGC(from)||!inGC(to)) return [];
  const minLon=Math.min(from[0],to[0])-0.08, maxLon=Math.max(from[0],to[0])+0.08;
  const minLat=Math.min(from[1],to[1])-0.08, maxLat=Math.max(from[1],to[1])+0.08;
  const out=[];
  for(const a of CAIRO_ANCHORS){
    if(a.lon<minLon||a.lon>maxLon||a.lat<minLat||a.lat>maxLat) continue;
    const dF=Math.hypot((a.lon-from[0])*111*Math.cos(from[1]*Math.PI/180),(a.lat-from[1])*111);
    const dT=Math.hypot((a.lon-to[0])*111*Math.cos(to[1]*Math.PI/180),(a.lat-to[1])*111);
    if(dF<1.5||dT<1.5) continue; // anchor is basically the start or the destination
    try{ const rs=await fetchRoutesVia(from,[a.lon,a.lat],to); if(rs.length){ rs[0]._viaAnchor=a.id; out.push(rs[0]); } }catch(e){}
  }
  return out;
}
async function planRoute(opts){
  if(!S.from||!S.to) return;
  const dLat=(S.from[1]-S.to[1])*111, dLon=(S.from[0]-S.to[0])*111*Math.cos(S.from[1]*Math.PI/180);
  if(Math.hypot(dLat,dLon)<0.1){ S.routes=[];S.route=null; $('summary').textContent=t('samePoint'); return; }
  $('summary').textContent=t('routing');
  try{
    // a tap deep inside a large area (airport grounds, campus, base): route to the nearest MAPPED ENTRANCE of the
    // area (OSM gates on public roads / entrance nodes, via our worker). If no entrance is mapped or the lookup
    // fails, fall back to the nearest road on the trip side and say so honestly.
    const areaTarget=async(tap,other)=>{ try{
      const r=await fetchT(`${CFG.ROUTER_URL}/nearest/v1/driving/${tap[0]},${tap[1]}?number=5`,null,8000); const j=await r.json(); const w=j&&j.waypoints;
      if(!w||!w.length) return {pt:tap,moved:0,snap:0};
      const d0=w[0].distance||0; if(d0<300) return {pt:tap,moved:0,snap:d0};
      const dk=(la,lo,q)=>Math.hypot((lo-q[0])*111*Math.cos(tap[1]*Math.PI/180),(la-q[1])*111); // km, q=[lon,lat]
      const rad=Math.min(Math.max(d0*1.6,600),2500);
      try{ const er=await fetchT(`${CFG.TRAFFIC_PROXY_URL}/entrances?lat=${tap[1]}&lon=${tap[0]}&r=${Math.round(rad)}`,{headers:{'X-ER-Client':'egypt-roads'}},9500);
        if(er.ok){ const ej=await er.json(); const c=(ej&&ej.c)||[];
          if(c.length){ // exclude far-side entrances (farther from the trip's other end than the tap itself, +2km grace),
            // then nearest entrance to the tap; ties (within 300m) broken toward the other end.
            const dTapOther=dk(tap[1],tap[0],other);
            let pool=c.filter(g=>dk(g.lat,g.lon,other)<=dTapOther+0.5);
            if(!pool.length) pool=c;
            pool.sort((a,b)=>dk(a.lat,a.lon,tap)-dk(b.lat,b.lon,tap));
            let best=pool[0]; for(const g of pool){ if(dk(g.lat,g.lon,tap)>dk(best.lat,best.lon,tap)+0.3) break; if(dk(g.lat,g.lon,other)<dk(best.lat,best.lon,other)) best=g; }
            const dd=dk(best.lat,best.lon,tap)*1000;
            return {pt:[best.lon,best.lat],moved:dd,snap:dd,entrance:true,seeded:!!ej.seeded}; }
        } }catch{}
      let best=w[0],bd=1e18;
      for(const c2 of w){ const d=Math.hypot((c2.location[0]-other[0])*111*Math.cos(tap[1]*Math.PI/180),(c2.location[1]-other[1])*111); if(d<bd){bd=d;best=c2;} }
      return {pt:best.location,moved:best.distance,snap:best.distance,noEntrance:true};
    }catch{ return {pt:tap,moved:0,snap:0}; } };
    const [snF,snT]=await Promise.all([areaTarget(S.from,S.to),areaTarget(S.to,S.from)]);
    S.snap={from:snF.snap||0,to:snT.snap||0,fromE:!!snF.entrance,toE:!!snT.entrance};
    const F=snF.pt, T=snT.pt;
    if(snF.entrance||snT.entrance) toast(t('snapEntrance'),4500);
    else if(snF.moved>=300||snT.moved>=300) toast(t('snapFar'),4500);
    // TomTom (live traffic ETAs) and OSRM/Valhalla (steps + fallback) run in parallel; either may fail independently
    const [base,ttRoutes]=await Promise.all([fetchRoutes(F,T).catch(()=>[]), fetchTomTomRoutes(F,T)]);
    const anchors=await anchorCandidates(F,T);
    if(!base.length&&!ttRoutes.length) throw new Error('NoRoute');
    const all=base.concat(ttRoutes,anchors);
    // dedupe: the same physical route can come from two engines with different ETAs.
    // Distance alone cannot tell same-road from same-length (a 28.1 km Salah Salem route and a
    // 28.2 km Autostrad route are different roads), so compare geometry: sample points along one
    // route and measure their median distance to the other. Only merge when the paths really match.
    const sameRoute=(a,b)=>{ if(Math.abs(a.distance-b.distance)>=0.06*Math.max(a.distance,1)) return false;
      const gA=a.geometry.coordinates,gB=b.geometry.coordinates,n=Math.min(gA.length,60),ds=[];
      for(let i=0;i<n;i++){ const p=gA[Math.floor(i*gA.length/n)]; let bd=1e9;
        for(let j=0;j<gB.length;j++){ const d=Math.hypot((p[0]-gB[j][0])*111*Math.cos(p[1]*Math.PI/180),(p[1]-gB[j][1])*111); if(d<bd)bd=d; }
        ds.push(bd); }
      ds.sort((x,y)=>x-y); return ds[Math.floor(ds.length*0.9)]<0.2 && ds[ds.length-1]<0.35; };
    const dedup=[]; for(const r of all){ const k=dedup.findIndex(o=>sameRoute(o,r));
      if(k>=0){ if(r._ttLive&&!dedup[k]._ttLive){ r._viaAnchor=r._viaAnchor||dedup[k]._viaAnchor; dedup[k]=r; } else dedup[k]._viaAnchor=dedup[k]._viaAnchor||r._viaAnchor; continue; } dedup.push(r); }
    S.routes=dedup.map(prepRoute).map(r=>applyCongestion(r)); rankRoutes(S.routes); S.routes=S.routes.slice(0,4).concat(S.routes.slice(4).filter(r=>r._viaAnchor)).slice(0,5); analyseRoutes(); // corridor anchor candidates always survive the cut
    // prefer the alternative with fewest reports only if it is not much slower; never claims to avoid them
    selectRoute(0,true); setTimeout(offerAlt,900); recordTrip();
  }catch(e){ if(opts&&opts.keepOnFail&&S.route){ renderSummary(); renderSteps(); toast(t('cachedTrip'),3200); } else { S.routes=[];S.route=null; $('summary').textContent=t('noroute'); } }
}
function selectRoute(i,fit){
  S.sel=i; S.route=S.routes[i]; S._cleared=null; if(!S.meLive&&S.from&&mapReady) setMe(S.from,0); if(window.__sheetReset) __sheetReset(); saveTrip();
  map.getSource('route').setData(routeColored(S.route));
  map.getSource('route-alt').setData({type:'FeatureCollection',features:S.routes.filter((_,k)=>k!==i).map(r=>({type:'Feature',geometry:r.geometry}))});
  if(fit){const b=new maplibregl.LngLatBounds();S.route.geometry.coordinates.forEach(c=>b.extend(c));map.fitBounds(b,{padding:{top:170,bottom:Math.round(innerHeight*.5),left:30,right:30},duration:700});}
  renderSummary(); renderSteps();
}

function clearRoute(){ if(S.nav) stopNav(); if(S.route) S._cleared={from:S.from,to:S.to,via:S.via||null,lab:S.lab,routes:S.routes,sel:S.sel||0};
  S.route=null; S.routes=[]; S.sel=0; S.from=null; S.to=null; S.lab={}; S.snap=null;
  try{ map.getSource('route').setData({type:'FeatureCollection',features:[]}); map.getSource('route-alt').setData({type:'FeatureCollection',features:[]}); }catch{}
  fillSelects(); drawPoints(); renderSummary(); renderSteps(); saveTrip();
  if(S._cleared) toast(t('routeCleared'),5000,{label:t('undo'),fn:undoClear}); }
// survive hang/crash/kill: flush the trip whenever the page hides, not only every 15s while driving
addEventListener('pagehide',()=>{ try{ saveTrip(); }catch{} });
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='hidden'){ try{ saveTrip(); }catch{} } });
function undoClear(){ const c=S._cleared; S._cleared=null; if(!c||!c.routes||!c.routes.length) return;
  S.from=c.from; S.to=c.to; S.via=c.via; S.lab=c.lab||{}; S.routes=c.routes; selectRoute(Math.min(c.sel,c.routes.length-1),true); }

// ---------- trip persistence: reopening the app resumes the planned route or the active trip ----------
function saveTrip(){ try{
  if(!S.route){ LS.set('trip',null); return; }
  LS.set('trip',{v:1,ts:Date.now(),from:S.from,to:S.to,via:S.via||null,lab:S.lab,snap:S.snap||null,routes:S.routes,sel:S.sel||0,nav:S.nav?{simulated:!!S.nav.simulated,along:S.nav.along||0}:null});
}catch{} }
function restoreTrip(){ try{ const tr=LS.get('trip',null); if(!tr||!tr.routes||!tr.routes.length) return;
  if(Date.now()-(tr.ts||0)>6*3600e3){ LS.set('trip',null); return; }
  S.from=tr.from||null; S.to=tr.to||null; S.via=tr.via||null; S.lab=tr.lab||{}; S.snap=tr.snap||null; S.routes=tr.routes;
  selectRoute(Math.min(tr.sel||0,tr.routes.length-1),true);
  if(tr.nav){ startNav(!!tr.nav.simulated); if(S.nav) S.nav.along=tr.nav.along||0; toast(t('tripResumed'),2600); }
}catch{} }

// ---------- instruction text ----------
const BRIDGE_RE=/(كوبري|كباري|محور|سطح|علوي|bridge|flyover|overpass|viaduct)/i;
const isBridgey=s=>BRIDGE_RE.test([s.name,...(s.destinations?[s.destinations]:[]),s.ref||''].join(' '));
function laneInfo(prev){ // lanes at the last intersection of the step before the manoeuvre
  if(!prev) return null; const ints=prev.intersections||[]; const it=ints[ints.length-1]; if(!it||!it.lanes||!it.lanes.length) return null;
  const L=it.lanes, n=L.length, valid=L.map((l,i)=>l.valid?i:-1).filter(i=>i>=0); if(!valid.length||valid.length===n) return null;
  const lo=valid[0], hi=valid[valid.length-1], leftSide=hi<n/2, rightSide=lo>=n/2;
  const where=leftSide?t('lanesLeft'):rightSide?t('lanesRight'):t('lanesMid');
  const nums=valid.map(i=>i+1).join('، ');
  return {text:`${t('laneUse')} ${where} (${lang==='ar'?'من الشمال':'from the left'}: ${nums})`, side:leftSide?'L':rightSide?'R':'M'};
}
function arSide(mod){ const r=/right/.test(mod), l=/left/.test(mod); if(!r&&!l) return ''; return ' على '+(r?'اليمين':'الشمال')+(/slight/.test(mod)?' شوية':''); }
function instruction(step,prev){
  const m=step.maneuver, ty=m.type, mod=(m.modifier||'').replace(' ','_'), name=step.name||'';
  let main='', lane='', icon='⬆';
  const tm=m=>{ const k='turn_'+m; const v=t(k); return v&&v!==k?v:(t(m)!==m?t(m):''); };
  const to=name?` ${t('onto')} ${name}`:'';
  const dirIcon={left:'⬅',right:'➡',slight_left:'↖',slight_right:'↗',sharp_left:'↩',sharp_right:'↪',straight:'⬆',uturn:'⤵'};
  const li=laneInfo(prev); const dir=mod.includes('left')?'L':mod.includes('right')?'R':null;
  const bridge=isBridgey(step)||isBridgey(prev||{});
  switch(ty){
    case 'depart': main=t('depart')+to; icon='🚗'; break;
    case 'arrive': main=t('arrive'); icon='🏁'; break;
    case 'roundabout': case 'rotary': case 'roundabout turn': main=lang==='ar'?`${t('roundabout')} ${t('roundabout_exit')} ${ordinal(m.exit||1)}`:`${t('roundabout')} ${t('roundabout_exit')} ${ordinal(m.exit||1)} ${t('exit')}`; icon='🔄'; break;
    case 'exit roundabout': case 'exit rotary': main=t('continue')+to; icon='⬆'; break;
    case 'fork': main=(dir==='L'?t('fork_left'):dir==='R'?t('fork_right'):t('fork'))+to; icon=dir==='L'?'↖':dir==='R'?'↗':'⑂'; break;
    case 'merge': main=`${t('merge')} ${name||''}`.trim(); icon='↗'; break;
    case 'on ramp': main=(bridge?t('bridgeUp'):t('rampUp')+arSide(mod))+to; icon=bridge?'⤴':(dirIcon[mod]||'↗'); break;
    case 'off ramp': main=(bridge?t('bridgeDown'):t('rampDown')+arSide(mod))+(step.exits?` ${t('exit')} ${step.exits}`:'')+to; icon=bridge?'⤵':(dirIcon[mod]||'↘'); break;
    case 'end of road': main=`${t('endroad')} ${tm(mod)||''}${to}`; icon=dirIcon[mod]||'⬆'; break;
    case 'continue': case 'new name': main=(mod==='straight'||!mod?t('continue'):tm(mod))+to; icon=dirIcon[mod]||'⬆'; break;
    default: main=(tm(mod)||t('continue'))+to; icon=dirIcon[mod]||'⬆';
  }
  if(li) lane=li.text+' · '+t('laneVerified');
  else if((ty==='fork'||ty==='off ramp'||ty==='on ramp')&&dir) lane=(dir==='L'?t('keepL'):t('keepR'))+' · '+t('laneUnverified');
  if(bridge&&(ty==='on ramp'||ty==='off ramp')) lane=(lane?lane+' · ':'')+t('bridgeNote');
  return {main,lane,icon};
}

// ---------- summary & steps ----------
window.placeFabs=placeFabs; function placeFabs(){ const s=$('sheet'),f=$('fabs'); if(!f||!s) return; if(document.body.classList.contains('nav')){ f.style.bottom=''; const sp0=$('speedo'); if(sp0) sp0.style.bottom=''; return; } const visH=Math.max(0,Math.round(innerHeight-s.getBoundingClientRect().top)); f.style.bottom=(visH+58)+'px'; document.documentElement.style.setProperty('--sh',visH+'px'); const sp=$('speedo'); if(sp) sp.style.bottom=(visH+14)+'px'; }
function renderSummary(){ setTimeout(placeFabs,30); if(window.__backSched) __backSched(); document.body.classList.toggle('hasRoute',!!S.route);
  const el=$('summary'); $('backRouteBtn').hidden=!S.route||!!S.nav; if(!S.route){ if(!S.from&&!S.to) el.innerHTML=`<span>${lang==='ar'?'اختر نقطة البداية والوجهة للبدء.':'Choose a start and destination to begin.'}</span>`; return; }
  const r=S.route, hits=r._hits||[];
  const adjDur=r._adj!=null?r._adj:r.duration;
  let h=`<b>${fmtTime(adjDur)}</b> · ${fmtDist(r.distance)}`;
  if(r._liveDelay>0) h+=` <small>· 🟢 +${r._liveDelay} ${lang==='ar'?'د':'min'}</small>`;
  if(S.routes.length>1) h+=` <small>(${S.routes.length} ${lang==='ar'?'مسارات':'routes'})</small>`;
  const ti=tollInfo(r); if(ti) h+=` <small>· ${ti.on?t('tollYes')+(ti.names.length?' ('+esc(ti.names.join(lang==='ar'?'، ':', '))+')':''):t('tollNo')}</small>`;
  if(r._agri) h+=` <small style="white-space:nowrap">· 🌾 ${t('agriNote')}</small>`;
  if(S.snap&&(S.snap.from>100||S.snap.to>100)){ const parts=[];
    if(S.snap.from>100) parts.push(`${t('snapNoteFrom')} ${fmtDist(S.snap.from)} ${t(S.snap.fromE?'snapNoteEntrance':'snapNoteRoad')}`);
    if(S.snap.to>100) parts.push(`${t('snapNoteTo')} ${fmtDist(S.snap.to)} ${t(S.snap.toE?'snapNoteEntrance':'snapNoteRoad')}`);
    h+=`<div><small>📍 ${parts.join(' · ')}</small></div>`; }
  const hv=(S.from&&S.to)?hav(S.from,S.to):0;
  if(hv>0&&r.distance>Math.max(2.5*hv,hv+15000)) h+=`<div class="warnline">⚠ ${t('routeOdd')}</div>`;
  if(hits.length){ const off=hits.filter(x=>x.e.source==='official').length, us=hits.length-off;
    h+=`<div class="${off?'infoline':'warnline'}" id="hitsLine" style="cursor:pointer">⚑ ${hits.length} ${t('routeHits')}: ${off?off+' '+t('officialNotice'):''}${off&&us?' + ':''}${us?us+' '+t('userReport'):''}${hits.some(x=>x.e.demo)?' ('+t('demoSample')+')':''} <small>· ${t('hitsTap')}</small></div><div><small>${t('noReroute')}</small></div>`;
  } else h+=`<div class="infoline">✔ ${t('routeClear')}</div>`;
  if(r._liveZones&&r._liveZones.length) h+=`<div class="infoline">🟢 ${t('congLive')}: +${r._liveDelay} ${lang==='ar'?'د':'min'} (${esc(r._liveZones.join(lang==='ar'?'، ':', '))}</div>`;
  if(r._liveClosed&&r._liveClosed.length) h+=`<div class="warnline">⛔ ${t('congClosedNow')}: ${esc(r._liveClosed.join(lang==='ar'?'، ':', '))}</div>`;
  if(r._ttLive) h+=`<div class="infoline">⏱ ${t('ttLiveEta')}</div>`;
  if(S.live&&((r._liveZones||[]).length||(r._liveClosed||[]).length)){ const ga=S.live.generated_at?new Date(S.live.generated_at):null; const hh=ga?String(ga.getHours()).padStart(2,'0')+':'+String(ga.getMinutes()).padStart(2,'0'):''; h+=`<div><small>${t('congLiveSrc')}${hh?' · '+t('congLiveAge')+' '+hh:''}</small></div>`; }
  if(!inEgypt(S.from||r.geometry.coordinates[0])) h+=`<div><small>🌍 ${t('driversOnly')}</small></div>`;
  if(S.routes.length>1) h+=`<div class="rchips" style="margin-top:6px">`+S.routes.map((x,i)=>`<button class="btn${i===S.sel?' sel':''}" style="flex:none;padding:6px 10px;margin-inline-end:6px;" data-r="${i}">${i===0?t('bestRoute')+' · ':t('alt')+' '+i+' · '}${fmtTime(x._adj!=null?x._adj:x.duration)}${(tollInfo(x)||{}).on?' · 💰':''}${x._agri?' · 🌾':''} · ⚑${(x._hits||[]).length}</button>`).join('')+`</div>`;
  if(ti&&ti.on) h+=`<div><small>${t('tollNoFare')}</small></div>`;
  el.innerHTML=h; el.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>selectRoute(+b.dataset.r,false));
  const hl=$('hitsLine'); if(hl) hl.onclick=()=>openHits();
}
function openHits(){ const r=S.route; if(!r) return; const hits=r._hits||[]; if(!hits.length) return;
  const m=$('modal'),box=$('modalBox'); m.hidden=false; const ar=lang==='ar';
  box.innerHTML=`<h3>${t('hitsTitle')}</h3>`+hits.map((h,i)=>`<button class="btn" style="display:block;width:100%;text-align:start;margin-bottom:6px" data-h="${i}">${esc(hitLabel(h))}<br><small>${ar?'بعد ':'after '} ${fmtDist(h.along)} ${ar?'من البداية':'from the start'}</small></button>`).join('')+`<button class="btn primary" id="hitsX" style="display:block;width:100%">${t('ok')}</button>`;
  $('hitsX').onclick=()=>m.hidden=true;
  box.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{ const h=hits[+b.dataset.h]; m.hidden=true; if(mapReady) map.easeTo({center:[h.e.lon,h.e.lat],zoom:14}); });
}
function renderSteps(){
  const el=$('steps'); el.innerHTML=''; if(!S.route) return;
  S.route._steps.forEach((s,i)=>{ if(s.maneuver.type==='depart'&&i>0) return; const ins=instruction(s,S.route._steps[i-1]);
    const d=document.createElement('div'); d.className='step'; d.innerHTML=`<i>${ins.icon}</i><div>${esc(ins.main)}<small>${i<S.route._steps.length-1?fmtDist(s.distance):''}${ins.lane?' · '+esc(ins.lane):''}</small></div>`; el.appendChild(d); });
}

// ---------- speech ----------
async function gpsCheck(out){ const L=[]; let status='fail'; const up=s=>{const r={fail:0,noPlugin:1,perm:2,services:3}; if(status!=='ok'&&(r[s]||0)>(r[status]||0)) status=s;}; const msg=e=>String(e&&(e.message||e.code)||'');
  const C=window.Capacitor; L.push('app '+CFG.VERSION+' / native: '+!!(C&&C.isNativePlatform&&C.isNativePlatform()));
  L.push('registerPlugin: '+(C&&typeof C.registerPlugin));
  L.push('native plugins: '+(((C&&C.PluginHeaders)||[]).map(h=>h.name).join(', ')||'NONE'));
  const g=NG(); L.push('plugin proxy: '+(g?'created':'FAILED')); if(out) out.textContent=L.join('\n');
  if(g){
    try{ const p=await g.checkPermissions(); L.push('permission: '+JSON.stringify(p)); if(p.location!=='granted'&&p.coarseLocation!=='granted') up('perm'); }
    catch(e){ L.push('checkPermissions error: '+msg(e)); up(/not enabled/i.test(msg(e))?'services':'perm'); }
    if(out) out.textContent=L.join('\n');
    try{ const p=await g.getCurrentPosition({enableHighAccuracy:false,timeout:10000,maximumAge:60000}); L.push('fix OK: '+p.coords.latitude.toFixed(4)+', '+p.coords.longitude.toFixed(4)+' acc '+Math.round(p.coords.accuracy)+' m'); status='ok'; }
    catch(e){ L.push('getCurrentPosition error: '+msg(e)); up(/not enabled/i.test(msg(e))?'services':(/denied|permission/i.test(msg(e))?'perm':'fail')); }
  }
  else if(navigator.geolocation){ up('noPlugin'); await new Promise(r=>navigator.geolocation.getCurrentPosition(p=>{L.push('web fix OK: '+p.coords.latitude.toFixed(4)+', '+p.coords.longitude.toFixed(4)); status='ok'; r();},e=>{L.push('web error code '+e.code+': '+e.message); if(e.code===1) up('perm'); r();},{timeout:10000})); }
  else L.push('no geolocation API');
  if(out) out.textContent=L.join('\n'); return {lines:L,status}; }
function diagToast(msg,why){ const el=$('toast');
  el.textContent=msg+' · '+why+' · '+t('tapDetails'); el.hidden=false; el.style.pointerEvents='auto'; el.style.cursor='pointer';
  el.onclick=()=>{ el.hidden=true; el.onclick=null; openDiag(); };
  clearTimeout(toast._t); toast._t=setTimeout(()=>{ el.hidden=true; el.onclick=null; },12000); }
function openDiag(){
  const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>GPS</h3><div id="dgStatus" style="font-weight:700;margin:6px 0">…</div><details id="dgTech"><summary>${t('techDetails')}</summary><pre id="dgOut" style="white-space:pre-wrap;font-size:12px;margin:6px 0"></pre></details><button class="btn primary" id="dgOpen">${t('locOpen')}</button><button class="btn" id="dgLoc" hidden>${t('locSettingsBtn')}</button><button class="btn" id="dgX">${t('cancel')}</button>`;
  $('dgX').onclick=()=>m.hidden=true;
  $('dgOpen').onclick=()=>openAppSettings();
  $('dgLoc').onclick=()=>openLocSettings();
  gpsCheck($('dgOut')).then(r=>{ $('dgStatus').textContent=t('gpsSt_'+r.status); $('dgLoc').hidden=r.status!=='services'; });
}
async function openAppSettings(){ try{ const C=window.Capacitor; if(C&&C.isNativePlatform&&C.isNativePlatform()) await C.registerPlugin('AppSettings').open(); else toast(t('locNativeOnly'),3000); }catch(e){ toast((lang==='ar'?'تعذر فتح الإعدادات: ':'Could not open settings: ')+(e&&e.message||''),4000); } }
function openLocFix(){
  const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>${t('locFixTitle')}</h3><p style="font-size:13px">${t('locFixNote')}</p><button class="btn primary" id="lfOpen">${t('locOpen')}</button><button class="btn" id="lfDg">${t('tapDetails')}</button><button class="btn" id="lfX">${t('cancel')}</button>`;
  $('lfX').onclick=()=>m.hidden=true;
  $('lfOpen').onclick=()=>openAppSettings();
  $('lfDg').onclick=()=>openDiag();
}
function sndUpdate(){ document.querySelectorAll('.sndbtn').forEach(b=>{ b.textContent=S.voice?'🔊':'🔇'; b.setAttribute('aria-pressed',S.voice?'true':'false'); b.classList.toggle('off',!S.voice); }); }
function sndToggle(){ const was=S.voice; S.voice=!S.voice; LS.set('sound',S.voice); if(!S.voice) ttsStop(); playClip(S.voice?'sound_on':'sound_off',null,true); if(was&&!S.voice){}  sndUpdate(); toast(lang==='ar'?(S.voice?'الصوت يعمل: التنبيهات والتعليمات':'الصوت متوقف'):(S.voice?'Sound ON: warnings and voice directions':'Sound OFF: no warnings or voice'),2200); }
function ttsNative(){ try{ const C=window.Capacitor; if(!(C&&C.isNativePlatform&&C.isNativePlatform())) return null; if(!window.__tts) window.__tts=C.registerPlugin('TextToSpeech'); return window.__tts; }catch(e){ return null; } }
function ttsStop(){ try{ const n=ttsNative(); if(n) n.stop().catch(()=>{}); else if(window.speechSynthesis) window.speechSynthesis.cancel(); }catch{} }
function webSpeak(text,L){ try{ if(!('speechSynthesis' in window)) return; const u=new SpeechSynthesisUtterance(text); u.lang=L; try{ const vs=speechSynthesis.getVoices()||[]; const v=vs.find(v=>/^ar([-_]EG)?/i.test(v.lang)&&/EG/i.test(v.lang))||vs.find(v=>/^ar/i.test(v.lang)); if(v) u.voice=v; }catch{} speechSynthesis.cancel(); speechSynthesis.speak(u);}catch{} }
// speech-only vowelization: Arabic TTS reads undiacritized colloquial words with MSA phonology (خش->"khash").
// Vowelized forms are applied to the SPOKEN text only; on-screen strings stay clean.
const AR_TTS=(()=>{const P=[['كاميرا سرعة أمامك','كَامِيرَا سُرْعَة قُدَّامَك'],['خد بالك','خُد بَالَك'],['على طول','عَلى طُول'],['يلا بينا','يَلَّا بِينَا'],['بالسلامة','بِالسَّلَامَة'],['هيتغير','هَيْتِغَيَّر'],['النزلة','النِّزْلَة'],['الطلعة','الطُّلْعَة'],['الكوبري','الكُبْرِي'],['التفرعة','التَّفْرِعَة'],['المحطة','المَحَطَّة'],['المخرج','المَخْرَج'],['السرعة','السُّرْعَة'],['المسموحة','المَسْمُوحَة'],['الطريق','الطَّرِيق'],['الدوّار','الدُّوَّار'],['الحارة','الحَارَة'],['الشمال','الشِّمَال'],['اليمين','اليِمِين'],['بيانات','بَيَانَات'],['خليك','خَلِّيك'],['كمّل','كَمِّل'],['اطلع','اِطْلَع'],['انزل','اِنْزِل'],['ادخل','اِدْخُل'],['وخد','وَخُد'],['خش','خُشّ'],['يمين','يِمِين'],['شمال','شِمَال'],['ميّل','مَيِّل'],['شوية','شُوَيَّة'],['جامد','جَامِد'],['عند','عِنْد'],['قفلة','قَفْلَة'],['قدامك','قُدَّامِك'],['ناحية','نَاحِيَة'],['حارات','حَارَات'],['حارة','حَارَة'],['وصلت','وِصِلْت'],['عدّيت','عِدِّيت'],['اتجاه','اِتِّجَاه'],['مفيش','مَفِيش'],['مخرج','مَخْرَج'],['لوحده','لُوَحْدُه'],['الأول','الأَوَّل'],['الثاني','التَّانِي'],['الثالث','التَّالِت'],['الرابع','الرَّابِع'],['الخامس','الخَامِس'],['على','عَلَى'],['آخر','آخِر'],['مش','مِش'],['بس','بَس'],['في','فِي']];
  return P.map(([a,b])=>[new RegExp('(?<![\\u0621-\\u064A])'+a+'(?![\\u0621-\\u064A])','g'),b]);})();
function arSpoken(text){ let s=String(text); for(const [re,rp] of AR_TTS) s=s.replace(re,rp); return s; }
// v1.1.51: bundled Orus clips (Arabic only). Phone TTS stays the fallback for anything without a clip or if a clip fails to play.
const CLIPS=new Set('accident,alt_ask,alt_found,arrived,arriving,axis_road,breakdown,bump,cam_ahead_soon,cam_limit_100,cam_limit_120,cam_limit_60,cam_limit_80,closure,desert_road,dest_left,dest_right,down_left,down_right,exit_1,exit_2,exit_3,exit_4,exit_5,exit_generic,flood,fork_left,fork_right,go_start,gps_found,gps_lost,gps_none,gps_off,gps_waiting,keep_left,keep_right,lane_change,lane_left,lane_middle,lane_right,light_out,main_road,merge,nav_end,net_back,no_internet,off_route,official_notice,other_report,over_limit,police,pothole,ramp_bridge_down,ramp_bridge_up,ramp_down,ramp_left,ramp_right,ramp_up,rb_1,rb_2,rb_3,rb_4,rb_5,rb_6,rb_exit,ready_left,ready_right,ready_straight,ready_uturn,report_sent,report_undone,reroute_fail,reroute_ok,reroute_wait,ring_road,road_closed_now,road_works,roundabout,route_unchanged,service_road,sharp_left,sharp_right,side_left,side_right,sim_mode,slight_left,slight_right,slow_down,sound_off,sound_on,speed_cam,speed_off,speed_on,stop_added,stop_reached,straight,then_left,then_right,toll_road,traffic_ahead,traffic_heavy,tunnel,turn_left,turn_right,under_bridge,user_report,uturn'.split(','));
try{ (window.ROAD_IDS||[]).forEach(i=>CLIPS.add('road_'+i)); CLIPS.add('lead_continue'); }catch(e){}
const roadId=st=>{ try{ return st&&st.name&&window.roadMatch?window.roadMatch(st.name):null; }catch(e){ return null; } };
const CLIP_KIND={left:'turn_left',right:'turn_right',slight_left:'slight_left',slight_right:'slight_right',sharp_left:'sharp_left',sharp_right:'sharp_right',straight:'straight',uturn:'uturn',roundabout:'roundabout',onramp:'ramp_up',exit:'ramp_down',fork_left:'fork_left',fork_right:'fork_right',merge:'merge'};
const SIDE_RE=/دخلة|جانبي|خدمة|\bservice\b/i;
const READY_KIND={left:'ready_left',right:'ready_right',slight_left:'ready_left',slight_right:'ready_right',sharp_left:'ready_left',sharp_right:'ready_right',straight:'ready_straight',uturn:'ready_uturn'};
// which clip announces this step (v1.1.53, v1.1.54 adds keep_, side_, exit_generic, arriving: roundabout exit number, ramp side, bridge ramp, exit number, fork side, merge)
function clipFor(step,stage){
  if(lang!=='ar') return null; const kind=voiceKind(step), m=step.maneuver, mod=m.modifier||'';
  if(kind==='arrive') return stage==='B'?null:'arriving';
  if(stage==='B'){ if(kind==='fork_left'||kind==='fork_right') return kind==='fork_left'?'keep_left':'keep_right'; return READY_KIND[kind]&&CLIPS.has(READY_KIND[kind])?READY_KIND[kind]:null; }
  let id=null;
  if(kind==='roundabout'){ const e=+m.exit; id=(e>=1&&e<=6&&CLIPS.has('rb_'+e))?'rb_'+e:'roundabout'; }
  else if(kind==='onramp'){ id=isBridgey(step)?'ramp_bridge_up':/right/.test(mod)?'ramp_right':/left/.test(mod)?'ramp_left':'ramp_up'; }
  else if(kind==='exit'){ const ex=String(step.exits||'').trim(); id=/^[1-5]$/.test(ex)?'exit_'+ex:ex?'exit_generic':isBridgey(step)?'ramp_bridge_down':/right/.test(mod)?'down_right':/left/.test(mod)?'down_left':(m.type==='exit'?'exit_generic':'ramp_down'); }
  else if(/^(slight_|sharp_)?(left|right)$/.test(kind)&&SIDE_RE.test(step.name||'')&&!/sharp|uturn/.test(kind)) id='side_'+(/left/.test(kind)?'left':'right');
  else id=CLIP_KIND[kind]||null;
  if(id==='straight'&&stage!=='B'&&CLIPS.has('lead_continue')&&(roadId(step)||(/[\u0600-\u06FF]/.test(step.name||'')&&!roadClass(step)&&!/^[\d\s\u0660-\u0669]+$/.test(step.name)))) id='lead_continue';
  return id&&CLIPS.has(id)?id:(CLIP_KIND[kind]&&CLIPS.has(CLIP_KIND[kind])?CLIP_KIND[kind]:null); }
let clipEl=null; window.__clipLog=[];
let clipQ=[],clipBusy=0; const infoAt={};
function clipNext(){ clipBusy=0; let x; while((x=clipQ.shift())){ if(Date.now()-x.t<9000){ if(x.tts){ clipQ=[]; speak(x.tts,true); return; } _playClip(x.id); return; } } }
function _playClip(id,fb){
  try{ ttsStop(); if(!clipEl) clipEl=new Audio(); clipEl.onended=clipNext; clipEl.src='voice/'+id+'.mp3'; clipBusy=Date.now(); window.__clipLog.push(id); (window.__clipT=window.__clipT||[]).push(id+'@'+(Date.now()%100000));
    const pr=clipEl.play(); if(pr&&pr.catch) pr.catch(e=>{ if(e&&e.name==='AbortError') return; window.__clipLog.push('FAIL:'+id); if(fb) speak(fb,true); clipNext(); });
    return true; }catch(e){ return false; } }
function playClip(id,fallbackText,force){
  if(!CLIPS.has(id)) return false; if(!S.voice&&!force) return true; if(lang!=='ar') return false;
  clipQ=[]; return _playClip(id,fallbackText); }
// v1.1.54: follow-up clip, plays after the current clip ends (never cuts a turn command); stale ones (>9 s) are dropped
function playAfter(id){ if(!CLIPS.has(id)||!S.voice||lang!=='ar') return;
  if(clipBusy&&Date.now()-clipBusy<7000){ if(clipQ.length<2) clipQ.push({id,t:Date.now()}); setTimeout(()=>{ if(clipQ.length&&clipBusy&&Date.now()-clipBusy>=6900) clipNext(); },7100); }
  else _playClip(id); }
function ttsAfter(text){ if(!S.voice||lang!=='ar') return; if(clipBusy&&Date.now()-clipBusy<7000){ if(clipQ.length<2) clipQ.push({tts:text,t:Date.now()}); setTimeout(()=>{ if(clipQ.length&&clipBusy&&Date.now()-clipBusy>=6900) clipNext(); },7100); } else speak(text,true); }
function roadOk(n,rid,at){ n.roadSeen=n.roadSeen||{}; const l=n.roadSeen[rid]; if(l==null||Math.abs(at-l)>5000){ n.roadSeen[rid]=at; return true; } return false; }
function info(id,gap){ const now=Date.now(); if(now-(infoAt[id]||0)<(gap||60000)) return; infoAt[id]=now; playAfter(id); }
// road class from the road name (Arabic or the English names TomTom returns)
const RC_LIST=[['tunnel',/نفق|tunnel/i],['under_bridge',/تحت (ال)?كوبري|under ?(the )?bridge/i],['ring_road',/الدائري|dorry|\bring ?r(oa)?d/i],['axis_road',/محور|\baxis\b|corridor|mehwar|mehwer/i],['desert_road',/صحراوي|desert/i],['service_road',/خدمة|جانبي|\bservice\b/i]];
function roadClass(st){ if(!st) return null; const nm=[st.name,st.ref].join(' '); for(const [k,re] of RC_LIST) if(re.test(nm)) return k; return null; }
const destSide=st=>{ const m=st.maneuver||{}; return m.destSide||(/^(left|right)$/.test(m.modifier||'')?m.modifier:''); };
function afterClips(tag,next){ const r=S.route, st=r._steps[next], pv=r._steps[next-1], k=voiceKind(st);
  if(tag==='A'){ if(k==='arrive'){ const sd=destSide(st); if(sd) playAfter('dest_'+sd); return; }
    const rid=roadId(st), pid=roadId(pv), n=S.nav||{};
    if(rid){ if(rid!==pid&&roadOk(n,rid,st._at||0)) playAfter('road_'+rid); return; }
    const c=roadClass(st), pc=roadClass(pv);
    if(c&&c!==pc) playAfter(c); else if(!c&&pc==='service_road') playAfter('main_road');
    else if(!c&&st.name&&st.name!==pv.name&&/[\u0600-\u06FF]/.test(st.name)&&!/^[\d\s\u0660-\u0669]+$/.test(st.name)) ttsAfter('على '+st.name); }
  else if(tag==='C'){ const s2=r._steps[next+1]; if(s2&&s2._at-st._at<200){ const k2=voiceKind(s2); if(/^(slight_|sharp_)?(left|right)$/.test(k2)) playAfter('then_'+(/left/.test(k2)?'left':'right')); } } }
const TOLLBAD=/طيار|الكابتن|الإقلاع|الاقلاع|مطار|الشهيد|captain|airport|takeoff/i;
function tollAt(pos){ if(!TOLLS||!TOLLGRID) return null; const cx=Math.floor(pos[0]/0.01), cy=Math.floor(pos[1]/0.01);
  for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++){ const a=TOLLGRID.get((cx+dx)+','+(cy+dy)); if(!a) continue; for(const [wi,si] of a){ const w=TOLLS.ways[wi][1]; if(projSeg(pos,w[si],w[si+1]).d<=25) return TOLLS.ways[wi][0]||' '; } } return null; }
function eventClips(n,r,pos,curAlong,speed,sim){
  const now=Date.now();
  if(!sim){ if(n.lost){ n.lost=0; info('gps_found',5000); } n.lastFixAt=now; n.rawSpd=speed||0; }
  if(TOLLGRID&&(!n._tT||now-n._tT>1500)){ n._tT=now; const h=tollAt(pos); const inT=h!==null&&!TOLLBAD.test(h); if(inT&&!n._toll&&tollInfo(r)&&tollInfo(r).on) info('toll_road',600000); n._toll=inT; }
  if(S.live&&S.live.corridors&&(!n._trT||now-n._trT>4000)){ n._trT=now; n.trF=n.trF||{}; const here=corridorAt(pos[0],pos[1]);
    for(const d of [500,1000,1800]){ const p=pointAt(r,Math.min(r._len,curAlong+d)); const c=corridorAt(p[0],p[1]); if(!c||(here&&here.id===c.id)||n.trF[c.id]) continue;
      const clip=c.closed?'road_closed_now':(c.ratio!=null&&c.ratio<0.5)?'traffic_heavy':(c.ratio!=null&&c.ratio<0.8)?'traffic_ahead':null; if(clip){ n.trF[c.id]=1; info(clip,20000); break; } } } }
function speak(text,noClip){
  if(!S.voice) return;
  try{ if(lang==='ar'){ text=String(text).replace(/(\d) م(?![\u0600-\u06FF])/g,'$1 متر').replace(/(\d) كم(?![\u0600-\u06FF])/g,'$1 كيلومتر'); text=arSpoken(text); }
    const L=lang==='ar'?'ar-EG':'en-US';
    const n=ttsNative();
    if(n){ n.speak({text:String(text),lang:L,rate:1.0,pitch:1.0,volume:1.0,queueStrategy:0}).catch(()=>webSpeak(text,L)); return; }
    webSpeak(text,L);
  }catch{}
}

// ---------- navigation engine ----------
function startNav(simulated){
  if(!S.route) return toast(t('noroute')); const r=S.route;
  S.nav={simulated,along:0,stepIdx:0,fired:{},evFired:{},lastFix:null,speed:simulated?16.7:0,off:0,mult:1,progIdx:0};
  document.body.classList.add('nav'); if(window.__sheetReset) __sheetReset(); set3d(false); setTimeout(placeCats,0); if(window.__backSched) __backSched(); $('hud').hidden=false; $('stopBtn').hidden=false; $('rerBtn').hidden=false; $('goBtn').hidden=true; $('simBtn').hidden=true; $('backRouteBtn').hidden=true; $('simctl').hidden=!simulated;
  setBanner(); $('card').hidden=true; saveTrip();
  camApply({center:r.geometry.coordinates[0],bearing:0,zoom:16.5,pitch:55},simulated);
  requestWake(); initBeep(); renderQR(); $('speedo').hidden=false; $('spdv').textContent='0'; $('spdl').textContent='—';
  if(simulated){ S.nav.pos=r.geometry.coordinates[0].slice(); S.nav.timer=setInterval(simTick,200); }
  else startGps();
  for(const k in infoAt) delete infoAt[k];
  { const g0=instruction(r._steps[0]).main; if(!playClip('go_start',g0)) speak(g0); }
  if(simulated) playAfter('sim_mode');
  else S.nav.lostT=setInterval(()=>{ const n=S.nav; if(!n||!n.lastFixAt||n.lost) return; if(Date.now()-n.lastFixAt>20000&&(n.rawSpd||0)>2){ n.lost=1; info('gps_lost',120000); } },4000);
}
function setBanner(){ $('hudAlert').hidden=false; $('hudAlert').className=''; $('hudAlert').textContent=S.nav.simulated?t('simBanner'):t('gpsBanner'); $('hudAlert').style.background=S.nav.simulated?'#7a6a2a':'#6b4a00'; }
function set3d(on){ try{ const st=map.getStyle(); (st.layers||[]).forEach(l=>{ if(l.type==='fill-extrusion') map.setLayoutProperty(l.id,'visibility',on?'visible':'none'); }); }catch{} }
function stopNav(){
  const n=S.nav; if(!n) return;
  try{ clearInterval(n.timer); clearInterval(n.lostT); }catch{} try{ stopGps(); }catch{} S.nav=null;
  ttsStop();
  document.body.classList.remove('nav'); set3d(true); setTimeout(placeCats,0); setTimeout(placeFabs,50); $('speedo').hidden=true; $('hud').hidden=true; $('stopBtn').hidden=true; $('rerBtn').hidden=true; $('goBtn').hidden=false; $('simBtn').hidden=false; $('backRouteBtn').hidden=false; $('simctl').hidden=true;
  try{ map.easeTo({pitch:0,bearing:0,zoom:Math.min(map.getZoom(),11),duration:600}); }catch{} try{ releaseWake(); }catch{} if(!S.meLive&&S.from&&mapReady) setMe(S.from,0); saveTrip(); if(window.__backSched) __backSched();
}
function simTick(){
  const n=S.nav,r=S.route; if(!n) return; n.along+=n.speed*0.2*n.mult; const total=r._len;
  if(n.along>=total){ n.along=total; }
  const pos=pointAt(r,n.along); n.speed=16.7; onFix(pos,16.7,true); if(n.along>=total&&!n.endT) n.endT=setTimeout(stopNav,2500);
}
function pointAt(r,a){const g=r.geometry.coordinates,c=r._cum;let i=1;while(i<c.length-1&&c[i]<a)i++;const f=(a-c[i-1])/((c[i]-c[i-1])||1);return [g[i-1][0]+(g[i][0]-g[i-1][0])*f,g[i-1][1]+(g[i][1]-g[i-1][1])*f,i];}
let geoWatch=null,capGeo=null,geoNative=false;
const NG=()=>{ try{ const C=window.Capacitor; if(!(C&&C.isNativePlatform&&C.isNativePlatform())) return null; if(!window.__geoPlug) window.__geoPlug=(C.Plugins&&C.Plugins.Geolocation)||C.registerPlugin('Geolocation'); return window.__geoPlug; }catch(e){ return null; } };
function gpsDiag(e){ setTimeout(placeCats,50); const m=e&&(e.message||e.code)||''; $('hudInstr').textContent=t('gpsNone')+(m?' ('+m+')':''); }
async function nativePerm(g){ try{ let p=await g.checkPermissions(); if(p.location!=='granted'&&p.coarseLocation!=='granted'){ p=await g.requestPermissions({permissions:['location','coarseLocation']}); } return (p.location==='granted'||p.coarseLocation==='granted')?'granted':'denied'; }catch(e){ startGps._err=e; return /not enabled/i.test(e&&(e.message||e.code)||'')?'services':'error'; } }
async function openLocSettings(){ try{ const C=window.Capacitor; if(C&&C.isNativePlatform&&C.isNativePlatform()) await C.registerPlugin('AppSettings').openLocationSettings(); else toast(t('locNativeOnly'),3000); }catch(e){ toast((lang==='ar'?'تعذر فتح الإعدادات: ':'Could not open settings: ')+(e&&e.message||''),4000); } }
function startGps(){
  $('hudInstr').textContent=t('waitingGps'); info('gps_waiting',5000);
  const onPos=p=>onFix([p.coords.longitude,p.coords.latitude],p.coords.speed>0?p.coords.speed:null,false);
  clearTimeout(startGps._w); startGps._w=setTimeout(()=>{ if(S.nav&&!S.nav.lastFix){ gpsDiag(startGps._err); diagToast(t('gpsNone'),'no fix in 25s'); info('gps_none',60000); } },25000);
  const g=NG();
  if(g){ geoNative=true; (async()=>{
    const pr=await nativePerm(g); if(pr!=='granted'){ startGps._err=startGps._err||{message:pr}; gpsDiag(startGps._err); if(pr==='services') diagToast(t('gpsServices'),'services:off'); else openLocFix(); if(pr==='services'||pr==='denied') info('gps_off',60000); return; }
    let got=false; const ok=p=>{ got=true; clearTimeout(startGps._w); onPos(p); };
    // quick network / last-known fix first
    g.getCurrentPosition({enableHighAccuracy:false,timeout:10000,maximumAge:120000}).then(p=>{ if(!got&&S.nav&&!S.nav.simulated) onPos(p); }).catch(e=>{ startGps._err=e; });
    let hi=true; const begin=async()=>{ if(geoWatch!=null){ try{ await g.clearWatch({id:geoWatch}); }catch{} geoWatch=null; }
      try{ const id=await g.watchPosition({enableHighAccuracy:hi,timeout:hi?15000:30000,maximumAge:hi?1000:15000},(p,err)=>{ if(err||!p){ startGps._err=err; if(hi&&S.nav&&!S.nav.lastFix){ hi=false; begin(); } return; } ok(p); }); geoWatch=id; }catch(e){ startGps._err=e; gpsDiag(e); } };
    begin(); })();
    return; }
  geoNative=false;
  const err=e=>{ startGps._err=e; if(e&&e.code===1){ openLocFix(); info('gps_off',60000); } else diagToast(t('gpsSlow'),'web:err'+(e&&e.code||'?')); };
  if(navigator.geolocation){
    const gg=navigator.geolocation; let hi=true, got=false;
    const ok=p=>{got=true; clearTimeout(startGps._w); onPos(p);};
    gg.getCurrentPosition(p=>{ if(!got&&S.nav&&!S.nav.simulated) onPos(p); },()=>{},{enableHighAccuracy:false,maximumAge:120000,timeout:8000});
    const begin=()=>{ if(geoWatch!=null) try{gg.clearWatch(geoWatch);}catch{}
      geoWatch=gg.watchPosition(ok,e=>{ if(e&&e.code===1){err(e);return;} if(hi){hi=false;begin();toast(t('gpsSlow'),3500);} else err(e); },{enableHighAccuracy:hi,maximumAge:hi?1000:15000,timeout:hi?12000:30000}); };
    begin();
  } else err();
}
function stopGps(){ clearTimeout(startGps._w); try{ if(geoNative&&geoWatch!=null) NG().clearWatch({id:geoWatch}); else if(geoWatch!=null) navigator.geolocation.clearWatch(geoWatch);}catch{} geoWatch=null; }
let wakeLock=null; async function requestWake(){try{wakeLock=await navigator.wakeLock.request('screen');}catch{}} function releaseWake(){try{wakeLock&&wakeLock.release();}catch{} wakeLock=null;}

// ---- voice guidance: 3-stage cadence (~200m / ~100m / at maneuver), varied playful tone, no immediate repeats ----
function voiceKind(step){ const m=step.maneuver, ty=m.type, mod=m.modifier||'';
  if(ty==='arrive') return 'arrive';
  if(ty==='roundabout'||ty==='rotunda') return 'roundabout';
  if(ty==='off ramp'||ty==='exit') return 'exit';
  if(ty==='on ramp') return 'onramp';
  if(ty==='merge') return 'merge';
  if(ty==='fork') return /left/.test(mod)?'fork_left':'fork_right';
  if(/uturn/.test(mod)) return 'uturn';
  if(/sharp/.test(mod)) return /left/.test(mod)?'sharp_left':'sharp_right';
  if(/slight/.test(mod)) return /left/.test(mod)?'slight_left':'slight_right';
  if(ty==='turn'||ty==='end of road'||ty==='continue'||ty==='new name'){ if(/left/.test(mod)) return 'left'; if(/right/.test(mod)) return 'right'; return 'straight'; }
  return 'straight'; }
function vpick(arr,key){ // random with no immediate repeat
  if(!arr||!arr.length) return '';
  if(arr.length===1) return arr[0];
  const last=vpick._l&&vpick._l[key]; let x=Math.floor(Math.random()*arr.length); if(x===last) x=(x+1)%arr.length;
  vpick._l=vpick._l||{}; vpick._l[key]=x; return arr[x]; }
function voiceLine(stage,step,toMan,name){
  const V=VOICE[lang]||VOICE.en, kind=voiceKind(step), act=V.act[kind]||V.act.straight;
  if(kind==='arrive'&&stage==='C') return vpick(V.Carrive,'Ca');
  const w=name?(lang==='ar'?` على ${name}`:` onto ${name}`):'';
  const d=fmtDist(Math.max(0,toMan));
  const tpl=stage==='A'?vpick(V.A,'A'):stage==='B'?vpick(V.B,'B'):vpick(V.C,'C');
  let line=tpl.replace('{d}',d).replace('{a}',act.a).replace('{s}',act.s).replace('{i}',act.i).replace('{w}',w);
  if(kind==='roundabout'&&step.maneuver.exit&&lang==='ar'){ const ords=['','الأول','التاني','التالت','الرابع','الخامس']; const o=ords[step.maneuver.exit]||('رقم '+step.maneuver.exit); if(stage!=='B') line+=` وخد المخرج ${o}`; }
  if(kind==='roundabout'&&step.maneuver.exit&&lang!=='ar'&&stage!=='B') line+=`, take exit ${step.maneuver.exit}`;
  return line; }
// camera apply that cannot silently drop: sim uses jumpTo (deterministic); GPS uses easeTo with a watchdog
// that forces the target if the animation did not materialize (observed: some devices never apply pitch/zoom).

// v1.1.60: camera zoom. Approach = staged zoom (ZOOM1/ZOOM2, speed-aware). Ramp-type maneuvers (entry, exit, fork, merge, bridge ramp)
// add a very close stage RAMPZ, distance-based (RAMP_PRE m before), held through the maneuver and RAMP_POST m after, then eased back.
const RAMPZ=19.4, RAMP_PRE=70, RAMP_POST=150, ZOUT_STEP=0.5;
const RAMP_KINDS=['exit','onramp','merge','fork_left','fork_right'];
function isRampStep(st){ if(!st) return false; const m=st.maneuver||{}; if(m.ramp) return true; let k=''; try{ k=voiceKind(st); }catch{}
  if(RAMP_KINDS.includes(k)) return true; return !/^(depart|arrive|continue|new name|notification)$/.test(m.type||'')&&/كوبري|كبري|طلع|flyover|bridge|ramp/i.test(st.name||''); }
function zoomFor(n,nstep,toMan,along,vEff,dpTy,tMan){
  if(!dpTy&&nstep&&nstep.maneuver&&nstep.maneuver.ramp&&nstep.maneuver.type!=='arrive'&&nstep.maneuver.type!=='depart') dpTy=true; // entry onto a motorway arrives as a 'new name' step: still a decision point for the camera
  let camZ=16.5;
  if(dpTy&&(tMan<=16||toMan<=300)) camZ=ZOOM1;
  if(dpTy&&(tMan<=6.5||toMan<=120)) camZ=ZOOM2;
  // hysteresis: keep the current zoom stage until clearly outside its window (no flip-flop at the boundary)
  if(n._zLvl&&dpTy){ if(n._zLvl===ZOOM2&&(tMan<=10||toMan<=180)) camZ=Math.max(camZ,ZOOM2); else if(n._zLvl===ZOOM1&&(tMan<=24||toMan<=440)) camZ=Math.max(camZ,ZOOM1); }
  n._zLvl=(camZ===ZOOM1||camZ===ZOOM2)?camZ:null;
  // ramp stage: close zoom from RAMP_PRE m before the ramp-type maneuver, kept RAMP_POST m after it
  if(dpTy&&isRampStep(nstep)&&toMan<=RAMP_PRE){ camZ=RAMPZ; n._rampEnd=(nstep._at||0)+RAMP_POST; }
  else if(n._rampEnd!=null){ if(along<=n._rampEnd) camZ=Math.max(camZ,RAMPZ); else n._rampEnd=null; }
  // ease back out gradually instead of snapping
  if(n._lastZ!=null&&camZ<n._lastZ) camZ=Math.max(camZ,n._lastZ-ZOUT_STEP);
  n._lastZ=camZ; return camZ; }
function camApply(o,sim){
  try{
    camApply._t=o;
    if(sim||(camApply._broken)){ map.jumpTo({center:o.center,bearing:o.bearing,zoom:o.zoom,pitch:o.pitch}); return; }
    map.easeTo({center:o.center,bearing:o.bearing,zoom:o.zoom,pitch:o.pitch,duration:450,easing:x=>x});
    // self-healing watchdog: an interval (not a per-call timeout that constant fixes would keep resetting).
    // If the map stays off the latest target (animation dropped/converging too slowly), jumpTo the target;
    // after 3 consecutive corrections the device can't animate -> jumpTo permanently.
    if(!camApply._w) camApply._w=setInterval(()=>{ try{
      const T=camApply._t; if(!T) return;
      if(Math.abs(map.getPitch()-T.pitch)>4||Math.abs(map.getZoom()-T.zoom)>0.25){ if(++camApply._bad>=3) camApply._broken=true; map.jumpTo({center:T.center,bearing:T.bearing,zoom:T.zoom,pitch:T.pitch}); }
      else camApply._bad=0;
    }catch{} },1600);
  }catch{}
}
function onFix(pos,speed,sim){
  const n=S.nav,r=S.route; if(!n) return;
  const prevFix=n.lastFix; n.lastFix=pos; if(!sim&&!prevFix) info('gps_found',5000); if(speed!=null) n.speed=Math.max(speed,2);
  if(!n._sv||Date.now()-n._sv>15000){ n._sv=Date.now(); saveTrip(); }
  const mb=prevFix?bearing(prevFix,pos):(n.mb||0); n.mb=mb; if(!sim){ S.me=pos; S.meLive=true; } setMe(pos,mb);
  const s=snap(r,pos,Math.max(0,(n.progIdx||0)-3)); n.progIdx=s.i||0;
  if(!sim){ if(s.d>120){ if(++n.off>=3){ n.off=0; toast(t('offRoute')); { const ot=vpick((VOICE[lang]||VOICE.en).offroute,'offr'); if(!playClip('off_route',ot)) speak(ot,true); } S.from=pos; reroute(pos); return; } } else n.off=0; n.along=s.along; }
  const along=sim?n.along*r._scale:s.along*r._scale; // metres along OSRM distance
  navExtras(n,r,pos,sim?n.along:s.along,speed,sim); eventClips(n,r,pos,sim?n.along:s.along,speed,sim);
  // current step
  let idx=0; for(let i=0;i<r._steps.length;i++){ if(r._steps[i]._at<=along+1) idx=i; } const next=Math.min(idx+1,r._steps.length-1);
  n.stepIdx=idx; const nstep=r._steps[next], toMan=Math.max(0,(nstep._at||r.distance)-along);
  // decision-point auto-zoom: ANY maneuver ahead (turn, ramp, fork, roundabout, exit) -> staged zoom-in, restore after.
  // Triggered by time-to-maneuver at effective speed (sim multiplier included), so it works at x4/x10 sim and on highways.
  const dpTy=!/^(depart|arrive|continue|new name|notification)$/.test(nstep.maneuver.type);
  const vEff=Math.max(2,(n.speed||13)*(sim?(n.mult||1):1));
  const tMan=toMan/vEff;
  const camZ=zoomFor(n,nstep,toMan,along,vEff,dpTy,tMan); n.camZ=camZ;
  const brg=prevFix?bearing(prevFix,pos):bearing(...[pos,pointAt(r,Math.min(r._len,n.along+30))]);
  if(sim||prevFix) camApply({center:pos,bearing:brg,zoom:camZ,pitch:55},sim);
  const ins=instruction(nstep,r._steps[next-1]);
  $('hudIcon').textContent=ins.icon; $('hudDist').textContent=fmtDist(toMan); $('hudInstr').textContent=ins.main; $('hudLane').textContent=ins.lane;
  const kindN=voiceKind(nstep), cidAC=clipFor(nstep,'A'), cidB=clipFor(nstep,'B'), lnB=(laneInfo(r._steps[next-1])||{}).side;
  const fire=(tag,txt)=>{const k=next+':'+tag; if(!n.fired[k]){n.fired[k]=1; if(tag==='B'&&n.lastA&&Date.now()-n.lastA<4500) return; if(tag==='A') n.lastA=Date.now();
    if(lang==='ar'&&cidAC){ if(tag==='B'){ const lid=lnB?{L:'lane_left',R:'lane_right',M:'lane_middle'}[lnB]:null; const bid=(lid&&CLIPS.has(lid))?lid:cidB; if(bid) playClip(bid,null); return; } if(kindN==='arrive'&&tag==='C') return; if(playClip(cidAC,txt)){ afterClips(tag,next); return; } }
    speak(txt,true);}};
  // 3-stage voice cadence: ~200m announce, ~100m get-ready, at-maneuver command (speed-scaled, works at sim x4/x10)
  const dA=Math.max(210,vEff*12), dB=Math.max(110,vEff*6), dC=Math.max(30,vEff*1.4);
  if(toMan<=dA) fire('A',voiceLine('A',nstep,toMan,nstep.name));
  if(toMan<=dB) fire('B',voiceLine('B',nstep,toMan,nstep.name));
  if(toMan<=dC) fire('C',voiceLine('C',nstep,toMan,nstep.name));
  // closure alerts ahead on the route (warning only, no rerouting)
  if(r._hits){ for(const h of r._hits){ const dd=h.along-along; if(dd<-30||dd>2000) continue; const tag=dd>1200?'a':dd>500?'b':'c'; const k=h.e.id+tag; if(n.evFired[k]) continue; n.evFired[k]=1;
      const title=h.e.source==='official'?(lang==='ar'?h.e.title_ar||h.e.title_en:h.e.title_en||h.e.title_ar):t('kind_'+h.e.kind);
      const label=`${h.e.source==='official'?t('officialNotice'):t('userReport')}${h.e.demo?' ('+t('demoSample')+')':''}`;
      const al=$('hudAlert'); al.hidden=false; al.className=h.e.source==='official'?'official':''; al.style.background=''; al.textContent=`⚑ ${t('closureAhead')} ${fmtDist(Math.max(dd,0))} · ${label}: ${title}. ${t('noReroute')}.`;
      { const kc={bump:'bump',pothole:'pothole',breakdown:'breakdown',light:'light_out',closure:'closure',accident:'accident',police:'police',works:'road_works',flood:'flood',other:'other_report'}[h.e.kind]; const cl=(kc&&CLIPS.has(kc))?kc:(h.e.source==='official'?'official_notice':'user_report'); const st=`${t('closureAhead')} ${t('ahead')} ${fmtDist(Math.max(dd,0))}. ${label}. ${t('noReroute')}.`; if(!playClip(cl,st)) speak(st); else if(h.e.kind==='closure'&&tag==='c') playAfter('route_unchanged'); } clearTimeout(n.alT); n.alT=setTimeout(()=>{if(S.nav)setBanner();},9000); } }
  if(along>=r.distance-25&&!n.done){ n.done=1; if(!playClip('arrived',t('arrive'))) speak(t('arrive')); $('hudInstr').textContent=t('arrive'); $('hudIcon').textContent='🏁'; if(!sim) setTimeout(stopNav,4000); }
}
async function reroute(from){ playAfter('reroute_wait'); try{ const rs=(await fetchRoutes(from,S.to)).map(prepRoute).map(r=>applyCongestion(r)); rankRoutes(rs); rs.forEach(r=>r._hits=routeEvents(r)); S.routes=rs; const n=S.nav; S.route=rs[0]; n.fired={};n.evFired={};n.progIdx=0;n.along=0; map.getSource('route').setData(routeColored(rs[0])); if(n){ const rt=vpick((VOICE[lang]||VOICE.en).rerouteok,'rok'); if(CLIPS.has('reroute_ok')&&lang==='ar'&&S.voice) playAfter('reroute_ok'); else speak(rt); } }catch{ toast(t('noroute')); playAfter('reroute_fail'); } }

// ---------- mid-trip reroute ----------
function bearingDeg(a,b){ const la1=rad(a[1]),la2=rad(b[1]),dl=rad(b[0]-a[0]); const y=Math.sin(dl)*Math.cos(la2), x=Math.cos(la1)*Math.sin(la2)-Math.sin(la1)*Math.cos(la2)*Math.cos(dl); return (Math.atan2(y,x)*180/Math.PI+360)%360; }
function destPt(p,brg,m){ const d=m/6371000,th=rad(brg),la1=rad(p[1]),lo1=rad(p[0]); const la2=Math.asin(Math.sin(la1)*Math.cos(d)+Math.cos(la1)*Math.sin(d)*Math.cos(th)); const lo2=lo1+Math.atan2(Math.sin(th)*Math.sin(d)*Math.cos(la1),Math.cos(d)-Math.sin(la1)*Math.sin(la2)); return [lo2*180/Math.PI,la2*180/Math.PI]; }
function ptAhead(route,from,dAhead){ // point on the route ~dAhead meters ahead of the nearest point to `from`
  const cs=route.geometry.coordinates; let bi=0,bd=1e18;
  for(let i=0;i<cs.length;i++){ const d=hav(from,cs[i]); if(d<bd){bd=d;bi=i;} }
  let acc=0;
  for(let i=bi;i<cs.length-1;i++){ const seg=hav(cs[i],cs[i+1]); if(acc+seg>=dAhead){ const f=(dAhead-acc)/seg; return [cs[i][0]+(cs[i+1][0]-cs[i][0])*f, cs[i][1]+(cs[i+1][1]-cs[i][1])*f, i]; } acc+=seg; }
  return null;
}
function passesNear(route,pt,maxM){ const cs=route.geometry.coordinates; for(let i=0;i<cs.length;i++){ if(hav(cs[i],pt)<maxM) return true; } return false; }
async function fetchRoutesVia(from,via,to){
  const u=`${CFG.ROUTER_URL}/route/v1/driving/${from[0]},${from[1]};${via[0]},${via[1]};${to[0]},${to[1]}?steps=true&overview=full&geometries=geojson&alternatives=3`;
  const r=await fetchT(u,null,20000); const j=await r.json(); if(j.code!=='Ok') throw new Error(j.code); return j.routes;
}
function applyNavRoutes(rs){ S.routes=rs; S.route=rs[0]; const n=S.nav; if(n){ n.fired={};n.evFired={};n.progIdx=0;n.along=0; } map.getSource('route').setData(routeColored(rs[0])); map.getSource('route-alt').setData({type:'FeatureCollection',features:rs.slice(1).map(r=>({type:'Feature',geometry:r.geometry}))}); }
async function avoidAhead(){
  const pos=S.nav&&S.nav.lastFix; if(!S.nav||!pos||!S.route){ toast(t('noroute')); return; }
  toast(t('routing'),2500); playAfter('reroute_wait');
  const ahead=ptAhead(S.route,pos,1500);
  if(!ahead){ reroute(pos); return; } // closer to the destination than the detour distance: just recompute
  const cs=S.route.geometry.coordinates, i=ahead[2], brg=bearingDeg(cs[i],cs[Math.min(i+1,cs.length-1)]);
  const all=[];
  for(const via of [destPt(ahead,brg+90,2200),destPt(ahead,brg-90,2200)]){
    try{ const rs=(await fetchRoutesVia(pos,via,S.to)).map(prepRoute); rs.forEach(r=>r._hits=routeEvents(r)); all.push(...rs); }catch(e){}
  }
  const ok=all.filter(r=>!passesNear(r,ahead,180)); ok.forEach(r=>applyCongestion(r)); rankRoutes(ok);
  if(ok.length){ applyNavRoutes(ok); toast(t('rerouteOk'),2500); playClip('reroute_ok',null); }
  else { toast(t('rerouteFail'),5000); playClip('reroute_fail',null); }
}
function openReroute(){
  const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>${t('rerouteTitle')}</h3><p style="font-size:13px">${t('rerouteNote')}</p><button class="btn primary" id="rrAvoid">${t('rerouteAvoid')}</button><button class="btn" id="rrPlain">${t('reroutePlain')}</button><button class="btn" id="rrX">${t('cancel')}</button>`;
  $('rrX').onclick=()=>m.hidden=true;
  $('rrPlain').onclick=()=>{ m.hidden=true; const pos=(S.nav&&S.nav.lastFix)||S.me; if(pos){ toast(t('routing'),2500); reroute(pos); } };
  $('rrAvoid').onclick=()=>{ m.hidden=true; avoidAhead(); };
}
function offerAltMidTrip(){ setTimeout(()=>{ if(!S.nav) return; const m=$('modal'),box=$('modalBox'); m.hidden=false; playAfter('alt_ask');
  box.innerHTML=`<h3>${t('reportSentAlt')}</h3><button class="btn primary" id="faY">${t('findAlt')}</button><button class="btn" id="faN">${t('keepGoing')}</button>`;
  $('faY').onclick=()=>{ m.hidden=true; avoidAhead(); };
  $('faN').onclick=()=>m.hidden=true;
},600); }

// ---------- reports & event cards ----------
function ageText(ms){const m=Math.max(1,Math.round((Date.now()-ms)/60000)); return m<60?`${m} ${t('ago_min')}`:`${Math.round(m/60)} ${t('ago_h')}`;}
function showCard(e){
  if(!e) return; const c=$('card'); const official=e.source==='official';
  const title=official?(lang==='ar'?(e.title_ar||e.title_en):(e.title_en||e.title_ar)):t('kind_'+e.kind);
  let h=`<h4><span class="badge ${official?'official':'user'}">${official?t('officialNotice'):t('userReport')}</span>${e.demo?`<span class="badge demo">${t('demoSample')}</span>`:''}${esc(title)}</h4><div class="meta">`;
  if(official) h+=`${t('until')} ${new Date(e.ends).toLocaleString(lang==='ar'?'ar-EG':'en-GB')}${e.source_date&&e.source_date!=='demo'?' · '+e.source_date:''}`;
  else h+=`${ageText(e.created)} · ${e.confirms||0} ${t('confirms')}${e.note?`<br>${esc(e.note)}`:''}`;
  h+=`</div><div class="row">`;
  if(official) h+=`<button data-a="src">${t('open')}</button>`; else h+=`<button data-a="ok">${t('confirm')}</button><button data-a="gone">${t('gone')}</button><button data-a="flag">${t('flag')}</button><button data-a="block">${t('block')}</button>${e.by==='me'?`<button data-a="del" class="danger">${t('deleteMyReport')}</button>`:''}`;
  h+=`</div>`; c.innerHTML=h; c.hidden=false;
  c.querySelectorAll('button').forEach(b=>b.onclick=()=>cardAction(e,b.dataset.a));
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function cardAction(e,a){
  try{
    if(a==='src'){ if(/^https:\/\//.test(e.source_url||'')) window.open(e.source_url,'_blank','noopener,noreferrer'); return; }
    if(a==='block'){ if(e.by){S.blocked.push(e.by);LS.set('blocked',S.blocked);} $('card').hidden=true; await loadEvents(); toast(t('rated')); return; }
    if(a==='del'){ if(DEMO){ LS.set('demoReports',LS.get('demoReports',[]).filter(r=>r.id!==e.id)); } else { try{ await api('/api/reports/'+encodeURIComponent(e.id),{method:'DELETE'}); }catch{} } $('card').hidden=true; toast(t('deleted')); loadEvents(); return; }
    if(DEMO){ const rs=LS.get('demoReports',[]); const x=rs.find(r=>r.id===e.id); if(x){ if(a==='ok'){x.confirms=(x.confirms||0)+1;x.expires=Math.max(x.expires,Date.now()+2*3600e3);} if(a==='gone'||a==='flag'){ rs.splice(rs.indexOf(x),1);} LS.set('demoReports',rs);} }
    else if(a==='flag') await api('/api/reports/flag',{method:'POST',body:JSON.stringify({id:e.id,device,reason:'user_flag'})});
    else await api('/api/reports/vote',{method:'POST',body:JSON.stringify({id:e.id,device,vote:a==='ok'?'confirm':'gone'})});
    $('card').hidden=true; toast(t('rated')); loadEvents();
  }catch{ toast(t('fail')); }
}
function openReport(){
  const sel=new Set(['closure']); const m=$('modal'), box=$('modalBox'); m.hidden=false;
  const here=(S.nav&&S.nav.lastFix)||S.me||[map.getCenter().lng,map.getCenter().lat];
  const kinds=['closure','accident','police','works','flood','bump','pothole','breakdown','light','other'].filter(k=>!(S.disabled||[]).includes(k)&&!(k==='police'&&!inEgypt(here)));
  box.innerHTML=`<h3>${t('reportTitle')}</h3><small>${t('reportMulti')}</small><div class="kinds">${kinds.map(k=>`<button data-k="${k}" class="${sel.has(k)?'on':''}">${t('kind_'+k)}</button>`).join('')}</div><input id="rnote" maxlength="140" placeholder="${t('reportNote')}"><small>${t('reportAt')}</small><button class="btn primary" id="rsend">${t('send')}</button><button class="btn" id="rcancel">${t('cancel')}</button>`;
  box.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=b.dataset.k; if(sel.has(k)) sel.delete(k); else sel.add(k); b.classList.toggle('on',sel.has(k));});
  $('rcancel').onclick=()=>m.hidden=true;
  $('rsend').onclick=async()=>{
    if(!sel.size){ toast(t('reportPickOne'),2500); return; }
    const pos=(S.nav&&S.nav.lastFix)||S.me||[map.getCenter().lng,map.getCenter().lat]; const note=$('rnote').value.slice(0,140); m.hidden=true; await sendReport([...sel],pos,note); };
}
function undoReports(ids){ // remove exactly the reports a mistaken send just created (demo: local; live: best-effort DELETE)
  ids=ids.filter(Boolean); if(!ids.length) return;
  if(DEMO){ LS.set('demoReports',LS.get('demoReports',[]).filter(r=>!ids.includes(r.id))); loadEvents(); toast(t('deleted')); playClip('report_undone',null,true); }
  else Promise.all(ids.map(id=>api('/api/reports/'+encodeURIComponent(id),{method:'DELETE'}).catch(()=>{}))).then(()=>{ loadEvents(); toast(t('deleted')); });
}
async function sendReport(kinds,pos,note){ // one report per selected condition, same place and note
  const ks=[].concat(kinds); const made=[];
  try{
    for(const kind of ks){
      if(DEMO){ const rs=LS.get('demoReports',[]); const now=Date.now(); const id='local-'+now+'-'+kind; rs.push({id,source:'user',kind,lon:pos[0],lat:pos[1],note,created:now,expires:now+4*3600e3,confirms:0,by:'me'}); LS.set('demoReports',rs); made.push(id); }
      else { const j=await api('/api/reports',{method:'POST',body:JSON.stringify({kind,lat:pos[1],lon:pos[0],note,device})}); if(j&&j.id) made.push(j.id); }
    }
    toast(t('thanks'),8000,{label:t('undo'),fn:()=>undoReports(made)}); playClip('report_sent',null,false); loadEvents(); if(ks.includes('closure')&&S.nav) offerAltMidTrip();
  }catch(e){ toast(e.status===429?t('ratelimited'):t('fail')); loadEvents(); }
}
function openOffline(){
  const m=$('modal'),box=$('modalBox'); m.hidden=false; let ctrl=null; const lvl={ov:8,mid:11,st:14};
  const render=async()=>{
    const b=map.getBounds(), bbox=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
    const areas=OfflineMaps.list(); let est=''; try{const e=await navigator.storage.estimate();est=`${t('offQuota')}: ${Math.round((e.quota-e.usage)/1048576)} MB`;}catch{}
    box.innerHTML=`<h3>${t('offTitle')}</h3><p style="font-size:13px">${t('offNote')}</p><b>${t('offArea')}</b>
    <select id="olvl"><option value="ov">${t('offOv')}</option><option value="mid">${t('offMid')}</option><option value="st" selected>${t('offSt')}</option></select>
    <div id="oinfo" style="font-size:13px;margin:6px 0"></div><div id="oprog" style="height:8px;background:#0001;border-radius:8px;overflow:hidden;display:none"><div id="obar" style="height:100%;width:0;background:#0b6b5a"></div></div>
    <button class="btn primary" id="ostart">${t('offStart')}</button><small>${est}</small><hr><b>${t('offSaved')}</b>
    ${areas.length?areas.map((a,i)=>`<div class="step"><div style="flex:1">${esc(a.name)}<small>${a.maxZ} · ${Math.round(a.bytes/1048576)} MB</small></div><button class="btn" style="flex:none" data-del="${i}">${t('offDel')}</button></div>`).join(''):`<div><small>${t('offNone')}</small></div>`}
    <button class="btn" id="oclose">${t('ok')}</button>`;
    const upd=()=>{ let z=lvl[$('olvl').value], n=OfflineMaps.countTiles(bbox,z), cut=false; while(n>OfflineMaps.TILE_CAP&&z>4){z--;n=OfflineMaps.countTiles(bbox,z);cut=true;} upd.z=z; $('oinfo').innerHTML=`${t('offTiles')}: ${n} · ${t('offEst')}: ~${Math.max(1,Math.round(n*0.02))} MB${cut?'<br>'+t('offTooBig')+' (z'+z+')':''}`; }; upd(); $('olvl').onchange=upd;
    $('oclose').onclick=()=>{ if(ctrl) ctrl.abort(); m.hidden=true; };
    box.querySelectorAll('[data-del]').forEach(bt=>bt.onclick=async()=>{const a=OfflineMaps.list();const [x]=a.splice(+bt.dataset.del,1);OfflineMaps.save(a);await OfflineMaps.remove(x,CFG.STYLE_URL);render();});
    $('ostart').onclick=async()=>{
      if(ctrl){ctrl.abort();return;} ctrl=new AbortController(); const btn=$('ostart'); btn.textContent=t('offCancel'); $('oprog').style.display='block';
      const area={bbox,maxZ:upd.z,name:`${t('offName')} ${new Date().toLocaleDateString(lang==='ar'?'ar-EG':'en-GB')} (${bbox[1].toFixed(2)},${bbox[0].toFixed(2)})`};
      try{ const r=await OfflineMaps.download(area,CFG.STYLE_URL,(d,tot,by,f)=>{$('obar').style.width=Math.round(d/tot*100)+'%';$('oinfo').textContent=`${d}/${tot} · ${Math.round(by/1048576)} MB${f?' · '+f+' '+t('offFail'):''}`;},ctrl.signal);
        if(!r.aborted){ area.bytes=r.bytes; const a=OfflineMaps.list(); a.push(area); OfflineMaps.save(a); toast(r.failed?`${t('offDone')}: ${r.failed} ${t('offFail')}`:t('offDone'),3500);} }
      catch(e){ toast(t('fail')); }
      ctrl=null; render();
    };
  };
  render();
}
function openInfo(){
  const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>${t('infoTitle')}</h3><ul><li>${t('about')[0]}: ${CFG.VERSION}</li><li>${t('about')[1]}: ${DEMO?t('modeDemo'):t('modeLive')}</li><li>${t('about')[2]}</li><li>${t('about')[3]}</li></ul><p style="text-align:center;font-weight:700;margin:10px 0">Developed by Salem Afifi</p><p style="text-align:center;margin:4px 0"><small>${lang==='ar'?'بيانات الزحمة المباشرة':'Live traffic data'} © TomTom</small></p><hr><button class="btn" id="gpsChk" style="display:block;width:100%">GPS check</button><div id="gpsStatus" style="font-weight:700;margin:8px 0"></div><details id="gpsTech" hidden><summary>${t('techDetails')}</summary><pre id="gpsOut" style="white-space:pre-wrap;font-size:12px;margin:6px 0"></pre></details><div id="gpsBtns" style="display:none;gap:8px;flex-wrap:wrap"><button class="btn primary" id="gpsOpen">${t('locOpen')}</button><button class="btn" id="gpsLoc">${t('locSettingsBtn')}</button></div><button class="btn" id="delme" style="display:block;width:100%">${t('deleteMine')}</button><button class="btn primary" id="okb" style="display:block;width:100%">${t('ok')}</button>`;
  $('okb').onclick=()=>m.hidden=true;
  $('gpsChk').onclick=async()=>{ $('gpsChk').disabled=true; $('gpsStatus').textContent='…';
    const r=await gpsCheck($('gpsOut')); $('gpsChk').disabled=false;
    $('gpsStatus').textContent=t('gpsSt_'+r.status); $('gpsTech').hidden=false;
    const show=(id,v)=>$(id).style.display=v?'':'none';
    $('gpsBtns').style.display=r.status==='ok'?'none':'flex';
    show('gpsOpen',r.status==='perm');
    show('gpsLoc',r.status==='services');
  };
  $('gpsOpen').onclick=()=>openAppSettings();
  $('gpsLoc').onclick=()=>openLocSettings();
  $('delme').onclick=async()=>{ try{ if(DEMO){LS.set('demoReports',[]);} else await api('/api/delete-my-data',{method:'POST',body:JSON.stringify({device})}); LS.set('blocked',[]); S.blocked=[]; device=(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now()); LS.set('device',device); toast(t('deleted')+' · '+(lang==='ar'?'تم إنشاء معرّف جهاز جديد':'a new device ID was created')); loadEvents(); }catch{toast(t('fail'));} m.hidden=true; };
}
// ---------- my trips: recent routes, star to save, tap to reuse ----------
function slimRoute(r){ try{ return JSON.parse(JSON.stringify(r,(k,v)=>['intersections','_hits','_cams','_win','_evCache','_camsT'].includes(k)?undefined:v)); }catch(e){ return null; } }
function recordTrip(){ try{ if(!S.from||!S.to) return; const L=LS.get('trips',[]); const key=p=>p.map(x=>x.toFixed(4)).join(','); const k=key(S.from)+'>'+key(S.to);
  const now=Date.now(); let ex=L.find(x=>x.k===k); const slim=S.route?slimRoute(S.route):null;
  if(ex){ if(now-ex.ts<6e4) return; ex.ts=now; ex.lab=S.lab; if(slim) ex.route=slim; L.splice(L.indexOf(ex),1); L.unshift(ex); }
  else L.unshift({k,from:S.from,to:S.to,via:S.via||null,lab:S.lab,ts:now,star:false,route:slim||undefined});
  const starred=L.filter(x=>x.star), rest=L.filter(x=>!x.star).slice(0,8); LS.set('trips',starred.concat(rest)); }catch{} }
function useTrip(x){ const m=$('modal'); m.hidden=true; S.from=x.from; S.to=x.to; S.via=x.via||null; S.lab=x.lab||{}; fillSelects(); drawPoints();
  // show the saved route instantly, then refresh routes/ETAs in the background
  if(x.route&&x.route.geometry&&(x.route.geometry.coordinates||[]).length>1){ S.routes=[x.route]; S.sel=0; selectRoute(0,true); analyseRoutes(); }
  planRoute({keepOnFail:true}); }
function openTrips(){ const m=$('modal'),box=$('modalBox'); m.hidden=false; const L=LS.get('trips',[]).slice().sort((a,b)=>(b.star-a.star)||(b.ts-a.ts));
  const dstr=ts=>{ const d=new Date(ts); return d.toLocaleDateString(lang==='ar'?'ar-EG':'en-GB',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString(lang==='ar'?'ar-EG':'en-GB',{hour:'2-digit',minute:'2-digit'}); };
  box.innerHTML=`<h3>${t('tripsTitle')}</h3>`+(L.length?L.map((x,i)=>`<div style="display:flex;gap:6px;align-items:center;margin:4px 0"><button class="btn" style="flex:0 0 auto;padding:8px 10px" data-star="${i}" aria-label="save">${x.star?'★':'☆'}</button><button class="btn" style="flex:1;text-align:start" data-use="${i}">${esc(x.lab.from||'')} ← ${esc(x.lab.to||'')}<br><small style="opacity:.65">${dstr(x.ts)}${x.star?' · '+t('tripSaved'):''}</small></button><button class="btn" style="flex:0 0 auto;padding:8px 10px" data-del="${i}" aria-label="${t('tripDel')}">✕</button></div>`).join(''):`<p style="opacity:.7">${t('tripsEmpty')}</p>`)+`<button class="btn primary" id="okb" style="display:block;width:100%;margin-top:8px">${t('ok')}</button>`;
  $('okb').onclick=()=>m.hidden=true;
  box.querySelectorAll('[data-use]').forEach(b=>b.onclick=()=>useTrip(L[+b.dataset.use]));
  box.querySelectorAll('[data-star]').forEach(b=>b.onclick=()=>{ const L2=LS.get('trips',[]); const x=L2.find(y=>y.k===L[+b.dataset.star].k); if(x){ x.star=!x.star; LS.set('trips',L2); } openTrips(); });
  box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ const L2=LS.get('trips',[]).filter(y=>y.k!==L[+b.dataset.del].k); LS.set('trips',L2); openTrips(); });
}
function consent(){
  if(LS.get('consent',false)) return; const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>${t('consentTitle')}</h3><ul>${t('consent').map(x=>`<li>${x}</li>`).join('')}</ul><hr><ul>${I18N[lang==='ar'?'en':'ar'].consent.map(x=>`<li style="opacity:.85">${x}</li>`).join('')}</ul><button class="btn primary" id="acc">${t('accept')}</button>`;
  $('acc').onclick=()=>{LS.set('consent',true);m.hidden=true;};
}

// ---------- pickers ----------
function onPick(ll){ const w=S.pick; S.pick=null; const p=[ll.lng,ll.lat]; if(w==='from') S.from=p; else S.to=p; drawPoints(); planRoute(); }
function onSelect(which){
  const v=$(which).value, set=p=>{ if(which==='from') S.from=p; else S.to=p; drawPoints(); planRoute(); };
  if(v==='search'){ openSearch(which); return; }
  if(v==='map'){ S.pick=which; toast(which==='from'?t('pickA'):t('pickB'),3500); return; }
  if(v==='me'){ locate().then(p=>{ if(p) set(p); else $(which).value=''; }); return; }
  if(v.startsWith('c')){ const c=CITIES[+v.slice(1)]; set([c[3],c[2]]); if(mapReady) map.easeTo({center:[c[3],c[2]],zoom:9}); }
}
function openSearch(which){
  const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>${t('search')}</h3><input id="q" placeholder="${t('searchHint')}" autocomplete="off" enterkeyhint="search"><div id="qres"></div><button class="btn" id="qmore" style="display:none">${t('searchMore')}</button> <button class="btn" id="qx">${t('cancel')}</button>`;
  $('qx').onclick=()=>{ openPicker(which,'list'); }; const q=$('q'); q.focus(); let tm,seq=0,items=[];
  const nm=f=>{const p=f.properties;return [p.name,p.street,p.city||p.county,p.state,p.country].filter(Boolean).join('، ');};
  const arNm=s=>s.replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي');
  const show=()=>{ rank();
    const miss=missingWords();
    $('qres').innerHTML=(miss.length?`<div style="padding:6px 4px;color:#8a5a00;font-size:13px">⚠ ${t('notInMap')}: ${esc(miss.join('، '))}</div>`:'')
      +items.map((f,i)=>{ const p=f.properties||{}; const head=p.name||p.street||''; const rest=[p.name&&p.street?p.street:'',...new Set([p.district,p.city||p.county,p.state].filter(Boolean))].filter(Boolean).join('، '); return `<button class="btn" style="display:block;width:100%;text-align:start;margin:4px 0" data-i="${i}"><b>${esc(head)}</b>${rest?` <small style="opacity:.65">${esc(rest)}</small>`:''}</button>`; }).join('')||'—';
    $('qres').querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{const f=items[+b.dataset.i];const p=f.properties||{};const pt=f.geometry.coordinates; m.hidden=true; pickStaged={which,pt,label:f._short||f._n,zoom:12}; if(mapReady) map.easeTo({center:pt,zoom:12}); openPicker(which,'list');
      const twins=items.filter(g=>g!==f&&arNm((g.properties||{}).name||'')!==''&&arNm((g.properties||{}).name||'')===arNm(p.name||''));
      if(twins.length){ const areas=[...new Set(twins.map(g=>(g.properties||{}).district||(g.properties||{}).city||(g.properties||{}).county||(g.properties||{}).state||'').filter(Boolean))].slice(0,3).join('، ');
        if(areas) setTimeout(()=>toast(t('sameNameWarn')+': '+areas,7000,{label:t('changePick'),fn:()=>openSearch(which)}),400); } }); };
  const missingWords=()=>{ const ws=q.value.trim().toLowerCase().split(/\s+/).map(arNm).filter(w=>w.length>2&&!['شارع','طريق','ميدان','كوبري','كوبرى','street','road'].includes(w));
    return ws.filter(w=>!items.some(f=>{ const p=f.properties||{}; return arNm([p.name,p.street,p.district,p.city,p.county,p.state].filter(Boolean).join(' ').toLowerCase()).includes(w); })); };
  const CLS={motorway:5,trunk:5,primary:4,aerodrome:4,secondary:3,tertiary:2,airfield:2,residential:1,helipad:0,city:5,town:4,village:4,suburb:3,neighbourhood:3,hamlet:3,quarter:3,locality:2};
  const rank=()=>{ const c=mapReady?map.getCenter():{lng:31.23,lat:30.05}; const q0=arNm(q.value.trim());
    const sc=f=>{ if(f._local) return 1e6; const p=f.properties||{}; const n=arNm(p.name||p.street||''); const n2=n.replace(/^(قريه|مدينه|حي|منطقه)\s+/,''); let s=0; if(inEgypt(f.geometry.coordinates)) s+=15;
      if(n&&(n===q0||n2===q0)) s+=100; else if(n&&(n.startsWith(q0)||q0.startsWith(n))) s+=40;
      s+=(CLS[p.osm_value]||0)*8;
      const d=Math.hypot((f.geometry.coordinates[0]-c.lng)*111*Math.cos(c.lat*Math.PI/180),(f.geometry.coordinates[1]-c.lat)*111);
      s-=Math.min(d,80)*0.5; return s; };
    items.sort((a,b)=>sc(b)-sc(a)); };
  const merge=list=>{ list.forEach(f=>{ const p=f.properties||{}; f._n=f._n||nm(f); f._short=f._short||[p.name||p.street||'',p.district||p.city||p.county||p.state||''].filter(Boolean).join('، ');
    if(!items.some(x=>Math.abs(x.geometry.coordinates[0]-f.geometry.coordinates[0])<0.0008&&Math.abs(x.geometry.coordinates[1]-f.geometry.coordinates[1])<0.0008)
      && !items.some(x=>arNm((x.properties||{}).name||'')===arNm(p.name||'')&&arNm(p.name||'')!==''&&Math.hypot((x.geometry.coordinates[0]-f.geometry.coordinates[0])*111*Math.cos(f.geometry.coordinates[1]*Math.PI/180),(x.geometry.coordinates[1]-f.geometry.coordinates[1])*111)<2.5)) items.push(f); }); };
  async function photon(v,my){ const c=map.getCenter(); const r=await fetchT(`${CFG.GEOCODER_URL}/api/?q=${encodeURIComponent(v)}&limit=15&lang=${lang==='ar'?'default':'en'}&lat=${c.lat}&lon=${c.lng}&location_bias_scale=0.3`,null,12000); const j=await r.json(); if(my!==seq) return; merge(j.features||[]); }
  async function nominatim(v,my){ // only on explicit request (Enter / button): Nominatim's policy forbids search-as-you-type
    const r=await fetchT(`${CFG.NOMINATIM_URL}/search?format=geojson&limit=15&addressdetails=1&accept-language=${lang==='ar'?'ar,en':'en'}&q=${encodeURIComponent(v)}`,null,15000); const j=await r.json(); if(my!==seq) return;
    merge((j.features||[]).map(f=>{const p=f.properties||{};const ad=p.address||{};f.properties={name:p.name||p.display_name,street:'',city:ad.city||ad.town||ad.village||ad.county||'',state:ad.state||'',country:ad.country||''};f._n=(p.display_name||nm(f)).split(',').slice(0,4).join('،');return f;})); }
  const TR={faculty:'كلية',college:'كلية',engineering:'الهندسة',university:'جامعة',medicine:'الطب',hospital:'مستشفى',airport:'مطار',station:'محطة',mosque:'مسجد',school:'مدرسة',street:'شارع',square:'ميدان',bridge:'كوبري',mall:'مول',club:'نادي',pharmacy:'صيدلية',market:'سوق','ain':'عين','shams':'شمس',cairo:'القاهرة',giza:'الجيزة',alexandria:'الإسكندرية',nasr:'نصر',city:'مدينة',maadi:'المعادي',heliopolis:'مصر الجديدة',zamalek:'الزمالك'};
  const arNorm=s=>s.replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي');
  const variants=v=>{ const w=v.toLowerCase().split(/\s+/).filter(x=>x&&!['of','the','at','in','for'].includes(x)); const ar=w.map(x=>TR[x]||x); const out=[v]; const add=s=>{s=s.trim(); if(s&&!out.includes(s)) out.push(s);};
    if(w.some(x=>TR[x])) add(ar.join(' '));
    const nv=arNorm(v); if(nv!==v) add(nv); // Arabic spelling variants: ة/ه ى/ي hamzas
    const strip=w.map(x=>x.length>3&&x.startsWith('ال')?x.slice(2):x).join(' '); if(strip!==v) add(strip); add(arNorm(strip));
    add(ar.filter(x=>x!=='جامعة').join(' ')); if(w.length>2) add(w.slice(0,-1).join(' ')); if(w.length===1&&/^[\u0600-\u06FF]+$/.test(v)&&!v.startsWith('ال')) add('ال'+arNorm(v)); return out.slice(0,5); };
  // v1.1.57: count only results that contain the typed name AND are in Egypt. Fuzzy hits in other countries (e.g. Sudan, Iraq for الطرفاية) used to fill the list, so the spelling variants (ة/ه) were never searched.
  const good=()=>{ const q0=arNm(q.value.trim().toLowerCase()); return items.filter(f=>{ const p=f.properties||{}; const c=f.geometry.coordinates; return inEgypt(c)&&arNm(String(p.name||p.street||'').toLowerCase()).includes(q0); }).length; };
  // v1.1.59: local village list (names OSM spells wrongly or the map does not label); ranks first
  const localMatch=v=>{ const q0=arNm(v.trim().toLowerCase()).replace(/^ال/,''); if(q0.length<3) return; for(const p of (window.LOCAL_PLACES||[])){ const names=[p.ar,p.en,...(p.alt||[])].map(x=>arNm(x.toLowerCase()).replace(/^ال/,'')); if(names.some(n=>n===q0||(q0.length>=4&&n.startsWith(q0)))){ const pt=[p.lon,p.lat]; const hid=(p.hide||[]).map(x=>arNm(x.toLowerCase())); items=items.filter(f=>!f._local&&!hid.includes(arNm(String((f.properties||{}).name||'').toLowerCase()))&&!(Math.abs(f.geometry.coordinates[0]-pt[0])<0.0008&&Math.abs(f.geometry.coordinates[1]-pt[1])<0.0008)); const f={type:'Feature',_local:true,geometry:{type:'Point',coordinates:pt},properties:{name:lang==='ar'?p.ar:p.en,city:p.area,state:'',country:'مصر',osm_value:'village'}}; f._n=(lang==='ar'?p.ar:p.en)+'، '+p.area; f._short=f._n; items.unshift(f); } } };
  const run=async(deep)=>{ const v=q.value.trim(); if(v.length<2){$('qres').innerHTML='';return;} const my=++seq; items=[]; $('qres').textContent='…';
    const vs=variants(v); try{ await photon(v,my); }catch{}
    for(const x of vs.slice(1)){ if(good()>=3||my!==seq) break; try{ await photon(x,my); }catch{} }
    if(my!==seq) return; localMatch(v); show();
    $('qmore').style.display='inline-block';
    if(deep||items.length<3){ try{ $('qres').insertAdjacentHTML('beforeend','<div style="opacity:.6">…</div>'); for(const x of vs){ await nominatim(x,my); if(my!==seq||good()>=3) break; await new Promise(r=>setTimeout(r,1100)); } }catch{ if(!items.length&&my===seq){ $('qres').textContent=t('fail'); return; } } if(my===seq) show(); } };
  q.oninput=()=>{clearTimeout(tm);tm=setTimeout(()=>run(false),350);};
  q.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); clearTimeout(tm); run(true); } };
  $('qmore').onclick=()=>run(true);
}
function locate(quiet){ // quiet: no toasts at all (used for the silent center-on-me at startup)
  return new Promise(res0=>{ let done=false; const hard=setTimeout(()=>{ if(!done){done=true;if(!quiet)toast(t('gpsSlow'),4000);res0(null);} },15000); const res=v=>{ if(done)return; done=true; clearTimeout(hard); res0(v); };
    const ok=p=>{ S.me=[p.coords.longitude,p.coords.latitude]; S.meLive=true; if(mapReady) setMe(S.me,0); res(S.me); };
    const denied=()=>{ if(!quiet) diagToast(t('locDenied'),'perm:denied'); res(null); }; // no popup box here: the Android permission dialog already asked
    const bad=async(err)=>{
      if(err&&err.code===1) return denied();
      if(!err){ const cg2=NG(); if(cg2){ try{ const p=await cg2.checkPermissions(); if(p.location!=='granted'&&p.coarseLocation!=='granted') return denied(); }catch{} } }
      if(!quiet) diagToast(t('gpsSlow'), err?('web:err'+(err.code||'?')):'fix:fail'); res(null); };
    const cg=NG();
    if(cg) nativePerm(cg).then(async pr=>{ if(pr!=='granted'){ if(pr==='services'&&!quiet) diagToast(t('gpsServices'),'services:off'); else denied(); return; } try{ ok(await cg.getCurrentPosition({enableHighAccuracy:false,timeout:10000,maximumAge:60000})); }catch{ try{ ok(await cg.getCurrentPosition({enableHighAccuracy:true,timeout:12000})); }catch{ bad(); } } });
    else if(navigator.geolocation) navigator.geolocation.getCurrentPosition(ok,bad,{enableHighAccuracy:true,timeout:12000}); else denied();
  });
}

// ---------- driver services (POI tabs) ----------
// Data comes from the 'poi' layer of the same OpenFreeMap vector tiles the map already uses: no extra service, works from the offline cache.
const CATS=[
 {id:'fuel',ic:'⛽',ar:'وقود',en:'Fuel',cl:['fuel'],c:'#d4380d'},
 {id:'repair',ic:'🔧',ar:'صيانة سيارات',en:'Car repair',cl:['car'],c:'#595959'},
 {id:'food',ic:'🍽',ar:'مطاعم',en:'Restaurants',cl:['restaurant','fast_food'],c:'#d46b08'},
 {id:'cafe',ic:'☕',ar:'كافيهات',en:'Cafes',cl:['cafe'],c:'#8c5a2b'},
 {id:'parking',ic:'🅿',ar:'ركن',en:'Parking',cl:['parking'],c:'#1d5fa8'},
 {id:'pharm',ic:'💊',ar:'صيدليات',en:'Pharmacies',cl:['pharmacy'],c:'#389e0d'},
 {id:'hosp',ic:'🏥',ar:'مستشفيات',en:'Hospitals',cl:['hospital'],c:'#cf1322'},
 {id:'atm',ic:'🏧',ar:'ATM وبنوك',en:'ATM & banks',cl:['atm','bank'],c:'#08979c'},
 {id:'shop',ic:'🛒',ar:'سوبرماركت',en:'Supermarkets',cl:['grocery'],c:'#7cb305'},
 {id:'hotel',ic:'🛏',ar:'فنادق',en:'Hotels',cl:['lodging'],c:'#722ed1'},
 {id:'mosque',ic:'🕌',ar:'مساجد',en:'Mosques',cl:['place_of_worship'],sub:['muslim'],c:'#237804'},
 {id:'wc',ic:'🚻',ar:'دورات مياه',en:'Restrooms',cl:['toilets'],c:'#531dab'}
];
let poiSel=new Set(LS.get('poiSel',[])); const POI_MINZ=14;
function poiFilter(c){ const f=['all',['in',['get','class'],['literal',c.cl]]]; if(c.sub) f.push(['in',['get','subclass'],['literal',c.sub]]); return f; }
function poiName(p){ return (lang==='ar'?(p['name:nonlatin']||p.name||p.name_en):(p.name_en||p['name:latin']||p.name))||''; }
function poiClear(){ if(!map.getStyle()) return; map.getStyle().layers.filter(l=>l.id.startsWith('poi-cat')).map(l=>l.id).forEach(id=>map.removeLayer(id)); }
function poiDraw(){ if(!mapReady) return; poiClear(); for(const id of poiSel){ const c=CATS.find(x=>x.id===id); if(!c) continue; const f=poiFilter(c);
  map.addLayer({id:'poi-cat-'+id,type:'circle',source:'openmaptiles','source-layer':'poi',minzoom:POI_MINZ-0.5,filter:f,paint:{'circle-radius':['interpolate',['linear'],['zoom'],11,5,15,10],'circle-color':c.c,'circle-stroke-color':'#fff','circle-stroke-width':2.5}});
  map.addLayer({id:'poi-cat-lbl-'+id,type:'symbol',source:'openmaptiles','source-layer':'poi',minzoom:14,filter:f,layout:{'text-field':lang==='ar'?['coalesce',['get','name:nonlatin'],['get','name'],['get','name_en']]:['coalesce',['get','name_en'],['get','name:latin'],['get','name']],'text-font':['Noto Sans Italic'],'text-size':12,'text-offset':[0,1.2],'text-anchor':'top','text-optional':true},paint:{'text-color':c.c,'text-halo-color':'#fff','text-halo-width':1.6}}); } }
// ---------- category places below tile zoom (Salem, v1.0: chips must show places at route-planning zooms) ----------
// Basemap vector tiles only carry POIs from ~z13.5. Below that, chip markers come from OpenStreetMap
// through Overpass for the visible area (same data family as the tiles: unofficial, best effort).
const POI_OV_MINZ=10;
const OV_TAGS={fuel:['amenity:fuel'],repair:['shop:car_repair'],food:['amenity:restaurant','amenity:fast_food'],cafe:['amenity:cafe'],parking:['amenity:parking'],pharm:['amenity:pharmacy'],hosp:['amenity:hospital','amenity:clinic'],atm:['amenity:atm','amenity:bank'],shop:['shop:supermarket','shop:convenience'],hotel:['tourism:hotel'],mosque:['amenity:place_of_worship'],wc:['amenity:toilets']};
// One tag query with fallbacks: Photon reverse (same service as app search) -> Nominatim viewbox -> Overpass mirrors.
// Returns a list of {lon,lat,tg,nm}, [] when a source answered but found nothing, null when every source failed.
async function poiTagQuery(c,tag,b){ const ctr=map.getCenter(); const rad=Math.min(40000,Math.max(8000,Math.round(hav([b.getWest(),b.getSouth()],[b.getEast(),b.getNorth()])/2)));
  try{ const r=await fetchT(`${CFG.GEOCODER_URL}/reverse?lon=${ctr.lng}&lat=${ctr.lat}&osm_tag=${encodeURIComponent(tag)}&radius=${rad}&limit=40`,null,10000);
    if(r.ok){ const j=await r.json(); if(j&&j.features) return j.features.map(f=>{ const g=f.geometry&&f.geometry.coordinates, p=f.properties||{}; if(!g) return null;
      const nm=lang==='ar'?(p['name:ar']||p.name||p['name:en']||''):(p['name:en']||p.name||p['name:ar']||'');
      return {lon:+g[0],lat:+g[1],tg:p,nm}; }).filter(x=>x&&isFinite(x.lon)&&inEgypt([x.lon,x.lat])); } }catch{}
  try{ const vb=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].join(',');
    const r=await fetchT(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&bounded=1&viewbox=${vb}&namedetails=1&accept-language=${lang==='ar'?'ar':'en'}&q=${encodeURIComponent('['+tag+']')}`,null,10000);
    if(r.ok){ const j=await r.json(); if(j) return j.map(x=>{ const nd=x.namedetails||{}; const nm=nd['name:ar']||nd.name||(x.display_name||'').split(',')[0].trim();
      return {lon:+x.lon,lat:+x.lat,tg:{},nm}; }).filter(x=>isFinite(x.lon)&&inEgypt([x.lon,x.lat])); } }catch{}
  const kv=tag.split(':'), bb=[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()].map(x=>x.toFixed(4)).join(',');
  const els=await overpass(`[out:json][timeout:25];(node["${kv[0]}"="${kv[1]}"](${bb});way["${kv[0]}"="${kv[1]}"](${bb}););out center tags 60;`);
  if(!els) return null;
  return els.map(e=>{ const lat=e.lat!=null?e.lat:(e.center&&e.center.lat), lon=e.lon!=null?e.lon:(e.center&&e.center.lon); if(lat==null) return null; const tg=e.tags||{};
    const nm=lang==='ar'?(tg['name:ar']||tg.name||tg['name:en']||''):(tg['name:en']||tg.name||tg['name:ar']||'');
    return {lon,lat,tg,nm}; }).filter(x=>x&&inEgypt([x.lon,x.lat])); }
function poiOvDraw(){ if(!mapReady) return; const show=poiSel.size&&map.getZoom()<POI_MINZ-0.5; const feats=(show&&S._poiOv?S._poiOv.feats:[])||[];
  const fc={type:'FeatureCollection',features:feats.map(f=>({type:'Feature',properties:{id:f.id,c:f.c.c,n:f.n,cat:f.c.id},geometry:{type:'Point',coordinates:f.p}}))};
  if(map.getSource('poi-ov')){ map.getSource('poi-ov').setData(fc); return; }
  map.addSource('poi-ov',{type:'geojson',data:fc});
  map.addLayer({id:'poi-ov-c',type:'circle',source:'poi-ov',maxzoom:POI_MINZ-0.5,paint:{'circle-radius':['interpolate',['linear'],['zoom'],9,4,13,8],'circle-color':['get','c'],'circle-stroke-color':'#fff','circle-stroke-width':2}});
  map.addLayer({id:'poi-ov-l',type:'symbol',source:'poi-ov',minzoom:11,maxzoom:POI_MINZ-0.5,layout:{'text-field':['get','n'],'text-font':['Noto Sans Italic'],'text-size':11,'text-offset':[0,1.1],'text-anchor':'top','text-optional':true},paint:{'text-color':['get','c'],'text-halo-color':'#fff','text-halo-width':1.4}}); }
async function poiOvFetch(force){ if(!mapReady||!poiSel.size) return; const z=map.getZoom();
  if(z>=POI_MINZ-0.5||z<POI_OV_MINZ) return;
  const b=map.getBounds(), key=[...poiSel].sort().join(',')+'@'+[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(x=>x.toFixed(2)).join(',');
  if(!force&&S._poiOv&&S._poiOv.key===key) return; if(S._poiBusy) return;
  const cats=[...poiSel].map(id=>CATS.find(x=>x.id===id)).filter(c=>c&&OV_TAGS[c.id]); if(!cats.length) return;
  S._poiBusy=true; let ok=false; const feats=[],seen=new Set();
  try{ for(const c of cats){ let got=null;
      for(const tag of OV_TAGS[c.id]){ const r=await poiTagQuery(c,tag,b); if(r!=null){ ok=true; got=(got||[]).concat(r); } }
      if(!got) continue;
      for(const x of got){ if(c.id==='mosque'&&x.tg.religion&&x.tg.religion!=='muslim') continue;
        const k=c.id+x.lon.toFixed(4)+x.lat.toFixed(4); if(seen.has(k)) continue; seen.add(k);
        feats.push({id:'ovq'+k,p:[x.lon,x.lat],c,n:x.nm||''}); } }
  }finally{ S._poiBusy=false; }
  if(!ok){ if(S._poiVoiceWant){ S._poiVoiceWant=null; toast(t('mapSlow'),3500); }
    S._poiTries=S._poiTries||{}; const n=(S._poiTries[key]||0)+1; S._poiTries[key]=n;
    if(n<=2){ clearTimeout(S._poiRetry); S._poiRetry=setTimeout(()=>{ if(poiSel.size) poiOvFetch(true); },15000); }
    return; }
  if(S._poiTries) delete S._poiTries[key];
  S._poiOv={key,feats}; poiOvDraw(); poiVoiceCheck(); }
function poiKick(force){ if(!mapReady) return; const z=map.getZoom();
  if(poiSel.size&&z<POI_OV_MINZ){ toast(t('poiZoom'),3500); map.easeTo({center:S.me||map.getCenter(),zoom:11,duration:900}); }
  clearTimeout(S._poiT); S._poiT=setTimeout(()=>poiOvFetch(force),600);
  if(poiSel.size&&z>=POI_MINZ-0.5) setTimeout(poiVoiceCheck,800); }
function poiVoiceCheck(){ const id=S._poiVoiceWant; if(!id) return; S._poiVoiceWant=null; const c=CATS.find(x=>x.id===id); if(!c) return;
  const r=poiNear(), named=r.list.filter(o=>o.n), best=named[0]||r.list[0];
  if(!best){ toast(t('poiNone')); return; }
  const dist=best.d<1000?Math.round(best.d)+(lang==='ar'?' متر':' m'):(best.d/1000).toFixed(1)+(lang==='ar'?' كم':' km');
  speak(lang==='ar'?('أقرب '+c.ar+(best.n?': '+best.n:''))+'، على بعد '+dist:('Nearest '+c.en.toLowerCase()+(best.n?': '+best.n:''))+', '+dist+' away'); }
function renderCats(){ const el=$('cats'); el.innerHTML=CATS.map(c=>{ const on=poiSel.has(c.id); return `<button class="cat${on?' on':''}" data-c="${c.id}" style="${on?`background:${c.c};border-color:${c.c};color:#fff`:''}" aria-pressed="${on}"><span>${on?'✓':c.ic}</span> ${lang==='ar'?c.ar:c.en}</button>`; }).join('')+(poiSel.size?`<button class="cat list" data-c="__list">☰ ${t('poiList')}</button><button class="cat list" data-c="__clear">✕ ${t('poiClear')}</button>`:'');
  el.querySelectorAll('button').forEach(b=>b.onclick=()=>{ const id=b.dataset.c; if(id==='__list') return poiList(); if(id==='__clear'){ poiSel.clear(); S._poiVoiceWant=null; } else if(poiSel.has(id)) poiSel.delete(id); else { poiSel.add(id); S._poiVoiceWant=id; } LS.set('poiSel',[...poiSel]); $('card').hidden=true; renderCats(); poiDraw(); poiKick(true); }); placeCats(); }
function placeCats(){ const el=$('cats'); if(!el) return; const pl=$('plan').getBoundingClientRect(); let bt=pl.bottom; const dt=$('demoTag'); if(dt&&!dt.hidden&&dt.offsetHeight){ bt=Math.max(bt,dt.getBoundingClientRect().bottom); } /* v1.1.47: chips sit right under the From/To card (was under the tall button column) */ el.style.top=(document.body.classList.contains('nav')?Math.round($('hud').getBoundingClientRect().bottom)+6:Math.round(bt)+6)+'px'; }
function poiNear(){ const ctr=S.me||(()=>{const m=map.getCenter();return [m.lng,m.lat];})(); const out=[], seen=new Set();
  if(map.getZoom()<POI_MINZ-0.5&&S._poiOv&&S._poiOv.feats.length){ S._poiOv.feats.forEach(f=>out.push({p:f.p,c:f.c,n:f.n,d:hav(ctr,f.p),rd:S.route?snap(S.route,f.p,0).d:null})); }
  else for(const id of poiSel){ const c=CATS.find(x=>x.id===id); map.querySourceFeatures('openmaptiles',{sourceLayer:'poi',filter:poiFilter(c)}).forEach(f=>{ const g=f.geometry; if(!g||g.type!=='Point') return; const p=g.coordinates; const k=id+(f.properties.name||'')+p[0].toFixed(4)+p[1].toFixed(4); if(seen.has(k)) return; seen.add(k); out.push({p,c,n:poiName(f.properties),d:hav(ctr,p),rd:S.route?snap(S.route,p,0).d:null}); }); }
  const pool=S.route?out.filter(o=>o.rd!=null&&o.rd<=600):out; return {list:(pool.length?pool:out).sort((a,b)=>a.d-b.d).slice(0,25),onRoute:!!(S.route&&pool.length)}; }
function poiList(){ if(!poiSel.size||!mapReady) return; const r=poiNear(); const m=$('modal'),box=$('modalBox'); m.hidden=false;
  box.innerHTML=`<h3>${t('poiList')}${r.onRoute?' · '+t('poiOnRoute'):''}</h3><div id="plist">${r.list.map((o,i)=>`<button class="btn" style="display:block;width:100%;text-align:start;margin:4px 0;border-inline-start:6px solid ${o.c.c}" data-i="${i}">${o.c.ic} ${esc(o.n||(lang==='ar'?o.c.ar:o.c.en))} <small style="opacity:.65">· ${o.d<1000?Math.round(o.d)+' m':(o.d/1000).toFixed(1)+' km'}</small></button>`).join('')||`<div>${t('poiNone')}</div>`}</div><button class="btn" id="qx">${t('cancel')}</button>`;
  $('qx').onclick=()=>m.hidden=true; box.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{ const o=r.list[+b.dataset.i]; m.hidden=true; map.easeTo({center:o.p,zoom:Math.max(map.getZoom(),15)}); poiCard(o.p,o.n,o.c); }); }
function poiCard(p,name,c){ const cd=$('card'); cd.innerHTML=`<h4><span class="badge user">${c.ic} ${lang==='ar'?c.ar:c.en}</span>${esc(name||(lang==='ar'?c.ar:c.en))}</h4><div class="meta">${S.me?Math.round(hav(S.me,p))+' m':''}</div><div class="row"><button data-a="go">${t('poiRoute')}</button>${S.route?`<button data-a="stop">${t('addStop')}</button>`:''}<button data-a="x">${t('cancel')}</button></div>`; cd.hidden=false;
  cd.querySelectorAll('button').forEach(b=>b.onclick=async()=>{ if(b.dataset.a==='x'){cd.hidden=true;return;} cd.hidden=true; if(b.dataset.a==='stop'){ addStop(p); return; } const me=S.me||await locate(); if(!me) return; S.lab.from=t('myloc'); S.lab.to=name||c.ar; S.from=me; S.to=p; fillSelects(); drawPoints(); planRoute(); }); }
function poiInit(){ map.on('click',e=>{ const ls=[...poiSel].map(i=>'poi-cat-'+i).filter(i=>map.getLayer(i)); if(map.getLayer('poi-ov-c')) ls.push('poi-ov-c'); if(!ls.length) return; const fs=map.queryRenderedFeatures(e.point,{layers:ls}); if(!fs.length) return; S._evClick=true; const f=fs[0]; const ov=f.layer.id==='poi-ov-c'; const cat=ov?CATS.find(x=>x.id===f.properties.cat):CATS.find(x=>'poi-cat-'+x.id===f.layer.id); if(cat) poiCard(f.geometry.coordinates.slice(),ov?(f.properties.n||''):poiName(f.properties),cat); });
  map.on('moveend',()=>{ if(!poiSel.size) return; clearTimeout(S._poiMv); S._poiMv=setTimeout(()=>{ poiOvDraw(); poiOvFetch(false); },900); }); }

// ---------- speed limit, speed cameras, speedometer ----------
// Limits and cameras come from OpenStreetMap through Overpass (public mirrors, best effort). Coverage is whatever volunteers mapped.
const OVP=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
async function overpass(q){ for(const u of OVP){ try{ const r=await fetchT(u,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(q)},28000); if(!r.ok) continue; const j=await r.json(); if(j&&j.elements) return j.elements; }catch{} } return null; }
function parseSpeed(v){ const m=/^\s*(\d{1,3})\s*(mph|km\/h)?\s*$/.exec(v||''); if(!m) return null; const x=+m[1]*(m[2]==='mph'?1.609:1); return x>=5&&x<=140?Math.round(x):null; }
function segDist(p,a,b){ const kx=111320*Math.cos(p[1]*Math.PI/180), ky=110540; const ax=(a[0]-p[0])*kx, ay=(a[1]-p[1])*ky, bx=(b[0]-p[0])*kx, by=(b[1]-p[1])*ky; const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy; let u=l?(-(ax*dx+ay*dy)/l):0; u=Math.max(0,Math.min(1,u)); return Math.hypot(ax+u*dx,ay+u*dy); }
function ensureWin(r,k){ r._win=r._win||{}; r._ways=r._ways||[]; r._cams=r._cams||[]; const st=r._win[k]; if(st==='p'||st==='ok'||(typeof st==='number'&&Date.now()-st<30000)) return; if(k*10000>r._len) return; r._win[k]='p';
  const a=k*10000,b=(k+1)*10000+300,g=r.geometry.coordinates,c=r._cum,pts=[]; let last=-1e9; for(let i=0;i<g.length;i++){ if(c[i]<a||c[i]>b) continue; if(c[i]-last>=150){pts.push(g[i]);last=c[i];} } if(pts.length<2){r._win[k]='ok';return;}
  const poly=pts.slice(0,420).map(p=>p[1].toFixed(5)+','+p[0].toFixed(5)).join(',');
  overpass(`[out:json][timeout:25];(way["highway"]["maxspeed"](around:25,${poly});node["highway"="speed_camera"](around:50,${poly}););out geom tags;`).then(els=>{ if(!els){ r._win[k]=Date.now(); r._fail=true; return; } r._win[k]='ok'; r._fail=false;
    els.forEach(e=>{ if(e.type==='way'&&e.geometry){ const v=parseSpeed(e.tags&&e.tags.maxspeed); if(v) r._ways.push({v,p:e.geometry.map(q=>[q.lon,q.lat])}); } else if(e.type==='node'&&inEgypt([e.lon,e.lat])){ r._cams.push({id:'c'+e.id,p:[e.lon,e.lat],v:parseSpeed(e.tags&&e.tags.maxspeed),a:snap(r,[e.lon,e.lat],0)}); } }); }); }
function limitAt(r,pos,brg){ let best=null,bd=22; for(const w of (r._ways||[])){ const p=w.p; for(let i=1;i<p.length;i++){ const d=segDist(pos,p[i-1],p[i]); if(d<bd){ let df=Math.abs(((bearing(p[i-1],p[i])-brg)%180+180)%180); df=Math.min(df,180-df); if(df<=35){bd=d;best=w.v;} } } } return best; }
let beepCtx=null; function initBeep(){ try{ beepCtx=beepCtx||new (window.AudioContext||window.webkitAudioContext)(); beepCtx.resume&&beepCtx.resume(); }catch{} }
function beep(){ try{ if(!S.voice||!beepCtx) return; const o=beepCtx.createOscillator(),g=beepCtx.createGain(); o.frequency.value=880; g.gain.value=.2; o.connect(g); g.connect(beepCtx.destination); o.start(); o.stop(beepCtx.currentTime+.25); }catch{} }
function navExtras(n,r,pos,curAlong,speed,sim){
  const k=Math.max(0,Math.floor(curAlong/10000)); ensureWin(r,k); ensureWin(r,k+1);
  const kmh=speed!=null?Math.round(speed*3.6):0; n.kmh=kmh; const lim=limitAt(r,pos,n.mb||0); if(lim!=null){n.lim=lim;n.limAt=Date.now();} else if(n.lim&&Date.now()-n.limAt>20000) n.lim=null;
  $('spdv').textContent=kmh; $('spdl').textContent=n.lim!=null?n.lim:'—'; $('speedo').classList.toggle('nolimit',n.lim==null);
  const warnOn=LS.get('spdWarn',true), over=warnOn&&n.lim!=null&&kmh>n.lim+5; $('speedo').classList.toggle('over',!!over);
  if(over&&Date.now()-(n.beepAt||0)>10000){ n.beepAt=Date.now(); beep(); n.overSeq=(n.overSeq||0)+1; const oc=(n.overSeq%2===0)?'slow_down':'over_limit'; if(!playClip(oc,t('spdOver'))) speak(t('spdOver')); }
  if(!over) n.overSeq=0;
  // fixed speed cameras ahead on the route (Egypt only)
  if(inEgypt(pos)&&r._cams){ for(const c of r._cams){ if(c.a.d>40) continue; const dd=c.a.along-curAlong; if(dd>600&&dd<=1300&&!(n.camSoon&&n.camSoon[c.id])){ (n.camSoon=n.camSoon||{})[c.id]=1; info('cam_ahead_soon',15000); continue; } if(dd<0||dd>600||n.camFired&&n.camFired[c.id]) continue; n.camFired=n.camFired||{}; n.camFired[c.id]=1;
      const al=$('hudAlert'); al.hidden=false; al.className=''; al.style.background=''; al.textContent=`📷 ${t('camAhead')} ${fmtDist(Math.max(dd,0))}${c.v?' · '+c.v+' km/h':''} · ${t('camLabel')}`; { const ct=`${t('camAhead')} ${t('ahead')} ${fmtDist(Math.max(dd,0))}`; const cl='cam_limit_'+c.v; if(!playClip(CLIPS.has(cl)?cl:'speed_cam',ct)) speak(ct); else if(c.v&&kmh>c.v+5) playAfter('slow_down'); } clearTimeout(n.alT); n.alT=setTimeout(()=>{if(S.nav)setBanner();},9000); } }
  // add-a-stop reached
  if(S.via&&S.viaTo===JSON.stringify(S.to)&&hav(pos,S.via)<60){ S.via=null; if(!playClip('stop_reached',t('stopReached'))) speak(t('stopReached')); toast(t('stopReached')); drawPoints(); }
  placeCats();
}
// map layer of known fixed cameras (Egypt, zoom 11+), cached per 0.5 degree tile
const camTiles=new Set(); let camFeats=new Map();
function camInit(){ map.addSource('cams',{type:'geojson',data:empty()}); map.addLayer({id:'cams',type:'circle',source:'cams',minzoom:10.5,paint:{'circle-radius':7,'circle-color':'#7b2cbf','circle-stroke-color':'#fff','circle-stroke-width':2.5}});
  map.on('click','cams',e=>{ const f=e.features[0]; S._evClick=true; const v=f.properties.v; const cd=$('card'); cd.innerHTML=`<h4><span class="badge user">📷</span>${t('camTitle')}</h4><div class="meta">${v?t('camLimit')+': '+v+' km/h<br>':''}${t('camLabel')}</div><div class="row"><button data-a="x">${t('cancel')}</button></div>`; cd.hidden=false; cd.querySelector('button').onclick=()=>cd.hidden=true; });
  map.on('moveend',()=>{ clearTimeout(camInit._t); camInit._t=setTimeout(loadCams,1200); }); loadCams(); }
async function loadCams(){ if(!mapReady||map.getZoom()<11) return; const c=map.getCenter(); if(!inEgypt([c.lng,c.lat])) return; const b=map.getBounds(); const keys=[]; for(let x=Math.floor(b.getWest()*2);x<=Math.floor(b.getEast()*2);x++) for(let y=Math.floor(b.getSouth()*2);y<=Math.floor(b.getNorth()*2);y++) keys.push(x+':'+y); if(keys.length>6) return;
  for(const k of keys){ if(camTiles.has(k)) continue; camTiles.add(k); const [x,y]=k.split(':').map(Number); const cached=LS.get('cam_'+k,null); let els=cached&&Date.now()-cached.t<7*864e5?cached.e:null;
    if(!els){ els=await overpass(`[out:json][timeout:25];node["highway"="speed_camera"](${y/2},${x/2},${(y+1)/2},${(x+1)/2});out tags;`); if(!els){ camTiles.delete(k); continue; } LS.set('cam_'+k,{t:Date.now(),e:els.slice(0,300).map(e=>({id:e.id,lat:e.lat,lon:e.lon,tags:{maxspeed:e.tags&&e.tags.maxspeed}}))}); }
    els.forEach(e=>{ if(e.lat!=null&&inEgypt([e.lon,e.lat])) camFeats.set(e.id,{type:'Feature',properties:{v:parseSpeed(e.tags&&e.tags.maxspeed)},geometry:{type:'Point',coordinates:[e.lon,e.lat]}}); }); }
  map.getSource('cams').setData({type:'FeatureCollection',features:[...camFeats.values()]}); }

// ---------- add a stop ----------
function addStop(p){ if(!S.route||!S.to) return; S.via=p; S.viaTo=JSON.stringify(S.to); drawPoints(); const from=(S.nav&&S.nav.lastFix)||S.from||S.me; toast(t('stopAdded'),2500); playClip('stop_added',null);
  if(S.nav){ reroute(from); } else planRoute(); }

// ---------- quick reports while driving ----------
const QR=['police','bump','pothole','accident','breakdown','light'];
function renderQR(){ const here=(S.nav&&S.nav.lastFix)||S.me||[31,30]; const ks=QR.filter(k=>!(S.disabled||[]).includes(k)&&!(k==='police'&&!inEgypt(here)));
  const ic={police:'🚓',bump:'⚠',pothole:'🕳',accident:'💥',breakdown:'🚙',light:'💡'};
  $('qr').innerHTML=ks.map(k=>`<button data-k="${k}" aria-label="${t('kind_'+k)}"><span>${ic[k]}</span><small>${t('kind_'+k)}</small></button>`).join('');
  $('qr').querySelectorAll('button').forEach(b=>b.onclick=async()=>{ const n=S.nav; const pos=(n&&n.lastFix)||S.me; if(!pos) return toast(t('qrWait')); if(Date.now()-(renderQR._t||0)<15000) return toast(t('qrSlow')); renderQR._t=Date.now(); await sendReport(b.dataset.k,pos,''); }); }

// ---------- car icons for the location marker (original artwork) ----------
const CAR_COLORS=['#e53935','#1e88e5','#fdd835','#43a047','#fb8c00','#8e24aa','#263238','#f5f5f5'];
const CAR_SKINS=[
 {id:'dot',ar:'نقطة',en:'Dot'},{id:'sport',ar:'سبورت',en:'Sport'},{id:'classic',ar:'كلاسيك',en:'Classic'},{id:'jeep',ar:'جيب',en:'Off-road'},{id:'pickup',ar:'بيك أب',en:'Pickup'},{id:'rally',ar:'رالي',en:'Rally'}];
function carSvg(id,c){ const dark='#1b1b1b',glass='#9fd8ef';
  const S0=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 80" width="40" height="80">`;
  const shadow=`<ellipse cx="20" cy="42" rx="17" ry="37" fill="#0003"/>`;
  if(id==='sport') return S0+shadow+`<rect x="3" y="14" width="6" height="12" rx="2" fill="${dark}"/><rect x="31" y="14" width="6" height="12" rx="2" fill="${dark}"/><rect x="3" y="54" width="6" height="12" rx="2" fill="${dark}"/><rect x="31" y="54" width="6" height="12" rx="2" fill="${dark}"/><path d="M20 3C28 3 33 12 34 22L35 52C35 62 33 72 28 74H12C7 72 5 62 5 52L6 22C7 12 12 3 20 3Z" fill="${c}" stroke="${dark}" stroke-width="1.5"/><path d="M12 26C14 22 26 22 28 26L30 38H10Z" fill="${glass}" stroke="${dark}"/><path d="M11 50H29L28 58H12Z" fill="${glass}" stroke="${dark}"/><rect x="18" y="4" width="4" height="64" fill="#fff" opacity=".85"/><rect x="5" y="70" width="30" height="5" rx="2" fill="${dark}"/></svg>`;
  if(id==='classic') return S0+shadow+`<rect x="3" y="13" width="6" height="12" rx="3" fill="${dark}"/><rect x="31" y="13" width="6" height="12" rx="3" fill="${dark}"/><rect x="3" y="55" width="6" height="12" rx="3" fill="${dark}"/><rect x="31" y="55" width="6" height="12" rx="3" fill="${dark}"/><rect x="6" y="5" width="28" height="70" rx="12" fill="${c}" stroke="${dark}" stroke-width="1.5"/><rect x="10" y="28" width="20" height="22" rx="5" fill="${glass}" stroke="${dark}"/><circle cx="12" cy="9" r="3" fill="#fff8c4" stroke="${dark}"/><circle cx="28" cy="9" r="3" fill="#fff8c4" stroke="${dark}"/><rect x="9" y="68" width="22" height="3" rx="1" fill="${dark}"/></svg>`;
  if(id==='jeep') return S0+shadow+`<rect x="2" y="12" width="7" height="14" rx="2" fill="${dark}"/><rect x="31" y="12" width="7" height="14" rx="2" fill="${dark}"/><rect x="2" y="52" width="7" height="14" rx="2" fill="${dark}"/><rect x="31" y="52" width="7" height="14" rx="2" fill="${dark}"/><rect x="6" y="6" width="28" height="66" rx="5" fill="${c}" stroke="${dark}" stroke-width="1.5"/><rect x="9" y="24" width="22" height="9" rx="2" fill="${glass}" stroke="${dark}"/><rect x="9" y="36" width="22" height="22" rx="2" fill="${c}" stroke="${dark}"/><path d="M11 40H29M11 45H29M11 50H29M11 55H29" stroke="${dark}" stroke-width="1.5"/><circle cx="20" cy="70" r="5" fill="${dark}"/><circle cx="12" cy="9" r="2.5" fill="#fff8c4"/><circle cx="28" cy="9" r="2.5" fill="#fff8c4"/></svg>`;
  if(id==='pickup') return S0+shadow+`<rect x="3" y="13" width="6" height="12" rx="2" fill="${dark}"/><rect x="31" y="13" width="6" height="12" rx="2" fill="${dark}"/><rect x="3" y="56" width="6" height="12" rx="2" fill="${dark}"/><rect x="31" y="56" width="6" height="12" rx="2" fill="${dark}"/><rect x="6" y="4" width="28" height="72" rx="6" fill="${c}" stroke="${dark}" stroke-width="1.5"/><rect x="9" y="12" width="22" height="22" rx="4" fill="${glass}" stroke="${dark}"/><rect x="9" y="42" width="22" height="30" rx="2" fill="#0002" stroke="${dark}"/></svg>`;
  if(id==='rally') return S0+shadow+`<rect x="3" y="14" width="6" height="12" rx="2" fill="${dark}"/><rect x="31" y="14" width="6" height="12" rx="2" fill="${dark}"/><rect x="3" y="54" width="6" height="12" rx="2" fill="${dark}"/><rect x="31" y="54" width="6" height="12" rx="2" fill="${dark}"/><path d="M20 4C27 4 31 10 32 20L33 58C33 66 31 72 26 73H14C9 72 7 66 7 58L8 20C9 10 13 4 20 4Z" fill="${c}" stroke="${dark}" stroke-width="1.5"/><path d="M13 26H27L29 40H11Z" fill="${glass}" stroke="${dark}"/><rect x="14" y="12" width="12" height="7" rx="2" fill="${dark}"/><path d="M10 50H30M10 56H30" stroke="#fff" stroke-width="3"/><rect x="4" y="68" width="32" height="4" rx="1" fill="${dark}"/><rect x="4" y="64" width="3" height="8" fill="${dark}"/><rect x="33" y="64" width="3" height="8" fill="${dark}"/></svg>`;
  return ''; }
let meMarker=null;
function initMe(){ applyCar(); }
function applyCar(){ const skin=LS.get('carSkin','dot'), col=LS.get('carColor',CAR_COLORS[0]); if(!mapReady) return;
  if(skin==='dot'){ if(meMarker){ meMarker.remove(); meMarker=null; } map.setPaintProperty('me','circle-opacity',1); map.setPaintProperty('me','circle-stroke-opacity',1); return; }
  map.setPaintProperty('me','circle-opacity',0); map.setPaintProperty('me','circle-stroke-opacity',0);
  const el=document.createElement('div'); el.className='carm'; el.innerHTML=carSvg(skin,col);
  const pos=meMarker?meMarker.getLngLat():null; if(meMarker) meMarker.remove();
  meMarker=new maplibregl.Marker({element:el,rotationAlignment:'map',pitchAlignment:'map'}).setLngLat(pos||S.me||[31.2357,30.0444]).addTo(map); }
function setMe(pos,brg){ window.__mePos=pos; map.getSource('me').setData({type:'Feature',geometry:{type:'Point',coordinates:pos}}); if(meMarker){ meMarker.setLngLat(pos); if(brg!=null) meMarker.setRotation(brg); } }
function openCars(){ const m=$('modal'),box=$('modalBox'); m.hidden=false; const skin=LS.get('carSkin','dot'), col=LS.get('carColor',CAR_COLORS[0]);
  box.innerHTML=`<h3>${t('carTitle')}</h3><div class="cargrid">${CAR_SKINS.map(s=>`<button class="carop${s.id===skin?' on':''}" data-s="${s.id}">${s.id==='dot'?'<div class="dotprev"></div>':`<div class="carprev">${carSvg(s.id,col)}</div>`}<small>${lang==='ar'?s.ar:s.en}</small></button>`).join('')}</div><div class="swatches">${CAR_COLORS.map(c=>`<button class="sw${c===col?' on':''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div><small style="opacity:.7">${t('carNote')}</small><br><button class="btn primary" id="okb">${t('ok')||'OK'}</button>`;
  box.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{ LS.set('carSkin',b.dataset.s); openCars(); applyCar(); });
  box.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{ LS.set('carColor',b.dataset.c); openCars(); applyCar(); });
  $('okb').onclick=()=>m.hidden=true; }

// ---------- From / To picker: list, search, pin on map, my location ----------
S.lab=S.lab||{};
function setPoint(which,pt,label,zoom){ S[which]=pt; S.lab[which]=label||t('pinned'); fillSelects(); drawPoints(); if(S.from&&S.to) planRoute(); if(mapReady&&zoom) map.easeTo({center:pt,zoom}); }
let pickStaged=null, pinReturn=false;
function stageRender(){ const el=$('pstage'); if(el){ el.innerHTML=pickStaged?`✓ ${esc(pickStaged.label)}`:''; el.hidden=!pickStaged; } const ok=$('pok'); if(ok) ok.disabled=!pickStaged; }
function openPicker(which,tab){ if(pinWhich) return; const m=$('modal'),box=$('modalBox'); m.hidden=false; tab=tab||'list';
  if(pickStaged&&pickStaged.which!==which) pickStaged=null;
  if(S[which]&&!pickStaged) pickStaged={which,pt:S[which],label:S.lab[which]||t('pinned')};
  const tabs=[['list',t('tabList')],['search',t('tabSearch')],['map',t('tabMap')],['me',t('tabMe')]];
  box.innerHTML=`<h3>${which==='from'?t('from'):t('to')}</h3><div class="ptabs">${tabs.map(x=>`<button data-t="${x[0]}" class="${x[0]===tab?'on':''}">${x[1]}</button>`).join('')}</div><div id="pbody"></div><div id="pstage" class="infoline" hidden style="margin:6px 0"></div><button class="btn primary" id="pok">${t('ok')}</button> <button class="btn" id="px">${t('cancel')}</button>`;
  $('px').onclick=()=>{ pickStaged=null; m.hidden=true; };
  $('pok').onclick=()=>{ if(!pickStaged) return; const s=pickStaged; pickStaged=null; m.hidden=true; setPoint(which,s.pt,s.label,s.zoom); };
  box.querySelectorAll('[data-t]').forEach(b=>b.onclick=async()=>{ const k=b.dataset.t;
    if(k==='search'){ openSearch(which); return; }
    if(k==='map'){ pinReturn=true; m.hidden=true; startPin(which); return; }
    if(k==='me'){ $('pbody').textContent=t('waitingGps'); const p=await locate(); if(p){ pickStaged={which,pt:p,label:t('myloc'),zoom:14}; if(mapReady) map.easeTo({center:p,zoom:14}); } openPicker(which,'list'); return; }
    openPicker(which,'list'); });
  if(tab==='map'){ openPicker(which,'list'); return;
  } else { $('pbody').innerHTML=`<div class="citygrid">${CITIES.map((c,i)=>`<button class="btn${pickStaged&&pickStaged.ci===i?' sel':''}" data-ci="${i}">${esc(lang==='ar'?c[0]:c[1])}</button>`).join('')}</div>`;
    $('pbody').querySelectorAll('[data-ci]').forEach(b=>b.onclick=()=>{ const c=CITIES[+b.dataset.ci]; pickStaged={which,pt:[c[3],c[2]],label:lang==='ar'?c[0]:c[1],zoom:9,ci:+b.dataset.ci};
      $('pbody').querySelectorAll('[data-ci]').forEach(x=>{ const on=x===b; x.classList.toggle('sel',on); }); stageRender();
      if(mapReady) map.easeTo({center:[c[3],c[2]],zoom:9}); }); }
  stageRender();
}
let pinWhich=null,pinTm=null,pinSeq=0;
function startPin(which){ $('modal').hidden=true; pinWhich=which; document.body.classList.add('pinning'); $('pinMode').hidden=false; $('card').hidden=true;
  const start=(pickStaged&&pickStaged.which===which&&pickStaged.pt)||S[which]||(which==='to'&&S.from)||S.me; const z0=map.getZoom(), z=z0>13?12:Math.max(z0,5); if(start) map.jumpTo({center:start,zoom:z}); else map.jumpTo({zoom:z});
  $('pinHint').textContent=t('pinHint'); $('pinOk').textContent=t('pinConfirm'); $('pinX').textContent=t('cancel'); $('pinName').textContent=''; pinLookup(); }
function stopPin(){ pinWhich=null; document.body.classList.remove('pinning'); $('pinMode').hidden=true; }
async function pinLookup(){ const my=++pinSeq; const c=map.getCenter(); $('pinCoords').textContent=c.lat.toFixed(5)+', '+c.lng.toFixed(5); $('pinName').textContent='…';
  try{ const r=await fetchT(`${CFG.GEOCODER_URL}/reverse?lon=${c.lng}&lat=${c.lat}&lang=${lang==='ar'?'default':'en'}`,null,8000); const j=await r.json(); if(my!==pinSeq) return; const p=(j.features&&j.features[0]&&j.features[0].properties)||{}; const nm=[p.name,p.street,p.district||p.city||p.county,p.state].filter(Boolean).join('، '); $('pinName').textContent=nm||''; }catch{ if(my===pinSeq){ $('pinName').textContent=''; } } }
function pinInit(){ map.on('move',()=>{ if(!pinWhich) return; const c=map.getCenter(); $('pinCoords').textContent=c.lat.toFixed(5)+', '+c.lng.toFixed(5); });
  map.on('moveend',()=>{ if(!pinWhich) return; clearTimeout(pinTm); pinTm=setTimeout(pinLookup,800); });
  $('pinOk').onclick=()=>{ const c=map.getCenter(); const w=pinWhich; const nm=($('pinName').textContent||'').replace('…','')||t('pinned'); stopPin();
    if(pinReturn){ pinReturn=false; pickStaged={which:w,pt:[c.lng,c.lat],label:nm}; openPicker(w,'list'); }
    else setPoint(w,[c.lng,c.lat],nm); };
  $('pinX').onclick=()=>{ const w=pinWhich, ret=pinReturn; pinReturn=false; stopPin(); if(ret) openPicker(w,'list'); }; }

// ---------- wire up ----------
document.querySelectorAll('#plan .field').forEach((f,i)=>f.onclick=()=>openPicker(i?'to':'from'));
$('langBtn').onclick=()=>{lang=lang==='ar'?'en':'ar';LS.set('lang',lang);applyLang();renderCats();poiDraw();renderQR();};
$('carBtn').onclick=openCars; $('infoBtn').onclick=openInfo; $('offBtn').onclick=openOffline; $('tripsBtn').onclick=openTrips;
function netTag(){const el=$('offTag');el.hidden=navigator.onLine;el.textContent=t('offOffline');}
addEventListener('online',()=>{ netTag(); if(S.nav&&window.__offAnn){ window.__offAnn=0; info('net_back',20000); } });addEventListener('offline',()=>{ netTag(); if(S.nav){ window.__offAnn=1; info('no_internet',30000); } });netTag(); $('reportBtn').onclick=openReport;
$('goBtn').onclick=()=>startNav(false); $('simBtn').onclick=()=>startNav(true); $('backRouteBtn').onclick=()=>clearRoute(); $('stopBtn').onclick=()=>{ const was=S.nav&&!S.nav.done; stopNav(); if(was) playClip('nav_end',null); }; $('rerBtn').onclick=openReroute;
$('locBtn').onclick=async()=>{
  const g=NG();
  if(g){ try{
    const p=await g.checkPermissions();
    if(p.location!=='granted'&&p.coarseLocation!=='granted'){
      if(p.location==='denied'&&p.coarseLocation==='denied'){ openAppSettings(); return; } // permanently denied: popup will never show, go straight to settings
      try{ const q=await g.requestPermissions({permissions:['location','coarseLocation']}); if(q.location!=='granted'&&q.coarseLocation!=='granted') return; }
      catch(e){ if(/not enabled/i.test(e&&(e.message||e.code)||'')) openLocSettings(); return; }
    }
  }catch(e){ if(/not enabled/i.test(e&&(e.message||e.code)||'')){ openLocSettings(); return; } } }
  const p=await locate(); if(p&&mapReady) map.easeTo({center:p,zoom:14});
};
// v1.1.65: inline SVG icons for the look toggle - the emoji glyphs (🌙/🌓) are missing from some phone fonts and show as empty boxes
const LOOK_ICONS={
 day:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19"/></svg>',
 night:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
 auto:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/></svg>'};
function setLookIcon(v){ if($('lookBtn')) $('lookBtn').innerHTML=LOOK_ICONS[v]||LOOK_ICONS.auto; }
if($('lookBtn')) $('lookBtn').onclick=()=>{ if(!window.Look||!mapReady) return; const v=Look.cycle(); const ar=lang==='ar'; setLookIcon(v); toast(ar?({auto:'الخريطة: تلقائي حسب الوقت',day:'الخريطة: نهاري',night:'الخريطة: ليلي'})[v]:({auto:'Map: auto by time',day:'Map: day',night:'Map: night'})[v]); };
if($('lookBtn')&&window.Look) setLookIcon(Look.mode());
$('layerBtn').onclick=()=>{ if(!mapReady) return; const vis=map.getLayoutProperty('ev-dot','visibility')!=='none'; for(const l of ['ev-dot','ev-area']) map.setLayoutProperty(l,'visibility',vis?'none':'visible'); toast(vis?(lang==='ar'?'تم إخفاء البلاغات':'Reports hidden'):(lang==='ar'?'تم إظهار البلاغات':'Reports shown')); };
document.querySelectorAll('#simctl [data-sp]').forEach(b=>b.onclick=()=>{ if(S.nav) S.nav.mult=+b.dataset.sp; document.querySelectorAll('#simctl [data-sp]').forEach(x=>x.classList.toggle('on',x===b)); });
$('modal').addEventListener('click',e=>{ if(e.target.id==='modal'&&LS.get('consent',false)) $('modal').hidden=true; });
// Android back button: one history entry for the whole overlay+route session; back closes the top screen, then stops navigation, then clears the route; exits only from the plain idle map
(function(){ const stack=[]; let armed=false, selfBack=false, queued=false, exitUntil=0;
  function reconcile(){ queued=false;
    if(!armed){ armed=true; try{ history.pushState({er:1},''); }catch{} }
  }
  function sched(){ if(!queued){ queued=true; setTimeout(reconcile,0); } }
  window.__backSched=sched; sched();
  addEventListener('popstate',()=>{ if(selfBack){ selfBack=false; return; }
    armed=false; const top=stack.pop();
    if(top){ top.close(); sched(); return; }
    if(S.nav){ stopNav(); sched(); return; }
    if(S.route){ clearRoute(); sched(); return; }
    // plain idle map: first back asks, second back within the window exits (no entry re-armed until the window passes)
    exitUntil=Date.now()+2500; toast(t('exitAgain'),2400);
    setTimeout(()=>{ if(Date.now()>=exitUntil&&!armed) sched(); },2600);
  });
  function watch(id,close){ const el=$(id); if(!el) return;
    new MutationObserver(()=>{ const i=stack.findIndex(x=>x.id===id);
      if(!el.hidden&&i<0){ stack.push({id,close}); sched(); }
      else if(el.hidden&&i>=0){ stack.splice(i,1); sched(); }
    }).observe(el,{attributes:true,attributeFilter:['hidden']});
  }
  watch('modal',()=>{ $('modal').hidden=true; });
  watch('card',()=>{ $('card').hidden=true; });
  watch('pinMode',()=>{ stopPin(); });
})();

// draggable bottom sheet: pull down to minimize, pull up to expand (grip handle at the top of the sheet)
(function(){ const sh=$('sheet'); if(!sh) return; let cur=0, base=0, startY=0, dragging=false, lastDrag=0;
  const grip=document.createElement('div'); grip.id='grip'; sh.prepend(grip);
  const off=()=>Math.max(0, sh.offsetHeight-strip());
  const strip=()=>{ const was=sh.classList.contains('min'); sh.classList.add('min'); let h=26; for(const id of ['grip','summary','actions']){ const el=$(id); if(el&&!el.hidden) h+=el.offsetHeight; } if(!was) sh.classList.remove('min'); return h; };
  const apply=v=>{ cur=Math.min(off(),Math.max(0,v)); sh.classList.toggle('min',cur>4); sh.style.transform=cur?`translateY(${cur}px)`:''; placeFabs(); };
  window.__sheetReset=()=>{ cur=0; sh.style.transition=''; sh.style.transform=''; placeFabs(); };
  const start=y=>{ if(document.body.classList.contains('nav')) return; dragging=true; startY=y; base=cur; sh.style.transition='none'; };
  const move=y=>{ if(dragging){ const v=base+(y-startY); if(Math.abs(y-startY)>8) lastDrag=Date.now(); apply(v); } };
  const end=()=>{ if(!dragging) return; dragging=false; sh.style.transition='transform .22s'; apply(cur>off()/2?off():0); setTimeout(placeFabs,260); };
  grip.addEventListener('touchstart',e=>start(e.touches[0].clientY),{passive:true});
  grip.addEventListener('touchmove',e=>move(e.touches[0].clientY),{passive:true});
  grip.addEventListener('touchend',end);
  grip.addEventListener('mousedown',e=>{ start(e.clientY); const mm=ev=>move(ev.clientY), mu=()=>{ end(); removeEventListener('mousemove',mm); removeEventListener('mouseup',mu); }; addEventListener('mousemove',mm); addEventListener('mouseup',mu); });
  grip.addEventListener('click',()=>{ if(Date.now()-lastDrag<300) return; if(document.body.classList.contains('nav')) return; sh.style.transition='transform .22s'; apply(cur>0?0:off()); setTimeout(placeFabs,260); });
  new ResizeObserver(()=>{ if(!dragging&&cur>4){ cur=off(); sh.style.transform=`translateY(${cur}px)`; placeFabs(); } }).observe(sh);
})();
document.querySelectorAll('.sndbtn').forEach(b=>b.onclick=sndToggle); sndUpdate(); applyLang(); renderCats(); renderQR(); $('speedo').onclick=()=>{ const v=!LS.get('spdWarn',true); LS.set('spdWarn',v); toast(v?t('spdOn'):t('spdOff'),2500); playClip(v?'speed_on':'speed_off',null,true); }; addEventListener('resize',placeCats); try{initMap();}catch(e){console.log("map init failed",e.message)} loadEvents(); setInterval(loadEvents,60000); consent();
window.__S=S; window.__fixStepDirs=fixStepDirs; window.__clipFor=clipFor; window.__ttRoute=ttRoute; window.__prepRoute=prepRoute; window.__tollInfoT=tollInfo; window.__test={zoomFor,isRampStep,openSearch,roadId,ttsAfter,roadClass,tollAt,eventClips,afterClips,playAfter,info,destSide,instruction,startNav,voiceLine,voiceKind,vpick,pointAt,camApply,prepRoute,onFix,fetchRoutes,fetchValhalla,decodeShape,vhRoute,planRoute,avoidAhead,openReroute,sendReport,offerAltMidTrip,speak,arSpoken,webSpeak,sndToggle,ttsNative,renderSummary,showCard,loadCongestion,congDelay,applyCongestion,rankRoutes,loadLiveTraffic,liveDelay,routeColored,corridorAt,anchorCandidates,planRoute,fetchTomTomRoutes,ttRoute,slimRoute,useTrip};

new ResizeObserver(placeFabs).observe($('sheet')); addEventListener('resize',()=>{placeFabs();placeCats();}); placeFabs();

function collapseAttr(){ document.querySelectorAll('.maplibregl-ctrl-attrib').forEach(e=>{e.classList.remove('maplibregl-compact-show');e.removeAttribute('open');}); }
setTimeout(()=>{ document.querySelectorAll('.maplibregl-ctrl-attrib').forEach(e=>e.classList.add('maplibregl-compact-show')); },300); setTimeout(collapseAttr,7000); (function w(){ if(window.map||typeof map!=='undefined'&&map){ try{ map.once('dragstart',collapseAttr); }catch{} } else setTimeout(w,500); })();

setTimeout(()=>{const s=document.getElementById('splash'); if(s){s.classList.add('hide'); setTimeout(()=>s.remove(),600);}},4000); // Salem: splash stays 4s
})();
