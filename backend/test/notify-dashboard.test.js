/* Step 7 (owner notifications + e-mail) and Step 8 (dashboard numbers, filters, MongoDB copies).
   E-mails go to a small mail server started inside this test (real SMTP, nothing leaves the computer).
   MongoDB is a fake writer here; "npm run dashboard:check" checks the real Atlas.   Run with  npm test */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
delete process.env.MONGODB_URI;
for (const k of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'SHOP_URL']) delete process.env[k];
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { SMTPServer } = require('smtp-server');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');
const sync = require('../src/order-sync');

const SMTP_PASS = 'smtp-pass-for-tests-only';
let server, base, db, asha, admin, smtp, notify;
const mails = [];
let smtpRefuse = false;
const seen = [];
const call = async (method, p, body, tk = asha) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await res.text(); seen.push(t); let data; try { data = JSON.parse(t); } catch { data = t; }
  return { status: res.status, data };
};
const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
const place = (items = [{ id: 3, qty: 1 }], key = 'test-' + crypto.randomUUID()) => call('POST', '/api/orders', { checkoutKey: key, items, address: addr, payment: { method: 'cod' } });
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, 50)); } };
const mongo = { products: new Map(), notifications: new Map(), orders: new Map(), fail: false };

before(async () => {
  smtp = new SMTPServer({
    disabledCommands: ['STARTTLS'], logger: false,
    onAuth(a, s, cb) { if (smtpRefuse || a.username !== 'shop@gearup.test' || a.password !== SMTP_PASS) return cb(new Error('Invalid login')); cb(null, { user: a.username }); },
    onData(stream, s, cb) { let raw = ''; stream.on('data', c => { raw += c; }); stream.on('end', () => { mails.push({ to: s.envelope.rcptTo.map(x => x.address), raw }); cb(); }); }
  });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.server.address().port), SMTP_SECURE: 'false', SMTP_USER: 'shop@gearup.test', SMTP_PASS, OWNER_EMAIL: 'owner@gearup.test' });
  sync.setTestWriter(async (orders, users, kind, docs) => {
    if (mongo.fail) throw new Error('fake MongoDB is down');
    for (const o of orders) mongo.orders.set(o._id, o);
    if (kind === 'products' || kind === 'notifications') for (const d of docs) mongo[kind].set(d._id, JSON.parse(JSON.stringify(d)));
  });
  db = openDb(':memory:');
  const app = createApp(db);
  notify = require('../src/notify')(db);
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  asha = (await call('POST', '/api/auth/register', { login: 'asha', password: 'pass1234' }, null)).data.token;
  createAdmin(db, { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' });
  admin = (await call('POST', '/api/auth/login', { login: 'owner@gearup.test', password: 'Kx9-river-lamp-42' }, null)).data.token;
});
after(async () => {
  server.close(); smtp.close(); sync.setTestWriter(null);
  for (const t of seen) assert.ok(!t.includes(SMTP_PASS), 'the SMTP password never leaves the server');
});

test('a new order notifies the owner once: dashboard count and one e-mail', async () => {
  const k = 'test-' + crypto.randomUUID();
  const o = (await place([{ id: 3, qty: 2 }], k)).data.order;
  const n = await until(async () => { const d = (await call('GET', '/api/admin/notifications', undefined, admin)).data; return d.items[0] && d.items[0].email.status === 'sent' && d; });
  assert.ok(n, 'e-mail sent');
  assert.equal(n.newOrders, 1); assert.equal(n.unseen, 1);
  assert.equal(n.items[0].id, `new-order:${o.id}`); assert.equal(n.items[0].orderId, o.id); assert.match(n.items[0].title, new RegExp(o.id));
  assert.deepEqual(n.email, { enabled: true, to: 'ow****@gearup.test' }, 'the address is shown partly hidden');
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, ['owner@gearup.test']);
  assert.match(mails[0].raw, /Subject: =\?UTF-8\?Q\?GEARUP=3A_New_order_VG-\d{8}/);   // the subject is encoded because of the ₹ sign
  assert.match(mails[0].raw, new RegExp(`X-Gearup-Notification: new-order:${o.id}`)); assert.match(mails[0].raw, new RegExp(`New order ${o.id}`));
  assert.match(mails[0].raw, /Asha Devi/); assert.match(mails[0].raw, /Cash on delivery/);
  /* copied to MongoDB */
  assert.equal(mongo.notifications.get(`new-order:${o.id}`).email.status, 'sent');
  /* no duplicates: "Place order" again, the notifier called again, the retry round */
  assert.equal((await place([{ id: 3, qty: 2 }], k)).status, 200);
  assert.equal(notify.newOrder(o.id).duplicate, true);
  await notify.retryRound(); assert.equal((await notify.sendEmail(`new-order:${o.id}`)).skipped, true);
  await notify.flush();
  assert.equal(mails.length, 1, 'still exactly one e-mail');
  assert.equal((await call('GET', '/api/admin/notifications', undefined, admin)).data.items.length, 1);
  /* seen in the dashboard */
  const s = await call('POST', '/api/admin/notifications/seen', { all: true }, admin);
  assert.equal(s.data.newOrders, 0); assert.equal(s.data.items[0].seen, true);
  assert.ok(mongo.notifications.get(`new-order:${o.id}`).seenAt);
  /* customers cannot read the owner's notifications */
  assert.equal((await call('GET', '/api/admin/notifications')).status, 403);
});

test('a confirmed online payment notifies once; a failed e-mail is retried; no e-mail settings = dashboard only', async () => {
  const o = (await place([{ id: 5, qty: 1 }])).data.order;
  await notify.flush();
  const before = mails.length;
  /* not paid: no payment notification */
  assert.equal(notify.paid(o.id), null);
  db.prepare('UPDATE orders SET payment = ? WHERE id = ?').run(JSON.stringify({ method: 'online', via: 'upi', label: 'UPI (Razorpay)', paid: true, state: 'paid', razorpayPaymentId: 'pay_Test123456' }), o.id);
  smtpRefuse = true;                                                     // the mail server refuses the login
  assert.equal(notify.paid(o.id).created, true);
  await notify.flush();
  let row = (await call('GET', '/api/admin/notifications', undefined, admin)).data.items.find(n => n.id === `paid:${o.id}`);
  assert.equal(row.email.status, 'failed'); assert.equal(row.email.tries, 1); assert.equal(mails.length, before);
  smtpRefuse = false;
  await notify.retryRound();
  row = (await call('GET', '/api/admin/notifications', undefined, admin)).data.items.find(n => n.id === `paid:${o.id}`);
  assert.equal(row.email.status, 'sent'); assert.equal(row.email.tries, 2);
  assert.equal(mails.length, before + 1); assert.match(mails.at(-1).raw, /Payment received for/);
  assert.equal(notify.paid(o.id).duplicate, true);
  /* e-mail not set up: the notification still shows, marked "off" */
  const keep = process.env.SMTP_HOST; delete process.env.SMTP_HOST;
  const o2 = (await place([{ id: 9, qty: 1 }])).data.order; await notify.flush();
  process.env.SMTP_HOST = keep;
  const off = (await call('GET', '/api/admin/notifications', undefined, admin)).data.items.find(n => n.orderId === o2.id);
  assert.equal(off.email.status, 'off'); assert.match(off.email.error, /SMTP_HOST/);
  assert.equal(mails.length, before + 1);
});

test('dashboard numbers: products, new / pending / delivered orders and VERIFIED sales only', async () => {
  const s0 = (await call('GET', '/api/admin/stats', undefined, admin)).data;
  assert.equal(s0.source, 'SQLite');
  assert.equal(s0.products.total, db.prepare('SELECT COUNT(*) n FROM products WHERE active = 1').get().n);
  const o = (await place([{ id: 12, qty: 1 }])).data.order;
  await notify.flush();
  let s = (await call('GET', '/api/admin/stats', undefined, admin)).data;
  assert.equal(s.totalOrders, s0.totalOrders + 1); assert.equal(s.pendingOrders, s0.pendingOrders + 1); assert.equal(s.newOrders, s0.newOrders + 1);
  assert.equal(s.verifiedSales.total, s0.verifiedSales.total, 'a cash order is not money received yet');
  assert.equal(s.notYetPaid.total, s0.notYetPaid.total + o.total);
  /* the owner delivers it: now the cash is counted */
  for (const st of ['Confirmed', 'Processing']) assert.equal((await call('PUT', `/api/admin/orders/${o.id}/status`, { status: st }, admin)).status, 200);
  assert.equal((await call('PUT', `/api/admin/orders/${o.id}/status`, { status: 'Shipped', courier: 'Delhivery', trackingNumber: 'DL12345678' }, admin)).status, 200);
  assert.equal((await call('PUT', `/api/admin/orders/${o.id}/status`, { status: 'Delivered' }, admin)).status, 200);
  s = (await call('GET', '/api/admin/stats', undefined, admin)).data;
  assert.equal(s.deliveredOrders, s0.deliveredOrders + 1);
  assert.equal(s.verifiedSales.cashDelivered.total, s0.verifiedSales.cashDelivered.total + o.total);
  assert.equal(s.verifiedSales.total, s.verifiedSales.online.total + s.verifiedSales.cashDelivered.total);
  /* the online order marked paid in the previous test counts as verified online sales */
  assert.ok(s.verifiedSales.online.orders >= 1);
  assert.equal(s.revenue, s.verifiedSales.total + s.notYetPaid.total, 'every rupee is either verified or not yet paid');
});

test('order search and filters', async () => {
  const list = q => call('GET', '/api/admin/orders' + q, undefined, admin).then(r => r.data.orders);
  const all = await list('');
  assert.ok(all.length >= 4);
  assert.ok((await list('?payment=paid')).every(o => o.payment.method === 'online' && o.payment.paid));
  assert.ok((await list('?payment=cod')).every(o => o.payment.method === 'cod'));
  assert.equal((await list('?status=Delivered')).length, all.filter(o => o.status === 'Delivered').length);
  assert.equal((await list('?q=98765')).length, all.length, 'search by phone');
  assert.equal((await list('?q=' + all[0].id)).length, 1, 'search by order number');
  assert.equal((await list('?q=nobody-like-this')).length, 0);
  const today = new Date().toISOString().slice(0, 10);
  assert.equal((await list(`?from=${today}&to=${today}`)).length, all.length);
  assert.equal((await list('?to=2000-01-01')).length, 0);
  await call('POST', '/api/admin/notifications/seen', { all: true }, admin);
  assert.equal((await list('?new=1')).length, 0);
  await place(); await notify.flush();
  assert.equal((await list('?new=1')).length, 1, 'only orders the owner has not seen');
});

test('product changes are saved in MongoDB too, or not at all', async () => {
  const add = await call('POST', '/api/admin/products', { name: 'Test practice cones', cat: 'Football', sub: 'Football Training', price: 299, stock: 10 }, admin);
  assert.equal(add.status, 201);
  const id = add.data.product.id;
  assert.equal(mongo.products.get(id).name, 'Test practice cones');
  assert.equal((await call('PUT', `/api/admin/products/${id}`, { price: 249 }, admin)).status, 200);
  assert.equal(mongo.products.get(id).price, 249);
  mongo.fail = true;
  const r = await call('PUT', `/api/admin/products/${id}`, { price: 199, stock: 3 }, admin);
  const gone = await call('POST', '/api/admin/products', { name: 'Never saved', cat: 'Football', sub: 'Football Training', price: 99 }, admin);
  mongo.fail = false;
  assert.equal(r.status, 503); assert.equal(gone.status, 503);
  const row = db.prepare('SELECT price, stock FROM products WHERE id = ?').get(id);
  assert.equal(row.price, 249); assert.equal(row.stock, 10, 'SQLite change undone');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM products WHERE name = 'Never saved'").get().n, 0);
  /* stock taken by an order is copied too */
  await place([{ id, qty: 2 }]); await new Promise(r => setTimeout(r, 50));
  assert.equal(mongo.products.get(id).stock, 8);
  assert.equal((await call('DELETE', `/api/admin/products/${id}`, undefined, admin)).status, 200);
  assert.equal(mongo.products.get(id).active, false);
});
