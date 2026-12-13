// Downloads the Sentinel-2 cloudless tiles the game serves from tiles/{z}/{x}/{y}.jpg.
// Source: EOX WMTS, layer s2cloudless-<year>_3857, GoogleMapsCompatible ("g") grid.
// Note the WMTS URL order is {z}/{row}/{col}, i.e. {z}/{y}/{x}.
//
//   npm run tiles                                  # defaults below
//   node tools/fetch_tiles.js --year 2024 --out tiles
//
// Behind a proxy, Node's fetch needs NODE_USE_ENV_PROXY=1 (Node >= 22.21).
// Tiles already on disk are skipped, so a rerun only fetches what is missing.
//
// Keep LEVELS in step with MAP_BOUNDS, SAT_BOUNDS and IRELAND in index.html. The map can't
// leave MAP_BOUNDS, and each source there carries its own bounds, so every tile
// the page can ask for is on disk.
const fs = require('fs');
const path = require('path');

const LEVELS = [
  // The whole area the map can show (MAP_BOUNDS), at the zooms used for the
  // opening view. It is tall so that, on a phone, all of Ireland fits between
  // the clue card over the top of the map and the button over the bottom.
  { zmin: 5, zmax: 8, west: -13, south: 49.4, east: -3.5, north: 57.2 },
  // Ireland plus the sea and coasts around it (SAT_BOUNDS), zoomed in.
  { zmin: 9, zmax: 10, west: -13, south: 50.5, east: -3.5, north: 56.2 },
  // One sharper level over the island only, for the zoomed-in result view.
  { zmin: 11, zmax: 11, west: -10.7, south: 51.35, east: -5.35, north: 55.45 },
];
const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const YEAR = arg('year', '2024');
const OUT = path.resolve(arg('out', 'tiles'));
const CONCURRENCY = 6;
// EOX answers with a transparent PNG where it has no imagery (open sea). Those
// tiles are written as this flat 256x256 JPEG in the surrounding sea colour,
// rgb(23,42,75), which is also the map's background colour in index.html.
const SEA_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAEAAQADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAUG/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AnIBoEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/9k=', 'base64');

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

const jobs = [];
let filled = 0;
for (const b of LEVELS) {
  for (let z = b.zmin; z <= b.zmax; z++) {
    const x0 = lon2x(b.west, z), x1 = lon2x(b.east, z);
    const y0 = lat2y(b.north, z), y1 = lat2y(b.south, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push({ z, x, y });
  }
}

async function get({ z, x, y }) {
  const file = path.join(OUT, String(z), String(x), y + '.jpg');
  if (fs.existsSync(file)) return 0;
  const url = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${YEAR}_3857/default/g/${z}/${y}/${x}.jpg`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      let buf = Buffer.from(await res.arrayBuffer());
      const isPng = buf[0] === 0x89 && buf[1] === 0x50;
      if (isPng && buf.length < 1000) { buf = SEA_JPEG; filled++; }
      else if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not a JPEG');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buf);
      return buf.length;
    } catch (e) {
      if (attempt >= 4) throw new Error(`${url}: ${e.message}`);
      await new Promise(r => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

(async () => {
  let done = 0, bytes = 0, next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const n = await get(jobs[next++]);
      bytes += n;
      if (++done % 100 === 0) console.log(`${done}/${jobs.length}`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`s2cloudless-${YEAR}: ${jobs.length} tiles, ${(bytes / 1e6).toFixed(1)} MB downloaded to ${OUT} (${filled} no-data tiles filled with sea)`);
})().catch(e => { console.error(e.message); process.exit(1); });
