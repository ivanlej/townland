# Townland

Daily Irish townland map game. Each day: 5 real townlands (English name, Irish name, meaning) → player taps the map, scored 0–100 by distance (`100·e^(−km/35)`, halved if the county hint is used) → final "name a place-name word" question scored by answer rarity → shareable emoji result.

Live prototype (claude.ai artifact): https://claude.ai/artifact/6aYw59XutLjUP4vVGkJwg3

## Files
- `index.html`: the whole game. No build step. Vanilla JS as an ES module; the map is MapLibre GL with a raster satellite layer, HTML markers for guesses and townlands, and a GeoJSON line between them.
- `days.json`: the schedule. `{start, days: {"YYYY-MM-DD": {townlands: [{n, ga, m, c, la, lo, f, src}], final: {q, note, a: [{w, g, p}]}}}}`. The page loads today's local date (or the latest earlier date) and offers "Play yesterday's".
- `tiles/{z}/{x}/{y}.jpg`: self-hosted Sentinel-2 cloudless 2024 tiles from EOX (about 2,400 files, 16 MB). Zooms 5–10 cover lon −13 to −3.5, lat 50.5 to 56.2; zoom 11 covers the island only (lon −10.7 to −5.35, lat 51.35 to 55.45). `tiles/ATTRIBUTION.md` carries the licence.
- `tools/fetch_tiles.js`: re-downloads the tiles (`npm run tiles`; skips files already on disk). Its `LEVELS` must match `MAP_BOUNDS` and `IRELAND` in `index.html`: the map can't leave `MAP_BOUNDS`, so every tile it can request exists. EOX's WMTS URL order is `{z}/{y}/{x}`; open-sea tiles with no imagery come back as a tiny PNG and are written as a flat sea-coloured JPEG.
- `vendor/`: MapLibre GL JS 6 (ES module, its worker, CSS, licence), copied from `node_modules` with `npm install && npm run vendor`. The worker file must sit beside `maplibre-gl.mjs`.
- `vercel.json`: cache headers for `tiles/` and `vendor/`. `.vercelignore` keeps notes and tooling off the public site.

Run locally: `npm run serve`, then open http://localhost:8000. Opening the file directly won't work because the page fetches days.json and loads modules.

Hosting: Vercel project `townland`, connected to this repo. Every push to `main` deploys to https://townland-six.vercel.app.

## Map and licence rules (keep these)
- Imagery is CC BY-NC-SA 4.0: non-commercial only. A commercial licence from EOX is needed before the game is monetised.
- The attribution line under the map is required. Keep it visible wherever the map is.
- Use the 2018 layer or later; the 2016 one has a cloud stripe over Ireland. 2023 has cloud over Mayo, which is why this uses 2024.
- Touch gestures: on touch screens a one-finger swipe over the map scrolls the page and two fingers move and zoom the map (MapLibre cooperative gestures). Only while guessing, and only once the player has zoomed in past the opening view, does one finger drag the map; `gestures()` in `index.html` switches between the two. Mouse drag and wheel zoom are unaffected.
- The layout keeps header, clue, map and the action button on one phone screen. Check a 390×664 viewport after changing anything above the map.

## Content rules (keep these)
- Every townland is verified against logainm.ie / townlands.ie: names, centrepoint and meaning (logainm explanatory note or Ordnance Survey Name Book gloss). Never construct a meaning from the word parts. `src` records the page used.
- Fun facts must be sourced and paraphrased. Nothing about violence after 1923.
- Final-question rarity points are estimates until real answer counts exist.

## Nightly check
A claude.ai scheduled task ("Townland nightly check", 19:37 Europe/Dublin) appends and publishes the next day's entry to `days.json` **in the artifact**. The live site on Vercel serves `days.json` from this repo, so until that task writes to the repo (or someone copies each new day across), the live game stops at the last date committed here.

## Next steps
1. **Full townland list**: Tailte Éireann "Townlands – National Placenames Gazetteer" CSV (CC BY 4.0) on data.gov.ie. It has names and points but no meanings, so meanings still come from logainm (the API needs a key: email logainm@dcu.ie).
2. **Real rarity for the final question**: small backend (Supabase/Firebase) to count everyone's answers per day.
3. **Leagues + streaks**: needs the same backend. Today nothing is stored.
4. Northern Ireland townland boundaries: OSNI open data.
