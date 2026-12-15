// Builds the owner's review page into .review/ (not committed): the page itself, the
// places to review as data.json, and their photos. Claude then publishes that folder as
// the private "Townland review" artifact, where the owner corrects and approves each place.
//
//   npm run review-page                    today's day onward, and the pool
//   npm run review-page -- --notes f.json  with a note per place ({"<slug>": "what to check"})
//
// Each place carries "rev", a fingerprint of what is being reviewed (tools/places.js), and
// the page saves it with the decision. npm run apply-review writes the decisions back.
const fs = require('fs');
const path = require('path');
const { root, all, slug, rev } = require('./places');
const out = path.join(root, '.review');
const at = process.argv.indexOf('--notes');
const notes = at > 0 ? JSON.parse(fs.readFileSync(process.argv[at + 1], 'utf8')) : {};
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin' }).format(new Date());
const towns = JSON.parse(fs.readFileSync(path.join(root, 'towns.json'), 'utf8')).towns;
const county = s => String(s).toLowerCase().split('/')[0];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'photos'), { recursive: true });
const data = [];
for (const { which, i, t } of all()) {
  if (which !== 'pool' && which < today) continue;
  const ti = t.k === 'city' || t.k === 'town' ? towns.findIndex(r => r[0] === t.n && county(r[1]) === county(t.c)) : -1;
  if (t.p && t.p.f && fs.existsSync(path.join(root, 'photos', t.p.f))) fs.copyFileSync(path.join(root, 'photos', t.p.f), path.join(out, 'photos', t.p.f));
  data.push({
    id: slug(t.n), rev: rev(t), day: which, round: which === 'pool' ? null : i + 1, ok: which === 'pool' ? t.ok === true && t.status === 'ready' : t.ok === true,
    k: t.k, n: t.n, ga: t.ga, c: t.c, m: t.m, f: t.f, h: t.h || '', src: t.src || '', hs: t.hs || '',
    fig: t.fig || [], tl: t.tl || [], ts: t.ts || '', w: t.w || null, p: t.p || null,
    census: ti < 0 ? null : { pop: towns[ti][4], yr: towns[ti][5], rank: ti + 1 }, flag: notes[slug(t.n)] || '',
  });
}
// One record to a line, so the next person to read the file can.
fs.writeFileSync(path.join(out, 'data.json'), '[\n' + data.map(d => JSON.stringify(d).replace(/</g, '\\u003c')).join(',\n') + '\n]\n');
fs.copyFileSync(path.join(__dirname, 'review.html'), path.join(out, 'index.html'));
console.log(`.review/: ${data.length} places (${data.filter(d => !d.ok).length} to review), ${fs.readdirSync(path.join(out, 'photos')).length} photos.`);
