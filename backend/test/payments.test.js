/* Step 6 Razorpay tests (TEST MODE). Razorpay itself is replaced by a small fake here, so these tests run without
   internet or keys; "npm run payment:check" talks to the real Razorpay test API with your test keys.
   Checked: test keys only, server-side amounts, signature checks, Razorpay API double-check, webhook signature,
   failed / cancelled / duplicate payments, other customers' orders, payment records in MongoDB.  Run with  npm test */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
delete process.env.MONGODB_URI;
const KEY_SECRET = 'fake_key_secret_for_tests_only', WH = 'fake_webhook_secret_for_tests';
process.env.RAZORPAY_KEY_ID = 'rzp_test_FakeKey1234';
process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = WH;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');
const sync = require('../src/order-sync');
const P = require('../src/payments');

let server, base, db, asha, ravi, admin;
const seen = [];   // every answer the server gave, to prove no secret ever leaves it
const call = async (method, p, body, tk = asha, headers = {}) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}), ...headers }, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  const text = await res.text(); seen.push(text); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest('hex');
const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
const place = (method = 'upi', tk = asha, items = [{ id: 3, qty: 1 }]) => call('POST', '/api/orders', { checkoutKey: 'test-' + crypto.randomUUID(), items, address: addr, payment: { method } }, tk);
const stockOf = id => db.prepare('SELECT stock FROM products WHERE id = ?').get(id).stock;

/* ---- a fake Razorpay (same answers as the real API, for the calls the shop makes) ---- */
const rz = { orders: new Map(), payments: new Map(), n: 0, calls: [] };
const clone = x => JSON.parse(JSON.stringify(x));
const fake = {
  orders: {
    create: async b => { rz.calls.push(['orders.create', b]); const o = { id: 'order_T' + (++rz.n) + 'xyz', entity: 'order', amount: b.amount, currency: b.currency, receipt: b.receipt, notes: b.notes, status: 'created' }; rz.orders.set(o.id, o); return clone(o); },
    fetch: async id => clone(rz.orders.get(id)),
    fetchPayments: async id => ({ items: [...rz.payments.values()].filter(p => p.order_id === id).map(clone) })
  },
  payments: {
    fetch: async id => { const p = rz.payments.get(id); if (!p) throw { statusCode: 400, error: { description: 'The id provided does not exist' } }; return clone(p); },
    capture: async (id, amount) => { const p = rz.payments.get(id); if (p.status !== 'authorized' || p.amount !== amount) throw { error: { description: 'cannot capture' } }; p.status = 'captured'; rz.orders.get(p.order_id).status = 'paid'; return clone(p); }
  }
};
/* the customer pays inside Razorpay Checkout; returns what Checkout gives the browser */
function payInCheckout(rzpOrderId, status = 'captured', extra = {}) {
  const o = rz.orders.get(rzpOrderId);
  const p = { id: 'pay_T' + (++rz.n) + 'abcdef', entity: 'payment', order_id: rzpOrderId, amount: o.amount, currency: 'INR', status, method: 'upi', created_at: Math.floor(Date.now() / 1000), ...extra };
  if (status === 'failed') Object.assign(p, { error_code: 'BAD_REQUEST_ERROR', error_description: 'Payment failed because the bank declined it', error_reason: 'payment_failed', error_source: 'bank', error_step: 'payment_authorization' });
  rz.payments.set(p.id, p);
  o.status = status === 'captured' ? 'paid' : 'attempted';
  return { p, answer: { razorpay_order_id: rzpOrderId, razorpay_payment_id: p.id, razorpay_signature: hmac(KEY_SECRET, rzpOrderId + '|' + p.id) } };
}
/* Razorpay calls the webhook */
const hook = (event, p, { secret = WH, id = 'evt_' + crypto.randomUUID().slice(0, 12), raw } = {}) => {
  const body = raw || JSON.stringify({ entity: 'event', event, payload: { payment: { entity: p } }, created_at: Math.floor(Date.now() / 1000) });
  return call('POST', '/api/payments/razorpay/webhook', body, null, { 'x-razorpay-signature': hmac(secret, body), 'x-razorpay-event-id': id });
};

const mongo = { orders: new Map(), fail: false };
const records = new Map();
before(async () => {
  sync.setTestWriter(async (orders) => { if (mongo.fail) throw new Error('fake MongoDB is down'); for (const o of orders) mongo.orders.set(o._id, clone(o)); });
  P.setTestClient(fake); P.setTestRecords(records);
  db = openDb(':memory:');
  const app = createApp(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  asha = (await call('POST', '/api/auth/register', { login: 'asha', password: 'pass1234' }, null)).data.token;
  ravi = (await call('POST', '/api/auth/register', { login: 'ravi', password: 'pass1234' }, null)).data.token;
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' }, null)).data.token;
});
after(() => {
  server.close(); sync.setTestWriter(null); P.setTestClient(null); P.setTestRecords(null);
  /* no answer from the server, in any test, contained a secret */
  for (const t of seen) { assert.ok(!t.includes(KEY_SECRET), 'key secret leaked'); assert.ok(!t.includes(WH), 'webhook secret leaked'); }
});

/* place an online order and open Razorpay for it */
async function onlineOrder(tk = asha, items) {
  const o = (await place('upi', tk, items)).data.order;
  const s = await call('POST', '/api/payments/start', { orderId: o.id }, tk);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { o, s: s.data };
}

test('only Razorpay TEST keys are accepted, and secrets never reach the browser', async () => {
  const keep = process.env.RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY_ID = 'rzp_live_RealKey1234';
  assert.equal(P.config().enabled, false); assert.equal(P.config().live, true);
  assert.equal((await place('upi')).status, 400, 'a live key switches online payment off');
  process.env.RAZORPAY_KEY_ID = 'something_else'; assert.equal(P.config().enabled, false);
  process.env.RAZORPAY_KEY_ID = keep;
  const c = await call('GET', '/api/payments/config', undefined, null);
  assert.deepEqual(c.data, { enabled: true, mode: 'test', webhook: true });
});

test('an online order waits for payment; Razorpay gets the total from the server', async () => {
  const before = rz.calls.length;
  const { o, s } = await onlineOrder(asha, [{ id: 3, qty: 2 }]);
  assert.equal(o.status, 'Pending'); assert.equal(o.payment.method, 'online'); assert.equal(o.payment.paid, false); assert.equal(o.payment.state, 'awaiting');
  assert.equal(s.amount, o.total * 100, 'amount in paise from the database'); assert.equal(s.currency, 'INR');
  assert.equal(s.keyId, 'rzp_test_FakeKey1234'); assert.equal(s.mode, 'test'); assert.equal(s.prefill.method, 'upi');
  assert.deepEqual(rz.calls[before][1], { amount: o.total * 100, currency: 'INR', receipt: o.id, notes: { orderId: o.id } });
  /* pressing "Pay" again re-uses the same Razorpay order */
  const again = await call('POST', '/api/payments/start', { orderId: o.id });
  assert.equal(again.data.razorpayOrderId, s.razorpayOrderId); assert.equal(rz.calls.length, before + 1);
  /* the Razorpay order id is saved with the order, in MongoDB too */
  assert.equal(mongo.orders.get(o.id).payment.razorpayOrderId, s.razorpayOrderId);
  /* Cash on delivery orders do not go to Razorpay */
  const cod = (await place('cod')).data.order;
  assert.equal((await call('POST', '/api/payments/start', { orderId: cod.id })).status, 409);
});

test('a successful payment marks the order Paid only after the signature and Razorpay both confirm it', async () => {
  const { o, s } = await onlineOrder();
  const { p, answer } = payInCheckout(s.razorpayOrderId);
  const v = await call('POST', '/api/payments/verify', { orderId: o.id, ...answer });
  assert.equal(v.status, 200); assert.equal(v.data.outcome, 'paid');
  const pay = v.data.order.payment;
  assert.equal(pay.paid, true); assert.equal(pay.state, 'paid'); assert.equal(pay.razorpayPaymentId, p.id); assert.equal(pay.verifiedBy, 'checkout');
  assert.equal(v.data.order.status, 'Pending', 'delivery status is still the owner\'s to change');
  /* MongoDB: the order and the payment record */
  assert.equal(mongo.orders.get(o.id).payment.paid, true);
  const rec = records.get(p.id);
  assert.equal(rec.orderId, o.id); assert.equal(rec.status, 'captured'); assert.equal(rec.outcome, 'paid'); assert.equal(rec.amount, o.total); assert.equal(rec.testMode, true);
  assert.equal(rec.card, undefined); assert.equal(rec.email, undefined); assert.equal(rec.contact, undefined);
  /* the same answer again, and Razorpay's webhook for it: nothing changes, no second record */
  assert.equal((await call('POST', '/api/payments/verify', { orderId: o.id, ...answer })).data.outcome, 'already-paid');
  const evId = 'evt_same_event_1';
  assert.equal((await hook('payment.captured', p, { id: evId })).data.outcome, 'already-paid');
  assert.equal((await hook('payment.captured', p, { id: evId })).data.outcome, 'duplicate-event', 'Razorpay re-sending an event is ignored');
  assert.deepEqual(records.get(p.id).checkedBy.sort(), ['checkout', 'webhook']);
  assert.equal([...records.values()].filter(r => r.orderId === o.id).length, 1);
  /* a paid order cannot be paid again */
  assert.equal((await call('POST', '/api/payments/start', { orderId: o.id })).data.code, 'PAID');
  /* My orders shows it paid */
  assert.equal((await call('GET', '/api/orders')).data.orders.find(x => x.id === o.id).payment.paid, true);
});

test('wrong signatures, other orders\' payments and wrong amounts are never marked paid', async () => {
  const { o, s } = await onlineOrder();
  const { answer } = payInCheckout(s.razorpayOrderId);
  for (const bad of [{ ...answer, razorpay_signature: 'f'.repeat(64) }, { ...answer, razorpay_signature: '' }, { ...answer, razorpay_signature: hmac('guessed-secret', s.razorpayOrderId + '|' + answer.razorpay_payment_id) }]) {
    const v = await call('POST', '/api/payments/verify', { orderId: o.id, ...bad });
    assert.equal(v.status, 400); assert.equal(v.data.code, 'SIGNATURE');
  }
  /* a real paid answer from ANOTHER order cannot pay this one */
  const other = await onlineOrder();
  const { answer: otherAnswer } = payInCheckout(other.s.razorpayOrderId);
  assert.equal((await call('POST', '/api/payments/verify', { orderId: o.id, ...otherAnswer })).status, 400);
  /* the browser cannot make a failed payment look successful: Razorpay's own answer decides */
  const third = await onlineOrder();
  const { answer: failedAnswer } = payInCheckout(third.s.razorpayOrderId, 'failed');
  const v3 = await call('POST', '/api/payments/verify', { orderId: third.o.id, ...failedAnswer });
  assert.equal(v3.data.order.payment.paid, false); assert.equal(v3.data.order.payment.state, 'failed');
  /* a captured payment for the wrong amount is refused */
  const fourth = await onlineOrder();
  const { answer: cheap, p } = payInCheckout(fourth.s.razorpayOrderId, 'captured', { amount: 100 });
  const v4 = await call('POST', '/api/payments/verify', { orderId: fourth.o.id, ...cheap });
  assert.equal(v4.data.order.payment.paid, false); assert.equal(records.get(p.id).outcome, 'wrong-amount-not-paid');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders WHERE id IN (?, ?, ?) AND json_extract(payment, '$.paid') = 1").get(o.id, third.o.id, fourth.o.id).n, 0);
});

test('a failed payment is recorded and can be retried; a late failure never undoes a payment', async () => {
  const { o, s } = await onlineOrder();
  const { p: bad } = payInCheckout(s.razorpayOrderId, 'failed');
  const f = await call('POST', '/api/payments/failed', { orderId: o.id, razorpay_payment_id: bad.id, description: 'the browser says anything' });
  assert.equal(f.status, 200); assert.equal(f.data.order.payment.paid, false); assert.equal(f.data.order.payment.state, 'failed');
  assert.equal(f.data.order.payment.lastError.description, 'Payment failed because the bank declined it', 'the reason comes from Razorpay, not the browser');
  assert.equal(records.get(bad.id).outcome, 'failed'); assert.equal(records.get(bad.id).error.code, 'BAD_REQUEST_ERROR');
  assert.equal(mongo.orders.get(o.id).payment.state, 'failed');
  /* try again: same Razorpay order, now it works */
  const s2 = (await call('POST', '/api/payments/start', { orderId: o.id })).data;
  assert.equal(s2.razorpayOrderId, s.razorpayOrderId);
  const { answer } = payInCheckout(s.razorpayOrderId);
  assert.equal((await call('POST', '/api/payments/verify', { orderId: o.id, ...answer })).data.order.payment.paid, true);
  /* Razorpay's failure webhook for the first attempt arrives late */
  await hook('payment.failed', bad);
  const now = (await call('GET', `/api/orders/${o.id}`)).data.order;
  assert.equal(now.payment.paid, true); assert.equal(now.payment.state, 'paid');
  /* closing the Razorpay window without paying: nothing is recorded as paid */
  const { o: o2 } = await onlineOrder();
  const st = await call('GET', `/api/payments/status/${o2.id}`);
  assert.equal(st.data.order.payment.paid, false); assert.equal(st.data.order.payment.state, 'awaiting');
});

test('the webhook alone can mark an order paid (customer closed the page), and only with a valid signature', async () => {
  const { o, s } = await onlineOrder();
  const { p } = payInCheckout(s.razorpayOrderId);
  assert.equal((await hook('payment.captured', p, { secret: 'wrong-secret' })).status, 400);
  assert.equal((await hook('payment.captured', p, { raw: JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { ...p } } } }) + ' ' })).status, 200, 'signed exactly as sent');
  const unsigned = await call('POST', '/api/payments/razorpay/webhook', { event: 'payment.captured', payload: { payment: { entity: p } } }, null);
  assert.equal(unsigned.status, 400);
  const o2 = await onlineOrder();
  const { p: p2 } = payInCheckout(o2.s.razorpayOrderId);
  const h = await hook('payment.captured', p2);
  assert.equal(h.status, 200); assert.equal(h.data.outcome, 'paid'); assert.equal(h.data.orderId, o2.o.id);
  const got = (await call('GET', `/api/orders/${o2.o.id}`)).data.order.payment;
  assert.equal(got.paid, true); assert.equal(got.verifiedBy, 'webhook');
  /* an "authorized" payment is captured by the server for the exact amount */
  const o3 = await onlineOrder();
  const { p: p3 } = payInCheckout(o3.s.razorpayOrderId, 'authorized');
  assert.equal((await hook('payment.authorized', p3)).data.outcome, 'paid');
  assert.equal(rz.payments.get(p3.id).status, 'captured');
  /* other events and unknown orders are ignored with 200, so Razorpay does not keep re-sending them */
  assert.equal((await hook('refund.created', p3)).data.outcome, 'ignored');
  assert.equal((await hook('payment.captured', { ...p3, order_id: 'order_NotOurs123' })).data.outcome, 'unknown-order');
  /* and the status check finds a payment nobody told us about */
  const o4 = await onlineOrder();
  payInCheckout(o4.s.razorpayOrderId);
  assert.equal((await call('GET', `/api/payments/status/${o4.o.id}`)).data.order.payment.paid, true);
});

test('a customer cannot pay, verify or check another customer\'s order', async () => {
  const { o, s } = await onlineOrder(asha);
  const { answer } = payInCheckout(s.razorpayOrderId);
  assert.equal((await call('POST', '/api/payments/start', { orderId: o.id }, ravi)).status, 404);
  assert.equal((await call('POST', '/api/payments/verify', { orderId: o.id, ...answer }, ravi)).status, 404);
  assert.equal((await call('POST', '/api/payments/failed', { orderId: o.id, ...answer }, ravi)).status, 404);
  assert.equal((await call('GET', `/api/payments/status/${o.id}`, undefined, ravi)).status, 404);
  assert.equal((await call('POST', '/api/payments/start', { orderId: o.id }, null)).status, 401);
  /* Ravi's own order cannot be paid with Asha's payment either */
  const mine = await onlineOrder(ravi);
  assert.equal((await call('POST', '/api/payments/verify', { orderId: mine.o.id, ...answer }, ravi)).status, 400);
  assert.equal((await call('GET', `/api/orders/${o.id}`)).data.order.payment.paid, false);
});

test('owner cannot ship an unpaid online order; a paid one cannot be cancelled by the customer', async () => {
  await call('PUT', '/api/admin/products/7', { stock: 5 }, admin);
  const { o, s } = await onlineOrder(asha, [{ id: 7, qty: 2 }]);
  assert.equal(stockOf(7), 3);
  const up = await call('PUT', `/api/admin/orders/${o.id}/status`, { status: 'Confirmed' }, admin);
  assert.equal(up.status, 409); assert.equal(up.data.code, 'UNPAID');
  /* unpaid: the customer can cancel; Razorpay is asked first; stock comes back */
  const { o: o2 } = await onlineOrder(asha, [{ id: 7, qty: 1 }]);
  const c = await call('POST', `/api/orders/${o2.id}/cancel`, { reason: 'Changed my mind' });
  assert.equal(c.status, 200); assert.equal(c.data.order.status, 'Cancelled'); assert.equal(c.data.order.cancelled.refund, 0); assert.equal(stockOf(7), 3);
  /* the customer paid in Razorpay, but the page never told us: cancel finds the payment and refuses */
  payInCheckout(s.razorpayOrderId);
  const c2 = await call('POST', `/api/orders/${o.id}/cancel`, { reason: 'x' });
  assert.equal(c2.status, 409); assert.equal(c2.data.code, 'PAID');
  const now = (await call('GET', `/api/orders/${o.id}`)).data.order;
  assert.equal(now.payment.paid, true); assert.equal(now.status, 'Pending'); assert.equal(stockOf(7), 3);
  /* now the owner can confirm it */
  assert.equal((await call('PUT', `/api/admin/orders/${o.id}/status`, { status: 'Confirmed' }, admin)).status, 200);
});

test('if MongoDB is down, a payment is not marked paid anywhere; the next check finishes it', async () => {
  const { o, s } = await onlineOrder();
  const { answer } = payInCheckout(s.razorpayOrderId);
  records.fail = true;
  const v = await call('POST', '/api/payments/verify', { orderId: o.id, ...answer });
  records.fail = false;
  assert.equal(v.status, 503); assert.match(v.data.error, /Do not pay again/);
  assert.equal((await call('GET', `/api/orders/${o.id}`)).data.order.payment.paid, false);
  mongo.fail = true;
  assert.equal((await call('GET', `/api/payments/status/${o.id}`)).status, 503);
  mongo.fail = false;
  assert.equal(db.prepare('SELECT json_extract(payment, \'$.paid\') p FROM orders WHERE id = ?').get(o.id).p, 0, 'SQLite unchanged');
  const st = await call('GET', `/api/payments/status/${o.id}`);
  assert.equal(st.data.order.payment.paid, true); assert.equal(mongo.orders.get(o.id).payment.paid, true);
});

test('a second payment, or a payment after cancelling, is kept and flagged for a refund', async () => {
  const { o, s } = await onlineOrder();
  const first = payInCheckout(s.razorpayOrderId);
  await call('POST', '/api/payments/verify', { orderId: o.id, ...first.answer });
  const second = payInCheckout(s.razorpayOrderId);
  assert.equal((await hook('payment.captured', second.p)).data.outcome, 'duplicate');
  const got = (await call('GET', `/api/orders/${o.id}`)).data.order.payment;
  assert.equal(got.razorpayPaymentId, first.p.id, 'the first payment stays the one'); assert.deepEqual(got.duplicatePayments, [second.p.id]);
  assert.equal(records.get(second.p.id).outcome, 'duplicate-refund-needed');
  /* cancelled while the Razorpay window was still open, then paid */
  const x = await onlineOrder();
  await call('POST', `/api/orders/${x.o.id}/cancel`, { reason: 'Changed my mind' });
  const late = payInCheckout(x.s.razorpayOrderId);
  assert.equal((await hook('payment.captured', late.p)).data.outcome, 'refund-due');
  const xo = (await call('GET', `/api/orders/${x.o.id}`)).data.order;
  assert.equal(xo.status, 'Cancelled'); assert.equal(xo.payment.state, 'refund-due'); assert.equal(xo.cancelled.refund, xo.total);
});
