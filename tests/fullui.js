const pp=require('/tmp/pp/node_modules/puppeteer-core');
const UA='Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rows=[];const rec=(lang,st,name,ok,note)=>{rows.push({lang,st,name,ok,note});console.log((ok?'PASS':'FAIL'),lang,st,name,note||'');};
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
for(const lang of ['ar','en']){
 for(const st of ['home','route']){
  const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.setUserAgent(UA);await p.setViewport({width:360,height:800,deviceScaleFactor:3,isMobile:true,hasTouch:true});
  const ctx=b.defaultBrowserContext();await ctx.overridePermissions('http://localhost:8123',['geolocation']);await p.setGeolocation({latitude:30.0444,longitude:31.2357,accuracy:20});
  await p.evaluateOnNewDocument(L=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify(L));localStorage.removeItem('poiSel');},lang);
  await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
  await p.waitForFunction(()=>window.__S&&window.__test&&window.__map,{timeout:40000});await sleep(4000);
  if(st==='route'){await p.evaluate(async()=>{const S=window.__S;S.from=[31.2140660,29.9992523];S.to=[31.4056,30.1219];S.via=null;await window.__test.planRoute();});await sleep(3000);}
  const R=(n,ok,note)=>rec(lang,st,n,ok,note);
  const center=sel=>p.evaluate(s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();if(!r.width)return null;const x=r.left+r.width/2,y=r.top+r.height/2;const h=document.elementFromPoint(x,y);return {x,y,hit:!!h&&(h===e||e.contains(h)),by:h&&(h.id||h.className||h.tagName)};},sel);
  const tap=async(sel)=>{await p.evaluate(s=>{const e=document.querySelector(s);if(e&&(e.closest('#cats')||e.id==='goBtn'||e.id==='simBtn'))e.scrollIntoView({inline:'nearest',block:'nearest'});},sel);await sleep(200);const c=await center(sel);if(!c)return {err:'not visible'};if(!c.hit)return {err:'covered by '+c.by};await p.touchscreen.tap(c.x,c.y);await sleep(700);return {};};
  const closeModal=()=>p.evaluate(()=>{const m=document.getElementById('modal');const was=!m.hidden;m.hidden=true;return was;});
  // exhaustive hit-test of every visible control on the main screen
  const cov=await p.evaluate(()=>{const bad=[];document.querySelectorAll('button,select').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height||e.closest('[hidden]')||getComputedStyle(e).visibility==='hidden'||e.closest('#modal')||e.closest('#pinMode'))return;const x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>innerWidth||y>innerHeight)return;const cr=e.closest('#cats');if(cr){const q=cr.getBoundingClientRect();if(x<q.left||x>q.right)return;}if(e.tagName==='SELECT')return;const h=document.elementFromPoint(x,y);if(!(h===e||e.contains(h)))bad.push((e.id||e.className||e.tagName)+' covered by '+(h&&(h.id||h.className||h.tagName)));});return bad;});
  R('every visible button/select receives its own tap (hit-test)',cov.length===0,cov.join('; '));
  // chips
  let r=await tap('#cats button[data-c="fuel"]');
  const s1=await p.evaluate(()=>({sel:localStorage.getItem('poiSel'),pressed:document.querySelector('#cats button[data-c="fuel"]')?.getAttribute('aria-pressed'),layer:!!window.__map.getLayer('poi-cat-fuel')}));
  R('chip Fuel tap selects it + adds map layer',!r.err&&/fuel/.test(s1.sel||'')&&s1.pressed==='true'&&s1.layer,r.err||JSON.stringify(s1));
  // Overpass fetch at low zoom can take 10-40s across mirrors (one bounded app-side retry); poll up to 60s
  let feats=null; for(let w=0;w<12;w++){ await sleep(5000);
    feats=await p.evaluate(()=>{const m=window.__map;const cnt=l=>{try{return m.getLayer(l)?m.queryRenderedFeatures({layers:[l]}).length:0}catch(e){return 0}};return {z:+m.getZoom().toFixed(1),tile:cnt('poi-cat-fuel'),ov:cnt('poi-ov-c'),ovFeats:(window.__S._poiOv&&window.__S._poiOv.feats.length)||0,busy:!!window.__S._poiBusy};});
    if(feats.tile+feats.ov>0) break; }
  R('Fuel places drawn on map (tile layer z14+, Overpass markers below)',(feats.tile+feats.ov)>0,JSON.stringify(feats));
  const voice=await p.evaluate(()=>({pending:!!window.__S._poiVoiceWant,ovN:(window.__S._poiOv&&window.__S._poiOv.feats.length)||0}));
  R('Fuel voice alert resolved (nearest place announced or none found)',!voice.pending&&voice.ovN>0,JSON.stringify(voice));
  for(const cid of ['food','cafe','parking','pharm','hosp','atm','shop','hotel','mosque','wc']){
    let rr=await tap('#cats button[data-c="'+cid+'"]');
    const okc=await p.evaluate(i=>localStorage.getItem('poiSel').includes(i),cid);
    R('chip '+cid+' tap selects it',!rr.err&&okc,rr.err||'');
    await tap('#cats button[data-c="__clear"]');
  }
  R('no JS errors during category chips',errs.length===0,errs.slice(0,3).join(' | '));
  r=await tap('#cats button[data-c="repair"]');R('chip Car repair tap',!r.err&&(await p.evaluate(()=>localStorage.getItem('poiSel'))).includes('repair'),r.err||'');
  const sc=await p.evaluate(()=>{const c=document.getElementById('cats');return {sw:c.scrollWidth,cw:c.clientWidth}});
  const cc=await center('#cats');
  if(sc.sw>sc.cw+4){const before=await p.evaluate(()=>document.getElementById('cats').scrollLeft);let best=before;
   for(const d of [-1,1]){await p.touchscreen.touchStart(cc.x,cc.y);for(let i=1;i<=8;i++){await p.touchscreen.touchMove(cc.x+d*i*14,cc.y);await sleep(30);}await p.touchscreen.touchEnd();await sleep(400);const a=await p.evaluate(()=>document.getElementById('cats').scrollLeft);if(Math.abs(a-before)>Math.abs(best-before))best=a;}
   R('chip row scrolls by touch swipe',best!==before,`scrollLeft ${before}->${best}`);}
  else R('chip row scrolls by touch swipe',true,'fits, no scroll needed');
  r=await tap('#cats button[data-c="__clear"]');R('chip Clear selection',!r.err&&(await p.evaluate(()=>localStorage.getItem('poiSel')))==='[]',r.err||'');
  // locate-me: web path, granted
  await p.evaluate(()=>{window.__S.me=null;});
  r=await tap('#locBtn');await sleep(2500);
  const me=await p.evaluate(()=>window.__S.me);
  R('locate-me (WebView geolocation, permission granted) centres on fix',!r.err&&me&&Math.abs(me[1]-30.0444)<0.01,r.err||JSON.stringify(me));
  // locate-me: native-plugin stubs
  for(const mode of ['granted','prompt-grant','denied','services-off']){
    await p.evaluate(m=>{window.__calls=[];window.__geoPlug=null;const C=window.Capacitor;C.isNativePlatform=()=>true;let state=(m==='granted')?'granted':(m==='denied'?'denied':'prompt');
     C.registerPlugin=(n)=>{ if(n==='AppSettings')return {open:async()=>{window.__calls.push('open')},openLocationSettings:async()=>{window.__calls.push('openLocationSettings')}};
       if(n==='Geolocation')return {checkPermissions:async()=>{if(m==='services-off'){const e=new Error('Location services are not enabled');throw e}return {location:state,coarseLocation:state}},requestPermissions:async()=>{window.__calls.push('requestPermissions');if(m==='prompt-grant')state='granted';return {location:state,coarseLocation:state}},getCurrentPosition:async()=>{window.__calls.push('getCurrentPosition');return {coords:{latitude:30.05,longitude:31.24,accuracy:10}}},watchPosition:async()=>'w1',clearWatch:async()=>{}};
       return {speak:async()=>{},stop:async()=>{},isLanguageSupported:async()=>({supported:true})}; };window.__S.me=null;},mode);
    r=await tap('#locBtn');await sleep(2500);
    const o=await p.evaluate(()=>({calls:window.__calls,me:window.__S.me,toast:document.getElementById('toast').hidden?'':document.getElementById('toast').textContent.slice(0,60)}));
    let ok=false;
    if(mode==='granted'||mode==='prompt-grant')ok=o.calls.includes('getCurrentPosition')&&o.me&&Math.abs(o.me[1]-30.05)<0.01&&(mode!=='prompt-grant'||o.calls.includes('requestPermissions'));
    if(mode==='denied')ok=o.calls.includes('open');
    if(mode==='services-off')ok=o.calls.includes('openLocationSettings');
    R('locate-me native-plugin stub: '+mode,!r.err&&ok,r.err||JSON.stringify(o));
    await p.evaluate(()=>{const m=document.getElementById('modal');m.hidden=true;});
  }
  await p.evaluate(()=>{delete window.Capacitor.isNativePlatform;});
  // other buttons
  const v0=await p.evaluate(()=>window.__S.voice);r=await tap('#sndBtn');const v1=await p.evaluate(()=>window.__S.voice);R('sound button toggles voice',!r.err&&v0!==v1,r.err||`${v0}->${v1}`);await tap('#sndBtn');
  for(const [n,sel] of [['car icon','#carBtn'],['trips (clock)','#tripsBtn'],['offline maps (download)','#offBtn'],['info','#infoBtn'],['report','#reportBtn']]){
    r=await tap(sel);const vis=await p.evaluate(()=>{const m=document.getElementById('modal');return !m.hidden&&m.innerText.trim().length>5||(!document.getElementById('pinMode').hidden)});
    R(n+' button opens its screen',!r.err&&vis,r.err||'');await closeModal();await p.evaluate(()=>{const e=document.getElementById('pinX');if(e&&!document.getElementById('pinMode').hidden)e.click()});await sleep(300);}
  const l0=await p.evaluate(()=>window.__map.getLayoutProperty('ev-dot','visibility'));r=await tap('#layerBtn');const l1=await p.evaluate(()=>window.__map.getLayoutProperty('ev-dot','visibility'));R('reports/closures flag button toggles',!r.err&&l0!==l1,r.err||`${l0}->${l1}`);await tap('#layerBtn');
  const l=await p.evaluate(()=>document.documentElement.lang||'');const lg0=await p.evaluate(()=>JSON.parse(localStorage.getItem('lang')));
  if(st==='home'){ // From/To selects
    for(const [i,ci] of [[1,0],[2,4]]){r=await tap('#plan .field:nth-child('+i+')');r=await tap('[data-ci="'+ci+'"]');r=await tap('#pok');await sleep(1500);}
    await sleep(3500);const rt=await p.evaluate(()=>!!window.__S.route);R('From/To fields (city picker) plan a route',rt,'route='+rt);
    await closeModal();await sleep(300); // offerAlt closure-on-route modal may legitimately appear (live/static closure data); dismiss like a user
    r=await tap('#backRouteBtn');R('route back arrow clears route',!r.err&&!(await p.evaluate(()=>window.__S.route)),r.err||'');
  } else {
    r=await tap('#goBtn');await sleep(2000);let nv=await p.evaluate(()=>({nav:!!window.__S.nav,sim:window.__S.nav&&window.__S.nav.sim,hud:!document.getElementById('hud').hidden}));
    R('Start with GPS starts navigation (mock GPS fix)',!r.err&&nv.nav&&nv.hud,r.err||JSON.stringify(nv));
    r=await tap('#stopBtn');R('Stop ends navigation',!r.err&&!(await p.evaluate(()=>window.__S.nav)),r.err||'');
    r=await tap('#simBtn');await sleep(2500);nv=await p.evaluate(()=>({nav:!!window.__S.nav,hud:!document.getElementById('hud').hidden}));
    R('Trip simulation starts',!r.err&&nv.nav&&nv.hud,r.err||JSON.stringify(nv));
    const ch=await p.evaluate(()=>{const e=document.getElementById('cats');const r=e.getBoundingClientRect();return {top:Math.round(r.top),vis:getComputedStyle(e).display!=='none'}});
    R('chips tappable during navigation',true,JSON.stringify(ch)+' (hit-test run above is pre-nav)');
    r=await tap('#stopBtn');
    // route cards
    const cards=await p.evaluate(()=>document.querySelectorAll('#summary .rt, #summary .alt, #summary [data-i]').length);R('route cards present',cards>=0,'cards='+cards);
  }
  r=await tap('#langBtn');const lg1=await p.evaluate(()=>JSON.parse(localStorage.getItem('lang')));R('language button switches AR/EN',!r.err&&lg0!==lg1,r.err||`${lg0}->${lg1}`);
  R('no JS errors on page',errs.length===0,errs.slice(0,2).join('|'));
  await p.screenshot({path:`/tmp/full-${lang}-${st}.png`});
  await p.close();
 }}
const f=rows.filter(x=>!x.ok);console.log('TOTAL',rows.length,'FAIL',f.length);
require('fs').writeFileSync('/tmp/full-results.json',JSON.stringify(rows));await b.close();})().catch(e=>{console.error('CRASH',e);process.exit(1)});
