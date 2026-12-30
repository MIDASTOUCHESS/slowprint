{
  const grid = document.querySelector('#tab-generator .calc-grid');
  const dialog = cutEl('contest-dialog');
  const form = cutEl('contest-form');
  const status = cutEl('contest-status');
  const submit = cutEl('contest-submit');
  const result = cutEl('contest-result');
  const codeField = cutEl('contest-code');
  const openButton = cutEl('contest-open');
  let edition, snapshot, pending = false, checked = false;

  // SP1 stores the same parameters as the cart. Never post raw meshes or form data to a fallback URL.
  function currentCode() {
    if (grid.inert || !ensureExportModel()) throw Error('Sprawdź wymiary i poczekaj na gotowy model.');
    const code = projectEncode(getBinParams());
    projectDecode(code);
    return code;
  }
  async function checkEdition() {
    if (checked) return;
    checked = true;
    try {
      const response = await fetch('/api/contest', {cache:'no-store', redirect:'error', signal:AbortSignal.timeout(10000)});
      if (!response.ok) return;
      const data = await response.json();
      if (data.active !== true || !/^\d{4}-(0[1-9]|1[0-2])$/.test(data.edition) ||
          typeof data.rulesUrl !== 'string' || !data.rulesUrl.startsWith('/')) return;
      const rules = new URL(data.rulesUrl, location.origin);
      if (rules.origin !== location.origin) return;
      edition = data.edition;
      cutEl('contest-rules').href = rules.href;
      const month = new Date(edition + '-01T12:00:00Z').toLocaleDateString('pl-PL',{month:'long',year:'numeric'});
      cutEl('contest-edition').textContent = 'Konkurs • ' + month;
      cutEl('contest').hidden = false;
    } catch { checked = false; }
  }
  function syncTools() {
    cutEl('contest-tools').hidden = grid.inert;
    openButton.disabled = grid.inert || pending;
  }
  new MutationObserver(syncTools).observe(grid,{attributes:true,attributeFilter:['inert']});
  syncTools();
  if (cutEl('tab-generator').classList.contains('active')) checkEdition();
  window.addEventListener('slowprint:tab', ({detail}) => {
    if (detail === 'generator') checkEdition();
    else if (dialog.open) dialog.close();
  });

  openButton.onclick = () => {
    if (!edition || pending) return;
    status.textContent = '';
    form.hidden = true;
    try {
      snapshot = currentCode();
      const p = getBinParams();
      cutEl('contest-model').textContent = SHAPE_LABELS[p.shape] + ' · ' + [p.w,p.d,p.h].join(' × ') + ' mm';
      form.reset();
      form.hidden = false;
    } catch {
      status.textContent = 'Nie można zgłosić tego projektu. Sprawdź wymiary i komunikat pod modelem.';
    }
    dialog.showModal();
  };
  cutEl('contest-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => form.reset());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !edition || !dialog.open || form.hidden || !form.reportValidity()) return;
    const title = cutEl('contest-title').value.trim();
    const email = cutEl('contest-email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      status.textContent = 'Sprawdź adres e-mail.';
      return;
    }
    if (title.length < 3) {
      status.textContent = 'Wpisz nazwę projektu o długości co najmniej 3 znaków.';
      return;
    }
    try {
      if (currentCode() !== snapshot) throw Error();
      const geometry = buildCompleteSetGeo(getBinParams(), false);
      try {
        if (!meshIsValid(auditProductionMesh(geometry, 0))) throw Error();
      } finally { geometry.dispose(); }
    } catch {
      status.textContent = 'Sprawdź model w generatorze i ponownie otwórz zgłoszenie.';
      return;
    }
    submit.disabled = pending = true;
    syncTools();
    status.textContent = 'Wysyłamy projekt…';
    try {
      const response = await fetch('/api/contest', {
        method:'POST', headers:{'Content-Type':'application/json'}, redirect:'error',
        signal:AbortSignal.timeout(20000), body:JSON.stringify({email,title,code:snapshot,edition,accepted:true})
      });
      const reasons = {
        400:'Sprawdź wpisane dane oraz kolor, materiał i wymiary projektu.',
        403:'Zgłoszenia są niedostępne. Odśwież stronę, aby sprawdzić aktualną edycję.',
        409:'Z tego adresu e-mail już zgłoszono projekt w tej edycji.',
        429:'Za dużo prób. Odczekaj chwilę przed kolejnym zgłoszeniem.'
      };
      if (reasons[response.status]) {
        status.textContent = reasons[response.status];
        return;
      }
      if (!response.ok || (await response.json()).ok !== true) throw Error();
      form.reset();
      form.hidden = true;
      status.textContent = 'Zgłoszenie przyjęte. Jeśli wybierzemy Twój projekt, skontaktujemy się e-mailem.';
      cutEl('contest-close').focus();
    } catch {
      status.textContent = 'Nie udało się potwierdzić zgłoszenia. Sprawdź połączenie lub skontaktuj się z nami.';
    } finally {
      submit.disabled = pending = false;
      syncTools();
    }
  });

  cutEl('contest-copy').onclick = async () => {
    let code;
    try { code = currentCode(); }
    catch { result.textContent = 'Sprawdź model i poczekaj na zakończenie obliczeń.'; return; }
    try {
      await navigator.clipboard.writeText(code);
      result.textContent = 'Kod projektu skopiowany.';
    } catch {
      codeField.value = code;
      codeField.select();
      result.textContent = 'Skopiuj zaznaczony kod ręcznie.';
    }
  };
  cutEl('contest-restore').onclick = () => {
    if (grid.inert) return;
    const code = codeField.value.trim();
    try {
      const project = projectDecode(code);
      if (!Object.values(project.colors).every(id => BIN_COLORS.some(c => c.id === id))) throw Error();
      cutEl('sp-code-input').value = code;
      cutEl('sp-code-load').click();
      if (!ensureExportModel() || projectEncode(getBinParams()) !== projectEncode(project)) {
        result.textContent = 'Generator nie odtworzył wszystkich ustawień. Przed drukiem porównaj wymiary, materiał i układ.';
        return;
      }
      result.textContent = 'Odtworzono projekt. Możesz teraz pobrać STL.';
      cutEl('bin-stage').scrollIntoView({block:'start'});
    } catch {
      result.textContent = 'Nie rozpoznajemy tego kodu. Wklej cały kod SP1 z generatora SlowPrint.';
    }
  };
}
