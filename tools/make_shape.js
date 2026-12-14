// Fetches the outline of a place from OpenStreetMap and saves it, simplified, as
// shapes/<id>.json. The game draws it on the map once the guess is locked in.
//
//   npm run shape -- 2026-12-14          every place in that day that has no shape yet
//   npm run shape -- pool                the drafted places in pool.json
//   npm run shape -- 2026-12-14 3        only place 3 of that day (replaces its shape)
//   npm run shape -- 2026-12-14 3 --pick 2    take the 2nd candidate listed, not the 1st
//
// A candidate is only saved by itself when OpenStreetMap gives it the place's own name
// (English or Irish). Otherwise the candidates are listed and nothing is written: look
// at them, then choose one with --pick ("Inch Beach" is right for Inch Strand; an
// electoral division called "Ballinamuck West ED" is not the village of Ballinamuck).
//   npm run shape -- 2026-12-14 --dry    list the candidates, write nothing
//   npm run shape -- 2026-12-21 1 --as Londonderry    search under another name (OpenStreetMap
//                                        maps Derry as "Derry/Londonderry"); then --pick as usual
//
// The file is named after the OpenStreetMap object (r12553 = relation 12553) and the
// place gets "g": "r12553". A place with no outline in OpenStreetMap (a mountain peak
// is only a point) is left without one; the game then shows just its marker.
//
// Data: © OpenStreetMap contributors, Open Database License (ODbL), through the
// Nominatim search service. Its usage policy allows one request a second: this tool
// waits between requests, so keep it to the handful of places a day needs.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const DAYS = path.join(root, 'days.json'), POOL = path.join(root, 'pool.json'), OUT = path.join(root, 'shapes');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const pickAt = args.includes('--pick') ? Number(args[args.indexOf('--pick') + 1]) : 0;
const searchAs = args.includes('--as') ? args[args.indexOf('--as') + 1] : '';
const plain = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--pick' && args[i - 1] !== '--as');
const which = plain[0], only = plain[1] ? Number(plain[1]) : 0;
if (!which || (which !== 'pool' && !/^\d{4}-\d{2}-\d{2}$/.test(which))) { console.error('usage: npm run shape -- <YYYY-MM-DD | pool> [place number] [--pick n] [--dry]'); process.exit(1); }
if (searchAs && !only) { console.error('--as needs a place number, so it is clear which place it is for'); process.exit(1); }
if (pickAt && !only) { console.error('--pick needs a place number, so it is clear which place it is for'); process.exit(1); }

const daysText = fs.readFileSync(DAYS, 'utf8');
const pool = fs.existsSync(POOL) ? JSON.parse(fs.readFileSync(POOL, 'utf8')) : { places: [] };
const T = which === 'pool' ? pool.places : (JSON.parse(daysText).days[which] || {}).townlands;
if (!T) { console.error(`days.json has no entry for ${which}`); process.exit(1); }

// What OpenStreetMap calls each kind of place, best match first ("category/type" from Nominatim).
const WANT = {
  city: ['boundary/administrative', 'place/city', 'place/'],
  town: ['place/town', 'place/', 'boundary/administrative'],
  village: ['place/village', 'place/', 'boundary/administrative'],
  townland: ['boundary/administrative', 'place/locality'],
  landmark: ['historic/', 'tourism/', 'leisure/', 'boundary/administrative'],
  lake: ['water/', 'natural/water'],
  beach: ['natural/beach', 'natural/sand'],
  cliff: ['natural/cliff'],
  mountain: ['natural/peak', 'natural/ridge'],
};
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KM = la => [Math.cos((la * Math.PI) / 180) * 111.32, 110.57];

// ---- geometry --------------------------------------------------------
const lines = g => g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
const polys = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inside = (x, y, g) => polys(g).some(p => inRing(x, y, p[0]) && !p.slice(1).some(h => inRing(x, y, h)));
// Distance in km from a point to a shape: 0 inside a polygon, otherwise to its nearest edge.
function kmTo(x, y, g) {
  if (inside(x, y, g)) return 0;
  const [kx, ky] = KM(y);
  let best = Infinity;
  for (const r of lines(g))
    for (let i = 1; i < r.length; i++) {
      const [ax, ay] = r[i - 1], [bx, by] = r[i];
      const dx = (bx - ax) * kx, dy = (by - ay) * ky, px = (x - ax) * kx, py = (y - ay) * ky;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
    }
  return best;
}
// Douglas-Peucker, with the tolerance in degrees.
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let far = 0, at = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / len));
      const d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - ay - t * dy);
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const round = p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];
function slim(g) {
  const all = lines(g).flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  // About 1/400 of the shape's size, but never coarser than 150 m or finer than 5 m.
  const tol = Math.min(0.0015, Math.max(0.00005, Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 400));
  const ring = r => simplify(r, tol).map(round);
  if (g.type === 'LineString') return { type: g.type, coordinates: ring(g.coordinates) };
  if (g.type === 'MultiLineString') return { type: g.type, coordinates: g.coordinates.map(ring).filter(r => r.length > 1) };
  // Drop rings (small islands, slivers) that simplify away to nothing.
  const poly = p => p.map(ring).filter((r, i) => r.length >= 4 || i === 0);
  if (g.type === 'Polygon') return { type: g.type, coordinates: poly(g.coordinates) };
  return { type: g.type, coordinates: g.coordinates.map(poly).filter(p => p[0].length >= 4) };
}

// ---- search ----------------------------------------------------------
async function candidates(t) {
  const d = 0.3, box = [t.lo - d, t.la + d, t.lo + d, t.la - d].join(',');
  // Search the English name, then the Irish one: Gaeltacht places are often mapped under it.
  const seen = new Map();
  for (const q of searchAs ? [searchAs] : [t.n, t.ga]) {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&polygon_geojson=1&viewbox=${box}&bounded=1&limit=10`;
    const res = await fetch(url, { headers: { 'User-Agent': 'townland-game-tools/1.0 (outlines for a daily place-name game)' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Nominatim answered ${res.status}`);
    for (const x of await res.json()) if (x.geojson && lines(x.geojson).length) seen.set(x.osm_type + x.osm_id, x);
    await sleep(1100);
    if (seen.size) break;
  }
  const want = WANT[t.k] || [];
  return [...seen.values()].map(x => {
    const tag = `${x.category}/${x.type}`, rank = want.findIndex(w => tag === w || (w.endsWith('/') && tag.startsWith(w)));
    const all = lines(x.geojson).flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    // The smaller of two matches wins a tie: Cork city, not County Cork.
    const size = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    const same = [t.n, t.ga].some(n => norm(n) === norm(x.name || ''));
    return { x, tag, size, same, rank: rank < 0 ? 99 : rank, km: kmTo(t.lo, t.la, x.geojson), id: x.osm_type[0] + x.osm_id };
  }).filter(c => c.km < 5).sort((a, b) => a.rank - b.rank || a.km - b.km || a.size - b.size);
}

// Adds "g" to the place's line in days.json without re-laying-out the file.
function tagInDays(text, t, id) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n', L = text.split(nl);
  const i = L.findIndex(l => l.includes(`"n":${JSON.stringify(t.n)},`) && l.includes(`"la":${t.la},`));
  if (i < 0) throw new Error(`could not find ${t.n} in days.json`);
  L[i] = L[i].includes('"g":') ? L[i].replace(/"g":"[^"]*"/, `"g":"${id}"`) : L[i].replace(/("lo":-?[\d.]+)/, `$1,"g":"${id}"`);
  return L.join(nl);
}

(async () => {
  let text = daysText, wrote = 0;
  for (const [i, t] of T.entries()) {
    if (only && only !== i + 1) continue;
    if (t.g && !only) { console.log(`${i + 1}. ${t.n}: already has shapes/${t.g}.json`); continue; }
    let C;
    try { C = await candidates(t); } catch (e) { console.log(`${i + 1}. ${t.n}: ${e.message}; skipped`); continue; }
    if (!C.length) { console.log(`${i + 1}. ${t.n}: no outline in OpenStreetMap within 5 km of its centrepoint; left without a shape`); continue; }
    const c = C[Math.min(C.length, pickAt || 1) - 1];
    console.log(`${i + 1}. ${t.n} (${t.k || 'place'})`);
    C.forEach((o, n) => console.log(`   ${o === c ? '>' : ' '} ${n + 1}. ${o.id.padEnd(12)} ${o.tag.padEnd(26)} ${o.km ? o.km.toFixed(1) + ' km from the centrepoint' : 'contains the centrepoint'}${o.rank === 99 ? '   (not the usual kind of object for a ' + t.k + ')' : ''}  "${o.x.name || ''}"${o.same ? '' : ' (name differs)'}  ${o.x.display_name.slice(0, 50)}`));
    if (!c.same && !pickAt) { console.log(`   ! not saved: OpenStreetMap calls it "${c.x.name || ''}", not "${t.n}". If one of these is right, run: npm run shape -- ${which} ${i + 1} --pick <number>`); continue; }
    if (c.rank === 99) console.log(`   ! the best match is not a ${t.k}; look at it before keeping it`);
    if (dry) continue;
    const feature = { type: 'Feature', properties: { n: t.n, osm: `${c.x.osm_type}/${c.x.osm_id}`, credit: '© OpenStreetMap contributors, ODbL' }, geometry: slim(c.x.geojson) };
    const json = JSON.stringify(feature);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, `${c.id}.json`), json + '\n');
    console.log(`   wrote shapes/${c.id}.json (${(json.length / 1024).toFixed(1)} KB, ${lines(feature.geometry).flat().length} points)`);
    if (which === 'pool') t.g = c.id; else text = tagInDays(text, t, c.id);
    wrote++;
  }
  if (dry || !wrote) return;
  if (which === 'pool') fs.writeFileSync(POOL, JSON.stringify(pool, null, 1) + '\n'); else fs.writeFileSync(DAYS, text);
  console.log(`\n${wrote} shape${wrote === 1 ? '' : 's'} saved. Run npm run check, then look at each one in the game.`);
})();
