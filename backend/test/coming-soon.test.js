/* Coming Soon products (soon:true in catalog-data.js): shown in the shop, never sold — not even with stock. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/catalog');

const soon = C.VG.products.filter(p => p.soon);

test('the 63 new products are in the catalogue as Coming Soon, the old ones are not', () => {
  assert.equal(soon.length, 63);
  assert.ok(soon.every(p => p.id >= 350 && p.id <= 412 && p.stock === 0));
  assert.ok(C.VG.products.filter(p => p.id < 350).every(p => !p.soon), 'no existing product became Coming Soon');
});

test('shop code: never in stock, never added to the cart, a clear reason', () => {
  for (const p of soon) {
    assert.equal(C.VG.inStock(p), false);
    assert.equal(C.VG.isSoon(p), true);
    assert.equal(C.VG.addToCart(p.id), false, 'not added: #' + p.id);
    assert.match(C.VG.whyNot(p), /coming soon/);
  }
  assert.equal(C.VG.whyNot(C.VG.byId(3)), 'out of stock');
});

test('even with stock set (e.g. by mistake), a Coming Soon product cannot be ordered', () => {
  const p = C.VG.byId(363), was = p.stock;
  try {
    p.stock = 50;
    assert.equal(C.VG.inStock(p), false);
    assert.match(C.sellable(p, 1), /coming soon and cannot be ordered yet/);
  } finally { p.stock = was; }
});

test('the server still sells normal products as before', () => {
  const p = C.VG.products.find(x => !x.soon && x.id < 350 && (x.stock === null || x.stock > 0));
  assert.equal(C.sellable(p, 1), null);
});
