const pp=require('puppeteer-core');
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
const p=await b.newPage();await p.setViewport({width:360,height:800});const errs=[];
p.on('pageerror',e=>errs.push(e.message));const netErrs=[];p.on('console',m=>{if(m.type()==='error'){const u=(m.location()&&m.location().url)||'';if(m.text().startsWith('Failed to load resource')&&u&&!u.includes('localhost'))netErrs.push(u.slice(0,120));else errs.push(m.text());}});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify('ar'));});
const ctx=p.browserContext();
await ctx.overridePermissions('http://localhost:8123',['geolocation']);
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
await new Promise(r=>setTimeout(r,6000));
const cdp=await p.createCDPSession();
const setGeo=(lat,lon,speed)=>cdp.send('Emulation.setGeolocationOverride',{latitude:lat,longitude:lon,accuracy:8,speed:speed});
await setGeo(30.04,31.24,15);
// plan via city picker (route response is intercepted)
await p.evaluate(()=>document.querySelectorAll('#plan .field')[0].click());await new Promise(r=>setTimeout(r,600));
await p.evaluate(()=>document.querySelector('#pbody [data-ci="2"]').click());await new Promise(r=>setTimeout(r,300));
await p.evaluate(()=>document.getElementById('pok').click());await new Promise(r=>setTimeout(r,800));
await p.evaluate(()=>document.querySelectorAll('#plan .field')[1].click());await new Promise(r=>setTimeout(r,600));
await p.evaluate(()=>document.querySelector('#pbody [data-ci="4"]').click());await new Promise(r=>setTimeout(r,300));
await p.evaluate(()=>document.getElementById('pok').click());await new Promise(r=>setTimeout(r,2500));
console.log('route planned:',await p.evaluate(()=>!!window.__S.route));
// REAL GPS nav (goBtn), not simulation
await p.evaluate(()=>document.getElementById('goBtn').click());await new Promise(r=>setTimeout(r,2000));
console.log('nav active (real path):',await p.evaluate(()=>!!window.__S.nav&&!window.__S.nav.simulated));
const zz=()=>p.evaluate(()=>window.__map.getZoom());
console.log('zoom after nav start:',(await zz()).toFixed(2));
// drive: feed GPS fixes along the route, 10m per fix
const marks=[];
for(let m=10;m<=2950;m+=10){
  const frac=m/3000; const lat=30.04+frac*0.0261;
  await setGeo(lat,31.24,15);
  await new Promise(r=>setTimeout(r,110));
  if(m%50===0){const z=await zz(); marks.push({m,z:+z.toFixed(2)});}
}
console.log(marks.map(x=>x.m+'m:z='+x.z).join(' '));
const A=[];const a=(n,ok)=>{A.push([n,!!ok]);console.log(n,ok?'PASS':'FAIL');};
const inWin=(lo,hi)=>marks.filter(x=>x.m>=lo&&x.m<=hi).map(x=>x.z);
a('real-GPS: baseline 16.5 far from fork (<=700m)',inWin(100,700).length>0&&inWin(100,700).every(z=>z<=16.6));
a('real-GPS: approach zoom >=17.1 at 150-220m to fork',inWin(780,850).some(z=>z>=17.1));
a('real-GPS: final zoom >=17.8 within 90m of fork',inWin(910,990).some(z=>z>=17.8));
a('real-GPS: restored 16.5 after fork (>=1150m)',inWin(1150,1400).length>0&&inWin(1150,1400).every(z=>z<=16.6));
console.log('external resource errors (not gated):',JSON.stringify(netErrs));console.log('errors',JSON.stringify(errs.slice(0,6)));
console.log('ALL PASS:',A.every(x=>x[1]));
await b.close(); if(!A.every(x=>x[1])||errs.length) process.exit(1);})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
