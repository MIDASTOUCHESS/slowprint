// Visualization only. Never included in STL, pricing or the saved container geometry.
const fillPreview = (() => {
  const el=id=>document.getElementById(id);
  let apiPromise,world,group,bodies=[],last=0,acc=0,token=0,paused=false,bounds,kind,kit='office',effect,more,idle=false,elapsed=0,report='',lost=0;
  let variant=0,nextVariant=0;
  const scale=.01;
  function status(s,visible=false){const output=el('fill-status');output.textContent=s;output.hidden=!visible;}
  function clear(message='Pojemnik pusty.',showError=false){
    token++; idle=false; effect=null;more=null;lost=0;elapsed=0;el('sf-more').disabled=true;el('fill-pause').hidden=true; last=0; acc=0; paused=false;
    if(group){group.removeFromParent();group.traverse(m=>{if(m.isInstancedMesh)m.dispose()});disposeObjectTree(group);group=null;}
    if(world){world.free();world=null;} bodies=[];
    el('fill-pause').textContent='Pauza';status(message,showError);
  }
  function load(){
    return apiPromise ||= (async()=>{
      const m=await import('{{ASSET:rapier-0.17.3.js}}');const r=m.default||m;
      await r.init('{{ASSET:rapier-0.17.3.wasm}}');return r;
    })().catch(e=>{apiPromise=null;throw e;});
  }
  let R;
  function addMeshCollider(mesh){
    const g=mesh.geometry, pos=g.getAttribute('position'); if(!pos||pos.count<3)return;
    const vertices=new Float32Array(pos.count*3), v=new THREE.Vector3();
    mesh.updateWorldMatrix(true,false);
    for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);vertices.set([v.x*scale,v.y*scale,v.z*scale],i*3);}
    const indices=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:pos.count},(_,i)=>i);
    world.createCollider(R.ColliderDesc.trimesh(vertices,indices).setFriction(0.65).setRestitution(0.08));
  }
  function part(parent,geo,mat,y=0){const m=new THREE.Mesh(geo,mat);m.position.y=y;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  // Office preview: fixed millimetre dimensions, conservative mesh-based packing.
  const officeTypes=[{name:'Ołówek',l:175,w:7.5,h:7.5,type:0},{name:'Długopis',l:150,w:10,h:10,type:1},{name:'Marker',l:137,w:15,h:15,type:2},{name:'Zakreślacz',l:105,w:27,h:18,type:3},{name:'Gumka',l:65,w:23,h:12,type:4}];
  function officeModel(t,n){
    const o=new THREE.Group(), colors=[0x345d9c,0xc54e53,0x459477,0xe5b842,0x9567b7];
    const mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.48}); const c=mat(colors[n%5]), dark=mat(0x30343a), wood=mat(0xd8b582), white=mat(0xf0eee6);
    const cyl=(r1,r2,l,y,m,seg=24)=>part(o,new THREE.CylinderGeometry(r1,r2,l,seg),m,y);
    if(t.type===0){cyl(3.75,3.75,t.l-13,-6.5,c,6);cyl(0.7,3.75,11,t.l/2-7.5,wood,6);cyl(0,0.7,2,t.l/2-1,dark,6);}
    else if(t.type===1){cyl(4,4,112,-19,c,6);cyl(5,5,38,56,c);const clip=part(o,new THREE.BoxGeometry(1,27,2),c,24);clip.position.x=4.5;}
    else if(t.type===2){cyl(6.5,6.5,95,-21,white);cyl(7.5,7.5,42,47.5,c);}
    else if(t.type===3){part(o,new THREE.BoxGeometry(27,75,18),c,-15);part(o,new THREE.BoxGeometry(27,30,18),dark,37.5);}
    else {for(const y of [-23.75,23.75])part(o,new THREE.BoxGeometry(22.6,17.5,11.6),white,y);part(o,new THREE.BoxGeometry(23,30,12),c);}
    return o;
  }
  // Millimetres in world coordinates. Project the highest surface of each triangle.
  function cavities(){
    const base=getBinParams().floor, step=Math.max(.5,Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)/650), ox=bounds.min.x-step, oz=bounds.min.z-step;
    const W=Math.ceil((bounds.max.x-ox)/step)+2,H=Math.ceil((bounds.max.z-oz)/step)+2;
    const top=new Float32Array(W*H).fill(-1000), ids=new Int32Array(W*H), cells=[];
    binBoxGroup.traverse(m=>{
      if(!m.isMesh)return;
      const g=m.geometry, pos=g.attributes.position, v=new THREE.Vector3();
      const pts=Array.from({length:pos.count},(_,i)=>{
        v.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
        return [(v.x-ox)/step,(v.z-oz)/step,v.y];
      });
      const at=i=>pts[g.index?g.index.getX(i):i];
      for(let i=0;i<(g.index?.count??pos.count);i+=3){
        const [x,z,y]=at(i),[u,w,h]=at(i+1),[a,b,c]=at(i+2);
        const det=(u-x)*(b-z)-(a-x)*(w-z);
        if(Math.abs(det)<1e-9)continue;
        const right=Math.floor(Math.max(x,u,a)),end=Math.floor(Math.max(z,w,b));
        for(let j=Math.ceil(Math.min(z,w,b));j<=end;j++)
          for(let k=Math.ceil(Math.min(x,u,a));k<=right;k++){
            const l=((k-x)*(b-z)-(j-z)*(a-x))/det,r=((u-x)*(j-z)-(w-z)*(k-x))/det;
            if(l>=-1e-6&&r>=-1e-6&&l+r<=1.000001){
              const index=j*W+k;top[index]=Math.max(top[index],y+l*(h-y)+r*(c-y));
            }
          }
      }
    });
    let id=0;
    for(let i=0;i<top.length;i++){
      if(ids[i]||Math.abs(top[i]-base)>.025)continue;
      const q=[i],rim=[]; ids[i]=++id;
      let left=W,right=0,start=H,end=0;
      for(let j=0;j<q.length;j++){
        const k=q[j],x=k%W,z=Math.floor(k/W);
        left=Math.min(left,x);right=Math.max(right,x);start=Math.min(start,z);end=Math.max(end,z);
        for(const n of [k+1,k-1,k+W,k-W]){
          if(top[n]>base+.1)rim.push(top[n]-base);
          else if(!ids[n]&&Math.abs(top[n]-base)<.025){ids[n]=id;q.push(n)}
        }
      }
      if(q.length<100||right-left<2||end-start<2||!rim.length)continue;
      rim.sort((a,b)=>a-b);
      cells.push({id,left,right,start,end,area:q.length,depth:rim[0],high:rim[rim.length-1],items:[]});
    }
    cells.sort((a,b)=>b.area-a.area);
    return {base,step,ox,oz,W,H,ids,cells,top};
  }
  const catalog=[...officeTypes,
    {name:'Etui AirPods Pro 2',w:60.6,l:45.2,h:21.7,type:5},
    {name:'Temperówka',w:16,l:25,h:12,type:6},
    {name:'Pierścionek',w:20.8,l:20.8,h:2.8,type:7},
    {name:'Śruba M3 × 12',w:6,l:15,h:6,type:8},
    {name:'Kulka',w:10,l:10,h:10,type:9},
    {name:'Śruba M4 × 16',w:8,l:20,h:8,type:10},
    {name:'Widelec',w:23,l:185,h:9,type:11},
    {name:'Łyżka',w:40,l:194,h:13,type:12},
    {name:'Łyżeczka',w:27,l:132,h:9,type:13},
    {name:'Nóż stołowy',w:19,l:212,h:10,type:14},
    {name:'Wkrętak krzyżowy',w:25,l:182,h:25,type:15},
    {name:'Wkrętak płaski',w:19,l:136,h:19,type:16},
    {name:'Kombinerki',w:52,l:161,h:17,type:17},
    {name:'Suwmiarka',w:72,l:231,h:13,type:18},{name:'Nóż szefa',w:45,l:285,h:18,type:19},{name:'Nóż mały',w:22,l:180,h:13,type:20},{name:'Widelec deserowy',w:19,l:145,h:8,type:21},{name:'Drażetka',w:13,l:13,h:7,type:22},{name:'Nakrętka M6',w:11.6,l:11.6,h:5,type:23},{name:'Linijka stalowa',w:20,l:150,h:1.5,type:24},{name:'Małe kombinerki',w:39,l:120,h:13,type:25},{name:'Szczypce wydłużone',w:39,l:175,h:15,type:26},{name:'Wkrętak precyzyjny',w:10,l:90,h:10,type:27},{name:'Klucz płaski',w:25,l:135,h:5,type:28},{name:'Klucz imbusowy',w:25,l:65,h:4,type:29},{name:'Bit',w:7,l:25,h:7,type:30},{name:"Krótki ołówek",w:7.5,l:85,h:7.5,type:31},{name:"Notes A7",w:74,l:105,h:8,type:32},{name:"Notes A6",w:105,l:148,h:10,type:33},{name:"Karteczki",w:50,l:50,h:8,type:34},{name:"Nożyczki",w:48,l:125,h:9,type:35}];
  function equipment(t,n){
    const o=new THREE.Group(),id=t.type,L=t.l,W=t.w,H=t.h;
    const paint=(color,metalness=.1)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.36});
    const silver=new THREE.MeshStandardMaterial({color:0xd5d9de,metalness:.92,roughness:.18}),ink=paint(0x243144),grip=paint([0xc83a33,0x145e83,0xe29d20][n%3]),brass=paint(0xe4b463,.56);
    const bar=(w,l,h,x,y,z,m,a=0)=>{
      const b=part(o,new THREE.BoxGeometry(w,l,h),m,y-L/2);b.position.x=x;b.position.z=z;b.rotation.z=a;return b;
    };
    const rod=(r,s,len,y,m)=>part(o,new THREE.CylinderGeometry(r,s,len,20),m,y-L/2);
    const plate=(points,h,z,m)=>{
      const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y-L/2)));
      const b=part(o,new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false}),m);b.position.z=z-h/2;
    };
    if(id===25||id===26||id===27){const src=catalog[id===27?16:17],g=equipment(src,n);g.scale.set(W/src.w,L/src.l,H/src.h);return g;}else if(id===28){bar(10,L-32,4,0,L/2,0,silver);for(const y of [12,L-12]){const shape=new THREE.Shape();shape.moveTo(-12,y-10-L/2);shape.lineTo(-12,y+10-L/2);shape.lineTo(-5,y+12-L/2);shape.lineTo(-5,y-L/2);shape.lineTo(5,y-L/2);shape.lineTo(5,y+12-L/2);shape.lineTo(12,y+10-L/2);shape.lineTo(12,y-10-L/2);shape.closePath();const g=new THREE.ExtrudeGeometry(shape,{depth:4,bevelEnabled:false});g.translate(0,0,-2);part(o,g,silver);}}else if(id===29){bar(4,L,4,-10,L/2,0,silver);bar(25,4,4,0,L-2,0,silver);}else if(id===30){part(o,new THREE.CylinderGeometry(3.5,3.5,L,6),silver); }else if(id===24){bar(W,L,1.5,0,L/2,0,silver);for(let j=0;j<30;j++)bar(j%2?3:6,.35,.08,-W/2+3,4+j*5,.8,ink);}else if(id===6){
      bar(16,25,10,0,12.5,-1,grip);
      bar(8,21,1,1,12.5,4.5,silver,-.16);
      bar(1.4,20,.5,-3.6,12,4.25,ink,-.16);
      const bolt=part(o,new THREE.CylinderGeometry(1.8,1.8,1,12),ink);bolt.rotation.x=Math.PI/2;bolt.position.z=5.5;
      rod(4,4,.2,.1,ink).position.y=-12.4;
    }else if((id>=11&&id<=13)||id===21){
      const neck=(id===11||id===21)?L*.70:L*.67;
      if(id===11||id===21){
        const pts=[[-4,0],[4,0],[5.5,5],[3.3,L*.65],[W/2,L*.77]];
        for(let i=3;i>=0;i--){const x=W*(-.39+.26*i);pts.push([x+1.4,L*.81],[x+.65,L-1],[x,L],[x-.65,L-1],[x-1.4,L*.81]);}
        pts.push([-W/2,L*.77],[-3.3,L*.65],[-5.5,5]);
        const shape=new THREE.Shape(pts.map(([x,y])=>new THREE.Vector2(x,y-L/2)));const g=new THREE.ExtrudeGeometry(shape,{depth:2,bevelEnabled:true,bevelSize:.35,bevelThickness:.35,bevelSegments:2});g.translate(0,0,-1);const pos=g.attributes.position;for(let j=0;j<pos.count;j++){const u=(pos.getY(j)+L/2)/L;pos.setZ(j,pos.getZ(j)+2*Math.sin(u*Math.PI*2)+7*Math.pow(Math.max(0,(u-.72)/.28),2));}pos.needsUpdate=true;g.computeVertexNormals();part(o,g,silver);
      }else{
        plate([[-4,0],[4,0],[6,5],[3.3,neck-9],[4,neck+2],[-4,neck+2],[-3.3,neck-9],[-6,5]],3,0,silver);
        const bowl=new THREE.SphereGeometry(1,24,12,0,Math.PI*2,0,Math.PI/2);
        bowl.rotateX(Math.PI/2);bowl.scale(W/2,(L-neck)/2,H-2);
        const m=silver.clone();m.side=THREE.DoubleSide;
        part(o,bowl,m,neck/2).position.z=H/2-1;
      }
    }else if(id===19||id===20){
      const a=L*.59; plate([[-W*.12,0],[W*.40,a*.32],[W*.48,a],[-W*.42,a],[-W*.42,a*.20]],2,0,silver);bar(W*.46,L-a-1,H,0,(L+a)/2+.5,0,ink);for(const y of [a+12,L-12])bar(3,3,.6,0,y,H/2+.25,silver);
    }else if(id===14){
      bar(14,97,9,0,163.5,0,silver);
      plate([[-7,114],[-8,10],[-5,1],[1,0],[7,4],[11,15],[11,91],[7,114]],2,0,silver);

      bar(15,5,9,0,112,0,silver);
      o.children.forEach(b=>b.position.x-=1.5);
    }else if(id===15||id===16){
      const a=id===15?92:62;
      rod(3,3,a-6,(a+6)/2,silver);
      if(id===15){for(const angle of [0,Math.PI/2])bar(5,7,1.3,0,3.5,0,silver).rotation.y=angle}
      else bar(7,7,1.3,0,3.5,0,silver);
      rod(W*.5,W*.36,11,a+5.5,grip);rod(W*.46,W*.46,L-a-20,(L+a+2)/2,ink);
      rod(W*.38,W*.5,9,L-4.5,grip);
      for(let j=0;j<6;j++){
        const a0=j*Math.PI/3,b=bar(2.5,L-a-32,2,0,(a+L)/2,0,grip);
        b.position.x=Math.sin(a0)*(W*.5-1.15);b.position.z=Math.cos(a0)*(W*.5-1.15);b.rotation.y=a0;
      }
    }else if(id===17){
      for(const side of [-1,1]){
        plate([[.6,0],[8,0],[14,34],[12,56],[17,85],[8,86],[2,57],[1,33]].map(([x,y])=>[side*x,y]),12,0,silver);
        bar(13,86,17,side*14,117,0,grip,-side*.12);
        bar(15,9,17,side*9.5,76,0,ink);
        for(let j=0;j<5;j++)bar(4,1,1,side*3,5+j*3,6,ink);
      }
      const b=part(o,new THREE.CylinderGeometry(12,12,15,24),silver,47-L/2);b.rotation.x=Math.PI/2;
      bar(8,8,2,0,47,7,ink);
    }else if(id===18){
      bar(16,L,4,0,L/2,0,silver);
      for(const y of [0,41]){
        plate([[-8,y],[17,y],[36,y+6],[36,y+9],[5,y+9],[-36,y+16],[-26,y+9],[-8,y+5]],6,0,silver);
      }
      for(let j=0;j<86;j++)bar(j%5?3:6,.32,.2,-4,57+2*j,2.1,ink);
      bar(23,29,10,0,50,1,ink);bar(17,18,1,0,50,6,silver);
      bar(14,14,.6,0,50,6.7,paint(0x92ac99));
      for(let j=0;j<3;j++)bar(3,3,1,j*5-5,39,6,grip);o.children.forEach(b=>b.position.z-=1.5);
    }
    return o;
  }
  function model(t,n){
    if(t.type>=32&&t.type<=35){const o=new THREE.Group(),mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.65}),cover=mat([0x345d9c,0xc54e53,0x459477,0xe5b842,0x9567b7][n%5]);
      if(t.type===35){const steel=mat(0xbfc6ce);for(const sign of [-1,1]){const blade=part(o,new THREE.BoxGeometry(8,78,2),steel,23);blade.rotation.z=sign*.08;const ring=part(o,new THREE.TorusGeometry(11,3,8,24),cover,-43);ring.position.x=sign*12;}part(o,new THREE.CylinderGeometry(3,3,5,12),steel,-12).rotation.x=Math.PI/2;}
      else {part(o,new THREE.BoxGeometry(t.w,t.l,t.h-1),mat(t.type===34?0xffe68a:0xf2eee3));if(t.type!==34){for(const z of [-1,1])part(o,new THREE.BoxGeometry(t.w,t.l,.5),cover).position.z=z*(t.h/2-.25);for(let y=-t.l/2+5;y<t.l/2-3;y+=8){const ring=part(o,new THREE.TorusGeometry(2.5,.65,6,12),mat(0x555b64),y);ring.rotation.x=Math.PI/2;ring.position.x=-t.w/2+2.5;}}}return o;}
    if(t.type===31)return officeModel({...t,type:0},n);
    if(t.type<5)return officeModel(t,n);
    if(t.type===6||(t.type>=11&&t.type<=21)||t.type>=24)return equipment(t,n);
    const o=new THREE.Group(),mat=(color,metalness=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness:metalness?.28:.65});
    if(t.type===23){const shape=new THREE.Shape();for(let j=0;j<6;j++){const a=j*Math.PI/3;shape[j?'lineTo':'moveTo'](5.8*Math.cos(a),5.8*Math.sin(a));}shape.closePath();const hole=new THREE.Path();hole.absarc(0,0,3,0,Math.PI*2,true);shape.holes.push(hole);const g=new THREE.ExtrudeGeometry(shape,{depth:4,bevelEnabled:true,bevelThickness:.5,bevelSize:.3,bevelSegments:1,curveSegments:12});g.translate(0,0,-2);part(o,g,mat(0xb7bdc6,.7));}else if(t.type===22){const g=new THREE.SphereGeometry(1,16,10);g.scale(6.5,6.5,3.5);part(o,g,mat([0xe8455d,0xffbc22,0x24c4a4,0x347df5,0xa760df][n%5]));}else if(t.type===9){
      const gloss=mat(0xffffff,.08);gloss.roughness=.23;
      part(o,new THREE.SphereGeometry(5,16,10),gloss);
    }else if(t.type===5){
      const porcelain=mat(0xfafafa),grey=mat(0x747b83);
      // Rounded shell, seam and status light.
      const shell=new THREE.BoxGeometry(t.w,t.l,t.h,24,20,12),p=shell.attributes.position,v=new THREE.Vector3(),a=new THREE.Vector3();
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i);a.copy(v);
        a.x=THREE.MathUtils.clamp(a.x,-20.3,20.3);a.y=THREE.MathUtils.clamp(a.y,-12.6,12.6);a.z=THREE.MathUtils.clamp(a.z,-.85,.85);
        v.sub(a).setLength(10).add(a);p.setXYZ(i,v.x,v.y,v.z);
      }
      shell.computeVertexNormals();part(o,shell,porcelain);
      part(o,new THREE.BoxGeometry(41,.48,.12),grey,8).position.z=10.79;
      part(o,new THREE.SphereGeometry(.85,12,8),mat(0x1fae71),1).position.z=10;
    }else if(t.type===7){
      part(o,new THREE.TorusGeometry(9,1.4,12,40),mat([0xfac25b,0xd8dfe8,0xe89c7c][n%3],.8));
    }else{
      const steel=mat(0xadb9ca,.64),slot=mat(0x354153,.45);
      const r=t.w/2,len=t.l-r;
      part(o,new THREE.CylinderGeometry(.445*r,.445*r,len,10),steel,-r/2);
      part(o,new THREE.CylinderGeometry(r,r,r,t.type===8?12:6),steel,len/2);
      part(o,new THREE.CylinderGeometry(.56*r,.56*r,.08,6),slot,t.l/2-.035);
      for(let j=0;j<6;j++)part(o,new THREE.CylinderGeometry(.5*r,.5*r,.48,8),steel,-t.l/2+.5+j*len/6);
    }
    return o;
  }
  // Tilt upright items only after the flat packing pass. Preserve a safe pose
  // for every item until its replacement clears both the rim and its neighbours.
  function styleStanding(placements,cells,base,step,ox,oz,W,H,top,ids){
    const V=THREE.Vector3, tmp=new V(),delta=new V();
    function box(p,center,q){
      const axes=[new V(1,0,0),new V(0,1,0),new V(0,0,1)].map(v=>v.applyQuaternion(q));
      return {axes,center,half:[p.t.w/2,p.t.l/2,p.t.h/2]};
    }
    function radius(b,v){
      return b.half[0]*Math.abs(b.axes[0].dot(v))+b.half[1]*Math.abs(b.axes[1].dot(v))+b.half[2]*Math.abs(b.axes[2].dot(v));
    }
    // Separating-axis test on the full length, including the parts above the walls.
    function overlap(a,b){
      delta.subVectors(a.center,b.center);
      const separates=v=>Math.abs(delta.dot(v))>radius(a,v)+radius(b,v)+.12*v.length();
      for(const v of a.axes)if(separates(v))return false;
      for(const v of b.axes)if(separates(v))return false;
      for(const v of a.axes)for(const u of b.axes){
        tmp.crossVectors(v,u);
        if(tmp.lengthSq()>1e-10&&separates(tmp))return false;
      }
      return true;
    }
    const boxes=placements.map(p=>box(p,new V(p.x,p.y,p.z),new THREE.Quaternion().setFromEuler(new THREE.Euler(p.up?0:-Math.PI/2,p.turn?Math.PI/2:0,0,'YXZ'))));
    const walls=[];
    for(let i=0;i<top.length;i++)if(top[i]>base+.05){
      const h=top[i]-base;
      if(top[i-1]<top[i]-.01||top[i+1]<top[i]-.01||top[i-W]<top[i]-.01||top[i+W]<top[i]-.01)
        walls.push({x:ox+i%W*step,z:oz+Math.floor(i/W)*step,h});
    }
    const deg=Math.PI/180,frac=n=>n-Math.floor(n);
    const order=placements.map((p,i)=>({p,i})).filter(e=>e.p.up&&e.p.t.type!==18);
    for(const c of cells){
      const cx=ox+(c.left+c.right)*step/2,cz=oz+(c.start+c.end)*step/2;
      for(const p of c.items)if(p.up){
        p.rx=p.x-cx;p.rz=p.z-cz;p.cell=c;
      }
    }
    order.sort((a,b)=>Math.hypot(b.p.rx,b.p.rz)-Math.hypot(a.p.rx,a.p.rz));
    for(const {p,i} of order){
      const t=p.t,c=p.cell,wide=t.type>=3,r=t.h/2,half=t.w/2;
      const bearing=Math.hypot(p.rx,p.rz)>2?Math.atan2(p.rx,p.rz):2.32+i*2.39996;
      const aim=bearing+(frac((i+1)*.75487766)-.5)*.8;
      const preferred=(wide?7:10)+frac((i+1)*.618034)*(wide?6:10);
      let best=null,score=Infinity;
      const nearby=walls.filter(w=>Math.abs(w.x-p.x)<(c.right-c.left)*step+half+4&&Math.abs(w.z-p.z)<(c.end-c.start)*step+half+4);
      for(const offset of [0,23,-23,48,-48,75,-75,100,-100,135,-135,180]){
        if(score<Math.abs(offset)*.065)break;
        const yaw=aim+offset*deg,dx=Math.sin(yaw),dz=Math.cos(yaw);
        // Each wall sample limits travel along the lean direction. Round barrels
        // use the local chord, while the highlighter uses its rectangular section.
        const edges=[];
        let back=-Infinity;
        for(const w of nearby){
          const x=w.x-p.x,z=w.z-p.z,u=Math.max(0,Math.abs(x*dz-z*dx)-.45);
          if(u>half)continue;
          const along=x*dx+z*dz,extent=wide?r:Math.sqrt(Math.max(0,r*r-u*u));
          if(along<0)back=Math.max(back,along+extent+.55);
          else edges.push({along,h:w.h,extent});
        }
        if(!edges.length)continue;
        for(const factor of [1,.78,.56,.37,.22,.12]){
          const tilt=preferred*factor*deg,cos=Math.cos(tilt),sin=Math.sin(tilt),tan=sin/cos;
          const foot=[3.75,4,6.5][t.type]??r,lift=foot*sin;
          if(t.l*cos+lift-r*sin<c.depth+(t.type===4?10:17))continue;
          let travel=Infinity;
          for(const e of edges)travel=Math.min(travel,e.along-(e.h-lift)*tan-e.extent/cos-.55);
          if(travel<back||!Number.isFinite(travel))continue;
          const cost=(1-factor)*13+Math.abs(offset)*.065+Math.abs(travel)*.045;
          if(cost>=score)continue;
          const axis=travel+t.l*sin/2;
          const center=new V(p.x+dx*axis,base+lift+t.l*cos/2,p.z+dz*axis);
          const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt,yaw,0,'YXZ'));
          const candidate=box(p,center,q);
          if(boxes.some((b,j)=>i!==j&&overlap(candidate,b)))continue;
          // Confirm the foot is still in the original compartment, including on concave outlines.
          const ix=Math.round((p.x+dx*travel-ox)/step),iz=Math.round((p.z+dz*travel-oz)/step);
          if(ix<0||iz<0||ix>=W||iz>=H||ids[iz*W+ix]!==c.id||top[iz*W+ix]<base-.02||top[iz*W+ix]>base+.02)continue;
          best={center,q,candidate};score=cost;
        }
      }
      if(best){
        boxes[i]=best.candidate;
        p.x=best.center.x;p.y=best.center.y;p.z=best.center.z;p.tiltQ=best.q;
      }
      delete p.cell;
    }
  }
  function arrange(limit){
    const maxModels=kind==='office'?40:kind==='kitchen'?30:25;
    const {base,step,ox,oz,W,H,ids,cells,top}=cavities();
    const taken=new Uint8Array(W*H),heights=new Int32Array(W),placements=[];
    // Find a free rectangle using consecutive rows of usable floor. Leave clearance on all sides.
    function slot(c,t,up,turn){
      let w=up&&t.type===18?16:t.w,d=up?t.h:t.l;
      if(turn)[w,d]=[d,w];
      const nx=Math.ceil((w+1.25)/step),nz=Math.ceil((d+1.25)/step);
      if(nx>c.right-c.left+1||nz>c.end-c.start+1)return;
      heights.fill(0,c.left,c.right+1);
      let best,score=Infinity;
      for(let j=c.start;j<=c.end;j++){
        let run=0;
        for(let i=c.left;i<=c.right;i++){
          const k=j*W+i;
          heights[i]=ids[k]===c.id&&!taken[k]?heights[i]+1:0;
          run=heights[i]>=nz?run+1:0;
          if(run<nx)continue;
          const x=i-(nx-1)/2,z=j-(nz-1)/2;
          const s=variant===1?(2*z-c.start-c.end)**2+Math.abs(2*x-c.left-c.right)*.2:(2*x-c.left-c.right)**2+(2*z-c.start-c.end)**2;
          if(s<score){
            best={x:ox+x*step,z:oz+z*step,i,j,nx,nz,up,turn,t,y:base+(up?t.l:t.h)/2};score=s;
            if(limit>1&&t.type!==5&&!up)return best;
          }
        }
      }
      return best;
    }
    function add(c,index,up){
      const t=catalog[index];
      if(up){
        const small=index===4;
        if(index===18&&c.high>215)return false;
        if(c.depth<(small?17:Math.max(37,t.l*.275))||c.depth>t.l+(kind==='tools'?35:-(small?10:17)))return false;
      }else if(t.h>c.high||c.depth>Math.max(44,t.h+30)&&t.l<75)return false;
      const turns=(up?t.h:t.l)>t.w&&c.right-c.left>c.end-c.start?[true,false]:[false,true];
      for(const turn of turns){
        const p=slot(c,t,up,turn);if(!p)continue;
        for(let j=p.j-p.nz+1;j<=p.j;j++)taken.fill(1,j*W+p.i-p.nx+1,j*W+p.i+1);
        p.colorIndex=cells.indexOf(c);c.items.push(p);placements.push(p);return true;
      }
      return false;
    }
    const sequence=kind==='office'?[3,1,2,0,31,32,33,34,35]:kind==='kitchen'?[13,12,11,14,21,19,20]:[18,17,15,25,16,26,24,27,28,29,30];
    // Stable height-first assignment, with families arranged across X.
    const depths=cells.map(c=>c.depth),lo=Math.min(...depths),hi=Math.max(...depths);
    const xs=[...new Set(cells.map(c=>Math.round((c.left+c.right)/2)))].sort((a,b)=>a-b);
    const tier=c=>hi-lo<3?1:Math.min(2,Math.floor(3*(c.depth-lo)/(hi-lo+.001)));
    const family=c=>Math.min(2,Math.floor(3*xs.indexOf(Math.round((c.left+c.right)/2))/Math.max(1,xs.length)));
    const preferred=c=>{const h=tier(c);if(kind==='kitchen'){const f=[[21,11],[13,12],[20,14,19]][family(c)];return h===0?f:f.slice().reverse();}if(kind==='office')return [[34,4,6,32,5,31],[32,35,3,2,1,0,31,34],[33,35,0,1,2,3,31,32]][h];return [[29,30,27,25,28],[25,27,16,28,17,24],[15,18,26,17,16,24]][h];};
    cells.sort((a,b)=>b.depth-a.depth||a.left-b.left||a.start-b.start);
    const counts=new Map();
    let progress=true;
    while(progress&&placements.length<limit){
      progress=false;
      for(const [i,c] of cells.entries()){
        if(c.done||placements.length>=limit)continue;
        const rotate=(arr,k)=>arr.slice(k%arr.length).concat(arr.slice(0,k%arr.length));
        const pref=preferred(c);if(kind==='kitchen'&&!c.items.length){const families=[[11,21],[12,13],[14,19,20]];const rank=k=>families.findIndex(f=>f.includes(k));const usage=k=>families[rank(k)]?.reduce((n,j)=>n+(counts.get(j)||0),0)||0;pref.push(...sequence.filter(k=>!pref.includes(k)));pref.sort((a,b)=>usage(a)-usage(b));}if(variant!==2&&!c.items.length&&kind==='office'&&c.depth>=46){const n=i%Math.min(3,pref.length);pref.push(...pref.splice(0,n));}if(variant!==2&&!c.items.length&&kind==='tools'&&c.depth>=46){const n=i%Math.min(4,pref.length);pref.push(...pref.splice(0,n));}const order=((kind==='kitchen'||kind==='office')&&c.items.length?[...new Set([c.items[0].t.type,...(kind==='office'?[...pref,31]:[])])]:[...new Set([...pref,...sequence])]).filter(k=>![18,24].includes(k)||(counts.get(k)||0)<2);
        if(variant===2){const target=c.depth*1.35;order.sort((a,b)=>Math.abs(catalog[a].l-target)-Math.abs(catalog[b].l-target));}
        else if(variant===0&&kind==='office'&&c.items.length&&c.items.length%3===2){order.sort((a,b)=>(a===c.items[0].t.type)-(b===c.items[0].t.type));}
        const tryLong=()=>kind==='kitchen'?(order.some(k=>add(c,k,false))||order.some(k=>add(c,k,true))):(order.some(k=>add(c,k,true))||order.some(k=>add(c,k,false)));
        let ok=false;
        if(kind==='office'&&c.depth<46){
          const small=c.items.length?(c.items.some(p=>p.t.type===4)?[6,4]:[4,6]):c.depth<24?[34,6,4,32]:[32,34,4,6,35];
          if(i%3===1&&!c.items.length)small.unshift(6);else if(c.depth>=32&&c.high>60)small.unshift(4);
          if(c.depth>34&&c.high<60)ok=order.some(k=>add(c,k,true));
          if(!ok)ok=small.some(k=>{
            if(k===5&&(counts.has(5)||c.high>58)||k===6&&c.items.some(p=>p.t.type===6))return false;
            return k===4&&add(c,k,true)||add(c,k,false);
          });
          if(!ok&&!c.items.length)ok=tryLong();
          if(c.items.length>=12)c.done=true;
        }else ok=tryLong();
        if(ok){
          const k=placements[placements.length-1].t.type;
          counts.set(k,(counts.get(k)||0)+1);progress=true;
        }else c.done=true;
      }
    }
    if(!placements.length)throw Error('Brak miejsca na ten zestaw. Zwiększ komory lub wybierz inny zestaw.');
    if(placements.some(p=>p.up)&&placements.length<=40)styleStanding(placements,cells,base,step,ox,oz,W,H,top,ids);
    let cursor=0;
    function spawn(p,n,extra=false){
      const o=model(p.t,variant===1?p.colorIndex:variant===2?p.t.type:n%3===0?n:p.t.type);
      o.rotation.set(p.up?0:-Math.PI/2,p.turn?Math.PI/2:0,0,'YXZ');
      if(p.tiltQ)o.quaternion.copy(p.tiltQ);
      if(!p.up&&[14,19,20].includes(p.t.type)){const cx=(bounds.min.x+bounds.max.x)/2,cz=(bounds.min.z+bounds.max.z)/2; if(p.turn?p.x>cx:p.z<cz)o.rotateY(Math.PI);}
      if(p.up&&(p.t.type===18||p.t.type===17))o.rotateZ(Math.PI);

      o.position.set(p.x,p.y,p.z);
      group.add(o);
      const points=[],v=new THREE.Vector3();
      o.children.forEach(m=>{
        m.updateMatrix();
        const pos=m.geometry.attributes.position;
        for(let j=0;j<pos.count;j++){
          v.fromBufferAttribute(pos,j).applyMatrix4(m.matrix).multiplyScalar(scale);
          points.push(v.x,v.y,v.z);
        }
      });
      const unique=new Map();for(let j=0;j<points.length;j+=3){const key=points.slice(j,j+3).map(v=>Math.round(v*100000)).join(",");if(!unique.has(key))unique.set(key,points.slice(j,j+3));}points.length=0;for(const v of unique.values())points.push(...v);
      const collider=R.ColliderDesc.convexHull(new Float32Array(points));
      if(!collider)throw Error('Nie udało się utworzyć bryły kontaktowej.');
      const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x*scale,(extra?bounds.max.y+p.t.l/2+12:p.y+(p.up?2:1))*scale,p.z*scale)
        .setRotation(o.quaternion).setCcdEnabled(true).setAngularDamping(2.6).setLinearDamping(1.25));
      world.createCollider(collider.setFriction(.68).setRestitution(.015),body);
      bodies.push({body,obj:o,t:p.t,base,points:new Float32Array(points)});
    }
    const initial=Math.max(1,Math.round(placements.length*.9));
    for(;cursor<initial;cursor++)spawn(placements[cursor],cursor);
    el("sf-more").disabled=false;
    frame(group,placements.some(p=>p.up));
    report='Komory '+cells.filter(c=>c.items.length).length+'/'+cells.length+' · '+[...counts].map(([i,n])=>n+' × '+catalog[i].name+' ('+(i===5?'60,6 × 45,2 × 21,7':catalog[i].l.toLocaleString('pl-PL'))+' mm)').join(' · ');
    status('Układanie… '+initial+' z '+placements.length+' zaplanowanych modeli');
  }
  function frame(content,upright){
    const box=bounds.clone().union(new THREE.Box3().setFromObject(content));
    const center=box.getCenter(new THREE.Vector3()),radius=box.getSize(new THREE.Vector3()).length()/2;
    const dist=radius*1.07/Math.sin(Math.atan(Math.tan(binCamera.fov*Math.PI/360)*Math.min(1,binCamera.aspect)));
    binControls.target.copy(center);
    binCamera.position.copy(center).addScaledVector(new THREE.Vector3(.36,upright?.92:1.75,.79).normalize(),dist);
    binControls.update();
  }
  function fillLoose(){
    const {cells,base,ids,W,ox,oz,step}=cavities();
    cells.sort((a,b)=>a.start-b.start||a.left-b.left);
    let seed=381+variant*173;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const masks=new Map(),sets=[],cap=6000;
    let count=0;
    function mask(k){
      if(masks.has(k))return masks.get(k);
      const t=catalog[k],round=k===7||k===9||k===22||k===23,d=Math.ceil((t.l+t.w)/step/2)+2;
      const variants=Array.from({length:round?1:24},(_,j)=>{
        const angle=j*Math.PI/12,cos=Math.cos(angle),sin=Math.sin(angle),offsets=[0];
        for(let z=-d;z<=d;z++)for(let x=-d;x<=d;x++){
          const a=-(x*sin+z*cos)*step,u=Math.abs(x*cos-z*sin)*step;
          if(round?Math.hypot(x,z)*step<=t.w/2+.02:
            Math.abs(a)<=t.l/2&&u<=(a>t.l/2-t.h/2?t.w/2:t.w/4))offsets.push(z*W+x);
        }
        return {offsets,angle};
      });masks.set(k,variants);return variants;
    }
    const occupied=new Uint32Array(ids.length);
    let stamp=0;
    function layer(s,extra){
      const {c,t}=s,variants=mask(t.type),list=[];
      stamp++;
      const margin=Math.ceil(Math.min(t.w,t.l)/2/step)+1;
      const x0=c.left+margin,x1=c.right-margin,z0=c.start+margin,z1=c.end-margin;
      if(x0>x1||z0>z1)return list;
      function attempt(x,z,m){
        const a=z*W+x;
        if(ids[a]!==c.id||occupied[a]===stamp)return false;
        if(extra&&s.mound){const cx=(c.left+c.right)/2,cz=(c.start+c.end)/2;const r=Math.max(Math.abs(x-cx)/Math.max(1,(c.right-c.left)/2),Math.abs(z-cz)/Math.max(1,(c.end-c.start)/2));if(r>Math.max(.15,1-s.mound*.24))return false;}
        for(const v of m.offsets)if(ids[a+v]!==c.id||occupied[a+v]===stamp)return false;
        const radius=Math.ceil(Math.min(t.w,t.l)/2/step);for(const dz of [-radius,0,radius])for(const dx of [-radius,0,radius])if(ids[a+dz*W+dx]!==c.id)return false;
        for(const v of m.offsets)occupied[a+v]=stamp;
        list.push({x:ox+x*step,z:oz+z*step,y:base+s.n*t.h+t.h/2,angle:m.angle,k:t.type,colorIndex:cells.indexOf(c)});
        return true;
      }
      for(let j=0;j<c.area/13;j++){
        attempt(x0+Math.floor(rand()*(x1-x0+1)),z0+Math.floor(rand()*(z1-z0+1)),variants[Math.floor(rand()*variants.length)]);
      }
      for(let z=z0;z<=z1;z+=3)for(let x=x0;x<=x1;x+=3){
        if(occupied[z*W+x]===stamp)continue;
        for(let j=0;j<variants.length;j+=6)if(attempt(x,z,variants[j]))break;
      }
      if(!list.length)attempt(Math.round((x0+x1)/2),Math.round((z0+z1)/2),variants[0]);
      return list;
    }
    function renderBatch(list,animate){
      const batches=[],palette=[0xe8455d,0xffbc22,0x24c4a4,0x347df5,0xa760df,0xff792e];
      const tint=new THREE.Color(),dummy=new THREE.Object3D(),matrix=new THREE.Matrix4();
      for(const k of [7,8,9,10,22,23]){
        const rows=list.filter(p=>p.k===k);if(!rows.length)continue;
        const sample=model(catalog[k],0);
        const meshes=sample.children.map(m=>{
          m.updateMatrix();const mesh=new THREE.InstancedMesh(m.geometry,m.material,rows.length);
          mesh.frustumCulled=false;group.add(mesh);return {mesh,local:m.matrix};
        });
        rows.forEach((p,i)=>{
          p.delay=rand()*.24;
          if(k===9||k===7||k===22)meshes[0].mesh.setColorAt(i,tint.setHex((k===9||k===22)?palette[variant===1?p.colorIndex%6:Math.floor(rand()*6)]:[0xffdc98,0xfffcfa,0xd4c0c0][i%3]));
        });
        batches.push({rows,meshes});
      }
      function update(time){
        for(const {rows,meshes} of batches){
          rows.forEach((p,i)=>{
            const f=animate?Math.max(0,1-((Math.max(0,time-p.delay))/.37)**2):0;
            if(p.spill){const u=Math.max(0,Math.min(1,(time-p.delay)/.58)),q=Math.max(0,(u-.32)/.68);dummy.position.set(p.sx+(p.x-p.sx)*q,Math.max(p.sy,bounds.max.y+catalog[p.k].h)+28*Math.max(0,1-u/.32)-(Math.max(p.sy,bounds.max.y+catalog[p.k].h)-p.y)*Math.pow(Math.max(0,(q-.65)/.35),2),p.sz+(p.z-p.sz)*q);}else dummy.position.set(p.x,p.y+f*38,p.z);dummy.rotation.set(-Math.PI/2,p.angle,0,'YXZ');dummy.updateMatrix();
            for(const b of meshes)b.mesh.setMatrixAt(i,matrix.multiplyMatrices(dummy.matrix,b.local));
          });
          for(const b of meshes)b.mesh.instanceMatrix.needsUpdate=true;
        }
      }
      update(0);
      if(animate){let time=0;effect=dt=>{time+=dt;update(time);if(time>.85){effect=null;el('sf-more').disabled=extra>=3||count>=cap;}}}
    }
    const initial=[];
    for(const [i,c] of cells.entries()){
      const choices=variant===2?[8,9,23,22]:variant===1?[22,9,23,8]:[9,22,23,8];
      for(let j=0;j<4;j++){
        const t=catalog[choices[(i+j)%4]];
        const s={t,c,n:0},layers=Math.max(1,Math.floor(c.depth*.9/t.h));
        if(!layers)continue;
        const first=layer(s);if(!first.length)continue;
        for(;s.n<layers;s.n++){
          const added=s.n?layer(s):first;
          if(!added.length)break;
          if(initial.length+added.length>cap)break;
          initial.push(...added);
        }
        sets.push(s);break;
      }
    }
    if(!initial.length)throw Error('Za mało miejsca na zasyp.');
    count=initial.length;renderBatch(initial,false);frame(group,false);
    status('Komory '+sets.length+'/'+cells.length+' · '+count+' szt.');
  }
  function water(){
    const {cells,base,ids,top,step,W,H,ox,oz}=cavities();
    if(!cells.length)throw Error('Brak dostępnego dna.');
    const blue=new THREE.MeshPhysicalMaterial({color:0x25bafa,roughness:.16,transparent:true,opacity:.62,depthWrite:false,side:THREE.FrontSide});
    const stream=new THREE.MeshStandardMaterial({color:0x49ccff,roughness:.23,transparent:true,opacity:.83});
    const disk=(r,m)=>part(group,new THREE.CylinderGeometry(r,r,.4,32),m);
    const columns=[],map=new Map(cells.map(c=>[c.id,c]));
    for(const c of cells){c.runs=[];c.out=[];c.level=0;}
    // Combine equal horizontal runs into rectangular prisms.
    let prev=new Map();
    for(let z=0;z<H;z++){
      const row=new Map();
      for(let x=0;x<W;){
        const id=ids[z*W+x],c=map.get(id),start=x++;
        if(!c)continue;
        while(x<W&&ids[z*W+x]===id)x++;
        const key=[id,start,x].join(),old=prev.get(key);
        if(old){old.d+=step;row.set(key,old);continue}
        const r={x:ox+(start+x-1)*step/2,z:oz+(z-.5)*step,w:(x-start)*step,d:step,c};
        columns.push(r);row.set(key,r);c.runs.push(r);
      }
      prev=row;
    }
    const pool=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),blue,columns.length);
    pool.frustumCulled=false;group.add(pool);
    const dummy=new THREE.Object3D(),ray=new THREE.Ray(),hit=new THREE.Vector3();
    const p=getBinParams(),jets=[],links=[];
    const jetGeo=new THREE.CylinderGeometry(.8,.85,1,7);
    {
      // Bucket projected triangles by ray coordinate. This avoids scanning
      // the entire perforated shell again for every candidate height.
      const planes=[new Map(),new Map()];
      binBoxGroup.traverse(m=>{
        if(!m.isMesh)return;
        const geo=m.geometry,pos=geo.attributes.position;
        const verts=Array.from({length:pos.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld));
        const get=i=>verts[geo.index?geo.index.getX(i):i];
        for(let i=0;i<(geo.index?.count??pos.count);i+=3){
          const a=get(i),b=get(i+1),c=get(i+2);
          const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y);
          if(hi<=base||lo>bounds.max.y)continue;
          const tri={a,b,c,lo,hi};
          for(let d=0;d<2;d++){
            const axis=d?'z':'x',bucket=planes[d];
            const start=Math.floor(Math.min(a[axis],b[axis],c[axis])/4),end=Math.floor(Math.max(a[axis],b[axis],c[axis])/4);
            for(let k=start;k<=end;k++){
              if(!bucket.has(k))bucket.set(k,[]);
              bucket.get(k).push(tri);
            }
          }
        }
      });
      // Scan gaps between adjacent interior runs in both horizontal axes.
      for(const axis of [0,1]){
        const span=axis?W:H,len=axis?H:W, stride=Math.max(1,Math.ceil(2/step));
        for(let j=1;j<span-1;j+=stride){
          let prev=null,last=0;
          for(let i=1;i<len-1;i++){
            const c=map.get(ids[axis?i*W+j:j*W+i]);if(!c)continue;
            if(prev&&prev!==c&&i-last>1&&(i-last)*step<=p.wall+12){
              const x=ox+(axis?j:last)*step,z=oz+(axis?last:j)*step;
              const dir=new THREE.Vector3(axis?0:1,0,axis?1:0),reach=(i-last)*step;
              const faces=planes[axis?0:1].get(Math.floor((axis?x:z)/4))||[];
              const blocked=y=>{ray.set(new THREE.Vector3(x,base+y,z),dir);return faces.some(t=>base+y>=t.lo&&base+y<=t.hi&&ray.intersectTriangle(t.a,t.b,t.c,false,hit)&&ray.origin.distanceTo(hit)<=reach);};
              const max=Math.min(prev.depth,c.depth)-.5;
              for(let y=.5;y<max;y+=.5){if(blocked(y))continue;let end=y+.5;while(end<max&&!blocked(end))end+=.5;if(end<max)links.push({a:prev,b:c,y,area:(end-y)*stride*step});y=end-.5;}
            }
            prev=c;last=i;
          }
        }
      }
      const directions=[[0,1],[1,0],[-1,0],[0,-1]];
      for(const [dx,dz] of directions){
        let found=0;
        const span=dx?H:W;
        for(let j=1;j<span-1;j+=Math.max(1,Math.ceil(2/step))){
          const len=dx?W:H;
          let x,z,c;
          for(let a=1;a<len-1;a++){
            x=dx?(dx>0?W-1-a:a):j;z=dz?(dz>0?H-1-a:a):j;
            c=map.get(ids[z*W+x]);if(c)break;
          }
          if(!c)continue;
          const sx=ox+x*step,sz=oz+z*step;
          const distance=dx?(dx>0?bounds.max.x-sx:sx-bounds.min.x):(dz>0?bounds.max.z-sz:sz-bounds.min.z);
          if(distance>p.wall+9)continue;
          const reach=distance+3;
          const faces=planes[dx?1:0].get(Math.floor((dx?sz:sx)/4))||[];
          const blocked=(y)=>{
            ray.set(new THREE.Vector3(sx+dx*reach,base+y,sz+dz*reach),new THREE.Vector3(-dx,0,-dz));
            return faces.some(t=>base+y>=t.lo&&base+y<=t.hi&&ray.intersectTriangle(t.a,t.b,t.c,false,hit)&&ray.origin.distanceTo(hit)<reach+.4);};
          for(let y=1;y<c.depth-.5;y+=.5){
            if(blocked(y))continue;
            let end=y+.5;while(end<c.depth-.5&&!blocked(end))end+=.5;
            if(end>=c.depth-.5){y=end-.5;continue;}
            const height=end-y, radius=Math.max(.65,Math.min(5,height*.42));
            const parts=new THREE.InstancedMesh(jetGeo,stream,14);
            parts.frustumCulled=false;group.add(parts);
            const puddle=disk(1,blue),jet={sx,sz,dx,dz,y:y+height*.4,c,parts,puddle,radius,area:height*Math.max(2,Math.ceil(2/step)*step)};
            jets.push(jet);c.out.push(jet);found++;y=end-.5;
          }
        }
      }
    }

    // Empty projected pixels enclosed by a cavity are floor apertures.
    for(const c of cells){let holes=0;const stride=Math.max(1,Math.ceil(2/step));
      for(let z=c.start;z<=c.end;z+=stride)for(let x=c.left;x<=c.right;x+=stride){
        const k=z*W+x;if(top[k]>-999||ids[k])continue;
        const sees=(dx,dz)=>{for(let a=1;a<=Math.max(W,H);a++){const xx=x+dx*a,zz=z+dz*a;if(xx<0||xx>=W||zz<0||zz>=H)return false;const n=zz*W+xx;if(ids[n])return ids[n]===c.id;if(top[n]>base+.1)return false;}return false;};
        if(!((sees(1,0)&&sees(-1,0))||(sees(0,1)&&sees(0,-1))))continue;
        holes++;const parts=new THREE.InstancedMesh(jetGeo,stream,14);parts.frustumCulled=false;group.add(parts);jets.push({sx:ox+x*step,sz:oz+z*step,dx:0,dz:0,y:0,c,parts,puddle:disk(1,blue),radius:Math.max(.8,stride*step*.6),floor:true});
      }c.floorArea=holes*step*step*stride*stride;
    }
    const faucets=cells;
    for(const c of faucets){
      const r=c.runs.reduce((a,b)=>a.w*a.d>b.w*b.d?a:b);
      const midX=ox+(c.left+c.right)*step/2,midZ=oz+(c.start+c.end)*step/2;
      const best=c.runs.reduce((a,b)=>Math.hypot(a.x-midX,a.z+a.d/2-midZ)<Math.hypot(b.x-midX,b.z+b.d/2-midZ)?a:b,r);
      c.jet=part(group,new THREE.CylinderGeometry(1.05,1.7,1,12),stream);
      c.jet.position.set(best.x,0,best.z+best.d/2);
      c.ripple=part(group,new THREE.TorusGeometry(1,.08,6,36),stream);c.ripple.rotation.x=Math.PI/2;
    }
    // Shared shallow puddle: accumulated discharged volume drives a spreading irregular outline.
    const groundY=bounds.min.y-.12, cx=(bounds.min.x+bounds.max.x)/2, cz=(bounds.min.z+bounds.max.z)/2;
    const puddleGeo=new THREE.BufferGeometry(), N=96, vertices=new Float32Array((N+1)*3), indices=[];
    for(let i=1;i<=N;i++)indices.push(0,i,i===N?1:i+1);
    puddleGeo.setAttribute('position',new THREE.BufferAttribute(vertices,3));puddleGeo.setIndex(indices);
    const puddleMat=new THREE.MeshPhysicalMaterial({color:0x55bdf2,transparent:true,opacity:.43,roughness:.19,depthWrite:false,side:THREE.DoubleSide});
    const sharedPuddle=part(group,puddleGeo,puddleMat);sharedPuddle.frustumCulled=false;sharedPuddle.visible=false;
    let discharged=0, spread=0;
    for(const e of jets){e.puddle.visible=false;e.puddle.material=stream;}
    const source=bounds.max.y+35;
    let time=0,pourUntil=5.5;
    el("sf-more").disabled=false;more=()=>{pourUntil=time+3;effect=update;last=0;el("fill-pause").hidden=false;};
    frame(group,false);
    binCamera.position.sub(binControls.target).multiplyScalar(1.19).add(binControls.target);binControls.update();
    function update(dt){
      time+=dt;
      let active=0,wet=false;
      for(const c of faucets){
        const on=time<pourUntil&&c.level<c.depth-.4;
        if(on)c.level=Math.min(c.depth-.35,c.level+dt*Math.max(35,c.depth*1.8));
        const first=Math.min(...c.out.map(e=>e.y));
        const area=Math.max(1,c.area*step*step);let flow=c.floorArea*.62*Math.sqrt(19620*Math.max(0,c.level));for(const e of c.out)flow+=.62*e.area*Math.sqrt(19620*Math.max(0,c.level-e.y));const drained=Math.min(c.level*area,dt*3*flow);discharged+=drained;c.level=Math.max(0,c.level-drained/area);
        const h=base+c.level;
        c.jet.visible=c.ripple.visible=on;
        c.jet.position.y=(source+h)/2;c.jet.scale.y=source-h;
        c.ripple.position.set(c.jet.position.x,h+.22,c.jet.position.z);
        c.ripple.scale.setScalar(Math.min(5,(c.right-c.left)*.12)*(time*2%1));
        wet=wet||on||c.level>first+.01||(c.floorArea>0&&c.level>.01);
      }
      for(const e of links){const a=e.a,b=e.b,delta=Math.max(0,a.level-e.y)-Math.max(0,b.level-e.y);if(Math.abs(delta)<.01)continue;const from=delta>0?a:b,to=delta>0?b:a,fa=from.area*step*step,ta=to.area*step*step;const v=Math.min(dt*.62*e.area*Math.sqrt(19620*Math.abs(delta)),Math.max(0,from.level-e.y)*fa,Math.abs(delta)/(1/fa+1/ta),Math.max(0,to.depth-to.level)*ta);from.level-=v/fa;to.level+=v/ta;if(v>.001)wet=true;}
      if(discharged>0){
        sharedPuddle.visible=true;
        const target=Math.min(105,Math.sqrt(discharged/Math.PI/1.1));spread=Math.min(target,spread+dt*95);
        const rx=(bounds.max.x-bounds.min.x)*.5+spread,rz=(bounds.max.z-bounds.min.z)*.5+spread;
        vertices.set([cx,groundY,cz],0);
        for(let i=0;i<N;i++){const t=i*2*Math.PI/N,k=1+.075*Math.sin(3*t+.4)+.045*Math.cos(7*t)+.025*Math.sin(11*t);vertices.set([cx+rx*k*Math.cos(t),groundY,cz+rz*k*Math.sin(t)],(i+1)*3);}
        puddleGeo.attributes.position.needsUpdate=true;puddleGeo.computeVertexNormals();
      }
      columns.forEach((r,i)=>{
        dummy.position.set(r.x,base+r.c.level/2,r.z+r.d/2);dummy.scale.set(r.w,r.c.level,r.d);
        dummy.updateMatrix();pool.setMatrixAt(i,dummy.matrix);
      });pool.instanceMatrix.needsUpdate=true;
      for(const e of jets){
        const h=e.c.level-e.y,span=Math.max(7,Math.min(65,Math.sqrt(Math.max(0,h))*10));
        if(h>0)active++;
        e.parts.visible=h>0;
        if(h>0){
          const up=new THREE.Vector3(0,1,0),diff=new THREE.Vector3(),piece=new THREE.Object3D();
          const point=u=>e.floor?new THREE.Vector3(e.sx,base-(base-groundY)*u,e.sz):new THREE.Vector3(e.sx+e.dx*(p.wall+span*u),base+e.y-(base+e.y-groundY)*u*u,e.sz+e.dz*(p.wall+span*u));
          let a=point(0);
          for(let j=0;j<14;j++){
            const b=point((j+1)/14);diff.subVectors(b,a);
            piece.position.lerpVectors(a,b,.5);piece.scale.y=diff.length()+.12;
            piece.scale.x=piece.scale.z=(e.radius/.8)*(1-j/28)*(.92+.08*Math.sin(2*j-15*time));
            piece.quaternion.setFromUnitVectors(up,diff.normalize());piece.updateMatrix();
            e.parts.setMatrixAt(j,piece.matrix);a=b;
          }
          e.parts.instanceMatrix.needsUpdate=true;
        }
        e.puddle.visible=h>0;
        if(h>0){e.puddle.position.set(e.sx+e.dx*(p.wall+span),groundY+.24,e.sz+e.dz*(p.wall+span));const r=1+(time*5%1)*3;e.puddle.scale.set(r,.15,r);}

      }
      status((time<pourUntil&&wet?'Nalewanie':wet?'Odpływ':'Koniec nalewania')+' · '+faucets.length+'/'+cells.length+' komór · '+(jets.length?'strumienie wypływu '+active+' / '+jets.length:'bez wykrytego wypływu bocznego'));
      if(!wet&&time>=pourUntil){effect=null;el('fill-pause').hidden=true;}
    }
    effect=update;update(0);
  }
  function select(k){
    clear();kit=k;
    document.querySelectorAll('[data-kit]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kit===k)));
    nextVariant=0;el('sf-more').hidden=true;
    el('sf-spec').textContent={
      office:'Ołówki, długopisy i markery do wysokich komór. Gumka, temperówka i etui AirPods Pro 2 do niższych.',
      kitchen:'Widelec, nóż stołowy, łyżka i łyżeczka. W płytkich szufladach sztućce leżą.',
      tools:'Wkrętaki, kombinerki, suwmiarka i linijka. Dobór zależy od miejsca w każdej komorze.',
      loose:'Kulki, drażetki, nakrętki i śruby – osobne komory. Start około 90% wysokości. Dosypywanie warstwowe.'
    }[k];
  }
  async function start(mode=kit){
    clear('Dopasowywanie do komór…');const id=token;
    try{
      if(!binRenderer||!binBoxGroup||!binScene)throw Error('Wypełnienie wymaga działającego podglądu WebGL.');
      if(getBinParams().hasLid&&binViewMode==='fitted')throw Error('Rozłóż pokrywkę przed symulacją.');
      kind=mode;
      bounds=new THREE.Box3().setFromObject(binBoxGroup);
      if(bounds.isEmpty())throw Error('Brak geometrii pojemnika.');
      group=new THREE.Group();group.name='visual-only-fill';binScene.add(group);
      if(kind==='loose'){fillLoose();return}
      if(kind==='water'){
        el('fill-pause').hidden=false;
        water();
        return;
      }
      R=await load();if(id!==token)return;
      world=new R.World({x:0,y:-9810*scale,z:0});world.timestep=1/60;
      world.numSolverIterations=6;
      binBoxGroup.traverse(o=>{if(o.isMesh)addMeshCollider(o)});
      const ground=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,(bounds.min.y-2)*scale,0));world.createCollider(R.ColliderDesc.cuboid(2000*scale,2*scale,2000*scale).setFriction(.85),ground);
      arrange(kind==='office'?28:kind==='kitchen'?24:21);el('fill-pause').hidden=false;
    }catch(e){if(id===token)clear(e.message,true);console.warn('Fill preview',e);}
  }
  function tick(now){
    if((!world&&!effect)||paused||(idle&&!effect))return;
    const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
    try{
      if(effect){effect(dt);return}
      acc+=dt;
      while(acc>=1/60){world.step();acc-=1/60;elapsed+=1/60}
      for(let i=bodies.length-1;i>=0;i--){
        const {body,obj,base,points}=bodies[i],p=body.translation(),q=body.rotation();
        if(p.y/scale<bounds.min.y-120){
          world.removeRigidBody(body);obj.removeFromParent();disposeObjectTree(obj);bodies.splice(i,1);lost++;continue;
        }
        obj.position.set(p.x/scale,p.y/scale,p.z/scale);obj.quaternion.set(q.x,q.y,q.z,q.w);
        // Keep sub-millimetre solver penetration from showing through a thin bottom.
        if(body.bodyType()===R.RigidBodyType.Dynamic&&!body.isSleeping()&&obj.position.y>=base){
          const a=2*(q.x*q.y+q.w*q.z),b=1-2*(q.x*q.x+q.z*q.z),c=2*(q.y*q.z-q.x*q.w);
          let low=Infinity;
          for(let j=0;j<points.length;j+=3)low=Math.min(low,a*points[j]+b*points[j+1]+c*points[j+2]);
          const correction=base+.045-obj.position.y-low/scale;
          if(correction>0&&correction<1.6)obj.position.y+=correction;
        }
      }
      if(elapsed>5||(elapsed>.5&&bodies.every(a=>a.body.bodyType()===R.RigidBodyType.Fixed||a.body.isSleeping()))){
        for(const a of bodies){if(a.body.bodyType()===R.RigidBodyType.Dynamic){const v=a.body.linvel();if(!a.body.isSleeping()&&Math.hypot(v.x,v.y,v.z)>.15&&elapsed<9){continue;}a.body.setLinvel({x:0,y:0,z:0},false);a.body.setAngvel({x:0,y:0,z:0},false);a.body.setBodyType(R.RigidBodyType.Fixed,false);}}
        bodies=bodies.filter(a=>!a.removed);status(lost?'Pozostało w scenie '+bodies.length+' szt. · poza pojemnikiem '+lost:report);
        idle=bodies.every(a=>a.body.bodyType()===R.RigidBodyType.Fixed);el('fill-pause').hidden=idle;
      }
    }catch(e){clear('Symulacja zatrzymana. '+e.message,true);console.warn(e)}
  }
  document.querySelectorAll('[data-kit]').forEach(b=>b.onclick=()=>select(b.dataset.kit));
  el('fill-start').onclick=()=>{variant=kit==='water'?0:nextVariant; if(kit!=='water')nextVariant=(nextVariant+1)%3;return start();};
  el('fill-clear').onclick=()=>{nextVariant=0;clear();};
  el('sf-more').onclick=()=>{try{more?.()}catch(e){clear(e.message)}};
  el('fill-pause').onclick=()=>{
    paused=!paused;last=0;el('fill-pause').textContent=paused?'Wznów':'Pauza';
  };
  select('office');
  return {clear:()=>{nextVariant=0;clear();},tick};
})();

window.spFillReset=()=>fillPreview.clear();
window.spFillTick=now=>fillPreview.tick(now);
