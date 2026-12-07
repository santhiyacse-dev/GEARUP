/* MongoDB connection-string safety tests. Uses made-up connection strings only; no network.
   Run with  npm test */
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { uriProblems, safe, scrub } = require('../src/mongo');

const FAKE_PW = 'FakePass12345';
const GOOD = `mongodb+srv://gearupuser:${FAKE_PW}@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

test('a correct Atlas connection string has no problems', () => {
  assert.deepEqual(uriProblems(GOOD), []);
  assert.deepEqual(uriProblems(GOOD.replace(FAKE_PW, 'Pa%40ss123')), [], 'an encoded @ (%40) is fine');
});

test('common copy-and-paste mistakes are explained', () => {
  const has = (uri, re) => assert.ok(uriProblems(uri).some(p => re.test(p)), `${re} for ${uri.replace(FAKE_PW, '***')}`);
  has('', /empty/);
  has(GOOD.replace(FAKE_PW, '<db_password>'), /placeholder/);
  has(`"${GOOD}"`, /quotes/);
  has(GOOD.replace('cluster0', 'cluster 0'), /spaces/);
  has('https://cloud.mongodb.com/v2/123', /mongodb\+srv/);
  has('mongodb+srv://cluster0.abcde.mongodb.net/', /no username/);
  has(GOOD.replace(FAKE_PW, 'pa@ss123'), /special character/);
  has(GOOD.replace(FAKE_PW, 'pa/ss:12'), /special character/);
});

test('the password is never shown in messages', () => {
  assert.ok(!safe(GOOD).includes(FAKE_PW)); assert.ok(!safe(GOOD).includes('gearupuser'));
  assert.match(safe(GOOD), /^mongodb\+srv:\/\/\*\*\*\*:\*\*\*\*@cluster0/);
  const err = `connect failed for ${GOOD} and mongodb://other:Secret999@host:27017`;
  const s = scrub(err, GOOD);
  assert.ok(!s.includes(FAKE_PW) && !s.includes('Secret999'), s);
});

test('npm run db:check explains a bad string without printing the password', () => {
  const script = path.join(__dirname, '..', 'scripts', 'check-db.js');
  const run = uri => {
    try { execFileSync(process.execPath, [script], { env: { ...process.env, MONGODB_URI: uri }, encoding: 'utf8', stdio: 'pipe' }); return { code: 0, out: '' }; }
    catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; }
  };
  const a = run(`"${GOOD}"`);
  assert.equal(a.code, 1); assert.match(a.out, /quotes/); assert.ok(!a.out.includes(FAKE_PW), 'password not printed');
  const b = run(GOOD.replace(FAKE_PW, '<db_password>'));
  assert.equal(b.code, 1); assert.match(b.out, /placeholder/);
  const c = run('');
  assert.equal(c.code, 1); assert.match(c.out, /empty/);
});

test('the health check never shows the connection string', async () => {
  process.env.MONGODB_URI = GOOD;
  const { openDb } = require('../src/db');
  const { createApp } = require('../src/app');
  const app = createApp(openDb(':memory:'));
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const text = await (await fetch(`http://127.0.0.1:${server.address().port}/api/health`)).text();
  server.close(); delete process.env.MONGODB_URI;
  assert.ok(!text.includes(FAKE_PW) && !text.includes('gearupuser') && !text.includes('mongodb+srv'), text);
  assert.match(text, /"configured":true/);
});
