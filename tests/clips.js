// clips.js: Arabic nav sim with the real mp3 files and a real HTMLAudio; also forces a failing clip to check the TTS fallback.
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const tt=JSON.parse(fs.readFileSync(__dirname+'/data/tt-giza-assiut.json','utf8')).routes[0];
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
for(const mode of (process.argv[2]||'real,broken,en').split(',')){
 const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800,isMobile:true,hasTouch:true});
 await p.evaluateOnNewDocument((m)=>{localStorage.setItem('consent','true');localStorage.setItem('lang',JSON.stringify(m==='en'?'en':'ar'));localStorage.setItem('sound','true');window.__said=[];window.__ended=[];
  Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>window.__said.push(u.text),cancel(){},getVoices:()=>[],pause(){},resume(){}},configurable:true});window.SpeechSynthesisUtterance=function(t){this.text=t};
  if(m==='broken'){ const P=HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play=function(){return Promise.reject(new Error('blocked'))}; }
  else { const P=HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play=function(){ const s=this.src; const r=P.call(this); this.addEventListener('playing',()=>window.__ended.push(s.split('/').pop()),{once:true}); return r; } } },mode);
 await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__S&&window.__ttRoute&&window.__S.cong&&window.__map,{timeout:40000});await sleep(5000);
 const res=await p.evaluate(async(rt)=>{const S=window.__S,T=window.__test;const r=window.__prepRoute(window.__ttRoute(rt));S.routes=[r];S.sel=0;S.route=r;S.from=r.geometry.coordinates[0];S.to=r.geometry.coordinates.slice(-1)[0];
  T.startNav(true);const n=S.nav;n.mult=4;const tg=r._steps[14];n.along=Math.max(0,(tg._at-500)/r._scale);const t0=Date.now();
  while(Date.now()-t0<45000&&S.nav&&n.stepIdx<15) await new Promise(x=>setTimeout(x,300));await new Promise(x=>setTimeout(x,2500));
  return {log:window.__clipLog.slice(),said:window.__said.slice(),playing:window.__ended.slice()};},tt);
 console.log(mode,JSON.stringify(res));
 if(mode==='real'){a('clips requested for go_start and the fork/exit steps',res.log.includes('go_start')&&res.log.some(x=>/ramp_down|down_|sharp_|slight_|turn_/.test(x)));a('real HTMLAudio reached "playing" for the mp3s',res.playing.length>0&&res.playing.every(x=>/\.mp3$/.test(x)),res.playing.join(','));a('no TTS sentence for those while clips play (distance sentences not spoken)',res.said.filter(x=>/متر/.test(x)).length===0,JSON.stringify(res.said))}
 if(mode==='broken'){a('failed clip falls back to phone TTS',res.log.some(x=>x.startsWith('FAIL:'))&&res.said.length>0,JSON.stringify(res.said.slice(0,2)))}
 if(mode==='en'){a('English: no clips, TTS only',res.log.length===0&&res.said.length>0)}
 a(mode+': no JS errors',errs.length===0,errs.slice(0,2).join('|'));await p.close();}
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
