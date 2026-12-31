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
  const image = document.querySelector('.exhibit-image img');
  const slides = [{photo:image.src,desc:image.alt}, ...['06','09','02'].map(id=>collectionModels.find(m=>m.id===id))];
  let index = 0;
  document.querySelectorAll('.slide-controls button').forEach(button=>button.onclick=()=>{
    index = (index + Number(button.dataset.step) + slides.length) % slides.length;
    image.src = slides[index].photo;
    image.alt = slides[index].desc;
    document.querySelector('.slide-controls span').textContent = '0'+(index+1)+' / 04';
  });
}
