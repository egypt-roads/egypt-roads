// clips5.js (v1.1.54): clipFor mappings (keep_, side_, exit_generic), closure -> route_unchanged, camera soon + slow_down, over-speed alternation.
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rt=JSON.parse(fs.readFileSync(__dirname+'/data/tt-cairo-alex.json','utf8')).routes[0];
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');localStorage.setItem('sound','true');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ttRoute&&window.__S.cong&&window.__map&&window.__test,{timeout:40000});await sleep(3000);
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
const u=await p.evaluate(()=>{const F=window.__clipFor;const mk=(type,mod,name,ex)=>({name,exits:ex,maneuver:{type,modifier:mod}});
 return {forkB:F(mk('fork','slight left',''),'B'),forkA:F(mk('fork','slight left',''),'A'),side:F(mk('turn','right','Service Road'),'A'),sideAr:F(mk('turn','left','طريق خدمة'),'A'),plainTurn:F(mk('turn','right','Salah Salem'),'A'),
  exGen:F(mk('off ramp','slight right','','12A'),'A'),exN:F(mk('off ramp','slight right','','3'),'A'),exSide:F(mk('off ramp','slight right','',''),'A'),exNoSide:F(mk('exit','','',''),'A'),arrA:F(mk('arrive','left',''),'A'),arrB:F(mk('arrive','left',''),'B')};});
console.log(JSON.stringify(u));
a('fork: keep_left at stage B, fork_left at A',u.forkB==='keep_left'&&u.forkA==='fork_left');
a('turn onto a service road -> side_right / side_left (AR and EN names); plain named turn stays turn_right',u.side==='side_right'&&u.sideAr==='side_left'&&u.plainTurn==='turn_right');
a('exit: "12A" -> exit_generic, "3" -> exit_3, side only -> down_right, exit with no info -> exit_generic',u.exGen==='exit_generic'&&u.exN==='exit_3'&&u.exSide==='down_right'&&u.exNoSide==='exit_generic');
a('arrive: A -> arriving, B silent',u.arrA==='arriving'&&u.arrB===null);
// closure at stage c -> closure then route_unchanged ; camera soon / slow_down
const r=await p.evaluate(async(rt)=>{const S=window.__S,T=window.__test;const W=ms=>new Promise(x=>setTimeout(x,ms));
 const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
 r._steps=[r._steps[0],r._steps[r._steps.length-1]];
 r._hits=[{along:300,e:{id:'c1',kind:'closure',source:'user',lat:0,lon:0}}];
 window.__clipLog.length=0; T.startNav(true); const n=S.nav; n.mult=0; await W(2500);
 n.along=0; T.onFix(r.geometry.coordinates[3],0,true); await W(5500); const L1=window.__clipLog.slice();
 // camera 1000 m ahead then 400 m ahead at 100 km/h
 const cp=T.pointAt(r,1500); r._cams=[{id:'k1',v:80,a:{d:5,along:1500}}]; window.__clipLog.length=0; for(const k in {}){}
 n.along=500; n.camFired={}; T.onFix(T.pointAt(r,500),27,true); await W(3500); const L2=window.__clipLog.slice();
 n.along=1100; T.onFix(T.pointAt(r,1100),27,true); await W(6000); const L3=window.__clipLog.slice();
 return {L1,L2,L3};},rt);
console.log(JSON.stringify(r));
a('closure alert at <500 m: closure clip then route_unchanged',r.L1.indexOf('closure')>=0&&r.L1.indexOf('route_unchanged')>r.L1.indexOf('closure'));
a('camera 1000 m ahead -> cam_ahead_soon',r.L2.includes('cam_ahead_soon'));
a('camera 400 m ahead, 97 km/h vs limit 80 -> cam_limit_80 then slow_down',r.L3.indexOf('cam_limit_80')>=0&&r.L3.indexOf('slow_down')>r.L3.indexOf('cam_limit_80'));
a('no JS errors',errs.length===0,errs.join('|'));
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
