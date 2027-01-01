    // =========================================================================
    // 11. WYSYŁKA KOSZYKA (WEB3FORMS + ZAPIS DO SUPABASE) I KONTAKTU
    // =========================================================================
    const orderField = id => document.getElementById(id);
    const orderForm = orderField('order-form');
    function updateInpostSummary() {
      const locker = orderField('inpost-locker').checked;
      orderField('inpost-point').hidden = !locker;
      orderField('ord-locker').disabled = !locker;
      orderField('inpost-address').hidden = locker;
      for (const id of ['ord-street', 'ord-postcode', 'ord-city']) orderField(id).disabled = locker;
      const hasStl = cart.some(i => i.isExternalStl);
      orderField('cart-stl-link').hidden = !hasStl;
      orderField('ord-link').disabled = !hasStl;
      const subtotal = cart.reduce((sum,i) => sum + Math.round(i.unitPriceGross*i.qty*100), 0)/100;
      orderField('inpost-method').textContent = locker ? 'Paczkomat InPost' : 'Kurier InPost';
      orderField('inpost-cost').textContent = subtotal >= FREE_SHIPPING_MIN_GROSS ? 'Bezpłatnie' : 'Koszt do potwierdzenia';
      const notice = orderField('inpost-quote');
      notice.hidden = !cart.some(item => item.manualQuote === true);
      notice.textContent = notice.hidden ? '' : 'Produkty bez ceny wycenimy indywidualnie. Otrzymasz jedną ofertę na cały koszyk.';
    }
    for (const id of ['inpost-locker', 'inpost-courier']) {
      orderField(id).addEventListener('change', updateInpostSummary);
    }
    orderField('cart-continue').addEventListener('click', () => orderField('close-cart').click());
    orderForm.addEventListener('input', e => e.target.setCustomValidity(''));

    function readDelivery(phone) {
      function invalid(id, message) {
        const input = orderField(id);
        input.setCustomValidity(message);
        input.reportValidity();
        return null;
      }
      if (!/^(?:\+48|0048|48)?[1-9]\d{8}$/.test(phone.replace(/[\s()-]/g,''))) {
        return invalid('ord-phone', 'Podaj polski numer telefonu złożony z 9 cyfr, np. 500 000 000.');
      }
      if (orderField('inpost-locker').checked) {
        const code = orderField('ord-locker').value.trim().toUpperCase();
        if (!/^[A-Z]{2,6}\d{1,5}[A-Z]{0,3}$/.test(code)) {
          return invalid('ord-locker', 'Wpisz kod Paczkomatu z mapy InPost, np. WAW01M.');
        }
        return 'Paczkomat InPost · ' + code;
      }
      if (!orderField('inpost-courier').checked) return null;
      const street = orderField('ord-street').value.trim();
      const zip = orderField('ord-postcode').value.trim();
      const city = orderField('ord-city').value.trim();
      if (!/\p{L}/u.test(street) || !/\d/.test(street)) {
        return invalid('ord-street', 'Wpisz ulicę lub miejscowość wraz z numerem domu.');
      }
      if (!/^\d{2}-?\d{3}$/.test(zip)) return invalid('ord-postcode', 'Podaj kod pocztowy, np. 00-001.');
      if (!/\p{L}/u.test(city)) return invalid('ord-city', 'Podaj miejscowość.');
      return 'Kurier InPost · ' + street + ', ' + zip.slice(0,2) + '-' + zip.slice(-3) + ' ' + city;
    }

    orderForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cart.length === 0) return;

      const submitBtn = e.target.querySelector('button[type="submit"]');
      const status = document.getElementById('order-status');
      const fileLink = cart.some(i => i.isExternalStl) ? orderField('ord-link').value.trim() : '';
      if (submitBtn.disabled || !e.target.reportValidity()) return;
      if (fileLink) {
        try {
          const url = new URL(fileLink);
          if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error();
        } catch {
          status.className = 'status-msg status-err';
          status.textContent = 'Wpisz publiczny link do STL zaczynający się od https:// lub http://.';
          return;
        }
      }
      const notes = document.getElementById('ord-notes').value.trim();
      const customerName = document.getElementById('ord-name').value.trim();
      const customerEmail = document.getElementById('ord-email').value.trim();
      const customerPhone = document.getElementById('ord-phone').value.trim();
      if (!customerName || !customerEmail) {
        status.className = 'status-msg status-err';
        status.textContent = 'Podaj imię i nazwisko oraz adres e-mail do odpowiedzi.';
        return;
      }
      const delivery = readDelivery(customerPhone);
      if (!delivery) return;
      if (cart.some(item => !cartItemAvailable(item))) {
        status.className = 'status-msg status-err';
        status.textContent = 'Wybierz kolor dostępny dla danego materiału lub usuń niedostępną pozycję z koszyka.';
        return;
      }
      if(cart.some(i=>i.quoteVolume&&(i.quotePriceVersion!==CONFIG.quotePriceVersion||!Number.isInteger(i.qty)||i.qty<1||i.unitPriceGross!==priceForMaterial(i.quoteVolume,i.materialId)||cartBinParams(i)?.materialId!==i.materialId))){
        alert('Wycena produktu jest nieaktualna. Usuń go i dodaj ponownie z generatora.');return;
      }
      if(cart.some(i=>!validCartQty(i.qty)||
        (i.manualQuote === true ? i.unitPriceGross !== null : !Number.isFinite(i.unitPriceGross)||i.unitPriceGross<=0)||
        (i.stlBasis&&!setCartQty(i,i.qty))||
        ((i.isExternalStl||i.binSpec)&&!i.stlBasis&&!i.quoteVolume))){
        alert('Wycena jest nieaktualna. Usuń nieaktualną pozycję i dodaj ją ponownie.');return;
      }
      const submittedCart = JSON.stringify(cart);
      const cartSnapshot = JSON.parse(submittedCart);
      if(cartSnapshot.some(i=>i.binSpec&&!i.productCode)){alert("Starszy produkt bez kodu. Usuń go z koszyka i dodaj ponownie z generatora.");return;}

      const account = currentUser;
      const orderId = generateOrderId();
      submitBtn.disabled = true;
      status.className = 'status-msg';
      status.textContent = 'Wysyłanie wyceny do weryfikacji...';
      status.classList.remove('hidden');

      const totalGross = cartSnapshot.reduce((s,i)=>s+Math.round(i.unitPriceGross*i.qty*100),0)/100;
      // A quote without a known total cannot be recorded as a priced order.
      const manual = cartSnapshot.some(item => item.manualQuote === true);
      const totalLabel = manual
        ? (totalGross ? totalGross.toFixed(2) + ' zł brutto + wycena indywidualna' : 'wycena indywidualna')
        : totalGross.toFixed(2) + ' zł brutto';
      let serverPriceChecked=false;
      if (!manual) try {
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
        const itemPrice = i.manualQuote === true ? 'wycena indywidualna' : (i.unitPriceGross * i.qty).toFixed(2) + ' zł brutto';
        let line = `- ${i.name} (${i.details}) × ${i.qty} szt. = ${itemPrice}`;
        if (i.isExternalStl || cartDrawerItem(i)) line += ` | Kolor: ${i.colorName || 'Nie wybrano'}`;
        if (i.binSpec) line += `\n  [PARAMETRY GENERATORA]: ${i.binSpec}`;
        if(i.productCode) line += `\n  [KOD PRODUKTU ${i.generatorVersion}]: ${i.productCode}`;
        return line;
      }).join('\n');

      const externalStlNames = cartSnapshot.filter(i => i.isExternalStl).map(i => i.name.replace('Druk 3D: ', ''));

      // 1. Zapis do bazy Supabase (równolegle z Web3Forms)
      const dbRecord = {
        order_code: orderId,
        user_id: account ? account.id : null,
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone || null,
        stl_link: fileLink || null,
        notes: [delivery, notes].filter(Boolean).join('\n'),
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
            subject: `slowprints – wycena ${orderId} (${totalLabel})`,
            name: customerName, email: customerEmail, phone: customerPhone,
            message: [
              `NUMER ZGŁOSZENIA: ${orderId}`,
              account ? `KONTO KLIENTA: ${account.email}` : 'KONTO KLIENTA: Gość (bez logowania)',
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
              `RAZEM: ${totalLabel}`,
              `DOSTAWA: ${delivery}`,
              `WYSYŁKA: ${isFreeShipping ? 'bezpłatna' : 'koszt do potwierdzenia'}`,
              fileLink ? `\nLINK DO PLIKU STL: ${fileLink}` : (externalStlNames.length > 0 ? `\nPLIK STL: klient może dosłać na ${CONTACT_EMAIL} z numerem ${orderId}` : ''),
              `\nUwagi: ${notes || 'brak'}`
            ].filter(Boolean).join('\n')
          }),
          manual ? false : saveOrderToDb()
        ]);
        res = {...mailRes, saved};
      } catch (err) {
        console.error(err);
      }

      submitBtn.disabled = false;
      if (res.ok || res.saved) {
        if (!manual) {
          trackLead(totalGross);
          saveLocalOrder({ ...dbRecord, created_at: new Date().toISOString() });
        }
        const cartChanged = JSON.stringify(cart) !== submittedCart;
        if (!cartChanged) {
          cart = [];
          saveCart();
        }
        e.target.reset();
        updateInpostSummary();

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
          stlHint.textContent = 'Doślij plik STL e-mailem. W temacie wiadomości wpisz numer zgłoszenia.';
        } else {
          mailtoBtn.classList.add('hidden');
          stlHint.textContent = 'Po weryfikacji skontaktujemy się z Tobą e-mailem w sprawie ceny i terminu.';
        }
        if (!res.ok) {
          stlHint.textContent += ' Zgłoszenie zapisano. Nie udało się potwierdzić wysłania powiadomienia. Zachowaj jego numer.';
        }
        if (cartChanged) {
          stlHint.textContent += ' Koszyk zmienił się w czasie wysyłki. Przed kolejnym zgłoszeniem sprawdź jego zawartość.';
        }
        if (!manual && !res.saved && dbRecord.user_id) {
          stlHint.textContent += ' Formularz wysłano, ale nie potwierdzono zapisu na koncie. Zachowaj numer zgłoszenia i nie wysyłaj go ponownie.';
        }
        if (manual) stlHint.textContent += ' Zapytanie o indywidualną wycenę trafiło do nas e-mailem. Zachowaj jego numer.';
        orderDoneEl.classList.remove('hidden');
        orderDoneEl.focus();
      } else {
        status.className = 'status-msg status-err';
        status.textContent = `${res.message} Jeśli zgłoszenie mogło dotrzeć, podaj w wiadomości numer ${orderId}.`;
      }
    });

    document.getElementById('contact-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = e.target.querySelector('button[type="submit"]');
      const status = document.getElementById('contact-status');
      if (submitBtn.disabled || !e.target.reportValidity()) return;
      const fd = new FormData(e.target);
      submitBtn.disabled = true;
      status.className = 'status-msg'; status.textContent = 'Wysyłanie wiadomości...'; status.classList.remove('hidden');

      const res = await sendViaWeb3Forms({
        subject: 'slowprints – wiadomość z zakładki Kontakt',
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

