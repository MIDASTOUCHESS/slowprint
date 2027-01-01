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
      document.getElementById('guest-checkout').hidden = Boolean(currentUser);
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
              Zaloguj się, aby synchronizować zamówienia między urządzeniami i widzieć aktualizacje statusów od slowprints. Poniżej widzisz zapytania wysłane z tej przeglądarki:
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

