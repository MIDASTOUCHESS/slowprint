    // =========================================================================
    // 8. SKLEP (BRUTTO + ULUBIONE)
    // =========================================================================
    let activeCategory = 'Wszystkie';
    const catFiltersEl = document.getElementById('cat-filters');
    const productsGridEl = document.getElementById('products-grid');

    function renderShop() {
      const catalog = PRODUCTS.filter(product => product.catalogEnabled === true);
      const categories = [...new Set(catalog.map(product => product.category))];
      if (!categories.includes(activeCategory)) activeCategory = 'Wszystkie';
      catFiltersEl.hidden = categories.length < 2;
      catFiltersEl.innerHTML = ['Wszystkie', ...categories].map(category => {
        const selected = category === activeCategory;
        return `<button type="button" class="cat-btn ${selected ? 'active' : ''}" aria-pressed="${selected}" data-cat="${esc(category)}">${esc(category)}</button>`;
      }).join('');

      const list = activeCategory === 'Wszystkie' ? catalog : catalog.filter(product => product.category === activeCategory);
      document.getElementById('shop-empty').hidden = list.length > 0;
      productsGridEl.innerHTML = list.map(p => {
        const isSaved = wishlist.products.includes(p.id);
        const wishLabel = isSaved ? 'Usuń z ulubionych' : 'Dodaj do ulubionych';
        const attributes = [p.materialLabel, p.colorLabel].filter(Boolean).map(esc).join(' · ');
        const price = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(p.price);
        return `
          <article class="product-card">
            <div class="product-head">
              <span class="product-tag">${esc(p.category)}</span>
              <button type="button" class="wish-btn ${isSaved ? 'saved' : ''}" data-wish="${esc(p.id)}" title="${wishLabel}" aria-label="${wishLabel}: ${esc(p.name)}" aria-pressed="${isSaved}">
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
              </button>
            </div>
            <h2>${esc(p.name)}</h2>
            ${attributes ? `<p class="shop-product-spec">${attributes}</p>` : ''}
            <p>${esc(p.desc)}</p>
            <div class="product-footer">
              <span class="product-price">${price} <small>brutto</small></span>
              <button type="button" class="tool-btn btn-primary" data-buy="${esc(p.id)}">+ Do koszyka</button>
            </div>
          </article>
        `;
      }).join('');

      catFiltersEl.querySelectorAll('[data-cat]').forEach(button => button.addEventListener('click', () => {
        activeCategory = button.dataset.cat;
        renderShop();
        catFiltersEl.querySelector('[aria-pressed="true"]')?.focus();
      }));
      productsGridEl.querySelectorAll('[data-wish]').forEach(button => button.addEventListener('click', () => {
        const id = button.dataset.wish;
        toggleProductWish(id);
        const replacement = [...productsGridEl.querySelectorAll('[data-wish]')].find(item => item.dataset.wish === id);
        replacement?.focus();
      }));
      productsGridEl.querySelectorAll('[data-buy]').forEach(btn => btn.addEventListener('click', () => {
        addShopProduct(btn, btn.dataset.buy);
      }));
    }
    renderShop();

