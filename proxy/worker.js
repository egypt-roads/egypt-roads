// egypt-roads TomTom proxy: keeps the TomTom key server-side.
// Free tier guards: Egypt bbox only, app header required, alternatives capped.
const EGY={minLat:22.0,maxLat:31.8,minLon:24.5,maxLon:36.9};
const ok=(lon,lat)=>lon>=EGY.minLon&&lon<=EGY.maxLon&&lat>=EGY.minLat&&lat<=EGY.maxLat;
const SEED=[[30.119942,31.393584],[30.122863,31.404123],[30.119408,31.405112],[30.119561,31.392834],[30.14139,31.417387],[30.120961,31.392554],[30.117221,31.406762],[30.117782,31.404227],[30.124576,31.404599],[30.113552,31.394195],[30.116301,31.397651],[30.116732,31.405773],[30.12266,31.40179],[30.120932,31.39567],[30.13738,31.393382],[30.123987,31.403897],[30.138471,31.39423],[30.118057,31.391094],[30.122853,31.398153],[30.125991,31.40314],[30.115938,31.39823],[30.118947,31.394233],[30.13695,31.39259],[30.135616,31.41597],[30.11963,31.391938],[30.115543,31.397193],[30.125635,31.398011],[30.121314,31.405708],[30.120705,31.40599],[30.124922,31.397422],[30.117988,31.393681],[30.117956,31.390237],[30.140276,31.416873],[30.120261,31.391568],[30.124022,31.40427],[30.121673,31.397119],[30.090273,31.393518],[30.124117,31.405041],[30.117409,31.393708],[30.138466,31.394364],[30.116904,31.397756],[30.11822,31.390697],[30.115601,31.398471],[30.119023,31.390569],[30.116888,31.393936],[30.117953,31.395233],[30.119467,31.396309],[30.117968,31.394046],[30.115461,31.397304],[30.116798,31.40575],[30.122705,31.401048],[30.12036,31.395857],[30.138645,31.394434],[30.141338,31.417811],[30.117611,31.392564],[30.141455,31.416632],[30.11804,31.404972],[30.120896,31.397036],[30.12753,31.40042],[30.137156,31.392938],[30.114603,31.397409],[30.116151,31.398846],[30.125666,31.398674],[30.114353,31.396591],[30.117275,31.404225],[30.120012,31.396667],[30.117994,31.391391],[30.126313,31.399227],[30.121484,31.397666],[30.121203,31.395896],[30.124854,31.397495],[30.121476,31.39783],[30.119334,31.394256],[30.121154,31.395797],[30.122053,31.405288],[30.111057,31.393744],[30.117955,31.390349],[30.11014,31.390442],[30.125424,31.419099],[30.124018,31.404309],[30.117607,31.392689],[30.119832,31.406301],[30.116855,31.405725],[30.115905,31.397903],[30.117386,31.404122],[30.1208,31.395708],[30.117464,31.394514],[30.113666,31.394161],[30.121943,31.405328],[30.117812,31.398397],[30.117372,31.402804],[30.122628,31.402099],[30.117475,31.394618],[30.115271,31.395508],[30.122748,31.400088],[30.115346,31.395156],[30.118432,31.396126],[30.119779,31.402853],[30.119258,31.403956],[30.112093,31.391295],[30.117386,31.387795],[30.119063,31.390671]];
const ECACHE=new Map();
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,OPTIONS','Access-Control-Allow-Headers':'X-ER-Client'};
export default {
  async fetch(req,env){
    if(req.method==='OPTIONS') return new Response(null,{headers:cors});
    const u=new URL(req.url);
    const j=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,'Content-Type':'application/json'}});
    if(u.pathname==='/health') return j({ok:true,service:'egypt-roads-proxy'});
    if(req.headers.get('X-ER-Client')!=='egypt-roads') return j({error:'unknown client'},403);
    const q=u.searchParams;
    if(u.pathname==='/entrances'){
      // mapped area entrances (gates on public roads + entrance nodes) for taps deep inside airports/campuses.
      const lat=+q.get('lat'), lon=+q.get('lon'), r=Math.min(Math.max(+q.get('r')||600,200),2500);
      if(isNaN(lat)||isNaN(lon)) return j({error:'lat/lon required'},400);
      if(!ok(lon,lat)) return j({error:'outside coverage'},400);
      // static seed fast path (Cairo airport area, OSM dump 2026-12-03): instant, no Overpass dependency.
      if(lat>=30.090&&lat<=30.145&&lon>=31.390&&lon<=31.435){
        const c=SEED.filter(p=>{const dy=(p[0]-lat)*111e3,dx=(p[1]-lon)*111e3*Math.cos(lat*Math.PI/180);return Math.hypot(dx,dy)<=r;}).map(p=>({lat:p[0],lon:p[1],kind:'gate'}));
        return j({c,seeded:true});
      }
      const key=lat.toFixed(3)+','+lon.toFixed(3)+','+r;
      const hit=ECACHE.get(key);
      if(hit&&Date.now()-hit.ts<24*3600e3) return j(hit.data);
      const query=`[out:json][timeout:8];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service)$"]["access"!~"^(private|no)$"](around:${r},${lat},${lon});node(w)["barrier"~"^(gate|lift_gate)$"]->.gates;node["entrance"~"^(yes|main)$"](around:${r},${lat},${lon})->.ents;(.gates;.ents;);out 80;`;
      for(const ep of ['https://z.overpass-api.de/api/interpreter','https://overpass-api.de/api/interpreter']){
        try{
          const resp=await fetch(ep,{method:'POST',body:'data='+encodeURIComponent(query),headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'egypt-roads-proxy/1.1'},signal:AbortSignal.timeout(8000)});
          if(!resp.ok) continue;
          const data=await resp.json();
          const c=(data.elements||[]).filter(e=>e.type==='node'&&e.lat!=null&&!(e.tags&&/^(private|no)$/.test(e.tags.access||''))).map(e=>({lat:e.lat,lon:e.lon,kind:e.tags&&e.tags.entrance?'entrance':'gate'}));
          const out={c};
          ECACHE.set(key,{ts:Date.now(),data:out});
          if(ECACHE.size>500) ECACHE.delete(ECACHE.keys().next().value);
          return j(out);
        }catch{}
      }
      return j({error:'entrance lookup unavailable'},502);
    }

    const from=(q.get('from')||'').split(',').map(Number), to=(q.get('to')||'').split(',').map(Number);
    if(from.length!==2||to.length!==2||from.some(isNaN)||to.some(isNaN)) return j({error:'from/to required as lon,lat'},400);
    if(!ok(from[0],from[1])||!ok(to[0],to[1])) return j({error:'outside coverage'},400);
    if(u.pathname==='/route'){
      const alts=Math.min(Math.max(parseInt(q.get('alts')||'3',10)||0,0),3);
      const tt=`https://api.tomtom.com/routing/1/calculateRoute/${from[1]},${from[0]}:${to[1]},${to[0]}/json?key=${env.TOMTOM_KEY}&traffic=true&computeTravelTimeFor=all&routeType=fastest&maxAlternatives=${alts}&alternativeType=anyRoute&instructionsType=text&language=ar-EG&extendedRouteRepresentation=distance`;
      const r=await fetch(tt);
      const body=await r.text();
      return new Response(body,{status:r.status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
    }
    return j({error:'not found'},404);
  }
};
