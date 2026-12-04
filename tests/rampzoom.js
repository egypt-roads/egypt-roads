const pp=require('puppeteer-core');
const lang=process.argv[2]||'ar';
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
const p=await b.newPage();await p.setViewport({width:360,height:800});const errs=[];
p.on('pageerror',e=>errs.push(e.message));const netErrs=[];p.on('console',m=>{if(m.type()==='error'){const u=(m.location()&&m.location().url)||'';if(m.text().startsWith('Failed to load resource')&&u&&!u.includes('localhost'))netErrs.push(u.slice(0,120));else errs.push(m.text());}});
await p.evaluateOnNewDocument((L)=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify(L));},lang);
await p.setRequestInterception(true);
const coords=[];for(let i=0;i<=12;i++)coords.push([31.24,30.04+i*(0.0261/12)]);
const route={code:'Ok',waypoints:[{name:'',location:[31.24,30.04]},{name:'',location:[31.24,30.0661]}],routes:[{distance:3000,duration:240,weight:240,weight_name:'routability',geometry:{type:'LineString',coordinates:coords},legs:[{distance:3000,duration:240,summary:'',steps:[
 {distance:1000,duration:80,name:'شارع التسعين',mode:'driving',maneuver:{type:'depart',location:[31.24,30.04]},intersections:[],geometry:{type:'LineString',coordinates:coords.slice(0,5)}},
 {distance:500,duration:40,name:'كوبري التجمع',mode:'driving',maneuver:{type:'fork',modifier:'slight right',location:[31.24,30.049]},intersections:[],geometry:{type:'LineString',coordinates:coords.slice(4,7)}},
 {distance:1400,duration:112,name:'محور المشير',mode:'driving',maneuver:{type:'new name',modifier:'straight',location:[31.24,30.0535]},intersections:[],geometry:{type:'LineString',coordinates:coords.slice(6,11)}},
 {distance:100,duration:8,name:'',mode:'driving',maneuver:{type:'arrive',location:[31.24,30.0661]},intersections:[],geometry:{type:'LineString',coordinates:coords.slice(11)}}
]}]}]};
p.on('request',r=>{const u=r.url();if(u.includes('/route/v1/driving/')){r.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(route)});}else r.continue();});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__test&&window.__map,{timeout:40000});
await new Promise(r=>setTimeout(r,1500));
// plan via city picker (route response is intercepted); retry until both endpoints stick
for(let att=0;att<4;att++){
  await p.evaluate(()=>document.querySelectorAll('#plan .field')[0].click());await new Promise(r=>setTimeout(r,700));
  await p.evaluate(()=>{const b=document.querySelector('#pbody [data-ci="2"]'); if(b) b.click();});await new Promise(r=>setTimeout(r,400));
  await p.evaluate(()=>{const b=document.getElementById('pok'); if(b) b.click();});await new Promise(r=>setTimeout(r,900));
  await p.evaluate(()=>document.querySelectorAll('#plan .field')[1].click());await new Promise(r=>setTimeout(r,700));
  await p.evaluate(()=>{const b=document.querySelector('#pbody [data-ci="4"]'); if(b) b.click();});await new Promise(r=>setTimeout(r,400));
  await p.evaluate(()=>{const b=document.getElementById('pok'); if(b) b.click();});await new Promise(r=>setTimeout(r,2500));
  if(await p.evaluate(()=>!!window.__S.route)) break;
}
console.log('route planned:',await p.evaluate(()=>!!window.__S.route),'| steps:',await p.evaluate(()=>window.__S.route?window.__S.route._steps.map(s=>s.maneuver.type).join(','):'-'));
await p.evaluate(()=>document.getElementById('simBtn').click());await new Promise(r=>setTimeout(r,2000));
console.log('sim nav:',await p.evaluate(()=>!!window.__S.nav));
const z=async()=>p.evaluate(()=>window.__map.getZoom());
const setAlong=async a=>p.evaluate(A=>{window.__S.nav.along=A;},a);
const A=[];const a=(n,ok)=>{A.push([n,!!ok]);console.log(n,ok?'PASS':'FAIL');};
const zAt=async(along,wait=900)=>{await setAlong(along);await new Promise(r=>setTimeout(r,wait));return +(await z()).toFixed(2);};
const z0=await z(); a('baseline 16.5 far from fork (~1000m)',z0<=16.6&&z0>=16.4);
const z400=await zAt(600); a('baseline 16.5 at 400m to fork',z400<=16.6);
const z190=await zAt(800); a('approach zoom 17.7 at ~190m to fork',z190>=17.6&&z190<18.2);
const z80=await zAt(915); a('final zoom 18.7 at ~80m to fork',z80>=18.6);
const zAfter=await zAt(1400); a('restored 16.5 after fork passed',zAfter<=16.6);
console.log('HUD @fork:',await p.evaluate(()=>document.getElementById('hudInstr').textContent));
await setAlong(800);await new Promise(r=>setTimeout(r,900));
await p.screenshot({path:'/downloads/rampzoom.png',timeout:60000});
console.log('external resource errors (not gated):',JSON.stringify(netErrs));console.log('errors',JSON.stringify(errs));
console.log('ALL PASS:',A.every(x=>x[1]));
await b.close(); if(!A.every(x=>x[1])||errs.length) process.exit(1);})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
