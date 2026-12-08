/* Product photo tool (scripts/product-images.js), tested against a stand-in for the Pexels API on this computer and
   temporary folders: the real images/products/ folder, the real key and MongoDB are never used.  Run with  npm test */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'product-images.js');
const JPEG = fs.readFileSync(path.join(__dirname, '..', '..', 'images', 'products', 'p3-600.jpg'));
const KEY = 'test-key-' + Math.random().toString(36).slice(2);
let server, base, dir, site, stage, backup, searches = [], downloads = [];

/* stand-in for api.pexels.com: 5 photos for every search, each one a real JPEG */
before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/v1/search') {
      searches.push({ q: u.searchParams.get('query'), auth: req.headers.authorization, orientation: u.searchParams.get('orientation') });
      if (req.headers.authorization !== KEY) { res.writeHead(401); return res.end('{}'); }
      const q = u.searchParams.get('query'), h = [...q].reduce((a, c) => a + c.charCodeAt(0), 0);
      const photos = [0, 1, 2, 3, 4].map(i => ({ id: h * 10 + i, width: 4000, height: 2667, url: `https://www.pexels.com/photo/${h * 10 + i}/`, photographer: 'Photographer ' + i,
        photographer_url: 'https://www.pexels.com/@p' + i, alt: q + ' ' + i, src: { original: `${base}/photos/${h * 10 + i}.jpeg`, medium: `${base}/photos/${h * 10 + i}.jpeg?m` } }));
      photos.push({ id: 1, width: 800, height: 600, src: { original: base + '/photos/1.jpeg' } });   // too small: must be left out
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ photos }));
    }
    if (u.pathname.startsWith('/photos/')) { downloads.push(u.search); res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(JPEG); }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-images-'));
  site = path.join(dir, 'site'); stage = path.join(dir, 'stage'); backup = path.join(dir, 'backup');
  fs.mkdirSync(site);
  for (const w of [600, 1100]) fs.writeFileSync(path.join(site, `p4-${w}.jpg`), 'old photo ' + w);   // product 4 already has a photo
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const run = (args, key = KEY) => new Promise(r => {
  const env = { ...process.env, PEXELS_API_BASE: base + '/v1', IMAGES_SITE: site, IMAGES_STAGE: stage, IMAGES_BACKUP: backup, PEXELS_API_KEY: key, PIXABAY_API_KEY: '', IMAGES_SOURCE: 'pexels', IMAGES_NO_MONGO: '1' };
  execFile(process.execPath, [SCRIPT, ...args], { env }, (err, stdout, stderr) => r({ code: err ? err.code : 0, out: stdout + stderr }));
});
const manifest = () => JSON.parse(fs.readFileSync(path.join(stage, 'manifest.json'), 'utf8'));

test('without a key it explains where to get one, and calls nothing', async () => {
  const r = await run(['fetch', '--ids', '302'], '');
  assert.equal(r.code, 1); assert.match(r.out, /PEXELS_API_KEY is empty/); assert.match(r.out, /pexels\.com\/api/);
  assert.equal(searches.length, 0);
});

test('a refused key stops at once with a clear message', async () => {
  const r = await run(['fetch', '--ids', '302,322'], 'wrong-key');
  assert.equal(r.code, 1); assert.match(r.out, /refused the API key/);
  assert.equal(searches.length, 1, 'stopped after the first refusal');
  searches = [];
});

test('fetch: photos staged at both sizes, no duplicates, the website folder untouched', async () => {
  /* 302 and 322 are both grey running shoes (same search): they must get different photos */
  const r = await run(['fetch', '--ids', '302,322,4']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /3 of 3 products/);
  assert.deepEqual(searches.map(s => s.q).sort(), ['grey running shoes', 'soccer shin guards'], 'one search per different query');
  assert.ok(searches.every(s => s.auth === KEY && s.orientation === 'landscape'));
  const m = manifest();
  assert.notEqual(m[302].photoId, m[322].photoId, 'two products never share a photo');
  assert.ok(m[302].photographer && m[302].url.startsWith('https://www.pexels.com/'));
  for (const id of [302, 322, 4]) for (const w of [600, 1100]) assert.ok(fs.existsSync(path.join(stage, `p${id}-${w}.jpg`)));
  assert.ok(downloads.includes('?auto=compress&cs=tinysrgb&fit=crop&w=1100&h=770') && downloads.includes('?auto=compress&cs=tinysrgb&fit=crop&w=600&h=420'), 'exact 10:7 sizes asked for');
  assert.equal(fs.readFileSync(path.join(site, 'p4-600.jpg'), 'utf8'), 'old photo 600', 'website photo not changed by fetch');
  assert.deepEqual(fs.readdirSync(site).sort(), ['p4-1100.jpg', 'p4-600.jpg']);
  assert.match(fs.readFileSync(path.join(stage, 'review.html'), 'utf8'), /#302 Asian Wonder-13 running shoes/);
  /* the key is never written to a file or printed */
  for (const f of fs.readdirSync(stage)) assert.ok(!fs.readFileSync(path.join(stage, f)).includes(KEY), f + ' contains the key');
  assert.ok(!r.out.includes(KEY));
});

test('running fetch again reuses the saved search; picks.json chooses another photo or another search', async () => {
  searches = []; downloads = [];
  const before322 = manifest()[322].photoId;
  fs.writeFileSync(path.join(stage, 'picks.json'), JSON.stringify({ 302: 3, 4: { q: 'shin pads', i: 1 } }));
  const r = await run(['fetch', '--ids', '302,322,4']);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(searches.map(s => s.q), ['shin pads'], 'only the new search goes to Pexels');
  const m = manifest();
  assert.equal(m[302].index, 3); assert.equal(m[4].query, 'shin pads'); assert.equal(m[4].index, 1);
  assert.equal(downloads.length, 4, 'only the two changed products are downloaded again');
  assert.equal(m[322].photoId, before322, 'a product nobody changed keeps its photo');
});

test('apply: photos go live, replaced ones are backed up, credits written', async () => {
  const before = manifest();
  const r = await run(['apply']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /3 products now use their new photo/);
  for (const id of [302, 322, 4]) for (const w of [600, 1100]) assert.deepEqual(fs.readFileSync(path.join(site, `p${id}-${w}.jpg`)), JPEG);
  const [stamp] = fs.readdirSync(backup);
  assert.deepEqual(fs.readdirSync(path.join(backup, stamp)).sort(), ['p4-1100.jpg', 'p4-600.jpg'], 'only the replaced photo is backed up');
  assert.equal(fs.readFileSync(path.join(backup, stamp, 'p4-600.jpg'), 'utf8'), 'old photo 600');
  const credits = JSON.parse(fs.readFileSync(path.join(site, 'credits.json'), 'utf8'));
  assert.equal(credits[302].pexels, before[302].url); assert.equal(credits[4].photographer, before[4].photographer);
  assert.ok(!fs.readdirSync(site).some(f => f.endsWith('.part')), 'no half-copied files');
});

test('bad input is refused clearly', async () => {
  assert.match((await run(['fetch', '--ids', 'abc'])).out, /--ids needs product numbers/);
  fs.writeFileSync(path.join(stage, 'picks.json'), '{ broken');
  const r = await run(['fetch', '--ids', '302']);
  assert.equal(r.code, 1); assert.match(r.out, /picks\.json is not valid JSON/);
});
