// places.js test (v1.1.59): local village list. Search puts the local village first for both spellings; map has the label layer; the wrong OSM label is hidden.
const pp=require('puppeteer-core');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__map&&window.__test&&window.LOCAL_PLACES,{timeout:40000});await sleep(2500);
const res={};for(const term of ['الشنباب','الشمباب','شنباب','الطرفاية','الطرفايه']){res[term]=await p.evaluate(async(term)=>{window.__test.openSearch('to');const q=document.getElementById('q');q.value=term;q.dispatchEvent(new Event('input'));await new Promise(x=>setTimeout(x,9000));return [...document.querySelectorAll('#qres [data-i]')].slice(0,5).map(b=>b.innerText.replace(/\n/g,' '));},term);}
console.log(JSON.stringify(res));
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
a('الشنباب: first result is the local village',/^الشنباب.*البدرشين/.test(res['الشنباب'][0]));
a('الشمباب (OSM spelling): first result is the local village',/^الشنباب.*البدرشين/.test(res['الشمباب'][0]));
a('شنباب (no ال): first result is the local village',/^الشنباب.*البدرشين/.test(res['شنباب'][0]));
a('الطرفاية: first result local',/^الطرفاية.*البدرشين/.test(res['الطرفاية'][0]));
a('الطرفايه: first result local',/^الطرفاية.*البدرشين/.test(res['الطرفايه'][0]));
await p.evaluate(()=>{const m=document.getElementById('modal');if(m)m.hidden=true;window.__map.jumpTo({center:[31.2512577,29.8265087],zoom:13.5});});await sleep(6000);
const r=await p.evaluate(()=>{const m=window.__map;const lay=m.getLayer('lplaces-lbl');const feats=m.querySourceFeatures('lplaces').map(f=>f.properties.ar);const base=m.getStyle().layers.filter(l=>l.type==='symbol'&&l['source-layer']==='place');const hid=base.filter(l=>JSON.stringify(l.filter||'').includes('الشمباب')).length;
 const names=[...new Set(m.queryRenderedFeatures({layers:base.map(l=>l.id)}).map(f=>f.properties.name))];return {lay:!!lay,feats,base:base.length,hid,names:names.slice(0,40)};});
console.log(JSON.stringify(r));
a('label layer present with both villages',r.lay&&r.feats.includes('الشنباب')&&r.feats.includes('الطرفاية'));
a('wrong OSM label filter applied on all base place layers',r.base>0&&r.hid===r.base,r.hid+'/'+r.base);
a('rendered base labels near Shanbab do not include الشمباب',!r.names.includes('الشمباب'));
await p.screenshot({path:'/tmp/places-shanbab.png'});
a('no JS errors',errs.length===0,errs.join('|'));
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
