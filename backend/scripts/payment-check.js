/* Step 6 check against the REAL Razorpay TEST API and the REAL MongoDB Atlas. Never prints a key or secret.

   npm run payment:check
       1. checks backend/.env has Razorpay TEST keys (a live key is refused)
       2. places an online order on a temporary shop (separate test database "gearup_payment_check") and asks the
          real Razorpay test API to create the payment order for the server's total
       3. shows that a wrong signature is refused and nothing is marked paid
       4. sends the shop a webhook signed with YOUR webhook secret (exactly what Razorpay sends) and checks that the
          order is marked Paid and the payment record is saved in MongoDB. This is a pretend payment message: no money
          moves. A real test payment is made in the browser (see README).
       Everything it creates in MongoDB is deleted at the end. Razorpay test orders stay in your Test Mode dashboard.

   npm run payment:check -- --order VG-12345678
       read-only: shows that real order's payment in your shop database (MongoDB) next to what Razorpay says. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const wanted = (() => { const i = process.argv.indexOf('--order'); return i > 0 ? String(process.argv[i + 1] || '') : null; })();
if (!wanted) { process.env.MONGODB_DB = 'gearup_payment_check'; process.env.NODE_ENV = 'test'; process.env.JWT_SECRET = process.env.JWT_SECRET || 'payment-check-' + Math.random(); }
const { connectMongo, closeMongo, mongoose, scrub } = require('../src/mongo');
const P = require('../src/payments');

let failures = 0;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✖'} ${text}`); if (!ok) failures++; };
const rzpWhy = e => scrub((e && e.error && e.error.description) || (e && e.message) || String(e));

async function showOrder(id) {
  const cfg = P.config();
  await connectMongo();
  const M = require('../src/models');
  const o = await M.Order.findById(id).lean();
  if (!o) { console.log(`✖ Order ${id} is not in MongoDB database "${mongoose.connection.name}".`); failures++; return; }
  const p = o.payment || {};
  console.log(`Order ${id} in MongoDB ("${mongoose.connection.name}"):`);
  console.log(`  status ${o.status} · total ₹${o.total} · method ${p.method}${p.via ? ' (' + p.via + ')' : ''} · paid: ${p.paid} · payment state: ${p.state || '-'}`);
  if (p.razorpayOrderId) console.log(`  Razorpay order ${p.razorpayOrderId}${p.razorpayPaymentId ? ' · payment ' + p.razorpayPaymentId + ' · confirmed by ' + p.verifiedBy + ' at ' + p.paidAt : ''}`);
  if (p.lastError) console.log(`  last failure: ${p.lastError.description}`);
  const recs = await M.Payment.find({ orderId: id }).sort({ createdAt: 1 }).lean();
  console.log(`Payment records in MongoDB "payments": ${recs.length}`);
  for (const r of recs) console.log(`  ${r._id} · ${r.status} · ₹${r.amount} ${r.currency} · ${r.method || '-'} · outcome: ${r.outcome} · checked by: ${r.checkedBy.join(', ')}${r.error ? ' · error: ' + r.error.description : ''}`);
  if (!p.razorpayOrderId) return;
  if (!cfg.enabled) { console.log(`(Razorpay not asked: ${cfg.why})`); return; }
  const Razorpay = require('razorpay');
  const api = new Razorpay({ key_id: cfg.keyId, key_secret: cfg.secret });
  try {
    const list = await api.orders.fetchPayments(p.razorpayOrderId);
    console.log(`Razorpay (test mode) says, for ${p.razorpayOrderId}:`);
    for (const x of list.items) console.log(`  ${x.id} · ${x.status} · ₹${x.amount / 100} · ${x.method}${x.error_description ? ' · ' + x.error_description : ''}`);
    const captured = list.items.find(x => x.status === 'captured' && x.amount === o.total * 100);
    check(!!captured === !!p.paid, captured ? 'MongoDB says Paid, and Razorpay has a captured payment for the full amount' : `MongoDB says not paid, and Razorpay has no captured payment${p.paid ? ' (MISMATCH)' : ''}`);
    for (const x of list.items) check(recs.some(r => r._id === x.id) || x.status === 'created', `payment ${x.id} (${x.status}) has a record in MongoDB`);
  } catch (e) { console.log('✖ Could not ask Razorpay: ' + rzpWhy(e)); failures++; }
}

async function fullCheck() {
  const cfg = P.config();
  if (!process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_SECRET) { console.log('✖ ' + cfg.why + '\n  See "Razorpay test keys" in backend/README.md.'); failures++; return; }
  check(!/^rzp_live_/i.test(process.env.RAZORPAY_KEY_ID || ''), 'the key in backend/.env is NOT a live key');
  check(/^rzp_test_/.test(process.env.RAZORPAY_KEY_ID || ''), 'RAZORPAY_KEY_ID is a TEST key (rzp_test_…)');
  check(String(process.env.RAZORPAY_KEY_SECRET || '').trim().length >= 8, 'RAZORPAY_KEY_SECRET is set');
  check(!!cfg.webhookSecret || !!String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim(), 'RAZORPAY_WEBHOOK_SECRET is set');
  if (failures) return;

  const { openDb } = require('../src/db');
  const { createApp } = require('../src/app');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-pay-'));
  let server, db;
  try {
    await connectMongo();
    if (mongoose.connection.name !== 'gearup_payment_check') throw new Error('refusing to run: not the test database');
    const M = require('../src/models');
    check(P.config().enabled, 'online payment is ON in this server (test mode)');
    db = openDb(path.join(dir, 'shop.db'));
    const app = createApp(db);
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const seen = [];
    const call = async (method, p, body, tk, headers = {}) => {
      const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}), ...headers }, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
      const t = await res.text(); seen.push(t); let data; try { data = JSON.parse(t); } catch { data = t; }
      return { status: res.status, data };
    };
    const tk = (await call('POST', '/api/auth/register', { login: 'payment-test', password: 'pass1234' })).data.token;
    const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };

    const placed = await call('POST', '/api/orders', { checkoutKey: 'paycheck-' + crypto.randomUUID(), items: [{ id: 3, qty: 1, price: 1 }], total: 1, address: addr, payment: { method: 'upi', paid: true } }, tk);
    check(placed.status === 201, `online order placed: ${placed.data.order && placed.data.order.id}`);
    const o = placed.data.order;
    check(o.payment.paid === false && o.payment.state === 'awaiting', `it waits for payment (paid: ${o.payment.paid}, the browser's "paid: true" was ignored)`);

    const s = await call('POST', '/api/payments/start', { orderId: o.id }, tk);
    check(s.status === 200, s.status === 200 ? `the REAL Razorpay test API created ${s.data.razorpayOrderId}` : `Razorpay order NOT created: ${s.data.error}`);
    if (s.status !== 200) return;
    check(s.data.amount === o.total * 100, `amount ₹${s.data.amount / 100} = the server's total (the browser sent ₹1)`);
    const Razorpay = require('razorpay');
    const ro = await new Razorpay({ key_id: cfg.keyId, key_secret: cfg.secret }).orders.fetch(s.data.razorpayOrderId);
    check(ro.amount === o.total * 100 && ro.currency === 'INR' && ro.receipt === o.id, `Razorpay has it: ₹${ro.amount / 100} ${ro.currency}, receipt ${ro.receipt}, status "${ro.status}"`);
    check(!JSON.stringify(s.data).includes(cfg.secret), 'the browser got the key id only, never the secret');

    const st = await call('GET', `/api/payments/status/${o.id}`, undefined, tk);
    check(st.data.order.payment.paid === false, 'asked Razorpay: no payment yet, so still NOT paid');

    const fakeAnswer = { orderId: o.id, razorpay_order_id: s.data.razorpayOrderId, razorpay_payment_id: 'pay_FAKE12345678', razorpay_signature: 'f'.repeat(64) };
    const bad = await call('POST', '/api/payments/verify', fakeAnswer, tk);
    check(bad.status === 400, `a made-up "payment successful" answer is refused (${bad.status}: wrong signature)`);
    const badHook = await call('POST', '/api/payments/razorpay/webhook', JSON.stringify({ event: 'payment.captured' }), null, { 'x-razorpay-signature': 'f'.repeat(64) });
    check(badHook.status === 400, 'a webhook with a wrong signature is refused');

    /* a webhook exactly as Razorpay would send it, signed with YOUR webhook secret */
    const pid = 'pay_Check' + crypto.randomBytes(5).toString('hex');
    const entity = { id: pid, entity: 'payment', order_id: s.data.razorpayOrderId, amount: o.total * 100, currency: 'INR', status: 'captured', method: 'upi', created_at: Math.floor(Date.now() / 1000) };
    const body = JSON.stringify({ entity: 'event', event: 'payment.captured', payload: { payment: { entity } } });
    const sig = crypto.createHmac('sha256', cfg.webhookSecret).update(body).digest('hex');
    const hook = await call('POST', '/api/payments/razorpay/webhook', body, null, { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_check_1' });
    check(hook.status === 200 && hook.data.outcome === 'paid', `a correctly signed webhook marks the order Paid (${hook.status} ${hook.data.outcome || hook.data.error})`);
    const again = await call('POST', '/api/payments/razorpay/webhook', body, null, { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_check_1' });
    check(again.data.outcome === 'duplicate-event', 'the same webhook again is ignored (no double payment)');

    const mo = await M.Order.findById(o.id).lean();
    check(mo && mo.payment.paid === true && mo.payment.razorpayPaymentId === pid && mo.status === 'Pending', `MongoDB order: paid ${mo && mo.payment.paid}, payment ${mo && mo.payment.razorpayPaymentId}, status ${mo && mo.status}`);
    const rec = await M.Payment.findById(pid).lean();
    check(rec && rec.orderId === o.id && rec.status === 'captured' && rec.outcome === 'paid' && rec.amount === o.total, `MongoDB payment record: ${rec && `${rec._id} · ${rec.status} · ₹${rec.amount} · outcome ${rec.outcome} · checked by ${rec.checkedBy.join(', ')}`}`);
    check(rec && rec.events.length === 1, 'the webhook event is stored once');
    check(!seen.some(t => t.includes(cfg.secret) || t.includes(cfg.webhookSecret)), 'no answer from the server contained a secret');
  } catch (e) {
    console.error('✖ ' + scrub(e.message)); failures++;
  } finally {
    if (server) server.close();
    if (db) db.close();
    try { if (mongoose.connection.name === 'gearup_payment_check') for (const c of await mongoose.connection.db.listCollections().toArray()) await mongoose.connection.db.dropCollection(c.name); }
    catch (e) { console.warn('Could not clean up the test database: ' + scrub(e.message)); }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  try { wanted ? await showOrder(wanted) : await fullCheck(); }
  catch (e) { console.error('✖ ' + scrub(e.message)); failures++; }
  await closeMongo().catch(() => {});
  if (!wanted) console.log(failures ? `\n✖ ${failures} check(s) failed.` : '\nStep 6 works with the Razorpay TEST API and MongoDB Atlas. (Test data deleted.)');
  process.exitCode = failures ? 1 : 0;
})();
