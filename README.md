# Townland

A daily Irish townland map game. Each day shows five real townlands (English name, Irish name, meaning); tap where you think each one is on the map of Ireland and score up to 100 points for closeness. A final place-name question is scored by how rare your answer is.

## Run it

```sh
npm run serve
```

Then open http://localhost:8000. The page fetches `days.json`, so opening `index.html` straight from disk won't work.

There is no build step. `npm install` is only needed for `npm run outline`, which regenerates the Ireland outline embedded in `index.html` (it writes `path.txt`).

See `CLAUDE.md` for the file layout, content rules and next steps.
