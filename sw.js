// Offline map cache: saves OpenFreeMap tiles, fonts, sprites and style files as they are used or downloaded.
const CACHE = 'maps-v1', HOST = 'tiles.openfreemap.org';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async()=>{ for(const k of await caches.keys()) if(k!==CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.hostname !== HOST) return;
  const json = /\.json$|\/styles\/|\/planet$/.test(u.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (!json) { const hit = await cache.match(e.request); if (hit) return hit; }
    try {
      const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 20000);
      const res = await fetch(e.request, { signal: ac.signal }).finally(() => clearTimeout(tm));
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      throw err;
    }
  })());
});
