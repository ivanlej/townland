// Builds towns.json, the settlement table: every city and town on the island with at
// least 1,500 people, largest first, so a place's position in the list is its rank.
//
//   npm run towns                 download the three sources and rebuild
//   npm run towns -- --from dir   use files already in dir (f1015.json, ct0100.xlsx, osm.json)
//   npm run towns -- --keep dir   also save the downloads into dir
//
// Sources:
//   Republic: CSO Census 2022, table F1015 "Population by list of towns" (CC BY 4.0).
//   North:    NISRA Census 2021, commissioned table CT0100, usual residents by
//             Settlement 2015 (Open Government Licence v3.0).
//   Position: the OpenStreetMap place point of the same name in the same county
//             (© OpenStreetMap contributors, ODbL), through the Overpass API.
// The two censuses are a year apart and draw a town's edge differently (the CSO counts
// "city and suburbs", NISRA a settlement boundary), so a rank is "on the island, by the
// latest census each side", no more exact than that.
//
// The game uses the table for a city or town's population and rank, and to say where a
// guess landed ("near Mullingar"). A settlement whose point can't be found is listed at
// the end of the run; add it to FIX below.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const root = path.resolve(__dirname, '..');
const MIN = 1500;
const arg = k => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const FROM = arg('--from'), KEEP = arg('--keep');

const CSO = 'https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/F1015/JSON-stat/2.0/en';
const NISRA = 'https://www.nisra.gov.uk/system/files/statistics/census-2021-commissioned-table-ct0100.xlsx';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const QUERY = '[out:json][timeout:120];node["place"~"^(city|town|village|suburb|hamlet)$"]["name"](51.3,-10.8,55.5,-5.3);out body;';
const UA = { 'User-Agent': 'townland-tools/1.0' };

// Names the sources write differently from OpenStreetMap, or settlements that are not one
// named point. "as" is the OSM name to look for; "at" gives the point outright (lon, lat);
// "n" renames it for the game; "skip" leaves it out.
const FIX = {
  'Muinebeag (Bagenalstown)': { n: 'Bagenalstown', as: 'Bagenalstown' },
  'Kinsealy-Drinan': { n: 'Kinsealy', as: 'Kinsealey' },
  'Rathcormac': { as: 'Rathcormack' },
  'Derry': { as: 'Derry/Londonderry' },
  'Omagh Town': { n: 'Omagh', as: 'Omagh' },
  'Hillsborough and Culcavy': { n: 'Hillsborough', as: 'Royal Hillsborough' },
  'Dromore (Armagh City, Banbridge and Craigavon Lgd)': { n: 'Dromore', as: 'Dromore' },
  'Maghera (Mid Ulster Lgd)': { n: 'Maghera', as: 'Maghera' },
  'Dollingstown': { at: [-6.295, 54.455] }, // not a place point in OpenStreetMap: between Lurgan and Magheralin
  'Craigavon Urban Area Including Aghacommon': { n: 'Craigavon', as: 'Craigavon' },
  'Metropolitan Lisburn': { n: 'Dunmurry', as: 'Dunmurry' },
  'Metropolitan Castlereagh': { n: 'Castlereagh', as: 'Castlereagh' },
  'Metropolitan Newtownabbey': { n: 'Newtownabbey', as: 'Newtownabbey' },
  'Elsewhere in Ni': { skip: true }, // NISRA's row for everyone outside a settlement
};
// Northern Ireland's council areas, and the counties a settlement in each may lie in.
const LGD = {
  'Antrim and Newtownabbey': ['Antrim'], 'Ards and North Down': ['Down'], 'Armagh City, Banbridge and Craigavon': ['Armagh', 'Down', 'Antrim'],
  'Belfast': ['Antrim', 'Down'], 'Causeway Coast and Glens': ['Antrim', 'Derry'], 'Derry City and Strabane': ['Derry', 'Tyrone'],
  'Fermanagh and Omagh': ['Fermanagh', 'Tyrone'], 'Lisburn and Castlereagh': ['Antrim', 'Down'], 'Mid and East Antrim': ['Antrim'],
  'Mid Ulster': ['Derry', 'Tyrone', 'Armagh'], 'Newry, Mourne and Down': ['Down', 'Armagh'],
};

const counties = JSON.parse(fs.readFileSync(path.join(root, 'counties.json'), 'utf8')).features;
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
const polys = f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
const countyAt = (x, y) => counties.find(f => polys(f).some(p => inRing(x, y, p[0]) && !p.slice(1).some(h => inRing(x, y, h))));
// "Derry" finds "Derry/Londonderry".
const countyNamed = n => counties.find(f => f.properties.n.toLowerCase().split('/').includes(n.toLowerCase()));
const key = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]/g, '');
const title = s => s.toLowerCase().replace(/(^|[\s\-'(])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Of|The|On|Upon|In|Incl)\b/g, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase());

// The few parts of the .xlsx format this needs: find a file in the zip, and read a sheet's cells.
function unzip(buf, name) {
  let e = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n--;) {
    const len = buf.readUInt16LE(p + 28), file = buf.toString('utf8', p + 46, p + 46 + len), at = buf.readUInt32LE(p + 42);
    if (file === name) {
      const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(start, start + buf.readUInt32LE(p + 20));
      return (buf.readUInt16LE(p + 10) ? zlib.inflateRawSync(raw) : raw).toString('utf8');
    }
    p += 46 + len + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return '';
}
const unesc = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
function sheetRows(buf, sheet) {
  const strings = [...unzip(buf, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  return [...unzip(buf, sheet).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r =>
    [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '');
      return !v ? null : /t="s"/.test(c[1]) ? strings[+v[1]] : v[1];
    }));
}

async function get(file, url, binary) {
  if (FROM) return binary ? fs.readFileSync(path.join(FROM, file)) : fs.readFileSync(path.join(FROM, file), 'utf8');
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (KEEP) fs.writeFileSync(path.join(KEEP, file), b);
  return binary ? b : b.toString('utf8');
}
async function osm() {
  if (FROM) return JSON.parse(fs.readFileSync(path.join(FROM, 'osm.json'), 'utf8'));
  for (const host of OVERPASS) {
    try {
      const r = await fetch(host, { method: 'POST', body: 'data=' + encodeURIComponent(QUERY), headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(150000) });
      if (!r.ok) continue;
      const t = await r.text(), j = JSON.parse(t);
      if (KEEP) fs.writeFileSync(path.join(KEEP, 'osm.json'), t);
      return j;
    } catch { /* try the next mirror */ }
  }
  throw new Error('no Overpass server answered; try again later');
}

(async () => {
  const list = []; // {n, src, pop, yr, in: [county names it may lie in]}
  // ---- Republic: CSO F1015 ----
  const j = JSON.parse(await get('f1015.json', CSO));
  const size = j.size, dim = id => j.dimension[id].category;
  const order = id => { const c = dim(id), ix = c.index; return Array.isArray(ix) ? ix : Object.keys(ix).sort((a, b) => ix[a] - ix[b]); };
  const [dS, dT, dTown, dSex] = j.id;
  const iPop = order(dS).findIndex(k => dim(dS).label[k] === 'Population'), iBoth = order(dSex).findIndex(k => dim(dSex).label[k] === 'Both sexes');
  if (iPop < 0 || iBoth < 0 || size[1] !== 1) throw new Error('CSO table F1015 is not laid out as expected');
  order(dTown).forEach((k, i) => {
    const label = dim(dTown).label[k], pop = j.value[((iPop * size[1]) * size[2] + i) * size[3] + iBoth];
    if (label === 'State' || !(pop >= MIN)) return;
    const cut = label.indexOf(','), name = label.slice(0, cut).replace(/ city and suburbs$/i, '').trim();
    const inC = label.slice(cut + 1).replace(/\b(Counties|County|Co\.?)\b/g, '').split(/&|,| and /).map(s => s.trim()).filter(Boolean);
    list.push({ n: name, src: label, pop, yr: 2022, in: inC });
  });
  // ---- North: NISRA CT0100 ----
  const rows = sheetRows(await get('ct0100.xlsx', NISRA, true), 'xl/worksheets/sheet2.xml');
  const head = rows.findIndex(r => r[0] === 'Settlement 2015 name');
  if (head < 0) throw new Error('NISRA table CT0100 is not laid out as expected');
  const ni = new Map(); // a settlement split between two council areas has two rows: add them up
  for (const r of rows.slice(head + 1)) {
    if (!r[0] || !/^N11/.test(r[1] || '')) continue;
    const e = ni.get(r[1]) || { raw: r[0], pop: 0, in: new Set() };
    e.pop += +r[4]; (LGD[r[3]] || []).forEach(c => e.in.add(c)); ni.set(r[1], e);
  }
  for (const e of ni.values()) {
    if (e.pop < MIN) continue;
    const t = title(e.raw.trim());
    list.push({ n: FIX[t] ? t : t.replace(/ City$/, ''), src: e.raw, pop: e.pop, yr: 2021, in: [...e.in] });
  }
  // ---- Positions: OpenStreetMap ----
  const KIND = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 4 };
  const byName = new Map();
  for (const e of (await osm()).elements) {
    for (const nm of new Set([e.tags.name, e.tags['name:en'], e.tags.alt_name, e.tags.official_name].filter(Boolean).flatMap(s => s.split(';')))) {
      const k = key(nm); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(e);
    }
  }
  const out = [], lost = [];
  for (const s of list) {
    const fix = FIX[s.n] || {};
    if (fix.skip) continue;
    const allowed = s.in.map(countyNamed).filter(Boolean);
    let at = fix.at, c = at && countyAt(at[0], at[1]);
    if (!at) {
      // The whole name first, then each half of a joined name ("Graiguenamanagh-Tinnahinch").
      for (const nm of [fix.as || s.n, ...(fix.as ? [] : s.n.split(/[-\/]/))]) {
        const hits = (byName.get(key(nm)) || []).map(e => ({ e, c: countyAt(e.lon, e.lat) })).filter(h => h.c && allowed.includes(h.c))
          .sort((a, b) => KIND[a.e.tags.place] - KIND[b.e.tags.place]);
        if (hits.length) { at = [hits[0].e.lon, hits[0].e.lat]; c = hits[0].c; break; }
      }
    }
    if (!at || !c) { lost.push(s); continue; }
    out.push([fix.n || s.n, c.properties.n, +at[0].toFixed(4), +at[1].toFixed(4), s.pop, s.yr]);
  }
  out.sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0]));
  const file = {
    note: `Cities and towns on the island of Ireland with at least ${MIN} people, largest first: a town's place in the list is its rank. Each row is [name, county, longitude, latitude, population, census year]. Built by tools/make_towns.js; do not edit by hand.`,
    credit: 'Population: CSO Census 2022 (CC BY 4.0) and NISRA Census 2021 (Open Government Licence v3.0). Positions © OpenStreetMap contributors, ODbL.',
    towns: out,
  };
  fs.writeFileSync(path.join(root, 'towns.json'), JSON.stringify(file).replace('"towns":[', '"towns":[\n').replace(/\],\[/g, '],\n[').replace(/\]\]\}$/, ']\n]}\n'));
  console.log(`towns.json: ${out.length} settlements (${out.filter(t => t[5] === 2022).length} from the CSO, ${out.filter(t => t[5] === 2021).length} from NISRA).`);
  out.slice(0, 12).forEach((t, i) => console.log(`  ${i + 1}. ${t[0]}, Co. ${t[1]}: ${t[4].toLocaleString('en-IE')} (${t[5]})`));
  if (lost.length) {
    console.log(`\nNo point found for ${lost.length}; they are left out, which shifts the rank of every smaller town. Add each to FIX:`);
    lost.forEach(s => console.log(`  ${s.n} (${s.src}), ${s.pop}`));
    process.exitCode = 1;
  }
})().catch(e => { console.error(e.message); process.exit(1); });
