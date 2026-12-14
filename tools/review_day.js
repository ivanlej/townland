// Prints one day's places for a meaning check: the meaning the game will show, beside
// the Logainm page to read it against and the name words Logainm's glossary gives.
//
//   npm run review                  tomorrow (or the next day in days.json after today)
//   npm run review -- 2026-12-15    a given day
//   npm run review -- pool          the drafted places in pool.json
//   npm run review -- --open        also open each place's Logainm page in the browser
//
// The Logainm API has no explanatory note, so the meaning itself has to be read on the
// page: this lists the pages and what to compare. Needs LOGAINM_API_KEY (see
// tools/check_days.js); without it the glossary and the page search are left out.
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const root = path.resolve(__dirname, '..');
const days = JSON.parse(fs.readFileSync(path.join(root, 'days.json'), 'utf8')).days;
try { process.loadEnvFile(path.join(root, '.env')); } catch {}
const KEY = (process.env.LOGAINM_API_KEY || '').trim();
const API = 'https://www.logainm.ie/api/v1.1/';
const PAGE = id => `https://www.logainm.ie/en/${id}`;

const args = process.argv.slice(2);
const open = args.includes('--open');
const local = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = local(new Date());
const tomorrow = local(new Date(Date.now() + 864e5));
const isPool = args.includes('pool');
if (isPool) days.pool = { townlands: JSON.parse(fs.readFileSync(path.join(root, 'pool.json'), 'utf8')).places };
let day = isPool ? 'pool' : args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a));
if (!day) day = days[tomorrow] ? tomorrow : Object.keys(days).sort().find(d => d > today);
if (!day || !days[day]) {
  console.error(day ? `days.json has no entry for ${day}.` : `days.json has nothing after today (${today}); the last day is ${Object.keys(days).sort().pop()}.`);
  process.exit(1);
}

const same = (a, b) => String(a).normalize('NFC').trim().toLowerCase() === String(b).normalize('NFC').trim().toLowerCase();
const county = s => String(s).toLowerCase().split('/')[0].trim();
const km = (la1, lo1, la2, lo2) => Math.hypot((la2 - la1) * 110.57, (lo2 - lo1) * 111.32 * Math.cos((la1 * Math.PI) / 180));
const get = async q => {
  const res = await fetch(API + q, { headers: { 'X-Api-Key': KEY }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Logainm answered ${res.status}`);
  return res.json();
};
const mainName = (p, lang) => ((p.placenames || []).find(n => n.language === lang && n.main) || (p.placenames || []).find(n => n.language === lang) || {}).wording;
const dist = (p, t) => Math.min(...((p.geography && p.geography.coordinates) || []).map(c => km(t.la, t.lo, c.latitude, c.longitude)), Infinity);

// The Logainm record for a place: the id in "src" if there is one, otherwise the
// nearest record of the same English name (within 15 km), found by search.
async function record(t) {
  const id = (String(t.src).match(/logainm\.ie\/(?:en|ga)\/(\d+)/) || [])[1];
  if (id) return { p: await get(id), how: 'from "src"' };
  const found = (await get(`?Query=${encodeURIComponent(t.n)}&PerPage=100`)).results || [];
  const near = found.filter(p => same(mainName(p, 'en') || '', t.n) && dist(p, t) < 15).sort((a, b) => dist(a, t) - dist(b, t));
  // Prefer a settlement or townland over a parish, barony or county of the same name.
  const rank = p => ((p.categories || []).some(c => ['county', 'barony', 'civil parish', 'electoral division', 'borough district'].includes(c.nameEN)) ? 1 : 0);
  near.sort((a, b) => rank(a) - rank(b));
  return near.length ? { p: near[0], how: `found by name, not in "src"; ${near.length} record${near.length > 1 ? 's' : ''} of that name nearby` } : { p: null };
}

const links = s => (String(s).match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s;,)]*/gi) || []).map(u => 'https://' + u.replace(/[.]$/, ''));
const row = (label, text) => console.log(`   ${label.padEnd(11)}${text}`);

(async () => {
  const T = days[day].townlands || [];
  console.log(isPool ? `\nTownland, drafted places in pool.json: ${T.length} to check\n` : `\nTownland, ${day}${day === tomorrow ? ' (tomorrow)' : ''}: ${T.length} places to check\n`);
  const pages = [];
  for (const [i, t] of T.entries()) {
    console.log(`${i + 1}. ${t.n}  ·  ${t.ga}  ·  ${t.k || 'place'}, Co. ${t.c}${t.status ? `  [${t.status}]` : ''}`);
    row('Meaning', `"${t.m}"`);
    let p = null, how = '';
    if (KEY) {
      try { ({ p, how } = await record(t)); } catch (e) { row('Logainm', `not reached (${e.message})`); }
    }
    if (p) {
      pages.push(PAGE(p.id));
      row('Logainm', `${PAGE(p.id)}  (${how})`);
      const ga = mainName(p, 'ga'), en = mainName(p, 'en');
      row('', `${en || '?'}  ·  ${ga || '?'}${ga && !same(ga, t.ga) ? `   <-- the game has "${t.ga}"` : ''}`);
      const words = (p.glossary || []).map(g => `${g.headword} = ${g.translation.replace(/\s+/g, ' ')}`);
      row('Name words', words.length ? words.join('  |  ') : 'none listed for this name');
      const inC = (p.includedIn || []).filter(x => x.category && x.category.nameEN === 'county').map(x => x.nameEN);
      if (inC.length && !inC.some(c => county(c) === county(t.c) || county(t.c).includes(county(c)))) row('', `Logainm has it in Co. ${inC.join(', ')}   <-- the game has Co. ${t.c}`);
    } else if (KEY) row('Logainm', `no record found for "${t.n}" near its centrepoint; search for it at https://www.logainm.ie`);
    row('Sources', String(t.src));
    for (const u of links(t.src).filter(u => !p || u.replace('//logainm', '//www.logainm') !== PAGE(p.id))) row('', u);
    console.log();
  }
  if (!KEY) console.log('No LOGAINM_API_KEY, so the Logainm page and name words are not shown.\n');
  console.log('To check a meaning: open the Logainm page and read the "Explanatory note" (and the');
  console.log('glossary words under the name). The meaning above should say the same thing, and');
  console.log('must not be something worked out from the name words alone.');
  if (open) {
    const cmd = process.platform === 'win32' ? 'start ""' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    for (const u of pages) exec(`${cmd} "${u}"`);
    console.log(`\nOpened ${pages.length} Logainm page${pages.length === 1 ? '' : 's'} in the browser.`);
  } else if (pages.length) console.log('\nAdd  -- --open  to open the Logainm pages in the browser.');
})();
