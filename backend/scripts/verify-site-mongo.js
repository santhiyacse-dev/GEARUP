/* Step 3 test: can the website show the products that are now in MongoDB?

   Run inside the backend folder:
     npm run db:verify-site              compare, then stop
     npm run db:verify-site -- --serve   compare, then keep a preview shop running at http://localhost:3001
                                         whose products come from MongoDB (Ctrl+C to stop)

   How it works:
     A. the real backend with a temporary COPY of your SQLite database (what the website shows today)
     B. the real backend with products read from MongoDB
   Both answer the same website requests (/api/catalog.js that every page loads, product lists, product pages,
   categories and search). Every answer must be identical. Your SQLite file and MongoDB are only read. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { connectMongo, closeMongo, mongoose, scrub } = require('../src/mongo');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const Mig = require('../src/migrate');

const serve = process.argv.includes('--serve');
const PATHS = ['/api/catalog.js', '/api/categories', '/api/products?limit=100&page=1', '/api/products?limit=100&page=2',
  '/api/products?limit=100&page=3', '/api/products?sort=low&limit=100', '/api/products?q=cricket%20bat', '/api/products?q=shoes%20under%202000',
  '/api/products?brand=Yonex', '/api/products?inStock=1&limit=100', '/api/search/suggest?q=footbal', '/api/products/1', '/api/products/60', '/api/products/151', '/api/products/346'];

async function answers(db) {
  const app = createApp(db);
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const out = {};
  for (const p of PATHS) { const res = await fetch(base + p); out[p] = res.status + ' ' + await res.text(); }
  return { out, server };
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-verify-'));
  let a, b;
  try {
    await connectMongo();
    const M = require('../src/models');
    const docs = await M.Product.find().sort({ _id: 1 }).lean();
    if (!docs.length) throw new Error('MongoDB has no products yet. Run "npm run db:migrate" first.');
    console.log(`MongoDB products: ${docs.length}`);

    /* A: today's website, on a copy of SQLite */
    const src = Mig.openReadOnly();
    const sqliteIds = src.prepare('SELECT id FROM products ORDER BY id').all().map(r => r.id).join(',');
    if (sqliteIds !== docs.map(p => p._id).join(',')) throw new Error('MongoDB does not have exactly the same products as SQLite. Run "npm run db:migrate" again.');
    const copy = path.join(tmp, 'sqlite-copy.db');
    src.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`); src.close();
    const dbA = openDb(copy);
    a = await answers(dbA); a.server.close(); dbA.close();

    /* B: the same backend, products loaded from MongoDB */
    const dbB = openDb(':memory:');
    dbB.exec('DELETE FROM products');
    const ins = dbB.prepare(`INSERT INTO products (id, name, brand, cat, sub, sport, d, c, price, was, rate, rev, info, tag, stock, active, updated_at, base_price, base_was, base_json)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of docs) ins.run(p._id, p.name, p.brand, p.cat, p.sub, p.sport, p.d, p.c ?? null, p.price, p.was ?? null, p.rate, p.rev, p.info, p.tag ?? null,
      p.stock ?? null, p.active ? 1 : 0, p.updatedAt ?? null, p.catalogBase?.price ?? null, p.catalogBase?.was ?? null, p.catalogBase?.json ?? null);
    /* star ratings are worked out from reviews, so the MongoDB reviews (and their authors' names) come too */
    const reviews = await M.Review.find().lean();
    const authors = await M.User.find({ _id: { $in: reviews.map(r => r.userId) } }, { name: 1, login: 1 }).lean();
    for (const u of authors) dbB.prepare("INSERT INTO users (id, name, login, password_hash) VALUES (?, ?, ?, 'not-used')").run(u._id, u.name, u.login);
    for (const r of reviews) dbB.prepare('INSERT INTO reviews (id, product_id, user_id, stars, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(r._id, r.productId, r.userId, r.stars, r.comment, r.createdAt);
    b =await answers(dbB);

    let same = 0;
    for (const p of PATHS) {
      const ok = a.out[p] === b.out[p];
      if (ok) same++;
      console.log(`${ok ? '✔' : '✖'} ${p.padEnd(42)} ${a.out[p].slice(0, 3)} ${ok ? 'identical' : 'DIFFERENT'}`);
    }
    const n = JSON.parse(b.out['/api/products?limit=100&page=1'].slice(4)).total;
    console.log(`\nThe shop built from MongoDB lists ${n} products.`);
    if (same !== PATHS.length) { console.error(`✖ ${PATHS.length - same} of ${PATHS.length} answers differ.`); process.exitCode = 1; }
    else console.log(`✔ All ${PATHS.length} website requests give exactly the same answer with MongoDB products.`);

    if (serve && !process.exitCode) {
      b.server.close();
      const app = createApp(dbB);
      app.listen(3001, '127.0.0.1', () => console.log('\nPreview shop with products from MongoDB: http://localhost:3001   (Ctrl+C to stop)'));
      return;
    }
    b.server.close();
  } catch (e) {
    console.error('✖ ' + scrub(e.message)); process.exitCode = 1;
    if (b) b.server.close();
  }
  await closeMongo();
  fs.rmSync(tmp, { recursive: true, force: true });
})();
