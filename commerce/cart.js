    // =========================================================================
    // 6. KOSZYK ZAKUPOWY + DARMOWA WYSYŁKA
    // =========================================================================
    let cart = [];
    try { cart = JSON.parse(localStorage.getItem('sp_cart_v2') || '[]'); } catch (e) { cart = []; }
    if (!Array.isArray(cart)) cart=[];

    const cartModal = document.getElementById('cart-modal');
    const termsModal = document.getElementById('terms-modal');
    const cartCountEl = document.getElementById('cart-count');
    const cartEmptyEl = document.getElementById('cart-empty');
    const cartContentEl = document.getElementById('cart-content');
    const orderDoneEl = document.getElementById('order-done');
    const cartListEl = document.getElementById('cart-list');
    const cartTotalGrossEl = document.getElementById('cart-total-gross');
    const promoBarTextEl = document.getElementById('promo-bar-text');
    const cartShippingBoxEl = document.getElementById('cart-shipping-box');
    const cartShippingTextEl = document.getElementById('cart-shipping-text');
    const cartShippingFillEl = document.getElementById('cart-shipping-fill');

    function updateShippingUI() {
      const totalGross = cart.reduce((s,i)=>s+Math.round(i.unitPriceGross*i.qty*100),0)/100;
      const missing = Math.max(0, FREE_SHIPPING_MIN_GROSS - totalGross);
      const pct = Math.min(100, (totalGross / FREE_SHIPPING_MIN_GROSS) * 100);

      if (cart.some(i=>i.manualQuote===true) && missing>0) {
        cartShippingBoxEl.classList.remove('free');
        cartShippingFillEl.style.width = pct.toFixed(1)+'%';
        promoBarTextEl.textContent = cartShippingTextEl.textContent =
          'Darmowa dostawa od ' + FREE_SHIPPING_MIN_GROSS + ' zł po potwierdzeniu wyceny.';
        return;
      }
      if (totalGross <= 0) promoBarTextEl.textContent = `Wysyłka 0 zł dla zamówień od ${FREE_SHIPPING_MIN_GROSS} zł brutto!`;
      else if (missing > 0) promoBarTextEl.textContent = `Do darmowej wysyłki brakuje tylko ${missing.toFixed(2)} zł brutto (minimum ${FREE_SHIPPING_MIN_GROSS} zł)!`;
      else promoBarTextEl.textContent = `Gratulacje! Twój koszyk kwalifikuje się do DARMOWEJ WYSYŁKI (0 zł)!`;

      cartShippingFillEl.style.width = `${pct.toFixed(1)}%`;
      if (missing <= 0 && totalGross > 0) {
        cartShippingBoxEl.classList.add('free');
        cartShippingTextEl.innerHTML = '<strong>Masz darmową wysyłkę (0 zł)!</strong> Wartość produktów wynosi co najmniej 250 zł brutto.';
      } else {
        cartShippingBoxEl.classList.remove('free');
        cartShippingTextEl.innerHTML = `Do <strong>darmowej wysyłki</strong> brakuje <strong>${missing.toFixed(2)} zł brutto</strong> (próg: ${FREE_SHIPPING_MIN_GROSS} zł brutto).`;
      }
    }

    function saveCart() {
      try { localStorage.setItem('sp_cart_v2', JSON.stringify(cart)); } catch (e) {}
      const totalQty = cart.reduce((s, i) => s + i.qty, 0);
      cartCountEl.textContent = totalQty;
      cartCountEl.classList.toggle('hidden', totalQty === 0);
      updateShippingUI();
    }

    const MAX_QUOTE_QTY = 5000;
    function validCartQty(qty) { return Number.isInteger(qty) && qty >= 1 && qty <= MAX_QUOTE_QTY; }
    function quoteQty() {
      const n = Number(document.getElementById('qty').value);
      return Math.max(1, Math.min(MAX_QUOTE_QTY, Number.isFinite(n) ? Math.trunc(n) : 1));
    }
    function sameQuoteBasis(a,b) {
      return (!a&&!b) || (!!a&&!!b&&a.eff===b.eff&&a.qKey===b.qKey&&a.exp===b.exp);
    }
    function setCartQty(item,qty) {
      if (!validCartQty(qty)) return false;
      if (item.stlBasis) {
        const basis = {...item.stlBasis,qty};
        const price = stlUnitPrice(basis,item.materialId);
        if (price===null || !Number.isFinite(price)) return false;
        item.stlBasis=basis; item.unitPriceGross=price; item.quotePriceVersion=CONFIG.quotePriceVersion;
      }
      item.qty=qty;
      return true;
    }
    function cartDrawerItem(item) {
      return !!item.stlBasis && typeof item.productCode === 'string' &&
        /^SPD1\.[A-Za-z0-9_-]{1,512}$/.test(item.productCode) &&
        item.stlBaseId === 'stl-drawer-' + item.productCode &&
        item.id === item.stlBaseId + '-' + item.materialId;
    }

    function cartItemAvailable(item) {
      if (!item || typeof item.id !== 'string') return false;
      const product = PRODUCTS.find(product => product.id === item.id);
      if (product) return product.catalogEnabled === true &&
        (item.manualQuote===true)===(product.manualQuote===true) &&
        !item.isExternalStl && !item.binSpec && !item.stlBasis && !item.quoteVolume &&
        item.unitPriceGross === product.price && item.name === product.name &&
        item.materialId === product.materialId && item.colorId === product.colorId;
      if (item.manualQuote || !CONFIG.printMaterials.includes(item.materialId)) return false;
      if (item.isExternalStl || cartDrawerItem(item)) return availableColors(item.materialId).includes(item.colorId);
      const project = cartBinParams(item);
      if (!project) return false;
      const colors = [project.colors.boxId];
      if (project.lidType !== 'none') colors.push(project.colors.lidId, project.colors.knobId);
      return colors.every(color => availableColors(item.materialId).includes(color));
    }

    function addToCart(item) {
      if (!cartItemAvailable(item)) {
        alert('Wybierz dostępny kolor dla materiału. PETG jest dostępny w czerni i bieli.');
        return false;
      }
      if (item.quoteVolume) item.quotePriceVersion = CONFIG.quotePriceVersion;
      const existing = cart.find(c => c.id === item.id && c.colorId === item.colorId &&
        c.materialId===item.materialId && sameQuoteBasis(c.stlBasis,item.stlBasis));
      const next = {...(existing||item),...item};
      if (!setCartQty(next, (existing?.qty||0)+item.qty)) {
        alert('Nieprawidłowa wycena lub przekroczono limit 5000 sztuk w jednej pozycji.'); return false;
      }
      if (existing) Object.assign(existing,next); else cart.push(next);
      saveCart();
      renderCart();
      return true;
    }

    function addShopProduct(button, id) {
      const item = PRODUCTS.find(product => product.id === id);
      if (!item?.catalogEnabled) return;
      const details = [item.category,item.materialLabel,item.dimensions].join(' · ');
      if (!addToCart({ id, name:item.name, details, materialId:item.materialId,
        colorId:item.colorId, unitPriceGross:item.price, qty:1,
        ...(item.manualQuote ? {manualQuote:true} : {}) })) return;
      if (productView.open) productView.close();
      wishlistModal.classList.remove('open');
      openBasket(button);
    }

    function cartBinParams(item) {
      if (!item.productCode) return null;
      try { return projectDecode(item.productCode); } catch(e) { return null; }
    }
    function printColorOptions(id,materialId) {
      const colors = availableColors(materialId);
      const unavailable = '<option value="" selected disabled>Wybierz dostępny kolor</option>';
      const options = BIN_COLORS.filter(color => colors.includes(color.id))
        .map(color => `<option value="${esc(color.id)}"${color.id === id ? ' selected' : ''}>${esc(color.name)}</option>`)
        .join('');
      return (colors.includes(id) ? '' : unavailable) + options;
    }

    function cartBinDisplay(p, idx) {
      const lid = p.lidType !== 'none';
      const parts = [['boxId','Kolor pojemnika'], ...(lid ? [['lidId','Kolor przykrywki'],['knobId','Kolor uchwytu']] : [])];
      return `<strong>${esc(SHAPE_LABELS[p.shape] || p.shape)}${lid?' + przykrywka':''}</strong>
        <small>Szerokość: ${p.w} mm · Długość: ${p.d} mm · Wysokość: ${p.h} mm</small>
        ${cart[idx].quoteVolume?`<label class="material71">Materiał <select class="input" data-cart-material="${idx}">${materialOptions(p.materialId)}</select></label>`:`<small>Materiał: ${esc((cart[idx].details||'').split(',')[0])}</small>`}
        ${parts.map(([key,label])=>`<label class="material71">${label} <select class="input" style="width:auto;padding:4px 8px;" data-cart-color="${idx}" data-part="${key}">${printColorOptions(p.colors[key],p.materialId)}</select></label>`).join('')}`;
    }
    function stlUnitPrice(b, id) {
      const m=CONFIG.materials.find(x=>x.id===id), q=Object.hasOwn(CONFIG.quality,b.qKey)?CONFIG.quality[b.qKey]:null, qty=b.qty, eff=b.eff;
      if(!m||!q||!Number.isFinite(eff)||eff<=0||!validCartQty(qty)||typeof b.exp!=='boolean')return null;
      const hrs=eff/(26*m.speed)*q.timeFactor+.12;
      const mc=eff*m.density/1000*m.price*(qty<=5?1.4:qty<=100?1.2:1.1);
      let net=(mc+CONFIG.printerPrice/CONFIG.printerHours*hrs+m.power*CONFIG.energyPrice*hrs)*q.priceMult*qty*(1+(qty>=500?.08:qty>=100?.12:.22))+(qty<=CONFIG.setupMaxPcs?CONFIG.setupFee:Math.max(10,qty*1.2));
      if(b.exp)net*=1+CONFIG.expressSurcharge;
      if(qty===1)net=Math.max(net,CONFIG.minPriceSingle);
      const price=net*(1+CONFIG.vat)/qty;
      return Number.isFinite(price)?price:null;
    }
    function cartExternalDisplay(item, idx) {
      const dims = item.dimensions || ((item.details || '').match(/([\d.]+)×([\d.]+)×([\d.]+) mm/) || []).slice(1).map(Number);
      return `<strong>${esc(item.name)}</strong>${item.stlBasis?`<label class="material71">Materiał <select class="input" data-stl-material="${idx}">${materialOptions(item.materialId)}</select></label>`:`<small>Materiał: ${esc(item.material || (item.details || '').split(',')[0])} (dodaj ponownie, aby zmienić)</small>`}
        <small>${dims.length===3 ? `Szerokość: ${dims[0]} mm · Długość: ${dims[1]} mm · Wysokość: ${dims[2]} mm` : 'Wymiary niedostępne'}</small>
        <label class="material71">Kolor <select class="input" data-stl-color="${idx}">${printColorOptions(item.colorId,item.materialId)}</select></label>`;
    }
    function renderCart() {
      orderDoneEl.classList.add('hidden');
      for(const item of cart) if(item.stlBasis) setCartQty(item,item.qty);
      updateInpostSummary();
      saveCart();
      if (cart.length === 0) {
        cartEmptyEl.classList.remove('hidden');
        cartContentEl.classList.add('hidden');
        updateShippingUI();
        return;
      }
      cartEmptyEl.classList.add('hidden');
      cartContentEl.classList.remove('hidden');

      let totalGross = 0;
      cartListEl.innerHTML = cart.map((item, idx) => {
        const lineTotal = Math.round(item.unitPriceGross * item.qty*100)/100;
        totalGross += lineTotal;
        const product = PRODUCTS.find(p=>p.id===item.id && p.catalogEnabled);
        return `
          <div class="cart-item">
            <div class="cart-item-info">
              ${product?.image ? `<img class="cart-pack" width="64" height="64" alt="" src="${product.image}">` : ''}
              ${cartBinParams(item) ? cartBinDisplay(cartBinParams(item), idx) : (item.isExternalStl || cartDrawerItem(item)) ? cartExternalDisplay(item, idx) : `<strong>${esc(item.name)}</strong><small>${esc(item.details)}</small>${item.binSpec ? `<small>${esc(item.binSpec)}</small>` : ''}`}
              <small style="color:var(--text); font-weight:600; margin-top:2px;">${item.manualQuote ? 'Do wyceny' : lineTotal.toFixed(2)+' zł brutto'}</small>
            </div>
            <div class="cart-item-ctrl">
              <button type="button" class="cart-qty-btn" data-dec="${idx}" aria-label="Zmniejsz ilość">−</button>
              <span style="min-width:22px; text-align:center; font-size:0.88rem; font-weight:700;">${item.qty}</span>
              <button type="button" class="cart-qty-btn" data-inc="${idx}" aria-label="Zwiększ ilość">+</button>
              <button type="button" class="cart-qty-btn" data-del="${idx}" title="Usuń" aria-label="Usuń z koszyka" style="color:var(--danger);">✕</button>
            </div>
          </div>
        `;
      }).join('');

      const manual = cart.some(i=>i.manualQuote===true);
      cartTotalGrossEl.textContent = manual && !totalGross ? 'Do wyceny' :
        totalGross.toFixed(2) + ' zł brutto' + (manual ? ' + wycena' : '');
      updateShippingUI();

      function commitVariant(item,p){
        const old=item.productCode;
        item.productCode=projectEncode(p);
        item.id=item.id.replace(old,item.productCode);
        const duplicate=cart.find(x=>x!==item&&x.id===item.id);
        if(duplicate&&item.quoteVolume&&setCartQty(item,item.qty+duplicate.qty)){cart.splice(cart.indexOf(duplicate),1)}
        saveCart();renderCart();
      }
      cartListEl.querySelectorAll('[data-stl-material]').forEach(el=>el.onchange=()=>{
        const item=cart[Number(el.dataset.stlMaterial)], m=CONFIG.materials.find(x=>x.id===el.value);
        const price=stlUnitPrice({...item.stlBasis,qty:item.qty},el.value);
        if(!m||price===null)return;
        item.materialId=m.id;item.material=m.name;item.unitPriceGross=price;item.quotePriceVersion=CONFIG.quotePriceVersion;item.stlBasis={...item.stlBasis,qty:item.qty};
        item.details=item.details.replace(/^[^,]*/,m.name);
        item.id=item.stlBaseId+'-'+m.id;saveCart();renderCart();
      });
      cartListEl.querySelectorAll('[data-stl-color]').forEach(el=>el.onchange=()=>{
        const item=cart[Number(el.dataset.stlColor)], color=BIN_COLORS.find(c=>c.id===el.value && availableColors(item.materialId).includes(c.id));
        item.colorId=color?.id || ''; item.colorName=color?.name || ''; saveCart(); renderCart();
      });
      cartListEl.querySelectorAll('[data-cart-material]').forEach(el=>el.onchange=()=>{
        const item=cart[Number(el.dataset.cartMaterial)],p=cartBinParams(item);
        const price=priceForMaterial(item.quoteVolume,el.value);
        if(!p||price===null){renderCart();return}
        p.materialId=el.value;
        item.unitPriceGross=price;item.quotePriceVersion=CONFIG.quotePriceVersion;item.materialId=el.value;item.details=materialDescription(el.value);
        commitVariant(item,p);
      });
      cartListEl.querySelectorAll('[data-cart-color]').forEach(el => el.addEventListener('change', () => {
        const item=cart[Number(el.dataset.cartColor)], p=cartBinParams(item), key=el.dataset.part;
        if(!p || !['boxId','lidId','knobId'].includes(key) || !availableColors(p.materialId).includes(el.value)) return;

        p.colors[key]=el.value;
        for(const part of ['box','lid','knob']) { const c=getBinColor(p.colors[part+'Id']); p.colors[part+'Name']=c.name; p.colors[part+'Hex']=c.swatch; }
        p.hasLid=p.lidType!=='none'; p.colorName=p.colors.boxName;
        const colors=`Pudełko: ${p.colors.boxName}${p.hasLid?', Przykrywka: '+p.colors.lidName+', Uchwyt: '+p.colors.knobName:''}`;
        item.binSpec=(item.binSpec||'').replace(/ \| Kolory:.*$/i,'')+' | Kolory: '+colors;
        commitVariant(item,p);
      }));
      cartListEl.querySelectorAll('[data-inc]').forEach(b => b.addEventListener('click', () => { if(!setCartQty(cart[Number(b.dataset.inc)],cart[Number(b.dataset.inc)].qty+1))return; saveCart(); renderCart(); }));
      cartListEl.querySelectorAll('[data-dec]').forEach(b => b.addEventListener('click', () => { const i = Number(b.dataset.dec); if (cart[i].qty > 1) { if(!setCartQty(cart[i],cart[i].qty-1))return; } else cart.splice(i, 1); saveCart(); renderCart(); }));
      cartListEl.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { cart.splice(Number(b.dataset.del), 1); saveCart(); renderCart(); }));
    }

    const cartTrigger = document.getElementById('open-cart');
    let cartReturnTo;
    function openBasket(trigger) {
      cartReturnTo = trigger?.closest('#product-view') ?
        productsGridEl.querySelector('[data-form="'+productView.dataset.id+'"]') : trigger;
      document.getElementById('order-status').classList.add('hidden');
      renderCart();
      if (currentUser && !document.getElementById('ord-email').value) {
        document.getElementById('ord-email').value = currentUser.email || '';
      }
      cartModal.classList.add('open');
      cartModal.querySelectorAll('.modal-card,.basket-overview').forEach(el=>el.scrollTop=0);
      document.getElementById('close-cart').focus({preventScroll:true});
    }
    function closeBasket() {
      cartModal.classList.remove('open');
      const target = cartReturnTo?.getClientRects().length ? cartReturnTo : cartTrigger;
      target.focus({preventScroll:true});
    }
    cartTrigger.addEventListener('click', () => openBasket(cartTrigger));
    document.getElementById('close-cart').addEventListener('click', closeBasket);
    document.getElementById('done-close-btn').addEventListener('click', closeBasket);
    cartModal.addEventListener('click', e => { if (e.target === cartModal) closeBasket(); });
    cartModal.addEventListener('keydown', e => {
      if (e.key!=='Tab' || termsModal.classList.contains('open')) return;
      const fields = [...cartModal.querySelectorAll('button,a[href],input,textarea,select')]
        .filter(el=>!el.disabled && el.tabIndex>=0 && el.getClientRects().length);
      if (e.shiftKey && e.target===fields[0]) { e.preventDefault(); fields.at(-1)?.focus(); }
      if (!e.shiftKey && e.target===fields.at(-1)) { e.preventDefault(); fields[0]?.focus(); }
    });

    function openTerms() { termsModal.classList.add('open'); }
    function closeTerms() { termsModal.classList.remove('open'); }
    document.getElementById('open-terms').addEventListener('click', openTerms);
    document.getElementById('open-terms-cart').addEventListener('click', openTerms);
    document.getElementById('close-terms').addEventListener('click', closeTerms);
    document.getElementById('close-terms-bottom').addEventListener('click', closeTerms);
    termsModal.addEventListener('click', e => { if (e.target === termsModal) closeTerms(); });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (termsModal.classList.contains('open')) closeTerms();
        else if (authModal.classList.contains('open')) authModal.classList.remove('open');
        else if (wishlistModal.classList.contains('open')) wishlistModal.classList.remove('open');
        else if (cartModal.classList.contains('open')) closeBasket();
        else {
          accountDropdown.classList.remove('open');
          document.getElementById('wa-popup').classList.remove('open');
          document.getElementById('bin-color-popover')?.classList.add('hidden');
        }
      }
    });
    saveCart();

