/* Product reviews: the only source of the shop's ratings, so every star shown is a real customer's.
   GET  /api/products/:id/reviews   anyone: the reviews, the star summary, and (when signed in) whether you may review
   POST /api/products/:id/reviews   signed in: {stars: 1–5, comment} — only for a product you bought and received;
                                    sending it again changes your review */
const express = require('express');
const C = require('../catalog');
const O = require('../orders');
const { requireAuth, userFrom } = require('../auth');

/* "Muthu Kumar" -> "Muthu K." (reviews never show full names) */
const shortName = n => { const w = String(n || 'Customer').trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : w[0]; };

module.exports = db => {
  const r = express.Router();
  const S = {
    list: db.prepare(`SELECT r.id, r.user_id, r.stars, r.comment, r.created_at, u.name FROM reviews r JOIN users u ON u.id = r.user_id
                      WHERE r.product_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 50`),
    counts: db.prepare('SELECT stars, COUNT(*) AS n FROM reviews WHERE product_id = ? GROUP BY stars'),
    mine: db.prepare('SELECT stars, comment, created_at FROM reviews WHERE product_id = ? AND user_id = ?'),
    bought: db.prepare(`SELECT o.created_at, o.cancelled, o.status FROM orders o JOIN order_items i ON i.order_id = o.id
                        WHERE o.user_id = ? AND i.product_id = ?`),
    save: db.prepare(`INSERT INTO reviews (product_id, user_id, stars, comment) VALUES (?, ?, ?, ?)
                      ON CONFLICT(product_id, user_id) DO UPDATE SET stars = excluded.stars, comment = excluded.comment, created_at = datetime('now')`)
  };

  /* may this customer review this product? they must have received it in an order that was not cancelled */
  function eligibility(userId, productId) {
    const orders = S.bought.all(userId, productId).map(o => ({ date: o.created_at, cancelled: O.json(o.cancelled), status: o.status }));
    if (!orders.length) return { canReview: false, reason: 'Only customers who bought this product can review it.' };
    if (!orders.some(o => O.statusOf(o) === 'Delivered')) return { canReview: false, reason: 'You can review this product once your order is delivered.' };
    return { canReview: true, reason: null };
  }

  r.get('/products/:id/reviews', (req, res) => {
    const p = C.byId(req.params.id);
    if (!p) return res.status(404).json({ error: 'Product not found.' });
    const stars = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const c of S.counts.all(p.id)) stars[c.stars] = c.n;
    const count = Object.values(stars).reduce((a, b) => a + b, 0);
    const avg = count ? Math.round(Object.entries(stars).reduce((s, [k, n]) => s + k * n, 0) / count * 10) / 10 : 0;
    const me = userFrom(req);
    const you = me ? { ...eligibility(me.id, p.id), review: S.mine.get(p.id, me.id) || null } : { canReview: false, reason: 'Sign in to review products you bought.', review: null };
    res.json({
      summary: { rating: avg, count, stars },
      reviews: S.list.all(p.id).map(x => ({ stars: x.stars, comment: x.comment, name: shortName(x.name), date: x.created_at, mine: !!me && x.user_id === me.id, verified: true })),
      you
    });
  });

  r.post('/products/:id/reviews', requireAuth, (req, res) => {
    const p = C.byId(req.params.id);
    if (!p) return res.status(404).json({ error: 'Product not found.' });
    const stars = Number(req.body && req.body.stars);
    const comment = String((req.body && req.body.comment) || '').trim().slice(0, 1000);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return res.status(400).json({ error: 'Please choose 1 to 5 stars.' });
    const e = eligibility(req.user.id, p.id);
    if (!e.canReview) return res.status(403).json({ error: e.reason });
    S.save.run(p.id, req.user.id, stars, comment);
    C.reload();                                   // the new average shows in the shop straight away
    const q = C.byId(p.id);
    res.status(201).json({ ok: true, rating: q.rate, reviews: q.rev });
  });

  return r;
};
