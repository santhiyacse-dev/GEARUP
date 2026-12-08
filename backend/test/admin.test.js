/* Admin dashboard API tests: products, prices, stock, customer orders, order status, sales.
   Run with  npm test  (uses a throwaway in-memory database). */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');

let server, base, shopper, admin;
const call = async (method, path, body, tk) => {
  const res = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};
const addr = { name: 'Priya', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
const key = () => 'test-' + require('node:crypto').randomUUID();   // one checkout key per order (Step 5)
const order = (items, tk = shopper, method = 'cod') => call('POST', '/api/orders', { checkoutKey: key(), items, address: addr, payment: { method } }, tk);

before(async () => {
  const db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  shopper = (await call('POST', '/api/auth/register', { login: 'priya', password: 'pass1234' })).data.token;
  /* the owner account is made the way the terminal command makes it, then signs in normally */
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' })).data.token;
});
after(() => server.close());

test('admin routes are for admins only', async () => {
  for (const [m, p] of [['GET', '/api/admin/products'], ['GET', '/api/admin/orders'], ['GET', '/api/admin/stats'], ['POST', '/api/admin/products'], ['PUT', '/api/admin/orders/VG-000001/status']]) {
    assert.equal((await call(m, p, undefined)).status, 401, `${m} ${p} signed out`);
    assert.equal((await call(m, p, m === 'GET' ? undefined : {}, shopper)).status, 403, `${m} ${p} as shopper`);
  }
});

test('the database holds the 261 store products (63 Coming Soon), and the shop loads them live', async () => {
  const r = await call('GET', '/api/admin/products', undefined, admin);
  assert.equal(r.status, 200); assert.equal(r.data.products.length, 261);
  const bat = r.data.products.find(p => p.id === 8);
  assert.equal(bat.name, 'SS Ton English willow bat'); assert.equal(bat.brand, 'SS'); assert.equal(bat.stock, 6); assert.equal(bat.sold, 0);
  const js = await fetch(base + '/api/catalog.js');
  assert.equal(js.status, 200); assert.match(js.headers.get('content-type'), /javascript/);
  assert.match(await js.text(), /VG\.applyLive\(\[\{"id":1,/);
});

test('add, change, remove and restore a product', async () => {
  const bad = await call('POST', '/api/admin/products', { name: 'Thing', cat: 'Not a category', sub: 'X', price: 100 }, admin);
  assert.equal(bad.status, 400);
  assert.equal((await call('POST', '/api/admin/products', { name: 'Ball', cat: 'Cricket', sub: 'Balls', price: 500, was: 400 }, admin)).status, 400, 'MRP below price');

  const add = await call('POST', '/api/admin/products', { name: 'Tape ball pack of 6', cat: 'Cricket', sub: 'Cricket Balls', brand: 'Veera Pro', d: 'cricketball', price: 450, was: 600, stock: 30, info: 'Tennis balls with tape', tag: 'New' }, admin);
  assert.equal(add.status, 201); const id = add.data.product.id;
  assert.equal(id, 1001, 'admin products are numbered from 1001'); assert.equal(add.data.product.discount, 25);

  /* the shop sees it: search, category filter and categories list */
  const found = await call('GET', '/api/products?q=tape+ball');
  assert.ok(found.data.products.some(p => p.id === id), 'search finds the new product');
  const cricket = await call('GET', '/api/products?category=Cricket&limit=100');
  assert.ok(cricket.data.products.some(p => p.id === id && p.stock === 30 && p.inStock));

  /* change the price and stock */
  const ch = await call('PUT', `/api/admin/products/${id}`, { price: 399, stock: 12 }, admin);
  assert.equal(ch.status, 200); assert.equal(ch.data.product.price, 399); assert.equal(ch.data.product.stock, 12);
  assert.equal((await call('GET', `/api/products/${id}`)).data.product.price, 399);
  assert.equal((await call('PUT', `/api/admin/products/${id}`, { stock: -1 }, admin)).status, 400);

  /* change a store product's price: the server charges the new price */
  assert.equal((await call('PUT', '/api/admin/products/7', { price: 299 }, admin)).status, 200);
  const o = await order([{ id: 7, qty: 2 }]);
  assert.equal(o.status, 201); assert.equal(o.data.order.sub, 598);

  /* remove: gone from the shop and can't be ordered, still in the admin list */
  assert.equal((await call('DELETE', `/api/admin/products/${id}`, undefined, admin)).status, 200);
  const after = await call('GET', '/api/products?category=Cricket&limit=100');
  assert.ok(!after.data.products.some(p => p.id === id));
  assert.equal((await order([{ id, qty: 1 }])).status, 409);
  assert.equal((await call('GET', '/api/admin/products', undefined, admin)).data.products.find(p => p.id === id).active, false);

  /* restore */
  await call('PUT', `/api/admin/products/${id}`, { active: true }, admin);
  assert.ok((await call('GET', '/api/products?category=Cricket&limit=100')).data.products.some(p => p.id === id));
});

test('stock: orders take it, cancelling gives it back, no overselling', async () => {
  await call('PUT', '/api/admin/products/16', { stock: 2 }, admin);
  const tooMany = await order([{ id: 16, qty: 3 }]);
  assert.equal(tooMany.status, 409); assert.equal(tooMany.data.code, 'STOCK'); assert.match(tooMany.data.error, /Only 2/);
  /* two lines of the same product (different colours) count together */
  assert.equal((await order([{ id: 16, qty: 2, opt: { c: 0 } }, { id: 16, qty: 1, opt: { c: 1 } }])).status, 409);

  const ok = await order([{ id: 16, qty: 2 }]);
  assert.equal(ok.status, 201);
  const p = () => call('GET', '/api/products/16').then(r => r.data.product);
  assert.equal((await p()).stock, 0); assert.equal((await p()).inStock, false);
  assert.match((await order([{ id: 16, qty: 1 }])).data.error, /out of stock/);

  assert.equal((await call('POST', `/api/orders/${ok.data.order.id}/cancel`, { reason: 'test' }, shopper)).status, 200);
  assert.equal((await p()).stock, 2);
});

test('admin sees every customer order and sets the status', async () => {
  const placed = await order([{ id: 3, qty: 1 }, { id: 9, qty: 2 }], shopper, 'cod');
  const id = placed.data.order.id;

  const list = await call('GET', '/api/admin/orders', undefined, admin);
  assert.equal(list.status, 200);
  const o = list.data.orders.find(x => x.id === id);
  assert.equal(o.customer.name, 'priya'); assert.equal(o.status, 'Pending');
  assert.deepEqual(o.items.map(i => i.name), ['Nivia Shining Star football', 'SG Club leather cricket ball']);

  assert.equal((await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Lost' }, admin)).status, 400);
  assert.equal((await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Shipped' }, admin)).status, 400, 'shipped needs courier and tracking');
  const sh = await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Shipped', courier: 'Delhivery', trackingNumber: 'dl1234567' }, admin);
  assert.equal(sh.status, 200); assert.equal(sh.data.order.status, 'Shipped');
  assert.equal(sh.data.order.delivery.trackingNumber, 'DL1234567');
  /* the shopper sees the new status */
  assert.equal((await call('GET', `/api/orders/${id}`, undefined, shopper)).data.order.status, 'Shipped');
  assert.equal((await call('GET', '/api/admin/orders?status=Shipped', undefined, admin)).data.orders.every(x => x.status === 'Shipped'), true);

  /* delivered orders can't be cancelled by the shopper */
  await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Delivered' }, admin);
  assert.equal((await call('POST', `/api/orders/${id}/cancel`, {}, shopper)).status, 409);

  /* store cancels an order: nothing was paid (cash on delivery), so no refund; stock returned, then locked */
  await call('PUT', '/api/admin/products/1', { stock: 5 }, admin);
  const paid = await order([{ id: 1, qty: 2 }]);
  const pid = paid.data.order.id;
  const cx = await call('PUT', `/api/admin/orders/${pid}/status`, { status: 'Cancelled' }, admin);
  assert.equal(cx.data.order.status, 'Cancelled'); assert.equal(cx.data.order.cancelled.refund, 0); assert.equal(paid.data.order.payment.paid, false);
  assert.equal((await call('GET', '/api/products/1')).data.product.stock, 5);
  assert.equal((await call('PUT', `/api/admin/orders/${pid}/status`, { status: 'Shipped' }, admin)).status, 409);
});

test('sales figures come from real orders only', async () => {
  const s = await call('GET', '/api/admin/stats', undefined, admin);
  assert.equal(s.status, 200);
  const orders = (await call('GET', '/api/admin/orders', undefined, admin)).data.orders;
  const live = orders.filter(o => !o.cancelled);
  assert.equal(s.data.orders, live.length);
  assert.equal(s.data.revenue, live.reduce((a, o) => a + o.total, 0));
  assert.equal(s.data.cancelledOrders, orders.length - live.length);
  assert.equal(s.data.statuses.Cancelled, orders.length - live.length);
  assert.equal(s.data.customers, 1, 'the owner is not counted as a customer');
  assert.ok(s.data.byCategory.some(c => c.category === 'Football'));
  assert.ok(s.data.lowStock.some(p => p.id === 1 && p.stock === 5));
});
