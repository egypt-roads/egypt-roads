// dirfix.js: provider label vs drawn route. Uses a REAL TomTom response (tests/data/tt-giza-assiut.json): instruction 18 is KEEP_LEFT (-45) but the geometry turns right.
const pp=require('puppeteer-core'),fs=require('fs');
const tt=JSON.parse(fs.readFileSync(__dirname+'/data/tt-giza-assiut.json','utf8')).routes[0];
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');localStorage.setItem('sound','true');window.__said=[];const o={speak:u=>window.__said.push(u.text),cancel(){},getVoices:()=>[],pause(){},resume(){}};try{Object.defineProperty(window,'speechSynthesis',{value:o,configurable:true});window.SpeechSynthesisUtterance=function(t){this.text=t};}catch(e){}});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__test&&window.__ttRoute&&window.__S.cong&&window.__map,{timeout:40000});await new Promise(r=>setTimeout(r,5000));
const res=await p.evaluate(async(rt)=>{
  const T=window.__test,S=window.__S;
  const raw=window.__ttRoute(rt); const rawMod=raw.legs[0].steps.map(s=>s.maneuver.modifier);
  const lineRaw=T.voiceLine('C',raw.legs[0].steps[18],20,raw.legs[0].steps[18].name);
  const r=window.__prepRoute(window.__ttRoute(rt)); const st=r.legs[0].steps;
  const fixes=st.map((s,i)=>s._dirFix?{i,was:s._dirFix.was,now:s._dirFix.now,deg:s._dirFix.deg}:null).filter(Boolean);
  const lineFix=T.voiceLine('C',st[18],20,st[18].name);
  // sim drive through step 18
  S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
  window.__said.length=0; T.startNav(true); const n=S.nav; n.mult=4;
  const target=r._steps[18]; n.along=Math.max(0,(target._at-450)/r._scale);
  const hud=[]; const t0=Date.now();
  while(Date.now()-t0<60000&&S.nav){ const idx=n.stepIdx; hud.push({i:idx,instr:document.getElementById('hudInstr').textContent,ic:document.getElementById('hudIcon').textContent}); if(idx>=18) break; await new Promise(r2=>setTimeout(r2,300)); }
  await new Promise(r2=>setTimeout(r2,2500));
  return {rawMod18:rawMod[18],mod18:st[18].maneuver.modifier,lineRaw,lineFix,fixes,said:window.__said.slice(),clips:window.__clipLog.slice(),hud:hud.slice(-3),geo18:st[18]._geoTurn};
},tt);
console.log(JSON.stringify(res,null,1));
const ok=[];const a=(n,c)=>{ok.push(c);console.log(c?'PASS':'FAIL',n)};
a('raw provider label for step 18 is LEFT (reproduces the bug)',/left/.test(res.rawMod18)&&/شمال/.test(res.lineRaw));
a('after check: step 18 modifier is RIGHT',/right/.test(res.mod18));
a('voice line for step 18 says right, not left',/يمين/.test(res.lineFix)&&!/شمال/.test(res.lineFix));
a('only genuinely contradicted steps were changed (<=3)',res.fixes.length<=3);
const nd=x=>x.replace(/[\u064B-\u0652]/g,'');const said18=res.said.map(nd).filter(x=>/يمين|شمال/.test(x));
a('simulated drive: fork voice is a RIGHT-side clip (no left clip played)',res.clips.some(x=>/right/.test(x))&&!res.clips.some(x=>/left/.test(x)),res.clips.join(','));
a('no JS errors',errs.length===0);
console.log('ERRS',errs.slice(0,3));
await b.close();process.exit(ok.every(Boolean)?0:1);})().catch(e=>{console.error('CRASH',e);process.exit(2)});
