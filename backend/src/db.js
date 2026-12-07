/* SQLite database (built into Node 22.13+, no extra install).
   One file: backend/data/veera.db. Tables are created on first start. */
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

function openDb(file) {
  const target = file || process.env.DB_FILE || path.join(__dirname, '..', 'data', 'veera.db');
  if (target !== ':memory:') fs.mkdirSync(path.dirname(target), { recursive: true });
  const db = new DatabaseSync(target);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      login         TEXT NOT NULL UNIQUE,      -- lower-case name or email used to sign in
      email         TEXT,
      password_hash TEXT NOT NULL,
      is_admin      INTEGER NOT NULL DEFAULT 0,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data    TEXT NOT NULL DEFAULT '{}'        -- JSON: name, email, phone, city, sport, shoe size...
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,                   -- "productId~model~colour~design"
      qty     INTEGER NOT NULL CHECK (qty > 0),
      PRIMARY KEY (user_id, item_key)
    );

    CREATE TABLE IF NOT EXISTS wishlist (
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      added_at   TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id      TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pos     INTEGER NOT NULL DEFAULT 0,
      data    TEXT NOT NULL,                    -- JSON address
      PRIMARY KEY (user_id, id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id         TEXT PRIMARY KEY,              -- "VG-123456"
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      sub        INTEGER NOT NULL,
      ship       INTEGER NOT NULL,
      total      INTEGER NOT NULL,
      address    TEXT,                          -- JSON
      payment    TEXT NOT NULL,                 -- JSON {method,label,paid}
      cancelled  TEXT,                          -- JSON {date,reason,refund} or NULL
      rating     TEXT                           -- JSON {stars,comment,date} or NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      qty        INTEGER NOT NULL,
      price      INTEGER NOT NULL,              -- unit price charged, in rupees
      opt        TEXT NOT NULL DEFAULT '{"m":0,"c":0,"d":0}'
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);

    /* the product catalogue, managed from the admin dashboard.
       Filled from ../store.js on first start; after that this table is the source of truth. */
    CREATE TABLE IF NOT EXISTS products (
      id         INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      brand      TEXT NOT NULL DEFAULT '',
      cat        TEXT NOT NULL,                 -- main category, e.g. "Cricket"
      sub        TEXT NOT NULL,                 -- sub-category, e.g. "Cricket Bats"
      sport      TEXT NOT NULL DEFAULT '',
      d          TEXT NOT NULL DEFAULT 'gen',   -- product type (picks the drawing and the options)
      c          TEXT,                          -- drawing colour
      price      INTEGER NOT NULL CHECK (price > 0),
      was        INTEGER,                       -- price before discount (MRP)
      rate       REAL NOT NULL DEFAULT 0,
      rev        INTEGER NOT NULL DEFAULT 0,
      info       TEXT NOT NULL DEFAULT '',
      tag        TEXT,
      stock      INTEGER CHECK (stock IS NULL OR stock >= 0),   -- NULL = not tracked
      active     INTEGER NOT NULL DEFAULT 1,    -- 0 = removed from the store
      updated_at TEXT
    );

    /* product reviews: only from customers who bought the product (one review per customer per product).
       The shop's ratings are worked out from this table, so every rating is a real one. */
    CREATE TABLE IF NOT EXISTS reviews (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
      comment    TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (product_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);
  `);
  /* delivery (Step 4): the order's status, courier and tracking number, and a history of every status change */
  const cols = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
  if (!cols.includes('status')) db.exec('ALTER TABLE orders ADD COLUMN status TEXT');
  if (!cols.includes('courier')) db.exec('ALTER TABLE orders ADD COLUMN courier TEXT');
  if (!cols.includes('tracking')) db.exec('ALTER TABLE orders ADD COLUMN tracking TEXT');
  /* checkout (Step 5): the browser's one-time key per checkout, so pressing "Place order" twice makes one order */
  if (!cols.includes('checkout_key')) db.exec('ALTER TABLE orders ADD COLUMN checkout_key TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_checkout_key ON orders(user_id, checkout_key) WHERE checkout_key IS NOT NULL');
  db.exec(`CREATE TABLE IF NOT EXISTS order_events (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status   TEXT NOT NULL,                     -- the status the order moved to
      at       TEXT NOT NULL,                     -- date and time (ISO, UTC)
      actor    TEXT NOT NULL DEFAULT 'store',     -- who changed it: customer | store | system
      note     TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id, at);`);
  /* Orders from before Step 4 had no stored status (it was worked out from the order's age).
     That automatic rule is gone: give them a real status and a starting history, once. */
  tx(db, () => {
    for (const o of db.prepare('SELECT id, created_at, status, cancelled FROM orders WHERE status IS NULL OR id NOT IN (SELECT order_id FROM order_events)').all()) {
      const cancelled = o.cancelled ? JSON.parse(o.cancelled) : null;
      const status = cancelled ? 'Cancelled' : (o.status || 'Pending');
      if (o.status !== status) db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, o.id);
      if (db.prepare('SELECT 1 FROM order_events WHERE order_id = ?').get(o.id)) continue;
      const ev = db.prepare('INSERT INTO order_events (order_id, status, at, actor, note) VALUES (?, ?, ?, ?, ?)');
      ev.run(o.id, 'Pending', o.created_at, 'customer', 'Order placed');
      if (status !== 'Pending' && status !== 'Cancelled') ev.run(o.id, status, o.created_at, 'system', 'Status set before delivery history was kept');
      if (cancelled) ev.run(o.id, 'Cancelled', cancelled.date || o.created_at, cancelled.byStore ? 'store' : 'customer', cancelled.reason || '');
    }
  });
  /* products remember the catalogue price they were last filled with (base_price / base_was).
     If price still equals base_price, the admin has not changed it, so a new catalogue price may replace it. */
  const pcols = db.prepare('PRAGMA table_info(products)').all().map(c => c.name);
  if (!pcols.includes('base_price')) db.exec('ALTER TABLE products ADD COLUMN base_price INTEGER');
  if (!pcols.includes('base_was')) db.exec('ALTER TABLE products ADD COLUMN base_was INTEGER');
  /* the same idea for the other catalogue fields (name, brand, category, stock...): JSON of the values last filled in */
  if (!pcols.includes('base_json')) db.exec('ALTER TABLE products ADD COLUMN base_json TEXT');
  /* owner notifications (Step 7). The id is "<type>:<order number>", so one event can never be stored (or e-mailed) twice */
  db.exec(`CREATE TABLE IF NOT EXISTS notifications (
      id          TEXT PRIMARY KEY,                -- "new-order:VG-12345678" | "paid:VG-12345678"
      type        TEXT NOT NULL,
      order_id    TEXT NOT NULL,
      title       TEXT NOT NULL,
      body        TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL,
      seen_at     TEXT,                            -- set when the owner has seen it in the dashboard
      email_status TEXT,                           -- NULL (not tried) | sending | sent | failed | off
      email_at    TEXT,
      email_error TEXT,
      email_tries INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);`);
  return db;
}

/* run several statements as one unit: all succeed or none */
function tx(db, fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { openDb, tx };
