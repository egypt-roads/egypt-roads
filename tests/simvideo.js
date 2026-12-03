// simvideo.js: record a simulated nav run at x4 through a turn, one frame per sample, for the zoom ship gate.
const pp=require('puppeteer-core');const fs=require('fs');
(async()=>{fs.mkdirSync('/tmp/simv',{recursive:true});
const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:560,height:1244});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify('ar'));});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__S.cong&&window.__map,{timeout:40000});
await p.evaluate(async()=>{const S=window.__S;S.from=[31.2140660,29.9992523];S.to=[31.4056,30.1219];S.via=null;
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=2) break; await new Promise(r=>setTimeout(r,800)); }});
const info=await p.evaluate(()=>{const r=window.__S.route;
  const ti=r._steps.findIndex(s=>/^turn|^end of road|^roundabout/.test(s.maneuver.type));
  return {ti,steps:r._steps.map(s=>s.maneuver.type).join(',')};});
console.log('turn step:',info.ti,'|',info.steps.split(',').slice(0,10).join(','));
await p.evaluate((ti)=>{const S=window.__S,r=S.route; window.__test.startNav(true);
  const n=S.nav; n.mult=4; n.along=Math.max(0,(r._steps[ti]._at-1500)/r._scale);},info.ti);
let f=0;const log=[];
const t0=Date.now();
while(Date.now()-t0<90000){
  const s=await p.evaluate((ti)=>{const S=window.__S,map=window.__map,r=S.route; if(!S.nav) return null;
    const n=S.nav, idx=n.stepIdx,next=Math.min(idx+1,r._steps.length-1),ns=r._steps[next];
    const along=n.along*r._scale, toMan=Math.max(0,(ns._at||r.distance)-along);
    return {ty:ns.maneuver.type,toMan:Math.round(toMan),z:+map.getZoom().toFixed(2),pitch:+map.getPitch().toFixed(1),passed:next>ti};},info.ti);
  if(!s) break;
  log.push(s);
  await p.screenshot({path:`/tmp/simv/${String(f).padStart(3,'0')}.png`});
  f++;
  if(s.passed&&log.length>10) break;
  await new Promise(r=>setTimeout(r,280));
}
console.log('frames:',f);
console.log('zoom track:',log.map(s=>`z${s.z}@${s.toMan}m`).join(' '));
console.log('pitch min:',Math.min(...log.map(s=>s.pitch)),'| z max:',Math.max(...log.map(s=>s.z)));
console.log('errors',JSON.stringify(errs));
await b.close();})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
