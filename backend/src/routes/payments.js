/* Online payment routes (Step 6, Razorpay TEST MODE). See src/payments.js for the rules.
   GET  /api/payments/config               is online payment on? {enabled, mode}         (no secrets, ever)
   POST /api/payments/start    {orderId}   -> {keyId, razorpayOrderId, amount, currency}  signed-in customer, own order only
   POST /api/payments/verify   {orderId, razorpay_payment_id, razorpay_order_id, razorpay_signature}
   POST /api/payments/failed   {orderId, razorpay_payment_id}
   GET  /api/payments/status/:orderId      asks Razorpay again
   POST /api/payments/razorpay/webhook     called by Razorpay, checked with RAZORPAY_WEBHOOK_SECRET */
const express = require('express');
const { requireAuth } = require('../auth');
const P = require('../payments');

module.exports = db => {
  const r = express.Router();
  const pay = P(db);
  const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => (e.status ? res.status(e.status).json({ error: e.message, code: e.code }) : next(e)));

  r.get('/config', (req, res) => res.json(P.publicConfig()));

  /* Razorpay -> this server. The body was kept exactly as received (see app.js) so its signature can be checked. */
  r.post('/razorpay/webhook', wrap(async (req, res) => {
    const out = await pay.webhook(req.rawBody, req.get('x-razorpay-signature'), req.get('x-razorpay-event-id'));
    res.json({ ok: true, ...out });
  }));

  r.post('/start', requireAuth, wrap(async (req, res) => res.json(await pay.start(req.user.id, (req.body || {}).orderId))));
  r.post('/verify', requireAuth, wrap(async (req, res) => res.json(await pay.verify(req.user.id, (req.body || {}).orderId, req.body))));
  r.post('/failed', requireAuth, wrap(async (req, res) => res.json(await pay.failed(req.user.id, (req.body || {}).orderId, req.body))));
  r.get('/status/:orderId', requireAuth, wrap(async (req, res) => res.json(await pay.status(req.user.id, req.params.orderId))));

  return r;
};
