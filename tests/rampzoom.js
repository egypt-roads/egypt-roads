// rampzoom.js (v1.1.60): replays the saved TomTom routes through the real zoomFor() and prints zoom per distance around ramp-type steps.
const pp=require('puppeteer-core'),fs=require('fs');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.setViewport({width:360,height:800});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('consent','true');localStorage.setItem('lang','"ar"');});
await p.goto('http://localhost:8123/index.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ttRoute&&window.__test&&window.__test.zoomFor,{timeout:40000});await sleep(2000);
const out=[];const a=(n,c,x)=>{out.push(!!c);console.log(c?'PASS':'FAIL',n,x||'')};
const OFFS=[-400,-300,-200,-120,-80,-60,-30,0,50,100,130,160,200,250,300];
let all=[];
for(const f of ['giza-assiut','cairo-alex','giza-minya']){
  const rt=JSON.parse(fs.readFileSync(__dirname+'/data/tt-'+f+'.json','utf8')).routes[0];
  const res=await p.evaluate((rt,OFFS)=>{const T=window.__test;const r=window.__prepRoute(window.__ttRoute(rt));const st=r._steps;const n={speed:13};const V=13;let rows={};
    const ramps=[];st.forEach((s,i)=>{ if(i>0&&T.isRampStep(s)) ramps.push(i); });
    for(let along=0;along<r.distance;along+=5){ let idx=0; for(let i=0;i<st.length;i++){ if(st[i]._at<=along+1) idx=i; } const next=Math.min(idx+1,st.length-1); const ns=st[next]; const toMan=Math.max(0,(ns._at||r.distance)-along);
      const dpTy=!/^(depart|arrive|continue|new name|notification)$/.test(ns.maneuver.type); const tMan=toMan/V; const z=T.zoomFor(n,ns,toMan,along,V,dpTy,tMan);
      for(const ri of ramps){ const rel=along-st[ri]._at; for(const o of OFFS){ if(rel>=o&&rel<o+5){ (rows[ri]=rows[ri]||{})[o]=+z.toFixed(2); } } } }
    return {ramps:ramps.map(i=>({gap:Math.round(st[i]._at-st[i-1]._at),i,name:st[i].name,type:st[i].maneuver.type,at:Math.round(st[i]._at),rows:rows[i]||{}}))};},rt,OFFS);
  all.push([f,res.ramps]);
}
console.log('route | step type name | zoom at metres relative to the maneuver point (negative = before)');
console.log(['rel m',...OFFS].join('\t'));
let nr=0,okPre=0,okIn=0,okPost=0,okFar=0,tot=0;
for(const [f,rs] of all)for(const r of rs){ nr++; const prev=rs.filter(q=>q.at<r.at).pop(); r.gap=Math.min(r.gap,prev?r.at-prev.at+150:1e9); console.log(f+' #'+r.i+' '+r.type+' '+(r.name||'').slice(0,28)+'\t'+OFFS.map(o=>r.rows[o]==null?'-':r.rows[o]).join('\t'));
  const z=o=>r.rows[o]; tot++; const clear=r.gap>=550; if(!clear||z(-60)===19.4||z(-60)==null) okPre++; if([0,50,100].every(o=>z(o)==null||z(o)===19.4)) okIn++; if(z(130)==null||z(130)===19.4) okPost++; if(!clear||z(-400)==null||z(-400)<19.4) okFar++; }
a('ramp steps found in saved routes',nr>0,String(nr));
a('every ramp: zoom 19.4 at 60 m before (when the previous step is 550+ m earlier)',okPre===tot,okPre+'/'+tot);
a('every ramp: zoom 19.4 at the maneuver and 50/100 m after',okIn===tot,okIn+'/'+tot);
a('every ramp: still 19.4 at 130 m after',okPost===tot,okPost+'/'+tot);
a('no ramp zoom 400 m before (when the previous step is 550+ m earlier)',okFar===tot,okFar+'/'+tot);
a('no JS errors',errs.length===0,errs.join('|'));
await b.close();process.exit(out.every(Boolean)?0:1)})().catch(e=>{console.error('CRASH',e);process.exit(2)});
