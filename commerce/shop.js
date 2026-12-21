    // =========================================================================
    // 8. SKLEP (BRUTTO + ULUBIONE)
    // =========================================================================
    let activeCategory = 'Wszystkie';
    const catFiltersEl = document.getElementById('cat-filters');
    const productsGridEl = document.getElementById('products-grid');

    function renderShop() {
      catFiltersEl.innerHTML = SHOP_CATEGORIES.map(cat =>
        `<button type="button" class="cat-btn ${cat === activeCategory ? 'active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
      ).join('');

      const list = activeCategory === 'Wszystkie' ? PRODUCTS : PRODUCTS.filter(p => p.category === activeCategory);
      productsGridEl.innerHTML = list.map(p => {
        const isSaved = wishlist.products.includes(p.id);
        return `
          <article class="product-card">
            <div class="product-head">
              <span class="product-tag">${esc(p.category)}</span>
              <button type="button" class="wish-btn ${isSaved ? 'saved' : ''}" data-wish="${esc(p.id)}" title="Dodaj do ulubionych" aria-label="Dodaj do ulubionych">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
              </button>
            </div>
            <h3>${esc(p.name)}</h3>
            <p>${esc(p.desc)}</p>
            <div class="product-footer">
              <span class="product-price">${p.price.toFixed(2)} zł <small>brutto</small></span>
              <button type="button" class="tool-btn btn-primary" data-buy="${esc(p.id)}">+ Do koszyka</button>
            </div>
          </article>
        `;
      }).join('');

      catFiltersEl.querySelectorAll('[data-cat]').forEach(btn => btn.addEventListener('click', () => { activeCategory = btn.dataset.cat; renderShop(); }));
      productsGridEl.querySelectorAll('[data-wish]').forEach(btn => btn.addEventListener('click', () => toggleProductWish(btn.dataset.wish)));
      productsGridEl.querySelectorAll('[data-buy]').forEach(btn => btn.addEventListener('click', () => {
        const item = PRODUCTS.find(x => x.id === btn.dataset.buy);
        if (!item) return;
        addToCart({ id: item.id, name: item.name, details: item.category, unitPriceGross: item.price, qty: 1 });
        const oldText = btn.textContent;
        btn.textContent = '✓ Dodano';
        setTimeout(() => { btn.textContent = oldText; }, 900);
      }));
    }
    renderShop();

