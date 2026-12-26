import * as THREE from 'three';
import { softGlowTexture } from './assets.js';

// =========================================================================
// PROCEDURAL ROADSIDE SPECTACLES
// Combinatorial generator: form x finish x palette role x scale/tilt/count
// x animation, seeded per chunk, dimension-biased, anti-repetition window.
// 18 forms x 5 finishes x 5 palette roles x continuous scale/tilt/count
// variation = tens of thousands of distinct silhouettes before repeats.
// Shared unit geometries + a per-dimension material pool keep draw calls
// and allocations flat: building a spectacle allocates only Object3Ds.
// =========================================================================

export function hashSeed(a, b = 0, c = 0) {
  let h = 2166136261 >>> 0;
  for (const n of [a, b, c]) {
    h ^= (n | 0) & 0xffffffff;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FINISHES = ['matte', 'emissive', 'chrome', 'glass', 'wire'];
const ROLES = ['accent', 'roadLine', 'sun1', 'sun2', 'groundMix'];

export class SpectacleFactory {
  constructor() {
    // Shared unit geometries, scaled per-mesh. Never disposed.
    this.geo = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      cyl4: new THREE.CylinderGeometry(0.32, 0.5, 1, 4),
      cone: new THREE.ConeGeometry(0.5, 1, 10),
      sphere: new THREE.SphereGeometry(0.5, 20, 14),
      torus: new THREE.TorusGeometry(0.5, 0.07, 10, 42),
      torusFat: new THREE.TorusGeometry(0.5, 0.14, 10, 36),
      arc: new THREE.TorusGeometry(0.5, 0.045, 8, 32, Math.PI),
      octa: new THREE.OctahedronGeometry(0.5, 0),
      icosa: new THREE.IcosahedronGeometry(0.5, 0),
      tetra: new THREE.TetrahedronGeometry(0.5, 0),
      knot: new THREE.TorusKnotGeometry(0.34, 0.11, 72, 10)
    };
    this.pool = null; // finish -> role -> material
    this.glowMats = null; // role -> sprite material
    this.poolKey = null;
    this.dna = null;
    this.biome = null;
    this.recent = []; // anti-repetition window of archetype ids
    this.formWeights = new Map();
    this.finishWeights = new Map();
  }

  setDimension(dna, biome = null) {
    this.biome = biome;
    if (this.poolKey === dna.id && this.dna === dna) {
      this._computeBias(dna, biome);
      return;
    }
    this._disposePool();
    this.dna = dna;
    this.poolKey = dna.id;
    const p = dna.palette;
    const roleColors = {
      accent: p.accent,
      roadLine: p.roadLine,
      sun1: p.sun1,
      sun2: p.sun2,
      groundMix: p.ground.clone().lerp(p.accent, 0.45).lerp(p.fog, 0.1)
    };
    this.pool = {};
    for (const finish of FINISHES) {
      this.pool[finish] = {};
      for (const role of ROLES) {
        const c = roleColors[role];
        let mat;
        switch (finish) {
          case 'emissive':
            mat = new THREE.MeshStandardMaterial({
              color: c.clone().multiplyScalar(0.35),
              emissive: c,
              emissiveIntensity: p.isDark ? 1.5 : 0.85,
              roughness: 0.4,
              flatShading: true
            });
            break;
          case 'chrome':
            mat = new THREE.MeshPhysicalMaterial({
              color: c.clone().lerp(new THREE.Color(0xffffff), 0.35),
              metalness: 0.92,
              roughness: 0.14,
              iridescence: 0.78,
              iridescenceIOR: 1.35,
              iridescenceThicknessRange: [120, 480],
              envMapIntensity: 1.4
            });
            break;
          case 'glass':
            mat = new THREE.MeshPhysicalMaterial({
              color: c,
              transparent: true,
              opacity: 0.42,
              roughness: 0.12,
              metalness: 0.1,
              emissive: c,
              emissiveIntensity: p.isDark ? 0.35 : 0.12,
              flatShading: true,
              depthWrite: false
            });
            break;
          case 'wire':
            mat = new THREE.MeshBasicMaterial({
              color: c.clone().multiplyScalar(p.isDark ? 1.4 : 1.05),
              wireframe: true
            });
            break;
          default: // matte
            mat = new THREE.MeshStandardMaterial({
              color: c.clone().lerp(p.fog, 0.18),
              roughness: 0.82,
              metalness: 0.05,
              flatShading: true,
              emissive: c,
              emissiveIntensity: p.isDark ? 0.1 : 0.03
            });
        }
        this.pool[finish][role] = mat;
      }
    }
    this.glowMats = {};
    for (const role of ROLES) {
      this.glowMats[role] = new THREE.SpriteMaterial({
        map: softGlowTexture,
        color: roleColors[role],
        transparent: true,
        opacity: p.isDark ? 0.85 : 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
    }
    this._computeBias(dna, biome);
  }

  _disposePool() {
    if (this.pool) {
      for (const finish of FINISHES) {
        for (const role of ROLES) this.pool[finish][role].dispose();
      }
    }
    if (this.glowMats) {
      for (const role of ROLES) this.glowMats[role].dispose();
    }
    this.pool = null;
    this.glowMats = null;
  }

  // Dimension + biome bias: warp genuinely changes roadside character.
  _computeBias(dna, biome) {
    const fw = new Map(FORMS.map((f) => [f.id, 1]));
    const fin = new Map(FINISHES.map((f) => [f, 1]));
    const boost = (ids, m) => ids.forEach((id) => fw.set(id, (fw.get(id) || 1) * m));
    const boostFin = (ids, m) => ids.forEach((id) => fin.set(id, (fin.get(id) || 1) * m));

    switch (dna.shader) {
      case 'Glowing Wireframe':
        boost(['ringStack', 'helix', 'waveRibs', 'knot', 'orbHalo'], 2.4);
        boostFin(['wire'], 4); boostFin(['matte'], 0.3);
        break;
      case 'Wet Reflective Chrome':
        boost(['orbHalo', 'gem', 'knot', 'ringStack', 'sailFin'], 2.0);
        boostFin(['chrome'], 4); boostFin(['glass'], 1.6);
        break;
      case 'Thermal/Acid Emissive':
        boost(['crystalCluster', 'gem', 'shardSwarm', 'spire'], 2.0);
        boostFin(['emissive'], 3.5);
        break;
      case 'Toon/Cel-Shaded':
        boost(['mushroom', 'archGate', 'ziggurat', 'lanternTree', 'colonnade'], 2.2);
        boostFin(['matte'], 3); boostFin(['wire', 'chrome'], 0.3);
        break;
      case 'Liquid Vertex-Wobble':
        boost(['orbHalo', 'mushroom', 'helix', 'knot'], 2.0);
        boostFin(['glass'], 3);
        break;
      default: // Flat Low-Poly
        boost(['crystalCluster', 'ziggurat', 'monolith', 'shardSwarm'], 1.8);
        boostFin(['matte'], 2);
    }
    switch (dna.mutation) {
      case 'Slow-Orbiting/Floating':
        boost(['shardSwarm', 'cubeCluster', 'gem', 'orbHalo', 'ringStack'], 2.4);
        break;
      case 'Towering Monoliths':
        boost(['monolith', 'spire', 'obelisk', 'colonnade'], 2.4);
        break;
      case 'Tilted/Shattered':
        boost(['shardSwarm', 'crystalCluster', 'sailFin', 'cubeCluster'], 2.2);
        break;
      case 'Giant Macro Scale':
        boost(['archGate', 'ringStack', 'orbHalo', 'ziggurat'], 1.8);
        break;
      default:
        break;
    }
    switch (dna.atmosphere) {
      case 'Deep Starfield Void':
        boost(['ringStack', 'helix', 'orbHalo', 'gem'], 2.0);
        boostFin(['emissive', 'wire'], 2.2);
        break;
      case 'Lush Wind-Swept Grass':
        boost(['lanternTree', 'mushroom', 'archGate'], 2.2);
        boostFin(['matte'], 2);
        break;
      case 'Drifting Snow/Ash':
        boost(['crystalCluster', 'spire', 'gem'], 1.8);
        boostFin(['glass', 'matte'], 1.8);
        break;
      case 'Falling Rain Streaks':
        boost(['archGate', 'orbHalo', 'lanternTree'], 1.7);
        boostFin(['glass', 'chrome'], 2);
        break;
      case 'Rising Embers/Sparks':
        boost(['spire', 'monolith', 'obelisk'], 1.8);
        boostFin(['emissive'], 2);
        break;
      case 'Dense Colored Fog':
        boost(['monolith', 'archGate', 'colonnade', 'ringStack'], 1.8);
        break;
      default:
        break;
    }
    switch (dna.palette.mood) {
      case 'Pastel':
        boostFin(['matte', 'glass'], 2); boostFin(['wire'], 0.4);
        break;
      case 'Cyberpunk Dark':
        boostFin(['emissive', 'chrome'], 2.2);
        boost(['colonnade', 'monolith', 'ringStack'], 1.6);
        break;
      case 'Monochrome + 1 Neon Accent':
        boostFin(['matte'], 2.4); boostFin(['emissive'], 0.8);
        break;
      case 'Acid Inverted':
        boostFin(['emissive', 'glass'], 2);
        break;
      default:
        break;
    }
    if (dna.lighting === 'Pitch Black + Car Headlights Only') {
      boostFin(['emissive'], 3);
      boost(['lanternTree', 'orbHalo', 'ringStack'], 2);
    }
    // Biome flavour on top of dimension DNA.
    switch (biome) {
      case 'sakura':
        boost(['lanternTree', 'archGate', 'orbHalo', 'mushroom'], 2.2);
        boostFin(['matte', 'glass'], 1.8);
        break;
      case 'grassland':
        boost(['lanternTree', 'mushroom', 'archGate', 'colonnade'], 1.8);
        break;
      case 'desert':
        boost(['archGate', 'ziggurat', 'monolith', 'obelisk', 'sailFin'], 2.0);
        boostFin(['matte'], 2.2); boostFin(['glass', 'wire'], 0.4);
        break;
      case 'crystal':
        boost(['crystalCluster', 'gem', 'shardSwarm', 'spire'], 2.4);
        boostFin(['glass', 'emissive'], 2.2);
        break;
      case 'snowfield':
        boost(['crystalCluster', 'spire', 'archGate'], 1.6);
        boostFin(['glass', 'matte'], 1.6);
        break;
      case 'void':
        boost(['ringStack', 'helix', 'knot', 'orbHalo'], 2.2);
        boostFin(['wire', 'emissive'], 2);
        break;
      case 'ember':
        boost(['spire', 'monolith', 'crystalCluster'], 1.8);
        boostFin(['emissive'], 2);
        break;
      case 'neon':
        boost(['colonnade', 'ringStack', 'monolith', 'helix'], 1.8);
        boostFin(['emissive', 'chrome'], 2);
        break;
      default:
        break;
    }
    this.formWeights = fw;
    this.finishWeights = fin;
  }

  noteSpawned(archetype) {
    this.recent.push(archetype);
    if (this.recent.length > 14) this.recent.shift();
  }

  _pickWeighted(rng, entries) {
    let total = 0;
    for (const [, w] of entries) total += w;
    let r = rng() * total;
    for (const [id, w] of entries) {
      r -= w;
      if (r <= 0) return id;
    }
    return entries[entries.length - 1][0];
  }

  pickForm(rng, chunkUsed) {
    const entries = FORMS.map((f) => {
      let w = this.formWeights.get(f.id) || 1;
      // Anti-repetition: hard-avoid the last few, soft-avoid the window.
      const recentIdx = this.recent.lastIndexOf(f.id);
      if (recentIdx >= 0) {
        const age = this.recent.length - recentIdx;
        w *= age <= 4 ? 0.05 : 0.3;
      }
      if (chunkUsed && chunkUsed.has(f.id)) w *= 0.04;
      return [f.id, w];
    });
    return this._pickWeighted(rng, entries);
  }

  pickFinish(rng) {
    return this._pickWeighted(rng, FINISHES.map((f) => [f, this.finishWeights.get(f) || 1]));
  }

  mat(rng, finish = null, role = null) {
    const fin = finish || this.pickFinish(rng);
    const rol = role || ROLES[Math.floor(rng() * ROLES.length)];
    return { material: this.pool[fin][rol], finish: fin, role: rol };
  }

  mesh(geoKey, material, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(this.geo[geoKey], material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    m.userData.keepMat = true;
    const noShadow = material.wireframe || material.transparent;
    m.castShadow = !noShadow;
    m.receiveShadow = !noShadow;
    return m;
  }

  glow(role, x, y, z, scale) {
    const s = new THREE.Sprite(this.glowMats[role]);
    s.position.set(x, y, z);
    s.scale.set(scale, scale, 1);
    s.userData.keepMat = true;
    return s;
  }

  // Build one spectacle. Returns a Group grounded at y=0 (floating forms
  // carry their hover height in userData.spectacleAnim).
  build(rng, chunkUsed = null) {
    const formId = this.pickForm(rng, chunkUsed);
    const form = FORMS.find((f) => f.id === formId);
    const g = new THREE.Group();
    const ctx = {
      rng,
      main: this.mat(rng),
      accent: this.mat(rng, rng() < 0.55 ? 'emissive' : null),
      dna: this.dna
    };
    form.build(this, g, ctx);
    // Continuous variation so even a repeated form never looks identical.
    const macro = this.dna && this.dna.mutation === 'Giant Macro Scale' ? 1.5 : 1;
    const s = (0.85 + rng() * 0.85) * macro;
    g.scale.set(s * (0.85 + rng() * 0.4), s * (0.85 + rng() * 0.55), s * (0.85 + rng() * 0.4));
    if (this.dna && this.dna.mutation === 'Towering Monoliths') g.scale.y *= 1.7;
    if (this.dna && this.dna.mutation === 'Tilted/Shattered') {
      g.rotation.z = (rng() - 0.5) * 0.35;
      g.rotation.x = (rng() - 0.5) * 0.2;
    }
    g.userData.archetype = formId;
    g.userData.footprint = form.footprint * s;
    const anim = form.anim;
    const floating = anim === 'float' ||
      (this.dna && this.dna.mutation === 'Slow-Orbiting/Floating' && rng() < 0.6);
    g.userData.spectacleAnim = {
      type: floating ? 'float' : anim,
      speed: 0.25 + rng() * 0.7,
      phase: rng() * Math.PI * 2,
      hover: floating ? 2.5 + rng() * 5.5 : 0,
      baseRotY: rng() * Math.PI * 2
    };
    this.noteSpawned(formId);
    return g;
  }

  // Rare roadside event (~1 in 9 chunks): the thing you look up from code for.
  buildRare(rng) {
    const kind = RARE[Math.floor(rng() * RARE.length)];
    const g = new THREE.Group();
    const ctx = {
      rng,
      main: this.mat(rng),
      accent: this.mat(rng, 'emissive'),
      dna: this.dna
    };
    kind.build(this, g, ctx);
    const s = 0.9 + rng() * 0.5;
    g.scale.setScalar(s);
    g.userData.archetype = `rare:${kind.id}`;
    g.userData.footprint = kind.footprint * s;
    g.userData.spectacleAnim = {
      type: kind.anim || 'none',
      speed: 0.15 + rng() * 0.3,
      phase: rng() * Math.PI * 2,
      hover: kind.hover || 0,
      baseRotY: rng() * Math.PI * 2
    };
    this.noteSpawned(g.userData.archetype);
    return g;
  }
}

// Form builders. Heights are roughly 6-14 units before group scaling.
const FORMS = [
  {
    id: 'ringStack', footprint: 2.2, anim: 'spin',
    build(f, g, { rng, main, accent }) {
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const r = 7 - i * 1.6 - rng();
        g.add(f.mesh('torus', i === n - 1 ? accent.material : main.material,
          0, 5.2, 0, r * 2, r * 2, r * 2, rng() * 0.9, rng() * Math.PI, rng() * 0.6));
      }
      g.add(f.mesh('sphere', accent.material, 0, 5.2, 0, 1.1, 1.1, 1.1));
      g.add(f.glow(accent.role, 0, 5.2, 0, 5));
      g.add(f.mesh('cyl4', main.material, 0, 0.8, 0, 2.4, 1.6, 2.4, 0, rng() * Math.PI));
    }
  },
  {
    id: 'monolith', footprint: 1.6, anim: 'none',
    build(f, g, { rng, main, accent }) {
      const h = 10 + rng() * 6;
      g.add(f.mesh('box', main.material, 0, h / 2, 0, 2.2 + rng() * 1.6, h, 0.9 + rng(), 0, rng() * 0.4, (rng() - 0.5) * 0.08));
      g.add(f.mesh('box', accent.material, 0, h * 0.55, 0.55, 0.22, h * 0.7, 0.12));
      if (rng() < 0.6) {
        g.add(f.mesh('sphere', accent.material, 0, h + 1.2, 0, 1.3, 1.3, 1.3));
        g.add(f.glow(accent.role, 0, h + 1.2, 0, 4.5));
      }
    }
  },
  {
    id: 'crystalCluster', footprint: 2.4, anim: 'pulse',
    build(f, g, { rng, main, accent }) {
      const n = 3 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const h = 3.5 + rng() * 7.5;
        const a = (i / n) * Math.PI * 2 + rng();
        const d = i === 0 ? 0 : 0.8 + rng() * 1.8;
        g.add(f.mesh(rng() < 0.5 ? 'octa' : 'cone',
          rng() < 0.45 ? accent.material : main.material,
          Math.cos(a) * d, h * 0.42, Math.sin(a) * d,
          1.2 + rng() * 1.4, h, 1.2 + rng() * 1.4,
          (rng() - 0.5) * 0.55, rng() * Math.PI, (rng() - 0.5) * 0.55));
      }
    }
  },
  {
    id: 'orbHalo', footprint: 2.0, anim: 'float',
    build(f, g, { rng, main, accent }) {
      const r = 3.4 + rng() * 2.2;
      g.add(f.mesh('sphere', main.material, 0, 5.6, 0, r, r, r));
      g.add(f.mesh('torus', accent.material, 0, 5.6, 0, r * 2.7, r * 2.7, r * 2.7,
        Math.PI / 2 + (rng() - 0.5) * 0.7, 0, (rng() - 0.5) * 0.5));
      const moon = f.mesh('sphere', accent.material, r * 1.5, 6.4, 0, 0.8, 0.8, 0.8);
      moon.userData.orbit = { radius: r * 1.5, height: 6.4, speed: 0.5 + rng() * 0.7, phase: rng() * 6.28 };
      g.add(moon);
      g.add(f.glow(accent.role, 0, 5.6, 0, r * 2.2));
    }
  },
  {
    id: 'archGate', footprint: 3.6, anim: 'none',
    build(f, g, { rng, main, accent }) {
      const span = 7 + rng() * 3;
      const h = 7.5 + rng() * 3;
      for (const side of [-1, 1]) {
        g.add(f.mesh('cyl', main.material, side * span / 2, h / 2, 0, 1.1, h, 1.1));
        g.add(f.mesh('sphere', accent.material, side * span / 2, h + 0.5, 0, 0.9, 0.9, 0.9));
      }
      g.add(f.mesh('arc', accent.material, 0, h, 0, span, span * 0.72, span, 0, 0, 0));
      if (rng() < 0.7) {
        const drop = f.mesh('octa', accent.material, 0, h - 0.6, 0, 1.1, 1.9, 1.1);
        drop.userData.orbit = { radius: 0, height: h - 0.6, speed: 1.1, phase: rng() * 6.28, bob: 0.5 };
        g.add(drop);
        g.add(f.glow(accent.role, 0, h - 0.6, 0, 3.6));
      }
    }
  },
  {
    id: 'spire', footprint: 1.8, anim: 'none',
    build(f, g, { rng, main, accent }) {
      let y = 0;
      const tiers = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < tiers; i++) {
        const h = 3.2 - i * 0.35 + rng();
        const w = 3.4 - i * 0.62;
        g.add(f.mesh('cone', i % 2 ? accent.material : main.material, 0, y + h / 2, 0, w, h, w, 0, rng() * Math.PI));
        y += h * 0.82;
      }
      g.add(f.mesh('sphere', accent.material, 0, y + 0.7, 0, 0.85, 0.85, 0.85));
      g.add(f.glow(accent.role, 0, y + 0.7, 0, 4));
    }
  },
  {
    id: 'helix', footprint: 2.0, anim: 'spin',
    build(f, g, { rng, main, accent }) {
      const h = 10 + rng() * 4;
      g.add(f.mesh('cyl', main.material, 0, h / 2, 0, 0.35, h, 0.35));
      const n = 14 + Math.floor(rng() * 8);
      const turns = 1.6 + rng() * 1.4;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const a = t * turns * Math.PI * 2;
        const r = 1.7 + Math.sin(t * Math.PI) * 0.9;
        g.add(f.mesh('box', i % 3 === 0 ? accent.material : main.material,
          Math.cos(a) * r, 0.8 + t * (h - 1.6), Math.sin(a) * r,
          0.85, 0.32, 0.32, 0, -a, 0.4));
      }
    }
  },
  {
    id: 'shardSwarm', footprint: 2.6, anim: 'float',
    build(f, g, { rng, main, accent }) {
      const n = 6 + Math.floor(rng() * 6);
      for (let i = 0; i < n; i++) {
        const s = 1 + rng() * 2.6;
        const shard = f.mesh(rng() < 0.5 ? 'tetra' : 'octa',
          rng() < 0.4 ? accent.material : main.material,
          (rng() - 0.5) * 6, 2.5 + rng() * 6.5, (rng() - 0.5) * 6,
          s, s * (1.2 + rng()), s, rng() * 3, rng() * 3, rng() * 3);
        shard.userData.orbit = {
          radius: Math.hypot(shard.position.x, shard.position.z),
          height: shard.position.y,
          speed: (0.15 + rng() * 0.35) * (rng() < 0.5 ? -1 : 1),
          phase: Math.atan2(shard.position.z, shard.position.x),
          bob: 0.4 + rng() * 0.7
        };
        g.add(shard);
      }
    }
  },
  {
    id: 'colonnade', footprint: 3.8, anim: 'none',
    build(f, g, { rng, main, accent }) {
      const n = 3 + Math.floor(rng() * 3);
      const gap = 2.6 + rng();
      let tallest = 0;
      for (let i = 0; i < n; i++) {
        const h = 5 + rng() * 6.5;
        tallest = Math.max(tallest, h);
        const x = (i - (n - 1) / 2) * gap;
        g.add(f.mesh('cyl', main.material, x, h / 2, (rng() - 0.5) * 1.2, 0.95, h, 0.95));
        g.add(f.mesh('box', accent.material, x, h + 0.22, 0, 1.5, 0.45, 1.5));
      }
      if (rng() < 0.65) {
        g.add(f.mesh('box', main.material, 0, tallest + 1.1, 0, n * gap, 0.6, 1.3, 0, 0, (rng() - 0.5) * 0.06));
      }
    }
  },
  {
    id: 'ziggurat', footprint: 3.4, anim: 'none',
    build(f, g, { rng, main, accent }) {
      const tiers = 3 + Math.floor(rng() * 3);
      let w = 8.5 + rng() * 2.5;
      let y = 0;
      for (let i = 0; i < tiers; i++) {
        const h = 1.7 + rng() * 0.9;
        g.add(f.mesh('box', i === tiers - 1 ? accent.material : main.material,
          0, y + h / 2, 0, w, h, w, 0, (rng() - 0.5) * 0.14));
        y += h;
        w *= 0.72;
      }
      g.add(f.mesh('octa', accent.material, 0, y + 1.3, 0, 1.3, 2.2, 1.3));
      g.add(f.glow(accent.role, 0, y + 1.3, 0, 4.2));
    }
  },
  {
    id: 'mushroom', footprint: 2.4, anim: 'sway',
    build(f, g, { rng, main, accent }) {
      const n = 1 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const h = 4.5 + rng() * 5 - i * 1.2;
        const x = i === 0 ? 0 : (rng() - 0.5) * 5.5;
        const z = i === 0 ? 0 : (rng() - 0.5) * 5.5;
        const lean = (rng() - 0.5) * 0.24;
        g.add(f.mesh('cyl', main.material, x, h / 2, z, 1.15, h, 1.15, lean, 0, lean));
        const capR = 3.6 + rng() * 2.6 - i * 0.7;
        g.add(f.mesh('sphere', rng() < 0.5 ? accent.material : main.material,
          x + lean * h, h + capR * 0.16, z, capR * 2, capR * 0.72, capR * 2));
        g.add(f.glow(accent.role, x + lean * h, h - 0.3, z, capR * 1.5));
      }
    }
  },
  {
    id: 'sailFin', footprint: 2.2, anim: 'sway',
    build(f, g, { rng, main, accent }) {
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const h = 8 + rng() * 6 - i * 1.4;
        g.add(f.mesh('cone', i % 2 ? accent.material : main.material,
          (i - (n - 1) / 2) * 1.7, h / 2, (rng() - 0.5) * 1.6,
          3.4 - i * 0.5, h, 0.42, (rng() - 0.5) * 0.2, rng() * 0.7, 0.16 + rng() * 0.22));
      }
    }
  },
  {
    id: 'gem', footprint: 2.0, anim: 'float',
    build(f, g, { rng, main, accent }) {
      const r = 4.6 + rng() * 2.4;
      g.add(f.mesh('icosa', main.material, 0, 5.8, 0, r, r * 1.25, r, rng(), rng() * 3, rng() * 0.4));
      g.add(f.mesh('torus', accent.material, 0, 5.8, 0, r * 2.15, r * 2.15, r * 2.15,
        Math.PI / 2.4, 0, (rng() - 0.5) * 0.6));
      g.add(f.mesh('cone', main.material, 0, 1.1, 0, 3.2, 2.2, 3.2, Math.PI, 0, 0));
      g.add(f.glow(accent.role, 0, 5.8, 0, r * 2));
    }
  },
  {
    id: 'knot', footprint: 2.2, anim: 'spin',
    build(f, g, { rng, main, accent }) {
      const s = 8.5 + rng() * 4;
      g.add(f.mesh('knot', main.material, 0, 5.8, 0, s, s, s, rng(), rng() * 3, 0));
      g.add(f.mesh('sphere', accent.material, 0, 5.8, 0, 1.2, 1.2, 1.2));
      g.add(f.glow(accent.role, 0, 5.8, 0, 5.5));
      g.add(f.mesh('cyl4', main.material, 0, 0.7, 0, 2.8, 1.4, 2.8, 0, rng() * 3));
    }
  },
  {
    id: 'waveRibs', footprint: 3.6, anim: 'none',
    build(f, g, { rng, main, accent }) {
      const n = 4 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const r = 4.5 + Math.sin(t * Math.PI) * 4.5 + rng();
        g.add(f.mesh('arc', i % 2 ? accent.material : main.material,
          0, 0.2, (i - (n - 1) / 2) * 2.3, r * 2, r * 2, r * 2, 0, 0, (rng() - 0.5) * 0.1));
      }
    }
  },
  {
    id: 'cubeCluster', footprint: 2.6, anim: 'float',
    build(f, g, { rng, main, accent }) {
      const n = 5 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const s = 1.1 + rng() * 2.5;
        const cube = f.mesh('box', rng() < 0.35 ? accent.material : main.material,
          (rng() - 0.5) * 6.5, 2 + rng() * 7, (rng() - 0.5) * 6.5,
          s, s, s, rng() * 3, rng() * 3, rng() * 3);
        cube.userData.orbit = {
          radius: Math.hypot(cube.position.x, cube.position.z),
          height: cube.position.y,
          speed: (0.12 + rng() * 0.3) * (rng() < 0.5 ? -1 : 1),
          phase: Math.atan2(cube.position.z, cube.position.x),
          bob: 0.35 + rng() * 0.6
        };
        g.add(cube);
      }
    }
  },
  {
    id: 'obelisk', footprint: 1.8, anim: 'none',
    build(f, g, { rng, main, accent }) {
      const h = 10 + rng() * 5;
      g.add(f.mesh('cyl4', main.material, 0, h / 2, 0, 2.5, h, 2.5, 0, Math.PI / 4));
      g.add(f.mesh('cone', accent.material, 0, h + 1.1, 0, 2.1, 2.2, 2.1, 0, Math.PI / 4));
      for (const side of [-1, 1]) {
        const orb = f.mesh('sphere', accent.material, side * 2.3, h * 0.62, 0, 0.95, 0.95, 0.95);
        orb.userData.orbit = { radius: 2.3, height: h * 0.62, speed: 0.55, phase: side > 0 ? 0 : Math.PI, bob: 0.45 };
        g.add(orb);
      }
      g.add(f.glow(accent.role, 0, h + 1.1, 0, 4.4));
    }
  },
  {
    id: 'lanternTree', footprint: 2.6, anim: 'sway',
    build(f, g, { rng, main, accent }) {
      const h = 7.5 + rng() * 3.5;
      let x = 0;
      let y = 0;
      const segs = 4;
      for (let i = 0; i < segs; i++) {
        const segH = h / segs;
        const lean = (rng() - 0.5) * 0.34;
        g.add(f.mesh('cyl', main.material, x, y + segH / 2, 0, 0.85 - i * 0.13, segH + 0.3, 0.85 - i * 0.13, 0, 0, lean));
        x += lean * segH * 0.8;
        y += segH;
      }
      const n = 6 + Math.floor(rng() * 6);
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2;
        const d = 1 + rng() * 3.1;
        const ly = y - rng() * 2.6;
        const lx = x + Math.cos(a) * d;
        const lz = Math.sin(a) * d;
        g.add(f.mesh('cyl', main.material, (x + lx) / 2, (y + ly) / 2 + 0.35, lz / 2,
          0.16, Math.hypot(lx - x, y - ly) + 0.4, 0.16, Math.sin(a) * 0.7, 0, Math.cos(a) * 0.7));
        const s = 0.75 + rng() * 0.75;
        g.add(f.mesh('sphere', accent.material, lx, ly, lz, s, s * 1.18, s));
        g.add(f.glow(accent.role, lx, ly, lz, s * 3.1));
      }
    }
  }
];

const RARE = [
  {
    id: 'giantRing', footprint: 8, anim: 'spin', hover: 0,
    build(f, g, { rng, main, accent }) {
      const r = 15 + rng() * 6;
      g.add(f.mesh('torusFat', main.material, 0, r * 0.92, 0, r * 2, r * 2, r * 2, 0, rng() * 0.7, 0));
      const inner = f.mesh('torus', accent.material, 0, r * 0.92, 0, r * 1.55, r * 1.55, r * 1.55, 0.5, 0.4, 0);
      inner.userData.spinRing = true;
      g.add(inner);
      g.add(f.mesh('sphere', accent.material, 0, r * 0.92, 0, 2.2, 2.2, 2.2));
      g.add(f.glow(accent.role, 0, r * 0.92, 0, r * 1.15));
    }
  },
  {
    id: 'floatingIsland', footprint: 7, anim: 'float', hover: 9,
    build(f, g, { rng, main, accent }) {
      g.add(f.mesh('cone', main.material, 0, 3.4, 0, 13, 9, 13, Math.PI, rng() * 3, 0));
      g.add(f.mesh('cyl', main.material, 0, 8.1, 0, 13.4, 1.1, 13.4));
      for (let i = 0; i < 5; i++) {
        const a = rng() * Math.PI * 2;
        const d = rng() * 4.6;
        const h = 2.6 + rng() * 4.5;
        g.add(f.mesh('octa', i % 2 ? accent.material : main.material,
          Math.cos(a) * d, 8.6 + h * 0.4, Math.sin(a) * d, 1.5, h, 1.5,
          (rng() - 0.5) * 0.4, rng() * 3, (rng() - 0.5) * 0.4));
      }
      const orb = f.mesh('sphere', accent.material, 7.5, 12.5, 0, 1.7, 1.7, 1.7);
      orb.userData.orbit = { radius: 7.5, height: 12.5, speed: 0.32, phase: rng() * 6.28, bob: 0.8 };
      g.add(orb);
      g.add(f.glow(accent.role, 0, 10.5, 0, 13));
    }
  },
  {
    id: 'pillarForest', footprint: 9, anim: 'pulse', hover: 0,
    build(f, g, { rng, main, accent }) {
      const n = 9 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const h = 7 + rng() * 15;
        const x = (rng() - 0.5) * 17;
        const z = (rng() - 0.5) * 13;
        g.add(f.mesh('box', rng() < 0.55 ? accent.material : main.material,
          x, h / 2, z, 0.55 + rng() * 0.5, h, 0.55 + rng() * 0.5, 0, rng() * 0.8, (rng() - 0.5) * 0.05));
        if (rng() < 0.5) g.add(f.glow(accent.role, x, h + 0.4, z, 3.4));
      }
    }
  },
  {
    id: 'planet', footprint: 8, anim: 'float', hover: 13,
    build(f, g, { rng, main, accent }) {
      const r = 7.5 + rng() * 3;
      g.add(f.mesh('sphere', main.material, 0, 9, 0, r * 2, r * 2, r * 2));
      g.add(f.mesh('torus', accent.material, 0, 9, 0, r * 3.15, r * 3.15, r * 3.15,
        Math.PI / 2 + (rng() - 0.5) * 0.55, 0, (rng() - 0.5) * 0.4));
      for (let i = 0; i < 2; i++) {
        const moon = f.mesh('sphere', accent.material, r * 1.9, 10.5 + i * 2.4, 0, 1.3 - i * 0.35, 1.3 - i * 0.35, 1.3 - i * 0.35);
        moon.userData.orbit = {
          radius: r * (1.9 + i * 0.45), height: 10.5 + i * 2.4,
          speed: 0.34 - i * 0.1, phase: rng() * 6.28, bob: 0.6
        };
        g.add(moon);
      }
      g.add(f.glow(accent.role, 0, 9, 0, r * 2.5));
    }
  },
  {
    id: 'twinArches', footprint: 9, anim: 'none', hover: 0,
    build(f, g, { rng, main, accent }) {
      for (const [dx, s, mat] of [[-5.5, 1, main], [5.5, 0.78, accent]]) {
        const span = 13 * s;
        const h = 11 * s;
        for (const side of [-1, 1]) {
          g.add(f.mesh('cyl', mat.material, dx + side * span / 2, h / 2, 0, 1.5 * s, h, 1.5 * s));
        }
        g.add(f.mesh('arc', mat.material, dx, h, 0, span, span * 0.78, span));
        g.add(f.mesh('sphere', accent.material, dx, h + span * 0.36, 0, 1.5 * s, 1.5 * s, 1.5 * s));
        g.add(f.glow(accent.role, dx, h + span * 0.36, 0, 6 * s));
      }
    }
  }
];

export const SPECTACLE_FORM_COUNT = FORMS.length;
export const SPECTACLE_RARE_COUNT = RARE.length;
