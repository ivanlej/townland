// Checks days.json: required fields, the difficulty ramp, and that every place's
// centrepoint lies inside the county it names (using counties.json).
//
//   npm run check
//
// With a Logainm API key it also checks every place whose "src" names a logainm.ie
// page (logainm.ie/en/<id>) against the Logainm record: English name, Irish name,
// county and centrepoint. The key is read from LOGAINM_API_KEY, in the environment
// or in a .env file beside package.json (never committed). Get one from the Gaois
// Developer Hub: https://www.gaois.ie/en/technology/developers/. Without a key, or
// with --offline, that part is skipped. The API has no explanatory note, so
// meanings ("m") still have to be checked by reading the page in "src".
//
// It also checks each place's extras for the story card: the figures ("fig"), the
// timeline ("tl", with its sources "ts"), the name word ("w") and the photo ("p", a file
// in photos/). A place shows its extras only once the owner has approved it ("ok": true),
// so a place in the next few days that is not approved yet gets a warning.
//
// Errors exit with status 1. Warnings (older days without the ramp, points within
// a few hundred metres of a county line, Logainm unreachable) are printed but
// don't fail.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const days = JSON.parse(fs.readFileSync(path.join(root, 'days.json'), 'utf8'));
const counties = JSON.parse(fs.readFileSync(path.join(root, 'counties.json'), 'utf8')).features;

// Kinds, easiest first. Q1 must be a city of over 50,000 people. The natural features
// (a peak, cliffs, a beach, a lake) sit with landmarks and villages in the middle rounds.
const KINDS = ['city', 'town', 'village', 'landmark', 'mountain', 'cliff', 'beach', 'lake', 'townland'];
const NATURAL = ['mountain', 'cliff', 'beach', 'lake'];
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

// ---- Logainm ---------------------------------------------------------
try { process.loadEnvFile(path.join(root, '.env')); } catch {}
const KEY = process.argv.includes('--offline') ? '' : (process.env.LOGAINM_API_KEY || '').trim();
const API = 'https://www.logainm.ie/api/v1.1/';
const logainmId = src => (String(src).match(/logainm\.ie\/(?:en|ga)\/(\d+)/) || [])[1];
const same = (a, b) => String(a).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase() === String(b).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
function km(la1, lo1, la2, lo2) {
  const r = Math.PI / 180, a = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
// How far a centrepoint may sit from Logainm's before it is a warning, then an error.
// A landmark is often a point inside the townland Logainm records, so it gets more room.
// So does a natural feature: Logainm's point for a lake or a line of cliffs can be anywhere on it.
const NEAR_KM = 1, FAR_KM = { landmark: 6, mountain: 6, cliff: 6, beach: 6, lake: 10 }, FAR_DEFAULT = 3;
const queue = []; // places to check against Logainm once the file itself has been read

async function checkLogainm({ at, t, id }) {
  let res;
  try { res = await fetch(API + id, { headers: { 'X-Api-Key': KEY }, signal: AbortSignal.timeout(15000) }); }
  catch (e) { warn(at, `could not reach Logainm for ${id} (${e.cause?.code || e.name}); not checked`); return; }
  if (res.status === 401 || res.status === 403) return 'key';
  if (res.status === 404) { err(at, `logainm.ie/en/${id} in "src" does not exist`); return; }
  if (!res.ok) { warn(at, `Logainm answered ${res.status} for ${id}; not checked`); return; }
  const p = await res.json();
  const names = lang => (p.placenames || []).filter(n => n.language === lang);
  for (const [lang, mine, label] of [['en', t.n, 'English name "n"'], ['ga', t.ga, 'Irish name "ga"']]) {
    const all = names(lang), main = all.filter(n => n.main).map(n => n.wording);
    const hit = all.find(n => same(n.wording, mine));
    if (!all.length) warn(at, `Logainm ${id} has no ${lang === 'en' ? 'English' : 'Irish'} name to compare with "${mine}"`);
    else if (!hit) err(at, `${label} is "${mine}" but Logainm ${id} has ${all.map(n => `"${n.wording}"`).join(', ')}`);
    else if (!hit.main && main.length) warn(at, `${label} "${mine}" is not Logainm's main form (${main.map(n => `"${n}"`).join(', ')})`);
    else if (hit.wording.normalize('NFC') !== String(mine).normalize('NFC').trim()) warn(at, `${label} is written "${mine}"; Logainm writes "${hit.wording}"`);
  }
  const inCounties = (p.includedIn || []).filter(x => x.category && same(x.category.nameEN, 'county'));
  const mineC = findCounty(t.c);
  if (inCounties.length && mineC && !inCounties.some(x => findCounty(x.nameEN) === mineC))
    err(at, `county is "${t.c}" but Logainm ${id} is in ${inCounties.map(x => 'Co. ' + x.nameEN).join(', ')}`);
  const pts = (p.geography && p.geography.coordinates) || [];
  if (!pts.length) warn(at, `Logainm ${id} has no coordinates; centrepoint not checked`);
  else {
    const d = Math.min(...pts.map(c => km(t.la, t.lo, c.latitude, c.longitude)));
    const far = FAR_KM[t.k] || FAR_DEFAULT;
    if (d > far) err(at, `centrepoint is ${d.toFixed(1)} km from Logainm's for ${id} (limit ${far} km for a ${t.k || 'place'})`);
    else if (d > NEAR_KM) warn(at, `centrepoint is ${d.toFixed(1)} km from Logainm's for ${id}`);
  }
  return 'ok';
}

// Distance in km from a point to a place's shape: 0 inside a polygon, otherwise to the nearest edge or line.
function shapeKm(x, y, g) {
  const asPolys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : g.type === 'LineString' ? [[g.coordinates]] : g.coordinates.map(l => [l]);
  if (/Polygon/.test(g.type) && asPolys.some(p => inPoly(x, y, p))) return 0;
  return kmToEdge(x, y, { geometry: { type: 'MultiPolygon', coordinates: asPolys } });
}

// ---- Extras ----------------------------------------------------------
// The figures a kind of place may carry, three at most. A city or town's population and
// rank are not typed: the game reads them from towns.json, which leaves room for one more.
const FIGS = {
  city: ['First recorded', 'Charter'], town: ['First recorded', 'Charter'], village: ['Population', 'First recorded'],
  townland: ['Area', 'Barony', 'Civil parish'], landmark: ['Built', 'First recorded'], mountain: ['Height', 'Rank'],
  cliff: ['Height'], lake: ['Area'], beach: ['Length'],
};
const FREE = /^(CC BY(-SA)? [\d.]+|CC0( [\d.]+)?|Public domain)$/;
const townsFile = path.join(root, 'towns.json');
const towns = fs.existsSync(townsFile) ? JSON.parse(fs.readFileSync(townsFile, 'utf8')).towns : null;
const usedPhotos = new Set();
function checkExtras(at, t) {
  if (t.ok !== undefined && typeof t.ok !== 'boolean') err(at, '"ok" should be true or left out');
  const isTown = t.k === 'city' || t.k === 'town';
  if (isTown && towns && !towns.some(r => r[0] === t.n && findCounty(r[1]) === findCounty(t.c))) warn(at, `not in towns.json under this name and county, so the story card will show no population or rank`);
  if (t.fig !== undefined) {
    const allowed = FIGS[t.k] || [];
    if (!Array.isArray(t.fig) || !t.fig.length) err(at, '"fig" should be a list of figures, or left out');
    else {
      if (t.fig.length > (isTown ? 1 : 3)) err(at, `${t.fig.length} figures; a ${t.k} takes ${isTown ? 'one beside its population and rank' : 'three at most'}`);
      for (const f of t.fig) {
        if (!f.l || !f.v || !f.s) err(at, `figure ${JSON.stringify(f)} needs a label "l", a value "v" and a source "s"`);
        else if (!allowed.includes(f.l)) err(at, `figure "${f.l}" is not one a ${t.k || 'place'} takes (${allowed.join(', ') || 'none'})`);
        else if (String(f.v).length > 24) err(at, `figure "${f.l}" is "${f.v}"; keep a value to 24 characters`);
      }
      if (new Set(t.fig.map(f => f.l)).size !== t.fig.length) err(at, 'the same figure appears twice');
    }
  }
  if (t.tl !== undefined) {
    if (!isTown) err(at, `a timeline ("tl") is for cities and towns; a ${t.k || 'place'} keeps its short history`);
    else if (!Array.isArray(t.tl) || t.tl.length < 3 || t.tl.length > 5) err(at, 'a timeline has three to five entries');
    else for (const e of t.tl) {
      if (!e.y || !e.e) err(at, `timeline entry ${JSON.stringify(e)} needs a year "y" and a line "e"`);
      else if (e.e.length > 90) err(at, `timeline entry for ${e.y} is ${e.e.length} characters; keep it to 90`);
    }
    if (!t.ts) err(at, 'timeline ("tl") has no sources ("ts")');
  }
  if (t.w !== undefined) {
    const w = t.w;
    if (!w.w || !w.m || !w.s) err(at, 'name word ("w") needs the word "w", its meaning "m" and a source "s"');
    if (!Array.isArray(w.x) || w.x.length !== 2 || w.x.includes(t.n)) err(at, 'name word ("w") needs two other places sharing the word, in "x"');
  }
  if (t.p !== undefined) {
    const p = t.p, file = path.join(root, 'photos', String(p.f));
    if (!p.f || !/^[a-z0-9-]+\.jpg$/.test(p.f)) err(at, `photo file "${p.f}" should be lower-case letters, digits and hyphens, ending .jpg`);
    else if (!fs.existsSync(file)) err(at, `photos/${p.f} does not exist (run npm run photo)`);
    else {
      usedPhotos.add(p.f);
      if (fs.statSync(file).size > 120000) err(at, `photos/${p.f} is ${Math.round(fs.statSync(file).size / 1024)} KB; keep a photo under 120 KB`);
    }
    if (!p.by || !p.u) err(at, 'photo ("p") needs its author "by" and its page "u": the credit is required by the licence');
    if (!FREE.test(p.lic || '')) err(at, `photo licence is "${p.lic}"; only CC BY, CC BY-SA, CC0 or Public domain`);
    if (!p.alt) warn(at, 'photo has no description ("alt") for screen readers');
  }
}
// The date in Dublin today, and the date n days on.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin' }).format(new Date());
const plus = (d, n) => new Date(Date.parse(d + 'T12:00Z') + n * 864e5).toISOString().slice(0, 10);

let errors = 0, warnings = 0;
const err = (d, m) => { errors++; console.log(`ERROR ${d}: ${m}`); };
const warn = (d, m) => { warnings++; console.log(`warn  ${d}: ${m}`); };

// "preview": the day the page shows before the schedule starts (all the days up to it can be played).
if (days.preview !== undefined && !days.days[days.preview]) err('preview', `"${days.preview}" is not a day in the schedule`);

// pool.json: places drafted ahead of time. Each is checked like a place in a day.
const poolFile = path.join(root, 'pool.json');
const pool = fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')).places || [] : [];
for (const [day, d] of [...Object.entries(days.days).sort(), ...(pool.length ? [['pool', { townlands: pool }]] : [])]) {
  const isPool = day === 'pool';
  if (!isPool && !/^\d{4}-\d{2}-\d{2}$/.test(day)) err(day, 'key is not YYYY-MM-DD');
  const T = d.townlands || [];
  if (!isPool && T.length !== 5) err(day, `has ${T.length} places, expected 5`);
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
    // "r": the full-marks radius in km, for a feature too big for the usual 5 km.
    if (t.r !== undefined && !(t.r > 5 && t.r <= 15)) err(at, `full-marks radius "r" is ${t.r}; leave it out for the usual 5 km, or use more than 5 and at most 15`);
    if (t.r !== undefined && !NATURAL.includes(t.k)) warn(at, `"r" is meant for natural features (${NATURAL.join(', ')}), not a ${t.k || 'place'}`);
    const id = logainmId(t.src);
    if (id) queue.push({ at, t, id });
    checkExtras(at, t);
    if (!isPool && !t.ok && day >= today && day <= plus(today, 3)) warn(at, 'not approved yet ("ok"), so its figures, timeline, name word and photo will not show; approve it on the review page');
    // "g": the place's outline, shapes/<g>.json (made by npm run shape).
    if (t.g !== undefined) {
      const file = path.join(root, 'shapes', `${t.g}.json`);
      if (!/^[a-z0-9-]+$/.test(t.g)) err(at, `shape name "${t.g}" should be lower-case letters, digits and hyphens`);
      else if (!fs.existsSync(file)) err(at, `shapes/${t.g}.json does not exist (run npm run shape)`);
      else {
        let f = null;
        try { f = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { err(at, `shapes/${t.g}.json is not valid JSON`); }
        if (f && !(f.type === 'Feature' && f.geometry && /^(Multi)?(Polygon|LineString)$/.test(f.geometry.type))) err(at, `shapes/${t.g}.json is not a GeoJSON Feature holding a polygon or a line`);
        else if (f) {
          if (fs.statSync(file).size > 40000) err(at, `shapes/${t.g}.json is ${Math.round(fs.statSync(file).size / 1024)} KB; keep a shape under 40 KB`);
          const far = shapeKm(t.lo, t.la, f.geometry);
          if (far > 3) err(at, `centrepoint is ${far.toFixed(1)} km from its shape (shapes/${t.g}.json); wrong shape?`);
          else if (far > 1) warn(at, `centrepoint is ${far.toFixed(1)} km from its shape (shapes/${t.g}.json)`);
        }
      }
    }
    if (!(t.la > 51.3 && t.la < 55.5 && t.lo > -10.7 && t.lo < -5.3)) err(at, `centrepoint ${t.la}, ${t.lo} is outside Ireland`);
    const c = findCounty(t.c);
    if (!c) { err(at, `county "${t.c}" is not one of the 32 in counties.json`); return; }
    if (isPool && !['draft', 'ready'].includes(t.status)) err(at, `pool status is "${t.status}"; use "draft" or "ready"`);
    if (isPool && !t.k) err(at, 'a pool place needs a kind ("k")');
    if (!isPool && seen.has(c.properties.n)) warn(at, `second place in Co. ${c.properties.n} on the same day`);
    seen.add(c.properties.n);
    if (!inFeature(t.lo, t.la, c)) {
      const actual = countyAt(t.lo, t.la), km = kmToEdge(t.lo, t.la, c);
      const where = actual ? `Co. ${actual.properties.n}` : 'the sea';
      if (km < 0.5) warn(at, `centrepoint is ${Math.round(km * 1000)} m outside Co. ${c.properties.n} (in ${where}); fine, the outline is simplified`);
      else err(at, `centrepoint is in ${where}, ${km.toFixed(1)} km from Co. ${c.properties.n}`);
    }
  });
  if (isPool) continue;
  // The ramp: Q1 a city, then no easier kind than the one before (landmark and village may swap).
  if (T.every(t => t.k)) {
    if (T[0].k !== 'city') warn(day, `Q1 is a ${T[0].k}; the ramp starts with a city of over 50,000 people`);
    if (T[4] && T[4].k === 'city') err(day, 'Q5 is a city; the last round should be the hardest');
    if (NATURAL.includes(T[0].k) || (T[4] && NATURAL.includes(T[4].k))) warn(day, 'a natural feature is in round 1 or 5; they belong in rounds 2 to 4');
    if (T.filter(t => NATURAL.includes(t.k)).length > 2) warn(day, 'more than two natural features; keep most of the day to named places');
  } else warn(day, 'no "k" (kind) on every place, so the difficulty ramp is not checked');
  const F = d.final;
  if (!F || !F.q || !Array.isArray(F.a) || !F.a.length) err(day, 'missing final question');
  else F.a.forEach(a => { if (!Array.isArray(a.w) || !a.g || !(a.p > 0 && a.p <= 100)) err(day, `bad final answer ${JSON.stringify(a)}`); });
}
if (fs.existsSync(path.join(root, 'photos'))) for (const f of fs.readdirSync(path.join(root, 'photos'))) if (!usedPhotos.has(f)) warn('photos', `photos/${f} is not used by any place`);
(async () => {
  const places = Object.values(days.days).reduce((n, d) => n + (d.townlands || []).length, 0) + pool.length;
  let logainm;
  if (!KEY) logainm = `Logainm not checked (${process.argv.includes('--offline') ? '--offline' : 'no LOGAINM_API_KEY'})`;
  else {
    let done = 0, badKey = false;
    for (const q of queue) {
      const r = await checkLogainm(q);
      if (r === 'key') { badKey = true; break; }
      if (r === 'ok') done++;
    }
    if (badKey) err('Logainm', 'the API refused LOGAINM_API_KEY; check the key in .env');
    logainm = `${done} of ${places} places checked against Logainm (${places - queue.length} have no logainm.ie/en/<id> in "src")`;
  }
  console.log(`\n${Object.keys(days.days).length} days${pool.length ? ` and ${pool.length} pool places` : ''} checked: ${errors} errors, ${warnings} warnings. ${logainm}`);
  process.exit(errors ? 1 : 0);
})();
