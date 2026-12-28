// Keeps the room running smoothly on phones and slower PCs, without changing how it looks.
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// A lamp that can't reach a spot skips the expensive part of the light math there. Same picture, far less work with thirty lights.
// Call this before anything is drawn.
export function skipFarLights(THREE){
 const C=THREE.ShaderChunk,k='lights_fragment_begin',call='RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
 C[k]=C[k].split(call).join('if ( directLight.visible ) { '+call+' }')}

// `alone` = things that move by themselves all the time; they are drawn on their own and never trigger new shadows
export function makeSmooth({THREE,renderer,scene,camera,composer,rays,alone,tweens,resize}){
 const HID=1,solo=new Set();for(const o of alone)o?.traverse(m=>solo.add(m));rays.forEach(r=>r.layers.enable(HID));

 // 1. a box is drawn side by side, six times; put the sides that share a material together and draw them at once
 const joinSides=m=>{const g=m.geometry,G=g.groups,ix=g.index;if(!ix||G.length<2)return;const by=new Map();for(const q of G){const t=m.material[q.materialIndex];if(!t)return;by.has(t)?by.get(t).push(q):by.set(t,[q])}if(by.size===G.length)return;
  const out=new ix.array.constructor(ix.count),n=g.clone();n.clearGroups();let at=0;for(const L of by.values()){const s=at;for(const q of L){out.set(ix.array.subarray(q.start,q.start+q.count),at);at+=q.count}n.addGroup(s,at-s,L[0].materialIndex)}
  if(at!==ix.count)return;n.setIndex(new THREE.BufferAttribute(out,1));m.geometry=n};

 // 2. things that stand still and share a material are drawn as one. The real ones stay in the scene on a layer the camera
 //    doesn't draw, so clicking still finds them. The moment one moves, hides or changes, its bunch is taken apart again.
 let bunches=new Set();const mine=new Map(),up=new Map();
 const shown=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true};
 const fits=m=>{if(!m.isMesh||m.isInstancedMesh||m.isSkinnedMesh||solo.has(m)||m.userData.bunch||m.layers.mask!==1||m.renderOrder||!m.geometry.index||m.geometry.morphAttributes.position||m.matrixWorld.determinant()<=0||!shown(m))return false;
  const a=m.geometry.attributes;return Object.keys(a).every(k=>k==='position'||k==='normal'||k==='uv')&&a.normal&&a.uv&&[].concat(m.material).every(t=>!t.transparent)};
 const parts=m=>Array.isArray(m.material)?m.geometry.groups.map(q=>[m.material[q.materialIndex],q.start,q.count]):[[m.material,0,m.geometry.index.count]];
 const piece=(m,start,count)=>{const g=m.geometry,ix=g.index,to=new Map(),idx=new Uint32Array(count);for(let i=0;i<count;i++){const v=ix.getX(start+i);let n=to.get(v);if(n===undefined)to.set(v,n=to.size);idx[i]=n}
  const o=new THREE.BufferGeometry();for(const k of ['position','normal','uv']){const a=g.attributes[k],s=a.itemSize,d=new Float32Array(to.size*s);for(const [v,n] of to)for(let c=0;c<s;c++)d[n*s+c]=a.getComponent(v,c);o.setAttribute(k,new THREE.BufferAttribute(d,s))}
  o.setIndex(new THREE.BufferAttribute(idx,1));return o.applyMatrix4(m.matrixWorld)};
 function bunch(list){const by=new Map();for(const m of list){if(!fits(m))continue;const back=m.matrixWorld.elements[14]>.3;for(const [t,s,n] of parts(m)){const k=t.uuid+m.castShadow+m.receiveShadow+back;if(!by.has(k))by.set(k,{t,of:[]});by.get(k).of.push([m,s,n])}}
  // only worth it for things that share with something else
  const gain=new Set();for(const b of by.values())if(b.of.length>1)b.of.forEach(p=>gain.add(p[0]));
  for(const b of by.values()){const of=b.of.filter(p=>gain.has(p[0]));if(!of.length)continue;const g=mergeGeometries(of.map(p=>piece(...p)));const f=of[0][0],o=new THREE.Mesh(g,b.t);o.castShadow=f.castShadow;o.receiveShadow=f.receiveShadow;o.matrixAutoUpdate=false;o.raycast=()=>{};o.userData.bunch=o.userData.noCollide=true;scene.add(o);
   const B={o,of:new Set(of.map(p=>p[0]))};bunches.add(B);for(const m of B.of)(mine.get(m)||mine.set(m,new Set()).get(m)).add(B)}
  for(const m of gain){m.layers.set(HID);m.userData.was={e:m.matrixWorld.elements.slice(),t:m.material,g:m.geometry,v:m.geometry.attributes.position.version};for(let p=m;p&&p!==scene;p=p.parent)if(!up.has(p))up.set(p,p.parent)}}
 const same=(a,b)=>{for(let i=0;i<16;i++)if(Math.abs(a[i]-b[i])>1e-5)return false;return true};
 let loose=new Set(),looseAt=0;
 function apart(m){solo.add(m);const Q=[m];while(Q.length){const q=Q.pop();if(!mine.has(q))continue;const Bs=mine.get(q);mine.delete(q);q.layers.set(0);loose.add(q);for(const B of Bs)if(bunches.delete(B)){scene.remove(B.o);B.o.geometry.dispose();Q.push(...B.of)}}}
 function watch(now){let moved=null;for(const [p,q] of up)if(!p.visible||p.parent!==q){up.delete(p);p.traverse(m=>{if(mine.has(m))(moved||=[]).push(m)})}
  for(const m of mine.keys()){const w=m.userData.was;if(m.material!==w.t||m.geometry!==w.g||m.geometry.attributes.position.version!==w.v||!same(m.matrixWorld.elements,w.e))(moved||=[]).push(m)}
  if(moved){moved.forEach(apart);looseAt=now+1500}
  else if(loose.size&&now>looseAt&&!tweens.size){const L=[...loose];loose.clear();bunch(L)}}

 // 3. shadows are only drawn again when something that throws one has moved
 let throwers=null,stale=true,had=0;const v3=new THREE.Vector3();renderer.shadowMap.autoUpdate=false;
 const look=()=>{throwers=[];scene.traverse(o=>{if(o.isMesh&&o.castShadow&&!solo2.has(o)&&!o.userData.bunch){if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();if(o.geometry.boundingSphere.radius*o.getWorldScale(v3).x>.012)throwers.push([o,o.matrixWorld.elements.slice(),shown(o)])}})};
 const solo2=new Set(solo);
 const redraw=()=>{stale=true};addEventListener('click',()=>{throwers=null;setTimeout(redraw,60)},true);
 function shadows(){if(tweens.size!==had){throwers=null;had=tweens.size;stale=true}if(!throwers)look();
  for(const t of throwers){const o=t[0];if(!same(o.matrixWorld.elements,t[1])||shown(o)!==t[2]){stale=true;t[1]=o.matrixWorld.elements.slice();t[2]=shown(o)}}
  if(stale){renderer.shadowMap.needsUpdate=true;stale=false}}

 // which sharpness suited this device last time
 const recall=()=>{try{return localStorage.getItem('locker-sharp2')}catch{return null}};
 // 4. if the picture still can't keep up, draw it a little less sharp; go back up when there is room again,
 //    all the way, and try again later if it was too soon. A PC needs a few seconds of slow frames first and never gets really blurry
 const touch=matchMedia('(pointer:coarse)').matches,TOP=Math.min(devicePixelRatio||1,touch?1.5:1.75),STEPS=touch?[1,.85,.7,.58,.48]:[1,.85,.7];let step=Math.max(0,Math.min(STEPS.length-1,+(recall()??(touch?1:0))||0)),last=0,times=[],calm=0,trial=null,stuck=0,rest=0,slow=0,gap=1e4,upAt=0;
 const keep=()=>{try{localStorage.setItem('locker-sharp2',touch?step:Math.min(step,1))}catch{}};
 const setStep=n=>{step=n;renderer.setPixelRatio(TOP*STEPS[n]);composer.setPixelRatio(TOP*STEPS[n]);resize();times=[];rest=last+400};
 renderer.setPixelRatio(TOP*STEPS[step]);composer.setPixelRatio(TOP*STEPS[step]);
 function pace(now){if(!last)rest=now+600;const d=now-last;last=now;if(d>250||now<rest||document.hidden||(!touch&&!document.hasFocus())){if(d>250)times=[];return} /* behind a game or another window, slow frames say nothing about this room */ times.push(d);if(times.length<30)return;
  const t=times.sort((a,b)=>a-b)[18];times=[];
  if(trial){const b=trial;trial=null;if(b.up){if(t>19.5){gap=Math.min(gap*2,3e5);upAt=now+gap;setStep(b.from);return}keep()}else if(t>b.t*.93){stuck=now+12e4;setStep(b.from);keep();return}else keep()} // no faster: the picture size wasn't the brake (a battery saver, say), so keep it sharp
  if(t>19.5){calm=0;if(++slow>=(touch?1:4)&&now>stuck&&step<STEPS.length-1){slow=0;trial={t,from:step};setStep(Math.min(STEPS.length-1,step+(t>36?2:1)))}}
  else{slow=0;if(step&&now>upAt&&++calm>6){calm=0;trial={up:true,from:step};setStep(step-1)}}}

 return{
  start(){scene.updateMatrixWorld(true);const all=[];scene.traverse(m=>{if(m.isMesh&&Array.isArray(m.material)&&m.geometry.type==='BoxGeometry')joinSides(m);if(m.isMesh)all.push(m)});bunch(all)},
  // Everything a phone would otherwise trip over the first time you turn round: finish the materials, hand every picture to the
  // graphics chip and draw the whole room once, all while the loading text is still up
  async ready(say){const wait=ms=>new Promise(r=>setTimeout(r,ms)),limit=(p,ms)=>Promise.race([p.catch?.(()=>{})||p,wait(ms)]);
   scene.updateMatrixWorld(true);say(.1);
   try{renderer.setRenderTarget(composer.renderTarget1);const p=renderer.compileAsync(scene,camera);renderer.setRenderTarget(null);await limit(p,8000)}catch(e){renderer.setRenderTarget(null);console.warn(e)}say(.4);
   const T=new Set();scene.traverse(o=>{for(const m of [].concat(o.material||[]))for(const k in m)if(m[k]?.isTexture&&m[k].version>0&&m[k].image&&m[k].image.width&&m[k].image.complete!==false)T.add(m[k])});
   let t=performance.now(),n=0;for(const x of T){renderer.initTexture(x);n++;if(performance.now()-t>14){say(.4+.35*n/T.size);await wait(0);t=performance.now()}}
   const R=new THREE.WebGLRenderTarget(192,192),c=new THREE.PerspectiveCamera(100,1,.03,40),px=new Uint8Array(4);c.position.set(0,1.3,.3);renderer.shadowMap.needsUpdate=true;
   for(let i=0;i<4;i++){c.rotation.set(-.15,i*Math.PI/2,0,'YXZ');renderer.setRenderTarget(R);renderer.render(scene,c);renderer.readRenderTargetPixels(R,0,0,1,1,px);renderer.setRenderTarget(null);say(.75+.06*(i+1));await wait(0)}
   R.dispose()},
  before(now){watch(now);shadows()},pace,redraw,
  // too soon for this screen? 120 Hz phones only get warm from it
  skip:now=>touch&&now-last<10.5,
  see:(()=>{const F=new THREE.Frustum(),M=new THREE.Matrix4();return o=>{F.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));return F.intersectsObject(o)}})(),
  state:()=>({step,ratio:renderer.getPixelRatio(),bunches:bunches.size,joined:mine.size,stuck})}}
