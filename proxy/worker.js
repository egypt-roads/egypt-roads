// egypt-roads TomTom proxy: keeps the TomTom key server-side.
// Free tier guards: Egypt bbox only, app header required, alternatives capped.
const EGY={minLat:22.0,maxLat:31.8,minLon:24.5,maxLon:36.9};
const ok=(lon,lat)=>lon>=EGY.minLon&&lon<=EGY.maxLon&&lat>=EGY.minLat&&lat<=EGY.maxLat;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,OPTIONS','Access-Control-Allow-Headers':'X-ER-Client'};
export default {
  async fetch(req,env){
    if(req.method==='OPTIONS') return new Response(null,{headers:cors});
    const u=new URL(req.url);
    const j=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,'Content-Type':'application/json'}});
    if(u.pathname==='/health') return j({ok:true,service:'egypt-roads-proxy'});
    if(req.headers.get('X-ER-Client')!=='egypt-roads') return j({error:'unknown client'},403);
    const q=u.searchParams;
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
