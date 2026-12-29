    // =========================================================================
    // 8. SKLEP (BRUTTO + ULUBIONE)
    // =========================================================================
    let activeCategory = 'Wszystkie';
    const catFiltersEl = document.getElementById('cat-filters');
    const productsGridEl = document.getElementById('products-grid');

    // A workshop illustration, not a reconstruction of the mount.
    const workshopSketch = `
      <div class="shop-sketch" aria-hidden="true">
        <svg viewBox="0 0 300 240" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
          <g opacity=".55" stroke-width="1">
            <path d="M22 18v12m-6-6h12m250-6v12m-6-6h12M22 210v12m-6-6h12m250-6v12m-6-6h12"/>
            <circle cx="150" cy="120" r="97" stroke-dasharray="2 5"/>
          </g>
          <path d="M121 46h111q19 0 19 19v27q0 17-17 17h-19q-10 0-9 10l10 53h-54l-9-53q-2-10-12-10h-20z"/>
          <path d="M121 53H93l-11 5v39l11 5h28m-28 0V53M82 61H63L48 71v13l15 10h19M63 61v33m-15-20H18l-7 4 7 3h30"/>
          <path d="M101 62v31m7-31v31m19-41h103q14 0 14 14v23q0 14-14 14h-22l-15-13h-66z"/>
          <path d="M134 109v16q0 5 5 5h16m10-30h20l11 10 10 54h-36l-7-43-6-12zM161 172h59l12 15v20h-89v-20zm-18 17h89M157 197h15m-38-137h45m-45 8h30"/>
          <g stroke="#d4ab60" stroke-width="3">
            <path d="M200 63h30m-30 7h30m-30 7h30M180 119l6 34m2-34 6 34m-1 44h24"/>
          </g>
        </svg>
      </div>`;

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
            ${p.image ? `<img class="shop-item-image" loading="lazy" src="${esc(p.image)}" alt="${esc(p.name)}">`
              : p.id === 'p4' ? workshopSketch : ''}
            <div class="shop-detail">
              <div class="product-head">
                <span class="product-tag">${esc(p.category)}</span>
                <button type="button" class="wish-btn ${isSaved ? 'saved' : ''}" data-wish="${esc(p.id)}" title="${wishLabel}" aria-label="${wishLabel}: ${esc(p.name)}" aria-pressed="${isSaved}">
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
                </button>
              </div>
              <h3>${esc(p.name)}</h3>
              ${attributes ? `<p class="shop-product-spec">${attributes}</p>` : ''}
              <p>${esc(p.desc)}</p>
              <div class="product-footer">
                <span class="product-price">${price} <small>brutto</small></span>
                <button type="button" class="tool-btn btn-primary" data-buy="${esc(p.id)}">+ Do koszyka</button>
              </div>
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

    // Keep each organizer's selected variant independent from workshop filters.
    document.querySelectorAll('#tab-sklep [data-ready]').forEach(card => {
      const photo = card.querySelector('.shop-photo');
      const swatches = card.querySelectorAll('[data-swatch]');
      const preview = card.querySelector('.shop-preview');
      const purpose = card.querySelector('h2').textContent.toLowerCase();
      swatches.forEach(button => button.addEventListener('click', () => {
        const color = button.dataset.swatch;
        if (card.dataset.color === color) return;
        const orderable = color === 'white' || color === 'black';
        const label = button.getAttribute('aria-label').split(' · ')[0];
        card.dataset.color = color;
        swatches.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        card.querySelector('[data-ready-label]').textContent = label;
        photo.alt = label + ' organizer ' + purpose;
        photo.src = button.dataset.photo;
        card.querySelector('[data-ready-order]').hidden = !orderable;
        if (preview) preview.hidden = orderable;
        card.dispatchEvent(new Event('ready-color', { bubbles: true }));
      }));
    });
