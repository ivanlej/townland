# Townland

Daily Irish place-name map game. Each day: 5 real places, easiest first (English name, Irish name, meaning) → player taps the map, scored 0–100 → final "name a place-name word" question scored by answer rarity → shareable emoji result.

Scoring per place, with `e = e^(−max(0, km − 5)/35)`: `100·e` by distance, so anywhere within 5 km (`FULL_KM`) scores the full 100; a guess inside the right county scores `50 + 50·e` instead (so at least 50, and never less than distance alone). The county hint names the county, without showing it on the map, and halves the score. The county outline appears only on the result, after the guess.

Live prototype (claude.ai artifact): https://claude.ai/artifact/6aYw59XutLjUP4vVGkJwg3

## Files
- `index.html`: the whole game. No build step. Vanilla JS as an ES module; the map is MapLibre GL with raster satellite layers, HTML markers for guesses and places, a GeoJSON line between them and a GeoJSON county outline.
- `days.json`: the schedule. `{start, days: {"YYYY-MM-DD": {townlands: [{k, n, ga, m, c, la, lo, f, h, src, hs}], final: {q, note, a: [{w, g, p}]}}}}`. The page loads today's local date (or the latest earlier date) and offers "Play yesterday's". `k` is the kind of place, shown over the clue: `city`, `town`, `village`, `landmark`, `mountain`, `cliff`, `beach`, `lake` or `townland`. A day runs easiest first: round 1 should be a city of over 50,000 people, round 5 an ordinary townland; natural features go in rounds 2 to 4, at most two a day. `r` (optional, natural features only) is the full-marks radius in km, over 5 and at most 15, for a feature too big for the usual 5 km. `h` is a short history of the place (two or three sentences, at most 360 characters) for the end-of-day tour, and `hs` lists its sources; without `h` the tour shows the fun fact `f`. `npm run check` (`tools/check_days.js`) validates the file, including that each point lies in its county. With `LOGAINM_API_KEY` set (in a git-ignored `.env`, or the environment) it also compares every place whose `src` holds `logainm.ie/en/<id>` with the Logainm API: English name, Irish name, county and centrepoint. Without the key, or with `--offline`, that part is skipped. `npm run review` (`tools/review_day.js`) prints tomorrow's places (or `-- YYYY-MM-DD`) with each meaning beside its Logainm page and glossary words, for checking meanings by eye; `-- --open` opens the pages in the browser.
- `pool.json`: places drafted ahead of time and not yet in any day (the first natural features are here). Same fields as a place in `days.json`, plus `status`: `draft` until the owner has read the meaning against its Logainm page (`npm run review -- pool`), then `ready`. `npm run check` validates it. Not served.
- `NIGHTLY.md`: the instructions for the scheduled job that writes new days into this repo as a pull request. Not served.
- `counties.json`: the 32 county boundaries (from townlands.ie, which is OpenStreetMap data, ODbL), simplified to about 280 KB. Used for the right-county score and the outline drawn on the result. Rebuilt with `npm run counties` (`tools/make_counties.js`) from a downloaded `counties.geojson`. If it fails to load the game still works, scoring by distance only.
- `tiles/{z}/{x}/{y}.jpg`: self-hosted Sentinel-2 cloudless 2024 tiles from EOX (about 2,400 files, 16 MB). Three areas: zooms 5–8 cover lon −13 to −3.5, lat 49.4 to 57.2 (`MAP_BOUNDS`, tall so a phone's opening view fits Ireland between the cards); zooms 9–10 cover lat 50.5 to 56.2 (`SAT_BOUNDS`); zoom 11 covers the island only (`IRELAND`: lon −10.7 to −5.35, lat 51.35 to 55.45). `tiles/ATTRIBUTION.md` carries the licence.
- `tools/fetch_tiles.js`: re-downloads the tiles (`npm run tiles`; skips files already on disk). Its `LEVELS` must match `MAP_BOUNDS`, `SAT_BOUNDS` and `IRELAND` in `index.html`: the map can't leave `MAP_BOUNDS`, so every tile it can request exists. EOX's WMTS URL order is `{z}/{y}/{x}`; open-sea tiles with no imagery come back as a tiny PNG and are written as a flat sea-coloured JPEG.
- `vendor/`: MapLibre GL JS 6 (ES module, its worker, CSS, licence), copied from `node_modules` with `npm install && npm run vendor`. The worker file must sit beside `maplibre-gl.mjs`.
- `vercel.json`: cache headers for `tiles/` and `vendor/`. `.vercelignore` keeps notes and tooling off the public site.

Run locally: `npm run serve`, then open http://localhost:8000. Opening the file directly won't work because the page fetches days.json and loads modules.

Hosting: Vercel project `townland`, connected to this repo. Every push to `main` deploys to https://townland-six.vercel.app.

## Map and licence rules (keep these)
- Imagery is CC BY-NC-SA 4.0: non-commercial only. A commercial licence from EOX is needed before the game is monetised.
- The attribution line under the map is required, for the imagery and for the county boundaries (© OpenStreetMap contributors, ODbL). Keep it visible wherever the map is.
- Use the 2018 layer or later; the 2016 one has a cloud stripe over Ireland. 2023 has cloud over Mayo, which is why this uses 2024.
- Touch gestures: one finger drags the map, a tap places the guess, two fingers pinch to zoom. The page itself never scrolls, so the map has no scroll to fight with. (An earlier version made a one-finger swipe scroll the page; the owner asked for that to be undone.)
- Layout: the map fills the window under a slim header. In portrait the clue card floats over the top of the map and the result card and action button over the bottom; `pads()` in `index.html` pads every map fit so the target sits in the clear area between them. When the window is wider than 4:5 (landscape phones, desktop) the cards sit in a column on the left and the map is kept no wider than 1.3× its height, because the tiles cover a fixed area. Check 390×664, 320×500, 750×340 and a desktop size after changing the layout: the action button must always be on screen.
- The end-of-day card covers half the map on a phone, so it folds to a slim bar (score and a "Show result" button) from its "See the map" button or a tap on the map; `fold()` refits the map to the day's guesses each time.
- The tour: on the end screen, tapping a place's marker, or zooming in on one by hand, swaps the result card for a story card (name, meaning, points and the short history `h`) with buttons to step through the day's places or go back to the whole journey. `story()` and `tour()` in `index.html` run it.
- "How to play" is the `?` button in the header (a `<dialog>`); keep it in step with the scoring rules.

## Content rules (keep these)
- Townlands, villages and landmarks are verified against logainm.ie / townlands.ie: names, centrepoint and meaning (logainm explanatory note or Ordnance Survey Name Book gloss). `src` records the page used.
- Cities and towns (`k` of `city` or `town`) may instead use a well-documented meaning from another reputable source, for now: logainm.ie's pages sit behind a bot check, and the Logainm API (which there is now a key for) returns names, coordinates and a glossary of name words but not the explanatory note. Use two sources that agree (for example Britannica and a Wikipedia etymology section with its own citation) and list them in `src`. If the sources say the meaning is uncertain or disputed, pick a different place. Go back to logainm for these once its notes can be read. Put `logainm.ie/en/<id>` in `src` wherever the place has a Logainm record, so `npm run check` can verify its names and centrepoint.
- Natural features (`mountain`, `cliff`, `beach`, `lake`) follow the townland rule: a Logainm record, with `logainm.ie/en/<id>` in `src`, and a meaning from its explanatory note or another cited source. Only use a feature with one point a player can aim at: a single peak, not a range; one beach or one stretch of cliffs. `la`/`lo` is the summit, the middle of the beach or cliffs (on land, so the county check passes), or the middle of the lake. A feature shared between counties takes the county its point is in; avoid one where that would feel unfair (Lough Neagh touches five). No rivers or mountain ranges yet: they need scoring by distance to the nearest part.
- Never construct a meaning from the word parts, for any kind of place.
- Fun facts (`f`) and short histories (`h`) must be sourced and paraphrased, with the history's sources in `hs`. Nothing about violence after 1923. Where sources disagree on a date or number, say "around" or leave it out.
- Final-question rarity points are estimates until real answer counts exist.

## Nightly check
A claude.ai scheduled task ("Townland nightly check", 19:37 Europe/Dublin) appends and publishes the next day's entry to `days.json` **in the artifact**. The live site on Vercel serves `days.json` from this repo, so until that task writes to the repo (or someone copies each new day across), the live game stops at the last date committed here.

The replacement is a scheduled job that works in this repo and follows `NIGHTLY.md`: it keeps `days.json` three days ahead and opens a pull request for the owner to check and merge. It is written but not scheduled yet; once it runs, switch the claude.ai task off so the two don't write different days.

## Next steps
1. **Full townland list**: Tailte Éireann "Townlands – National Placenames Gazetteer" CSV (CC BY 4.0) on data.gov.ie. It has names and points but no meanings, so meanings still come from logainm. The API key comes from the Gaois Developer Hub (gaois.ie/en/technology/developers) and lives in `.env`; the API has no explanatory notes, so ask logainm@dcu.ie whether those are available as data.
2. **Real rarity for the final question**: small backend (Supabase/Firebase) to count everyone's answers per day.
3. **Leagues + streaks**: needs the same backend. Today nothing is stored.
4. Northern Ireland townland boundaries: OSNI open data.
