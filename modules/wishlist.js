    // =========================================================================
    // 3. ULUBIONE PRODUKTY I ZAPISANE PROJEKTY POJEMNIKÓW (SERCE)
    // =========================================================================
    let wishlist = { products: [], bins: [] };
    try {
      const rawW = JSON.parse(localStorage.getItem('sp_wishlist_v1') || '{}');
      wishlist = {
        products: Array.isArray(rawW.products) ? rawW.products : [],
        bins: Array.isArray(rawW.bins) ? rawW.bins : []
      };
    } catch (e) {}

    const wishCountEl = document.getElementById('wish-count');
    const wishlistModal = document.getElementById('wishlist-modal');
    const wishlistBody = document.getElementById('wishlist-body');

    function saveWishlist() {
      try { localStorage.setItem('sp_wishlist_v1', JSON.stringify(wishlist)); } catch (e) {}
      const total = wishlist.products.length + wishlist.bins.length;
      wishCountEl.textContent = total;
      wishCountEl.classList.toggle('hidden', total === 0);
    }

    function toggleProductWish(prodId) {
      const idx = wishlist.products.indexOf(prodId);
      if (idx >= 0) wishlist.products.splice(idx, 1);
      else wishlist.products.push(prodId);
      saveWishlist();
      renderShop();
    }

    function openWishlistModal() {
      const prodItems = wishlist.products.map(id => PRODUCTS.find(p => p.id === id)).filter(Boolean);
      const binItems = wishlist.bins;

      if (prodItems.length === 0 && binItems.length === 0) {
        wishlistBody.innerHTML = '<p style="color:var(--muted); text-align:center; padding:18px 0;">Nie masz jeszcze zapisanych produktów ani projektów pojemników. Kliknij ♥ w Sklepie lub w Generatorze pojemników.</p>';
      } else {
        let html = '';
        if (binItems.length > 0) {
          html += '<span class="field-label" style="margin-bottom:2px;">Zapisane pojemniki z generatora</span>';
          html += binItems.map((b, idx) => `
            <div class="cart-item">
              <div class="cart-item-info">
                <strong>${esc(SHAPE_LABELS[b.shape || 'box'] || 'Pudełko')} ${(b.shape && b.shape !== 'box') ? 'Ø' + b.w : b.w + '×' + b.d}×${b.h} mm${(b.shape === 'circle' && b.circleTiers > 1) ? ' (' + b.circleTiers + ' piętra)' : ''}${b.hasLid ? ' + przykrywka' : ''}${[45,60].includes(b.profileAngle) ? ' · skos '+b.profileAngle+'°' : ''}</strong>
                <small>Przegrody: ${esc(DIV_MODE_LABELS[b.divMode || 'grid'] || 'Siatka')}${b.shape === 'box' ? ' · Wzór: ' + esc(PATTERN_LABELS[b.pattern] || b.pattern) : ''} · Kolor: ${esc(b.colors?.boxName || b.colorName || 'Czarny')}</small>
              </div>
              <div class="cart-item-ctrl">
                <button type="button" class="tool-btn btn-primary" data-load-bin="${idx}" style="padding:5px 9px; font-size:0.78rem;">Otwórz</button>
                <button type="button" class="cart-qty-btn" data-del-bin="${idx}" style="color:var(--danger);" aria-label="Usuń">✕</button>
              </div>
            </div>
          `).join('');
        }
        if (prodItems.length > 0) {
          html += '<span class="field-label" style="margin-top:6px; margin-bottom:2px;">Ulubione produkty ze sklepu</span>';
          html += prodItems.map(p => `
            <div class="cart-item">
              <div class="cart-item-info">
                <strong>${esc(p.name)}</strong>
                <small>${esc(p.category)} · ${p.price.toFixed(2)} zł brutto</small>
              </div>
              <div class="cart-item-ctrl">
                <button type="button" class="tool-btn btn-primary" data-wish-buy="${esc(p.id)}" style="padding:5px 9px; font-size:0.78rem;">+ Koszyk</button>
                <button type="button" class="cart-qty-btn" data-wish-del="${esc(p.id)}" style="color:var(--danger);" aria-label="Usuń">✕</button>
              </div>
            </div>
          `).join('');
        }
        wishlistBody.innerHTML = html;

        wishlistBody.querySelectorAll('[data-load-bin]').forEach(btn => btn.addEventListener('click', () => {
          const b = wishlist.bins[Number(btn.dataset.loadBin)];
          if (!b) return;
          applyBinParamsToUI(b);
          wishlistModal.classList.remove('open');
          openTab('generator');
        }));
        wishlistBody.querySelectorAll('[data-del-bin]').forEach(btn => btn.addEventListener('click', () => {
          wishlist.bins.splice(Number(btn.dataset.delBin), 1);
          saveWishlist();
          openWishlistModal();
        }));
        wishlistBody.querySelectorAll('[data-wish-buy]').forEach(btn => btn.addEventListener('click', () => {
          const item = PRODUCTS.find(x => x.id === btn.dataset.wishBuy);
          if (!item) return;
          addToCart({ id: item.id, name: item.name, details: item.category, unitPriceGross: item.price, qty: 1 });
          btn.textContent = '✓ Dodano';
        }));
        wishlistBody.querySelectorAll('[data-wish-del]').forEach(btn => btn.addEventListener('click', () => {
          toggleProductWish(btn.dataset.wishDel);
          openWishlistModal();
        }));
      }
      wishlistModal.classList.add('open');
    }

    document.getElementById('open-wishlist').addEventListener('click', openWishlistModal);
    document.getElementById('close-wishlist').addEventListener('click', () => wishlistModal.classList.remove('open'));
    wishlistModal.addEventListener('click', e => { if (e.target === wishlistModal) wishlistModal.classList.remove('open'); });
    saveWishlist();

