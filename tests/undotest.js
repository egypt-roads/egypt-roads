// undotest.js: report undo + "delete my report" gate (v1.1.46).
const pp=require('puppeteer-core');
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:412,height:900});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify('ar'));localStorage.removeItem('demoReports');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForFunction(()=>window.__S&&window.__S.cong&&window.__map,{timeout:40000});
const A=[]; const a=(n,ok)=>A.push([n,!!ok]);
const reports=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('demoReports')||'[]'));

// 1. send -> undo toast -> undo removes exactly that report
await p.evaluate(()=>window.__test.sendReport(['pothole'],[31.25,30.0],'اختبار'));
await new Promise(r=>setTimeout(r,1200));
a('report stored locally after send',(await reports()).length===1);
const toastState=await p.evaluate(()=>{const el=document.getElementById('toast');const act=el.querySelector('.tact');
  return {visible:!el.hidden,label:act?act.textContent:null,txt:el.textContent};});
a('undo toast visible with تراجع action',toastState.visible&&toastState.label==='تراجع');
await p.evaluate(()=>document.getElementById('toast').click());
await new Promise(r=>setTimeout(r,600));
a('undo removes the report',(await reports()).length===0);

// 2. multi-kind send -> undo removes both
await p.evaluate(()=>window.__test.sendReport(['pothole','accident'],[31.25,30.0],''));
await new Promise(r=>setTimeout(r,1200));
a('two reports stored',(await reports()).length===2);
await p.evaluate(()=>document.getElementById('toast').click());
await new Promise(r=>setTimeout(r,600));
a('undo removes both reports',(await reports()).length===0);

// 3. pre-existing report survives an undo of a NEW send
await p.evaluate(()=>{const now=Date.now();localStorage.setItem('demoReports',JSON.stringify([{id:'local-old-pothole',source:'user',kind:'pothole',lon:31.25,lat:30.0,note:'old',created:now-3600e3,expires:now+3*3600e3,confirms:0,by:'me'}]));});
await p.evaluate(()=>window.__test.sendReport(['works'],[31.251,30.001],''));
await new Promise(r=>setTimeout(r,1200));
a('old + new present',(await reports()).length===2);
await p.evaluate(()=>document.getElementById('toast').click());
await new Promise(r=>setTimeout(r,600));
const after=await reports();
a('undo removes ONLY the new report',after.length===1&&after[0].id==='local-old-pothole');

// 4. own-report card has a delete button; clicking deletes
await p.evaluate(()=>window.__test.showCard({id:'local-old-pothole',source:'user',kind:'pothole',lon:31.25,lat:30.0,note:'old',created:Date.now()-3600e3,confirms:0,by:'me'}));
await new Promise(r=>setTimeout(r,400));
const card1=await p.evaluate(()=>{const c=document.getElementById('card');const d=c.querySelector('[data-a="del"]');
  return {visible:!c.hidden,hasDel:!!d,label:d?d.textContent:null};});
a('own report card visible with delete button (حذف بلاغي)',card1.visible&&card1.hasDel&&card1.label==='حذف بلاغي');
await p.evaluate(()=>document.querySelector('#card [data-a="del"]').click());
await new Promise(r=>setTimeout(r,600));
a('card delete removes the report',(await reports()).length===0);
a('card hidden after delete',await p.evaluate(()=>document.getElementById('card').hidden));

// 5. no delete button on someone else's report or official notices
await p.evaluate(()=>window.__test.showCard({id:'x1',source:'user',kind:'accident',lon:31.25,lat:30.0,note:'',created:Date.now(),confirms:2,by:'other'}));
await new Promise(r=>setTimeout(r,300));
a('no delete button on another user\'s report',await p.evaluate(()=>!document.querySelector('#card [data-a="del"]')));
const off=await p.evaluate(()=>{const e=(window.__S.events||[]).find(e=>e.source==='official'); if(e) window.__test.showCard(e); return !!e;});
if(off){ await new Promise(r=>setTimeout(r,300));
  a('no delete button on official notice',await p.evaluate(()=>!document.querySelector('#card [data-a="del"]')));
} else console.log('(no official event loaded; official-card check skipped)');

// 6. EN wording
await p.evaluate(()=>document.getElementById('langBtn').click());
await p.evaluate(()=>window.__test.sendReport(['bump'],[31.25,30.0],''));
await new Promise(r=>setTimeout(r,1200));
const enToast=await p.evaluate(()=>{const el=document.getElementById('toast');const act=el.querySelector('.tact');return act?act.textContent:null;});
a('EN undo toast says Undo',enToast==='Undo');
await p.evaluate(()=>document.getElementById('toast').click());
await new Promise(r=>setTimeout(r,600));
a('EN undo works',(await reports()).length===0);
await p.evaluate(()=>window.__test.showCard({id:'x2',source:'user',kind:'bump',lon:31.25,lat:30.0,note:'',created:Date.now(),confirms:0,by:'me'}));
await new Promise(r=>setTimeout(r,300));
a('EN delete button says Delete my report',await p.evaluate(()=>{const d=document.querySelector('#card [data-a="del"]');return d&&d.textContent==='Delete my report';}));

console.log(JSON.stringify(A));
console.log('ALL PASS:',A.every(x=>x[1]));
console.log('errors',JSON.stringify(errs));
await b.close(); if(!A.every(x=>x[1])||errs.length) process.exit(1);
})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
