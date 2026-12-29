    window.addEventListener('slowprint:tab', ({detail:target}) => {
      activeTab = target;
      if (target === 'zamowienia') loadOrders();
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        if (activeTab === 'generator' && !binRenderer) startGenerator();
      }, 30);
    });
