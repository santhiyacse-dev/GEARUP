/* The product catalogue.
   - The website's store.js holds the search engine, the product options and the first 60 products.
     The server runs that file in a sandbox, so search and options are the same on both sides.
   - Products themselves (prices, stock, new and removed products) live in the database table "products".
     It is filled from store.js on first start; after that the admin dashboard changes it.
     attachDb(db) loads the table into the catalogue; reload() does it again after an admin change. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const STORE_JS = path.join(__dirname, '..', '..', 'store.js');
const CATALOG_JS = path.join(__dirname, '..', '..', 'catalog-data.js');   // brands and products

function loadCatalog() {
  const mem = {};
  const storage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  const sandbox = {
    window: {}, document: { addEventListener() {} },
    localStorage: storage, sessionStorage: storage, location: { href: '' }, console
  };
  sandbox.window = sandbox;   // in the browser, window is the global object
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(CATALOG_JS, 'utf8'), sandbox, { filename: 'catalog-data.js' });
  vm.runInContext(fs.readFileSync(STORE_JS, 'utf8'), sandbox, { filename: 'store.js' });
  const VG = sandbox.window.VG;
  if (!VG || !Array.isArray(VG.products)) throw new Error('store.js did not define window.VG.products');
  return VG;
}

let VG = loadCatalog();
let DB = null;
const FREE_SHIP = VG.FREE_SHIP, SHIP_FEE = VG.SHIP_FEE;

/* shop products only (removed ones are left out) */
const products = () => VG.products;
/* any product, including removed ones (old orders still need their names) */
const byId = id => VG.byId(Number(id)) || null;
const discountOf = p => VG.discountOf(p);
const sizesOf = p => { const v = VG.variantsOf(p); return v.label === 'Size' ? v.models : []; };
const stockOf = p => VG.stockOf(p);
/* can this product be sold in this quantity right now? returns an error message or null */
function sellable(p, qty) {
  if (!p || p.retired) return 'This product is no longer sold.';
  if (p.soon) return `${p.name} is coming soon and cannot be ordered yet.`;   // soon:true in catalog-data.js: preview only
  const s = stockOf(p);
  if (s !== null && qty > s) return s === 0 ? `${p.name} is out of stock.` : `Only ${s} of ${p.name} left in stock.`;
  return null;
}

/* ---------- database ---------- */
const COLS = ['id', 'name', 'brand', 'cat', 'sub', 'sport', 'd', 'c', 'price', 'was', 'rate', 'rev', 'info', 'tag', 'stock', 'active'];
const rowOut = r => ({ ...r, active: !!r.active });

function attachDb(db) {
  if (DB && DB !== db) VG = loadCatalog();          // a different database (tests): start from store.js again
  DB = db;
  const ins = db.prepare(`INSERT OR IGNORE INTO products (${COLS.join(', ')}, base_price, base_was, base_json, updated_at) VALUES (${COLS.map(() => '?').join(', ')}, ?, ?, ?, datetime('now'))`);
  const seed = VG.products.map(p => [p.id, p.name, p.brand, p.cat, p.sub, p.sport || '', p.d || 'gen', p.c || null,
    p.price, p.was || null, 0, 0, p.info || '', p.tag || null, Number.isInteger(p.stock) ? p.stock : null, 1, p.price, p.was || null, JSON.stringify(baseOf(p))]);
  db.exec('BEGIN');
  try { for (const s of seed) ins.run(...s); updatePrices(db); updateFields(db); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  reload();
}

/* New names, brands, categories, descriptions and stock from catalog-data.js reach the database,
   field by field, but never over a value the admin changed (same idea as the prices below).
   base_json = the catalogue values the row was last filled with. */
const SYNC = ['name', 'brand', 'cat', 'sub', 'sport', 'd', 'c', 'info', 'tag', 'stock'];
const baseOf = p => Object.fromEntries(SYNC.map(k => [k, p[k] ?? null]));
function updateFields(db) {
  let OLD = { fields: [], rows: {} };
  try { OLD = require('./old-catalog.json'); } catch { /* not needed for new databases */ }
  const rows = db.prepare(`SELECT id, ${SYNC.join(', ')}, base_json FROM products`).all();
  const save = db.prepare(`UPDATE products SET ${SYNC.map(k => k + ' = ?').join(', ')}, base_json = ?, updated_at = datetime('now') WHERE id = ?`);
  let changed = 0;
  for (const r of rows) {
    const p = VG.products.find(x => x.id === r.id);
    let base = r.base_json ? JSON.parse(r.base_json) : null;
    if (!base) {                                           // a row from before this update: its base is the previous catalogue
      const old = OLD.rows[r.id];
      if (!old) continue;                                  // the admin's own product
      base = Object.fromEntries(OLD.fields.map((f, i) => [f, old[i]]));
      base.stock = null;                                   // the previous catalogue did not track stock
    }
    if (!p) continue;
    const next = {}; let diff = false;
    for (const k of SYNC) {
      const now = r[k] ?? null, was = base[k] ?? null, want = p[k] ?? null;
      next[k] = now === was ? want : now;                  // untouched by the admin: take the new catalogue value
      if (next[k] !== now) diff = true;
    }
    if (diff || !r.base_json) { save.run(...SYNC.map(k => next[k]), JSON.stringify(baseOf(p)), r.id); if (diff) changed++; }
  }
  if (changed && process.env.NODE_ENV !== 'test') console.log(`Catalogue: ${changed} products updated from catalog-data.js`);
}

/* New catalogue prices from store.js reach the database, but never over a price the admin set.
   - base_price/base_was = the catalogue price the row was last filled with.
   - Rows from before this column existed: their base is the previous catalogue price (old-prices.json).
   - If the row's price and MRP are still the base ones, they take the new catalogue price. */
function updatePrices(db) {
  let OLD = {};
  try { OLD = require('./old-prices.json'); } catch { /* not needed for new databases */ }
  const rows = db.prepare('SELECT id, price, was, base_price, base_was FROM products').all();
  const setBase = db.prepare('UPDATE products SET base_price = ?, base_was = ? WHERE id = ?');
  const setPrice = db.prepare("UPDATE products SET price = ?, was = ?, base_price = ?, base_was = ?, updated_at = datetime('now') WHERE id = ?");
  let changed = 0;
  for (const r of rows) {
    const p = VG.products.find(x => x.id === r.id);
    if (r.base_price === null) {
      const old = OLD[r.id];
      if (!old) continue;                                                     // the admin's own product: not from store.js
      r.base_price = old[0]; r.base_was = old[1]; setBase.run(old[0], old[1], r.id);
    }
    if (!p) continue;
    const untouched = r.price === r.base_price && (r.was ?? null) === (r.base_was ?? null);
    const newPrice = p.price, newWas = p.was || null;
    if (untouched && (r.price !== newPrice || (r.was ?? null) !== newWas)) { setPrice.run(newPrice, newWas, newPrice, newWas, r.id); changed++; }
  }
  if (changed && process.env.NODE_ENV !== 'test') console.log(`Catalogue: ${changed} product prices updated from store.js`);
}
/* ratings come only from real customer reviews: average stars and how many reviews */
function ratings() {
  const m = new Map();
  if (!DB) return m;
  for (const r of DB.prepare('SELECT product_id, AVG(stars) AS avg, COUNT(*) AS n FROM reviews GROUP BY product_id').all()) {
    m.set(r.product_id, { rate: Math.round(r.avg * 10) / 10, rev: r.n });
  }
  return m;
}
/* rows in the shape store.js's applyLive() expects (sent to the browser by /api/catalog.js) */
function liveRows() {
  if (!DB) return [];
  const R = ratings();
  return DB.prepare('SELECT * FROM products ORDER BY id').all().map(r => {
    const o = rowOut(r); delete o.base_price; delete o.base_was; delete o.base_json;
    const x = R.get(r.id) || { rate: 0, rev: 0 };
    o.rate = x.rate; o.rev = x.rev;
    o.soon = !!(VG.byId(r.id) || {}).soon;   // Coming Soon (from catalog-data.js): shown, never sold
    return o;
  });
}
function reload() {
  if (!DB) return;
  VG.applyLive(liveRows());
}

/* ---------- views ---------- */
/* public view of a product: everything the shop shows, plus discount, stock and options */
function view(p) {
  const v = VG.variantsOf(p), s = stockOf(p);
  return {
    id: p.id, name: p.name, brand: p.brand, department: VG.deptOf(p), category: p.cat, subCategory: p.sub, sport: p.sport,
    type: VG.typeOf[p.d] || 'Other', price: p.price, mrp: p.was || p.price, discount: discountOf(p),
    rating: p.rate, reviews: p.rev, info: p.info, tag: p.tag || null,
    stock: s, inStock: VG.inStock(p), comingSoon: VG.isSoon(p),   // Coming Soon: shown, never sold
    image: `/images/products/p${p.id}-600.jpg`, imageLarge: `/images/products/p${p.id}-1100.jpg`,
    options: { label: v.label, models: v.models, colors: v.colors, designs: v.designs },
    freeDelivery: p.price >= FREE_SHIP
  };
}

/* clamp a chosen option {m,c,d} to what the product actually offers */
function cleanOpt(p, o) {
  const v = VG.variantsOf(p), n = (x, len) => (Number.isInteger(x) && x >= 0 && x < len ? x : 0);
  o = o || {};
  return { m: n(o.m, v.models.length), c: n(o.c, v.colors.length), d: n(o.d, v.designs.length) };
}

const SORTS = {
  low: (a, b) => a.price - b.price,
  high: (a, b) => b.price - a.price,
  rate: (a, b) => b.rate - a.rate || b.rev - a.rev,
  pop: (a, b) => b.rev * b.rate - a.rev * a.rate,
  new: (a, b) => b.id - a.id,
  disc: (a, b) => discountOf(b) - discountOf(a)
};

/* search + filters + sort + pages, same rules as the shop page */
function query(params = {}) {
  const list = (s) => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
  const q = String(params.q || '').trim();
  let rows = q ? VG.search(q) : VG.products.slice();
  const fix = q ? VG.didYouMean() : '';
  const sp = q ? VG.searchPrice() : null;   // "shoes under 500" -> { min: 0, max: 500, label: 'up to ₹500' }
  const depts = list(params.department);
  const cats = list(params.category), subs = list(params.sub), brands = list(params.brand), sizes = list(params.size);
  const min = Number(params.minPrice) || 0, max = Number(params.maxPrice) || Infinity;
  const minRate = Number(params.minRating) || 0, minDisc = Number(params.minDiscount) || 0;
  const inStockOnly = params.inStock === '1' || params.inStock === 'true';
  rows = rows.filter(p => !p.retired && (!depts.length || depts.includes(VG.deptOf(p))) &&
    (!cats.length || cats.includes(p.cat)) && (!subs.length || subs.includes(p.sub)) &&
    (!brands.length || brands.includes(p.brand)) && (!sizes.length || sizesOf(p).some(s => sizes.includes(s))) &&
    p.price >= min && p.price <= max && p.rate >= minRate && discountOf(p) >= minDisc &&
    (!params.color || VG.variantsOf(p).colors.includes(params.color)) &&
    (!inStockOnly || stockOf(p) !== 0));
  if (SORTS[params.sort]) rows.sort(SORTS[params.sort]);
  const limit = Math.min(Math.max(parseInt(params.limit, 10) || 24, 1), 100);
  const page = Math.max(parseInt(params.page, 10) || 1, 1);
  return {
    total: rows.length, page, limit, pages: Math.max(1, Math.ceil(rows.length / limit)),
    correctedQuery: fix || null,
    priceFromSearch: sp ? { min: sp.min, max: sp.max, label: sp.label } : null,
    products: rows.slice((page - 1) * limit, page * limit).map(view)
  };
}

/* getters, so other files always see the current catalogue */
module.exports = {
  get VG() { return VG; },
  get products() { return products(); },
  get CATS() { return VG.CATS; },
  get SUBS() { return VG.SUBS; },
  get BRANDS() { return VG.BRANDS; },
  FREE_SHIP, SHIP_FEE, COLS,
  byId, view, cleanOpt, query, discountOf, stockOf, sellable, attachDb, reload, liveRows
};
