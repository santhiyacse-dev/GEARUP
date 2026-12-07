/* Step 3: copy the SQLite data (backend/data/veera.db) into MongoDB.

   backupSqlite()  makes two backup copies before anything is copied: a complete .db file and a readable .json file
   readSqlite()    reads every table READ-ONLY and builds the MongoDB records (same ids, same relationships)
   checkLinks()    finds broken links (an order whose customer is missing, ...) BEFORE anything is written
   writeMongo()    writes everything in ONE transaction: either all records are saved, or none are
   verify()        reads everything back from MongoDB and compares it, field by field, with SQLite

   The SQLite file is opened read-only, so the migration can never change or delete the original data. */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB = path.join(__dirname, '..', 'data', 'veera.db');
const SITE = path.join(__dirname, '..', '..');
const json = (s, fallback = null) => { if (s === null || s === undefined || s === '') return fallback; return JSON.parse(s); };
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

function openReadOnly(file = process.env.DB_FILE || DEFAULT_DB) {
  if (!fs.existsSync(file)) throw new Error(`The SQLite database was not found at ${file}`);
  return new DatabaseSync(file, { readOnly: true });
}

/* list of tables -> rows, for the .json backup and for counting */
const TABLES = ['products', 'users', 'profiles', 'addresses', 'cart_items', 'wishlist', 'orders', 'order_items', 'order_events', 'reviews'];
const hasTable = (db, t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
function dumpTables(db) {
  const out = {};
  for (const t of TABLES) out[t] = !hasTable(db, t) ? [] : db.prepare(`SELECT rowid AS _rowid, * FROM "${t}" ORDER BY rowid`).all().map(r => ({ ...r }));
  return out;
}

/* 1. backup: backend/data/backups/veera-<date-time>.db (a full working copy) and .json (every table, readable) */
function backupSqlite(db, dir = path.join(path.dirname(DEFAULT_DB), 'backups')) {
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `veera-${stamp()}`);
  const dbFile = base + '.db', jsonFile = base + '.json';
  db.exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`);           // consistent copy, the original is not changed
  const tables = dumpTables(db);
  fs.writeFileSync(jsonFile, JSON.stringify({ createdAt: new Date().toISOString(), tables }, null, 1));
  /* prove the .db backup is complete: same row count in every table */
  const copy = new DatabaseSync(dbFile, { readOnly: true });
  try {
    for (const t of TABLES) {
      const a = tables[t].length, b = !hasTable(copy, t) ? 0 : copy.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n;
      if (a !== b) throw new Error(`Backup check failed: table ${t} has ${a} rows but the backup has ${b}`);
    }
  } finally { copy.close(); }
  return { dbFile, jsonFile, counts: Object.fromEntries(TABLES.map(t => [t, tables[t].length])) };
}

/* photo paths for a product, only when the photo files exist (other products are drawn by the website) */
function imagesOf(id, site = SITE) {
  const small = `/images/products/p${id}-600.jpg`, large = `/images/products/p${id}-1100.jpg`;
  return fs.existsSync(path.join(site, small)) ? { small, large: fs.existsSync(path.join(site, large)) ? large : small } : undefined;
}

/* customers (all, or the ids given) with their profile, addresses, cart and wishlist inside */
function userDocs(db, ids) {
  const where = ids ? `WHERE user_id IN (${ids.map(Number).join(',') || 'NULL'})` : '';
  const all = sql => db.prepare(sql).all().map(r => ({ ...r }));
  const byUser = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.user_id)) m.set(r.user_id, []); m.get(r.user_id).push(r); } return m; };
  const profiles = new Map(all(`SELECT * FROM profiles ${where}`).map(r => [r.user_id, json(r.data, {})]));
  const addresses = byUser(all(`SELECT * FROM addresses ${where} ORDER BY user_id, pos, rowid`));
  const carts = byUser(all(`SELECT * FROM cart_items ${where} ORDER BY user_id, rowid`));
  const wishes = byUser(all(`SELECT * FROM wishlist ${where} ORDER BY user_id, added_at, rowid`));
  return all(`SELECT * FROM users ${where.replace('user_id', 'id')} ORDER BY id`).map(u => ({
    _id: u.id, name: u.name, login: u.login, email: u.email, passwordHash: u.password_hash, isAdmin: !!u.is_admin,
    createdAt: u.created_at,
    profile: profiles.get(u.id) || {},
    addresses: (addresses.get(u.id) || []).map(a => ({ id: a.id, pos: a.pos, data: json(a.data, {}) })),
    cart: (carts.get(u.id) || []).map(c => ({ key: c.item_key, qty: c.qty })),
    wishlist: (wishes.get(u.id) || []).map(w => ({ productId: w.product_id, addedAt: w.added_at }))
  }));
}

/* orders (all, or the ids given) with their items, courier, tracking number and delivery history inside */
function orderDocs(db, ids) {
  const list = ids ? ids.map(String) : null;
  const where = list ? `WHERE order_id IN (${list.map(() => '?').join(',') || 'NULL'})` : '';
  const all = (sql, ...a) => db.prepare(sql).all(...a).map(r => ({ ...r }));
  const group = rows => { const m = new Map(); for (const r of rows) { if (!m.has(r.order_id)) m.set(r.order_id, []); m.get(r.order_id).push(r); } return m; };
  const items = group(all(`SELECT * FROM order_items ${where} ORDER BY rowid`, ...(list || [])));
  const events = !hasTable(db, 'order_events') ? new Map() : group(all(`SELECT * FROM order_events ${where} ORDER BY at, id`, ...(list || [])));
  return all(`SELECT * FROM orders ${where.replace('order_id', 'id')} ORDER BY created_at, rowid`, ...(list || [])).map(o => ({
    _id: o.id, userId: o.user_id, createdAt: o.created_at, sub: o.sub, ship: o.ship, total: o.total,
    address: json(o.address), payment: json(o.payment), cancelled: json(o.cancelled), rating: json(o.rating),
    status: o.status ?? null, courier: o.courier ?? null, trackingNumber: o.tracking ?? null, checkoutKey: o.checkout_key ?? null,
    items: (items.get(o.id) || []).map(i => ({ productId: i.product_id, qty: i.qty, price: i.price, opt: json(i.opt, { m: 0, c: 0, d: 0 }) })),
    history: (events.get(o.id) || []).map(e => ({ status: e.status, at: e.at, by: e.actor, note: e.note }))
  }));
}

/* products (all, or the ids given) as MongoDB records */
function productDocs(db, ids, site = SITE) {
  const where = ids ? `WHERE id IN (${ids.map(Number).filter(Number.isFinite).join(',') || 'NULL'})` : '';
  return db.prepare(`SELECT * FROM products ${where} ORDER BY id`).all().map(r => {
    const doc = {
      _id: r.id, name: r.name, brand: r.brand, cat: r.cat, sub: r.sub, sport: r.sport, d: r.d, c: r.c,
      price: r.price, was: r.was, rate: r.rate, rev: r.rev, info: r.info, tag: r.tag, stock: r.stock,
      active: !!r.active, catalogBase: { price: r.base_price ?? null, was: r.base_was ?? null, json: r.base_json ?? null },
      updatedAt: r.updated_at
    };
    const img = imagesOf(r.id, site);
    if (img) doc.images = img;
    return doc;
  });
}

/* 2. SQLite rows -> MongoDB records */
function readSqlite(db, site = SITE) {
  const all = sql => db.prepare(sql).all().map(r => ({ ...r }));

  const products = productDocs(db, null, site);

  const users = userDocs(db);
  const orders = orderDocs(db);

  const reviews = all('SELECT * FROM reviews ORDER BY id').map(r => ({
    _id: r.id, productId: r.product_id, userId: r.user_id, stars: r.stars, comment: r.comment, createdAt: r.created_at
  }));

  const orderItems = db.prepare('SELECT COUNT(*) AS n FROM order_items').get().n;
  return { products, users, orders, reviews, orderItems };
}

/* 3. broken links would be copied as broken links, so they stop the migration before anything is written */
function checkLinks(d) {
  const problems = [];
  const pid = new Set(d.products.map(p => p._id)), uid = new Set(d.users.map(u => u._id));
  for (const o of d.orders) {
    if (!uid.has(o.userId)) problems.push(`Order ${o._id} belongs to customer #${o.userId}, who does not exist.`);
    if (!o.items.length) problems.push(`Order ${o._id} has no items.`);
    for (const i of o.items) if (!pid.has(i.productId)) problems.push(`Order ${o._id} has product #${i.productId}, which does not exist.`);
  }
  for (const r of d.reviews) {
    if (!pid.has(r.productId)) problems.push(`Review #${r._id} is for product #${r.productId}, which does not exist.`);
    if (!uid.has(r.userId)) problems.push(`Review #${r._id} is by customer #${r.userId}, who does not exist.`);
  }
  const logins = new Set();
  for (const u of d.users) { if (logins.has(u.login)) problems.push(`Two customers use the sign-in name "${u.login}".`); logins.add(u.login); }
  return problems;
}

/* 4. write: "replace or insert" by id, so running it again never makes duplicates. All in one transaction. */
async function writeMongo(M, d, { mongoose }) {
  for (const m of [M.Product, M.User, M.Order, M.Review, M.Migration]) await m.init();   // creates collections and indexes
  const ops = list => list.map(doc => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } }));
  const result = {};
  await mongoose.connection.transaction(async session => {
    for (const [name, model, list] of [['products', M.Product, d.products], ['users', M.User, d.users], ['orders', M.Order, d.orders], ['reviews', M.Review, d.reviews]]) {
      if (!list.length) { result[name] = { inserted: 0, updated: 0 }; continue; }
      const r = await model.bulkWrite(ops(list), { session, ordered: true });
      result[name] = { inserted: r.upsertedCount, updated: r.matchedCount };
    }
  });
  return result;
}

/* the same value written in a fixed key order, to compare two records */
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().filter(n => x[n] !== undefined).map(n => [n, x[n]])) : x));

/* 5. read everything back and compare with SQLite */
async function verify(M, d) {
  const report = { counts: {}, mismatches: [] };
  for (const [name, model, list] of [['products', M.Product, d.products], ['users', M.User, d.users], ['orders', M.Order, d.orders], ['reviews', M.Review, d.reviews]]) {
    const docs = await model.find({ _id: { $in: list.map(x => x._id) } }).lean();
    const got = new Map(docs.map(x => [String(x._id), x]));
    report.counts[name] = { sqlite: list.length, mongodb: docs.length, mongodbTotal: await model.countDocuments() };
    for (const want of list) {
      const have = got.get(String(want._id));
      if (!have) report.mismatches.push(`${name} #${want._id} is missing in MongoDB`);
      else if (canon(have) !== canon(want)) {
        const keys = [...new Set([...Object.keys(want), ...Object.keys(have)])].filter(k => canon(want[k]) !== canon(have[k]));
        report.mismatches.push(`${name} #${want._id} differs in: ${keys.join(', ')}`);
      }
    }
  }
  /* links inside MongoDB */
  const orphanOrders = await M.Order.countDocuments({ userId: { $nin: d.users.map(u => u._id) } });
  if (orphanOrders) report.mismatches.push(`${orphanOrders} orders in MongoDB point to a missing customer`);
  report.orderItems = { sqlite: d.orderItems, mongodb: d.orders.length ? (await M.Order.aggregate([{ $match: { _id: { $in: d.orders.map(o => o._id) } } }, { $project: { n: { $size: '$items' } } }, { $group: { _id: null, n: { $sum: '$n' } } }]))[0]?.n || 0 : 0 };
  if (report.orderItems.sqlite !== report.orderItems.mongodb) report.mismatches.push(`order items: SQLite has ${report.orderItems.sqlite}, MongoDB has ${report.orderItems.mongodb}`);
  return report;
}

module.exports = { DEFAULT_DB, TABLES, openReadOnly, backupSqlite, readSqlite, productDocs, userDocs, orderDocs, checkLinks, writeMongo, verify, canon, dumpTables };
