    // =========================================================================
    // 7. ZAKŁADKI I OBSŁUGA HASH
    // =========================================================================
    const validTabs = ['start', 'wycena', 'generator', 'szuflady', 'sklep', 'inne-uslugi', 'kontakt', 'zamowienia'];
    const tabViews = document.querySelectorAll('.tab-view');

    function openTab(tabName, updateHash = true) {
      const target = validTabs.includes(tabName) ? tabName : 'wycena';

      tabViews.forEach(v => v.classList.toggle('active', v.id === `tab-${target}`));
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === target));
      if (updateHash && window.location.hash !== `#${target}`) {
        history.pushState(null, '', `#${target}`);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      window.dispatchEvent(new CustomEvent('slowprint:tab',{detail:target}));
    }

    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', e => { e.preventDefault(); openTab(btn.dataset.tab); });
    });

    function syncTabFromHash() {
      const hash = window.location.hash.replace('#', '');
      openTab(validTabs.includes(hash)?hash:'start', false);
    }
    window.addEventListener('hashchange', syncTabFromHash);

    // Navigation stays available while the application and its imports load.
    syncTabFromHash();
    function preventEarlySubmit(event) { event.preventDefault(); }
    document.addEventListener('submit',preventEarlySubmit,true);
    window.addEventListener('slowprint:ready',()=>{
      document.removeEventListener('submit',preventEarlySubmit,true);
    },{once:true});
