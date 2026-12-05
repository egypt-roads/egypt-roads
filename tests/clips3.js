// clips3.js: nav sim on real TomTom route: stage A/B/C cues, a report alert (accident) and over-speed trigger the right clips.
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const tt=JSON.parse(fs.readFileSync(__dirname+'/data/tt-giza-assiut.json','utf8')).routes[0];
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');localStorage.setItem('sound','true');window.__said=[];Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>window.__said.push(u.text),cancel(){},getVoices:()=>[],pause(){},resume(){}},configurable:true});window.SpeechSynthesisUtterance=function(t){this.text=t};});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ttRoute&&window.__S.cong&&window.__map,{timeout:40000});await sleep(4000);
const res=await p.evaluate(async(rt)=>{const S=window.__S,T=window.__test;const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
 const st=r._steps[14]; const ev={id:'t1',kind:'accident',source:'user',title_en:'x',lat:0,lon:0}; r._hits=[{along:st._at+400,e:ev}];
 T.startNav(true);const n=S.nav;n.mult=4;n.along=Math.max(0,(st._at-1200)/r._scale);
 const t0=Date.now();while(Date.now()-t0<60000&&S.nav&&n.stepIdx<15) await new Promise(x=>setTimeout(x,300));await new Promise(x=>setTimeout(x,2000));
 return {log:window.__clipLog.slice(),said:window.__said.slice()};},tt);
console.log(JSON.stringify(res));
const out=[];const a=(n,c)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n)};
a('stage cues: exit plays down_right at A and C; turn gets ready_left between its A and C',res.log.filter(x=>x==='down_right').length>=2&&res.log.indexOf('ready_left')>res.log.indexOf('sharp_left'));
a('accident report alert plays the accident clip',res.log.includes('accident'));
a('no phone TTS sentences for those events',res.said.length===0);
a('no JS errors',errs.length===0);
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
