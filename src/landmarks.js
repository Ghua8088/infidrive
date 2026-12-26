import * as THREE from 'three';
import { normalizeAssetToGround, attachFoundationPlinth, softGlowTexture } from './assets.js';

export function createGantrySignTexture(dimId = 404, accentHex = '#7cf6ff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#091814';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`NEXT EXIT: DIM-${dimId}`, 26, 56);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 28px monospace';
  ctx.fillText('∞ KM   //   KEEP CRUISING', 26, 100);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function createChevronTexture(accentHex = '#ffaa22') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0d1018';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  [48, 128, 208].forEach((cx) => {
    ctx.beginPath();
    ctx.moveTo(cx - 24, 24);
    ctx.lineTo(cx + 16, 64);
    ctx.lineTo(cx - 24, 104);
    ctx.stroke();
  });

  return new THREE.CanvasTexture(canvas);
}

export function createBillboardTexture(variant = 0, accentHex = '#ff8fe5') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0a0d16';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 240);

  if (variant % 3 === 0) {
    // Retro sunset geometric poster
    const grad = ctx.createLinearGradient(0, 40, 0, 200);
    grad.addColorStop(0, accentHex);
    grad.addColorStop(1, '#ff5e7e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(256, 128, 68, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0a0d16';
    for (let y = 122; y < 196; y += 14) {
      ctx.fillRect(170, y, 172, 5);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SLOW ROADS // MULTIVERSE', 256, 228);
  } else if (variant % 3 === 1) {
    // Minimalist typography
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('INFIDRIVE ∞', 256, 126);
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 22px monospace';
    ctx.fillText('NO TIMERS  •  NO FAIL STATES', 256, 178);
  } else {
    // Abstract neon glyphs
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      ctx.strokeRect(86 + i * 95, 68, 60, 120);
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(256, 128, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  return new THREE.CanvasTexture(canvas);
}

// =========================================================================
// LAYER 1: NEAR-ROAD FRAMING & SPEED ASSETS
// =========================================================================
export function buildHighwayGantry(roadHalfWidth, dimId, accentColor) {
  const g = new THREE.Group();
  const span = roadHalfWidth * 2 + 3.6;
  const halfSpan = span * 0.5;
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.5, metalness: 0.7 });

  const postGeo = new THREE.BoxGeometry(0.55, 8.2, 0.55);
  const postL = new THREE.Mesh(postGeo, steelMat);
  postL.position.set(-halfSpan, 4.1, 0);
  postL.castShadow = true;
  const postR = postL.clone();
  postR.position.x = halfSpan;

  const truss = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.85, 0.75), steelMat);
  truss.position.set(0, 7.6, 0);
  truss.castShadow = true;

  const signTex = createGantrySignTexture(dimId, `#${accentColor.getHexString()}`);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 2.2), signMat);
  sign.position.set(0, 7.5, 0.42);
  sign.userData.keepMat = true;

  const signBack = new THREE.Mesh(new THREE.BoxGeometry(9.0, 2.35, 0.14), steelMat);
  signBack.position.set(0, 7.5, 0.34);

  g.add(postL, postR, truss, signBack, sign);
  return g;
}

export function buildToriiGate(roadHalfWidth, accentColor) {
  const g = new THREE.Group();
  const span = roadHalfWidth * 2 + 3.8;
  const halfSpan = span * 0.5;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1b1e2b, roughness: 0.45, metalness: 0.4 });
  const neonMat = new THREE.MeshBasicMaterial({ color: accentColor });

  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.58, 8.6, 8);
  const pL = new THREE.Mesh(pillarGeo, bodyMat);
  pL.position.set(-halfSpan, 4.3, 0);
  pL.castShadow = true;
  const pR = pL.clone();
  pR.position.x = halfSpan;

  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(span + 3.4, 0.9, 1.0), bodyMat);
  topBeam.position.set(0, 8.5, 0);
  topBeam.castShadow = true;

  const subBeam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.5, 0.65), bodyMat);
  subBeam.position.set(0, 6.9, 0);

  const glowBar = new THREE.Mesh(new THREE.BoxGeometry(span + 1.0, 0.18, 0.72), neonMat);
  glowBar.position.set(0, 6.9, 0);
  glowBar.userData.keepEmissive = true;

  g.add(pL, pR, topBeam, subBeam, glowBar);
  return g;
}

export function buildTunnelRib(roadHalfWidth, accentColor) {
  const g = new THREE.Group();
  const span = roadHalfWidth * 2 + 3.4;
  const halfSpan = span * 0.5;
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x222632, flatShading: true, roughness: 0.85 });
  const stripMat = new THREE.MeshBasicMaterial({ color: accentColor });

  const legGeo = new THREE.BoxGeometry(0.95, 7.2, 1.4);
  const legL = new THREE.Mesh(legGeo, concreteMat);
  legL.position.set(-halfSpan, 3.6, 0);
  legL.castShadow = true;
  const legR = legL.clone();
  legR.position.x = halfSpan;

  const roof = new THREE.Mesh(new THREE.BoxGeometry(span + 1.0, 0.95, 1.4), concreteMat);
  roof.position.set(0, 7.2, 0);
  roof.castShadow = true;

  const strip = new THREE.Mesh(new THREE.BoxGeometry(span - 1.2, 0.16, 0.25), stripMat);
  strip.position.set(0, 6.68, 0);
  strip.userData.keepEmissive = true;

  g.add(legL, legR, roof, strip);
  return g;
}

export function buildTriumphalArch(roadHalfWidth, accentColor) {
  const g = new THREE.Group();
  const span = roadHalfWidth * 2 + 4.4;
  const halfSpan = span * 0.5;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, flatShading: true, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb8ae9c, flatShading: true, roughness: 0.8 });

  // Massive stone piers on left and right
  const pierGeo = new THREE.BoxGeometry(2.6, 8.6, 2.8);
  const pierL = new THREE.Mesh(pierGeo, stoneMat);
  pierL.position.set(-halfSpan, 4.3, 0);
  pierL.castShadow = true;
  pierL.receiveShadow = true;
  const pierR = pierL.clone();
  pierR.position.x = halfSpan;

  // Entablature & cornice spanning across the road
  const entablature = new THREE.Mesh(new THREE.BoxGeometry(span + 3.4, 2.2, 3.0), stoneMat);
  entablature.position.set(0, 9.6, 0);
  entablature.castShadow = true;

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(span + 4.0, 0.45, 3.4), trimMat);
  cornice.position.set(0, 10.9, 0);
  cornice.castShadow = true;

  // Classical arch ring framing the highway opening
  const archRing = new THREE.Mesh(
    new THREE.TorusGeometry(halfSpan - 1.2, 0.55, 8, 24, Math.PI),
    trimMat
  );
  archRing.position.set(0, 5.2, 1.35);
  const archRingBack = archRing.clone();
  archRingBack.position.z = -1.35;

  // Subtle warm accent frieze line
  const frieze = new THREE.Mesh(
    new THREE.BoxGeometry(span + 2.8, 0.16, 3.08),
    new THREE.MeshBasicMaterial({ color: accentColor })
  );
  frieze.position.set(0, 8.75, 0);
  frieze.userData.keepEmissive = true;

  g.add(pierL, pierR, entablature, cornice, archRing, archRingBack, frieze);
  return g;
}

export function buildRomanColonnade() {
  const g = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, flatShading: true, roughness: 0.72 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xc4baa8, flatShading: true, roughness: 0.85 });

  // Stepped stylobate base
  const stylobate = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.7, 2.6), baseMat);
  stylobate.position.y = 0.35;
  stylobate.receiveShadow = true;
  g.add(stylobate);

  // 4 fluted-style 10-sided Roman columns
  for (let i = 0; i < 4; i++) {
    const cx = -3.6 + i * 2.4;
    const h = i === 3 ? 4.4 : 6.2; // broken 4th column for ruin feel
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, h, 10), marbleMat);
    col.position.set(cx, 0.7 + h * 0.5, 0);
    col.castShadow = true;
    col.receiveShadow = true;
    g.add(col);

    if (i < 3) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.35, 1.15), baseMat);
      cap.position.set(cx, 0.7 + h + 0.17, 0);
      g.add(cap);
    }
  }

  // Architrave beam spanning the 3 intact columns
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.75, 1.25), marbleMat);
  beam.position.set(-1.2, 7.62, 0);
  beam.castShadow = true;
  g.add(beam);

  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 10.5, 2.6, baseMat);
  return normalized;
}

export function buildRomanObelisk() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd4c6b0, flatShading: true, roughness: 0.75 });
  const ped = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 2.6), stoneMat);
  ped.position.y = 0.8;
  ped.castShadow = true;
  ped.receiveShadow = true;

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 9.5, 4), stoneMat);
  shaft.rotation.y = Math.PI / 4;
  shaft.position.y = 1.6 + 4.75;
  shaft.castShadow = true;

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.64, 1.2, 4), stoneMat);
  tip.position.y = 1.6 + 9.5 + 0.6;
  tip.castShadow = true;

  g.add(ped, shaft, tip);
  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 2.6, 2.6, stoneMat);
  return normalized;
}

export function buildAqueductSegment() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc8bca8, flatShading: true, roughness: 0.85 });

  // 4 piers + 3 arches + top aqueduct channel
  for (let i = 0; i < 4; i++) {
    const px = -6.0 + i * 4.0;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.2, 1.6), stoneMat);
    pier.position.set(px, 3.6, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);
  }
  for (let i = 0; i < 3; i++) {
    const ax = -4.0 + i * 4.0;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.45, 6, 14, Math.PI), stoneMat);
    arch.position.set(ax, 5.4, 0);
    arch.castShadow = true;
    g.add(arch);
  }
  const topChannel = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.4, 1.8), stoneMat);
  topChannel.position.y = 7.6;
  topChannel.castShadow = true;
  g.add(topChannel);

  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 13.6, 1.8, stoneMat);
  return normalized;
}

export function buildChevronSign(accentColor) {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e222e, roughness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), poleMat);
  pole.position.y = 1.1;
  pole.userData.keepMat = true;

  const tex = createChevronTexture(`#${accentColor.getHexString()}`);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.85),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  face.position.set(0, 2.15, 0.06);
  face.userData.keepMat = true;

  const backing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.9, 0.08), poleMat);
  backing.position.set(0, 2.15, 0);
  backing.castShadow = true;

  g.add(pole, backing, face);
  return g;
}

export function buildBillboard(variant, accentColor) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.55, metalness: 0.5 });
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 5.2, 6), frameMat);
  postL.position.set(-2.4, 2.6, 0);
  postL.castShadow = true;
  const postR = postL.clone();
  postR.position.x = 2.4;

  const board = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 0.3), frameMat);
  board.position.set(0, 5.6, 0);
  board.castShadow = true;

  const tex = createBillboardTexture(variant, `#${accentColor.getHexString()}`);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(6.9, 3.35),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  face.position.set(0, 5.6, 0.17);
  face.userData.keepMat = true;

  g.add(postL, postR, board, face);
  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 5.6, 0.8, frameMat);
  return normalized;
}

// =========================================================================
// LAYER 2: MID-GROUND KINETIC LANDMARKS & BIOME FLORA
// =========================================================================
export function buildWindTurbine() {
  const g = new THREE.Group();
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xe6eaf2, roughness: 0.35, metalness: 0.25 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.55, 13.0, 10), towerMat);
  tower.position.y = 6.5;
  tower.castShadow = true;
  tower.receiveShadow = true;
  g.add(tower);

  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 1.8), towerMat);
  nacelle.position.set(0, 13.1, 0.3);
  nacelle.castShadow = true;
  g.add(nacelle);

  const rotor = new THREE.Group();
  rotor.position.set(0, 13.1, 1.25);
  rotor.userData.spinBlade = true;

  const bladeGeo = new THREE.BoxGeometry(0.28, 4.6, 0.08);
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(bladeGeo, towerMat);
    blade.position.y = 2.3;
    blade.castShadow = true;
    pivot.add(blade);
    rotor.add(pivot);
  }
  g.add(rotor);

  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 1.5, 1.5, towerMat);
  return normalized;
}

export function buildRadioTower() {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4254, roughness: 0.5, metalness: 0.65, wireframe: false });
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 1.2, 15.0, 4), metalMat);
  spire.position.y = 7.5;
  spire.castShadow = true;
  g.add(spire);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 6, 12), metalMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 10.5;
  g.add(ring);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2244 })
  );
  beacon.position.y = 15.2;
  beacon.userData.blinkBeacon = true;
  beacon.userData.keepMat = true;
  g.add(beacon);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: softGlowTexture,
      color: 0xff2244,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  glow.position.y = 15.2;
  glow.scale.set(2.2, 2.2, 1);
  glow.userData.blinkBeacon = true;
  glow.userData.keepMat = true;
  g.add(glow);

  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 2.2, 2.2, metalMat);
  return normalized;
}

export function buildPalmTree() {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, flatShading: true, roughness: 0.9 });
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.24 - i * 0.02, 0.3 - i * 0.02, 1.35, 6), trunkMat);
    seg.position.set(Math.sin(i * 0.25) * 0.45, 0.65 + i * 1.25, 0);
    seg.rotation.z = -0.08 * i;
    seg.castShadow = true;
    seg.userData.keepMat = true;
    g.add(seg);
  }

  const frondMat = new THREE.MeshStandardMaterial({ color: 0x38b000, flatShading: true, roughness: 0.75 });
  const topPos = new THREE.Vector3(Math.sin(4 * 0.25) * 0.45, 6.2, 0);
  for (let i = 0; i < 6; i++) {
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.0, 4), frondMat);
    frond.position.copy(topPos);
    const angle = (i / 6) * Math.PI * 2;
    frond.rotation.y = angle;
    frond.rotation.z = Math.PI / 2.6;
    frond.position.x += Math.cos(angle) * 1.2;
    frond.position.z -= Math.sin(angle) * 1.2;
    frond.castShadow = true;
    g.add(frond);
  }
  return normalizeAssetToGround(g);
}

export function buildRoadsideOutpost() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x262b38, flatShading: true, roughness: 0.65 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x181c26, roughness: 0.4, metalness: 0.5 });
  const neonMat = new THREE.MeshBasicMaterial({ color: 0x7cf6ff });

  const booth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 3.2), wallMat);
  booth.position.set(0, 1.4, -1.2);
  booth.castShadow = true;
  booth.receiveShadow = true;

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.55, 5.2), roofMat);
  canopy.position.set(0, 3.9, 0.4);
  canopy.castShadow = true;

  const neonTrim = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.22, 5.4), neonMat);
  neonTrim.position.set(0, 3.9, 0.4);
  neonTrim.userData.keepEmissive = true;

  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.8, 8), wallMat);
  pL.position.set(-3.1, 1.9, 2.2);
  const pR = pL.clone();
  pR.position.x = 3.1;

  g.add(booth, canopy, neonTrim, pL, pR);
  const normalized = normalizeAssetToGround(g);
  attachFoundationPlinth(normalized, 7.8, 5.6, wallMat);
  return normalized;
}

// =========================================================================
// LAYER 3: FAR-GROUND MEGASTRUCTURES
// =========================================================================
export function buildMegaRing() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b3348, flatShading: true, roughness: 0.5, metalness: 0.45 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(24, 2.6, 8, 36), mat);
  ring.rotation.x = 0.35;
  ring.rotation.y = 0.4;
  ring.position.y = 22;
  g.add(ring);
  return g;
}

export function buildMegaPyramid() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x333c52, flatShading: true, roughness: 0.6 });
  const pyr = new THREE.Mesh(new THREE.ConeGeometry(22, 34, 4), mat);
  pyr.position.y = 26;
  pyr.rotation.y = Math.PI / 4;
  g.add(pyr);
  return g;
}

export function buildMegaSkyline() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x23293a, flatShading: true, roughness: 0.7 });
  const specs = [
    [-12, 24, 0, 8, 48, 8],
    [0, 34, -4, 10, 68, 10],
    [13, 20, 2, 7, 40, 7]
  ];
  specs.forEach(([x, y, z, w, h, d]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, y, z);
    g.add(b);
  });
  return g;
}

// =========================================================================
// LAYER 4: CHILL ONCOMING TRAFFIC CAR
// =========================================================================
export function buildTrafficCar() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2e3648, roughness: 0.3, metalness: 0.6 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x10141e, roughness: 0.15, metalness: 0.9 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.56, 4.1), bodyMat);
  body.position.y = 0.52;
  body.castShadow = true;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.48, 1.95), cabinMat);
  cabin.position.set(0, 0.96, -0.1);
  cabin.castShadow = true;

  // Oncoming car faces +Z (driving toward player), so headlights are at +Z and taillights at -Z
  const headMat = new THREE.MeshBasicMaterial({ color: 0xd8ccb0 });
  const headL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.08), headMat);
  headL.position.set(-0.62, 0.54, 2.06);
  const headR = headL.clone();
  headR.position.x = 0.62;

  const glowMat = new THREE.SpriteMaterial({
    map: softGlowTexture,
    color: 0xd8cdb0,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const glowL = new THREE.Sprite(glowMat);
  glowL.position.set(-0.62, 0.54, 2.15);
  glowL.scale.set(0.75, 0.75, 1);
  const glowR = glowL.clone();
  glowR.position.x = 0.62;

  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.08), tailMat);
  tailL.position.set(-0.62, 0.56, -2.06);
  const tailR = tailL.clone();
  tailR.position.x = 0.62;

  g.add(body, cabin, headL, headR, glowL, glowR, tailL, tailR);
  return normalizeAssetToGround(g);
}
