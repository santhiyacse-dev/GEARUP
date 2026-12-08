/* API tests: run with  npm test  (uses a throwaway in-memory database). */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');

let server, base, token, adminToken, db;
const call = async (method, path, body, tk = token) => {
  const res = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};
let smallId;   // an order placed in one test and used in the next
const addr = { name: 'Muthu', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '12 Anna Salai', state: 'Tamil Nadu', type: 'home' };

before(async () => {
  db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('health and website pages are served', async () => {
  const h = await call('GET', '/api/health');
  assert.equal(h.status, 200); assert.equal(h.data.ok, true); assert.equal(h.data.products, 261);   // 198 on sale + 63 Coming Soon
  const page = await fetch(base + '/sports.html'); assert.equal(page.status, 200);
  const img = await fetch(base + '/images/products/p1-600.jpg'); assert.equal(img.status, 200);
});

test('backend files and database are never served', async () => {
  for (const p of ['/backend/server.js', '/backend/data/veera.db', '/backend/package.json', '/backend/data/.jwt-secret']) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
});

test('products: search, typo fix, filters, sort, pages', async () => {
  const all = await call('GET', '/api/products?limit=100');
  assert.equal(all.data.total, 261);
  const shoes = await call('GET', '/api/products?q=shoes&limit=100');
  assert.equal(shoes.data.total, 58);   // 45 on sale + 13 Coming Soon
  assert.ok(shoes.data.products.every(p => p.category === 'Sports Shoes'), shoes.data.products.map(p => p.name + ':' + p.category).join(', '));
  /* marketplace searches from the brief */
  const names = async q => (await call('GET', '/api/products?limit=100&q=' + encodeURIComponent(q))).data.products.map(p => p.name);
  assert.deepEqual((await names('cricket kit')).slice(0, 3).sort(), ['Cosco cricket kit for beginners, tennis ball', 'SG cricket kit for juniors', 'SS cricket kit, complete senior set']);
  assert.ok((await call('GET', '/api/products?limit=100&q=football+jersey')).data.products.every(p => p.sport === 'Football' && /jersey/i.test(p.name)));
  assert.ok((await names('volleyball')).length >= 7);
  assert.ok((await names('sports kit')).slice(0, 8).every(n => /kit/i.test(n) && !/bag|backpack|jersey$/i.test(n)));
  const typo = await call('GET', '/api/products?q=criket');
  assert.equal(typo.data.correctedQuery, 'cricket'); assert.equal(typo.data.total, 35);   // 22 + 13 Coming Soon
  const none = await call('GET', '/api/products?q=zzzz');
  assert.equal(none.data.total, 0);
  const f = await call('GET', '/api/products?category=Sportswear&brand=Decathlon&maxPrice=1000&sort=low');
  assert.ok(f.data.total > 0);
  assert.ok(f.data.products.every(p => p.category === 'Sportswear' && p.brand === 'Decathlon' && p.price <= 1000));
  const prices = f.data.products.map(p => p.price); assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const pg = await call('GET', '/api/products?limit=10&page=6');
  assert.equal(pg.data.products.length, 10); assert.equal(pg.data.pages, 27);
});

test('marketplace: brands, departments, honest ratings and stock', async () => {
  const names = async q => (await call('GET', '/api/products?limit=100&q=' + encodeURIComponent(q))).data.products;
  /* search by brand name, with common spellings */
  for (const [q, brand] of [['nike', 'Nike'], ['adidas', 'Adidas'], ['addidas', 'Adidas'], ['yonex', 'Yonex'], ['li-ning', 'Li-Ning'], ['under armour', 'Under Armour'], ['kookaburra', 'Kookaburra']]) {
    const r = await names(q);
    assert.ok(r.length > 0 && r.every(p => p.brand === brand), `${q}: ${r.map(p => p.brand).join(',')}`);
  }
  assert.ok((await names('elbow guard')).some(p => /elbow/i.test(p.name)));
  /* brand filter and department filter */
  const nike = await call('GET', '/api/products?brand=Nike&limit=100');
  assert.ok(nike.data.total >= 5 && nike.data.products.every(p => p.brand === 'Nike'));
  for (const d of ['Shoes', 'Clothing', 'Equipment', 'Accessories', 'Fitness']) {
    const r = await call('GET', '/api/products?limit=100&department=' + d);
    assert.ok(r.data.total > 0 && r.data.products.every(p => p.department === d), d);
  }
  /* no made-up ratings or discounts: nobody has reviewed yet, and no MRP is set */
  const all = [];
  for (let page = 1; page <= 3; page++) all.push(...(await call('GET', '/api/products?limit=100&page=' + page)).data.products);
  assert.equal(all.length, 261);
  assert.ok(all.every(p => p.rating === 0 && p.reviews === 0 && p.discount === 0 && p.mrp === p.price), 'ratings start empty, no fake discounts');
  /* every product on sale has a real stock number; the 63 Coming Soon ones are shown but never in stock */
  assert.ok(all.filter(p => !p.comingSoon).every(p => Number.isInteger(p.stock) && p.inStock));
  const soon = all.filter(p => p.comingSoon);
  assert.equal(soon.length, 63);
  assert.ok(soon.every(p => p.inStock === false && p.stock === 0 && p.id >= 350));
});

test('one product, categories and suggestions', async () => {
  const p = await call('GET', '/api/products/27');
  assert.equal(p.data.product.name, 'Everlast Pro Style training gloves'); assert.ok(p.data.similar.length > 0);
  assert.equal((await call('GET', '/api/products/999')).status, 404);
  const c = await call('GET', '/api/categories');
  assert.equal(c.data.categories.length, 18);
  assert.ok(['Kabaddi', 'Running & Athletics'].every(n => c.data.categories.find(x => x.name === n).count >= 4));
  const s = await call('GET', '/api/search/suggest?q=badmintn');
  assert.equal(s.data.correctedQuery, 'badminton'); assert.ok(s.data.products.length > 0);
});

test('register, login, wrong password, me', async () => {
  assert.equal((await call('POST', '/api/auth/register', { login: 'Muthu', password: '12' })).status, 400);
  const reg = await call('POST', '/api/auth/register', { login: 'Muthu', password: 'secret12' });
  assert.equal(reg.status, 201); token = reg.data.token;
  assert.equal(reg.data.user.admin, false);
  assert.equal((await call('POST', '/api/auth/register', { login: 'muthu', password: 'other123' })).status, 409);
  const wrong = await call('POST', '/api/auth/login', { login: 'MUTHU', password: 'wrong' });
  assert.equal(wrong.status, 401);
  /* an unknown name gets exactly the same answer, and never creates an account */
  const nobody = await call('POST', '/api/auth/login', { login: 'nobody', password: 'secret12' });
  assert.equal(nobody.status, 401); assert.equal(nobody.data.error, wrong.data.error); assert.equal(nobody.data.code, undefined);
  const ok = await call('POST', '/api/auth/login', { login: 'muthu', password: 'secret12' });
  assert.equal(ok.status, 200); token = ok.data.token;
  const me = await call('GET', '/api/auth/me'); assert.equal(me.data.user.name, 'Muthu');
  assert.equal((await call('GET', '/api/cart', undefined, null)).status, 401);
  assert.equal((await call('GET', '/api/cart', undefined, 'bad.token')).status, 401);
});

test('cart and wishlist', async () => {
  await call('POST', '/api/cart', { id: 10, qty: 2, opt: { m: 2, c: 1, d: 0 } });
  await call('POST', '/api/cart', { id: 10, qty: 1, opt: { m: 2, c: 1, d: 0 } });
  let c = await call('GET', '/api/cart');
  assert.equal(c.data.items['10~2~1~0'], 3); assert.equal(c.data.sub, 6995 * 3); assert.equal(c.data.ship, 0);
  c = await call('PUT', '/api/cart', { items: { '22~0~0~0': 1, '999~0~0~0': 1, '5~99~0~0': 2 } });
  assert.deepEqual(c.data.items, { '22~0~0~0': 1, '5~0~0~0': 2 });
  const w = await call('POST', '/api/wishlist/27'); assert.equal(w.data.inWishlist, true);
  const w2 = await call('PUT', '/api/wishlist', { ids: [3, 27, 999] }); assert.deepEqual(w2.data.ids, [3, 27]);
});

test('orders use catalogue prices, cancel, rate, history', async () => {
  const k = () => 'test-' + require('node:crypto').randomUUID();
  assert.equal((await call('POST', '/api/orders', { checkoutKey: k(), items: [{ id: 3, qty: 1 }], payment: { method: 'cod' } })).status, 400);
  assert.equal((await call('POST', '/api/orders', { checkoutKey: k(), items: [{ id: 3, qty: 1 }], address: addr, payment: { method: 'bitcoin' } })).status, 400);
  assert.equal((await call('POST', '/api/orders', { checkoutKey: k(), items: [{ id: 3, qty: 1 }], address: addr, payment: { method: 'upi' } })).status, 400, 'online payment comes in Step 6');
  const o = await call('POST', '/api/orders', { checkoutKey: k(), items: [{ id: 3, qty: 2, price: 1 }, { id: 22, qty: 1 }], address: addr, payment: { method: 'cod' }, total: 1, clearCart: true });
  assert.equal(o.status, 201);
  assert.equal(o.data.order.payment.paid, false, 'never marked paid');
  assert.equal(o.data.order.sub, 799 * 2 + 699); assert.equal(o.data.order.ship, 0);
  assert.equal(o.data.order.items[0].price, 799, 'price from the catalogue, not the browser');
  assert.equal(o.data.order.status, 'Pending', 'a new order starts as Pending (no automatic status)');
  assert.deepEqual(o.data.order.delivery.history.map(e => e.status), ['Pending']);
  assert.deepEqual((await call('GET', '/api/cart')).data.items, {});
  const small = await call('POST', '/api/orders', { checkoutKey: k(), id: 'VG-123456', items: [{ id: 59, qty: 1 }], address: addr, payment: { method: 'cod' } });
  smallId = small.data.order.id;
  assert.notEqual(smallId, 'VG-123456', 'the server chooses the order number'); assert.match(smallId, /^VG-\d{8}$/);
  assert.equal(small.data.order.ship, 49, 'orders under ₹499 pay ₹49 delivery');
  const cancel = await call('POST', `/api/orders/${o.data.order.id}/cancel`, { reason: 'Ordered by mistake' });
  assert.equal(cancel.data.order.status, 'Cancelled'); assert.equal(cancel.data.order.cancelled.refund, 0, 'nothing was paid, so nothing to refund');
  assert.equal((await call('POST', `/api/orders/${o.data.order.id}/cancel`, {})).status, 409);
  assert.equal((await call('POST', `/api/orders/${smallId}/rate`, { stars: 9 })).status, 400);
  const rated = await call('POST', `/api/orders/${smallId}/rate`, { stars: 5, comment: 'Great' });
  assert.equal(rated.data.order.rating.stars, 5);
  const hist = await call('GET', '/api/orders'); assert.equal(hist.data.orders.length, 2);
});

test("another shopper can't see or change these orders", async () => {
  const other = (await call('POST', '/api/auth/register', { login: 'priya@example.com', password: 'pass1234' })).data.token;
  assert.equal((await call('GET', '/api/orders', undefined, other)).data.orders.length, 0);
  assert.equal((await call('POST', `/api/orders/${smallId}/cancel`, {}, other)).status, 404);
  assert.equal((await call('GET', `/api/orders/${smallId}`, undefined, other)).status, 404);
});

test('profile, addresses and full state', async () => {
  await call('PUT', '/api/profile', { name: 'Muthu', city: 'Chennai', sport: 'Cricket', hacker: 'x' });
  const p = await call('GET', '/api/profile'); assert.equal(p.data.profile.sport, 'Cricket'); assert.equal(p.data.profile.hacker, undefined);
  const a = await call('POST', '/api/addresses', addr); assert.equal(a.status, 201);
  const st = await call('GET', '/api/state');
  assert.equal(st.data.addresses.length, 1); assert.equal(st.data.orders.length, 2); assert.deepEqual(st.data.wishlist, [3, 27]);
});

test('admin stats only for admins', async () => {
  assert.equal((await call('GET', '/api/admin/stats')).status, 403);
  /* signing up as "admin" gives a normal customer account, not the owner's */
  const fake = await call('POST', '/api/auth/register', { login: 'admin', password: 'letme1nnow' });
  assert.equal(fake.status, 201); assert.equal(fake.data.user.admin, false);
  assert.equal((await call('GET', '/api/admin/stats', undefined, fake.data.token)).status, 403);
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  adminToken = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' })).data.token;
  const s = await call('GET', '/api/admin/stats', undefined, adminToken);
  assert.equal(s.status, 200); assert.equal(s.data.orders, 1); assert.equal(s.data.cancelledOrders, 1); assert.equal(s.data.revenue, 249 + 49);
});

test('bad JSON and unknown routes', async () => {
  const r = await fetch(base + '/api/cart', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: '{bad' });
  assert.equal(r.status, 400);
  assert.equal((await call('GET', '/api/nothing')).status, 404);
});
