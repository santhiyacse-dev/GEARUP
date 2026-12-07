/* =========================================================
   Shared navigation bar for every shop page.

   How to use it on a page (after store.js):
     <link rel="stylesheet" href="site-nav.css">
     <header class="sn" id="siteNav"></header>      full top bar
     <nav class="sn-mini" data-site-links></nav>     (optional) small link row
     <script src="site-nav.js"></script>

   What it does:
   1. Draws the logo, search box, the five main links
      (Home, Products, Categories, My Cart, My Account),
      the user's name, dark mode and sign out.
   2. Marks the link of the page you are on.
   3. Keeps the cart count up to date (also across browser tabs).
   4. Search with suggestions: products, categories, typo fixes.
   5. On phones the links move to a tab bar at the bottom (hidden while typing),
      and Dark mode / Sign out become icon buttons.
   6. Clicking the empty search box lists the shop's categories.
   ========================================================= */
(function () {
  if (!window.VG) return;
  const esc = VG.esc;

  /* ---------- 1. the five main pages ---------- */
  const ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    products: '<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>',
    categories: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    cart: '<path d="M3 4h2l2.4 11h11l2-8H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
    account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>'
  };
  const PAGES = [
    { key: 'home', href: 'sports.html', label: 'Home' },
    { key: 'products', href: 'products.html', label: 'Products' },
    { key: 'categories', href: 'categories.html', label: 'Categories' },
    { key: 'cart', href: 'cart.html', label: 'My Cart' },
    { key: 'account', href: 'account.html', label: 'My Account' }
  ];

  // Which page are we on? (product.html belongs to Products)
  const file = (location.pathname.split('/').pop() || 'sports.html').toLowerCase();
  const current = { 'sports.html': 'home', 'index.html': 'home', 'products.html': 'products', 'product.html': 'products',
    'categories.html': 'categories', 'cart.html': 'cart', 'account.html': 'account' }[file] || '';

  const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const link = p => `<a href="${p.href}"${p.key === current ? ' aria-current="page"' : ''}>${icon(p.key)}<span>${p.label}</span>${p.key === 'cart' ? '<b class="sn-badge" data-cart-count hidden>0</b>' : ''}</a>`;

  /* ---------- 2. draw the bar ---------- */
  const header = document.getElementById('siteNav');
  if (header) {
    header.innerHTML = `<div class="sn-row">
      <a class="sn-logo" href="sports.html" aria-label="Veera Gearup home"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="#ff6a1a"/><g fill="none" stroke="#3a1a06" stroke-width="3.5"><path d="M4 50h92M50 4v92"/><path d="M18 18c14 14 14 50 0 64M82 18c-14 14-14 50 0 64"/></g></svg>Veera Gearup</a>
      <div class="sn-search" role="search"><input id="snq" type="search" placeholder="Search for products, brands and sports" aria-label="Search products" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="snSugg" aria-autocomplete="list"><ul class="sn-sugg" id="snSugg" role="listbox" aria-label="Suggestions" hidden></ul></div>
      <nav class="sn-links" aria-label="Main">${PAGES.map(link).join('')}</nav>
      <div class="sn-side"><a class="sn-hi" href="account.html" id="snHi"></a><button class="sn-btn sn-ico" id="snTheme" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg><span>Dark mode</span></button><button class="sn-btn sn-ico" id="snOut" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l4-4-4-4M14 12H3"/></svg><span>Sign out</span></button></div>
    </div>`;
  }
  // small link row (used in the My Account top bar)
  document.querySelectorAll('[data-site-links]').forEach(el => { el.innerHTML = PAGES.map(link).join(''); });
  // bottom tab bar for phones
  const tabs = document.createElement('nav');
  tabs.className = 'sn-tabs';
  tabs.setAttribute('aria-label', 'Main');
  tabs.innerHTML = PAGES.map(p => link(Object.assign({}, p, { label: p.label.replace('My ', '') }))).join('');
  document.body.appendChild(tabs);
  document.body.classList.add('sn-has-tabs');
  // phones: hide the tab bar while the keyboard is open (typing in a box), so it does not cover the form
  const typing = el => el && el.matches && el.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,select');
  document.addEventListener('focusin', e => { if (typing(e.target)) document.body.classList.add('sn-typing'); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!typing(document.activeElement)) document.body.classList.remove('sn-typing'); }, 0));

  /* ---------- 3. cart count ---------- */
  function refresh() {
    const n = VG.cartLines().reduce((s, l) => s + l.qty, 0);
    document.querySelectorAll('[data-cart-count]').forEach(b => { b.textContent = n > 99 ? '99+' : n; b.hidden = !n; });
    // screen readers hear "Cart, 2 items" on the cart links
    document.querySelectorAll('a[href="cart.html"]').forEach(a => { if (a.querySelector('[data-cart-count]')) a.setAttribute('aria-label', (a.textContent.replace(/\d+\+?$/, '').trim()) + (n ? `, ${n} item${n === 1 ? '' : 's'}` : '')); });
    // older pages also show the count in #count
    const old = document.getElementById('count'); if (old) old.textContent = n;
  }
  // update the count whenever any page code changes the cart
  ['addToCart', 'setCart'].forEach(fn => {
    const orig = VG[fn];
    VG[fn] = function () { const r = orig.apply(this, arguments); refresh(); return r; };
  });
  window.addEventListener('storage', e => { if (!e.key || e.key === 'fc-cart') refresh(); });
  window.VGNav = { refresh };
  refresh();

  if (!header) return;

  /* ---------- user, theme and sign out ---------- */
  const who = VG.getUser();
  document.getElementById('snHi').textContent = who ? 'Hi, ' + who : '';
  const root = document.documentElement, themeBtn = document.getElementById('snTheme');
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  // the label stays readable for screen readers when phones show only the icon
  const syncTheme = () => { themeBtn.querySelector('span').textContent = isDark() ? 'Light mode' : 'Dark mode'; };
  try { const t = localStorage.getItem('fc-theme'); if (t) root.dataset.theme = t; } catch (e) {}
  themeBtn.addEventListener('click', () => { const t = isDark() ? 'light' : 'dark'; root.dataset.theme = t; try { localStorage.setItem('fc-theme', t); } catch (e) {} syncTheme(); });
  syncTheme();
  document.getElementById('snOut').addEventListener('click', VG.logout);

  /* ---------- 4. search with suggestions ---------- */
  const input = document.getElementById('snq'), list = document.getElementById('snSugg');
  let active = -1;
  // on the Products page, ?q= fills the box
  const startQ = new URLSearchParams(location.search).get('q');
  if (current === 'products' && startQ) input.value = startQ;

  // where a search goes: the Products page can take it directly, other pages open Products
  function go(params) {
    hide();
    if (file === 'products.html' && window.VGShop) { window.VGShop.apply(params); return; }
    const qs = new URLSearchParams(params).toString();
    location.href = 'products.html' + (qs ? '?' + qs : '');
  }
  function hide() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; }
  function show() {
    const v = input.value.trim();
    const thumb = p => p ? `<span class="th">${VG.svg(p)}</span>` : '<span class="th"></span>';
    // empty box: offer the shop's categories, like shopping apps do
    if (!v) {
      const byCat = new Map();
      VG.products.forEach(p => { const c = byCat.get(p.cat); if (c) c.n++; else byCat.set(p.cat, { p, n: 1 }); });
      list.innerHTML = '<li class="fix">Shop by category</li>' + [...byCat].map(([c, x], i) =>
        `<li role="option" id="snc${i}" data-cat="${esc(c)}" data-sub="">${thumb(x.p)}<span><b>${esc(c)}</b><small>${x.n} product${x.n === 1 ? '' : 's'}</small></span><span class="go">View all</span></li>`).join('');
      list.hidden = false; input.setAttribute('aria-expanded', 'true'); active = -1;
      return;
    }
    const all = VG.search(v), hits = all.slice(0, 6), cats = VG.catsFor(v).slice(0, 3), fix = VG.didYouMean();
    list.innerHTML =
      (fix && hits.length ? `<li class="fix">Showing results for <b>${esc(fix)}</b></li>` : '') +
      cats.map((c, i) => `<li role="option" id="snc${i}" data-cat="${esc(c.cat)}" data-sub="${esc(c.sub || '')}">${thumb(VG.products.find(p => c.sub ? p.sub === c.sub : p.cat === c.cat))}<span><b>${esc(c.label)}</b><small>${c.sub ? 'In ' + esc(c.cat) : 'Category'} · ${c.count} product${c.count === 1 ? '' : 's'}</small></span><span class="go">View all</span></li>`).join('') +
      (hits.length
        ? hits.map((p, i) => `<li role="option" id="snp${i}" data-id="${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><small>${esc(p.brand)} · ${esc(p.sub)}</small></span><span>${VG.money(p.price)}</span></li>`).join('') +
          `<li role="option" id="snall" class="all" data-all="1">See all ${all.length} result${all.length === 1 ? '' : 's'} for “${esc(v)}”</li>`
        : '<li class="none"><b>No products found.</b> Try shoes, gloves, cricket bat or yoga mat.</li>');
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); active = -1;
  }
  function choose(o) {
    if (!o) { const v = input.value.trim(); go(v ? { q: v } : {}); return; }
    if (o.dataset.id) { hide(); location.href = 'product.html?id=' + o.dataset.id; }
    else if (o.dataset.cat) go(o.dataset.sub ? { q: o.dataset.sub } : { cat: o.dataset.cat });
    else go({ q: input.value.trim() });
  }
  function move(step) {
    const opts = [...list.querySelectorAll('[role=option]')]; if (!opts.length) return;
    active = (active + step + opts.length) % opts.length;
    opts.forEach((o, j) => o.classList.toggle('on', j === active));
    input.setAttribute('aria-activedescendant', opts[active].id);
  }
  input.addEventListener('input', show);
  input.addEventListener('focus', show);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) show(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(list.hidden ? null : list.querySelectorAll('[role=option]')[active]); }
    else if (e.key === 'Escape') hide();
  });
  list.addEventListener('mousedown', e => { const o = e.target.closest('[role=option]'); if (!o) return; e.preventDefault(); choose(o); });
  document.addEventListener('click', e => { if (!e.target.closest('.sn-search')) hide(); });
  window.VGNav.setSearch = v => { input.value = v || ''; };
})();
