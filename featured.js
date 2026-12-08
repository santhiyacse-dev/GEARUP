/* =========================================================
   Featured product cards (home page: sports.html)

   How it works:
   1. FEATURED lists one product id for each category.
      The product details (name, price, rating, picture) come from
      store.js, the same place the rest of the shop uses.
   2. buildCard() turns one product into the HTML for one card.
   3. The cards are put into <div id="fpGrid"> on the page.
   4. The buttons carry data-add / data-buy. The home page already
      listens for those, so clicking them adds to the real cart
      (the cart count, cart drawer and "added" message all update)
      or goes to checkout. This file only adds the "Added ✓" effect.
   ========================================================= */
(function () {
  // Stop quietly if the shop data (store.js) or the section is missing.
  if (!window.VG) return;
  const grid = document.getElementById('fpGrid');
  if (!grid) return;

  // One product per category, in the order they are shown.
  const FEATURED = [
    { id: 8,  label: 'Cricket' },
    { id: 16, label: 'Volleyball' },
    { id: 3,  label: 'Football' },
    { id: 21, label: 'Badminton' },
    { id: 1,  label: 'Basketball' },
    { id: 13, label: 'Gym & Fitness' },
    { id: 18, label: 'Sports Shoes' },
    { id: 24, label: 'Sports Accessories' }
  ];

  // Turn a rating like 4.6 into "★★★★★" style stars (rounded).
  function starText(rating) {
    const full = Math.round(rating);
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }

  // Build the HTML for one product card.
  function buildCard(item) {
    // the chosen product, or (if it was removed) any product still sold in that category
    const p = VG.byId(item.id) || VG.products.find(function (x) { return x.cat === item.label && VG.inStock(x); });
    if (!p) return '';

    const name = VG.esc(p.name);
    const link = 'product.html?id=' + p.id;
    const off = VG.discountOf(p);

    return `
      <article class="fp-card fp-hidden">
        <a class="fp-pic" href="${link}" aria-label="${name}">
          ${VG.svg(p)}
          <span class="fp-cat">${VG.esc(item.label)}</span>
          ${off ? `<span class="fp-off">${off}% OFF</span>` : ''}
        </a>
        <div class="fp-body">
          <span class="fp-brand">${VG.esc(p.brand)}</span>
          <h3 class="fp-name"><a href="${link}">${name}</a></h3>
          ${VG.hasRating(p)
            ? `<div class="fp-rate" aria-label="Rated ${p.rate} out of 5 by ${p.rev} buyers">
                 <span class="fp-stars" aria-hidden="true">${starText(p.rate)}</span>
                 <b>${p.rate}</b> (${p.rev} review${p.rev === 1 ? '' : 's'})
               </div>`
            : `<div class="fp-rate">No ratings yet</div>`}
          <div class="fp-price">
            <strong>${VG.money(p.price)}</strong>
            ${off ? `<s>${VG.money(p.was)}</s>` : ''}
          </div>
          <div class="fp-actions">
            ${VG.inStock(p)
              ? `<button class="fp-btn fp-add" data-add="${p.id}">Add to Cart</button>
                 <button class="fp-btn fp-buy" data-buy="${p.id}">Buy Now</button>`
              : `<button class="fp-btn" disabled>${VG.isSoon(p) ? 'Coming Soon' : 'Out of stock'}</button>`}
          </div>
        </div>
      </article>`;
  }

  // Put all the cards on the page.
  grid.innerHTML = FEATURED.map(buildCard).join('');

  // "Added ✓" feedback on the button for a moment after adding to the cart.
  grid.addEventListener('click', function (event) {
    const button = event.target.closest('.fp-add');
    if (!button) return;

    button.textContent = 'Added ✓';
    button.classList.add('is-added');

    clearTimeout(button.resetTimer);
    button.resetTimer = setTimeout(function () {
      button.textContent = 'Add to Cart';
      button.classList.remove('is-added');
    }, 1500);
  });

  // Fade each card in as it scrolls into view, one after another.
  const cards = grid.querySelectorAll('.fp-card');
  if (!('IntersectionObserver' in window)) {
    cards.forEach(function (card) { card.classList.replace('fp-hidden', 'fp-show'); });
    return;
  }
  const watcher = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      const card = entry.target;
      const index = Array.prototype.indexOf.call(cards, card);
      card.style.transitionDelay = (index % 4) * 90 + 'ms';
      card.classList.replace('fp-hidden', 'fp-show');
      // remove the delay afterwards so hover effects stay quick
      setTimeout(function () { card.style.transitionDelay = ''; }, 900);
      watcher.unobserve(card);
    });
  }, { threshold: 0.15 });
  cards.forEach(function (card) { watcher.observe(card); });
})();
