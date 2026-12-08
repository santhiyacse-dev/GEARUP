/* Product photo tool with Pixabay as the source, tested against a stand-in for the Pixabay API on this computer and
   temporary folders: the real images/products/ folder, a real key and MongoDB are never used.
   Pixabay photos are cut to size in a hidden Chrome/Edge; without one these tests are skipped. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'product-images.js');
const PHOTO = fs.readFileSync(path.join(__dirname, '..', '..', 'images', 'hero-1200.jpg'));   // 1200 × 800 (3:2, not 10:7)
const KEY = 'pixabay-test-key-' + Math.random().toString(36).slice(2);
const HAS_BROWSER = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].some(p => fs.existsSync(p));
let server, base, dir, site, stage, backup, searches = [];

/* width × height of a JPEG, read from its header */
const jpegSize = b => { for (let i = 2; i < b.length;) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + l; } return null; };

before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api/') {
      searches.push({ q: u.searchParams.get('q'), key: u.searchParams.get('key'), type: u.searchParams.get('image_type'), safe: u.searchParams.get('safesearch') });
      if (u.searchParams.get('key') !== KEY) { res.writeHead(400); return res.end('[ERROR 400] Invalid or missing API key (https://pixabay.com/api/docs/).'); }
      const q = u.searchParams.get('q'), h = [...q].reduce((a, c) => a + c.charCodeAt(0), 0);
      const hits = [0, 1, 2].map(i => ({ id: h * 10 + i, pageURL: `https://pixabay.com/photos/x-${h * 10 + i}/`, tags: q + ', sport', user: 'maker' + i, user_id: 100 + i,
        imageWidth: 4000, imageHeight: 2667, webformatURL: `${base}/img/${h * 10 + i}_640.jpg`, largeImageURL: `${base}/img/${h * 10 + i}_1280.jpg` }));
      hits.unshift({ id: 1, pageURL: 'https://pixabay.com/photos/small-1/', user: 's', user_id: 1, imageWidth: 1000, imageHeight: 700,
        webformatURL: base + '/img/1_640.jpg', largeImageURL: base + '/img/1_1280.jpg' });   // too small: must be left out
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ total: hits.length, hits }));
    }
    if (u.pathname.startsWith('/img/')) { res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(PHOTO); }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-pixabay-'));
  site = path.join(dir, 'site'); stage = path.join(dir, 'stage'); backup = path.join(dir, 'backup');
  fs.mkdirSync(site);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const run = (args, key = KEY, extra = {}) => new Promise(r => {
  const env = { ...process.env, PIXABAY_API_BASE: base + '/api/', IMAGES_SITE: site, IMAGES_STAGE: stage, IMAGES_BACKUP: backup,
    PIXABAY_API_KEY: key, PEXELS_API_KEY: '', IMAGES_SOURCE: '', IMAGES_NO_MONGO: '1', ...extra };
  execFile(process.execPath, [SCRIPT, ...args], { env, timeout: 120000 }, (err, stdout, stderr) => r({ code: err ? err.code : 0, out: stdout + stderr }));
});

test('no key at all: explains how to get a free Pixabay key, and calls nothing', async () => {
  const r = await run(['fetch', '--ids', '302'], '', { IMAGES_SOURCE: 'pixabay' });
  assert.equal(r.code, 1); assert.match(r.out, /PIXABAY_API_KEY/); assert.match(r.out, /pixabay\.com\/api\/docs/);
  assert.equal(searches.length, 0);
});

test('a refused Pixabay key stops at once, and the key is never printed', async () => {
  const r = await run(['fetch', '--ids', '302,322'], 'wrong-key-123');
  assert.equal(r.code, 1); assert.match(r.out, /Pixabay refused the API key/);
  assert.equal(searches.length, 1, 'stopped after the first refusal');
  assert.ok(!r.out.includes('wrong-key-123'));
  searches = [];
});

test('fetch from Pixabay: exact 10:7 sizes cut from the centre, no shared photos, website untouched', { skip: !HAS_BROWSER && 'no Chrome/Edge' }, async () => {
  const r = await run(['fetch', '--ids', '302,322']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /2 of 2 products/); assert.match(r.out, /on Pixabay/);
  assert.ok(searches.every(s => s.key === KEY && s.type === 'photo' && s.safe === 'true'));
  assert.equal(searches.length, 1, '302 and 322 share a search; it is asked once');
  const m = JSON.parse(fs.readFileSync(path.join(stage, 'manifest.json'), 'utf8'));
  assert.notEqual(m[302].photoId, m[322].photoId, 'two products never share a photo');
  assert.notEqual(m[302].photoId, 'pixabay-1', 'too-small photos are left out');
  assert.equal(m[302].source, 'pixabay');
  assert.match(m[302].url, /^https:\/\/pixabay\.com\/photos\//);
  for (const id of [302, 322]) {
    assert.deepEqual(jpegSize(fs.readFileSync(path.join(stage, `p${id}-1100.jpg`))), [1100, 770]);
    assert.deepEqual(jpegSize(fs.readFileSync(path.join(stage, `p${id}-600.jpg`))), [600, 420]);
  }
  assert.deepEqual(fs.readdirSync(site), [], 'fetch never touches the website folder');
  assert.match(fs.readFileSync(path.join(stage, 'review.html'), 'utf8'), /on Pixabay/);
  for (const f of fs.readdirSync(stage)) assert.ok(!fs.readFileSync(path.join(stage, f)).includes(KEY), f + ' contains the key');
  assert.ok(!r.out.includes(KEY));
});

test('apply: photos go to the website folder with Pixabay credits', { skip: !HAS_BROWSER && 'no Chrome/Edge' }, async () => {
  const r = await run(['apply', '--ids', '302']);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(jpegSize(fs.readFileSync(path.join(site, 'p302-1100.jpg'))), [1100, 770]);
  const credits = JSON.parse(fs.readFileSync(path.join(site, 'credits.json'), 'utf8'));
  assert.equal(credits[302].source, 'Pixabay');
  assert.match(credits[302].pixabay, /^https:\/\/pixabay\.com\/photos\//);
  assert.ok(!fs.existsSync(path.join(site, 'p322-600.jpg')), 'only the products asked for');
});
