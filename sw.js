/* GEARUP app service worker (registered by api.js). Makes the shop installable and gives a safe offline page.

   Rules, in plain words:
   - Online, everything comes from the server exactly as before ("network first"); a copy of each page, style,
     script and photo is kept so it can be shown when the internet drops.
   - /api (sign-in, prices, stock, cart, orders, payments, admin) is NEVER cached or answered here: it always goes to
     the server, so offline the pages show their usual "cannot reach the server" messages and no order can be faked.
   - Offline and the page was never opened: offline.html.
   - Other websites (Razorpay, fonts) are not touched.
   After changing this file, raise VERSION so phones drop the old copies. */
const VERSION = 'v1';
const SHELL = 'gearup-shell-' + VERSION;   // always available offline
const PAGES = 'gearup-pages-' + VERSION;   // copies of what the customer opened
const MAX_COPIES = 250;
const SHELL_FILES = ['/offline.html', '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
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

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;            // forms, payments, other sites
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return;              // live data: always the server
  if (/(^|\/)(backend|node_modules)(\/|$)/i.test(url.pathname) || req.headers.has('range')) return;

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
      const hit = await caches.match(req, { ignoreVary: true }) || (req.mode === 'navigate' ? await caches.match(req, { ignoreSearch: true }) : null);
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('/offline.html');
      throw err;
    }
  })());
});
