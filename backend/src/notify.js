/* Owner notifications (Step 7).

   When an order is placed, and when an online payment is confirmed by Razorpay, one notification is made:
     - it shows in the dashboard (bell with the number of new ones) until the owner has seen it
     - an e-mail goes to the owner (OWNER_EMAIL), sent through your own mail account (SMTP settings in backend/.env)

   No duplicates: the notification's id is "<type>:<order number>" (database primary key), so the same event can never be
   stored twice, and an e-mail is only sent after "claiming" it (email_status NULL -> sending) in one SQL statement.
   A failed e-mail is tried again later (up to 5 times). Notifications are kept in SQLite and copied to MongoDB.

   backend/.env (all secret, never sent to the browser):
     SMTP_HOST=smtp.gmail.com   SMTP_PORT=465   SMTP_USER=your.address@gmail.com   SMTP_PASS=<app password>
     OWNER_EMAIL=where-to-send@example.com      MAIL_FROM=(optional, defaults to SMTP_USER)
     SHOP_URL=http://localhost:3000             (optional: used for the "open dashboard" link) */
const sync = require('./order-sync');
const { scrub } = require('./mongo');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_TRIES = 5;

function mailConfig() {
  const e = k => String(process.env[k] || '').trim();
  const host = e('SMTP_HOST'), to = e('OWNER_EMAIL'), user = e('SMTP_USER'), pass = e('SMTP_PASS');
  if (!host && !to) return { enabled: false, why: 'E-mail is not set up yet (SMTP_HOST, SMTP_USER, SMTP_PASS and OWNER_EMAIL in backend/.env).' };
  if (!host) return { enabled: false, why: 'SMTP_HOST is missing in backend/.env.' };
  if (!EMAIL_RE.test(to)) return { enabled: false, why: 'OWNER_EMAIL in backend/.env is missing or is not an e-mail address.' };
  if (user && !pass) return { enabled: false, why: 'SMTP_PASS is missing in backend/.env.' };
  const port = Number(e('SMTP_PORT')) || 587;
  return { enabled: true, host, port, secure: e('SMTP_SECURE') ? e('SMTP_SECURE') === 'true' : port === 465, user, pass, to, from: e('MAIL_FROM') || user || to };
}
/* the owner's address with most of it hidden, for the dashboard: "mu****@gmail.com" */
const masked = a => String(a).replace(/^(.{2})[^@]*(@.*)$/, (m, s, d) => s + '****' + d);

let transporter = null, transporterFor = '';
function transport(cfg) {
  const key = [cfg.host, cfg.port, cfg.secure, cfg.user].join('|');
  if (!transporter || transporterFor !== key) {
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 });
    transporterFor = key;
  }
  return transporter;
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupees = n => '₹' + Number(n || 0).toLocaleString('en-IN');

const instances = new WeakMap();   // one notifier per database, shared by every route
module.exports = db => { if (!instances.has(db)) instances.set(db, make(db)); return instances.get(db); };
function make(db) {
  const O = require('./orders')(db);
  const C = require('./catalog');
  const S = {
    ins: db.prepare('INSERT OR IGNORE INTO notifications (id, type, order_id, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
    one: db.prepare('SELECT * FROM notifications WHERE id = ?'),
    claim: db.prepare(`UPDATE notifications SET email_status = 'sending', email_tries = email_tries + 1
      WHERE id = ? AND (email_status IS NULL OR (email_status = 'failed' AND email_tries < ${MAX_TRIES}))`),
    done: db.prepare('UPDATE notifications SET email_status = ?, email_at = ?, email_error = ? WHERE id = ?'),
    list: db.prepare('SELECT * FROM notifications ORDER BY created_at DESC, rowid DESC LIMIT ?'),
    unseen: db.prepare("SELECT type, COUNT(*) AS n FROM notifications WHERE seen_at IS NULL GROUP BY type"),
    seenAll: db.prepare('UPDATE notifications SET seen_at = ? WHERE seen_at IS NULL'),
    seenOne: db.prepare('UPDATE notifications SET seen_at = ? WHERE id = ? AND seen_at IS NULL'),
    unseenIds: db.prepare('SELECT id FROM notifications WHERE seen_at IS NULL'),
    retry: db.prepare(`SELECT id FROM notifications WHERE email_status = 'failed' AND email_tries < ${MAX_TRIES} ORDER BY created_at`),
    stuck: db.prepare("UPDATE notifications SET email_status = 'failed', email_error = 'Interrupted (server restarted)' WHERE email_status = 'sending'"),
    recent: db.prepare('SELECT * FROM notifications WHERE created_at >= ?'),
    order: db.prepare('SELECT o.*, u.name AS customer_name FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?')
  };
  S.stuck.run();   // a send cut off by a restart is tried again

  const out = r => ({ id: r.id, type: r.type, orderId: r.order_id, title: r.title, body: r.body, createdAt: r.created_at, seen: !!r.seen_at,
    email: { status: r.email_status || 'waiting', at: r.email_at, error: r.email_error, tries: r.email_tries } });
  const doc = r => ({ _id: r.id, type: r.type, orderId: r.order_id, title: r.title, body: r.body, createdAt: r.created_at, seenAt: r.seen_at,
    email: { status: r.email_status, at: r.email_at, error: r.email_error, tries: r.email_tries } });
  /* copy to MongoDB; if MongoDB is down it is copied again by the next retry round */
  async function mirror(ids) {
    if (!sync.configured()) return;
    try { await sync.writeDocs('notifications', ids.map(id => S.one.get(id)).filter(Boolean).map(doc)); }
    catch (e) { console.warn(`MongoDB: notification not copied yet (${scrub(e.message)}); it is copied again in a few minutes.`); }
  }

  /* ---------- e-mail ---------- */
  function emailFor(n) {
    const row = S.order.get(n.order_id);
    if (!row) return { subject: n.title, text: n.body, html: `<p>${esc(n.body)}</p>` };
    const o = O.orderOut(row), a = o.address || {}, p = o.payment || {};
    const base = String(process.env.SHOP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
    const lines = o.items.map(i => ({ name: (C.byId(i.id) || {}).name || 'Product ' + i.id, qty: i.qty, total: i.qty * i.price }));
    const pay = p.paid ? `Paid online (${p.label}, Razorpay test mode)` : p.method === 'online' ? `${p.label}: waiting for payment` : 'Cash on delivery (not paid yet)';
    const text = [`${n.title}`, '', n.body, '', ...lines.map(l => `- ${l.name} x ${l.qty}: ${rupees(l.total)}`), '',
      `Total: ${rupees(o.total)}`, `Payment: ${pay}`, `Customer: ${row.customer_name}`, `Deliver to: ${[a.name, a.phone, a.line1, a.area, a.city, a.state, a.pin].filter(Boolean).join(', ')}`,
      '', `Open the dashboard: ${base}/dashboard.html`].join('\n');
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
      <h2 style="margin:0 0 8px">${esc(n.title)}</h2><p style="margin:0 0 12px">${esc(n.body)}</p>
      <table cellpadding="6" style="border-collapse:collapse">${lines.map(l => `<tr><td style="border-bottom:1px solid #ddd">${esc(l.name)} × ${l.qty}</td><td style="border-bottom:1px solid #ddd;text-align:right">${rupees(l.total)}</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td style="text-align:right"><b>${rupees(o.total)}</b></td></tr></table>
      <p>Payment: ${esc(pay)}<br>Customer: ${esc(row.customer_name)}<br>Deliver to: ${esc([a.name, a.phone, a.line1, a.area, a.city, a.state, a.pin].filter(Boolean).join(', '))}</p>
      <p><a href="${esc(base)}/dashboard.html">Open the dashboard</a></p></div>`;
    return { subject: `GEARUP: ${n.title}`, text, html };
  }
  async function sendEmail(id) {
    if (!S.claim.run(id).changes) return { skipped: true };          // already sent, being sent, or given up: never twice
    const cfg = mailConfig(), n = S.one.get(id), now = () => new Date().toISOString();
    if (!cfg.enabled) { S.done.run('off', now(), cfg.why, id); await mirror([id]); return { status: 'off' }; }
    try {
      const m = emailFor(n);
      await transport(cfg).sendMail({ from: cfg.from, to: cfg.to, subject: m.subject, text: m.text, html: m.html, headers: { 'X-Gearup-Notification': id } });
      S.done.run('sent', now(), null, id);
    } catch (e) {
      const why = scrub(String(e && (e.response || e.message) || e)).slice(0, 300);
      console.warn(`E-mail: notification ${id} could not be sent (${why}). It is tried again later.`);
      S.done.run('failed', now(), why, id);
    }
    await mirror([id]);
    return { status: S.one.get(id).email_status };
  }
  const running = new Set();
  function sendSoon(id) {
    const p = sendEmail(id).catch(e => console.warn('E-mail:', scrub(e.message))).finally(() => running.delete(p));
    running.add(p);
  }

  /* ---------- making notifications ---------- */
  function add(type, orderId, title, body) {
    const id = `${type}:${orderId}`;
    const r = S.ins.run(id, type, orderId, title, body, new Date().toISOString());
    if (!r.changes) return { id, duplicate: true };                   // this event was already notified
    mirror([id]);
    sendSoon(id);
    return { id, created: true };
  }
  function newOrder(orderId) {
    const row = S.order.get(orderId);
    if (!row) return null;
    const o = O.orderOut(row), n = o.items.reduce((s, i) => s + i.qty, 0), a = o.address || {}, p = o.payment || {};
    const how = p.method === 'online' ? `${p.label}, waiting for payment` : 'Cash on delivery';
    return add('new-order', o.id, `New order ${o.id} · ${rupees(o.total)}`, `${row.customer_name} ordered ${n} item${n > 1 ? 's' : ''} (${how}). Deliver to ${[a.city, a.pin].filter(Boolean).join(' ')}.`);
  }
  function paid(orderId) {
    const row = S.order.get(orderId);
    if (!row) return null;
    const o = O.orderOut(row), p = o.payment || {};
    if (!p.paid) return null;                                          // only for payments the server has verified
    return add('paid', o.id, `Payment received for ${o.id} · ${rupees(o.total)}`, `${row.customer_name} paid online (${p.label}, Razorpay test mode, payment ${p.razorpayPaymentId}). You can confirm the order now.`);
  }

  /* ---------- dashboard ---------- */
  function summary(limit = 20) {
    const counts = Object.fromEntries(S.unseen.all().map(r => [r.type, r.n]));
    const cfg = mailConfig();
    return {
      unseen: Object.values(counts).reduce((a, b) => a + b, 0), newOrders: counts['new-order'] || 0, paidUnseen: counts.paid || 0,
      email: cfg.enabled ? { enabled: true, to: masked(cfg.to) } : { enabled: false, why: cfg.why },
      items: S.list.all(Math.min(Math.max(Number(limit) || 20, 1), 100)).map(out)
    };
  }
  async function markSeen(ids) {
    const at = new Date().toISOString();
    const list = ids === 'all' ? S.unseenIds.all().map(r => r.id) : ids.map(String).slice(0, 200);
    for (const id of list) S.seenOne.run(at, id);
    await mirror(list);
    return summary();
  }

  /* failed e-mails and MongoDB copies are tried again every few minutes */
  async function retryRound() {
    for (const { id } of S.retry.all()) await sendEmail(id);
    if (sync.configured() && sync.connected()) await mirror(S.recent.all(new Date(Date.now() - 7 * 864e5).toISOString()).map(r => r.id));
  }
  function startRetries(ms = 5 * 60 * 1000) { const t = setInterval(() => retryRound().catch(() => {}), ms); t.unref?.(); return t; }

  return { newOrder, paid, summary, markSeen, sendEmail, retryRound, startRetries, flush: () => Promise.all([...running]) };
}
Object.assign(module.exports, { mailConfig, masked });
