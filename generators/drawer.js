
    function initDrawerPlanner() {
      const tab = document.getElementById('tab-szuflady');
      const field = name => document.getElementById(`drawer-${name}`);
      const number = name => field(name).valueAsNumber;
      const plan = field('plan');
      const model = field('model');
      const part = field('part');
      const dimensions = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
      const format = (...sizes) => sizes.map(size => dimensions.format(size)).join(' × ') + ' mm';
      const [defaultWidth, defaultDepth, maxHeight] = CONFIG.bed;
      field('bed-width').value = defaultWidth;
      field('bed-depth').value = defaultDepth;
      let design;
      let drawing;

      function fitGrid(width, depth, bedWidth, bedDepth) {
        const configurations = [[bedWidth, bedDepth], [bedDepth, bedWidth]];
        return configurations.map(([limitX, limitY], rotation) => {
          const columns = Math.ceil(width / limitX);
          const rows = Math.ceil(depth / limitY);
          return { columns, rows, rotated: rotation === 1 };
        }).sort((a, b) => a.columns * a.rows - b.columns * b.rows)[0];
      }

      function makeModule(width, depth, wall, layout, index) {
        const walls = [
          { x: 0, z: 0, width, depth: wall },
          { x: 0, z: depth - wall, width, depth: wall },
          { x: 0, z: wall, width: wall, depth: depth - 2 * wall },
          { x: width - wall, z: wall, width: wall, depth: depth - 2 * wall }
        ];
        const cells = [{ x: wall, z: wall, width: width - 2 * wall, depth: depth - 2 * wall }];
        function split(cellIndex, alongWidth, ratio) {
          const cell = cells[cellIndex];
          const axis = alongWidth ? 'x' : 'z';
          const size = alongWidth ? 'width' : 'depth';
          if (cell[size] <= 3 * wall) return false;
          const first = (cell[size] - wall) * ratio;
          walls.push({ ...cell, [axis]: cell[axis] + first, [size]: wall });
          cells.splice(cellIndex, 1, { ...cell, [size]: first }, {
            ...cell, [axis]: cell[axis] + first + wall, [size]: cell[size] - first - wall
          });
          return true;
        }

        if (layout === 'equal') split(0, width >= depth, 0.5);
        if (layout === 'mixed' && index % 4 !== 0) {
          if (split(0, index % 2 === 0, 0.38) && index % 4 === 3) split(0, true, 0.5);
        }
        return { walls, cells };
      }

      function frame(element, width, depth, maxHeightPx) {
        element.style.aspectRatio = `${width} / ${depth}`;
        element.style.width = `min(100%, ${maxHeightPx * width / depth}px)`;
      }

      function place(element, rect, width, depth) {
        Object.assign(element.style, {
          left: `${100 * rect.x / width}%`,
          top: `${100 * rect.z / depth}%`,
          width: `${100 * rect.width / width}%`,
          height: `${100 * rect.depth / depth}%`
        });
      }

      function renderSelection() {
        if (!design) return;
        const { moduleWidth, moduleDepth, bedWidth, bedDepth, height, rotated } = design;
        const selected = Number(part.value);
        [...plan.children].forEach((module, index) => {
          module.toggleAttribute('data-selected', index === selected);
        });
        frame(field('bed'), bedWidth, bedDepth, 180);
        const footprint = field('footprint');
        const printWidth = rotated ? moduleDepth : moduleWidth;
        const printDepth = rotated ? moduleWidth : moduleDepth;
        footprint.style.width = `${100 * printWidth / bedWidth}%`;
        footprint.style.height = `${100 * printDepth / bedDepth}%`;
        footprint.replaceChildren();
        for (const cell of design.modules[selected].cells) {
          const floor = document.createElement('div');
          floor.className = 'drawer-cell';
          const rect = rotated ? {
            x: moduleDepth - cell.z - cell.depth, z: cell.x, width: cell.depth, depth: cell.width
          } : cell;
          place(floor, rect, printWidth, printDepth);
          footprint.append(floor);
        }
        field('fit').textContent = `Wkład ${selected + 1} · ${format(moduleWidth, moduleDepth, height)} · mieści się${rotated ? ' po obrocie o 90°' : ''}.`;
      }

      function render() {
        const previous = part.selectedIndex;
        design = undefined;
        plan.replaceChildren();
        part.replaceChildren();
        field('print').hidden = true;
        const summary = field('summary');
        if ([...tab.querySelectorAll('input')].some(input => !input.validity.valid)) {
          summary.textContent = 'Uzupełnij wszystkie wymiary w dozwolonych zakresach.';
          renderView();
          return;
        }

        const width = number('width');
        const depth = number('depth');
        const height = number('height');
        const wall = number('thickness');
        const clearance = number('clearance');
        const bedWidth = number('bed-width');
        const bedDepth = number('bed-depth');
        const innerWidth = width - 2 * clearance;
        const innerDepth = depth - 2 * clearance;
        const { columns, rows, rotated } = fitGrid(innerWidth, innerDepth, bedWidth, bedDepth);
        const moduleWidth = innerWidth / columns;
        const moduleDepth = innerDepth / rows;
        const count = columns * rows;
        if (innerWidth <= 0 || innerDepth <= 0 || moduleWidth <= 2 * wall || moduleDepth <= 2 * wall || height <= wall) {
          summary.textContent = 'Za mało miejsca na ścianki i dno. Sprawdź wymiary, grubość ścianek i luz.';
        } else if (height > maxHeight) {
          summary.textContent = `Wysokość wkładu przekracza wysokość druku (${maxHeight} mm).`;
        } else if (count > 144) {
          summary.textContent = 'Ten podział wymaga ponad 144 wkładów. Zmniejsz obszar organizera lub sprawdź rozmiar stołu.';
        } else {
          const layout = field('layout').value;
          const modules = Array.from({ length: count }, (_, index) => ({
            x: clearance + (index % columns) * moduleWidth,
            z: clearance + Math.floor(index / columns) * moduleDepth,
            ...makeModule(moduleWidth, moduleDepth, wall, layout, index)
          }));
          design = { width, depth, height, wall, moduleWidth, moduleDepth, bedWidth, bedDepth, rotated, modules };

          frame(plan, width, depth, 400);
          modules.forEach((module, index) => {
            const tile = document.createElement('div');
            tile.className = 'drawer-module';
            place(tile, { ...module, width: moduleWidth, depth: moduleDepth }, width, depth);
            for (const cell of module.cells) {
              const floor = document.createElement('div');
              floor.className = 'drawer-cell';
              place(floor, cell, moduleWidth, moduleDepth);
              tile.append(floor);
            }
            if (count <= 24) {
              const label = document.createElement('span');
              label.className = 'drawer-module-number';
              label.textContent = index + 1;
              tile.append(label);
            }
            plan.append(tile);
            part.add(new Option(`Wkład ${index + 1} · ${module.cells.length} kom.`, index));
          });
          part.selectedIndex = Math.max(0, Math.min(previous, count - 1));
          const cellCount = modules.reduce((total, module) => total + module.cells.length, 0);
          summary.textContent = `Szuflada ${format(width, depth)} · wkłady: ${count} · komory: ${cellCount}.`;
          field('print').hidden = false;
          renderSelection();
        }
        renderView();
      }

      function createDrawing() {
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.domElement.setAttribute('aria-label', 'Model 3D organizera do szuflady');
        model.replaceChildren(renderer.domElement);
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 20000);
        const orbit = new OrbitControls(camera, renderer.domElement);
        const world = new THREE.Group();
        scene.add(world, new THREE.HemisphereLight(0xfffaf0, 0x826b69, 2));
        const light = new THREE.DirectionalLight(0xffffff, 2);
        light.position.set(-1, 2, 1);
        scene.add(light);
        const material = new THREE.MeshStandardMaterial({ color: 0xED7334, roughness: 0.8 });
        const drawerMaterial = new THREE.MeshStandardMaterial({ color: 0xafa6a0 });
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        let lastDesign;
        function draw() {
          if (model.hidden || !model.clientWidth) return;
          renderer.setSize(model.clientWidth, model.clientHeight, false);
          camera.aspect = model.clientWidth / model.clientHeight;
          camera.updateProjectionMatrix();
          renderer.render(scene, camera);
        }

        orbit.addEventListener('change', draw);
        new ResizeObserver(draw).observe(model);
        return current => {
          if (lastDesign === current) {
            draw();
            return;
          }
          lastDesign = current;
          world.clear();
          const { width, depth, height, wall, modules, moduleWidth, moduleDepth } = current;
          function box(rect, bottom, boxHeight, surface) {
            const mesh = new THREE.Mesh(geometry, surface);
            mesh.scale.set(rect.width, boxHeight, rect.depth);
            mesh.position.set(rect.x + rect.width / 2 - width / 2, bottom + boxHeight / 2,
              rect.z + rect.depth / 2 - depth / 2);
            world.add(mesh);
          }
          const rim = Math.min(7, width / 6, depth / 6);
          box({ x: -rim, z: -rim, width: width + 2 * rim, depth: depth + 2 * rim }, -rim, rim, drawerMaterial);
          box({ x: -rim, z: depth, width: width + 2 * rim, depth: rim }, 0, height, drawerMaterial);
          box({ x: -rim, z: 0, width: rim, depth }, 0, height, drawerMaterial);
          for (const module of modules) {
            box({ ...module, width: moduleWidth, depth: moduleDepth }, 0, wall, material);
            for (const edge of module.walls) {
              box({ ...edge, x: edge.x + module.x, z: edge.z + module.z }, wall, height - wall, material);
            }
          }
          const span = Math.hypot(width, depth, height);
          orbit.target.set(0, height / 3, 0);
          orbit.minDistance = span * 0.55;
          orbit.maxDistance = span * 5;
          camera.position.set(span * 0.45, span * 1.15, span * 1.1);
          orbit.update();
          draw();
        };
      }

      function renderView() {
        const is3D = field('view').value === '3d';
        plan.hidden = !design || is3D;
        model.hidden = !design || !is3D;
        if (!model.hidden) {
          try {
            drawing ??= createDrawing();
            drawing(design);
          } catch {
            field('view').value = 'top';
            model.hidden = true;
            plan.hidden = false;
            field('summary').textContent += ' Widok 3D wymaga WebGL.';
          }
        }
      }

      tab.querySelector('.drawer-settings').addEventListener('input', render);
      field('view').addEventListener('change', renderView);
      part.addEventListener('change', renderSelection);
      render();
    }

    initDrawerPlanner();
