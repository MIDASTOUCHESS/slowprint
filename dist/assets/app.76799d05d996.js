
    import * as THREE from 'three';
    import { STLLoader } from 'three/addons/loaders/STLLoader.js';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { createClient } from '/assets/supabase-2.121.0.66b2f2c232a9.js';


    let CSG, loadingCSG, generatorReady=false;
    async function startGenerator(){
      if(generatorReady || loadingCSG) return;
      const panel=document.querySelector('#tab-generator .calc-grid');
      const status=document.getElementById('engine-status');
      panel.inert=true;
      status.hidden=false;
      status.textContent='Ładowanie generatora 3D…';
      loadingCSG=true;
      try {
        if(!CSG){
          const {default:create}=await import('/assets/csg-loader.b33048eb5f2c.js');
          const engine=await create({locateFile:f=>f.endsWith('.wasm')?'/assets/csg.6579d59e4fa4.wasm':new URL(f,import.meta.url).href});
          engine.setup();
          CSG=engine;
        }
        initBin3D();
        generatorReady=true;
        panel.inert=false;
        status.hidden=!!binRenderer;
        if(!binRenderer)status.textContent="Podgląd 3D niedostępny. Ustawienia, wycena i eksport STL działają bez niego.";
      } catch(error) {
        console.error(error);
        status.textContent='Nie udało się uruchomić generatora 3D. Sprawdź połączenie i obsługę WebGL. ';
        const retry=document.createElement('button');
        retry.className='tool-btn';
        retry.textContent='Odśwież stronę';
        retry.onclick=()=>location.reload();
        status.append(retry);
        window.spReport('wasm',{type:'initialization_failed'},null);
      } finally { loadingCSG=false; }
    }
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

    const SHAPE_LABELS = {
      box: 'Pudełko',
      circle: 'Koło',
      hex: 'Sześciokąt',
      heart: 'Serce',
      star: 'Gwiazda'
    };

    const PATTERN_LABELS = {
      solid: 'Pełne',
      hex: 'Plastry miodu',
      diamond: 'Romby',
      circles: 'Łezki',
      hearts: 'Serca',
      stars: 'Gwiazdki'
    };

    const LID_LABELS = {
      none: 'Brak',
      knob: 'Z gałką'
    };

    const KNOB_LABELS = {
      sphere: 'Kula',
      heart: 'Serduszko',
      star: 'Gwiazda'
    };

    const DIV_MODE_LABELS = {
      none: 'Brak',
      grid: 'Siatka równa',
      custom: 'Siatka własna',
      radial: 'Promieniście',
      honeycomb: 'Plastry miodu',
      hearts: 'Mozaika 3D'
    };

    const MIN_CELL_MM = 18;
    const PAT_MARGIN_MM = 3.2; // solid structural band, not an arbitrary 20 mm
    const FDM_RIB_MM = 2.4;
    // Production profile: 0.4 mm nozzle, 0.30 mm layer, nominal 0.45 mm track.
    // 4 tracks occupy approximately 4*0.45 - 3*0.30*(1-pi/4) = 1.607 mm.
    const FDM_WALL_MM = 1.6;
    const FDM_LID_MM = 2.0; // keep the existing reinforced horizontal lid minimum
    const FDM_BORDER_MM = 3.2;
    const FDM_MAX_HOLE_R_MM = 6;
    function fdmHolePoints(pattern,cx,cy,r){
      let pts;
      if(pattern==='hex')pts=[[0,1],[.8,.2],[.8,-.2],[0,-1],[-.8,-.2],[-.8,.2]];
      else if(pattern==='diamond')pts=[[0,1],[1,0],[0,-1],[-1,0]];
      else if(pattern==='circles'){
        // Rounded bottom and tangent pointed 45-degree roof, inside the nominal diameter.
        const q=2/(1+Math.SQRT2),shift=q-1;
        pts=[[0,1]];
        for(let i=0;i<=24;i++){const a=Math.PI/4-i*(3*Math.PI/2)/24;pts.push([q*Math.cos(a),shift+q*Math.sin(a)]);}
      }else if(pattern==='hearts'){
        // Chamfered lobes; two short pitched roofs with a recognizable heart silhouette.
        pts=[[0,.28],[.48,.76],[.90,.34],[.98,.12],[.90,-.18],[.65,-.48],[0,-1],[-.65,-.48],[-.90,-.18],[-.98,.12],[-.90,.34],[-.48,.76]];
      }else if(pattern==='stars'){
        pts=Array.from({length:10},(_,i)=>{const a=Math.PI/2-i*Math.PI/5,k=i%2?.52:1;return [k*Math.cos(a),k*Math.sin(a)];});
      }else pts=[];
      return pts.map(([x,y])=>[cx+x*r,cy+y*r]);
    }
    const LID_CLEARANCE_MM = 0.35;
    const LID_COLLAR_WALL_MM = 1.8;
    const LID_EXTRA_DROP_MM = 2.0;

    const CONFIG = {
      vat: 0.23, setupFee: 30, setupMaxPcs: 5, minPriceSingle: 30,
      energyPrice: 1.2, printerPrice: 3999, printerHours: 10000,
      bed: [240, 240, 260], overhangAngleDeg: 40, massSafetyFactor: 1.15,
      expressSurcharge: 0.20, wallThicknessMm: 0.84,
      quality: {
        draft: { label: 'Draft 0.3 mm',    layer: 0.30, timeFactor: 0.78, priceMult: 0.95 },
        std:   { label: 'Standard 0.2 mm', layer: 0.20, timeFactor: 1.00, priceMult: 1.00 },
        fine:  { label: 'Fine 0.14 mm',    layer: 0.14, timeFactor: 1.38, priceMult: 1.10 }
      },
      materials: [
        {
          id: 'pla', name: 'PLA', price: 40, density: 1.24, speed: 1.0, power: 0.15, color: '#2d9cdb',
          desc: 'Sztywny i dokładny – prototypy, obudowy i elementy wewnętrzne.',
          tip: 'Temp. do ~55°C · Bez UV · Najlepsza estetyka i cena. Idealny do domu, organizerów i prototypów.'
        },
        {
          id: 'petg', name: 'PETG', price: 45, density: 1.28, speed: 0.8, power: 0.18, color: '#22b8a6',
          desc: 'Wytrzymały, odporny na wilgoć i chemię warsztatową.',
          tip: 'Temp. do ~75°C · Dobra udarność i odporność na wodę. Świetny do warsztatu, uchwytów i części użytkowych.'
        },
        {
          id: 'abs', name: 'ABS', price: 50, density: 1.05, speed: 0.8, power: 0.33, color: '#e4572e',
          desc: 'Tworzywo inżynieryjne odporne na wyższą temperaturę.',
          tip: 'Temp. do ~95°C · Sztywny i trwały, sprawdza się w obudowach, motoryzacji (wnętrze) i elementach technicznych.'
        },
        {
          id: 'absplus', name: 'ABS+', price: 65, density: 1.06, speed: 0.8, power: 0.33, color: '#64748b',
          desc: 'Wzmocniony ABS o wyższej udarności i mocniejszym spajaniu warstw.',
          tip: 'Temp. do ~95°C · Mniejszy skurcz i większa wytrzymałość niż zwykły ABS. Do obciążonych części technicznych.'
        },
        {
          id: 'asa', name: 'ASA', price: 118, density: 1.05, speed: 0.8, power: 0.33, color: '#f2b632',
          desc: 'Odporny na promieniowanie UV i warunki zewnętrzne.',
          tip: 'Temp. do ~95°C · Pełna odporność na słońce (UV) i deszcz. Najlepszy wybór na zewnątrz i do auta.'
        },
        {
          id: 'tpu', name: 'TPU', price: 149, density: 1.22, speed: 0.4, power: 0.15, color: '#d6336c',
          desc: 'Elastyczny (95A), gumopodobny, odporny na ścieranie i uderzenia.',
          tip: 'TPU 95A – elastyczny jak twarda guma · Odporny na uderzenia, oleje i ścieranie. Uszczelki, odbojniki, osłony.'
        }
      ]
    };

    function materialOptions(id){
      return CONFIG.materials.map(m=>`<option value="${m.id}"${m.id===id?' selected':''}>${m.name}</option>`).join('');
    }
    const binMaterial=document.getElementById('bin-material');
    binMaterial.innerHTML=materialOptions('pla');
    binMaterial.addEventListener('change',()=>{
      const p=getBinParams();
      if(lastFinalModelKey && lastFinalModelKey===JSON.stringify({...p,materialId:window.spLastParams.materialId})){
        window.spLastParams=p;lastFinalModelKey=JSON.stringify(p);showLiveBinPrice(p);
      }else updateBinUI(false);
    });
    const SHOP_CATEGORIES = ['Wszystkie', 'Ślusarskie', 'Uchwyty i mocowania', 'Części zamienne'];
    const PRODUCTS = [
      { id: 'p1', category: 'Ślusarskie', name: 'Kątownik montażowy stalowy 40×40', desc: 'Wzmocniony kątownik do konstrukcji warsztatowych i bram. Otwory Ø6 mm.', price: 18 },
      { id: 'p2', category: 'Ślusarskie', name: 'Zawias toczony Ø16 mm', desc: 'Solidny zawias spawany do furtek, bram i skrzyń narzędziowych.', price: 24 },
      { id: 'p3', category: 'Ślusarskie', name: 'Wspornik półki przemysłowy', desc: 'Malowany proszkowo wspornik pod ciężkie blaty i regały.', price: 35 },
      { id: 'p4', category: 'Uchwyty i mocowania', name: 'Uchwyt ścienny na wkrętarkę', desc: 'Wytrzymały uchwyt z PETG do organizacji warsztatu.', price: 29 },
      { id: 'p5', category: 'Części zamienne', name: 'Tuleja dystansowa (na wymiar)', desc: 'Druk z ABS+ lub PETG – podaj średnicę i wysokość w uwagach.', price: 15 }
    ];

    function esc(str) {
      return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }

    function generateOrderId() {
      return `SP-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    // =========================================================================
    // 2. KONTO KLIENTA (SUPABASE AUTH) + MOJE ZAMÓWIENIA
    // =========================================================================
    let currentUser = null;
    let authMode = 'login';

    const accountBtn = document.getElementById('account-btn');
    const accountDropdown = document.getElementById('account-dropdown');
    const accountOnlineDot = document.getElementById('account-online-dot');
    const accDdTitle = document.getElementById('acc-dd-title');
    const accDdSub = document.getElementById('acc-dd-sub');
    const accDdLogin = document.getElementById('acc-dd-login');
    const accDdLogout = document.getElementById('acc-dd-logout');
    const authModal = document.getElementById('auth-modal');
    const authForm = document.getElementById('auth-form');
    const authStatus = document.getElementById('auth-status');
    const authSubmit = document.getElementById('auth-submit');
    const authTabLogin = document.getElementById('auth-tab-login');
    const authTabRegister = document.getElementById('auth-tab-register');
    const ordersContainer = document.getElementById('orders-container');
    const btnRefreshOrders = document.getElementById('btn-refresh-orders');
    const btnOrdersLogin = document.getElementById('btn-orders-login');

    function setAuthMode(mode) {
      authMode = mode;
      authTabLogin.classList.toggle('active', mode === 'login');
      authTabRegister.classList.toggle('active', mode === 'register');
      authSubmit.textContent = mode === 'login' ? 'Zaloguj się' : 'Załóż konto';
      document.getElementById('auth-pass').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
      authStatus.classList.add('hidden');
    }

    authTabLogin.addEventListener('click', () => setAuthMode('login'));
    authTabRegister.addEventListener('click', () => setAuthMode('register'));

    function openAuthModal(mode = 'login') {
      setAuthMode(mode);
      accountDropdown.classList.remove('open');
      authModal.classList.add('open');
      setTimeout(() => document.getElementById('auth-email').focus(), 40);
    }

    function updateAuthUI() {
      if (currentUser) {
        accountOnlineDot.classList.remove('hidden');
        accDdTitle.textContent = currentUser.email || 'Zalogowano';
        accDdSub.textContent = 'Konto aktywne · zamówienia zsynchronizowane';
        accDdLogin.classList.add('hidden');
        accDdLogout.classList.remove('hidden');
        btnRefreshOrders.classList.remove('hidden');
        btnOrdersLogin.classList.add('hidden');
        const ordEmail = document.getElementById('ord-email');
        if (ordEmail && !ordEmail.value) ordEmail.value = currentUser.email || '';
      } else {
        accountOnlineDot.classList.add('hidden');
        accDdTitle.textContent = 'Twoje konto';
        accDdSub.textContent = 'Zaloguj się, aby śledzić swoje zamówienia';
        accDdLogin.classList.remove('hidden');
        accDdLogout.classList.add('hidden');
        btnRefreshOrders.classList.add('hidden');
        btnOrdersLogin.classList.remove('hidden');
      }
      if (activeTab === 'zamowienia') loadOrders();
    }

    accountBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = accountDropdown.classList.toggle('open');
      accountBtn.setAttribute('aria-expanded', String(isOpen));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.account-wrap')) {
        accountDropdown.classList.remove('open');
        accountBtn.setAttribute('aria-expanded', 'false');
      }
    });

    accDdLogin.addEventListener('click', () => openAuthModal('login'));
    btnOrdersLogin.addEventListener('click', () => openAuthModal('login'));
    document.getElementById('acc-dd-orders').addEventListener('click', () => {
      accountDropdown.classList.remove('open');
      openTab('zamowienia');
    });
    document.getElementById('acc-dd-saved').addEventListener('click', () => {
      accountDropdown.classList.remove('open');
      openWishlistModal();
    });
    accDdLogout.addEventListener('click', async () => {
      accountDropdown.classList.remove('open');
      await supabase.auth.signOut();
      currentUser = null;
      updateAuthUI();
    });

    document.getElementById('close-auth').addEventListener('click', () => authModal.classList.remove('open'));
    authModal.addEventListener('click', e => { if (e.target === authModal) authModal.classList.remove('open'); });

    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-pass').value;
      authSubmit.disabled = true;
      authStatus.className = 'status-msg';
      authStatus.textContent = authMode === 'login' ? 'Logowanie...' : 'Zakładanie konta...';
      authStatus.classList.remove('hidden');

      try {
        if (authMode === 'login') {
          const { data, error } = await supabase.auth.signInWithPassword({ email, password });
          if (error) throw error;
          currentUser = data.user;
          authForm.reset();
          authModal.classList.remove('open');
          updateAuthUI();
        } else {
          const redirectUrl = window.location.origin.startsWith('http') ? window.location.origin : 'https://slowprint.pl';
          const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl } });
          if (error) throw error;
          if (data.session) {
            currentUser = data.user;
            authForm.reset();
            authModal.classList.remove('open');
            updateAuthUI();
          } else {
            authStatus.className = 'status-msg status-ok';
            authStatus.textContent = 'Sprawdź skrzynkę e-mail i kliknij link potwierdzający, a potem zaloguj się. Jeśli konto już istniało, zaloguj się lub zresetuj hasło.';
          }
        }
      } catch (err) {
        authStatus.className = 'status-msg status-err';
        authStatus.textContent = /fetch|network/i.test(err?.message) ? 'Brak połączenia z usługą kont. Spróbuj później lub zamów jako gość.' : err?.message === 'Invalid login credentials'
          ? 'Nieprawidłowy e-mail lub hasło.'
          : (err?.message || 'Wystąpił błąd logowania.');
      } finally {
        authSubmit.disabled = false;
      }
    });

    // Nasłuchiwanie sesji Supabase
    supabase.auth.getSession().then(({ data }) => {
      currentUser = data?.session?.user || null;
      updateAuthUI();
    });
    supabase.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      updateAuthUI();
    });

    // Lokalna kopia zapytań (dla gości, którzy jeszcze się nie zalogowali)
    const guestCopy = ({order_code, created_at, status, items, total_gross}) =>
      ({order_code, created_at, status, items, total_gross, user_id:null});
    let localOrders = [];
    try {
      const old = JSON.parse(localStorage.getItem('sp_local_orders') || '[]');
      localOrders = old.filter(o=>o?.user_id===null).map(guestCopy);
      localStorage.setItem('sp_local_orders', JSON.stringify(localOrders));
    } catch {}
    function saveLocalOrder(record) {
      if(record.user_id !== null) return;
      const ord = guestCopy(record);
      localOrders.unshift(ord);
      if (localOrders.length > 20) localOrders.pop();
      try { localStorage.setItem('sp_local_orders', JSON.stringify(localOrders)); } catch (e) {}
    }

    function statusPillClass(st) {
      const s = String(st || '').toLowerCase();
      if (s.includes('gotow') || s.includes('wysłan') && !s.includes('weryfikacj') || s.includes('zakończ') || s.includes('potwierdz')) return 'ok';
      if (s.includes('anulow') || s.includes('uwag') || s.includes('brak')) return 'warn';
      return '';
    }

    function renderOrderCards(list, isCloud) {
      if (!list || list.length === 0) {
        ordersContainer.innerHTML = `
          <div class="empty-state-box">
            <strong>Brak zapisanych zamówień</strong>
            <p>Gdy wyślesz wycenę z koszyka, pojawi się tutaj z numerem sprawy i aktualnym statusem realizacji.</p>
            <button type="button" class="tool-btn btn-primary" onclick="document.querySelector('[data-tab=wycena]').click()">Przejdź do wyceny</button>
          </div>
        `;
        return;
      }

      ordersContainer.innerHTML = list.map(o => {
        const dt = o.created_at ? new Date(o.created_at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        const items = Array.isArray(o.items) ? o.items : [];
        const waText = encodeURIComponent(`Dzień dobry, pytam o status zgłoszenia ${o.order_code}.`);
        return `
          <article class="order-card">
            <div class="order-card-head">
              <div>
                <span class="order-code">${esc(o.order_code)}</span>
                <span class="order-date">${esc(dt)}</span>
              </div>
              <span class="order-status-pill ${statusPillClass(o.status)}">${esc(o.status || 'Wysłano do weryfikacji')}</span>
            </div>
            <ul class="order-items-ul">
              ${items.map(it => `
                <li>
                  <strong>${esc(it.name)}</strong> × ${esc(String(it.qty))} szt. — <strong>${(Number(it.unitPriceGross || 0) * Number(it.qty || 1)).toFixed(2)} zł brutto</strong>
                  ${it.details ? `<small>${esc(it.details)}</small>` : ''}
                  ${it.binSpec ? `<small style="color:var(--accent);">${esc(it.binSpec)}</small>` : ''}
                </li>
              `).join('')}
            </ul>
            <div class="order-card-foot">
              <div>
                <span style="font-size:0.8rem; color:var(--muted);">Suma orientacyjna: </span>
                <strong style="font-size:1.05rem;">${Number(o.total_gross || 0).toFixed(2)} zł brutto</strong>
                ${!isCloud ? '<span style="font-size:0.74rem; color:var(--muted); margin-left:6px;">(zapis lokalny)</span>' : ''}
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${waText}" target="_blank" rel="noopener" class="tool-btn btn-wa">💬 Zapytaj o sprawę</a>
              </div>
            </div>
          </article>
        `;
      }).join('');
    }

    let ordersVersion = 0;
    async function loadOrders() {
      const version = ++ordersVersion;
      const owner = currentUser?.id;
      if (!currentUser) {
        if (localOrders.length > 0) {
          ordersContainer.innerHTML = `
            <div class="bin-meta-pill" style="margin-top:0; margin-bottom:4px;">
              Zaloguj się, aby synchronizować zamówienia między urządzeniami i widzieć aktualizacje statusów od SlowPrint. Poniżej widzisz zapytania wysłane z tej przeglądarki:
            </div>
          `;
          const wrap = document.createElement('div');
          wrap.className = 'orders-list';
          ordersContainer.appendChild(wrap);
          renderOrderCards(localOrders, false);
          ordersContainer.innerHTML = `
            <div class="bin-meta-pill" style="margin-top:0;">
              Zaloguj się, aby synchronizować zamówienia między telefonem a komputerem i widzieć aktualizacje statusów na żywo.
            </div>
          ` + ordersContainer.innerHTML;
        } else {
          ordersContainer.innerHTML = `
            <div class="empty-state-box">
              <strong>Zaloguj się, aby zobaczyć swoje zamówienia</strong>
              <p>Po zalogowaniu wszystkie Twoje zapytania o wycenę i wydruki zapisują się na koncie, a po naszej weryfikacji zobaczysz tutaj aktualny status sprawy.</p>
              <button type="button" class="tool-btn btn-primary" id="empty-login-cta">Zaloguj się / Załóż konto</button>
            </div>
          `;
          document.getElementById('empty-login-cta')?.addEventListener('click', () => openAuthModal('login'));
        }
        return;
      }

      ordersContainer.innerHTML = '<div class="empty-state-box"><p>Ładowanie Twoich zamówień...</p></div>';
      const { data, error } = await supabase
        .from('orders')
        .select('user_id,order_code,created_at,status,items,total_gross')
        .eq('user_id', owner)
        .order('created_at', { ascending: false });

      if (version !== ordersVersion || owner !== currentUser?.id) return;
      if (error) {
        ordersContainer.innerHTML = `<div class="status-msg status-err">Nie udało się pobrać zamówień (${esc(error.message)}).</div>`;
        return;
      }
      renderOrderCards((data || []).filter(o => o.user_id === owner), true);
    }

    btnRefreshOrders.addEventListener('click', loadOrders);

    // =========================================================================
    // 3. ULUBIONE PRODUKTY I ZAPISANE PROJEKTY POJEMNIKÓW (SERCE)
    // =========================================================================
    let wishlist = { products: [], bins: [] };
    try {
      const rawW = JSON.parse(localStorage.getItem('sp_wishlist_v1') || '{}');
      wishlist = {
        products: Array.isArray(rawW.products) ? rawW.products : [],
        bins: Array.isArray(rawW.bins) ? rawW.bins : []
      };
    } catch (e) {}

    const wishCountEl = document.getElementById('wish-count');
    const wishlistModal = document.getElementById('wishlist-modal');
    const wishlistBody = document.getElementById('wishlist-body');

    function saveWishlist() {
      try { localStorage.setItem('sp_wishlist_v1', JSON.stringify(wishlist)); } catch (e) {}
      const total = wishlist.products.length + wishlist.bins.length;
      wishCountEl.textContent = total;
      wishCountEl.classList.toggle('hidden', total === 0);
    }

    function toggleProductWish(prodId) {
      const idx = wishlist.products.indexOf(prodId);
      if (idx >= 0) wishlist.products.splice(idx, 1);
      else wishlist.products.push(prodId);
      saveWishlist();
      renderShop();
    }

    function openWishlistModal() {
      const prodItems = wishlist.products.map(id => PRODUCTS.find(p => p.id === id)).filter(Boolean);
      const binItems = wishlist.bins;

      if (prodItems.length === 0 && binItems.length === 0) {
        wishlistBody.innerHTML = '<p style="color:var(--muted); text-align:center; padding:18px 0;">Nie masz jeszcze zapisanych produktów ani projektów pojemników. Kliknij ♥ w Sklepie lub w Generatorze pojemników.</p>';
      } else {
        let html = '';
        if (binItems.length > 0) {
          html += '<span class="field-label" style="margin-bottom:2px;">Zapisane pojemniki z generatora</span>';
          html += binItems.map((b, idx) => `
            <div class="cart-item">
              <div class="cart-item-info">
                <strong>${esc(SHAPE_LABELS[b.shape || 'box'] || 'Pudełko')} ${(b.shape && b.shape !== 'box') ? 'Ø' + b.w : b.w + '×' + b.d}×${b.h} mm${(b.shape === 'circle' && b.circleTiers > 1) ? ' (' + b.circleTiers + ' piętra)' : ''}${b.hasLid ? ' + przykrywka' : ''}${[45,60].includes(b.profileAngle) ? ' · skos '+b.profileAngle+'°' : ''}</strong>
                <small>Przegrody: ${esc(DIV_MODE_LABELS[b.divMode || 'grid'] || 'Siatka')}${b.shape === 'box' ? ' · Wzór: ' + esc(PATTERN_LABELS[b.pattern] || b.pattern) : ''} · Kolor: ${esc(b.colors?.boxName || b.colorName || 'Czarny')}</small>
              </div>
              <div class="cart-item-ctrl">
                <button type="button" class="tool-btn btn-primary" data-load-bin="${idx}" style="padding:5px 9px; font-size:0.78rem;">Otwórz</button>
                <button type="button" class="cart-qty-btn" data-del-bin="${idx}" style="color:var(--danger);" aria-label="Usuń">✕</button>
              </div>
            </div>
          `).join('');
        }
        if (prodItems.length > 0) {
          html += '<span class="field-label" style="margin-top:6px; margin-bottom:2px;">Ulubione produkty ze sklepu</span>';
          html += prodItems.map(p => `
            <div class="cart-item">
              <div class="cart-item-info">
                <strong>${esc(p.name)}</strong>
                <small>${esc(p.category)} · ${p.price.toFixed(2)} zł brutto</small>
              </div>
              <div class="cart-item-ctrl">
                <button type="button" class="tool-btn btn-primary" data-wish-buy="${esc(p.id)}" style="padding:5px 9px; font-size:0.78rem;">+ Koszyk</button>
                <button type="button" class="cart-qty-btn" data-wish-del="${esc(p.id)}" style="color:var(--danger);" aria-label="Usuń">✕</button>
              </div>
            </div>
          `).join('');
        }
        wishlistBody.innerHTML = html;

        wishlistBody.querySelectorAll('[data-load-bin]').forEach(btn => btn.addEventListener('click', () => {
          const b = wishlist.bins[Number(btn.dataset.loadBin)];
          if (!b) return;
          applyBinParamsToUI(b);
          wishlistModal.classList.remove('open');
          openTab('generator');
        }));
        wishlistBody.querySelectorAll('[data-del-bin]').forEach(btn => btn.addEventListener('click', () => {
          wishlist.bins.splice(Number(btn.dataset.delBin), 1);
          saveWishlist();
          openWishlistModal();
        }));
        wishlistBody.querySelectorAll('[data-wish-buy]').forEach(btn => btn.addEventListener('click', () => {
          const item = PRODUCTS.find(x => x.id === btn.dataset.wishBuy);
          if (!item) return;
          addToCart({ id: item.id, name: item.name, details: item.category, unitPriceGross: item.price, qty: 1 });
          btn.textContent = '✓ Dodano';
        }));
        wishlistBody.querySelectorAll('[data-wish-del]').forEach(btn => btn.addEventListener('click', () => {
          toggleProductWish(btn.dataset.wishDel);
          openWishlistModal();
        }));
      }
      wishlistModal.classList.add('open');
    }

    document.getElementById('open-wishlist').addEventListener('click', openWishlistModal);
    document.getElementById('close-wishlist').addEventListener('click', () => wishlistModal.classList.remove('open'));
    wishlistModal.addEventListener('click', e => { if (e.target === wishlistModal) wishlistModal.classList.remove('open'); });
    saveWishlist();

    // =========================================================================
    // 4. WYSYŁKA PRZEZ WEB3FORMS
    // =========================================================================
    function trackLead(valuePln = 0) {
      if (typeof window.fbq === 'function') window.fbq('track', 'Lead', { value: Number(valuePln.toFixed(2)), currency: 'PLN' });
      if (typeof window.gtag === 'function') window.gtag('event', 'generate_lead', { value: Number(valuePln.toFixed(2)), currency: 'PLN' });
    }

    async function sendViaWeb3Forms(payload) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ access_key: WEB3FORMS_ACCESS_KEY, botcheck: '', ...payload }),
          signal: controller.signal
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) return { ok: true, message: data.message || 'Wysłano pomyślnie.' };
        return { ok: false, message: `Błąd wysyłki (${data.message || 'HTTP ' + res.status}). Napisz bezpośrednio na ${CONTACT_EMAIL}.` };
      } catch (err) {
        if (err.name === 'AbortError') return { ok: false, message: `Przekroczono czas oczekiwania (15 s). Napisz na ${CONTACT_EMAIL}.` };
        return { ok: false, message: `Błąd połączenia sieciowego. Wyłącz blokadę reklam lub napisz na ${CONTACT_EMAIL}.` };
      } finally {
        clearTimeout(timeoutId);
      }
    }

    // =========================================================================
    // 5. REALISTYCZNA SCENA 3D + MOTYW LIGHT / DARK
    // =========================================================================
    const htmlEl = document.documentElement;
    const themeToggle = document.getElementById('theme-toggle');
    const themeSvgMoon = document.getElementById('theme-svg-moon');
    const themeSvgSun = document.getElementById('theme-svg-sun');
    let activeTab = 'wycena';
    let scene, camera, renderer, controls, mesh, baseGeometry, gridGroup;
    let binScene, binCamera, binRenderer, binControls, binBoxGroup, binLidGroup, binKnobGroup, binGridGroup, binGridExtent = CONFIG.bed[0];
    let binViewMode = 'side'; // 'side' (obok, orientacja do druku) | 'fitted' (zamknięte)

    function createLayerBumpTexture() {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 64;
      const ctx = c.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0.0, '#6a6a6a'); grad.addColorStop(0.25, '#dcdcdc');
      grad.addColorStop(0.5, '#ffffff'); grad.addColorStop(0.75, '#dcdcdc');
      grad.addColorStop(1.0, '#6a6a6a');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 4, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      return tex;
    }
    const fdmBumpTex = createLayerBumpTexture();

    function setupStudioLighting(targetScene, targetRenderer) {
      targetRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      targetRenderer.toneMappingExposure = 1.04;
      targetRenderer.shadowMap.enabled = true;
      targetRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

      try {
        const pmrem = new THREE.PMREMGenerator(targetRenderer);
        const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        targetScene.environment = envTex;
        pmrem.dispose();
      } catch (e) {}

      targetScene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.55));
      const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.05);
      keyLight.position.set(170, 270, 150);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024; keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 20; keyLight.shadow.camera.far = 750;
      const sCam = 185;
      keyLight.shadow.camera.left = -sCam; keyLight.shadow.camera.right = sCam;
      keyLight.shadow.camera.top = sCam; keyLight.shadow.camera.bottom = -sCam;
      keyLight.shadow.bias = -0.0005; keyLight.shadow.radius = 2.5;
      targetScene.userData.keyLight = keyLight;
      targetScene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.42);
      rimLight.position.set(-170, 110, -160);
      targetScene.add(rimLight);
    }

    function createBuildPlateGroup(bedSize, theme, showSingleRef = false) {
      const group = new THREE.Group();
      const isDark = theme === 'dark';
      const plateGeo = new THREE.PlaneGeometry(bedSize, bedSize);
      plateGeo.rotateX(-Math.PI / 2);
      const plate = new THREE.Mesh(plateGeo, new THREE.MeshStandardMaterial({
        color: isDark ? 0x161b26 : 0xe9eef6, roughness: 0.88, metalness: 0.05
      }));
      plate.position.y = -0.18; plate.receiveShadow = true;
      group.add(plate);

      const divs = Math.max(16, Math.round(bedSize / 16));
      const grid = new THREE.GridHelper(bedSize, divs, isDark ? 0x3b82f6 : 0x2563eb, isDark ? 0x262f42 : 0xcbd5e1);
      grid.position.y = -0.05;
      group.add(grid);

      const half = bedSize / 2;
      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-half, 0.02, -half), new THREE.Vector3( half, 0.02, -half),
        new THREE.Vector3( half, 0.02,  half), new THREE.Vector3(-half, 0.02,  half),
        new THREE.Vector3(-half, 0.02, -half)
      ]);
      group.add(new THREE.Line(borderGeo, new THREE.LineBasicMaterial({ color: isDark ? 0x3b82f6 : 0x2563eb, transparent: true, opacity: 0.55 })));

      if (showSingleRef) {
        const sh = CONFIG.bed[0] / 2;
        const refGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-sh, 0.06, -sh), new THREE.Vector3( sh, 0.06, -sh),
          new THREE.Vector3( sh, 0.06,  sh), new THREE.Vector3(-sh, 0.06,  sh),
          new THREE.Vector3(-sh, 0.06, -sh)
        ]);
        group.add(new THREE.Line(refGeo, new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72 })));
      }
      return group;
    }

    function disposeGroup(targetScene, grp) {
      if (!targetScene || !grp) return;
      grp.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
          else obj.material.dispose();
        }
      });
      targetScene.remove(grp);
    }

    function refreshSceneTheme(targetScene, currentGrp, bedSize, theme, showSingleRef = false) {
      if (!targetScene) return currentGrp;
      targetScene.background = new THREE.Color(theme === 'dark' ? 0x10131a : 0xf2f6fc);
      disposeGroup(targetScene, currentGrp);
      const nextGrp = createBuildPlateGroup(bedSize, theme, showSingleRef);
      targetScene.add(nextGrp);
      return nextGrp;
    }

    function applyTheme(theme) {
      htmlEl.setAttribute('data-theme', theme);
      window.syncBrandTheme();
      try { localStorage.setItem('sp_theme_v2', theme); } catch (e) {}
      const isDark = theme === 'dark';
      themeSvgMoon.classList.toggle('hidden', isDark);
      themeSvgSun.classList.toggle('hidden', !isDark);
      gridGroup = refreshSceneTheme(scene, gridGroup, CONFIG.bed[0], theme, false);
      binGridGroup = refreshSceneTheme(binScene, binGridGroup, binGridExtent, theme, binGridExtent > CONFIG.bed[0]);
    }

    themeToggle.addEventListener('click', () => {
      applyTheme(htmlEl.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });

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

      if (totalGross <= 0) promoBarTextEl.textContent = `Wysyłka 0 zł dla zamówień od ${FREE_SHIPPING_MIN_GROSS} zł brutto!`;
      else if (missing > 0) promoBarTextEl.textContent = `Do darmowej wysyłki brakuje tylko ${missing.toFixed(2)} zł brutto (minimum ${FREE_SHIPPING_MIN_GROSS} zł)!`;
      else promoBarTextEl.textContent = `Gratulacje! Twój koszyk kwalifikuje się do DARMOWEJ WYSYŁKI (0 zł)!`;

      cartShippingFillEl.style.width = `${pct.toFixed(1)}%`;
      if (missing <= 0 && totalGross > 0) {
        cartShippingBoxEl.classList.add('free');
        cartShippingTextEl.innerHTML = '<strong>Masz darmową wysyłkę (0 zł)!</strong> Zamówienie przekracza 250 zł brutto.';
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
        item.stlBasis=basis; item.unitPriceGross=price;
      }
      item.qty=qty;
      return true;
    }
    function addToCart(item) {
      const existing = cart.find(c => c.id === item.id && c.colorId === item.colorId &&
        c.materialId===item.materialId && sameQuoteBasis(c.stlBasis,item.stlBasis));
      const next = {...(existing||item),...item};
      if (!setCartQty(next, (existing?.qty||0)+item.qty)) {
        alert('Nieprawidłowa wycena lub przekroczono limit 5000 sztuk w jednej pozycji.'); return;
      }
      if (existing) Object.assign(existing,next); else cart.push(next);
      saveCart();
      renderCart();
    }

    function cartBinParams(item) {
      if (!item.productCode) return null;
      try { return projectDecode(item.productCode); } catch(e) { return null; }
    }
    function cartBinDisplay(p, idx) {
      const lid = p.lidType !== 'none';
      const parts = [['boxId','Kolor pojemnika'], ...(lid ? [['lidId','Kolor przykrywki'],['knobId','Kolor uchwytu']] : [])];
      return `<strong>${esc(SHAPE_LABELS[p.shape] || p.shape)}${lid?' + przykrywka':''}</strong>
        <small>Szerokość: ${p.w} mm · Długość: ${p.d} mm · Wysokość: ${p.h} mm</small>
        ${cart[idx].quoteVolume?`<label class="material71">Materiał <select class="input" data-cart-material="${idx}">${materialOptions(p.materialId)}</select></label>`:`<small>Materiał: ${esc((cart[idx].details||'').split(',')[0])}</small>`}
        ${parts.map(([key,label])=>`<label class="material71">${label} <select class="input" style="width:auto;padding:4px 8px;" data-cart-color="${idx}" data-part="${key}">${BIN_COLORS.map(c=>`<option value="${esc(c.id)}" ${p.colors[key]===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>`).join('')}`;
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
        <label class="material71">Kolor <select class="input" data-stl-color="${idx}"><option value="" ${!item.colorId?'selected':''}>Wybierz kolor</option>${BIN_COLORS.map(c=>`<option value="${esc(c.id)}" ${item.colorId===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>`;
    }
    function renderCart() {
      orderDoneEl.classList.add('hidden');
      for(const item of cart) if(item.stlBasis) setCartQty(item,item.qty);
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
        return `
          <div class="cart-item">
            <div class="cart-item-info">
              ${cartBinParams(item) ? cartBinDisplay(cartBinParams(item), idx) : item.isExternalStl ? cartExternalDisplay(item, idx) : `<strong>${esc(item.name)}</strong><small>${esc(item.details)}</small>${item.binSpec ? `<small>${esc(item.binSpec)}</small>` : ''}`}
              <small style="color:var(--text); font-weight:600; margin-top:2px;">${lineTotal.toFixed(2)} zł brutto</small>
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

      cartTotalGrossEl.textContent = `${totalGross.toFixed(2)} zł brutto`;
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
        item.materialId=m.id;item.material=m.name;item.unitPriceGross=price;item.stlBasis={...item.stlBasis,qty:item.qty};
        item.details=item.details.replace(/^[^,]*/,m.name);
        item.id=item.stlBaseId+'-'+m.id;saveCart();renderCart();
      });
      cartListEl.querySelectorAll('[data-stl-color]').forEach(el=>el.onchange=()=>{
        const item=cart[Number(el.dataset.stlColor)], color=BIN_COLORS.find(c=>c.id===el.value);
        item.colorId=color?.id || ''; item.colorName=color?.name || ''; saveCart(); renderCart();
      });
      cartListEl.querySelectorAll('[data-cart-material]').forEach(el=>el.onchange=()=>{
        const item=cart[Number(el.dataset.cartMaterial)],p=cartBinParams(item);
        const price=priceForMaterial(item.quoteVolume,el.value);
        if(!p||price===null){renderCart();return}
        p.materialId=el.value;
        item.unitPriceGross=price;item.materialId=el.value;item.details=materialDescription(el.value);
        commitVariant(item,p);
      });
      cartListEl.querySelectorAll('[data-cart-color]').forEach(el => el.addEventListener('change', () => {
        const item=cart[Number(el.dataset.cartColor)], p=cartBinParams(item), key=el.dataset.part;
        if(!p || !['boxId','lidId','knobId'].includes(key) || !BIN_COLORS.some(c=>c.id===el.value)) return;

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

    document.getElementById('open-cart').addEventListener('click', () => {
      document.getElementById('order-status').classList.add('hidden');
      renderCart();
      if (currentUser && !document.getElementById('ord-email').value) {
        document.getElementById('ord-email').value = currentUser.email || '';
      }
      cartModal.classList.add('open');
    });
    document.getElementById('close-cart').addEventListener('click', () => cartModal.classList.remove('open'));
    document.getElementById('done-close-btn').addEventListener('click', () => cartModal.classList.remove('open'));
    cartModal.addEventListener('click', e => { if (e.target === cartModal) cartModal.classList.remove('open'); });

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
        else if (cartModal.classList.contains('open')) cartModal.classList.remove('open');
        else {
          accountDropdown.classList.remove('open');
          document.getElementById('wa-popup').classList.remove('open');
          document.getElementById('bin-color-popover')?.classList.add('hidden');
        }
      }
    });
    saveCart();

    // =========================================================================
    // 7. ZAKŁADKI I OBSŁUGA HASH
    // =========================================================================
    const validTabs = ['wycena', 'generator', 'sklep', 'inne-uslugi', 'kontakt', 'zamowienia'];
    const tabViews = document.querySelectorAll('.tab-view');

    function openTab(tabName, updateHash = true) {
      const target = validTabs.includes(tabName) ? tabName : 'wycena';
      activeTab = target;
      tabViews.forEach(v => v.classList.toggle('active', v.id === `tab-${target}`));
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === target));
      if (updateHash && window.location.hash !== `#${target}`) {
        history.replaceState(null, '', `#${target}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (target === 'zamowienia') loadOrders();
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        if (activeTab === 'generator' && !generatorReady) startGenerator();
      }, 30);
    }

    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', e => { e.preventDefault(); openTab(btn.dataset.tab); });
    });

    function syncTabFromHash() {
      const hash = window.location.hash.replace('#', '');
      openTab(validTabs.includes(hash)?hash:'generator', false);
    }
    window.addEventListener('hashchange', syncTabFromHash);

    // =========================================================================
    // 8. SKLEP (BRUTTO + ULUBIONE)
    // =========================================================================
    let activeCategory = 'Wszystkie';
    const catFiltersEl = document.getElementById('cat-filters');
    const productsGridEl = document.getElementById('products-grid');

    function renderShop() {
      catFiltersEl.innerHTML = SHOP_CATEGORIES.map(cat =>
        `<button type="button" class="cat-btn ${cat === activeCategory ? 'active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
      ).join('');

      const list = activeCategory === 'Wszystkie' ? PRODUCTS : PRODUCTS.filter(p => p.category === activeCategory);
      productsGridEl.innerHTML = list.map(p => {
        const isSaved = wishlist.products.includes(p.id);
        return `
          <article class="product-card">
            <div class="product-head">
              <span class="product-tag">${esc(p.category)}</span>
              <button type="button" class="wish-btn ${isSaved ? 'saved' : ''}" data-wish="${esc(p.id)}" title="Dodaj do ulubionych" aria-label="Dodaj do ulubionych">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
              </button>
            </div>
            <h3>${esc(p.name)}</h3>
            <p>${esc(p.desc)}</p>
            <div class="product-footer">
              <span class="product-price">${p.price.toFixed(2)} zł <small>brutto</small></span>
              <button type="button" class="tool-btn btn-primary" data-buy="${esc(p.id)}">+ Do koszyka</button>
            </div>
          </article>
        `;
      }).join('');

      catFiltersEl.querySelectorAll('[data-cat]').forEach(btn => btn.addEventListener('click', () => { activeCategory = btn.dataset.cat; renderShop(); }));
      productsGridEl.querySelectorAll('[data-wish]').forEach(btn => btn.addEventListener('click', () => toggleProductWish(btn.dataset.wish)));
      productsGridEl.querySelectorAll('[data-buy]').forEach(btn => btn.addEventListener('click', () => {
        const item = PRODUCTS.find(x => x.id === btn.dataset.buy);
        if (!item) return;
        addToCart({ id: item.id, name: item.name, details: item.category, unitPriceGross: item.price, qty: 1 });
        const oldText = btn.textContent;
        btn.textContent = '✓ Dodano';
        setTimeout(() => { btn.textContent = oldText; }, 900);
      }));
    }
    renderShop();

    // =========================================================================
    // 9. KALKULATOR 3D + PROJEKTOWANIE + DORADCA + SUWAK WYPEŁNIENIA 1–100%
    // =========================================================================
    let showOverhangs = false, currentFileName = '', lastTotalGross = 0;
    let currentBinMeta = null;
    let analysis = { volumeCm3: 0, areaCm2: 0, overhangPct: 0, supportVolumeCm3: 0, dims: [0, 0, 0] };

    const matGrid = document.getElementById('mat-grid');
    CONFIG.materials.forEach((m, i) => {
      const label = document.createElement('label');
      label.className = 'radio-card mat-card';
      label.innerHTML = `
        <input type="radio" name="material" value="${m.id}" ${i === 0 ? 'checked' : ''} />
        <div class="card-body"><b>${esc(m.name)}</b><small>${m.price} zł/kg</small></div>
        <div class="mat-tooltip"><strong>${esc(m.name)}</strong>${esc(m.tip)}</div>
      `;
      matGrid.appendChild(label);
    });

    const getMat = () => CONFIG.materials.find(m => m.id === document.querySelector('input[name="material"]:checked')?.value) || CONFIG.materials[0];
    const getServiceType = () => document.querySelector('input[name="serviceType"]:checked')?.value || 'stl';
    document.getElementById('mat-desc').textContent = getMat().desc;

    const infillSlider = document.getElementById('infill-slider');
    const infillBadge = document.getElementById('infill-badge');
    function getInfillInfo(pctRaw) {
      const pct = Math.max(1, Math.min(100, parseInt(pctRaw, 10) || 15));
      if (pct < 25) return { label: 'Podstawowe', pct, val: pct / 100, color: '#22c55e' };
      if (pct < 50) return { label: 'Średnie',    pct, val: pct / 100, color: '#3b82f6' };
      if (pct < 90) return { label: 'Wysokie',    pct, val: pct / 100, color: '#f97316' };
      return               { label: 'Pełne',      pct, val: pct / 100, color: '#ef4444' };
    }
    const getInfillLevel = () => getInfillInfo(infillSlider.value);
    infillSlider.addEventListener('input', () => {
      const info = getInfillLevel();
      infillBadge.textContent = `${info.label} · ${info.pct}%`;
      infillBadge.style.background = info.color;
      calculateQuote();
    });

    document.querySelectorAll('[data-pick-mat]').forEach(btn => {
      btn.addEventListener('click', () => {
        const radio = document.querySelector(`input[name="material"][value="${btn.dataset.pickMat}"]`);
        if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
      });
    });

    const stlOptionsEl = document.getElementById('stl-options');
    const resultBoxEl = document.getElementById('result-box');
    const designSectionEl = document.getElementById('design-section');
    const btnMainAction = document.getElementById('btn-main-action');
    const btnDesignWa = document.getElementById('btn-design-wa');
    const calcDisclaimerEl = document.getElementById('calc-disclaimer');

    function updateServiceModeUI() {
      const mode = getServiceType();
      if (mode === 'design') {
        stlOptionsEl.classList.add('hidden');
        resultBoxEl.classList.add('hidden');
        designSectionEl.classList.remove('hidden');
        btnDesignWa.classList.remove('hidden');
        btnMainAction.disabled = false;
        btnMainAction.textContent = 'Przejdź do e-maila (opisz i załącz pliki)';
        calcDisclaimerEl.textContent = 'Po kliknięciu otworzy się Twój program pocztowy z gotowym adresem kontakt@slowprint.pl — załącz zdjęcia, szkic lub wymiary i wyślij.';
      } else {
        stlOptionsEl.classList.remove('hidden');
        resultBoxEl.classList.remove('hidden');
        designSectionEl.classList.add('hidden');
        btnDesignWa.classList.add('hidden');
        btnMainAction.disabled = !baseGeometry;
        btnMainAction.textContent = 'Wyślij wycenę do weryfikacji';
        calcDisclaimerEl.textContent = 'Wycena jest orientacyjna (cena brutto). Ostateczną cenę i termin potwierdzamy bezpłatnie po weryfikacji pliku w slicerze przed drukiem.';
      }
    }
    document.querySelectorAll('input[name="serviceType"]').forEach(el => el.addEventListener('change', updateServiceModeUI));

    function init3D() {
      const stage = document.getElementById('stage');
      const canvas = document.getElementById('viewer-canvas');
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(45, (stage.clientWidth || 600) / (stage.clientHeight || 500), 0.1, 5000);
      camera.position.set(185, 145, 185);
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.setSize(stage.clientWidth || 600, stage.clientHeight || 500);
      setupStudioLighting(scene, renderer);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true; controls.dampingFactor = 0.08;
      controls.autoRotate = false; controls.autoRotateSpeed = 2.4;
      controls.rotateSpeed = 1.5;
      controls.enablePan = true; controls.screenSpacePanning = true; controls.panSpeed = 1.15;
      applyTheme(htmlEl.getAttribute('data-theme') || 'light');

    }

    function startQuotePreview() {
      try { init3D(); }
      catch (error) {
        console.warn('SlowPrint: podgląd wyceny niedostępny', error);
        controls?.dispose(); renderer?.dispose(); renderer=undefined; controls=undefined;
        document.getElementById('quote-preview-status').hidden=false;
        document.getElementById('btn-auto-rotate-main').disabled=true;
      }
    }
    function startSceneLoop() {
      window.addEventListener('resize', () => {
        for (const [view,c,r] of [['stage',camera,renderer],['bin-stage',binCamera,binRenderer]]) {
          const stage=document.getElementById(view);
          if(c && r && stage.clientWidth && stage.clientHeight){
            c.aspect=stage.clientWidth/stage.clientHeight;
            c.updateProjectionMatrix();r.setSize(stage.clientWidth,stage.clientHeight);
          }
        }
      });
      function animate(now){
        requestAnimationFrame(animate);
        if(activeTab==='wycena' && renderer && scene && camera && controls){
          controls.update();renderer.render(scene,camera);
        }else if(activeTab==='generator' && binRenderer && binScene && binCamera && binControls){
          window.spFillTick?.(now);
          binControls.update();binRenderer.render(binScene,binCamera);
          window.spDrawProfileHandles?.();
        }
      }
      requestAnimationFrame(animate);
    }

    const loader = new STLLoader();
    function showCalcWarning(msg) {
      const w = document.getElementById('warning-msg');
      if (msg) { w.textContent = msg; w.classList.remove('hidden'); }
      else { w.classList.add('hidden'); }
    }

    function formatBinSpecLine(m) {
      const shName = SHAPE_LABELS[m.shape || 'box'] || 'Pudełko';
      const dimStr = (m.shape && m.shape !== 'box') ? `Ø${m.w}×${m.h} mm` : `${m.w}×${m.d}×${m.h} mm`;
      const effPattern = m.pattern || 'solid';
      const effDividerPattern = m.dividerPattern || (m.patternDividers ? effPattern : 'solid');
      const patDesc = `Boki: ${PATTERN_LABELS[effPattern] || 'Pełne'}; przegrody: ${PATTERN_LABELS[effDividerPattern] || 'Pełne'}${effPattern !== 'solid' || effDividerPattern !== 'solid' ? ` (oczko ${(m.patSize*2).toFixed(1)} mm, żebro ${m.patGap.toFixed(1)} mm)` : ''}`;
      let divDesc = 'Brak';
      if (m.divMode === 'grid') divDesc = `Siatka równa ${m.cols}×${m.rows}`;
      else if (m.divMode === 'custom') divDesc = `Siatka własna ${m.cols}×${m.rows} (X: ${(m.customX || []).map(v => Math.round(v) + '%').join('/') || '-'}, Y: ${(m.customY || []).map(v => Math.round(v) + '%').join('/') || '-'})`;
      else if (m.divMode === 'radial') divDesc = `Promieniście (${m.radialCount} szt.${m.centerPocket ? ' + kieszeń śr.' : ''})`;
      else if (m.divMode === 'honeycomb') divDesc = `Plastry miodu (komora ${m.divPatternSize || 36} mm)`;
      else if (m.divMode === 'hearts') divDesc = `Komory mozaikowe (komora ${m.divPatternSize || 36} mm)`;
      const tierPart = (m.boxStepRows > 1)
        ? (m.profileAngle?` | ${m.doubleCut?'Podwójne':'Jednostronne'} ścięcie ${m.profileAngle}°${m.cutDrop?" · obniżenie "+m.cutDrop+" mm":""}`:` | Profil łukowy: ${m.boxStepRows} stref, ${m.boxStepAxis === 'width' ? 'w poprzek' : 'wzdłuż'}`)
        : ((m.shape === 'circle' && m.circleTiers > 1) ? ` | Piętra: ${m.circleTiers} (schodek ${m.tierStep} mm${m.tierRaised ? ', podniesione dna' : ''})` : '');
      const lidPart = m.hasLid
        ? ` | Przykrywka: Z gałką (${KNOB_LABELS[m.knobShape] || m.knobShape}, wielk. ${m.lidSize} mm, gr. ${m.lidThick.toFixed(1)} mm, kołnierz ${m.lidLip} mm, luz ${LID_CLEARANCE_MM} mm – druk osobno)`
        : ' | Bez przykrywki';
      const colStr = m.colors
        ? `Pudełko: ${m.colors.boxName}${m.hasLid ? ', Przykrywka: ' + m.colors.lidName + ', Uchwyt: ' + m.colors.knobName : ''}`
        : (m.colorName || 'Czarny');
      const divHText = m.divMode !== 'none' ? ` (gr. ${m.divt.toFixed(1)} mm, wys. ${m.effDivH ? m.effDivH.toFixed(1) + ' mm' : m.divh + '%'})` : '';
      return `Kształt: ${shName}${tierPart} | Wymiary: ${dimStr} | Przegrody: ${divDesc}${divHText}${m.shape === 'box' ? ' | Zaokr. dno: ' + m.scoop + ' mm | R' + m.rad + ' mm' : ''} | Ścianka: ${m.wall.toFixed(1)} mm | Dno: ${m.floor.toFixed(1)} mm | Wzór: ${patDesc}${m.bladeDepth&&m.divMode!=='none'?' | Zaokrąglenie przegród '+m.bladeDepth+'%':''}${lidPart}${m.hasLid?' | Wzór pokrywki '+m.lidPattern:''} | Kolory: ${colStr}`;
    }

    function loadGeometryIntoCalculator(geo, fileName, alreadyYup = false, binMeta = null) {
      const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!nonIdx.attributes.position || nonIdx.attributes.position.count < 3 ||
          nonIdx.attributes.position.count % 3 || !nonIdx.attributes.position.array.every(Number.isFinite)) {
        nonIdx.dispose(); throw new Error('Nieprawidłowa geometria');
      }
      if (baseGeometry) baseGeometry.dispose();
      baseGeometry = nonIdx;
      if (!alreadyYup) baseGeometry.rotateX(-Math.PI / 2);
      currentFileName = fileName;
      currentBinMeta = binMeta;

      const binPill = document.getElementById('bin-meta-pill');
      if (currentBinMeta) {
        binPill.textContent = `✓ Wczytano parametry z generatora: ${formatBinSpecLine(currentBinMeta)}`;
        binPill.classList.remove('hidden');
      } else {
        binPill.classList.add('hidden');
      }

      const stlRadio = document.querySelector('input[name="serviceType"][value="stl"]');
      if (stlRadio && !stlRadio.checked) stlRadio.checked = true;

      rebuildAndAnalyze();
      document.getElementById('dropzone').classList.add('hidden');
      document.getElementById('hud').classList.remove('hidden');
      document.getElementById('tools').classList.remove('hidden');
      document.getElementById('hud-name').textContent = currentFileName;
      updateServiceModeUI();
    }

    let fileReadGeneration=0;
    function handleFile(file) {
      if (!file) return;
      const generation=++fileReadGeneration;
      if (!file.name.toLowerCase().endsWith('.stl')) {
        showCalcWarning('Obsługiwane są wyłącznie pliki .stl. Masz plik STEP lub zdjęcie? Zaznacz „Projektowanie 3D”.');
        return;
      }
      const reader = new FileReader();
      reader.onerror=()=>{if(generation===fileReadGeneration)showCalcWarning('Nie udało się odczytać pliku. Poprzedni model bez zmian.');};
      reader.onload = (e) => {
        if(generation!==fileReadGeneration)return;
        try { loadGeometryIntoCalculator(loader.parse(e.target.result), file.name, false, null); }
        catch (err) { showCalcWarning('Nie udało się odczytać pliku STL. Sprawdź plik. Poprzedni model pozostaje bez zmian.'); }
      };
      reader.readAsArrayBuffer(file);
    }

    function rebuildAndAnalyze() {
      if (!baseGeometry) return;
      const geo = baseGeometry.clone();
      geo.computeBoundingBox();
      const size = new THREE.Vector3(), center = new THREE.Vector3();
      geo.boundingBox.getSize(size); geo.boundingBox.getCenter(center);
      geo.translate(-center.x, -geo.boundingBox.min.y, -center.z);
      if (!geo.attributes.normal) geo.computeVertexNormals();

      const pos = geo.attributes.position, norm = geo.attributes.normal;
      const existingColors = (currentBinMeta && geo.attributes.color) ? geo.attributes.color.array : null;
      const colors = existingColors ? new Float32Array(existingColors) : new Float32Array(pos.count * 3);
      const uvs = new Float32Array(pos.count * 2);
      const previewHex = (currentBinMeta && currentBinMeta.colors && currentBinMeta.colors.boxHex)
        ? currentBinMeta.colors.boxHex
        : getMat().color;
      const mc = new THREE.Color(previewHex), oc = new THREE.Color(0xf97316);
      const thr = -Math.cos(THREE.MathUtils.degToRad(CONFIG.overhangAngleDeg));

      let vol = 0, area = 0, ovArea = 0, supVol = 0;
      const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
      const cr = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();

      for (let i = 0; i < pos.count; i += 3) {
        v0.fromBufferAttribute(pos, i); v1.fromBufferAttribute(pos, i + 1); v2.fromBufferAttribute(pos, i + 2);
        cr.crossVectors(v1, v2); vol += v0.dot(cr) / 6;
        e1.subVectors(v1, v0); e2.subVectors(v2, v0); cr.crossVectors(e1, e2);
        const ta = 0.5 * cr.length(); area += ta;
        const ny = (norm.getY(i) + norm.getY(i + 1) + norm.getY(i + 2)) / 3;
        const avgY = (v0.y + v1.y + v2.y) / 3;
        const isOv = ny < thr && avgY > 0.6;
        if (isOv) { ovArea += ta; supVol += (ta * Math.abs(ny)) * avgY * 0.15; }
        const c = (showOverhangs && isOv && !currentBinMeta) ? oc : mc;
        for (let k = 0; k < 3; k++) {
          const idx = i + k;
          if (!existingColors) {
            colors[idx * 3] = c.r; colors[idx * 3 + 1] = c.g; colors[idx * 3 + 2] = c.b;
          }
          if (Math.abs(norm.getY(idx)) < 0.78) { uvs[idx * 2] = (pos.getX(idx) + pos.getZ(idx)) * 0.05; uvs[idx * 2 + 1] = pos.getY(idx) * 0.55; }
          else { uvs[idx * 2] = 0; uvs[idx * 2 + 1] = 0; }
        }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      if (mesh) { mesh.geometry.dispose(); mesh.material.dispose(); scene?.remove(mesh); mesh=null; }
      if(renderer && scene){
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.38, metalness: 0.04, envMapIntensity: 0.72, bumpMap: fdmBumpTex, bumpScale: 0.06
      }));
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh);
      } else geo.dispose();

      analysis = {
        volumeCm3: Math.abs(vol) / 1000, areaCm2: area / 100,
        overhangPct: area > 0 ? (ovArea / area) * 100 : 0,
        supportVolumeCm3: currentBinMeta ? 0 : supVol / 1000,
        dims: [size.x, size.z, size.y]
      };
      document.getElementById('hud-dims').textContent = currentBinMeta
        ? `${(currentBinMeta.shape && currentBinMeta.shape !== 'box') ? 'Ø' + currentBinMeta.w : currentBinMeta.w + ' × ' + currentBinMeta.d} × ${currentBinMeta.h} mm${currentBinMeta.hasLid ? ' (+ przykrywka)' : ''}`
        : `${size.x.toFixed(1)} × ${size.z.toFixed(1)} × ${size.y.toFixed(1)} mm`;
      const dist = Math.max(size.x, size.y, size.z, 40) * 2.1;
      if (camera && controls) {
        camera.position.set(dist * 0.85, dist * 0.65, dist * 0.85);
        controls.target.set(0, size.y / 2, 0);controls.update();
      }
      calculateQuote();
    }

    function calculateQuote() {
      if (!baseGeometry) return;
      const mat = getMat();
      const infill = getInfillLevel().val;
      const qKey = document.querySelector('input[name="quality"]:checked').value;
      const q = CONFIG.quality[qKey];
      const isExp = document.querySelector('input[name="mode"]:checked').value === 'exp';
      const qty = quoteQty();

      const shell = Math.min(analysis.volumeCm3, analysis.areaCm2 * (CONFIG.wallThicknessMm / 10) * 1.15);
      const effVol = (shell + Math.max(0, analysis.volumeCm3 - shell) * infill + analysis.supportVolumeCm3) * CONFIG.massSafetyFactor;
      const massG = effVol * mat.density;
      const hrs = (effVol / (26 * mat.speed)) * q.timeFactor + 0.12;
      const unit = stlUnitPrice({eff:effVol,qKey,qty,exp:isExp},mat.id);
      if (unit===null) { lastTotalGross=0; showCalcWarning('Nie można obliczyć wyceny tego modelu.'); return; }
      const gross = unit * qty;
      lastTotalGross = gross;

      const totalMin = Math.max(1, Math.round(hrs * qty * 60));
      const timeStr = Math.floor(totalMin / 60) > 0 ? `${Math.floor(totalMin / 60)} h ${totalMin % 60} min` : `${totalMin} min`;
      const totalMassG = massG * qty;
      const needsSupports = currentBinMeta ? false : (analysis.overhangPct > 1.2);

      document.getElementById('stat-mass').textContent = totalMassG >= 1000 ? `${(totalMassG / 1000).toFixed(2)} kg` : `${totalMassG.toFixed(1)} g`;
      document.getElementById('stat-time').textContent = timeStr;
      const supEl = document.getElementById('stat-sup');
      const hasPerforations=currentBinMeta&&(currentBinMeta.pattern!=='solid'||(currentBinMeta.divMode!=='none'&&currentBinMeta.dividerPattern!=='solid')||(currentBinMeta.hasLid&&currentBinMeta.lidPattern!=='solid'));
      supEl.textContent = hasPerforations ? 'Sprawdź w slicerze' : (needsSupports ? 'Tak' : 'Nie');
      supEl.className = hasPerforations ? '' : (needsSupports ? 'badge-yes' : 'badge-no');
      supEl.title = hasPerforations ? 'Wycena przyjmuje druk bez podpór; mosty i nawisy zweryfikuj w slicerze dla konkretnego materiału i ustawień.' : '';

      document.getElementById('price-gross').textContent = `${gross.toFixed(2)} zł`;
      document.getElementById('hud-price').textContent = `${gross.toFixed(2)} zł brutto`;
      document.getElementById('price-sub').textContent = qty > 1 ? `${(gross / qty).toFixed(2)} zł brutto / szt. (${qty} szt.)` : `Szacowana cena brutto za 1 szt.`;

      const [dx, dy, dz] = analysis.dims;
      if (currentBinMeta) {
        const bw = currentBinMeta.w, bd = currentBinMeta.d, bh = currentBinMeta.h;
        const lidH = currentBinMeta.hasLid ? (currentBinMeta.lidThick + currentBinMeta.lidLip) : 0;
        if (bw > CONFIG.bed[0] + 0.001 || bd > CONFIG.bed[1] + 0.001 || bh > CONFIG.bed[2] + 0.5 || lidH > CONFIG.bed[2] + 0.5) {
          showCalcWarning(`Pojedynczy element przekracza pole robocze (${CONFIG.bed.join(' × ')} mm).`);
        } else {
          showCalcWarning('');
        }
      } else if (dx > CONFIG.bed[0] + 0.001 || dy > CONFIG.bed[1] + 0.001 || dz > CONFIG.bed[2] + 0.5) {
        showCalcWarning(`Model przekracza pole robocze (${CONFIG.bed.join(' × ')} mm) – wymaga podziału przed drukiem.`);
      } else if (Math.max(dx, dy, dz) < 5) {
        showCalcWarning(`Model jest bardzo mały (${dx.toFixed(1)} mm) – sprawdź jednostki eksportu pliku STL.`);
      } else {
        showCalcWarning('');
      }
    }

    ['file-input', 'file-input-2'].forEach(id => {
      document.getElementById(id).addEventListener('change', e => { if (e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ''; });
    });

    const stage = document.getElementById('stage');
    stage.addEventListener('dragover', e => { e.preventDefault(); stage.classList.add('dragover'); });
    stage.addEventListener('dragleave', () => stage.classList.remove('dragover'));
    stage.addEventListener('drop', e => { e.preventDefault(); stage.classList.remove('dragover'); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });

    document.querySelectorAll('[data-rot]').forEach(b => b.addEventListener('click', () => {
      if (!baseGeometry) return;
      if (b.dataset.rot === 'x') baseGeometry.rotateX(Math.PI / 2);
      if (b.dataset.rot === 'y') baseGeometry.rotateY(Math.PI / 2);
      if (b.dataset.rot === 'z') baseGeometry.rotateZ(Math.PI / 2);
      rebuildAndAnalyze();
    }));
    const btnAutoRotateMain = document.getElementById('btn-auto-rotate-main');
    btnAutoRotateMain.addEventListener('click', () => {
      if (!controls) return;
      controls.autoRotate = !controls.autoRotate;
      btnAutoRotateMain.classList.toggle('active', controls.autoRotate);
      btnAutoRotateMain.setAttribute('aria-pressed', String(controls.autoRotate));
      btnAutoRotateMain.textContent = controls.autoRotate ? '⏸ Obrót' : '⟳ Obrót';
    });

    document.querySelectorAll('input[name="material"]').forEach(el => el.addEventListener('change', () => { document.getElementById('mat-desc').textContent = getMat().desc; if (baseGeometry) rebuildAndAnalyze(); }));
    document.querySelectorAll('input[name="quality"], input[name="mode"]').forEach(el => el.addEventListener('change', calculateQuote));
    document.getElementById('qty').addEventListener('input', calculateQuote);
    document.getElementById('qty').addEventListener('change', e => { e.target.value=quoteQty(); calculateQuote(); });

    btnMainAction.addEventListener('click', () => {
      const mode = getServiceType();
      const mat = getMat();
      if (mode === 'design') {
        const subject = encodeURIComponent(`SlowPrint – zapytanie o projektowanie 3D (${mat.name})`);
        const body = encodeURIComponent(`Dzień dobry,\n\nchciałbym zlecić zaprojektowanie i wydruk modelu 3D.\n\nPreferowany materiał: ${mat.name}\nOpis projektu / zastosowanie:\nPrzybliżone wymiary:\nLiczba sztuk:\n\n(W załączniku dodaję zdjęcia / szkice / rysunki)\n\nPozdrawiam,`);
        window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
        return;
      }

      if (!baseGeometry) return;
      const infillObj = getInfillLevel();
      const qKey = document.querySelector('input[name="quality"]:checked').value;
      const modeKey = document.querySelector('input[name="mode"]:checked').value;
      const qty = quoteQty();
      const unitPriceGross = lastTotalGross / qty;
      if(!Number.isFinite(unitPriceGross)||unitPriceGross<=0)return;
      const details = `${mat.name}, wyp. ${infillObj.label} (${infillObj.pct}%), ${CONFIG.quality[qKey].label}, ${modeKey === 'exp' ? 'Express' : 'Standard'}, ${analysis.dims.map(d => d.toFixed(0)).join('×')} mm`;
      const binSpec = currentBinMeta ? formatBinSpecLine(currentBinMeta) : '';
      let itemId, itemName, safeDetails = details;
      if (currentBinMeta) {
        const m = currentBinMeta;
        const sh = m.shape || 'box';
        const dTag = sh !== 'box' ? `O${m.w}x${m.h}` : `${m.w}x${m.d}x${m.h}`;
        const divTag = m.divMode === 'honeycomb'
          ? `honey_${m.divPatternSize || 36}`
          : m.divMode === 'hearts'
            ? `mosaiccells_${m.divPatternSize || 36}`
            : m.divMode === 'custom'
          ? `cus_${m.cols}x${m.rows}_${(m.customX || []).map(Math.round).join('.')}_${(m.customY || []).map(Math.round).join('.')}`
          : m.divMode === 'radial'
            ? `rad_${m.radialCount}_${m.centerPocket ? 'c1' : 'c0'}`
            : m.divMode === 'none'
              ? 'nd'
              : `grd_${m.cols}x${m.rows}`;
        const tierTag = m.profileAngle ? 'straight' : m.boxStepRows > 1
          ? `arch${m.boxStepRows}_${m.boxStepAxis || 'depth'}_${m.boxStepMode || 'auto'}_${m.boxStepH || 0}_${(m.boxStepRowH || []).map(v => Math.round(v)).join('.')}_x${(m.profileX || []).join('.')}`
          : ((sh === 'circle' && m.circleTiers > 1) ? `t${m.circleTiers}_${m.tierStep}_${m.tierRaised ? 'r1' : 'r0'}` : 't1');
        const lidTag = m.hasLid
          ? `knob_${m.knobShape}_${m.lidSize}_${m.lidThick}_${m.lidLip}`
          : 'nolid';
        const colTag = m.colors ? `${m.colors.boxId}_${m.colors.lidId}_${m.colors.knobId}` : 'def';
        itemId = `bin-${sh}-${tierTag}-${m.doubleCut?2:1}-${m.profileAngle||0}-${m.cutDrop||0}-${dTag}-${divTag}-${m.divt}-${m.divh}-${m.bladeLength||0}-${m.bladeDepth||0}-${m.boxStepAxis || 'depth'}-${m.wall}-${m.floor}-${m.scoop}-${m.pattern}-${m.dividerPattern || (m.patternDividers ? m.pattern : 'solid')}-${m.patSize}-${m.patGap}-${lidTag}-${colTag}-${mat.id}-${infillObj.pct}-${qKey}-${modeKey}`;
        itemName = `Generator 3D: ${SHAPE_LABELS[sh] || 'Pudełko'} (${sh !== 'box' ? 'Ø' + m.w : m.w + '×' + m.d}×${m.h} mm${m.hasLid ? ' + przykrywka' : ''})`;
        safeDetails = `${mat.name}, wyp. ${infillObj.label} (${infillObj.pct}%), ${CONFIG.quality[qKey].label}, ${modeKey === 'exp' ? 'Express' : 'Standard'}, ${m.colors ? m.colors.boxName : ''}${m.hasLid ? ' / ' + m.colors.lidName : ''}${m.lidType === 'knob' ? ' / ' + m.colors.knobName : ''}`;
      } else {
        itemId = `stl-${currentFileName}-${infillObj.pct}-${qKey}-${modeKey}-${mat.id}`;
        itemName = `Druk 3D: ${currentFileName}`;
      }

      addToCart({
        id: currentBinMeta ? itemId+'-'+projectEncode(currentBinMeta) : itemId,
        ...(currentBinMeta ? {productCode:projectEncode(currentBinMeta),generatorVersion:'V6.72'} : {}),
        name: itemName,
        materialId:mat.id,stlBasis:{eff:(Math.min(analysis.volumeCm3,analysis.areaCm2*(CONFIG.wallThicknessMm/10)*1.15)+Math.max(0,analysis.volumeCm3-Math.min(analysis.volumeCm3,analysis.areaCm2*(CONFIG.wallThicknessMm/10)*1.15))*infillObj.val+analysis.supportVolumeCm3)*CONFIG.massSafetyFactor,qKey,qty,exp:modeKey==='exp'},
        ...(!currentBinMeta ? {stlBaseId:itemId.slice(0,-mat.id.length-1),colorId:document.getElementById('quote-color').value,colorName:BIN_COLORS.find(c=>c.id===document.getElementById('quote-color').value)?.name||''}:{}),
        details: safeDetails, material: mat.name, dimensions: analysis.dims.map(d=>Math.round(d*10)/10), binSpec, isExternalStl: !currentBinMeta, unitPriceGross, qty
      });
      renderCart();
      document.getElementById('order-status').classList.add('hidden');
      if (currentUser && !document.getElementById('ord-email').value) document.getElementById('ord-email').value = currentUser.email || '';
      cartModal.classList.add('open');
    });

    // =========================================================================
    // 10. GENERATOR POJEMNIKÓW 3D (KSZTAŁT -> PRZEGRODY -> PRZYKRYWKA,
    //     KLIKALNE KOLOROWANIE NA OBIEKCIE 3D, ZESTAW OBOK SIEBIE,
    //     GŁADSZE SERCE, PRZYCINANIE PRZEGRÓD & MIN. 18 mm)
    // =========================================================================
    const BIN_COLORS = [
      { id: 'black', name: 'Czarny',   swatch: '#262b33', hex: 0x262b33, roughness: 0.45, metalness: 0.06 },
      { id: 'white', name: 'Biały',    swatch: '#f1f5f9', hex: 0xf1f5f9, roughness: 0.42, metalness: 0.02 },
      { id: 'red',   name: 'Czerwony', swatch: '#dc2626', hex: 0xdc2626, roughness: 0.38, metalness: 0.04 },
      { id: 'green', name: 'Zielony',  swatch: '#16a34a', hex: 0x16a34a, roughness: 0.38, metalness: 0.04 },
      { id: 'powder', name: 'Pudrowy róż', swatch: '#d99aaf', hex: 0xd99aaf, roughness: 0.42, metalness: 0.02 },
      { id: 'pink',  name: 'Różowy',   swatch: '#ec4899', hex: 0xec4899, roughness: 0.38, metalness: 0.04 }
    ];
    document.getElementById('quote-color').innerHTML=BIN_COLORS.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');

    const getBinColor = (id) => BIN_COLORS.find(c => c.id === id) || BIN_COLORS[0];

    const BIN_PRESETS = {
      drawer: { shape: 'box', w: 160, d: 100, h: 45, divMode: 'grid', cols: 2, rows: 1, divt: 1.6, divh: 100, scoop: 0, wall: 1.6, floor: 1.6, rad: 4 },
      screws: { shape: 'box', w: 120, d: 90,  h: 35, divMode: 'grid', cols: 4, rows: 3, divt: 1.6, divh: 100, scoop: 0, wall: 1.6, floor: 1.6, rad: 5 },
      tray:   { shape: 'box', w: 150, d: 110, h: 26, divMode: 'grid', cols: 3, rows: 2, divt: 1.6, divh: 90,  scoop: 0, wall: 1.6, floor: 1.6, rad: 6 }
    };

    const HEART_UNIT_PTS = (() => {
      const segs = 64, raw = [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < segs; i++) {
        const t = (2 * Math.PI * i) / segs;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        raw.push([x, y]);
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      const mx = 0.5 * (minX + maxX), my = 0.5 * (minY + maxY);
      const scale = 1 / Math.max(0.5 * (maxX - minX), 0.5 * (maxY - minY));
      return raw.map(([x, y]) => [(x - mx) * scale, (y - my) * scale]);
    })();

    const STAR_UNIT_PTS = (() => {
      const pts = [], rIn = 0.44;
      for (let i = 0; i < 10; i++) {
        const ang = Math.PI / 2 - (i * Math.PI) / 5;
        const rad = (i % 2 === 0) ? 1.0 : rIn;
        pts.push([rad * Math.cos(ang), rad * Math.sin(ang)]);
      }
      return pts;
    })();

    // State
    let binShape = 'box';
    let binPlanter = false;
    let binPattern = 'solid';
    let binDividerPattern = 'solid';
    let binLidType = 'none'; // 'none' | 'knob'
    let binKnobShape = 'sphere'; // 'sphere' | 'heart' | 'star'
    let binDivMode = 'none'; // 'none' | 'grid' | 'custom' | 'radial' | 'honeycomb' | 'hearts'
    let binCircleTiers = 1; // wyłączone: pozostaje tylko profil łukowy
    let binDoubleCut=false; let binProfileAngle = 0; // 0 = ręczne/łukowe; 45 lub 60 = jednostronne ścięcie
    let binBoxStepRows = 1; // 1 (brak profilu) | 2..4 stref profilu łukowego
    let binBoxStepMode = 'manual'; // 'auto' | 'manual'
    let binBoxStepHeights = []; // ręczne proporcje wysokości profilu (%, od przodu do tyłu)
    let binRowsBeforeStep = null;
    let binDivModeBeforeStep = null;
    let binBoxStepStyle = 'arch'; // profil łukowy jest jedynym dostępnym profilem
    let binBoxStepAxis = 'depth'; // 'depth' | 'width'
    let binDivPatternSize = 36; // docelowy rozmiar komory miodowej / serduszkowej (mm)
    let binPanMode = false;
    let binColors = { box: 'black', lid: 'black', knob: 'red' };
    let popoverPart = 'box';
    let customSplitsX = [33, 67];
    let customSplitsY = [50];

    let currentBinExportGeo = null;
    let currentLidExportGeo = null;
    let currentKnobExportGeo = null;
    let binRafId = null;
    let binFinalTimer = null;

    // Cached DOM refs
    const patternSectionWrap = document.getElementById('pattern-section-wrap');
    const patternSizeOptions = document.getElementById('pattern-size-options');
    const dividerPatternRow = document.getElementById('divider-pattern-row');
    const lidSubbox = document.getElementById('lid-subbox');
    const knobShapeWrap = document.getElementById('knob-shape-wrap');
    const lblBinLidSize = document.getElementById('lbl-bin-lid-size');
    const btnLidSide = document.getElementById('btn-lid-side');
    const btnBinDownload = document.getElementById('btn-bin-download');
    const binWInput = document.getElementById('bin-w');
    const binDInput = document.getElementById('bin-d');
    const binDimsLabel = document.getElementById('bin-dims-label');
    const lblBinW = document.getElementById('lbl-bin-w');
    const wrapBinD = document.getElementById('wrap-bin-d');
    const wrapBinRad = document.getElementById('wrap-bin-rad');
    const wrapBinScoop = document.getElementById('wrap-bin-scoop');
    const presetsWrap = document.getElementById('presets-wrap');
    const wrapDivGrid = document.getElementById('wrap-div-grid');
    const wrapDivCustom = document.getElementById('wrap-div-custom');
    const wrapDivRadial = document.getElementById('wrap-div-radial');
    const wrapDivPattern = document.getElementById('wrap-div-pattern');
    const binDivPatternSizeInput = document.getElementById('bin-div-pattern-size');
    const wrapStarCenter = document.getElementById('wrap-star-center');
    const circleTiersWrap = document.getElementById('circle-tiers-wrap');
    const circleTiersOpts = document.getElementById('circle-tiers-opts');
    const binTierStepInput = document.getElementById('bin-tier-step');
    const binTierRaisedCb = document.getElementById('bin-tier-raised');
    const boxStepWrap = document.getElementById('box-step-wrap');
    const boxStepOpts = document.getElementById('box-step-opts');
    const binBoxStepHInput = document.getElementById('bin-box-step-h');
    const binBoxStepRowsInput = document.getElementById('bin-box-step-rows');
    const boxStepHeightsBox = document.getElementById('box-step-heights');
    const wrapBoxStepH = document.getElementById('wrap-box-step-h');
    const btnBinPanMode = document.getElementById('btn-bin-pan-mode');

    const divGuardNote = document.getElementById('div-guard-note');
    const patternHeightNote = document.getElementById('pattern-height-note');
    const patternHeightNoteText = document.getElementById('pattern-height-note-text');
    const btnPatAutoH = document.getElementById('btn-pat-auto-h');
    const accSumShape = document.getElementById('acc-sum-shape');
    const accSumDims = document.getElementById('acc-sum-dims');
    const accSumLid = document.getElementById('acc-sum-lid');
    const accSumDivs = document.getElementById('acc-sum-divs');
    const accSumPat = document.getElementById('acc-sum-pat');
    const binFitInfo = document.getElementById('bin-fit-info');
    const binHudShape = document.getElementById('bin-hud-shape');

    btnPatAutoH.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const hEl = document.getElementById('bin-h');
      const p = getBinParams();
      const needH = Math.max(60, Math.ceil((p.scoop > 0 ? p.floor + p.scoop + 28 : 60)));
      hEl.value = String(Math.min(CONFIG.bed[2], needH));
      updateBinUI(false);
    });

    // Floating 3D-object click color popover
    const binPopEl = document.getElementById('bin-color-popover');
    const binPopTitle = document.getElementById('bin-pop-title');
    const binPopSwatches = document.getElementById('bin-pop-swatches');
    const binPopUnify = document.getElementById('bin-pop-unify');
    const PART_LABELS = { box: 'Pudełko', lid: 'Przykrywka', knob: 'Uchwyt (gałka)' };

    function closeBinColorPopover() {
      binPopEl.classList.add('hidden');
    }

    function applyLiveColors() {
      ['box', 'lid', 'knob'].forEach(pt => {
        const grp = pt === 'box' ? binBoxGroup : (pt === 'lid' ? binLidGroup : binKnobGroup);
        if (!grp) return;
        const c = getBinColor(binColors[pt]);
        grp.traverse(o => {
          if (o.isMesh && o.userData.partType === pt && o.material) {
            o.material.color.setHex(c.hex);
            o.material.roughness = c.roughness;
            o.material.metalness = c.metalness;
          }
        });
      });
    }

    function openBinColorPopover(part, xPx, yPx) {
      popoverPart = part;
      const stageEl = document.getElementById('bin-stage');
      const curColorId = binColors[part] || 'black';
      binPopTitle.textContent = `Kolor: ${PART_LABELS[part] || part}`;
      binPopUnify.classList.toggle('hidden', binLidType === 'none');

      binPopSwatches.innerHTML = BIN_COLORS.map(c =>
        `<button type="button" class="swatch-card ${c.id === curColorId ? 'active' : ''}" data-pc="${c.id}" title="${esc(c.name)}">
          <span class="swatch-dot" style="background:${c.swatch};"></span>
          <span>${esc(c.name)}</span>
        </button>`
      ).join('');

      binPopSwatches.querySelectorAll('[data-pc]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const cid = btn.dataset.pc;
          binColors[popoverPart] = cid;
          applyLiveColors();
          binPopSwatches.querySelectorAll('[data-pc]').forEach(b => b.classList.toggle('active', b.dataset.pc === cid));
        });
      });

      binPopEl.classList.remove('hidden');
      const left = Math.max(10, Math.min(Math.max(10, (stageEl.clientWidth || 400) - 274), xPx - 132));
      const top = (yPx - 135 > 50)
        ? yPx - 135
        : Math.max(52, Math.min(Math.max(52, (stageEl.clientHeight || 400) - 145), yPx + 14));
      binPopEl.style.left = `${left}px`;
      binPopEl.style.top = `${top}px`;
    }

    document.getElementById('bin-pop-close').addEventListener('click', closeBinColorPopover);
    binPopUnify.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const cid = binColors[popoverPart];
      binColors.box = cid; binColors.lid = cid; binColors.knob = cid;
      applyLiveColors();
    });

    function shiftCameraTargetTo(newTarget) {
      if (!binControls || !binCamera) return;
      const delta = new THREE.Vector3().subVectors(newTarget, binControls.target);
      binControls.target.copy(newTarget);
      binCamera.position.add(delta);
      binControls.update();
    }

    document.getElementById('bin-pop-center').addEventListener('click', (ev) => {
      ev.stopPropagation();
      const grp = popoverPart === 'lid' ? binLidGroup : (popoverPart === 'knob' ? binKnobGroup : binBoxGroup);
      if (grp && grp.visible) {
        const box = new THREE.Box3().setFromObject(grp);
        const ctr = new THREE.Vector3();
        box.getCenter(ctr);
        shiftCameraTargetTo(ctr);
      }
      closeBinColorPopover();
    });

    // --- 2D Geometry helpers: exact constant-thickness offsets & smooth arc-length heart ---
    function polySignedArea(pts) {
      let a = 0;
      for (let i = 0, n = pts.length; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return 0.5 * a;
    }

    function ensureCCW(pts) {
      return polySignedArea(pts) >= 0 ? pts.slice() : pts.slice().reverse();
    }

    function polyBounds(pts) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y] of pts) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      return { x0, x1, y0, y1 };
    }

    function centerPoly(pts) {
      const b = polyBounds(pts);
      const cx = 0.5 * (b.x0 + b.x1), cy = 0.5 * (b.y0 + b.y1);
      return pts.map(([x, y]) => [x - cx, y - cy]);
    }

    function pointInPoly(pt, poly) {
      const [x, y] = pt;
      let inside = false;
      for (let i = 0, n = poly.length; i < n; i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
        if (((y1 > y) !== (y2 > y)) && (x < (x2 - x1) * (y - y1) / ((y2 - y1) || 1e-18) + x1)) {
          inside = !inside;
        }
      }
      return inside;
    }

    function pointToPolyEdgeDist(pt, poly) {
      const [px, py] = pt;
      let best = Infinity;
      for (let i = 0, n = poly.length; i < n; i++) {
        const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n];
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        let d;
        if (l2 < 1e-12) d = Math.hypot(px - ax, py - ay);
        else {
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
          d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
        }
        if (d < best) best = d;
      }
      return best;
    }

    function segIntersectProper(a, b, c, d) {
      const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-12) return null;
      const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
      const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) {
        return [a[0] + t * rx, a[1] + t * ry];
      }
      return null;
    }

    function uncrossPolyLargestLoop(pts) {
      let curr = pts.slice();
      for (let iter = 0; iter < 60; iter++) {
        const n = curr.length;
        let found = null;
        for (let i = 0; i < n && !found; i++) {
          const a = curr[i], b = curr[(i + 1) % n];
          for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue;
            const hit = segIntersectProper(a, b, curr[j], curr[(j + 1) % n]);
            if (hit) { found = { i, j, hit }; break; }
          }
        }
        if (!found) break;
        const { i, j, hit } = found;
        const l1 = [hit, ...curr.slice(i + 1, j + 1)];
        const l2 = [hit, ...curr.slice(j + 1), ...curr.slice(0, i + 1)];
        curr = Math.abs(polySignedArea(l1)) >= Math.abs(polySignedArea(l2)) ? l1 : l2;
      }
      return ensureCCW(curr);
    }

    // Uniform arc-length resampled smooth heart curve
    function getHeartPoly(w, segs = 96) {
      const denseN = Math.max(240, segs * 3);
      const raw = [];
      for (let i = 0; i < denseN; i++) {
        const t = (2 * Math.PI * i) / denseN;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        raw.push([x, y]);
      }
      const b = polyBounds(raw);
      const scale = w / Math.max(b.x1 - b.x0, b.y1 - b.y0);
      const pts = centerPoly(raw.map(([x, y]) => [x * scale, y * scale]));
      const cum = [0];
      for (let i = 0; i < denseN; i++) {
        const a = pts[i], c = pts[(i + 1) % denseN];
        cum.push(cum[cum.length - 1] + Math.hypot(c[0] - a[0], c[1] - a[1]));
      }
      const total = cum[denseN];
      const out = [];
      let j = 0;
      for (let k = 0; k < segs; k++) {
        const target = (total * k) / segs;
        while (j < denseN - 1 && cum[j + 1] < target) j++;
        const len = cum[j + 1] - cum[j];
        const u = len > 1e-12 ? (target - cum[j]) / len : 0;
        const a = pts[j], c = pts[(j + 1) % denseN];
        out.push([a[0] + u * (c[0] - a[0]), a[1] + u * (c[1] - a[1])]);
      }
      return ensureCCW(out);
    }

    function offsetPolySafe(poly, inset) {
      poly = ensureCCW(poly);
      if (Math.abs(inset) < 1e-6) return poly;
      const n = poly.length;
      const shifted = [];
      for (let i = 0; i < n; i++) {
        const p0 = poly[(i - 1 + n) % n], p1 = poly[i], p2 = poly[(i + 1) % n];
        const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], l1 = Math.hypot(e1x, e1y) || 1;
        const n1x = -e1y / l1, n1y = e1x / l1;
        const e2x = p2[0] - p1[0], e2y = p2[1] - p1[1], l2 = Math.hypot(e2x, e2y) || 1;
        const n2x = -e2y / l2, n2y = e2x / l2;
        const bx = n1x + n2x, by = n1y + n2y, bl = Math.hypot(bx, by);
        let nx, ny, sc;
        if (bl < 1e-5) { nx = n2x; ny = n2y; sc = 1; }
        else {
          nx = bx / bl; ny = by / bl;
          const dot = Math.max(0.45, nx * n2x + ny * n2y);
          sc = 1 / dot;
        }
        shifted.push([p1[0] + nx * inset * sc, p1[1] + ny * inset * sc]);
      }
      const valid = shifted.filter(p => pointInPoly(p, poly) && pointToPolyEdgeDist(p, poly) >= inset * 0.91);
      if (valid.length < 3) return poly.map(([x, y]) => [x * 0.5, y * 0.5]);
      const loop = uncrossPolyLargestLoop(valid);
      const clean = [];
      for (const p of loop) {
        if (!clean.length || Math.hypot(p[0] - clean[clean.length - 1][0], p[1] - clean[clean.length - 1][1]) > 0.25) clean.push(p);
      }
      if (clean.length > 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) < 0.25) clean.pop();
      return ensureCCW(clean);
    }

    // Circular tangent fillets, limited locally to avoid overlapping adjacent arcs.
    function roundContourCorners(poly, radius, inset=0, heart=false) {
      if(radius<=0) return poly;
      const out=[], n=poly.length;
      for(let k=0;k<n;k++){
        const a=poly[(k+n-1)%n], b=poly[k], c=poly[(k+1)%n];
        const l=Math.hypot(a[0]-b[0],a[1]-b[1]), m=Math.hypot(c[0]-b[0],c[1]-b[1]);
        if(Math.min(l,m)<1e-8){out.push(b);continue;}
        const u=a.map((x,j)=>(x-b[j])/l), v=c.map((x,j)=>(x-b[j])/m);
        const angle=Math.acos(Math.max(-1,Math.min(1,u[0]*v[0]+u[1]*v[1]))), turn=u[0]*v[1]-u[1]*v[0];
        if(angle<1e-5 || Math.PI-angle<(heart?.35:1e-5)){out.push(b);continue;}
        const r=Math.max(0,radius+(turn>0?inset:-inset));
        const t=Math.min(r/Math.tan(angle/2),.42*Math.min(l,m));
        if(t<1e-5){out.push(b);continue;}
        const rr=t*Math.tan(angle/2), q=u.map((x,j)=>x+v[j]), ql=Math.hypot(...q);
        const center=b.map((x,j)=>x+q[j]/ql*rr/Math.sin(angle/2));
        const start=b.map((x,j)=>x+u[j]*t), end=b.map((x,j)=>x+v[j]*t);
        const a0=Math.atan2(start[1]-center[1],start[0]-center[0]);
        let delta=Math.atan2(end[1]-center[1],end[0]-center[0])-a0;
        while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
        const steps=Math.max(2,Math.ceil(Math.abs(delta)/(Math.PI/16)));
        for(let j=0;j<=steps;j++){const z=a0+delta*j/steps;out.push([center[0]+rr*Math.cos(z),center[1]+rr*Math.sin(z)]);}
      }
      return ensureCCW(out);
    }

    function getExactShapeLayers(shape, w, d, rad, wall, clearance, collarWall, segs = 64) {
      if (shape === 'box') {
        const rr = (nw, nd, nr) => {
          nw = Math.max(2, nw); nd = Math.max(2, nd);
          nr = Math.max(0, Math.min(nr, nw / 2 - 0.1, nd / 2 - 0.1));
          const hw = nw / 2, hd = nd / 2;
          if (nr < 0.1) return ensureCCW([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]);
          const pts = [], cs = 16; // = 2 × curveSegments(8) rogu w createCornerPillarGeo → identyczna dokładność łuków
          [
            [hw - nr, -hd + nr, -Math.PI / 2, 0],
            [hw - nr,  hd - nr,  0, Math.PI / 2],
            [-hw + nr, hd - nr,  Math.PI / 2, Math.PI],
            [-hw + nr, -hd + nr, Math.PI, Math.PI * 1.5]
          ].forEach(([cx, cy, a0, a1]) => {
            for (let k = 0; k <= cs; k++) {
              const a = a0 + ((a1 - a0) * k) / cs;
              pts.push([cx + nr * Math.cos(a), cy + nr * Math.sin(a)]);
            }
          });
          return ensureCCW(pts);
        };
        return {
          outer: rr(w, d, rad),
          inner: rr(w - 2 * wall, d - 2 * wall, Math.max(0, rad - wall)),
          colOut: rr(w - 2 * (wall + clearance), d - 2 * (wall + clearance), Math.max(0, rad - wall - clearance)),
          colIn: rr(w - 2 * (wall + clearance + collarWall), d - 2 * (wall + clearance + collarWall), Math.max(0, rad - wall - clearance - collarWall))
        };
      }
      if (shape === 'circle') {
        const circ = (r) => {
          r = Math.max(1, r);
          const pts = [];
          for (let k = 0; k < segs; k++) pts.push([r * Math.cos((2 * Math.PI * k) / segs), r * Math.sin((2 * Math.PI * k) / segs)]);
          return ensureCCW(pts);
        };
        return {
          outer: circ(w / 2),
          inner: circ(w / 2 - wall),
          colOut: circ(w / 2 - wall - clearance),
          colIn: circ(w / 2 - wall - clearance - collarWall)
        };
      }
      if (shape === 'hex') {
        const cf = Math.sqrt(3) / 2;
        const hx = (r) => {
          r = Math.max(1, r);
          const pts = [];
          for (let k = 0; k < 6; k++) {
            const a = Math.PI / 2 + (2 * Math.PI * k) / 6;
            pts.push([r * Math.cos(a), r * Math.sin(a)]);
          }
          return ensureCCW(pts);
        };
        return {
          outer: roundContourCorners(hx(w / 2),rad),
          inner: roundContourCorners(hx(w / 2 - wall / cf),rad,wall),
          colOut: roundContourCorners(hx(w / 2 - (wall + clearance) / cf),rad,wall+clearance),
          colIn: roundContourCorners(hx(w / 2 - (wall + clearance + collarWall) / cf),rad,wall+clearance+collarWall)
        };
      }
      if (shape === 'star') {
        const rOut = w / 2, rIn = rOut * 0.52;
        const outer = [];
        for (let k = 0; k < 10; k++) {
          const a = Math.PI / 2 + (k * Math.PI) / 5;
          const r = k % 2 === 0 ? rOut : rIn;
          outer.push([r * Math.cos(a), r * Math.sin(a)]);
        }
        const ccwOuter = ensureCCW(outer);
        const miter = (inset) => {
          const n = ccwOuter.length, edges = [];
          for (let k = 0; k < n; k++) {
            const p0 = ccwOuter[k], p1 = ccwOuter[(k + 1) % n];
            const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1;
            const tx = dx / L, ty = dy / L, nx = -ty, ny = tx;
            edges.push([[p0[0] + nx * inset, p0[1] + ny * inset], [tx, ty]]);
          }
          const res = [];
          for (let k = 0; k < n; k++) {
            const [pA, dA] = edges[(k - 1 + n) % n], [pB, dB] = edges[k];
            const det = dA[0] * dB[1] - dA[1] * dB[0];
            if (Math.abs(det) < 1e-8) res.push(pB);
            else {
              const t = ((pB[0] - pA[0]) * dB[1] - (pB[1] - pA[1]) * dB[0]) / det;
              res.push([pA[0] + t * dA[0], pA[1] + t * dA[1]]);
            }
          }
          return ensureCCW(res);
        };
        return {
          outer: roundContourCorners(ccwOuter,rad),
          inner: roundContourCorners(miter(wall),rad,wall),
          colOut: roundContourCorners(miter(wall + clearance),rad,wall+clearance),
          colIn: roundContourCorners(miter(wall + clearance + collarWall),rad,wall+clearance+collarWall)
        };
      }
      const hSegs = Math.max(64, segs);
      const outer = roundContourCorners(getHeartPoly(w, hSegs),rad,0,true);
      const inner = offsetPolySafe(outer, wall);
      const colOut = offsetPolySafe(inner, clearance);
      const colIn = offsetPolySafe(colOut, collarWall);
      return { outer, inner, colOut, colIn };
    }

    // Explicit CCW outer / CW hole winding for rock-solid Three.js triangulation
    function polyToShape(pts, isHole = false) {
      const ccw = ensureCCW(pts);
      const ordered = isHole ? ccw.slice().reverse() : ccw;
      const s = isHole ? new THREE.Path() : new THREE.Shape();
      ordered.forEach(([x, y], i) => { if (i === 0) s.moveTo(x, y); else s.lineTo(x, y); });
      s.closePath();
      return s;
    }

    function clipLineToPoly(poly, isVert, coord) {
      const hits = [];
      for (let i = 0, n = poly.length; i < n; i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
        const c1 = isVert ? x1 : y1, v1 = isVert ? y1 : x1;
        const c2 = isVert ? x2 : y2, v2 = isVert ? y2 : x2;
        if ((c1 <= coord && coord < c2) || (c2 <= coord && coord < c1)) {
          const t = (coord - c1) / (c2 - c1);
          hits.push(v1 + t * (v2 - v1));
        }
      }
      hits.sort((a, b) => a - b);
      const segs = [];
      for (let k = 0; k < hits.length - 1; k += 2) {
        if (hits[k + 1] - hits[k] > 0.6) segs.push([hits[k], hits[k + 1]]);
      }
      return segs;
    }

    function clipRayToPoly(poly, angle) {
      const dx = Math.cos(angle), dy = Math.sin(angle);
      let best = Infinity;
      for (let i = 0, n = poly.length; i < n; i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
        const sx = x2 - x1, sy = y2 - y1;
        const den = dx * sy - dy * sx;
        if (Math.abs(den) < 1e-12) continue;
        const t = (x1 * sy - y1 * sx) / den;
        const u = (x1 * dy - y1 * dx) / den;
        if (t > 1e-4 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
      }
      return best < 1e8 ? best : 0;
    }

    function autoStepHeights(R, totalH, floor, dropPct) {
      const count = Math.max(2, Math.min(4, R));
      const drop = Math.max(10, Math.min(80, Number(dropPct) || 35));
      return Array.from({ length: count }, (_, r) => {
        const t = r / Math.max(1, count - 1);
        return Math.round(100 - drop * (1 - t));
      });
    }

    function resampleProfileRatios(values, count, fallbackValues) {
      const source = Array.isArray(values) && values.length >= 2 ? values : fallbackValues;
      if (!Array.isArray(source) || source.length < 2) return autoStepHeights(count, 0, 0, 35);
      if (source.length === count) return source.map(v => Math.max(15, Math.min(100, Number(v) || 100)));
      return Array.from({ length: count }, (_, i) => {
        const t = (i / Math.max(1, count - 1)) * (source.length - 1);
        const lo = Math.floor(t), hi = Math.min(source.length - 1, lo + 1), f = t - lo;
        const a = Number(source[lo]), b = Number(source[hi]);
        const v = (Number.isFinite(a) ? a : 100) * (1 - f) + (Number.isFinite(b) ? b : 100) * f;
        return Math.max(15, Math.min(100, v));
      });
    }

    // Ręczne wartości są procentami wysokości użytkowej, a nie mm.
    // Dzięki temu zmiana wysokości całkowitej zawsze skaluje cały profil.
    function renderStepHeightsUI() {
      const R = binBoxStepRows;
      if (R <= 1) { boxStepHeightsBox.innerHTML = ''; return; }
      if (binBoxStepHeights.length !== R) {
        binBoxStepHeights = resampleProfileRatios(binBoxStepHeights, R, autoStepHeights(R, 0, 0, parseFloat(binBoxStepHInput.value)));
      }
      binBoxStepHeights = binBoxStepHeights.map(v => Math.max(15, Math.min(100, Number.isFinite(v) ? v : 100)));
      if (boxStepHeightsBox.children.length !== R) {
        boxStepHeightsBox.innerHTML = '';
        for (let r = 0; r < R; r++) {
          const row = document.createElement('div');
          row.className = 'slider-row';
          const tag = binBoxStepAxis === 'width'
            ? (r === 0 ? ' (lewa strona)' : (r === R - 1 ? ' (prawa strona)' : ''))
            : (r === 0 ? ' (przód)' : (r === R - 1 ? ' (tył)' : ''));
          row.innerHTML = `<label><span>Strefa ${r + 1}${tag}</span><strong></strong></label><input type="range" min="15" max="100" step="1" />`;
          const inp = row.querySelector('input');
          inp.addEventListener('input', () => {
            binBoxStepHeights[r] = Math.max(15, Math.min(100, parseFloat(inp.value) || 15));
            syncProfilePresetSelection();
            row.querySelector('strong').textContent = `${Math.round(binBoxStepHeights[r])}%`;
            scheduleBinUpdate();
          });
          inp.addEventListener('change', () => { clearTimeout(binFinalTimer); updateBinUI(false); });
          boxStepHeightsBox.appendChild(row);
        }
      }
      Array.from(boxStepHeightsBox.children).forEach((row, r) => {
        const inp = row.querySelector('input');
        inp.min = '15'; inp.max = '100';
        if (parseFloat(inp.value) !== binBoxStepHeights[r]) inp.value = String(binBoxStepHeights[r]);
        row.querySelector('strong').textContent = `${Math.round(binBoxStepHeights[r])}%`;
      });
    }

    const cutEl=id=>document.getElementById(id);
    document.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{
      cutEl('bin-settings').classList.toggle('advanced',b.dataset.level==='advanced');
      document.querySelectorAll('[data-level]').forEach(el=>{el.classList.toggle('active',b===el);el.setAttribute('aria-pressed',String(b===el));});
      updateBinUI(false);
    });
    const variants=[
    [[100,100,100,100],[50,100,100,50]],[[100,100,100,100],[35,55,80,100]],[[100,100,100,100],[35,35,95,100]],
    [[100,100,100,100],[35,80,85,100]],[[100,55,55,100],[55,65,85,100]],[[55,100,100,55],[55,65,85,100]],
    [[100,75,75,100],[55,35,75,100]],[[60,90,100,45],[100,100,100,100]],[[100,40,70,95],[80,100,90,70]],
    [[65,100,55,90],[80,95,100,75]],[[100,60,90,50],[100,80,55,70]],[[50,65,85,100],[45,65,85,100]],
    [[100,85,65,50],[45,65,85,100]],[[100,70,70,100],[100,70,70,100]],[[100,100,100,100],[100,45,45,100]],
    [[50,90,90,50],[100,70,50,100]],[[35,100,100,35],[100,100,100,100]],[[90,60,100,70],[45,75,95,100]],
    [[100,80,60,100],[65,100,60,90]],[[65,90,100,85],[100,55,100,55]]];
    let manualOpen=false,variant=0;
    function syncCutDepth(shape,w,d,h,rad,wall,floor){
      if(!binProfileAngle)return 0;
      const bb=polyBounds(getExactShapeLayers(shape,w,d,rad,wall,LID_CLEARANCE_MM,LID_COLLAR_WALL_MM,96).outer);
      const el=cutEl('cutDrop');
      el.max=Math.max(1,Math.floor(Math.min(h-floor-Math.max(2,(h-floor)*.05),(bb.y1-bb.y0)*Math.tan(binProfileAngle*Math.PI/180)/(binDoubleCut?2:1))+1e-8));
      el.closest('.slider-row').querySelector('label span').textContent=binDoubleCut?'Wysokość ścięcia (od góry)':'Wysokość ścięcia';
      cutEl('cutHint').hidden=true;
      return Number(el.value);
    }
    function syncProfilePresetSelection(){
      const straight=!!binProfileAngle;
      cutEl('cutOptions').classList.toggle('hidden',binBoxStepRows<=1);
      cutEl('cutSimple').classList.toggle('hidden',!straight);
      cutEl('cutRandom').classList.toggle('hidden',straight);
      cutEl('straightCut').classList.toggle('active',straight);
      cutEl('randomCut').classList.toggle('active',!straight);
      boxStepOpts.classList.toggle('hidden',!manualOpen||straight||binBoxStepRows<=1);
      cutEl('manualCut').setAttribute('aria-expanded',String(manualOpen));
      cutEl('manualCut').textContent=manualOpen?'Zwiń ustawienia':'Dostosuj ręcznie';
      const idx=variants.findIndex(([x,y])=>x.every((v,i)=>v===+cutEl('profile-x-'+i).value&&y[i]===binBoxStepHeights[i]));
      if(idx>=0)variant=idx;
      cutEl('rollCut').textContent=idx<0?'Losuj wariant':'Losuj · '+(idx+1)+' / 20';
    }
    function startCut(simple,n=variant){
      manualOpen=!simple;binProfileAngle=simple?+cutEl('cutAngle').value:0;binBoxStepMode='manual';
      const [x,y]=n===-1?[[100,100,100,100],[100,100,100,100]]:variants[n];binBoxStepHeights=y.slice();
      x.forEach((v,i)=>{cutEl('profile-x-'+i).value=v;cutEl('profile-x-val-'+i).textContent=v+'%';});
      binBoxStepRowsInput.value=4;binBoxStepRowsInput.dispatchEvent(new Event('input'));
    }
    cutEl('straightCut').onclick=()=>{if(!binProfileAngle)startCut(true)};
    cutEl('randomCut').onclick=()=>{if(binProfileAngle)startCut(false)};
    cutEl('nextCut').onclick=()=>startCut(false,(variant+1)%20);
    cutEl('prevCut').onclick=()=>startCut(false,(variant+19)%20);
    cutEl('rollCut').onclick=()=>startCut(false,(variant+1+Math.floor(Math.random()*19))%20);
    cutEl('manualCut').onclick=()=>{manualOpen=!manualOpen;syncBoxStepUI();syncGeneratorNumberFields()};
    for(const id of ['cutAngle','cutDrop']){
      cutEl(id).oninput=()=>{binProfileAngle=+cutEl('cutAngle').value;scheduleBinUpdate()};
      cutEl(id).onchange=()=>{binProfileAngle=+cutEl('cutAngle').value;updateBinUI(false)};
    }
    function syncBoxStepUI() {
      syncStepModeRestrictions();
      const on = binBoxStepRows > 1;
      document.querySelectorAll('[data-profile]').forEach(b=>b.classList.toggle('active', b.dataset.profile === (on?(binProfileAngle?(binDoubleCut?'double':'cut'):'irregular'):'flat')));
      syncProfilePresetSelection();
      document.getElementById('val-bin-box-step-rows').textContent = on ? String(binBoxStepRows) : 'brak';
      wrapBoxStepH.classList.toggle('hidden', binBoxStepMode !== 'auto');
      boxStepHeightsBox.classList.toggle('hidden', binBoxStepMode !== 'manual');
      const rowsRow = document.getElementById('bin-rows').closest('.slider-row');
      if (rowsRow) rowsRow.classList.remove('hidden');
      if (on && binBoxStepMode === 'manual') renderStepHeightsUI();
      document.querySelectorAll('#box-step-axis-row [data-box-step-axis]').forEach(b => b.classList.toggle('active', b.dataset.boxStepAxis === binBoxStepAxis));
    }

        // --- Assembly layout & camera framing (keeps box + lid + knob 100% centered & visible!) ---
    function computeBinLayout(p) {
      const gap = 16;
      if (!p.hasLid) {
        return { boxX: 0, lidX: 0, knobX: 0, totalW: p.w };
      }
      const knobDiam = Math.max(12, Math.min(40, p.lidSize));
      // Symmetric layout: BOX (left) — KNOB (exact center x=0) — LID (right)
      const totalW = p.w + gap + knobDiam + gap + p.w;
      const knobX = 0;
      const boxX = -(knobDiam / 2 + gap + p.w / 2);
      const lidX =  (knobDiam / 2 + gap + p.w / 2);
      return { boxX, lidX, knobX, totalW };
    }

    function getLidKnobOffsetZ(p) {
      if (p.shape !== 'heart') return 0;
      const knobBaseRad = (Math.max(12, Math.min(40, p.lidSize)) / 2) * 0.56;
      const idealShift = 0.105 * p.w; // heart area centroid toward lobes (+Y shape = -Z world)
      const cleftSafeMax = Math.max(0, 0.23 * p.w - knobBaseRad - 2.0);
      return -Math.min(idealShift, cleftSafeMax);
    }

    function frameBinCamera(p) {
      if (!binControls || !binCamera) return;
      if(editingWalls)return;
      const bStage = document.getElementById('bin-stage');
      const aspect = (bStage && bStage.clientWidth && bStage.clientHeight) ? (bStage.clientWidth / bStage.clientHeight) : 1.35;
      const fovRad = THREE.MathUtils.degToRad(binCamera.fov || 45);
      const hFovRad = 2 * Math.atan(Math.tan(fovRad / 2) * aspect);

      const layout = computeBinLayout(p);
      const totalW = (p.hasLid && binViewMode === 'side') ? layout.totalW : p.w;
      const totalH = Math.max(p.h,p.divMode!=='none'?p.effDivH||0:0) + (p.hasLid && binViewMode === 'fitted' ? (p.lidThick + (p.lidType === 'knob' ? 24 : 4)) : 0);

      const distW = (totalW / 2) / Math.tan(hFovRad / 2) * 1.24;
      const distD = (Math.hypot(p.d, totalH) / 2) / Math.tan(fovRad / 2) * 1.65;
      const dist = Math.max(distW, distD, 130);

      binControls.target.set(0, Math.max(10, totalH * 0.36), 0);
      const elev = (p.hasLid && binViewMode === 'side') ? 0.62 : 0.66;
      const azim = (p.hasLid && binViewMode === 'side') ? 0.36 : 0.72;
      binCamera.position.set(
        dist * Math.sin(azim) * Math.cos(elev),
        dist * Math.sin(elev) + totalH * 0.25,
        dist * Math.cos(azim) * Math.cos(elev)
      );
      binControls.maxDistance = Math.max(2400, dist * 3.5);
      binControls.update();
    }

    // --- Custom irregular divider sliders ---
    function syncCustomSplitsArrays(cols, rows) {
      const nx = Math.max(0, cols - 1);
      if (customSplitsX.length !== nx) {
        customSplitsX = [];
        for (let i = 1; i <= nx; i++) customSplitsX.push(Math.round((100 * i) / cols));
      }
      const ny = Math.max(0, rows - 1);
      if (customSplitsY.length !== ny) {
        customSplitsY = [];
        for (let j = 1; j <= ny; j++) customSplitsY.push(Math.round((100 * j) / rows));
      }
    }

    function clampCustomSplitsForSpan(arr, innerSpanMm, thickness=0) {
      if (!arr.length || innerSpanMm <= 0) return arr;
      const minPct = Math.min(100 / (arr.length + 1), Math.max(1, Math.ceil((4+thickness) / innerSpanMm * 100)));
      for (let i = 0; i < arr.length; i++) {
        const lo = i === 0 ? minPct : arr[i - 1] + minPct;
        const hi = 100 - minPct * (arr.length - i);
        arr[i] = Math.round(Math.max(lo, Math.min(Math.max(lo, hi), arr[i])));
      }
      return arr;
    }

    let editingWalls=false, wallBounds=null, dragWall=null, wallInner=[];
    const marker=cutEl('wallMarker');
    function showWall(m,percent){
      const b=wallBounds,coord=(m.x?b.x0:b.y0)+percent*m.span/100;
      const project=t=>{
        const pt=new THREE.Vector3(binBoxGroup.position.x+(m.x?coord:t),m.h,m.x?-t:-coord).project(binCamera);
        return [(pt.x+1)*50,(1-pt.y)*50];
      };
      const a=project(m.x?b.y0:b.x0),c=project(m.x?b.y1:b.x1);
      Object.assign(marker.style,{display:'block',left:Math.min(a[0],c[0])+'%',top:Math.min(a[1],c[1])+'%',left:a[0]+'%',top:a[1]+'%',width:Math.hypot((c[0]-a[0])*cutEl('bin-canvas').clientWidth/100,(c[1]-a[1])*cutEl('bin-canvas').clientHeight/100)+'px',height:'4px',transformOrigin:'0 50%',transform:'rotate('+Math.atan2((c[1]-a[1])*cutEl('bin-canvas').clientHeight,(c[0]-a[0])*cutEl('bin-canvas').clientWidth)+'rad)'});
      cutEl('wallDone').textContent=(m.x?'X':'Y')+' · '+(percent*m.span/100).toFixed(1)+' mm';
    }
    function toggleWalls(on){
      if(!binRenderer){cutEl("wallTip").textContent="Przesuwanie przegród na modelu wymaga WebGL.";cutEl("wallTip").hidden=!on;return;}
      cutEl("wallTip").textContent="Chwyć przegrodę na modelu. Poza przegrodami kamera działa swobodnie.";
      if(editingWalls===on)return;
      editingWalls=on;dragWall=null;
      cutEl('wallTip').hidden=!on;
      if(binControls)binControls.enabled=true;
      marker.style.display='none';
      cutEl('wallDone').textContent='↔ Pociągnij ścianę, aby przesunąć';cutEl('wallDone').classList.toggle('hidden',!on);
    }
    function bindProfileHandles(canvas){
      const overlay=document.createElement('div');overlay.id='profileHandles';canvas.parentElement.appendChild(overlay);
      let drag=null,cachedP=null,cachedBounds=null,cachedContour=null;const buttons=[];
      for(const axis of ['X','Y'])for(let i=0;i<4;i++){
        const b=document.createElement('button');b.type='button';b.textContent=axis+(i+1);b.style.background=axis==='X'?'#107974':'#365ea6';overlay.appendChild(b);buttons.push({b,axis,i});
        b.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const p=getBinParams();const v=axis==='X'?+cutEl('profile-x-'+i).value:binBoxStepHeights[i];drag={b,axis,i,v,y:e.clientY,id:e.pointerId,span:Math.max(1,p.h-p.floor)};binControls.enabled=false;b.setPointerCapture(e.pointerId);};
        b.onpointermove=e=>{if(!drag||drag.b!==b)return;const v=Math.max(axis==='X'?25:15,Math.min(100,Math.round(drag.v+(drag.y-e.clientY)*100/Math.max(40,canvas.clientHeight*.35))));if(axis==='X')cutEl('profile-x-'+i).value=v;else binBoxStepHeights[i]=v; b.textContent=axis+(i+1)+' '+v;lastFinalModelKey=null;};
        const end=()=>{if(!drag||drag.b!==b)return;drag=null;binControls.enabled=true;b.textContent=axis+(i+1);syncBoxStepUI();updateBinUI(false);};b.onpointerup=end;b.onpointercancel=end;b.onlostpointercapture=end;
      }
      window.spDrawProfileHandles=()=>{const p=window.spLastParams;const on=!!(p&&cutEl("bin-settings").classList.contains("advanced")&&binBoxStepRows>1&&!binProfileAngle&&manualOpen&&cutEl('acc-profile').open&&binBoxGroup);overlay.hidden=!on;if(!on)return;
        if(cachedP!==p){cachedP=p;cachedContour=getExactShapeLayers(p.shape,p.w,p.d,p.rad,p.wall,LID_CLEARANCE_MM,LID_COLLAR_WALL_MM,96).outer;cachedBounds=polyBounds(cachedContour);}const bounds=cachedBounds;
        const rect=canvas.getBoundingClientRect(),base=overlay.getBoundingClientRect();
        const dx=bounds.x1-bounds.x0,dy=bounds.y1-bounds.y0;
        const xs=Array.from({length:4},(_,i)=>+cutEl('profile-x-'+i).value),ys=binBoxStepHeights;
        const curve=smoothHeight;
        for(const {b,axis,i} of buttons){
          let x,y;
          if(axis==='X'){
            x=bounds.x0+dx*(.015+.97*i/3);
            const spans=clipLineToPoly(cachedContour,true,x);
            y=(spans.length?spans[0][0]:bounds.y0)-Math.max(3,dy*.045);
          }else{
            y=bounds.y0+dy*(.10+.80*i/3);
            const spans=clipLineToPoly(cachedContour,false,y);
            const best=spans.reduce((a,v)=>!a||v[1]-v[0]>a[1]-a[0]?v:a,null);
            x=best?(best[0]+best[1])/2:(bounds.x0+bounds.x1)/2;
          }
          const vx=curve(xs,(x-bounds.x0)/dx),vy=curve(ys,(y-bounds.y0)/dy);
          const h=p.floor+Math.max(Math.min(p.h-p.floor,8),(p.h-p.floor)*vx*vy/10000);
          const q=new THREE.Vector3(x,h,-y);binBoxGroup.localToWorld(q);q.project(binCamera);
          b.style.left=(rect.left-base.left+(q.x+1)*rect.width/2)+'px';b.style.top=(rect.top-base.top+(1-q.y)*rect.height/2)+'px';
        }
      };
    }
    function bindWalls(canvas){
      const ray=new THREE.Raycaster();
      function aim(e){
        const r=canvas.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),binCamera);
      }
      function coord(x,h){
        const hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-h),new THREE.Vector3());
        return hit?(x?hit.x-binBoxGroup.position.x:-hit.z):NaN;
      }
      canvas.addEventListener('pointerdown',e=>{
        if(!editingWalls||dragWall||!wallBounds||e.button!==0||!binBoxGroup)return;
        binCamera.updateMatrixWorld();binBoxGroup.updateMatrixWorld();aim(e);
        const p=window.spLastParams,b=wallBounds;
        const hit=ray.intersectObject(binBoxGroup,true)[0];
        if(!hit||!p||hit.point.y<=p.floor+0.05||(p.hasLid&&binViewMode==='fitted'))return;
        if(!pointInPoly([hit.point.x-binBoxGroup.position.x,-hit.point.z],wallInner))return;
        let best=Infinity;
        for(const x of [true,false]){
          const arr=x?customSplitsX:customSplitsY,lo=x?b.x0:b.y0,span=(x?b.x1:b.y1)-lo;
          for(const h of [hit.point.y]){
            const start=coord(x,h);
            arr.forEach((v,i)=>{
              const dist=Math.abs(start-lo-v*span/100);
              if(dist<best&&dist<Math.max(0.8,p.divt/2+0.6)){
                best=dist;dragWall={x,h,i,start,span,v,id:e.pointerId};
              }
            });
          }
        }
        if(dragWall){binControls.enabled=false;showWall(dragWall,dragWall.v);canvas.setPointerCapture(e.pointerId);e.preventDefault();e.stopImmediatePropagation()}
      },true);
      canvas.addEventListener('pointermove',e=>{
        const m=dragWall;if(!m||m.id!==e.pointerId)return;
        aim(e);
        const arr=m.x?customSplitsX:customSplitsY;
        const gap=Math.min(Math.floor(100/(arr.length+1)),Math.ceil((4+window.spLastParams.divt)*100/m.span));
        const position=coord(m.x,m.h);if(!Number.isFinite(position))return;
        const v=Math.round(m.v+100*(position-m.start)/m.span);
        const next=Math.max((arr[m.i-1]??0)+gap,Math.min((arr[m.i+1]??100)-gap,v));
        if(next!==arr[m.i]){arr[m.i]=next;showWall(m,next);lastFinalModelKey=null}
      });
      for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
        if(!dragWall||dragWall.id!==e.pointerId)return;
        e.stopImmediatePropagation();dragWall=null;binControls.enabled=true;marker.style.display='none';cutEl('wallDone').textContent='↔ Pociągnij ścianę, aby przesunąć';updateBinUI(false);
      },true);
    }

    function renderCustomSplitsUI(innerW, innerD) {
      if (binDivMode !== 'custom') return;
      const cols = parseInt(document.getElementById('bin-cols').value, 10);
      const rows = parseInt(document.getElementById('bin-rows').value, 10);
      syncCustomSplitsArrays(cols, rows);
      clampCustomSplitsForSpan(customSplitsX, innerW);
      clampCustomSplitsForSpan(customSplitsY, innerD);
      toggleWalls(cols>1||rows>1);
    }
    // --- UI Mode sync helpers ---
    function syncShapeUI() {
      const isBox = binShape === 'box';
      wrapBinD.classList.toggle('hidden', !isBox);
      wrapBinRad.classList.toggle('hidden', binShape === 'circle');
      syncScoopLock();
      presetsWrap.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('hidden', !isBox));
      lblBinW.textContent = isBox ? 'Szerokość' : 'Średnica';
      // Dwa osobne wzory ścianek: zewnętrznych oraz przegród wewnętrznych.
      const steppedMode = binBoxStepRows > 1;
      patternSectionWrap.classList.remove('hidden');
      document.querySelectorAll('[data-pattern]').forEach(b => { b.disabled = false; b.title = '';  });
      wrapStarCenter.classList.toggle('hidden', binShape !== 'star' && binShape !== 'circle' && binShape !== 'hex');
      const isCircle = binShape === 'circle';
      circleTiersWrap.classList.add('hidden');
      circleTiersOpts.classList.add('hidden');
      binCircleTiers = 1;
      boxStepWrap.classList.toggle('hidden', false);
      syncBoxStepUI();
      binHudShape.textContent = SHAPE_LABELS[binShape] || 'Pudełko';
    }

    function syncLidModeUI() {
      const hasLid = binLidType !== 'none';
      // Strict single-model bed limit: 240×240×260 mm (side-by-side table set may exceed 240 mm)
      binWInput.max = String(CONFIG.bed[0]);
      binDInput.max = String(CONFIG.bed[1]);
      if (parseFloat(binWInput.value) > CONFIG.bed[0]) binWInput.value = String(CONFIG.bed[0]);
      if (parseFloat(binDInput.value) > CONFIG.bed[1]) binDInput.value = String(CONFIG.bed[1]);
      binDimsLabel.textContent = 'Wymiary elementu (maks. 240×240×260 mm)';

      lidSubbox.classList.toggle('hidden', !hasLid);
      knobShapeWrap.classList.toggle('hidden', !hasLid);
      lblBinLidSize.textContent = 'Wielkość gałki';
      btnLidSide.classList.toggle('hidden', !hasLid);

      if (!hasLid) {
        binViewMode = 'side';
        if (popoverPart === 'lid' || popoverPart === 'knob') closeBinColorPopover();
      }
      btnLidSide.textContent = binViewMode === 'side' ? 'Złóż' : 'Rozłóż';
      btnLidSide.title = binViewMode === 'side' ? 'Złóż pudełko z pokrywką i gałką' : 'Rozłóż elementy do druku';
    }

    function syncDivModeUI() {
      const plantBtn = document.getElementById('btn-planter');
      plantBtn.classList.toggle('active', binPlanter);
      plantBtn.setAttribute('aria-pressed', String(binPlanter));
      document.getElementById('planter-note').classList.toggle('hidden', !binPlanter);
      for (const id of ['acc-divs','acc-lid','acc-profile','pattern-section-wrap']) {
        const el=document.getElementById(id); el.classList.toggle('hidden',binPlanter);
      }
      syncScoopLock();

      for(const id of ['bin-divh','bin-divt','bin-blade-depth'])cutEl(id).closest('.slider-row').classList.toggle('hidden',binDivMode==='none');
      dividerPatternRow.parentElement.classList.toggle('hidden',binDivMode==='none');
      const standardGrid = binDivMode === 'grid' || binDivMode === 'custom';
      syncPatternOptionsUI();wrapDivGrid.classList.toggle('hidden', !standardGrid);
      wrapDivCustom.classList.toggle('hidden', binDivMode !== 'custom');
      toggleWalls(!binPlanter&&binDivMode==='custom'&&(Number(cutEl('bin-cols').value)>1||Number(cutEl('bin-rows').value)>1));
      wrapDivRadial.classList.toggle('hidden', binDivMode !== 'radial');
      wrapDivPattern.classList.toggle('hidden', binDivMode !== 'honeycomb' && binDivMode !== 'hearts');
    }

    function syncScoopLock() {
      const el=document.getElementById('bin-scoop');
      const blocked=binPlanter || binPattern !== 'solid' || binDivMode !== 'none';
      wrapBinScoop.classList.toggle('hidden',binPlanter || binDivMode !== 'none');
      el.disabled=blocked;
      if(blocked) el.value=0;
      el.title=blocked?'Niedostępne przy wzorach lub przegrodach':binPlanter?'Promień zewnętrznego zaokrąglenia podstawy':'Promień wewnętrznego zaokrąglenia dna';
      wrapBinScoop.querySelector('label span').textContent=binPlanter?'Zaokrąglenie podstawy (R)':'Zaokrąglenie dna (R)';
    }
    function syncPatternOptionsUI() {
      syncScoopLock();
      patternSizeOptions.classList.toggle('hidden',binPattern==='solid'&&(binDivMode==='none'||binDividerPattern==='solid'));
    }

    function syncStepModeRestrictions() {
      const steppedMode = binBoxStepRows > 1;
      const lidButton = document.querySelector('#lid-opt-row [data-lid-opt="knob"]');
      const radialButton = document.querySelector('#div-mode-row [data-div-mode="radial"]');
      const lidLockNote = document.getElementById('step-lid-lock-note');

      // Profil łukowy ma pierwszeństwo niezależnie od kształtu: bez przykrywki.
      const lidWasEnabled = steppedMode && binLidType !== 'none';
      if (lidWasEnabled) {
        binLidType = 'none';
        document.querySelectorAll('#lid-opt-row [data-lid-opt]').forEach(b => b.classList.toggle('active', b.dataset.lidOpt === 'none'));
      }

      if (lidButton) {
        lidButton.disabled = steppedMode;
        lidButton.setAttribute('aria-disabled', String(steppedMode));
        lidButton.title = steppedMode ? 'Wybierz proste ścianki, aby dodać przykrywkę.' : '';
      }
      if (radialButton) {
        radialButton.disabled = false;
        radialButton.setAttribute('aria-disabled', String(radialButton.disabled));
        radialButton.title = radialButton.disabled ? 'Układ promienisty nie jest obsługiwany przy ściętych ściankach.' : '';
      }

      patternSectionWrap.classList.remove('hidden');
      document.querySelectorAll('[data-pattern]').forEach(b => { b.disabled = false; b.title = '';  });
      syncPatternOptionsUI();
      if (lidLockNote) lidLockNote.classList.toggle('hidden', !steppedMode);
      if (lidWasEnabled) syncLidModeUI();
      syncDivModeUI();
    }

    // Reset only generator settings; preserve the chosen shape and other site modules.
    function resetBinSettings(shape = binShape, planter = false) {
      binPlanter = planter;
      clearTimeout(binFinalTimer);
      binFinalTimer = null;
      if (binRafId !== null) cancelAnimationFrame(binRafId);
      binRafId = null;
      closeBinColorPopover();
      binRowsBeforeStep = null;
      binDivModeBeforeStep = null;
      binBoxStepHeights = [];
      binDivPatternSize = 36;
      binViewMode = 'side';
      document.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('active'));
      applyBinParamsToUI({
        shape, planter, w: 120, d: 90, h: planter ? 100 : 35, wall: planter ? 2 : 1.6, floor: planter ? 3 : 1.6, rad: planter ? 10 : 5,
        cols: 4, rows: 3, radialCount: 5, centerPocket: false,
        divMode: 'none', divt: 1.6, divh: 85, divPatternSize: 36,
        customX: [33, 67], customY: [50], scoop: 0,
        pattern: 'solid', dividerPattern: 'solid', patSize: 5, patGap: 3.2,
        boxStepRows: 1, boxStepAxis: 'depth', boxStepH: 35, boxStepMode: 'auto',
        tierStep: 10, tierRaised: true, lidType: 'none', knobShape: 'sphere',
        lidSize: 20, lidThick: 1.6, lidLip: 6,
        colors: { boxId: 'black', lidId: 'black', knobId: 'red' }
      });
    }

    document.getElementById('btn-planter').addEventListener('click', () => resetBinSettings(binShape, !binPlanter));
    document.getElementById('btn-bin-reset').addEventListener('click', () => resetBinSettings());
    document.querySelectorAll('#shape-row [data-shape]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.shape === binShape) return;
        resetBinSettings(btn.dataset.shape, binPlanter);
      });
    });

    document.querySelectorAll('#pattern-row [data-pattern]').forEach(btn => {
      btn.addEventListener('click', () => {
        binPattern = btn.dataset.pattern;
        document.querySelectorAll('#pattern-row [data-pattern]').forEach(b => b.classList.toggle('active', b === btn));
        syncPatternOptionsUI();
        updateBinUI(false);
      });
    });
    document.querySelectorAll('#divider-pattern-row [data-divider-pattern]').forEach(btn => {
      btn.addEventListener('click', () => {
        binDividerPattern = btn.dataset.dividerPattern;
        document.querySelectorAll('#divider-pattern-row [data-divider-pattern]').forEach(b => b.classList.toggle('active', b === btn));
        syncPatternOptionsUI();
        updateBinUI(false);
      });
    });

    document.querySelectorAll('#lid-opt-row [data-lid-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        // Dodatkowa ochrona poza atrybutem disabled (np. przy syntetycznym kliknięciu).
        if (btn.dataset.lidOpt !== 'none' && binBoxStepRows > 1) return;
        binLidType = btn.dataset.lidOpt;
        document.querySelectorAll('#lid-opt-row [data-lid-opt]').forEach(b => b.classList.toggle('active', b === btn));
        if (binLidType !== 'none') binViewMode = 'side';
        syncBoxStepUI();
        syncLidModeUI();
        updateBinUI(false);
        frameBinCamera(getBinParams());
      });
    });

    document.querySelectorAll('#knob-shape-row [data-knob-shape]').forEach(btn => {
      btn.addEventListener('click', () => {
        binKnobShape = btn.dataset.knobShape;
        document.querySelectorAll('#knob-shape-row [data-knob-shape]').forEach(b => b.classList.toggle('active', b === btn));
        updateBinUI(false);
      });
    });

    document.querySelectorAll('#div-mode-row [data-div-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.divMode === 'radial' && btn.disabled) return;
        if (binBoxStepRows > 1) binDivModeBeforeStep = null;
        binDivMode = btn.dataset.divMode;
        document.querySelectorAll('#div-mode-row [data-div-mode]').forEach(b => b.classList.toggle('active', b === btn));
        syncDivModeUI();
        if (binDivMode === 'custom') {
          const p = getBinParams();
          renderCustomSplitsUI(Math.max(20, p.w - 2 * p.wall), Math.max(20, p.d - 2 * p.wall));
        }
        updateBinUI(false);
      });
    });
    document.getElementById('bin-center-pocket').addEventListener('change', () => updateBinUI(false));

    document.querySelectorAll('#circle-tiers-row [data-circle-tiers]').forEach(btn => {
      btn.addEventListener('click', () => {
        binCircleTiers = parseInt(btn.dataset.circleTiers, 10) || 1;
        document.querySelectorAll('#circle-tiers-row [data-circle-tiers]').forEach(b => b.classList.toggle('active', b === btn));
        circleTiersOpts.classList.toggle('hidden', binShape !== 'circle' || binCircleTiers <= 1);
        if (binCircleTiers > 1 && (binDivMode === 'grid' || binDivMode === 'custom')) {
          binDivMode = 'radial';
          document.querySelectorAll('#div-mode-row [data-div-mode]').forEach(b => b.classList.toggle('active', b.dataset.divMode === 'radial'));
          document.getElementById('bin-radial').value = '8';
          syncDivModeUI();
        }
        updateBinUI(false);
      });
    });
    binTierStepInput.addEventListener('input', () => scheduleBinUpdate());
    binTierStepInput.addEventListener('change', () => { clearTimeout(binFinalTimer); updateBinUI(false); });
    binTierRaisedCb.addEventListener('change', () => updateBinUI(false));

    document.querySelectorAll('[data-profile]').forEach(b=>b.addEventListener('click',()=>{
      const mode=b.dataset.profile; const cut=mode!=='flat';
      binDoubleCut=mode==='double';
      if(cut){startCut(mode!=='irregular',variant);return;}
      binProfileAngle=0; binBoxStepMode='manual'; binBoxStepHeights=[65, 77, 89, 100];
      binBoxStepRowsInput.value=cut?'4':'1';
      document.querySelectorAll('[data-box-step-mode]').forEach(x=>x.classList.toggle('active',x.dataset.boxStepMode==='manual'));
      binBoxStepRowsInput.dispatchEvent(new Event('input'));
    }));
    for(let i=0;i<4;i++){const el=document.getElementById(`profile-x-${i}`);el.addEventListener('input',()=>{document.getElementById(`profile-x-val-${i}`).textContent=el.value+'%';syncProfilePresetSelection();scheduleBinUpdate();});el.addEventListener('change',()=>{clearTimeout(binFinalTimer);updateBinUI(false);});}

    binBoxStepRowsInput.addEventListener('input', () => {
      const was = binBoxStepRows;
      binBoxStepRows = Math.max(1, Math.min(4, parseInt(binBoxStepRowsInput.value, 10) || 1));
      if(binBoxStepRows<=1)binProfileAngle=0;
      const rowsEl = document.getElementById('bin-rows');
      if (binBoxStepRows > 1) {
        if (binLidType !== 'none') {
          binLidType = 'none';
          document.querySelectorAll('#lid-opt-row [data-lid-opt]').forEach(b => b.classList.toggle('active', b.dataset.lidOpt === 'none'));
          syncLidModeUI();
        }
        
        if (binBoxStepMode === 'manual' && binBoxStepHeights.length !== binBoxStepRows) {
          binBoxStepHeights = resampleProfileRatios(binBoxStepHeights, binBoxStepRows, autoStepHeights(binBoxStepRows, 0, 0, parseFloat(binBoxStepHInput.value)));
        }
      } else if (binRowsBeforeStep !== null) {
        rowsEl.value = String(binRowsBeforeStep); binRowsBeforeStep = null;
      }
      syncBoxStepUI();
      updateBinUI(false);
      if ((was > 1) !== (binBoxStepRows > 1)) frameBinCamera(getBinParams());
    });

    document.querySelectorAll('#box-step-mode-row [data-box-step-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        binBoxStepMode = btn.dataset.boxStepMode === 'manual' ? 'manual' : 'auto';
        document.querySelectorAll('#box-step-mode-row [data-box-step-mode]').forEach(b => b.classList.toggle('active', b === btn));
        if (binBoxStepMode === 'manual') {
          // start ręcznych wartości = to, co wyliczył tryb automatyczny
          binBoxStepHeights = resampleProfileRatios(binBoxStepHeights, binBoxStepRows, autoStepHeights(binBoxStepRows, 0, 0, parseFloat(binBoxStepHInput.value)));
        }
        syncBoxStepUI();
        updateBinUI(false);
      });
    });

    binBoxStepStyle = 'arch';
    document.querySelectorAll('#box-step-axis-row [data-box-step-axis]').forEach(btn => {
      btn.addEventListener('click', () => {
        binBoxStepAxis = btn.dataset.boxStepAxis === 'width' ? 'width' : 'depth';
        document.querySelectorAll('#box-step-axis-row [data-box-step-axis]').forEach(b => b.classList.toggle('active', b === btn));
        updateBinUI(false);
        frameBinCamera(getBinParams());
      });
    });

    binBoxStepHInput.addEventListener('input', () => scheduleBinUpdate());
    binBoxStepHInput.addEventListener('change', () => { clearTimeout(binFinalTimer); updateBinUI(false); });

    btnLidSide.addEventListener('click', () => {
      binViewMode = binViewMode === 'side' ? 'fitted' : 'side';
      syncLidModeUI();
      updateBinUI(false);
      frameBinCamera(getBinParams());
    });

    // Fallback for browsers without exclusive details groups.
    const binAccordion = [...document.querySelectorAll('#bin-settings > details.gen-acc')];
    binAccordion.forEach(section => section.addEventListener('toggle', () => {
      if (section.open) binAccordion.forEach(other => {
        if (other !== section && other.open) other.open = false;
      });
    }));

    function applyBinParamsToUI(pr) {
      // Reset dynamic minima before applying a saved solid-wall configuration.
      document.getElementById('bin-wall').min='1.2';
      document.getElementById('bin-divt').min='0.8';
      document.getElementById('bin-lid-thick').min='1.6';
      binPlanter = !!pr.planter;
      if(CONFIG.materials.some(m=>m.id===pr.materialId))binMaterial.value=pr.materialId;
      binDoubleCut=!!pr.doubleCut; binProfileAngle=Number(pr.boxStepRows)>1&&Number(pr.profileAngle)>=5?Math.min(85,Number(pr.profileAngle)):0;
      manualOpen=Number(pr.boxStepRows)>1&&!binProfileAngle;cutEl('cutAngle').value=binProfileAngle||45;
      cutEl('cutDrop').max=260;cutEl('cutDrop').value=pr.cutDrop??(binProfileAngle?260:15);
      cutEl('bin-divh').max=150;cutEl('bin-cols').max=cutEl('bin-rows').max=8;
      if(editingWalls)toggleWalls(false);
      binDivModeBeforeStep=null;
      document.getElementById('bin-lid-lip').max='14';
      pr={pattern:'solid',dividerPattern:pr.patternDividers?pr.pattern:'solid',boxStepRows:1,lidType:'none',centerPocket:false,customX:[],customY:[],...pr};
      
      binShape = pr.shape || 'box';
      document.querySelectorAll('#shape-row [data-shape]').forEach(b => b.classList.toggle('active', b.dataset.shape === binShape));
      binWInput.value = pr.w;
      binDInput.value = pr.d ?? pr.w;
      document.getElementById('bin-h').value = pr.hMax ?? pr.h;
      document.getElementById('bin-cols').value = pr.cols ?? 2;
      document.getElementById('bin-rows').value = pr.rows ?? 2;
      document.getElementById('bin-radial').value = pr.radialCount ?? 5;
      document.getElementById('bin-divt').value = pr.divt ?? 1.6;
      document.getElementById('bin-divh').value = pr.divh ?? 85;
      cutEl('bin-blade-depth').value=Math.abs(pr.bladeDepth||0);
      arcChoice={low:pr.bladeDepth<0?4:3,high:pr.bladeDepth<0?2:1};
      if([1,2,5].includes(pr.bladeLength))arcChoice.high=pr.bladeLength;
      if([3,4,6].includes(pr.bladeLength))arcChoice.low=pr.bladeLength;
      cutEl('bin-blade-curve').value=100;
      document.getElementById('bin-scoop').value = pr.scoop ?? 0;
      document.getElementById('bin-wall').value = pr.wall ?? (pr.planter ? 2.0 : 1.6);
      document.getElementById('bin-floor').value = pr.floor ?? 1.6;
      document.getElementById('bin-rad').value = pr.rad ?? 5;
      if (pr.patSize) document.getElementById('bin-pat-size').value = pr.patSize;
      if (pr.patGap) document.getElementById('bin-pat-gap').value = pr.patGap;
      if (pr.divPatternSize) binDivPatternSizeInput.value = String(pr.divPatternSize);
      if (pr.dividerPattern && PATTERN_LABELS[pr.dividerPattern]) binDividerPattern = pr.dividerPattern;
      else if (typeof pr.patternDividers === 'boolean') binDividerPattern = pr.patternDividers ? (pr.pattern || binPattern || 'solid') : 'solid';
      document.querySelectorAll('#divider-pattern-row [data-divider-pattern]').forEach(b => b.classList.toggle('active', b.dataset.dividerPattern === binDividerPattern));
      if (typeof pr.centerPocket === 'boolean') document.getElementById('bin-center-pocket').checked = pr.centerPocket;
      if (pr.pattern && PATTERN_LABELS[pr.pattern]) {
        binPattern = pr.pattern;
        document.querySelectorAll('#pattern-row [data-pattern]').forEach(b => b.classList.toggle('active', b.dataset.pattern === binPattern));
      }
      if (pr.divMode) {
        binDivMode = pr.divMode;
        document.querySelectorAll('#div-mode-row [data-div-mode]').forEach(b => b.classList.toggle('active', b.dataset.divMode === binDivMode));
      }
      if (Array.isArray(pr.customX)) customSplitsX = pr.customX.slice();
      if (Array.isArray(pr.customY)) customSplitsY = pr.customY.slice();
      if (pr.lidType) {
        binLidType = (pr.lidType === 'hole') ? 'knob' : (LID_LABELS[pr.lidType] ? pr.lidType : 'none');
        document.querySelectorAll('#lid-opt-row [data-lid-opt]').forEach(b => b.classList.toggle('active', b.dataset.lidOpt === binLidType));
      }
      binCircleTiers = 1; // legacy: dawne piętra koła nie są już generowane
      if (typeof pr.boxStepRows === 'number') {
        binBoxStepRows = Math.max(1, Math.min(4, Math.round(pr.boxStepRows)));
        binBoxStepRowsInput.value = String(binBoxStepRows);
      }
      binBoxStepStyle = 'arch';
      binBoxStepAxis = 'depth';
      for(let i=0;i<4;i++){const v=Number(pr.profileX?.[i] ?? 100);document.getElementById(`profile-x-${i}`).value=v;document.getElementById(`profile-x-val-${i}`).textContent=v+'%';}
      document.querySelectorAll('#box-step-axis-row [data-box-step-axis]').forEach(b => b.classList.toggle('active', b.dataset.boxStepAxis === binBoxStepAxis));
      if (pr.boxStepH) binBoxStepHInput.value = Math.max(10, Math.min(80, Number(pr.boxStepH) > 80 ? 35 : Number(pr.boxStepH)));
      binBoxStepMode = 'manual';
      if (binBoxStepMode === 'manual') {
        const oldFloor = Number(pr.floor || 1.6);
        const oldH = Math.max(1, Number(pr.hMax ?? pr.h) - oldFloor);
        const ratiosAlreadySaved = pr.boxStepHeightUnit === 'percent';
        binBoxStepHeights = (Array.isArray(pr.boxStepRowH) ? pr.boxStepRowH : []).map(v => {
          const n = Number(v);
          const pct = ratiosAlreadySaved ? n : ((n - oldFloor) / oldH) * 100;
          return Math.max(15, Math.min(100, Number.isFinite(pct) ? pct : 100));
        });
      }
      document.querySelectorAll('#box-step-mode-row [data-box-step-mode]').forEach(b => b.classList.toggle('active', b.dataset.boxStepMode === binBoxStepMode));
      if (pr.tierStep) binTierStepInput.value = pr.tierStep;
      if (typeof pr.tierRaised === 'boolean') binTierRaisedCb.checked = pr.tierRaised;
      if (pr.knobShape && KNOB_LABELS[pr.knobShape]) {
        binKnobShape = pr.knobShape;
        document.querySelectorAll('#knob-shape-row [data-knob-shape]').forEach(b => b.classList.toggle('active', b.dataset.knobShape === binKnobShape));
      }
      if (pr.lidSize) document.getElementById('bin-lid-size').value = pr.lidSize;
      if (pr.lidThick) document.getElementById('bin-lid-thick').value = pr.lidThick;
      document.getElementById('bin-lid-pattern').value = pr.lidPattern || 'solid';
      document.getElementById('bin-lid-pat-size').value = pr.lidPatternSize ?? 6;
      document.getElementById('bin-lid-pat-gap').value = pr.lidPatternGap ?? 3.2;
      if (pr.lidLip) document.getElementById('bin-lid-lip').value = pr.lidLip;
      if (pr.colors) {
        binColors = {
          box: pr.colors.boxId || 'black',
          lid: pr.colors.lidId || 'black',
          knob: pr.colors.knobId || 'red'
        };
      }
      syncShapeUI();
      syncLidModeUI();
      syncDivModeUI();
      if (binDivMode === 'custom') renderCustomSplitsUI(Math.max(20, pr.w - 2 * (pr.wall || 2)), Math.max(20, (pr.d || pr.w) - 2 * (pr.wall || 2)));
      updateBinUI(false);
      frameBinCamera(getBinParams());
    }

    // Weld the triangle soup locally before CSG. Keep independent solids separate until union.
    function meshIsValid(a){
      return a.triangles>0&&Object.entries(a).every(([k,v])=>k==='triangles'||v===0);
    }
    function checkedCSGGeometry(result,keep) {
      if(result.status()!=='NoError'||result.isEmpty())throw Error('Nieprawidłowa bryła: '+result.status());
      const clean=keep(result.asOriginal());
      let audit;
      for(const tol of [.001,.005,.012,.02,.035,.06,.10]){
        const simplified=keep(keep(clean.setTolerance(tol/4)).simplify(tol));
        const mesh=simplified.getMesh(),pos=new Float32Array(mesh.triVerts.length*3);
        mesh.triVerts.forEach((v,i)=>{for(let k=0;k<3;k++)pos[3*i+k]=mesh.vertProperties[mesh.numProp*v+k];});
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(pos,3));
        audit=auditProductionMesh(g);
        if(meshIsValid(audit)){
          g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
        }
        g.dispose();
      }
      throw Error('Nie udało się domknąć siatki: '+JSON.stringify(audit));
    }
    // Solid constructed from 2D outlines. Perforations are cut by closed volumes.
    function buildCSGShell(p,layers,floor,divH,isPreview,partitions=[]){
      if(!CSG)throw Error('Silnik WebAssembly nie został uruchomiony.');
      const owned=[],keep=m=>{owned.push(m);return m;};
      try{
        const extrude=(loop,height,y)=>keep(keep(keep(keep(new CSG.CrossSection([ensureCCW(loop)])).extrude(height)).rotate([-90,0,0])).translate([0,y,0]));
        const outer=extrude(layers.outer,p.h,0), cavity=extrude(layers.inner,p.h-floor+1,floor);
        let body=keep(outer.subtract(cavity)),holes=[];
        if(p.pattern!=='solid'){
          const layout=createContourPatternWall(layers,p,floor,isPreview,()=>p.h,partitions,true);
          holes=layout.map(({pts,angle,origin,low,high})=>{
            let solid=keep(keep(new CSG.CrossSection([ensureCCW(pts)])).extrude(high-low));
            solid=keep(solid.translate([0,0,low]));
            solid=keep(solid.rotate([0,angle,0]));
            return keep(solid.translate([origin[0],floor,-origin[1]]));
          });
          if(holes.length)body=keep(body.subtract(keep(CSG.Manifold.union(holes))));
        }
        const geometry=checkedCSGGeometry(body,keep);
        return {geometry,layers,floor,divH,maxScoop:0,cellWInfo:p.w-2*p.wall,cellDInfo:p.d-2*p.wall,activeCols:1,activeRows:1,innerW:p.w-2*p.wall,innerD:p.d-2*p.wall,guardMsgs:[],patBlockedReason:p.pattern!=='solid'&&!holes.length?'Brak miejsca na otwory przy obecnych wymiarach i odstępach. Zmniejsz rozmiar wzoru lub zwiększ wysokość.':''};
      }finally{for(const m of owned.reverse())m.delete();}
    }
    function solidFromGeometry(g,keep){
      const a=g.attributes.position, verts=[], ids=[], map=new Map(), ix=g.index;
      const index=i=>{
        const v=[a.getX(i),a.getY(i),a.getZ(i)], key=v.map(x=>Math.round(x*1e5)).join(',');
        if(!map.has(key)){map.set(key,verts.length/3);verts.push(...v);}
        return map.get(key);
      };
      for(let i=0;i<(ix?ix.count:a.count);i+=3){
        const t=[0,1,2].map(j=>index(ix?ix.getX(i+j):i+j));
        if(new Set(t).size===3)ids.push(...t);
      }
      return keep(new CSG.Manifold(new CSG.Mesh({numProp:3,vertProperties:new Float32Array(verts),triVerts:new Uint32Array(ids)})));
    }
    // Actual vertex welding and simplification of sub-micron sliver triangles.
    // Return a new validated mesh only when repair is needed; no fake topology by quantization.
    function finalizePrintMesh(geo, checkCoarse = true) {
      const strict = g => meshIsValid(auditProductionMesh(g,0));
      const robust = g => meshIsValid(auditProductionMesh(g,0.001));
      const medium = g => meshIsValid(auditProductionMesh(g,0.0001));
      if(strict(geo) && (!checkCoarse || robust(geo))) return geo;
      if(!CSG) throw Error('Kontrola siatki: wymaga silnika WebAssembly.');
      const owned=[],keep=m=>{owned.push(m);return m;};
      let fallback=null;
      try{
        const model=solidFromGeometry(geo,keep);
        if(model.status()!=='NoError'||model.isEmpty())throw Error('Kontrola siatki: '+model.status());
        const clean=keep(model.asOriginal());
        for(const tol of [.001,.005,.012,.02,.035,.06,.10]){
          const m=keep(keep(clean.setTolerance(tol/4)).simplify(tol));
          if(m.status()!=='NoError'||m.isEmpty())continue;
          const mesh=m.getMesh(),pos=new Float32Array(mesh.triVerts.length*3);
          mesh.triVerts.forEach((v,i)=>{for(let k=0;k<3;k++)pos[3*i+k]=mesh.vertProperties[mesh.numProp*v+k];});
          const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
          if(strict(g)){
            if(!checkCoarse||robust(g)){
              if(fallback)fallback.dispose();
              g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();geo.dispose();return g;
            }
            if(!fallback&&medium(g)){fallback=g;continue;}
          }
          g.dispose();
        }
        // Keep exact, closed topology if a coarser quantization would merge real detail.
        if(fallback){fallback.computeVertexNormals();fallback.computeBoundingBox();fallback.computeBoundingSphere();geo.dispose();return fallback;}
        throw Error('Kontrola siatki: nie udało się usunąć otwartych krawędzi i drobnych trójkątów.');
      }finally{for(const m of owned.reverse())m.delete();}
    }
    function refineProfileGeometry(flat,warp,step){
      const owned=[],keep=m=>{owned.push(m);return m;};
      try{
        const m=solidFromGeometry(flat,keep);
        const mesh=keep(m.refineToLength(step)).getMesh();
        const pos=new Float32Array(mesh.triVerts.length*3);
        mesh.triVerts.forEach((v,i)=>{const a=mesh.vertProperties, j=v*mesh.numProp;pos.set(warp([a[j],a[j+1],a[j+2]]),i*3);});
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
        if(!meshIsValid(auditProductionMesh(g))){g.dispose();throw Error('Profil łukowy: siatka nie przeszła kontroli.');}
        g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
      }finally{for(const m of owned.reverse())m.delete();}
    }
    function fuseParts(parts,p,isPreview){
      const owned=[];
      const keep=m=>{owned.push(m);return m;};
      try{
        const solids=parts.map(g=>{
          const a=g.attributes.position, verts=[], ids=[], map=new Map();
          const index=i=>{
            const v=[a.getX(i),a.getY(i),a.getZ(i)], key=v.map(x=>Math.round(x*1e5)).join(',');
            if(!map.has(key)){map.set(key,verts.length/3);verts.push(...v);}
            return map.get(key);
          };
          const ix=g.index;
          for(let i=0;i<(ix?ix.count:a.count);i+=3){
            const t=[0,1,2].map(j=>index(ix?ix.getX(i+j):i+j));
            if(new Set(t).size===3)ids.push(...t);
          }
          const m=keep(new CSG.Manifold(new CSG.Mesh({numProp:3,vertProperties:new Float32Array(verts),triVerts:new Uint32Array(ids)})));
          if(m.status()!=='NoError'||m.isEmpty())throw Error('Nieprawidłowa część: '+m.status());
          return m;
        });
        const body=solids.shift();
        if(!solids.length)return parts[0].clone();
        // Ogranicz końce przegród do połowy grubości ściany, także na wklęsłych obrysach.
        const limit=getExactShapeLayers(p.shape,p.w,p.d,p.rad,p.wall*0.5,LID_CLEARANCE_MM,LID_COLLAR_WALL_MM,p.shape==='heart'?(isPreview?64:96):(isPreview?40:64)).inner;
        const region=keep(new CSG.CrossSection([ensureCCW(limit)]));
        const clip=keep(keep(region.extrude(p.h+1)).rotate([-90,0,0]));
        const divs=keep(keep(CSG.Manifold.union(solids)).intersect(clip));
        const result=keep(body.add(divs));
        if(result.status()!=='NoError'||result.isEmpty())throw Error('Błąd łączenia: '+result.status());
        return checkedCSGGeometry(result,keep);
      }finally{for(const m of owned.reverse())m.delete();for(const g of parts)g.dispose();}
    }
    function createZonedPatternWall(totalLen, totalH, thickness, pattern, zones, yMin, yMax, patSize, patGap, isPreview = false, topProfileAt = null, symmetricContour = false, returnShape = false, mirrorAcrossSeam = symmetricContour) {
      const shape = new THREE.Shape();
      const hw = totalLen / 2;
      shape.moveTo(-hw, 0); shape.lineTo(hw, 0);
      if (typeof topProfileAt === 'function') {
        const profileSamples = Math.max(2, Math.ceil(totalLen / (isPreview ? 1.4 : 0.7)));
        for (let i = profileSamples; i >= 0; i--) {
          const x = -hw + totalLen * i / profileSamples;
          shape.lineTo(x, Math.max(0, Math.min(totalH, Number(topProfileAt(x)) || 0)));
        }
      } else {
        shape.lineTo(hw, totalH); shape.lineTo(-hw, totalH);
      }
      shape.closePath();

      // Keep structural bands irrespective of callers; never thin them to make a hole fit.
      yMin=Math.max(yMin,FDM_BORDER_MM);
      yMax=Math.min(yMax,totalH-FDM_BORDER_MM);
      zones=zones.map(([a,b])=>[Math.max(a,-hw+FDM_BORDER_MM),Math.min(b,hw-FDM_BORDER_MM)]).filter(([a,b])=>b>a);
      const usableH = yMax - yMin;
      let rib = Math.max(FDM_RIB_MM, Number(patGap)||FDM_RIB_MM);
      const minR = (pattern === 'hearts' || pattern === 'stars') ? 3.0 : 2.6;
      const maxHolesPanel = 180; // same density in preview and STL

      // Exact symmetric layout calculator for a single zone + radius R
      const computeZoneHoles = (xA, xB, R) => {
        const usableW = xB - xA;
        if (usableW < minR * 2.02 || usableH < minR * 2.02) return [];
        const xMid = 0.5 * (xA + xB);
        const list = [];

        if (pattern === 'hex') {
          const rEff = Math.min(R, usableW / (Math.sqrt(3) + 0.04), usableH / 2.04);
          if (rEff < minR) return [];
          const halfW = (Math.sqrt(3) / 2) * rEff;
          const dx = Math.sqrt(3) * rEff + rib;
          const dy = 1.5 * rEff + rib * 0.8660254;
          const nRows = Math.floor((usableH - 2 * rEff) / dy) + 1;
          const nColsEven = Math.floor((usableW - 2 * halfW) / dx) + 1;
          if (nRows < 1 || nColsEven < 1) return [];
          const startCy = yMin + (usableH - (2 * rEff + (nRows - 1) * dy)) / 2 + rEff;
          for (let row = 0; row < nRows; row++) {
            const cy = startCy + row * dy;
            const isOdd = (row % 2 === 1);
            const nC = isOdd
              ? ((nColsEven * dx + 2 * halfW <= usableW + 1e-6) ? nColsEven + 1 : Math.max(0, nColsEven - 1))
              : nColsEven;
            if (nC < 1) continue;
            const startCx = xMid - ((nC - 1) * dx) / 2;
            for (let k = 0; k < nC; k++) {
              const cx = startCx + k * dx;
              if (cx - halfW < xA - 1e-4 || cx + halfW > xB + 1e-4 || cy - rEff < yMin - 1e-4 || cy + rEff > yMax + 1e-4) continue;
              list.push([cx, cy, rEff]);
            }
          }
        } else if (pattern === 'diamond') {
          const rEff = Math.min(R, usableW / 2.04, usableH / 2.04);
          if (rEff < minR) return [];
          const step = 2 * rEff + Math.SQRT2 * rib;
          const dy = step / 2;
          const nRows = Math.floor((usableH - 2 * rEff) / dy) + 1;
          const nColsEven = Math.floor((usableW - 2 * rEff) / step) + 1;
          if (nRows < 1 || nColsEven < 1) return [];
          const startCy = yMin + (usableH - (2 * rEff + (nRows - 1) * dy)) / 2 + rEff;
          for (let row = 0; row < nRows; row++) {
            const cy = startCy + row * dy;
            const isOdd = (row % 2 === 1);
            const nC = isOdd
              ? ((nColsEven * step + 2 * rEff <= usableW + 1e-6) ? nColsEven + 1 : Math.max(0, nColsEven - 1))
              : nColsEven;
            if (nC < 1) continue;
            const startCx = xMid - ((nC - 1) * step) / 2;
            for (let k = 0; k < nC; k++) {
              const cx = startCx + k * step;
              if (cx - rEff < xA - 1e-4 || cx + rEff > xB + 1e-4 || cy - rEff < yMin - 1e-4 || cy + rEff > yMax + 1e-4) continue;
              list.push([cx, cy, rEff]);
            }
          }
        } else if (pattern === 'circles') {
          const rEff = Math.min(R, usableW / 2.04, usableH / 2.04);
          if (rEff < minR) return [];
          const dx = 2 * rEff + rib;
          const dy = 2 * rEff + rib;
          const nRows = Math.floor((usableH - 2 * rEff) / dy) + 1;
          const nColsEven = Math.floor((usableW - 2 * rEff) / dx) + 1;
          if (nRows < 1 || nColsEven < 1) return [];
          const startCy = yMin + (usableH - (2 * rEff + (nRows - 1) * dy)) / 2 + rEff;
          for (let row = 0; row < nRows; row++) {
            const cy = startCy + row * dy;
            const isOdd = (row % 2 === 1);
            const nC = isOdd
              ? ((nColsEven * dx + 2 * rEff <= usableW + 1e-6) ? nColsEven + 1 : Math.max(0, nColsEven - 1))
              : nColsEven;
            if (nC < 1) continue;
            const startCx = xMid - ((nC - 1) * dx) / 2;
            for (let k = 0; k < nC; k++) {
              const cx = startCx + k * dx;
              if (cx - rEff < xA - 1e-4 || cx + rEff > xB + 1e-4 || cy - rEff < yMin - 1e-4 || cy + rEff > yMax + 1e-4) continue;
              list.push([cx, cy, rEff]);
            }
          }
        } else if (pattern === 'hearts' || pattern === 'stars') {
          const rEff = Math.min(R, usableW / 2.04, usableH / 2.04);
          if (rEff < minR) return [];
          const stepX = 2 * rEff + rib + 0.6;
          const stepY = 2 * rEff + rib + 0.6;
          const nRows = Math.floor((usableH - 2 * rEff) / stepY) + 1;
          const nColsEven = Math.floor((usableW - 2 * rEff) / stepX) + 1;
          if (nRows < 1 || nColsEven < 1) return [];
          const startCy = yMin + (usableH - (2 * rEff + (nRows - 1) * stepY)) / 2 + rEff;
          for (let row = 0; row < nRows; row++) {
            const cy = startCy + row * stepY;
            const isOdd = (row % 2 === 1) && (nColsEven > 1);
            const nC = isOdd
              ? ((nColsEven * stepX + 2 * rEff <= usableW + 1e-6) ? nColsEven + 1 : Math.max(0, nColsEven - 1))
              : nColsEven;
            if (nC < 1) continue;
            const startCx = xMid - ((nC - 1) * stepX) / 2;
            for (let k = 0; k < nC; k++) {
              const cx = startCx + k * stepX;
              if (cx - rEff < xA - 1e-4 || cx + rEff > xB + 1e-4 || cy - rEff < yMin - 1e-4 || cy + rEff > yMax + 1e-4) continue;
              list.push([cx, cy, rEff]);
            }
          }
        }
        return list;
      };

      if (pattern !== 'solid' && usableH >= minR * 2.02 && zones.length > 0) {
        // Densities may be reduced, but the specified opening size must never be increased.
        const R = Math.max(minR, Math.min(Number(patSize)||5, FDM_MAX_HOLE_R_MM, (pattern==='hearts'||pattern==='stars')?5:6));
        let allHoles = [];
        for (let attempt = 0; attempt < 6; attempt++) {
          allHoles = [];
          for (const [xA, xB] of zones) {
            const zh = computeZoneHoles(xA, xB, R);
            for (const item of zh) allHoles.push(item);
          }
          if (allHoles.length <= maxHolesPanel) break;
          rib *= Math.max(1.25, Math.sqrt(allHoles.length / maxHolesPanel)*1.12);
        }

        const holePoints = (cx,cy,rEff)=>fdmHolePoints(pattern,cx,cy,rEff);
        const profileClearance = Math.max(FDM_BORDER_MM, rib);
        allHoles = allHoles.filter(([cx, cy, rEff]) => {
          const pts = holePoints(cx, cy, rEff);
          if (pts.length < 3) return false;
          if (symmetricContour && !zones.some(([lo,hi]) => pts.every(([x]) => x >= lo+0.001 && x <= hi-0.001))) return false;
          return pts.every(([x,y],i) => {
            if(y<yMin-1e-4||y>yMax+1e-4)return false;
            if(typeof topProfileAt!=='function')return true;
            const q=pts[(i+1)%pts.length], n=Math.max(1,Math.ceil(Math.hypot(q[0]-x,q[1]-y)/.75));
            for(let k=0;k<=n;k++){const t=k/n,xx=x+(q[0]-x)*t,yy=y+(q[1]-y)*t;if(yy>topProfileAt(xx)-profileClearance)return false;}
            return true;
          });
        });
        if (mirrorAcrossSeam) {
          const key = (x,y,r) => [x,y,r].map(v=>Math.round(v*10000)).join(',');
          const available = new Set(allHoles.map(h=>key(...h)));
          allHoles = allHoles.filter(([x,y,r])=>available.has(key(-x,y,r)));
        }
        for (const [cx, cy, rEff] of allHoles) {
          const pts = holePoints(cx, cy, rEff);
          if (pts.length < 3) continue;
          const hole = new THREE.Path();
          pts.forEach(([px, py], v) => { if (v === 0) hole.moveTo(px, py); else hole.lineTo(px, py); });
          hole.closePath();
          shape.holes.push(hole);
        }
      }
      if(returnShape)return shape;
      if(CSG&&!symmetricContour){
        const owned=[],keep=m=>{owned.push(m);return m;};
        try{
          const loop=path=>path.getPoints().map(v=>[v.x,v.y]);
          const contours=[ensureCCW(loop(shape)),...shape.holes.map(h=>ensureCCW(loop(h)).reverse())];
          const section=keep(new CSG.CrossSection(contours,'Positive'));
          return checkedCSGGeometry(keep(section.extrude(thickness)),keep);
        }finally{for(const m of owned.reverse())m.delete();}
      }
      const mesh=new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 1 });mesh.userData.holeCount=shape.holes.length;return mesh;
    }

    function createCornerPillarGeo(outerR, wall, cSpan, midH, curveSegs) {
      const r = Math.min(outerR, cSpan - 0.2), innerR = Math.max(0, r - wall);
      const s = new THREE.Shape();
      s.moveTo(-cSpan, 0);
      if (r > 0.15) { s.lineTo(-r, 0); s.absarc(-r, -r, r, Math.PI / 2, 0, true); } else s.lineTo(0, 0);
      s.lineTo(0, -cSpan); s.lineTo(-wall, -cSpan);
      if (innerR > 0.15) { s.lineTo(-wall, -r); s.absarc(-r, -r, innerR, 0, Math.PI / 2, false); } else s.lineTo(-wall, -wall);
      s.lineTo(-cSpan, -wall); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: midH, bevelEnabled: false, curveSegments: curveSegs });
      g.rotateX(-Math.PI / 2);
      return g;
    }

    function createCornerFittedScoopGeo(x0, x1, floor, zFront, R, innerW, innerD, innerR, isFrontRow, isLeftCol, isRightCol, segs) {
      const halfW = innerW / 2, halfD = innerD / 2, zCornerStart = halfD - innerR;
      const clampX = (z) => {
        let xl = x0, xr = x1;
        if (isFrontRow && innerR > 0.05 && z > zCornerStart) {
          const dz = Math.min(innerR, z - zCornerStart);
          const dx = Math.sqrt(Math.max(0, innerR * innerR - dz * dz));
          if (isLeftCol) xl = Math.max(xl, -halfW + innerR - dx);
          if (isRightCol) xr = Math.min(xr, halfW - innerR + dx);
        }
        if (xl > xr - 0.04) { const mid = 0.5 * (xl + xr); xl = mid - 0.02; xr = mid + 0.02; }
        return [xl, xr];
      };
      const zs = new Float32Array(segs + 1), ys = new Float32Array(segs + 1), xls = new Float32Array(segs + 1), xrs = new Float32Array(segs + 1), nys = new Float32Array(segs + 1), nzs = new Float32Array(segs + 1);
      for (let i = 0; i <= segs; i++) {
        const ang = -Math.PI / 2 + (Math.PI / 2) * (i / segs);
        const z = zFront - R + R * Math.cos(ang), y = floor + R + R * Math.sin(ang);
        const [xl, xr] = clampX(z);
        zs[i] = z; ys[i] = y; xls[i] = xl; xrs[i] = xr; nys[i] = -Math.sin(ang); nzs[i] = -Math.cos(ang);
      }
      const posArr = [], normArr = [];
      const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, nax, nay, naz, nbx, nby, nbz, ncx, ncy, ncz) => {
        posArr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        normArr.push(nax, nay, naz, nbx, nby, nbz, ncx, ncy, ncz);
      };
      const pushFlatTri = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      };
      for (let i = 0; i < segs; i++) {
        const ny0 = nys[i], nz0 = nzs[i], ny1 = nys[i + 1], nz1 = nzs[i + 1];
        pushTri(xls[i], ys[i], zs[i], xls[i + 1], ys[i + 1], zs[i + 1], xrs[i + 1], ys[i + 1], zs[i + 1], 0, ny0, nz0, 0, ny1, nz1, 0, ny1, nz1);
        pushTri(xls[i], ys[i], zs[i], xrs[i + 1], ys[i + 1], zs[i + 1], xrs[i], ys[i], zs[i], 0, ny0, nz0, 0, ny1, nz1, 0, ny0, nz0);
        pushTri(xls[i], floor, zs[i], xrs[i], floor, zs[i], xrs[i + 1], floor, zs[i + 1], 0, -1, 0, 0, -1, 0, 0, -1, 0);
        pushTri(xls[i], floor, zs[i], xrs[i + 1], floor, zs[i + 1], xls[i + 1], floor, zs[i + 1], 0, -1, 0, 0, -1, 0, 0, -1, 0);
        pushFlatTri(xls[i], floor, zs[i], xls[i + 1], floor, zs[i + 1], xls[i + 1], ys[i + 1], zs[i + 1]);
        if (i > 0) pushFlatTri(xls[i], floor, zs[i], xls[i + 1], ys[i + 1], zs[i + 1], xls[i], ys[i], zs[i]);
        pushFlatTri(xrs[i], floor, zs[i], xrs[i + 1], ys[i + 1], zs[i + 1], xrs[i + 1], floor, zs[i + 1]);
        if (i > 0) pushFlatTri(xrs[i], floor, zs[i], xrs[i], ys[i], zs[i], xrs[i + 1], ys[i + 1], zs[i + 1]);
      }
      pushTri(xls[segs], floor, zFront, xrs[segs], floor, zFront, xrs[segs], ys[segs], zFront, 0, 0, 1, 0, 0, 1, 0, 0, 1);
      pushTri(xls[segs], floor, zFront, xrs[segs], ys[segs], zFront, xls[segs], ys[segs], zFront, 0, 0, 1, 0, 0, 1, 0, 0, 1);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
      return geo;
    }

    function mergeSimpleGeometries(geoms, partColorHexList = null) {
      let totalVerts = 0;
      const list = geoms.map(g => {
        if (!g.attributes.normal) g.computeVertexNormals();
        const ni = g.index ? g.toNonIndexed() : g;
        if (ni !== g) g.dispose();
        totalVerts += ni.attributes.position.count;
        return ni;
      });
      const positions = new Float32Array(totalVerts * 3), normals = new Float32Array(totalVerts * 3), uvs = new Float32Array(totalVerts * 2);
      const colors = partColorHexList ? new Float32Array(totalVerts * 3) : null;
      let vOffset = 0;
      list.forEach((g, gIdx) => {
        const pArr = g.attributes.position.array, nArr = g.attributes.normal.array, count = g.attributes.position.count;
        positions.set(pArr, vOffset * 3); normals.set(nArr, vOffset * 3);
        const col = colors ? new THREE.Color(partColorHexList[gIdx] || '#262b33') : null;
        for (let i = 0; i < count; i++) {
          const pi = i * 3, ui = (vOffset + i) * 2;
          if (Math.abs(nArr[pi + 1]) < 0.78) { uvs[ui] = (pArr[pi] + pArr[pi + 2]) * 0.05; uvs[ui + 1] = pArr[pi + 1] * 0.55; }
          else { uvs[ui] = 0; uvs[ui + 1] = 0; }
          if (col) {
            const ci = (vOffset + i) * 3;
            colors[ci] = col.r; colors[ci + 1] = col.g; colors[ci + 2] = col.b;
          }
        }
        vOffset += count; g.dispose();
      });
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return merged;
    }

    // Support-free lofted knob (heart / star) with CORRECT OUTWARD winding & normals + earcut caps
    function buildLoftedPolyKnob(basePts, height, smoothSides = false) {
      const ccw = ensureCCW(basePts);
      const n = ccw.length;
      // Low grip: 15 mm overall, undercut waist and chamfered top.
      const radius = Math.max(...ccw.map(([x,y]) => Math.hypot(x,y)), 1);
      const waist = Math.max(0.48, 1 - 5.5 / radius);
      const base = Math.min(0.94, waist + Math.min(0.14, 1.5 / radius));
      const profile = [
        [0, base], [1.2/15, base], [2.8/15, waist],
        [6/15, waist], [11.8/15, 1], [13.2/15, 1],
        [1, Math.max(0.75, 1 - 1.8/radius)]
      ];
      const rings = profile.map(([yf, sf]) => ccw.map(([x, y]) => [x * sf, yf * height, -y * sf]));
      const posArr = [];
      const normArr = [];

      const faceNorm = (a, b, c) => {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        return [nx / len, ny / len, nz / len];
      };

      const pushTriCustomN = (a, b, c, na, nb, nc) => {
        posArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        normArr.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
      };

      const pushTriFlat = (a, b, c) => {
        const fn = faceNorm(a, b, c);
        pushTriCustomN(a, b, c, fn, fn, fn);
      };

      // Exact earcut triangulation for caps (valid for ANY convex or concave simple contour!)
      const contourV2 = ccw.map(([x, y]) => new THREE.Vector2(x, y));
      const capTris = THREE.ShapeUtils.triangulateShape(contourV2, []);

      // Bottom cap (y = 0, guaranteed outward normal 0, -1, 0)
      const bot = rings[0];
      for (const [ia, ib, ic] of capTris) {
        const fn = faceNorm(bot[ia], bot[ib], bot[ic]);
        if (fn[1] <= 0) pushTriCustomN(bot[ia], bot[ib], bot[ic], [0, -1, 0], [0, -1, 0], [0, -1, 0]);
        else pushTriCustomN(bot[ia], bot[ic], bot[ib], [0, -1, 0], [0, -1, 0], [0, -1, 0]);
      }

      // Side strips (guaranteed outward winding: (A[i], B[j], B[i]) and (A[i], A[j], B[j]))
      for (let r = 0; r < rings.length - 1; r++) {
        const A = rings[r], B = rings[r + 1];
        if (!smoothSides) {
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            pushTriFlat(A[i], B[j], B[i]);
            pushTriFlat(A[i], A[j], B[j]);
          }
        } else {
          const qNorms = [];
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            qNorms.push(faceNorm(A[i], B[j], B[i]));
          }
          const vNorms = [];
          for (let i = 0; i < n; i++) {
            const pN = qNorms[(i - 1 + n) % n], cN = qNorms[i];
            const nx = pN[0] + cN[0], ny = pN[1] + cN[1], nz = pN[2] + cN[2];
            const l = Math.hypot(nx, ny, nz) || 1;
            vNorms.push([nx / l, ny / l, nz / l]);
          }
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            pushTriCustomN(A[i], B[j], B[i], vNorms[i], vNorms[j], vNorms[i]);
            pushTriCustomN(A[i], A[j], B[j], vNorms[i], vNorms[j], vNorms[j]);
          }
        }
      }

      // Top cap (y = height, guaranteed outward normal 0, +1, 0)
      const top = rings[rings.length - 1];
      for (const [ia, ib, ic] of capTris) {
        const fn = faceNorm(top[ia], top[ib], top[ic]);
        if (fn[1] >= 0) pushTriCustomN(top[ia], top[ib], top[ic], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
        else pushTriCustomN(top[ia], top[ic], top[ib], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
      }

      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
      return g;
    }

    function buildKnobGeometry(p, isPreview = false) {
      const diam = Math.max(12, Math.min(40, p.lidSize));
      if (p.knobShape === 'sphere') {
        const n = isPreview ? 32 : 64;
        const pts = Array.from({length:n}, (_,i) => {
          const a = 2*Math.PI*i/n;
          return [diam/2*Math.cos(a), diam/2*Math.sin(a)];
        });
        return buildLoftedPolyKnob(pts, 15, true);
      }
      const isHeart = p.knobShape === 'heart';
      const shapePts = isHeart
        ? getHeartPoly(diam, isPreview ? 44 : 64)
        : ensureCCW(Array.from({ length: 10 }, (_, idx) => {
            const a = Math.PI / 2 + (idx * Math.PI) / 5;
            const r = (idx % 2 === 0 ? diam / 2 : diam * 0.27);
            return [r * Math.cos(a), r * Math.sin(a)];
          }));
      return buildLoftedPolyKnob(shapePts, 15, isHeart);
    }

    // --- Read params ---
    var arcChoice={low:3,high:1};
    for(const btn of document.querySelectorAll('#arcButtons button'))btn.onclick=()=>{
      arcChoice[Number(cutEl('bin-divh').value)>100?'high':'low']=Number(btn.dataset.arc);
      const slider=cutEl('bin-blade-depth');
      if(!Number(slider.value))slider.value=65;
      for(const type of ['input','change'])slider.dispatchEvent(new Event(type,{bubbles:true}));
    };
    function getBinParams() {
      const shape = binShape;
      // Enforce the print envelope even on restored configurations and programmatic input.
      const w = Math.max(45, Math.min(CONFIG.bed[0], Number(binWInput.value) || 45));
      const dInput = Math.max(45, Math.min(CONFIG.bed[1], Number(binDInput.value) || 45));
      binWInput.value = String(w);
      binDInput.value = String(dInput);
      const d = shape === 'box' ? dInput : w;
      const h = parseFloat(document.getElementById('bin-h').value);
      const wallControl=document.getElementById('bin-wall');
      wallControl.min=binPattern!=='solid'&&!binPlanter?String(FDM_WALL_MM):'1.2';
      const wall=Math.max(Number(wallControl.min),Number(wallControl.value));wallControl.value=String(wall);
      const floor = parseFloat(document.getElementById('bin-floor').value);
      const rad = shape !== 'circle' ? parseFloat(document.getElementById('bin-rad').value) : 0;


      const radialCount = parseInt(document.getElementById('bin-radial').value, 10);
      const centerPocket = document.getElementById('bin-center-pocket').checked;
      const divControl=document.getElementById('bin-divt');
      divControl.min=binDivMode!=='none'&&binDividerPattern!=='solid'&&!binPlanter?String(FDM_WALL_MM):'0.8';
      const divt=Math.max(Number(divControl.min),Number(divControl.value));divControl.value=String(divt);
      const ctrlX=cutEl('bin-cols'),ctrlY=cutEl('bin-rows');
      let bb;
      if(binDivMode==='custom'){
        bb=polyBounds(getExactShapeLayers(shape,w,d,rad,wall,LID_CLEARANCE_MM,LID_COLLAR_WALL_MM,shape==='heart'?96:64).inner);
        ctrlX.max=Math.max(1,Math.min(8,Math.floor((bb.x1-bb.x0+divt)/(4+divt))));
        ctrlY.max=Math.max(1,Math.min(8,Math.floor((bb.y1-bb.y0+divt)/(4+divt))));
      }else ctrlX.max=ctrlY.max=8;
      const cols=+ctrlX.value,rowsRaw=+ctrlY.value;
      if(bb){
        syncCustomSplitsArrays(cols,rowsRaw);
        clampCustomSplitsForSpan(customSplitsX,bb.x1-bb.x0,divt);
        clampCustomSplitsForSpan(customSplitsY,bb.y1-bb.y0,divt);
      }
      const dhInput=cutEl('bin-divh');
      dhInput.max=binLidType!=='none'?100:Math.min(150,5*Math.floor(20*(260-floor)/(h-floor)+1e-8));
      const cutDrop=syncCutDepth(shape,w,d,h,rad,wall,floor);
      const divhPct = parseFloat(document.getElementById('bin-divh').value);
      const high=divhPct>100,flush=divhPct===100,arcMode=high?arcChoice.high:arcChoice.low;
      cutEl('arcMenu').hidden=binDivMode==='none';
      cutEl('arcRange').hidden=flush||binDivMode==='none';
      cutEl('arcButtons').style.display=flush?'none':'grid';
      for(const btn of cutEl('arcButtons').children){
        btn.hidden=high!==[1,2,5].includes(+btn.dataset.arc);
        btn.setAttribute('aria-pressed',String(+btn.dataset.arc===arcMode&&Number(cutEl('bin-blade-depth').value)>0));
      }
      cutEl('arcHint').textContent=flush?(binLidType==='none'?'Równo z obrysem • bez zaokrągleń':'Bez zaokrągleń • zachowany luz na pokrywkę'):['','Łuk od obrysu do wyższego środka.','Łagodne przejście w płaski wierzch.','Końce opadają poniżej środka.','Zaokrąglone naroża poniżej obrysu.','Wąski, zaokrąglony grzbiet z niskimi bokami.',binLidType==='none'?'Boki dochodzą do obrysu, środek jest niżej.':'Boki dochodzą do poziomu luzu pod pokrywką.'][arcMode];
      if(!flush&&!Number(cutEl('bin-blade-depth').value))cutEl('arcHint').textContent='Bez profilowania. Wybierz kształt lub przesuń suwak.';
      const scoop = (binPlanter || binDivMode !== 'none' || binPattern !== 'solid') ? 0 : Number(document.getElementById('bin-scoop').value);
      const patSize = Math.max(3.5,Math.min(FDM_MAX_HOLE_R_MM,Number(document.getElementById('bin-pat-size').value)||5));
      const patGap = Math.max(FDM_RIB_MM,Number(document.getElementById('bin-pat-gap').value)||3.2);
      const hasLid = binLidType !== 'none';
      const lidSize = parseFloat(document.getElementById('bin-lid-size').value);
      const lidThickControl=document.getElementById('bin-lid-thick');
      lidThickControl.min=hasLid&&document.getElementById('bin-lid-pattern').value!=='solid'?String(FDM_LID_MM):'1.6';
      const lidThick=Math.max(Number(lidThickControl.min),Number(lidThickControl.value));lidThickControl.value=String(lidThick);
      const lipControl=document.getElementById('bin-lid-lip');
      const lipLimit=Math.min(14,Math.floor(h-floor-LID_EXTRA_DROP_MM-(binDivMode==='none'?0:2)));
      lipControl.max=String(hasLid?lipLimit:14);
      const lidLip=Number(lipControl.value);
      const boxC = getBinColor(binColors.box), lidC = getBinColor(binColors.lid), knobC = getBinColor(binColors.knob);

      const maxDivH = hasLid ? Math.max(floor + 2, h - lidLip - LID_EXTRA_DROP_MM) : h;
      const availDivH = Math.max(1.5, maxDivH - floor);
      const effDivH = availDivH * (divhPct / 100);

      const circleTiers = 1; // dawne piętra schodkowe koła wyłączone — używamy wyłącznie profilu łukowego
      const tierStep = parseFloat(binTierStepInput.value);
      const tierRaised = binTierRaisedCb.checked;
      const boxStepRows = !hasLid ? binBoxStepRows : 1;
      const boxStepStyle = 'arch';
      const boxStepAxis = "depth";
      const profileX = Array.from({length:4},(_,i)=>Number(document.getElementById(`profile-x-${i}`).value));
      const boxStepH = parseFloat(binBoxStepHInput.value);
      let boxStepRowH = [];
      const rows = rowsRaw;
      if (boxStepRows > 1) {
        boxStepRowH = (binBoxStepMode === 'manual' && binBoxStepHeights.length === boxStepRows)
          ? binBoxStepHeights.map(v => Math.max(15, Math.min(100, Number.isFinite(v) ? v : 100)))
          : autoStepHeights(boxStepRows, h, floor, boxStepH);
      }

      return {
        shape, materialId:binMaterial.value, planter: binPlanter, w, d, h, hMax: h, wall, floor, rad,
        circleTiers, tierStep, tierRaised,
        boxStepRows, boxStepStyle, boxStepAxis, doubleCut:boxStepRows>1&&binDoubleCut, cutDrop,profileAngle:boxStepRows>1?binProfileAngle:0, profileX, boxStepH, boxStepMode: (boxStepRows > 1 ? binBoxStepMode : 'auto'), boxStepHeightUnit: 'percent', boxStepRowH,
        divMode: binDivMode, cols, rows, radialCount, centerPocket, divPatternSize: parseFloat(binDivPatternSizeInput.value) || 36,
        customX: customSplitsX.slice(), customY: customSplitsY.slice(),
        divt, bladeDepth:binDivMode==='none'||flush?0:Number(cutEl('bin-blade-depth').value), bladeLength:flush||binDivMode==='none'||!Number(cutEl('bin-blade-depth').value)?0:arcMode, bladeCurve:100, divh: divhPct, effDivH: floor + effDivH, availDivH, maxDivH,
        scoop,
        pattern: binPattern,
        dividerPattern: binDivMode==='none'?'solid':binDividerPattern,
        patSize, patGap,
        patternDividers: binDividerPattern !== 'solid',
        lidPattern: document.getElementById("bin-lid-pattern").value, lidPatternSize: Number(document.getElementById("bin-lid-pat-size").value), lidPatternGap: Number(document.getElementById("bin-lid-pat-gap").value), hasLid, lidType: binLidType, knobShape: binKnobShape, lidSize, lidThick, lidLip,
        colors: {
          boxId: boxC.id, boxName: boxC.name, boxHex: boxC.swatch,
          lidId: lidC.id, lidName: lidC.name, lidHex: lidC.swatch,
          knobId: knobC.id, knobName: knobC.name, knobHex: knobC.swatch
        },
        colorName: boxC.name
      };
    }

    function makeAdaptiveCellPartitions(poly, mode, requestedSize, wallT, floorY, topAt, isPreview = false, joinPoly = null, p = null) {
      const parts = [];
      const bounds = polyBounds(poly);
      const spanX = bounds.x1 - bounds.x0;
      const spanY = bounds.y1 - bounds.y0;
      const minRadius = mode === 'honeycomb' ? 10.5 : 12.5;
      const maxRadius = Math.max(minRadius, Math.min(30, (Number(requestedSize) || 36) / 2));
      const edgeMargin = Math.max(1.0, wallT * 0.55 + 0.5);
      const safePoint = (pt) => pointInPoly(pt, poly) && pointToPolyEdgeDist(pt, poly) >= edgeMargin;
      const isSafeLoop = (pts) => {
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if (!safePoint(a)) return false;
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const samples = Math.max(2, Math.ceil(len / 2.5));
          for (let k = 1; k < samples; k++) {
            const t = k / samples;
            if (!safePoint([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return false;
          }
        }
        // Checking only the outline is insufficient for concave containers (heart/star).
        // Sample the cell interior too, so no apparently valid outline can straddle a notch.
        const bb = polyBounds(pts);
        const gridStep = 3.5;
        for (let x = bb.x0 + gridStep / 2; x < bb.x1; x += gridStep) {
          for (let y = bb.y0 + gridStep / 2; y < bb.y1; y += gridStep) {
            const sample = [x, y];
            if (pointInPoly(sample, pts) && !safePoint(sample)) return false;
          }
        }
        const centroid = pts.reduce((acc, pt) => [acc[0] + pt[0] / pts.length, acc[1] + pt[1] / pts.length], [0, 0]);
        return safePoint(centroid);
      };
      const makeEdgeGeo = (a, b) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-5) return null;
        if(p?._collectEdges){p._collectEdges(a,b);return null;}
        const n = Math.max(2, Math.ceil(len / (isPreview ? 1.0 : 0.65)));
        const sh = new THREE.Shape();
        sh.moveTo(0, floorY);
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const x = a[0] + dx * t, y = a[1] + dy * t;
          const top = Math.max(floorY + 2.0, Number(topAt(x, y)) || floorY + 2.0);
          sh.lineTo(len * t, top);
        }
        sh.lineTo(len, floorY);
        sh.closePath();
        const patterned=p && p.dividerPattern!=='solid';
        const H=Math.max(...Array.from({length:n+1},(_,i)=>topAt(a[0]+dx*i/n,a[1]+dy*i/n)-floorY));
        const pad=wallT+1.5;
        const geo = patterned ? createZonedPatternWall(len,H,wallT,p.dividerPattern,[[-len/2+pad,len/2-pad]],2,H-2,p.patSize,p.patGap,isPreview) : new THREE.BoxGeometry(len,H,wallT).translate(len/2,floorY+H/2,wallT/2);
        if(patterned)geo.translate(len/2,floorY,0);
        const ux = dx / len, uy = dy / len;
        // Local x follows the wall; local z is the wall thickness. Keep the matrix right-handed.
        const nx = uy, ny = -ux;
        geo.applyMatrix4(new THREE.Matrix4().set(
          ux, 0, nx, a[0] - nx * wallT / 2,
          0, 1, 0, 0,
          -uy, 0, -ny, -a[1] + ny * wallT / 2,
          0, 0, 0, 1
        ));
        return geo;
      };

      const edges = new Map();
      const addLoop = (pts) => {
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          const ka = `${a[0].toFixed(2)},${a[1].toFixed(2)}`;
          const kb = `${b[0].toFixed(2)},${b[1].toFixed(2)}`;
          const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
          if (!edges.has(key)) edges.set(key, [a, b]);
        }
      };

      let accepted = 0, chosenRadius = maxRadius, maxScoop=0;
      if (mode === 'honeycomb' || mode === 'hearts') {
        // Clip the actual constant-width hexagonal wall footprints, not just their axes.
        const radius = Math.max(maxRadius, wallT / Math.sqrt(3) + 2);
        const innerRadius = radius - wallT / Math.sqrt(3);
        const clipPoly = ensureCCW(joinPoly || poly);
        const vectors = clipPoly.map(v => new THREE.Vector2(...v));
        const triangles = THREE.ShapeUtils.triangulateShape(vectors, []).map(ids => ensureCCW(ids.map(i => clipPoly[i])));
        const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
        const clip = (subject, tri) => {
          for (let k=0;k<3 && subject.length;k++) {
            const a=tri[k], b=tri[(k+1)%3], out=[];
            for(let i=0;i<subject.length;i++) {
              const u=subject[i], v=subject[(i+1)%subject.length];
              const du=cross(a,b,u), dv=cross(a,b,v);
              if(du>=-1e-9) out.push(u);
              if((du>=-1e-9)!==(dv>=-1e-9)) { const t=du/(du-dv); out.push([u[0]+t*(v[0]-u[0]),u[1]+t*(v[1]-u[1])]); }
            }
            subject=out;
          }
          return subject.filter((v,i,a)=>Math.hypot(v[0]-a[(i+a.length-1)%a.length][0],v[1]-a[(i+a.length-1)%a.length][1])>1e-7);
        };
        const heart = mode === 'hearts';
        const pitchX=1.5*radius, pitchY=Math.sqrt(3)*radius;
        const cx0=(bounds.x0+bounds.x1)/2, cy0=(bounds.y0+bounds.y1)/2;
        const nx=Math.ceil(spanX/(2*pitchX))+2, ny=Math.ceil(spanY/(2*pitchY))+2;
        for(let c=-nx;c<=nx;c++) for(let r=-ny;r<=ny;r++) {
          const cx=cx0+c*pitchX, cy=cy0+(r+(Math.abs(c)%2)/2)*pitchY;
          const ring=R=>Array.from({length:6},(_,k)=>[cx+R*Math.cos(k*Math.PI/3),cy+R*Math.sin(k*Math.PI/3)]);
          const outer=ring(radius), inner=ring(innerRadius); let hit=false;
          const sectors=[];
          for(let k=0;k<6;k++){const j=(k+1)%6;sectors.push([outer[k],outer[j],inner[j],inner[k]]);}
          if (heart) {
            for(let k=Math.abs(c+r)%2;k<6;k+=2){
              const a=[cx,cy], b=outer[k], dx=b[0]-cx,dy=b[1]-cy,l=Math.hypot(dx,dy), nx=-dy/l*wallT/2,ny=dx/l*wallT/2;
              sectors.push([[a[0]+nx,a[1]+ny],[a[0]-nx,a[1]-ny],[b[0]-nx,b[1]-ny],[b[0]+nx,b[1]+ny]]);
            }
          }
          if(p && p.scoop>0 && p.pattern==='solid' && p.dividerPattern==='solid') {
            // Only complete cells: never treat triangulation seams as cell walls.
            const cells=heart?Array.from({length:3},(_,j)=>{const k=(Math.abs(c+r)%2+2*j)%6;return [[cx,cy],outer[k],outer[(k+1)%6],outer[(k+2)%6]];}):[outer];
            for(const cell of cells){
              const q=offsetPolySafe(ensureCCW(cell),wallT/2);
              if(q.length<3||!q.every((v,i)=>{const w=q[(i+1)%q.length];return [0,.25,.5,.75,1].every(t=>{const a=[v[0]+(w[0]-v[0])*t,v[1]+(w[1]-v[1])*t];return pointInPoly(a,poly)&&pointToPolyEdgeDist(a,poly)>.1;});}))continue;
              maxScoop=Math.max(maxScoop,addAdaptiveFloorScoop(parts,q,floorY,p.scoop,Math.min(...q.map(v=>topAt(...v))),isPreview));
            }
          }
          if(p) {
            addLoop(outer);
            if(heart)for(let k=Math.abs(c+r)%2;k<6;k+=2){const a=[cx,cy],b=outer[k];const key=[a,b].map(v=>v.map(x=>x.toFixed(2)).join(',')).sort().join('|');edges.set(key,[a,b]);}
            continue;
          }
          for(const sector of sectors) {
            for(const tri of triangles) {
              const pts=clip(sector,tri);
              if(pts.length<3 || Math.abs(polySignedArea(pts))<1e-6) continue;
              const g=new THREE.ExtrudeGeometry(polyToShape(pts,false),{depth:1,bevelEnabled:false,curveSegments:1});
              const pos=g.attributes.position;
              for(let i=0;i<pos.count;i++) {
                const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
                pos.setXYZ(i,x,floorY-0.05+z*(Math.max(floorY+0.6,Number(topAt(x,y))||floorY+0.6)-floorY+0.05),-y);
              }
              pos.needsUpdate=true; g.computeVertexNormals(); parts.push(g); hit=true;
            }
          }
          if(hit) accepted++;
        }
        if(p) {
          for(const [a,b] of edges.values()) {
            const dx=b[0]-a[0],dy=b[1]-a[1], ts=[0,1];
            for(let j=0;j<clipPoly.length;j++){const u=clipPoly[j],v=clipPoly[(j+1)%clipPoly.length],ex=v[0]-u[0],ey=v[1]-u[1],det=dx*ey-dy*ex;if(Math.abs(det)<1e-9)continue;const qx=u[0]-a[0],qy=u[1]-a[1],t=(qx*ey-qy*ex)/det,f=(qx*dy-qy*dx)/det;if(t>0&&t<1&&f>=0&&f<=1)ts.push(t);}
            ts.sort((a,b)=>a-b);const at=t=>[a[0]+dx*t,a[1]+dy*t];
            for(let j=1;j<ts.length;j++){if(!pointInPoly(at((ts[j]+ts[j-1])/2),clipPoly))continue;const u=at(ts[j-1]),v=at(ts[j]);if(Math.hypot(v[0]-u[0],v[1]-u[1])<0.2)continue;const g=makeEdgeGeo(at(ts[j-1]-.25/Math.hypot(dx,dy)),at(ts[j]+.25/Math.hypot(dx,dy)));if(g){parts.push(g);accepted++;}}
          }
        }
        return {parts,count:accepted,radius,cellSize:radius*2,maxScoop};
      }

      for (const [a, b] of edges.values()) {
        const geo = makeEdgeGeo(a, b);
        if (geo) parts.push(geo);
      }
      return { parts, count: accepted, radius: chosenRadius, cellSize: chosenRadius * 2 };
    }

    // --- Build box, lid, knob geometries ---
    // Unwrap a contour wall, perforate in 2D, then fold each triangle at contour stations.
    function createContourPatternWall(layers, p, floor, isPreview, heightAt = () => p.h, partitions = [], cutterLayout = false) {
      const outer = ensureCCW(layers.outer); let inner = ensureCCW(layers.inner);
      if(p.shape==='heart') { const a=outer[0]; let k=0; for(let i=1;i<inner.length;i++) if(Math.hypot(inner[i][0]-a[0],inner[i][1]-a[1])<Math.hypot(inner[k][0]-a[0],inner[k][1]-a[1])) k=i; inner=inner.slice(k).concat(inner.slice(0,k)); }
      if(p.shape==='heart' && p.pattern==='solid') {
        const sh=polyToShape(outer,false); sh.holes.push(polyToShape(inner,true));
        const g=new THREE.ExtrudeGeometry(sh,{depth:1,bevelEnabled:false,curveSegments:1});
        const a=g.attributes.position; for(let k=0;k<a.count;k++){const x=a.getX(k),y=a.getY(k),t=a.getZ(k);a.setXYZ(k,x,floor+t*(heightAt(y)-floor),-y);} a.needsUpdate=true;g.computeVertexNormals();return g;
      }
      const metric = loop => { const a = [0]; for(let i=0;i<loop.length;i++) a.push(a[i]+Math.hypot(loop[(i+1)%loop.length][0]-loop[i][0],loop[(i+1)%loop.length][1]-loop[i][1])); const len=a.at(-1); return {len,t:a.map(x=>x/len)}; };
      const om=metric(outer), im=metric(inner);
      const sample=(loop,m,t)=>{let i=0;while(i<loop.length-1 && m.t[i+1]<t) i++; const f=(t-m.t[i])/(m.t[i+1]-m.t[i]);return loop[i].map((v,k)=>v+(loop[(i+1)%loop.length][k]-v)*f);};
      const regular=(p.shape==='hex'||p.shape==='star'||p.shape==='circle') && outer.length===inner.length;
      const ts=regular?om.t:[...new Set([...om.t,...im.t])].sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>1e-9);
      const os=ts.map(t=>sample(outer,om,t));
      const ins=regular?ts.map((t,i)=>inner[i%inner.length]):ts.map(t=>sample(inner,im,t));
      const L=om.len, cuts=ts.map(t=>t*L-L/2), pad=Math.max(FDM_BORDER_MM,p.patGap);
      const locate=x=>{let i=0;while(i<cuts.length-2&&x>cuts[i+1]+1e-8)i++;return i;};
      const interp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
      const pair=(x,i=locate(x))=>{const t=Math.max(0,Math.min(1,(x-cuts[i])/(cuts[i+1]-cuts[i])));return [interp(os[i],os[i+1],t),interp(ins[i],ins[i+1],t)];};
      const top=x=>{const [a,b]=pair(x);return Math.max(0.1,Math.min(heightAt(a[1],a[0]),heightAt(b[1],b[0]))-floor);};
      let zones=[];
      if(p.shape==='hex'||p.shape==='star'){const sides=p.shape==='hex'?6:10; const pitch=L/sides; for(let i=0;i<sides;i++){const a=-L/2+i*pitch; if(pitch>2*pad+6.2)zones.push([a+pad,a+pitch-pad]);}}
      else if(p.shape==='heart') zones.push([-L/2+pad,-pad],[pad,L/2-pad]);
      else if(p.shape==='box'){
        // Rounded corners and their inner faces must stay solid. Group collinear contour stations.
        let start=0,axis=null;
        const flush=end=>{if(axis!==null&&end-start>2*pad+5.4)zones.push([start+pad,end-pad]);};
        for(let j=0;j<os.length-1;j++){
          const dx=os[j+1][0]-os[j][0],dy=os[j+1][1]-os[j][1];
          const next=Math.abs(dx)<1e-5&&Math.abs(dy)>1e-8?'v':Math.abs(dy)<1e-5&&Math.abs(dx)>1e-8?'h':null;
          if(next!==axis){flush(cuts[j]);start=cuts[j];axis=next;}
        }
        flush(cuts.at(-1));
      }else zones.push([-L/2+pad,L/2-pad]);
      // Project actual partition vertices onto the inner wall and reserve local junction strips.
      const blocked=[]; const reach=Math.max(p.wall*1.5,p.divt)+2;
      for(const g of partitions){if(!g)continue;const a=g.attributes.position; if(!a)continue;
        const seen=new Set();for(let k=0;k<a.count;k++){const x=a.getX(k),y=-a.getZ(k),key=x.toFixed(2)+','+y.toFixed(2);if(seen.has(key))continue;seen.add(key);
          let best=Infinity,at=0;for(let j=0;j<ins.length-1;j++){const u=ins[j],v=ins[j+1],dx=v[0]-u[0],dy=v[1]-u[1],l=dx*dx+dy*dy;if(l<1e-12)continue;const t=Math.max(0,Math.min(1,((x-u[0])*dx+(y-u[1])*dy)/l));const d=Math.hypot(x-u[0]-t*dx,y-u[1]-t*dy);if(d<best){best=d;at=cuts[j]+t*(cuts[j+1]-cuts[j]);}}
          if(best<=reach){const r=p.divt/2+FDM_BORDER_MM;blocked.push([at-r,at+r]);if(at-r< -L/2)blocked.push([at-r+L,at+r+L]);if(at+r>L/2)blocked.push([at-r-L,at+r-L]);}
        }}
      // Mirror exclusions in the unwrapped layout; never keep only one member of a pair.
      const masks=(p.shape==='box'||p.boxStepRows>1?blocked:blocked.concat(blocked.map(([a,b])=>[-b,-a]))).sort((a,b)=>a[0]-b[0]);
      for(const [a,b] of masks) zones=zones.flatMap(([u,v])=>b<=u||a>=v?[[u,v]]:[[u,Math.min(v,a)],[Math.max(u,b),v]].filter(([x,y])=>y-x>5.4));
      if(p.shape!=='box'&&!(p.boxStepRows>1)) { const mirrored=zones.map(([a,b])=>[-b,-a]); zones=zones.flatMap(([a,b])=>mirrored.map(([c,d])=>[Math.max(a,c),Math.min(b,d)]).filter(([u,v])=>v-u>6.2)); }
      const h=p.h-floor, margin=Math.max(FDM_BORDER_MM,Math.min(10,h*.10));
      const contourGap=Math.max(FDM_RIB_MM,p.patGap)*Math.max(1,om.len/Math.max(1,im.len));
      const flat=createZonedPatternWall(L,h,1,p.pattern,p.pattern==='solid'?[]:zones,margin,h-margin,p.patSize,contourGap,isPreview,p.boxStepRows>1?top:null,true,cutterLayout,p.shape!=='box'&&!(p.boxStepRows>1));
      if(cutterLayout){
        return flat.holes.map(hole=>{
          const pts=hole.getPoints().map(v=>[v.x,v.y]);
          if(pts.length>1&&Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<1e-9)pts.pop();
          const lo=Math.min(...pts.map(v=>v[0])),hi=Math.max(...pts.map(v=>v[0])),cx=(lo+hi)/2;
          const origin=pair(cx)[0],a=pair(lo)[0],b=pair(hi)[0];
          const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
          if(len<1e-6)return null;
          const angle=Math.atan2(dy,dx);
          const samples=[lo,hi,cx,...cuts.filter(x=>x>lo&&x<hi)].flatMap(x=>pair(x));
          const depths=samples.map(v=>((v[0]-origin[0])*dy-(v[1]-origin[1])*dx)/len);
          return {pts:pts.map(v=>[v[0]-cx,v[1]]),angle:angle*180/Math.PI,origin,low:Math.min(...depths)-.6,high:Math.max(...depths)+.6};
        }).filter(Boolean);
      }
      const pos=flat.getAttribute('position'), out=[];
      // V6.39: deterministic intersections and Float32-aware triangle validation.
      const clip=(poly,x,sign)=>{const r=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length], da=sign*(a[0]-x),db=sign*(b[0]-x);if(da>=0)r.push(a);if((da>0&&db<0)||(da<0&&db>0)){const u=a[0]<b[0]?a:b,v=u===a?b:a;const q=interp(u,v,(x-u[0])/(v[0]-u[0]));q[0]=x;r.push(q);}}return r;};
      const map=(v,i)=>{const [a,b]=pair(v[0],i), q=interp(a,b,v[2]);const t=v[1]/Math.max(0.1,top(v[0]));return [q[0],floor+t*Math.max(0.1,heightAt(q[1])-floor),-q[1]].map(Math.fround);};
      const key=v=>v.map(x=>Math.round(x/0.00001)).join(',');
      for(let j=0;j<pos.count;j+=3){const tri=[0,1,2].map(k=>[pos.getX(j+k),pos.getY(j+k),pos.getZ(j+k)]);for(const v of tri){const k=locate(v[0]);for(const x of [cuts[k],cuts[k+1]])if(Math.abs(v[0]-x)<1e-5){v[0]=x;break;}}
        const lo=Math.min(...tri.map(v=>v[0])),hi=Math.max(...tri.map(v=>v[0]));
        if(hi-lo<1e-5 && (Math.abs(lo+L/2)<1e-4||Math.abs(lo-L/2)<1e-4))continue;
        let rest=tri;for(let i=locate(lo);i<=locate(hi)&&rest.length>=3;i++){const raw=clip(rest,cuts[i+1],-1);rest=clip(rest,cuts[i+1],1);const poly=raw.map(v=>map(v,i)).filter((v,k,a)=>key(v)!==key(a[(k+a.length-1)%a.length]));for(let k=1;k+1<poly.length;k++){const a=poly[0],b=poly[k],c=poly[k+1];const u=new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)),v=new THREE.Vector3().fromArray(c).sub(new THREE.Vector3().fromArray(a));if(new Set([a,b,c].map(key)).size===3&&u.cross(v).lengthSq()>1e-24)out.push(...a,...c,...b);}}
      }
      const holeCount=flat.userData.holeCount;flat.dispose(); const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out,3));g.computeVertexNormals();g.userData.holeCount=holeCount;return g;
    }

    function addAdaptiveFloorScoop(parts, loop, floor, requested, maxHeight, preview) {
      const b=polyBounds(loop), R=Math.max(0,Math.min(requested,maxHeight-floor-2,(b.x1-b.x0)*0.3,(b.y1-b.y0)*0.3));
      if(R<0.5)return 0;
      const clean=loop.filter((v,i)=>Math.hypot(v[0]-loop[(i+loop.length-1)%loop.length][0],v[1]-loop[(i+loop.length-1)%loop.length][1])>1e-7);
      if(clean.length<3)return 0;
      const poly=ensureCCW(clean), pos=[], base=floor-0.05;
      const level=poly.length>24?(preview?2:3):(preview?3:4), N=2**level;
      const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
      const top=p=>{const d=Math.min(R,pointToPolyEdgeDist(p,poly));return [p[0],floor+R-Math.sqrt(Math.max(0,R*R-(R-d)**2)), -p[1]];};
      const bot=p=>[p[0],base,-p[1]];
      const tri=(a,b,c)=>pos.push(...a,...b,...c);
      function split(a,b,c,n){if(n){const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);split(a,ab,ca,n-1);split(ab,b,bc,n-1);split(ca,bc,c,n-1);split(ab,bc,ca,n-1);return;}tri(top(a),top(b),top(c));tri(bot(c),bot(b),bot(a));}
      // Use a contour-aligned, rotationally/reflection symmetric mesh whenever
      // the cell has a visible kernel. No arbitrary Earcut diagonals in round cells.
      let area2=0,cx=0,cy=0;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],c=a[0]*b[1]-b[0]*a[1];area2+=c;cx+=(a[0]+b[0])*c;cy+=(a[1]+b[1])*c;}const center=Math.abs(area2)>1e-9?[cx/(3*area2),cy/(3*area2)]:poly[0];
      const kernel=poly.every((a,i)=>{const b=poly[(i+1)%poly.length];return (b[0]-a[0])*(center[1]-a[1])-(b[1]-a[1])*(center[0]-a[0])>1e-8;});
      if(kernel){
        const boundary=[];
        for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];for(let j=0;j<N;j++)boundary.push([a[0]+(b[0]-a[0])*j/N,a[1]+(b[1]-a[1])*j/N]);}
        const ring=(k)=>boundary.map(p=>{const t=1-(k/N)**2;return [center[0]+(p[0]-center[0])*t,center[1]+(p[1]-center[1])*t];});
        const face=(a,b,c)=>{tri(top(a),top(b),top(c));tri(bot(c),bot(b),bot(a));};
        let prev=boundary;
        for(let k=1;k<N;k++){const next=ring(k);for(let i=0;i<prev.length;i++){const j=(i+1)%prev.length;const m=[(prev[i][0]+prev[j][0]+next[i][0]+next[j][0])/4,(prev[i][1]+prev[j][1]+next[i][1]+next[j][1])/4];face(prev[i],prev[j],m);face(prev[j],next[j],m);face(next[j],next[i],m);face(next[i],prev[i],m);}prev=next;}
        for(let i=0;i<prev.length;i++)face(prev[i],prev[(i+1)%prev.length],center);
      }else{
        const faces=THREE.ShapeUtils.triangulateShape(poly.map(p=>new THREE.Vector2(...p)),[]);
        for(const f of faces){let [a,b,c]=f.map(i=>poly[i]);if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<0)[b,c]=[c,b];split(a,b,c,level);}
      }
      for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];for(let j=0;j<N;j++){const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];const u=at(j/N),v=at((j+1)/N);tri(bot(u),bot(v),top(v));tri(bot(u),top(v),top(u));}}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.computeVertexNormals();parts.push(g);return R;
    }

    function buildPlanterGeometry(p, isPreview) {
      const wall=Math.min(p.wall,p.w*.22,p.d*.22), floor=Math.min(p.floor,p.h-4);
      const layers=getExactShapeLayers(p.shape,p.w,p.d,p.rad,wall,LID_CLEARANCE_MM,LID_COLLAR_WALL_MM,isPreview?48:96);
      const outer=ensureCCW(layers.outer), inner=ensureCCW(layers.inner);
      let radius=0;
      // Base radius is independent of the vertical corner radius.
      // Same vertex correspondence at each rounded base ring.
      const inset=outer.map((v,i)=>{const a=outer[(i+outer.length-1)%outer.length],b=outer[(i+1)%outer.length];const u=[v[0]-a[0],v[1]-a[1]],w=[b[0]-v[0],b[1]-v[1]];const l=Math.hypot(...u)||1,m=Math.hypot(...w)||1;const n=[-u[1]/l,-w[1]/m],q=[u[0]/l,w[0]/m];const dot=1+n[0]*n[1]+q[0]*q[1];const k=1/Math.max(.5,dot);return [(n[0]+n[1])*k,(q[0]+q[1])*k];});
      const ringAt=r=>outer.map((v,i)=>[v[0]+r*inset[i][0],v[1]+r*inset[i][1]]);
      const validRing=ring=>polySignedArea(ring)>0 && ring.every((a,i)=>{const b=ring[(i+1)%ring.length],u=outer[i],v=outer[(i+1)%outer.length];if((b[0]-a[0])*(v[0]-u[0])+(b[1]-a[1])*(v[1]-u[1])<=0)return false;for(let j=i+2;j<ring.length;j++){if(i===0&&j===ring.length-1)continue;if(segIntersectProper(a,b,ring[j],ring[(j+1)%ring.length]))return false;}return true;});
      // Preserve the vertical rounding even where tight contour corners limit the inset.
      // A reduced horizontal inset creates an elliptical transition rather than disabling it.
      let insetRadius=radius;
      while(insetRadius>.05&&!validRing(ringAt(insetRadius)))insetRadius*=.8;
      // Tight rounded corners can collapse a parallel offset. Use a homothetic
      // transition instead, with a conservative displacement bounded by wall thickness.
      if(radius>0 && insetRadius<Math.min(radius,wall*.65)){
        const bb=polyBounds(outer), cx=(bb.x0+bb.x1)/2, cy=(bb.y0+bb.y1)/2;
        const extent=Math.max(...outer.map(v=>Math.hypot(v[0]-cx,v[1]-cy)),1);
        for(let i=0;i<outer.length;i++) inset[i]=[(cx-outer[i][0])/extent,(cy-outer[i][1])/extent];
        insetRadius=Math.min(radius,wall*.65);
        while(insetRadius>.05&&!validRing(ringAt(insetRadius)))insetRadius*=.8;
      }
      if(insetRadius<=.05){insetRadius=0;radius=0;}
      const bottom=ringAt(insetRadius);
      const bounds=polyBounds(inner), holes=[], centers=[];
      const hr=Math.min(3,Math.max(1.5,Math.min(p.w,p.d)/35)), pitch=Math.max(15,hr*4);
      const cx=(bounds.x0+bounds.x1)/2,cy=(bounds.y0+bounds.y1)/2;
      for(let j=-Math.floor((bounds.y1-bounds.y0)/2/pitch);j<=Math.floor((bounds.y1-bounds.y0)/2/pitch);j++)for(let i=-Math.floor((bounds.x1-bounds.x0)/2/pitch);i<=Math.floor((bounds.x1-bounds.x0)/2/pitch);i++){
        const c=[cx+i*pitch,cy+j*pitch];if([inner,bottom].every(poly=>pointInPoly(c,poly)&&pointToPolyEdgeDist(c,poly)>hr+2)){centers.push(c);holes.push(Array.from({length:24},(_,k)=>[c[0]+hr*Math.cos(k*Math.PI/12),c[1]+hr*Math.sin(k*Math.PI/12)]));}}
      const out=[], v=(a,y)=>[a[0],y,-a[1]], tri=(a,b,c)=>out.push(...a,...b,...c);
      const cap=(cont,hs,y,up)=>{const all=[cont,...hs].flat();const v2=a=>hs.length===1?new THREE.Vector2(a[0]-.173*a[1],a[1]+.173*a[0]):new THREE.Vector2(...a);const cv=cont.map(v2),hv=hs.map(h=>h.map(v2));for(const t of THREE.ShapeUtils.triangulateShape(cv,hv)){let [a,b,c]=t.map(i=>all[i]);const cc=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if((cc>0)!==up)[b,c]=[c,b];tri(v(a,y),v(b,y),v(c,y));}};
      const band=(a,ya,b,yb,reverse=false)=>{for(let i=0;i<a.length;i++){const j=(i+1)%a.length,A=v(a[i],ya),B=v(a[j],ya),C=v(b[j],yb),D=v(b[i],yb);if(reverse){tri(A,C,B);tri(A,D,C);}else{tri(A,B,C);tri(A,C,D);}}};
      cap(bottom,holes,0,false);cap(inner,holes,floor,true);
      let prev=bottom,py=0;for(let k=1;k<=12&&radius>0;k++){const t=k*Math.PI/24,off=insetRadius*(1-Math.sin(t)),y=radius*(1-Math.cos(t));const ring=outer.map((a,i)=>[a[0]+off*inset[i][0],a[1]+off*inset[i][1]]);band(prev,py,ring,y);prev=ring;py=y;}
      band(prev,py,outer,p.h);band(inner,floor,inner,p.h,true);cap(outer,[inner],p.h,true);for(const h of holes)band(h,0,h,floor,true);
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(out,3));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
      return {geometry,layers,floor,divH:0,maxScoop:radius,baseInset:insetRadius,cellWInfo:p.w-2*wall,cellDInfo:p.d-2*wall,activeCols:1,activeRows:1,innerW:p.w-2*wall,innerD:p.d-2*wall,guardMsgs:[...(insetRadius<radius-.05?[`Zaokrąglenie eliptyczne: poziomo ${insetRadius.toFixed(2)} mm, pionowo ${radius.toFixed(2)} mm.`]:[]),`Doniczka: ${holes.length} otworów odpływowych Ø${(hr*2).toFixed(1)} mm.`],patBlockedReason:''};
    }
    // Continuous perforated shell: use the actual wall boundary at floor height.
    function buildClosedPatternShell(p,layers,floor,divH,isPreview,partitions=[]){
      const wallGeo=createContourPatternWall(layers,p,floor,isPreview,()=>p.h,partitions), holeCount=wallGeo.userData.holeCount, a=wallGeo.attributes.position, out=[], edges=new Map(), pts=new Map();
      const key=v=>v.map(x=>Math.round(x/0.00001)).join(',');
      const tri=(a,b,c)=>out.push(...a,...b,...c);
      for(let i=0;i<a.count;i+=3){const t=[0,1,2].map(j=>[a.getX(i+j),a.getY(i+j),a.getZ(i+j)]);if(t.every(v=>Math.abs(v[1]-floor)<1e-5))continue;tri(...t);for(let j=0;j<3;j++){const u=t[j],v=t[(j+1)%3];if(Math.abs(u[1]-floor)>1e-5||Math.abs(v[1]-floor)>1e-5)continue;const x=key(u),y=key(v),k=x<y?x+'|'+y:y+'|'+x;pts.set(x,u);pts.set(y,v);if(edges.has(k))edges.delete(k);else edges.set(k,[x,y]);}}
      wallGeo.dispose();const next=new Map();for(const [x,y] of edges.values()){if(next.has(x))return null;next.set(x,y);}const loops=[];while(next.size){const start=next.keys().next().value,loop=[];let k=start;do{if(!next.has(k))return null;loop.push(pts.get(k));const n=next.get(k);next.delete(k);k=n;}while(k!==start);loops.push(loop);}
      if(loops.length!==2)return null;const area=l=>polySignedArea(l.map(v=>[v[0],-v[2]]));loops.sort((a,b)=>Math.abs(area(b))-Math.abs(area(a)));const [outer,inner]=loops;
      const bottom=v=>[v[0],0,v[2]];
      // Cap triangles must oppose the existing directed boundary.
      function cap(loop,y,reverse){const f=THREE.ShapeUtils.triangulateShape(loop.map(v=>new THREE.Vector2(v[0],-v[2])),[]);for(const face of f){let [a,b,c]=face.map(i=>loop[i]);const sign=(b[0]-a[0])*(-c[2]+a[2])-(-b[2]+a[2])*(c[0]-a[0]);if((sign>0)!==reverse)[b,c]=[c,b];tri([a[0],y,a[2]],[b[0],y,b[2]],[c[0],y,c[2]]);}}
      for(let i=0;i<outer.length;i++){const a=outer[i],b=outer[(i+1)%outer.length];tri(b,a,bottom(a));tri(b,bottom(a),bottom(b));}
      cap(outer,0,area(outer)<0);cap(inner,floor,area(inner)<0);
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(out,3));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();const r=auditProductionMesh(geometry);if(r.boundary||r.nonManifold||r.winding||r.degenerate||r.duplicate){console.warn('Pattern shell validation',r);geometry.dispose();return null;}
      return {geometry,layers,floor,divH,maxScoop:0,cellWInfo:p.w-2*p.wall,cellDInfo:p.d-2*p.wall,activeCols:1,activeRows:1,innerW:p.w-2*p.wall,innerD:p.d-2*p.wall,guardMsgs:[],patBlockedReason:holeCount===0?'Brak miejsca na otwory przy obecnych wymiarach. Zmniejsz rozmiar wzoru lub zwiększ wysokość.':''};
    }
    // Obrót pomocniczy tylko do triangulacji pierścienia zapobiega współliniowości mostka z bokiem otworu.
    function buildClosedPlainBox(p, layers, floor, divH, isPreview) {
      const outer=ensureCCW(layers.outer), inner=ensureCCW(layers.inner), out=[];
      const v=(a,y)=>[a[0],y,-a[1]], tri=(a,b,c)=>out.push(...a,...b,...c);
      const cap=(cont,holes,y,up)=>{const cv=a=>holes.length===1?new THREE.Vector2(a[0]-.173*a[1],a[1]+.173*a[0]):new THREE.Vector2(...a);const all=[cont,...holes].flat();for(const f of THREE.ShapeUtils.triangulateShape(cont.map(cv),holes.map(h=>h.map(cv)))){let [a,b,c]=f.map(i=>all[i]);if((((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>0)!==up)[b,c]=[c,b];tri(v(a,y),v(b,y),v(c,y));}};
      const band=(loop,lo,hi,reverse)=>{for(let i=0;i<loop.length;i++){const j=(i+1)%loop.length,A=v(loop[i],lo),B=v(loop[j],lo),C=v(loop[j],hi),D=v(loop[i],hi);if(reverse){tri(A,C,B);tri(A,D,C);}else{tri(A,B,C);tri(A,C,D);}}};
      cap(outer,[],0,false);band(outer,0,p.h,false);cap(outer,[inner],p.h,true);
      const b=polyBounds(inner), R=Math.max(0,Math.min(p.scoop,p.h-floor-2-(p.hasLid?p.lidLip:0),(b.x1-b.x0)*.3,(b.y1-b.y0)*.3));
      if(R<.5){cap(inner,[],floor,true);band(inner,floor,p.h,true);}
      else {
        const N= isPreview?4:8, center=[(b.x0+b.x1)/2,(b.y0+b.y1)/2], boundary=[];
        for(let i=0;i<inner.length;i++){const a=inner[i],b=inner[(i+1)%inner.length];for(let j=0;j<N;j++)boundary.push(a.map((x,k)=>x+(b[k]-x)*j/N));}
        const top=a=>{const dist=pointToPolyEdgeDist(a,inner),d=dist<1e-8?0:Math.min(R,dist);return v(a,floor+R-Math.sqrt(Math.max(0,R*R-(R-d)**2)));};
        let prev=boundary;for(let k=1;k<N;k++){const t=1-(k/N)**2,next=boundary.map(a=>a.map((x,j)=>center[j]+(x-center[j])*t));for(let i=0;i<prev.length;i++){const j=(i+1)%prev.length;tri(top(prev[i]),top(prev[j]),top(next[j]));tri(top(prev[i]),top(next[j]),top(next[i]));}prev=next;}
        for(let i=0;i<prev.length;i++)tri(top(prev[i]),top(prev[(i+1)%prev.length]),top(center));
        for(let i=0;i<inner.length;i++){const A=v(inner[i],p.h),B=v(inner[(i+1)%inner.length],p.h);for(let j=0;j<N;j++){const u=boundary[i*N+j],w=boundary[(i*N+j+1)%boundary.length];tri(A,top(w),top(u));}tri(A,B,top(boundary[((i+1)*N)%boundary.length]));}
      }
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(out,3));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
      return {geometry,layers,floor,divH,maxScoop:R<.5?0:R,cellWInfo:p.w-2*p.wall,cellDInfo:p.d-2*p.wall,activeCols:1,activeRows:1,innerW:p.w-2*p.wall,innerD:p.d-2*p.wall,guardMsgs:[],patBlockedReason:''};
    }

    function buildClosedHoneycomb(p,layers,floor,divH,isPreview){
      const outer=ensureCCW(layers.outer), inner=ensureCCW(layers.inner), bb=polyBounds(inner), out=[];
      const R=Math.max(p.divMode==="hearts"?12.5:10.5,Math.min(30,(Number(p.divPatternSize)||36)/2),p.divt/Math.sqrt(3)+2), r=R-p.divt/Math.sqrt(3);
      const key=a=>a.map(x=>Math.round(x*1e7)).join(','), cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const tris=THREE.ShapeUtils.triangulateShape(inner.map(a=>new THREE.Vector2(...a)),[]).map(f=>ensureCCW(f.map(i=>inner[i])));
      const clip=(s,t)=>{for(let k=0;k<t.length&&s.length;k++){const a=t[k],b=t[(k+1)%t.length],q=[];for(let i=0;i<s.length;i++){const u=s[i],v=s[(i+1)%s.length],d=cross(a,b,u),e=cross(a,b,v);if(d>=-1e-9)q.push(u);if((d>=-1e-9)!==(e>=-1e-9)){const f=d/(d-e);q.push([u[0]+f*(v[0]-u[0]),u[1]+f*(v[1]-u[1])]);}}s=q.filter((a,i)=>key(a)!==key(q[(i+q.length-1)%q.length]));}return s;};
      const holes=[]; const px=1.5*R,py=Math.sqrt(3)*R,cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2;
      const cells=[]; let activeCols=1,activeRows=1,cellW=2*r,cellD=2*r;
      if(p.divMode==='grid'||p.divMode==='custom'){
        const w=bb.x1-bb.x0,d=bb.y1-bb.y0, min=p.divMode==='custom'?4:MIN_CELL_MM;
        activeCols=Math.max(1,Math.min(p.cols,Math.floor((w+p.divt)/(min+p.divt))));activeRows=Math.max(1,Math.min(p.rows,Math.floor((d+p.divt)/(min+p.divt))));
        if(p.shape==='star'&&p.w<110&&p.divMode==='grid')activeCols=activeRows=1;
        const cuts=(n,lo,span,custom)=>[lo,...(p.divMode==='custom'?clampCustomSplitsForSpan((custom||[]).slice(0,n-1),span):Array.from({length:n-1},(_,i)=>100*(i+1)/n)).map(t=>lo+span*t/100),lo+span];
        const xx=cuts(activeCols,bb.x0,w,p.customX), yy=cuts(activeRows,bb.y0,d,p.customY);
        cellW=Infinity;cellD=Infinity;
        for(let i=0;i<xx.length-1;i++)for(let j=0;j<yy.length-1;j++){const a=xx[i]+(i?p.divt/2:0),b=xx[i+1]-(i+1<xx.length-1?p.divt/2:0),c=yy[j]+(j?p.divt/2:0),d=yy[j+1]-(j+1<yy.length-1?p.divt/2:0);if(b>a&&d>c){cells.push([[a,c],[b,c],[b,d],[a,d]]);cellW=Math.min(cellW,b-a);cellD=Math.min(cellD,d-c);}}
      }else{
      for(let c=-Math.ceil((bb.x1-bb.x0)/px/2)-2;c<=Math.ceil((bb.x1-bb.x0)/px/2)+2;c++)for(let j=-Math.ceil((bb.y1-bb.y0)/py/2)-2;j<=Math.ceil((bb.y1-bb.y0)/py/2)+2;j++){
        const x=cx+c*px,y=cy+(j+Math.abs(c)%2/2)*py;
        if(p.divMode==='hearts'){for(let k=Math.abs(c+j)%2;k<6;k+=2){const q=[[x,y],...Array.from({length:3},(_,i)=>[x+R*Math.cos((k+i)*Math.PI/3),y+R*Math.sin((k+i)*Math.PI/3)])];const h=offsetPolySafe(ensureCCW(q),p.divt/2);if(h.length>=3)cells.push(ensureCCW(h));}}
        else cells.push(Array.from({length:6},(_,k)=>[x+r*Math.cos(k*Math.PI/3),y+r*Math.sin(k*Math.PI/3)]));
      }}
      for(const cell of cells){const edges=new Map();
        for(const t of tris){const q=clip(cell,t);if(q.length<3||Math.abs(polySignedArea(q))<1e-8)continue;for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length],ka=key(a),kb=key(b);if(ka===kb)continue;if(edges.has(kb+'|'+ka))edges.delete(kb+'|'+ka);else edges.set(ka+'|'+kb,[a,b]);}}
        while(edges.size){const [id,e]=edges.entries().next().value;edges.delete(id);const loop=[e[0]];let end=e[1];while(key(end)!==key(loop[0])){loop.push(end);const next=[...edges].find(([k,v])=>key(v[0])===key(end));if(!next)return null;edges.delete(next[0]);end=next[1][1];}if(loop.length>=3&&Math.abs(polySignedArea(loop))>1e-7)holes.push(ensureCCW(loop));}
      }
      const y=floor+divH, full=Math.abs(y-p.h)<1e-6;
      const v=(a,h)=>[a[0],h,-a[1]], tri=(a,b,c)=>out.push(...a,...b,...c);
      const on=(a,b,q)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=((q[0]-a[0])*dx+(q[1]-a[1])*dy)/l;return t>1e-8&&t<1-1e-8&&Math.abs(cross(a,b,q))<1e-7*Math.sqrt(l)?t:null;};
      const points=[...outer,...inner,...holes.flat()];
      const split=(a,b)=>[a,...points.map(q=>[on(a,b,q),q]).filter(z=>z[0]!==null).sort((a,b)=>a[0]-b[0]).map(z=>z[1])].filter((q,i,arr)=>!i||key(q)!==key(arr[i-1]));
      const cap=(cont,hs,h,up, surface=null)=>{const all=[cont,...hs].flat();for(const f of THREE.ShapeUtils.triangulateShape(cont.map(a=>new THREE.Vector2(...a)),hs.map(q=>q.map(a=>new THREE.Vector2(...a))))){let [a,b,c]=f.map(i=>all[i]);if(Math.abs(cross(a,b,c))<1e-10)continue;if((cross(a,b,c)>0)!==up)[b,c]=[c,b];const q=[...split(a,b),...split(b,c),...split(c,a)];const emit=(a,b,c,depth=0)=>{if(!surface){tri(v(a,h),v(b,h),v(c,h));return;}if(depth>=3){tri(v(a,surface(a)),v(b,surface(b)),v(c,surface(c)));return;}const m=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];emit(a,b,m,depth+1);emit(b,c,m,depth+1);emit(c,a,m,depth+1);};if(q.length===3)emit(a,b,c);else{const m=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];for(let i=0;i<q.length;i++)emit(m,q[i],q[(i+1)%q.length]);}}};
      const band=(loop,lo,hi,rev)=>{for(let i=0;i<loop.length;i++){const q=[...split(loop[i],loop[(i+1)%loop.length]),loop[(i+1)%loop.length]];for(let j=0;j+1<q.length;j++){const A=v(q[j],lo),B=v(q[j+1],lo),C=v(q[j+1],hi),D=v(q[j],hi);if(rev){tri(A,C,B);tri(A,D,C);}else{tri(A,B,C);tri(A,C,D);}}}};
      cap(outer,[],0,false);band(outer,0,p.h,false);
      if(full)cap(outer,holes,p.h,true);else{cap(outer,[inner],p.h,true);band(inner,y,p.h,true);const edges=new Map();const add=(loop,rev)=>{const a=rev?loop.slice().reverse():loop;for(let i=0;i<a.length;i++){const q=[...split(a[i],a[(i+1)%a.length]),a[(i+1)%a.length]];for(let j=0;j+1<q.length;j++){const u=q[j],w=q[j+1],k=key(u)+'|'+key(w),r=key(w)+'|'+key(u);if(edges.has(r))edges.delete(r);else edges.set(k,[u,w]);}}};add(inner,false);for(const q of holes)add(q,true);const loops=[];while(edges.size){const [k,e]=edges.entries().next().value;edges.delete(k);const q=[e[0]];let end=e[1];while(key(end)!==key(q[0])){q.push(end);const n=[...edges].find(([k,v])=>key(v[0])===key(end));if(!n)return null;edges.delete(n[0]);end=n[1][1];}loops.push(q);}for(const q of loops.filter(q=>polySignedArea(q)>0))cap(q,loops.filter(w=>polySignedArea(w)<0&&pointInPoly(w[0],q)),y,true);}
      let maxScoop=0;
      for(const q of holes){const bb=polyBounds(q),R=Math.max(0,Math.min(Number(p.scoop)||0,divH-1,(bb.x1-bb.x0)*.25,(bb.y1-bb.y0)*.25));
        if(R<.5){cap(q,[],floor,true);band(q,floor,y,true);continue;}
        const surface=a=>{const d=Math.min(R,pointToPolyEdgeDist(a,q));return floor+R-Math.sqrt(Math.max(0,R*R-(R-d)**2));};
        cap(q,[],floor,true,surface);band(q,floor+R,y,true);maxScoop=Math.max(maxScoop,R);
      }
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(out,3));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
      const audit=auditProductionMesh(geometry);if(audit.boundary||audit.nonManifold||audit.duplicate||audit.degenerate||audit.winding){geometry.dispose();return null;}
      return {geometry,layers,floor,divH,maxScoop,cellWInfo:cellW,cellDInfo:cellD,activeCols,activeRows,innerW:bb.x1-bb.x0,innerD:bb.y1-bb.y0,guardMsgs:[],patBlockedReason:''};
    }

    function profileAngleData(p, bounds, floor){
      const angle=Number(p.profileAngle);
      if(!(angle>=5&&angle<=85))return null;
      const lo=bounds.y0, hi=bounds.y1, span=p.h-floor, slope=Math.tan(angle*Math.PI/180);
      const minHeight=floor+Math.min(span,Math.max(2,span*.05));
      // One sloped plane from the front towards the rear, limited by the original top.
      // Anchor the front to a safe minimum, or leave it higher if the plane spans the full depth.
      const run=Math.min((hi-lo)/(p.doubleCut?2:1),(p.h-minHeight)/slope,(p.cutDrop||p.h)/slope);
      const frontHeight=p.h-slope*run;
      const peakHeight=Math.min(p.h,frontHeight+slope*run);
      const heightAt=y=>Math.min(p.h,frontHeight+slope*Math.max(0,p.doubleCut?Math.min(y-lo,hi-y):y-lo));
      return {angle,lo,hi,run,frontHeight,peakHeight,heightAt};
    }
    function clipAngledProfile(flat,p,data){
      if(!CSG)throw Error('Profil kątowy wymaga działającego silnika WebAssembly.');
      const owned=[],keep=m=>{owned.push(m);return m;};
      try{
        const {lo,hi,run,frontHeight,peakHeight}=data;
        const roof=p.doubleCut?[[lo-1,-1],[hi+1,-1],[hi+1,frontHeight],[hi,frontHeight],[hi-run,peakHeight]]:[[lo-1,-1],[hi+1,-1],[hi+1,p.h+.01],[hi,p.h]];
        if(p.doubleCut ? hi-run-(lo+run)>1e-7 : lo+run<hi-1e-8)roof.push([lo+run,peakHeight]);
        roof.push([lo,frontHeight],[lo-1,frontHeight]);
        const prism=keep(keep(keep(keep(new CSG.CrossSection([ensureCCW(roof)])).extrude(p.w+4)).rotate([0,90,0])).translate([-p.w/2-2,0,0]));
        const body=solidFromGeometry(flat.geometry,keep);
        const geometry=checkedCSGGeometry(keep(body.intersect(prism)),keep);
        flat.geometry.dispose();flat.geometry=geometry;
        if(p.pattern!=='solid'||p.dividerPattern!=='solid')flat.guardMsgs.push('Profil kątowy: otwory przy górnej krawędzi mogą zostać przycięte.');
        return flat;
      }catch(error){flat.geometry.dispose();throw error;}
      finally{for(const m of owned.reverse())m.delete();}
    }
    function perforateProfileSolid(flat,p,scale,isPreview){
      const useOuter=p.pattern!=='solid', useDiv=p.divMode!=='none'&&p.dividerPattern!=='solid';
      if(!useOuter&&!useDiv)return flat;
      if(!CSG)throw Error('Profil z otworami wymaga WebAssembly.');
      const floor=flat.floor, inner=flat.layers.inner, bb=polyBounds(inner);
      const segments=[];
      const pad=Math.max(FDM_BORDER_MM,p.patGap);
      const xCuts=(p.divMode==='custom'?clampCustomSplitsForSpan(p.customX.slice(0,Math.max(0,flat.activeCols-1)),bb.x1-bb.x0):Array.from({length:Math.max(0,flat.activeCols-1)},(_,i)=>100*(i+1)/flat.activeCols)).map(t=>bb.x0+(bb.x1-bb.x0)*t/100);
      const yCuts=(p.divMode==='custom'?clampCustomSplitsForSpan(p.customY.slice(0,Math.max(0,flat.activeRows-1)),bb.y1-bb.y0):Array.from({length:Math.max(0,flat.activeRows-1)},(_,i)=>100*(i+1)/flat.activeRows)).map(t=>bb.y0+(bb.y1-bb.y0)*t/100);
      if(p.divMode==='grid'||p.divMode==='custom'){
        for(const x of xCuts)for(const [a,b] of clipLineToPoly(inner,true,x))if(b-a>=MIN_CELL_MM*.65)segments.push({a:[x,a],b:[x,b],joins:yCuts.map(y=>y-a)});
        for(const y of yCuts)for(const [a,b] of clipLineToPoly(inner,false,y))if(b-a>=MIN_CELL_MM*.65)segments.push({a:[a,y],b:[b,y],joins:xCuts.map(x=>x-a)});
      }else if(p.divMode==='honeycomb'||p.divMode==='hearts'){
        makeAdaptiveCellPartitions(inner,p.divMode,p.divPatternSize,p.divt,floor,()=>floor+flat.divH,isPreview,inner,{...p,scoop:0,_collectEdges:(a,b)=>segments.push({a,b,joins:[]})});
      }else if(p.divMode==='radial'){
        const minRay=Math.min(...Array.from({length:20},(_,i)=>clipRayToPoly(inner,i*Math.PI/10)));
        const start=flat.useCenterRing?Math.min(18,Math.max(10,minRay*.44))+p.divt:Math.max(2,p.divt*1.15)+p.divt/Math.sin(Math.PI/p.radialCount);
        for(let i=0;i<p.radialCount;i++){
          const a=Math.PI/2+(p.shape==='star'&&p.radialCount===5?Math.PI/5:0)+i*2*Math.PI/p.radialCount;
          const end=clipRayToPoly(inner,a),at=r=>[r*Math.cos(a),r*Math.sin(a)];
          if(end>start&&end*.65*2*Math.PI/p.radialCount>=MIN_CELL_MM*.6)segments.push({a:at(start),b:at(end),joins:[]});
        }
      }
      const owned=[],keep=m=>{owned.push(m);return m;};
      const cutters=[],partitionEnds=[];
      const newCutter=(pts,angle,origin,low,high)=>{
        const cs=keep(new CSG.CrossSection([ensureCCW(pts)]));
        const e=keep(cs.extrude(high-low));
        const t=keep(e.translate([0,0,low]));
        const r=keep(t.rotate([0,angle,0]));
        cutters.push(keep(r.translate([origin[0],floor,-origin[1]])));
      };
      try{
        if(useOuter){
          // Reserve physical junctions. Only endpoint coordinates are needed by the contour projection.
          const positions=[];
          for(const {a,b} of segments)for(const pt of [a,b])positions.push(pt[0],floor,-pt[1]);
          if(positions.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));partitionEnds.push(g);}
          const layout=createContourPatternWall(flat.layers,p,floor,isPreview,(y,x)=>floor+(p.h-floor)*scale(x,-y),partitionEnds,true);
          for(const c of layout)newCutter(c.pts,c.angle,c.origin,c.low,c.high);
          if(!layout.length)flat.patBlockedReason='Brak miejsca na wzór boków przy zachowaniu pełnych krawędzi i aktualnym profilu.';
        }
        let divHoleCount=0;
        if(useDiv){
          for(const {a,b,joins} of segments){
            const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
            if(len<2*pad+5.4)continue;
            const ux=dx/len,uy=dy/len,cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2;
            let zones=[[-len/2+pad,len/2-pad]];
            for(const q of joins){const mid=q-len/2,r=p.divt/2+pad;zones=zones.flatMap(([l,h])=>mid+r<=l||mid-r>=h?[[l,h]]:[[l,Math.min(h,mid-r)],[Math.max(l,mid+r),h]].filter(([u,v])=>v-u>=5.4));}
            const topAt=x=>Math.min(...[-p.divt/2,0,p.divt/2].map(n=>{
              const X=cx+ux*x+uy*n,Y=cy+uy*x-ux*n;
              let h=flat.divH;
              if(flat.bladeHeightAt)h=Math.min(h,flat.bladeHeightAt(X,Y));
              if(p.divh>100&&pointToPolyEdgeDist([X,Y],inner)<5+pad)h=Math.min(h,p.h-floor);
              return h*scale(X,-Y);
            }));
            const shape=createZonedPatternWall(len,flat.divH,p.divt,p.dividerPattern,zones,pad,flat.divH-pad,p.patSize,p.patGap,isPreview,topAt,false,true);
            for(const hole of shape.holes){
              const pts=hole.getPoints().map(v=>[v.x,v.y]);
              if(pts.length>1&&Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<1e-9)pts.pop();
              if(pts.length<3)continue;
              newCutter(pts,Math.atan2(dy,dx)*180/Math.PI,[cx,cy],-p.divt/2-.6,p.divt/2+.6);divHoleCount++;
            }
          }
          if(!divHoleCount)flat.guardMsgs.push('Przegrody: brak miejsca na otwory z zachowaniem mocnych połączeń i pełnych krawędzi.');
        }
        if(!cutters.length)return flat;
        flat.geometry=finalizePrintMesh(flat.geometry,false);
        const body=solidFromGeometry(flat.geometry,keep);
        if(body.status()!=='NoError'||body.isEmpty())throw Error('Kontrola siatki profilu przed perforacją: '+body.status());
        const result=keep(body.subtract(keep(CSG.Manifold.union(cutters))));
        const g=checkedCSGGeometry(result,keep);
        flat.geometry.dispose();flat.geometry=g;

        return flat;
      }finally{for(const g of partitionEnds)g.dispose();for(const m of owned.reverse())m.delete();}
    }
    function raiseDividers(p,preview){
      const base=buildBinGeometry({...p,divh:100,effDivH:p.h,availDivH:p.h-p.floor},preview);
      const extra=Math.min(260-p.h,(p.h-p.floor)*(p.divh/100-1));
      if(extra<=0)return base;
      const owned=[],keep=m=>{owned.push(m);return m};
      try{
        const body=keep(solidFromGeometry(base.geometry,keep).rotate([90,0,0]));
        const inner=keep(new CSG.CrossSection([ensureCCW(base.layers.inner.map(a=>a.map(Math.fround)))]));
        const section=keep(keep(body.slice(p.h-.6)).intersect(keep(inner.offset(-.04))));
        if(section.isEmpty())return base;
        const radius=Math.min(5,extra,.095*Math.min(p.w,p.d));
        const ext=keep(keep(section.extrude(extra+.3)).translate([0,0,p.h-.3]));
        const count=preview?5:10;
        const limit=keep(keep(inner.extrude(count+1,count)).warp(v=>{
          const i=Math.round(v[2]);
          if(!i){v[2]=p.h-.4;return}
          const a=Math.PI*.5*(i-1)/count, inset=radius*(1-Math.cos(a));
          v[0]*=1-2*inset/(p.w-2*p.wall);v[1]*=1-2*inset/(p.d-2*p.wall);
          v[2]=p.h+extra-radius+radius*Math.sin(a);
        }));
        const rounded=p._bladeBase?ext:keep(ext.intersect(limit));
        const result=keep(keep(body.add(rounded)).rotate([-90,0,0]));
        const g=checkedCSGGeometry(result,keep);base.geometry.dispose();base.geometry=g;base.divH+=extra;return base;
      }catch(e){base.geometry.dispose();throw e}
      finally{for(const m of owned.reverse())m.delete()}
    }

    // Shape-preserving Hermite interpolation on equally spaced control points.
    function smoothHeight(a,t){
      const last=a.length-1;
      // Symmetric valleys and crowns use one continuous quadratic arc.
      if(last===3&&a[0]===a[3]&&a[1]===a[2]&&a[0]!==a[1]){
        const mid=Math.max(15,Math.min(100,a[1]+(a[1]-a[0])/8));
        const u=Math.max(-1,Math.min(1,2*t-1));
        return mid+(a[0]-mid)*u*u;
      }
      if(last<1)return a[0]??100;
      const u=Math.min(1,Math.max(0,t))*last,i=Math.min(last-1,Math.floor(u)),f=u-i;
      const slope=k=>{
        if(last===1)return a[1]-a[0];
        if(!k||k===last){
          const d=k?1:-1,first=(a[k]-a[k-d])*d,next=(a[k-d]-a[k-2*d])*d;
          const m=(3*first-next)/2;
          return m*first<=0?0:Math.sign(m)*Math.min(Math.abs(m),3*Math.abs(first));
        }
        const l=a[k]-a[k-1],r=a[k+1]-a[k];
        return l*r>0?2*l*r/(l+r):0;
      };
      return a[i]+(a[i+1]-a[i])*f*f*(3-2*f)+f*(1-f)*((1-f)*slope(i)-f*slope(i+1));
    }
    function bladeProfile(p,preview){
      const mode=p.bladeLength||(p.bladeDepth<0?2:1), valley=mode===6, neck=mode===5;
      const base=buildBinGeometry({...p,_bladeBase:true,...(valley?{divh:100}: {})},preview);
      const top=base.floor+base.divH,anchor=base.floor;
      const fraction=Math.min(1,Math.abs(p.bladeDepth)/100);
      const depth=valley?base.divH*(1-p.divh/100):p.divh>100&&!neck?top-p.h:
        Math.min(base.divH-1.6,(neck?top-p.h:0)+Math.min(base.divH,p.h-anchor)*.68*fraction);
      const inset=Math.min(p.w,p.d)*.28*fraction;
      const grid=p.shape==='box'&&['grid','custom'].includes(p.divMode);
      if(depth<.05||inset<.05)return base;
      // Normalized horizontal inset and height for each quarter ellipse.
      function arc(u){
        const a=u*Math.PI/2;
        if(valley)return [1-.992*Math.sin(a),1-Math.cos(a)];
        if(neck){
          if(u<.4)return [.65*Math.sin(a/.4),.32*(1-Math.cos(a/.4))];
          if(u<=.6)return [.65,.32+1.8*(u-.4)];
          const v=(u-.6)*Math.PI/.8;
          return [.65+.35*(1-Math.cos(v)),.68+.32*Math.sin(v)];
        }
        return mode===2||mode===4?[1-Math.cos(a),Math.sin(a)]:[Math.sin(a),1-Math.cos(a)];
      }
      const owned=[],keep=m=>{owned.push(m);return m};
      try{
        const body=keep(solidFromGeometry(base.geometry,keep).rotate([90,0,0]));
        const inner=keep(new CSG.CrossSection([ensureCCW(base.layers.inner.map(a=>a.map(Math.fround)))]));
        const n=p._arcSamples||(preview?14:Math.min(64,Math.max(24,Math.ceil(4*Math.sqrt(depth))))), start=top-depth;
        const b=polyBounds(base.layers.inner), cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2;
        const spans=(axis,count,custom)=>{
          const lo=axis===0?b.x0:b.y0, hi=axis===0?b.x1:b.y1;
          const cuts=p.divMode==='custom'?clampCustomSplitsForSpan((custom||[]).slice(0,count-1),hi-lo):Array.from({length:Math.max(0,count-1)},(_,i)=>100*(i+1)/count);
          return cuts.length?[Math.max(0,(hi-lo)*cuts[0]/100-p.divt/2),Math.max(0,(hi-lo)*(1-cuts.at(-1)/100)-p.divt/2)]:[(hi-lo)/2-p.divt/2,(hi-lo)/2-p.divt/2];
        };
        const sx=spans(0,base.activeCols,p.customX),sy=spans(1,base.activeRows,p.customY);
        const limit=keep(keep(inner.extrude(n+2,n+1)).warp(v=>{
          // Sample the arc by parameter, including the near-horizontal tangent at the top.
          const u=Math.max(0,Math.min(1,v[2]/(n+1)));
          const [profile,t]=arc(u);
          const q=inset*profile;
          if(grid){const f=.96*fraction*profile;const u=(v[0]-b.x0)/(b.x1-b.x0),w=(v[1]-b.y0)/(b.y1-b.y0);v[0]+=f*(sx[0]*(1-u)-sx[1]*u);v[1]+=f*(sy[0]*(1-w)-sy[1]*w);}else{v[0]=cx+(v[0]-cx)*Math.max(.05,1-2*q/(b.x1-b.x0));v[1]=cy+(v[1]-cy)*Math.max(.05,1-2*q/(b.y1-b.y0));}v[2]=v[2]>n+1.5?top+.15:start+t*depth;
        }));
        const band=keep(keep(inner.extrude(depth+.05)).translate([0,0,start]));
        const cutter=valley?limit:keep(band.subtract(limit));
        base.bladeRoot=start-anchor;
        base.bladeHeightAt=(x,y)=>{
          let a=0,bMax=1;
          const dx=b.x1-b.x0,dy=b.y1-b.y0;
          for(let k=0;k<9;k++){
            const t=(a+bMax)/2,f=.96*fraction*t,q=inset*t;
            const X=grid?b.x0+(x-b.x0-f*sx[0])/(1-f*(sx[0]+sx[1])/dx):cx+(x-cx)/Math.max(.05,1-2*q/dx);
            const Y=grid?b.y0+(y-b.y0-f*sy[0])/(1-f*(sy[0]+sy[1])/dy):cy+(y-cy)/Math.max(.05,1-2*q/dy);
            if(pointInPoly([X,Y],base.layers.inner))a=t;else bMax=t;
          }
          let lo=0,hi=1;
          for(let k=0;k<14;k++){
            const mid=(lo+hi)/2;
            if((arc(mid)[0]<a)!==valley)lo=mid;else hi=mid;
          }
          return start-anchor+depth*arc(lo)[1];
        };
        const result=keep(keep(body.subtract(cutter)).rotate([-90,0,0]));
        const g=finalizePrintMesh(checkedCSGGeometry(result,keep));base.geometry.dispose();base.geometry=g;return base;
      }catch(e){
        base.geometry.dispose();
        const samples=[31,22,17,13],next=samples[samples.indexOf(p._arcSamples)+1];
        if(next)return bladeProfile({...p,_arcSamples:next},preview);
        throw e;
      }finally{for(const m of owned.reverse())m.delete()}
    }
    function buildBinGeometry(p, isPreview = false) {
      if(p.divh===100&&p.bladeDepth)p={...p,bladeDepth:0,bladeLength:0};
      if(!p._bladeBase&&p.bladeDepth&&p.divMode!=='none'&&!p.planter&&p.boxStepRows<=1&&p.circleTiers<=1&&p.pattern==='solid'&&p.dividerPattern==='solid')return bladeProfile(p,isPreview);
      if(!p.planter&&(p.pattern!=='solid'||(p.divMode!=='none'&&p.dividerPattern!=='solid'))){
        p={...p,wall:p.pattern!=='solid'?Math.max(FDM_WALL_MM,p.wall):p.wall,
          divt:p.divMode!=='none'&&p.dividerPattern!=='solid'?Math.max(FDM_WALL_MM,p.divt):p.divt,
          patSize:Math.min(FDM_MAX_HOLE_R_MM,Math.max(3.5,Number(p.patSize)||5)),
          patGap:Math.max(FDM_RIB_MM,Number(p.patGap)||3.2)};
      }
      if (p.divMode !== 'none' && p.scoop !== 0) p = {...p, scoop: 0};
      if(p.planter) return buildPlanterGeometry(p,isPreview);

      if (!p._raisedBase && ((!p.hasLid&&p.boxStepRows>1) ||
          (p.divMode!=='none'&&(p.pattern!=='solid'||p.dividerPattern!=='solid')&&(p.divMode!=='radial'||p.divh>100||p.bladeDepth)))) {
        const patterned=p.pattern!=='solid'||(p.divMode!=='none'&&p.dividerPattern!=='solid');
        const flat=buildBinGeometry({...p,_raisedBase:true,boxStepRows:1,boxStepAxis:'depth',...(patterned?{pattern:'solid',dividerPattern:'solid',patternDividers:false,_forcePartitionFusing:false}:{})},isPreview);
        const floor=flat.floor, span=p.h-floor;
        const curve=(a,t)=>Math.max(.15,Math.min(1,smoothHeight(a,t)/100));
        const ys=p.boxStepRowH.length>1?p.boxStepRowH:[100,100];
        const xs=p.boxStepRows>1?p.profileX||[100,100,100,100]:[100,100];
        const bounds=polyBounds(flat.layers.outer);
        const angleData=profileAngleData(p,bounds,floor);
        const raw=(x,z)=>angleData?(angleData.heightAt(-z)-floor)/span:curve(xs,(x-bounds.x0)/Math.max(1,bounds.x1-bounds.x0))*curve(ys,(-z-bounds.y0)/Math.max(1,bounds.y1-bounds.y0));
        // Fixed nominal reference: lowering a control never raises another region.
        const scale=(x,z)=>angleData?raw(x,z):Math.max(Math.min(1,8/Math.max(span,0.01)),Math.min(1,raw(x,z)));
        if(p.boxStepRows<=1)return perforateProfileSolid(flat,p,()=>1,isPreview);
        const source=flat.geometry.index?flat.geometry.toNonIndexed():flat.geometry;
        const pos=source.attributes.position, out=[];
        const clip=(poly,axis,k,side)=>{const r=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=(a[axis]-k)*side,db=(b[axis]-k)*side;if(da>=-1e-8)r.push(a);if((da>1e-8&&db< -1e-8)||(da< -1e-8&&db>1e-8)){const u=a[axis]<b[axis]?a:b,v=u===a?b:a;const t=(k-u[axis])/(v[axis]-u[axis]);const q=u.map((x,j)=>x+(v[j]-x)*t);q[axis]=k;r.push(q);}}return r;};
        const split=(polys,axis,step)=>{const result=[];for(const poly of polys){const lo=Math.min(...poly.map(v=>v[axis])),hi=Math.max(...poly.map(v=>v[axis]));let rest=poly;
          const cuts=[];for(let k=(Math.floor(lo/step)+1)*step;k<hi-1e-7;k+=step)cuts.push(k);
          if(axis===2&&angleData){for(const k of [-angleData.lo-angleData.run,...(p.doubleCut?[-angleData.hi+angleData.run]:[])])if(k>lo+1e-7&&k<hi-1e-7&&!cuts.some(v=>Math.abs(v-k)<1e-7))cuts.push(k);}
          cuts.sort((a,b)=>a-b);
          for(const k of cuts){const left=clip(rest,axis,k,-1);if(left.length>=3)result.push(left);rest=clip(rest,axis,k,1);}if(rest.length>=3)result.push(rest);}return result;};
        const warp=v=>[v[0],v[1]<=floor?v[1]:floor+(v[1]-floor)*scale(v[0],v[2]),v[2]];
        const step=p._profileMeshStep||(angleData?3.5:Math.min(isPreview?3:1.75,Math.max(.65,Math.min(p.w,p.d)/65)));
        const varyX=!angleData&&xs.some(v=>v!==xs[0]),varyY=angleData||ys.some(v=>v!==ys[0]);
        if(p._profileMeshStep===5.7&&angleData&&p.divMode==='none'){
          if(source!==flat.geometry)source.dispose();
          const clipped=clipAngledProfile(flat,{...p,pattern:'solid',dividerPattern:'solid'},angleData);
          return patterned?perforateProfileSolid(clipped,p,scale,isPreview):clipped;
        }
        if(p._profileMeshStep===5.7&&CSG){
          const oldGeometry=flat.geometry;
          try{flat.geometry=refineProfileGeometry(source,warp,isPreview?8:4);}
          finally{source.dispose();if(oldGeometry!==source)oldGeometry.dispose();}
          return patterned?perforateProfileSolid(flat,p,scale,isPreview):flat;
        }
        for(let i=0;i<pos.count;i+=3){const tri=[0,1,2].map(j=>[pos.getX(i+j),pos.getY(i+j),pos.getZ(i+j)]);const strips=varyX?split([tri],0,step):[tri];const polys=varyY?split(strips,2,step):strips;for(const poly of polys){const a=warp(poly[0]).map(Math.fround);for(let j=1;j+1<poly.length;j++){const b=warp(poly[j]).map(Math.fround),c=warp(poly[j+1]).map(Math.fround);const u=new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)),v=new THREE.Vector3().fromArray(c).sub(new THREE.Vector3().fromArray(a));if(new Set([a,b,c].map(q=>q.map(x=>Math.round(x/0.00001)).join(','))).size===3 && u.cross(v).lengthSq()>1e-24)out.push(...a,...b,...c);}}}
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out,3));g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();if(source!==flat.geometry)source.dispose();flat.geometry.dispose();flat.geometry=g;
        if(!meshIsValid(auditProductionMesh(g))){
          if(angleData){
            const retrySteps=[4.3,13.7,25,5.7], next=retrySteps[retrySteps.indexOf(p._profileMeshStep)+1];
            if(next!==undefined){g.dispose();return buildBinGeometry({...p,_profileMeshStep:next},isPreview);}
            g.dispose();throw Error('Profil kątowy: siatka nie przeszła kontroli.');
          }
          if(!p._profileMeshStep||p._profileMeshStep===4.3){g.dispose();return buildBinGeometry({...p,_profileMeshStep:p._profileMeshStep?5.7:4.3},isPreview);}
        }
        return patterned?perforateProfileSolid(flat,p,scale,isPreview):flat;
      }
      if(!p.hasLid&&p.divh>100&&p.divMode!=='none')return raiseDividers(p,isPreview);
      const parts = [];
      const curveSegs = p.shape === 'heart' ? (isPreview ? 64 : 96) : (isPreview ? 40 : 64);
      const scoopSegs = isPreview ? 8 : 14;
      const wall = Math.min(p.wall, p.w * 0.22, p.d * 0.22);
      const floor = Math.min(p.floor, p.h - 4);
      const innerH = Math.max(2, p.h - floor);
      const divH = Math.max(1.5, Math.min(innerH, p.availDivH * (p.divh / 100)));

      const layers = getExactShapeLayers(p.shape, p.w, p.d, p.rad, wall, LID_CLEARANCE_MM, LID_COLLAR_WALL_MM, curveSegs);
      const innerW = Math.max(4, p.w - 2 * wall), innerD = Math.max(4, p.d - 2 * wall);
      const outerR = Math.min(p.rad, p.w / 2 - 0.5, p.d / 2 - 0.5), innerR = Math.max(0, outerR - wall);
      const ib = polyBounds(layers.inner);

      if(p.divMode==='none' && p.pattern!=='solid' && p.scoop<0.5 && (p.shape!=='circle'||p.circleTiers<=1)){const shell=buildClosedPatternShell(p,layers,floor,divH,isPreview);if(shell)return shell;return buildCSGShell(p,layers,floor,divH,isPreview);}
      if(p.shape==='box' && p.divMode==='none' && p.pattern==='solid') return buildClosedPlainBox(p,layers,floor,divH,isPreview);
      // V6.22: shared closed shell for plain contours; preserve tiered and rounded variants.
      if(['star','circle','hex','heart'].includes(p.shape) && p.divMode==='none' && p.pattern==='solid' && (p.shape!=='circle'||p.circleTiers<=1) ) return buildClosedPlainBox(p,layers,floor,divH,isPreview);

      if(!p._forcePartitionFusing&&['honeycomb','hearts','grid','custom'].includes(p.divMode) && p.pattern==='solid' && p.dividerPattern==='solid' && (p.shape!=='circle'||p.circleTiers<=1)){const closed=buildClosedHoneycomb(p,layers,floor,divH,isPreview);if(closed)return closed;console.warn("Continuous partition mesh failed validation",p.divMode,p.shape);}

      // Special builder: Castorama-style stepped circular organizer (2 or 3 concentric tiers)
      if (p.shape === 'circle' && p.circleTiers > 1 && p.boxStepRows <= 1) {
        const tiersGuard = [];
        const R_out = p.w / 2, R_in = Math.max(4, R_out - wall);
        const usableR = R_in - (p.circleTiers - 1) * p.divt;
        let effTiers = p.circleTiers;
        if (usableR < effTiers * 14) {
          effTiers = usableR >= 28 ? 2 : 1;
          if (effTiers < p.circleTiers) tiersGuard.push(`Za mała średnica dla ${p.circleTiers} pięter – ograniczono do ${effTiers}.`);
        }
        if (effTiers > 1) {
          const cSegs = isPreview ? 40 : 64;
          const mkRingGeo = (rIn, rOut, yBot, yTop) => {
            const sh = new THREE.Shape();
            sh.absarc(0, 0, rOut, 0, Math.PI * 2, false);
            if (rIn > 0.2) {
              const hl = new THREE.Path();
              hl.absarc(0, 0, rIn, 0, Math.PI * 2, true);
              sh.holes.push(hl);
            }
            const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.8, yTop - yBot), bevelEnabled: false, curveSegments: cSegs });
            g.rotateX(-Math.PI / 2);
            g.translate(0, yBot, 0);
            return g;
          };

          parts.push(mkRingGeo(0, R_out, 0, floor));

          const maxDivH = p.hasLid ? Math.max(floor + 6, p.h - p.lidLip - LID_EXTRA_DROP_MM) : p.h;
          const maxStep = Math.max(2, (maxDivH - floor - 10) / (effTiers - 1));
          const effStep = Math.min(p.tierStep, maxStep);
          const weights = effTiers === 2 ? [0.52, 0.48] : [0.36, 0.34, 0.30];
          const overlap = Math.min(0.45, wall * 0.35);

          let curROut = R_in;
          const ringSpecs = [];
          for (let t = 0; t < effTiers; t++) {
            const dr = usableR * weights[t];
            const rOut = curROut;
            const rIn = (t === effTiers - 1) ? 0 : Math.max(8, curROut - dr);
            const floorY = Math.min(maxDivH - 4, floor + (p.tierRaised ? t * effStep * 0.55 : 0));
            let topY;
            if (p.hasLid) {
              topY = Math.min(maxDivH, Math.max(floorY + 4, floorY + Math.max(10, (maxDivH - floorY) - (effTiers - 1 - t) * effStep * 0.45)));
            } else {
              topY = Math.min(p.h, Math.max(floorY + 8, p.h - (effTiers - 1 - t) * effStep));
            }
            ringSpecs.push({ t, rIn, rOut, floorY, topY });
            curROut = rIn - p.divt;
          }

          const outerWallTop = p.hasLid ? p.h : ringSpecs[0].topY;
          parts.push(mkRingGeo(R_in, R_out, floor, outerWallTop));
          if (p.hasLid) {
            tiersGuard.push('Z pokrywką zewnętrzna ścianka ma pełną wys. H (pod kołnierz), a piętra i dna schodkują się wewnątrz.');
          }

          let totalSpokes = 0;
          const minWidths = [];
          for (let t = 0; t < effTiers; t++) {
            const rs = ringSpecs[t];
            if (t > 0) {
              parts.push(mkRingGeo(rs.rOut, rs.rOut + p.divt, floor, rs.topY));
              if (rs.floorY > floor + 0.2) {
                parts.push(mkRingGeo(0, rs.rOut + 0.2, floor, rs.floorY));
              }
            }
            minWidths.push(rs.rOut - rs.rIn);

            if (p.divMode !== 'none') {
              const refR = rs.rIn > 0 ? (rs.rIn + 0.2 * (rs.rOut - rs.rIn)) : rs.rOut * 0.65;
              const maxSpokes = Math.floor((2 * Math.PI * refR) / MIN_CELL_MM);
              let nSpokes = 0;
              if (t === effTiers - 1) {
                nSpokes = (rs.rOut < MIN_CELL_MM * 1.45 || maxSpokes < 3) ? 0 : Math.min(maxSpokes, Math.max(0, Math.floor(p.radialCount / 2)));
              } else {
                nSpokes = maxSpokes < 2 ? 0 : Math.min(p.radialCount, maxSpokes);
              }
              const divHLocal = Math.max(2, (rs.topY - rs.floorY) * (p.divh / 100));
              if (nSpokes >= 2) {
                const startR = rs.rIn > 0 ? Math.max(0, rs.rIn - overlap * 0.5) : 0;
                const endR = rs.rOut + overlap * 0.5;
                const spokeLen = endR - startR;
                const midR = 0.5 * (startR + endR);
                if (rs.rIn === 0) {
                  const hub = new THREE.CylinderGeometry(Math.max(2.0, p.divt * 1.15), Math.max(2.0, p.divt * 1.15), divHLocal, 16);
                  hub.translate(0, rs.floorY + divHLocal / 2, 0);
                  parts.push(hub);
                }
                for (let k = 0; k < nSpokes; k++) {
                  const ang = Math.PI / 2 + (2 * Math.PI * k) / nSpokes;
                  const g = new THREE.BoxGeometry(spokeLen, divHLocal, p.divt);
                  g.rotateY(ang);
                  g.translate(Math.cos(ang) * midR, rs.floorY + divHLocal / 2, -Math.sin(ang) * midR);
                  parts.push(g);
                  totalSpokes++;
                }
              }
            }
          }

          if (p.divMode === 'grid' || p.divMode === 'custom') {
            tiersGuard.push('Dla schodkowego koła przegrody działają promieniście na każdym piętrze.');
          }
          const summaryTop = ringSpecs.map(r => `${Math.round(r.topY)}`).join(' / ');
          tiersGuard.unshift(`Piętra (${effTiers}): wys. ${summaryTop} mm${p.tierRaised ? ' (podniesione dna)' : ''}.`);
          return {
            geometry: mergeSimpleGeometries(parts),
            layers,
            divH: ringSpecs[effTiers - 1].topY - ringSpecs[effTiers - 1].floorY,
            floor, maxScoop: 0,
            cellWInfo: Math.min(...minWidths),
            cellDInfo: totalSpokes > 0 ? MIN_CELL_MM : Math.min(...minWidths),
            activeCols: 1, activeRows: 1,
            innerW: R_in * 2, innerD: R_in * 2,
            guardMsgs: tiersGuard,
            isTieredCircle: true, effTiers
          };
        }
      }

      // General stepped builder for non-rectangular shapes (circle, hexagon, heart and star).
      // Outer and inner contours are split into front-to-back bands; each band gets its own wall height.
      if (p.shape !== 'box' && p.boxStepRows > 1 && !p.hasLid) {
        const stepMsgs = [];
        const innerBounds = polyBounds(layers.inner);
        const innerDepth = Math.max(12, innerBounds.y1 - innerBounds.y0);
        const usesAdaptiveCells = p.divMode === 'honeycomb' || p.divMode === 'hearts';
        const hasCrossDividers = p.divMode !== 'none' && !usesAdaptiveCells;
        const maxRows = Math.max(2, Math.floor((innerDepth + p.divt) / ((p.divMode === 'custom' ? 4 : MIN_CELL_MM) + p.divt)));
        const R = p.boxStepRows;
        if (R < p.boxStepRows) stepMsgs.push(`Blokada min. 18 mm: ograniczono strefy profilu do ${R}.`);
        const style = 'arch';
        const rowPct = resampleProfileRatios(p.boxStepRowH, R, autoStepHeights(p.boxStepRows, p.h, floor, p.boxStepH));
        const H = rowPct.map(v => Math.min(p.h, Math.max(floor + 8, floor + (p.h - floor) * Math.max(15, Math.min(100, v)) / 100)));

        // Polygon coordinates use local Y (world Z = -Y). Use the actual inner
        // contour bounds so hexagons/stars/hearts receive evenly spaced usable rows.
        const sFront = -p.d / 2;
        const sBack = p.d / 2;
        // Profile stations are evenly spaced across the full outer depth; the inner contour
        // only clips the dividers and must not distort the arc itself near the tapered edges.
        const rowDepth = (sBack - sFront) / R;
        const sB = [sFront];
        for (let r = 1; r < R; r++) sB.push(sFront + r * rowDepth);
        sB.push(sBack);
        const centers = H.map((_, r) => sB[0] + (sB[R] - sB[0]) * r / (R - 1));

        // Monotone PCHIP interpolation for the optional arch profile.
        const delta = [];
        for (let r = 0; r < R - 1; r++) delta.push((H[r + 1] - H[r]) / Math.max(1e-6, centers[r + 1] - centers[r]));
        const mSlope = new Array(R).fill(0);
        for (let r = 1; r < R - 1; r++) mSlope[r] = (delta[r - 1] * delta[r] <= 0) ? 0 : (2 * delta[r - 1] * delta[r]) / (delta[r - 1] + delta[r]);
        const curveH = (sCoord) => {
          if (sCoord <= centers[0]) return H[0];
          if (sCoord >= centers[R - 1]) return H[R - 1];
          let r = 0;
          while (r < R - 2 && sCoord > centers[r + 1]) r++;
          const dx = centers[r + 1] - centers[r];
          const t = (sCoord - centers[r]) / dx, t2 = t * t, t3 = t2 * t;
          return (2 * t3 - 3 * t2 + 1) * H[r] + (t3 - 2 * t2 + t) * dx * mSlope[r] + (-2 * t3 + 3 * t2) * H[r + 1] + (t3 - t2) * dx * mSlope[r + 1];
        };
        const rowAtS = (sCoord) => {
          for (let r = 0; r < R; r++) if (sCoord < sB[r + 1] - 1e-6) return r;
          return R - 1;
        };
        const heightAtS = (sCoord) => style === 'arch' ? curveH(sCoord) : H[rowAtS(sCoord)];
        const dividerFactor = Math.max(0.05, Math.min(1, p.divh / 100));
        const dividerTopAtS = (sCoord) => Math.max(floor + 0.6, floor + (heightAtS(sCoord) - floor) * dividerFactor - 2.0);

        // The arc is a continuous height function. Build the side walls and top rim directly
        // from sampled points on that curve instead of slicing them into flat horizontal bands.
        const addDoubleSidedQuad = (positions, a, b, c, d) => {
          positions.push(
            ...a, ...b, ...c, ...a, ...c, ...d
          );
        };
        const resampleLoop = (poly, count) => {
          const cumulative = [0];
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            cumulative.push(cumulative[cumulative.length - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
          }
          const total = cumulative[cumulative.length - 1];
          const out = [];
          let edge = 0;
          for (let k = 0; k < count; k++) {
            const target = total * k / count;
            while (edge < poly.length - 1 && cumulative[edge + 1] < target) edge++;
            const a = poly[edge], b = poly[(edge + 1) % poly.length];
            const len = cumulative[edge + 1] - cumulative[edge];
            const t = len > 1e-9 ? (target - cumulative[edge]) / len : 0;
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          }
          return out;
        };
        const makeProfileWallSurfaces = () => {
          const ringCount = Math.max(layers.outer.length, layers.inner.length);
          const outerLoop = resampleLoop(ensureCCW(layers.outer), ringCount);
          const innerLoop = resampleLoop(ensureCCW(layers.inner), ringCount);
          const positions = [];
          const lerpPt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const top = pt => [pt[0], curveH(pt[1]), -pt[1]];
          const bottom = pt => [pt[0], floor, -pt[1]];
          for (let i = 0; i < ringCount; i++) {
            const j = (i + 1) % ringCount;
            const oa = outerLoop[i], ob = outerLoop[j];
            const ia = innerLoop[i], ib = innerLoop[j];
            const edgeLen = Math.max(
              Math.hypot(ob[0] - oa[0], ob[1] - oa[1]),
              Math.hypot(ib[0] - ia[0], ib[1] - ia[1])
            );
            const n = Math.max(1, Math.min(256, Math.ceil(edgeLen / 1.25)));
            for (let k = 0; k < n; k++) {
              const t0 = k / n, t1 = (k + 1) / n;
              const o0 = lerpPt(oa, ob, t0), o1 = lerpPt(oa, ob, t1);
              const i0 = lerpPt(ia, ib, t0), i1 = lerpPt(ia, ib, t1);
              addDoubleSidedQuad(positions, bottom(o0), bottom(o1), top(o1), top(o0));
              addDoubleSidedQuad(positions, bottom(i1), bottom(i0), top(i0), top(i1));
              addDoubleSidedQuad(positions, top(o0), top(o1), top(i1), top(i0));
            }
          }
          if (positions.length) {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            g.computeVertexNormals();
            parts.push(g);
          }
        };

        // Floor/base plate.
        const baseGeo = new THREE.ExtrudeGeometry(polyToShape(layers.outer, false), { depth: floor, bevelEnabled: false, curveSegments: curveSegs });
        baseGeo.rotateX(-Math.PI / 2);
        parts.push(baseGeo);

        // Continuous outer/inner walls and the top rim follow the exact sampled arc profile.
        const wallIndex=parts.length; parts.push(null);

        // Profil łukowy nie tworzy pionowych stopni ani poziomych mikro-półek.

        // The fixed 2 mm drop is applied to every internal partition.
        const dividerJoinOverlap = Math.min(0.4, Math.max(0.2, wall * 0.2));
        const divRows = Math.max(1, Math.min(p.rows, maxRows));
        const rowPositions = p.divMode === 'custom' && p.customY.length === divRows-1 ? clampCustomSplitsForSpan(p.customY.slice(), innerDepth) : Array.from({length:divRows-1},(_,i)=>100*(i+1)/divRows);
        if (p.divMode !== 'none' && !usesAdaptiveCells) for (const pct of rowPositions) {
          const yBoundary = innerBounds.y0 + innerDepth*pct/100;
          const hgt = curveH(yBoundary);
          const top = Math.max(floor + 2, floor + (hgt - floor) * dividerFactor - 2.0);
          const dh = top - floor;
          const segments = clipLineToPoly(layers.inner, false, yBoundary + 1e-5);
          for (const [xA, xB] of segments) {
            const len = xB - xA;
            if (len < 2) continue;
            const fullLen=len+2*dividerJoinOverlap;
            const patterned=p.dividerPattern!=='solid';
            const g=patterned?createZonedPatternWall(fullLen,dh,p.divt,p.dividerPattern,[[-len/2+2,len/2-2]],2,dh-2,p.patSize,p.patGap,isPreview):new THREE.BoxGeometry(fullLen,dh,p.divt);
            g.translate((xA+xB)/2,patterned?floor:floor+dh/2, -yBoundary-(patterned?p.divt/2:0));
            parts.push(g);
          }
        }

        const spanX = innerBounds.x1 - innerBounds.x0;
        const maxCols = Math.max(1, Math.floor((spanX + p.divt) / ((p.divMode === 'custom' ? 4 : MIN_CELL_MM) + p.divt)));
        const cols = usesAdaptiveCells || p.divMode === 'none' ? 1 : Math.min(p.cols, maxCols);
        const xs = [];
        if (cols > 1) {
          if (p.divMode === 'custom' && Array.isArray(p.customX) && p.customX.length === cols - 1) {
            const pcts = clampCustomSplitsForSpan(p.customX.slice(), spanX);
            pcts.forEach(pct => xs.push(innerBounds.x0 + spanX * pct / 100));
          } else {
            for (let c = 1; c < cols; c++) xs.push(innerBounds.x0 + spanX * c / cols);
          }
        }
        const mkProfileDivider = (s0, s1, xLeft) => {
          if(p.dividerPattern!=='solid'){
            const len=s1-s0,mid=(s0+s1)/2;
            const g=createZonedPatternWall(len,p.h-floor,p.divt,p.dividerPattern,[[-len/2+2,len/2-2]],2,p.h-floor-2,p.patSize,p.patGap,isPreview,x=>dividerTopAtS(x+mid-p.d/2)-floor);
            g.rotateY(Math.PI/2);g.translate(xLeft,floor,p.d/2-mid);return g;
          }
          const sh = new THREE.Shape();
          sh.moveTo(s0, floor);
          const pts = [];
          if (style === 'arch') {
            const n = Math.max(2, Math.ceil((s1 - s0) / 0.5));
            for (let i = 0; i <= n; i++) {
              const sc = s0 + (s1 - s0) * i / n;
              pts.push([sc, dividerTopAtS(sc - p.d / 2)]);
            }
          } else {
            const yStart = s0 - p.d / 2;
            const yEnd = s1 - p.d / 2;
            const r0 = rowAtS(Math.min(sBack - 1e-5, yStart + 1e-5));
            pts.push([s0, dividerTopAtS(yStart + 1e-5)]);
            for (let r = r0 + 1; r < R; r++) {
              const sb = sB[r];
              const sbDist = sb + p.d / 2;
              if (sbDist >= s1 - 1e-5) break;
              pts.push([sbDist, dividerTopAtS(sb - 1e-5)], [sbDist, dividerTopAtS(sb + 1e-5)]);
            }
            pts.push([s1, dividerTopAtS(yEnd - 1e-5)]);
          }
          pts.forEach(([sc, y]) => sh.lineTo(sc, y));
          sh.lineTo(s1, floor);
          sh.closePath();
          const g = new THREE.ExtrudeGeometry(sh, { depth: p.divt, bevelEnabled: false, curveSegments: 1 });
          g.applyMatrix4(new THREE.Matrix4().set(
            0, 0, 1, xLeft,
            0, 1, 0, 0,
            -1, 0, 0, p.d / 2,
            0, 0, 0, 1
          ));
          return g;
        };
        for (const xPos of xs) {
          const segments = clipLineToPoly(layers.inner, true, xPos);
          for (const [yA, yB] of segments) {
            const s0 = Math.max(0, p.d / 2 + yA - dividerJoinOverlap);
            const s1 = Math.min(p.d, p.d / 2 + yB + dividerJoinOverlap);
            if (s1 - s0 >= 2) parts.push(mkProfileDivider(s0, s1, xPos - p.divt / 2));
          }
        }
        let adaptiveCellInfo = null;
        if (usesAdaptiveCells) {
          adaptiveCellInfo = makeAdaptiveCellPartitions(
            layers.inner, p.divMode, p.divPatternSize, p.divt, floor,
            (x, y) => Math.max(floor + 2, floor + (heightAtS(y) - floor) * dividerFactor - 2.0),
            isPreview, layers.outer, p
          );
          parts.push(...adaptiveCellInfo.parts);
          if (!adaptiveCellInfo.count) stepMsgs.push('Nie zmieściła się pełna komora tego typu. Zwiększ wymiary pojemnika lub zmniejsz docelową wielkość komory.');

        }

        stepMsgs.unshift(`Profil łukowy – ${SHAPE_LABELS[p.shape] || p.shape} (${R} stref, kierunek: ${p.boxStepAxis === 'width' ? 'w poprzek' : 'wzdłuż'}). Wysokość całkowita: ${p.h.toFixed(0)} mm.`);
        if (cols < p.cols && p.divMode !== 'none' && !usesAdaptiveCells) stepMsgs.push(`Blokada min. 18 mm: ograniczono kolumny do ${cols}.`);
        parts[wallIndex]=createContourPatternWall(layers,p,floor,isPreview,heightAtS,parts.slice(wallIndex+1));
        const profileScoop = usesAdaptiveCells ? (adaptiveCellInfo?.maxScoop||0) : addAdaptiveFloorScoop(parts,layers.inner,floor,p.scoop,Math.min(...H),isPreview);
        return {
          geometry: mergeSimpleGeometries(parts),
          layers,
          divH: Math.max(1, (Math.max(...H) - floor) * dividerFactor - 2.0),
          floor, maxScoop: profileScoop,
          cellWInfo: usesAdaptiveCells ? (adaptiveCellInfo?.cellSize || p.divPatternSize) : Math.max(0, (spanX - (cols - 1) * p.divt) / cols),
          cellDInfo: usesAdaptiveCells ? (adaptiveCellInfo?.cellSize || p.divPatternSize) : Math.max(0, rowDepth - p.divt),
          activeCols: cols, activeRows: usesAdaptiveCells || p.divMode === 'none' ? 1 : divRows,
          innerW: spanX, innerD: innerDepth,
          guardMsgs: stepMsgs,
          patBlockedReason: ''
        };
      }

      // Special builder: Rectangular Organizer with continuous arch profile (2..4 profile zones, lid-free)
      // Profil boków, przegrody poprzeczne i kolumnowe liczone z jednej funkcji wysokości → wszystko pasuje do siebie.
      if (p.shape === 'box' && p.boxStepRows > 1 && !p.hasLid) {
        const stepMsgs = [];
        const innerDs = p.d - 2 * wall, innerWs = p.w - 2 * wall;
        const usesAdaptiveCells = p.divMode === 'honeycomb' || p.divMode === 'hearts';
        const hasCrossDividers = p.divMode !== 'none' && !usesAdaptiveCells;
        const maxRByDepth = Math.max(2, Math.floor((innerDs + p.divt) / ((p.divMode === 'custom' ? 4 : MIN_CELL_MM) + p.divt)));
        const R = p.boxStepRows;
        if (R < p.boxStepRows) stepMsgs.push(`Blokada min. 18 mm: ograniczono strefy profilu do ${R}.`);
        const style = 'arch';
        const rowPct = resampleProfileRatios(p.boxStepRowH, R, autoStepHeights(p.boxStepRows, p.h, floor, p.boxStepH));
        const H = rowPct.map(v => Math.min(p.h, Math.max(floor + 8, floor + (p.h - floor) * Math.max(15, Math.min(100, v)) / 100)));

        const zFrontOut = p.d / 2, zBackOut = -p.d / 2;
        const rowDepth = innerDs / R;
        // s = odległość od zewnętrznej krawędzi frontu (0..d). sB[r] = oś przegrody między rzędami r-1 i r
        const sB = [0];
        for (let r = 1; r < R; r++) sB.push(wall + r * rowDepth);
        sB.push(p.d);
        const centers = H.map((_, r) => sB[0] + (sB[R] - sB[0]) * r / (R - 1));

        // PCHIP – gładka krzywa przez wysokości rzędów (bez przeregulowań), płaskie plateau przy przodzie i tyle
        const delta = [];
        for (let r = 0; r < R - 1; r++) delta.push((H[r + 1] - H[r]) / (centers[r + 1] - centers[r]));
        const mSlope = new Array(R).fill(0);
        for (let r = 1; r < R - 1; r++) mSlope[r] = (delta[r - 1] * delta[r] <= 0) ? 0 : (2 * delta[r - 1] * delta[r]) / (delta[r - 1] + delta[r]);
        const curveH = (s) => {
          if (s <= centers[0]) return H[0];
          if (s >= centers[R - 1]) return H[R - 1];
          let r = 0;
          while (r < R - 2 && s > centers[r + 1]) r++;
          const dx = centers[r + 1] - centers[r], t = (s - centers[r]) / dx, t2 = t * t, t3 = t2 * t;
          return (2 * t3 - 3 * t2 + 1) * H[r] + (t3 - 2 * t2 + t) * dx * mSlope[r] + (-2 * t3 + 3 * t2) * H[r + 1] + (t3 - t2) * dx * mSlope[r + 1];
        };
        const rowAt = (s) => { for (let r = 0; r < R; r++) if (s < sB[r + 1] - 1e-6) return r; return R - 1; };
        const yTop = (hgt, factor) => floor + Math.max(0.6, (hgt - floor) * factor);
        const yDividerTop = (hgt, factor) => Math.max(floor + 0.6, yTop(hgt, factor) - 2.0);

        // Górna krawędź profilu na odcinku [s0, s1] (lista punktów [s, y])
        const profilePts = (s0, s1, topFn) => {
          const pts = [];
          if (style === 'arch') {
            const n = Math.max(2, Math.ceil((s1 - s0) / 0.35));
            for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; pts.push([s, topFn(curveH(s))]); }
          } else {
            const r0 = rowAt(s0 + 1e-4);
            pts.push([s0, topFn(H[r0])]);
            for (let b = r0 + 1; b < R; b++) {
              const sb = sB[b];
              if (sb >= s1 - 1e-4) break;
              pts.push([sb, topFn(H[b - 1])], [sb, topFn(H[b])]);
            }
            pts.push([s1, topFn(H[rowAt(s1 - 1e-4)])]);
          }
          return pts;
        };
        // Profiled wall/divider panel following the continuous arc curve
        const mkProfileSlab = (s0, s1, thick, xLeft, topFn, pattern = 'solid') => {
          let g;
          let zTranslate = zFrontOut;
          if (pattern && pattern !== 'solid' && p.shape === 'box') {
            const centerS = 0.5 * (s0 + s1);
            zTranslate = zFrontOut - centerS;
            const totalLen = s1 - s0;
            const topProfileAt = localS => Math.max(0, topFn(curveH(centerS + localS)) - floor);
            const samples = Math.max(5, Math.ceil(totalLen / 2));
            let maxH = 0;
            for (let i = 0; i <= samples; i++) maxH = Math.max(maxH, topProfileAt(-totalLen / 2 + totalLen * i / samples));
            const edgePad = Math.max(1.2, thick * 0.8);
            const zones = [[-totalLen / 2 + edgePad, totalLen / 2 - edgePad]];
            const yMargin = Math.max(3.0, Math.min(8.0, p.patGap + 2.0));
            g = createZonedPatternWall(
              totalLen, maxH, thick, pattern, zones, yMargin, Math.max(yMargin, maxH - yMargin),
              p.patSize, p.patGap, isPreview, topProfileAt
            );
          } else {
            const sh = new THREE.Shape();
            sh.moveTo(s0, floor);
            profilePts(s0, s1, topFn).forEach(([s, y]) => sh.lineTo(s, y));
            sh.lineTo(s1, floor);
            sh.closePath();
            g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 1 });
          }
          if (pattern && pattern !== 'solid' && p.shape === 'box') g.translate(0, floor, 0);
          g.applyMatrix4(new THREE.Matrix4().set(
            0, 0, 1, xLeft,
            0, 1, 0, 0,
            -1, 0, 0, zTranslate,
            0, 0, 0, 1
          ));
          return g;
        };

        const layersS = layers;
        const baseGeo = new THREE.ExtrudeGeometry(polyToShape(layersS.outer, false), { depth: floor, bevelEnabled: false, curveSegments: 1 });
        baseGeo.rotateX(-Math.PI / 2);
        parts.push(baseGeo);
        const wallIndex=parts.length; parts.push(null);

        // Niewielkie zakładki łączą przegrody ze ściankami obwodowymi.
        // Samo zetknięcie krawędzi (bez zakładki) potrafi zostawić szczelinę
        // widoczną w podglądzie lub po triangulacji siatki STL.
        const dividerHeightFactor = Math.max(0.05, Math.min(1, p.divh / 100));
        const dividerJoinOverlap = Math.min(0.4, Math.max(0.2, wall * 0.2));
        const divRows = Math.max(1, Math.min(p.rows, maxRByDepth));
        const rowPositions = p.divMode === 'custom' && p.customY.length === divRows-1 ? clampCustomSplitsForSpan(p.customY.slice(), innerDs) : Array.from({length:divRows-1},(_,i)=>100*(i+1)/divRows);
        if (p.divMode !== 'none' && !usesAdaptiveCells) for (const pct of rowPositions) {
          const sb = wall + innerDs*pct/100;
          const hgt = curveH(sb);
          const dh = Math.max(2, (hgt - floor) * dividerHeightFactor - 2.0);
          // Przegroda poprzeczna wchodzi lekko w obie ścianki boczne,
          // dzięki czemu jej końce są trwale połączone z bokami.
          if (p.dividerPattern && p.dividerPattern !== 'solid') {
            const dividerW = innerWs + 2 * dividerJoinOverlap;
            const zones = [[-dividerW / 2 + 1.2, dividerW / 2 - 1.2]];
            const margin = Math.max(3.0, Math.min(8.0, p.patGap + 2.0));
            const hg = createZonedPatternWall(dividerW, dh, p.divt, p.dividerPattern, zones, margin, Math.max(margin, dh - margin), p.patSize, p.patGap, isPreview);
            hg.translate(0, floor, zFrontOut - sb - p.divt / 2);
            parts.push(hg);
          } else {
            const hg = new THREE.BoxGeometry(innerWs + 2 * dividerJoinOverlap, dh, p.divt);
            hg.translate(0, floor + dh / 2, zFrontOut - sb);
            parts.push(hg);
          }
        }

        // Przegrody kolumnowe – cały odcinek docięty do profilu (z uwzględnieniem % wysokości przegród)
        const maxCols = Math.max(1, Math.floor((innerWs + p.divt) / ((p.divMode === 'custom' ? 4 : MIN_CELL_MM) + p.divt)));
        const cols = (p.divMode === 'none' || usesAdaptiveCells) ? 1 : Math.min(p.cols, maxCols);
        const xs = [];
        const ibS = polyBounds(layersS.inner);
        if (cols > 1) {
          const spanX = ibS.x1 - ibS.x0;
          if (p.divMode === 'custom' && Array.isArray(p.customX) && p.customX.length === cols - 1) {
            const pcts = clampCustomSplitsForSpan(p.customX.slice(), spanX);
            pcts.forEach(pct => xs.push(ibS.x0 + (spanX * pct) / 100));
          } else {
            for (let c = 1; c < cols; c++) xs.push(ibS.x0 + (spanX * c) / cols);
          }
        }
        for (const xPos of xs) {
          // Przegroda kolumnowa zachodzi minimalnie na przednią i tylną ściankę,
          // zamiast jedynie stykać się z nimi krawędzią.
          parts.push(mkProfileSlab(
            Math.max(0, wall - dividerJoinOverlap),
            Math.min(p.d, p.d - wall + dividerJoinOverlap),
            p.divt,
            xPos - p.divt / 2,
            hgt => yDividerTop(hgt, dividerHeightFactor), p.dividerPattern
          ));
        }
        let adaptiveCellInfo = null;
        if (usesAdaptiveCells) {
          adaptiveCellInfo = makeAdaptiveCellPartitions(
            layersS.inner, p.divMode, p.divPatternSize, p.divt, floor,
            (x, y) => yDividerTop(curveH(y + p.d / 2), dividerHeightFactor),
            isPreview, layersS.outer, p
          );
          parts.push(...adaptiveCellInfo.parts);
          if (!adaptiveCellInfo.count) stepMsgs.push('Nie zmieściła się pełna komora tego typu. Zwiększ wymiary pojemnika lub zmniejsz docelową wielkość komory.');

        }

        stepMsgs.unshift(`Profil łukowy (${R} stref, kierunek: ${p.boxStepAxis === 'width' ? 'w poprzek' : 'wzdłuż'}${p.boxStepMode === 'manual' ? ', proporcje ręczne' : ''}). Wysokość całkowita: ${p.h.toFixed(0)} mm.`);
        if (cols < p.cols && p.divMode !== 'none' && !usesAdaptiveCells) stepMsgs.push(`Blokada min. 18 mm: ograniczono kolumny do ${cols}.`);
        parts[wallIndex]=createContourPatternWall(layersS,p,floor,isPreview,y=>curveH(y+p.d/2),parts.slice(wallIndex+1));
        const profileScoop = usesAdaptiveCells ? (adaptiveCellInfo?.maxScoop||0) : addAdaptiveFloorScoop(parts,layersS.inner,floor,p.scoop,Math.min(...H),isPreview);
        return {
          geometry: mergeSimpleGeometries(parts),
          layers: layersS,
          divH: Math.max(1, (Math.max(...H) - floor) * dividerHeightFactor - 2.0),
          floor, maxScoop: profileScoop,
          cellWInfo: usesAdaptiveCells ? (adaptiveCellInfo?.cellSize || p.divPatternSize) : Math.max(0, (innerWs - (cols - 1) * p.divt) / cols),
          cellDInfo: usesAdaptiveCells ? (adaptiveCellInfo?.cellSize || p.divPatternSize) : Math.max(0, rowDepth - p.divt),
          activeCols: cols, activeRows: usesAdaptiveCells || p.divMode === 'none' ? 1 : divRows,
          innerW: innerWs, innerD: innerDs,
          guardMsgs: stepMsgs,
          patBlockedReason: ''
        };
      }

      const floorGeo = new THREE.ExtrudeGeometry(polyToShape(layers.outer, false), { depth: floor, bevelEnabled: false, curveSegments: 1 });
      floorGeo.rotateX(-Math.PI / 2);
      parts.push(floorGeo);

      let xs = [], ys = [], guardMsgs = [];
      let activeCols = 1, activeRows = 1;
      let cellWInfo = innerW, cellDInfo = innerD;

      if (p.divMode === 'grid' || p.divMode === 'custom') {
        if (p.shape === 'star' && p.w < 110 && p.divMode !== 'custom') {
          guardMsgs.push('Dla gwiazdy poniżej Ø110 mm siatka prostokątna daje zbyt małe komory — użyj trybu Promieniście (5 ramion).');
        } else {
          const spanX = ib.x1 - ib.x0, spanY = ib.y1 - ib.y0;
          const maxCols = Math.max(1, Math.floor((spanX + p.divt) / ((p.divMode === 'custom' ? 4 : MIN_CELL_MM) + p.divt)));
          const maxRows = Math.max(1, Math.floor((spanY + p.divt) / ((p.divMode === 'custom' ? 4 : MIN_CELL_MM) + p.divt)));
          activeCols = Math.min(p.cols, maxCols);
          activeRows = Math.min(p.rows, maxRows);
          if (activeCols < p.cols || activeRows < p.rows) {
            guardMsgs.push(`Blokada min. 18 mm: ograniczono siatkę do ${activeCols}×${activeRows}.`);
          }
          if (p.divMode === 'grid') {
            for (let c = 1; c < activeCols; c++) xs.push(ib.x0 + (spanX * c) / activeCols);
            for (let r = 1; r < activeRows; r++) ys.push(ib.y0 + (spanY * r) / activeRows);
            cellWInfo = (spanX - (activeCols - 1) * p.divt) / activeCols;
            cellDInfo = (spanY - (activeRows - 1) * p.divt) / activeRows;
          } else {
            const sx = clampCustomSplitsForSpan(p.customX.slice(0, Math.max(0, activeCols - 1)), spanX);
            const sy = clampCustomSplitsForSpan(p.customY.slice(0, Math.max(0, activeRows - 1)), spanY);
            xs = sx.map(pct => ib.x0 + (spanX * pct) / 100);
            ys = sy.map(pct => ib.y0 + (spanY * pct) / 100);
            const xsAll = [ib.x0, ...xs, ib.x1];
            const ysAll = [ib.y0, ...ys, ib.y1];
            cellWInfo = Math.min(...xsAll.slice(1).map((v, i) => v - xsAll[i])) - p.divt;
            cellDInfo = Math.min(...ysAll.slice(1).map((v, i) => v - ysAll[i])) - p.divt;
          }
        }
      }

      // Rounded cell floors: clip the existing inner contour to each grid cell.
      let maxScoop=0;
      if(p.scoop>0 && (p.divMode==='grid'||p.divMode==='custom')) {
        const clipCell=(poly,axis,k,sign)=>{const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=(a[axis]-k)*sign,db=(b[axis]-k)*sign;if(da>=0)out.push(a);if((da>0&&db<0)||(da<0&&db>0)){const t=da/(da-db);out.push(a.map((v,j)=>v+(b[j]-v)*t));}}return out;};
        const xx=[ib.x0,...xs,ib.x1], yy=[ib.y0,...ys,ib.y1];
        for(let i=0;i<xx.length-1;i++)for(let j=0;j<yy.length-1;j++){
          let q=layers.inner;
          q=clipCell(q,0,xx[i]+(i?p.divt/2:0),1);q=clipCell(q,0,xx[i+1]-(i+1<xx.length-1?p.divt/2:0),-1);
          q=clipCell(q,1,yy[j]+(j?p.divt/2:0),1);q=clipCell(q,1,yy[j+1]-(j+1<yy.length-1?p.divt/2:0),-1);
          if(q.length>=3&&Math.abs(polySignedArea(q))>4)maxScoop=Math.max(maxScoop,addAdaptiveFloorScoop(parts,q,floor,p.scoop,Math.min(p.h,floor+divH),isPreview));
        }
      } else if(!['honeycomb','hearts','radial'].includes(p.divMode)) maxScoop=addAdaptiveFloorScoop(parts,layers.inner,floor,p.scoop,p.hasLid?p.h-p.lidLip:p.h,isPreview);

      // Solid bands strictly >= 20 mm from bottom (y=0) AND >= 20 mm from top (y=p.h)
      const yBot = Math.max(floor, PAT_MARGIN_MM);
      const yTop = p.h - PAT_MARGIN_MM;
      const rimBot = Math.max(0, yBot - floor);
      const rimTop = PAT_MARGIN_MM;
      const midH = yTop - yBot;
      const cSpan = Math.max(outerR, wall) + 1.5, flatW = p.w - 2 * cSpan, flatD = p.d - 2 * cSpan;
      const minPatHole = (p.pattern === 'hearts' || p.pattern === 'stars') ? 6.2 : 5.4;
      const minDividerPatHole = (p.dividerPattern === 'hearts' || p.dividerPattern === 'stars') ? 6.2 : 5.4;
      const wallYMin = Math.max(0.4, maxScoop >= 1.5 ? (floor + maxScoop + 2.0 - yBot) : 0.4);
      const wallYMax = midH - 0.4;
      const patUsableH = wallYMax - wallYMin;
      const usePattern = p.shape === 'box' && p.pattern !== 'solid' && patUsableH >= minPatHole && (flatW >= 10 && flatD >= 10);
      let patBlockedReason = '';
      if (p.shape === 'box' && p.pattern !== 'solid' && !usePattern) {
        if (flatW < 10 || flatD < 10) {
          patBlockedReason = 'Za małe płaskie boki pudełka dla wzoru (zmniejsz narożniki R lub zwiększ szerokość/głębokość).';
        } else {
          const minNeededH = Math.ceil(Math.max(yBot, floor + (maxScoop >= 1.5 ? maxScoop + 2.0 : 0)) + minPatHole + 0.8 + PAT_MARGIN_MM);
          patBlockedReason = `Wzór pojawia się od wys. ~${minNeededH} mm (pełne pasy przy krawędziach${maxScoop >= 1.5 ? ' + zaokrąglone dno' : ''}).`;
        }
      }

      const wallIndex=parts.length;
      if(p.pattern!=='solid') { parts.push(null); patBlockedReason=''; }
      else {
        const sh=polyToShape(layers.outer,false); sh.holes.push(polyToShape(layers.inner,true));
        const g=new THREE.ExtrudeGeometry(sh,{depth:innerH,bevelEnabled:false,curveSegments:1});
        g.rotateX(-Math.PI/2); g.translate(0,floor,0); parts.push(g);
      }

      let skippedCount = 0;
      const overlap = Math.min(0.45, wall * 0.35);

      if (p.divMode === 'grid' || p.divMode === 'custom') {
        const divYMin = Math.max(2.0, ((p.shape === 'box' ? PAT_MARGIN_MM : Math.min(20, divH * 0.12)) - floor) + 0.4, maxScoop >= 1.5 ? maxScoop + 2.0 : 2.0);
        const divYMax = Math.min(divH - 2.0, (p.h - (p.shape === 'box' ? PAT_MARGIN_MM : Math.min(20, divH * 0.12)) - floor) - 0.4);
        const canPatDiv = p.dividerPattern !== 'solid' && (divYMax - divYMin) >= minDividerPatHole ;

        for (const xPos of xs) {
          const segs = clipLineToPoly(layers.inner, true, xPos);
          for (const [yA, yB] of segs) {
            const len = (yB - yA) + 2 * overlap;
            if (len < MIN_CELL_MM * 0.65) { skippedCount++; continue; }
            const zCenter = -0.5 * (yA + yB);
            if (canPatDiv) {
              const yAll = [ib.y0, ...ys, ib.y1];
              const zones = [];
              for (let j = 0; j < yAll.length - 1; j++) {
                const padL = (j > 0 ? p.divt / 2 : 0) + FDM_BORDER_MM;
                const padR = (j + 1 < yAll.length - 1 ? p.divt / 2 : 0) + FDM_BORDER_MM;
                const a = Math.max(yA + FDM_BORDER_MM, yAll[j] + padL) - 0.5 * (yA + yB);
                const b = Math.min(yB - FDM_BORDER_MM, yAll[j + 1] - padR) - 0.5 * (yA + yB);
                if (b - a >= minDividerPatHole) zones.push([a, b]);
              }
              const dg = createZonedPatternWall(len, divH, p.divt, p.dividerPattern, zones, divYMin, divYMax, p.patSize, p.patGap, isPreview);
              dg.rotateY(Math.PI / 2);
              dg.translate(xPos - p.divt / 2, floor, zCenter);
              parts.push(dg);
            } else {
              const g = new THREE.BoxGeometry(p.divt, divH, len);
              g.translate(xPos, floor + divH / 2, zCenter);
              parts.push(g);
            }
          }
        }

        for (const yPos of ys) {
          const segs = clipLineToPoly(layers.inner, false, yPos);
          for (const [xA, xB] of segs) {
            const len = (xB - xA) + 2 * overlap;
            if (len < MIN_CELL_MM * 0.65) { skippedCount++; continue; }
            const xCenter = 0.5 * (xA + xB);
            if (canPatDiv) {
              const xAll = [ib.x0, ...xs, ib.x1];
              const zones = [];
              for (let i = 0; i < xAll.length - 1; i++) {
                const padL = (i > 0 ? p.divt / 2 : 0) + FDM_BORDER_MM;
                const padR = (i + 1 < xAll.length - 1 ? p.divt / 2 : 0) + FDM_BORDER_MM;
                const a = Math.max(xA + FDM_BORDER_MM, xAll[i] + padL) - xCenter;
                const b = Math.min(xB - FDM_BORDER_MM, xAll[i + 1] - padR) - xCenter;
                if (b - a >= minDividerPatHole) zones.push([a, b]);
              }
              const dg = createZonedPatternWall(len, divH, p.divt, p.dividerPattern, zones, divYMin, divYMax, p.patSize, p.patGap, isPreview);
              dg.translate(xCenter, floor, -yPos - p.divt / 2);
              parts.push(dg);
            } else {
              const g = new THREE.BoxGeometry(len, divH, p.divt);
              g.translate(xCenter, floor + divH / 2, -yPos);
              parts.push(g);
            }
          }
        }

      } else if (p.divMode === 'honeycomb' || p.divMode === 'hearts') {
        const adaptive = makeAdaptiveCellPartitions(
          layers.inner, p.divMode, p.divPatternSize, p.divt, floor,
          () => floor + divH,
          isPreview, layers.inner, p
        );
        parts.push(...adaptive.parts);
        maxScoop=Math.max(maxScoop,adaptive.maxScoop||0);
        cellWInfo = adaptive.cellSize || p.divPatternSize;
        cellDInfo = adaptive.cellSize || p.divPatternSize;
        if (!adaptive.count) guardMsgs.push('Nie zmieściła się pełna komora tego typu. Zwiększ wymiary pojemnika lub zmniejsz docelową wielkość komory.');

      } else if (p.divMode === 'radial') {
        const minRay = Math.min(...Array.from({ length: 20 }, (_, i) => clipRayToPoly(layers.inner, (2 * Math.PI * i) / 20)));
        const useCenterRing = p.centerPocket && (p.shape === 'star' || p.shape === 'circle' || p.shape === 'hex') && minRay >= 24;
        const centerR = useCenterRing ? Math.min(18, Math.max(10, minRay * 0.44)) : 0;

        if (useCenterRing) {
          const ringShape = new THREE.Shape();
          ringShape.absarc(0, 0, centerR + p.divt / 2, 0, Math.PI * 2, false);
          const ringHole = new THREE.Path();
          ringHole.absarc(0, 0, Math.max(9, centerR - p.divt / 2), 0, Math.PI * 2, true);
          ringShape.holes.push(ringHole);
          const rg = new THREE.ExtrudeGeometry(ringShape, { depth: divH, bevelEnabled: false, curveSegments: isPreview ? 24 : 36 });
          rg.rotateX(-Math.PI / 2); rg.translate(0, floor, 0);
          parts.push(rg);
        } else {
          const hub = new THREE.CylinderGeometry(Math.max(2.0, p.divt * 1.15), Math.max(2.0, p.divt * 1.15), divH, 16);
          hub.translate(0, floor + divH / 2, 0);
          parts.push(hub);
        }

        const nSpokes = p.radialCount;
        const baseAngle = (p.shape === 'star' && nSpokes === 5) ? (Math.PI / 2 + Math.PI / 5) : (Math.PI / 2);
        const startR = useCenterRing ? (centerR - overlap * 0.5) : 0;
        let actualSpokes = 0;
        for (let k = 0; k < nSpokes; k++) {
          const ang = baseAngle + (2 * Math.PI * k) / nSpokes;
          const maxDist = clipRayToPoly(layers.inner, ang);
          const spokeLen = (maxDist + overlap) - startR;
          const arcAtMid = ((2 * Math.PI) / nSpokes) * (maxDist * 0.65);
          if (spokeLen < 6 || arcAtMid < MIN_CELL_MM * 0.6) { skippedCount++; continue; }
          const midR = startR + spokeLen / 2;
          const pad=Math.max(FDM_BORDER_MM,p.patGap);
          const hubPad=useCenterRing?p.divt+pad:Math.max(2,p.divt*1.15)+pad+p.divt/Math.max(.15,Math.sin(Math.PI/nSpokes));
          const patterned=p.dividerPattern!=='solid'&&spokeLen>hubPad+pad+minDividerPatHole&&divH>2*pad+minDividerPatHole;
          const g=patterned?createZonedPatternWall(spokeLen,divH,p.divt,p.dividerPattern,[[-spokeLen/2+hubPad,spokeLen/2-pad-overlap]],pad,divH-pad,p.patSize,p.patGap,isPreview):new THREE.BoxGeometry(spokeLen,divH,p.divt);
          if(patterned)g.translate(0,-divH/2,-p.divt/2);
          g.rotateY(ang);
          g.translate(Math.cos(ang) * midR, floor + divH / 2, -Math.sin(ang) * midR);
          parts.push(g);
          actualSpokes++;
        }
        if (skippedCount > 0) guardMsgs.push(`Pominięto ${skippedCount} krótkich/wąskich przegród (< 18 mm).`);
        cellWInfo = Math.max(0, minRay - centerR);
        if(p.centerPocket&&!useCenterRing)guardMsgs.push('Brak miejsca na kieszeń środkową lub kształt jej nie obsługuje.');
        p={...p,actualSpokes,useCenterRing};
        cellDInfo = actualSpokes > 0 ? ((2 * Math.PI * minRay * 0.65) / actualSpokes) : minRay;
      }

      if (skippedCount > 0 && p.divMode !== 'radial') {
        guardMsgs.push(`Pominięto ${skippedCount} skrajnych odcinków przegród (zbyt wąskie miejsce w konturze).`);
      }
      if (p.hasLid && p.h - p.lidLip - LID_EXTRA_DROP_MM < floor + 6) {
        guardMsgs.push(`Niskie pudełko: po obniżeniu pod kołnierz i 2 mm luzu przegrody mają tylko ${divH.toFixed(1)} mm.`);
      }

      let shell=p._retryCSG?buildCSGShell(p,layers,floor,divH,isPreview,parts.slice(wallIndex+1)):p.pattern==='solid'?buildClosedPlainBox(p,layers,floor,divH,isPreview):buildClosedPatternShell(p,layers,floor,divH,isPreview,parts.slice(wallIndex+1));
      if(!shell || !meshIsValid(auditProductionMesh(shell.geometry))){
        shell?.geometry.dispose();shell=buildCSGShell(p,layers,floor,divH,isPreview,parts.slice(wallIndex+1));
      }
      parts[0].dispose();parts[wallIndex]?.dispose();parts.splice(0,wallIndex+1,shell.geometry);
      if(shell.patBlockedReason)patBlockedReason=shell.patBlockedReason;
      let joined;
      try{joined=fuseParts(parts,p,isPreview);}
      catch(error){
        if(!p._retryCSG)return buildBinGeometry({...p,_retryCSG:true},isPreview);
        throw error;
      }
      return {
        geometry: joined,
        actualSpokes:p.actualSpokes,useCenterRing:p.useCenterRing,layers, divH, floor, maxScoop,
        cellWInfo: Math.max(0, cellWInfo), cellDInfo: Math.max(0, cellDInfo),
        activeCols, activeRows,
        innerW: ib.x1 - ib.x0, innerD: ib.y1 - ib.y0,
        guardMsgs, patBlockedReason
      };
    }

    // V5.2: construct only the exterior boundary, without overlapping solids.
    function buildBoundarySolid(surfaces, walls) {
      const vertices = [];
      const tri = (a,b,c) => vertices.push(...a,...b,...c);
      const point = (p,y) => [p[0],y,-p[1]];
      for (const [outer, holes, y, up] of surfaces) {
        const loops = [outer,...holes].map(loop => ensureCCW(loop).map(p=>new THREE.Vector2(...p.map(v=>Math.abs(v)<1e-8?0:Math.fround(v)))));
        if(holes.length===1)for(const loop of loops)for(const v of loop)v.set(v.x-.173*v.y,v.y+.173*v.x);
        const faces = THREE.ShapeUtils.triangulateShape(loops[0],loops.slice(1));
        const pts = [outer,...holes].flatMap(loop=>ensureCCW(loop));
        for (const f of faces) {
          const [a,b,c] = f.map(i=>point(pts[i],y));
          const ny = (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
          if ((ny>0)===up) tri(a,b,c); else tri(a,c,b);
        }
      }
      for (const [loop,low,high,outward] of walls) {
        const pts = ensureCCW(loop);
        for(let i=0;i<pts.length;i++) {
          const j=(i+1)%pts.length;
          const a=point(pts[i],low), b=point(pts[j],low), c=point(pts[j],high), d=point(pts[i],high);
          if(outward) {tri(a,b,c);tri(a,c,d);} else {tri(a,c,b);tri(a,d,c);}
        }
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      g.computeVertexNormals();
      return mergeSimpleGeometries([g]);
    }

    function buildSymmetricLidHoles(p,layers) {
      if (!p.lidPattern || p.lidPattern==='solid') return [];
      const safe=p.lidLip>=1?layers.colIn:layers.outer, b=polyBounds(safe);
      const r=Math.max(1.5,Math.min(9,(p.lidPatternSize||6)/2));
      const gap=Math.max(FDM_RIB_MM,p.lidPatternGap||3.2), pitch=2*r+gap;
      const cx=0, cy=p.lidType==='knob'?-getLidKnobOffsetZ(p):(b.y0+b.y1)/2;
      const reserve=p.lidType==='knob'?p.lidSize/2+FDM_BORDER_MM:0;
      const margin=Math.max(FDM_BORDER_MM,p.wall), n=p.lidPattern==='hex'?6:p.lidPattern==='diamond'?4:16;
      const nx=Math.floor(Math.min(cx-b.x0,b.x1-cx)/pitch), ny=Math.floor(Math.min(cy-b.y0,b.y1-cy)/pitch);
      const groups=[];
      for(let ix=0;ix<=nx;ix++)for(let iy=0;iy<=ny;iy++) {
        const centers=[];
        for(const sx of ix?[-1,1]:[1])for(const sy of iy?[-1,1]:[1])centers.push([cx+sx*ix*pitch,cy+sy*iy*pitch]);
        if(!centers.every(([x,y])=>(!reserve||Math.hypot(x-cx,y-cy)>=reserve+r)&&pointInPoly([x,y],safe)&&pointToPolyEdgeDist([x,y],safe)>=r+margin))continue;
        groups.push({d:ix*ix+iy*iy,centers});
      }
      groups.sort((a,b)=>a.d-b.d);
      const holes=[];
      for(const group of groups){
        if(holes.length+group.centers.length>400) break;
        for(const [x,y] of group.centers)holes.push(Array.from({length:n},(_,k)=>[x+r*Math.cos(k*2*Math.PI/n),y+r*Math.sin(k*2*Math.PI/n)]));
      }
      return holes;
    }

    function buildLidGeometry(p, layers, isPreview = false) {
      const thick = Math.max(p.lidPattern&&p.lidPattern!=='solid'?FDM_LID_MM:1.6,p.lidThick), o=layers.outer, c=layers.colOut, i=layers.colIn;
      const holes=buildSymmetricLidHoles(p,layers);layers.lidHoleCount=holes.length;
      const holeWalls=holes.map(h=>[h,0,thick,false]);
      if(p.lidLip>=1 && polySignedArea(c)>10 && polySignedArea(i)>2) {
        return buildBoundarySolid([[o,holes,thick,true],[o,[c],0,false],[i,holes,0,false],[c,[i],-p.lidLip,false]],
          [[o,0,thick,true],[c,-p.lidLip,0,true],[i,-p.lidLip,0,false],...holeWalls]);
      }
      return buildBoundarySolid([[o,holes,thick,true],[o,holes,0,false]],[[o,0,thick,true],...holeWalls]);
    }

    function disposeObjectTree(obj) {
      if (!obj) return;
      obj.traverse(o => {
        if (o.geometry) { o.geometry.dispose(); o.geometry = null; }
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material.dispose();
          o.material = null;
        }
      });
    }

    function positionBinAssembly(p) {
      if (!binBoxGroup || !binLidGroup || !binKnobGroup) return;
      const hasLid = p.hasLid;
      const hasKnob = p.lidType === 'knob';
      binLidGroup.visible = hasLid;
      binKnobGroup.visible = hasKnob;

      if (!hasLid || binViewMode === 'fitted') {
        binBoxGroup.position.set(0, 0, 0);
        binLidGroup.rotation.set(0, 0, 0);
        binLidGroup.position.set(0, p.h + 0.08, 0);
        if (hasKnob) {
          const knobZ = getLidKnobOffsetZ(p);
          binKnobGroup.rotation.set(0, 0, 0);
          binKnobGroup.position.set(0, p.h + 0.08 + p.lidThick - 0.08, knobZ);
        }
      } else {
        const layout = computeBinLayout(p);
        binBoxGroup.position.set(layout.boxX, 0, 0);
        binLidGroup.rotation.set(Math.PI, 0, 0);
        binLidGroup.position.set(layout.lidX, p.lidThick, 0);
        if (hasKnob) {
          binKnobGroup.rotation.set(0, 0, 0);
          binKnobGroup.position.set(layout.knobX, 0, 0);
        }
      }
    }

    let lastFinalModelKey=null;
    const generatorErrorButton=document.createElement('button');
    generatorErrorButton.type='button';
    generatorErrorButton.className='tool-btn';
    generatorErrorButton.textContent='Kopiuj diagnostykę generatora';
    generatorErrorButton.style.display='none';
    btnBinDownload.after(generatorErrorButton);
    generatorErrorButton.addEventListener('click',async()=>{
      const report=JSON.stringify(window.spLastGeneratorError,null,2);
      try{await navigator.clipboard.writeText(report);generatorErrorButton.textContent='Skopiowano diagnostykę';}
      catch(e){prompt('Skopiuj i prześlij diagnostykę:',report);}
    });
    // Check actual per-part bounds in print orientation, not the combined layout.
    function getOversizePart(p) {
      const parts = [['Pojemnik', currentBinExportGeo]];
      if (p.hasLid) parts.push(['Pokrywka', currentLidExportGeo]);
      if (p.lidType === 'knob') parts.push(['Uchwyt', currentKnobExportGeo]);
      for (const [name, geo] of parts) {
        if (!geo) continue;
        geo.computeBoundingBox();
        const size = geo.boundingBox.getSize(new THREE.Vector3());
        // Tiny tolerance only for floating point coordinates.
        if(size.y>260.001)return name+' przekracza wysokość 260 mm.';
        if (size.x > CONFIG.bed[0] + 0.001 || size.z > CONFIG.bed[1] + 0.001) {
          return name + ' przekracza ' + CONFIG.bed.slice(0,2).join(' × ') +
            ' mm (' + size.x.toFixed(2) + ' × ' + size.z.toFixed(2) + ' mm). Zmniejsz wymiary.';
        }
      }
      return '';
    }
    function ensureExportModel(){
      const p = getBinParams();
      if(lastFinalModelKey!==JSON.stringify(p)||!currentBinExportGeo) {
        if(!updateBinUI(false)) return false;
      }
      const issue = getOversizePart(getBinParams());
      if(issue){binFitInfo.textContent=issue; binFitInfo.style.color='var(--danger, #dc2626)'; return false;}
      return true;
    }
    // A numeric companion for each generator slider, including dynamic profile and partition controls.
    // The existing range input remains the source of truth (including limits, step and all model events).
    function syncGeneratorNumberFields() {
      document.querySelectorAll('#bin-settings .slider-row input[type="range"]').forEach(range => {
        const row = range.closest('.slider-row');
        const factor = range.id === 'bin-pat-size' ? 2 : 1; // radius internally, nominal diameter in UI
        const format = value => String(Number((Number(value) * factor).toFixed(6)));
        let field = row.querySelector(':scope > .slider-number-entry');
        if (!field) {
          field = document.createElement('input');
          field.type = 'text';
          field.inputMode = 'decimal';
          field.autocomplete = 'off';
          field.spellcheck = false;
          field.className = 'slider-number-entry';
          if (range.id) field.id = range.id + '-number';
          row.classList.add('has-number-entry');
          range.insertAdjacentElement('afterend', field);
          let dirty = false;
          const refreshField = () => {
            if (!dirty) field.value = format(range.value);
          };
          const commit = () => {
            if (!dirty) return;
            dirty = false;
            const entered = field.value.trim().replace(',', '.');
            if (range.disabled || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(entered) || !Number.isFinite(Number(entered))) {
              refreshField();
              return;
            }
            const previous = range.value;
            // Native range sanitization clamps and snaps to the original step.
            range.value = String(Number(entered) / factor);
            refreshField();
            if (range.value !== previous) {
              range.dispatchEvent(new Event('input', { bubbles: true }));
              if (range.isConnected) range.dispatchEvent(new Event('change', { bubbles: true }));
            }
            refreshField(); // model-side constraints may further adjust the value
          };
          field.addEventListener('input', () => { dirty = true; });
          field.addEventListener('change', commit);
          field.addEventListener('blur', commit);
          field.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              if (event.key === 'Enter') commit();
              else { dirty = false; refreshField(); }
              field.blur();
            }
          });
          field.addEventListener('focus', () => field.select());
          range.addEventListener('input', refreshField);
          field.syncRangeValue = refreshField;
        }
        const label = row.querySelector('label');
        const readout = label?.querySelector('strong')?.textContent || '';
        const name = label?.querySelector('span')?.textContent || Array.from(label?.childNodes || []).filter(node => node.nodeType === 3).map(node => node.textContent).join(' ').trim() || 'Wartość';
        const unit = readout.includes('°')?'°':readout.includes('%') ? '%' : readout.includes('mm') ? 'mm' : '';
        if(label) label.dataset.unit=unit;field.setAttribute('aria-label', name.trim() + (unit ? ' (' + unit + ')' : '') + ' — wpisz wartość');
        field.title = 'Wpisz wartość (' + format(range.min || 0) + '–' + format(range.max || 100) + (unit ? ' ' + unit : '') + ', krok ' + format(range.step || 1) + ') i zatwierdź Enterem.';
        field.disabled = range.disabled;
        field.syncRangeValue();
      });
    }

    function binVolumeForPrice(p){
      if((p.hasLid&&!currentLidExportGeo)||(p.lidType==='knob'&&!currentKnobExportGeo))return null;
      if(!currentBinExportGeo || getOversizePart(p))return null;
      let volume=0,area=0;
      const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),u=new THREE.Vector3(),v=new THREE.Vector3(),cross=new THREE.Vector3();
      for(const g of [currentBinExportGeo,p.hasLid?currentLidExportGeo:null,p.lidType==='knob'?currentKnobExportGeo:null]){
        if(!g)continue;const pos=g.attributes.position,ix=g.index;let vol=0;
        for(let i=0;i<(ix?ix.count:pos.count);i+=3){a.fromBufferAttribute(pos,ix?ix.getX(i):i);b.fromBufferAttribute(pos,ix?ix.getX(i+1):i+1);c.fromBufferAttribute(pos,ix?ix.getX(i+2):i+2);vol+=a.dot(cross.crossVectors(b,c))/6;area+=cross.crossVectors(u.subVectors(b,a),v.subVectors(c,a)).length()/2;}
        volume+=Math.abs(vol)/1000;
      }
      if(!Number.isFinite(volume)||volume<=0||!Number.isFinite(area)||area<=0)return null;
      const shell=Math.min(volume,area/100*(CONFIG.wallThicknessMm/10)*1.15);
      const eff=(shell+Math.max(0,volume-shell)*.2)*CONFIG.massSafetyFactor;
      return eff;
    }
    function priceForMaterial(eff,id){
      const mat=CONFIG.materials.find(m=>m.id===id),q=CONFIG.quality.std;
      if(!mat||!Number.isFinite(eff)||eff<=0)return null;
      const hrs=eff/(26*mat.speed)*q.timeFactor+.12;
      const net=Math.max(CONFIG.minPriceSingle,((eff*mat.density/1000*mat.price*1.4)+(CONFIG.printerPrice/CONFIG.printerHours)*hrs+mat.power*CONFIG.energyPrice*hrs)*q.priceMult*1.22+CONFIG.setupFee);
      return Number.isFinite(net)?Math.round(net*(1+CONFIG.vat)*100)/100:null;
    }
    function liveBinPrice(p){return priceForMaterial(binVolumeForPrice(p),p.materialId)}
    function materialDescription(id){return CONFIG.materials.find(m=>m.id===id).name+', wyp. 20%, Standard 0.2 mm, Standard'}
    function showLiveBinPrice(p){document.getElementById('live-material').textContent=CONFIG.materials.find(m=>m.id===p.materialId).name;const price=liveBinPrice(p);document.getElementById('bin-live-price').textContent=price===null?'—':price.toFixed(2).replace('.',',')+' zł';document.getElementById('btn-bin-quote').disabled=price===null;}
    function updateBinUI(isPreview = false) {
      if(!CSG || !binScene) return false;
      if(!isPreview){
        clearTimeout(binFinalTimer);
        if(binRafId!==null)cancelAnimationFrame(binRafId);
        binRafId=null;
      }
      lastFinalModelKey=null;
      try{
        refreshBinModel(isPreview);
        if(!isPreview){lastFinalModelKey=JSON.stringify(window.spLastParams);showLiveBinPrice(window.spLastParams);}
        window.spLastGeneratorError=null;
        generatorErrorButton.style.display='none';
        generatorErrorButton.textContent='Kopiuj diagnostykę generatora';
        return true;
      }
      catch(error){
        document.getElementById('bin-live-price').textContent='—';document.getElementById('btn-bin-quote').disabled=true;
        console.error('SlowPrint: błąd geometrii',error);
        const msg=String(error?.message||'');
        const reason=!CSG?'wasm_unavailable':msg.includes('siatki')||msg.includes('siatka')?'mesh_validation':msg.includes('manifold')?'non_manifold':'geometry_exception';
        let audit=null;try{const i=msg.indexOf('{');if(i>=0){const value=JSON.parse(msg.slice(i));audit={};for(const k of ['triangles','malformed','nonFinite','degenerate','duplicate','boundary','nonManifold','winding'])if(Number.isFinite(value[k]))audit[k]=value[k];}}catch(_){}
        window.spReport('geometry',{reason,preview:isPreview,wasmReady:!!CSG,...(audit?{audit}:{})},window.spLastParams);
        window.spLastGeneratorError={version:'V6.72',error:String(error?.message||error),params:window.spLastParams,wasmReady:!!CSG,preview:isPreview};
        generatorErrorButton.style.display='';
        binFitInfo.textContent='Nie udało się przeliczyć modelu. '+(CSG?'Błąd geometrii.':'Silnik WebAssembly nie został uruchomiony.')+' Skopiuj diagnostykę.';
        divGuardNote.classList.remove('hidden');
        divGuardNote.classList.add('warn');
        divGuardNote.textContent=CSG?'Podgląd może przedstawiać poprzedni model. Zmień wzór lub rozmiar komór.':'Łączenie brył wymaga WebAssembly. Sprawdź ustawienia przeglądarki.';
        return false;
      } finally {
        syncGeneratorNumberFields();
      }
    }
    function refreshBinModel(isPreview){
      window.spFillReset?.();
      const p = getBinParams();
      document.querySelectorAll('[data-lid-pattern]').forEach(b=>{b.classList.toggle('active',b.dataset.lidPattern===p.lidPattern);b.setAttribute('aria-pressed',String(b.dataset.lidPattern===p.lidPattern));});

      for(const id of ['bin-lid-pat-size','bin-lid-pat-gap'])cutEl(id).closest('.slider-row').classList.toggle('hidden',p.lidPattern==='solid');
      window.spLastParams = p;
      document.getElementById('val-bin-w').textContent = `${p.w} mm`;
      document.getElementById('val-bin-d').textContent = `${p.d} mm`;
      document.getElementById('val-bin-h').textContent = `${p.hMax ?? p.h} mm`;
      document.getElementById('val-bin-cols').textContent = `${p.cols}`;
      document.getElementById('val-bin-rows').textContent = `${p.rows}`;
      if (p.boxStepRows > 1 && binBoxStepMode === 'manual') renderStepHeightsUI();
      document.getElementById('val-bin-box-step-rows').textContent = p.boxStepRows > 1 ? String(p.boxStepRows) : 'brak';
      document.getElementById('val-bin-radial').textContent = `${p.radialCount}`;
      document.getElementById('val-bin-divt').textContent = `${p.divt.toFixed(1)} mm`;
      cutEl('val-bin-blade-depth').textContent=p.bladeDepth+'%';
      cutEl('val-bin-blade-curve').textContent=p.bladeCurve+'%';
      document.getElementById('val-bin-divh').textContent = `${p.divh}% (${p.effDivH.toFixed(0)} mm)`;
      document.getElementById('val-bin-wall').textContent = `${p.wall.toFixed(1)} mm`;
      document.getElementById('val-bin-floor').textContent = `${p.floor.toFixed(1)} mm`;
      document.getElementById('val-bin-rad').textContent = `${p.rad} mm`;
      document.getElementById('val-bin-pat-size').textContent = `${(p.patSize*2).toFixed(1)} mm`;
      document.getElementById('val-bin-div-pattern-size').textContent = `${p.divPatternSize.toFixed(0)} mm`;
      document.getElementById('val-bin-pat-gap').textContent = `${p.patGap.toFixed(1)} mm`;
      document.getElementById('val-bin-lid-size').textContent = `${p.lidSize} mm`;
      document.getElementById('val-bin-lid-thick').textContent = `${p.lidThick.toFixed(1)} mm`;
      document.getElementById('val-bin-lid-pat-size').textContent = `${p.lidPatternSize} mm`;
      document.getElementById('val-bin-lid-pat-gap').textContent = `${p.lidPatternGap} mm`;
      document.getElementById('val-bin-lid-lip').textContent = `${p.lidLip} mm`;
      const tierStepLbl = document.getElementById('val-bin-tier-step');
      if (tierStepLbl) tierStepLbl.textContent = `${p.tierStep} mm`;
      const boxStepLbl = document.getElementById('val-bin-box-step-h');
      if (boxStepLbl) boxStepLbl.textContent = `${p.boxStepH}%`;

      const dimStr = p.shape === 'box' ? `${p.w} × ${p.d} × ${p.h} mm` : `Ø${p.w} × ${p.h} mm`;
      document.getElementById('bin-hud-dims').textContent = p.hasLid ? `${dimStr} (+ przykrywka)` : dimStr;
      binHudShape.textContent = SHAPE_LABELS[p.shape] || 'Pudełko';

      // Live accordion header summaries
      accSumShape.textContent = SHAPE_LABELS[p.shape] || 'Pudełko';
      accSumDims.textContent = p.shape === 'box'
        ? `${p.w}×${p.d}×${p.h} mm${p.boxStepRows > 1 ? (p.profileAngle?' · skos '+p.profileAngle+'°':' · łuk ' + p.boxStepRows + ' stref (X + Y)') : ''}`
        : `Ø${p.w}×${p.h} mm${p.boxStepRows > 1 ? (p.profileAngle?' · skos '+p.profileAngle+'°':' · łuk ' + p.boxStepRows + ' stref (X + Y)') : ''}`;
      accSumLid.textContent = p.hasLid ? `Z gałką (${KNOB_LABELS[p.knobShape] || p.knobShape})` : 'Brak';
      if (p.divMode === 'none') accSumDivs.textContent = 'Brak';
      else if (p.divMode === 'radial') accSumDivs.textContent = `Prom. ${p.radialCount}`;
      else if (p.divMode === 'honeycomb') accSumDivs.textContent = 'Plastry miodu';
      else if (p.divMode === 'hearts') accSumDivs.textContent = 'Mozaika 3D';
      else if (p.divMode === 'custom') accSumDivs.textContent = `Własna ${p.cols}×${p.rows}`;
      else accSumDivs.textContent = `Siatka ${p.cols}×${p.rows}`;
      accSumPat.textContent = `Boki: ${PATTERN_LABELS[p.pattern] || 'Pełne'} · przegrody: ${PATTERN_LABELS[p.dividerPattern] || 'Pełne'}`;

      const built = buildBinGeometry(p, isPreview);
      if(!isPreview){
        try{built.geometry=finalizePrintMesh(built.geometry);}
        catch(error){built.geometry.dispose();throw error;}
      }
      if(!isPreview&&(p.pattern!=='solid'||(p.divMode!=='none'&&p.dividerPattern!=='solid'))){
        const audit=auditProductionMesh(built.geometry);
        if(!meshIsValid(audit)){built.geometry.dispose();throw Error('Kontrola siatki: '+JSON.stringify(audit));}
      }
      if (built.patBlockedReason) {
        patternHeightNoteText.textContent = built.patBlockedReason;
        patternHeightNote.classList.remove('hidden');
      } else {
        patternHeightNote.classList.add('hidden');
      }
      if (currentBinExportGeo) currentBinExportGeo.dispose();
      currentBinExportGeo = built.geometry.clone();

      document.getElementById('val-bin-scoop').textContent = p.planter ? `${built.maxScoop.toFixed(1)} mm (ods. ${built.baseInset.toFixed(1)} mm)` : p.scoop > built.maxScoop + 0.5
        ? `${built.maxScoop.toFixed(0)} mm (maks.)`
        : `${p.scoop} mm`;

      built.geometry.computeBoundingBox();
      const actualHeight=built.geometry.boundingBox.max.y;
      if(p.divh>100 && p.divMode!=='none'){
        document.getElementById('bin-hud-dims').textContent=dimStr+' · z przegrodami '+actualHeight.toFixed(1)+' mm';
      }
      const noteParts = [...built.guardMsgs];
      wallInner=built.layers.inner;wallBounds=polyBounds(wallInner);
      if(p.divh>100&&p.divMode!=='none'&&actualHeight>p.h+.01)noteParts.push('Przegrody ponad obrysem · maks. wysokość modelu '+built.geometry.boundingBox.max.y.toFixed(1)+' mm.');
      
      if(['grid','custom'].includes(p.divMode)&&(built.activeCols!==p.cols||built.activeRows!==p.rows)){
        accSumDivs.textContent=(p.divMode==='custom'?'Własna ':'Siatka ')+built.activeCols+'×'+built.activeRows;
        noteParts.push('Dostępne miejsce ogranicza siatkę do '+built.activeCols+' × '+built.activeRows+'.');
      }
      if(p.hasLid && Number(document.getElementById('bin-lid-lip').max)<14)
        noteParts.push('Maksymalna długość kołnierza dla tej wysokości wynosi '+document.getElementById('bin-lid-lip').max+' mm.');
      
      if (p.hasLid && p.divMode !== 'none') {
        noteParts.unshift(`Przegrody obniżone pod kołnierz + 2 mm → maks. wys. ${p.maxDivH.toFixed(1)} mm.`);
      }
      divGuardNote.classList.toggle('hidden', noteParts.length === 0);
      divGuardNote.classList.toggle('warn', built.guardMsgs.length > 0);
      divGuardNote.textContent = noteParts.join(' ');

      if (p.divMode === 'custom' && !isPreview) {
        renderCustomSplitsUI(built.innerW, built.innerD);
      }

      if (built.isTieredCircle) {
        document.getElementById('bin-cell-info').innerHTML = `Koło schodkowe: <strong>${built.effTiers} piętra</strong> · min. szer. pierścienia <strong>${built.cellWInfo.toFixed(1)} mm</strong>`;
      } else if (p.divMode === 'none') {
        document.getElementById('bin-cell-info').innerHTML = `Pojedyncza komora · wys. ścianek ≈ <strong>${(p.h - built.floor).toFixed(1)} mm</strong>`;
      } else if (p.divMode === 'radial') {
        document.getElementById('bin-cell-info').innerHTML = `Układ promienisty (${built.actualSpokes??p.radialCount} ramion${built.useCenterRing ? ' + kieszeń śr.' : ''}) · wys. przegród <strong>${built.divH.toFixed(1)} mm</strong>`;
      } else if (p.divMode === 'honeycomb' || p.divMode === 'hearts') {
        document.getElementById('bin-cell-info').innerHTML = `${p.divMode === 'honeycomb' ? 'Komory sześciokątne' : 'Komory mozaikowe'} · docelowy rozmiar <strong>${p.divPatternSize.toFixed(0)} mm</strong> · wys. przegród <strong>${built.divH.toFixed(1)} mm</strong>`;
      } else {
        document.getElementById('bin-cell-info').innerHTML = `Najmniejsza komora: <strong>${built.cellWInfo.toFixed(1)} × ${built.cellDInfo.toFixed(1)} mm</strong> · wys. przegród <strong>${built.divH.toFixed(1)} mm</strong>`;
      }

      const layInfo = computeBinLayout(p);
      if (p.hasLid) {
        binFitInfo.textContent = layInfo.totalW > CONFIG.bed[0]
          ? `✓ Każdy element ≤ 240×240×260 mm (na stole: ${Math.round(layInfo.totalW)}×${p.d} mm – druk pojedynczo)`
          : `✓ Komplet mieści się na 1 stole (240×240×260 mm · luz ${LID_CLEARANCE_MM} mm)`;
      } else {
        binFitInfo.textContent = `✓ Mieści się w 240×240×260 mm`;
      }

      if (currentLidExportGeo) { currentLidExportGeo.dispose(); currentLidExportGeo = null; }
      if (currentKnobExportGeo) { currentKnobExportGeo.dispose(); currentKnobExportGeo = null; }

      cutEl('lidSpaceNotice').hidden=true;let lidGeoLocal = null;
      if (p.hasLid) {
        lidGeoLocal = buildLidGeometry(p, built.layers, isPreview);
        if(p.lidPattern!=='solid'&&!built.layers.lidHoleCount){
          cutEl('lidSpaceNotice').hidden=false;
        }
        if(!isPreview)lidGeoLocal=finalizePrintMesh(lidGeoLocal);
        const lidPrint = lidGeoLocal.clone();
        lidPrint.rotateX(Math.PI);
        lidPrint.translate(0, p.lidThick, 0);
        currentLidExportGeo = lidPrint;
      }

      let knobGeoLocal = null;
      if (p.lidType === 'knob') {
        knobGeoLocal = buildKnobGeometry(p, isPreview);
        if(!isPreview)knobGeoLocal=finalizePrintMesh(knobGeoLocal);
        currentKnobExportGeo = knobGeoLocal.clone();
      }

      const oversizePart = getOversizePart(p);
      if (oversizePart) binFitInfo.textContent = oversizePart;
      binFitInfo.style.color = oversizePart ? 'var(--danger, #dc2626)' : 'var(--ok)';

      // Dynamic build plate grid sized to hold the complete side-by-side assembly!
      const layout = computeBinLayout(p);
      const needSpan = (p.hasLid && binViewMode === 'side')
        ? Math.max(layout.totalW + 24, p.d + 24, p.h * 1.5 + 24)
        : Math.max(p.w + 20, p.d + 20, p.h * 1.5 + 20);
      const desiredExtent = needSpan <= CONFIG.bed[0] ? CONFIG.bed[0] : Math.min(1280, Math.ceil(needSpan / 64) * 64);

      if (binScene && desiredExtent !== binGridExtent) {
        binGridExtent = desiredExtent;
        binGridGroup = refreshSceneTheme(binScene, binGridGroup, binGridExtent, htmlEl.getAttribute('data-theme') || 'light', false);
        const kl = binScene.userData.keyLight;
        if (kl) {
          const sCam = Math.max(190, binGridExtent * 0.62);
          kl.shadow.camera.left = -sCam; kl.shadow.camera.right = sCam;
          kl.shadow.camera.top = sCam; kl.shadow.camera.bottom = -sCam;
          kl.shadow.camera.far = Math.max(900, binGridExtent * 3);
          kl.shadow.camera.updateProjectionMatrix();
        }
      }

      if (binScene) {
        if (binBoxGroup) { binScene.remove(binBoxGroup); disposeObjectTree(binBoxGroup); }
        if (binLidGroup) { binScene.remove(binLidGroup); disposeObjectTree(binLidGroup); }
        if (binKnobGroup) { binScene.remove(binKnobGroup); disposeObjectTree(binKnobGroup); }

        const cBox = getBinColor(binColors.box), cLid = getBinColor(binColors.lid), cKnob = getBinColor(binColors.knob);
        const boxMat = new THREE.MeshStandardMaterial({ color: cBox.hex, roughness: cBox.roughness, metalness: cBox.metalness, envMapIntensity: 0.78, bumpMap: fdmBumpTex, bumpScale: 0.05 });
        const lidMat = new THREE.MeshStandardMaterial({ color: cLid.hex, roughness: cLid.roughness, metalness: cLid.metalness, envMapIntensity: 0.8, bumpMap: fdmBumpTex, bumpScale: 0.04 });
        const knobMat = new THREE.MeshStandardMaterial({ color: cKnob.hex, roughness: cKnob.roughness, metalness: cKnob.metalness, envMapIntensity: 0.85 });

        binBoxGroup = new THREE.Group();
        const boxMesh = new THREE.Mesh(built.geometry, boxMat);
        boxMesh.castShadow = true; boxMesh.receiveShadow = true;
        boxMesh.userData.partType = 'box';
        binBoxGroup.add(boxMesh);
        binScene.add(binBoxGroup);

        binLidGroup = new THREE.Group();
        if (lidGeoLocal) {
          const lm = new THREE.Mesh(lidGeoLocal, lidMat);
          lm.castShadow = true; lm.receiveShadow = true;
          lm.userData.partType = 'lid';
          binLidGroup.add(lm);
        } else {
          lidMat.dispose();
        }
        binScene.add(binLidGroup);

        binKnobGroup = new THREE.Group();
        if (knobGeoLocal) {
          const km = new THREE.Mesh(knobGeoLocal, knobMat);
          km.castShadow = true; km.receiveShadow = true;
          km.userData.partType = 'knob';
          binKnobGroup.add(km);
        } else {
          knobMat.dispose();
        }
        binScene.add(binKnobGroup);

        positionBinAssembly(p);
      } else {
        built.geometry.dispose();
        if (lidGeoLocal) lidGeoLocal.dispose();
        if (knobGeoLocal) knobGeoLocal.dispose();
      }
    }

    function scheduleBinUpdate() {
      document.getElementById('bin-live-price').textContent='Przeliczanie…';document.getElementById('btn-bin-quote').disabled=true;
      const p = getBinParams();
      const heavy = p.divMode!=='none' || p.pattern !== 'solid' || p.dividerPattern !== 'solid' || (p.hasLid && p.lidPattern !== 'solid') || p.boxStepRows > 1 || p.scoop > 0;
      if ((!heavy || p.planter) && !binRafId) binRafId = requestAnimationFrame(() => { binRafId = null; updateBinUI(true); });
      clearTimeout(binFinalTimer);
      binFinalTimer = setTimeout(() => { if (binRafId !== null) { cancelAnimationFrame(binRafId); binRafId = null; } updateBinUI(false); }, heavy ? 260 : 140);
    }

    function initBin3D() {
      const bStage = document.getElementById('bin-stage'), bCanvas = document.getElementById('bin-canvas');
      binScene = new THREE.Scene();
      binCamera = new THREE.PerspectiveCamera(45, (bStage.clientWidth || 600) / (bStage.clientHeight || 500), 0.1, 6000);
      try {
      binRenderer = new THREE.WebGLRenderer({ canvas: bCanvas, antialias: true, powerPreference: 'high-performance' });
      binRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      binRenderer.setSize(bStage.clientWidth || 600, bStage.clientHeight || 500);
      setupStudioLighting(binScene, binRenderer);
      binControls = new OrbitControls(binCamera, binRenderer.domElement);
      binControls.enableDamping = true; binControls.dampingFactor = 0.08;
      binControls.autoRotate = false;
      binControls.autoRotateSpeed = 2.4;
      binControls.rotateSpeed = 1.5;
      binControls.enablePan = true;
      binControls.screenSpacePanning = true;
      binControls.panSpeed = 1.15;
      binControls.maxDistance = 2800;
      binGridGroup = refreshSceneTheme(binScene, binGridGroup, binGridExtent, htmlEl.getAttribute('data-theme') || 'light', false);

      // Raycaster: click directly on box, lid or knob to pick its color!
      bindWalls(bCanvas); bindProfileHandles(bCanvas);
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downX = 0, downY = 0;
      bCanvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
      bCanvas.addEventListener('pointerup', (e) => {
        if (dragWall || Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        const rect = bCanvas.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, binCamera);
        const targets = [binBoxGroup, binLidGroup, binKnobGroup].filter(g => g && g.visible);
        const hits = raycaster.intersectObjects(targets, true);
        if (!hits.length) {
          closeBinColorPopover();
          return;
        }
        const hitPart = hits[0].object.userData.partType || 'box';
        openBinColorPopover(hitPart, e.clientX - rect.left, e.clientY - rect.top);
      });

      bCanvas.addEventListener('dblclick', (e) => {if(editingWalls)return;
        const rect = bCanvas.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, binCamera);
        const targets = [binBoxGroup, binLidGroup, binKnobGroup].filter(g => g && g.visible);
        const hits = raycaster.intersectObjects(targets, true);
        if (hits.length) {
          shiftCameraTargetTo(hits[0].point);
          closeBinColorPopover();
        }
      });

      } catch(error) {
        console.warn('SlowPrint: podgląd generatora niedostępny',error);
        binControls?.dispose();binRenderer?.dispose();binControls=undefined;binRenderer=undefined;
        document.getElementById('bin-tools').hidden=true;
        document.getElementById('smart-fill').hidden=true;
        bCanvas.hidden=true;
        bStage.classList.add("no-webgl");
        bStage.querySelector(".hud > .hud-pill:last-child").textContent="Podgląd 3D niedostępny";
      }
      syncShapeUI();
      syncLidModeUI();
      syncDivModeUI();
      updateBinUI(false);
      frameBinCamera(getBinParams());
    }

    btnBinPanMode.addEventListener('click', () => {
      if (!binControls) return;
      binPanMode = !binPanMode;
      binControls.screenSpacePanning = true;
      binControls.mouseButtons.LEFT = binPanMode ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      binControls.touches.ONE = binPanMode ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
      btnBinPanMode.classList.toggle('active', binPanMode);
      btnBinPanMode.setAttribute('aria-pressed', String(binPanMode));
      btnBinPanMode.textContent = binPanMode ? '⟳ Obracaj' : '✋ Przesuń';
    });

    const btnAutoRotateBin = document.getElementById('btn-auto-rotate-bin');
    btnAutoRotateBin.addEventListener('click', () => {
      if (!binControls) return;
      binControls.autoRotate = !binControls.autoRotate;
      btnAutoRotateBin.classList.toggle('active', binControls.autoRotate);
      btnAutoRotateBin.setAttribute('aria-pressed', String(binControls.autoRotate));
      btnAutoRotateBin.textContent = binControls.autoRotate ? '⏸ Obrót' : '⟳ Obrót';
    });

    document.getElementById('btn-bin-cam-reset').addEventListener('click', () => {
      frameBinCamera(getBinParams());
    });

    document.querySelectorAll('[data-lid-pattern]').forEach(b=>b.addEventListener('click',()=>{document.getElementById('bin-lid-pattern').value=b.dataset.lidPattern;updateBinUI(false);}));
    document.getElementById('bin-lid-pattern').addEventListener('change',()=>updateBinUI(false));
    ['bin-w','bin-d','bin-h','bin-cols','bin-rows','bin-radial','bin-divt','bin-divh','bin-blade-depth','bin-blade-curve','bin-scoop','bin-wall','bin-floor','bin-rad','bin-pat-size','bin-pat-gap','bin-div-pattern-size','bin-lid-size','bin-lid-thick','bin-lid-lip','bin-lid-pat-size','bin-lid-pat-gap'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        if (!['bin-pat-size','bin-pat-gap','bin-div-pattern-size','bin-lid-size','bin-lid-thick','bin-lid-lip','bin-lid-pat-size','bin-lid-pat-gap'].includes(id)) {
          document.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('active'));
        }
        if ((id === 'bin-cols' || id === 'bin-rows') && binDivMode === 'custom') {
          const p = getBinParams();
          renderCustomSplitsUI(Math.max(20, p.w - 2 * p.wall), Math.max(20, p.d - 2 * p.wall));
        }
        if (id === 'bin-h') frameBinCamera(getBinParams());
        scheduleBinUpdate();
      });
      el.addEventListener('change', () => {
        clearTimeout(binFinalTimer);
        if (binRafId !== null) { cancelAnimationFrame(binRafId); binRafId = null; }
        const prevExtent = binGridExtent;
        updateBinUI(false);
        if (id === 'bin-h' || ((id === 'bin-w' || id === 'bin-d') && binGridExtent !== prevExtent)) {
          frameBinCamera(getBinParams());
        }
      });
    });

    document.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pr = BIN_PRESETS[btn.dataset.preset];
        if (!pr) return;
        document.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('active', b === btn));
        applyBinParamsToUI(pr);
      });
    });

    function buildCompleteSetGeo(p, withVertexColors = false) {
      const layout = computeBinLayout(p);
      const geoms = [];
      const cols = [];

      const bGeo = currentBinExportGeo.clone();
      bGeo.translate(layout.boxX, 0, 0);
      geoms.push(bGeo);
      cols.push(p.colors.boxHex);

      if (p.hasLid && currentLidExportGeo) {
        const lGeo = currentLidExportGeo.clone();
        lGeo.translate(layout.lidX, 0, 0);
        geoms.push(lGeo);
        cols.push(p.colors.lidHex);
      }
      if (p.lidType === 'knob' && currentKnobExportGeo) {
        const kGeo = currentKnobExportGeo.clone();
        kGeo.translate(layout.knobX, 0, 0);
        geoms.push(kGeo);
        cols.push(p.colors.knobHex);
      }
      return mergeSimpleGeometries(geoms, withVertexColors ? cols : null);
    }

    // V5.1: diagnostic topology audit; quantization is not a mesh repair.
    function auditProductionMesh(geometry, eps = 0.00001) {
      const p = geometry.attributes.position, ix = geometry.index;
      const count = ix ? ix.count : p.count;
      const r = { triangles: Math.floor(count / 3), malformed: count % 3, nonFinite: 0, degenerate: 0, duplicate: 0, boundary: 0, nonManifold: 0, winding: 0 };
      const edges = new Map(), faces = new Set();
      for (let i = 0; i + 2 < count; i += 3) {
        const v = [0,1,2].map(j => { const k = ix ? ix.getX(i+j) : i+j; return [p.getX(k),p.getY(k),p.getZ(k)]; });
        if (!v.flat().every(Number.isFinite)) { r.nonFinite++; continue; }
        const keys = v.map(a => a.map(x => eps > 0 ? Math.round(x/eps) : x).join(','));
        const a = v[1].map((x,j)=>x-v[0][j]), b = v[2].map((x,j)=>x-v[0][j]);
        const cross = [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
        if (new Set(keys).size !== 3 || Math.hypot(...cross) <= 1e-12) { r.degenerate++; continue; }
        const face = [...keys].sort().join('|');
        if (faces.has(face)) r.duplicate++;
        faces.add(face);
        for (let j=0;j<3;j++) {
          const x=keys[j], y=keys[(j+1)%3], forward=x<y;
          const key=forward?x+'|'+y:y+'|'+x;
          const e=edges.get(key)||[0,0]; e[0]++; e[1]+=forward?1:-1; edges.set(key,e);
        }
      }
      for (const [n,d] of edges.values()) {
        if(n===1) r.boundary++;
        else if(n>2) r.nonManifold++;
        else if(d!==0) r.winding++;
      }
      return r;
    }

    function geometryToBinarySTL(geometry) {
      const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      const xyz=geo.attributes.position;
      for(let i=0;i<xyz.count;i++){const y=xyz.getY(i),z=xyz.getZ(i);xyz.setXYZ(i,xyz.getX(i),-z,y);}
      xyz.needsUpdate=true;
      const pos = geo.attributes.position, triCount = Math.floor(pos.count / 3);
      const buffer = new ArrayBuffer(84 + triCount * 50), view = new DataView(buffer);
      const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), cb = new THREE.Vector3(), ab = new THREE.Vector3();
      view.setUint32(80, triCount, true);
      let offset = 84;
      for (let i = 0; i < triCount; i++) {
        vA.fromBufferAttribute(pos, i * 3); vB.fromBufferAttribute(pos, i * 3 + 1); vC.fromBufferAttribute(pos, i * 3 + 2);
        cb.subVectors(vC, vB); ab.subVectors(vA, vB); cb.cross(ab).normalize();
        view.setFloat32(offset, cb.x, true); offset += 4; view.setFloat32(offset, cb.y, true); offset += 4; view.setFloat32(offset, cb.z, true); offset += 4;
        for (const v of [vA, vB, vC]) { view.setFloat32(offset, v.x, true); offset += 4; view.setFloat32(offset, v.y, true); offset += 4; view.setFloat32(offset, v.z, true); offset += 4; }
        view.setUint16(offset, 0, true); offset += 2;
      }
      geo.dispose();
      return buffer;
    }


    // Portable project code schema 1. No personal data or STL bytes.
    const projectKeys='shape planter w d h wall floor rad tierStep tierRaised boxStepRows doubleCut cutDrop profileAngle profileX boxStepH boxStepMode boxStepRowH divMode cols rows radialCount centerPocket divPatternSize customX customY divt divh scoop pattern dividerPattern patSize patGap lidPattern lidPatternSize lidPatternGap lidType knobShape lidSize lidThick lidLip bladeDepth bladeLength bladeCurve'.split(' ');
    function projectEncode(p){
      const a=projectKeys.map(k=>p[k]??(k.startsWith('blade')?0:null));if(p.materialId&&p.materialId!=='pla')a.push(p.materialId);a.push([p.colors.boxId,p.colors.lidId,p.colors.knobId]);
      return 'SP1.'+btoa(JSON.stringify(a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    }
    function projectDecode(code){
      if(!/^SP1\.[A-Za-z0-9_-]{1,12000}$/.test(code))throw Error('Nieprawidłowy format kodu.');
      const a=JSON.parse(atob(code.slice(4).replace(/-/g,'+').replace(/_/g,'/')));
      const materialId=Array.isArray(a)&&a.length===projectKeys.length+2?a.splice(-2,1)[0]:'pla';
      if(!CONFIG.materials.some(m=>m.id===materialId))throw Error('Nieznany materiał.');
      if(Array.isArray(a)&&a.length===projectKeys.length-2)a.splice(a.length-1,0,0,0,100);
      if(Array.isArray(a)&&a.length===projectKeys.length)a.splice(a.length-1,0,100);
      if(!Array.isArray(a)||a.length!==projectKeys.length+1)throw Error('Nieznany schemat projektu.');
      const p=Object.fromEntries(projectKeys.map((k,i)=>[k,a[i]]));
      const enums={shape:['box','circle','hex','heart','star'],divMode:Object.keys(DIV_MODE_LABELS),pattern:Object.keys(PATTERN_LABELS),dividerPattern:Object.keys(PATTERN_LABELS),lidPattern:['solid','hex','circles','diamond'],lidType:['none','knob'],knobShape:Object.keys(KNOB_LABELS),boxStepMode:['auto','manual']};
      for(const k of projectKeys){const v=p[k];if(enums[k]){if(!enums[k].includes(v))throw Error('Nieprawidłowe pole '+k);}else if(['planter','tierRaised','doubleCut','centerPocket'].includes(k)){if(typeof v!=='boolean')throw Error('Nieprawidłowe pole '+k);}else if(['profileX','boxStepRowH','customX','customY'].includes(k)){if(!Array.isArray(v)||v.length>16||!v.every(n=>Number.isFinite(n)&&n>=0&&n<=260))throw Error('Nieprawidłowy profil '+k);}else if(!Number.isFinite(v)||v<(k==='bladeDepth'?-100:0)||v>(k==='bladeDepth'||k==='bladeCurve'?100:260))throw Error('Nieprawidłowe pole '+k);}
      const c=a.at(-1);if(!Array.isArray(c)||c.length!==3||!c.every(v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(v)))throw Error('Nieprawidłowe kolory.');
      if(p.profileX.length!==4||p.boxStepRows<1||p.boxStepRows>4||!Number.isInteger(p.boxStepRows))throw Error('Nieprawidłowy profil.');
      return {...p,materialId,hMax:p.h,boxStepHeightUnit:'percent',colors:{boxId:c[0],lidId:c[1],knobId:c[2]}};
    }
    const projectStatus=msg=>cutEl('sp-code-status').textContent=msg;
    function projectLog(p){
      const code=projectEncode(p);cutEl('sp-project-code').value=code;
      try{const rows=JSON.parse(localStorage.getItem('sp_project_log_1')||'[]');let row=rows.find(r=>r.code===code);if(!row){row={code,version:'V6.72',first:new Date().toISOString(),downloads:0};rows.push(row);}row.downloads++;row.last=new Date().toISOString();localStorage.setItem('sp_project_log_1',JSON.stringify(rows));projectStatus('Kod zapisany w raporcie lokalnym.');}catch(e){projectStatus('Kod gotowy, zapis lokalny niedostępny. Skopiuj kod.');}
      return code;
    }
    cutEl('sp-code-create').onclick=()=>{try{cutEl('sp-project-code').value=projectEncode(getBinParams());projectStatus('Kod gotowy do skopiowania.');}catch(e){projectStatus(e.message);}};
    cutEl('sp-code-copy').onclick=async()=>{const el=cutEl('sp-project-code');if(!el.value){projectStatus('Najpierw wygeneruj kod.');return;}try{await navigator.clipboard.writeText(el.value);projectStatus('Kod skopiowany.');}catch(e){el.select();projectStatus('Zaznaczony kod skopiuj ręcznie.');}};
    cutEl('sp-code-input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();cutEl('sp-code-load').click();}});
    cutEl('sp-code-load').onclick=()=>{try{const p=projectDecode(cutEl('sp-code-input').value.trim());cutEl('bin-settings').classList.add('advanced');document.querySelectorAll('[data-level]').forEach(b=>{b.classList.toggle('active',b.dataset.level==='advanced');b.setAttribute('aria-pressed',String(b.dataset.level==='advanced'));});applyBinParamsToUI(p);cutEl('sp-project-code').value=projectEncode(getBinParams());projectStatus(projectEncode(getBinParams())===projectEncode(p)?'Odtworzono parametry.':'Wczytano projekt; generator dostosował część parametrów do ograniczeń.');}catch(e){projectStatus('Błąd: '+e.message);}};
    cutEl('sp-code-report').onclick=()=>{try{const blob=new Blob([localStorage.getItem('sp_project_log_1')||'[]'],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='SlowPrint-raport-projektow.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){projectStatus(e.message);}};

    // Single free STL download: ALWAYS complete set side-by-side (Z-up binary STL)
    btnBinDownload.addEventListener('click', () => {
      if(!ensureExportModel()){alert(binFitInfo.textContent);return;}
      const p = getBinParams();
      const setGeo = buildCompleteSetGeo(p, false);
      let blob;
      try {
        const r = auditProductionMesh(setGeo,0);
        const parts = {body:auditProductionMesh(currentBinExportGeo)};
        if(p.hasLid && currentLidExportGeo) parts.lid=auditProductionMesh(currentLidExportGeo);
        if(p.lidType==='knob' && currentKnobExportGeo) parts.knob=auditProductionMesh(currentKnobExportGeo);
        const issueCount = a => a.degenerate+a.duplicate+a.boundary+a.nonManifold+a.winding+a.nonFinite+a.malformed;
        const partSummary = Object.entries(parts).map(([name,a])=>`${({body:'Pojemnik',lid:'Pokrywka',knob:'Uchwyt'})[name]}: ${issueCount(a)} (deg. ${a.degenerate}, non-manifold ${a.nonManifold})`).join('\n');
        console.info('SlowPrint V6.72 — diagnostyka STL', r);
        if (!meshIsValid(r) || Object.values(parts).some(a=>!meshIsValid(a))) window.spReport('stl',{...r,parts},p);
        if (!r.triangles || r.malformed || r.nonFinite) {
          alert('Eksport zablokowany: pusta lub nieprawidłowa geometria.');
          return;
        }
        if (r.degenerate || r.duplicate || r.boundary || r.nonManifold || r.winding || Object.values(parts).some(a=>!meshIsValid(a))) {
          const msg = `Wykryto potencjalne problemy siatki STL:\nTrójkąty zdegenerowane: ${r.degenerate}\nPowielone trójkąty: ${r.duplicate}\nOtwarte krawędzie: ${r.boundary}\nKrawędzie non-manifold: ${r.nonManifold}\nNiezgodna orientacja krawędzi: ${r.winding}\n\nElementy przed rozmieszczeniem:\n${partSummary}\n\nEksport diagnostyczny mimo ostrzeżeń?`;
          if (p.pattern !== 'solid' || (p.divMode !== 'none' && p.dividerPattern !== 'solid')) { alert(msg.split('Eksport diagnostyczny')[0] + 'Eksport wzoru zablokowany: siatka nie przeszła kontroli. Raport zostanie wysłany, jeśli diagnostyka jest włączona.'); return; }
          alert(msg.split('Eksport diagnostyczny')[0] + 'Eksport zablokowany: siatka nie jest domknięta.'); return;
        }
        blob = new Blob([geometryToBinarySTL(setGeo)], { type: 'application/octet-stream' });
      } catch (error) {
        console.error('SlowPrint: błąd eksportu', error);
        window.spReport('export',{type:error instanceof TypeError?'TypeError':'Error'},p);
        alert('Nie udało się przygotować STL.');
        return;
      } finally { setGeo.dispose(); }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `slowprint-${p.shape}-${p.w}x${p.d}x${p.h}${p.hasLid ? '-komplet' : ''}.stl`;
      a.click();
      try{projectLog(p);}catch(e){console.warn(e);}
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    document.getElementById('btn-bin-save').addEventListener('click', (e) => {
      const p = getBinParams();
      if(!ensureExportModel()){alert(binFitInfo.textContent);return}
      wishlist.bins.unshift(p);
      if (wishlist.bins.length > 15) wishlist.bins.pop();
      saveWishlist();
      const btn = e.currentTarget;
      const old = '♥ Zapisz projekt';
      btn.textContent = '✓ Zapisano w ♥';
      setTimeout(() => { btn.textContent = old; }, 1100);
    });

    // Always sends complete set (with per-part vertex colors!) to Calculator
    document.getElementById('btn-bin-quote').addEventListener('click', () => {
      if(!ensureExportModel()){alert(binFitInfo.textContent);return;}
      const p = getBinParams();
      const quoteGeo = buildCompleteSetGeo(p, true);
      const audit=auditProductionMesh(quoteGeo,0);
      if(!meshIsValid(audit)){
        quoteGeo.dispose();
        window.spReport('quote_mesh',audit,p);
        window.spLastGeneratorError={version:'V6.72',error:'Kontrola kompletu do wyceny',audit,params:p};
        generatorErrorButton.style.display='';
        alert('Komplet nie przeszedł kontroli siatki. Skopiuj diagnostykę generatora.');
        return;
      }
      quoteGeo.dispose();
      const quoteVolume=binVolumeForPrice(p),price=priceForMaterial(quoteVolume,p.materialId);
      if(price===null){showLiveBinPrice(p);return;}
      const productCode=projectEncode(p);
      addToCart({id:'bin-live-'+productCode,productCode,generatorVersion:'V6.72',name:`Generator 3D: ${SHAPE_LABELS[p.shape]} (${p.w}×${p.d}×${p.h} mm${p.hasLid?' + przykrywka':''})`,details:materialDescription(p.materialId),materialId:p.materialId,quoteVolume,binSpec:formatBinSpecLine(p),isExternalStl:false,unitPriceGross:price,qty:1});
      document.getElementById('order-status').classList.add('hidden');cartModal.classList.add('open');
    });

// Visualization only. Never included in STL, pricing or the saved container geometry.
const fillPreview = (() => {
  const el=id=>document.getElementById(id);
  let apiPromise,world,group,bodies=[],last=0,acc=0,token=0,paused=false,bounds,kind,kit='office',effect,more,idle=false,elapsed=0,report='',lost=0;
  let variant=0,nextVariant=0;
  const scale=.01;
  function status(s,visible=false){const output=el('fill-status');output.textContent=s;output.hidden=!visible;}
  function clear(message='Pojemnik pusty.',showError=false){
    token++; idle=false; effect=null;more=null;lost=0;elapsed=0;el('sf-more').disabled=true;el('fill-pause').hidden=true; last=0; acc=0; paused=false;
    if(group){group.removeFromParent();group.traverse(m=>{if(m.isInstancedMesh)m.dispose()});disposeObjectTree(group);group=null;}
    if(world){world.free();world=null;} bodies=[];
    el('fill-pause').textContent='Pauza';status(message,showError);
  }
  function load(){
    return apiPromise ||= (async()=>{
      const m=await import('/assets/rapier-0.17.3.209e16cd4e7f.js');const r=m.default||m;
      await r.init('/assets/rapier-0.17.3.ed77ae07ee01.wasm');return r;
    })().catch(e=>{apiPromise=null;throw e;});
  }
  let R;
  function addMeshCollider(mesh){
    const g=mesh.geometry, pos=g.getAttribute('position'); if(!pos||pos.count<3)return;
    const vertices=new Float32Array(pos.count*3), v=new THREE.Vector3();
    mesh.updateWorldMatrix(true,false);
    for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);vertices.set([v.x*scale,v.y*scale,v.z*scale],i*3);}
    const indices=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:pos.count},(_,i)=>i);
    world.createCollider(R.ColliderDesc.trimesh(vertices,indices).setFriction(0.65).setRestitution(0.08));
  }
  function part(parent,geo,mat,y=0){const m=new THREE.Mesh(geo,mat);m.position.y=y;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  // Office preview: fixed millimetre dimensions, conservative mesh-based packing.
  const officeTypes=[{name:'Ołówek',l:175,w:7.5,h:7.5,type:0},{name:'Długopis',l:150,w:10,h:10,type:1},{name:'Marker',l:137,w:15,h:15,type:2},{name:'Zakreślacz',l:105,w:27,h:18,type:3},{name:'Gumka',l:65,w:23,h:12,type:4}];
  function officeModel(t,n){
    const o=new THREE.Group(), colors=[0x345d9c,0xc54e53,0x459477,0xe5b842,0x9567b7];
    const mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.48}); const c=mat(colors[n%5]), dark=mat(0x30343a), wood=mat(0xd8b582), white=mat(0xf0eee6);
    const cyl=(r1,r2,l,y,m,seg=24)=>part(o,new THREE.CylinderGeometry(r1,r2,l,seg),m,y);
    if(t.type===0){cyl(3.75,3.75,t.l-13,-6.5,c,6);cyl(0.7,3.75,11,t.l/2-7.5,wood,6);cyl(0,0.7,2,t.l/2-1,dark,6);}
    else if(t.type===1){cyl(4,4,112,-19,c,6);cyl(5,5,38,56,c);const clip=part(o,new THREE.BoxGeometry(1,27,2),c,24);clip.position.x=4.5;}
    else if(t.type===2){cyl(6.5,6.5,95,-21,white);cyl(7.5,7.5,42,47.5,c);}
    else if(t.type===3){part(o,new THREE.BoxGeometry(27,75,18),c,-15);part(o,new THREE.BoxGeometry(27,30,18),dark,37.5);}
    else {for(const y of [-23.75,23.75])part(o,new THREE.BoxGeometry(22.6,17.5,11.6),white,y);part(o,new THREE.BoxGeometry(23,30,12),c);}
    return o;
  }
  // Millimetres in world coordinates. Project the highest surface of each triangle.
  function cavities(){
    const base=getBinParams().floor, step=Math.max(.5,Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)/650), ox=bounds.min.x-step, oz=bounds.min.z-step;
    const W=Math.ceil((bounds.max.x-ox)/step)+2,H=Math.ceil((bounds.max.z-oz)/step)+2;
    const top=new Float32Array(W*H).fill(-1000), ids=new Int32Array(W*H), cells=[];
    binBoxGroup.traverse(m=>{
      if(!m.isMesh)return;
      const g=m.geometry, pos=g.attributes.position, v=new THREE.Vector3();
      const pts=Array.from({length:pos.count},(_,i)=>{
        v.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
        return [(v.x-ox)/step,(v.z-oz)/step,v.y];
      });
      const at=i=>pts[g.index?g.index.getX(i):i];
      for(let i=0;i<(g.index?.count??pos.count);i+=3){
        const [x,z,y]=at(i),[u,w,h]=at(i+1),[a,b,c]=at(i+2);
        const det=(u-x)*(b-z)-(a-x)*(w-z);
        if(Math.abs(det)<1e-9)continue;
        const right=Math.floor(Math.max(x,u,a)),end=Math.floor(Math.max(z,w,b));
        for(let j=Math.ceil(Math.min(z,w,b));j<=end;j++)
          for(let k=Math.ceil(Math.min(x,u,a));k<=right;k++){
            const l=((k-x)*(b-z)-(j-z)*(a-x))/det,r=((u-x)*(j-z)-(w-z)*(k-x))/det;
            if(l>=-1e-6&&r>=-1e-6&&l+r<=1.000001){
              const index=j*W+k;top[index]=Math.max(top[index],y+l*(h-y)+r*(c-y));
            }
          }
      }
    });
    let id=0;
    for(let i=0;i<top.length;i++){
      if(ids[i]||Math.abs(top[i]-base)>.025)continue;
      const q=[i],rim=[]; ids[i]=++id;
      let left=W,right=0,start=H,end=0;
      for(let j=0;j<q.length;j++){
        const k=q[j],x=k%W,z=Math.floor(k/W);
        left=Math.min(left,x);right=Math.max(right,x);start=Math.min(start,z);end=Math.max(end,z);
        for(const n of [k+1,k-1,k+W,k-W]){
          if(top[n]>base+.1)rim.push(top[n]-base);
          else if(!ids[n]&&Math.abs(top[n]-base)<.025){ids[n]=id;q.push(n)}
        }
      }
      if(q.length<100||right-left<2||end-start<2||!rim.length)continue;
      rim.sort((a,b)=>a-b);
      cells.push({id,left,right,start,end,area:q.length,depth:rim[0],high:rim[rim.length-1],items:[]});
    }
    cells.sort((a,b)=>b.area-a.area);
    return {base,step,ox,oz,W,H,ids,cells,top};
  }
  const catalog=[...officeTypes,
    {name:'Etui AirPods Pro 2',w:60.6,l:45.2,h:21.7,type:5},
    {name:'Temperówka',w:16,l:25,h:12,type:6},
    {name:'Pierścionek',w:20.8,l:20.8,h:2.8,type:7},
    {name:'Śruba M3 × 12',w:6,l:15,h:6,type:8},
    {name:'Kulka',w:10,l:10,h:10,type:9},
    {name:'Śruba M4 × 16',w:8,l:20,h:8,type:10},
    {name:'Widelec',w:23,l:185,h:9,type:11},
    {name:'Łyżka',w:40,l:194,h:13,type:12},
    {name:'Łyżeczka',w:27,l:132,h:9,type:13},
    {name:'Nóż stołowy',w:19,l:212,h:10,type:14},
    {name:'Wkrętak krzyżowy',w:25,l:182,h:25,type:15},
    {name:'Wkrętak płaski',w:19,l:136,h:19,type:16},
    {name:'Kombinerki',w:52,l:161,h:17,type:17},
    {name:'Suwmiarka',w:72,l:231,h:13,type:18},{name:'Nóż szefa',w:45,l:285,h:18,type:19},{name:'Nóż mały',w:22,l:180,h:13,type:20},{name:'Widelec deserowy',w:19,l:145,h:8,type:21},{name:'Drażetka',w:13,l:13,h:7,type:22},{name:'Nakrętka M6',w:11.6,l:11.6,h:5,type:23},{name:'Linijka stalowa',w:20,l:150,h:1.5,type:24},{name:'Małe kombinerki',w:39,l:120,h:13,type:25},{name:'Szczypce wydłużone',w:39,l:175,h:15,type:26},{name:'Wkrętak precyzyjny',w:10,l:90,h:10,type:27},{name:'Klucz płaski',w:25,l:135,h:5,type:28},{name:'Klucz imbusowy',w:25,l:65,h:4,type:29},{name:'Bit',w:7,l:25,h:7,type:30},{name:"Krótki ołówek",w:7.5,l:85,h:7.5,type:31},{name:"Notes A7",w:74,l:105,h:8,type:32},{name:"Notes A6",w:105,l:148,h:10,type:33},{name:"Karteczki",w:50,l:50,h:8,type:34},{name:"Nożyczki",w:48,l:125,h:9,type:35}];
  function equipment(t,n){
    const o=new THREE.Group(),id=t.type,L=t.l,W=t.w,H=t.h;
    const paint=(color,metalness=.1)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.36});
    const silver=new THREE.MeshStandardMaterial({color:0xd5d9de,metalness:.92,roughness:.18}),ink=paint(0x243144),grip=paint([0xc83a33,0x145e83,0xe29d20][n%3]),brass=paint(0xe4b463,.56);
    const bar=(w,l,h,x,y,z,m,a=0)=>{
      const b=part(o,new THREE.BoxGeometry(w,l,h),m,y-L/2);b.position.x=x;b.position.z=z;b.rotation.z=a;return b;
    };
    const rod=(r,s,len,y,m)=>part(o,new THREE.CylinderGeometry(r,s,len,20),m,y-L/2);
    const plate=(points,h,z,m)=>{
      const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y-L/2)));
      const b=part(o,new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false}),m);b.position.z=z-h/2;
    };
    if(id===25||id===26||id===27){const src=catalog[id===27?16:17],g=equipment(src,n);g.scale.set(W/src.w,L/src.l,H/src.h);return g;}else if(id===28){bar(10,L-32,4,0,L/2,0,silver);for(const y of [12,L-12]){const shape=new THREE.Shape();shape.moveTo(-12,y-10-L/2);shape.lineTo(-12,y+10-L/2);shape.lineTo(-5,y+12-L/2);shape.lineTo(-5,y-L/2);shape.lineTo(5,y-L/2);shape.lineTo(5,y+12-L/2);shape.lineTo(12,y+10-L/2);shape.lineTo(12,y-10-L/2);shape.closePath();const g=new THREE.ExtrudeGeometry(shape,{depth:4,bevelEnabled:false});g.translate(0,0,-2);part(o,g,silver);}}else if(id===29){bar(4,L,4,-10,L/2,0,silver);bar(25,4,4,0,L-2,0,silver);}else if(id===30){part(o,new THREE.CylinderGeometry(3.5,3.5,L,6),silver); }else if(id===24){bar(W,L,1.5,0,L/2,0,silver);for(let j=0;j<30;j++)bar(j%2?3:6,.35,.08,-W/2+3,4+j*5,.8,ink);}else if(id===6){
      bar(16,25,10,0,12.5,-1,grip);
      bar(8,21,1,1,12.5,4.5,silver,-.16);
      bar(1.4,20,.5,-3.6,12,4.25,ink,-.16);
      const bolt=part(o,new THREE.CylinderGeometry(1.8,1.8,1,12),ink);bolt.rotation.x=Math.PI/2;bolt.position.z=5.5;
      rod(4,4,.2,.1,ink).position.y=-12.4;
    }else if((id>=11&&id<=13)||id===21){
      const neck=(id===11||id===21)?L*.70:L*.67;
      if(id===11||id===21){
        const pts=[[-4,0],[4,0],[5.5,5],[3.3,L*.65],[W/2,L*.77]];
        for(let i=3;i>=0;i--){const x=W*(-.39+.26*i);pts.push([x+1.4,L*.81],[x+.65,L-1],[x,L],[x-.65,L-1],[x-1.4,L*.81]);}
        pts.push([-W/2,L*.77],[-3.3,L*.65],[-5.5,5]);
        const shape=new THREE.Shape(pts.map(([x,y])=>new THREE.Vector2(x,y-L/2)));const g=new THREE.ExtrudeGeometry(shape,{depth:2,bevelEnabled:true,bevelSize:.35,bevelThickness:.35,bevelSegments:2});g.translate(0,0,-1);const pos=g.attributes.position;for(let j=0;j<pos.count;j++){const u=(pos.getY(j)+L/2)/L;pos.setZ(j,pos.getZ(j)+2*Math.sin(u*Math.PI*2)+7*Math.pow(Math.max(0,(u-.72)/.28),2));}pos.needsUpdate=true;g.computeVertexNormals();part(o,g,silver);
      }else{
        plate([[-4,0],[4,0],[6,5],[3.3,neck-9],[4,neck+2],[-4,neck+2],[-3.3,neck-9],[-6,5]],3,0,silver);
        const bowl=new THREE.SphereGeometry(1,24,12,0,Math.PI*2,0,Math.PI/2);
        bowl.rotateX(Math.PI/2);bowl.scale(W/2,(L-neck)/2,H-2);
        const m=silver.clone();m.side=THREE.DoubleSide;
        part(o,bowl,m,neck/2).position.z=H/2-1;
      }
    }else if(id===19||id===20){
      const a=L*.59; plate([[-W*.12,0],[W*.40,a*.32],[W*.48,a],[-W*.42,a],[-W*.42,a*.20]],2,0,silver);bar(W*.46,L-a-1,H,0,(L+a)/2+.5,0,ink);for(const y of [a+12,L-12])bar(3,3,.6,0,y,H/2+.25,silver);
    }else if(id===14){
      bar(14,97,9,0,163.5,0,silver);
      plate([[-7,114],[-8,10],[-5,1],[1,0],[7,4],[11,15],[11,91],[7,114]],2,0,silver);

      bar(15,5,9,0,112,0,silver);
      o.children.forEach(b=>b.position.x-=1.5);
    }else if(id===15||id===16){
      const a=id===15?92:62;
      rod(3,3,a-6,(a+6)/2,silver);
      if(id===15){for(const angle of [0,Math.PI/2])bar(5,7,1.3,0,3.5,0,silver).rotation.y=angle}
      else bar(7,7,1.3,0,3.5,0,silver);
      rod(W*.5,W*.36,11,a+5.5,grip);rod(W*.46,W*.46,L-a-20,(L+a+2)/2,ink);
      rod(W*.38,W*.5,9,L-4.5,grip);
      for(let j=0;j<6;j++){
        const a0=j*Math.PI/3,b=bar(2.5,L-a-32,2,0,(a+L)/2,0,grip);
        b.position.x=Math.sin(a0)*(W*.5-1.15);b.position.z=Math.cos(a0)*(W*.5-1.15);b.rotation.y=a0;
      }
    }else if(id===17){
      for(const side of [-1,1]){
        plate([[.6,0],[8,0],[14,34],[12,56],[17,85],[8,86],[2,57],[1,33]].map(([x,y])=>[side*x,y]),12,0,silver);
        bar(13,86,17,side*14,117,0,grip,-side*.12);
        bar(15,9,17,side*9.5,76,0,ink);
        for(let j=0;j<5;j++)bar(4,1,1,side*3,5+j*3,6,ink);
      }
      const b=part(o,new THREE.CylinderGeometry(12,12,15,24),silver,47-L/2);b.rotation.x=Math.PI/2;
      bar(8,8,2,0,47,7,ink);
    }else if(id===18){
      bar(16,L,4,0,L/2,0,silver);
      for(const y of [0,41]){
        plate([[-8,y],[17,y],[36,y+6],[36,y+9],[5,y+9],[-36,y+16],[-26,y+9],[-8,y+5]],6,0,silver);
      }
      for(let j=0;j<86;j++)bar(j%5?3:6,.32,.2,-4,57+2*j,2.1,ink);
      bar(23,29,10,0,50,1,ink);bar(17,18,1,0,50,6,silver);
      bar(14,14,.6,0,50,6.7,paint(0x92ac99));
      for(let j=0;j<3;j++)bar(3,3,1,j*5-5,39,6,grip);o.children.forEach(b=>b.position.z-=1.5);
    }
    return o;
  }
  function model(t,n){
    if(t.type>=32&&t.type<=35){const o=new THREE.Group(),mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.65}),cover=mat([0x345d9c,0xc54e53,0x459477,0xe5b842,0x9567b7][n%5]);
      if(t.type===35){const steel=mat(0xbfc6ce);for(const sign of [-1,1]){const blade=part(o,new THREE.BoxGeometry(8,78,2),steel,23);blade.rotation.z=sign*.08;const ring=part(o,new THREE.TorusGeometry(11,3,8,24),cover,-43);ring.position.x=sign*12;}part(o,new THREE.CylinderGeometry(3,3,5,12),steel,-12).rotation.x=Math.PI/2;}
      else {part(o,new THREE.BoxGeometry(t.w,t.l,t.h-1),mat(t.type===34?0xffe68a:0xf2eee3));if(t.type!==34){for(const z of [-1,1])part(o,new THREE.BoxGeometry(t.w,t.l,.5),cover).position.z=z*(t.h/2-.25);for(let y=-t.l/2+5;y<t.l/2-3;y+=8){const ring=part(o,new THREE.TorusGeometry(2.5,.65,6,12),mat(0x555b64),y);ring.rotation.x=Math.PI/2;ring.position.x=-t.w/2+2.5;}}}return o;}
    if(t.type===31)return officeModel({...t,type:0},n);
    if(t.type<5)return officeModel(t,n);
    if(t.type===6||(t.type>=11&&t.type<=21)||t.type>=24)return equipment(t,n);
    const o=new THREE.Group(),mat=(color,metalness=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness:metalness?.28:.65});
    if(t.type===23){const shape=new THREE.Shape();for(let j=0;j<6;j++){const a=j*Math.PI/3;shape[j?'lineTo':'moveTo'](5.8*Math.cos(a),5.8*Math.sin(a));}shape.closePath();const hole=new THREE.Path();hole.absarc(0,0,3,0,Math.PI*2,true);shape.holes.push(hole);const g=new THREE.ExtrudeGeometry(shape,{depth:4,bevelEnabled:true,bevelThickness:.5,bevelSize:.3,bevelSegments:1,curveSegments:12});g.translate(0,0,-2);part(o,g,mat(0xb7bdc6,.7));}else if(t.type===22){const g=new THREE.SphereGeometry(1,16,10);g.scale(6.5,6.5,3.5);part(o,g,mat([0xe8455d,0xffbc22,0x24c4a4,0x347df5,0xa760df][n%5]));}else if(t.type===9){
      const gloss=mat(0xffffff,.08);gloss.roughness=.23;
      part(o,new THREE.SphereGeometry(5,16,10),gloss);
    }else if(t.type===5){
      const porcelain=mat(0xfafafa),grey=mat(0x747b83);
      // Rounded shell, seam and status light.
      const shell=new THREE.BoxGeometry(t.w,t.l,t.h,24,20,12),p=shell.attributes.position,v=new THREE.Vector3(),a=new THREE.Vector3();
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i);a.copy(v);
        a.x=THREE.MathUtils.clamp(a.x,-20.3,20.3);a.y=THREE.MathUtils.clamp(a.y,-12.6,12.6);a.z=THREE.MathUtils.clamp(a.z,-.85,.85);
        v.sub(a).setLength(10).add(a);p.setXYZ(i,v.x,v.y,v.z);
      }
      shell.computeVertexNormals();part(o,shell,porcelain);
      part(o,new THREE.BoxGeometry(41,.48,.12),grey,8).position.z=10.79;
      part(o,new THREE.SphereGeometry(.85,12,8),mat(0x1fae71),1).position.z=10;
    }else if(t.type===7){
      part(o,new THREE.TorusGeometry(9,1.4,12,40),mat([0xfac25b,0xd8dfe8,0xe89c7c][n%3],.8));
    }else{
      const steel=mat(0xadb9ca,.64),slot=mat(0x354153,.45);
      const r=t.w/2,len=t.l-r;
      part(o,new THREE.CylinderGeometry(.445*r,.445*r,len,10),steel,-r/2);
      part(o,new THREE.CylinderGeometry(r,r,r,t.type===8?12:6),steel,len/2);
      part(o,new THREE.CylinderGeometry(.56*r,.56*r,.08,6),slot,t.l/2-.035);
      for(let j=0;j<6;j++)part(o,new THREE.CylinderGeometry(.5*r,.5*r,.48,8),steel,-t.l/2+.5+j*len/6);
    }
    return o;
  }
  // Tilt upright items only after the flat packing pass. Preserve a safe pose
  // for every item until its replacement clears both the rim and its neighbours.
  function styleStanding(placements,cells,base,step,ox,oz,W,H,top,ids){
    const V=THREE.Vector3, tmp=new V(),delta=new V();
    function box(p,center,q){
      const axes=[new V(1,0,0),new V(0,1,0),new V(0,0,1)].map(v=>v.applyQuaternion(q));
      return {axes,center,half:[p.t.w/2,p.t.l/2,p.t.h/2]};
    }
    function radius(b,v){
      return b.half[0]*Math.abs(b.axes[0].dot(v))+b.half[1]*Math.abs(b.axes[1].dot(v))+b.half[2]*Math.abs(b.axes[2].dot(v));
    }
    // Separating-axis test on the full length, including the parts above the walls.
    function overlap(a,b){
      delta.subVectors(a.center,b.center);
      const separates=v=>Math.abs(delta.dot(v))>radius(a,v)+radius(b,v)+.12*v.length();
      for(const v of a.axes)if(separates(v))return false;
      for(const v of b.axes)if(separates(v))return false;
      for(const v of a.axes)for(const u of b.axes){
        tmp.crossVectors(v,u);
        if(tmp.lengthSq()>1e-10&&separates(tmp))return false;
      }
      return true;
    }
    const boxes=placements.map(p=>box(p,new V(p.x,p.y,p.z),new THREE.Quaternion().setFromEuler(new THREE.Euler(p.up?0:-Math.PI/2,p.turn?Math.PI/2:0,0,'YXZ'))));
    const walls=[];
    for(let i=0;i<top.length;i++)if(top[i]>base+.05){
      const h=top[i]-base;
      if(top[i-1]<top[i]-.01||top[i+1]<top[i]-.01||top[i-W]<top[i]-.01||top[i+W]<top[i]-.01)
        walls.push({x:ox+i%W*step,z:oz+Math.floor(i/W)*step,h});
    }
    const deg=Math.PI/180,frac=n=>n-Math.floor(n);
    const order=placements.map((p,i)=>({p,i})).filter(e=>e.p.up&&e.p.t.type!==18);
    for(const c of cells){
      const cx=ox+(c.left+c.right)*step/2,cz=oz+(c.start+c.end)*step/2;
      for(const p of c.items)if(p.up){
        p.rx=p.x-cx;p.rz=p.z-cz;p.cell=c;
      }
    }
    order.sort((a,b)=>Math.hypot(b.p.rx,b.p.rz)-Math.hypot(a.p.rx,a.p.rz));
    for(const {p,i} of order){
      const t=p.t,c=p.cell,wide=t.type>=3,r=t.h/2,half=t.w/2;
      const bearing=Math.hypot(p.rx,p.rz)>2?Math.atan2(p.rx,p.rz):2.32+i*2.39996;
      const aim=bearing+(frac((i+1)*.75487766)-.5)*.8;
      const preferred=(wide?7:10)+frac((i+1)*.618034)*(wide?6:10);
      let best=null,score=Infinity;
      const nearby=walls.filter(w=>Math.abs(w.x-p.x)<(c.right-c.left)*step+half+4&&Math.abs(w.z-p.z)<(c.end-c.start)*step+half+4);
      for(const offset of [0,23,-23,48,-48,75,-75,100,-100,135,-135,180]){
        if(score<Math.abs(offset)*.065)break;
        const yaw=aim+offset*deg,dx=Math.sin(yaw),dz=Math.cos(yaw);
        // Each wall sample limits travel along the lean direction. Round barrels
        // use the local chord, while the highlighter uses its rectangular section.
        const edges=[];
        let back=-Infinity;
        for(const w of nearby){
          const x=w.x-p.x,z=w.z-p.z,u=Math.max(0,Math.abs(x*dz-z*dx)-.45);
          if(u>half)continue;
          const along=x*dx+z*dz,extent=wide?r:Math.sqrt(Math.max(0,r*r-u*u));
          if(along<0)back=Math.max(back,along+extent+.55);
          else edges.push({along,h:w.h,extent});
        }
        if(!edges.length)continue;
        for(const factor of [1,.78,.56,.37,.22,.12]){
          const tilt=preferred*factor*deg,cos=Math.cos(tilt),sin=Math.sin(tilt),tan=sin/cos;
          const foot=[3.75,4,6.5][t.type]??r,lift=foot*sin;
          if(t.l*cos+lift-r*sin<c.depth+(t.type===4?10:17))continue;
          let travel=Infinity;
          for(const e of edges)travel=Math.min(travel,e.along-(e.h-lift)*tan-e.extent/cos-.55);
          if(travel<back||!Number.isFinite(travel))continue;
          const cost=(1-factor)*13+Math.abs(offset)*.065+Math.abs(travel)*.045;
          if(cost>=score)continue;
          const axis=travel+t.l*sin/2;
          const center=new V(p.x+dx*axis,base+lift+t.l*cos/2,p.z+dz*axis);
          const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt,yaw,0,'YXZ'));
          const candidate=box(p,center,q);
          if(boxes.some((b,j)=>i!==j&&overlap(candidate,b)))continue;
          // Confirm the foot is still in the original compartment, including on concave outlines.
          const ix=Math.round((p.x+dx*travel-ox)/step),iz=Math.round((p.z+dz*travel-oz)/step);
          if(ix<0||iz<0||ix>=W||iz>=H||ids[iz*W+ix]!==c.id||top[iz*W+ix]<base-.02||top[iz*W+ix]>base+.02)continue;
          best={center,q,candidate};score=cost;
        }
      }
      if(best){
        boxes[i]=best.candidate;
        p.x=best.center.x;p.y=best.center.y;p.z=best.center.z;p.tiltQ=best.q;
      }
      delete p.cell;
    }
  }
  function arrange(limit){
    const maxModels=kind==='office'?40:kind==='kitchen'?30:25;
    const {base,step,ox,oz,W,H,ids,cells,top}=cavities();
    const taken=new Uint8Array(W*H),heights=new Int32Array(W),placements=[];
    // Find a free rectangle using consecutive rows of usable floor. Leave clearance on all sides.
    function slot(c,t,up,turn){
      let w=up&&t.type===18?16:t.w,d=up?t.h:t.l;
      if(turn)[w,d]=[d,w];
      const nx=Math.ceil((w+1.25)/step),nz=Math.ceil((d+1.25)/step);
      if(nx>c.right-c.left+1||nz>c.end-c.start+1)return;
      heights.fill(0,c.left,c.right+1);
      let best,score=Infinity;
      for(let j=c.start;j<=c.end;j++){
        let run=0;
        for(let i=c.left;i<=c.right;i++){
          const k=j*W+i;
          heights[i]=ids[k]===c.id&&!taken[k]?heights[i]+1:0;
          run=heights[i]>=nz?run+1:0;
          if(run<nx)continue;
          const x=i-(nx-1)/2,z=j-(nz-1)/2;
          const s=variant===1?(2*z-c.start-c.end)**2+Math.abs(2*x-c.left-c.right)*.2:(2*x-c.left-c.right)**2+(2*z-c.start-c.end)**2;
          if(s<score){
            best={x:ox+x*step,z:oz+z*step,i,j,nx,nz,up,turn,t,y:base+(up?t.l:t.h)/2};score=s;
            if(limit>1&&t.type!==5&&!up)return best;
          }
        }
      }
      return best;
    }
    function add(c,index,up){
      const t=catalog[index];
      if(up){
        const small=index===4;
        if(index===18&&c.high>215)return false;
        if(c.depth<(small?17:Math.max(37,t.l*.275))||c.depth>t.l+(kind==='tools'?35:-(small?10:17)))return false;
      }else if(t.h>c.high||c.depth>Math.max(44,t.h+30)&&t.l<75)return false;
      const turns=(up?t.h:t.l)>t.w&&c.right-c.left>c.end-c.start?[true,false]:[false,true];
      for(const turn of turns){
        const p=slot(c,t,up,turn);if(!p)continue;
        for(let j=p.j-p.nz+1;j<=p.j;j++)taken.fill(1,j*W+p.i-p.nx+1,j*W+p.i+1);
        p.colorIndex=cells.indexOf(c);c.items.push(p);placements.push(p);return true;
      }
      return false;
    }
    const sequence=kind==='office'?[3,1,2,0,31,32,33,34,35]:kind==='kitchen'?[13,12,11,14,21,19,20]:[18,17,15,25,16,26,24,27,28,29,30];
    // Stable height-first assignment, with families arranged across X.
    const depths=cells.map(c=>c.depth),lo=Math.min(...depths),hi=Math.max(...depths);
    const xs=[...new Set(cells.map(c=>Math.round((c.left+c.right)/2)))].sort((a,b)=>a-b);
    const tier=c=>hi-lo<3?1:Math.min(2,Math.floor(3*(c.depth-lo)/(hi-lo+.001)));
    const family=c=>Math.min(2,Math.floor(3*xs.indexOf(Math.round((c.left+c.right)/2))/Math.max(1,xs.length)));
    const preferred=c=>{const h=tier(c);if(kind==='kitchen'){const f=[[21,11],[13,12],[20,14,19]][family(c)];return h===0?f:f.slice().reverse();}if(kind==='office')return [[34,4,6,32,5,31],[32,35,3,2,1,0,31,34],[33,35,0,1,2,3,31,32]][h];return [[29,30,27,25,28],[25,27,16,28,17,24],[15,18,26,17,16,24]][h];};
    cells.sort((a,b)=>b.depth-a.depth||a.left-b.left||a.start-b.start);
    const counts=new Map();
    let progress=true;
    while(progress&&placements.length<limit){
      progress=false;
      for(const [i,c] of cells.entries()){
        if(c.done||placements.length>=limit)continue;
        const rotate=(arr,k)=>arr.slice(k%arr.length).concat(arr.slice(0,k%arr.length));
        const pref=preferred(c);if(kind==='kitchen'&&!c.items.length){const families=[[11,21],[12,13],[14,19,20]];const rank=k=>families.findIndex(f=>f.includes(k));const usage=k=>families[rank(k)]?.reduce((n,j)=>n+(counts.get(j)||0),0)||0;pref.push(...sequence.filter(k=>!pref.includes(k)));pref.sort((a,b)=>usage(a)-usage(b));}if(variant!==2&&!c.items.length&&kind==='office'&&c.depth>=46){const n=i%Math.min(3,pref.length);pref.push(...pref.splice(0,n));}if(variant!==2&&!c.items.length&&kind==='tools'&&c.depth>=46){const n=i%Math.min(4,pref.length);pref.push(...pref.splice(0,n));}const order=((kind==='kitchen'||kind==='office')&&c.items.length?[...new Set([c.items[0].t.type,...(kind==='office'?[...pref,31]:[])])]:[...new Set([...pref,...sequence])]).filter(k=>![18,24].includes(k)||(counts.get(k)||0)<2);
        if(variant===2){const target=c.depth*1.35;order.sort((a,b)=>Math.abs(catalog[a].l-target)-Math.abs(catalog[b].l-target));}
        else if(variant===0&&kind==='office'&&c.items.length&&c.items.length%3===2){order.sort((a,b)=>(a===c.items[0].t.type)-(b===c.items[0].t.type));}
        const tryLong=()=>kind==='kitchen'?(order.some(k=>add(c,k,false))||order.some(k=>add(c,k,true))):(order.some(k=>add(c,k,true))||order.some(k=>add(c,k,false)));
        let ok=false;
        if(kind==='office'&&c.depth<46){
          const small=c.items.length?(c.items.some(p=>p.t.type===4)?[6,4]:[4,6]):c.depth<24?[34,6,4,32]:[32,34,4,6,35];
          if(i%3===1&&!c.items.length)small.unshift(6);else if(c.depth>=32&&c.high>60)small.unshift(4);
          if(c.depth>34&&c.high<60)ok=order.some(k=>add(c,k,true));
          if(!ok)ok=small.some(k=>{
            if(k===5&&(counts.has(5)||c.high>58)||k===6&&c.items.some(p=>p.t.type===6))return false;
            return k===4&&add(c,k,true)||add(c,k,false);
          });
          if(!ok&&!c.items.length)ok=tryLong();
          if(c.items.length>=12)c.done=true;
        }else ok=tryLong();
        if(ok){
          const k=placements[placements.length-1].t.type;
          counts.set(k,(counts.get(k)||0)+1);progress=true;
        }else c.done=true;
      }
    }
    if(!placements.length)throw Error('Brak miejsca na ten zestaw. Zwiększ komory lub wybierz inny zestaw.');
    if(placements.some(p=>p.up)&&placements.length<=40)styleStanding(placements,cells,base,step,ox,oz,W,H,top,ids);
    let cursor=0;
    function spawn(p,n,extra=false){
      const o=model(p.t,variant===1?p.colorIndex:variant===2?p.t.type:n%3===0?n:p.t.type);
      o.rotation.set(p.up?0:-Math.PI/2,p.turn?Math.PI/2:0,0,'YXZ');
      if(p.tiltQ)o.quaternion.copy(p.tiltQ);
      if(!p.up&&[14,19,20].includes(p.t.type)){const cx=(bounds.min.x+bounds.max.x)/2,cz=(bounds.min.z+bounds.max.z)/2; if(p.turn?p.x>cx:p.z<cz)o.rotateY(Math.PI);}
      if(p.up&&(p.t.type===18||p.t.type===17))o.rotateZ(Math.PI);

      o.position.set(p.x,p.y,p.z);
      group.add(o);
      const points=[],v=new THREE.Vector3();
      o.children.forEach(m=>{
        m.updateMatrix();
        const pos=m.geometry.attributes.position;
        for(let j=0;j<pos.count;j++){
          v.fromBufferAttribute(pos,j).applyMatrix4(m.matrix).multiplyScalar(scale);
          points.push(v.x,v.y,v.z);
        }
      });
      const unique=new Map();for(let j=0;j<points.length;j+=3){const key=points.slice(j,j+3).map(v=>Math.round(v*100000)).join(",");if(!unique.has(key))unique.set(key,points.slice(j,j+3));}points.length=0;for(const v of unique.values())points.push(...v);
      const collider=R.ColliderDesc.convexHull(new Float32Array(points));
      if(!collider)throw Error('Nie udało się utworzyć bryły kontaktowej.');
      const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x*scale,(extra?bounds.max.y+p.t.l/2+12:p.y+(p.up?2:1))*scale,p.z*scale)
        .setRotation(o.quaternion).setCcdEnabled(true).setAngularDamping(2.6).setLinearDamping(1.25));
      world.createCollider(collider.setFriction(.68).setRestitution(.015),body);
      bodies.push({body,obj:o,t:p.t,base,points:new Float32Array(points)});
    }
    const initial=Math.max(1,Math.round(placements.length*.9));
    for(;cursor<initial;cursor++)spawn(placements[cursor],cursor);
    el("sf-more").disabled=false;
    frame(group,placements.some(p=>p.up));
    report='Komory '+cells.filter(c=>c.items.length).length+'/'+cells.length+' · '+[...counts].map(([i,n])=>n+' × '+catalog[i].name+' ('+(i===5?'60,6 × 45,2 × 21,7':catalog[i].l.toLocaleString('pl-PL'))+' mm)').join(' · ');
    status('Układanie… '+initial+' z '+placements.length+' zaplanowanych modeli');
  }
  function frame(content,upright){
    const box=bounds.clone().union(new THREE.Box3().setFromObject(content));
    const center=box.getCenter(new THREE.Vector3()),radius=box.getSize(new THREE.Vector3()).length()/2;
    const dist=radius*1.07/Math.sin(Math.atan(Math.tan(binCamera.fov*Math.PI/360)*Math.min(1,binCamera.aspect)));
    binControls.target.copy(center);
    binCamera.position.copy(center).addScaledVector(new THREE.Vector3(.36,upright?.92:1.75,.79).normalize(),dist);
    binControls.update();
  }
  function fillLoose(){
    const {cells,base,ids,W,ox,oz,step}=cavities();
    cells.sort((a,b)=>a.start-b.start||a.left-b.left);
    let seed=381+variant*173;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const masks=new Map(),sets=[],cap=6000;
    let count=0;
    function mask(k){
      if(masks.has(k))return masks.get(k);
      const t=catalog[k],round=k===7||k===9||k===22||k===23,d=Math.ceil((t.l+t.w)/step/2)+2;
      const variants=Array.from({length:round?1:24},(_,j)=>{
        const angle=j*Math.PI/12,cos=Math.cos(angle),sin=Math.sin(angle),offsets=[0];
        for(let z=-d;z<=d;z++)for(let x=-d;x<=d;x++){
          const a=-(x*sin+z*cos)*step,u=Math.abs(x*cos-z*sin)*step;
          if(round?Math.hypot(x,z)*step<=t.w/2+.02:
            Math.abs(a)<=t.l/2&&u<=(a>t.l/2-t.h/2?t.w/2:t.w/4))offsets.push(z*W+x);
        }
        return {offsets,angle};
      });masks.set(k,variants);return variants;
    }
    const occupied=new Uint32Array(ids.length);
    let stamp=0;
    function layer(s,extra){
      const {c,t}=s,variants=mask(t.type),list=[];
      stamp++;
      const margin=Math.ceil(Math.min(t.w,t.l)/2/step)+1;
      const x0=c.left+margin,x1=c.right-margin,z0=c.start+margin,z1=c.end-margin;
      if(x0>x1||z0>z1)return list;
      function attempt(x,z,m){
        const a=z*W+x;
        if(ids[a]!==c.id||occupied[a]===stamp)return false;
        if(extra&&s.mound){const cx=(c.left+c.right)/2,cz=(c.start+c.end)/2;const r=Math.max(Math.abs(x-cx)/Math.max(1,(c.right-c.left)/2),Math.abs(z-cz)/Math.max(1,(c.end-c.start)/2));if(r>Math.max(.15,1-s.mound*.24))return false;}
        for(const v of m.offsets)if(ids[a+v]!==c.id||occupied[a+v]===stamp)return false;
        const radius=Math.ceil(Math.min(t.w,t.l)/2/step);for(const dz of [-radius,0,radius])for(const dx of [-radius,0,radius])if(ids[a+dz*W+dx]!==c.id)return false;
        for(const v of m.offsets)occupied[a+v]=stamp;
        list.push({x:ox+x*step,z:oz+z*step,y:base+s.n*t.h+t.h/2,angle:m.angle,k:t.type,colorIndex:cells.indexOf(c)});
        return true;
      }
      for(let j=0;j<c.area/13;j++){
        attempt(x0+Math.floor(rand()*(x1-x0+1)),z0+Math.floor(rand()*(z1-z0+1)),variants[Math.floor(rand()*variants.length)]);
      }
      for(let z=z0;z<=z1;z+=3)for(let x=x0;x<=x1;x+=3){
        if(occupied[z*W+x]===stamp)continue;
        for(let j=0;j<variants.length;j+=6)if(attempt(x,z,variants[j]))break;
      }
      if(!list.length)attempt(Math.round((x0+x1)/2),Math.round((z0+z1)/2),variants[0]);
      return list;
    }
    function renderBatch(list,animate){
      const batches=[],palette=[0xe8455d,0xffbc22,0x24c4a4,0x347df5,0xa760df,0xff792e];
      const tint=new THREE.Color(),dummy=new THREE.Object3D(),matrix=new THREE.Matrix4();
      for(const k of [7,8,9,10,22,23]){
        const rows=list.filter(p=>p.k===k);if(!rows.length)continue;
        const sample=model(catalog[k],0);
        const meshes=sample.children.map(m=>{
          m.updateMatrix();const mesh=new THREE.InstancedMesh(m.geometry,m.material,rows.length);
          mesh.frustumCulled=false;group.add(mesh);return {mesh,local:m.matrix};
        });
        rows.forEach((p,i)=>{
          p.delay=rand()*.24;
          if(k===9||k===7||k===22)meshes[0].mesh.setColorAt(i,tint.setHex((k===9||k===22)?palette[variant===1?p.colorIndex%6:Math.floor(rand()*6)]:[0xffdc98,0xfffcfa,0xd4c0c0][i%3]));
        });
        batches.push({rows,meshes});
      }
      function update(time){
        for(const {rows,meshes} of batches){
          rows.forEach((p,i)=>{
            const f=animate?Math.max(0,1-((Math.max(0,time-p.delay))/.37)**2):0;
            if(p.spill){const u=Math.max(0,Math.min(1,(time-p.delay)/.58)),q=Math.max(0,(u-.32)/.68);dummy.position.set(p.sx+(p.x-p.sx)*q,Math.max(p.sy,bounds.max.y+catalog[p.k].h)+28*Math.max(0,1-u/.32)-(Math.max(p.sy,bounds.max.y+catalog[p.k].h)-p.y)*Math.pow(Math.max(0,(q-.65)/.35),2),p.sz+(p.z-p.sz)*q);}else dummy.position.set(p.x,p.y+f*38,p.z);dummy.rotation.set(-Math.PI/2,p.angle,0,'YXZ');dummy.updateMatrix();
            for(const b of meshes)b.mesh.setMatrixAt(i,matrix.multiplyMatrices(dummy.matrix,b.local));
          });
          for(const b of meshes)b.mesh.instanceMatrix.needsUpdate=true;
        }
      }
      update(0);
      if(animate){let time=0;effect=dt=>{time+=dt;update(time);if(time>.85){effect=null;el('sf-more').disabled=extra>=3||count>=cap;}}}
    }
    const initial=[];
    for(const [i,c] of cells.entries()){
      const choices=variant===2?[8,9,23,22]:variant===1?[22,9,23,8]:[9,22,23,8];
      for(let j=0;j<4;j++){
        const t=catalog[choices[(i+j)%4]];
        const s={t,c,n:0},layers=Math.max(1,Math.floor(c.depth*.9/t.h));
        if(!layers)continue;
        const first=layer(s);if(!first.length)continue;
        for(;s.n<layers;s.n++){
          const added=s.n?layer(s):first;
          if(!added.length)break;
          if(initial.length+added.length>cap)break;
          initial.push(...added);
        }
        sets.push(s);break;
      }
    }
    if(!initial.length)throw Error('Za mało miejsca na zasyp.');
    count=initial.length;renderBatch(initial,false);frame(group,false);
    status('Komory '+sets.length+'/'+cells.length+' · '+count+' szt.');
  }
  function water(){
    const {cells,base,ids,top,step,W,H,ox,oz}=cavities();
    if(!cells.length)throw Error('Brak dostępnego dna.');
    const blue=new THREE.MeshPhysicalMaterial({color:0x25bafa,roughness:.16,transparent:true,opacity:.62,depthWrite:false,side:THREE.FrontSide});
    const stream=new THREE.MeshStandardMaterial({color:0x49ccff,roughness:.23,transparent:true,opacity:.83});
    const disk=(r,m)=>part(group,new THREE.CylinderGeometry(r,r,.4,32),m);
    const columns=[],map=new Map(cells.map(c=>[c.id,c]));
    for(const c of cells){c.runs=[];c.out=[];c.level=0;}
    // Combine equal horizontal runs into rectangular prisms.
    let prev=new Map();
    for(let z=0;z<H;z++){
      const row=new Map();
      for(let x=0;x<W;){
        const id=ids[z*W+x],c=map.get(id),start=x++;
        if(!c)continue;
        while(x<W&&ids[z*W+x]===id)x++;
        const key=[id,start,x].join(),old=prev.get(key);
        if(old){old.d+=step;row.set(key,old);continue}
        const r={x:ox+(start+x-1)*step/2,z:oz+(z-.5)*step,w:(x-start)*step,d:step,c};
        columns.push(r);row.set(key,r);c.runs.push(r);
      }
      prev=row;
    }
    const pool=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),blue,columns.length);
    pool.frustumCulled=false;group.add(pool);
    const dummy=new THREE.Object3D(),ray=new THREE.Ray(),hit=new THREE.Vector3();
    const p=getBinParams(),jets=[],links=[];
    const jetGeo=new THREE.CylinderGeometry(.8,.85,1,7);
    {
      // Bucket projected triangles by ray coordinate. This avoids scanning
      // the entire perforated shell again for every candidate height.
      const planes=[new Map(),new Map()];
      binBoxGroup.traverse(m=>{
        if(!m.isMesh)return;
        const geo=m.geometry,pos=geo.attributes.position;
        const verts=Array.from({length:pos.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld));
        const get=i=>verts[geo.index?geo.index.getX(i):i];
        for(let i=0;i<(geo.index?.count??pos.count);i+=3){
          const a=get(i),b=get(i+1),c=get(i+2);
          const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y);
          if(hi<=base||lo>bounds.max.y)continue;
          const tri={a,b,c,lo,hi};
          for(let d=0;d<2;d++){
            const axis=d?'z':'x',bucket=planes[d];
            const start=Math.floor(Math.min(a[axis],b[axis],c[axis])/4),end=Math.floor(Math.max(a[axis],b[axis],c[axis])/4);
            for(let k=start;k<=end;k++){
              if(!bucket.has(k))bucket.set(k,[]);
              bucket.get(k).push(tri);
            }
          }
        }
      });
      // Scan gaps between adjacent interior runs in both horizontal axes.
      for(const axis of [0,1]){
        const span=axis?W:H,len=axis?H:W, stride=Math.max(1,Math.ceil(2/step));
        for(let j=1;j<span-1;j+=stride){
          let prev=null,last=0;
          for(let i=1;i<len-1;i++){
            const c=map.get(ids[axis?i*W+j:j*W+i]);if(!c)continue;
            if(prev&&prev!==c&&i-last>1&&(i-last)*step<=p.wall+12){
              const x=ox+(axis?j:last)*step,z=oz+(axis?last:j)*step;
              const dir=new THREE.Vector3(axis?0:1,0,axis?1:0),reach=(i-last)*step;
              const faces=planes[axis?0:1].get(Math.floor((axis?x:z)/4))||[];
              const blocked=y=>{ray.set(new THREE.Vector3(x,base+y,z),dir);return faces.some(t=>base+y>=t.lo&&base+y<=t.hi&&ray.intersectTriangle(t.a,t.b,t.c,false,hit)&&ray.origin.distanceTo(hit)<=reach);};
              const max=Math.min(prev.depth,c.depth)-.5;
              for(let y=.5;y<max;y+=.5){if(blocked(y))continue;let end=y+.5;while(end<max&&!blocked(end))end+=.5;if(end<max)links.push({a:prev,b:c,y,area:(end-y)*stride*step});y=end-.5;}
            }
            prev=c;last=i;
          }
        }
      }
      const directions=[[0,1],[1,0],[-1,0],[0,-1]];
      for(const [dx,dz] of directions){
        let found=0;
        const span=dx?H:W;
        for(let j=1;j<span-1;j+=Math.max(1,Math.ceil(2/step))){
          const len=dx?W:H;
          let x,z,c;
          for(let a=1;a<len-1;a++){
            x=dx?(dx>0?W-1-a:a):j;z=dz?(dz>0?H-1-a:a):j;
            c=map.get(ids[z*W+x]);if(c)break;
          }
          if(!c)continue;
          const sx=ox+x*step,sz=oz+z*step;
          const distance=dx?(dx>0?bounds.max.x-sx:sx-bounds.min.x):(dz>0?bounds.max.z-sz:sz-bounds.min.z);
          if(distance>p.wall+9)continue;
          const reach=distance+3;
          const faces=planes[dx?1:0].get(Math.floor((dx?sz:sx)/4))||[];
          const blocked=(y)=>{
            ray.set(new THREE.Vector3(sx+dx*reach,base+y,sz+dz*reach),new THREE.Vector3(-dx,0,-dz));
            return faces.some(t=>base+y>=t.lo&&base+y<=t.hi&&ray.intersectTriangle(t.a,t.b,t.c,false,hit)&&ray.origin.distanceTo(hit)<reach+.4);};
          for(let y=1;y<c.depth-.5;y+=.5){
            if(blocked(y))continue;
            let end=y+.5;while(end<c.depth-.5&&!blocked(end))end+=.5;
            if(end>=c.depth-.5){y=end-.5;continue;}
            const height=end-y, radius=Math.max(.65,Math.min(5,height*.42));
            const parts=new THREE.InstancedMesh(jetGeo,stream,14);
            parts.frustumCulled=false;group.add(parts);
            const puddle=disk(1,blue),jet={sx,sz,dx,dz,y:y+height*.4,c,parts,puddle,radius,area:height*Math.max(2,Math.ceil(2/step)*step)};
            jets.push(jet);c.out.push(jet);found++;y=end-.5;
          }
        }
      }
    }

    // Empty projected pixels enclosed by a cavity are floor apertures.
    for(const c of cells){let holes=0;const stride=Math.max(1,Math.ceil(2/step));
      for(let z=c.start;z<=c.end;z+=stride)for(let x=c.left;x<=c.right;x+=stride){
        const k=z*W+x;if(top[k]>-999||ids[k])continue;
        const sees=(dx,dz)=>{for(let a=1;a<=Math.max(W,H);a++){const xx=x+dx*a,zz=z+dz*a;if(xx<0||xx>=W||zz<0||zz>=H)return false;const n=zz*W+xx;if(ids[n])return ids[n]===c.id;if(top[n]>base+.1)return false;}return false;};
        if(!((sees(1,0)&&sees(-1,0))||(sees(0,1)&&sees(0,-1))))continue;
        holes++;const parts=new THREE.InstancedMesh(jetGeo,stream,14);parts.frustumCulled=false;group.add(parts);jets.push({sx:ox+x*step,sz:oz+z*step,dx:0,dz:0,y:0,c,parts,puddle:disk(1,blue),radius:Math.max(.8,stride*step*.6),floor:true});
      }c.floorArea=holes*step*step*stride*stride;
    }
    const faucets=cells;
    for(const c of faucets){
      const r=c.runs.reduce((a,b)=>a.w*a.d>b.w*b.d?a:b);
      const midX=ox+(c.left+c.right)*step/2,midZ=oz+(c.start+c.end)*step/2;
      const best=c.runs.reduce((a,b)=>Math.hypot(a.x-midX,a.z+a.d/2-midZ)<Math.hypot(b.x-midX,b.z+b.d/2-midZ)?a:b,r);
      c.jet=part(group,new THREE.CylinderGeometry(1.05,1.7,1,12),stream);
      c.jet.position.set(best.x,0,best.z+best.d/2);
      c.ripple=part(group,new THREE.TorusGeometry(1,.08,6,36),stream);c.ripple.rotation.x=Math.PI/2;
    }
    // Shared shallow puddle: accumulated discharged volume drives a spreading irregular outline.
    const groundY=bounds.min.y-.12, cx=(bounds.min.x+bounds.max.x)/2, cz=(bounds.min.z+bounds.max.z)/2;
    const puddleGeo=new THREE.BufferGeometry(), N=96, vertices=new Float32Array((N+1)*3), indices=[];
    for(let i=1;i<=N;i++)indices.push(0,i,i===N?1:i+1);
    puddleGeo.setAttribute('position',new THREE.BufferAttribute(vertices,3));puddleGeo.setIndex(indices);
    const puddleMat=new THREE.MeshPhysicalMaterial({color:0x55bdf2,transparent:true,opacity:.43,roughness:.19,depthWrite:false,side:THREE.DoubleSide});
    const sharedPuddle=part(group,puddleGeo,puddleMat);sharedPuddle.frustumCulled=false;sharedPuddle.visible=false;
    let discharged=0, spread=0;
    for(const e of jets){e.puddle.visible=false;e.puddle.material=stream;}
    const source=bounds.max.y+35;
    let time=0,pourUntil=5.5;
    el("sf-more").disabled=false;more=()=>{pourUntil=time+3;effect=update;last=0;el("fill-pause").hidden=false;};
    frame(group,false);
    binCamera.position.sub(binControls.target).multiplyScalar(1.19).add(binControls.target);binControls.update();
    function update(dt){
      time+=dt;
      let active=0,wet=false;
      for(const c of faucets){
        const on=time<pourUntil&&c.level<c.depth-.4;
        if(on)c.level=Math.min(c.depth-.35,c.level+dt*Math.max(35,c.depth*1.8));
        const first=Math.min(...c.out.map(e=>e.y));
        const area=Math.max(1,c.area*step*step);let flow=c.floorArea*.62*Math.sqrt(19620*Math.max(0,c.level));for(const e of c.out)flow+=.62*e.area*Math.sqrt(19620*Math.max(0,c.level-e.y));const drained=Math.min(c.level*area,dt*3*flow);discharged+=drained;c.level=Math.max(0,c.level-drained/area);
        const h=base+c.level;
        c.jet.visible=c.ripple.visible=on;
        c.jet.position.y=(source+h)/2;c.jet.scale.y=source-h;
        c.ripple.position.set(c.jet.position.x,h+.22,c.jet.position.z);
        c.ripple.scale.setScalar(Math.min(5,(c.right-c.left)*.12)*(time*2%1));
        wet=wet||on||c.level>first+.01||(c.floorArea>0&&c.level>.01);
      }
      for(const e of links){const a=e.a,b=e.b,delta=Math.max(0,a.level-e.y)-Math.max(0,b.level-e.y);if(Math.abs(delta)<.01)continue;const from=delta>0?a:b,to=delta>0?b:a,fa=from.area*step*step,ta=to.area*step*step;const v=Math.min(dt*.62*e.area*Math.sqrt(19620*Math.abs(delta)),Math.max(0,from.level-e.y)*fa,Math.abs(delta)/(1/fa+1/ta),Math.max(0,to.depth-to.level)*ta);from.level-=v/fa;to.level+=v/ta;if(v>.001)wet=true;}
      if(discharged>0){
        sharedPuddle.visible=true;
        const target=Math.min(105,Math.sqrt(discharged/Math.PI/1.1));spread=Math.min(target,spread+dt*95);
        const rx=(bounds.max.x-bounds.min.x)*.5+spread,rz=(bounds.max.z-bounds.min.z)*.5+spread;
        vertices.set([cx,groundY,cz],0);
        for(let i=0;i<N;i++){const t=i*2*Math.PI/N,k=1+.075*Math.sin(3*t+.4)+.045*Math.cos(7*t)+.025*Math.sin(11*t);vertices.set([cx+rx*k*Math.cos(t),groundY,cz+rz*k*Math.sin(t)],(i+1)*3);}
        puddleGeo.attributes.position.needsUpdate=true;puddleGeo.computeVertexNormals();
      }
      columns.forEach((r,i)=>{
        dummy.position.set(r.x,base+r.c.level/2,r.z+r.d/2);dummy.scale.set(r.w,r.c.level,r.d);
        dummy.updateMatrix();pool.setMatrixAt(i,dummy.matrix);
      });pool.instanceMatrix.needsUpdate=true;
      for(const e of jets){
        const h=e.c.level-e.y,span=Math.max(7,Math.min(65,Math.sqrt(Math.max(0,h))*10));
        if(h>0)active++;
        e.parts.visible=h>0;
        if(h>0){
          const up=new THREE.Vector3(0,1,0),diff=new THREE.Vector3(),piece=new THREE.Object3D();
          const point=u=>e.floor?new THREE.Vector3(e.sx,base-(base-groundY)*u,e.sz):new THREE.Vector3(e.sx+e.dx*(p.wall+span*u),base+e.y-(base+e.y-groundY)*u*u,e.sz+e.dz*(p.wall+span*u));
          let a=point(0);
          for(let j=0;j<14;j++){
            const b=point((j+1)/14);diff.subVectors(b,a);
            piece.position.lerpVectors(a,b,.5);piece.scale.y=diff.length()+.12;
            piece.scale.x=piece.scale.z=(e.radius/.8)*(1-j/28)*(.92+.08*Math.sin(2*j-15*time));
            piece.quaternion.setFromUnitVectors(up,diff.normalize());piece.updateMatrix();
            e.parts.setMatrixAt(j,piece.matrix);a=b;
          }
          e.parts.instanceMatrix.needsUpdate=true;
        }
        e.puddle.visible=h>0;
        if(h>0){e.puddle.position.set(e.sx+e.dx*(p.wall+span),groundY+.24,e.sz+e.dz*(p.wall+span));const r=1+(time*5%1)*3;e.puddle.scale.set(r,.15,r);}

      }
      status((time<pourUntil&&wet?'Nalewanie':wet?'Odpływ':'Koniec nalewania')+' · '+faucets.length+'/'+cells.length+' komór · '+(jets.length?'strumienie wypływu '+active+' / '+jets.length:'bez wykrytego wypływu bocznego'));
      if(!wet&&time>=pourUntil){effect=null;el('fill-pause').hidden=true;}
    }
    effect=update;update(0);
  }
  function select(k){
    clear();kit=k;
    document.querySelectorAll('[data-kit]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kit===k)));
    nextVariant=0;el('sf-more').hidden=true;
    el('sf-spec').textContent={
      office:'Ołówki, długopisy i markery do wysokich komór. Gumka, temperówka i etui AirPods Pro 2 do niższych.',
      kitchen:'Widelec, nóż stołowy, łyżka i łyżeczka. W płytkich szufladach sztućce leżą.',
      tools:'Wkrętaki, kombinerki, suwmiarka i linijka. Dobór zależy od miejsca w każdej komorze.',
      loose:'Kulki, drażetki, nakrętki i śruby – osobne komory. Start około 90% wysokości. Dosypywanie warstwowe.'
    }[k];
  }
  async function start(mode=kit){
    clear('Dopasowywanie do komór…');const id=token;
    try{
      if(!binRenderer||!binBoxGroup||!binScene)throw Error('Wypełnienie wymaga działającego podglądu WebGL.');
      if(getBinParams().hasLid&&binViewMode==='fitted')throw Error('Rozłóż pokrywkę przed symulacją.');
      kind=mode;
      bounds=new THREE.Box3().setFromObject(binBoxGroup);
      if(bounds.isEmpty())throw Error('Brak geometrii pojemnika.');
      group=new THREE.Group();group.name='visual-only-fill';binScene.add(group);
      if(kind==='loose'){fillLoose();return}
      if(kind==='water'){
        el('fill-pause').hidden=false;
        water();
        return;
      }
      R=await load();if(id!==token)return;
      world=new R.World({x:0,y:-9810*scale,z:0});world.timestep=1/60;
      world.numSolverIterations=6;
      binBoxGroup.traverse(o=>{if(o.isMesh)addMeshCollider(o)});
      const ground=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,(bounds.min.y-2)*scale,0));world.createCollider(R.ColliderDesc.cuboid(2000*scale,2*scale,2000*scale).setFriction(.85),ground);
      arrange(kind==='office'?28:kind==='kitchen'?24:21);el('fill-pause').hidden=false;
    }catch(e){if(id===token)clear(e.message,true);console.warn('Fill preview',e);}
  }
  function tick(now){
    if((!world&&!effect)||paused||(idle&&!effect))return;
    const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
    try{
      if(effect){effect(dt);return}
      acc+=dt;
      while(acc>=1/60){world.step();acc-=1/60;elapsed+=1/60}
      for(let i=bodies.length-1;i>=0;i--){
        const {body,obj,base,points}=bodies[i],p=body.translation(),q=body.rotation();
        if(p.y/scale<bounds.min.y-120){
          world.removeRigidBody(body);obj.removeFromParent();disposeObjectTree(obj);bodies.splice(i,1);lost++;continue;
        }
        obj.position.set(p.x/scale,p.y/scale,p.z/scale);obj.quaternion.set(q.x,q.y,q.z,q.w);
        // Keep sub-millimetre solver penetration from showing through a thin bottom.
        if(body.bodyType()===R.RigidBodyType.Dynamic&&!body.isSleeping()&&obj.position.y>=base){
          const a=2*(q.x*q.y+q.w*q.z),b=1-2*(q.x*q.x+q.z*q.z),c=2*(q.y*q.z-q.x*q.w);
          let low=Infinity;
          for(let j=0;j<points.length;j+=3)low=Math.min(low,a*points[j]+b*points[j+1]+c*points[j+2]);
          const correction=base+.045-obj.position.y-low/scale;
          if(correction>0&&correction<1.6)obj.position.y+=correction;
        }
      }
      if(elapsed>5||(elapsed>.5&&bodies.every(a=>a.body.bodyType()===R.RigidBodyType.Fixed||a.body.isSleeping()))){
        for(const a of bodies){if(a.body.bodyType()===R.RigidBodyType.Dynamic){const v=a.body.linvel();if(!a.body.isSleeping()&&Math.hypot(v.x,v.y,v.z)>.15&&elapsed<9){continue;}a.body.setLinvel({x:0,y:0,z:0},false);a.body.setAngvel({x:0,y:0,z:0},false);a.body.setBodyType(R.RigidBodyType.Fixed,false);}}
        bodies=bodies.filter(a=>!a.removed);status(lost?'Pozostało w scenie '+bodies.length+' szt. · poza pojemnikiem '+lost:report);
        idle=bodies.every(a=>a.body.bodyType()===R.RigidBodyType.Fixed);el('fill-pause').hidden=idle;
      }
    }catch(e){clear('Symulacja zatrzymana. '+e.message,true);console.warn(e)}
  }
  document.querySelectorAll('[data-kit]').forEach(b=>b.onclick=()=>select(b.dataset.kit));
  el('fill-start').onclick=()=>{variant=kit==='water'?0:nextVariant; if(kit!=='water')nextVariant=(nextVariant+1)%3;return start();};
  el('fill-clear').onclick=()=>{nextVariant=0;clear();};
  el('sf-more').onclick=()=>{try{more?.()}catch(e){clear(e.message)}};
  el('fill-pause').onclick=()=>{
    paused=!paused;last=0;el('fill-pause').textContent=paused?'Wznów':'Pauza';
  };
  select('office');
  return {clear:()=>{nextVariant=0;clear();},tick};
})();

window.spFillReset=()=>fillPreview.clear();
window.spFillTick=now=>fillPreview.tick(now);
    // =========================================================================
    // 11. WYSYŁKA KOSZYKA (WEB3FORMS + ZAPIS DO SUPABASE) I KONTAKTU
    // =========================================================================
    document.getElementById('order-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cart.length === 0) return;

      const submitBtn = e.target.querySelector('button[type="submit"]');
      const status = document.getElementById('order-status');
      const orderId = generateOrderId();
      const fileLink = document.getElementById('ord-link').value.trim();
      const notes = document.getElementById('ord-notes').value.trim();
      const customerName = document.getElementById('ord-name').value.trim();
      const customerEmail = document.getElementById('ord-email').value.trim();
      const customerPhone = document.getElementById('ord-phone').value.trim();
      if(cart.some(i=>i.quoteVolume&&(!Number.isInteger(i.qty)||i.qty<1||i.unitPriceGross!==priceForMaterial(i.quoteVolume,i.materialId)||cartBinParams(i)?.materialId!==i.materialId))){
        alert('Wycena produktu jest nieaktualna. Usuń go i dodaj ponownie z generatora.');return;
      }
      if(cart.some(i=>!validCartQty(i.qty)||!Number.isFinite(i.unitPriceGross)||i.unitPriceGross<=0||
        (i.stlBasis&&!setCartQty(i,i.qty))||
        ((i.isExternalStl||i.binSpec)&&!i.stlBasis&&!i.quoteVolume))){
        alert('Wycena jest nieaktualna. Usuń nieaktualną pozycję i dodaj ją ponownie.');return;
      }
      const cartSnapshot = cart.map(i => ({ ...i }));
      if(cartSnapshot.some(i=>i.binSpec&&!i.productCode)){alert("Starszy produkt bez kodu. Usuń go z koszyka i dodaj ponownie z generatora.");return;}

      submitBtn.disabled = true;
      status.className = 'status-msg';
      status.textContent = 'Wysyłanie wyceny do weryfikacji...';
      status.classList.remove('hidden');

      const totalGross = cartSnapshot.reduce((s,i)=>s+Math.round(i.unitPriceGross*i.qty*100),0)/100;
      let serverPriceChecked=false;
      try {
        const {data,error}=await supabase.rpc('validate_order_quote',{p_items:cartSnapshot,p_total:totalGross,p_strict:true}).abortSignal(AbortSignal.timeout(6000));
        if(!error && data===false){
          submitBtn.disabled=false;
          status.className='status-msg status-err';
          status.textContent='Wycena nie przeszła kontroli cen. Dodaj pozycje ponownie lub skontaktuj się z nami.';
          return;
        }
        serverPriceChecked=!error && data===true;
      } catch(err) {}
      const isFreeShipping = totalGross >= FREE_SHIPPING_MIN_GROSS;
      const lines = cartSnapshot.map(i => {
        let line = `- ${i.name} (${i.details}) × ${i.qty} szt. = ${(i.unitPriceGross * i.qty).toFixed(2)} zł brutto`;
        if (i.isExternalStl) line += ` | Kolor: ${i.colorName || 'Nie wybrano'}`;
        if (i.binSpec) line += `\n  [PARAMETRY GENERATORA]: ${i.binSpec}`;
        if(i.productCode) line += `\n  [KOD PRODUKTU ${i.generatorVersion}]: ${i.productCode}`;
        return line;
      }).join('\n');

      const externalStlNames = cartSnapshot.filter(i => i.isExternalStl).map(i => i.name.replace('Druk 3D: ', ''));

      // 1. Zapis do bazy Supabase (równolegle z Web3Forms)
      const dbRecord = {
        order_code: orderId,
        user_id: currentUser ? currentUser.id : null,
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone || null,
        stl_link: fileLink || null,
        notes: notes || null,
        items: cartSnapshot,
        total_gross: Number(totalGross.toFixed(2)),
        status: 'Wysłano do weryfikacji'
      };

      const saveOrderToDb = async () => {
        try {
          const { error } = await supabase.from('orders').insert([dbRecord]).abortSignal(AbortSignal.timeout(8000));
          return !error;
        } catch (err) {
          return false;
        }
      };

      let res = { ok: false, message: `Błąd wysyłki. Napisz na ${CONTACT_EMAIL}.` };
      try {
        const [mailRes, saved] = await Promise.all([
          sendViaWeb3Forms({
            subject: `SlowPrint – wycena ${orderId} (${totalGross.toFixed(2)} zł brutto)`,
            name: customerName, email: customerEmail, phone: customerPhone,
            message: [
              `NUMER ZGŁOSZENIA: ${orderId}`,
              currentUser ? `KONTO KLIENTA: ${currentUser.email}` : 'KONTO KLIENTA: Gość (bez logowania)',
              '',
              'DANE KLIENTA:',
              `Imię i nazwisko: ${customerName || 'brak'}`,
              `E-mail: ${customerEmail || 'brak'}`,
              `Telefon: ${customerPhone || 'brak'}`,
              '',
              serverPriceChecked ? 'Kontrola arytmetyczna cen: OK; geometria do weryfikacji.' : 'UWAGA: brak potwierdzenia cen przez serwer; wymagana ręczna weryfikacja.',
              'POZYCJE W KOSZYKU:',
              lines,
              '',
              `RAZEM: ${totalGross.toFixed(2)} zł brutto`,
              `WYSYŁKA: ${isFreeShipping ? 'DARMOWA (zamówienie >= 250 zł brutto)' : 'płatna (poniżej 250 zł brutto – do ustalenia)'}`,
              fileLink ? `\nLINK DO PLIKU STL: ${fileLink}` : (externalStlNames.length > 0 ? `\nPLIK STL: klient może dosłać na ${CONTACT_EMAIL} z numerem ${orderId}` : ''),
              `\nUwagi: ${notes || 'brak'}`
            ].filter(Boolean).join('\n')
          }),
          saveOrderToDb()
        ]);
        res = {...mailRes, saved};
      } catch (err) {
        console.error(err);
      }

      submitBtn.disabled = false;
      if (res.ok) {
        trackLead(totalGross);
        saveLocalOrder({ ...dbRecord, created_at: new Date().toISOString() });
        cart = [];
        saveCart();
        e.target.reset();

        cartContentEl.classList.add('hidden');
        document.getElementById('done-order-id').textContent = orderId;
        const mailtoBtn = document.getElementById('done-mailto-btn');
        const stlHint = document.getElementById('done-stl-hint');

        if (externalStlNames.length > 0 && !fileLink) {
          const subject = encodeURIComponent(`Pliki STL do zgłoszenia ${orderId}`);
          const body = encodeURIComponent(`Dzień dobry,\n\nw załączniku przesyłam pliki STL do zgłoszenia ${orderId}:\n- ${externalStlNames.join('\n- ')}\n\nPozdrawiam,\n${customerName}`);
          const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
          mailtoBtn.href = mailtoHref;
          mailtoBtn.classList.remove('hidden');
          stlHint.textContent = 'Przekierowujemy Cię do wysłania pliku STL na e-mail. Jeśli poczta nie otworzy się automatycznie, kliknij przycisk poniżej.';
          setTimeout(() => { window.location.href = mailtoHref; }, 650);
        } else {
          mailtoBtn.classList.add('hidden');
          stlHint.textContent = 'Potwierdzenie i termin realizacji otrzymasz do 24h na podany adres e-mail.';
        }
        if(!res.saved && dbRecord.user_id) {
          stlHint.textContent += ' Formularz wysłano, ale nie potwierdzono zapisu na koncie. Zachowaj numer zgłoszenia i nie wysyłaj go ponownie.';
        }
        orderDoneEl.classList.remove('hidden');
      } else {
        status.className = 'status-msg status-err';
        status.textContent = res.message;
      }
    });

    document.getElementById('contact-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = e.target.querySelector('button[type="submit"]');
      const status = document.getElementById('contact-status');
      const fd = new FormData(e.target);
      submitBtn.disabled = true;
      status.className = 'status-msg'; status.textContent = 'Wysyłanie wiadomości...'; status.classList.remove('hidden');

      const res = await sendViaWeb3Forms({
        subject: 'SlowPrint – wiadomość z zakładki Kontakt',
        name: fd.get('name'), email: fd.get('email'), message: fd.get('message')
      });

      submitBtn.disabled = false;
      if (res.ok) {
        status.className = 'status-msg status-ok';
        status.textContent = 'Dziękujemy! Wiadomość została wysłana.';
        trackLead(0);
        e.target.reset();
      } else {
        status.className = 'status-msg status-err';
        status.textContent = res.message;
      }
    });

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

applyTheme(htmlEl.getAttribute("data-theme") || "light");
startQuotePreview();
startSceneLoop();
syncTabFromHash();
