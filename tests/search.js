// search.js (v1.1.57): live Photon/Nominatim (needs internet). Searching الطرفاية must list the Giza village (OSM spells it الطرفايه) first, not Sudan/Iraq.
const pp=require('puppeteer-core');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__map&&window.__test,{timeout:40000});await sleep(2500);
const res={};for(const term of ['الطرفاية','الطرفايه','طرفاية']){res[term]=await p.evaluate(async(term)=>{window.__test.openSearch('to');const q=document.getElementById('q');q.value=term;q.dispatchEvent(new Event('input'));await new Promise(x=>setTimeout(x,9000));return [...document.querySelectorAll('#qres [data-i]')].slice(0,8).map(b=>b.innerText.replace(/\n/g,' '));},term);}
console.log(JSON.stringify(res));
const out=[];const a=(n,c)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n)};
a('الطرفاية: first result is the Giza village',/الطرفاي[هة].*الجيزة/.test(res['الطرفاية'][0]));
a('الطرفايه: first result is the Giza village',/الطرفاي[هة].*الجيزة/.test(res['الطرفايه'][0]));
a('طرفاية (no ال): a Giza result appears in the top 8',res['طرفاية'].some(x=>/الجيزة/.test(x)));
a('no JS errors',errs.length===0);
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
