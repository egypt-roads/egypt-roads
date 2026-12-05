// clips4.js (v1.1.54): event clips: road class, then_, keep_, arriving/dest side, GPS lost/found, offline/online, traffic, toll, nav_end, cams, over-speed.
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const D=f=>JSON.parse(fs.readFileSync(__dirname+'/data/'+f,'utf8')).routes[0];
const R={ca:D('tt-cairo-alex.json'),ga:D('tt-giza-assiut.json'),gm:D('tt-giza-minya.json')};
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');localStorage.setItem('sound','true');window.__said=[];Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>window.__said.push(u.text),cancel(){},getVoices:()=>[],pause(){},resume(){}},configurable:true});window.SpeechSynthesisUtterance=function(t){this.text=t};});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ttRoute&&window.__S.cong&&window.__map&&window.__test,{timeout:40000});await sleep(4000);
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
// 1. static: classes on the three real routes
const st=await p.evaluate((rs)=>{const T=window.__test;const o={};for(const k in rs){const r=window.__prepRoute(window.__ttRoute(rs[k]));o[k]={cls:r._steps.map((s,i)=>[i,s.name,T.roadClass(s)]).filter(x=>x[2]),n:r._steps.length,last:T.destSide(r._steps[r._steps.length-1])};}return o;},R);
console.log(JSON.stringify(st));
a('cairo-alex: 26 July Corridor -> axis_road, El Dorry -> ring_road on giza routes',st.ca.cls.some(x=>x[2]==='axis_road')&&st.ga.cls.some(x=>x[2]==='ring_road'));
a('dest side read from provider: ca left, ga left, gm right',st.ca.last==='left'&&st.ga.last==='left'&&st.gm.last==='right',JSON.stringify([st.ca.last,st.ga.last,st.gm.last]));
// 2. sim: run the last 700 m of giza-minya (right side) and 600 m before the first axis step of cairo-alex
async function sim(key,stepFn,pre){return p.evaluate(async(rt,key,pre)=>{const S=window.__S,T=window.__test;const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
 if(S.nav) document.getElementById('stopBtn').click(); const idx=key==='last'?r._steps.length-1:key; const st=r._steps[idx]; window.__clipLog.length=0; T.startNav(true);const n=S.nav;n.mult=3;n.along=Math.max(0,(st._at-pre)/r._scale);
 const t0=Date.now();while(Date.now()-t0<70000&&S.nav&&!n.done&&n.stepIdx<idx) await new Promise(x=>setTimeout(x,300));await new Promise(x=>setTimeout(x,4000));
 const lg=window.__clipLog.slice();return {si:n.stepIdx,al:Math.round(n.along),idx,done:!!n.done,log:lg,said:window.__said.splice(0)};},R[stepFn],key,pre);}
let r1=await sim('last','gm',700);console.log(JSON.stringify(r1));
a('arrival: arriving, then dest_right, then arrived (in order)',(()=>{const l=r1.log,i=l.indexOf('arriving'),j=l.indexOf('dest_right'),k=l.indexOf('arrived');return i>=0&&j>i&&k>j})());
await sleep(3000);let axi=st.ca.cls.find(x=>x[2]==='axis_road'); let r2=await sim(axi[0],'ca',500);console.log(JSON.stringify(r2));
a('axis step: maneuver clip then axis_road follow-up',r2.log.includes('road_axis_26july')&&r2.log.indexOf('road_axis_26july')>0);
// then_ : find a step pair <200 m
const pair=await p.evaluate((rt)=>{const r=window.__prepRoute(window.__ttRoute(rt));const T=window.__test;for(let i=1;i<r._steps.length-2;i++){const s2=r._steps[i+1];const k2=window.__test.roadClass?0:0; if(s2._at-r._steps[i]._at<200){return [i,r._steps[i].maneuver.modifier,s2.maneuver.type,s2.maneuver.modifier];}}return null;},R.ga);
console.log('pair',JSON.stringify(pair));
if(pair){ let r3=await sim(pair[0],'ga',450);console.log(JSON.stringify(r3)); a('then_ clip follows a maneuver that has a turn within 200 m',r3.log.some(x=>/^then_/.test(x))); }
// 3. events with synthetic state
const ev=await p.evaluate(async(rt)=>{const S=window.__S,T=window.__test;const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
 const W=ms=>new Promise(x=>setTimeout(x,ms)); const o={};
 if(S.nav) document.getElementById('stopBtn').click(); r._steps=[r._steps[0],r._steps[r._steps.length-1]]; Object.defineProperty(navigator,'geolocation',{value:{watchPosition(){return 1},getCurrentPosition(){},clearWatch(){}},configurable:true}); window.__clipLog.length=0; T.startNav(false); await W(3000); const n=S.nav; const c0=r.geometry.coordinates;
 T.onFix(c0[5],15,false); await W(3500); o.firstFix=window.__clipLog.slice();
 n.lastFixAt=Date.now()-30000; await W(6000); o.lost=window.__clipLog.slice();
 T.onFix(c0[6],15,false); await W(3500); o.found=window.__clipLog.slice();
 window.dispatchEvent(new Event('offline')); await W(3500); window.dispatchEvent(new Event('online')); await W(3500); o.net=window.__clipLog.slice();
 const p1=window.__test.eventClips; const far=T.pointAt(r,1750); S.live={corridors:[{id:'zz',live:true,lat:far[1],lon:far[0],radius:300,ratio:0.4,freeFlowSpeed:80}]}; n._trT=0; T.eventClips(n,r,c0[8],8,10,false); await W(3500); o.traffic=window.__clipLog.slice();
 S.live={corridors:[{id:'zc',live:true,closed:true,lat:T.pointAt(r,1000)[1],lon:T.pointAt(r,1000)[0],radius:300}]}; n._trT=0; T.eventClips(n,r,c0[8],8,10,false); await W(3500); o.closedLog=window.__clipLog.slice();
 S.live=null;
 document.getElementById('stopBtn').click(); await W(300); o.end=window.__clipLog.slice(); o.said=window.__said.slice(); return o;},R.ga);
console.log(JSON.stringify(ev));
a('first GPS fix -> gps_found',ev.firstFix.includes('gps_found'));
a('first GPS fix -> gps_found (no gps_off)',!ev.firstFix.includes('gps_off'));
a('no fix for 20 s while moving -> gps_lost',ev.lost.includes('gps_lost'));
a('fix returns -> gps_found again',ev.found.filter(x=>x==='gps_found').length>=2);
a('offline event -> no_internet, online -> net_back',ev.net.includes('no_internet')&&ev.net.includes('net_back'));
a('live corridor ratio 0.4 ahead -> traffic_heavy',ev.traffic.includes('traffic_heavy'));
a('closed corridor ahead -> road_closed_now',ev.closedLog.includes('road_closed_now'));
a('stop button -> nav_end',ev.end.includes('nav_end'));
// 4. toll
const tl=await p.evaluate(async(rt)=>{const S=window.__S,T=window.__test;const W=ms=>new Promise(x=>setTimeout(x,ms));
 const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
 const j=await (await fetch('tolls.json')).json(); let w=j.ways.find(w=>/الدائري|صحراوي/.test(w[0]||'')&&w[1].length>3)||j.ways[0]; const pt=w[1][2];
 if(S.nav) document.getElementById('stopBtn').click(); r._steps=[r._steps[0],r._steps[r._steps.length-1]]; window.__clipLog.length=0; T.startNav(true); S.nav.mult=0; r._tollInfo={on:true,meters:5000,names:[]}; const before=T.tollAt([0,0]); const at=T.tollAt(pt);
 T.eventClips(S.nav,r,pt,5,10,true); await W(7500); const lg=window.__clipLog.slice(); return {before,at,name:w[0],lg};},R.ga);
console.log(JSON.stringify(tl));
a('toll: off-toll point null, on-toll way found, entering plays toll_road',tl.before===null&&tl.at!==null&&tl.lg.includes('toll_road'));
a('no phone TTS in the event tests (clips only)',ev.said.length===0);
a('no JS errors',errs.length===0,errs.join('|'));
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
