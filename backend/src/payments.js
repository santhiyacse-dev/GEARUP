/* Online payment with Razorpay (Step 6) — TEST MODE ONLY.

   The keys live in backend/.env and NEVER go to the browser (only the public key id does):
     RAZORPAY_KEY_ID          rzp_test_...   (a live key "rzp_live_..." is refused: online payment stays off)
     RAZORPAY_KEY_SECRET      the test key secret
     RAZORPAY_WEBHOOK_SECRET  the secret you typed when adding the webhook in the Razorpay Dashboard

   How a payment works:
   1. The customer places an order with UPI / card / net banking. The order is Pending and NOT paid.
   2. start():   the server creates a Razorpay order for the order's total (taken from the database, never the browser).
   3. The browser opens Razorpay Checkout. The customer pays there; card numbers never touch this server.
   4. verify():  the browser sends back Razorpay's answer. The server checks its signature with the key secret,
                 then asks Razorpay's API for the payment itself. Only a payment that Razorpay says is "captured",
                 for exactly the order's amount in INR, marks the order Paid.
   5. webhook(): Razorpay also tells the server directly (signed with the webhook secret), so the order is marked
                 Paid even if the customer closed the page.
   status() asks Razorpay again at any time (used by the confirmation page and before a cancel).

   Every payment attempt (successful, failed, duplicate) is saved in the MongoDB "payments" collection.
   The order's payment is saved in MongoDB FIRST and then in SQLite; if MongoDB is down nothing changes and the
   answer is 503 (Razorpay keeps the money safe and re-sends its webhook; the next status check finishes the job). */
const crypto = require('node:crypto');
const { mongoose, scrub } = require('./mongo');
const { tx } = require('./db');
const sync = require('./order-sync');

const LABELS = { upi: 'UPI', card: 'Card', net: 'Net banking' };
const PREFER = { upi: 'upi', card: 'card', net: 'netbanking' };

/* ---------- configuration (read from .env each time) ---------- */
function config() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const secret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim() || null;
  if (!keyId && !secret) return { enabled: false, why: 'Razorpay test keys are not set in backend/.env (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET).' };
  if (/^rzp_live_/i.test(keyId)) return { enabled: false, live: true, why: 'A LIVE Razorpay key is in backend/.env. Live payments are not allowed yet: use your TEST key (it starts with rzp_test_).' };
  if (!/^rzp_test_[A-Za-z0-9]{6,}$/.test(keyId)) return { enabled: false, why: 'RAZORPAY_KEY_ID in backend/.env must be a test key that starts with rzp_test_.' };
  if (secret.length < 8) return { enabled: false, why: 'RAZORPAY_KEY_SECRET is missing in backend/.env.' };
  if (!sync.configured()) return { enabled: false, why: 'Online payment needs MongoDB (MONGODB_URI in backend/.env), where payment records are kept.' };
  return { enabled: true, mode: 'test', keyId, secret, webhookSecret };
}
/* what may be shown in the server log or sent to the browser: never a secret */
const publicConfig = () => { const c = config(); return c.enabled ? { enabled: true, mode: 'test', webhook: !!c.webhookSecret } : { enabled: false, why: c.why }; };

/* ---------- signatures ---------- */
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest('hex');
function same(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8'), y = Buffer.from(String(b || ''), 'utf8');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}
/* Checkout's answer: HMAC-SHA256(our Razorpay order id + "|" + payment id, key secret) */
const checkoutSignatureOk = (secret, rzpOrderId, paymentId, signature) => same(hmac(secret, `${rzpOrderId}|${paymentId}`), signature);
/* Webhook: HMAC-SHA256(the raw request body exactly as received, webhook secret) */
const webhookSignatureOk = (secret, rawBody, signature) => !!secret && Buffer.isBuffer(rawBody) && same(hmac(secret, rawBody), signature);

/* ---------- Razorpay API client (tests put a fake one here) ---------- */
let testClient = null, realClient = null, realFor = null;
function client(cfg) {
  if (testClient) return testClient;
  if (!realClient || realFor !== cfg.keyId) {
    const Razorpay = require('razorpay');
    realClient = new Razorpay({ key_id: cfg.keyId, key_secret: cfg.secret }); realFor = cfg.keyId;
  }
  return realClient;
}
class PayError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }
async function rzp(fn, what) {
  try { return await fn(); }
  catch (e) {
    const why = (e && e.error && e.error.description) || (e && e.message) || String(e);
    console.warn(`Razorpay: ${what} failed (${scrub(why)})`);
    throw new PayError(502, 'We could not reach Razorpay just now. Nothing was charged twice. Please try again in a minute.', 'RAZORPAY');
  }
}

/* ---------- payment records in MongoDB ---------- */
let testRecords = null;   // tests: a Map instead of MongoDB
async function readRecord(id) {
  if (testRecords) return testRecords.get(id) || null;
  return require('./models').Payment.findById(id).lean();
}
async function writeRecord(rec) {
  if (testRecords) { if (testRecords.fail) throw new Error('fake MongoDB is down'); testRecords.set(rec._id, JSON.parse(JSON.stringify(rec))); return; }
  if (mongoose.connection.readyState !== 1) throw new Error('not connected');
  await require('./models').Payment.replaceOne({ _id: rec._id }, rec, { upsert: true });
}

/* waits (up to ~10 s) for its turn on this order, so the browser, the webhook and a cancel never change it at the same time */
async function myTurn(orderId, fn) {
  for (let i = 0; ; i++) {
    try { return await sync.oneAtATime(orderId, fn); }
    catch (e) { if (e.status !== 409 || !/being updated/.test(e.message) || i >= 50) throw e; await new Promise(r => setTimeout(r, 200)); }
  }
}

module.exports = db => {
  const O = require('./orders')(db);
  const S = {
    one: db.prepare('SELECT * FROM orders WHERE id = ?'),
    mine: db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?'),
    byRzp: db.prepare("SELECT id FROM orders WHERE json_extract(payment, '$.razorpayOrderId') = ?"),
    setPay: db.prepare('UPDATE orders SET payment = ? WHERE id = ?'),
    setPayCancel: db.prepare('UPDATE orders SET payment = ?, cancelled = ? WHERE id = ?')
  };
  const isOnline = o => o.payment && o.payment.method === 'online';

  /* the order's payment (and, rarely, its cancel note) changes: MongoDB first, then SQLite */
  async function savePayment(row, payment, cancelled) {
    try {
      await sync.saveFirst(db, row.id, doc => { doc.payment = payment; if (cancelled) doc.cancelled = cancelled; });
    } catch (e) {
      if (e.why) console.warn('MongoDB: payment update refused:', e.why);
      throw new PayError(503, 'Your payment could not be recorded in our database just now. Do not pay again: we check it with Razorpay automatically. Please refresh this page in a minute.', 'MONGO');
    }
    tx(db, () => cancelled ? S.setPayCancel.run(JSON.stringify(payment), JSON.stringify(cancelled), row.id) : S.setPay.run(JSON.stringify(payment), row.id));
  }

  /* one Razorpay payment attempt -> its record in MongoDB (written only when something changed) */
  async function record(o, p, outcome, how, event) {
    const old = await readRecord(p.id);
    const now = new Date().toISOString();
    const rec = {
      _id: p.id, orderId: o.id, userId: o.userId, razorpayOrderId: p.order_id || null,
      amount: Math.round(Number(p.amount) || 0) / 100, currency: p.currency || null,
      status: p.status || null, method: p.method || null,                     // never card numbers, e-mail or phone
      outcome, testMode: true,
      error: p.error_code ? { code: p.error_code, description: p.error_description || null, reason: p.error_reason || null, source: p.error_source || null, step: p.error_step || null } : null,
      checkedBy: [...new Set([...(old ? old.checkedBy : []), how])],
      events: [...(old ? old.events : []), ...(event ? [{ id: event.id || null, type: event.type, at: now }] : [])].slice(-30),
      createdAt: old ? old.createdAt : now, updatedAt: now
    };
    if (old && old.status === rec.status && old.outcome === rec.outcome && !event && old.checkedBy.length === rec.checkedBy.length) return old;
    try { await writeRecord(rec); }
    catch (e) { console.warn('MongoDB: payment record not saved:', scrub(e.message)); throw new PayError(503, 'Your payment could not be recorded in our database just now. Do not pay again: we check it with Razorpay automatically. Please refresh this page in a minute.', 'MONGO'); }
    return rec;
  }

  /* THE rule for marking an order Paid. p = a Razorpay payment, read from Razorpay's API or from a SIGNED webhook.
     how = 'checkout' | 'webhook' | 'status-check'. Safe to run any number of times for the same payment. */
  async function settle(orderId, p, how, event) {
    const cfg = config();
    return myTurn(orderId, async () => {
      let row = S.one.get(orderId);
      if (!row) return { outcome: 'unknown-order' };
      let o = { ...O.orderOut(row), userId: row.user_id };
      const pay = o.payment;
      if (!isOnline(o) || !pay.razorpayOrderId || p.order_id !== pay.razorpayOrderId) { await record(o, p, 'not-this-order', how, event); return { outcome: 'not-this-order' }; }
      if (event && event.id) { const old = await readRecord(p.id); if (old && old.events.some(e => e.id === event.id)) return { outcome: 'duplicate-event' }; }

      /* authorised but not captured yet: capture it (only for the exact amount) */
      if (p.status === 'authorized' && p.amount === o.total * 100 && p.currency === 'INR' && !pay.paid && o.status !== 'Cancelled') {
        const id = p.id;
        try { p = await client(cfg).payments.capture(id, p.amount, 'INR'); }
        catch { p = await rzp(() => client(cfg).payments.fetch(id), 'reading the payment'); }   // e.g. Razorpay captured it itself a moment ago
      }
      const rightAmount = p.amount === o.total * 100 && p.currency === 'INR';

      if (p.status === 'captured' && rightAmount) {
        if (pay.paid && pay.razorpayPaymentId === p.id) { await record(o, p, 'paid', how, event); return { outcome: 'already-paid' }; }
        if (pay.paid) {            /* a second successful payment for an order that is already paid: keep it, flag for refund */
          await record(o, p, 'duplicate-refund-needed', how, event);
          const dups = [...new Set([...(pay.duplicatePayments || []), p.id])];
          await savePayment(row, { ...pay, duplicatePayments: dups });
          console.warn(`Razorpay: order ${o.id} was paid twice (${p.id}). Refund it from the Razorpay Dashboard.`);
          return { outcome: 'duplicate' };
        }
        const paid = { ...pay, paid: true, state: 'paid', razorpayPaymentId: p.id, paidAt: new Date().toISOString(), paidWith: p.method || null, verifiedBy: how, lastError: null };
        if (o.status === 'Cancelled') {   /* paid after the order was cancelled: the money must go back */
          await record(o, p, 'paid-after-cancel-refund-needed', how, event);
          await savePayment(row, { ...paid, state: 'refund-due' }, { ...o.cancelled, refund: o.total });
          console.warn(`Razorpay: cancelled order ${o.id} was paid (${p.id}). Refund it from the Razorpay Dashboard.`);
          return { outcome: 'refund-due' };
        }
        await record(o, p, 'paid', how, event);
        await savePayment(row, paid);
        require('./notify')(db).paid(o.id);                // Step 7: tell the owner (once per order)
        return { outcome: 'paid' };
      }
      if (p.status === 'captured') {   /* never happens with a correct integration; never marked paid */
        await record(o, p, 'wrong-amount-not-paid', how, event);
        console.warn(`Razorpay: payment ${p.id} for order ${o.id} has the wrong amount; NOT marked paid.`);
        return { outcome: 'wrong-amount' };
      }
      if (p.status === 'failed') {
        await record(o, p, 'failed', how, event);
        if (!pay.paid && (pay.state !== 'failed' || !pay.lastError || pay.lastError.paymentId !== p.id)) {
          await savePayment(row, { ...pay, state: 'failed', lastError: { paymentId: p.id, code: p.error_code || null, description: p.error_description || 'The payment failed.', at: new Date().toISOString() } });
        }
        return { outcome: 'failed' };
      }
      await record(o, p, 'not-finished', how, event);   // created / authorized (amount mismatch) / refunded ...
      return { outcome: 'not-finished' };
    });
  }

  /* the customer's own online order, or a clear error */
  function ownOrder(uid, orderId) {
    const row = S.mine.get(String(orderId || ''), uid);
    if (!row) throw new PayError(404, 'Order not found.');
    return row;
  }
  function needConfig() {
    const cfg = config();
    if (!cfg.enabled) throw new PayError(503, 'Online payment is switched off on this server. ' + cfg.why, 'OFF');
    return cfg;
  }

  /* 2. a Razorpay order for this shop order (one per shop order; trying again re-uses it) */
  async function start(uid, orderId) {
    const cfg = needConfig();
    const row0 = ownOrder(uid, orderId);
    if (O.orderOut(row0).payment.razorpayOrderId) await status(uid, orderId).catch(() => {});   // maybe it was paid meanwhile
    return myTurn(row0.id, async () => {
      const row = S.one.get(row0.id), o = O.orderOut(row), pay = o.payment;
      if (!isOnline(o)) throw new PayError(409, 'This order is Cash on delivery. Pay when it arrives.', 'COD');
      if (pay.paid) throw new PayError(409, 'This order is already paid. You will not be charged again.', 'PAID');
      if (o.status === 'Cancelled') throw new PayError(409, 'This order was cancelled, so it cannot be paid.', 'CANCELLED');
      let rzpOrderId = pay.razorpayOrderId;
      if (rzpOrderId) {
        const ro = await rzp(() => client(cfg).orders.fetch(rzpOrderId), 'reading the order');
        if (ro.amount !== o.total * 100 || ro.currency !== 'INR' || ro.status === 'paid') rzpOrderId = null;   // never re-use a wrong or finished one
      }
      if (!rzpOrderId) {
        const ro = await rzp(() => client(cfg).orders.create({ amount: o.total * 100, currency: 'INR', receipt: o.id, notes: { orderId: o.id } }), 'creating the order');
        if (ro.amount !== o.total * 100 || ro.currency !== 'INR' || !/^order_/.test(ro.id)) throw new PayError(502, 'Razorpay returned an unexpected order. Nothing was charged.', 'RAZORPAY');
        rzpOrderId = ro.id;
        await savePayment(row, { ...pay, razorpayOrderId: rzpOrderId, state: pay.state === 'failed' ? 'failed' : 'awaiting' });
      }
      return {
        keyId: cfg.keyId, mode: 'test', razorpayOrderId: rzpOrderId, amount: o.total * 100, currency: 'INR', orderId: o.id,
        prefill: { name: (o.address && o.address.name) || '', contact: (o.address && o.address.phone) || '', method: PREFER[pay.via] || undefined }
      };
    });
  }

  /* 4. the browser's success answer from Razorpay Checkout */
  async function verify(uid, orderId, body) {
    const cfg = needConfig();
    const row = ownOrder(uid, orderId), pay = O.orderOut(row).payment;
    const paymentId = String((body && body.razorpay_payment_id) || ''), signature = String((body && body.razorpay_signature) || '');
    if (!isOnline({ payment: pay }) || !pay.razorpayOrderId) throw new PayError(409, 'This order has no online payment to check.');
    if (!/^pay_[A-Za-z0-9]{6,40}$/.test(paymentId) || !checkoutSignatureOk(cfg.secret, pay.razorpayOrderId, paymentId, signature)) {
      console.warn(`Razorpay: a payment answer for order ${row.id} had a wrong signature; NOT marked paid.`);
      throw new PayError(400, 'We could not verify this payment, so the order is NOT marked paid. If money left your account, it is checked with Razorpay automatically.', 'SIGNATURE');
    }
    const p = await rzp(() => client(cfg).payments.fetch(paymentId), 'reading the payment');   // ask Razorpay itself, do not trust the browser
    const r = await settle(row.id, p, 'checkout');
    return { outcome: r.outcome, order: O.orderOut(S.one.get(row.id)) };
  }

  /* the browser says a payment failed: ask Razorpay what really happened (nothing is decided from the browser's words) */
  async function failed(uid, orderId, body) {
    const cfg = needConfig();
    const row = ownOrder(uid, orderId), pay = O.orderOut(row).payment;
    const paymentId = String((body && body.razorpay_payment_id) || '');
    if (isOnline({ payment: pay }) && pay.razorpayOrderId && /^pay_[A-Za-z0-9]{6,40}$/.test(paymentId)) {
      const p = await rzp(() => client(cfg).payments.fetch(paymentId), 'reading the payment');
      if (p.order_id === pay.razorpayOrderId) await settle(row.id, p, 'checkout');
    }
    return { order: O.orderOut(S.one.get(row.id)) };
  }

  /* ask Razorpay about every payment attempt for this order (confirmation page, My orders, before a cancel) */
  async function status(uid, orderId) {
    const row = ownOrder(uid, orderId), pay = O.orderOut(row).payment;
    if (isOnline({ payment: pay }) && pay.razorpayOrderId && !pay.paid) {
      const cfg = needConfig();
      const list = await rzp(() => client(cfg).orders.fetchPayments(pay.razorpayOrderId), 'reading the payments');
      const items = [...((list && list.items) || [])].sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
      for (const p of items) if (['captured', 'authorized', 'failed'].includes(p.status)) await settle(row.id, p, 'status-check');
    }
    return { order: O.orderOut(S.one.get(row.id)) };
  }

  /* 5. Razorpay's webhook. Answers: 200 handled or ignored, 400 bad signature, 503 try again later (Razorpay retries) */
  async function webhook(rawBody, signature, eventId) {
    const cfg = config();
    if (!cfg.enabled || !cfg.webhookSecret) throw new PayError(503, 'Webhook is not set up on this server (RAZORPAY_WEBHOOK_SECRET).', 'OFF');
    if (!webhookSignatureOk(cfg.webhookSecret, rawBody, signature)) { console.warn('Razorpay webhook: wrong signature, ignored.'); throw new PayError(400, 'Invalid signature.', 'SIGNATURE'); }
    let ev; try { ev = JSON.parse(rawBody.toString('utf8')); } catch { throw new PayError(400, 'Body is not JSON.'); }
    const type = String(ev.event || '');
    const p = ev.payload && ev.payload.payment && ev.payload.payment.entity;
    if (!['payment.authorized', 'payment.captured', 'payment.failed', 'order.paid'].includes(type) || !p || !p.order_id) return { outcome: 'ignored', type };
    const hit = S.byRzp.get(p.order_id);
    if (!hit) return { outcome: 'unknown-order', type };
    const r = await settle(hit.id, p, 'webhook', { id: eventId ? String(eventId).slice(0, 80) : null, type });
    return { outcome: r.outcome, type, orderId: hit.id };
  }

  return { start, verify, failed, status, webhook, settle };
};

Object.assign(module.exports, {
  config, publicConfig, checkoutSignatureOk, webhookSignatureOk, hmac, PayError, LABELS,
  setTestClient: c => { testClient = c; }, setTestRecords: m => { testRecords = m; }
});
