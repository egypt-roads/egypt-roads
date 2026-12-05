const pp=require('/tmp/pp/node_modules/puppeteer-core');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__S&&window.__test&&window.__map,{timeout:40000});await sleep(5000);
for(const [n,f,t] of [['Cairo-Suez',[31.2357,30.0444],[32.5498,29.9668]],['Giza-Terminal3 (Salem)',[31.2089,30.0131],[31.4139,30.1219]]]){
await p.evaluate(async(f,t)=>{const S=window.__S;S.from=f;S.to=t;S.via=null;await window.__test.planRoute();},f,t);await sleep(4000);
console.log(n,JSON.stringify(await p.evaluate(()=>{const ti=window.__tollInfoT(window.__S.route);return {ti,line:document.getElementById('summary').innerText.split('\n')[0]}})));}
if(process.argv[2]) await p.screenshot({path:process.argv[2]});
await b.close();})();
