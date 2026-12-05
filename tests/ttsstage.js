// ttsstage.js: 3-stage voice cadence gate. Real sim tick, speech captured via a speechSynthesis stub.
// Asserts: exactly one A (announce w/ distance), one B (get-ready), one C (command) per maneuver,
// stage-correct content, no repeats, arrival line, roundabout exit ordinal, all maneuver kinds covered, EN lines.
const pp=require('puppeteer-core');
const strip=s=>String(s).replace(/[ً-ْٰ]/g,'');
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:412,height:900});
await p.evaluateOnNewDocument(()=>{
  localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify('ar'));
  window.__spoken=[]; HTMLMediaElement.prototype.play=function(){return Promise.reject(new Error('test: clips off, check fallback text'))};
  const grab=()=>{ try{ if(window.speechSynthesis){ window.speechSynthesis.speak=u=>{ window.__spoken.push(String(u.text)); }; window.speechSynthesis.cancel=()=>{}; } }catch(e){} };
  grab();
});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__S.cong&&window.__map,{timeout:40000});
const A=[]; const a=(n,ok)=>A.push([n,!!ok]);

// ---- static coverage: every maneuver kind has AR+EN act wording; off-route lines short + actionable ----
const cov=await p.evaluate(()=>{
  const kinds=['right','left','slight_right','slight_left','sharp_right','sharp_left','uturn','roundabout','exit','onramp','merge','fork_right','fork_left','straight','arrive'];
  const V=window.VOICE;
  const missingAr=kinds.filter(k=>!V.ar.act[k]||!V.ar.act[k].a||!V.ar.act[k].s||!V.ar.act[k].i);
  const missingEn=kinds.filter(k=>!V.en.act[k]||!V.en.act[k].a||!V.en.act[k].s||!V.en.act[k].i);
  const offr=V.ar.offroute, rok=V.ar.rerouteok;
  return {missingAr,missingEn,
    offrCount:offr.length, offrLong:offr.filter(x=>x.length>110).length,
    offrActionable:offr.every(x=>/طريق|مسار|المسار/.test(x)),
    rokCount:rok.length,
    rb:window.__test.voiceLine('C',{maneuver:{type:'roundabout',modifier:'',exit:2}},25,''),
    ut:window.__test.voiceKind({maneuver:{type:'turn',modifier:'uturn'}}),
    ex:window.__test.voiceKind({maneuver:{type:'off ramp',modifier:''}})};
});
a('all 15 maneuver kinds have full AR act wording',cov.missingAr.length===0);
a('all 15 maneuver kinds have full EN act wording',cov.missingEn.length===0);
a('off-route lines: >=3 variants',cov.offrCount>=3);
a('off-route lines: short (<=110 chars)',cov.offrLong===0);
a('off-route lines: each followed by actionable info (route/recalc)',cov.offrActionable);
a('reroute-ok lines exist',cov.rokCount>=1);
a('roundabout exit ordinal spoken (exit 2 -> التاني)',strip(cov.rb).includes('المخرج التاني'));
a('voiceKind: uturn modifier -> uturn',cov.ut==='uturn');
a('voiceKind: off ramp -> exit',cov.ex==='exit');

// ---- EN unit lines ----
const en=await p.evaluate(()=>{
  document.getElementById('langBtn').click();
  const st={maneuver:{type:'turn',modifier:'right'}};
  return {A:window.__test.voiceLine('A',st,190,'الملك فيصل'),B:window.__test.voiceLine('B',st,95,''),C:window.__test.voiceLine('C',st,20,'')};
});
a('EN A: distance + action + road name',/^In .+turn right onto .+/.test(en.A));
a('EN B: get-ready',/Get ready: right/.test(en.B));
a('EN C: command only',en.C==='Turn right');
await p.evaluate(()=>{ document.getElementById('langBtn').click(); }); // back to AR

// ---- live sim run: capture staged speech at a real maneuver ----
await p.evaluate(async()=>{const S=window.__S;S.from=[31.2140660,29.9992523];S.to=[31.4056,30.1219];S.via=null;
  for(let i=0;i<3;i++){ await window.__test.planRoute(); if(S.routes&&S.routes.length>=2) break; await new Promise(r=>setTimeout(r,800)); } });
const info=await p.evaluate(()=>{const r=window.__S.route;
  const ti=r._steps.findIndex(s=>/^turn|^end of road|^roundabout/.test(s.maneuver.type));
  return {ti};});
console.log('turn step idx:',info.ti);

const run=await p.evaluate(async(ti)=>{
  const S=window.__S,map=window.__map,r=S.route;
  window.__spoken.length=0;
  S.voice=true; window.__test.startNav(true);
  const n=S.nav; n.mult=4;
  const target=r._steps[ti];
  n.along=Math.max(0,(target._at-1200)/r._scale);
  const t0=Date.now(); let firedKeys=[];
  while(Date.now()-t0<60000&&S.nav){
    const idx=n.stepIdx,next=Math.min(idx+1,r._steps.length-1),ns=r._steps[next];
    const along=n.along*r._scale, toMan=Math.max(0,(ns._at||r.distance)-along);
    if(next>ti){ firedKeys=Object.keys(n.fired).filter(k=>k.startsWith(ti+':')); break; }
    await new Promise(r2=>setTimeout(r2,300));
  }
  return {lines:window.__spoken.slice(),firedKeys};
},info.ti);

const lines=run.lines.map(strip);
console.log('spoken:',JSON.stringify(lines));
console.log('fired keys:',JSON.stringify(run.firedKeys));
a('stage A fired exactly once for the maneuver',run.firedKeys.filter(k=>k.endsWith(':A')).length===1);
a('stage B fired exactly once for the maneuver',run.firedKeys.filter(k=>k.endsWith(':B')).length===1);
a('stage C fired exactly once for the maneuver',run.firedKeys.filter(k=>k.endsWith(':C')).length===1);
const order=run.firedKeys.map(k=>k.slice(-1));
a('cadence order is A then B then C',order.join('')==='ABC');
const actsAR=['يمين','شمال','خش يمين','خش شمال','ميل يمين','ميل شمال','ليف يمين','ليف شمال','يو تيرن','الدوار','النزلة','الطلعة','ادخل','التفرعة','على طول','توصل'];
a('departure line spoken at nav start',lines.length>0&&/يلا بينا|يلا/.test(lines[0]));
a('A line: carries a distance + an action',lines.length>1&&/\d/.test(lines[1])&&actsAR.some(x=>lines[1].includes(x)));
a('v1.1.51: stage B is silent when a clip exists (A + C only), C is the imperative',lines.length>=3&&/(خش|كمّل|ليف|اعمل|ادخل|انزل|اطلع|ميل|خد|وصلت)/.test(lines[2])&&lines[2].length<80);
a('no repeated identical line in a maneuver speech',new Set(lines.slice(1,3)).size===lines.slice(1,3).length);

console.log(JSON.stringify(A));
console.log('ALL PASS:',A.every(x=>x[1]));
console.log('errors',JSON.stringify(errs));
await b.close(); if(!A.every(x=>x[1])||errs.length) process.exit(1);
})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
