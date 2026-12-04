// navcam2.js: REAL sim tick, started just before a ramp step. Asserts staged zoom + pitch actually hit the map.
const pp=require('puppeteer-core');
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:412,height:900});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify('ar'));});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__S.cong&&window.__map,{timeout:40000});
await p.evaluate(async()=>{const S=window.__S;S.from=[31.2140660,29.9992523];S.to=[31.4056,30.1219];S.via=null;
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=2) break; await new Promise(r=>setTimeout(r,800)); }});
const info=await p.evaluate(()=>{const r=window.__S.route;
  const ri=r._steps.findIndex(s=>/ramp|fork|merge/.test(s.maneuver.type));
  const ti=r._steps.findIndex(s=>/^turn|^end of road|^roundabout/.test(s.maneuver.type));
  return {ri,ti,steps:r._steps.map(s=>s.maneuver.type).join(','),len:r._len};});
console.log('rampIdx:',info.ri,'turnIdx:',info.ti,'types:',info.steps.split(',').slice(0,14).join(','));
const A=[]; const a=(n,ok)=>A.push([n,!!ok]);

async function driveTo(stepIdx,offset){
  return await p.evaluate(async({stepIdx,offset})=>{
    const S=window.__S,map=window.__map,r=S.route;
    if(!S.nav){ window.__test.startNav(true); }
    const n=S.nav; n.mult=4; // keep the REAL sim timer running
    const target=r._steps[stepIdx];
    n.along=Math.max(0,(target._at-offset)/r._scale);
    const out=[]; const t0=Date.now();
    while(Date.now()-t0<45000&&S.nav){
      const idx=n.stepIdx,next=Math.min(idx+1,r._steps.length-1),ns=r._steps[next];
      const along=n.along*r._scale, toMan=Math.max(0,(ns._at||r.distance)-along);
      out.push({ty:ns.maneuver.type,toMan:Math.round(toMan),z:+map.getZoom().toFixed(2),pitch:+map.getPitch().toFixed(1),camZ:n.camZ});
      if(next>stepIdx&&out.length>8) break; // passed the maneuver
      await new Promise(r2=>setTimeout(r2,400));
    }
    return out;
  },{stepIdx,offset});
}

const rs=await driveTo(info.ri,900);
console.log('ramp samples:',rs.length,'| maxZ:',Math.max(...rs.map(s=>s.z)),'| minPitch:',Math.min(...rs.map(s=>s.pitch)));
const win=rs.filter(s=>s.toMan<=420&&s.toMan>=0&&/ramp|fork|merge/.test(s.ty));
console.log('in-window:',JSON.stringify(win));
a('sim: pitch applied (>=50) while driving',Math.min(...rs.map(s=>s.pitch))>=50);
a('sim: zoom >=17.8 inside ramp approach window',win.some(s=>s.z>=17.8));

if(info.ti>0){
  const ts=(await driveTo(info.ti,3000)).slice(2); // long runway: baseline -> approach -> final; drop teleport-settle samples
  const isTurn=s=>/turn|end of road|roundabout|rotary/.test(s.ty);
  const far=ts.filter(s=>isTurn(s)&&s.toMan>1100), mid=ts.filter(s=>isTurn(s)&&s.toMan>350&&s.toMan<=700), fin=ts.filter(s=>isTurn(s)&&s.toMan<=200);
  console.log('turn far:',JSON.stringify(far.slice(0,4)),'mid:',JSON.stringify(mid.slice(0,4)),'final:',JSON.stringify(fin.slice(0,4)));
  if(far.length===0){ // this route's turn runway is blocked by nearer maneuvers: sample a dedicated baseline spot instead
    const bs=await p.evaluate(async()=>{const S=window.__S,map=window.__map,r=S.route,n=S.nav;
      // largest gap between consecutive steps, teleport to its middle (next maneuver >500m away)
      let best=0,gap=0; for(let i=0;i<r._steps.length-1;i++){ const g=r._steps[i+1]._at-r._steps[i]._at; if(g>gap){gap=g;best=i;} }
      n.along=(r._steps[best]._at+Math.min(500,gap*0.4))/r._scale;
      await new Promise(r2=>setTimeout(r2,1200));
      return {z:+map.getZoom().toFixed(2),gapM:Math.round(gap)};});
    console.log('baseline spot check (largest step gap',bs.gapM,'m): z=',bs.z);
    a('sim: zoom is 16.5 far from any maneuver (baseline)',bs.z<=16.6);
  } else a('sim: zoom is 16.5 far from any maneuver (baseline)',far.every(s=>s.z<=16.6));
  a('sim: staged zoom >=17.1 in turn approach',mid.length>0&&mid.every(s=>s.z>=17.1));
  a('sim: zoom >=17.8 in final turn window',fin.some(s=>s.z>=17.8));
}
console.log(JSON.stringify(A));
console.log('ALL PASS:',A.every(x=>x[1]));
console.log('errors',JSON.stringify(errs));
await b.close(); if(!A.every(x=>x[1])||errs.length) process.exit(1);
})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
