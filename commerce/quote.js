    // =========================================================================
    // 9. KALKULATOR 3D + PROJEKTOWANIE + DORADCA + SUWAK WYPEŁNIENIA 1–100%
    // =========================================================================
    let showOverhangs = false, currentFileName = '', lastTotalGross = 0;
    let currentBinMeta = null;
    let analysis = { volumeCm3: 0, areaCm2: 0, overhangPct: 0, supportVolumeCm3: 0, dims: [0, 0, 0] };

    const matGrid = document.getElementById('mat-grid');
    CONFIG.materials.filter(m => CONFIG.printMaterials.includes(m.id)).forEach((m, i) => {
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
      // The STL viewer owns a separate GPU context. Create it only on first use.
      let viewerStarted = false;
      window.addEventListener('slowprint:tab', ({detail}) => {
        if (detail !== 'wycena' || viewerStarted) return;
        viewerStarted = true;
        try {
          renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        } catch (error) {
          console.warn('Podgląd STL niedostępny', error);
          const notice = document.createElement('p');
          notice.textContent = 'Podgląd 3D wymaga WebGL. Możesz nadal przesłać plik STL do wyceny.';
          stage.before(notice);
          document.getElementById('btn-auto-rotate-main').disabled = true;
        }
        if (renderer) {
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
          renderer.setSize(stage.clientWidth || 600, stage.clientHeight || 500);
          setupStudioLighting(scene, renderer);
          controls = new OrbitControls(camera, renderer.domElement);
          controls.enableDamping = true; controls.dampingFactor = 0.08;
          controls.autoRotate = false; controls.autoRotateSpeed = 2.4;
          controls.rotateSpeed = 1.5;
          controls.enablePan = true; controls.screenSpacePanning = true; controls.panSpeed = 1.15;
        }
      });
      applyTheme(htmlEl.getAttribute('data-theme') || 'light');

      window.addEventListener('resize', () => {
        if (renderer && stage.clientWidth && stage.clientHeight) {
          camera.aspect = stage.clientWidth / stage.clientHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(stage.clientWidth, stage.clientHeight);
        }
        const bStage = document.getElementById('bin-stage');
        if (binRenderer && bStage && bStage.clientWidth && bStage.clientHeight) {
          binCamera.aspect = bStage.clientWidth / bStage.clientHeight;
          binCamera.updateProjectionMatrix();
          binRenderer.setSize(bStage.clientWidth, bStage.clientHeight);
        }
      });

      (function animate() {
        requestAnimationFrame(animate);
        if (activeTab === 'wycena' && renderer && scene && camera) {
          controls.update();
          renderer.render(scene, camera);
        } else if (activeTab === 'generator' && binRenderer && binScene && binCamera) {
          binControls.update();
          binRenderer.render(binScene, binCamera); if(window.spDrawProfileHandles)window.spDrawProfileHandles();
        }
      })();
    }
    init3D();
    syncTabFromHash();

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
        : getBinColor(document.getElementById('quote-color').value).swatch;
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
      if (mesh) { mesh.geometry.dispose(); mesh.material.dispose(); scene.remove(mesh); }
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.38, metalness: 0.04, envMapIntensity: 0.72, bumpMap: fdmBumpTex, bumpScale: 0.06
      }));
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh);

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
      camera.position.set(dist * 0.85, dist * 0.65, dist * 0.85);
      controls?.target.set(0, size.y / 2, 0);
      controls?.update();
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

    document.querySelectorAll('input[name="material"]').forEach(el => el.addEventListener('change', () => { syncQuoteColors(); document.getElementById('mat-desc').textContent = getMat().desc; if (baseGeometry) rebuildAndAnalyze(); }));
    document.querySelectorAll('input[name="quality"], input[name="mode"]').forEach(el => el.addEventListener('change', calculateQuote));
    document.getElementById('qty').addEventListener('input', calculateQuote);
    document.getElementById('qty').addEventListener('change', e => { e.target.value=quoteQty(); calculateQuote(); });

    btnMainAction.addEventListener('click', () => {
      const mode = getServiceType();
      const mat = getMat();
      if (mode === 'design') {
        const subject = encodeURIComponent(`slowprints – zapytanie o projektowanie 3D (${mat.name})`);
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

      if (!addToCart({
        id: currentBinMeta ? itemId+'-'+projectEncode(currentBinMeta) : itemId,
        ...(currentBinMeta ? {productCode:projectEncode(currentBinMeta),generatorVersion:'V6.72'} : {}),
        name: itemName,
        materialId:mat.id,stlBasis:{eff:(Math.min(analysis.volumeCm3,analysis.areaCm2*(CONFIG.wallThicknessMm/10)*1.15)+Math.max(0,analysis.volumeCm3-Math.min(analysis.volumeCm3,analysis.areaCm2*(CONFIG.wallThicknessMm/10)*1.15))*infillObj.val+analysis.supportVolumeCm3)*CONFIG.massSafetyFactor,qKey,qty,exp:modeKey==='exp'},
        ...(!currentBinMeta ? {stlBaseId:itemId.slice(0,-mat.id.length-1),colorId:document.getElementById('quote-color').value,colorName:BIN_COLORS.find(c=>c.id===document.getElementById('quote-color').value)?.name||''}:{}),
        details: safeDetails, material: mat.name, dimensions: analysis.dims.map(d=>Math.round(d*10)/10), binSpec, isExternalStl: !currentBinMeta, unitPriceGross, qty
      })) return;
      document.getElementById('order-status').classList.add('hidden');
      if (currentUser && !document.getElementById('ord-email').value) document.getElementById('ord-email').value = currentUser.email || '';
      cartModal.classList.add('open');
    });

