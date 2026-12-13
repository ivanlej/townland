// Builds counties.json (the 32 traditional counties) from the townlands.ie county download.
// The game uses it to outline the county when the hint is taken and to give credit
// for a guess in the right county.
//
//   curl -sSLO https://www.townlands.ie/static/downloads/counties.geojson.zip
//   unzip counties.geojson.zip
//   npm install && npm run counties -- counties.geojson
//
// Data: townlands.ie, derived from OpenStreetMap. © OpenStreetMap contributors,
// Open Database License (ODbL). counties.json is a derived database under the same
// licence, and the game credits it under the map.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const src = process.argv[2];
if (!src) { console.error('usage: node tools/make_counties.js <counties.geojson>'); process.exit(1); }

// townlands.ie's file holds UTF-8 text that was decoded as Latin-1 once; undo that.
const fix = s => (s ? Buffer.from(s, 'latin1').toString('utf8') : s);
const raw = JSON.parse(fs.readFileSync(src, 'utf8'));
const clean = {
  type: 'FeatureCollection',
  features: raw.features.map(f => {
    let n = fix(f.properties.NAME_TAG);
    if (n === 'Londonderry') n = 'Derry/Londonderry'; // the name days.json uses
    return { type: 'Feature', properties: { n, ga: fix(f.properties.NAME_GA).replace(/^Contae /, '') }, geometry: f.geometry };
  }),
};
if (clean.features.length !== 32) throw new Error(`expected 32 counties, got ${clean.features.length}`);

const tmp = path.join(require('os').tmpdir(), 'counties-clean.geojson');
fs.writeFileSync(tmp, JSON.stringify(clean));
const out = path.resolve(__dirname, '..', 'counties.json');
// Simplify to about 200 m, drop islands under 1 km², keep 4 decimals (about 10 m).
execFileSync('npx', ['mapshaper', tmp, '-simplify', 'interval=200', 'keep-shapes',
  '-filter-islands', 'min-area=1km2', '-o', 'format=geojson', 'precision=0.0001', out], { stdio: 'inherit' });
console.log(`wrote ${out}: ${fs.statSync(out).size} bytes`);
