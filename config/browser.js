    // =========================================================================
    // 1. KONFIGURACJA (Supabase, Web3Forms, cennik druku 3D, sklep)
    // =========================================================================
    const SUPABASE_URL = 'https://lbbnwqaumxjfjlyflucq.supabase.co';
    const SUPABASE_KEY = 'sb_publishable_9RreQfaiVxrUAUh_TW9BDQ_hL_qJyKA';
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

    const WEB3FORMS_ACCESS_KEY = '5d80442a-040a-4107-98b9-031e6bd86b13';
    const CONTACT_EMAIL = 'kontakt@slowprint.pl';
    const WHATSAPP_NUMBER = '48539057972';
    const FREE_SHIPPING_MIN_GROSS = 250;

    function materialOptions(id){
      const unavailable = id && !CONFIG.printMaterials.includes(id)
        ? '<option value="" selected disabled>Wybierz dostępny materiał</option>' : '';
      return unavailable + CONFIG.materials.filter(m => CONFIG.printMaterials.includes(m.id)).map(m=>`<option value="${m.id}"${m.id===id?' selected':''}>${m.name}</option>`).join('');
    }
    const binMaterial=document.getElementById('bin-material');
    binMaterial.innerHTML=materialOptions('pla');
    binMaterial.addEventListener('change',()=>{
      const p=getBinParams();
      if(lastFinalModelKey && lastFinalModelKey===JSON.stringify({...p,materialId:window.spLastParams.materialId})){
        window.spLastParams=p;lastFinalModelKey=JSON.stringify(p);showLiveBinPrice(p);
      }else updateBinUI(false);
    });
    const PRODUCTS = [
      { id: 'p1', category: 'Ślusarskie', name: 'Kątownik montażowy stalowy 40×40', desc: 'Wzmocniony kątownik do konstrukcji warsztatowych i bram. Otwory Ø6 mm.', price: 18 },
      { id: 'p2', category: 'Ślusarskie', name: 'Zawias toczony Ø16 mm', desc: 'Solidny zawias spawany do furtek, bram i skrzyń narzędziowych.', price: 24 },
      { id: 'p3', category: 'Ślusarskie', name: 'Wspornik półki przemysłowy', desc: 'Malowany proszkowo wspornik pod ciężkie blaty i regały.', price: 35 },
      { id: 'p4', catalogEnabled: true, materialLabel: 'PETG', colorLabel: 'Czarny', category: 'Uchwyty i mocowania', name: 'Uchwyt ścienny na wkrętarkę', desc: 'Wytrzymały uchwyt z PETG do organizacji warsztatu.', price: 29 },
      { id: 'p5', category: 'Części zamienne', name: 'Tuleja dystansowa (na wymiar)', desc: 'Druk z ABS+ lub PETG – podaj średnicę i wysokość w uwagach.', price: 15 }
    ];

    function esc(str) {
      return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }

    function generateOrderId() {
      return `SP-${Math.floor(1000 + Math.random() * 9000)}`;
    }
