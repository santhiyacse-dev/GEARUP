/* Steps 7 and 8 against the REAL MongoDB Atlas:   npm run dashboard:check
   A temporary shop (temporary SQLite file + separate test database "gearup_dashboard_check"):
   a customer registers and orders; the owner gets ONE notification (saved in MongoDB) and ONE e-mail (caught by a
   small mail server inside this script, so no real e-mail is sent); the dashboard reads orders and sales from MongoDB;
   a product change is saved in MongoDB. Everything it creates is deleted at the end. Never prints a password. */
process.env.MONGODB_DB = 'gearup_dashboard_check';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'dashboard-check-' + Math.random();
for (const k of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) delete process.env[k];
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { SMTPServer } = require('smtp-server');
const { connectMongo, closeMongo, mongoose, scrub } = require('../src/mongo');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');

let failures = 0;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✖'} ${text}`); if (!ok) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-dash-'));
  const mails = [];
  const smtp = new SMTPServer({ disabledCommands: ['STARTTLS'], authOptional: true, logger: false,
    onData(stream, s, cb) { let raw = ''; stream.on('data', c => { raw += c; }); stream.on('end', () => { mails.push(raw); cb(); }); } });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.server.address().port), SMTP_SECURE: 'false', SMTP_USER: '', SMTP_PASS: '', OWNER_EMAIL: 'owner@gearup.test', MAIL_FROM: 'shop@gearup.test' });
  let server, db;
  try {
    await connectMongo();
    if (mongoose.connection.name !== 'gearup_dashboard_check') throw new Error('refusing to run: not the test database');
    const M = require('../src/models');
    db = openDb(path.join(dir, 'shop.db'));
    const app = createApp(db);
    const notify = require('../src/notify')(db);
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, p, body, tk) => {
      const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, data: await res.json().catch(() => null) };
    };
    const ownerPw = crypto.randomBytes(9).toString('base64url') + '-9a';
    createAdmin(db, { login: 'owner@gearup.test', password: ownerPw });
    const admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: ownerPw })).data.token;
    const tk = (await call('POST', '/api/auth/register', { login: 'dash-test', password: 'pass1234' })).data.token;
    await sleep(800);
    check(!!(await M.User.findOne({ login: 'dash-test' }).lean()), 'a new customer is saved in MongoDB right after registering');

    const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
    const key = 'dash-' + crypto.randomUUID();
    const placed = await call('POST', '/api/orders', { checkoutKey: key, items: [{ id: 3, qty: 1 }], address: addr, payment: { method: 'cod' } }, tk);
    check(placed.status === 201, `customer placed order ${placed.data.order.id}`);
    const id = placed.data.order.id;
    await call('POST', '/api/orders', { checkoutKey: key, items: [{ id: 3, qty: 1 }], address: addr, payment: { method: 'cod' } }, tk);   // "Place order" pressed again
    await notify.flush(); await sleep(500);

    const notes = (await call('GET', '/api/admin/notifications', undefined, admin)).data;
    check(notes.newOrders === 1 && notes.items.length === 1, `dashboard: ${notes.newOrders} new order, ${notes.items.length} notification (no duplicate)`);
    const nd = await M.Notification.findById(`new-order:${id}`).lean();
    check(nd && nd.email.status === 'sent', `notification saved in MongoDB, e-mail status "${nd && nd.email.status}"`);
    check(mails.length === 1 && mails[0].includes(`new-order:${id}`), `exactly ${mails.length} e-mail sent to the owner`);
    await notify.retryRound();
    check(mails.length === 1, 'the retry round does not send it again');

    const stats = (await call('GET', '/api/admin/stats', undefined, admin)).data;
    check(stats.source === 'MongoDB', `dashboard numbers read from ${stats.source}`);
    check(stats.totalOrders === 1 && stats.pendingOrders === 1 && stats.newOrders === 1, `orders ${stats.totalOrders}, pending ${stats.pendingOrders}, new ${stats.newOrders}`);
    check(stats.verifiedSales.total === 0 && stats.notYetPaid.total === placed.data.order.total, `verified sales ₹${stats.verifiedSales.total} (cash not collected yet), not paid yet ₹${stats.notYetPaid.total}`);
    check(stats.products.total > 0, `products in MongoDB: ${stats.products.total}`);
    const orders = (await call('GET', '/api/admin/orders?q=98765', undefined, admin)).data;
    check(orders.source === 'MongoDB' && orders.orders.length === 1 && orders.orders[0].id === id && orders.orders[0].customer.name === 'dash-test', 'order list (searched by phone) read from MongoDB, with the customer');

    for (const s of ['Confirmed', 'Processing']) await call('PUT', `/api/admin/orders/${id}/status`, { status: s }, admin);
    await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Shipped', courier: 'Delhivery', trackingNumber: 'DL55667788' }, admin);
    const del = await call('PUT', `/api/admin/orders/${id}/status`, { status: 'Delivered' }, admin);
    check(del.status === 200, 'owner moved the order to Delivered');
    const after = (await call('GET', '/api/admin/stats', undefined, admin)).data;
    check(after.deliveredOrders === 1 && after.verifiedSales.total === placed.data.order.total, `delivered ${after.deliveredOrders}; verified sales now ₹${after.verifiedSales.total} (cash collected on delivery)`);

    const pr = await call('PUT', '/api/admin/products/3', { stock: 42 }, admin);
    const mp = await M.Product.findById(3).lean();
    check(pr.status === 200 && mp && mp.stock === 42, `owner changed product #3 stock to 42: MongoDB has ${mp && mp.stock}`);
    await call('POST', '/api/admin/notifications/seen', { all: true }, admin);
    check((await M.Notification.findById(`new-order:${id}`).lean()).seenAt, 'marked as seen, also in MongoDB');
  } catch (e) {
    console.error('✖ ' + scrub(e.message)); failures++;
  } finally {
    if (server) server.close();
    smtp.close();
    if (db) db.close();
    try { if (mongoose.connection.name === 'gearup_dashboard_check') for (const c of await mongoose.connection.db.listCollections().toArray()) await mongoose.connection.db.dropCollection(c.name); }
    catch (e) { console.warn('Could not clean up the test database: ' + scrub(e.message)); }
    await closeMongo();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n✖ ${failures} check(s) failed.` : '\nSteps 7 and 8 work with MongoDB Atlas. (Test data deleted; no real e-mail was sent.)');
  process.exitCode = failures ? 1 : 0;
})();
