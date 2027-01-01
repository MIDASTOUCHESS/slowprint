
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
        spans(depth, layout[i].slice(1)).map(([z, d], j) => ({ x, z, width: w, depth: d, column: i, row: j })));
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

    function drawerDividers(design, cell) {
      const wall = DRAWER_WALL / 2;
      const { x, z, width, depth, column, row } = cell;
      const dividers = [];
      if (column > 0) dividers.push({ axis: 'x', index: column - 1, x: x - wall, z: z + depth / 2 });
      if (column < design.layout.length - 1) dividers.push({ axis: 'x', index: column, x: x + width + wall, z: z + depth / 2 });
      if (row > 0) dividers.push({ axis: 'z', index: row - 1, column, x: x + width / 2, z: z - wall });
      if (row < design.layout[column].length - 2) {
        dividers.push({ axis: 'z', index: row, column, x: x + width / 2, z: z + depth + wall });
      }
      return dividers;
    }

    function drawerScene(model, pickCell, startDrag) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.domElement.setAttribute('aria-label', 'Obracany model organizera w szufladzie');
      renderer.domElement.setAttribute('role', 'img');
      model.replaceChildren(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 5000);
      const orbit = new OrbitControls(camera, renderer.domElement);
      const world = new THREE.Group();
      const markers = new THREE.Group();
      scene.add(world, markers, new THREE.HemisphereLight(0xfffaf0, 0x6a4940, 2.3));
      const light = new THREE.DirectionalLight(0xffefd7, 2.4);
      light.position.set(-1, 2, 1);
      const fill = new THREE.DirectionalLight(0xdee8ff, 1.45);
      fill.position.set(1, 1, -2);
      scene.add(light, fill);
      const organizer = new THREE.MeshStandardMaterial({ color: 0xf06932, roughness: 0.65 });
      const cabinet = new THREE.MeshStandardMaterial({ color: 0xada6a0, roughness: 0.74 });
      const handle = new THREE.MeshStandardMaterial({ color: 0x44464b, metalness: 0.35, roughness: 0.38 });
      const markerMaterial = new THREE.MeshBasicMaterial({ color: 0x7de3ff, depthTest: false });
      const outlineMaterial = new THREE.LineBasicMaterial({ color: 0xfff1bd, depthTest: false });
      const ray = new THREE.Raycaster();
      const canvas = renderer.domElement;
      let previousSpan = 0;
      let previousDesign;
      let print;
      let drag;
      let editing = false;
      let viewportWidth = 0;
      let viewportHeight = 0;

      function aim(event) {
        const bounds = canvas.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(
          2 * (event.clientX - bounds.left) / bounds.width - 1,
          1 - 2 * (event.clientY - bounds.top) / bounds.height
        ), camera);
      }

      function onDividerPlane(height) {
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
        return ray.ray.intersectPlane(plane, new THREE.Vector3());
      }

      canvas.addEventListener('pointerdown', event => {
        if (!editing || !previousDesign || drag || event.button !== 0) return;
        aim(event);
        const marker = ray.intersectObjects(markers.children.filter(child => child.isMesh))[0];
        if (marker) {
          const { divider } = marker.object.userData;
          const level = marker.object.position.y;
          const point = onDividerPlane(level);
          if (!point) return;
          const update = startDrag(divider);
          if (update) {
            drag = { id: event.pointerId, level, axis: divider.axis, origin: point[divider.axis], update };
            canvas.setPointerCapture(event.pointerId);
          }
          return;
        }
        const hit = ray.intersectObjects(world.children)[0];
        if (hit?.object !== print) return;
        const { width, depth, cells } = previousDesign;
        const x = hit.point.x + width / 2;
        const z = hit.point.z + depth / 2;
        const cell = cells.find(c => x >= c.x && x <= c.x + c.width && z >= c.z && z <= c.z + c.depth);
        if (cell) pickCell(cell, true);
      });
      canvas.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        aim(event);
        const point = onDividerPlane(drag.level);
        if (point) drag.update(point[drag.axis] - drag.origin);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        canvas.addEventListener(type, event => {
          if (drag?.id === event.pointerId) drag = undefined;
        });
      }

      function draw() {
        const w = model.clientWidth;
        const h = model.clientHeight;
        if (model.hidden || !w || !h) return;
        if (w !== viewportWidth || h !== viewportHeight) {
          viewportWidth = w;
          viewportHeight = h;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          const halfFov = Math.atan(Math.tan(Math.PI / 10) / Math.min(1, camera.aspect));
          camera.fov = THREE.MathUtils.radToDeg(2 * halfFov);
          camera.updateProjectionMatrix();
        }
        renderer.render(scene, camera);
      }
      orbit.addEventListener('change', draw);
      new ResizeObserver(draw).observe(model);

      function resetCamera() {
        if (!previousDesign) return;
        const target = new THREE.Vector3(0, previousDesign.height / 3, 0);
        camera.position.set(previousSpan * 0.52, previousSpan * 0.94, previousSpan * 1.09).add(target);
        orbit.target.copy(target);
        orbit.update();
        draw();
      }

      function updateMarkers(design, cell, editMode) {
        editing = editMode;
        orbit.enabled = !editing;
        model.toggleAttribute('data-edit', editing);
        for (const marker of markers.children) marker.geometry.dispose();
        markers.clear();
        if (!editing || !cell) return;
        const { width, depth, height } = design;
        const outline = design.holes[design.cells.indexOf(cell)].map(([x, y]) =>
          new THREE.Vector3(x - width / 2, height + 0.25, -y - depth / 2));
        const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outline), outlineMaterial);
        line.renderOrder = 2;
        markers.add(line);
        const markerSize = Math.max(2.4, Math.min(7, previousSpan * 0.02));
        for (const divider of drawerDividers(design, cell)) {
          const dot = new THREE.Mesh(new THREE.SphereGeometry(markerSize, 12, 8), markerMaterial);
          dot.position.set(divider.x - width / 2, height + markerSize, divider.z - depth / 2);
          dot.userData.divider = divider;
          dot.renderOrder = 3;
          markers.add(dot);
        }
      }

      function update(design, cell, editMode) {
        if (previousDesign === design) {
          updateMarkers(design, cell, editMode);
          draw();
          return;
        }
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

        print = new THREE.Mesh(drawerPrintGeometry(design), organizer);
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
        updateMarkers(design, cell, editMode);
        draw();
      }
      return { update, resetCamera };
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
      let preset = field('layout').value;
      let layout = copyPreset(Number(preset));
      let column = 0;
      let row = 0;
      let design;
      let quote;
      let drawing;
      let webglUnavailable = false;
      let exporting = false;
      let frame;
      let editing = false;
      const history = [];
      const selectedCell = () => design?.cells.find(cell => cell.column === column && cell.row === row);
      const copyLayout = () => layout.map(col => [...col]);
      const snapshot = () => ({
        layout: copyLayout(), column, row, preset, label: field('variant').textContent
      });

      function remember(state = snapshot()) {
        history.push(state);
        if (history.length > 30) history.shift();
        field('undo').disabled = false;
      }

      function renderSelection() {
        const cell = selectedCell();
        const top = field('view').value === 'top';
        const showSelection = !!cell && (editing || top);
        field('selection').hidden = !showSelection;
        field('orbit').setAttribute('aria-pressed', String(!editing));
        field('edit').setAttribute('aria-pressed', String(editing));
        field('view-tools').hidden = top;
        field('view-help').textContent = top
          ? 'Wybierz komorę na rzucie, aby ją podzielić lub połączyć.'
          : editing
            ? 'Wybierz komorę. Przeciągnij niebieski uchwyt, aby przesunąć przegrodę.'
            : 'Przeciągnij, aby obrócić. Przewiń lub użyj dwóch palców, aby przybliżyć.';
        for (const button of plan.children) {
          button.setAttribute('aria-pressed', String(button.dataset.cell === `${column}:${row}`));
        }
        if (!showSelection) return;
        field('selected').textContent = `Kolumna ${column + 1}, komora ${row + 1} · ${format(cell.width, cell.depth)}`;
        field('split-cell').disabled = !splitLayout('z');
        field('split-column').disabled = !splitLayout('x');
        field('merge-cell').disabled = layout[column].length < 3;
        field('merge-column').disabled = layout.length < 2;
        field('undo').disabled = !history.length;
      }

      function selectCell(cell, pointer) {
        column = cell.column;
        row = cell.row;
        updateEditor();
        renderSelection();
        if (pointer) renderView();
      }

      function renderView() {
        const is3D = field('view').value === '3d' && !webglUnavailable;
        model.hidden = !design || !is3D;
        plan.hidden = !design || is3D;
        renderSelection();
        if (model.hidden) return;
        try {
          drawing ??= drawerScene(model, selectCell, startDividerDrag);
          drawing.update(design, selectedCell(), editing);
        } catch {
          webglUnavailable = true;
          field('view').value = 'top';
          field('view').querySelector('[value="3d"]').disabled = true;
          field('status').textContent = 'Widok 3D wymaga WebGL. Dostępny jest rzut z góry.';
          renderView();
        }
      }

      function axisLengths(axis, col) {
        return axis === 'x'
          ? design.cells.filter(cell => cell.row === 0).map(cell => cell.width)
          : design.cells.filter(cell => cell.column === col).map(cell => cell.depth);
      }

      function weights(lengths) {
        const largest = Math.max(...lengths);
        return lengths.map(length => Math.round(1200 * length / largest) / 100);
      }

      function validateLayout(next) {
        if (!design) return false;
        const { width, depth, height, radius } = design;
        return !!drawerDesign(width, depth, height, radius, next);
      }

      function splitLayout(axis) {
        const lengths = axisLengths(axis, column);
        const index = axis === 'x' ? column : row;
        const half = (lengths[index] - DRAWER_WALL) / 2;
        if (lengths.length >= 6 || half < 5) return null;
        lengths.splice(index, 1, half, half);
        const next = copyLayout();
        const nextWeights = weights(lengths);
        if (axis === 'x') {
          next.splice(column + 1, 0, [...next[column]]);
          next.forEach((col, i) => { col[0] = nextWeights[i]; });
        } else {
          next[column] = [layout[column][0], ...nextWeights];
        }
        return validateLayout(next) ? next : null;
      }

      function mergeCells() {
        const lengths = axisLengths('z', column);
        if (lengths.length < 2) return;
        const index = Math.min(row, lengths.length - 2);
        lengths.splice(index, 2, lengths[index] + lengths[index + 1] + DRAWER_WALL);
        const next = copyLayout();
        next[column] = [layout[column][0], ...weights(lengths)];
        if (!validateLayout(next)) return;
        remember();
        row = index;
        setLayout(next, 'Własny układ');
      }

      function mergeColumns() {
        const lengths = axisLengths('x', column);
        if (lengths.length < 2) return;
        const index = Math.min(column, lengths.length - 2);
        lengths.splice(index, 2, lengths[index] + lengths[index + 1] + DRAWER_WALL);
        const next = copyLayout();
        next.splice(index, 2, [...layout[column]]);
        const updated = weights(lengths);
        next.forEach((col, i) => { col[0] = updated[i]; });
        if (!validateLayout(next)) return;
        remember();
        column = index;
        setLayout(next, 'Własny układ');
      }

      function startDividerDrag({ axis, index, column: dividerColumn }) {
        const lengths = axisLengths(axis, dividerColumn);
        const before = snapshot();
        const a = lengths[index];
        const b = lengths[index + 1];
        let saved = false;
        return shift => {
          if (!Number.isFinite(shift) || (!saved && Math.abs(shift) < 0.2)) return;
          const movement = Math.min(b - 5, Math.max(5 - a, shift));
          lengths[index] = a + movement;
          lengths[index + 1] = b - movement;
          const next = before.layout.map(col => [...col]);
          const nextWeights = weights(lengths);
          if (axis === 'x') next.forEach((col, i) => { col[0] = nextWeights[i]; });
          else next[dividerColumn] = [before.layout[dividerColumn][0], ...nextWeights];
          if (!validateLayout(next) || JSON.stringify(next) === JSON.stringify(layout)) return;
          if (!saved) { remember(before); saved = true; }
          setLayout(next, 'Własny układ');
        };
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
            const floor = document.createElement('button');
            floor.type = 'button';
            floor.className = 'drawer-cell';
            floor.dataset.cell = `${cell.column}:${cell.row}`;
            floor.setAttribute('aria-label', `Kolumna ${cell.column + 1}, komora ${cell.row + 1}: ${format(cell.width, cell.depth)}`);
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
        renderSelection();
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
      plan.addEventListener('click', event => {
        const button = event.target.closest('button[data-cell]');
        if (!button || !design) return;
        const [col, index] = button.dataset.cell.split(':').map(Number);
        selectCell({ column: col, row: index }, false);
      });
      field('orbit').addEventListener('click', () => { editing = false; renderView(); });
      field('edit').addEventListener('click', () => { editing = true; renderView(); });
      field('reset-view').addEventListener('click', () => drawing?.resetCamera());
      for (const [action, axis] of [['split-cell', 'z'], ['split-column', 'x']]) {
        field(action).addEventListener('click', () => {
          if (!design) return;
          const next = splitLayout(axis);
          if (!next) return;
          remember();
          setLayout(next, 'Własny układ');
        });
      }
      field('merge-cell').addEventListener('click', mergeCells);
      field('merge-column').addEventListener('click', mergeColumns);
      field('undo').addEventListener('click', () => {
        const previous = history.pop();
        if (!previous) return;
        column = previous.column;
        row = previous.row;
        preset = previous.preset;
        field('layout').value = preset;
        setLayout(previous.layout, previous.label);
      });
      field('view').addEventListener('change', renderView);
      window.addEventListener('slowprint:tab', ({ detail }) => { if (detail === 'szuflady') renderView(); });
      field('layout').addEventListener('input', () => {
        remember();
        const index = number('layout');
        preset = field('layout').value;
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
        if (next) {
          remember();
          setLayout(next, 'Wylosowany układ');
        }
        else field('status').textContent = 'Sprawdź wymiary organizera lub wybierz prostszy wariant.';
      });
      for (const name of ['column', 'row']) {
        field(name).addEventListener('change', () => {
          if (name === 'column') { column = Number(field(name).value); row = 0; }
          else row = Number(field(name).value);
          updateEditor();
          renderView();
        });
      }
      for (const name of ['columns', 'rows']) {
        field(name).addEventListener('change', () => {
          if (!Number.isInteger(number(name)) || !field(name).validity.valid || number(name) < 1) {
            updateEditor();
            return;
          }
          remember();
          const target = name === 'columns' ? layout : layout[column];
          const length = number(name) + (name === 'rows' ? 1 : 0);
          target.splice(length);
          while (target.length < length) target.push(name === 'columns' ? [6, 6] : 6);
          updateEditor();
          manualChange();
        });
      }
      field('column-size').addEventListener('input', () => {
        remember();
        layout[column][0] = number('column-size');
        manualChange();
      });
      field('row-size').addEventListener('input', () => {
        remember();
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
                col.every(weight => Number.isFinite(weight) && weight >= 0.01 && weight <= 12 &&
                  Math.abs(weight * 100 - Math.round(weight * 100)) < 1e-8)) ||
              !drawerDesign(width, depth, height, radius, next)) throw Error('Nieprawidłowy układ.');
          for (const [name, value] of Object.entries(values)) field(name).value = value;
          history.length = 0;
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
