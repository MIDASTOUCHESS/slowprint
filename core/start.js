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
    document.querySelector(".look-copy .look-button").dataset.preset = button.dataset.look === "hero" ? "pencils" : button.dataset.look;
    photo.alt = document.querySelector('#tab-start [data-preset="' + button.dataset.look + '"] img')?.alt || initialAlt;
    palette.querySelector('span').textContent = button.dataset.caption;
  }));
}
