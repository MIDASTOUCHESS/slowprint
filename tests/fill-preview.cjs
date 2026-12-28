// Offline regression: genuine Three.js + Rapier; DOM/rendering replaced by minimal test doubles.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {pathToFileURL}=require('node:url');
(async()=>{
 const THREE=await import(pathToFileURL(path.join(root,'engine/static/three.js')));
 const R=(await import(pathToFileURL(path.join(root,'engine/static/rapier-0.17.3.js')))).default;
 const wasm=fs.readFileSync(path.join(root,'engine/static/rapier-0.17.3.wasm'));
 await R.init(wasm.buffer.slice(wasm.byteOffset,wasm.byteOffset+wasm.byteLength));
 assert.ok(R.version().startsWith('0.17.3'));
 const els=new Map(), get=id=>{if(!els.has(id))els.set(id,{setAttribute(){},hidden:false});return els.get(id)};
 const buttons=['office','kitchen','tools','loose','water'].map(kit=>({dataset:{kit},setAttribute(){}}));
 const document={getElementById:get,querySelectorAll:()=>buttons};
 const window={},binScene=new THREE.Scene(),binCamera=new THREE.PerspectiveCamera(45,1.3,1,6000);
 const binControls={target:new THREE.Vector3(),update(){}};
 const p={floor:2,wall:2,hasLid:false};
 const disposeObjectTree=grp=>grp.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
 const group=new THREE.Group();
 const box=(w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d));m.position.set(x,y,z);group.add(m)};
 // 220 × 210 × 75 mm with a 10 × 10 mm drainage hole in the bottom.
 box(220,2,100,0,1,-55);box(220,2,100,0,1,55);box(105,2,10,-57.5,1,0);box(105,2,10,57.5,1,0);
 box(220,73,2,0,38.5,-104);box(220,73,2,0,38.5,104);box(2,73,206,-109,38.5,0);box(2,73,206,109,38.5,0);
 binScene.add(group);group.updateMatrixWorld(true);
 let code=fs.readFileSync(path.join(root,'generators/fill-preview.js'),'utf8');
 // Substitute only the browser asset loader, not the simulation.
 code=code.replace("const m=await import('{{ASSET:rapier-0.17.3.js}}');const r=m.default||m;\n      await r.init('{{ASSET:rapier-0.17.3.wasm}}');return r;","return RAPIER;");
 assert.ok(code.includes('return RAPIER;'));
 new Function('THREE','document','window','binScene','binBoxGroup','binCamera','binControls','binRenderer','getBinParams','binViewMode','disposeObjectTree','RAPIER',code)(THREE,document,window,binScene,group,binCamera,binControls,true,()=>p,'side',disposeObjectTree,R);
 const content=()=>binScene.getObjectByName('visual-only-fill');
 const count=()=>{let n=0;content()?.traverse(o=>{if(o.isMesh)n++});return n};
 for(const kit of buttons){
  kit.onclick();await get('fill-start').onclick();
  await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  assert.ok(count()>0,kit.dataset.kit+': '+get('fill-status').textContent);
  for(let i=1;i<=120;i++)window.spFillTick(i*16.67);
  assert.ok(count()>0,kit.dataset.kit+': '+get('fill-status').textContent);
  if(kit.dataset.kit==='water'){
   const puddle=content().children.find(o=>o.geometry?.attributes.position?.count===97);
   assert.ok(puddle?.visible,'puddle visible after draining');
   assert.ok(puddle.geometry.attributes.position.array.some(v=>Math.abs(v)>110),'puddle spreads beyond container');
  }
  console.log('PASS',kit.dataset.kit,count(),get('fill-status').textContent);
  window.spFillReset();assert.equal(count(),0);assert.equal(binScene.children.length,1);
 }
 // Test three successive variants and fourth cycling to first; inspect object transforms/geometry.
 buttons[3].onclick();
 const snapshots=[];
 for(let i=0;i<4;i++){await get('fill-start').onclick();await new Promise(r=>setImmediate(r));snapshots.push(content().children.map(o=>o.count??o.geometry?.attributes.position?.count));}
 assert.deepEqual(snapshots[0],snapshots[3]);
 window.spFillReset();
 console.log('PASS variant cycle and visual-only cleanup');
})().catch(e=>{console.error(e);process.exitCode=1});
