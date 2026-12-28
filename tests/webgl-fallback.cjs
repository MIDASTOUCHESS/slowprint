// Test fault-injected renderer initialization and the actual quote code, offline.
// This is a DOM test double, not a browser or mobile rendering test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
(async()=>{
 const real=await import(require('node:url').pathToFileURL(path.join(root,'engine/static/three.js')));
 const THREE={...real,WebGLRenderer:class{constructor(){throw Error('forced WebGL initialization failure')}}};
 const elements=new Map(), listeners=new Map(), classes={add(){},remove(){},toggle(){}};
 const get=id=>{if(!elements.has(id))elements.set(id,{style:{},classList:classes,hidden:true,clientWidth:600,clientHeight:500,value:id==='infill-slider'?'20':'1',appendChild(){},setAttribute(){},addEventListener(e,fn){listeners.set(id+':'+e,fn)}});return elements.get(id)};
 let material='pla';
 const mats=[{id:'pla',name:'PLA',desc:'PLA description',density:1.24,price:80,speed:1,color:0xaaaaaa},{id:'asa',name:'ASA',desc:'ASA description',density:1.07,price:120,speed:1,color:0x222222}];
 const document={getElementById:get,createElement:()=>get('new'),querySelectorAll:s=>s==='input[name="material"]'?[get('material-pla'),get('material-asa')]:[],querySelector:s=>({value:s.includes('material')?material:s.includes('quality')?'std':s.includes('serviceType')?'stl':'std'} )};
 let frame,rendered=0,fillTicks=0;
 const window={devicePixelRatio:1,addEventListener(){},spFillTick(){fillTicks++}};
 // Real quote code; stub its external dependencies and the service price helper.
 const before=`
 let scene,camera,renderer,controls,mesh,baseGeometry,gridGroup,binScene,binCamera,binRenderer,binControls;
 let activeTab='wycena';
 const CONFIG={materials:mats,overhangAngleDeg:45,wallThicknessMm:1.6,massSafetyFactor:1,quality:{std:{timeFactor:1,label:'Standard'}},bed:[240,240,260]};
 const esc=x=>String(x),STLLoader=class{},htmlEl={getAttribute:()=> 'light'};
 const quoteQty=()=>1,stlUnitPrice=()=>10,fdmBumpTex=null;
 const setupStudioLighting=()=>{},applyTheme=()=>{};
 const requestAnimationFrame=fn=>{hooks.frame=fn;};
 `;
 const after=`
 startQuotePreview();
 startSceneLoop();
 return {analysis:()=>analysis,load:geo=>loadGeometryIntoCalculator(geo,'test.stl',true,null),
 setGenerator:()=>{activeTab='generator';binScene=new THREE.Scene();binCamera=new THREE.PerspectiveCamera();binRenderer={render:()=>hooks.rendered++};binControls={update(){}}}};
 `;
 const hooks={rendered:0};const app=new Function('THREE','document','window','mats','hooks',before+read('commerce/quote.js')+after)(THREE,document,window,mats,hooks);
 assert.equal(get('quote-preview-status').hidden,false);
 material='asa';listeners.get('material-asa:change')();assert.equal(get('mat-desc').textContent,'ASA description');
 app.load(new THREE.BoxGeometry(117,35,90));assert.deepEqual(app.analysis().dims,[117,90,35]);assert.ok(app.analysis().volumeCm3>0);assert.ok(get('hud-price').textContent.includes('10'));
 app.setGenerator();hooks.frame(16);assert.equal(hooks.rendered,1);assert.equal(fillTicks,1);
 console.log('PASS quote fallback, ASA listener, 117×90×35 mm calculation, independent generator render loop');
 // Verify all generator callbacks are registered before the initialization entrypoint.
 const template=read('index.template.html');assert.ok(template.indexOf('{{FILE:generators/containers.js}}')<template.indexOf('{{FILE:core/start.js}}'));
 assert.ok(!read('commerce/quote.js').includes('\n    init3D();'));
 const built=read('dist/index.html');assert.ok(!built.includes('{{FILE:')&&!built.includes('{{ASSET:'));
 console.log('PASS build ordering and resolved assets');
})().catch(err=>{console.error(err);process.exitCode=1});
