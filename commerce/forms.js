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

