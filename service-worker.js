/* GEARUP app service worker (registered by api.js). Makes the shop installable and gives a safe offline page.

   Works wherever the site lives: on GitHub Pages (https://santhiyacse-dev.github.io/GEARUP/) and on the Node.js
   server (http://localhost:3000/). Every path below is relative to this file's folder (its "scope").

   Rules, in plain words:
   - Online, everything comes from the network exactly as before ("network first"); a copy of each page, style,
     script and photo is kept so it can be shown when the internet drops.
   - api/ (sign-in, prices, stock, cart, orders, payments, admin) is NEVER cached or answered here: it always goes to
     the server, so offline the pages show their usual "cannot reach the server" messages and no order can be faked.
   - Offline and the page was never opened: offline.html.
   - Other websites (Razorpay, fonts) and anything outside the site's folder are not touched.
   After changing this file, raise VERSION so phones drop the old copies. */
const VERSION = 'v3';
const SHELL = 'gearup-shell-' + VERSION;   // saved at install: always available offline
const PAGES = 'gearup-pages-' + VERSION;   // copies of what the customer opened
const MAX_COPIES = 250;
const SCOPE = new URL('./', self.location).href;   // e.g. https://santhiyacse-dev.github.io/GEARUP/
const at = p => new URL(p, SCOPE).href;

/* must exist, or the app is not installed (small, always there) */
const SHELL_FILES = ['offline.html', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/favicon-32.png'];
/* the shop's shared styles and scripts: saved too, so pages work offline sooner (a missing one is simply skipped) */
const STATIC_FILES = ['site-nav.css', 'site-nav.js', 'store.js', 'catalog-data.js', 'api.js', 'featured.css', 'featured.js'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await c.addAll(SHELL_FILES.map(at));
    await Promise.all(STATIC_FILES.map(f => c.add(at(f)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('gearup-') && k !== SHELL && k !== PAGES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* keep the copy cache from growing without limit (oldest copies go first) */
async function trim() {
  const c = await caches.open(PAGES), keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_COPIES; i++) await c.delete(keys[i]);
}

/* only plain files of this site: not live data, not the backend folder, not other sites */
function isSiteUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(SCOPE)) return false;            // other sites, or outside the site's folder
  const rel = url.slice(SCOPE.length).split(/[?#]/)[0];                             // e.g. "products.html", "api/health"
  if (rel === 'api' || rel.startsWith('api/')) return false;                         // live data (note: api.js itself is a normal file)
  if (/(^|\/)(backend|node_modules)(\/|$)/i.test(rel)) return false;
  return true;
}
function isSiteFile(req) {
  return req.method === 'GET' && !req.headers.has('range') && isSiteUrl(req.url);
}

/* first visit: the page loaded its photos, styles and scripts before this app started, so api.js sends their
   addresses here once. Only the site's own plain files are kept (same rules as above); nothing is answered. */
const MAX_KEEP = 80;
self.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.type !== 'keep' || !Array.isArray(d.urls)) return;
  const urls = [...new Set(d.urls.map(u => String(u).split('#')[0]))].filter(isSiteUrl).slice(0, MAX_KEEP);
  e.waitUntil((async () => {
    const c = await caches.open(PAGES);
    for (const u of urls) {
      if (await caches.match(u, { ignoreVary: true })) continue;   // already kept
      try { const res = await fetch(u); if (res.ok && res.type === 'basic') await c.put(u, res); } catch {}
    }
    await trim();
  })().catch(() => {}));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (!isSiteFile(req)) return;   // the browser handles it exactly as without the app
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        e.waitUntil(caches.open(PAGES).then(c => c.put(req, copy)).then(trim).catch(() => {}));
      }
      return res;
    } catch (err) {
      /* no internet: the last copy, or the offline page for a page that was never opened */
      const hit = await caches.match(req, { ignoreVary: true })
        || (req.mode === 'navigate' ? await caches.match(req, { ignoreSearch: true }) : null);
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match(at('offline.html'));
      throw err;
    }
  })());
});
