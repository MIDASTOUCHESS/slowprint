{
 const grid=document.querySelector('#tab-generator .calc-grid');
 const ideas=document.querySelectorAll('[data-idea]');
 const move=el=>{el.tabIndex=-1;el.focus({preventScroll:true});el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})};
 document.querySelector('#sp-ideas').onclick=()=>move(document.querySelector('#sp-examples'));
 const sync=()=>ideas.forEach(b=>b.disabled=grid.inert);
 new MutationObserver(sync).observe(grid,{attributes:true,attributeFilter:['inert']});sync();
 ideas.forEach(b=>b.onclick=()=>{
   resetBinSettings('box',false);
   const id=b.dataset.idea;
   if(id==='lid')applyBinParamsToUI({...BIN_PRESETS.drawer,w:100,d:80,h:50,divMode:'none',lidType:'knob'});
   else if(id!=='empty')applyBinParamsToUI({...BIN_PRESETS[id]});
   document.getElementById('acc-dims').open=true;
   requestAnimationFrame(()=>move(document.getElementById('bin-stage')));
 });
}

{
  const photo = document.getElementById('look-image');
  const initialAlt = photo.alt;
  const palette = document.querySelector('.look-palette');
  const swatches = palette.querySelectorAll('button');
  swatches.forEach(button => button.addEventListener('click', () => {
    swatches.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    photo.src = button.dataset.photo;
    document.querySelector(".look-copy .look-button").dataset.color = button.dataset.look;
    photo.alt = button.dataset.look === "hero" ? initialAlt : button.getAttribute("aria-label") + " organizer na przybory";
    palette.querySelector('span').textContent = button.dataset.caption;
  }));
}

{
  for (const card of document.querySelectorAll('#tab-sklep [data-ready]')) {
    const key = card.dataset.ready;
    const buy = card.querySelector('[data-ready-buy]');
    const status = card.querySelector('[data-ready-status]');
    function selection() {
      const color = card.dataset.color;
      if (!Object.hasOwn(readyVolumes,key) || !CONFIG.printColors.includes(color) ||
          !['black','white'].includes(color) || !CONFIG.printMaterials.includes('pla')) return null;
      const p = readyParams(key,color);
      if (![p.w,p.d,p.h].every((n,i)=>n>0 && n<=CONFIG.bed[i])) return null;
      const volume = readyVolumes[key];
      const price = priceForMaterial(volume,p.materialId);
      return price === null ? null : {p,volume,price};
    }
    function refresh() {
      const item = selection();
      buy.disabled = !item;
      status.textContent = '';
      card.querySelector('[data-ready-price]').textContent = item ?
        item.price.toLocaleString('pl-PL',{style:'currency',currency:'PLN'}) : '—';
    }
    card.addEventListener('ready-color',refresh);
    buy.addEventListener('click',()=>{
      const item = selection();
      if (!item) return;
      if (addConfiguredBin(item.p,item.volume,item.price)) {
        document.getElementById('order-status').classList.add('hidden');
        cartModal.classList.add('open');
      }
    });
    refresh();
  }
}
