// clips6.js (v1.1.55): road-name clips: matched road -> lead clip then road_<id>; unmatched Arabic name -> lead clip then phone TTS "على <name>"; continue with a name -> lead_continue.
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rt=JSON.parse(fs.readFileSync(__dirname+'/data/tt-giza-assiut.json','utf8')).routes[0];
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');localStorage.setItem('sound','true');window.__said=[];Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>window.__said.push(u.text),cancel(){},getVoices:()=>[],pause(){},resume(){}},configurable:true});window.SpeechSynthesisUtterance=function(t){this.text=t};});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ttRoute&&window.__S.cong&&window.__map&&window.__test&&window.roadMatch,{timeout:40000});await sleep(3000);
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
async function run(names){return p.evaluate(async(rt,names)=>{const S=window.__S,T=window.__test;const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
 let idx=3; for(let i=3;i<r._steps.length-1;i++){ const sp=r._steps[i]; if(sp._at-r._steps[i-1]._at>900&&/^(left|right)$/.test(window.__test.roadId?(sp.maneuver.modifier||''):'')){ idx=i; break; } } const nm={}; nm[idx]=names[3]; if(names[2]) nm[idx-1]=names[2]; for(const k in nm){ r._steps[+k].name=nm[k]; }
 if(S.nav) document.getElementById('stopBtn').click(); window.__clipLog.length=0; window.__said.length=0; T.startNav(true); const n=S.nav; n.mult=2; n.along=Math.max(0,(r._steps[idx]._at-450)/r._scale);
 const t0=Date.now(); while(Date.now()-t0<60000&&S.nav&&n.stepIdx<idx) await new Promise(x=>setTimeout(x,300)); await new Promise(x=>setTimeout(x,4500));
 return {T:window.__clipT.slice(-8),log:window.__clipLog.slice(),idx,said:window.__said.slice(),kind:window.__test.roadId(r._steps[idx]),m:r._steps[idx].maneuver};},rt,names);}
let r1=await run({3:'طريق القاهرة, اسيوط الزراعى',2:'شارع جانبي'}); console.log(JSON.stringify(r1));
a('matched road: lead clip then road_cairo_assiut_agri, no phone TTS',r1.log.some((x,i)=>x==='road_cairo_assiut_agri'&&i>0&&r1.log[i-1]!=='road_cairo_assiut_agri'&&!/^road_/.test(r1.log[i-1]))&&r1.said.length===0);
await sleep(3000);
let r2=await run({3:'شارع النصر الجديد القديم'}); console.log(JSON.stringify(r2));
a('unknown Arabic name: lead clip then phone TTS "على شارع النصر الجديد القديم"',r2.said.some(x=>/شارع النصر الجديد القديم/.test(x)&&/ع/.test(x)),JSON.stringify(r2.said));
await sleep(3000);
let r3=await run({3:'Some English Street'}); console.log(JSON.stringify(r3));
a('unknown English name: no phone TTS (lead clip only)',r3.said.length===0);
await sleep(3000);
let r4=await run({3:'The Ring Road',2:'Some Street'}); console.log(JSON.stringify(r4.log));
a('sim: English "The Ring Road" step plays road_ring_cairo after the lead clip, no phone TTS',r4.log.includes('road_ring_cairo')&&r4.said.length===0);
const m=await p.evaluate(()=>({a:roadMatch('طريق القاهرة, اسيوط الصحراوى الغربى'),b:roadMatch('طريق القاهرة, اسيوط الصحراوى'),c:roadMatch('El Dorry'),d:roadMatch('The Ring Road'),d2:roadMatch('Regional Ring Road'),d3:roadMatch('Ring Road'),e:roadMatch('طريق القاهرة, اسيوط الزراعى الجانبى'),f:roadMatch('طريق شرم الشيخ, دهب'),g1:roadMatch('Middle Ring Road'),g2:roadMatch('Middle Ring'),g3:roadMatch('Regional Ring'),g4:roadMatch('The Regional Ring Road'),g5:roadMatch('Regional Ring Road Side')}));
console.log(JSON.stringify(m));
a('matcher: west vs desert distinct, El Dorry ok, Ring Road -> ring_cairo, Regional Ring Road stays regional, side road none, Sharm-Dahab now sharm_dahab (v1.1.58)',m.a==='cairo_assiut_west'&&m.b==='cairo_assiut_desert'&&m.c==='ring_cairo'&&m.d==='ring_cairo'&&m.d3==='ring_cairo'&&m.d2==='ring_regional'&&m.e===null&&m.f==='sharm_dahab');
a('English rings: Middle Ring (Road) -> ring_middle, Regional Ring (Road) -> ring_regional, side variant none',m.g1==='ring_middle'&&m.g2==='ring_middle'&&m.g3==='ring_regional'&&m.g4==='ring_regional'&&m.g5===null,JSON.stringify(m));
a('no JS errors',errs.length===0,errs.join('|'));
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
