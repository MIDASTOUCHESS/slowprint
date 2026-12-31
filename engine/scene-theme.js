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
      // CPU WebGL implementations can stall the entire page while baking an environment.
      const gl = targetRenderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const software = info && /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(
        gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      );
      targetRenderer.shadowMap.enabled = !software;
      targetRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (!software) {
        const pmrem = new THREE.PMREMGenerator(targetRenderer);
        const room = new RoomEnvironment();
        try {
          targetScene.environment = pmrem.fromScene(room, 0.04).texture;
        } catch (error) {
          console.warn('Podgląd 3D korzysta z podstawowego oświetlenia.', error);
        } finally {
          room.dispose?.();
          pmrem.dispose();
        }
      }

      targetScene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, software ? 1.65 : 0.55));
      const keyLight = new THREE.DirectionalLight(0xfffaf0, software ? 2 : 1.05);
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
        color: isDark ? 0x393935 : 0xe9eef6, roughness: 0.88, metalness: 0.05
      }));
      plate.position.y = -0.18; plate.receiveShadow = true;
      group.add(plate);

      const divs = Math.max(16, Math.round(bedSize / 16));
      const grid = new THREE.GridHelper(bedSize, divs, isDark ? 0x1729AB : 0x2563eb, isDark ? 0x595953 : 0xcbd5e1);
      grid.position.y = -0.05;
      group.add(grid);

      const half = bedSize / 2;
      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-half, 0.02, -half), new THREE.Vector3( half, 0.02, -half),
        new THREE.Vector3( half, 0.02,  half), new THREE.Vector3(-half, 0.02,  half),
        new THREE.Vector3(-half, 0.02, -half)
      ]);
      group.add(new THREE.Line(borderGeo, new THREE.LineBasicMaterial({ color: isDark ? 0x1729AB : 0x2563eb, transparent: true, opacity: 0.55 })));

      if (showSingleRef) {
        const sh = CONFIG.bed[0] / 2;
        const refGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-sh, 0.06, -sh), new THREE.Vector3( sh, 0.06, -sh),
          new THREE.Vector3( sh, 0.06,  sh), new THREE.Vector3(-sh, 0.06,  sh),
          new THREE.Vector3(-sh, 0.06, -sh)
        ]);
        group.add(new THREE.Line(refGeo, new THREE.LineBasicMaterial({ color: 0xED7334, transparent: true, opacity: 0.72 })));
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
      targetScene.background = new THREE.Color(theme === 'dark' ? 0x252522 : 0xf2f6fc);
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

