/* Checks the GEARUP app (PWA) as GitHub Pages hosts it: plain files inside a /GEARUP/ folder, no Node.js backend.
     npm run pages:check                                              a copy of GitHub Pages on this computer
     npm run pages:check -- https://santhiyacse-dev.github.io/GEARUP/   your live site (read-only: it only opens pages)
   In a hidden Chrome/Edge: manifest and icons, service worker scope, "Install app" offered, every page opens without
   script errors and stays inside the site's folder, the first page's own files are kept, nothing from api/ is kept.
   On the local copy it also goes offline: pages opened before still show, a page never opened shows offline.html. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const express = require('express');

const BROWSER = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
const SITE = path.join(__dirname, '..', '..');
const LIVE = process.argv[2];
const PAGES = ['sports.html', 'products.html', 'product.html?id=3', 'categories.html', 'cart.html', 'account.html', 'checkout.html', 'welcome.html', 'login.html', 'dashboard.html', 'index.html'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (ok, text) => { console.log((ok ? '✔ ' : '✖ ') + text); if (!ok) fails++; };
const pngSize = buf => buf.slice(1, 4).toString() === 'PNG' ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : null;

(async () => {
  if (!BROWSER) { console.log('✖ Google Chrome or Microsoft Edge is needed for this check.'); process.exitCode = 1; return; }
  if (LIVE && !/^https:\/\/.+\/$/.test(LIVE)) { console.log('✖ Give the full site address ending in /, e.g. https://santhiyacse-dev.github.io/GEARUP/'); process.exitCode = 1; return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-pages-'));
  /* local copy of GitHub Pages: the site's files under /GEARUP/, everything else 404 (no backend, no /api) */
  let server = null;
  if (!LIVE) {
    const app = express();
    app.use('/GEARUP', (req, res, next) => (/(^|\/)(backend|node_modules)(\/|$)|\/\./i.test(req.path) ? res.status(404).send('Not found') : next()));
    app.use('/GEARUP', express.static(SITE, { index: 'index.html', extensions: ['html'], dotfiles: 'ignore' }));
    app.use((req, res) => res.status(404).send('404 (like GitHub Pages)'));
    server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  }
  const BASE = LIVE || `http://localhost:${server.address().port}/GEARUP/`;
  console.log(`Checking ${BASE}${LIVE ? '' : '  (a copy of GitHub Pages on this computer)'}`);
  const dport = 9900 + Math.floor(Math.random() * 90);
  const br = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${dport}`, `--user-data-dir=${path.join(dir, 'browser')}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    /* 1. the files */
    const man = await fetch(BASE + 'manifest.json');
    check(man.ok, `manifest.json found (${man.status})`);
    const M = man.ok ? await man.json() : {};
    const rel = p => new URL(p, BASE + 'manifest.json').href;   // the browser reads manifest paths relative to the manifest
    const short = u => (u.startsWith(BASE) ? u.slice(BASE.length) : u);   // a path inside the site, else the full address
    check(M.start_url && rel(M.start_url).startsWith(BASE) && rel(M.scope || './') === BASE, `start page and scope are inside the site: ${M.start_url ? rel(M.start_url) : 'none'}`);
    check(M.display === 'standalone' && M.short_name && M.name, `name "${M.short_name}", display ${M.display}`);
    for (const ic of M.icons || []) {
      const r = await fetch(rel(ic.src)), size = r.ok && pngSize(Buffer.from(await r.arrayBuffer()));
      check(size && `${size[0]}x${size[1]}` === ic.sizes, `icon ${short(rel(ic.src))} (${ic.purpose}): ${size ? size.join('×') + ' PNG' : 'NOT FOUND (' + r.status + ')'}`);
    }
    const sw = await fetch(BASE + 'service-worker.js');
    check(sw.ok && /javascript/.test(sw.headers.get('content-type') || ''), `service-worker.js found (${sw.status})`);

    /* 2. in the browser */
    for (let i = 0; i < 80; i++) { try { await (await fetch(`http://127.0.0.1:${dport}/json/version`)).json(); break; } catch { await sleep(250); } }
    const tab = await (await fetch(`http://127.0.0.1:${dport}/json/new?about:blank`, { method: 'PUT' })).json();
    ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
    let n = 0; const waiting = new Map(); let errors = [];
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text); };
    const cdp = (method, params = {}) => new Promise(r => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error('page: ' + x.slice(0, 80)); return r.result.result.value; };
    const go = async (u, ms = 3000) => { await cdp('Page.navigate', { url: BASE + u }); await sleep(ms); };
    await cdp('Page.enable'); await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

    /* GitHub Pages has no backend: the site runs its offline demo. Sign in the way the demo does (vg-user), from
       manifest.json: same site, but no page script, so the app is not started yet. */
    await go('manifest.json', 1500);
    await ev(`localStorage.setItem('vg-user','pagescheck');1`);
    /* first visit: Products (full of photos) is the first page, loaded before the app started. Its own files must be
       kept for offline too (api.js hands their addresses to the app). */
    await go('products.html', 4000);
    const firstOk = await ev(`(async()=>{
      await Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(r,8000))]);
      const base=${JSON.stringify(BASE)};
      /* only files that really loaded: a product with no photo file (404) shows its drawing instead, nothing to keep */
      const loaded=performance.getEntriesByType('resource').filter(e=>!e.responseStatus||e.responseStatus<400).map(e=>e.name);
      const want=[location.href].concat(loaded)
        .map(u=>u.split('#')[0]).filter(u=>u.startsWith(base)&&!/^api(\\/|$)/.test(u.slice(base.length)));
      let miss=want;
      for(let i=0;i<40&&miss.length;i++){
        await new Promise(r=>setTimeout(r,250));
        const m=[];for(const u of want)if(!(await caches.match(u,{ignoreVary:true})))m.push(u);miss=m;
      }
      return {n:want.length,imgs:want.filter(u=>/\\.(png|jpe?g|webp|svg|gif)$/i.test(u.split('?')[0])).length,miss:miss.map(u=>u.slice(base.length))};
    })()`);
    check(firstOk.n > 1 && !firstOk.miss.length, `first visit: all ${firstOk.n} of Products' own files are kept for offline (${firstOk.imgs} pictures)${firstOk.miss.length ? '; NOT kept: ' + firstOk.miss.slice(0, 5).join(', ') : ''}`);
    await go(short(rel(M.start_url)), 4000);
    const reg = await ev(`Promise.race([navigator.serviceWorker.ready.then(r=>({scope:r.scope,active:!!r.active})),new Promise(r=>setTimeout(()=>r(null),8000))])`);
    check(reg && reg.active && reg.scope === BASE, `service worker active for the site's folder (${reg ? reg.scope : 'not registered'})`);
    const app = await cdp('Page.getAppManifest');
    const perr = (app.result && app.result.errors) || [];
    check(app.result && app.result.url === BASE + 'manifest.json' && !perr.length, `browser reads the manifest without errors${perr.length ? ': ' + perr.map(e => e.message).join('; ') : ''}`);
    const inst = await cdp('Page.getInstallabilityErrors');
    if (inst.error) console.log('  (this browser cannot report installability: ' + inst.error.message + ')');
    else { const list = inst.result.installabilityErrors || []; check(!list.length, list.length ? 'NOT installable: ' + list.map(e => e.errorId).join(', ') : 'installable: the browser has no objections ("Install app" can be offered)'); }

    /* every page opens, stays in the site's folder, no script errors */
    for (const p of PAGES) {
      errors = [];
      await go(p, 3000);
      const at = await ev('location.href');
      check(at.startsWith(BASE) && !errors.length, `${p.padEnd(18)} → ${at.slice(BASE.length) || '(home)'}${errors.length ? '  script errors: ' + errors.join(' | ') : ''}`);
    }
    const kept = await ev(`caches.keys().then(async ks=>{const o=[];for(const k of ks)for(const r of await (await caches.open(k)).keys())o.push(r.url);return o})`);
    check(kept.length > 10 && kept.includes(BASE + 'offline.html') && kept.every(u => u.startsWith(BASE)), `${kept.length} files kept for offline, all inside the site's folder`);
    check(!kept.some(u => /^api(\/|$)/.test(u.slice(BASE.length))), 'nothing from api/ was kept');

    /* 3. offline (local copy only) */
    if (server) {
      server.closeAllConnections(); await new Promise(r => server.close(r)); server = null;
      await go('products.html', 3000);
      check(await ev(`document.querySelectorAll('#grid .card').length`) > 0, 'offline: Products opens from its copy');
      await go('sports.html', 3000);
      check(await ev(`!!document.querySelector('#grid,.hero,main')`), 'offline: the home page opens from its copy');
      await go('product.html?id=5', 3000);
      check(await ev(`(document.querySelector('h1')||{}).textContent!=="You're offline"&&!!document.querySelector('main')`), 'offline: a product never opened (id=5) opens from the saved product page');
      await go('no-such-page.html', 3000);
      check(await ev(`(document.querySelector('h1')||{}).textContent`) === "You're offline", 'offline: a page never opened shows the offline page');
    }
  } catch (e) { console.log('✖ ' + e.message); fails++; }
  finally {
    try { ws && ws.close(); } catch {}
    br.kill(); if (server) server.close(); await sleep(500);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  console.log(fails ? `✖ ${fails} check(s) failed` : '✔ The GEARUP app works on GitHub Pages: installable, standalone, safe offline.');
  if (fails) process.exitCode = 1;
})();
