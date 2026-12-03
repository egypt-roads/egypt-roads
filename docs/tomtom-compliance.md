# TomTom terms compliance — live-traffic layer (v1.1.42)

Source: TomTom Developer Portal terms, https://docs.tomtom.com/legal/terms-and-conditions
(read in full 2026-12-03). Pricing/free allowances: https://docs.tomtom.com/pricing.

## What we do with TomTom data

1. A server-side job (GitHub Actions, `.github/workflows/traffic.yml`) calls the
   TomTom Traffic API once per hour for 23 named Egyptian corridors (flow segment
   data) and 2-4 regional boxes (incident details), plus 5 Upper Egypt probe
   points once a day.
2. It writes ONE JSON snapshot, `live-traffic.json`, to GitHub Pages. The file is
   overwritten in place every run. It contains only the CURRENT state: latest
   speed/freeflow ratio per corridor and current incident counts per region.
3. The app fetches the snapshot, displays it with TomTom attribution, uses the
   ratios to adjust ETA ranking for the route on screen right now, and discards
   it. A cached copy older than 3 hours is treated as absent, never shown.

## Why this is within the terms

- **11.6.1 (no derivative databases):** we keep no history. The snapshot has no
  timestamps beyond `generated_at`, no accumulation, no analytics, no derived
  speed profiles. Nothing is built, trained, or inferred FROM TomTom data; the
  expected-congestion table (`congestion.json`) is hand-curated from local
  knowledge and predates TomTom integration. Long-term crowd telemetry will come
  from OUR OWN users' consented GPS probes, never from TomTom data.
- **17.3 (attribution):** the app shows "بيانات الزحمة المباشرة © TomTom /
  Live traffic data © TomTom" (a) on the About screen permanently, and (b) in
  the route summary whenever live data drives the display, next to the live
  figures themselves. Small but always visible where the data is used.
- **Key secrecy:** the API key is a GitHub Actions secret only. It is not in the
  repo, not in the APK, not in the PWA. The app only ever reads the published
  snapshot.
- **Free tier, no card:** the account is the standard self-service developer
  signup; no payment method was added or asked for.

## Quota budget (free monthly allowance)

| API | Free/month | Our usage | Total |
| --- | --- | --- | --- |
| Flow segment data | 20,000 | 23 corridors x 24 x 30 + 5 probes x 30 | ~16,700 |
| Incident details | 2,500 | 2 boxes hourly + 2 boxes every 2h | ~2,160 |

Both fit with headroom. If usage grows, the honest options are fewer corridors
or a paid plan - and paid steps need Salem's explicit approval first.

## Honest limits shown in the app

- "زحمة لايف" only where TomTom actually has probes (Cairo, Alexandria, Delta,
  Canal as of 2026-12-03). Upper Egypt showed zero live coverage at signup, so
  those corridors stay on the expected table labeled "زحمة متوقعة", and a daily
  probe flips them to live automatically if real readings appear.
- The snapshot refreshes hourly; the app says so next to the attribution.
- Live delay estimates are corridor-level ratios applied to zone crossing time,
  not door-to-door probe ETAs.
