/* Step 4 test against the REAL MongoDB Atlas: the complete delivery tracking flow.
   Run inside the backend folder:   npm run delivery:check

   It uses a separate test database "gearup_delivery_check" in your cluster and a temporary SQLite file,
   so your real shop data is never touched. Everything it creates is deleted at the end.
   Steps: a customer orders -> the owner moves it Confirmed, Processing, Shipped (courier + tracking),
   Out for Delivery, Delivered -> after every step MongoDB and SQLite must hold exactly the same order,
   the customer must see the status, and another customer must not see the order at all. */
process.env.MONGODB_DB = 'gearup_delivery_check';          // never the real database
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'delivery-check-' + Math.random();
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { connectMongo, closeMongo, mongoose, scrub } = require('../src/mongo');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');
const { orderDocs, canon } = require('../src/migrate');

let failures = 0;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✖'} ${text}`); if (!ok) failures++; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-delivery-'));
  let server, db;
  try {
    await connectMongo();
    if (mongoose.connection.name !== 'gearup_delivery_check') throw new Error('refusing to run: not the test database');
    const M = require('../src/models');
    db = openDb(path.join(dir, 'shop.db'));
    const app = createApp(db);
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, p, body, tk) => {
      const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, data: await res.json().catch(() => null) };
    };
    const asha = (await call('POST', '/api/auth/register', { login: 'asha-check', password: 'pass1234' })).data.token;
    const ravi = (await call('POST', '/api/auth/register', { login: 'ravi-check', password: 'pass1234' })).data.token;
    createAdmin(db, { login: 'owner-check', password: 'Kx9-river-lamp-42' });
    const admin = (await call('POST', '/api/auth/login', { login: 'owner-check', password: 'Kx9-river-lamp-42' })).data.token;

    /* MongoDB and SQLite must hold the same order */
    const same = async id => canon(await M.Order.findById(id).lean()) === canon(orderDocs(db, [id])[0]);

    const placed = await call('POST', '/api/orders', { checkoutKey: 'delivery-check-' + require('node:crypto').randomUUID(), items: [{ id: 3, qty: 1 }, { id: 22, qty: 2 }], address: { name: 'Asha', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' }, payment: { method: 'cod' } }, asha);
    const id = placed.data.order.id;
    check(placed.status === 201 && placed.data.order.status === 'Pending', `customer placed order ${id}: Pending`);
    check(await same(id), '  MongoDB has the same order as SQLite');
    check(!!(await M.User.findById((await M.Order.findById(id).lean()).userId).lean()), '  the order\'s customer is in MongoDB too');

    for (const s of [{ status: 'Confirmed' }, { status: 'Processing' }, { status: 'Shipped', courier: 'Delhivery', trackingNumber: 'DL4455667788' }, { status: 'Out for Delivery', note: 'Arriving today' }, { status: 'Delivered' }]) {
      const r = await call('PUT', `/api/admin/orders/${id}/status`, s, admin);
      check(r.status === 200 && (r.data.savedIn || []).join() === 'MongoDB,SQLite', `owner set ${s.status}${s.courier ? ` (${s.courier}, ${s.trackingNumber})` : ''}: saved in ${(r.data && r.data.savedIn || []).join(' and ') || r.status + ' ' + JSON.stringify(r.data)}`);
      const mine = (await call('GET', `/api/orders/${id}`, undefined, asha)).data.order;
      check(mine.status === s.status, `  customer sees ${mine.status}`);
      check(await same(id), '  MongoDB matches SQLite');
    }
    const doc = await M.Order.findById(id).lean();
    check(doc.courier === 'Delhivery' && doc.trackingNumber === 'DL4455667788', `MongoDB courier "${doc.courier}", tracking "${doc.trackingNumber}"`);
    check(doc.history.map(e => e.status).join(' > ') === 'Pending > Confirmed > Processing > Shipped > Out for Delivery > Delivered', `MongoDB history: ${doc.history.map(e => `${e.status} (${e.at.slice(0, 19).replace('T', ' ')})`).join(', ')}`);
    check((await call('GET', `/api/orders/${id}`, undefined, ravi)).status === 404, 'another customer gets "not found" for this order');
    check((await call('GET', '/api/orders', undefined, ravi)).data.orders.length === 0, 'another customer\'s order list is empty');
    check((await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Cancelled' }, admin)).status === 409, 'a delivered order cannot be changed');
    check((await call('GET', '/api/health')).data.mongodb.state === 'connected', 'health check: MongoDB connected');
  } catch (e) {
    console.error('✖ ' + scrub(e.message)); failures++;
  } finally {
    if (server) server.close();
    if (db) db.close();
    try {   /* clean up the test database */
      if (mongoose.connection.name === 'gearup_delivery_check') for (const c of await mongoose.connection.db.listCollections().toArray()) await mongoose.connection.db.dropCollection(c.name);
    } catch (e) { console.warn('Could not clean up the test database: ' + scrub(e.message)); }
    await closeMongo();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n✖ ${failures} check(s) failed.` : '\nStep 4 delivery tracking works end to end with MongoDB Atlas. (Test data deleted.)');
  process.exitCode = failures ? 1 : 0;
})();
