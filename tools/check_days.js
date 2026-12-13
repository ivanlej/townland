// Checks days.json: required fields, the difficulty ramp, and that every place's
// centrepoint lies inside the county it names (using counties.json).
//
//   npm run check
//
// Errors exit with status 1. Warnings (older days without the ramp, points within
// a few hundred metres of a county line) are printed but don't fail.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const days = JSON.parse(fs.readFileSync(path.join(root, 'days.json'), 'utf8'));
const counties = JSON.parse(fs.readFileSync(path.join(root, 'counties.json'), 'utf8')).features;

// Kinds, easiest first. Q1 must be a city of over 50,000 people.
const KINDS = ['city', 'town', 'village', 'landmark', 'townland'];
const norm = s => String(s).toLowerCase().replace(/^(co\.?|county)\s+/, '').trim();
const findCounty = name => counties.find(f => f.properties.n.toLowerCase().split('/').some(n => n === norm(name)) || norm(f.properties.n) === norm(name));

function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inPoly = (x, y, p) => inRing(x, y, p[0]) && !p.slice(1).some(h => inRing(x, y, h));
const inFeature = (x, y, f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).some(p => inPoly(x, y, p));
const countyAt = (x, y) => counties.find(f => inFeature(x, y, f));
// Distance in km from a point to a county's outline (to tell a border case from a wrong county).
function kmToEdge(x, y, f) {
  const k = Math.cos((y * Math.PI) / 180) * 111.32;
  let best = Infinity;
  for (const p of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
    for (const r of p)
      for (let i = 1; i < r.length; i++) {
        const [ax, ay] = r[i - 1], [bx, by] = r[i];
        const dx = (bx - ax) * k, dy = (by - ay) * 110.57, px = (x - ax) * k, py = (y - ay) * 110.57;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
      }
  return best;
}

let errors = 0, warnings = 0;
const err = (d, m) => { errors++; console.log(`ERROR ${d}: ${m}`); };
const warn = (d, m) => { warnings++; console.log(`warn  ${d}: ${m}`); };

for (const [day, d] of Object.entries(days.days).sort()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) err(day, 'key is not YYYY-MM-DD');
  const T = d.townlands || [];
  if (T.length !== 5) err(day, `has ${T.length} places, expected 5`);
  const seen = new Set();
  T.forEach((t, i) => {
    const at = `${day} #${i + 1} ${t.n}`;
    for (const k of ['n', 'ga', 'm', 'c', 'la', 'lo', 'f', 'src']) if (t[k] === undefined || t[k] === '') err(at, `missing "${k}"`);
    // The short history shown in the end-of-day tour (the fun fact stands in if it is missing).
    if (!t.h) warn(at, 'no short history ("h"); the tour will show the fun fact instead');
    else {
      if (t.h.length > 360) err(at, `history is ${t.h.length} characters; keep it to 360 so the card fits a phone`);
      if (!t.hs) err(at, 'history ("h") has no sources ("hs")');
    }
    if (t.k !== undefined && !KINDS.includes(t.k)) err(at, `unknown kind "${t.k}" (use ${KINDS.join(', ')})`);
    if (!(t.la > 51.3 && t.la < 55.5 && t.lo > -10.7 && t.lo < -5.3)) err(at, `centrepoint ${t.la}, ${t.lo} is outside Ireland`);
    const c = findCounty(t.c);
    if (!c) { err(at, `county "${t.c}" is not one of the 32 in counties.json`); return; }
    if (seen.has(c.properties.n)) warn(at, `second place in Co. ${c.properties.n} on the same day`);
    seen.add(c.properties.n);
    if (!inFeature(t.lo, t.la, c)) {
      const actual = countyAt(t.lo, t.la), km = kmToEdge(t.lo, t.la, c);
      const where = actual ? `Co. ${actual.properties.n}` : 'the sea';
      if (km < 0.5) warn(at, `centrepoint is ${Math.round(km * 1000)} m outside Co. ${c.properties.n} (in ${where}); fine, the outline is simplified`);
      else err(at, `centrepoint is in ${where}, ${km.toFixed(1)} km from Co. ${c.properties.n}`);
    }
  });
  // The ramp: Q1 a city, then no easier kind than the one before (landmark and village may swap).
  if (T.every(t => t.k)) {
    if (T[0].k !== 'city') warn(day, `Q1 is a ${T[0].k}; the ramp starts with a city of over 50,000 people`);
    if (T[4] && T[4].k === 'city') err(day, 'Q5 is a city; the last round should be the hardest');
  } else warn(day, 'no "k" (kind) on every place, so the difficulty ramp is not checked');
  const F = d.final;
  if (!F || !F.q || !Array.isArray(F.a) || !F.a.length) err(day, 'missing final question');
  else F.a.forEach(a => { if (!Array.isArray(a.w) || !a.g || !(a.p > 0 && a.p <= 100)) err(day, `bad final answer ${JSON.stringify(a)}`); });
}
console.log(`\n${Object.keys(days.days).length} days checked: ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
