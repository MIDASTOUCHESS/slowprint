    // =========================================================================
    // 12. PŁYWAJĄCY WIDGET WHATSAPP
    // =========================================================================
    const waPopup = document.getElementById('wa-popup');
    const waFab = document.getElementById('wa-fab');
    const waUnread = document.getElementById('wa-unread');
    const waClose = document.getElementById('wa-close');
    const waInput = document.getElementById('wa-input');
    const waSend = document.getElementById('wa-send');

    waFab.addEventListener('click', () => {
      waPopup.classList.toggle('open');
      waUnread.classList.add('hidden');
      if (waPopup.classList.contains('open')) waInput.focus();
    });
    waClose.addEventListener('click', () => waPopup.classList.remove('open'));
    waSend.addEventListener('click', () => {
      const msg = waInput.value.trim() || 'Dzień dobry, mam pytanie odnośnie oferty SlowPrint.';
      window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      waInput.value = '';
      waPopup.classList.remove('open');
    });
  