#!/usr/bin/env python3
"""Fetch live traffic for Egypt corridors from TomTom and write live-traffic.json.

Runs in GitHub Actions on a schedule. Writes EPHEMERAL current state only:
the file is overwritten every run and carries no history. We do not store,
accumulate, or derive any database from TomTom data (TomTom terms 11.6.1);
the app reads the current snapshot, shows it with TomTom attribution (17.3),
and discards it.

Quota budget (free monthly allowance, no card):
  - Flow segment data: 20K req/month -> 23 corridors hourly = ~16.6K/month
  - Incident details:   2.5K req/month -> 3 bboxes hourly  = ~2.2K/month
  - Upper Egypt probe:  5 points daily (coverage watch)    = ~150/month
Upper Egypt showed no live probes on 2026-12-03 (every point exactly
freeflow, zero incidents), so those corridors are probed once a day only;
when a probe shows real slowdowns the corridor flips to live automatically.
"""
import json, os, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone

KEY = os.environ.get("TOMTOM_KEY", "").strip()
if not KEY:
    sys.exit("TOMTOM_KEY env var is required")

# Local dev default is the app bundle dir; on GitHub Actions OUT_PATH points at the
# repo root, because the Pages repo serves the PWA files flat from root.
OUT = os.environ.get("OUT_PATH") or os.path.join(
    os.path.dirname(__file__), "..", "app", "www", "live-traffic.json")

# id/name/coords mirror app/www/congestion.json zones (same chokepoints).
# region drives the honesty rule: outside known probe coverage, an exact
# freeflow reading means "no data", not "empty road".
CORRIDORS = [
    # id, name_ar, name_en, lon, lat, radius_m, region
    ("oct6-bridge", "كوبري 6 أكتوبر", "6th October Bridge", 31.2240, 30.0570, 2500, "cairo"),
    ("may15-bridge", "كوبري 15 مايو", "15th May Bridge", 31.2300, 30.0710, 2000, "cairo"),
    ("july26-axis", "محور 26 يوليو", "26th July Axis", 31.0300, 30.0250, 3000, "cairo"),
    ("salah-salem", "صلاح سالم", "Salah Salem", 31.2833, 30.0380, 2500, "cairo"),
    ("ramses-downtown", "رمسيس / وسط البلد", "Ramses / Downtown", 31.2520, 30.0620, 2200, "cairo"),
    ("autostrad", "الأوتوستراد", "Autostrad", 31.3300, 30.0500, 2500, "cairo"),
    ("ring-ne", "الدائري (شمال شرق)", "Ring Rd NE", 31.3900, 30.1300, 3500, "cairo"),
    ("ring-w", "الدائري (غرب)", "Ring Rd W", 31.0900, 30.1100, 3500, "cairo"),
    ("ring-s", "الدائري (جنوب)", "Ring Rd S", 31.2800, 29.9600, 3500, "cairo"),
    ("st90", "شارع التسعين", "90th Street", 31.4400, 30.0300, 2500, "cairo"),
    ("monib", "المنيب", "Monib", 31.2300, 29.9700, 2200, "cairo"),
    ("oct6-city-gate", "بوابة مدينة 6 أكتوبر", "6th of October City gate", 31.0100, 29.9900, 3000, "cairo"),
    ("alex-desert-gate", "بوابة الصحراوي (إسكندرية)", "Alex desert road gate", 30.8500, 30.0400, 3500, "cairo"),
    ("suez-rd", "طريق السويس", "Cairo-Suez road", 31.5000, 30.0200, 4000, "cairo"),
    ("sokhna-rd", "طريق السخنة", "Sokhna road", 31.7500, 29.9900, 4000, "cairo"),
    ("alex-corniche", "كورنيش إسكندرية", "Alexandria Corniche", 29.9300, 31.2200, 3000, "alex"),
    ("abu-qir-rd", "طريق أبو قير", "Abu Qir road", 29.9600, 31.3000, 3000, "alex"),
    ("banha", "بنها", "Banha", 31.1800, 30.4700, 2500, "delta"),
    ("tanta", "طنطا", "Tanta", 31.0000, 30.7900, 2200, "delta"),
    ("mansoura", "المنصورة", "Mansoura", 31.0400, 31.3800, 2200, "delta"),
    ("portsaid", "بورسعيد", "Port Said", 32.3000, 31.2600, 2500, "canal"),
    ("ismailia", "الإسماعيلية", "Ismailia", 32.2700, 30.6000, 2500, "canal"),
    ("suez-city", "السويس", "Suez", 32.5500, 29.9700, 2500, "canal"),
]
UPPER_EGYPT = [
    ("minya", "المنيا", "Minya", 30.7500, 28.1100, 2500),
    ("assiut", "أسيوط", "Asyut", 31.1800, 27.1800, 2500),
    ("sohag", "سوهاج", "Sohag", 31.7000, 26.5600, 2500),
    ("luxor", "الأقصر", "Luxor", 32.6400, 25.7000, 2500),
    ("aswan", "أسوان", "Aswan", 32.9000, 24.0900, 2500),
]
INCIDENT_BOXES = [  # key, name_ar, name_en, minLon,minLat,maxLon,maxLat
    ("cairo", "القاهرة الكبرى", "Greater Cairo", "30.90,29.70,31.80,30.25"),
    ("alex", "إسكندرية", "Alexandria", "29.80,31.10,30.10,31.35"),
    # incidentDetails rejects bboxes over ~10,000 km2, so Delta and Canal are
    # separate boxes, refreshed every 2 hours to stay inside the free quota
    ("delta", "الدلتا", "Delta", "30.80,30.60,31.80,31.40"),
    ("canal", "مدن القناة", "Canal cities", "32.15,29.90,32.70,31.35"),
]
HOURLY_BOXES = {"cairo", "alex"}
LIVE_REGIONS = {"cairo", "alex", "delta", "canal"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "egypt-roads-traffic/1.0"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read())


def flow(lat, lon):
    u = ("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?"
         + urllib.parse.urlencode({"point": f"{lat},{lon}", "key": KEY}))
    return get(u).get("flowSegmentData")


def incidents(bbox):
    fields = "{incidents{type,properties{iconCategory,magnitudeOfDelay,events{description}}}}"
    u = ("https://api.tomtom.com/traffic/services/5/incidentDetails?"
         + urllib.parse.urlencode({"bbox": bbox, "key": KEY, "fields": fields,
                                   "language": "en-GB", "timeValidityFilter": "present"}))
    return get(u).get("incidents", [])


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "full"
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    try:
        doc = json.load(open(OUT))
    except Exception:
        doc = {"version": 1, "corridors": [], "areas": [], "upper_egypt_watch": []}

    if mode in ("full", "north", "all"):
        corridors = []
        for cid, nar, nen, lon, lat, radius, region in (CORRIDORS if mode in ("full", "all") else []):
            try:
                f = flow(lat, lon)
                cs, ffs = f.get("currentSpeed"), f.get("freeFlowSpeed")
                ratio = round(cs / ffs, 3) if ffs else None
                corridors.append({
                    "id": cid, "name_ar": nar, "name_en": nen,
                    "lon": lon, "lat": lat, "radius": radius, "region": region,
                    "currentSpeed": cs, "freeFlowSpeed": ffs, "ratio": ratio,
                    "confidence": round(f.get("confidence") or 0, 3),
                    "closed": bool(f.get("roadClosure")),
                    "live": region in LIVE_REGIONS,
                })
            except Exception as e:
                print(f"flow {cid}: {e}", file=sys.stderr)
            time.sleep(0.2)  # stay well under QPS limits
        if corridors:
            doc["corridors"] = corridors
        wanted = ({"delta", "canal"} if mode == "north"
                  else HOURLY_BOXES if mode == "full"
                  else {b[0] for b in INCIDENT_BOXES})
        areas = [a for a in doc.get("areas", []) if a.get("key") not in wanted]
        for key, nar, nen, bbox in INCIDENT_BOXES:
            if key not in wanted:
                continue
            try:
                inc = incidents(bbox)
                cats = {}
                closed = roadworks = 0
                for i in inc:
                    for e in (i.get("properties", {}).get("events") or [{}]):
                        d = e.get("description", "?")
                        cats[d] = cats.get(d, 0) + 1
                        dl = d.lower()
                        if "closed" in dl:
                            closed += 1
                        if "roadwork" in dl:
                            roadworks += 1
                areas.append({"key": key, "name_ar": nar, "name_en": nen, "incidents": len(inc),
                              "closed": closed, "roadworks": roadworks, "live": True})
            except Exception as e:
                print(f"incidents {nen}: {e}", file=sys.stderr)
            time.sleep(0.2)
        if areas:
            doc["areas"] = areas
        doc["generated_at"] = now

    if mode in ("upper", "all"):
        watch = []
        for cid, nar, nen, lon, lat, radius in UPPER_EGYPT:
            try:
                f = flow(lat, lon)
                cs, ffs = f.get("currentSpeed"), f.get("freeFlowSpeed")
                ratio = round(cs / ffs, 3) if ffs else None
                # exact freeflow here means "no probes", anything else means coverage arrived
                live = ratio is not None and ratio < 0.98
                watch.append({"id": cid, "name_ar": nar, "name_en": nen,
                              "lon": lon, "lat": lat, "radius": radius,
                              "currentSpeed": cs, "freeFlowSpeed": ffs, "ratio": ratio,
                              "live": live, "checked_at": now})
            except Exception as e:
                print(f"upper {cid}: {e}", file=sys.stderr)
            time.sleep(0.2)
        if watch:
            doc["upper_egypt_watch"] = watch
        doc["upper_checked_at"] = now

    doc["source"] = "TomTom Traffic API"
    doc["attribution"] = "Live traffic data © TomTom"
    tmp = OUT + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
    os.replace(tmp, OUT)
    print(f"wrote {OUT}: {len(doc.get('corridors', []))} corridors, "
          f"{len(doc.get('areas', []))} areas, {len(doc.get('upper_egypt_watch', []))} upper probes")


if __name__ == "__main__":
    main()
