// One card per model. The basket and wishlist both store the selected variant.
let activeCategory = 'Wszystkie';
const catFiltersEl = document.getElementById('cat-filters');
const productsGridEl = document.getElementById('products-grid');
const productView = document.getElementById('product-view');
const catalogPrice = new Intl.NumberFormat('pl-PL', { style:'currency', currency:'PLN' });
const chosenTone = new Map();
const variantOf = m => m.variants.find(p => p.colorId === (chosenTone.get(m.id) || m.tone));
const modelImage = (m,p) => {
  const hex = collectionTones.find(t=>t.id===p.colorId).hex;
  return `<span class="model-form" style="--filament:${hex};--mask:url('${m.render}')">
    <img src="${m.render}" alt="Model STL – ${esc(p.name)}"></span>`;
};
function wishButton(p) {
  const saved = wishlist.products.includes(p.id);
  return `<button type="button" class="save-form" data-wish="${p.id}" aria-pressed="${saved}"
    aria-label="${saved?'Usuń z ulubionych':'Dodaj do ulubionych'} – ${esc(p.name)}">
    <svg viewBox="0 0 24 24" width="21" height="21" fill="${saved?'currentColor':'none'}" stroke="currentColor" stroke-width="1.7"><path d="M12 21 3.6 12.5C-2 6.5 6 0 12 6.2 18 0 26 6.5 20.4 12.5Z"/></svg></button>`;
}
function renderShop() {
  const catalog = collectionModels.filter(m=>variantOf(m).catalogEnabled);
  const categories = ['Wszystkie',...new Set(catalog.map(m=>m.category))];
  if (!categories.includes(activeCategory)) activeCategory = categories[0];
  catFiltersEl.innerHTML = categories.map(cat=>
    `<button type="button" aria-pressed="${cat===activeCategory}" data-cat="${cat}">${cat}</button>`
  ).join('');
  const list = catalog.filter(m=>activeCategory==='Wszystkie'||activeCategory===m.category);
  document.getElementById('shop-empty').hidden = !!list.length;
  productsGridEl.innerHTML = list.map(m=>{
    const p = variantOf(m);
    return `<article class="form-card">
      <button type="button" data-form="${m.id}" aria-label="Zobacz ${esc(p.name)} i wybierz kolor">
        ${p.colorId===m.tone ? `<img loading="lazy" src="${m.photo}" alt="${esc(p.name)}">` : modelImage(m,p)}
        <span class="form-info"><strong>${m.name}</strong><small>${m.dimensions}</small></span>
        <span class="form-info color-line"><span>${p.colorLabel}</span> Wybierz kolor →</span>
      </button>
      ${wishButton(p)}
      <div class="form-info form-buy"><span>ok. ${catalogPrice.format(p.price)}</span>
        <button type="button" data-buy="${p.id}" class="gallery-cta">+ Do koszyka</button>
      </div>
    </article>`;
  }).join('');
}
function showProduct(m, showForm=true) {
  const p = variantOf(m);
  productView.innerHTML = `
    <button type="button" class="close-form" aria-label="Zamknij" data-close>×</button>
    <div class="product-columns">
      <div>
        <div class="product-preview">${showForm ? modelImage(m,p) : `<img src="${m.photo}" alt="Przykładowa aranżacja – ${m.name}">`}</div>
        <div class="image-modes"><button data-mode="form" aria-pressed="${showForm}">Model STL</button>
          <button data-mode="photo" aria-pressed="${!showForm}">Aranżacja</button></div>
      </div>
      <div class="product-copy">
        <div class="eyebrow">${m.category} · PLA Matte</div>
        <h2 id="product-name">${m.name}</h2><strong>${m.dimensions}</strong>
        <p>${m.desc}</p>
        <div aria-live="polite">Kolor druku · ${p.colorLabel}</div>
        <div class="tone-list">${collectionTones.map(t=>`
          <button type="button" data-tone="${t.id}" aria-pressed="${p.colorId===t.id}" title="${t.name}"
            aria-label="${t.name}" style="--filament:${t.hex}"></button>`).join('')}</div>
        <small>Aranżacja jest poglądowa. Drukujemy kształt z widoku „Model STL”, bez akcesoriów. Odcień może się nieco różnić.</small>
        <div class="form-buy"><span>ok. ${catalogPrice.format(p.price)}</span>
          <button type="button" data-buy="${p.id}" class="gallery-cta">Do koszyka</button>${wishButton(p)}</div>
      </div>
    </div>`;
  productView.dataset.id = m.id;
  if (!productView.open) productView.showModal();
}
document.querySelectorAll('[data-room]').forEach(a=>a.addEventListener('click',()=>{
  activeCategory = a.dataset.room;
  renderShop();
}));
catFiltersEl.addEventListener('click',e=>{
  const button = e.target.closest('[data-cat]');
  if (!button) return;
  activeCategory = button.dataset.cat;
  renderShop();
  catFiltersEl.querySelector('[aria-pressed=true]').focus({preventScroll:true});
});
document.getElementById('tab-sklep').addEventListener('click',e=>{
  const button = e.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.buy) return addShopProduct(button,data.buy);
  if (data.form) return showProduct(collectionModels.find(m=>m.id===data.form));
  if (data.close !== undefined) return productView.close();
  if (data.wish) {
    toggleProductWish(data.wish);
    if (productView.open) button.outerHTML = wishButton(PRODUCTS.find(p=>p.id===data.wish));
    (productView.open ? productView : productsGridEl).querySelector('[data-wish="'+data.wish+'"]').focus({preventScroll:true});
  }
  if (data.mode || data.tone) {
    const model = collectionModels.find(m=>m.id===productView.dataset.id);
    if (data.tone) chosenTone.set(model.id,data.tone);
    showProduct(model,data.mode!=='photo');
    const key = data.tone ? 'tone' : 'mode';
    productView.querySelector('[data-'+key+'="'+data[key]+'"]').focus({preventScroll:true});
  }
});
productView.addEventListener('close',()=>{
  renderShop();
  if (!cartModal.classList.contains('open')) productsGridEl.querySelector('[data-form="'+productView.dataset.id+'"]')?.focus({preventScroll:true});
  productView.replaceChildren();
});
window.addEventListener('slowprint:tab',()=>productView.close());
renderShop();
