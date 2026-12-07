/* Opens every page of the real website in Google Chrome (hidden window), at desktop (1280px) and mobile (390px) width:
     npm run layout:check            (screenshots go to a temporary folder; the path is printed)
     npm run layout:check -- <folder>
   Uses a temporary shop (temporary SQLite file, MongoDB switched off), so your real data is not touched.
   For each page it checks: no JavaScript errors, nothing wider than the screen (no sideways scrolling), no broken images.
   Then it tests the owner dashboard: alerts bell, new-order count, KPIs, order filters and the notifications window. */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'layout-check-' + Math.random();
for (const k of ['MONGODB_URI', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'OWNER_EMAIL']) delete process.env[k];
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createAdmin } = require('../src/admins');

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'gearup-layout-shots'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✖'} ${text}`); if (!ok) failures++; };

(async () => {
  if (!CHROME) { console.log('✖ Google Chrome or Microsoft Edge was not found.'); process.exitCode = 1; return; }
  fs.mkdirSync(OUT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-layout-'));
  const db = openDb(path.join(dir, 'shop.db'));
  const server = await new Promise(r => { const s = createApp(db).listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://localhost:${server.address().port}`;
  const call = async (m, p, body, tk) => (await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body && JSON.stringify(body) })).json();
  let chrome, ws;
  try {
    // test people and two real orders (cash on delivery) in the temporary shop
    const ownerPw = crypto.randomBytes(9).toString('base64url') + '-9a';
    createAdmin(db, { login: 'owner@layout.test', password: ownerPw });
    const asha = (await call('POST', '/api/auth/register', { login: 'asha', password: 'pass1234' })).token;
    const addr = { name: 'Asha Devi', phone: '9876543210', pin: '600001', city: 'Chennai', line1: '4 Beach Road', state: 'Tamil Nadu' };
    const ids = [];
    for (const items of [[{ id: 3, qty: 1 }], [{ id: 59, qty: 2 }]]) ids.push((await call('POST', '/api/orders', { checkoutKey: crypto.randomUUID(), items, address: addr, payment: { method: 'cod' } }, asha)).order.id);
    await call('PUT', '/api/cart', { items: { '3~0~0~0': 2, '59~0~0~0': 1 } }, asha);

    const port = 9400 + Math.floor(Math.random() * 400);
    chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(dir, 'chrome')}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 60; i++) { try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(250); } }
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
    let n = 0; const waits = new Map(); let errors = [];
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
    };
    const cdp = (method, params = {}) => new Promise(r => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async expr => { const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error('page script failed: ' + expr.slice(0, 60)); return r.result.result.value; };
    const size = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    const go = async (url, ms = 2200) => { await cdp('Page.navigate', { url }); await sleep(ms); };
    const shot = async name => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); };
    const signIn = async (login, pw) => { await go(base + '/login.html', 1500); await ev(`localStorage.clear();sessionStorage.clear();VGApi.signIn(${JSON.stringify(login)},${JSON.stringify(pw)},true).then(()=>1)`); };
    await cdp('Page.enable'); await cdp('Runtime.enable');
    // Razorpay's popup script is not loaded in this test (no keys); a stand-in keeps pages that reference it quiet
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'window.Razorpay=window.Razorpay||class{on(){}open(){}};' });

    const measure = `(()=>{const vw=document.documentElement.clientWidth;const wide=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();if(!r.width||getComputedStyle(e).position==='fixed')return false;let p=e.parentElement;while(p&&p!==document.body){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='scroll'||o==='hidden')return false;p=p.parentElement}return r.right>vw+1}).slice(0,3).map(e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\\s+/)[0]:''));
      const imgs=[...document.images].filter(i=>i.complete&&i.getBoundingClientRect().width>0);
      return {sideways:document.documentElement.scrollWidth>vw+1,scrollWidth:document.documentElement.scrollWidth,vw,wide,broken:imgs.filter(i=>!i.naturalWidth).map(i=>i.getAttribute('src')).slice(0,3),images:imgs.length,title:document.title}})()`;
    // the shop pages need a signed-in customer (guests are sent to the sign-in page)
    const pages = [
      ['index.html', 'index', 'guest', 'login.html'],   // index.html always opens the sign-in page (by design)
      ['login.html', 'login', 'guest'], ['welcome.html', 'welcome', 'asha'], ['sports.html', 'sports', 'asha'], ['categories.html', 'categories', 'asha'], ['products.html', 'products', 'asha'], ['products.html?q=bat', 'search', 'asha'],
      ['product.html?id=3', 'product', 'asha'], ['cart.html', 'cart', 'asha'], ['checkout.html', 'checkout', 'asha'], ['account.html', 'account', 'asha'], ['dashboard.html', 'dashboard', 'owner']
    ];
    const settle = `new Promise(r=>{const t0=Date.now();(function w(){const v=[...document.images].filter(i=>i.loading!=='lazy'||i.getBoundingClientRect().top<innerHeight);if(v.every(i=>i.complete)||Date.now()-t0>6000)return r(1);setTimeout(w,150)})()})`;
    console.log(`Website: ${base}   Browser: ${path.basename(CHROME)}\n`);
    for (const [w, h, label] of [[1280, 900, 'desktop'], [390, 844, 'mobile']]) {
      await size(w, h);
      let who = null;
      for (const [page, nameArg, want, expect] of pages) {
        if (want !== who) { if (want === 'asha') await signIn('asha', 'pass1234'); else if (want === 'owner') await signIn('owner@layout.test', ownerPw); else { await go(base + '/login.html', 800); await ev('localStorage.clear();sessionStorage.clear();1'); } who = want; }
        errors = [];
        await go(`${base}/${page}`);
        await ev(settle);
        const m = await ev(measure);
        const landed = await ev('location.pathname.slice(1)');
        await shot(`${nameArg}-${label}.png`);
        const problems = [];
        if (landed !== (expect || page.split('?')[0])) problems.push(`opened ${landed} instead`);
        if (errors.length) problems.push('script error: ' + errors[0]);
        if (m.sideways) problems.push(`page is ${m.scrollWidth}px wide on a ${m.vw}px screen (${m.wide.join(', ') || 'unknown element'})`);
        if (m.broken.length) problems.push('broken image: ' + m.broken.join(', '));
        check(!problems.length, `${label.padEnd(7)} ${page.padEnd(22)} ${problems.length ? problems.join('; ') : `ok (${m.images} images)`}`);
      }
    }

    // ----- a new customer uses the real pages: sign up, wrong password, sign in, search, add to cart -----
    console.log('\nCustomer (mobile, using the real buttons):');
    await size(390, 844); errors = [];
    await go(base + '/login.html', 1200); await ev('localStorage.clear();sessionStorage.clear();1'); await go(base + '/login.html', 1500);
    const fill = (id, v) => `(()=>{const e=document.getElementById('${id}');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`;
    await ev(`document.getElementById('mode').click(),1`); await sleep(300);
    await ev(fill('user', 'ravi')); await ev(fill('pass', 'kite7Run9x')); await ev(fill('pass2', 'kite7Run9x'));
    await ev(`document.getElementById('go').click(),1`); await sleep(2500);
    const su = await ev(`({at:location.pathname,err:(document.getElementById('err')||{}).textContent||'',title:(document.getElementById('formTitle')||{}).textContent})`);
    check(su.at === '/welcome.html', `sign up as "ravi" on the sign-in page → ${su.at}${su.err ? ' ("' + su.err + '")' : ''}`);
    const ravi = (await call('POST', '/api/auth/login', { login: 'ravi', password: 'kite7Run9x' })).token;
    check(!!ravi, 'the new account is saved on the server (password works there too)');
    await ev('localStorage.clear();sessionStorage.clear();1'); await go(base + '/login.html', 1500);
    await ev(fill('user', 'ravi')); await ev(fill('pass', 'wrong-password1')); await ev(`document.getElementById('go').click(),1`); await sleep(1800);
    const wrong = await ev(`({at:location.pathname,msg:(document.querySelector('[role=alert],.err,.msg')||{}).textContent||''})`);
    check(wrong.at === '/login.html' && wrong.msg.trim(), `wrong password stays on the sign-in page: "${wrong.msg.trim().slice(0, 60)}"`);
    await ev(fill('pass', 'kite7Run9x')); await ev(`document.getElementById('go').click(),1`); await sleep(2500);
    check(await ev('location.pathname') === '/welcome.html', 'right password → signed in');
    await go(base + '/products.html?q=football', 2500);
    const found = await ev(`[...document.querySelectorAll('[data-add]')].length`);
    const api = (await call('GET', '/api/products?q=football&limit=200')).total;
    check(found > 0, `search "football": ${found} products on the page (server finds ${api})`);
    const added = await ev(`(()=>{const b=[...document.querySelectorAll('[data-add]')].find(b=>b.dataset.add!=='3');b.click();return +b.dataset.add})()`); await sleep(1500);
    await go(base + '/product.html?id=3', 2200); await ev(`document.getElementById('add').click(),1`); await sleep(1500);
    const cart = (await call('GET', '/api/cart', undefined, ravi));
    const inCart = Object.keys(cart.items || {}).map(k => +k.split('~')[0]);
    check(inCart.includes(added) && inCart.includes(3), `"Add to cart" saved both products in the server cart: #${[...new Set(inCart)].join(', #')}`);
    await go(base + '/cart.html', 2500);
    const rowsInCart = await ev(`document.querySelectorAll('.line').length`);
    await shot('customer-cart-mobile.png');
    check(rowsInCart >= 2, `cart page lists ${rowsInCart} lines`);
    check(!errors.length, errors.length ? 'script error: ' + errors[0] : 'no script errors on these pages');

    // ----- owner dashboard: alerts, KPIs, filters, notifications window -----
    console.log('\nOwner dashboard (as the owner, desktop):');
    await go(base + '/dashboard.html', 2500);
    const g = await ev(`({gate:!document.getElementById('gate').hidden&&document.getElementById('gate').innerText.split('\\n')[0],bell:!document.getElementById('bellBtn').hidden})`);
    check(g.gate === 'Admins only' && !g.bell, `a customer opening the dashboard sees "${g.gate}" and no alerts`);
    await size(1280, 900); await signIn('owner@layout.test', ownerPw); errors = [];
    await go(base + '/dashboard.html', 3000);
    const d = await ev(`({bell:!document.getElementById('bellBtn').hidden,count:document.getElementById('bellCount').hidden?0:+document.getElementById('bellCount').textContent,
      kpis:[...document.querySelectorAll('#kpis .kpi')].map(k=>k.innerText.replace(/\\s+/g,' ').trim()),sub:document.getElementById('salesSub').textContent})`);
    check(d.bell && d.count === 2, `alerts bell shows ${d.count} new orders`);
    check(d.kpis.length >= 9 && /Verified sales/i.test(d.kpis.join('|')), `${d.kpis.length} number boxes: ${d.kpis.map(k => k.split(' ').slice(0, 3).join(' ')).join(' · ')}`);
    check(/Read from/i.test(d.sub), `sales page says where the numbers come from: "${d.sub.trim().slice(0, 80)}"`);
    await ev(`document.querySelector('[data-tab=orders]').click(),1`); await sleep(1200);
    const rows = async () => ev(`[...document.querySelectorAll('#oBody tr')].filter(r=>!r.hidden&&r.querySelector('td')&&!/No orders/i.test(r.innerText)).length`);
    const setF = async (id, v) => { await ev(`(()=>{const e=document.getElementById('${id}');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`); await sleep(900); };
    check(await rows() === 2, `order list shows ${await rows()} orders`);
    check(await ev(`document.querySelectorAll('#oBody .pill.new').length`) === 2, 'both orders carry a "New" label');
    await setF('oq', '98765'); check(await rows() === 2, 'search by phone number finds them');
    await setF('oq', ids[0]); check(await rows() === 1, `search by order number ${ids[0]} finds 1`);
    await setF('oq', ''); await setF('opay', 'cod'); check(await rows() === 2, 'payment filter "Cash on delivery": 2');
    await setF('opay', 'paid'); check(await rows() === 0, 'payment filter "Paid online": 0 (none paid)');
    await setF('opay', ''); await setF('ost', 'Delivered'); check(await rows() === 0, 'status filter "Delivered": 0');
    await setF('ost', ''); await setF('ofrom', '2000-01-01'); await setF('oto', '2000-01-02'); check(await rows() === 0, 'date filter for the year 2000: 0');
    await setF('ofrom', ''); await setF('oto', ''); await setF('ost', 'new'); check(await rows() === 2, 'status filter "New (not seen yet)": 2');
    await shot('dashboard-orders-filter-desktop.png');
    await ev(`document.getElementById('bellBtn').click(),1`); await sleep(1000);
    const nd = await ev(`({open:document.getElementById('nDlg').open,items:document.querySelectorAll('#nList li').length,mail:document.getElementById('nMail').textContent})`);
    check(nd.open && nd.items === 2, `notifications window lists ${nd.items} orders; e-mail line: "${nd.mail.trim().slice(0, 70)}"`);
    await shot('dashboard-notifications-desktop.png');
    await size(390, 844); await sleep(500); await shot('dashboard-notifications-mobile.png'); await size(1280, 900);
    await ev(`document.getElementById('nSeen').click(),1`); await sleep(1500);
    const after = await ev(`({hidden:document.getElementById('bellCount').hidden,rows:document.querySelectorAll('#oBody .pill.new').length})`);
    check(after.hidden && after.rows === 0, '"Mark all as seen" clears the count and the New labels');
    check(!errors.length, errors.length ? 'script error on the dashboard: ' + errors[0] : 'no script errors while using the dashboard');
  } catch (e) {
    console.log('✖ ' + e.message); failures++;
  } finally {
    try { ws && ws.close(); } catch {}
    if (chrome) chrome.kill();
    server.close(); db.close();
    await sleep(500);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  console.log(`\nScreenshots: ${OUT}`);
  console.log(failures ? `✖ ${failures} check(s) failed.` : '✔ All pages look right on desktop and mobile.');
  process.exitCode = failures ? 1 : 0;
})();
