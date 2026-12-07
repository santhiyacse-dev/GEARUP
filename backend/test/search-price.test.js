/* Search with prices: "shoes under 500", "500 to 1000", "above 2500", "cheap shoes" ...
   Run with  npm test */
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const C = require('../src/catalog');

const db = openDb(':memory:'); C.attachDb(db);
const find = q => C.VG.search(q);
const isShoe = p => p.cat === 'Sports Shoes';

test('"shoes under 500" shows the shoes priced at ₹500', () => {
  for (const q of ['shoes under 500', 'Shoes Under ₹500', 'shoes below rs 500', 'under 500 shoes', 'shoes 500', 'shoes upto ₹500/-']) {
    const r = find(q);
    assert.ok(r.length >= 2, q);
    assert.ok(r.every(p => isShoe(p) && p.price <= 500), q);
    assert.equal(C.VG.searchPrice().max, 500, q);
  }
});

test('every shoe price range has shoes, and only shoes in that range', () => {
  const ranges = { 'shoes 500 to 700': [500, 700], 'shoes ₹700-₹1,000': [700, 1000], 'shoes between 1000 and 1500': [1000, 1500],
    'shoes 1500 – 2500': [1500, 2500], 'shoes above 2500': [2501, Infinity], 'shoes 1k-2.5k': [1000, 2500] };
  for (const [q, [a, b]] of Object.entries(ranges)) {
    const r = find(q);
    assert.ok(r.length >= 4, `${q}: ${r.length}`);
    assert.ok(r.every(p => isShoe(p) && p.price >= a && p.price <= b), q);
  }
  assert.ok(C.products.filter(isShoe).every(p => p.price >= 500), 'shoes start from ₹500');
});

test('price words work with any product, alone, and with spelling mistakes', () => {
  const r = find('under 300');
  assert.ok(r.length > 10 && r.every(p => p.price <= 300));
  assert.ok(find('criket bat under 1000').every(p => p.cat === 'Cricket' && p.price <= 1000));
  assert.ok(find('cheap shoes').every(p => isShoe(p) && p.price < 1000));
  assert.ok(find('sneakers under 1000').length >= 5);
  assert.equal(C.VG.searchPrice().label, 'up to ₹1,000');
  find('shoes above 2500'); assert.equal(C.VG.searchPrice().label, 'above ₹2,500');
  // sizes and weights are not prices
  find('dumbbells 2 to 5 kg'); assert.equal(C.VG.searchPrice(), null);
  // searches without a price still work as before
  assert.ok(find('shoes').length >= 36); assert.equal(C.VG.searchPrice(), null);
});

test('the products API applies the price from the search', async () => {
  const r = C.query({ q: 'shoes under 500', limit: 100 });
  assert.ok(r.total >= 2 && r.products.every(p => p.price <= 500));
  assert.deepEqual(r.priceFromSearch, { min: 0, max: 500, label: 'up to ₹500' });
  db.close();
});
