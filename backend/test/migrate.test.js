/* Step 3 migration tests: backup, reading SQLite into MongoDB records, broken-link checks.
   No network: MongoDB itself is tested by "npm run db:migrate" and "npm run db:verify-site". */
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const Mig = require('../src/migrate');

/* a real database file, filled by the app (261 products), plus one customer with an order */
function sample() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-mig-'));
  const file = path.join(dir, 'veera.db');
  const db = openDb(file); createApp(db);
  db.exec(`INSERT INTO users (id,name,login,email,password_hash) VALUES (7,'Asha','asha','a@test','$2a$12$hash');
    INSERT INTO profiles VALUES (7,'{"city":"Chennai"}');
    INSERT INTO addresses VALUES ('a1',7,0,'{"city":"Chennai"}');
    INSERT INTO cart_items VALUES (7,'12~0~0~0',2);
    INSERT INTO wishlist VALUES (7,33,'2026-11-05 09:00:00');
    INSERT INTO orders (id,user_id,created_at,sub,ship,total,address,payment) VALUES ('VG-1',7,'2026-11-10',1000,0,1000,NULL,'{"method":"cod","paid":false}');
    INSERT INTO order_items VALUES ('VG-1',12,2,500,'{"m":0,"c":1,"d":0}');
    INSERT INTO reviews (id,product_id,user_id,stars,comment) VALUES (3,12,7,5,'nice');`);
  db.close();
  return { dir, file };
}

test('backup makes a complete copy and leaves the original unchanged', () => {
  const { dir, file } = sample();
  const before = fs.readFileSync(file);
  const src = Mig.openReadOnly(file);
  const b = Mig.backupSqlite(src, path.join(dir, 'backups'));
  src.close();
  assert.equal(b.counts.products, 261); assert.equal(b.counts.orders, 1);
  const copy = new DatabaseSync(b.dbFile, { readOnly: true });
  assert.equal(copy.prepare('SELECT COUNT(*) n FROM products').get().n, 261); copy.close();
  assert.equal(JSON.parse(fs.readFileSync(b.jsonFile, 'utf8')).tables.order_items.length, 1);
  assert.ok(before.equals(fs.readFileSync(file)), 'the original database file did not change');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the SQLite database is opened read-only', () => {
  const { dir, file } = sample();
  const db = Mig.openReadOnly(file);
  assert.throws(() => db.exec('DELETE FROM products'), /readonly/i);
  db.close(); fs.rmSync(dir, { recursive: true, force: true });
});

test('records keep their ids, details and relationships', () => {
  const { dir, file } = sample();
  const db = Mig.openReadOnly(file);
  const d = Mig.readSqlite(db);
  const rows = db.prepare('SELECT * FROM products ORDER BY id').all();
  db.close();
  assert.equal(d.products.length, 261);
  for (const r of rows) {
    const p = d.products.find(x => x._id === r.id);
    for (const k of ['name', 'brand', 'cat', 'sub', 'sport', 'd', 'c', 'price', 'was', 'info', 'tag', 'stock']) assert.deepEqual(p[k], r[k], `product ${r.id} ${k}`);
    assert.equal(p.active, !!r.active);
  }
  assert.deepEqual(d.products.find(p => p._id === 1).images, { small: '/images/products/p1-600.jpg', large: '/images/products/p1-1100.jpg' });
  const u = d.users[0];
  assert.equal(u._id, 7); assert.equal(u.passwordHash, '$2a$12$hash'); assert.deepEqual(u.profile, { city: 'Chennai' });
  assert.deepEqual(u.cart, [{ key: '12~0~0~0', qty: 2 }]); assert.deepEqual(u.wishlist, [{ productId: 33, addedAt: '2026-11-05 09:00:00' }]);
  assert.deepEqual(d.orders[0].items, [{ productId: 12, qty: 2, price: 500, opt: { m: 0, c: 1, d: 0 } }]);
  assert.equal(d.orders[0].userId, 7); assert.equal(d.reviews[0].productId, 12);
  assert.deepEqual(Mig.checkLinks(d), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('broken links stop the migration', () => {
  const d = { products: [{ _id: 1 }], users: [{ _id: 2, login: 'x' }],
    orders: [{ _id: 'VG-9', userId: 99, items: [{ productId: 5 }] }], reviews: [{ _id: 1, productId: 1, userId: 3 }] };
  const p = Mig.checkLinks(d).join('\n');
  assert.match(p, /customer #99/); assert.match(p, /product #5/); assert.match(p, /customer #3/);
});

test('record comparison ignores key order but not values', () => {
  assert.equal(Mig.canon({ a: 1, b: { c: 2, d: 3 } }), Mig.canon({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(Mig.canon({ a: 1 }), Mig.canon({ a: 2 }));
});
