// clips2.js: every clip id exists + decodes; clipFor() picks the right clip for synthetic steps; alerts/UI events request their clip.
const pp=require('puppeteer-core'),fs=require('fs'),path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ids=fs.readdirSync(path.join(__dirname,'..','voice')).filter(f=>/\.mp3$/.test(f)).map(f=>f.replace('.mp3',''));
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');localStorage.setItem('sound','true');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__clipFor&&window.__S.cong&&window.__map,{timeout:40000});await sleep(3000);
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
const dec=await p.evaluate(async(ids)=>{const bad=[];for(const id of ids){await new Promise(res=>{const au=new Audio('voice/'+id+'.mp3');au.preload='auto';au.onloadedmetadata=()=>{if(!(au.duration>0.5&&au.duration<6))bad.push(id+':'+au.duration);res()};au.onerror=()=>{bad.push(id+':err');res()};});}return bad;},ids);
a('all '+ids.length+' mp3 files load in an audio element, 0.5 to 6 s',dec.length===0,dec.join(','));
const cf=await p.evaluate(()=>{const S=(ty,mod,extra)=>Object.assign({name:'',maneuver:{type:ty,modifier:mod}},extra||{});const F=window.__clipFor;
 return {rb2:F(Object.assign(S('roundabout'),{maneuver:{type:'roundabout',exit:2}}),'A'),rb9:F(Object.assign(S('roundabout'),{maneuver:{type:'roundabout',exit:9}}),'A'),
 upR:F(S('on ramp','right'),'A'),upBridge:F(S('on ramp','left',{name:'كوبري 6 اكتوبر'}),'A'),dn:F(S('off ramp','left'),'A'),dn3:F(S('off ramp','right',{exits:'3'}),'A'),dnBr:F(S('off ramp','right',{name:'كوبري الجلاء'}),'A'),
 forkL:F(S('fork','slight left'),'A'),merge:F(S('merge'),'A'),turnR:F(S('turn','right'),'A'),readyR:F(S('turn','right'),'B'),readyU:F(S('turn','uturn'),'B'),arr:F(S('arrive'),'A')};});
console.log(JSON.stringify(cf));
a('roundabout exit 2 -> rb_2, exit 9 -> generic roundabout',cf.rb2==='rb_2'&&cf.rb9==='roundabout');
a('on-ramp: side and bridge variants',cf.upR==='ramp_right'&&cf.upBridge==='ramp_bridge_up');
a('off-ramp: side, exit number 3, bridge',cf.dn==='down_left'&&cf.dn3==='exit_3'&&cf.dnBr==='ramp_bridge_down');
a('fork and merge have their own clips',cf.forkL==='fork_left'&&cf.merge==='merge');
a('turn, ready cue (stage B) and arrive',cf.turnR==='turn_right'&&cf.readyR==='ready_right'&&cf.readyU==='ready_uturn'&&cf.arr==='arriving');
const ev=await p.evaluate(async()=>{window.__clipLog.length=0;const S=window.__S;const W=window.__test;S.voice=true;
 W.sndToggle();W.sndToggle();return window.__clipLog.slice();});
a('sound toggle plays sound_off then sound_on',JSON.stringify(ev)==='["sound_off","sound_on"]',JSON.stringify(ev));
a('no JS errors',errs.length===0,errs.slice(0,2).join('|'));
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
