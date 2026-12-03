// Offline maps manager: downloads the tiles for a chosen area into the cache that sw.js serves from.
(() => {
'use strict';
const CACHE='maps-v1', TILE_CAP=6000;
const LS={get:(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const lon2x=(lon,z)=>Math.floor((lon+180)/360*2**z);
const lat2y=(lat,z)=>{const r=lat*Math.PI/180;return Math.floor((1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**z);};
function tilesFor(b,maxZ){const out=[];for(let z=0;z<=maxZ;z++){const x0=lon2x(b[0],z),x1=lon2x(b[2],z),y0=lat2y(b[3],z),y1=lat2y(b[1],z);for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)out.push([z,x,y]);}return out;}
function countTiles(b,maxZ){let n=0;for(let z=0;z<=maxZ;z++){n+=(lon2x(b[2],z)-lon2x(b[0],z)+1)*(lat2y(b[1],z)-lat2y(b[3],z)+1);}return n;}
const fT=(u,opt,ms)=>{const c=new AbortController();const t=setTimeout(()=>c.abort(),ms||20000);if(opt&&opt.signal)opt.signal.addEventListener('abort',()=>c.abort());return fetch(u,Object.assign({},opt||{},{signal:c.signal})).finally(()=>clearTimeout(t));};
async function styleInfo(styleUrl){
  const st=await (await fT(styleUrl)).json(); const srcs=Object.values(st.sources).filter(s=>s.type==='vector'&&s.url);
  const tj=srcs.length?await (await fT(srcs[0].url)).json():null;
  const fonts=new Set(); st.layers.forEach(l=>{const f=l.layout&&l.layout['text-font']; if(Array.isArray(f)) f.forEach(x=>typeof x==='string'&&fonts.add(x));});
  return {st,tj,fonts:[...fonts]};
}
async function baseFiles(styleUrl,info){ // files needed for any area: style, tilejson, sprite, glyphs
  const u=[styleUrl]; Object.values(info.st.sources).forEach(s=>{if(s.url)u.push(s.url);});
  if(info.st.sprite){for(const s of ['.json','.png','@2x.json','@2x.png']) u.push(info.st.sprite+s);}
  const ranges=['0-255','256-511','1536-1791','64256-64511','65024-65279','65280-65535'];
  for(const f of info.fonts) for(const r of ranges) u.push(info.st.glyphs.replace('{fontstack}',encodeURIComponent(f)).replace('{range}',r));
  return u;
}
function tileUrl(tpl,z,x,y){return tpl.replace('{z}',z).replace('{x}',x).replace('{y}',y);}
async function download(area,styleUrl,onProgress,signal){
  const info=await styleInfo(styleUrl); const tpl=info.tj.tiles[0]; const maxNative=info.tj.maxzoom||14;
  const files=(await baseFiles(styleUrl,info)).map(u=>[u]);
  const tiles=tilesFor(area.bbox,Math.min(area.maxZ,maxNative)).map(([z,x,y])=>[tileUrl(tpl,z,x,y)]);
  const all=files.concat(tiles); let done=0,bytes=0,failed=0; const cache=await caches.open(CACHE);
  const worker=async()=>{ while(all.length&&!signal.aborted){ const [u]=all.shift();
      try{ if(!(await cache.match(u))){ const r=await fT(u,{signal},20000); if(r.ok){ const b=await r.clone().blob(); bytes+=b.size; await cache.put(u,r);} else failed++; } }catch(e){ if(signal.aborted) return; failed++; }
      done++; onProgress(done,files.length+tiles.length,bytes,failed); } };
  await Promise.all(Array.from({length:6},worker));
  return {bytes,failed,aborted:signal.aborted,total:files.length+tiles.length};
}
async function remove(area,styleUrl){
  const info=await styleInfo(styleUrl).catch(()=>null); if(!info) return; const tpl=info.tj.tiles[0]; const cache=await caches.open(CACHE);
  for(const [z,x,y] of tilesFor(area.bbox,Math.min(area.maxZ,info.tj.maxzoom||14))) await cache.delete(tileUrl(tpl,z,x,y));
}
window.OfflineMaps={countTiles,download,remove,TILE_CAP,list:()=>LS.get('offlineAreas',[]),save:a=>LS.set('offlineAreas',a)};
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
