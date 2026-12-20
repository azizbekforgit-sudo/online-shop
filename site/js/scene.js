// The 3D side of NYXRA: one real-time sneaker (free GLB) driven by scroll.
// Beats: hero → drag 360° → light-beam scan → macro sweep → colourway picker → three-shoe lineup.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GEOMETRY, TEXTURES } from '../models/shoe-data.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap, ScrollTrigger, reduceMotion } from './scroll.js';
import { translateNode, onLang } from './i18n.js';

// The glTF colour textures were split out of the original file (see docs/PLAN-3D-LANDING.md §7).
export const COLORWAYS = [
  { id: 'midnight', css: '#2a9bd6' },
  { id: 'beach', css: '#e3a9a6' },
  { id: 'street', css: '#ff4050' },
];
const LIME = new THREE.Color('#c8ff5a');
const BG = '#0b0b0f';
const SHOE_LENGTH = 4;                              // scene units; the model is normalised to this

// Camera / rig keyframes, one per beat. `shift` pushes the shoe sideways in the frame so it never sits under the text card.
const BEATS = ['hero', 'turn', 'scan', 'layers', 'mat', 'cfg', 'line'];
const KEYS = [
  /* hero   */ { rotY: -0.7, dist: 10.5, camY: 0.9, lookX: 0, lookY: 0.7, shift: 0.22, sweepOn: 0, line: 0, explode: 0, pY: -0.17 },
  /* turn   */ { rotY: 0.55, dist: 9.6, camY: 0.7, lookX: 0, lookY: 0.2, shift: -0.2, sweepOn: 0, line: 0, explode: 0, pY: 0.1 },
  /* scan   */ { rotY: 0.0, dist: 9.4, camY: 0.4, lookX: 0, lookY: 0.1, shift: 0.2, sweepOn: 0, line: 0, explode: 0, pY: 0.15 },
  /* layers */ { rotY: -0.5, dist: 12.8, camY: 1.5, lookX: 0, lookY: 1.0, shift: -0.25, sweepOn: 0, line: 0, explode: 1, pY: 0.12 },
  /* mat    */ { rotY: -0.95, dist: 5.6, camY: 0.9, lookX: -0.4, lookY: 0.35, shift: 0.2, sweepOn: 1, line: 0, explode: 0, pY: 0.12 },
  /* cfg    */ { rotY: 0.75, dist: 9.6, camY: 0.8, lookX: 0, lookY: 0.2, shift: -0.2, sweepOn: 0, line: 0, explode: 0, pY: 0.15 },
  /* line   */ { rotY: 0.25, dist: 18.5, camY: 1.2, lookX: 0, lookY: -1.5, shift: 0, sweepOn: 0, line: 1, explode: 0, pY: 0.02 },
];

// Exploded view: the GLB is one mesh, but it is made of separate shells (sole, upper, panels, laces, tongue, heel tab).
// We split it by connected shells at load time. off = how far each part travels (scene units), label = callout.
const LAYERS = {
  sole:     { off: [0, -1.0, 0], order: 0, label: { t: 'lab.sole', n: 'lab.sole.n', f: [0.9, 0.55, 0.5], dir: 'right', len: 34 } },
  upper:    { off: [0, 0, 0], order: 1, label: { t: 'lab.up', n: 'lab.up.n', f: [0.9, 0.35, 0.5], dir: 'right', len: 34 } },
  'panel+': { off: [0, 0.1, 1.15], order: 2, label: { t: 'lay.panel', n: 'lay.panel.n', f: [0.3, 0.3, 0.5], dir: 'down', len: 46 } },
  'panel-': { off: [0, 0.1, -1.15], order: 2 },
  laces:    { off: [0, 0.95, 0], order: 3, label: { t: 'lay.tongue', n: 'lay.tongue.n', f: [0.9, 0.5, 0.5], dir: 'right', len: 34 } },
  tongue:   { off: [0.1, 1.9, 0], order: 4, label: { t: 'lay.laces', n: 'lay.laces.n', f: [0.5, 0.97, 0.5], dir: 'up', len: 46 } },
  heel:     { off: [-1.1, 0.45, 0], order: 5, label: { t: 'lay.heel', n: 'lay.heel.n', f: [0.5, 0.7, 0.5], dir: 'up', len: 150 } },
};

// Scan callouts: anchor = fraction of the shoe's bounding box (x length, y height, z width); thr = beam height at which it appears.
const LABELS = [
  { k: 'top', f: [0.2, 0.9, 0.72], thr: 0.84, dir: 'up', len: 70 },
  { k: 'up', f: [0.6, 0.6, 0.92], thr: 0.5, dir: 'up', len: 120 },
  { k: 'mid', f: [0.74, 0.2, 0.92], thr: 0.2, dir: 'down', len: 120 },
  { k: 'sole', f: [0.34, 0.06, 0.92], thr: 0.04, dir: 'down', len: 70 },
];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));

// Group triangles by connected shells (welded by position), classify each shell by where it sits on the shoe.
function splitShells(geo) {
  const pos = geo.attributes.position, idx = geo.index.array, n = pos.count;
  const weld = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    if (!weld.has(key)) weld.set(key, i);
    rep[i] = weld.get(key);
  }
  const par = Int32Array.from({ length: n }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(rep[idx[t]]), b = find(rep[idx[t + 1]]), c = find(rep[idx[t + 2]]);
    par[b] = a; par[find(c)] = find(a);
  }
  geo.computeBoundingBox();
  const B = geo.boundingBox, TX = B.max.x - B.min.x, TY = B.max.y - B.min.y;
  const shells = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const id = find(rep[idx[t]]);
    let sh = shells.get(id);
    if (!sh) shells.set(id, (sh = { tris: [], min: new THREE.Vector3(1e9, 1e9, 1e9), max: new THREE.Vector3(-1e9, -1e9, -1e9) }));
    for (let k = 0; k < 3; k++) { const v = idx[t + k]; sh.tris.push(v); sh.min.min(new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v))); sh.max.max(new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v))); }
  }
  const groups = {};
  shells.forEach((sh) => {
    const c = sh.min.clone().add(sh.max).multiplyScalar(0.5);
    const fx = (c.x - B.min.x) / TX, fy = (c.y - B.min.y) / TY, tris = sh.tris.length / 3;
    let key;
    if ((sh.max.x - sh.min.x) > 0.8 * TX && sh.max.y < B.min.y + 0.35 * TY) key = 'sole';
    else if (tris > 4000) key = 'upper';
    else if (fx < 0.14) key = 'heel';
    else if (sh.max.y > B.min.y + 0.9 * TY && tris > 1500) key = 'tongue';
    else if (Math.abs(c.z) > 0.17 && sh.max.y < B.min.y + 0.55 * TY) key = c.z > 0 ? 'panel+' : 'panel-';
    else if (tris < 3000 && fx > 0.3 && fy > 0.3) key = 'laces';
    else key = 'upper';
    (groups[key] ||= []).push(...sh.tris);
  });
  return groups;
}

export async function initScene({ onProgress = () => {} } = {}) {
  const canvas = document.getElementById('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    console.warn('WebGL unavailable — showing the plain page', err);
    document.documentElement.classList.add('nogl');
    return null;
  }
  const isPhone = () => innerWidth < 800;
  const maxDpr = () => Math.min(devicePixelRatio || 1, isPhone() ? 1.5 : 2);
  const quality = { dpr: maxDpr() };
  renderer.setPixelRatio(quality.dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 22, 46);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;

  // ----- light: warm key left-top, cold rim behind, lime kicker below, lime cursor light -----
  const key = new THREE.DirectionalLight('#ffd9b0', 2.4); key.position.set(-4, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight('#7fa6ff', 3.6); rim.position.set(5, 3, -5); scene.add(rim);
  const kicker = new THREE.PointLight(LIME, 14, 14, 2); kicker.position.set(0, -2.4, -1.5); scene.add(kicker);
  const cursorLight = new THREE.PointLight('#d8ff8a', 26, 12, 2); cursorLight.position.set(0, 1, 3); scene.add(cursorLight);
  const sweepLight = new THREE.PointLight('#f2ffd2', 0, 9, 2); scene.add(sweepLight);

  // ----- load the shoe + 3 colour textures with one real progress bar -----
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(loaded / total);
  const gltfLoader = new GLTFLoader(manager);
  const texLoader = new THREE.TextureLoader(manager);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // Everything is bundled as JS (base64): no fetch(), no blob:, no .glb/.webp files, no WebAssembly.
  // That keeps the model loading on locked-down hosts (strict CSP, static hosts that only serve scripts).
  const loadShoe = () => new Promise((resolve, reject) => {
    manager.itemStart('shoe');
    const bin = atob(GEOMETRY); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    gltfLoader.parse(bytes.buffer, '', (g) => { manager.itemEnd('shoe'); resolve(g); }, (e) => { manager.itemEnd('shoe'); reject(e); });
  });
  const loadImg = (uri) => new Promise((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('texture decode failed'));
    manager.itemStart(uri.slice(-24)); img.src = uri;
  }).finally(() => manager.itemEnd(uri.slice(-24)));
  const toTex = async (uri, srgb) => {
    const tx = new THREE.Texture(await loadImg(uri)); tx.flipY = false; tx.needsUpdate = true; tx.anisotropy = maxAniso;
    tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return tx;
  };
  const [gltf, orm, normalTex, ...textures] = await Promise.all([
    loadShoe(), toTex(TEXTURES.orm, false), toTex(TEXTURES.normal, false),
    ...COLORWAYS.map((c) => toTex(TEXTURES[c.id], true)),
  ]);

  let shoeMesh = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !shoeMesh) shoeMesh = o; });
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3()); const center = box.getCenter(new THREE.Vector3());
  const norm = SHOE_LENGTH / size.x;
  const shoe = gltf.scene; shoe.position.sub(center);          // centre the geometry on the origin
  const pivot = new THREE.Group(); pivot.add(shoe); pivot.scale.setScalar(norm);
  const dim = size.clone().multiplyScalar(norm);               // final length / height / width in scene units

  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);   // keeps everything BELOW y = constant
  const mats = COLORWAYS.map((_, i) => {
    const m = shoeMesh.material.clone();
    m.map = textures[i]; m.aoMap = m.roughnessMap = m.metalnessMap = orm; m.normalMap = normalTex;
    m.metalness = 1; m.roughness = 1; m.clippingPlanes = [plane]; m.needsUpdate = true;
    return m;
  });
  shoeMesh.material = mats[0];

  // split into layer meshes (the original mesh stays, hidden, as the source of the scan ghost / cut cap)
  const layerParent = shoeMesh.parent;
  layerParent.updateWorldMatrix(true, false);
  const kScale = new THREE.Vector3().setFromMatrixScale(layerParent.matrixWorld).x;   // geometry units → scene units
  const layers = [];
  const groups = splitShells(shoeMesh.geometry);
  for (const [key, tris] of Object.entries(groups)) {
    const cfg = LAYERS[key]; if (!cfg) continue;
    const g = new THREE.BufferGeometry();
    for (const name in shoeMesh.geometry.attributes) g.setAttribute(name, shoeMesh.geometry.attributes[name]);
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(tris), 1)); g.computeBoundingBox();
    const m = new THREE.Mesh(g, mats[0]); m.userData.layer = key;
    layerParent.add(m); layers.push({ key, mesh: m, cfg, off: new THREE.Vector3(...cfg.off).divideScalar(kScale) });
  }
  shoeMesh.visible = false; shoeMesh.userData.source = true;

  const rig = new THREE.Group(); rig.rotation.order = 'YXZ'; rig.add(pivot); scene.add(rig);

  // two flank shoes for the lineup beat (clones share geometry; each gets a different colourway)
  const flanks = [-1, 1].map(() => {
    const c = pivot.clone(true);
    c.traverse((o) => { if (o.isMesh) o.userData.isShoe = true; });
    const g = new THREE.Group(); g.add(c); g.visible = false; scene.add(g); return g;
  });

  // ----- scan visuals (added after cloning so flanks stay clean) -----
  const ghost = new THREE.Mesh(shoeMesh.geometry, new THREE.MeshBasicMaterial({ color: LIME, wireframe: true, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  const cap = new THREE.Mesh(shoeMesh.geometry, new THREE.MeshBasicMaterial({ color: '#b6f04a', side: THREE.BackSide, clippingPlanes: [plane], toneMapped: false }));
  ghost.visible = cap.visible = false; ghost.userData.fx = cap.userData.fx = true;
  shoeMesh.parent.add(ghost, cap);
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 64, 4, 128, 64, 126); r.addColorStop(0, 'rgba(200,255,90,.9)'); r.addColorStop(.35, 'rgba(200,255,90,.35)'); r.addColorStop(1, 'rgba(200,255,90,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 128); return new THREE.CanvasTexture(c);
  })();
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(dim.x * 1.5, dim.z * 2.2), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  beam.rotation.x = -Math.PI / 2; beam.visible = false; scene.add(beam);

  // light pool under the shoe + drifting dust (cheap atmosphere, no post-processing)
  const poolTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(200,255,90,.5)'); r.addColorStop(.5, 'rgba(200,255,90,.12)'); r.addColorStop(1, 'rgba(200,255,90,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })();
  const floorY = -dim.y / 2 - 0.55;
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, toneMapped: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = floorY; scene.add(pool);
  const DUST = 220; const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) { dustPos[i * 3] = (Math.random() - .5) * 22; dustPos[i * 3 + 1] = (Math.random() - .5) * 9; dustPos[i * 3 + 2] = (Math.random() - .5) * 10 - 1; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: LIME, size: 0.035, transparent: true, opacity: 0.45, depthWrite: false, sizeAttenuation: true, toneMapped: false }));
  scene.add(dust);

  // ----- callouts -----
  const makeCallout = (title, note, dir, len) => {
    const el = document.createElement('div');
    el.className = 'callout ' + dir;
    el.style.setProperty('--len', len + 'px');
    el.innerHTML = `<span class="tx"><b data-i18n="${title}"></b><i data-i18n="${note}"></i></span>`;
    document.body.appendChild(el); translateNode(el);
    return el;
  };
  const callouts = LABELS.map((L) => {
    const el = makeCallout(`lab.${L.k}`, `lab.${L.k}.n`, L.dir, L.len);
    return { el, L, w: 0, h: 0, anchor: new THREE.Vector3((L.f[0] - .5) * dim.x, (L.f[1] - .5) * dim.y, (L.f[2] - .5) * dim.z) };
  });
  const layerCallouts = layers.filter((l) => l.cfg.label).map((l) => {
    const Lb = l.cfg.label; const bb = l.mesh.geometry.boundingBox;
    const anchor = new THREE.Vector3(bb.min.x + (bb.max.x - bb.min.x) * Lb.f[0], bb.min.y + (bb.max.y - bb.min.y) * Lb.f[1], bb.min.z + (bb.max.z - bb.min.z) * Lb.f[2]);
    return { el: makeCallout(Lb.t, Lb.n, Lb.dir, Lb.len), L: Lb, layer: l, anchor, w: 0, h: 0 };
  });
  const measureLabels = () => requestAnimationFrame(() => [...callouts, ...layerCallouts].forEach((c) => { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; }));
  onLang(measureLabels); measureLabels();

  // ----- scroll-driven state: one object, tweened by ScrollTrigger, read by the render loop -----
  const S = { ...KEYS[0] };
  BEATS.forEach((id, i) => {
    if (!i) return;
    gsap.fromTo(S, { ...KEYS[i - 1] }, {
      ...KEYS[i], ease: 'none', immediateRender: false,
      scrollTrigger: { trigger: '#' + id, start: 'top 72%', end: 'top 22%', scrub: reduceMotion ? true : 0.8 },
    });
  });
  const storyTrig = ScrollTrigger.create({ trigger: '#story', start: 'top bottom', end: 'bottom top' });
  const scanTrig = ScrollTrigger.create({ trigger: '#scan', start: 'top 18%', end: 'bottom 78%' });
  const matTrig = ScrollTrigger.create({ trigger: '#mat', start: 'top 35%', end: 'bottom 85%' });
  const turnTrig = ScrollTrigger.create({ trigger: '#turn', start: 'top 60%', end: 'bottom 40%' });
  const meter = document.getElementById('scan-meter');

  // ----- input: damped cursor tilt + drag-to-rotate with inertia -----
  const ptr = { x: 0, y: 0, nx: 0, ny: 0 };
  addEventListener('pointermove', (e) => { ptr.nx = e.clientX / innerWidth - 0.5; ptr.ny = e.clientY / innerHeight - 0.5; });
  const drag = { on: false, rot: 0, vel: 0, last: 0, idle: 0 };
  canvas.addEventListener('pointerdown', (e) => { drag.on = true; drag.last = e.clientX; drag.vel = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.on) return;
    const dx = e.clientX - drag.last; drag.last = e.clientX;
    drag.rot += dx * 0.009; drag.vel = dx * 0.009; drag.idle = 0;
    document.querySelector('.hint')?.classList.add('done');
  });
  const endDrag = () => { drag.on = false; };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

  // ----- colour switching -----
  const pulse = { v: 0 };
  let color = 0;
  const applyFlankColors = () => {
    const others = COLORWAYS.map((_, i) => i).filter((i) => i !== color);
    flanks.forEach((g, k) => g.traverse((o) => { if (o.isMesh) o.material = mats[others[k]]; }));
  };
  function setColor(i, animate = true) {
    color = i; shoeMesh.material = mats[i]; layers.forEach((l) => { l.mesh.material = mats[i]; }); applyFlankColors();
    if (animate && !reduceMotion) gsap.fromTo(pulse, { v: 1 }, { v: 0, duration: 0.9, ease: 'expo.out', overwrite: true });
  }
  applyFlankColors();

  // ----- sizing -----
  const view = { w: 1, h: 1 };
  function resize() {
    view.w = innerWidth; view.h = innerHeight;
    quality.dpr = Math.min(quality.dpr, maxDpr());
    renderer.setPixelRatio(quality.dpr); renderer.setSize(view.w, view.h, false);
    camera.aspect = view.w / view.h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  // ----- render loop (gsap ticker is the single clock) -----
  const tmp = new THREE.Vector3(); const look = new THREE.Vector3();
  let acc = 0, frames = 0, time = 0;
  gsap.ticker.add((_t, delta) => {
    const dt = Math.min(delta / 1000, 0.05);
    if (!storyTrig.isActive) return;                          // nothing to draw once the story is scrolled past
    time += dt;

    // adaptive quality: lower the pixel ratio if frames get slow
    acc += dt; frames++;
    if (acc > 1.2) {
      const ms = (acc / frames) * 1000; acc = frames = 0;
      if (ms > 26 && quality.dpr > 1) { quality.dpr = Math.max(1, quality.dpr - 0.25); resize(); }
    }

    // input smoothing
    ptr.x = damp(ptr.x, ptr.nx, 6, dt); ptr.y = damp(ptr.y, ptr.ny, 6, dt);
    if (!drag.on) { drag.rot += drag.vel; drag.vel *= Math.pow(0.04, dt); drag.idle += dt; }
    if (!drag.on && drag.idle > (turnTrig.isActive ? 4 : 0.6)) drag.rot = damp(drag.rot, 0, 1.6, dt);   // eases back, but lingers while the 360° beat is on screen

    // scan phases from the section's scroll progress
    const p = scanTrig.progress;
    const bottom = -dim.y / 2, top = dim.y / 2;
    let beamF = -1, ghostA = 0, c = 99;
    if (p > 0 && p < 1) {
      if (p < 0.1) { const k = p / 0.1; c = THREE.MathUtils.lerp(top + 0.3, bottom, k); beamF = -2 + k; ghostA = k; }
      else if (p < 0.9) { beamF = (p - 0.1) / 0.8; c = bottom + beamF * dim.y; ghostA = 1; }
      else { const k = (p - 0.9) / 0.1; c = top + 0.3 * k; beamF = 1 + k; ghostA = 1 - k; }
    }
    const scanning = p > 0 && p < 1;

    // rig pose
    const bob = reduceMotion ? 0 : Math.sin(time * 0.9) * 0.07;
    const sc = 1 + pulse.v * 0.05;
    rig.position.y = bob; rig.scale.setScalar(sc);
    rig.rotation.y = S.rotY + drag.rot + (reduceMotion ? 0 : Math.sin(time * 0.35) * 0.05);
    rig.rotation.x = ptr.y * 0.18; rig.rotation.z = -ptr.x * 0.1;
    plane.constant = rig.position.y + c;
    ghost.visible = scanning && ghostA > 0.01; cap.visible = scanning && c < top + 0.2 && c > bottom - 0.1;
    ghost.material.opacity = ghostA * 0.16;
    beam.visible = cap.visible; beam.position.y = rig.position.y + c; beam.rotation.z = rig.rotation.y;
    beam.material.opacity = scanning ? 0.85 : 0;
    meter && (meter.style.transform = `scaleX(${Math.max(0, Math.min(1, p))})`);

    // flanks (lineup)
    flanks.forEach((g, k) => {
      const side = k ? 1 : -1;
      g.visible = S.line > 0.002;
      g.position.set(side * THREE.MathUtils.lerp(16, 5.0, S.line), bob * (k ? -1 : 1), side * -0.6 * S.line);
      g.rotation.set(0, S.rotY + drag.rot * 0.5 - side * 0.35, 0);
    });

    // lights
    cursorLight.position.set(ptr.x * 9, -ptr.y * 5 + 1.2, 3.2);
    cursorLight.intensity = 26 * (1 - S.sweepOn * 0.8) + pulse.v * 60;
    sweepLight.intensity = 70 * S.sweepOn; sweepLight.position.set(THREE.MathUtils.lerp(-3, 3, matTrig.progress), 1.2, 2.6);
    pool.material.opacity = 0.5 + pulse.v * 0.5; pool.position.y = floorY + rig.position.y * 0.3;

    // dust drift
    if (!reduceMotion) {
      const a = dustGeo.attributes.position;
      for (let i = 0; i < DUST; i++) { let y = a.getY(i) + dt * (0.08 + (i % 5) * 0.02); if (y > 4.5) y = -4.5; a.setY(i, y); }
      a.needsUpdate = true;
    }

    // camera (phones: portrait → step back, lift the shoe into the top half because the copy card sits below)
    const phone = isPhone(); const aspect = view.w / view.h;
    const dScale = aspect < 1 ? Math.min(2.2, Math.max(1, 0.98 / aspect)) : 1;
    camera.position.set(ptr.x * 0.5, S.camY - ptr.y * 0.3, S.dist * dScale);
    look.set(S.lookX, S.lookY, 0); camera.lookAt(look);
    camera.setViewOffset(view.w, view.h, -(phone ? 0 : S.shift) * view.w, phone ? S.pY * view.h : 0, view.w, view.h);

    // exploded view: every shell slides along its own direction, staggered bottom → top
    const wantSide = S.explode > 0.02 ? THREE.DoubleSide : THREE.FrontSide;
    if (mats[0].side !== wantSide) mats.forEach((m) => { m.side = wantSide; m.needsUpdate = true; });
    layers.forEach((l) => {
      const e = smooth(l.cfg.order * 0.07, l.cfg.order * 0.07 + 0.6, S.explode);
      l.mesh.position.copy(l.off).multiplyScalar(e);
    });

    // callouts follow their points on the shoe
    rig.updateMatrixWorld(true);
    const show = scanning ? 1 : 0;
    callouts.forEach((cl) => {
      const vis = show * smooth(cl.L.thr - 0.02, cl.L.thr + 0.06, beamF) * (1 - smooth(1, 1.9, beamF));
      cl.el.style.opacity = vis.toFixed(3);
      if (vis < 0.01) return;
      tmp.copy(cl.anchor).applyMatrix4(rig.matrixWorld).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * view.w, y = (-tmp.y * 0.5 + 0.5) * view.h;
      const w = cl.w || 120, h = cl.h || 100;
      cl.el.style.transform = cl.L.dir === 'up' ? `translate(${x - w / 2}px,${y - h + 5}px)` : `translate(${x - w / 2}px,${y - 5}px)`;
    });

    const lv = smooth(0.7, 0.96, S.explode);
    layerCallouts.forEach((cl) => {
      cl.el.style.opacity = lv.toFixed(3);
      if (lv < 0.01) return;
      tmp.copy(cl.anchor).applyMatrix4(cl.layer.mesh.matrixWorld).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * view.w, y = (-tmp.y * 0.5 + 0.5) * view.h;
      const w = cl.w || 120, h = cl.h || 100;
      // a label that would run off the right edge (phones) flips to the left of its anchor instead
      const flipLeft = cl.L.dir === 'right' && x + cl.L.len + w + 14 > view.w;
      cl.el.classList.toggle('left', flipLeft);
      cl.el.style.transform = flipLeft ? `translate(${x - cl.L.len - w + 5}px,${y - h / 2}px)` : cl.L.dir === 'right' ? `translate(${x - 5}px,${y - h / 2}px)` : cl.L.dir === 'up' ? `translate(${x - w / 2}px,${y - h + 5}px)` : `translate(${x - w / 2}px,${y - 5}px)`;
    });

    renderer.render(scene, camera);
  });

  window.__scene = { S, layers };   // debugging handle

  // ----- thumbnails for the catalogue, rendered once from the same model -----
  async function renderThumbs(w = 720, h = 500) {
    const r2 = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r2.setPixelRatio(1); r2.setSize(w, h, false);
    r2.outputColorSpace = THREE.SRGBColorSpace; r2.toneMapping = THREE.AgXToneMapping;
    const s2 = new THREE.Scene();
    s2.environment = new THREE.PMREMGenerator(r2).fromScene(new RoomEnvironment(), 0.04).texture; s2.environmentIntensity = 0.55;
    const k2 = new THREE.DirectionalLight('#ffe2c2', 2.6); k2.position.set(-4, 6, 5); s2.add(k2);
    const r2l = new THREE.DirectionalLight('#8fb0ff', 3.2); r2l.position.set(5, 2, -5); s2.add(r2l);
    const cam2 = new THREE.PerspectiveCamera(28, w / h, 0.1, 50); cam2.position.set(0, 1.4, 10.6); cam2.lookAt(0, 0.05, 0);
    const holder = new THREE.Group(); holder.rotation.set(0.05, -0.62, 0); s2.add(holder);
    const clone = pivot.clone(true); holder.add(clone);
    clone.traverse((o) => { if (o.userData.fx) o.visible = false; });
    const out = [];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i].clone(); m.clippingPlanes = []; m.needsUpdate = true;
      clone.traverse((o) => { if (o.isMesh && !o.userData.fx) o.material = m; });
      r2.render(s2, cam2);
      out.push(r2.domElement.toDataURL('image/webp', 0.92));
    }
    r2.dispose(); r2.forceContextLoss();
    return out;
  }

  return { setColor, renderThumbs, COLORWAYS };
}
