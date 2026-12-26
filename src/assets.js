import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { worldNoise } from './noise.js';
import {
  buildWindTurbine,
  buildRadioTower,
  buildPalmTree,
  buildRoadsideOutpost,
  buildMegaRing,
  buildMegaPyramid,
  buildMegaSkyline,
  buildTrafficCar,
  buildRomanColonnade,
  buildRomanObelisk,
  buildAqueductSegment
} from './landmarks.js';

export function createAsphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Rich dark asphalt base
  ctx.fillStyle = '#1d2028';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle worn tire tracks in left & right lanes
  const drawTrack = (cx) => {
    const grad = ctx.createLinearGradient(cx - 48, 0, cx + 48, 0);
    grad.addColorStop(0, 'rgba(10,12,16,0)');
    grad.addColorStop(0.5, 'rgba(10,12,16,0.34)');
    grad.addColorStop(1, 'rgba(10,12,16,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 48, 0, 96, 512);
  };
  drawTrack(145);
  drawTrack(367);

  // Fine aggregate grain
  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp edge lines
  ctx.fillStyle = 'rgba(235, 240, 250, 0.55)';
  ctx.fillRect(14, 0, 6, 512);
  ctx.fillRect(492, 0, 6, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = 4;
  return tex;
}

export function normalizeAssetToGround(object, targetHeight = null) {
  object.updateMatrixWorld(true);
  if (targetHeight !== null) {
    const preBox = new THREE.Box3().setFromObject(object);
    const preSize = new THREE.Vector3();
    preBox.getSize(preSize);
    const scale = targetHeight / Math.max(preSize.y, 0.001);
    object.scale.multiplyScalar(scale);
    object.updateMatrixWorld(true);
  }

  const box = new THREE.Box3().setFromObject(object);
  const center = new THREE.Vector3();
  box.getCenter(center);

  object.position.x -= center.x;
  object.position.z -= center.z;
  object.position.y -= box.min.y;

  const wrapper = new THREE.Group();
  wrapper.add(object);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

export function attachFoundationPlinth(group, width, depth, mat) {
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width, 3.5, depth), mat);
  plinth.position.y = -1.75; // extends strictly from y = 0 down to y = -3.5
  plinth.castShadow = false;
  plinth.receiveShadow = true;
  group.add(plinth);
}

export function createAsphaltRoughnessMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // High roughness base (light gray = rougher)
  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(0, 0, 512, 512);

  // Smoother, slightly glossier worn tire tracks (darker = smoother)
  const drawTrack = (cx) => {
    const grad = ctx.createLinearGradient(cx - 46, 0, cx + 46, 0);
    grad.addColorStop(0, 'rgba(130,130,130,0)');
    grad.addColorStop(0.5, 'rgba(115,115,115,0.65)');
    grad.addColorStop(1, 'rgba(130,130,130,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 46, 0, 92, 512);
  };
  drawTrack(145);
  drawTrack(367);

  // Micro aggregate noise for bump/roughness sparkle
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 130 + Math.floor(Math.random() * 115);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = 4;
  return tex;
}

export function createWetAsphaltRoughnessMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Wet base (darker = glossier)
  ctx.fillStyle = '#5a5a5a';
  ctx.fillRect(0, 0, 512, 512);

  // Specular puddle / wet-streak patches
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rx = 18 + Math.random() * 44;
    const ry = 36 + Math.random() * 90;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
    grad.addColorStop(0, 'rgba(18,18,18,0.85)');
    grad.addColorStop(1, 'rgba(90,90,90,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = 4;
  return tex;
}

function sampleSeamlessNoise(u, v, scale, fn) {
  const sx = u * scale;
  const sy = v * scale;
  const n00 = fn(sx, sy);
  const n10 = fn(sx - scale, sy);
  const n01 = fn(sx, sy - scale);
  const n11 = fn(sx - scale, sy - scale);
  const nx0 = n00 * (1 - u) + n10 * u;
  const nx1 = n01 * (1 - u) + n11 * u;
  return nx0 * (1 - v) + nx1 * v;
}

export function createTerrainBumpMap() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = sampleSeamlessNoise(u, v, 8, (nx, ny) => worldNoise.fbm(nx + 12.3, ny + 4.7, 3));
      const ridge = sampleSeamlessNoise(u, v, 14, (nx, ny) => worldNoise.ridged(nx + 3.1, ny + 19.4, 3));
      // Directional sand-ripple / grass-tuft micro-relief + fine pebble grain
      const ripple = Math.sin(u * Math.PI * 16 + macro * 4.5) * 0.14;
      const grain = worldNoise.sample(x * 0.75, y * 0.75) * 0.34;
      const val = THREE.MathUtils.clamp(0.5 + macro * 0.34 + (ridge - 0.25) * 0.32 + ripple + grain, 0, 1);
      const c = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      data[idx] = c;
      data[idx + 1] = c;
      data[idx + 2] = c;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 6);
  tex.anisotropy = 4;
  return tex;
}

export function createSoftGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(0.9, 1.9);
  ctx.translate(-64, -128);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  ctx.restore();
  return new THREE.CanvasTexture(canvas);
}

export const softGlowTexture = createSoftGlowTexture();

export function createTerrainTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const organic = sampleSeamlessNoise(u, v, 10, (nx, ny) => worldNoise.warpedFbm(nx + 5.2, ny + 14.1, 3));
      // Crisp grass-fiber & sand-grain directional noise
      const fiber = worldNoise.sample(x * 0.22, y * 0.92) * 0.22;
      const sandGrain = worldNoise.sample(x * 0.95, y * 0.95) * 0.28;
      const lum = THREE.MathUtils.clamp(0.76 + organic * 0.34 + fiber + sandGrain, 0.32, 1.0);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(lum * 246);
      data[idx + 1] = Math.round(lum * 252);
      data[idx + 2] = Math.round(lum * 240);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 6);
  tex.anisotropy = 4;
  return tex;
}

export function createWindowGridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Dark recessed glass facade
  ctx.fillStyle = '#080b12';
  ctx.fillRect(0, 0, 256, 512);

  const floors = 22;
  const floorH = 512 / floors;

  for (let f = 0; f < floors; f++) {
    const y = f * floorH + 4;
    const stripH = floorH * 0.48;
    // Recessed dark glass band
    ctx.fillStyle = '#111726';
    ctx.fillRect(10, y, 236, stripH);

    // Randomly lit horizontal window segments (clean architectural strips, not checkerboard)
    const floorLit = ((f * 17 + 3) % 7) > 1;
    if (floorLit) {
      let x = 14;
      while (x < 236) {
        const segW = 24 + ((f * 13 + x * 7) % 44);
        const isOn = ((f * 11 + x * 3) % 5) !== 0;
        if (isOn) {
          const brightness = 205 + ((f * 19 + x) % 50);
          ctx.fillStyle = `rgb(${brightness}, ${brightness - 6}, ${brightness - 18})`;
          ctx.fillRect(x, y + 1, Math.min(segW, 242 - x), stripH - 2);
        }
        x += segW + 8;
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const windowGridTex = createWindowGridTexture();

export function buildProceduralCar() {
  const car = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.26, metalness: 0.55 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x151926, roughness: 0.12, metalness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x222634, roughness: 0.6 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.75 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b5e });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.56, 4.4), bodyMat);
  chassis.position.y = 0.52;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  car.add(chassis);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 1.5), bodyMat);
  hood.position.set(0, 0.76, -1.2);
  hood.rotation.x = 0.08;
  hood.castShadow = true;
  car.add(hood);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.52, 2.05), cabinMat);
  cabin.position.set(0, 0.98, 0.25);
  cabin.castShadow = true;
  car.add(cabin);

  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.34), trimMat);
  spoiler.position.set(0, 1.05, 2.02);
  spoiler.castShadow = true;
  car.add(spoiler);

  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.13, 0.08), tailMat);
  tailL.position.set(-0.62, 0.62, 2.2);
  car.add(tailL);
  const tailR = tailL.clone();
  tailR.position.x = 0.62;
  car.add(tailR);

  const headL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.08), headMat);
  headL.position.set(-0.66, 0.56, -2.2);
  car.add(headL);
  const headR = headL.clone();
  headR.position.x = 0.66;
  car.add(headR);

  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  [
    [-1.02, 0.38, -1.35, true],
    [1.02, 0.38, -1.35, true],
    [-1.02, 0.38, 1.38, false],
    [1.02, 0.38, 1.38, false]
  ].forEach(([x, y, z, isFront]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(x, y, z);
    w.name = 'car_wheel';
    w.userData.isWheel = true;
    w.userData.isFrontWheel = isFront;
    w.castShadow = true;
    car.add(w);
  });

  return car;
}

export function buildProceduralTree() {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e342e, flatShading: true, roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.44, 3.2, 7), trunkMat);
  trunk.position.y = 1.6;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  trunk.userData.keepMat = true;
  g.add(trunk);

  const branchGeo = new THREE.CylinderGeometry(0.08, 0.16, 1.5, 5);
  const b1 = new THREE.Mesh(branchGeo, trunkMat);
  b1.position.set(0.48, 2.4, 0.15);
  b1.rotation.z = -0.65;
  b1.userData.keepMat = true;
  b1.castShadow = true;
  g.add(b1);

  const b2 = new THREE.Mesh(branchGeo, trunkMat);
  b2.position.set(-0.42, 2.6, -0.2);
  b2.rotation.z = 0.6;
  b2.rotation.x = -0.25;
  b2.userData.keepMat = true;
  b2.castShadow = true;
  g.add(b2);

  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x4cc9f0, flatShading: true, roughness: 0.78 });
  const clusters = [
    [0, 3.8, 0, 1.55, 1.0],
    [0.95, 3.2, 0.35, 1.1, 0.88],
    [-0.88, 3.35, -0.35, 1.15, 0.92],
    [0.2, 4.85, -0.15, 1.12, 1.05],
    [-0.25, 4.3, 0.6, 0.92, 0.88]
  ];
  clusters.forEach(([x, y, z, r, sy]) => {
    const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), foliageMat);
    canopy.position.set(x, y, z);
    canopy.scale.set(1.12, sy, 1.12);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    canopy.name = 'prop_accent';
    g.add(canopy);
  });
  return g;
}

export function buildProceduralPine() {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, flatShading: true, roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.36, 2.4, 6), trunkMat);
  trunk.position.y = 1.2;
  trunk.castShadow = true;
  trunk.userData.keepMat = true;
  g.add(trunk);

  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2ec4b6, flatShading: true, roughness: 0.78 });
  for (let i = 0; i < 4; i++) {
    const r = 2.1 - i * 0.42;
    const h = 2.4 - i * 0.25;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), foliageMat);
    cone.position.y = 2.5 + i * 1.45;
    cone.rotation.y = i * 0.4;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);
  }
  return g;
}

export function buildProceduralCrystal() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x7cf6ff,
    emissive: 0x2266aa,
    emissiveIntensity: 0.35,
    flatShading: true,
    roughness: 0.2,
    metalness: 0.4
  });
  const shards = [
    [0, 2.8, 0, 0.75, 5.6, 0, 0],
    [0.9, 1.8, 0.4, 0.48, 3.6, 0.22, -0.35],
    [-0.8, 2.0, -0.3, 0.52, 4.0, -0.18, 0.32],
    [0.3, 1.4, -0.8, 0.4, 2.8, -0.35, -0.12]
  ];
  shards.forEach(([x, y, z, r, h, rx, rz]) => {
    const s = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mat);
    s.position.set(x, y, z);
    s.rotation.set(rx, Math.random() * Math.PI, rz);
    s.castShadow = true;
    s.receiveShadow = true;
    g.add(s);
  });
  return g;
}

export function buildProceduralMonolith() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e2230, flatShading: true, roughness: 0.35, metalness: 0.6 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 10.5, 1.1), bodyMat);
  slab.position.y = 5.25;
  slab.rotation.z = 0.08;
  slab.castShadow = true;
  slab.receiveShadow = true;
  g.add(slab);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0x7cf6ff });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.1, 8, 32), ringMat);
  ring.position.y = 7.2;
  ring.rotation.x = Math.PI / 3;
  ring.userData.keepEmissive = true;
  ring.userData.spinRing = true;
  g.add(ring);

  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 2.3, 1.3, bodyMat);
  return normalized;
}

export function buildProceduralTorusSculpture() {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2b3042, flatShading: true, roughness: 0.5, metalness: 0.4 });
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 1.4, 8), baseMat);
  ped.position.y = 0.7;
  ped.castShadow = true;
  ped.receiveShadow = true;
  g.add(ped);

  const r1 = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.24, 10, 28), baseMat);
  r1.position.y = 4.0;
  r1.rotation.y = 0.5;
  r1.castShadow = true;
  r1.userData.spinRing = true;
  g.add(r1);

  const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.18, 10, 24), baseMat);
  r2.position.y = 4.0;
  r2.rotation.x = 0.8;
  r2.castShadow = true;
  r2.userData.spinRing = true;
  g.add(r2);

  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.75, 0),
    new THREE.MeshBasicMaterial({ color: 0xff8fe5 })
  );
  core.position.y = 4.0;
  core.userData.keepEmissive = true;
  g.add(core);
  return g;
}

export function buildProceduralPrismCluster() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x8093f1, flatShading: true, roughness: 0.3, metalness: 0.5 });
  const heights = [1.4, 3.8, 6.2];
  const scales = [1.3, 1.0, 0.7];
  heights.forEach((h, idx) => {
    const oct = new THREE.Mesh(new THREE.OctahedronGeometry(scales[idx], 0), mat);
    oct.position.y = h;
    oct.rotation.y = idx * 0.7;
    oct.castShadow = true;
    oct.receiveShadow = true;
    if (idx > 0) oct.userData.spinRing = true;
    g.add(oct);
  });
  return g;
}

export function buildProceduralArch() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x394058, flatShading: true, roughness: 0.55, metalness: 0.35 });
  const legL = new THREE.Mesh(new THREE.BoxGeometry(1.3, 9.0, 1.3), mat);
  legL.position.set(-3.2, 4.5, 0);
  legL.castShadow = true;
  legL.receiveShadow = true;
  const legR = legL.clone();
  legR.position.x = 3.2;

  const beam = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.2, 1.5), mat);
  beam.position.set(0, 9.2, 0);
  beam.castShadow = true;

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 0.25, 1.65),
    new THREE.MeshBasicMaterial({ color: 0x7cf6ff })
  );
  trim.position.set(0, 8.5, 0);
  trim.userData.keepEmissive = true;

  g.add(legL, legR, beam, trim);

  const normalized = normalizeAssetToGround(g);
  // Plinths under both arch legs extending from y = 0 to y = -3.5
  const plinthL = new THREE.Mesh(new THREE.BoxGeometry(1.35, 3.5, 1.35), mat);
  plinthL.position.set(-3.2, -1.75, 0);
  plinthL.receiveShadow = true;
  const plinthR = plinthL.clone();
  plinthR.position.x = 3.2;
  normalized.add(plinthL, plinthR);
  return normalized;
}

export function buildProceduralLightPylon() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1a1e29, roughness: 0.45, metalness: 0.75 });

  // Sleek vertical post
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 4.6, 8), poleMat);
  pole.position.y = 2.3;
  pole.castShadow = true;
  pole.userData.keepMat = true;
  g.add(pole);

  // Angled cantilever arm reaching slightly toward the road (-X when placed on right, rotated by world)
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.5, 6), poleMat);
  arm.position.set(0, 4.75, 0.55);
  arm.rotation.x = Math.PI / 3;
  arm.castShadow = true;
  arm.userData.keepMat = true;
  g.add(arm);

  // Streamlined lamp housing
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.58), poleMat);
  head.position.set(0, 5.1, 1.15);
  head.userData.keepMat = true;
  g.add(head);

  // Warm / DNA-accented emissive bulb
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.08, 0.42),
    new THREE.MeshBasicMaterial({ color: 0xffe4b5 })
  );
  bulb.position.set(0, 5.02, 1.15);
  bulb.userData.keepEmissive = true;
  g.add(bulb);

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: softGlowTexture,
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  glowSprite.position.set(0, 4.98, 1.15);
  glowSprite.scale.set(1.2, 1.2, 1);
  glowSprite.userData.keepEmissive = true;
  g.add(glowSprite);

  // Subtle radial light-pool decal on the road/shoulder beneath the lamp
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(2.6, 20),
    new THREE.MeshBasicMaterial({
      map: softGlowTexture,
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.22, 1.15);
  pool.userData.keepEmissive = true;
  g.add(pool);

  return g;
}

export function buildProceduralBoulder() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b7280, flatShading: true, roughness: 0.9 });
  const main = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), mat);
  main.position.y = 0.75;
  main.scale.set(1.3, 0.85, 1.1);
  main.castShadow = true;
  main.receiveShadow = true;
  g.add(main);
  return g;
}

export function buildProceduralStructure() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3f4a6b, flatShading: true, roughness: 0.6 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x111522,
    emissive: 0x7cf6ff,
    emissiveMap: windowGridTex,
    emissiveIntensity: 0.95,
    roughness: 0.35
  });

  const podium = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.4, 4.2), bodyMat);
  podium.position.y = 1.2;
  podium.castShadow = true;
  podium.receiveShadow = true;
  g.add(podium);

  const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.2, 3.2), winMat);
  shaft.position.y = 2.4 + 3.1;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  shaft.userData.keepEmissive = true;
  g.add(shaft);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.2, 2.1), winMat);
  upper.position.y = 8.6 + 1.6;
  upper.castShadow = true;
  upper.receiveShadow = true;
  upper.userData.keepEmissive = true;
  g.add(upper);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.9, 1.8, 4), bodyMat);
  crown.rotation.y = Math.PI / 4;
  crown.position.y = 11.8 + 0.9;
  crown.castShadow = true;
  g.add(crown);

  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 4.2, 4.2, bodyMat);
  return normalized;
}

async function loadGLTFWithTimeout(loader, url, timeoutMs = 4500) {
  return Promise.race([
    loader.loadAsync(url),
    new Promise((_, reject) => setTimeout(() => reject(new Error('GLTF load timeout')), timeoutMs))
  ]);
}

export async function loadBaseAssets() {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('./assets/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const fallbackCar = normalizeAssetToGround(buildProceduralCar());
  const assets = {
    car: fallbackCar,
    cars: [],
    tree: normalizeAssetToGround(buildProceduralTree()),
    pine: normalizeAssetToGround(buildProceduralPine()),
    palm: buildPalmTree(),
    boulder: normalizeAssetToGround(buildProceduralBoulder()),
    building: buildProceduralStructure(),
    crystal: normalizeAssetToGround(buildProceduralCrystal()),
    monolith: buildProceduralMonolith(),
    torus: normalizeAssetToGround(buildProceduralTorusSculpture()),
    prism: normalizeAssetToGround(buildProceduralPrismCluster()),
    arch: buildProceduralArch(),
    pylon: normalizeAssetToGround(buildProceduralLightPylon()),
    turbine: buildWindTurbine(),
    radioTower: buildRadioTower(),
    outpost: buildRoadsideOutpost(),
    megaRing: buildMegaRing(),
    megaPyramid: buildMegaPyramid(),
    megaSkyline: buildMegaSkyline(),
    trafficCar: buildTrafficCar(),
    colonnade: buildRomanColonnade(),
    obelisk: buildRomanObelisk(),
    aqueduct: buildAqueductSegment(),
    lantern: null,
    damagedHelmet: null,
    ionDrive: null,
    antiqueCamera: null,
    boomBox: null
  };

  const tagCarMeshes = (root) => {
    root.traverse((child) => {
      const n = (child.name || '').toLowerCase();
      if (n.includes('wheel') || n.includes('tire')) {
        child.userData.isWheel = true;
        child.userData.isFrontWheel = n.includes('fl') || n.includes('fr') || n.includes('front');
      }
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  };

  const loadVehicle = async (url, targetHeight, rotY = 0, isPrimary = false) => {
    try {
      const gltf = await loadGLTFWithTimeout(gltfLoader, url, 5000);
      gltf.scene.rotation.y = rotY;
      tagCarMeshes(gltf.scene);
      const normalized = normalizeAssetToGround(gltf.scene, targetHeight);
      if (isPrimary) {
        assets.car = normalized;
        assets.cars.unshift(normalized);
      } else {
        assets.cars.push(normalized);
      }
    } catch (err) {
      console.info('Vehicle GLB skipped:', url, err.message);
    }
  };

  const loadOnlineProp = async (key, url, targetHeight, plinthSize = 0) => {
    try {
      const gltf = await loadGLTFWithTimeout(gltfLoader, url, 5000);
      gltf.scene.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      const wrapped = normalizeAssetToGround(gltf.scene, targetHeight);
      if (plinthSize > 0) {
        attachFoundationPlinth(wrapped, plinthSize, plinthSize, new THREE.MeshStandardMaterial({ color: 0x222634, roughness: 0.7 }));
      }
      assets[key] = wrapped;
    } catch (err) {
      console.info('Prop GLB skipped:', key, err.message);
    }
  };

  // Only await the local Ferrari GLB so startup never stalls on slow external CDNs
  await loadVehicle('./assets/models/ferrari.glb', 1.35, 0, true);

  // Load optional online GLB props in the background; if they finish later,
  // subsequent chunks/warps will automatically pick them up.
  Promise.allSettled([
    loadOnlineProp('lantern', 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/Lantern/glTF-Binary/Lantern.glb', 8.5, 1.8),
    loadOnlineProp('damagedHelmet', 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/DamagedHelmet/glTF-Binary/DamagedHelmet.glb', 6.5, 3.2),
    loadOnlineProp('ionDrive', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/PrimaryIonDrive.glb', 7.5, 3.0),
    loadOnlineProp('antiqueCamera', 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/AntiqueCamera/glTF-Binary/AntiqueCamera.glb', 7.0, 2.8),
    loadOnlineProp('boomBox', 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/BoomBox/glTF-Binary/BoomBox.glb', 5.5, 2.6)
  ]);

  if (assets.cars.length === 0) {
    assets.cars.push(fallbackCar);
  }
  return assets;
}
