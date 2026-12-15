// Adds a photo to a place: saves a 640-pixel copy of about 50 KB into photos/, and
// writes the credit into the place's "p". Needs npm install (it uses sharp to resize).
//
//   npm run photo -- <date | pool> <place number> <page url> [--alt "what it shows"]
//
// The page is a Wikimedia Commons file page (commons.wikimedia.org/wiki/File:...) or a
// Geograph photo page (geograph.ie/photo/<id> or geograph.org.uk/photo/<id>). The author
// and the licence are read from the page itself, never typed, and the photo is refused
// unless the licence is CC BY, CC BY-SA, CC0 or public domain. Only the small copy is
// kept, never the original.
//
// "p" is {f: file in photos/, by: author, lic: licence, u: the page, alt: description}.
// The game shows the photo, with "Photo: <by>, <lic>" linked to the page, only once the
// place is approved ("ok").
const fs = require('fs');
const path = require('path');
const { root, open, slug } = require('./places');
const UA = { 'User-Agent': 'townland-tools/1.0 (place-name game; fetches one credited photo per place)' };
const [which, num, page] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const altAt = process.argv.indexOf('--alt');
const alt = altAt > 0 ? process.argv[altAt + 1] : '';
const fail = m => { console.error(m); process.exit(1); };
if (!which || !num || !page) fail('Usage: npm run photo -- <date | pool> <place number> <page url> [--alt "what it shows"]');
const FREE = /^(cc[ -]by(-sa)?[ -][\d.]+|cc0( [\d.]+)?|public domain|pd\b.*)$/i;
const text = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const get = (u, o = {}) => fetch(u, { headers: UA, signal: AbortSignal.timeout(40000), ...o });

async function commons(u) {
  const title = decodeURIComponent(u.split('/wiki/')[1] || '').replace(/_/g, ' ');
  if (!/^File:/.test(title)) fail('That is not a Commons file page (commons.wikimedia.org/wiki/File:...).');
  const r = await get('https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1280&titles=' + encodeURIComponent(title));
  const info = Object.values((await r.json()).query.pages)[0].imageinfo;
  if (!info) fail(`Commons has no file "${title}".`);
  const m = info[0].extmetadata || {};
  return { img: info[0].thumburl || info[0].url, by: text(m.Artist && m.Artist.value), lic: text(m.LicenseShortName && m.LicenseShortName.value), u: 'commons.wikimedia.org/wiki/' + title.replace(/ /g, '_'), wide: info[0].width >= info[0].height };
}
async function geograph(u) {
  const id = (u.match(/\/photo\/(\d+)/) || [])[1];
  if (!id) fail('That is not a Geograph photo page (geograph.ie/photo/<id>).');
  const html = await (await get(`https://www.geograph.ie/photo/${id}`)).text();
  const img = (html.match(/<meta property="og:image" content="([^"]+)"/) || html.match(/<img[^>]+src="(https:\/\/s\d\.geograph\.org\.uk\/[^"]+\.jpg)"/) || [])[1];
  const by = text((html.match(/rel="author"[^>]*>([^<]+)</) || html.match(/&copy;\s*Copyright\s*<a[^>]*>([^<]+)</i) || html.match(/©\s*([^<|:]+?)\s*(?:cc-by|::|<)/) || [])[1]);
  const lic = /creativecommons\.org\/licenses\/by-sa\/2\.0/.test(html) ? 'CC BY-SA 2.0' : '';
  if (!img) fail('Could not find the image on that Geograph page.');
  return { img, by, lic, u: `geograph.ie/photo/${id}`, wide: true };
}

(async () => {
  const { places, save } = open(which);
  const t = places[+num - 1];
  if (!t) fail(`${which} has no place number ${num}.`);
  const ph = /commons\.wikimedia\.org/.test(page) ? await commons(page) : /geograph\./.test(page) ? await geograph(page) : fail('Use a Wikimedia Commons or Geograph page.');
  if (!ph.by) fail(`Could not read the author from ${page}; not saved.`);
  if (!FREE.test(ph.lic)) fail(`The licence on that page is "${ph.lic || 'not stated'}". Only CC BY, CC BY-SA, CC0 or public domain photos can be used.`);
  const r = await get(ph.img);
  if (!r.ok) fail(`The image download answered ${r.status}.`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] !== 0xff || buf[1] !== 0xd8) fail('The image is not a JPEG; choose a photo, not a drawing or a map.');
  // 640 pixels wide at most, metadata dropped. The card shows it at up to 440 CSS pixels.
  const small = await require('sharp')(buf).rotate().resize({ width: 640, withoutEnlargement: true }).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
  fs.mkdirSync(path.join(root, 'photos'), { recursive: true });
  const f = slug(t.n) + '.jpg';
  fs.writeFileSync(path.join(root, 'photos', f), small);
  t.p = { f, by: ph.by.replace(/^(photo|photograph) by /i, '').replace(/^User:/, '').replace(/ from [A-Z].*$/, ''), lic: ph.lic.replace(/^pd\b.*/i, 'Public domain'), u: ph.u, alt: alt || (t.p && t.p.alt) || t.n };
  save(t);
  console.log(`${t.n}: photos/${f} (${Math.round(small.length / 1024)} KB), ${t.p.by}, ${t.p.lic}${ph.wide ? '' : '. Note: the photo is taller than it is wide; the card crops it to 3:2.'}`);
})().catch(e => fail(e.message));
