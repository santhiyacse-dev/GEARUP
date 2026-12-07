/* Signed-in shopper's data. Every route here needs "Authorization: Bearer <token>".
   GET  /api/state                     everything at once (used by the website after sign-in)
   GET/PUT        /api/cart             PUT replaces the whole cart  {items:{"id~m~c~d":qty}}
   POST           /api/cart             add one line                 {id,qty,opt:{m,c,d}}
   DELETE         /api/cart/:key        remove one line
   GET/PUT        /api/wishlist         PUT replaces                 {ids:[1,2]}
   POST           /api/wishlist/:id     toggle one product
   GET/PUT        /api/profile
   GET/PUT        /api/addresses        PUT replaces                 {addresses:[...]}
   POST           /api/addresses        add or update one
   DELETE         /api/addresses/:id
   GET            /api/orders           order history, newest first
   GET            /api/orders/:id
   POST           /api/checkout/quote   {items} -> the server's prices, stock and totals (nothing is saved)
   POST           /api/orders           place an order {checkoutKey, items, address, payment, clearCart}:
                                        prices and totals from the server, stock checked, saved in MongoDB, status Pending, not paid
   POST           /api/orders/:id/cancel  {reason}   (only while Pending, Confirmed or Processing)
   POST           /api/orders/:id/rate    {stars,comment} */
const express = require('express');
const C = require('../catalog');
const { tx } = require('../db');
const { requireAuth } = require('../auth');

const crypto = require('node:crypto');
const CK = require('../checkout');
const ADDR_FIELDS = ['id', 'name', 'phone', 'pin', 'city', 'line1', 'area', 'mark', 'state', 'type'];
const PROFILE_FIELDS = ['name', 'email', 'phone', 'num', 'addr', 'city', 'sport', 'shoe', 'bio'];

const json = s => { try { return s == null ? null : JSON.parse(s); } catch { return null; } };
const clip = (v, n = 200) => String(v == null ? '' : v).slice(0, n);
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o && o[k] != null).map(k => [k, clip(o[k])]));

const { canCancel, paidOnline } = require('../orders');
const sync = require('../order-sync');
/* async routes: a refused MongoDB save (503) or "busy" (409) becomes a clear answer; anything else goes to the error handler */
const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => (e.status ? res.status(e.status).json({ error: e.message }) : next(e)));

/* "12~0~1~2" -> {id:12,o:{m:0,c:1,d:2}} if the product exists and is still sold */
function parseKey(k) {
  const a = String(k).split('~').map(Number);
  const p = C.byId(a[0]);
  if (!p || p.retired) return null;
  const o = C.cleanOpt(p, { m: a[1], c: a[2], d: a[3] });
  return { p, key: [p.id, o.m, o.c, o.d].join('~') };
}
const okQty = q => Number.isInteger(q) && q >= 1 && q <= 20;

module.exports = db => {
  const r = express.Router();
  r.use(requireAuth);
  /* cart, wishlist, profile and address changes are copied to the customer's record in MongoDB */
  r.use((req, res, next) => {
    if (req.method !== 'GET' && /^\/(cart|wishlist|profile|addresses)\b/.test(req.path)) res.on('finish', () => { if (res.statusCode < 400) sync.copyUserSoon(db, req.user.id); });
    next();
  });
  const O = require('../orders')(db);
  const pay = require('../payments')(db);
  const notify = require('../notify')(db);

  const S = {
    cart: db.prepare('SELECT item_key, qty FROM cart_items WHERE user_id = ?'),
    cartDel: db.prepare('DELETE FROM cart_items WHERE user_id = ?'),
    cartDelOne: db.prepare('DELETE FROM cart_items WHERE user_id = ? AND item_key = ?'),
    cartPut: db.prepare('INSERT INTO cart_items (user_id, item_key, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item_key) DO UPDATE SET qty = excluded.qty'),
    cartAdd: db.prepare('INSERT INTO cart_items (user_id, item_key, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item_key) DO UPDATE SET qty = MIN(20, qty + excluded.qty)'),
    wish: db.prepare('SELECT product_id FROM wishlist WHERE user_id = ? ORDER BY added_at, rowid'),
    wishDel: db.prepare('DELETE FROM wishlist WHERE user_id = ?'),
    wishDelOne: db.prepare('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?'),
    wishAdd: db.prepare('INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (?, ?)'),
    wishHas: db.prepare('SELECT 1 FROM wishlist WHERE user_id = ? AND product_id = ?'),
    prof: db.prepare('SELECT data FROM profiles WHERE user_id = ?'),
    profPut: db.prepare('INSERT INTO profiles (user_id, data) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data'),
    addr: db.prepare('SELECT data FROM addresses WHERE user_id = ? ORDER BY pos'),
    addrDel: db.prepare('DELETE FROM addresses WHERE user_id = ?'),
    addrDelOne: db.prepare('DELETE FROM addresses WHERE user_id = ? AND id = ?'),
    addrPut: db.prepare('INSERT INTO addresses (id, user_id, pos, data) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, pos = excluded.pos'),
    orders: db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, rowid DESC'),
    order: db.prepare('SELECT * FROM orders WHERE user_id = ? AND id = ?'),
    orderAny: db.prepare('SELECT 1 FROM orders WHERE id = ?'),
    items: db.prepare('SELECT product_id, qty, price, opt FROM order_items WHERE order_id = ? ORDER BY rowid'),
    orderInsKey: db.prepare("INSERT INTO orders (id, user_id, created_at, sub, ship, total, address, payment, status, checkout_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)"),
    byKey: db.prepare('SELECT * FROM orders WHERE user_id = ? AND checkout_key = ?'),
    orderDel: db.prepare('DELETE FROM orders WHERE id = ? AND user_id = ?'),
    itemIns: db.prepare('INSERT INTO order_items (order_id, product_id, qty, price, opt) VALUES (?, ?, ?, ?, ?)'),
    cancel: db.prepare("UPDATE orders SET cancelled = ?, status = 'Cancelled' WHERE id = ? AND user_id = ?"),
    rate: db.prepare('UPDATE orders SET rating = ? WHERE id = ? AND user_id = ?')
  };

  /* readers in the same shape the website keeps in localStorage */
  const getCart = uid => Object.fromEntries(S.cart.all(uid).map(x => [x.item_key, x.qty]));
  const getWish = uid => S.wish.all(uid).map(x => x.product_id);
  const getProfile = uid => json((S.prof.get(uid) || {}).data) || {};
  const getAddresses = uid => S.addr.all(uid).map(x => json(x.data)).filter(Boolean);
  const orderOut = O.orderOut;
  const getOrders = uid => S.orders.all(uid).map(orderOut);

  r.get('/state', (req, res) => {
    const u = req.user.id;
    res.json({ cart: getCart(u), wishlist: getWish(u), orders: getOrders(u), profile: getProfile(u), addresses: getAddresses(u) });
  });

  /* ---- cart ---- */
  r.get('/cart', (req, res) => {
    const cart = getCart(req.user.id);
    const lines = Object.entries(cart).map(([k, qty]) => { const x = parseKey(k); return x && { key: k, qty, product: C.view(x.p) }; }).filter(Boolean);
    const sub = lines.reduce((s, l) => s + l.product.price * l.qty, 0);
    const ship = sub === 0 || sub >= C.FREE_SHIP ? 0 : C.SHIP_FEE;
    res.json({ items: cart, lines, sub, ship, total: sub + ship });
  });
  r.put('/cart', (req, res) => {
    const items = (req.body && req.body.items) || {};
    if (typeof items !== 'object' || Array.isArray(items)) return res.status(400).json({ error: 'items must be an object of key: quantity.' });
    const clean = {};
    for (const [k, q] of Object.entries(items).slice(0, 100)) { const x = parseKey(k); if (x && okQty(Number(q))) clean[x.key] = Number(q); }
    tx(db, () => { S.cartDel.run(req.user.id); for (const [k, q] of Object.entries(clean)) S.cartPut.run(req.user.id, k, q); });
    res.json({ items: getCart(req.user.id) });
  });
  r.post('/cart', (req, res) => {
    const b = req.body || {}, p = C.byId(b.id), qty = Number(b.qty || 1);
    if (!p || p.retired) return res.status(404).json({ error: 'Product not found.' });
    if (!okQty(qty)) return res.status(400).json({ error: 'Quantity must be 1 to 20.' });
    const o = C.cleanOpt(p, b.opt);
    S.cartAdd.run(req.user.id, [p.id, o.m, o.c, o.d].join('~'), qty);
    res.status(201).json({ items: getCart(req.user.id) });
  });
  r.delete('/cart/:key', (req, res) => { S.cartDelOne.run(req.user.id, req.params.key); res.json({ items: getCart(req.user.id) }); });

  /* ---- wishlist ---- */
  r.get('/wishlist', (req, res) => {
    const ids = getWish(req.user.id);
    res.json({ ids, products: ids.map(C.byId).filter(Boolean).map(C.view) });
  });
  r.put('/wishlist', (req, res) => {
    const ids = [...new Set(((req.body && req.body.ids) || []).map(Number))].filter(id => C.byId(id)).slice(0, 200);
    tx(db, () => { S.wishDel.run(req.user.id); ids.forEach(id => S.wishAdd.run(req.user.id, id)); });
    res.json({ ids: getWish(req.user.id) });
  });
  r.post('/wishlist/:id', (req, res) => {
    const p = C.byId(req.params.id);
    if (!p) return res.status(404).json({ error: 'Product not found.' });
    const had = !!S.wishHas.get(req.user.id, p.id);
    had ? S.wishDelOne.run(req.user.id, p.id) : S.wishAdd.run(req.user.id, p.id);
    res.json({ inWishlist: !had, ids: getWish(req.user.id) });
  });

  /* ---- profile ---- */
  r.get('/profile', (req, res) => res.json({ profile: getProfile(req.user.id) }));
  r.put('/profile', (req, res) => {
    const p = pick(req.body && (req.body.profile || req.body), PROFILE_FIELDS);
    S.profPut.run(req.user.id, JSON.stringify(p));
    res.json({ profile: p });
  });

  /* ---- addresses ---- */
  const cleanAddr = a => { const x = pick(a, ADDR_FIELDS); x.id = clip(x.id || 'A' + Date.now() + Math.floor(Math.random() * 1000), 40); return x; };
  r.get('/addresses', (req, res) => res.json({ addresses: getAddresses(req.user.id) }));
  r.put('/addresses', (req, res) => {
    const list = ((req.body && req.body.addresses) || []).slice(0, 20).map(cleanAddr);
    tx(db, () => { S.addrDel.run(req.user.id); list.forEach((a, i) => S.addrPut.run(a.id, req.user.id, i, JSON.stringify(a))); });
    res.json({ addresses: getAddresses(req.user.id) });
  });
  r.post('/addresses', (req, res) => {
    const a = cleanAddr(req.body || {});
    if (!a.name || !a.phone || !a.pin || !a.line1) return res.status(400).json({ error: 'Name, mobile number, pincode and address are required.' });
    S.addrPut.run(a.id, req.user.id, -Date.now() % 1e9, JSON.stringify(a));
    res.status(201).json({ address: a, addresses: getAddresses(req.user.id) });
  });
  r.delete('/addresses/:id', (req, res) => { S.addrDelOne.run(req.user.id, req.params.id); res.json({ addresses: getAddresses(req.user.id) }); });

  /* ---- orders ---- */
  r.get('/orders', (req, res) => res.json({ orders: getOrders(req.user.id) }));
  r.get('/orders/:id', (req, res) => {
    const row = S.order.get(req.user.id, req.params.id);
    if (!row) return res.status(404).json({ error: 'Order not found.' });
    res.json({ order: orderOut(row) });
  });

  /* ---- checkout (Step 5) ---- */
  /* the review step: the server's prices, stock and totals for these items. Nothing is saved. */
  r.post('/checkout/quote', (req, res) => {
    const q = CK.quote((req.body || {}).items);
    if (q.error) return res.status(q.code === 'GONE' ? 409 : 400).json({ error: q.error, code: q.code || 'ITEMS', productId: q.productId });
    res.json(q.view);
  });

  /* place an order. Body: {checkoutKey, items:[{id,qty,opt}], address, payment:{method}, clearCart}
     - prices, totals and stock come from the server; any price or total sent by the browser is ignored
     - the same checkoutKey twice returns the first order instead of making a second one
     - the order is saved in SQLite (stock is taken there) and in MongoDB; if MongoDB refuses it, the order is undone
     - the new order is Pending and NOT paid. payment.method "upi" / "card" / "net" makes an online order that waits for
       Razorpay (routes/payments.js); only a payment confirmed by Razorpay marks it paid (Step 6) */
  r.post('/orders', wrap(async (req, res) => {
    const b = req.body || {}, uid = req.user.id;
    if (!CK.okKey(b.checkoutKey)) return res.status(400).json({ error: 'Please reload the checkout page and try again.', code: 'KEY' });
    const again = S.byKey.get(uid, b.checkoutKey);
    if (again) return res.status(200).json({ order: orderOut(again), duplicate: true });

    await sync.oneAtATime('checkout:' + uid, async () => {
      const dup = S.byKey.get(uid, b.checkoutKey);                       // checked again inside the lock
      if (dup) return res.status(200).json({ order: orderOut(dup), duplicate: true });
      const q = CK.quote(b.items);
      if (q.error) return res.status(q.code === 'GONE' ? 409 : 400).json({ error: q.error, code: q.code || 'ITEMS', productId: q.productId });
      if (q.problems.length) { const p = q.problems[0]; return res.status(409).json({ error: p.message, code: 'STOCK', productId: p.productId, stock: p.stock, quote: q.view }); }
      const a = CK.checkAddress(b.address);
      if (a.error) return res.status(400).json({ error: a.error, code: 'ADDRESS', field: a.field });
      const pay = CK.checkPayment(b.payment);
      if (pay.error) return res.status(400).json({ error: pay.error, code: 'PAYMENT' });

      let id;
      do { id = 'VG-' + String(crypto.randomInt(0, 1e8)).padStart(8, '0'); } while (S.orderAny.get(id));
      const date = new Date().toISOString(), v = q.view;
      try {
        tx(db, () => {
          S.orderInsKey.run(id, uid, date, v.sub, v.ship, v.total, JSON.stringify(a.address), JSON.stringify(pay.payment), b.checkoutKey);
          for (const l of q.lines) S.itemIns.run(id, l.p.id, l.qty, l.p.price, JSON.stringify(l.opt));
          O.addEvent(id, 'Pending', date, 'customer', 'Order placed');      // every new order starts as Pending
          O.takeStock([...q.perProduct].map(([p, qty]) => ({ id: p.id, qty })));
        });
      } catch (e) {
        if (e.code !== 'STOCK') throw e;
        /* sold out a moment ago (e.g. another customer bought the last one): nothing was saved; say so clearly */
        C.reload();
        const fresh = CK.quote(b.items), p = fresh.problems && fresh.problems[0];
        const name = (C.byId(e.productId) || {}).name || 'A product in your order';
        return res.status(409).json({ error: p ? p.message : `${name} has only ${e.stock} left. Please change the quantity.`, code: 'STOCK', productId: e.productId, stock: e.stock, quote: fresh.view });
      }
      try {
        await sync.createInMongo(db, id);
      } catch (e) {
        /* MongoDB did not save it: undo the order completely (stock goes back) */
        tx(db, () => { O.returnStock(orderOut(S.order.get(uid, id))); S.orderDel.run(id, uid); });
        C.reload();
        throw e;
      }
      if (b.clearCart) { S.cartDel.run(uid); sync.copyUserSoon(db, uid, 0); }
      C.reload();
      notify.newOrder(id);                                                   // Step 7: dashboard + e-mail to the owner, once
      sync.copyProducts(db, [...q.perProduct.keys()].map(p => p.id));        // Step 8: new stock levels in MongoDB too
      res.status(201).json({ order: orderOut(S.order.get(uid, id)) });
    });
  }));

  /* cancelling is a delivery update: saved in MongoDB first, then in SQLite */
  r.post('/orders/:id/cancel', wrap(async (req, res) => {
    const row = S.order.get(req.user.id, req.params.id);
    if (!row) return res.status(404).json({ error: 'Order not found.' });
    /* an online order that is not paid yet: first ask Razorpay whether a payment went through meanwhile */
    const p0 = orderOut(row).payment;
    if (p0 && p0.method === 'online' && p0.razorpayOrderId && !p0.paid) await pay.status(req.user.id, row.id);
    await sync.oneAtATime(row.id, async () => {
      const o = orderOut(S.order.get(req.user.id, row.id));
      if (paidOnline(o) && o.status !== 'Cancelled') return res.status(409).json({ error: 'This order is already paid online. To cancel it, please contact us and we will refund you.', code: 'PAID' });
      if (!canCancel(o)) return res.status(409).json({ error: `This order is ${o.status.toLowerCase()} and can no longer be cancelled.` });
      const at = new Date().toISOString();
      const c = { date: at, reason: clip((req.body || {}).reason, 300), refund: o.payment && o.payment.paid ? o.total : 0 };
      const event = { status: 'Cancelled', at, by: 'customer', note: c.reason };
      await sync.saveFirst(db, row.id, doc => { doc.status = 'Cancelled'; doc.cancelled = c; doc.history.push(event); });
      tx(db, () => {
        S.cancel.run(JSON.stringify(c), row.id, req.user.id);
        O.returnStock(o);
        O.addEvent(row.id, event.status, event.at, event.by, event.note);
      });
      C.reload();
      sync.copyProducts(db, o.items.map(i => i.id));
      res.json({ order: orderOut(S.order.get(req.user.id, row.id)) });
    });
  }));

  r.post('/orders/:id/rate', wrap(async (req, res) => {
    const row = S.order.get(req.user.id, req.params.id);
    if (!row) return res.status(404).json({ error: 'Order not found.' });
    const stars = Number((req.body || {}).stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return res.status(400).json({ error: 'Stars must be 1 to 5.' });
    const rt = { stars, comment: clip(req.body.comment, 500), date: new Date().toISOString() };
    S.rate.run(JSON.stringify(rt), row.id, req.user.id);
    await sync.copyAfter(db, row.id);
    res.json({ order: orderOut(S.order.get(req.user.id, row.id)) });
  }));

  return r;
};
