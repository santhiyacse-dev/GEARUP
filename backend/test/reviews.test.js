/* Review tests: ratings in the shop come only from customers who bought and received the product.
   Run with  npm test  (uses a throwaway in-memory database). */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');

let server, base, buyer, other, admin;
const call = async (method, path, body, tk) => {
  const res = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};
const key = () => 'test-' + require('node:crypto').randomUUID();   // one checkout key per order (Step 5)
const addr = { name: 'Arun Kumar', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
const product = id => call('GET', '/api/products/' + id).then(r => r.data.product);

before(async () => {
  const db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  buyer = (await call('POST', '/api/auth/register', { login: 'Arun Kumar', password: 'pass1234' })).data.token;
  other = (await call('POST', '/api/auth/register', { login: 'meena', password: 'pass1234' })).data.token;
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' })).data.token;
});
after(() => server.close());

test('a new product has no ratings and no reviews', async () => {
  const r = await call('GET', '/api/products/3/reviews');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.summary, { rating: 0, count: 0, stars: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });
  assert.deepEqual(r.data.reviews, []);
  assert.equal(r.data.you.canReview, false);
  assert.equal((await product(3)).rating, 0);
  assert.equal((await call('GET', '/api/products/999/reviews')).status, 404);
});

test('only customers who received the product can review it', async () => {
  /* signed out, and signed in without an order */
  assert.equal((await call('POST', '/api/products/3/reviews', { stars: 5 })).status, 401);
  const no = await call('POST', '/api/products/3/reviews', { stars: 5 }, other);
  assert.equal(no.status, 403); assert.match(no.data.error, /bought/);

  /* ordered but not delivered yet */
  const o = await call('POST', '/api/orders', { checkoutKey: key(), items: [{ id: 3, qty: 1 }], address: addr, payment: { method: 'cod' } }, buyer);
  assert.equal(o.status, 201);
  const wait = await call('POST', '/api/products/3/reviews', { stars: 5 }, buyer);
  assert.equal(wait.status, 403); assert.match(wait.data.error, /delivered/);

  /* the store marks it delivered: now the buyer may review */
  assert.equal((await call('PUT', `/api/admin/orders/${o.data.order.id}/status`, { status: 'Delivered' }, admin)).status, 200);
  assert.equal((await call('GET', '/api/products/3/reviews', undefined, buyer)).data.you.canReview, true);
  assert.equal((await call('POST', '/api/products/3/reviews', { stars: 7 }, buyer)).status, 400, 'stars must be 1 to 5');
  const ok = await call('POST', '/api/products/3/reviews', { stars: 4, comment: 'Good grip on grass.' }, buyer);
  assert.equal(ok.status, 201); assert.equal(ok.data.rating, 4); assert.equal(ok.data.reviews, 1);
});

test('the rating shows in the shop, and sending again changes the review', async () => {
  let p = await product(3);
  assert.equal(p.rating, 4); assert.equal(p.reviews, 1);
  const r = await call('GET', '/api/products/3/reviews');
  assert.equal(r.data.reviews[0].name, 'Arun K.', 'only the first name and an initial are shown');
  assert.equal(r.data.reviews[0].comment, 'Good grip on grass.'); assert.equal(r.data.reviews[0].verified, true);

  await call('POST', '/api/products/3/reviews', { stars: 5, comment: 'Even better after a month.' }, buyer);
  p = await product(3);
  assert.equal(p.rating, 5); assert.equal(p.reviews, 1, 'one review per customer');
  const js = await (await fetch(base + '/api/catalog.js')).text();
  assert.match(js, /"id":3,[^}]*"rate":5,"rev":1/);
});

test('a cancelled order does not allow a review', async () => {
  const o = await call('POST', '/api/orders', { checkoutKey: key(), items: [{ id: 9, qty: 1 }], address: addr, payment: { method: 'cod' } }, other);
  await call('POST', `/api/orders/${o.data.order.id}/cancel`, { reason: 'test' }, other);
  assert.equal((await call('POST', '/api/products/9/reviews', { stars: 1 }, other)).status, 403);
  assert.equal((await product(9)).reviews, 0);
});
