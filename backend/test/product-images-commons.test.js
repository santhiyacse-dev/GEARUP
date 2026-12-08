/* Product photo tool with Wikimedia Commons as the source, tested against a stand-in for the Commons API on this computer
   and temporary folders: the real images/products/ folder, the real Commons site and MongoDB are never used.
   Regression: Commons reports a 1280px "thumbnail" even when the ORIGINAL photo is smaller (it then just enlarges it).
   Those photos looked blurry in the shop. Only the original's real size counts, and nothing is ever enlarged. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'product-images.js');
const PHOTO = fs.readFileSync(path.join(__dirname, '..', '..', 'images', 'hero-1200.jpg'));         // a real 1200 × 800 photo
const TINY = fs.readFileSync(path.join(__dirname, '..', '..', 'icons', 'icon-192.png'));            // a real 192 × 192 picture
const HAS_BROWSER = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].some(p => fs.existsSync(p));
const jpegSize = b => { for (let i = 2; i < b.length;) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + l; } return null; };
let server, base, dir, site, stage, backup, downloads = [];

/* one Commons search result. w × h is the ORIGINAL; tw × th is what Commons says the 1280px "thumbnail" is */
const page = (pageid, index, name, w, h, tw, th, { licence = 'CC BY-SA 4.0', file = 'img' } = {}) => ({
  pageid, index, title: `File:${name}.jpg`,
  imageinfo: [{ width: w, height: h, mime: 'image/jpeg', url: `${base}/${file}/orig/${name}.jpg`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}.jpg`,
    thumburl: `${base}/${file}/thumb/1280px-${name}.jpg`, thumbwidth: tw, thumbheight: th,
    extmetadata: { LicenseShortName: { value: licence }, Artist: { value: 'Maker ' + pageid }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' } } }]
});
const RESULTS = {
  /* every one of these must be refused */
  small: () => [
    page(1, 1, 'tiny-150', 150, 150, 1280, 1280),            // the real case (#367): 150 × 150 original, "thumbnail" 1280 × 1280
    page(2, 2, 'small-564', 564, 564, 1280, 1280),            // #362
    page(3, 3, 'narrow-933', 933, 1102, 1280, 1512),          // #388: tall enough, not wide enough
    page(4, 4, 'wide-low', 1500, 700, 1280, 597),             // wide but too low: would have to be enlarged to 770 high
    page(5, 5, 'wide-copy-low', 3000, 1600, 1280, 683),       // big original, but its 1280px copy is only 683 high
    page(6, 6, 'big-but-nc', 4000, 3000, 1280, 960, { licence: 'CC BY-NC 2.0' })   // big, but not allowed in a shop
  ],
  /* genuine high-resolution originals */
  good: () => [
    page(10, 1, 'tiny-again', 200, 200, 1280, 1280),          // refused, so the good ones below are used
    page(11, 2, 'big-4000', 4000, 3000, 1280, 960),           // bigger than 1280: the real 1280 × 960 copy is downloaded
    page(12, 3, 'mid-1200', 1200, 900, 1280, 960)             // 1100–1280 wide: the ORIGINAL is downloaded, never an enlarged copy
  ],
  /* Commons says big, but the file that arrives is tiny: the last check must still refuse to enlarge it */
  liar: () => [page(20, 1, 'says-big', 4000, 3000, 1280, 960, { file: 'tiny' })]
};

before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/w/api.php') {
      const q = (u.searchParams.get('gsrsearch') || '').replace(/ filetype:bitmap$/, '');
      const pages = (RESULTS[q] || (() => []))();
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ query: { pages: Object.fromEntries(pages.map(p => [p.pageid, p])) } }));
    }
    if (u.pathname.startsWith('/img/')) { downloads.push(u.pathname); res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(PHOTO); }
    if (u.pathname.startsWith('/tiny/')) { downloads.push(u.pathname); res.writeHead(200, { 'content-type': 'image/png' }); return res.end(TINY); }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-commons-'));
  site = path.join(dir, 'site'); stage = path.join(dir, 'stage'); backup = path.join(dir, 'backup');
  fs.mkdirSync(site); fs.mkdirSync(stage);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const run = (args, picks) => new Promise(r => {
  fs.writeFileSync(path.join(stage, 'picks.json'), JSON.stringify(picks));
  const env = { ...process.env, COMMONS_API_BASE: base + '/w/api.php', IMAGES_SITE: site, IMAGES_STAGE: stage, IMAGES_BACKUP: backup,
    IMAGES_SOURCE: 'commons', PIXABAY_API_KEY: '', PEXELS_API_KEY: '', IMAGES_NO_MONGO: '1' };
  execFile(process.execPath, [SCRIPT, ...args], { env, timeout: 120000 }, (err, stdout, stderr) => r({ code: err ? err.code : 0, out: stdout + stderr }));
});
const cache = () => JSON.parse(fs.readFileSync(path.join(stage, 'search-cache.json'), 'utf8'));
const staged = id => fs.existsSync(path.join(stage, `p${id}-1100.jpg`)) || fs.existsSync(path.join(stage, `p${id}-600.jpg`));

test('a small original is refused even when Commons reports a large thumbnail; so are wide-but-low, too-low copies and NC licences', async () => {
  downloads = [];
  const r = await run(['fetch', '--ids', '302'], { 302: { q: 'small' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no unused photo for "small"/);
  assert.deepEqual(cache()['commons2:small'], [], 'none of the six is a candidate');
  assert.deepEqual(downloads, [], 'nothing was even downloaded');
  assert.ok(!staged(302), 'the product keeps its existing picture');
  assert.deepEqual(fs.readdirSync(site), [], 'website folder untouched');
});

test('genuine high-resolution originals are kept, and a 1100–1280px original is downloaded as itself, not as an enlarged copy', async () => {
  const r = await run(['fetch', '--ids', '302'], { 302: { q: 'good' } });   // the search alone; no browser needed for this part
  const list = cache()['commons2:good'];
  assert.deepEqual(list.map(c => c.id), ['commons-11', 'commons-12'], 'the 200 × 200 original is left out');
  assert.match(list[0].src, /\/img\/thumb\/1280px-big-4000\.jpg$/, 'big original: its real 1280px copy');
  assert.match(list[1].src, /\/img\/orig\/mid-1200\.jpg$/, '1200px original: the original file itself');
  assert.deepEqual([list[0].width, list[0].height, list[1].width, list[1].height], [4000, 3000, 1200, 900], 'original sizes are kept');
  if (HAS_BROWSER) {
    assert.equal(r.code, 0, r.out);
    const m = JSON.parse(fs.readFileSync(path.join(stage, 'manifest.json'), 'utf8'));
    assert.equal(m[302].photoId, 'commons-11');
    assert.deepEqual(jpegSize(fs.readFileSync(path.join(stage, 'p302-1100.jpg'))), [1100, 770]);
    assert.deepEqual(jpegSize(fs.readFileSync(path.join(stage, 'p302-600.jpg'))), [600, 420]);
  }
});

test('last check: a downloaded picture smaller than 1100 × 770 is never enlarged, whatever the website said', { skip: !HAS_BROWSER && 'no Chrome/Edge' }, async () => {
  downloads = [];
  const r = await run(['fetch', '--ids', '322'], { 322: { q: 'liar' } });
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(downloads, ['/tiny/thumb/1280px-says-big.jpg']);
  assert.match(r.out, /only 192 × 192 pixels, too small for 1100 × 770 without enlarging it/);
  assert.ok(!staged(322), 'no blurry photo is saved; the product keeps its existing picture');
});
