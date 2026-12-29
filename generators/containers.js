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
    const printColorChoices = BIN_COLORS.filter(color => CONFIG.printColors.includes(color.id));
    document.getElementById('quote-color').innerHTML=printColorChoices.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');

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
    let binColors = { box: 'black', lid: 'black', knob: 'black' };
    let popoverPart = 'box';
    let customSplitsX = [33, 67];
    let customSplitsY = [50];

    let currentBinExportGeo = null;
    let currentLidExportGeo = null;
    let currentKnobExportGeo = null;
    let binRafId = null;
    let binFinalTimer = null;
    let activeBinRangePointer = null;
    let binUpdatePending = false;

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
    const binHInput = document.getElementById('bin-h');
    const binBedLabel = CONFIG.bed.join('×') + ' mm';
    [binWInput, binDInput, binHInput].forEach((input, axis) => {
      input.max = String(CONFIG.bed[axis]);
    });
    document.getElementById('bin-dims-label').textContent = `Wymiary elementu (maks. ${binBedLabel})`;
    document.getElementById('bin-lid-limit').textContent = binBedLabel;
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
      const hEl = binHInput;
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

      binPopSwatches.innerHTML = printColorChoices.map(c =>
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
      if (matchMedia('(max-width: 640px)').matches) {
        binPopEl.style.left = (stageEl.clientWidth - binPopEl.offsetWidth) / 2 + 'px';
        binPopEl.style.top = (stageEl.clientHeight - binPopEl.offsetHeight) / 2 + 'px';
        return;
      }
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
      let dist = Math.max(distW, distD, 130);

      binControls.target.set(0, Math.max(10, totalH * 0.36), 0);
      const elev = (p.hasLid && binViewMode === 'side') ? 0.62 : 0.66;
      const azim = (p.hasLid && binViewMode === 'side') ? 0.36 : 0.72;
      if (bStage.clientWidth && matchMedia('(max-width: 640px)').matches) {
        // Fit all eight corners in perspective, reserving space for the HUD and tools.
        const back = new THREE.Vector3(Math.sin(azim) * Math.cos(elev), Math.sin(elev), Math.cos(azim) * Math.cos(elev));
        const right = new THREE.Vector3().crossVectors(binCamera.up, back).normalize();
        const up = new THREE.Vector3().crossVectors(back, right);
        const tanY = Math.tan(fovRad / 2);
        binControls.target.set(0, totalH / 2, 0);
        dist = 0;
        for (const x of [-totalW / 2, totalW / 2]) {
          for (const y of [-totalH / 2, totalH / 2]) {
            for (const z of [-p.d / 2, p.d / 2]) {
              const corner = new THREE.Vector3(x, y, z);
              const fitX = Math.abs(corner.dot(right)) / (aspect * 0.92);
              const fitY = Math.abs(corner.dot(up)) / 0.60;
              dist = Math.max(dist, corner.dot(back) + Math.max(fitX, fitY) / tanY);
            }
          }
        }
        binCamera.position.copy(binControls.target).addScaledVector(back, dist);
      } else {
        binCamera.position.set(
          dist * Math.sin(azim) * Math.cos(elev),
          dist * Math.sin(elev) + totalH * 0.25,
          dist * Math.cos(azim) * Math.cos(elev)
        );
      }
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
    function syncWallEditing() {
      const hasDividers = Number(cutEl('bin-cols').value) > 1 || Number(cutEl('bin-rows').value) > 1;
      toggleWalls(cutEl('acc-divs').open && !binPlanter && binDivMode === 'custom' && hasDividers);
    }
    function toggleWalls(on){
      if(editingWalls===on)return;
      editingWalls=on;dragWall=null;
      cutEl('wallTip').hidden=!on;
      if(binControls)binControls.enabled=true;
      marker.style.display='none';
      cutEl('wallDone').textContent='↔ Przeciągnij przegrodę';cutEl('wallDone').classList.toggle('hidden',!on);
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
        e.stopImmediatePropagation();dragWall=null;binControls.enabled=true;marker.style.display='none';cutEl('wallDone').textContent='↔ Przeciągnij przegrodę';updateBinUI(false);
      },true);
    }

    function renderCustomSplitsUI(innerW, innerD) {
      if (binDivMode !== 'custom') return;
      const cols = parseInt(document.getElementById('bin-cols').value, 10);
      const rows = parseInt(document.getElementById('bin-rows').value, 10);
      syncCustomSplitsArrays(cols, rows);
      clampCustomSplitsForSpan(customSplitsX, innerW);
      clampCustomSplitsForSpan(customSplitsY, innerD);
      syncWallEditing();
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
      syncWallEditing();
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
    function resetBinSettings(shape = binShape, planter = false, overrides = {}) {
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
      presetsWrap.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('active'));
      applyBinParamsToUI({
        shape, planter, w: 120, d: 90, h: planter ? 100 : 35, wall: planter ? 2 : 1.6, floor: planter ? 3 : 1.6, rad: planter ? 10 : 5,
        cols: 4, rows: 3, radialCount: 5, centerPocket: false,
        divMode: 'none', divt: 1.6, divh: 85, divPatternSize: 36,
        customX: [33, 67], customY: [50], scoop: 0,
        pattern: 'solid', dividerPattern: 'solid', patSize: 5, patGap: 3.2,
        boxStepRows: 1, boxStepAxis: 'depth', boxStepH: 35, boxStepMode: 'auto',
        tierStep: 10, tierRaised: true, lidType: 'none', knobShape: 'sphere',
        lidSize: 20, lidThick: 1.6, lidLip: 6,
        colors: { boxId: 'black', lidId: 'black', knobId: 'black' },
        ...overrides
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

    cutEl('acc-divs').addEventListener('toggle', syncWallEditing);

    function applyBinParamsToUI(pr) {
      // Reset dynamic minima before applying a saved solid-wall configuration.
      document.getElementById('bin-wall').min='1.2';
      document.getElementById('bin-divt').min='0.8';
      document.getElementById('bin-lid-thick').min='1.6';
      binPlanter = !!pr.planter;
      if (pr.materialId) binMaterial.value = CONFIG.printMaterials.includes(pr.materialId) ? pr.materialId : 'pla';
      binDoubleCut=!!pr.doubleCut; binProfileAngle=Number(pr.boxStepRows)>1&&Number(pr.profileAngle)>=5?Math.min(85,Number(pr.profileAngle)):0;
      manualOpen=Number(pr.boxStepRows)>1&&!binProfileAngle;cutEl('cutAngle').value=binProfileAngle||45;
      cutEl('cutDrop').max=CONFIG.bed[2];cutEl('cutDrop').value=pr.cutDrop??(binProfileAngle?CONFIG.bed[2]:15);
      cutEl('bin-divh').max=150;cutEl('bin-cols').max=cutEl('bin-rows').max=8;
      if(editingWalls)toggleWalls(false);
      binDivModeBeforeStep=null;
      document.getElementById('bin-lid-lip').max='14';
      pr={pattern:'solid',dividerPattern:pr.patternDividers?pr.pattern:'solid',boxStepRows:1,lidType:'none',centerPocket:false,customX:[],customY:[],...pr};

      binShape = pr.shape || 'box';
      document.querySelectorAll('#shape-row [data-shape]').forEach(b => b.classList.toggle('active', b.dataset.shape === binShape));
      binWInput.value = pr.w;
      binDInput.value = pr.d ?? pr.w;
      binHInput.value = pr.hMax ?? pr.h;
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
          knob: pr.colors.knobId || 'black'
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
      const h = Math.max(Number(binHInput.min), Math.min(CONFIG.bed[2], Number(binHInput.value) || 0));
      binHInput.value = String(h);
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
      dhInput.max=binLidType!=='none'?100:Math.min(150,5*Math.floor(20*(CONFIG.bed[2]-floor)/(h-floor)+1e-8));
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
      const extra=Math.min(CONFIG.bed[2]-p.h,(p.h-p.floor)*(p.divh/100-1));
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
        if (!geo?.attributes?.position?.count) return name + ' – brak geometrii.';
        geo.computeBoundingBox();
        const size = geo.boundingBox.getSize(new THREE.Vector3());
        if (![size.x, size.y, size.z].every(n => Number.isFinite(n) && n > 0)) {
          return name + ' – nieprawidłowe wymiary geometrii.';
        }
        // Tiny tolerance only for floating point coordinates.
        if (size.y > CONFIG.bed[2] + 0.001) return `${name} przekracza wysokość ${CONFIG.bed[2]} mm.`;
        if (size.x > CONFIG.bed[0] + 0.001 || size.z > CONFIG.bed[1] + 0.001) {
          return name + ' przekracza ' + CONFIG.bed.slice(0,2).join(' × ') +
            ' mm (' + size.x.toFixed(2) + ' × ' + size.z.toFixed(2) + ' mm). Zmniejsz wymiary.';
        }
      }
      return '';
    }
    function ensureExportModel(){
      if (binUpdatePending) return false;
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
    function showLiveBinPrice(p){document.getElementById('live-material').textContent=CONFIG.materials.find(m=>m.id===p.materialId)?.name || 'Wybierz materiał';const price=liveBinPrice(p);document.getElementById('bin-live-price').textContent=price===null?'—':price.toFixed(2).replace('.',',')+' zł';document.getElementById('btn-bin-quote').disabled=price===null;}
    function setBinActionsReady(ready) {
      btnBinDownload.disabled = !ready;
      cutEl('btn-bin-save').disabled = !ready;
      cutEl('btn-bin-quote').disabled = !ready;
    }

    function updateBinUI(isPreview = false) {
      if (!CSG || !binRenderer) return false;
      if (!isPreview && activeBinRangePointer !== null && binUpdatePending) return false;
      if (!isPreview) {
        binUpdatePending = false;
        clearTimeout(binFinalTimer);
        if(binRafId!==null)cancelAnimationFrame(binRafId);
        binRafId=null;
      }
      lastFinalModelKey=null;
      setBinActionsReady(false);
      try {
        refreshBinModel(isPreview);
        let valid = true;
        if (isPreview) {
          binFitInfo.textContent = 'Podgląd. Trwa aktualizacja modelu.';
        } else {
          const params = window.spLastParams;
          valid = !getOversizePart(params);
          if (valid) {
            lastFinalModelKey = JSON.stringify(params);
            setBinActionsReady(true);
          }
          showLiveBinPrice(params);
        }
        window.spLastGeneratorError=null;
        generatorErrorButton.style.display='none';
        generatorErrorButton.textContent='Kopiuj diagnostykę generatora';
        return valid;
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
      accSumDims.hidden = p.boxStepRows <= 1;
      accSumDims.textContent = p.profileAngle ? `Skos ${p.profileAngle}°` : `Łuk · ${p.boxStepRows} stref (X + Y)`;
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
          ? `✓ Elementy mieszczą się osobno. Drukuj pojedynczo.`
          : `✓ Komplet mieści się na stole (luz ${LID_CLEARANCE_MM} mm)`;
      } else {
        binFitInfo.textContent = `✓ Model mieści się na stole`;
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
      binUpdatePending = true;
      setBinActionsReady(false);
      cutEl('bin-live-price').textContent = 'Przeliczanie…';
      binFitInfo.textContent = 'Podgląd. Trwa aktualizacja modelu.';
      const p = getBinParams();
      cutEl('val-bin-w').textContent = `${p.w} mm`;
      cutEl('val-bin-d').textContent = `${p.d} mm`;
      cutEl('val-bin-h').textContent = `${p.hMax ?? p.h} mm`;
      const heavy = p.divMode!=='none' || p.pattern !== 'solid' || p.dividerPattern !== 'solid' || (p.hasLid && p.lidPattern !== 'solid') || p.boxStepRows > 1 || p.scoop > 0;
      if ((!heavy || p.planter) && !binRafId) binRafId = requestAnimationFrame(() => { binRafId = null; updateBinUI(true); });
      clearTimeout(binFinalTimer);
      if (activeBinRangePointer === null) {
        binFinalTimer = setTimeout(() => updateBinUI(false), heavy ? 260 : 140);
      }
    }

    cutEl('bin-settings').addEventListener('pointerdown', event => {
      if (event.isPrimary && event.button === 0 && event.target.matches('input[type="range"]')) {
        activeBinRangePointer = event.pointerId;
      }
    });

    function finishBinRangeInteraction(event) {
      if (activeBinRangePointer === null) return;
      if (event.type !== 'blur' && activeBinRangePointer !== event.pointerId) return;
      activeBinRangePointer = null;
      if (binUpdatePending) {
        clearTimeout(binFinalTimer);
        binFinalTimer = setTimeout(() => updateBinUI(false), 0);
      }
    }

    window.addEventListener('pointerup', finishBinRangeInteraction, true);
    window.addEventListener('pointercancel', finishBinRangeInteraction, true);
    window.addEventListener('blur', finishBinRangeInteraction);

    function initBin3D() {
      const bStage = document.getElementById('bin-stage'), bCanvas = document.getElementById('bin-canvas');
      binScene = new THREE.Scene();
      binCamera = new THREE.PerspectiveCamera(45, (bStage.clientWidth || 600) / (bStage.clientHeight || 500), 0.1, 6000);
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
      let lastWidth = bStage.clientWidth;
      new ResizeObserver(() => {
        if (!bStage.clientWidth || bStage.clientWidth === lastWidth) return;
        lastWidth = bStage.clientWidth;
        if (matchMedia('(max-width: 640px)').matches) frameBinCamera(getBinParams());
      }).observe(bStage);

      bindWalls(bCanvas); bindProfileHandles(bCanvas);
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      // A second finger or a drag cancels the tap even if it ends at its origin.
      let colorTap = null;
      const moved = e => Math.hypot(e.clientX - colorTap.x, e.clientY - colorTap.y) > 6;
      bCanvas.addEventListener('pointerdown', e => {
        colorTap = e.isPrimary && e.button === 0 && !editingWalls
          ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
      });
      bCanvas.addEventListener('pointermove', e => {
        if (colorTap && e.pointerId === colorTap.id && moved(e)) colorTap = null;
      });
      for (const event of ['pointercancel', 'lostpointercapture']) {
        bCanvas.addEventListener(event, () => { colorTap = null; });
      }
      bCanvas.addEventListener('pointerup', (e) => {
        const isTap = colorTap && e.pointerId === colorTap.id && !moved(e);
        colorTap = null;
        if (!isTap || editingWalls || dragWall) return;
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
          presetsWrap.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('active'));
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
        if (id === 'bin-h' || ((id === 'bin-w' || id === 'bin-d') && (binGridExtent !== prevExtent || matchMedia('(max-width: 640px)').matches))) {
          frameBinCamera(getBinParams());
        }
      });
    });

    presetsWrap.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pr = BIN_PRESETS[btn.dataset.preset];
        if (!pr) return;
        presetsWrap.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('active', b === btn));
        applyBinParamsToUI(pr);
      });
    });

    const collectionPresets = {
      pencils: { w: 210, d: 90, h: 75, rows: 1, color: 'white' },
      desk:   { w: 210, d: 110, h: 55, rows: 1, color: 'black' },
      beauty: { w: 180, d: 100, h: 75, rows: 1, color: 'white' },
      jewels: { w: 150, d: 90,  h: 30, rows: 2, color: 'white' }
    };
    // Fixed PLA designs use the audited mesh measurements from the generator.
    // tests/storefront.cjs checks the portable specification and volume for each one.
    const readyVolumes = { pencils: 137.3715912696558, desk: 124.99403948426183, beauty: 133.01450499130956, jewels: 65.7452948448709 };
    function readyParams(key, color) {
      const {w,d,h,rows} = collectionPresets[key];
      return {
        shape:'box', planter:false, w,d,h, wall:1.6, floor:1.6, rad:5,
        tierStep:10, tierRaised:true, boxStepRows:1, doubleCut:false, cutDrop:0,
        profileAngle:0, profileX:[100,100,100,100], boxStepH:35, boxStepMode:'auto', boxStepRowH:[],
        divMode:'grid', cols:3, rows, radialCount:5, centerPocket:false,
        divPatternSize:36, customX:[33,67], customY:[50], divt:1.6, divh:100, effDivH:h,
        scoop:0, pattern:'solid', dividerPattern:'solid', patSize:5, patGap:3.2,
        lidPattern:'solid', lidPatternSize:6, lidPatternGap:3.2, lidType:'none',
        knobShape:'sphere', lidSize:20, lidThick:1.6, lidLip:6, bladeDepth:0, bladeLength:0,
        bladeCurve:100, materialId:'pla', colors:{boxId:color, lidId:color, knobId:color,
          boxName:color === 'black' ? 'Czarny' : 'Biały'}
      };
    }
    document.querySelectorAll('[data-tab="generator"][data-preset]').forEach(link => {
      link.addEventListener('click', () => {
        const key = link.dataset.preset;
        if (!Object.hasOwn(collectionPresets,key)) return;
        const selected = link.closest('[data-color]')?.dataset.color;
        const color = ['white','black'].includes(selected) ? selected : collectionPresets[key].color;
        resetBinSettings('box', false, readyParams(key,color));
        document.getElementById('acc-dims').open = true;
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
      if (!addConfiguredBin(p,quoteVolume,price)) return;
      document.getElementById('order-status').classList.add('hidden');cartModal.classList.add('open');
    });


    function addConfiguredBin(p,quoteVolume,price) {
      const productCode=projectEncode(p);
      return addToCart({id:'bin-live-'+productCode,productCode,generatorVersion:'V6.72',name:`Generator 3D: ${SHAPE_LABELS[p.shape]} (${p.w}×${p.d}×${p.h} mm${p.hasLid?' + przykrywka':''})`,details:materialDescription(p.materialId),materialId:p.materialId,quoteVolume,binSpec:formatBinSpecLine(p),isExternalStl:false,unitPriceGross:price,qty:1});
    }
