/* Security tests (Step 1): owner accounts, password rules, sign-in answers.
   Run with  npm test  (uses throwaway databases). */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const A = require('../src/admins');

let server, base, db;
const call = async (method, p, body, tk) => {
  const res = await fetch(base + p, {
    method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const OWNER = { login: 'shop.owner@gearup.test', password: 'Kx9-river-lamp-42' };

before(async () => {
  db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('nobody becomes the owner by signing up, whatever name they choose', async () => {
  for (const login of ['admin', 'owner', 'administrator', 'superadmin']) {
    const r = await call('POST', '/api/auth/register', { login, password: 'Trial-pass-7' + login.length });
    assert.equal(r.status, 201, login); assert.equal(r.data.user.admin, false, login);
    assert.equal((await call('GET', '/api/admin/stats', undefined, r.data.token)).status, 403, login);
  }
  /* sending "admin: true" or "is_admin" in the form changes nothing */
  const r = await call('POST', '/api/auth/register', { login: 'sneaky', password: 'Trial-pass-77', admin: true, is_admin: 1 });
  assert.equal(r.data.user.admin, false);
  assert.equal(A.listAdmins(db).length, 0);
});

test('customer password rules', async () => {
  const reg = password => call('POST', '/api/auth/register', { login: 'karthik' + Math.random().toString(36).slice(2, 6), password });
  for (const [pw, why] of [['abc1234', 'too short'], ['abcdefghij', 'no number'], ['1234567890', 'no letter'], ['password123', 'too easy'], ['x'.repeat(201) + '1', 'too long']]) {
    const r = await reg(pw);
    assert.equal(r.status, 400, why); assert.match(r.data.error, /password/i, why);
  }
  assert.equal((await call('POST', '/api/auth/register', { login: 'deepika', password: 'deepika2026' })).status, 400, 'password contains the name');
  assert.equal((await reg('Blue-kite-88')).status, 201);
  assert.equal((await call('POST', '/api/auth/register', { login: 'bad@email', password: 'Blue-kite-88' })).status, 400, 'bad email');
});

test('passwords are stored only as strong bcrypt hashes', async () => {
  await call('POST', '/api/auth/register', { login: 'hashcheck', password: 'Green-door-55' });
  const h = db.prepare("SELECT password_hash FROM users WHERE login = 'hashcheck'").get().password_hash;
  assert.match(h, /^\$2[aby]\$12\$/); assert.ok(!h.includes('Green-door-55'));
});

test('wrong name and wrong password get the same answer, and no account is created', async () => {
  const before = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const a = await call('POST', '/api/auth/login', { login: 'hashcheck', password: 'Wrong-pass-1' });
  const b = await call('POST', '/api/auth/login', { login: 'no-such-person', password: 'Wrong-pass-1' });
  assert.equal(a.status, 401); assert.equal(b.status, 401); assert.deepEqual(a.data, b.data);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, before);
  assert.equal((await call('POST', '/api/auth/login', {})).status, 400);
});

test('owner accounts: strong password, made only by the server, rights can be removed at once', async () => {
  assert.throws(() => A.createAdmin(db, { login: 'boss@gearup.test', password: 'short1' }), /12 characters/);
  assert.throws(() => A.createAdmin(db, { login: 'hashcheck', password: OWNER.password }), /already exists/);
  A.createAdmin(db, OWNER);
  const login = await call('POST', '/api/auth/login', OWNER);
  assert.equal(login.status, 200); assert.equal(login.data.user.admin, true);
  const tk = login.data.token;
  assert.equal((await call('GET', '/api/admin/stats', undefined, tk)).status, 200);
  assert.throws(() => A.removeAdmin(db, OWNER.login), /only owner/);
  /* make a second owner, then take the first one's rights away: their token stops working for admin pages straight away */
  A.createAdmin(db, { login: 'hashcheck', password: 'Second-owner-pw-9x', promote: true });
  A.removeAdmin(db, OWNER.login);
  assert.equal((await call('GET', '/api/admin/stats', undefined, tk)).status, 403);
  assert.equal((await call('GET', '/api/admin/orders')).status, 401, 'no token');
});

test('too many wrong passwords for one account are blocked for a while', async () => {
  await call('POST', '/api/auth/register', { login: 'target', password: 'Real-pass-2026' });
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/auth/login', { login: 'target', password: 'guess-' + i + 'x' })).status, 401);
  const blocked = await call('POST', '/api/auth/login', { login: 'target', password: 'Real-pass-2026' });
  assert.equal(blocked.status, 429); assert.match(blocked.data.error, /15 minutes/);
  /* other customers can still sign in */
  assert.equal((await call('POST', '/api/auth/login', { login: 'hashcheck', password: 'Second-owner-pw-9x' })).status, 200);
});

test('npm run create-admin works from the terminal and never prints the password', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-admin-'));
  const env = { ...process.env, DB_FILE: path.join(dir, 'test.db') };
  const script = path.join(__dirname, '..', 'scripts', 'create-admin.js');
  const run = (input, args = []) => {
    try { return { code: 0, out: execFileSync(process.execPath, [script, ...args], { input, env, encoding: 'utf8', stdio: 'pipe' }) }; }
    catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; }
  };
  const pw = 'Tea-garden-1984-ok';
  const ok = run(`boss@gearup.test\nShop Owner\n${pw}\n${pw}\n`);
  assert.equal(ok.code, 0, ok.out); assert.match(ok.out, /created/); assert.ok(!ok.out.includes(pw), 'password not shown');
  const mismatch = run(`boss2@gearup.test\n\n${pw}\nsomething-else-1\n`);
  assert.equal(mismatch.code, 1); assert.match(mismatch.out, /different/);
  const weak = run('boss3@gearup.test\n\nweakpass1\n');
  assert.equal(weak.code, 1); assert.match(weak.out, /12 characters/);
  assert.match(run('', ['--list']).out, /boss@gearup\.test/);
  const check = openDb(env.DB_FILE);
  assert.equal(check.prepare('SELECT COUNT(*) n FROM users WHERE is_admin = 1').get().n, 1);
  check.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
