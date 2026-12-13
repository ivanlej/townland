# Townland

A daily Irish townland map game. Each day shows five real townlands (English name, Irish name, meaning); tap where you think each one is on a satellite map of Ireland and score up to 100 points for closeness. A final place-name question is scored by how rare your answer is.

Live at https://townland-six.vercel.app. Every push to `main` deploys there.

## Run it

```sh
npm run serve
```

Then open http://localhost:8000. The page fetches `days.json` and loads JavaScript modules, so opening `index.html` straight from disk won't work.

There is no build step. `npm install` is only needed to refresh the vendored map library (`npm run vendor`) or re-download the map tiles (`npm run tiles`).

## Map imagery

Sentinel-2 cloudless 2024 – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024), licensed CC BY-NC-SA 4.0. Non-commercial use only; see `tiles/ATTRIBUTION.md`.

See `CLAUDE.md` for the file layout, content rules and next steps.
