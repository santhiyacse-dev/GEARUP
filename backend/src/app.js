/* Builds the Express app: JSON API under /api, and the website's pages and images from the folder above. */
const path = require('node:path');
const express = require('express');
const C = require('./catalog');

function createApp(db) {
  C.attachDb(db);   // load products, prices and stock from the database
  require('./auth').useDb(db);   // the owner check reads the users table
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  /* JSON bodies. The Razorpay webhook's body is also kept exactly as it arrived: its signature is checked on those bytes. */
  app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { if (req.originalUrl.startsWith('/api/payments/razorpay/webhook')) req.rawBody = Buffer.from(buf); } }));

  /* basic safety headers */
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN' });
    next();
  });

  /* short request log: method, path, status, time */
  if (process.env.NODE_ENV !== 'test') app.use((req, res, next) => {
    const t = Date.now();
    res.on('finish', () => { if (req.path.startsWith('/api')) console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - t}ms`); });
    next();
  });

  app.get('/api/health', (req, res) => res.json({ ok: true, products: C.products.length, mongodb: require('./mongo').mongoStatus(), time: new Date().toISOString() }));
  app.use('/api/auth', require('./routes/auth')(db));
  app.use('/api', require('./routes/products')());
  app.use('/api', require('./routes/reviews')(db));
  app.use('/api/admin', require('./routes/admin')(db));
  app.use('/api/payments', require('./routes/payments')(db));   // Step 6: Razorpay (test mode)
  app.use('/api', require('./routes/account')(db));
  app.use('/api', (req, res) => res.status(404).json({ error: `No API route for ${req.method} ${req.path}` }));

  /* the website itself; never serve the backend folder (database, secrets, source) */
  const site = path.join(__dirname, '..', '..');
  app.use((req, res, next) => (/(^|\/)(backend|node_modules)(\/|$)/i.test(req.path) || /\/\./.test(req.path) ? res.status(404).send('Not found') : next()));
  app.use(express.static(site, { index: 'index.html', extensions: ['html'], maxAge: '1h', dotfiles: 'deny',
    /* the app files (PWA) must always be checked again, so phones get updates at once */
    setHeaders: (res, file) => { if (/[\\/](service-worker\.js|manifest\.json)$/.test(file)) res.setHeader('Cache-Control', 'no-cache'); } }));

  /* errors: bad JSON gets 400, anything else 500 without leaking details */
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  return app;
}

module.exports = { createApp };
