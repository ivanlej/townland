# Suggestions register

Ideas for making Townland more fun, engaging and easier, with where each one stands.
Audience: mostly Irish players and the diaspora.

Status: **Done** (live) · **Doing** (agreed, being built) · **Parked** (liked, not decided) · **Idea** (not yet discussed)

| # | Suggestion | Status | Notes |
|---|---|---|---|
| 1 | **Difficulty ramp** within each day: Q1 a city over 50,000 people, then harder each round down to an obscure townland at Q5 | Done | Days run city, town, then landmarks and villages, then a townland. Cities and towns use meanings from two agreeing reputable sources for now, because logainm.ie can't be read without an API key; Galway, Limerick and Waterford are held back because their meanings are disputed. Only about 7 cities on the island are over 50k, so Q1 will repeat roughly weekly; could later allow big towns at Q1 on some days. |
| 2 | **County border hint** for half points: the hint outlines the county on the map as well as naming it | Undone | Was live; the owner found it too easy (see #16). The hint now names the county only. |
| 3 | **Credit for the right county**: a guess inside the right county scores at least 50 | Done | Never scores less than the old rule; a near miss just over a county line still scores on distance. |
| 4 | **Several guesses with feedback**: after a guess show distance and direction ("84 km, south-west") and allow another try | Done (rounds 4 and 5) | On the last two places a first guess under 75 points gets a second go: a ring is drawn at the first guess's distance from the place and the card names the direction. The second guess scores three-quarters and the better of the two counts, so it can never cost points. Rounds 1 to 3 are unchanged. Still open: whether three-quarters is the right price, and whether round 3 should have it too. |
| 5 | **Streak and one play per day**: remember today's result in the browser, show a streak, stop refresh-to-replay | Done | Kept in the browser only (`localStorage`). A refresh carries on mid-game; a finished day shows its result again; the end card shows "3 days in a row". The streak counts games finished while each was the current one, so a day with no new game does not break it. A game played before its date (ahead of launch) is a preview and is not kept. `?fresh` in the address switches the memory off for testing. Not in the share text yet. |
| 6 | **Collection of place-name roots**: keep the words you've met (*muc* = pig, *cnoc* = hill, *cill* = church) | Idea | Players slowly learn to read place names; makes the final question easier over time. |
| 7 | **Always-on faint county borders** (free), alongside the paid hint | Idea | My original version of #2; the paid outline was chosen instead. Could add later for beginners. |
| 8 | **How to play**: a short explainer of scoring and gestures | Done | Behind the `?` button in the header. Could also open by itself on a first visit. |
| 9 | **Kinder final question**: accept common misspellings, or allow a second attempt | Idea | A typo currently scores 0 with no retry. |
| 10 | **Wider distance curve** (35 km → 60 km) | Idea | Revisit after #1 to #3 are live; they may make it unnecessary. |
| 11 | **Never run out of days**: the nightly content task should write to this repo, not the claude.ai artifact | Doing | Instructions are in `NIGHTLY.md`; the job itself is not scheduled yet. The live game repeats the last committed day once it runs out. The nightly task also needs to follow the new ramp. |
| 12 | **Own domain** (e.g. townland.ie) | Idea | Also makes `www.` work; `www.townland-six.vercel.app` can never have a valid certificate. |
| 13 | **Real answer counts** for final-question rarity, then **leagues** | Idea | Needs a small backend; see `CLAUDE.md` next steps. |
| 14 | **Map fills the screen**, with the clue and button floating over it; one finger drags the map | Done | Asked for after playing on a phone. |
| 15 | **End-of-day tour**: tap a place on the journey map, or zoom in on it, for a short history; the result card folds away so the map can be explored | Done | Asked for after playing on a phone. Each new day needs a sourced two-to-three-sentence history per place. |
| 16 | **Harder county hint**: name the county, don't outline it | Done | Owner's request. Still halves the score. The outline shows only on the result. |
| 17 | **Sunday replay**: the week's five most-missed places come back on Sunday | Idea | Owner's idea. Needs a backend to record every player's score per place (the same one as #13); nothing is stored today. |
| 18 | **Full marks within 5 km** | Done | Owner's request: hard to know where Dublin starts and ends. The curve starts falling from 5 km (`FULL_KM`), so there is no cliff at the edge. Could later vary by kind (wider for a city). |
| 19 | **Natural features as clues**: rivers, mountains, ranges, cliffs, beaches | Doing | Owner's idea. Peaks, cliffs, beaches and lakes are supported as kinds (`mountain`, `cliff`, `beach`, `lake`), with an optional wider full-marks radius `r` for big ones. Five are drafted in `pool.json` (Lough Hyne, Lough Gill, Inch Strand, Ventry Strand, Slieve League), waiting for the owner to check the meanings; no day uses them yet. Rivers and ranges are lines or areas and still need scoring by distance to the nearest part. |
| 20 | **Place outlines**: highlight the town or townland boundary, the lake, the beach on the result and in the tour | Done | Owner's request. One small GeoJSON file per place in `shapes/`, from OpenStreetMap, made by `npm run shape`. Scoring still measures to the centrepoint; scoring to the outline (inside = full marks, and rivers or ranges by nearest part) is the next step. |
