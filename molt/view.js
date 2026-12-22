// Everything you see: cave, worm, creatures, light, gore. Reads the game state, never changes it.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RX, RZ, SEG, HOLES, NEST_R, TAU, MUTATIONS, POWERS } from './sim.js';

export const ELC = [0xcdbfa0, 0xff5a1c, 0x4cc8ff, 0xffcf3a, 0xb060ff].map(c => new T.Color(c));
const EGG = new T.Color(0xffa04a), V = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(), M = new T.Matrix4(), E = new T.Euler(), C = new T.Color(), UP = new T.Vector3(0, 1, 0);
const lerp = (a, b, k) => a + (b - a) * k, rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const T0 = v => v.time, Color3 = T.Color;
const RAD = 10, MAXR = 260;

export class View {
  constructor(canvas) {
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap; this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.4;
    this.scene = new T.Scene(); this.scene.background = new T.Color(0x060407); this.scene.fog = new T.Fog(0x08060a, 40, 74);
    this.cam = new T.PerspectiveCamera(36, 1, .5, 160); this.shake = 0; this.look = new T.Vector3(); this.pos = new T.Vector3(0, 30, 22); this.mix = 0; this.time = 0; this.scaleQ = 1; this.slowFrames = 0;
    this.comp = new EffectComposer(this.r); this.comp.addPass(new RenderPass(this.scene, this.cam)); this.bloom = new UnrealBloomPass(new T.Vector2(256, 256), .62, .55, .82); this.comp.addPass(this.bloom); this.comp.addPass(new OutputPass());
    this.skin = { base: new T.Color(0x4fae32), dark: new T.Color(0x24601c) };
  }

  async load(tick) {
    const tl = new T.TextureLoader(), gl = new GLTFLoader(); let done = 0; const jobs = [], tex = {};
    const track = p => { jobs.push(p.then(v => { tick(++done / jobs.length); return v; })); return p; };
    for (const n of ['worm_d', 'worm_n', 'skin_d', 'spider_d', 'demon_d', 'slime_d', 'slime_n', 'rockA_d', 'rockA_n', 'rockB_d', 'rockB_n', 'rockC_d', 'rockC_n', 'floor_d', 'floor_n', 'floor_a', 'mud_d', 'mud_n'])
      track(tl.loadAsync(`assets/${n}.webp`)).then(t => { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.flipY = false; if (n.endsWith('_d')) t.colorSpace = T.SRGBColorSpace; tex[n] = t; });
    const models = track(gl.loadAsync('assets/models.glb')), bug = track(gl.loadAsync('assets/bug.glb')); await Promise.all(jobs);
    this.tex = tex; this.geo = {}; (await models).scene.traverse(o => { if (o.isMesh) this.geo[o.name] = o.geometry; }); this.bugSrc = await bug; this.build();
  }

  // Creature material: a coloured rim so dark things read on a dark floor, plus per-instance glow.
  foeMat(opts, legs) {
    const m = new T.MeshStandardMaterial(opts); m.onBeforeCompile = s => {
      s.uniforms.uGlow = m.userData.glow = { value: new T.Color(0, 0, 0) }; s.uniforms.uPh = m.userData.ph = { value: 0 };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#ifdef USE_INSTANCING\nattribute vec3 iGlow;attribute float iPh;\n#endif\nuniform vec3 uGlow;uniform float uPh;varying vec3 vGlow;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_INSTANCING\nvGlow=iGlow;float ph=iPh;\n#else\nvGlow=uGlow;float ph=uPh;\n#endif\n${legs ? `float lf=smoothstep(${legs[0]},${legs[1]},abs(position.x));float lw=ph+position.z*${legs[2].toFixed(1)}+(position.x>0.?0.:3.14159);transformed.y+=lf*max(0.,sin(lw))*${legs[3]};transformed.z+=lf*cos(lw)*${legs[3]};` : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat rim=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),2.2);totalEmissiveRadiance+=vGlow*(rim*1.25+.045);`);
    }; m.customProgramCacheKey = () => 'foe' + (legs || ''); return m;
  }
  tubeMat(opts) {
    const m = new T.MeshStandardMaterial({ map: this.tex.skin_d, normalMap: this.tex.slime_n, normalScale: new T.Vector2(.55, .55), vertexColors: true, ...opts }); m.onBeforeCompile = s => {
      s.uniforms.uFlash = m.userData.flash = { value: 0 }; s.uniforms.uFade = m.userData.fade = { value: 1 };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow;varying vec3 vGl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl=aGlow;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGl;uniform float uFlash;uniform float uFade;')
        .replace('#include <map_fragment>', 'vec4 tx=texture2D(map,vMapUv);diffuseColor.rgb*=.45+tx.g*4.2;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rim=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),2.4);totalEmissiveRadiance+=vGl*(.35+rim*1.3)+diffuseColor.rgb*rim*.55+vec3(1.,.25,.2)*uFlash;')
        .replace('#include <opaque_fragment>', 'if(uFade<1.&&mod(gl_FragCoord.x+gl_FragCoord.y,2.)<1.)discard;\n#include <opaque_fragment>');
    }; m.customProgramCacheKey = () => 'tube'; return m;
  }
  pool(geo, mat, n, foe) { const m = new T.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); if (foe) { m.geometry = geo.clone(); m.geometry.setAttribute('iGlow', new T.InstancedBufferAttribute(new Float32Array(n * 3), 3)); m.geometry.setAttribute('iPh', new T.InstancedBufferAttribute(new Float32Array(n), 1)); } else m.setColorAt(0, C.set(0xffffff)); this.scene.add(m); return m; }
  put(m, x, y, z, sx, sy, sz, yaw, col, ph, pitch = 0, roll = 0) {
    const i = m.count; if (i >= m.instanceMatrix.count) return; m.count++; m.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(pitch, yaw, roll, 'YXZ')), S.set(sx, sy, sz)));
    if (m.geometry.attributes.iGlow) { m.geometry.attributes.iGlow.setXYZ(i, col.r, col.g, col.b); m.geometry.attributes.iPh.setX(i, ph || 0); } else m.setColorAt(i, col);
  }
  flush(m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; const a = m.geometry.attributes; if (a.iGlow) { a.iGlow.needsUpdate = true; a.iPh.needsUpdate = true; } }

  radial(stops) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, s]) => g.addColorStop(o, s)); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); }
  splat() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; const b = (a, b, r) => { x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); }; b(64, 64, 24); for (let i = 0; i < 26; i++) { const a = rand(TAU), d = 18 + rand() ** 2 * 40; b(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rand(2, 11) * (1 - d / 75)); if (i % 3 === 0) { x.lineWidth = rand(2, 5); x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); x.stroke(); } } return new T.CanvasTexture(c); }

  build() {
    const s = this.scene, t = this.tex, G = this.geo;
    this.hemi = new T.HemisphereLight(0x93a0d4, 0x4a2c20, 1.7); s.add(this.hemi);
    const k = this.key = new T.DirectionalLight(0xffdcb4, 3.4); k.position.set(-13, 27, 9); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -24, right: 24, top: 19, bottom: -19, near: 5, far: 60 }); k.shadow.bias = -.0006; k.shadow.normalBias = .05; s.add(k);
    const b = this.back = new T.DirectionalLight(0x5a7bff, 1.5); b.position.set(14, 12, -18); s.add(b);
    this.nestL = new T.PointLight(0xff9a44, 40, 15, 1.7); this.nestL.position.set(0, 2.6, 0); s.add(this.nestL);
    this.headL = new T.PointLight(0x9dff70, 16, 8, 1.8); s.add(this.headL);
    // floor
    for (const n of ['floor_d', 'floor_n', 'floor_a']) t[n].repeat.set(7, 7); for (const n of ['mud_d', 'mud_n']) t[n].repeat.set(3, 1.5);
    const f = new T.Mesh(new T.PlaneGeometry(96, 96), new T.MeshStandardMaterial({ map: t.floor_d, normalMap: t.floor_n, normalScale: new T.Vector2(1.3, -1.3), roughnessMap: t.floor_a, roughness: .92, color: 0xe6cdbf })); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; s.add(f);
    this.softT = this.radial([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.5)'], [.6, 'rgba(255,255,255,.12)'], [.97, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]);
    // dark ring beyond the arena
    const ring = new T.Mesh(new T.RingGeometry(.86, 3.2, 96, 1), new T.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 p;void main(){gl_FragColor=vec4(.02,.012,.02,smoothstep(.86,1.3,length(p))*.95);}' })); ring.rotation.x = -Math.PI / 2; ring.scale.set(RX + 1.5, RZ + 1.5, 1); ring.position.y = .02; s.add(ring);
    // rock wall
    const rock = (n, c) => new T.MeshStandardMaterial({ map: t[n + '_d'], normalMap: t[n + '_n'], roughness: .85, color: c }), rocks = [['rockA', 0x8a6f68], ['rockB', 0x7b6470], ['rockC', 0xc49a90]].map(([n, c]) => { const m = new T.InstancedMesh(G[n], rock(n, c), 70); m.count = 0; m.castShadow = m.receiveShadow = true; s.add(m); return m; });
    let sd = 7; const rr = (a, b) => { sd = (sd * 16807) % 2147483647; return a + (b - a) * (sd / 2147483647); };
    const place = (m, x, y, z, k, yaw, tilt, col) => { if (m.count >= 70) return; m.setMatrixAt(m.count, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(tilt, yaw, tilt * .6)), S.set(k, k * rr(.8, 1.25), k))); m.setColorAt(m.count++, C.setScalar(col)); };
    for (let L = 0; L < 3; L++) for (let i = 0, n = 34 + L * 5; i < n; i++) { const a = (i + rr(-.3, .3)) / n * TAU, o = 1.15 + L * 2.3 + rr(0, .8), nr = HOLES.some(h => Math.abs(((a - h.a + Math.PI * 3) % TAU) - Math.PI) < .11); if (nr && L < 2) continue; const front = Math.sin(a) > .35; place(rocks[(i + L) % 3], Math.cos(a) * (RX + o), front ? -.5 - L * .2 : -.25, Math.sin(a) * (RZ + o), rr(1, 1.5) * (front ? .8 : 1.15 + L * .45), rr(0, TAU), rr(-.25, .25), 1 - L * .2); }
    rocks.forEach(m => { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); });
    // burrows
    this.holes = HOLES.map(h => { const g = new T.Group(), d = new T.Mesh(new T.CircleGeometry(1.5, 28), new T.MeshBasicMaterial({ map: this.radial([[0, '#000'], [.7, '#000'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false })), l = new T.Mesh(new T.CircleGeometry(3.4, 28), new T.MeshBasicMaterial({ map: this.softT, color: 0xff2a12, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })); d.position.z = .02; l.position.z = .01; l.renderOrder = -1; g.add(d, l); g.rotation.x = -Math.PI / 2; g.position.set(h.x, .03, h.z); s.add(g); return l; }); this.holeOn = HOLES.map(() => 0);
    // bones
    const bone = new T.MeshStandardMaterial({ color: 0xcdb58c, roughness: .7, normalMap: t.slime_n, normalScale: new T.Vector2(.3, .3) });
    for (const [n, x, z, k, y, r] of [['ribs', -15.6, -5, 1.4, .7, .1], ['ribs', 15.9, 3.9, 1.3, 2.3, .1], ['skull', -14.6, 2.6, 1.2, 1.1, .1], ['skull', 9.2, -8.7, .85, -.5, -.2], ['skull', 6.4, 9.7, .75, 3.3, .2], ['skull', -8.6, 8.8, .9, 2.3, 0], ['skull', -12.6, -6.4, .7, .4, 0]]) { const m = new T.Mesh(G[n], bone); m.position.set(x, -.06, z); m.scale.setScalar(k); m.rotation.set(r, y, r); m.castShadow = m.receiveShadow = true; s.add(m); }
    // nest
    const mg = new T.SphereGeometry(1, 40, 20, 0, TAU, 0, Math.PI / 2), mp = mg.attributes.position; for (let i = 0; i < mp.count; i++) { const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i), q = Math.hypot(x, z); mp.setY(i, (q < .62 ? .55 + .2 * q : y) + Math.sin(Math.atan2(z, x) * 9) * .05 * q); } mg.computeVertexNormals();
    const mound = new T.Mesh(mg, new T.MeshStandardMaterial({ map: t.mud_d, normalMap: t.mud_n, normalScale: new T.Vector2(1.4, 1.4), roughness: .45, color: 0xa06a52 })); mound.scale.set(NEST_R + .25, .75, NEST_R + .25); mound.castShadow = mound.receiveShadow = true; s.add(mound);
    this.eggM = new T.MeshStandardMaterial({ color: 0xf0c79a, normalMap: t.slime_n, normalScale: new T.Vector2(.5, .5), roughness: .22, emissive: 0xff6a1c, emissiveIntensity: .55 });
    const eg = new T.SphereGeometry(.34, 22, 18); { const p = eg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y * 1.38); const q = 1 - y * .42; p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); } eg.computeVertexNormals(); }
    this.eggs = []; for (let i = 0; i < 16; i++) { const m = new T.Mesh(eg, this.eggM), a = i * 2.4, q = i ? .34 + .2 * Math.sqrt(i) : 0; m.position.set(Math.cos(a) * q, .82 - q * .06, Math.sin(a) * q); m.rotation.set(Math.sin(a) * q * .35, a, -Math.cos(a) * q * .35); m.castShadow = true; m.userData.s = 0; s.add(m); this.eggs.push(m); }

    // worm: sourced head, body wrapped in the same skin
    const headMat = hu => { const hm = new T.MeshStandardMaterial({ map: t.worm_d, normalMap: t.worm_n, normalScale: new T.Vector2(1.1, 1.1), roughness: .34, side: T.DoubleSide });
    hm.onBeforeCompile = s => { Object.assign(s.uniforms, hu); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float _jaw;uniform float uJaw;uniform vec3 uPiv;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{float a=uJaw*_jaw,c=cos(a),n=sin(a);vec3 q=transformed-uPiv;transformed=uPiv+vec3(q.x,c*q.y-n*q.z,n*q.y+c*q.z);}'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint;uniform float uFlash;uniform float uFade;').replace('#include <map_fragment>', 'vec4 tx=texture2D(map,vMapUv);float sk=smoothstep(.01,.05,tx.g-max(tx.r,tx.b));float md=length((vMapUv-vec2(.414,.5))*vec2(1.,1.));float inm=1.-smoothstep(.066,.088,md);sk*=1.-inm;diffuseColor.rgb=mix(tx.rgb*1.5,uTint*(.2+tx.g*3.9),sk);float gum=step(tx.r*1.15,tx.g)*inm;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.012,.02)*smoothstep(-.01,.09,md),gum);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rim=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),2.4);totalEmissiveRadiance+=diffuseColor.rgb*rim*.6*sk+vec3(1.,.25,.2)*uFlash;').replace('#include <opaque_fragment>', 'if(uFade<1.&&mod(gl_FragCoord.x+gl_FragCoord.y,2.)<1.)discard;\n#include <opaque_fragment>'); };
    return hm; }, uni = c => ({ uJaw: { value: 0 }, uTint: { value: new T.Color(c) }, uFlash: { value: 0 }, uFade: { value: 1 }, uPiv: { value: new T.Vector3(0, -.35, -.55) } });
    const hm = headMat(this.hu = uni(this.skin.base));
    this.head = new T.Mesh(G.worm, hm); this.head.castShadow = true; this.head.rotation.order = 'YXZ'; s.add(this.head);
    this.bodyM = this.tubeMat({ roughness: .36 }); this.body = this.tube(this.bodyM); s.add(this.body); this.huskM = this.tubeMat({ roughness: .62, side: T.DoubleSide }); this.husks = new Map();
    this.rv = uni(0xe9d9c8); this.rHead = new T.Mesh(G.worm, headMat(this.rv)); this.rHead.castShadow = true; this.rHead.rotation.order = 'YXZ'; this.rHead.visible = false; s.add(this.rHead); this.rBodyM = this.tubeMat({ roughness: .4 }); this.rBody = this.tube(this.rBodyM); this.rBody.visible = false; s.add(this.rBody);
    this.carry = this.pool(eg, this.eggM, 12); this.carry.castShadow = true; this.foodL = new Map(); this.teach = new Set(); this.dark = 0;

    // creatures
    this.spiders = this.pool(G.spider, this.foeMat({ map: t.spider_d, roughness: .4, color: 0xffffff }, [.22, .8, 7, .16]), 140, true); this.slimes = this.pool(G.slime, this.foeMat({ map: t.slime_d, normalMap: t.slime_n, roughness: .28 }), 60, true); this.spiders.castShadow = this.slimes.castShadow = true;
    this.boss = new T.Mesh(G.demon, this.foeMat({ map: t.demon_d, roughness: .38, color: 0xffd8d0 }, [.3, .85, 4, .14])); this.boss.castShadow = true; this.boss.visible = false; s.add(this.boss);
    const bb = new T.Box3().setFromObject(this.bugSrc.scene), bz = bb.getSize(new T.Vector3()); this.bugK = 2.3 / Math.max(bz.x, bz.z); this.bugs = new Map(); this.bugFree = [];

    // crystals, shots, glows, splats
    const cry = i => new T.MeshStandardMaterial({ color: ELC[i].clone().lerp(new T.Color(1, 1, 1), .03), emissive: ELC[i], emissiveIntensity: .42, roughness: .14, metalness: .1 });
    this.crys = [null, G.crysA, G.crysB, G.crysC, G.crysA].map((g, i) => g && this.pool(g, cry(i), 340)); this.crys.forEach(m => m && (m.castShadow = true));
    this.shots = this.pool(new T.IcosahedronGeometry(1, 1), new T.MeshBasicMaterial({ color: 0xffffff }), 260);
    this.beams = this.pool(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 200); this.zaps = [];
    const flat = new T.PlaneGeometry(2, 2); flat.rotateX(-Math.PI / 2);
    this.glow = this.pool(flat, new T.MeshBasicMaterial({ map: this.softT, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .5 }), 500);
    this.rings = this.pool(flat, new T.MeshBasicMaterial({ map: this.radial([[0, 'rgba(255,255,255,0)'], [.72, 'rgba(255,255,255,0)'], [.86, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]), transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 60); this.waves = [];
    this.goo = new T.InstancedMesh(flat, new T.MeshStandardMaterial({ alphaMap: null, map: this.splat(), transparent: true, depthWrite: false, roughness: .12, opacity: .85, polygonOffset: true, polygonOffsetFactor: -2 }), 90); this.goo.frustumCulled = false; this.goo.count = 0; this.goo.receiveShadow = true; this.goo.setColorAt(0, C.set(0)); this.gooI = 0; s.add(this.goo);
    this.skulls = new Map();

    // particles
    const N = this.pn = 1400, pg = new T.BufferGeometry(); this.pp = new Float32Array(N * 3); this.pc = new Float32Array(N * 4); this.ps = new Float32Array(N); this.pv = new Float32Array(N * 3); this.pl = new Float32Array(N); this.pm = new Float32Array(N); this.pg = new Float32Array(N); this.pz = new Float32Array(N); this.pi = 0;
    pg.setAttribute('position', new T.BufferAttribute(this.pp, 3)); pg.setAttribute('col', new T.BufferAttribute(this.pc, 4)); pg.setAttribute('sz', new T.BufferAttribute(this.ps, 1));
    this.points = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { h: { value: 900 } }, vertexShader: 'attribute vec4 col;attribute float sz;varying vec4 c;uniform float h;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=sz*h/-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float a=smoothstep(1.,.45,d);float g=c.a;gl_FragColor=vec4(c.rgb*a,a*(1.-g));}' })); this.points.frustumCulled = false; s.add(this.points);
  }

  // glow 0 = solid goo, 1 = pure light
  puff(x, y, z, n, col, o = {}) { for (let i = 0; i < n; i++) { const j = this.pi = (this.pi + 1) % this.pn, a = rand(TAU), sp = rand(.25, 1) * (o.speed ?? 4), up = rand(.2, 1) * (o.up ?? 4), k = rand(.6, 1.15); this.pp.set([x + rand(-.15, .15), y, z + rand(-.15, .15)], j * 3); this.pv.set([Math.cos(a) * sp, up, Math.sin(a) * sp], j * 3); this.pc.set([col.r * k, col.g * k, col.b * k, o.glow ?? 0], j * 4); this.pz[j] = rand(.5, 1) * (o.size ?? .2); this.pl[j] = this.pm[j] = rand(.6, 1) * (o.life ?? .7); this.pg[j] = o.grav ?? 13; } }
  splatAt(x, z, k, col) { const i = this.gooI = (this.gooI + 1) % 90; this.goo.count = Math.max(this.goo.count, i + 1); this.goo.setMatrixAt(i, M.compose(V.set(x, .035 + i * .0004, z), Q.setFromAxisAngle(UP, rand(TAU)), S.set(k, 1, k))); this.goo.setColorAt(i, C.copy(col).multiplyScalar(rand(.3, .5))); this.goo.instanceMatrix.needsUpdate = this.goo.instanceColor.needsUpdate = true; }
  wave(x, z, r, col, t = .5) { this.waves.push({ x, z, r, col: new T.Color(col), t, m: t }); }

  tube(mat) {
    const g = new T.BufferGeometry(), n = MAXR * (RAD + 1); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3], ['aGlow', 3], ['uv', 2]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * s), s).setUsage(T.DynamicDrawUsage)); g.setIndex(new T.BufferAttribute(new Uint16Array(MAXR * RAD * 6), 1)); const m = new T.Mesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m;
  }
  skinTube(mesh, R) {
    const g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, K = g.attributes.color.array, W = g.attributes.aGlow.array, U = g.attributes.uv.array, I = g.index.array; let ii = 0; const n = Math.min(R.length, MAXR);
    for (let i = 0; i < n; i++) {
      const c = R[i], a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)]; let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L; const h = Math.hypot(tx, tz) || 1, sx = tz / h, sz = -tx / h, ux = -ty * tx / h, uy = h, uz = -ty * tz / h;
      for (let j = 0; j <= RAD; j++) { const q = j / RAD * TAU, co = Math.cos(q), si = Math.sin(q), v = i * (RAD + 1) + j, nx = sx * co + ux * si, ny = uy * si, nz = sz * co + uz * si, p = v * 3; P[p] = c.x + nx * c.r; P[p + 1] = c.y + ny * c.r * .9; P[p + 2] = c.z + nz * c.r; N[p] = nx; N[p + 1] = ny; N[p + 2] = nz; const sh = .62 + .38 * Math.max(0, si); K[p] = c.c.r * c.k * sh; K[p + 1] = c.c.g * c.k * sh; K[p + 2] = c.c.b * c.k * sh; W[p] = c.g.r * c.gk; W[p + 1] = c.g.g * c.gk; W[p + 2] = c.g.b * c.gk; U[v * 2] = j / RAD * 2; U[v * 2 + 1] = i * .16; if (i < n - 1 && j < RAD && !c.cut && !R[i + 1].cut) { const e = v + RAD + 1; I[ii++] = v; I[ii++] = e; I[ii++] = v + 1; I[ii++] = v + 1; I[ii++] = e; I[ii++] = e + 1; } }
    }
    for (const k in g.attributes) { g.attributes[k].needsUpdate = true; } g.index.needsUpdate = true; g.setDrawRange(0, ii);
  }
  stripe(g, i) { const o = g.order; return o.length ? C.set(MUTATIONS[o[(o.length - 1 - (i % o.length))]].color) : null; }

  drawWorm(g, dt) {
    const n = g.segs.length, len = n * SEG + .35, R = [], fr = g.fx.frenzy ? 1 : 0, base = this.tmpB ||= new T.Color(), look = this.look2 ||= new T.Color(); look.copy(this.skin.base); if (fr) look.lerp(C.set(0xff2418), .7 + .2 * Math.sin(this.time * 14)); if (g.fx.ghost) look.lerp(C.set(0xa8c8ff), .7);
    for (let d = 0; d <= len; d += SEG / 4) {
      const [x, z] = g.at(d), i = Math.min(n - 1, Math.max(0, Math.floor((d - SEG * .5) / SEG))), f = ((d - SEG * .5) / SEG % 1 + 1) % 1, el = d < SEG * .5 ? 0 : g.segs[i], bul = Math.sqrt(Math.max(0, Math.sin(f * Math.PI))), tail = Math.min(1, (len - d) / (SEG * Math.min(5, n * .7)) + .12), swell = this.gulp.reduce((a, q) => a + .32 * Math.exp(-((d - q) ** 2) * 5), 0);
      const r = (.5 + .1 * Math.max(0, 1 - d)) * (.83 + .22 * bul) * (.25 + .75 * Math.sqrt(tail)) + swell * .4, lift = Math.max(0, 1 - d / 1.5), y = r * .93 + lift * lift * .62 + Math.sin(this.time * 7 - d * 2.1) * .02; base.copy(look).lerp(this.skin.dark, i % 2 ? .5 : .12); const st = this.stripe(g, i); if (st && f > .25 && f < .8) base.lerp(st, .5); if (el) base.lerp(ELC[el], .42);
      R.push({ x, y, z, r, c: base.clone(), k: .5 + .62 * bul, g: ELC[el], gk: el ? .13 * bul : 0 });
    }
    this.skinTube(this.body, R); this.gulp = this.gulp.map(q => q + dt * 9).filter(q => q < len);
    for (let i = 0; i < n; i++) if (g.segs[i]) { const [x, z] = g.segPos(i), q = Math.min(1, (n - i) / 3), k = .52 * (.6 + .4 * q); this.put(this.crys[g.segs[i]], x, .52, z, k, k * 1.15, k, i * 1.7, C.setScalar(1), 0, .2); if (i % 2 === 0 && this.mix < .1) this.put(this.glow, x, .05, z, 1.1, 1, 1.1, 0, C.copy(ELC[g.segs[i]]).multiplyScalar(.35)); }
    const hs = this.head, open = g.mouth > 0 ? 1 : .16 + .12 * Math.sin(this.time * 3.1), flash = g.inv > 0 && g.hp < this.lastHp + 9 && this.hurtT > 0 ? .5 + .5 * Math.sin(this.time * 40) : 0; this.jaw = lerp(this.jaw ?? 0, open, 1 - Math.exp(-dt * 20)); this.hurtT = Math.max(0, (this.hurtT || 0) - dt);
    this.hu.uJaw.value = this.jaw * .62; this.hu.uTint.value.copy(look); this.tornT = Math.max(0, (this.tornT || 0) - dt); const tf = this.tornT > 0 ? .8 * Math.abs(Math.sin(this.tornT * 20)) : 0; this.hu.uFlash.value = flash * .7; if (this.bodyM.userData.flash) { this.bodyM.userData.flash.value = Math.max(flash * .5, tf); this.bodyM.userData.fade.value = this.hu.uFade.value = g.fx.ghost ? .5 : 1; }
    const k = lerp(.8, .66, this.mix) * (1 + .1 * this.jaw + (this.chompK || 0) * .2); this.chompK = Math.max(0, (this.chompK || 0) - dt * 5); hs.position.set(g.x + Math.sin(g.a) * .22, .98 + Math.sin(this.time * 5) * .05 + this.jaw * .06, g.z + Math.cos(g.a) * .22); hs.rotation.set(lerp(-1.0, -.5, this.mix) - this.jaw * .15 + Math.sin(this.time * 6) * .05, g.a, Math.sin(this.time * 9) * .07); hs.scale.set(k * 1.02, k * (1 + this.jaw * .06), k);
    this.headL.position.set(g.x + Math.sin(g.a) * 1.4, 3, g.z + Math.cos(g.a) * 1.4); this.headL.color.copy(look); this.headL.intensity = 4 + fr * 26 + this.dark * 60; this.headL.distance = 8 + this.dark * 5; if (fr) this.put(this.glow, g.x, .06, g.z, 3.4, 1, 3.4, 0, C.set(0xff2a18).multiplyScalar(.5));
  }
  drawRival(g, e, dt) {
    this.rHead.visible = this.rBody.visible = true; const T = e.trail, n = T.length, len = e.body.length * 8 + 6, R = [], mad = e.mode === 'hunt', c = this.rc ||= new Color3(), ice = g.fx.chill ? .7 : 0, rise = Math.min(1, e.age / 1.2);
    for (let i = 0; i <= len; i += 2) { const p = i ? T[Math.max(0, n - 1 - i)] : [e.x, e.z], f = ((i - 4) / 8 % 1 + 1) % 1, bul = Math.sqrt(Math.max(0, Math.sin(f * Math.PI))), left = (len - i) / 8, tail = Math.min(1, left / 5 + .12), rr = .92 * (.84 + .22 * bul) * (.28 + .72 * Math.sqrt(tail)), lift = Math.max(0, 1 - i / 26), ripe = left < 3.4 ? 1 : 0, seg = Math.floor((i - 4) / 8); c.set(seg % 2 ? 0xe6d3c4 : 0xb98f86); if (ripe) c.lerp(C.set(0x7dff3a), .5 + .3 * Math.sin(this.time * 9)); if (ice) c.lerp(C.set(0x6fdcff), ice); R.push({ x: p[0], y: rr * .93 + lift * lift * 1.1 - 2 * (1 - rise), z: p[1], r: rr, c: c.clone(), k: .42 + .6 * bul, g: ripe ? this.gc ||= new Color3(0x66ff22) : c.clone().set(mad ? 0xff2a10 : 0x5a1a12), gk: ripe ? .5 * bul : mad ? .3 : .12 }); }
    this.skinTube(this.rBody, R); const tip = e.body[e.body.length - 1]; this.put(this.rings, tip[0], .07, tip[1], 1.5 + .15 * Math.sin(this.time * 9), 1, 1.5 + .15 * Math.sin(this.time * 9), 0, C.setRGB(.4, 1.5, .2));
    e.jaw = lerp(e.jaw || 0, e.mode === 'circle' ? .25 + .2 * Math.sin(this.time * 3) : 1, 1 - Math.exp(-dt * 8)); const u = this.rv; u.uJaw.value = e.jaw * .65; u.uTint.value.set(0xe9d9c8); if (mad) u.uTint.value.lerp(C.set(0xff4a30), .45 + .25 * Math.sin(this.time * 14)); if (ice) u.uTint.value.lerp(C.set(0x6fdcff), ice); u.uFlash.value = e.hit > 0 ? .55 : 0; if (this.rBodyM.userData.flash) this.rBodyM.userData.flash.value = e.hit > 0 ? .3 : 0;
    this.rHead.position.set(e.x + Math.sin(e.a) * .4, 1.75 + Math.sin(this.time * 4) * .08 - 3 * (1 - rise), e.z + Math.cos(e.a) * .4); this.rHead.rotation.set(-.9 - e.jaw * .15, e.a, Math.sin(this.time * 5) * .07); this.rHead.scale.setScalar(1.5); this.put(this.glow, e.x, .05, e.z, 3.8, 1, 3.8, 0, mad ? C.setRGB(.8, .1, .04) : C.setRGB(.35, .12, .08));
  }
  drawHusks(g) {
    for (const h of g.husks) {
      let o = this.husks.get(h); if (!o) { o = this.tube(this.huskM); this.scene.add(o); this.husks.set(h, o); }
      if (h.dirty) { h.dirty = false; const n = h.path.length, R = h.path.map(([x, z], i) => { const si = Math.min(h.segs.length - 1, Math.max(0, Math.floor((i - 1) / 4))), s = h.segs[si], f = ((i - 1) / 4 % 1 + 1) % 1, bul = Math.sqrt(Math.max(0, Math.sin(f * Math.PI))), hp = Math.max(0, s.hp / s.max), end = Math.min(1, (n - 1 - i) / 7 + .25, i / 2 + .5), r = .45 * (.8 + .24 * bul) * (.3 + .7 * end) * (.62 + .38 * hp); return { x, y: r * .9, z, r, c: new T.Color(0xb9a582).lerp(this.skin.base, .16).lerp(ELC[s.el], s.el ? .22 : 0).multiplyScalar(.45 + .55 * hp), k: .5 + .5 * bul, g: ELC[s.el], gk: s.el ? .1 * bul : 0, cut: s.dead }; }); this.skinTube(o, R); }
      const fade = Math.min(1, h.life / 12), age = Math.min(1, (g.t - h.born) * 4);
      h.segs.forEach((s, i) => { if (s.dead || !s.el) return; const k = (.62 + .09 * Math.min(5, s.run)) * (.55 + .45 * s.hp / s.max) * (.4 + .6 * age) * (s.hit ? 1.15 : 1), j = Math.sin(this.time * 60) * (fade < 1 ? .05 : 0); this.put(this.crys[s.el], s.x + j, .42, s.z, k, k * 1.35, k, i * 2.1 + h.id, C.setScalar(s.hit ? 2.4 : fade < 1 ? .35 + .4 * fade + .25 * Math.sin(this.time * 12) : 1), 0, .12); if (i % 2 === 0) this.put(this.glow, s.x, .05, s.z, 1.5, 1, 1.5, 0, C.copy(ELC[s.el]).multiplyScalar(.42)); });
    }
    for (const [h, o] of this.husks) if (!g.husks.includes(h)) { this.scene.remove(o); o.geometry.dispose(); this.husks.delete(h); }
  }
  foeGlow(g, e) { if (e.hit > 0) return C.setRGB(2.6, 2.4, 2.2); const eat = e.hp <= g.bite; if (g.fx.chill) C.setRGB(.35, 1, 1.5); else if (eat) C.setRGB(.3, 1.35, .2).multiplyScalar(1 + .3 * Math.sin(this.time * 9)); else if (g.armored && e.k !== 'boss') C.setRGB(1.05, .48, .04); else C.setRGB(.95, .05, .05); if (e.slow > 0 && !g.fx.chill) { C.r *= .4; C.b += .9; } if (e.elite && !eat) C.setRGB(1.6, .1, .9); return C; }
  drawFoes(g, dt) {
    const live = new Set(); this.boss.visible = this.rHead.visible = this.rBody.visible = false;
    for (const e of g.foes) {
      const rise = Math.min(1, e.age * 3), c = this.foeGlow(g, e), k = e.elite ? 1.22 : 1, fz = g.fx.chill ? 0 : 1; e.vph = (e.vph || e.ph) + dt * fz * (e.slow ? .45 : 1) * (e.stop ? 9 : 17);
      if (e.k === 'rival') { this.drawRival(g, e, dt); continue; }
      if (e.k === 'thief') { const j = e.egg ? 1.18 : 1.05; this.put(this.spiders, e.x, -.4 * (1 - rise), e.z, j, j * 1.1, j, e.a, c, e.vph); if (e.egg) { this.put(this.carry, e.x - Math.sin(e.a) * .25, .74 + .05 * Math.sin(T0(this) * 16), e.z - Math.cos(e.a) * .25, 1.05, 1.05, 1.05, e.a, C.setScalar(1), 0, .5); this.put(this.rings, e.x, .07, e.z, 1.15 + .16 * Math.sin(T0(this) * 9), 1, 1.15 + .16 * Math.sin(T0(this) * 9), 0, C.setRGB(1.5, .7, .1)); } this.put(this.glow, e.x, .05, e.z, e.egg ? 2.4 : 1.4, 1, e.egg ? 2.4 : 1.4, 0, C.setRGB(.8, .36, .04)); }
      else if (e.k === 'spider') this.put(this.spiders, e.x, -.4 * (1 - rise), e.z, .92 * k, 1.05 * k, .92 * k, e.a, c, e.vph, e.chewing ? .2 * Math.sin(this.time * 30) : 0);
      else if (e.k === 'slime' || e.k === 'blob') { const q = (e.k === 'slime' ? 1.02 : .52) * k, w = Math.sin(e.vph * .42) * .13; this.put(this.slimes, e.x, -.8 * (1 - rise), e.z, q * (1 - w * .5), q * (1 + w), q * (1 - w * .5), e.a, c, 0); }
      else if (e.k === 'bug') {
        live.add(e); let b = this.bugs.get(e); if (!b) { b = this.bugFree.pop(); if (!b) { const o = cloneRig(this.bugSrc.scene), mats = []; o.traverse(m => { if (m.isMesh) { m.material = this.foeMat({ map: m.material.map, normalMap: m.material.normalMap, roughness: .55 }); m.castShadow = true; m.frustumCulled = false; mats.push(m.material); } }); const mx = new T.AnimationMixer(o), an = {}; for (const a of this.bugSrc.animations) { an[a.name] = mx.clipAction(a); } b = { o, mx, an, mats }; this.scene.add(o); } b.o.visible = true; b.cur = null; this.bugs.set(e, b); }
        const want = e.chewing || e.touch > 0 ? 'Attack.000' : 'Run'; const act = b.an[want] || Object.values(b.an)[0]; if (b.cur !== act) { act.reset().fadeIn(.12).play(); b.cur?.fadeOut(.12); b.cur = act; } b.mx.update(dt * fz * (e.slow ? .5 : 1) * 1.5); b.o.position.set(e.x, -.9 * (1 - rise), e.z); b.o.rotation.y = e.a; b.o.scale.setScalar(this.bugK * k); for (const m of b.mats) m.userData.glow?.value.copy(c);
      } else if (e.k === 'boss') { const m = this.boss, a = e.act > 0 ? 1 : 0; m.visible = true; m.position.set(e.x + (a ? rand(-.05, .05) : 0), -3 * (1 - rise) + Math.abs(Math.sin(e.vph * .3)) * .14, e.z); m.rotation.set(-a * .3, e.a, Math.sin(e.vph * .3) * .05); m.scale.setScalar(2.75 * (1 + a * .12)); if (m.material.userData.glow) { m.material.userData.glow.value.copy(c).multiplyScalar(e.hp <= g.bite ? 1 : 1.5); m.material.userData.ph.value = e.vph * .55; } this.put(this.glow, e.x, .05, e.z, 4.6, 1, 4.6, 0, C.setRGB(.5, .05, .03)); }
      if (e.hp <= g.bite && e.k !== 'spider' && e.k !== 'blob') this.put(this.rings, e.x, .07, e.z, e.r * 1.7, 1, e.r * 1.7, 0, C.setRGB(.25, 1.1, .15));
    }
    for (const [e, b] of this.bugs) if (!live.has(e)) { b.o.visible = false; b.mx.stopAllAction(); this.bugs.delete(e); this.bugFree.push(b); }
  }
  label(txt, col) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '700 40px Barlow, sans-serif'; x.textAlign = 'center'; x.lineWidth = 9; x.strokeStyle = '#0a0609'; x.lineJoin = 'round'; x.strokeText(txt, 128, 44); x.fillStyle = '#' + new T.Color(col).lerp(new T.Color(1, 1, 1), .35).getHexString(); x.fillText(txt, 128, 44); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false })); s.scale.set(3, .75, 1); return s; }
  drawDrops(g) {
    for (const p of g.drops) { let o = this.skulls.get(p); if (!o) { const c = POWERS[p.k].color; o = new T.Group(); const m = new T.Mesh(this.geo.skull, new T.MeshStandardMaterial({ color: 0xffffff, emissive: c, emissiveIntensity: .7, roughness: .4 })); m.scale.setScalar(1.25); m.castShadow = true; const l = this.label(POWERS[p.k].name.toUpperCase(), c); l.position.y = 2.1; o.add(m, l); o.userData.m = m; this.scene.add(o); this.skulls.set(p, o); } const blink = p.life < 3 && Math.sin(this.time * 18) < 0; o.visible = !blink; o.position.set(p.x, .35 + Math.sin(this.time * 3) * .14, p.z); o.userData.m.rotation.y = this.time * 1.6; this.put(this.glow, p.x, .05, p.z, 2.4, 1, 2.4, 0, C.set(POWERS[p.k].color).multiplyScalar(.7)); this.put(this.rings, p.x, .06, p.z, 1.3, 1, 1.3, 0, C.set(POWERS[p.k].color)); }
    for (const [p, o] of this.skulls) if (!g.drops.includes(p)) { this.scene.remove(o); this.skulls.delete(p); }
  }

  reset() { this.gulp = []; for (const [, o] of this.husks) { this.scene.remove(o); o.geometry.dispose(); } this.husks.clear(); this.goo.count = 0; this.gooI = 0; this.pl.fill(0); this.waves = []; this.zaps = []; this.holeOn.fill(0); this.lastHp = 3; }
  // React to things that happened in the game.
  event(v, g) {
    const goo = { spider: 0x3b5d18, blob: 0x5d8a1c, slime: 0x4c7a14, bug: 0x7a3a16, boss: 0x7a0f14, thief: 0x6b4a10, rival: 0x8a1420 };
    if (v.k === 'kill') { const e = v.foe, c = new T.Color(goo[e.k]), big = e.k === 'boss' || e.k === 'rival' ? 6 : e.max <= 3 ? 1 : 2; this.puff(e.x, .5, e.z, 9 + big * 9, c, { size: .2 + big * .05, speed: 3 + big, up: 4 + big, life: .8 }); this.splatAt(e.x, e.z, (.75 + big * .5) * rand(.85, 1.2), c); if (big > 1) this.wave(e.x, e.z, 1.5 + big * .6, c.clone().multiplyScalar(2)); this.shake = Math.max(this.shake, big * .07); if (e.k === 'rival') for (const b of e.body) { this.puff(b[0], .7, b[1], 9, c, { size: .3, speed: 5, up: 6 }); this.splatAt(b[0], b[1], rand(.9, 1.6), c); }
      if (e.k === 'boss' || e.k === 'rival') { this.shake = 1.1; for (let i = 0; i < 6; i++) this.splatAt(e.x + rand(-3, 3), e.z + rand(-3, 3), rand(1, 2.4), c); this.puff(e.x, 1.5, e.z, 90, new T.Color(0xff3a18), { size: .4, speed: 9, up: 9, glow: 1, life: 1.2 }); this.wave(e.x, e.z, 11, 0xff3a18, .9); } }
    else if (v.k === 'chomp') { this.chompK = 1; this.gulp.push(.2); if (v.tail) { const b = v.foe.body[v.foe.body.length - 1]; this.puff(b[0], .7, b[1], 20, new T.Color(0x8c1420), { size: .24, speed: 4, up: 5 }); this.splatAt(b[0], b[1], 1.2, new T.Color(0x8c1420)); this.shake = Math.max(this.shake, .25); } }
    else if (v.k === 'eggback') { this.wave(0, 0, 4, 0xffb35c, .6); this.wave(v.x, v.z, 2.4, 0xffb35c, .5); this.puff(v.x, .7, v.z, 20, new T.Color(0xffb35c), { glow: 1, size: .18, speed: 4, up: 5 }); }
    else if (v.k === 'stolen') { this.shake = Math.max(this.shake, .3); this.wave(v.foe.x, v.foe.z, 3, 0xffa030, .5); }
    else if (v.k === 'escaped') { this.shake = Math.max(this.shake, .4); this.wave(v.x, v.z, 3, 0xff3a18, .6); }
    else if (v.k === 'eat') { this.puff(v.x, .6, v.z, 14, ELC[v.el], { glow: 1, size: .16, speed: 3.4, up: 3, life: .5 }); this.gulp.push(0); this.chompK = .7; this.wave(v.x, v.z, 1.5, ELC[v.el], .3); }
    else if (v.k === 'shed') { this.shake = Math.max(this.shake, .16); const s = v.husk.segs; s.forEach((q, i) => { this.puff(q.x, .4, q.z, 4, new T.Color(0xd9c9a0), { size: .14, speed: 2.5, up: 2.6, life: .6 }); if (i % 3 === 0) this.wave(q.x, q.z, 1.3, q.el ? ELC[q.el] : 0xcdbf98, .35); }); }
    else if (v.k === 'nova') v.list.forEach((q, i) => { if (i % 3 === 0) this.wave(q.x, q.z, 3.3, 0x9be04a, .42); });
    else if (v.k === 'hit') { this.puff(v.x, .6, v.z, v.el === 1 ? 9 : 4, ELC[v.el], { glow: 1, size: v.el === 1 ? .22 : .13, speed: 2.6, up: 2.4, life: .35 }); if (v.el === 1) this.wave(v.x, v.z, 1.5, ELC[1], .26); }
    else if (v.k === 'zap') { const p = v.pts; for (let i = 1; i < p.length; i++) { let a = p[i - 1]; const b = p[i], n = 4; for (let j = 1; j <= n; j++) { const k = j / n, w = j < n ? .3 : 0, q = [lerp(p[i - 1][0], b[0], k) + rand(-w, w), lerp(p[i - 1][1], b[1], k) + rand(-w, w)]; this.zaps.push({ a, b: q, t: .16 }); a = q; } this.puff(b[0], .6, b[1], 4, ELC[4], { glow: 1, size: .14, life: .3 }); } }
    else if (v.k === 'break') { this.puff(v.x, .4, v.z, 10, new T.Color(0xb9a582), { size: .17, speed: 2.6, up: 3.2 }); if (v.el) this.puff(v.x, .5, v.z, 6, ELC[v.el], { glow: 1, size: .14, life: .5 }); }
    else if (v.k === 'chew') { this.puff(v.x, .5, v.z, 2, new T.Color(0xb9a582), { size: .1, speed: 2, up: 2.4, life: .4 }); for (const h of g.husks) if (h.segs.some(s => s.x === v.x && s.z === v.z)) h.dirty = true; }
    else if (v.k === 'rot') { this.wave(v.x, v.z, 2.6, 0xc4d62f, .4); this.puff(v.x, .4, v.z, 16, new T.Color(0x9db02a), { glow: .6, size: .24, speed: 5 }); }
    else if (v.k === 'hurt') { this.shake = .55; this.hurtT = 1.1; this.lastHp = g.hp; this.puff(g.x, .8, g.z, 22, new T.Color(0x8c1420), { size: .22, speed: 5, up: 5 }); this.splatAt(g.x, g.z, 1.1, new T.Color(0x5a0c12)); }
    else if (v.k === 'egg') { this.shake = Math.max(this.shake, .4); this.puff(0, 1.1, 0, 26, new T.Color(0xff9a3a), { size: .22, speed: 4, up: 5, glow: .4 }); this.wave(0, 0, 4, 0xff3a18, .6); this.splatAt(v.x * .9, v.z * .9, 1, new T.Color(0x9a5a14)); }
    else if (v.k === 'ram') { this.chompK = 1; this.shake = Math.max(this.shake, .5); const c = new T.Color(0xffd9a0); this.wave(v.foe.x, v.foe.z, 2.6, 0xffc46b, .35); this.puff(v.foe.x, .7, v.foe.z, 16, c, { glow: 1, size: .16, speed: 7, up: 4 }); if (v.paid) { this.puff(v.tx, .5, v.tz, 14, this.skin.base, { size: .2, speed: 4, up: 4 }); this.splatAt(v.tx, v.tz, .7, this.skin.dark); } }
    else if (v.k === 'torn') { this.tornT = .45; this.shake = Math.max(this.shake, .35); this.wave(v.x, v.z, 2.2, 0xff4030, .45); this.puff(v.x, .5, v.z, 24, new T.Color(0x9c1a22), { size: .24, speed: 5, up: 5 }); this.splatAt(v.x, v.z, 1, new T.Color(0x7a1218)); }
    else if (v.k === 'power') { this.wave(g.x, g.z, 5, POWERS[v.id].color, .55); this.puff(g.x, .8, g.z, 30, new T.Color(POWERS[v.id].color), { glow: 1, size: .2, speed: 6, up: 5 }); if (v.id === 'chill') this.wave(0, 0, 21, 0x55e0ff, .9); }
    else if (v.k === 'spawn') { const h = v.foe; this.puff(h.x, .2, h.z, v.foe.k === 'boss' ? 50 : 5, new T.Color(0x3a2a24), { size: .26, speed: 2.5, up: 3 }); if (v.foe.k === 'boss') this.shake = .9; }
    else if (v.k === 'call') { this.shake = Math.max(this.shake, .5); this.wave(v.foe.x, v.foe.z, 6, 0xff2a18, .7); }
    else if (v.k === 'wave') this.holeOn = HOLES.map((_, i) => v.holes.includes(i) ? 1 : 0);
    else if (v.k === 'clear') { this.holeOn.fill(0); this.wave(0, 0, 16, 0xffb060, 1); }
    else if (v.k === 'mutate') { const c = MUTATIONS[v.id].color; this.wave(g.x, g.z, 4, c, .6); this.puff(g.x, .8, g.z, 40, new T.Color(c), { glow: 1, size: .18, speed: 5, up: 5, life: .9 }); }
  }

  size(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; const p = Math.min(dpr, 1.5) * this.scaleQ; this.r.setPixelRatio(p); this.r.setSize(w, h, false); this.comp.setPixelRatio(p); this.comp.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.points.material.uniforms.h.value = h * p / (2 * Math.tan(this.cam.fov * Math.PI / 360)); }
  frame(g, dt, title) {
    this.time += dt; const T0 = this.time; this.dark = lerp(this.dark, g.active && g.mod === 'dark' && !title ? 1 : 0, 1 - Math.exp(-dt * 2.2)); this.hemi.intensity = lerp(1.7, .22, this.dark); this.key.intensity = lerp(3.4, .28, this.dark); this.back.intensity = lerp(1.5, .5, this.dark); this.carry.count = 0; for (const m of [this.spiders, this.slimes, this.shots, this.beams, this.glow, this.rings, ...this.crys]) if (m) m.count = 0;
    this.drawWorm(g, dt); this.drawHusks(g); this.drawFoes(g, dt); this.drawDrops(g);
    for (const f of g.food) { const k = Math.min(1, f.age * 3) * (.95 + .07 * Math.sin(T0 * 4 + f.id)); this.put(this.crys[f.el], f.x, .12 + Math.sin(T0 * 2.4 + f.id) * .08, f.z, k, k * 1.1, k, T0 * .8 + f.id, C.setScalar(1.15)); this.put(this.glow, f.x, .05, f.z, 2.1, 1, 2.1, 0, C.copy(ELC[f.el]).multiplyScalar(.75)); }
    for (const f of g.food) if (this.teach.has(f.el) && !this.foodL.has(f)) { const l = this.label(['', 'FIRE', 'FROST', 'THORN', 'STORM'][f.el], ELC[f.el]); this.scene.add(l); this.foodL.set(f, l); }
    for (const [f, l] of this.foodL) if (!g.food.includes(f) || !this.teach.has(f.el)) { this.scene.remove(l); l.material.map.dispose(); l.material.dispose(); this.foodL.delete(f); } else l.position.set(f.x, 1.9, f.z);
    for (const s of g.shots) { const c = ELC[s.el], th = s.el === 3, k = s.el === 1 ? .2 : .14, a = Math.atan2(s.vx, s.vz); this.put(this.shots, s.x, .62, s.z, th ? .07 : k, th ? .07 : k, th ? .42 : k * 1.5, a, C.copy(c).multiplyScalar(2.2)); this.put(this.glow, s.x, .06, s.z, .9, 1, .9, 0, C.copy(c).multiplyScalar(.6)); }
    for (const z of this.zaps) { z.t -= dt; const dx = z.b[0] - z.a[0], dz = z.b[1] - z.a[1], w = .09 * Math.max(0, z.t / .16) + .02; this.put(this.beams, (z.a[0] + z.b[0]) / 2, .7, (z.a[1] + z.b[1]) / 2, w, w, Math.hypot(dx, dz), Math.atan2(dx, dz), C.setRGB(2.4, 1.5, 3.4)); } this.zaps = this.zaps.filter(z => z.t > 0);
    for (const w of this.waves) { w.t -= dt; const q = 1 - Math.max(0, w.t / w.m), e = 1 - (1 - q) ** 3; this.put(this.rings, w.x, .09, w.z, w.r * e, 1, w.r * e, 0, C.copy(w.col).multiplyScalar(1.3 * (1 - q))); } this.waves = this.waves.filter(w => w.t > 0);
    for (const m of [this.spiders, this.slimes, this.shots, this.beams, this.glow, this.rings, this.carry, ...this.crys]) if (m) this.flush(m);
    this.eggs.forEach((m, i) => { const on = i < g.eggs ? 1 : 0; m.userData.s = lerp(m.userData.s, on, 1 - Math.exp(-dt * 9)); m.visible = m.userData.s > .02; const p = 1 + .035 * Math.sin(T0 * 2.6 + i * 1.7); m.scale.setScalar(m.userData.s * p); }); const danger = g.foes.some(e => e.eat > 0); this.eggM.emissiveIntensity = danger ? .45 + .45 * Math.sin(T0 * 16) : .14 + .08 * Math.sin(T0 * 2.2); this.nestL.color.set(danger ? 0xff3a18 : 0xff9a44); this.nestL.intensity = 26 + 8 * Math.sin(T0 * 2.2) + (danger ? 45 : 0);
    this.holes.forEach((l, i) => { l.material.opacity = lerp(l.material.opacity, this.holeOn[i] ? .55 + .25 * Math.sin(T0 * 4 + i) : 0, 1 - Math.exp(-dt * 4)); });
    // particles
    for (let i = 0; i < this.pn; i++) { if (this.pl[i] <= 0) { this.ps[i] = 0; this.pp[i * 3 + 1] = -500; continue; } this.pl[i] -= dt; const j = i * 3; this.pv[j + 1] -= this.pg[i] * dt; this.pp[j] += this.pv[j] * dt; this.pp[j + 1] += this.pv[j + 1] * dt; this.pp[j + 2] += this.pv[j + 2] * dt; if (this.pp[j + 1] < .06) { this.pp[j + 1] = .06; this.pv[j] *= .5; this.pv[j + 1] *= -.25; this.pv[j + 2] *= .5; } this.ps[i] = this.pz[i] * Math.min(1, this.pl[i] / this.pm[i] * 2); } for (const k of ['position', 'col', 'sz']) this.points.geometry.attributes[k].needsUpdate = true;
    this.camera(g, dt, title); this.comp.render();
  }
  camera(g, dt, title) {
    const c = this.cam, asp = this.w / this.h, tan = Math.tan(c.fov * Math.PI / 360), el = 1.02, need = Math.max((RX + 1.2) / (tan * asp) + 5.5, (RZ + 1.6) * Math.sin(el) / tan + 3), cap = asp < 1 ? 40 : 60, d = Math.min(need, cap), fol = need > cap ? 1 - cap / need : 0, k = 1 - Math.exp(-dt * 5);
    this.fx = lerp(this.fx ?? 0, g.x * Math.min(.85, .05 + fol * 1.45), k); this.fz = lerp(this.fz ?? 0, g.z * (fol ? .3 : .05), k); this.mix = lerp(this.mix, title ? 1 : 0, 1 - Math.exp(-dt * 2.6)); const m = this.mix < .001 ? 0 : this.mix;
    const px = this.fx, py = Math.sin(el) * d, pz = this.fz + Math.cos(el) * d + .4; let lx = this.fx, ly = 0, lz = this.fz + .4;
    this.shake = Math.max(0, this.shake - dt * 1.9); const q = this.shake * this.shake * .8 * (this.calm ? 0 : 1), jx = Math.sin(this.time * 71) * q, jy = Math.sin(this.time * 89 + 2) * q;
    if (m) { const a = g.a + .42 + Math.sin(this.time * .3) * .25, td = asp > 1.2 ? 5.4 : 7.6, tx = g.x + Math.sin(a) * td, tz = g.z + Math.cos(a) * td; const side = asp > 1.2 ? 1.5 : 0, sx = -Math.cos(a) * side, sz = Math.sin(a) * side; this.tx = lerp(this.tx ?? tx, tx, 1 - Math.exp(-dt * 3)); this.tz = lerp(this.tz ?? tz, tz, 1 - Math.exp(-dt * 3)); c.position.set(lerp(px, this.tx, m), lerp(py, 3.1, m), lerp(pz, this.tz, m)); lx = lerp(lx, g.x + sx, m); ly = lerp(0, asp > 1.2 ? .95 : -.1, m); lz = lerp(lz, g.z + sz, m); } else c.position.set(px + jx, py + jy, pz);
    c.lookAt(lx + jx, ly, lz + jy); this.scene.fog.near = lerp(d + 6, 8, m); this.scene.fog.far = lerp(d + 44, 34, m);
  }
  // World position to screen pixels, for floating text.
  screen(x, y, z) { V.set(x, y, z).project(this.cam); return [(V.x + 1) / 2 * this.w, (1 - V.y) / 2 * this.h]; }
  // Drop the resolution if the computer can't keep up.
  pace(ms) { this.slowFrames = ms > 24 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2); if (this.slowFrames > 50 && this.scaleQ > .55) { this.scaleQ *= .8; this.slowFrames = 0; if (this.scaleQ < .7) { this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.map?.dispose(); this.key.shadow.map = null; } this.size(this.w, this.h, this.dpr); } }
}
