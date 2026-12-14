// Copies the game's content into Supabase, so the database can score a game:
// every day's places and final answers from days.json, and the county outlines
// from counties.json. days.json stays the source of truth; run this whenever it
// changes on main (the "Sync content" GitHub workflow does).
//
//   npm run sync
//
// Needs SUPABASE_SERVICE_KEY (the project's secret key), in the environment or in
// .env. That key can do anything to the database: it must never be committed or
// put in the page. The database side is supabase/schema.sql (admin_sync).
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
try { process.loadEnvFile(path.join(root, '.env')); } catch {}
const URL_ = (process.env.SUPABASE_URL || 'https://puhigbcjheeadobrwxia.supabase.co').replace(/\/$/, '');
const KEY = (process.env.SUPABASE_SERVICE_KEY || '').trim();
if (!KEY) { console.error('SUPABASE_SERVICE_KEY is not set (put it in .env). Nothing was sent.'); process.exit(1); }

const days = JSON.parse(fs.readFileSync(path.join(root, 'days.json'), 'utf8')).days;
const counties = JSON.parse(fs.readFileSync(path.join(root, 'counties.json'), 'utf8')).features;
// The same county matching as the game and tools/check_days.js.
const norm = s => String(s).toLowerCase().replace(/^(co\.?|county)\s+/, '').trim();
const findCounty = name => counties.find(f => f.properties.n.toLowerCase().split('/').some(n => n === norm(name)) || norm(f.properties.n) === norm(name));
// The same tidying the page gives a typed final answer.
const tidy = s => String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const places = [], finals = [];
for (const [day, d] of Object.entries(days)) {
  (d.townlands || []).forEach((t, i) => {
    const c = findCounty(t.c);
    if (!c) { console.error(`${day} #${i + 1} ${t.n}: county "${t.c}" is not in counties.json. Run npm run check. Nothing was sent.`); process.exit(1); }
    places.push({ day, round: i + 1, name: t.n, kind: t.k || null, county: c.properties.n, la: t.la, lo: t.lo, r: t.r ?? null });
  });
  for (const a of (d.final && d.final.a) || []) for (const w of a.w) finals.push({ day, answer: tidy(w), label: a.g, points: a.p });
}
const payload = { counties: counties.map(f => ({ name: f.properties.n, geometry: f.geometry.type === 'Polygon' ? { type: 'MultiPolygon', coordinates: [f.geometry.coordinates] } : f.geometry })), places, final_answers: finals };

(async () => {
  const res = await fetch(`${URL_}/rest/v1/rpc/admin_sync`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p: payload }),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) { console.error(`Supabase answered ${res.status}: ${text.slice(0, 400)}`); process.exit(1); }
  const n = JSON.parse(text);
  console.log(`Sent ${Object.keys(days).length} days. The database now holds ${n.days} days, ${n.places} places, ${n.final_answers} final answers and ${n.counties} counties.`);
})().catch(e => { console.error(`Could not reach Supabase: ${e.message}`); process.exit(1); });
