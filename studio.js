// Shared rendering utilities. Gameplay time and input stay in Kit.
import * as T from 'three';
export const V=T.Vector3, TAU=Math.PI*2, clamp=T.MathUtils.clamp;
export const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const loader=new T.TextureLoader(),cache=new Map();
let anisotropy=2;
export function tex(name,linear=false) {
  if(cache.has(name))return cache.get(name);
  // A 1px fallback keeps the model visible while a texture loads or if it fails.
  const rgb=name.endsWith('-n')?[128,128,255]:['net','crack','skyline','rust','port'].includes(name)?[0,0,0]:['moon','clouds','foam','streak'].includes(name)?[0,0,0]:[255,255,255];
  const map=new T.DataTexture(new Uint8Array([...rgb,['net','crack','skyline','rust','port'].includes(name)?0:255]),1,1);
  map.flipY=true;map.colorSpace=linear?T.NoColorSpace:T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.anisotropy=anisotropy;map.needsUpdate=true;
  cache.set(name,map);
  loader.load('./assets/'+name+'.webp',loaded=>{
    // Switch to the browser's image upload path without replacing shader uniforms.
    map.isDataTexture=false; map.image=loaded.image;map.needsUpdate=true;
  },undefined,()=>{});
  return map;
}
export function mat(color,options={}){return new T.MeshStandardMaterial({color,roughness:.69,...options})}
export function surface(name,color=0xffffff,bump=0,options={}){
  const properties={map:tex(name),...options};
  if(bump){properties.normalMap=tex(name+'-n',true);properties.normalScale=new T.Vector2(bump,bump);properties.roughnessMap=tex(name+'-r',true)}
  return mat(color,properties);
}
export const flat=(color,options={})=>new T.MeshBasicMaterial({color,...options});
export function part(parent,geometry,material,x=0,y=0,z=0){
  const m=new T.Mesh(geometry,material);m.position.set(x,y,z);m.castShadow=m.receiveShadow=!material.transparent;
  parent.add(m);return m;
}
const cube=new T.BoxGeometry(),globe=new T.SphereGeometry(1,20,12),bar=new T.CylinderGeometry(1,1,1,8);
export function box(parent,material,w,h,d,x=0,y=0,z=0){
  const o=part(parent,cube,material,x,y,z);o.scale.set(w,h,d);return o;
}
export function oval(parent,material,w,h,d,x=0,y=0,z=0){
  const o=part(parent,globe,material,x,y,z);o.scale.set(w,h,d);return o;
}
export function rod(parent,material,a,b,r=.04){
  const start=new V(...a),end=new V(...b),o=part(parent,bar,material);
  o.position.lerpVectors(start,end,.5);o.scale.set(r,start.distanceTo(end),r);
  o.quaternion.setFromUnitVectors(new V(0,1,0),end.sub(start).normalize());return o;
}
// Bake static detail once. One GPU draw per material regardless of the part count.
export function bake(group,solid=false){
  group.updateMatrixWorld(true);
  const inverse=group.matrixWorld.clone().invert(),groups=new Map();
  group.traverse(o=>{
    if(!o.isMesh)return;
    const key=solid?'solid':o.material;
    if(!groups.has(key))groups.set(key,{position:[],normal:[],uv:[],color:[]});
    const data=groups.get(key),g=o.geometry,ix=g.index;
    const tx=inverse.clone().multiply(o.matrixWorld),nr=new T.Matrix3().getNormalMatrix(tx),v=new V();
    for(let i=0;i<(ix?ix.count:g.attributes.position.count);i++){
      const j=ix?ix.getX(i):i;
      v.fromBufferAttribute(g.attributes.position,j).applyMatrix4(tx);data.position.push(v.x,v.y,v.z);
      v.fromBufferAttribute(g.attributes.normal,j).applyMatrix3(nr).normalize();data.normal.push(v.x,v.y,v.z);
      const u=g.attributes.uv;data.uv.push(u?u.getX(j):0,u?u.getY(j):0);
      if(solid){const c=o.material.color;data.color.push(c.r,c.g,c.b)}
    }
  });
  group.clear();
  for(const [key,d] of groups){
    const geo=new T.BufferGeometry();
    for(const [n,values] of Object.entries(d))if(values.length)geo.setAttribute(n,new T.Float32BufferAttribute(values,n==='uv'?2:3));
    part(group,geo,solid?mat(0xffffff,{vertexColors:true}):key);
  }
  return group;
}
let bloom;
export function glow(parent,color,size,power,x=0,y=0,z=0){
  if(!bloom){
    const bytes=new Uint8Array(64*64*4);
    for(let i=0;i<4096;i++){
      const r=Math.hypot((i%64-31.5)/32,((i>>6)-31.5)/32);
      bytes.set([255,255,255,Math.round(255*Math.pow(Math.max(0,1-r),2.8))],i*4);
    }
    bloom=new T.DataTexture(bytes,64,64);bloom.magFilter=T.LinearFilter;bloom.needsUpdate=true;
  }
  const s=new T.Sprite(new T.SpriteMaterial({map:bloom,color,opacity:power,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
  s.scale.set(size,size,1);s.position.set(x,y,z);parent.add(s);return s;
}
export function studio(k,sky,ground,exposure=1.08){
  const {r,scene}=k;
  r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=exposure;
  anisotropy=Math.min(8,r.capabilities.getMaxAnisotropy());
  const pixels=new Uint8Array(128*64*4),upper=new T.Color(sky),lower=new T.Color(ground);
  for(let i=0;i<128*64;i++){
    const y=(i>>7)/63,x=(i%128)/127;
    const c=lower.clone().lerp(upper,clamp((y-.35)*5,0,1)).lerp(new T.Color(0xffffff),.55*Math.exp(-((x-.7)**2*180+(y-.68)**2*80)));
    pixels.set([Math.round(c.r*255),Math.round(c.g*255),Math.round(c.b*255),255],i*4);
  }
  const skyMap=new T.DataTexture(pixels,128,64);
  skyMap.mapping=T.EquirectangularReflectionMapping;skyMap.magFilter=skyMap.minFilter=T.LinearFilter;skyMap.needsUpdate=true;
  scene.environment=skyMap;scene.environmentIntensity=.46;
  let sum=0,count=0,tier=0,skip=48;
  k.quality=dt=>{
    if(skip-->0||!dt||document.hidden)return;
    sum+=dt;if(++count<90)return;
    if(sum/count>(tier===0?.022:.030)&&tier<2){
      tier++;r.setPixelRatio(Math.min(devicePixelRatio,tier===1?1:.77));r.setSize(innerWidth,innerHeight);
      if(tier===2)r.shadowMap.enabled=false;
      skip=60;
    }
    k.detail=tier;sum=count=0;
  };
  k.detail=0;
}
// All transient shards and flecks share one draw and a fixed amount of memory.
export function sparks(scene,max=144,material=flat(0xffffff),geometry=new T.OctahedronGeometry(1)){
  const pool=Array.from({length:max},()=>({v:new V(),p:new V(),age:0,life:0,size:0,c:new T.Color()}));
  const mesh=new T.InstancedMesh(geometry,material,max),dummy=new T.Object3D();
  mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);let index=0;
  function emit(at,color,n,size=.1,speed=4,life=.6){
    for(let i=0;i<(reduce.matches?Math.min(4,n):n);i++){
      const p=pool[index++%max],a=index*2.39996,j=.24+.76*((index*37)%101)/100;
      p.v.set(Math.sin(a)*j,.5+j,Math.cos(a)*j).multiplyScalar(speed);p.p.copy(at);
      p.life=p.age=life*(.5+j*.5);p.size=size*(.6+.6*j);p.c.set(color);
    }
  }
  function move(dt,g=15){
    let i=0;
    for(const p of pool)if(p.age>0){
      p.age=Math.max(0,p.age-dt);p.v.y-=dt*g;p.p.addScaledVector(p.v,dt);
      dummy.position.copy(p.p);dummy.rotation.set(p.age*7,i,p.age*5);dummy.scale.setScalar(p.size*Math.sqrt(p.age/p.life));dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i++,p.c);
    }
    mesh.count=i;if(i){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true}
  }
  return {emit,move};
}

