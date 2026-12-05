// Review build configuration. Empty BACKEND_URL = demo mode (reports and notices live only on this phone).
window.APP_CONFIG = {
  BACKEND_URL: "",
  NOTICES_URL: "https://egypt-roads.github.io/egypt-roads/notices.json",                                // public feed of curated official notices (GitHub Pages); set once hosted                                   // e.g. "https://api.example.com" once a server exists
  CONGESTION_URL: "https://egypt-roads.github.io/egypt-roads/congestion.json", // curated expected-congestion table (GitHub Pages); bundled congestion.json is the offline fallback
  LIVE_TRAFFIC_URL: "https://egypt-roads.github.io/egypt-roads/live-traffic.json", // ephemeral live corridor snapshot, refreshed hourly by a server-side job (TomTom data, attribution shown in-app); NO bundled fallback: stale "live" data is dishonest
  TRAFFIC_PROXY_URL: "https://egypt-roads-proxy.salem-h-afifi.workers.dev", // our Cloudflare Worker: server-side TomTom traffic-aware routing, key stays in worker secrets; app sends only from/to inside Egypt
  ROUTER_URL: "https://router.project-osrm.org",     // public OSRM demo server: review use only, not allowed for production
  ROUTER2_URL: "https://valhalla1.openstreetmap.de", // public Valhalla demo: fallback engine when OSRM returns <3 routes; review use only
  GEOCODER_URL: "https://photon.komoot.io",         // public Photon geocoder: review use only, production needs its own or a paid provider
  NOMINATIM_URL: "https://nominatim.openstreetmap.org", // public Nominatim: review use only, max 1 request/second, no search-as-you-type
  STYLE_URL: "https://tiles.openfreemap.org/styles/positron",
  PRIVACY_URL: "https://example.com/privacy",        // replaced when hosting exists
  VERSION: "0.1-review",
  APP_VER: "1.1.63"
};
