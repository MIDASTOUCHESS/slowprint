
    const DRAWER_WALL = 1.6;
    const DRAWER_PRESETS = [
      ['Jedna duża komora', [[6, 6]]],
      ['Dwie długie komory', [[6, 6], [6, 6]]],
      ['Cztery równe komory', [[6, 6, 6], [6, 6, 6]]],
      ['Przybory i drobiazgi', [[3, 5, 3, 3], [8, 3, 9], [5, 8, 4]]],
      ['Długie i krótkie', [[4, 6], [8, 4, 7, 3], [5, 3, 8], [3, 5]]],
      ['Sortownik drobiazgów', [[5, 4, 4, 4], [5, 4, 4, 4], [5, 4, 4, 4], [5, 4, 4, 4]]]
    ];

    function drawerContour(x, z, width, depth, radius) {
      if (!radius) {
        return [[x, -z], [x, -z - depth], [x + width, -z - depth], [x + width, -z]];
      }
      const r = Math.min(radius, width * 0.45, depth * 0.45);
      const corners = [
        [x + width - r, -z - r],
        [x + r, -z - r],
        [x + r, -z - depth + r],
        [x + width - r, -z - depth + r]
      ];
      return corners.flatMap(([cx, cy], corner) => Array.from({ length: 9 }, (_, step) => {
        const angle = (corner + step / 8) * Math.PI / 2;
        return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
      }));
    }

    function drawerDesign(width, depth, height, radius, layout) {
      const wall = DRAWER_WALL;
      const spans = (size, weights) => {
        const free = size - wall * (weights.length + 1);
        const sum = weights.reduce((total, weight) => total + weight, 0);
        let offset = wall;
        return weights.map(weight => {
          const length = free * weight / sum;
          const start = offset;
          offset += length + wall;
          return [start, length];
        });
      };
      const cells = spans(width, layout.map(col => col[0])).flatMap(([x, w], i) =>
        spans(depth, layout[i].slice(1)).map(([z, d]) => ({ x, z, width: w, depth: d })));
      if (cells.some(cell => cell.width < 5 || cell.depth < 5)) return null;

      const effectiveRadius = Math.min(radius, ...cells.map(cell => Math.min(cell.width, cell.depth) / 2 - wall));
      const outerRadius = effectiveRadius;
      const outer = drawerContour(0, 0, width, depth, outerRadius);
      const holes = cells.map(cell => drawerContour(cell.x, cell.z, cell.width, cell.depth,
        Math.max(0, effectiveRadius - wall)));
      const area = loop => loop.reduce((sum, [x, y], i) => {
        const [nx, ny] = loop[(i + 1) % loop.length];
        return sum + x * ny - nx * y;
      }, 0) / 2;
      const volume = area(outer) * height - holes.reduce((sum, hole) => sum + area(hole), 0) * (height - wall);
      return { width, depth, height, radius, innerRadius: Math.max(0, effectiveRadius - wall),
        outerRadius, layout, outer, holes, cells, volume };
    }

    function drawerPrintGeometry({ outer, holes, height }) {
      const positions = [];
      const point = ([x, y], level) => positions.push(x, level, -y);
      function cap(loop, cutouts, level, up) {
        const vectors = polygon => polygon.map(([x, y]) => new THREE.Vector2(x, y));
        const triangles = THREE.ShapeUtils.triangulateShape(vectors(loop), cutouts.map(vectors));
        const points = [loop, ...cutouts].flat();
        for (const [ia, ib, ic] of triangles) {
          const [a, b, c] = [points[ia], points[ib], points[ic]];
          const ccw = (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]);
          point(a, level);
          point(ccw === up ? b : c, level);
          point(ccw === up ? c : b, level);
        }
      }
      function sides(loop, low) {
        loop.forEach((a, i) => {
          const b = loop[(i + 1) % loop.length];
          point(a, low); point(b, low); point(b, height);
          point(a, low); point(b, height); point(a, height);
        });
      }
      cap(outer, [], 0, false);
      cap(outer, holes, height, true);
      sides(outer, 0);
      for (const hole of holes) {
        cap(hole, [], DRAWER_WALL, true);
        sides([...hole].reverse(), DRAWER_WALL);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      return geometry;
    }

    async function drawerExportGeometry({ outer, holes, height }) {
      const engine = await loadManifold();
      const allocated = [];
      const keep = solid => { allocated.push(solid); return solid; };
      try {
        const shell = keep(keep(new engine.CrossSection([outer])).extrude(height));
        const cutouts = keep(new engine.CrossSection(holes));
        const cavities = keep(keep(cutouts.extrude(height)).translate([0, 0, DRAWER_WALL]));
        const model = keep(keep(shell.subtract(cavities)).rotate([-90, 0, 0]));
        const mesh = model.getMesh();
        const positions = new Float32Array(mesh.triVerts.length * 3);
        mesh.triVerts.forEach((index, i) => {
          const start = index * mesh.numProp;
          positions.set(mesh.vertProperties.subarray(start, start + 3), i * 3);
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        return geometry;
      } finally {
        allocated.reverse().forEach(solid => solid.delete());
      }
    }

    function drawerScene(model) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.domElement.setAttribute('aria-label', 'Obracany model organizera w szufladzie');
      renderer.domElement.setAttribute('role', 'img');
      model.replaceChildren(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 5000);
      const orbit = new OrbitControls(camera, renderer.domElement);
      const world = new THREE.Group();
      scene.add(world, new THREE.HemisphereLight(0xfffaf0, 0x6a4940, 2.3));
      const light = new THREE.DirectionalLight(0xffefd7, 2.4);
      light.position.set(-1, 2, 1);
      const fill = new THREE.DirectionalLight(0xdee8ff, 1.45);
      fill.position.set(1, 1, -2);
      scene.add(light, fill);
      const organizer = new THREE.MeshStandardMaterial({ color: 0xf06932, roughness: 0.65 });
      const cabinet = new THREE.MeshStandardMaterial({ color: 0xada6a0, roughness: 0.74 });
      const handle = new THREE.MeshStandardMaterial({ color: 0x44464b, metalness: 0.35, roughness: 0.38 });
      let previousSpan = 0;
      let previousDesign;
      function draw() {
        if (model.hidden || !model.clientWidth) return;
        renderer.setSize(model.clientWidth, model.clientHeight, false);
        camera.aspect = model.clientWidth / model.clientHeight;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      }
      orbit.addEventListener('change', draw);
      new ResizeObserver(draw).observe(model);

      return design => {
        if (previousDesign === design) { draw(); return; }
        previousDesign = design;
        for (const mesh of world.children) mesh.geometry.dispose();
        world.clear();
        const { width, depth, height } = design;
        const box = (w, h, d, x, y, z, material) => {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
          mesh.position.set(x, y, z);
          world.add(mesh);
        };
        const rim = 6;
        const sideHeight = Math.min(height + 3, 65);
        const frontHeight = Math.min(sideHeight + 9, 70);
        const midZ = depth / 2;
        box(width + 2 * rim + 2, rim, depth + 2 * rim + 2, 0, -rim / 2, 0, cabinet);
        for (const sign of [-1, 1]) {
          box(rim, sideHeight, depth + 2, sign * (width / 2 + 1 + rim / 2), sideHeight / 2, 0, cabinet);
        }
        box(width + 2 * rim + 2, sideHeight, rim, 0, sideHeight / 2, -midZ - 1 - rim / 2, cabinet);
        box(width + 2 * rim + 6, frontHeight, 9, 0, frontHeight / 2 - 2, midZ + 5.5, cabinet);
        const gripWidth = Math.min(width * 0.5, 84);
        const gripY = frontHeight / 2 - 2;
        const gripZ = midZ + 25;
        const grip = new THREE.CatmullRomCurve3([
          [-gripWidth / 2, midZ + 9], [-gripWidth / 2, gripZ - 5],
          [-gripWidth / 2 + 6, gripZ], [gripWidth / 2 - 6, gripZ],
          [gripWidth / 2, gripZ - 5], [gripWidth / 2, midZ + 9]
        ].map(([x, z]) => new THREE.Vector3(x, gripY, z)), false, 'catmullrom', 0.13);
        world.add(new THREE.Mesh(new THREE.TubeGeometry(grip, 36, 2.6, 12, false), handle));

        const print = new THREE.Mesh(drawerPrintGeometry(design), organizer);
        print.position.set(-width / 2, 0.05, -midZ);
        world.add(print);
        const span = Math.hypot(width + 20, depth + 32, Math.max(height, sideHeight));
        const target = new THREE.Vector3(0, height / 3, 0);
        if (!previousSpan) {
          camera.position.set(span * 0.52, span * 0.94, span * 1.09).add(target);
        } else {
          camera.position.sub(orbit.target).multiplyScalar(span / previousSpan).add(target);
        }
        previousSpan = span;
        orbit.target.copy(target);
        orbit.minDistance = span * 0.35;
        orbit.maxDistance = span * 5;
        orbit.update();
        draw();
      };
    }

    function initDrawerPlanner() {
      const field = name => document.getElementById(`drawer-${name}`);
      const number = name => field(name).valueAsNumber;
      const dimensions = field('dimensions');
      const plan = field('plan');
      const model = field('model');
      const material = field('material');
      const color = field('color');
      const price = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
      const numberFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
      const format = (...sizes) => sizes.map(size => numberFormat.format(size)).join(' × ') + ' mm';
      const copyPreset = index => DRAWER_PRESETS[index][1].map(column => [...column]);
      let layout = copyPreset(Number(field('layout').value));
      let column = 0;
      let row = 0;
      let design;
      let quote;
      let drawing;
      let webglUnavailable = false;
      let exporting = false;
      let frame;

      function renderView() {
        const is3D = field('view').value === '3d' && !webglUnavailable;
        model.hidden = !design || !is3D;
        plan.hidden = !design || is3D;
        if (model.hidden) return;
        try {
          drawing ??= drawerScene(model);
          drawing(design);
        } catch {
          webglUnavailable = true;
          field('view').value = 'top';
          field('view').querySelector('[value="3d"]').disabled = true;
          field('status').textContent = 'Widok 3D wymaga WebGL. Dostępny jest rzut z góry.';
          renderView();
        }
      }

      function renderQuote() {
        const stlBasis = design && { eff: design.volume / 1000, qty: 1, qKey: 'std', exp: false };
        const unitPriceGross = stlBasis && stlUnitPrice(stlBasis, material.value);
        quote = unitPriceGross ? { stlBasis, unitPriceGross } : null;
        field('price').textContent = quote ? price.format(unitPriceGross) : '—';
        field('download').disabled = exporting || !design;
        field('add').disabled = !quote;
      }

      function render() {
        const summary = field('summary');
        const status = field('status');
        if (!webglUnavailable) status.textContent = '';
        plan.replaceChildren();
        const width = number('width');
        const depth = number('depth');
        const height = number('height');
        const valid = [...dimensions.querySelectorAll('input')].every(input => input.validity.valid);
        design = valid ? drawerDesign(width, depth, height, number('radius'), layout) : null;
        if (design) {
          plan.style.aspectRatio = `${width} / ${depth}`;
          plan.style.width = `min(calc(100% - 44px), ${380 * width / depth}px)`;
          plan.style.borderRadius = `${100 * design.outerRadius / width}% / ${100 * design.outerRadius / depth}%`;
          for (const cell of design.cells) {
            const floor = document.createElement('div');
            floor.className = 'drawer-cell';
            Object.assign(floor.style, {
              left: `${100 * cell.x / width}%`, top: `${100 * cell.z / depth}%`,
              width: `${100 * cell.width / width}%`, height: `${100 * cell.depth / depth}%`,
              borderRadius: `${100 * design.innerRadius / cell.width}% / ${100 * design.innerRadius / cell.depth}%`
            });
            plan.append(floor);
          }
          summary.textContent = `${design.cells.length} komór · ${format(width, depth, height)} · mieści się na drukarce.`;
        } else {
          summary.textContent = valid
            ? 'Najmniejsza komora ma mniej niż 5 mm. Uprość układ lub zmień proporcje przegród.'
            : 'Sprawdź wymiary. Maksymalny rozmiar wydruku to 240 × 240 × 260 mm.';
        }
        renderQuote();
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => { if (tab.classList.contains('active')) renderView(); });
      }

      function updateEditor() {
        column = Math.min(column, layout.length - 1);
        row = Math.min(row, layout[column].length - 2);
        for (const [name, count, selected] of [
          ['column', layout.length, column], ['row', layout[column].length - 1, row]
        ]) {
          const select = field(name);
          select.replaceChildren(...Array.from({ length: count }, (_, i) => new Option(String(i + 1), i)));
          select.selectedIndex = selected;
        }
        field('columns').value = layout.length;
        field('rows').value = layout[column].length - 1;
        field('column-size').value = layout[column][0];
        field('row-size').value = layout[column][row + 1];
      }

      function setLayout(next, label) {
        layout = next;
        const variant = field('variant');
        variant.textContent = label;
        field('layout').setAttribute('aria-valuetext', label);
        updateEditor();
        render();
      }

      function manualChange() {
        field('variant').textContent = 'Własny układ';
        field('layout').setAttribute('aria-valuetext', 'Własny układ');
        render();
      }

      const tab = document.getElementById('tab-szuflady');
      material.innerHTML = materialOptions('pla');
      function updateColors() {
        const selected = availableColors(material.value).includes(color.value) ? color.value : 'black';
        color.innerHTML = printColorOptions(selected, material.value);
      }
      updateColors();
      dimensions.addEventListener('input', render);
      material.addEventListener('change', () => {
        updateColors();
        renderQuote();
      });
      field('view').addEventListener('change', renderView);
      window.addEventListener('slowprint:tab', ({ detail }) => { if (detail === 'szuflady') renderView(); });
      field('layout').addEventListener('input', () => {
        const index = number('layout');
        setLayout(copyPreset(index), DRAWER_PRESETS[index][0]);
      });
      field('random').addEventListener('click', () => {
        const width = number('width');
        const depth = number('depth');
        const random = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
        const count = random(2, width >= 100 ? 5 : 3);
        const rows = depth >= 100 ? 5 : 3;
        let next;
        for (let attempt = 0; attempt < 30; attempt++) {
          const candidate = Array.from({ length: count }, () =>
            Array.from({ length: random(2, rows + 1) }, () => random(3, 9)));
          if (JSON.stringify(candidate) !== JSON.stringify(layout) && drawerDesign(width, depth, 35, 0, candidate)) {
            next = candidate;
            break;
          }
        }
        if (next) setLayout(next, 'Wylosowany układ');
        else field('status').textContent = 'Sprawdź wymiary organizera lub wybierz prostszy wariant.';
      });
      for (const name of ['column', 'row']) {
        field(name).addEventListener('change', () => {
          if (name === 'column') { column = Number(field(name).value); row = 0; }
          else row = Number(field(name).value);
          updateEditor();
        });
      }
      for (const name of ['columns', 'rows']) {
        field(name).addEventListener('change', () => {
          if (!Number.isInteger(number(name)) || !field(name).validity.valid || number(name) < 1) {
            updateEditor();
            return;
          }
          const target = name === 'columns' ? layout : layout[column];
          const length = number(name) + (name === 'rows' ? 1 : 0);
          target.splice(length);
          while (target.length < length) target.push(name === 'columns' ? [6, 6] : 6);
          updateEditor();
          manualChange();
        });
      }
      field('column-size').addEventListener('input', () => {
        layout[column][0] = number('column-size');
        manualChange();
      });
      field('row-size').addEventListener('input', () => {
        layout[column][row + 1] = number('row-size');
        manualChange();
      });
      field('download').addEventListener('click', async () => {
        if (!design || exporting) return;
        const requested = design;
        exporting = true;
        renderQuote();
        field('status').textContent = 'Generowanie pliku STL…';
        let geometry;
        try {
          geometry = await drawerExportGeometry(requested);
          if (requested !== design) return;
          const audit = auditProductionMesh(geometry);
          if (audit.triangles === 0 || ['boundary', 'nonManifold', 'winding', 'degenerate',
            'duplicate', 'nonFinite', 'malformed'].some(key => audit[key])) throw Error('Nieprawidłowa siatka STL.');
          const url = URL.createObjectURL(new Blob([geometryToBinarySTL(geometry)], { type: 'model/stl' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = `SlowPrint-organizer-${requested.width}x${requested.depth}x${requested.height}.stl`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          field('status').textContent = 'Gotowe. Plik STL zawiera organizer do druku.';
        } catch {
          if (requested === design) field('status').textContent = 'Nie udało się wygenerować STL dla tego układu.';
        } finally {
          geometry?.dispose();
          exporting = false;
          renderQuote();
        }
      });
      field('load').addEventListener('click', () => {
        try {
          const code = field('code').value.trim();
          if (!/^SPD1\.[A-Za-z0-9_-]{1,512}$/.test(code)) throw Error('Nieprawidłowy kod.');
          const [width, depth, height, radius, next] = JSON.parse(atob(code.slice(5).replace(/-/g, '+').replace(/_/g, '/')));
          const values = { width, depth, height, radius };
          for (const [name, value] of Object.entries(values)) {
            const input = field(name);
            if (!Number.isFinite(value) || value < Number(input.min) || value > Number(input.max) ||
                Math.abs(value * 10 - Math.round(value * 10)) > 1e-8) throw Error('Nieprawidłowe wymiary.');
          }
          if (!Array.isArray(next) || next.length < 1 || next.length > 6 ||
              !next.every(col => Array.isArray(col) && col.length >= 2 && col.length <= 7 &&
                col.every(weight => Number.isInteger(weight) && weight >= 1 && weight <= 12)) ||
              !drawerDesign(width, depth, height, radius, next)) throw Error('Nieprawidłowy układ.');
          for (const [name, value] of Object.entries(values)) field(name).value = value;
          setLayout(next, 'Wczytany układ');
          field('status').textContent = 'Wczytano projekt.';
        } catch {
          field('status').textContent = 'Nie można wczytać tego kodu projektu.';
        }
      });
      field('add').addEventListener('click', () => {
        if (!design || !quote) return;
        const { width, depth, height, radius, cells } = design;
        const productCode = 'SPD1.' + btoa(JSON.stringify([width, depth, height, radius, layout])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const stlBaseId = `stl-drawer-${productCode}`;
        const materialName = CONFIG.materials.find(entry => entry.id === material.value).name;
        const colorName = BIN_COLORS.find(entry => entry.id === color.value).name;
        if (addToCart({
          ...quote, id: `${stlBaseId}-${material.value}`, stlBaseId, productCode, generatorVersion: 'SPD1',
          name: 'Organizer do szuflady', details: `${materialName}, ${cells.length} komór`, material: materialName,
          materialId: material.value, colorId: color.value, colorName, dimensions: [width, depth, height], qty: 1
        })) field('status').textContent = 'Organizer dodany do koszyka.';
      });
      const initial = Number(field('layout').value);
      setLayout(layout, DRAWER_PRESETS[initial][0]);
    }

    initDrawerPlanner();
