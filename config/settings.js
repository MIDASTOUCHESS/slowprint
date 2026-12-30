    const SHAPE_LABELS = {
      box: 'Pudełko',
      circle: 'Koło',
      hex: 'Sześciokąt',
      heart: 'Serce',
      star: 'Gwiazda'
    };

    const PATTERN_LABELS = {
      solid: 'Pełne',
      hex: 'Plastry miodu',
      diamond: 'Romby',
      circles: 'Łezki',
      hearts: 'Serca',
      stars: 'Gwiazdki'
    };

    const LID_LABELS = {
      none: 'Brak',
      knob: 'Z gałką'
    };

    const KNOB_LABELS = {
      sphere: 'Kula',
      heart: 'Serduszko',
      star: 'Gwiazda'
    };

    const DIV_MODE_LABELS = {
      none: 'Brak',
      grid: 'Siatka równa',
      custom: 'Siatka własna',
      radial: 'Promieniście',
      honeycomb: 'Plastry miodu',
      hearts: 'Mozaika 3D'
    };

    const MIN_CELL_MM = 18;
    const PAT_MARGIN_MM = 3.2; // solid structural band, not an arbitrary 20 mm
    const FDM_RIB_MM = 2.4;
    // Production profile: 0.4 mm nozzle, 0.30 mm layer, nominal 0.45 mm track.
    // 4 tracks occupy approximately 4*0.45 - 3*0.30*(1-pi/4) = 1.607 mm.
    const FDM_WALL_MM = 1.6;
    const FDM_LID_MM = 2.0; // keep the existing reinforced horizontal lid minimum
    const FDM_BORDER_MM = 3.2;
    const FDM_MAX_HOLE_R_MM = 6;
    function fdmHolePoints(pattern,cx,cy,r){
      let pts;
      if(pattern==='hex')pts=[[0,1],[.8,.2],[.8,-.2],[0,-1],[-.8,-.2],[-.8,.2]];
      else if(pattern==='diamond')pts=[[0,1],[1,0],[0,-1],[-1,0]];
      else if(pattern==='circles'){
        // Rounded bottom and tangent pointed 45-degree roof, inside the nominal diameter.
        const q=2/(1+Math.SQRT2),shift=q-1;
        pts=[[0,1]];
        for(let i=0;i<=24;i++){const a=Math.PI/4-i*(3*Math.PI/2)/24;pts.push([q*Math.cos(a),shift+q*Math.sin(a)]);}
      }else if(pattern==='hearts'){
        // Chamfered lobes; two short pitched roofs with a recognizable heart silhouette.
        pts=[[0,.28],[.48,.76],[.90,.34],[.98,.12],[.90,-.18],[.65,-.48],[0,-1],[-.65,-.48],[-.90,-.18],[-.98,.12],[-.90,.34],[-.48,.76]];
      }else if(pattern==='stars'){
        pts=Array.from({length:10},(_,i)=>{const a=Math.PI/2-i*Math.PI/5,k=i%2?.52:1;return [k*Math.cos(a),k*Math.sin(a)];});
      }else pts=[];
      return pts.map(([x,y])=>[cx+x*r,cy+y*r]);
    }
    const LID_CLEARANCE_MM = 0.35;
    const LID_COLLAR_WALL_MM = 1.8;
    const LID_EXTRA_DROP_MM = 2.0;

    const CONFIG = {
      vat: 0.23, setupFee: 30, setupMaxPcs: 5, minPriceSingle: 30,
      energyPrice: 1.2, printerPrice: 3999, printerHours: 10000,
      bed: [240, 240, 260], overhangAngleDeg: 40, massSafetyFactor: 1.15,
      expressSurcharge: 0.20, wallThicknessMm: 0.84,
      quality: {
        draft: { label: 'Draft 0.3 mm',    layer: 0.30, timeFactor: 0.78, priceMult: 0.95 },
        std:   { label: 'Standard 0.2 mm', layer: 0.20, timeFactor: 1.00, priceMult: 1.00 },
        fine:  { label: 'Fine 0.14 mm',    layer: 0.14, timeFactor: 1.38, priceMult: 1.10 }
      },
      quotePriceVersion: 2,
      printColors: ['black', 'white'],
      printMaterials: ['pla', 'petg'],
      materials: [
        {
          id: 'pla', name: 'PLA Matte', price: 70, density: 1.24, speed: 1.0, power: 0.15, color: '#2d9cdb',
          desc: 'Sztywny i dokładny – prototypy, obudowy i elementy wewnętrzne.',
          tip: 'Temp. do ~55°C · Bez UV · Najlepsza estetyka i cena. Idealny do domu, organizerów i prototypów.'
        },
        {
          id: 'petg', name: 'PETG', price: 60, density: 1.28, speed: 0.8, power: 0.18, color: '#22b8a6',
          desc: 'Wytrzymały, odporny na wilgoć i chemię warsztatową.',
          tip: 'Temp. do ~75°C · Dobra udarność i odporność na wodę. Świetny do warsztatu, uchwytów i części użytkowych.'
        },
        {
          id: 'abs', name: 'ABS', price: 50, density: 1.05, speed: 0.8, power: 0.33, color: '#e4572e',
          desc: 'Tworzywo inżynieryjne odporne na wyższą temperaturę.',
          tip: 'Temp. do ~95°C · Sztywny i trwały, sprawdza się w obudowach, motoryzacji (wnętrze) i elementach technicznych.'
        },
        {
          id: 'absplus', name: 'ABS+', price: 65, density: 1.06, speed: 0.8, power: 0.33, color: '#64748b',
          desc: 'Wzmocniony ABS o wyższej udarności i mocniejszym spajaniu warstw.',
          tip: 'Temp. do ~95°C · Mniejszy skurcz i większa wytrzymałość niż zwykły ABS. Do obciążonych części technicznych.'
        },
        {
          id: 'asa', name: 'ASA', price: 118, density: 1.05, speed: 0.8, power: 0.33, color: '#f2b632',
          desc: 'Odporny na promieniowanie UV i warunki zewnętrzne.',
          tip: 'Temp. do ~95°C · Pełna odporność na słońce (UV) i deszcz. Najlepszy wybór na zewnątrz i do auta.'
        },
        {
          id: 'tpu', name: 'TPU', price: 149, density: 1.22, speed: 0.4, power: 0.15, color: '#d6336c',
          desc: 'Elastyczny (95A), gumopodobny, odporny na ścieranie i uderzenia.',
          tip: 'TPU 95A – elastyczny jak twarda guma · Odporny na uderzenia, oleje i ścieranie. Uszczelki, odbojniki, osłony.'
        }
      ]
    };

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

export { CONFIG, projectDecode, projectEncode };
