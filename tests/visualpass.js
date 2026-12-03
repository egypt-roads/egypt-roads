const pp=require('puppeteer-core');
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const out={};
for(const lang of ['en','ar']){
  const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.setViewport({width:560,height:1244,deviceScaleFactor:1});
  await p.evaluateOnNewDocument(L=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify(L));},lang);
  await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
  await p.waitForFunction(()=>window.__S&&window.__S.cong&&window.__map,{timeout:40000});
  await new Promise(r=>setTimeout(r,5000));
  await p.screenshot({path:`/downloads/v1146-${lang}-1home.png`});
  await p.evaluate(async()=>{const S=window.__S;S.from=[31.2140660,29.9992523];S.to=[31.4056,30.1219];S.via=null;await window.__test.planRoute();});
  await new Promise(r=>setTimeout(r,2500));
  await p.screenshot({path:`/downloads/v1146-${lang}-2summary.png`});
  const ov=await p.evaluate(()=>{
    const R=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};
    const hit=(a,b)=>a&&b&&!(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
    const cats=R('#cats'),fabs=R('#fabs'),nav=R('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group'),top=R('#top');
    return {catsVsFabs:hit(cats,fabs),catsVsZoom:hit(cats,nav),catsVsTop:hit(cats,top),cats,nav};});
  out[lang]={ov,errs};
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
