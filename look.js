// look.js (v1.1.62): premium map look on top of the OpenFreeMap "positron" style. Runtime paint tweaks only (no custom style file),
// so offline map download and tile sources are unchanged. Day / night, auto by clock with manual override. 3D buildings at zoom 16+.
(function(g){
const AMBER={motorway:'#f0a030',trunk:'#f4b350',primary:'#f9d391'};
const NIGHT_AMBER={motorway:'#d9942b',trunk:'#b9812a',primary:'#7a6a45'};
const P={ // [layer id, paint prop, day value, night value]; null day value = keep the style's own
 bg:[['background','background-color','#f3f1ec','#0f141a'],['water','fill-color','#c3dcec','#0b2231'],['park','fill-color','#dcebd3','#13201a'],['landuse_residential','fill-color','#ebe8e1','#141a21'],['landcover_wood','fill-color','#d8e6cf','#111b17'],['building','fill-color','#e2ddd3','#1b232c'],['waterway','line-color','#b5d2e4','#0b2231'],
  ['highway_minor','line-color','#ffffff','#2b343f'],['highway_path','line-color','#e8e6e1','#222a33'],['railway','line-color','#d9d6d0','#2a323b'],['aeroway-runway','line-color','#e9e6e0','#2b343f'],['aeroway-taxiway','line-color','#eceae4','#252d37'],['aeroway-area','fill-color','#eeece6','#171e26']],
 label:['label_other','label_village','label_town','label_state','label_city','label_city_capital','highway-name-major','highway-name-minor','highway-name-path','water_name_point_label','water_name_line_label','waterway_line_label','airport']
};
const orig=new Map();
function setP(m,id,prop,val){ if(!m.getLayer(id)) return; const k='p|'+id+'|'+prop; if(!orig.has(k)) orig.set(k,m.getPaintProperty(id,prop)); m.setPaintProperty(id,prop,val); }
function setL(m,id,prop,val){ if(!m.getLayer(id)) return; const k='l|'+id+'|'+prop; if(!orig.has(k)) orig.set(k,m.getLayoutProperty(id,prop)); m.setLayoutProperty(id,prop,val); }
function restore(m){ for(const [k,v] of orig){ const [t,id,prop]=k.split('|'); if(!m.getLayer(id)) continue; try{ if(t==='p') m.setPaintProperty(id,prop,v); else m.setLayoutProperty(id,prop,v); }catch{} } }
function scaleSize(ts,k){ if(typeof ts==='number') return +(ts*k).toFixed(2); if(Array.isArray(ts)&&ts[0]==='interpolate'){ return ts.map((x,i)=>(i>=3&&(i-3)%2===1)?scaleSize(x,k):x); } return ts; }
function cls(day){ const A=day?AMBER:NIGHT_AMBER; return ['match',['get','class'],['motorway'],A.motorway,['trunk'],A.trunk,['primary'],A.primary,day?'#ffffff':'#3a4452']; }
function applyMode(m,night){
  restore(m); const d=!night;
  for(const [id,prop,dv,nv] of P.bg) setP(m,id,prop,d?dv:nv);
  const casing=d?'#ffffff':'#0a0e13';
  for(const id of ['highway_motorway_inner','highway_motorway_bridge_inner','tunnel_motorway_inner']) setP(m,id,'line-color',d?AMBER.motorway:NIGHT_AMBER.motorway);
  for(const id of ['highway_motorway_casing','highway_motorway_bridge_casing','tunnel_motorway_casing','highway_major_casing']) setP(m,id,'line-color',casing);
  setP(m,'highway_major_inner','line-color',cls(d));
  setP(m,'highway_motorway_subtle','line-color',d?'rgba(240,160,48,.45)':'rgba(217,148,43,.4)');
  setP(m,'highway_major_subtle','line-color',d?'rgba(249,211,145,.6)':'rgba(122,106,69,.5)');
  for(const id of P.label){ setP(m,id,'text-color',d?'#2f3944':'#d3dae1'); setP(m,id,'text-halo-color',d?'#ffffff':'#0e1319'); setP(m,id,'text-halo-width',1.6);
    const ts=orig.has('l|'+id+'|text-size')?orig.get('l|'+id+'|text-size'):m.getLayoutProperty(id,'text-size'); if(ts!=null){ orig.set('l|'+id+'|text-size',ts); m.setLayoutProperty(id,'text-size',scaleSize(ts,1.25)); } }
  if(m.getLayer('look-3d')){ m.setPaintProperty('look-3d','fill-extrusion-color',d?'#e4dfd5':'#222b35'); }
  // v1.1.62: route look per mode (guarded: route layers are added after Look.init on first load)
  setP(m,'route-glow','line-opacity',0,.5);
  setP(m,'route','line-color',d?['coalesce',['get','color'],'#00b894']:['coalesce',['get','color'],'#2ee6a8']);
  setP(m,'route-outline','line-color',d?'#053228':'#011a14');
  g.Look.night=night; try{ document.documentElement.classList.toggle('nightmap',night); }catch{}
}
function add3d(m){ if(m.getLayer('look-3d')||!m.getSource('openmaptiles')) return; const first=(m.getStyle().layers.find(l=>l.type==='symbol')||{}).id;
  if(m.getLayer('building')) m.setLayerZoomRange('building',12,16);
  m.addLayer({id:'look-3d',type:'fill-extrusion',source:'openmaptiles','source-layer':'building',minzoom:16,paint:{'fill-extrusion-color':'#e4dfd5','fill-extrusion-height':['coalesce',['get','render_height'],6],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':0.88,'fill-extrusion-vertical-gradient':true}},first); }
function autoNight(){ const h=new Date().getHours(); return h>=18||h<6; }
function want(){ const v=localStorage.getItem('lookMode')||'auto'; return v==='night'?true:v==='day'?false:autoNight(); }
g.Look={mode:()=>localStorage.getItem('lookMode')||'auto',night:false,
  init(m){ this.m=m; try{ add3d(m); applyMode(m,want()); }catch(e){ console.warn('look',e); }
    clearInterval(this._t); this._t=setInterval(()=>{ try{ const w=want(); if(w!==this.night) applyMode(m,w); }catch{} },300000); },
  set(v){ localStorage.setItem('lookMode',v); try{ applyMode(this.m,want()); }catch(e){ console.warn('look',e); } },
  cycle(){ const o=['auto','day','night']; const v=o[(o.indexOf(this.mode())+1)%3]; this.set(v); return v; }};
})(typeof window!=='undefined'?window:globalThis);
