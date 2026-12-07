/* Step 5 checkout tests: server-side prices and totals, stock checks, address checks, no duplicate orders,
   order saved in MongoDB (a fake writer here; the real Atlas is tested by "npm run checkout:check"),
   Pending and not paid, visible in My orders.  Run with  npm test */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
delete process.env.MONGODB_URI;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');
const sync = require('../src/order-sync');

let server, base, db, asha, admin;
const call = async (method, p, body, tk = asha) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};
const key = () => 'test-' + crypto.randomUUID();
const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', area: 'Mylapore', state: 'Tamil Nadu', type: 'Home' };
const place = (body) => call('POST', '/api/orders', { checkoutKey: key(), items: [{ id: 3, qty: 1 }], address: addr, payment: { method: 'cod' }, ...body });
const count = () => db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
const stockOf = id => db.prepare('SELECT stock FROM products WHERE id = ?').get(id).stock;

const mongo = { orders: new Map(), users: new Map(), fail: false };
before(async () => {
  sync.setTestWriter(async (orders, users) => {
    if (mongo.fail) throw new Error('fake MongoDB is down');
    if (mongo.delay) await new Promise(r => setTimeout(r, mongo.delay));
    for (const u of users) mongo.users.set(u._id, u);
    for (const o of orders) mongo.orders.set(o._id, JSON.parse(JSON.stringify(o)));
  });
  db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  asha = (await call('POST', '/api/auth/register', { login: 'asha', password: 'pass1234' }, null)).data.token;
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' }, null)).data.token;
});
after(() => { server.close(); sync.setTestWriter(null); });

test('the review step gets prices and totals from the server', async () => {
  const q = await call('POST', '/api/checkout/quote', { items: [{ id: 3, qty: 2, price: 1 }, { id: 22, qty: 1 }], total: 5 });
  assert.equal(q.status, 200);
  assert.equal(q.data.lines[0].price, 799, 'catalogue price, not the 1 sent'); assert.equal(q.data.sub, 799 * 2 + 699);
  assert.equal(q.data.total, q.data.sub + q.data.ship); assert.equal(q.data.ok, true);
  assert.equal((await call('POST', '/api/checkout/quote', { items: [] })).status, 400);
  assert.equal((await call('POST', '/api/checkout/quote', { items: [{ id: 3, qty: 11 }] })).status, 400);
  assert.equal((await call('POST', '/api/checkout/quote', { items: [{ id: 3, qty: 1 }] }, null)).status, 401, 'signed-in customers only');
});

test('a real order: server prices, Pending, not paid, saved in MongoDB, shown in My orders', async () => {
  await call('PUT', '/api/cart', { items: { '3~0~0~0': 2 } });
  const r = await place({ items: [{ id: 3, qty: 2, price: 1 }], sub: 2, total: 2, payment: { method: 'cod', paid: true }, clearCart: true });
  assert.equal(r.status, 201);
  const o = r.data.order;
  assert.match(o.id, /^VG-\d{8}$/);
  assert.equal(o.sub, 1598); assert.equal(o.total, 1598 + o.ship, 'the browser\'s total of 2 was ignored');
  assert.equal(o.status, 'Pending'); assert.equal(o.payment.paid, false); assert.equal(o.payment.label, 'Cash on delivery');
  assert.equal(o.address.name, 'Asha Devi'); assert.equal(o.address.state, 'Tamil Nadu');
  /* MongoDB got the same order */
  const m = mongo.orders.get(o.id);
  assert.ok(m, 'saved in MongoDB'); assert.equal(m.status, 'Pending'); assert.equal(m.total, o.total); assert.equal(m.payment.paid, false);
  assert.ok(mongo.users.get(m.userId), 'with its customer');
  /* the cart was emptied, and the order is in My orders */
  assert.deepEqual((await call('GET', '/api/cart')).data.items, {});
  const mine = (await call('GET', '/api/orders')).data.orders;
  assert.equal(mine[0].id, o.id);
  assert.deepEqual((await call('GET', `/api/orders/${o.id}`)).data.order, mine[0], 'the confirmation page gets the same order');
});

test('pressing "Place order" twice (or retrying) makes only one order', async () => {
  const before = count(), s = stockOf(16) ?? null;
  const k = key(), body = { checkoutKey: k, items: [{ id: 5, qty: 1 }], address: addr, payment: { method: 'cod' } };
  const [a, b] = await Promise.all([call('POST', '/api/orders', body), call('POST', '/api/orders', body)]);
  const c = await call('POST', '/api/orders', body);
  assert.equal(count(), before + 1, 'one order only');
  const ok = [a, b].filter(x => x.status === 201);
  assert.equal(ok.length, 1, `one was created: ${a.status} ${b.status}`);
  assert.equal(c.status, 200); assert.equal(c.data.duplicate, true); assert.equal(c.data.order.id, ok[0].data.order.id);
  assert.equal((await place()).status, 201, 'a new checkout (new key) is a new order');
  assert.equal(stockOf(16) ?? null, s);
  assert.equal((await call('POST', '/api/orders', { ...body, checkoutKey: 'short' })).status, 400, 'a key is required');
});

test('stock is checked before the order is created', async () => {
  await call('PUT', '/api/admin/products/7', { stock: 2 }, admin);
  const before = count();
  const r = await place({ items: [{ id: 7, qty: 1 }, { id: 7, qty: 2, opt: { m: 1, c: 0, d: 0 } }] });
  assert.equal(r.status, 409); assert.equal(r.data.code, 'STOCK'); assert.match(r.data.error, /Only 2/);
  assert.equal(count(), before); assert.equal(stockOf(7), 2, 'nothing taken');
  assert.equal((await place({ items: [{ id: 7, qty: 2 }] })).status, 201);
  assert.equal(stockOf(7), 0);
  assert.equal((await place({ items: [{ id: 7, qty: 1 }] })).status, 409, 'sold out');
});

test('two customers buying the last one at the same time: one order, and a clear "sold out" message for the other', async () => {
  const ravi = (await call('POST', '/api/auth/register', { login: 'ravi', password: 'kite7Run9x' }, null)).data.token;
  await call('PUT', '/api/admin/products/9', { stock: 1 }, admin);
  const before = count();
  mongo.delay = 300;   // MongoDB takes a moment: the second order arrives while the first is still being saved
  const body = () => ({ checkoutKey: key(), items: [{ id: 9, qty: 1 }], address: addr, payment: { method: 'cod' } });
  const [a, b] = await Promise.all([call('POST', '/api/orders', body()), call('POST', '/api/orders', body(), ravi)]);
  mongo.delay = 0;
  const codes = [a.status, b.status].sort();
  assert.deepEqual(codes, [201, 409], `one order, one refused: ${a.status} ${b.status} ${JSON.stringify((a.status === 409 ? a : b).data)}`);
  const refused = a.status === 409 ? a : b;
  assert.equal(refused.data.code, 'STOCK'); assert.match(refused.data.error, /stock|left/i, 'a clear message, not "Something went wrong"');
  assert.equal(count(), before + 1); assert.equal(stockOf(9), 0, 'never below zero');
});

test('every address field is checked by the server', async () => {
  const bad = [['name', ''], ['name', '1'], ['phone', '12345'], ['phone', '5876543210'], ['pin', '012345'], ['pin', '6000'], ['city', ''], ['line1', ''], ['state', 'Atlantis'], ['state', '']];
  const before = count();
  for (const [f, v] of bad) {
    const r = await place({ address: { ...addr, [f]: v } });
    assert.equal(r.status, 400, `${f}=${JSON.stringify(v)}`); assert.equal(r.data.field, f);
  }
  assert.equal((await place({ address: null })).status, 400);
  assert.equal((await place({ payment: { method: 'card' } })).status, 400, 'online payment comes in Step 6');
  assert.equal(count(), before, 'no order was created');
  const tidy = await place({ address: { ...addr, name: '  Asha   Devi ', phone: '98765 43210', evil: '<script>' } });
  assert.equal(tidy.status, 201); assert.equal(tidy.data.order.address.name, 'Asha Devi'); assert.equal(tidy.data.order.address.phone, '9876543210');
  assert.equal(tidy.data.order.address.evil, undefined);
});

test('if MongoDB cannot save the order, it is not created and stock is given back', async () => {
  await call('PUT', '/api/admin/products/1', { stock: 3 }, admin);
  const before = count(), k = key();
  mongo.fail = true;
  const r = await call('POST', '/api/orders', { checkoutKey: k, items: [{ id: 1, qty: 2 }], address: addr, payment: { method: 'cod' } });
  mongo.fail = false;
  assert.equal(r.status, 503); assert.match(r.data.error, /NOT placed/);
  assert.equal(count(), before); assert.equal(stockOf(1), 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_items WHERE order_id NOT IN (SELECT id FROM orders)').get().n, 0, 'no left-over items');
  /* trying again with the same key now works */
  const again = await call('POST', '/api/orders', { checkoutKey: k, items: [{ id: 1, qty: 2 }], address: addr, payment: { method: 'cod' } });
  assert.equal(again.status, 201); assert.equal(stockOf(1), 1);
  assert.ok(mongo.orders.has(again.data.order.id));
});

test('every order gets its own order number', async () => {
  const ids = new Set();
  for (let i = 0; i < 15; i++) ids.add((await place()).data.order.id);
  assert.equal(ids.size, 15);
});
