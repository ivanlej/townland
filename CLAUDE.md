# Townland

Daily Irish townland map game. Each day: 5 real townlands (English name, Irish name, meaning) → player taps the map, scored 0–100 by distance (`100·e^(−km/35)`, halved if the county hint is used) → final "name a place-name word" question scored by answer rarity → shareable emoji result.

Live prototype (claude.ai artifact): https://claude.ai/artifact/6aYw59XutLjUP4vVGkJwg3

## Files
- `index.html`: the whole game. No build step, no dependencies. Inline SVG map, vanilla JS.
- `days.json`: the schedule. `{start, days: {"YYYY-MM-DD": {townlands: [{n, ga, m, c, la, lo, f, src}], final: {q, note, a: [{w, g, p}]}}}}`. The page loads today's local date (or the latest earlier date) and offers "Play yesterday's".
- `tools/make_outline.js`: regenerates the Ireland outline path in `index.html` from Natural Earth 10m (world-atlas). Projection: `x = (lon + 10.7)·cos(53.5°)·100`, `y = (55.45 − lat)·100`, viewBox 0 0 318 410.

Run locally: `npm run serve`, then open http://localhost:8000. Opening the file directly won't work because the page fetches days.json.

## Content rules (keep these)
- Every townland is verified against logainm.ie / townlands.ie: names, centrepoint and meaning (logainm explanatory note or Ordnance Survey Name Book gloss). Never construct a meaning from the word parts. `src` records the page used.
- Fun facts must be sourced and paraphrased. Nothing about violence after 1923.
- Final-question rarity points are estimates until real answer counts exist.

## Nightly check
A claude.ai scheduled task ("Townland nightly check", 19:37 Europe/Dublin) appends and publishes the next day's entry to `days.json` **in the artifact**. If you move hosting, either point that task at the new repo or pull `days.json` from the artifact before deploying, or the two copies will drift.

## Next steps
1. **Satellite map**: switch the SVG to MapLibre GL with self-hosted raster tiles. Sentinel-2 cloudless from EOX (https://s2maps.eu). Use 2018+ (the 2016 layer has a cloud stripe over Ireland); 2018+ is CC BY-NC-SA 4.0, so non-commercial only, and a commercial licence is needed if monetised. Download Ireland tiles once (around z5–z10) and serve them from the repo. Required attribution goes under the map. Check EOX's WMTS capabilities for the exact layer name and URL template before scripting.
2. **Full townland list**: Tailte Éireann "Townlands – National Placenames Gazetteer" CSV (CC BY 4.0) on data.gov.ie. It has names and points but no meanings, so meanings still come from logainm (the API needs a key: email logainm@dcu.ie).
3. **Real rarity for the final question**: small backend (Supabase/Firebase) to count everyone's answers per day.
4. **Leagues + streaks**: needs the same backend. Today nothing is stored.
5. Northern Ireland townland boundaries: OSNI open data.
