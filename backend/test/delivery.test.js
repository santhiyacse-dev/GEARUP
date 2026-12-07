/* Step 4 delivery tests: statuses, courier and tracking number, history with date and time,
   no automatic status by age, customers see only their own orders, MongoDB is written first.
   Run with  npm test  (throwaway in-memory database; MongoDB is replaced by a fake writer here.
   The real MongoDB is tested by "npm run delivery:check"). */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
delete process.env.MONGODB_URI;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');
const sync = require('../src/order-sync');

let server, base, db, asha, ravi, admin;
const call = async (method, p, body, tk) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};
const key = () => 'test-' + require('node:crypto').randomUUID();   // one checkout key per order (Step 5)
const addr = { name: 'Asha', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
const place = (tk, items = [{ id: 3, qty: 1 }]) => call('POST', '/api/orders', { checkoutKey: key(), items, address: addr, payment: { method: 'cod' } }, tk);
const setStatus = (id, body) => call('PUT', `/api/admin/orders/${id}/status`, body, admin);

/* a fake MongoDB: remembers what was written, or fails when asked to */
const mongo = { orders: new Map(), fail: false };
before(async () => {
  sync.setTestWriter(async (orders) => { if (mongo.fail) throw new Error('fake MongoDB is down'); for (const o of orders) mongo.orders.set(o._id, JSON.parse(JSON.stringify(o))); });
  db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  asha = (await call('POST', '/api/auth/register', { login: 'asha', password: 'pass1234' })).data.token;
  ravi = (await call('POST', '/api/auth/register', { login: 'ravi', password: 'pass1234' })).data.token;
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' })).data.token;
});
after(() => { server.close(); sync.setTestWriter(null); });

test('the complete delivery flow, seen by the customer, with history', async () => {
  const o = (await place(asha)).data.order;
  assert.equal(o.status, 'Pending');
  assert.equal(mongo.orders.get(o.id).status, 'Pending', 'the new order was copied to MongoDB');
  const steps = [
    { status: 'Confirmed' },
    { status: 'Processing', note: 'Packing your order' },
    { status: 'Shipped', courier: 'Delhivery', trackingNumber: 'DL-55501' },
    { status: 'Out for Delivery' },
    { status: 'Delivered' }
  ];
  for (const s of steps) {
    const r = await setStatus(o.id, s);
    assert.equal(r.status, 200, `${s.status}: ${JSON.stringify(r.data)}`);
    assert.deepEqual(r.data.savedIn, ['MongoDB', 'SQLite']);
    const mine = (await call('GET', `/api/orders/${o.id}`, undefined, asha)).data.order;
    assert.equal(mine.status, s.status, 'the customer sees the new status');
    assert.equal(mongo.orders.get(o.id).status, s.status, 'MongoDB has the new status');
  }
  const mine = (await call('GET', `/api/orders/${o.id}`, undefined, asha)).data.order;
  assert.equal(mine.delivery.courier, 'Delhivery'); assert.equal(mine.delivery.trackingNumber, 'DL-55501');
  const h = mine.delivery.history;
  assert.deepEqual(h.map(e => e.status), ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered']);
  assert.ok(h.every(e => !Number.isNaN(Date.parse(e.at)) && /T\d\d:\d\d/.test(e.at)), 'every step has a date and time');
  assert.ok(h.every((e, i) => i === 0 || e.at >= h[i - 1].at), 'in time order');
  assert.equal(h[2].note, 'Packing your order'); assert.equal(h[0].by, 'customer'); assert.equal(h[1].by, 'store');
  /* MongoDB holds the same history */
  assert.deepEqual(mongo.orders.get(o.id).history.map(e => e.status), h.map(e => e.status));
  /* a delivered order is final */
  assert.equal((await setStatus(o.id, { status: 'Cancelled' })).status, 409);
  assert.equal((await call('POST', `/api/orders/${o.id}/cancel`, {}, asha)).status, 409);
});

test('statuses only move forward, and shipping needs a courier and tracking number', async () => {
  const id = (await place(asha)).data.order.id;
  assert.equal((await setStatus(id, { status: 'Shipped' })).status, 400);
  assert.equal((await setStatus(id, { status: 'Shipped', courier: 'Blue Dart', trackingNumber: 'no spaces!' })).status, 400);
  assert.equal((await setStatus(id, { status: 'Shipped', courier: 'Blue Dart', trackingNumber: 'BD99887766' })).status, 200);
  const back = await setStatus(id, { status: 'Confirmed' });
  assert.equal(back.status, 409); assert.match(back.data.error, /cannot go back/);
  assert.equal((await setStatus(id, { status: 'Shipped' })).status, 400, 'same status and nothing changed');
  /* fixing a wrong tracking number keeps the status and adds a history line */
  const fix = await setStatus(id, { status: 'Shipped', trackingNumber: 'BD99887700' });
  assert.equal(fix.status, 200); assert.equal(fix.data.order.delivery.trackingNumber, 'BD99887700');
  assert.equal(fix.data.order.delivery.history.at(-1).note, 'Tracking details updated');
  /* once shipped, the customer can no longer cancel (the owner still can) */
  assert.equal((await call('POST', `/api/orders/${id}/cancel`, {}, asha)).status, 409);
  const cx = await setStatus(id, { status: 'Cancelled', note: 'Courier lost the parcel' });
  assert.equal(cx.status, 200); assert.equal(cx.data.order.cancelled.byStore, true);
  assert.equal(cx.data.order.delivery.history.at(-1).status, 'Cancelled');
  assert.equal((await setStatus(id, { status: 'Delivered' })).status, 409, 'a cancelled order is final');
});

test('customers can cancel while Pending, Confirmed or Processing; it goes into the history', async () => {
  const id = (await place(asha)).data.order.id;
  await setStatus(id, { status: 'Processing' });
  const r = await call('POST', `/api/orders/${id}/cancel`, { reason: 'Found it cheaper' }, asha);
  assert.equal(r.status, 200); assert.equal(r.data.order.status, 'Cancelled');
  const last = r.data.order.delivery.history.at(-1);
  assert.deepEqual([last.status, last.by, last.note], ['Cancelled', 'customer', 'Found it cheaper']);
  assert.equal(mongo.orders.get(id).status, 'Cancelled');
});

test('the status never changes by itself as the order gets older', async () => {
  const id = (await place(asha)).data.order.id;
  db.prepare('UPDATE orders SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 30 * 864e5).toISOString(), id);
  assert.equal((await call('GET', `/api/orders/${id}`, undefined, asha)).data.order.status, 'Pending');
});

test('customers see only their own orders and tracking', async () => {
  const id = (await place(asha)).data.order.id;
  await setStatus(id, { status: 'Shipped', courier: 'Delhivery', trackingNumber: 'SECRET123' });
  assert.equal((await call('GET', `/api/orders/${id}`, undefined, ravi)).status, 404);
  const list = (await call('GET', '/api/orders', undefined, ravi)).data.orders;
  assert.equal(list.length, 0);
  assert.ok(!JSON.stringify((await call('GET', '/api/state', undefined, ravi)).data).includes('SECRET123'));
  assert.equal((await call('POST', `/api/orders/${id}/cancel`, {}, ravi)).status, 404);
  assert.equal((await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Delivered' }, ravi)).status, 403);
  assert.equal((await call('GET', `/api/orders/${id}`)).status, 401, 'signed out');
});

test('if MongoDB cannot save the update, nothing changes', async () => {
  const id = (await place(asha)).data.order.id;
  const before = (await call('GET', `/api/orders/${id}`, undefined, asha)).data.order;
  mongo.fail = true;
  const r = await setStatus(id, { status: 'Confirmed' });
  const c = await call('POST', `/api/orders/${id}/cancel`, {}, asha);
  mongo.fail = false;
  assert.equal(r.status, 503); assert.match(r.data.error, /MongoDB/);
  assert.equal(c.status, 503);
  const now = (await call('GET', `/api/orders/${id}`, undefined, asha)).data.order;
  assert.deepEqual(now, before, 'status and history unchanged in SQLite');
  assert.equal(mongo.orders.get(id).status, 'Pending');
});

test('orders from before Step 4 get a real status and a history', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-old-'));
  const file = path.join(dir, 'old.db');
  const { DatabaseSync } = require('node:sqlite');
  const old = new DatabaseSync(file);
  /* an old database: orders without status columns or history */
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE, email TEXT, password_hash TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE orders (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL, sub INTEGER NOT NULL, ship INTEGER NOT NULL, total INTEGER NOT NULL, address TEXT, payment TEXT NOT NULL, cancelled TEXT, rating TEXT);
    INSERT INTO users (id, name, login, password_hash) VALUES (1, 'Old', 'old', 'x');
    INSERT INTO orders VALUES ('VG-000001', 1, '2025-01-01T10:00:00.000Z', 100, 49, 149, NULL, '{"method":"cod"}', NULL, NULL);
    INSERT INTO orders VALUES ('VG-000002', 1, '2025-01-02T10:00:00.000Z', 100, 49, 149, NULL, '{"method":"cod"}', '{"date":"2025-01-02T12:00:00.000Z","reason":"x"}', NULL);`);
  old.close();
  const up = openDb(file);
  const s = id => up.prepare('SELECT status FROM orders WHERE id = ?').get(id).status;
  const ev = id => up.prepare('SELECT status FROM order_events WHERE order_id = ? ORDER BY at, id').all(id).map(e => e.status);
  assert.equal(s('VG-000001'), 'Pending', 'a year-old order is NOT shown as delivered');
  assert.deepEqual(ev('VG-000001'), ['Pending']);
  assert.equal(s('VG-000002'), 'Cancelled'); assert.deepEqual(ev('VG-000002'), ['Pending', 'Cancelled']);
  up.close(); openDb(file).close();   // opening again adds nothing twice
  const again = openDb(file);
  assert.equal(again.prepare('SELECT COUNT(*) n FROM order_events').get().n, 3);
  again.close(); fs.rmSync(dir, { recursive: true, force: true });
});
