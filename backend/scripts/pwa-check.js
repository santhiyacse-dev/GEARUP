/* Checks the GEARUP app (PWA) the way Chrome on Android does:   npm run pwa:check
   On a temporary shop (temporary SQLite, MongoDB off, port 3123 on localhost) in a hidden Chrome/Edge:
   manifest, icons, installability ("Install app" offered), service worker, standalone mode, and offline behaviour:
   pages opened before still show, a never-opened page shows offline.html, and /api is never answered from a copy
   (so no prices, stock or orders are faked offline). Your real shop and database are not touched. */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'pwa-check-' + Math.random();
for (const k of ['MONGODB_URI', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'OWNER_EMAIL']) delete process.env[k];
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

const BROWSER = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
const PORT = 3123;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (ok, text) => { console.log((ok ? '✔ ' : '✖ ') + text); if (!ok) fails++; };
const pngSize = buf => buf.slice(1, 4).toString() === 'PNG' ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : null;

(async () => {
  if (!BROWSER) { console.log('✖ Google Chrome or Microsoft Edge is needed for this check.'); process.exitCode = 1; return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-pwa-'));
  const db = openDb(path.join(dir, 'shop.db'));
  let server = await new Promise((resolve, reject) => { const s = createApp(db).listen(PORT, '127.0.0.1', () => resolve(s)); s.on('error', reject); })
    .catch(e => { console.log(`✖ Port ${PORT} is busy (${e.code}). Close what uses it and try again.`); return null; });
  if (!server) { db.close(); process.exitCode = 1; return; }
  const base = `http://localhost:${PORT}`;
  const dport = 9800 + Math.floor(Math.random() * 100);
  const br = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${dport}`, `--user-data-dir=${path.join(dir, 'browser')}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    /* 1. the files, as the server sends them */
    const man = await fetch(base + '/manifest.json');
    const M = await man.json();
    const fromManifest = p => new URL(p, base + '/manifest.json').href;   // manifest paths are relative to the manifest
    check(man.ok && /json/.test(man.headers.get('content-type')) && man.headers.get('cache-control') === 'no-cache', `manifest.json served (${man.headers.get('content-type')}, always re-checked)`);
    check(M.name && M.short_name === 'GEARUP' && M.display === 'standalone' && M.start_url && fromManifest(M.scope) === base + '/' && M.id, `manifest: "${M.short_name}" / "${M.name}", display ${M.display}, start ${M.start_url}`);
    for (const ic of M.icons) {
      const r = await fetch(fromManifest(ic.src)), size = r.ok && pngSize(Buffer.from(await r.arrayBuffer()));
      check(size && `${size[0]}x${size[1]}` === ic.sizes, `icon ${ic.src} (${ic.purpose}) is a ${size ? size.join('×') : 'missing'} PNG`);
    }
    check(['192x192', '512x512'].every(s => M.icons.some(i => i.sizes === s && i.purpose !== 'maskable')) && M.icons.some(i => i.purpose === 'maskable'), 'icons: 192 and 512 px, plus maskable ones for Android shapes');
    const sw = await fetch(base + '/service-worker.js');
    check(sw.ok && /javascript/.test(sw.headers.get('content-type')) && sw.headers.get('cache-control') === 'no-cache', 'service-worker.js served as JavaScript, always re-checked');
    check((await fetch(base + '/offline.html')).ok, 'offline.html is there');
    const start = await fetch(fromManifest(M.start_url), { redirect: 'manual' });
    check(start.status === 200, `start page ${M.start_url} opens (${start.status})`);

    /* 2. in the browser */
    for (let i = 0; i < 80; i++) { try { await (await fetch(`http://127.0.0.1:${dport}/json/version`)).json(); break; } catch { await sleep(250); } }
    const tab = await (await fetch(`http://127.0.0.1:${dport}/json/new?about:blank`, { method: 'PUT' })).json();
    ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
    let n = 0; const waiting = new Map(), errors = [];
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); };
    const cdp = (method, params = {}) => new Promise(r => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error('page: ' + x.slice(0, 80)); return r.result.result.value; };
    const go = async (u, ms = 2500) => { await cdp('Page.navigate', { url: base + '/' + u }); await sleep(ms); };
    await cdp('Page.enable'); await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

    const reg = await (await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'pwacheck', password: 'Kite7run9x' }) })).json();
    await go('login.html', 1500);
    await ev(`localStorage.setItem('vg-token',${JSON.stringify(reg.token)});localStorage.setItem('vg-user','pwacheck');1`);
    await go(fromManifest(M.start_url).slice(base.length + 1), 3500);
    const ctl = await ev(`navigator.serviceWorker.ready.then(r=>({scope:r.scope,active:!!r.active,controlled:!!navigator.serviceWorker.controller}))`);
    check(ctl.active && ctl.scope === base + '/', `service worker active for the whole site (${ctl.scope})`);
    const app = await cdp('Page.getAppManifest');
    const parseErrors = (app.result && app.result.errors) || [];
    check(app.result && app.result.url === base + '/manifest.json' && !parseErrors.length, `browser reads the manifest without errors${parseErrors.length ? ': ' + parseErrors.map(e => e.message).join('; ') : ''}`);
    const inst = await cdp('Page.getInstallabilityErrors');
    if (inst.error) console.log('  (this browser cannot report installability: ' + inst.error.message + ')');
    else { const list = inst.result.installabilityErrors || []; check(!list.length, list.length ? 'not installable: ' + list.map(e => e.errorId).join(', ') : 'installable: the browser has no objections ("Install app" can be offered)'); }
    const mode = await ev(`({standaloneRule:matchMedia('(display-mode: standalone)').media!=='not all',title:document.title,cards:document.querySelectorAll('.card').length})`);
    check(mode.cards > 0, `start page shows the shop (${mode.cards} product cards) with ?source=app`);

    /* pages the customer opens are kept for offline use; /api never is */
    for (const p of ['products.html?source=app', 'product.html?id=3', 'cart.html', 'account.html', 'categories.html']) await go(p, 2500);
    const kept = await ev(`caches.keys().then(async ks=>{const out=[];for(const k of ks){for(const r of await (await caches.open(k)).keys())out.push(new URL(r.url).pathname)}return out})`);
    check(kept.includes('/products.html') && kept.includes('/store.js') && kept.includes('/offline.html'), `copies kept for offline: ${kept.length} files (pages, styles, scripts, photos)`);
    check(!kept.some(u => u.startsWith('/api/')),'nothing from /api was kept (prices, stock, orders always come from the server)');
    await go('products.html?source=app', 3000);
    const online = await ev(`({cards:document.querySelectorAll('#grid .card').length})`);
    check(online.cards > 100, `online, Products works as before (${online.cards} products)`);

    /* 3. the shop goes offline */
    server.closeAllConnections(); await new Promise(r => server.close(r)); server = null;
    await go('products.html?source=app', 3000);
    const off1 = await ev(`({cards:document.querySelectorAll('#grid .card').length,title:document.title})`);
    check(off1.cards > 0, `offline: Products opens from its copy (${off1.cards} products shown)`);
    await go('checkout.html', 3000);
    const off2 = await ev(`({h:document.querySelector('h1')&&document.querySelector('h1').textContent,url:location.pathname})`);
    check(off2.h === "You're offline" && off2.url === '/checkout.html', 'offline: a page never opened (Checkout) shows the offline page, nothing is ordered');
    const apiOff = await ev(`fetch('/api/health').then(r=>'answered '+r.status,()=>'failed')`);
    check(apiOff === 'failed', `offline: /api is not answered by the app (${apiOff}), so pages show their "cannot reach the server" message`);
    check(!errors.filter(e => !/Failed to fetch|NetworkError|net::/.test(e || '')).length, errors.length ? 'script errors: ' + errors.join(' | ') : 'no script errors');
  } catch (e) { console.log('✖ ' + e.message); fails++; }
  finally {
    try { ws && ws.close(); } catch {}
    br.kill(); if (server) server.close(); db.close(); await sleep(500);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  console.log(fails ? `✖ ${fails} check(s) failed` : '✔ The GEARUP app is installable and safe offline (temporary shop removed).');
  if (fails) process.exitCode = 1;
})();
