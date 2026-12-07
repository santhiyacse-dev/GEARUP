/* Step 5 test against the REAL MongoDB Atlas: checkout creates a real order.
   Run inside the backend folder:   npm run checkout:check

   Uses a separate test database "gearup_checkout_check" and a temporary SQLite file, so your real shop data is
   never touched. Everything it creates is deleted at the end. */
process.env.MONGODB_DB = 'gearup_checkout_check';          // never the real database
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'checkout-check-' + Math.random();
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { connectMongo, closeMongo, mongoose, scrub } = require('../src/mongo');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { orderDocs, canon } = require('../src/migrate');

let failures = 0;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✖'} ${text}`); if (!ok) failures++; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-checkout-'));
  let server, db;
  try {
    await connectMongo();
    if (mongoose.connection.name !== 'gearup_checkout_check') throw new Error('refusing to run: not the test database');
    const M = require('../src/models');
    db = openDb(path.join(dir, 'shop.db'));
    const app = createApp(db);
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, p, body, tk) => {
      const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, data: await res.json().catch(() => null) };
    };
    const tk = (await call('POST', '/api/auth/register', { login: 'checkout-test', password: 'pass1234' })).data.token;
    const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };

    /* cart -> review -> place order */
    await call('PUT', '/api/cart', { items: { '3~0~0~0': 2, '22~0~0~0': 1 } }, tk);
    await new Promise(r => setTimeout(r, 2500));                       // the cart is copied to MongoDB a moment after it changes
    const u = await M.User.findOne({ login: 'checkout-test' }).lean();
    check(u && u.cart.length === 2, `cart saved in MongoDB: ${u ? u.cart.map(c => `${c.key} × ${c.qty}`).join(', ') : 'missing'}`);
    const q = await call('POST', '/api/checkout/quote', { items: [{ id: 3, qty: 2, price: 1 }, { id: 22, qty: 1 }] }, tk);
    check(q.status === 200 && q.data.ok, `review step: server total ₹${q.data.total} (sub ₹${q.data.sub} + delivery ₹${q.data.ship})`);

    const key = 'check-' + crypto.randomUUID();
    const body = { checkoutKey: key, items: [{ id: 3, qty: 2, price: 1 }, { id: 22, qty: 1 }], total: 1, address: addr, payment: { method: 'cod', paid: true }, clearCart: true };
    const [a, b] = await Promise.all([call('POST', '/api/orders', body, tk), call('POST', '/api/orders', body, tk)]);
    const placed = [a, b].find(x => x.status === 201);
    check(!!placed, `order placed (answers: ${a.status}, ${b.status})`);
    const id = placed.data.order.id;
    const again = await call('POST', '/api/orders', body, tk);
    check(again.status === 200 && again.data.order.id === id, 'pressing "Place order" again returns the same order');

    const docs = await M.Order.find({ userId: u._id }).lean();
    check(docs.length === 1, `MongoDB has exactly ${docs.length} order for this checkout (no duplicates)`);
    const m = docs[0];
    check(m._id === id && /^VG-\d{8}$/.test(m._id), `order number ${m._id}`);
    check(m.status === 'Pending', `status: ${m.status}`);
    check(m.payment.paid === false, `paid: ${m.payment.paid} (${m.payment.label})`);
    check(m.total === q.data.total && m.items[0].price === 799, `total ₹${m.total} from the server (the browser sent ₹1)`);
    check(m.checkoutKey === key, 'checkout key stored (blocks duplicates)');
    check(m.history.length === 1 && m.history[0].status === 'Pending', `history: ${m.history.map(e => `${e.status} at ${e.at}`).join(', ')}`);
    check(canon(m) === canon(orderDocs(db, [id])[0]), 'MongoDB and SQLite hold exactly the same order');
    const idx = await M.Order.collection.indexes();
    check(idx.some(i => i.unique && i.key.userId === 1 && i.key.checkoutKey === 1), 'MongoDB also refuses a second order with the same checkout key (unique index)');
    const mine = await call('GET', '/api/orders', undefined, tk);
    check(mine.data.orders.length === 1 && mine.data.orders[0].id === id, 'the order is in My orders');
    check((await call('GET', '/api/cart', undefined, tk)).data.lines.length === 0, 'the cart is empty after checkout');
  } catch (e) {
    console.error('✖ ' + scrub(e.message)); failures++;
  } finally {
    if (server) server.close();
    if (db) db.close();
    try {
      if (mongoose.connection.name === 'gearup_checkout_check') for (const c of await mongoose.connection.db.listCollections().toArray()) await mongoose.connection.db.dropCollection(c.name);
    } catch (e) { console.warn('Could not clean up the test database: ' + scrub(e.message)); }
    await closeMongo();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n✖ ${failures} check(s) failed.` : '\nStep 5 checkout works end to end with MongoDB Atlas. (Test data deleted.)');
  process.exitCode = failures ? 1 : 0;
})();
