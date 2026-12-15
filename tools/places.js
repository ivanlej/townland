// Shared by the tools that change places: finds the places of a day (or the pool) and
// writes one back. days.json keeps one place to a line, so a change rewrites that line
// only and the rest of the file stays byte for byte as it was.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const DAYS = path.join(root, 'days.json'), POOL = path.join(root, 'pool.json');

// which: a date in days.json, or "pool". Returns the places and save(place), which
// writes that place (already changed in memory) back to its file.
function open(which) {
  if (which === 'pool') {
    const pool = JSON.parse(fs.readFileSync(POOL, 'utf8'));
    return { places: pool.places || [], save: () => fs.writeFileSync(POOL, JSON.stringify(pool, null, 1) + '\n') };
  }
  const day = JSON.parse(fs.readFileSync(DAYS, 'utf8')).days[which];
  if (!day) throw new Error(`no day ${which} in days.json`);
  const places = day.townlands;
  const save = t => {
    const text = fs.readFileSync(DAYS, 'utf8'), nl = text.includes('\r\n') ? '\r\n' : '\n', L = text.split(nl);
    const i = L.findIndex(l => l.includes(`"n":${JSON.stringify(t.n)},`) && l.includes(`"la":${t.la},`));
    if (i < 0) throw new Error(`could not find the line for ${t.n} in days.json`);
    L[i] = L[i].match(/^\s*/)[0] + JSON.stringify(t) + (/,\s*$/.test(L[i]) ? ',' : '');
    // Never write a file that lost a line or no longer parses.
    const next = L.join(nl);
    if (Object.values(JSON.parse(next).days).reduce((n, d) => n + d.townlands.length, 0) !== Object.values(JSON.parse(text).days).reduce((n, d) => n + d.townlands.length, 0)) throw new Error(`writing ${t.n} would change the number of places in days.json; nothing written`);
    fs.writeFileSync(DAYS, next);
  };
  return { places, save };
}
// Every place, for tools that look across all days: [{which, i, t}].
function all() {
  const out = [];
  for (const [which, d] of Object.entries(JSON.parse(fs.readFileSync(DAYS, 'utf8')).days).sort()) (d.townlands || []).forEach((t, i) => out.push({ which, i, t }));
  if (fs.existsSync(POOL)) (JSON.parse(fs.readFileSync(POOL, 'utf8')).places || []).forEach((t, i) => out.push({ which: 'pool', i, t }));
  return out;
}
// A place's id for the review page: steady from day to day and safe as a key.
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// The parts of a place the owner reviews, and a short fingerprint of them. A decision made
// on the review page carries the fingerprint it was made against, so one made against
// older content is never applied to newer.
const REVIEWED = ['n', 'ga', 'm', 'c', 'f', 'h', 'src', 'hs', 'fig', 'tl', 'ts', 'w', 'p'];
const rev = t => require('crypto').createHash('sha1').update(JSON.stringify(REVIEWED.map(k => t[k] ?? null))).digest('hex').slice(0, 10);
module.exports = { root, open, all, slug, rev };
