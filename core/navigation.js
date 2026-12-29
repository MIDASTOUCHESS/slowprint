    // =========================================================================
    // 7. ZAKŁADKI I OBSŁUGA HASH
    // =========================================================================
    const validTabs = ['start', 'wycena', 'generator', 'sklep', 'inne-uslugi', 'kontakt', 'zamowienia'];
    const tabViews = document.querySelectorAll('.tab-view');

    function openTab(tabName, updateHash = true) {
      const target = validTabs.includes(tabName) ? tabName : 'wycena';
      activeTab = target;
      tabViews.forEach(v => v.classList.toggle('active', v.id === `tab-${target}`));
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === target));
      if (updateHash && window.location.hash !== `#${target}`) {
        history.replaceState(null, '', `#${target}`);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (target === 'zamowienia') loadOrders();
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        if (activeTab === 'generator' && !binRenderer) startGenerator();
      }, 30);
    }

    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', e => { e.preventDefault(); openTab(btn.dataset.tab); });
    });

    function syncTabFromHash() {
      const hash = window.location.hash.replace('#', '');
      openTab(validTabs.includes(hash)?hash:'start', false);
    }
    window.addEventListener('hashchange', syncTabFromHash);

