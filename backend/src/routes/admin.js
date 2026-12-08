/* Admin API for the store dashboard (dashboard.html). Every route needs an owner account
   (made only from the terminal with: npm run create-admin). All numbers come from the database.

   Step 8: orders and sales are read from MongoDB when it is connected (the answer's "source" says which database);
   product changes are saved in MongoDB too.
   GET    /api/admin/stats              sales: verified sales, new / pending / delivered orders, products, by category, last 30 days
   GET    /api/admin/notifications      new-order and payment notifications (Step 7), with the number not seen yet
   POST   /api/admin/notifications/seen {all: true} or {ids: [...]}
   GET    /api/admin/meta               lists for the forms: categories, product types, statuses
   GET    /api/admin/products           every product (also removed ones) with stock and units sold
   POST   /api/admin/products           add a product
   PUT    /api/admin/products/:id       change a product (name, prices, stock, category, ... or active: true to restore)
   DELETE /api/admin/products/:id       remove a product from the store (kept for old orders)
   GET    /api/admin/orders             every customer's orders, newest first   ?status=Shipped
   PUT    /api/admin/orders/:id/status  {status, courier, trackingNumber, note}
          status: Pending | Confirmed | Processing | Shipped | Out for Delivery | Delivered | Cancelled
          (forward only; Shipped and Out for Delivery need a courier and tracking number; saved in MongoDB first) */
const express = require('express');
const C = require('../catalog');
const { tx } = require('../db');
const { requireAdmin } = require('../auth');

const TAGS = ['New', 'Budget pick', 'Sale', 'Bestseller'];
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

module.exports = db => {
  const r = express.Router();
  r.use(requireAdmin);
  const O = require('../orders')(db);
  const sync = require('../order-sync');

  const notify = require('../notify')(db);
  const { mongoose } = require('../mongo');

  /* ---------- where the dashboard reads from (Step 8) ----------
     MongoDB when it is connected (every order is saved there first), otherwise the SQLite copy. The answer says which. */
  const useMongo = () => !!process.env.MONGODB_URI && mongoose.connection.readyState === 1;
  const itemName = i => ({ ...i, name: (C.byId(i.id) || {}).name || 'Product ' + i.id });
  /* a MongoDB order -> exactly the shape the SQLite reader gives */
  function fromDoc(d, users) {
    const o = { id: d._id, date: d.createdAt, sub: d.sub, ship: d.ship, total: d.total, address: d.address ?? null, payment: d.payment,
      items: (d.items || []).map(i => ({ id: i.productId, qty: i.qty, price: i.price, opt: i.opt || { m: 0, c: 0, d: 0 } })) };
    if (d.cancelled) o.cancelled = d.cancelled;
    if (d.rating) o.rating = d.rating;
    o.status = O.statusOf({ cancelled: o.cancelled, status: d.status });
    o.delivery = { courier: d.courier || null, trackingNumber: d.trackingNumber || null, history: (d.history || []).map(e => ({ status: e.status, at: e.at, by: e.by, note: e.note })) };
    const u = users.get(d.userId) || {};
    o.customer = { id: d.userId, name: u.name || 'Customer #' + d.userId, email: u.email || null };
    o.items = o.items.map(itemName);
    return o;
  }
  async function loadAll() {
    if (useMongo()) {
      const M = require('../models');
      const [docs, users, products, removed] = await Promise.all([
        M.Order.find().sort({ createdAt: -1, _id: -1 }).lean(),
        M.User.find({}, { name: 1, email: 1, isAdmin: 1 }).lean(),
        M.Product.countDocuments({ active: true }), M.Product.countDocuments({ active: false })]);
      const map = new Map(users.map(u => [u._id, u]));
      return { source: 'MongoDB', orders: docs.map(d => fromDoc(d, map)), customers: users.filter(u => !u.isAdmin).length, products: { total: products, removed } };
    }
    const rows = C.liveRows();
    return {
      source: process.env.MONGODB_URI ? 'SQLite (MongoDB is not connected right now)' : 'SQLite',
      orders: allOrders.all().map(withCustomer),
      customers: db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 0').get().n,   // owners are not customers
      products: { total: rows.filter(p => p.active).length, removed: rows.filter(p => !p.active).length }
    };
  }
  /* money actually received: online payments confirmed by Razorpay, and cash orders that were delivered (cash collected) */
  const verifiedOnline = o => !o.cancelled && o.payment && o.payment.method === 'online' && o.payment.paid;
  const verifiedCash = o => !o.cancelled && o.payment && o.payment.method !== 'online' && o.status === 'Delivered';

  /* ---------- sales ---------- */
  r.get('/stats', async (req, res, next) => {
    try {
      const all = await loadAll(), list = all.orders, live = list.filter(o => !o.cancelled);
      const sum = (a, f = o => o.total) => a.reduce((s, o) => s + f(o), 0);
      const units = sum(live, o => o.items.reduce((s, i) => s + i.qty, 0));
      const rated = list.filter(o => o.rating && o.rating.stars);
      const perProduct = new Map();
      for (const o of live) for (const i of o.items) { const x = perProduct.get(i.id) || { id: i.id, units: 0, revenue: 0 }; x.units += i.qty; x.revenue += i.qty * i.price; perProduct.set(i.id, x); }
      const items = [...perProduct.values()];
      const byCat = {};
      for (const it of items) { const p = C.byId(it.id); if (!p) continue; const c = byCat[p.cat] || (byCat[p.cat] = { category: p.cat, units: 0, revenue: 0 }); c.units += it.units; c.revenue += it.revenue; }
      const since = new Date(Date.now() - 30 * 864e5).toISOString(), days = {};
      for (const o of live) if (o.date >= since) { const d = days[o.date.slice(0, 10)] || (days[o.date.slice(0, 10)] = { day: o.date.slice(0, 10), orders: 0, revenue: 0 }); d.orders++; d.revenue += o.total; }
      const methods = {};
      for (const o of live) { const m = (o.payment && o.payment.method) || 'cod'; methods[m] = (methods[m] || 0) + 1; }
      const statuses = {};
      for (const o of list) statuses[o.status] = (statuses[o.status] || 0) + 1;
      const online = live.filter(verifiedOnline), cash = live.filter(verifiedCash), waiting = live.filter(o => !verifiedOnline(o) && !verifiedCash(o));
      const refundsDue = list.filter(o => o.cancelled && o.cancelled.refund > 0);
      const rows = C.liveRows().filter(p => p.active && p.stock !== null && !p.soon);   // Coming Soon products are not stock alerts
      const n = notify.summary(1);
      res.json({
        source: all.source,
        orders: live.length, totalOrders: list.length, revenue: sum(live), averageOrder: live.length ? Math.round(sum(live) / live.length) : 0, cancelledOrders: list.length - live.length,
        newOrders: n.newOrders, pendingOrders: statuses.Pending || 0, deliveredOrders: statuses.Delivered || 0,
        verifiedSales: { total: sum(online) + sum(cash), orders: online.length + cash.length, online: { total: sum(online), orders: online.length }, cashDelivered: { total: sum(cash), orders: cash.length } },
        notYetPaid: { total: sum(waiting), orders: waiting.length },
        refundsDue: { total: sum(refundsDue, o => o.cancelled.refund), orders: refundsDue.length },
        products: { ...all.products, lowStock: rows.filter(p => p.stock > 0 && p.stock <= 5).length, outOfStock: rows.filter(p => p.stock === 0).length },
        customers: all.customers, buyers: new Set(live.map(o => o.customer.id)).size, unitsSold: units,
        averageRating: rated.length ? Math.round(sum(rated, o => o.rating.stars) / rated.length * 10) / 10 : null, ratings: rated.length,
        byCategory: Object.values(byCat).sort((a, b) => b.revenue - a.revenue),
        topProducts: items.sort((a, b) => b.revenue - a.revenue).slice(0, 10).map(itemName),
        last30Days: Object.values(days).sort((a, b) => a.day.localeCompare(b.day)),
        payments: Object.entries(methods).map(([method, orders]) => ({ method, orders })), statuses,
        lowStock: rows.filter(p => p.stock <= 5).map(p => ({ id: p.id, name: p.name, stock: p.stock }))
      });
    } catch (e) { next(e); }
  });

  /* ---------- notifications (Step 7) ---------- */
  r.get('/notifications', (req, res) => res.json(notify.summary(req.query.limit)));
  r.post('/notifications/seen', async (req, res) => {
    const b = req.body || {};
    res.json(await notify.markSeen(b.all ? 'all' : Array.isArray(b.ids) ? b.ids : []));
  });

  /* ---------- lists for the forms ---------- */
  r.get('/meta', (req, res) => {
    const types = Object.entries(C.VG.typeOf).filter(([key]) => key !== 'gen').map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
    const subs = {};
    for (const p of C.liveRows()) (subs[p.cat] = subs[p.cat] || new Set()).add(p.sub);
    res.json({
      categories: C.CATS, types, tags: TAGS, statuses: O.STATUSES, brands: C.BRANDS,
      subCategories: Object.fromEntries(Object.entries(subs).map(([k, v]) => [k, [...v].sort()]))
    });
  });

  /* ---------- products ---------- */
  const sold = () => Object.fromEntries(db.prepare(`SELECT i.product_id AS id, SUM(i.qty) AS units FROM order_items i
    JOIN orders o ON o.id = i.order_id WHERE o.cancelled IS NULL GROUP BY i.product_id`).all().map(x => [x.id, x.units]));
  const productOut = (p, s) => ({ ...p, type: C.VG.typeOf[p.d] || 'Other', sold: s[p.id] || 0, discount: p.was > p.price ? Math.round((1 - p.price / p.was) * 100) : 0 });

  r.get('/products', (req, res) => { const s = sold(); res.json({ products: C.liveRows().map(p => productOut(p, s)) }); });

  /* check the fields sent by the form; partial=true for changes (only the fields sent are checked) */
  function clean(b, partial, current) {
    const out = {}, has = k => b[k] !== undefined;
    if (!partial || has('name')) { out.name = clip(b.name, 120); if (!out.name) return { error: 'Please enter a product name.' }; }
    if (!partial || has('cat')) { out.cat = clip(b.cat, 60); if (!C.CATS.includes(out.cat)) return { error: 'Please choose a category from the list.' }; }
    if (!partial || has('sub')) { out.sub = clip(b.sub, 60); if (!out.sub) return { error: 'Please enter a sub-category, for example "Cricket Bats".' }; }
    if (!partial || has('brand')) out.brand = clip(b.brand, 40) || 'GEARUP';
    if (!partial || has('sport')) out.sport = clip(b.sport, 40) || (out.cat || (current && current.cat) || '');
    if (!partial || has('d')) { out.d = clip(b.d, 20) || 'gen'; if (out.d !== 'gen' && !C.VG.typeOf[out.d]) return { error: 'Please choose a product type from the list.' }; }
    if (has('c')) { out.c = clip(b.c, 9) || null; if (out.c && !/^#[0-9a-f]{3,8}$/i.test(out.c)) return { error: 'Colour must look like #1f4fd1.' }; }
    if (!partial || has('price')) { out.price = Number(b.price); if (!Number.isInteger(out.price) || out.price < 1 || out.price > 10000000) return { error: 'Price must be a whole number of rupees, from 1 to 1,00,00,000.' }; }
    if (!partial || has('was')) {
      out.was = b.was === '' || b.was == null ? null : Number(b.was);
      if (out.was !== null && (!Number.isInteger(out.was) || out.was < 1 || out.was > 10000000)) return { error: 'MRP must be a whole number of rupees.' };
    }
    const price = out.price !== undefined ? out.price : current && current.price;
    const was = out.was !== undefined ? out.was : current && current.was;
    if (was !== null && was !== undefined && was < price) return { error: 'MRP (price before discount) cannot be lower than the selling price.' };
    if (!partial || has('stock')) {
      out.stock = b.stock === '' || b.stock == null ? null : Number(b.stock);
      if (out.stock !== null && (!Number.isInteger(out.stock) || out.stock < 0 || out.stock > 1000000)) return { error: 'Stock must be a whole number, 0 or more. Leave it empty to not track stock.' };
    }
    if (!partial || has('info')) out.info = clip(b.info, 200);
    if (!partial || has('tag')) { out.tag = clip(b.tag, 20) || null; if (out.tag && !TAGS.includes(out.tag)) return { error: 'Label must be New, Budget pick, Sale, Bestseller or none.' }; }
    if (has('active')) out.active = b.active ? 1 : 0;
    return { out };
  }
  const getRow = db.prepare('SELECT * FROM products WHERE id = ?');

  /* Step 8: a product change is saved in SQLite and in MongoDB. If MongoDB refuses it, the SQLite change is undone
     (before = the row as it was, or null for a new product), so the two never disagree. */
  async function keepInMongo(id, before) {
    try { await sync.saveProducts(db, [id]); }
    catch (e) {
      if (before) { const cols = Object.keys(before).filter(k => k !== 'id'); db.prepare(`UPDATE products SET ${cols.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...cols.map(k => before[k]), id); }
      else db.prepare('DELETE FROM products WHERE id = ?').run(id);
      C.reload();
      if (e.why) console.warn('MongoDB: product change refused:', e.why);
      throw e;
    }
  }
  const wrapA = fn => (req, res, next) => fn(req, res, next).catch(e => (e.status ? res.status(e.status).json({ error: e.message }) : next(e)));

  r.post('/products', wrapA(async (req, res) => {
    const c = clean(req.body || {}, false);
    if (c.error) return res.status(400).json({ error: c.error });
    const p = c.out;
    /* the admin's own products are numbered from 1001, so they never clash with products added to store.js later */
    const id = Math.max(db.prepare('SELECT MAX(id) AS m FROM products').get().m || 0, 1000) + 1;
    db.prepare(`INSERT INTO products (id, name, brand, cat, sub, sport, d, c, price, was, rate, rev, info, tag, stock, active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, 1, datetime('now'))`)
      .run(id, p.name, p.brand, p.cat, p.sub, p.sport, p.d, p.c || null, p.price, p.was, p.info, p.tag, p.stock);
    C.reload();
    await keepInMongo(id, null);
    res.status(201).json({ product: productOut({ ...getRow.get(id), active: true }, sold()) });
  }));

  r.put('/products/:id', wrapA(async (req, res) => {
    const row = getRow.get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Product not found.' });
    const c = clean(req.body || {}, true, row);
    if (c.error) return res.status(400).json({ error: c.error });
    const keys = Object.keys(c.out);
    if (!keys.length) return res.status(400).json({ error: 'Nothing to change.' });
    db.prepare(`UPDATE products SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...keys.map(k => c.out[k]), row.id);
    C.reload();
    await keepInMongo(row.id, row);
    const p = getRow.get(row.id);
    res.json({ product: productOut({ ...p, active: !!p.active }, sold()) });
  }));

  r.delete('/products/:id', wrapA(async (req, res) => {
    const row = getRow.get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Product not found.' });
    db.prepare("UPDATE products SET active = 0, updated_at = datetime('now') WHERE id = ?").run(row.id);
    C.reload();
    await keepInMongo(row.id, row);
    res.json({ ok: true, id: row.id });
  }));

  /* ---------- customer orders ---------- */
  const withCustomer = row => {
    const o = O.orderOut(row);
    o.customer = { id: row.user_id, name: row.customer_name, email: row.customer_email || null };
    o.items = o.items.map(i => ({ ...i, name: (C.byId(i.id) || {}).name || 'Product ' + i.id }));
    return o;
  };
  const allOrders = db.prepare(`SELECT o.*, u.name AS customer_name, u.email AS customer_email
    FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC, o.rowid DESC`);
  const oneOrder = db.prepare(`SELECT o.*, u.name AS customer_name, u.email AS customer_email
    FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`);

  /* every order, newest first. Optional filters: ?status=Shipped &payment=paid|unpaid|cod &q=text &from=2026-12-01 &to=2026-12-31 &new=1 */
  r.get('/orders', async (req, res, next) => {
    try {
      const all = await loadAll(), q = req.query;
      let list = all.orders;
      if (q.status) list = list.filter(o => o.status === q.status);
      if (q.payment) list = list.filter(o => payKind(o) === q.payment);
      if (q.from) list = list.filter(o => o.date.slice(0, 10) >= String(q.from));
      if (q.to) list = list.filter(o => o.date.slice(0, 10) <= String(q.to));
      if (q.new) { const unseen = new Set(notify.summary(100).items.filter(n => n.type === 'new-order' && !n.seen).map(n => n.orderId)); list = list.filter(o => unseen.has(o.id)); }
      if (q.q) { const t = String(q.q).toLowerCase().trim(); list = list.filter(o => [o.id, o.customer.name, o.customer.email, o.address && o.address.name, o.address && o.address.phone].join(' ').toLowerCase().includes(t)); }
      res.json({ orders: list, source: all.source });
    } catch (e) { next(e); }
  });
  /* paid = confirmed by Razorpay; unpaid = online, waiting for payment; cod = cash on delivery */
  const payKind = o => (o.payment && o.payment.method === 'online' ? (o.payment.paid ? 'paid' : 'unpaid') : 'cod');

  /* delivery update: {status, courier?, trackingNumber?, note?}. Saved in MongoDB first, then in SQLite. */
  r.put('/orders/:id/status', async (req, res, next) => {
    try {
      const row = oneOrder.get(req.params.id);
      if (!row) return res.status(404).json({ error: 'Order not found.' });
      await sync.oneAtATime(row.id, async () => {
        const o = O.orderOut(oneOrder.get(row.id));
        const chk = O.checkUpdate({ status: o.status, courier: o.delivery.courier, trackingNumber: o.delivery.trackingNumber }, req.body || {});
        if (chk.error) return res.status(chk.code).json({ error: chk.error });
        const ch = chk.change, at = new Date().toISOString();
        /* Step 6: an online order is only confirmed and shipped after Razorpay has confirmed the payment */
        if (o.payment && o.payment.method === 'online' && !o.payment.paid && ch.status !== 'Cancelled' && ch.status !== o.status)
          return res.status(409).json({ error: 'This order is waiting for the customer\'s online payment. You can confirm it once it shows Paid, or cancel it.', code: 'UNPAID' });
        const cancel = ch.status === 'Cancelled' && o.status !== 'Cancelled'
          ? { date: at, reason: ch.note || 'Cancelled by the store', refund: o.payment && o.payment.paid ? o.total : 0, byStore: true } : null;
        const event = { status: ch.status, at, by: 'store', note: ch.note };
        /* 1. MongoDB */
        const saved = await sync.saveFirst(db, row.id, doc => {
          doc.status = ch.status; doc.courier = ch.courier; doc.trackingNumber = ch.trackingNumber;
          doc.history.push(event);
          if (cancel) doc.cancelled = cancel;
        });
        /* 2. SQLite (the website reads from here) */
        tx(db, () => {
          db.prepare('UPDATE orders SET status = ?, courier = ?, tracking = ? WHERE id = ?').run(ch.status, ch.courier, ch.trackingNumber, row.id);
          if (cancel) { db.prepare('UPDATE orders SET cancelled = ? WHERE id = ?').run(JSON.stringify(cancel), row.id); O.returnStock(o); }
          O.addEvent(row.id, event.status, event.at, event.by, event.note);
        });
        if (cancel) { C.reload(); sync.copyProducts(db, o.items.map(i => i.id)); }
        res.json({ order: withCustomer(oneOrder.get(row.id)), savedIn: saved.mongodb ? ['MongoDB', 'SQLite'] : ['SQLite'] });
      });
    } catch (e) {
      if (e.status) { if (e.why) console.warn('MongoDB: delivery update refused:', e.why); return res.status(e.status).json({ error: e.message }); }
      next(e);
    }
  });

  return r;
};
