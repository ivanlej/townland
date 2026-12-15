// Writes the owner's decisions from the review page into days.json and pool.json.
//
//   npm run apply-review -- decisions.json
//
// decisions.json is the review page's saved data, as Claude reads it from the artifact:
// a list of {id, rev, ok, edits, note}. "id" is the place (its name as a slug), "rev" the
// fingerprint of the content the decision was made against (tools/places.js): a decision
// whose fingerprint no longer matches is skipped and reported, never applied. "edits"
// holds only what the owner changed: m, f, h, fig, tl, w, palt (the photo's description),
// nophoto (drop the photo). "ok" approves the place: it gets "ok": true, and a pool place
// also becomes "ready". Notes are printed for Claude to act on; nothing is done with them here.
// Run npm run check afterwards.
const fs = require('fs');
const { open, all, slug, rev } = require('./places');
const file = process.argv[2];
if (!file) { console.error('Usage: npm run apply-review -- decisions.json'); process.exit(1); }
const decisions = JSON.parse(fs.readFileSync(file, 'utf8'));
let approved = 0, changed = 0, skipped = 0;
for (const d of decisions) {
  const hit = all().find(a => slug(a.t.n) === d.id);
  if (!hit) { console.log(`skip  ${d.id}: no such place now`); skipped++; continue; }
  const { places, save } = open(hit.which), t = places[hit.i], at = `${hit.which} ${t.n}`;
  if (rev(t) !== d.rev) { if (d.ok || d.edits || d.note) { console.log(`skip  ${at}: its content has changed since this decision was made; review it again`); skipped++; } continue; }
  const e = d.edits || {}, keys = Object.keys(e);
  for (const k of ['m', 'f', 'h']) if (typeof e[k] === 'string' && e[k].trim()) t[k] = e[k].trim();
  if (Array.isArray(e.fig)) { const fig = e.fig.filter(f => f && String(f.v || '').trim()).map(f => ({ l: f.l, v: String(f.v).trim(), s: f.s })); if (fig.length) t.fig = fig; else delete t.fig; }
  if (Array.isArray(e.tl)) { const tl = e.tl.filter(x => x && String(x.e || '').trim()).map(x => ({ y: String(x.y).trim(), e: String(x.e).trim() })); if (tl.length) t.tl = tl; else { delete t.tl; delete t.ts; } }
  if (e.w === null) delete t.w;
  else if (e.w) t.w = { ...t.w, w: String(e.w.w).trim(), m: String(e.w.m).trim(), x: e.w.x.map(s => String(s).trim()) };
  if (e.nophoto) delete t.p; // the file stays in photos/ until npm run check lists it as unused
  else if (typeof e.palt === 'string' && t.p) t.p.alt = e.palt.trim();
  if (keys.length) { changed++; console.log(`edit  ${at}: ${keys.join(', ')}`); }
  if (d.ok) { t.ok = true; if (hit.which === 'pool') t.status = 'ready'; approved++; console.log(`ok    ${at}`); }
  if (keys.length || d.ok) save(t);
  if (d.note && d.note.trim()) console.log(`NOTE  ${at}: ${d.note.trim()}`);
}
console.log(`\n${approved} approved, ${changed} edited, ${skipped} skipped. Now run npm run check.`);
