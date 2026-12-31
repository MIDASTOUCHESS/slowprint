
    import * as THREE from 'three';
    import { STLLoader } from 'three/addons/loaders/STLLoader.js';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { createClient } from '{{ASSET:supabase-2.121.0.js}}';


    let CSG, loadingCSG, manifoldPromise;
    function loadManifold() {
      manifoldPromise ??= import('{{ASSET:csg-loader.js}}').then(async ({ default: create }) => {
        const engine = await create({
          locateFile: file => file.endsWith('.wasm') ? '{{ASSET:csg.wasm}}' : new URL(file, import.meta.url).href
        });
        engine.setup();
        CSG = engine;
        return engine;
      }).catch(error => {
        manifoldPromise = undefined;
        throw error;
      });
      return manifoldPromise;
    }
    async function startGenerator(){
      if(binRenderer || loadingCSG) return;
      const panel=document.querySelector('#tab-generator .calc-grid');
      const status=document.getElementById('engine-status');
      panel.inert=true;
      status.hidden=false;
      status.textContent='Ładowanie generatora 3D…';
      loadingCSG=true;
      try {
        await loadManifold();
        initBin3D();
        panel.inert=false;
        status.hidden=true;
      } catch(error) {
        console.error(error);
        status.textContent='Nie udało się uruchomić generatora 3D. Sprawdź połączenie i obsługę WebGL. ';
        const retry=document.createElement('button');
        retry.className='tool-btn';
        retry.textContent='Odśwież stronę';
        retry.onclick=()=>location.reload();
        status.append(retry);
        window.spReport('wasm',{type:'initialization_failed'},null);
      } finally { loadingCSG=false; }
    }
