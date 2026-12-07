/* Public product endpoints:
   GET /api/products            search, filter, sort, pages
   GET /api/products/:id        one product, with similar products
   GET /api/categories          categories, sub-categories and brands with counts
   GET /api/search/suggest?q=   quick suggestions while typing
   GET /api/catalog.js          the live catalogue as a script: pages load it right after store.js,
                                so prices, stock and products changed in the admin dashboard show everywhere */
const express = require('express');
const C = require('../catalog');

module.exports = () => {
  const r = express.Router();

  r.get('/catalog.js', (req, res) => {
    const rows = JSON.stringify(C.liveRows()).replace(/</g, '\\u003c');
    res.set({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.send(`/* live catalogue from the Veera Gearup database */\nif(window.VG&&VG.applyLive)VG.applyLive(${rows});\n`);
  });

  r.get('/products', (req, res) => res.json(C.query(req.query)));

  r.get('/products/:id', (req, res) => {
    const p = C.byId(req.params.id);
    if (!p) return res.status(404).json({ error: 'Product not found.' });
    const similar = C.products.filter(x => x.id !== p.id && x.sub === p.sub)
      .concat(C.products.filter(x => x.id !== p.id && x.sub !== p.sub && x.cat === p.cat)).slice(0, 8);
    res.json({ product: C.view(p), similar: similar.map(C.view) });
  });

  r.get('/categories', (req, res) => {
    const count = f => C.products.filter(f).length;
    res.json({
      categories: C.CATS.map(c => ({
        name: c, count: count(p => p.cat === c),
        subCategories: [...new Set(C.products.filter(p => p.cat === c).map(p => p.sub))].map(s => ({ name: s, count: count(p => p.sub === s) }))
      })),
      brands: C.BRANDS.map(b => ({ name: b, count: count(p => p.brand === b) }))
    });
  });

  r.get('/search/suggest', (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (!q) return res.json({ query: '', correctedQuery: null, categories: [], products: [] });
    const hits = C.VG.search(q);
    const fix = C.VG.didYouMean() || null;
    const sp = C.VG.searchPrice();
    res.json({
      query: q, correctedQuery: fix, total: hits.length,
      priceFromSearch: sp ? { min: sp.min, max: sp.max, label: sp.label } : null,
      categories: C.VG.catsFor(fix || q).slice(0, 3).map(c => ({ name: c.label, category: c.cat, subCategory: c.sub || null, count: c.count })),
      products: hits.slice(0, 6).map(p => ({ id: p.id, name: p.name, brand: p.brand, price: p.price, discount: C.discountOf(p), image: `/images/products/p${p.id}-600.jpg` }))
    });
  });

  return r;
};
