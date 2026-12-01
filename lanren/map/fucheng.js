// Photo-derived additions in the existing atelier and campus anchor frames.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function addTeachingGallery(model) {
  const pieces = new Map();
  const cube = new THREE.BoxGeometry(1,1,1);
  const transform = new THREE.Object3D();
  function box(color,x,y,z,w,h,d) {
    if (!pieces.has(color)) pieces.set(color,[]);
    transform.position.set(x,y,z); transform.scale.set(w,h,d); transform.updateMatrix();
    pieces.get(color).push(transform.matrix.clone());
  }
  const plaster=0xc9cccd, stone=0x626562, coping=0xe3e3dd, metal=0x899395;
  const floor=n=>1.05+(n===0?0:4+(n-1)*3.39);
  for(const side of [-1,1]){
    const lo=side<0?-48:16.5, hi=side<0?-16.5:48;
    const axis=side*25.2, edge=13.60, wall=10.60;
    // Keep the master model's bridge threshold and floor slabs open at their junction.
    for(const [a,b] of [[lo,axis-2.70],[axis+2.70,hi]]){
      const width=b-a, bays=Math.ceil(width/5.25);
      for(let n=0;n<=6;n++){
        const y=floor(n);
        box(coping,(a+b)/2,y-.09,(wall+edge)/2,width,.18,edge-wall+.28);
        if(n===6)continue;
        if(n>0){
          box(plaster,(a+b)/2,y+.45,edge,width,.90,.22);
          // Raised pale coping catches sunlight above the recessed grey parapet.
          box(coping,(a+b)/2,y+.925,edge,width,.055,.29);
          box(metal,(a+b)/2,y+1.09,edge,width,.045,.045);
        }
        for(let i=0;i<=bays;i++){
          const x=a+.17+i*(width-.34)/bays, h=floor(n+1)-y;
          box(n<2?stone:coping,x,y+h/2,edge,n<2?.49:.32,h,n<2?.55:.38);
          if(i<bays&&n>0)box(metal,x+width/bays/2,y+1.0,edge,.035,.18,.035);
        }
        if(n===1){
          // The 2013 courtyard photograph shows a projecting dark cornice
          // and a narrower shadow line at the heads of the stone piers.
          const beamTop=floor(2);
          box(stone,(a+b)/2,beamTop-.31,edge,width,.59,.64);
          box(0x515454,(a+b)/2,beamTop-.035,edge,width,.11,.84);
          for(let i=0;i<=bays;i++){
            const x=a+.17+i*(width-.34)/bays;
            box(stone,x,beamTop-.67,edge,.64,.17,.67);
          }
        }
      }
    }
  }
  // Lamps and stone benches follow the two existing links in the atelier frame.
  for(const x of [-25.2,25.2]){
    for(let bay=0;bay<6;bay++){
      const z=10.6+(bay+.5)*(44-10.6)/6;
      box(metal,x,4.82,z,.18,.08,1.19);
      box(0xe9e6d7,x,4.77,z,.14,.03,1.10);
      if(bay===0||bay===5)continue;
      for(const side of [-1,1]){
        const bx=x+side*2.34;
        box(stone,bx,.68,z,.40,.11,2.75);
        for(const dz of [-.9,.9])box(plaster,bx,.42,z+dz,.30,.44,.24);
      }
    }
  }
  for(const [color,matrices] of pieces){
    const mesh=new THREE.InstancedMesh(cube,new THREE.MeshStandardMaterial({color,roughness:.82}),matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.material.name='Yihao gallery '+color.toString(16);
    mesh.name='Yihao rear gallery';mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();model.add(mesh);
  }
}

export async function loadFuchengDetails(entries,geo,extra,hulls,decks){
  const loader=new GLTFLoader();
  const ids=['fengqitang','fengqitang_ting','corr_sci2','corr_big'];
  const yihao=entries.find(e=>e.building.id==='yihao');
  const atelier=yihao?.root.getObjectByName('ATELIER_yihao');
  if(atelier){
    try{
      const bust=(await loader.loadAsync(new URL('../../twin/assets/fucheng/gallery-sculpture.glb',import.meta.url).href)).scene;
      bust.position.set(-21.65,.20,26.2);bust.rotation.y=-Math.PI/2;atelier.add(bust);
    }catch(error){console.warn('Gallery sculpture unavailable',error);}
  }
  await Promise.all(ids.map(async id=>{
    const feature=geo.features.find(f=>f.id===id);
    const entry=entries.find(e=>e.building.id===id);
    if(!feature||entry?.root.userData.haizTwinSuppressed)return;
    try{
      const model=(await loader.loadAsync(new URL('../../twin/assets/fucheng/'+id+'.glb',import.meta.url).href)).scene;
      model.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
      if(entry){entry.root.clear();entry.root.add(model);}
      else {model.position.set(feature.cx,geo.frame.ground+.02,feature.cz);model.rotation.y=feature.rot;extra.add(model);}
      if(id==='fengqitang'){
        const c=Math.cos(feature.rot),s=Math.sin(feature.rot);
        const rect=(x,z,hw,hd)=>({id,cx:feature.cx+x*c+z*s,cz:feature.cz-x*s+z*c,hw,hd,rot:feature.rot,c,s});
        decks.push({...rect(0,12.45,11.4,6.05),y:geo.frame.ground+.56});
        for(const x of [-8.85,8.85])hulls.push(rect(x,12.45,.14,3.45));
        hulls.push(rect(0,9,8.85,.14));
        for(const x of [-4.95,4.95])hulls.push(rect(x,15.90,3.88,.14));
      }
    }catch(error){console.warn('Fucheng detail unavailable',id,error);}
  }));
}
