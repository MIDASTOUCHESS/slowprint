
    import * as THREE from 'three';
    import { STLLoader } from 'three/addons/loaders/STLLoader.js';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { createClient } from '{{ASSET:supabase-2.121.0.js}}';


    let CSG, loadingCSG, generatorReady=false;
    async function startGenerator(){
      if(generatorReady || loadingCSG) return;
      const panel=document.querySelector('#tab-generator .calc-grid');
      const status=document.getElementById('engine-status');
      panel.inert=true;
      status.hidden=false;
      status.textContent='Ładowanie generatora 3D…';
      loadingCSG=true;
      try {
        if(!CSG){
          const {default:create}=await import('{{ASSET:csg-loader.js}}');
          const engine=await create({locateFile:f=>f.endsWith('.wasm')?'{{ASSET:csg.wasm}}':new URL(f,import.meta.url).href});
          engine.setup();
          CSG=engine;
        }
        initBin3D();
        generatorReady=true;
        panel.inert=false;
        status.hidden=!!binRenderer;
        if(!binRenderer)status.textContent="Podgląd 3D niedostępny. Ustawienia, wycena i eksport STL działają bez niego.";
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
