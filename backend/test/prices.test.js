/* Price tests: affordable catalogue, price ranges, budget levels, and the safe price update for older databases.
   Run with  npm test */
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const C = require('../src/catalog');

test('every price range and budget level has products, with honest MRPs', () => {
  const db = openDb(':memory:'); C.attachDb(db);
  const ps = C.products;
  const count = (a, b) => ps.filter(p => p.price >= a && p.price <= b).length;
  // the price filters on the Products page
  for (const [a, b] of [[0, 199], [200, 500], [501, 1000], [1001, 2000], [2001, 5000], [5001, 1e12]]) assert.ok(count(a, b) >= 4, `range ${a}–${b}`);
  // many products are affordable; only a few are premium (real brand prices, so not every item can be cheap)
  assert.ok(count(0, 999) >= ps.length * 0.45, 'almost half the store is under ₹1,000');
  assert.ok(count(5000, 1e12) <= ps.length * 0.15, 'premium is a small part of the store');
  // MRP is always above the selling price
  assert.ok(ps.every(p => !p.was || p.was > p.price));
  // affordable gear in each sport the brief names
  for (const cat of ['Cricket', 'Football', 'Volleyball', 'Basketball', 'Badminton', 'Gym & Fitness']) {
    assert.ok(ps.some(p => p.cat === cat && p.price <= 350), `budget ${cat}`);
  }
  // budget levels and cheaper alternatives
  assert.equal(C.VG.tierOf(C.byId(244)).key, 'budget');
  assert.equal(C.VG.tierOf(C.byId(1)).key, 'mid');
  assert.equal(C.VG.tierOf(C.byId(8)).key, 'premium');
  const alts = C.VG.cheaperThan(C.byId(8));
  assert.ok(alts.length > 0 && alts.every(p => p.price < C.byId(8).price && p.cat === 'Cricket'));
  // the product's own options: PVC dumbbells are 1–3 kg, not 10 kg
  assert.deepEqual([...C.VG.variantsOf(C.byId(291)).models], ['2 × 1 kg', '2 × 2 kg', '2 × 3 kg']);
  // free delivery from ₹499
  assert.equal(C.FREE_SHIP, 499); assert.equal(C.SHIP_FEE, 49);
  db.close();
});

test('an older database gets the new prices, but keeps prices the admin changed', () => {
  const db = openDb(':memory:');
  // a database filled before this update: old catalogue prices, no base_price yet
  const ins = db.prepare(`INSERT INTO products (id, name, brand, cat, sub, sport, d, price, was, active) VALUES (?, ?, '', 'Cricket', 'X', '', 'gen', ?, ?, 1)`);
  ins.run(8, 'Willow cricket bat', 12699, 14999);      // untouched: old catalogue price
  ins.run(9, 'Test match leather ball', 1500, 2499);   // the admin lowered it to ₹1,500
  ins.run(1001, 'Shop special', 777, 999);             // the admin's own product
  C.attachDb(db);
  const row = id => db.prepare('SELECT price, was, base_price FROM products WHERE id = ?').get(id);
  assert.deepEqual({ ...row(8) }, { price: 9999, was: null, base_price: 9999 }, 'catalogue price updated');
  assert.equal(row(9).price, 1500, "the admin's price is kept");
  assert.equal(row(1001).price, 777, "the admin's product is untouched");
  assert.equal(db.prepare('SELECT name, brand FROM products WHERE id = 8').get().name, 'SS Ton English willow bat', 'catalogue name updated');
  assert.equal(db.prepare('SELECT name FROM products WHERE id = 9').get().name, 'SG Club leather cricket ball', 'name updated even where the admin changed the price');
  assert.equal(C.byId(8).price, 9999, 'the shop sees the new price');
  // starting again changes nothing more
  C.attachDb(openDb(':memory:'));
  db.close();
});
