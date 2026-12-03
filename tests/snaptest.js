const pp=require('puppeteer-core');
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{const t=m.text();if(/EN summary|snap<300/.test(t))console.log(t);});
await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify('ar'));});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__S.cong&&window.__map,{timeout:40000});
const A=[]; const a=(n,ok)=>A.push([n,!!ok]);

// ---- 1. pins ON roads: no snap note ----
const onroad=await p.evaluate(async()=>{
  const S=window.__S; S.from=[31.2851,29.8304]; S.to=[31.4056,30.1219]; S.via=null; S.routes=null; S.route=null; S.snap=null;
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=2) break; await new Promise(r=>setTimeout(r,800)); }
  const sum=document.getElementById('summary').innerText;
  return {routes:(S.routes||[]).length,snap:S.snap,noteShown:/من الطريق، والمسافة/.test(sum)};
});
a('on-road pins: routes planned',onroad.routes>=1);
a('on-road pins: snap distances small (<100m)',onroad.snap&&onroad.snap.from<100&&onroad.snap.to<100);
a('on-road pins: snap note NOT shown',!onroad.noteShown);

// ---- 2. destination tap deep inside airport grounds: nearest mapped ENTRANCE, snap note with entrance wording ----
const deep=await p.evaluate(async()=>{
  const S=window.__S; S.from=[31.2851,29.8304]; S.to=[31.4245,30.1141]; S.via=null; S.routes=null; S.route=null; S.snap=null;
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=2) break; await new Promise(r=>setTimeout(r,800)); }
  const sum=document.getElementById('summary').innerText;
  return {routes:(S.routes||[]).length,snap:S.snap,entNote:/من المدخل/.test(sum),toast:(document.getElementById('toast')||{}).textContent||'',km:S.route?+(S.route.distance/1000).toFixed(1):null,minKm:S.routes&&S.routes.length?+Math.min(...S.routes.map(r=>r.distance/1000)).toFixed(1):null};
});
a('deep-area airport tap: routes planned',deep.routes>=1);
a('deep-area airport tap: ENTRANCE target used (S.snap.toE)',deep.snap&&deep.snap.toE===true);
a('deep-area airport tap: destination snap >100m recorded',deep.snap&&deep.snap.to>100);
a('deep-area airport tap: entrance snap note shown (AR)',deep.entNote);
a('deep-area airport tap: entrance toast shown',/مدخل/.test(deep.toast));
a('deep-area airport tap: selected route within 1.45x of shortest',deep.km&&deep.minKm&&deep.km<=deep.minKm*1.45);
a('deep-area airport tap: shortest option 44-56km',deep.minKm&&deep.minKm>44&&deep.minKm<=56);

// ---- 2b. deep tap in an unmapped area: honest fallback (nearest road on trip side) ----
const fb=await p.evaluate(async()=>{
  const S=window.__S; S.from=[31.2851,29.8304]; S.to=[30.5000,30.5000]; S.via=null; S.routes=null; S.route=null; S.snap=null; // desert W of Cairo, no entrances mapped
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=1) break; await new Promise(r=>setTimeout(r,800)); }
  const sum=document.getElementById('summary').innerText;
  return {routes:(S.routes||[]).length,snap:S.snap,roadNote:/من الطريق، والمسافة/.test(sum),toast:(document.getElementById('toast')||{}).textContent||''};
});
a('unmapped deep tap: routes planned (fallback)',fb.routes>=1);
a('unmapped deep tap: no entrance flag',fb.snap&&!fb.snap.toE);
a('unmapped deep tap: road snap note shown',fb.snap&&fb.snap.to>100?fb.roadNote:true); // only when snap>100
a('unmapped deep tap: honest no-entrance toast (when snap>=300m)',(fb.snap&&fb.snap.to>=300)?/مفيش مدخل/.test(fb.toast):(console.log('snap<300, toast n/a'),true));

// ---- 3. EN locale wording (use the app's own toggle; a reload would re-force AR via onNewDocument) ----
await p.evaluate(()=>{ if(window.__S) document.getElementById('langBtn').click(); });
await new Promise(r=>setTimeout(r,600));
const en2=await p.evaluate(async()=>{
  const S=window.__S; S.from=[31.2851,29.8304]; S.to=[31.4245,30.1141]; S.via=null; S.routes=null; S.route=null; S.snap=null;
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=2) break; await new Promise(r=>setTimeout(r,800)); }
  const txt=document.getElementById('summary').innerText; console.log('EN summary snippet:',txt.slice(0,220));
  return /from the entrance|from the road/.test(txt);
});
a('EN: snap note shown in English',en2);

console.log('deep.km=',deep.km,'minKm=',deep.minKm,'fb.snap=',JSON.stringify(fb.snap)); console.log(JSON.stringify(A));
console.log('ALL PASS:',A.every(x=>x[1]));
console.log('errors',JSON.stringify(errs));
await b.close(); if(!A.every(x=>x[1])||errs.length) process.exit(1);
})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
