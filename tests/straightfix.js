// straightfix.js: real TomTom routes. TAKE_EXIT / KEEP_ / plain TURN labels on straight geometry must not produce "turn right".
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const D=f=>JSON.parse(fs.readFileSync(__dirname+'/data/'+f,'utf8')).routes[0];
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ttRoute&&window.__S.cong&&window.__map,{timeout:40000});await sleep(4000);
let bad=0,total=0;const R=[];
for(const f of ['tt-giza-assiut.json','tt-giza-minya.json','tt-cairo-alex.json']){
 const res=await p.evaluate(rt=>{const r=window.__prepRoute(window.__ttRoute(rt));const T=window.__test;return r._steps.map((s,i)=>({i,ty:s.maneuver.type,mod:s.maneuver.modifier||'',geo:s._geoTurn,kind:(s.maneuver.type==='arrive'||s.maneuver.type==='depart')?'':'x',kindV:(function(){try{return window.__test.voiceKind(s)}catch(e){return '?'}})()}))},D(f));
 for(const s of res){ if(s.geo==null) continue; total++; const plain=/^(right|left|sharp_left|sharp_right)$/.test(s.kindV); if(plain&&Math.abs(s.geo)<15){bad++;console.log('BAD',f,JSON.stringify(s));} }
 R.push(f+': '+res.length+' steps');}
console.log(R.join(' | '),'measured steps',total,'plain-turn-prompts on straight geometry:',bad);
const ok=bad===0&&errs.length===0;console.log(ok?'PASS':'FAIL','no plain "turn" prompt where geometry is straight (<15 deg)');
await b.close();process.exit(ok?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
