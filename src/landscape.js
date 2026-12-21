import * as THREE from 'three';
import { worldNoise } from './noise.js';
import { mulberry32, hashSeed } from './spectacles.js';

// =========================================================================
// ANIME LANDSCAPE / BIOME SYSTEM
// Each dimension rolls a biome (grassland, sakura, desert, crystal, void,
// snowfield, ember, neon) biased by its DNA, so SPACE warp changes the
// whole landscape character — terrain gradient, tree species + canopy
// colours, grass, flower/light-dot fields, and far ridge silhouettes.
// Everything is instanced (a handful of draw calls per chunk) with shared
// geometries/materials and per-instance colours. Wind sway is a vertex
// shader on the grass; terrain colour is a biome gradient in vertex
// colours (height + noise patches + distance haze).
// =========================================================================

function hsl(h, s, l) {
  const c = new THREE.Color();
  c.setHSL((((h % 360) + 360) % 360) / 360, THREE.MathUtils.clamp(s, 0, 1), THREE.MathUtils.clamp(l, 0, 1));
  return c;
}

// Blend a biome target colour toward the dimension palette so every
// grassland still feels like *this* dimension's grassland.
function tint(target, dimColor, amt) {
  return target.clone().lerp(dimColor, amt);
}

const BIOME_DEFS = {
  grassland: {
    trees: 18, grass: 230, flowers: 100, hills: 2,
    canopyForms: { blob: 0.62, pine: 0.23, sakura: 0.15, crystal: 0 },
    glowCanopy: false, glowDots: false
  },
  sakura: {
    trees: 17, grass: 170, flowers: 130, hills: 2,
    canopyForms: { blob: 0.2, pine: 0.05, sakura: 0.75, crystal: 0 },
    glowCanopy: false, glowDots: false
  },
  desert: {
    trees: 4, grass: 28, flowers: 16, hills: 2,
    canopyForms: { blob: 0.55, pine: 0.1, sakura: 0.35, crystal: 0 },
    glowCanopy: false, glowDots: false
  },
  crystal: {
    trees: 13, grass: 65, flowers: 70, hills: 1,
    canopyForms: { blob: 0.12, pine: 0.08, sakura: 0, crystal: 0.8 },
    glowCanopy: true, glowDots: true
  },
  void: {
    trees: 7, grass: 34, flowers: 80, hills: 1,
    canopyForms: { blob: 0.3, pine: 0.15, sakura: 0.1, crystal: 0.45 },
    glowCanopy: true, glowDots: true
  },
  snowfield: {
    trees: 16, grass: 45, flowers: 26, hills: 2,
    canopyForms: { blob: 0.14, pine: 0.78, sakura: 0.08, crystal: 0 },
    glowCanopy: false, glowDots: false
  },
  ember: {
    trees: 8, grass: 24, flowers: 75, hills: 1,
    canopyForms: { blob: 0.4, pine: 0.35, sakura: 0, crystal: 0.25 },
    glowCanopy: false, glowDots: true
  },
  neon: {
    trees: 11, grass: 60, flowers: 85, hills: 1,
    canopyForms: { blob: 0.45, pine: 0.2, sakura: 0.2, crystal: 0.15 },
    glowCanopy: true, glowDots: true
  }
};

export class LandscapeSystem {
  constructor(timeUniform) {
    this.timeUniform = timeUniform;
    this.biome = 'grassland';
    this.palette = null;
    this.dnaId = null;
    this.recentBiomes = [];

    // Shared geometries (unit, scaled per instance).
    this.trunkGeo = new THREE.CylinderGeometry(0.13, 0.26, 1, 7);
    this.trunkGeo.translate(0, 0.5, 0);
    this.canopyGeo = {
      blob: new THREE.IcosahedronGeometry(0.5, 1),
      pine: new THREE.ConeGeometry(0.5, 1, 8),
      sakura: new THREE.SphereGeometry(0.5, 14, 10),
      crystal: new THREE.OctahedronGeometry(0.5, 0)
    };
    this.dotGeo = new THREE.OctahedronGeometry(0.5, 0);
    this.ridgeGeo = new THREE.ConeGeometry(0.5, 1, 7);
    this.hillGeo = new THREE.SphereGeometry(0.5, 18, 12);

    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    this.canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
    this.canopyGlowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ridgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });

    // Grass tuft: 3 crossed planes, wind sway in vertex shader.
    const p1 = new THREE.PlaneGeometry(0.72, 0.8, 1, 2);
    p1.translate(0, 0.4, 0);
    const p2 = p1.clone(); p2.rotateY(Math.PI / 3);
    const p3 = p1.clone(); p3.rotateY(-Math.PI / 3);
    const pos = new Float32Array(p1.attributes.position.array.length * 3);
    const nor = new Float32Array(p1.attributes.normal.array.length * 3);
    [p1, p2, p3].forEach((pl, i) => {
      pos.set(pl.attributes.position.array, i * p1.attributes.position.array.length);
      nor.set(pl.attributes.normal.array, i * p1.attributes.normal.array.length);
    });
    const idx = Array.from(p1.index.array);
    const vc = p1.attributes.position.count;
    this.grassGeo = new THREE.BufferGeometry();
    this.grassGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.grassGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    this.grassGeo.setIndex([...idx, ...idx.map((v) => v + vc), ...idx.map((v) => v + vc * 2)]);
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide
    });
    this.grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float sway = sin(uTime * 2.3 + instPos.x * 0.35 + instPos.z * 0.27)
                    + 0.55 * sin(uTime * 4.1 + instPos.x * 0.9);
         transformed.x += sway * 0.11 * max(0.0, transformed.y);
         transformed.z += sway * 0.06 * max(0.0, transformed.y);`
      );
    };
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
  }

  // Weighted biome roll from dimension DNA, penalising the previous biome
  // so consecutive warps rarely land in the same landscape twice.
  deriveBiome(dna) {
    const score = {
      grassland: 0.4, sakura: 0.3, desert: 0.2, crystal: 0.3,
      void: 0.2, snowfield: 0.2, ember: 0.2, neon: 0.3
    };
    const add = (b, v) => { score[b] += v; };
    switch (dna.atmosphere) {
      case 'Lush Wind-Swept Grass': add('grassland', 3); add('sakura', 1.6); break;
      case 'Clear Sky': add('grassland', 1.5); add('desert', 1); add('sakura', 0.8); break;
      case 'Dense Colored Fog': add('sakura', 1.2); add('void', 1.2); add('crystal', 0.8); break;
      case 'Falling Rain Streaks': add('grassland', 1.4); add('crystal', 1); add('sakura', 0.8); break;
      case 'Rising Embers/Sparks': add('ember', 4); break;
      case 'Deep Starfield Void': add('void', 4); add('crystal', 1.2); break;
      case 'Drifting Snow/Ash': add('snowfield', 4); break;
      default: break;
    }
    switch (dna.terrain) {
      case 'Rolling Hills': add('grassland', 2); add('sakura', 1.2); break;
      case 'Endless Salt-Flat': add('desert', 3.2); add('snowfield', 1.2); break;
      case 'Steep Canyon Walls': add('desert', 2); add('crystal', 1.2); add('ember', 0.8); break;
      case 'Floating Broken Sky-Bridge': add('void', 2.2); add('crystal', 1.6); break;
      case 'Banked Winding Curves': add('grassland', 1); add('sakura', 1); break;
      default: break;
    }
    switch (dna.shader) {
      case 'Toon/Cel-Shaded': add('sakura', 2); add('grassland', 1.6); break;
      case 'Glowing Wireframe': add('void', 2); add('neon', 1.4); break;
      case 'Thermal/Acid Emissive': add('crystal', 2); add('ember', 1.2); break;
      case 'Wet Reflective Chrome': add('crystal', 1.2); add('neon', 1); break;
      case 'Liquid Vertex-Wobble': add('crystal', 1); add('sakura', 0.8); break;
      default: break;
    }
    switch (dna.palette.mood) {
      case 'Pastel': add('sakura', 2.2); add('grassland', 1.2); break;
      case 'Cyberpunk Dark': add('neon', 3.4); add('void', 1); break;
      case 'Monochrome + 1 Neon Accent': add('neon', 1.6); add('void', 1.4); add('snowfield', 0.8); break;
      case 'Warm Sunset': add('desert', 2); add('grassland', 1); add('sakura', 0.8); break;
      case 'Acid Inverted': add('crystal', 2); add('ember', 1); break;
      default: break;
    }
    if (dna.lighting === 'Pitch Black + Car Headlights Only') { add('void', 3); add('neon', 1.2); }
    if (dna.lighting === 'Neon Horizon Glow') add('neon', 2.4);
    if (dna.lighting === 'Low Golden Sun') { add('grassland', 1); add('desert', 1); add('sakura', 1); }
    if (dna.lighting === 'Soft Overcast Diffused') { add('snowfield', 1.2); add('grassland', 0.8); }

    const rng = mulberry32(hashSeed(dna.id, 777));
    const entries = Object.entries(score).map(([b, s]) => {
      let w = Math.exp(s * 0.85) * (0.75 + rng() * 0.5);
      if (this.recentBiomes[this.recentBiomes.length - 1] === b) w *= 0.3;
      return [b, w];
    });
    let total = entries.reduce((acc, [, w]) => acc + w, 0);
    let r = rng() * total;
    for (const [b, w] of entries) {
      r -= w;
      if (r <= 0) return b;
    }
    return entries[entries.length - 1][0];
  }

  setDimension(dna) {
    if (this.dnaId === dna.id && this.palette) return this.biome;
    this.dnaId = dna.id;
    this.biome = this.deriveBiome(dna);
    this.recentBiomes.push(this.biome);
    if (this.recentBiomes.length > 4) this.recentBiomes.shift();
    this.palette = this._buildPalette(dna, this.biome);
    return this.biome;
  }

  _buildPalette(dna, biome) {
    const p = dna.palette;
    const dark = p.isDark;
    const dimAmt = 0.32; // how much dimension palette bleeds into biome colours
    let pal;
    switch (biome) {
      case 'sakura':
        pal = {
          groundLow: tint(hsl(105, 0.42, dark ? 0.16 : 0.34), p.ground, dimAmt),
          groundHigh: tint(hsl(95, 0.48, dark ? 0.24 : 0.46), p.ground, dimAmt),
          groundPatch: tint(hsl(335, 0.55, dark ? 0.3 : 0.62), p.accent, 0.25),
          canopy: [hsl(335, 0.72, 0.74), hsl(345, 0.78, 0.8), hsl(325, 0.62, 0.68), hsl(350, 0.85, 0.86)],
          trunk: hsl(25, 0.32, 0.2),
          grass: hsl(110, 0.5, dark ? 0.3 : 0.42),
          flowers: [hsl(340, 0.85, 0.8), hsl(0, 0, 0.96), hsl(48, 0.9, 0.72)],
          ridge: tint(hsl(275, 0.32, dark ? 0.2 : 0.42), p.fog, 0.45)
        };
        break;
      case 'desert':
        pal = {
          groundLow: tint(hsl(38, 0.55, dark ? 0.2 : 0.52), p.ground, dimAmt),
          groundHigh: tint(hsl(42, 0.62, dark ? 0.3 : 0.66), p.ground, dimAmt),
          groundPatch: tint(hsl(22, 0.6, dark ? 0.24 : 0.48), p.accent, 0.2),
          canopy: [hsl(85, 0.3, 0.32), hsl(45, 0.4, 0.4), hsl(30, 0.35, 0.3)],
          trunk: hsl(28, 0.38, 0.24),
          grass: hsl(48, 0.45, 0.42),
          flowers: [hsl(16, 0.85, 0.62), hsl(48, 0.9, 0.7)],
          ridge: tint(hsl(24, 0.45, dark ? 0.22 : 0.46), p.fog, 0.4)
        };
        break;
      case 'crystal':
        pal = {
          groundLow: tint(hsl(262, 0.4, dark ? 0.13 : 0.3), p.ground, dimAmt),
          groundHigh: tint(hsl(190, 0.42, dark ? 0.2 : 0.42), p.ground, dimAmt),
          groundPatch: tint(p.accent.clone(), p.accent, 0),
          canopy: [hsl(185, 0.9, 0.68), hsl(275, 0.85, 0.72), hsl(320, 0.85, 0.72), hsl(150, 0.85, 0.65)],
          trunk: hsl(260, 0.3, 0.18),
          grass: hsl(185, 0.55, dark ? 0.34 : 0.44),
          flowers: [hsl(185, 0.95, 0.75), hsl(300, 0.9, 0.78), hsl(0, 0, 0.95)],
          ridge: tint(hsl(265, 0.42, dark ? 0.18 : 0.4), p.fog, 0.4)
        };
        break;
      case 'void':
        pal = {
          groundLow: tint(hsl(250, 0.35, 0.07), p.ground, 0.4),
          groundHigh: tint(hsl(235, 0.4, 0.14), p.ground, 0.4),
          groundPatch: p.accent.clone().multiplyScalar(0.55),
          canopy: [hsl(190, 0.9, 0.66), hsl(300, 0.85, 0.7), hsl(230, 0.7, 0.62)],
          trunk: hsl(250, 0.25, 0.12),
          grass: hsl(200, 0.6, 0.32),
          flowers: [hsl(190, 0.95, 0.78), hsl(315, 0.9, 0.78), hsl(0, 0, 0.95)],
          ridge: tint(hsl(255, 0.4, 0.13), p.fog, 0.35)
        };
        break;
      case 'snowfield':
        pal = {
          groundLow: tint(hsl(212, 0.32, dark ? 0.34 : 0.78), p.ground, 0.22),
          groundHigh: tint(hsl(205, 0.22, dark ? 0.48 : 0.92), p.ground, 0.18),
          groundPatch: tint(hsl(195, 0.45, dark ? 0.4 : 0.82), p.accent, 0.2),
          canopy: [hsl(155, 0.42, dark ? 0.2 : 0.3), hsl(170, 0.38, dark ? 0.26 : 0.36), hsl(205, 0.3, 0.72)],
          trunk: hsl(24, 0.3, 0.18),
          grass: hsl(150, 0.3, dark ? 0.3 : 0.44),
          flowers: [hsl(210, 0.7, 0.82), hsl(0, 0, 0.97)],
          ridge: tint(hsl(218, 0.36, dark ? 0.26 : 0.58), p.fog, 0.4)
        };
        break;
      case 'ember':
        pal = {
          groundLow: tint(hsl(18, 0.42, 0.1), p.ground, dimAmt),
          groundHigh: tint(hsl(24, 0.45, 0.18), p.ground, dimAmt),
          groundPatch: hsl(20, 0.95, 0.42),
          canopy: [hsl(16, 0.5, 0.2), hsl(28, 0.65, 0.3), hsl(45, 0.8, 0.45)],
          trunk: hsl(16, 0.35, 0.1),
          grass: hsl(30, 0.55, 0.3),
          flowers: [hsl(24, 0.98, 0.62), hsl(45, 0.98, 0.68), hsl(8, 0.95, 0.58)],
          ridge: tint(hsl(16, 0.4, 0.14), p.fog, 0.35)
        };
        break;
      case 'neon':
        pal = {
          groundLow: tint(hsl(258, 0.42, 0.1), p.ground, 0.4),
          groundHigh: tint(hsl(232, 0.45, 0.17), p.ground, 0.4),
          groundPatch: p.accent.clone().multiplyScalar(0.6),
          canopy: [hsl(320, 0.9, 0.68), hsl(185, 0.95, 0.66), hsl(265, 0.85, 0.7), hsl(140, 0.9, 0.62)],
          trunk: hsl(255, 0.3, 0.14),
          grass: hsl(175, 0.65, 0.34),
          flowers: [hsl(320, 0.95, 0.76), hsl(185, 0.95, 0.74), hsl(55, 0.95, 0.72)],
          ridge: tint(hsl(262, 0.45, 0.16), p.fog, 0.35)
        };
        break;
      default: // grassland
        pal = {
          groundLow: tint(hsl(112, 0.46, dark ? 0.15 : 0.32), p.ground, dimAmt),
          groundHigh: tint(hsl(92, 0.52, dark ? 0.24 : 0.46), p.ground, dimAmt),
          groundPatch: tint(hsl(58, 0.62, dark ? 0.26 : 0.52), p.accent, 0.18),
          canopy: [hsl(118, 0.52, 0.36), hsl(96, 0.55, 0.42), hsl(140, 0.48, 0.32), hsl(78, 0.58, 0.46)],
          trunk: hsl(26, 0.36, 0.22),
          grass: hsl(108, 0.55, dark ? 0.3 : 0.44),
          flowers: [hsl(48, 0.95, 0.72), hsl(340, 0.8, 0.76), hsl(0, 0, 0.96), hsl(275, 0.7, 0.76)],
          ridge: tint(hsl(215, 0.34, dark ? 0.2 : 0.44), p.fog, 0.45)
        };
    }
    // Canopy colours also bleed a little dimension accent.
    pal.canopy = pal.canopy.map((c) => c.clone().lerp(p.accent, 0.14));
    pal.def = BIOME_DEFS[biome];
    return pal;
  }

  // Biome terrain gradient written into vertex colours: low->high by
  // height, noise patches of accent ground, haze toward ridge colour far
  // from the road. `shade` carries the existing shoulder/height shading.
  terrainColor(lx, heightRel, wx, wz, shade, out) {
    const pal = this.palette;
    if (!pal) {
      out.setRGB(shade, shade, shade);
      return out;
    }
    const t = THREE.MathUtils.clamp(0.5 + heightRel * 0.045, 0, 1);
    out.copy(pal.groundLow).lerp(pal.groundHigh, t);
    const patch = worldNoise.fbm(wx * 0.016 + 40, wz * 0.016 - 25, 3);
    if (patch > 0.16) {
      out.lerp(pal.groundPatch, Math.min(0.75, (patch - 0.16) * 2.4));
    }
    const dist = Math.abs(lx);
    if (dist > 55) {
      out.lerp(pal.ridge, Math.min(0.8, (dist - 55) / 95));
    }
    out.multiplyScalar(shade);
    return out;
  }

  // Populate one chunk's landscape layer. ctx supplies road/terrain
  // sampling from the world so this module stays decoupled.
  populate(props, ctx) {
    const pal = this.palette;
    if (!pal) return;
    const def = pal.def;
    const { rng, chunkCenterZ, chunkLen, roadHalfWidth, qualityScale } = ctx;
    const dummy = this._dummy;
    const col = this._color;
    const skyBridge = ctx.terrain === 'Floating Broken Sky-Bridge';

    const place = (minOff, maxOff, maxSlope = 0.78) => {
      for (let attempt = 0; attempt < 6; attempt++) {
        const side = rng() < 0.5 ? -1 : 1;
        // Band distribution: mostly mid-ground, some near, some far.
        const band = rng();
        const off = minOff + Math.pow(band, 1.35) * (maxOff - minOff);
        const lz = (rng() - 0.5) * chunkLen;
        const wz = chunkCenterZ + lz;
        const wx = ctx.getRoadX(wz) + side * off;
        if (ctx.getTerrainSlope(wx, wz) > maxSlope) continue;
        return { wx, wz, lz, side, off, wy: ctx.getTerrainY(wx, wz) };
      }
      return null;
    };

    // --- Trees: instanced trunks + per-form instanced canopies ----------
    if (!skyBridge) {
      const treeTarget = Math.max(2, Math.round(def.trees * qualityScale * (0.8 + rng() * 0.5)));
      const forms = Object.entries(def.canopyForms).filter(([, w]) => w > 0);
      const byForm = { blob: [], pine: [], sakura: [], crystal: [] };
      const trunks = [];
      for (let i = 0; i < treeTarget; i++) {
        const spot = place(roadHalfWidth + 3.2, 64);
        if (!spot) continue;
        let r = rng();
        let form = forms[forms.length - 1][0];
        for (const [name, w] of forms) {
          r -= w;
          if (r <= 0) { form = name; break; }
        }
        const s = 0.8 + rng() * 0.9;
        trunks.push({ ...spot, s, form });
        byForm[form].push({ ...spot, s });
      }
      if (trunks.length > 0) {
        const trunkInst = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, trunks.length);
        trunks.forEach((t, i) => {
          const trunkH = (t.form === 'pine' ? 2.2 : 3.1) * t.s;
          dummy.position.set(t.wx, t.wy - 0.15, t.lz);
          dummy.rotation.set((rng() - 0.5) * 0.07, rng() * Math.PI * 2, (rng() - 0.5) * 0.07);
          dummy.scale.set(t.s * 1.6, trunkH, t.s * 1.6);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(i, dummy.matrix);
          trunkInst.setColorAt(i, col.copy(pal.trunk).offsetHSL(0, 0, (rng() - 0.5) * 0.05));
          t.trunkH = trunkH;
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        if (trunkInst.instanceColor) trunkInst.instanceColor.needsUpdate = true;
        trunkInst.castShadow = true;
        props.add(trunkInst);

        const canopyMat = def.glowCanopy ? this.canopyGlowMat : this.canopyMat;
        for (const [form, list] of Object.entries(byForm)) {
          if (list.length === 0) continue;
          const inst = new THREE.InstancedMesh(this.canopyGeo[form], canopyMat, list.length);
          list.forEach((t, i) => {
            const trunkH = (form === 'pine' ? 2.2 : 3.1) * t.s;
            let cy; let sx; let sy;
            if (form === 'pine') {
              sy = (5.2 + rng() * 2.6) * t.s;
              sx = (2.5 + rng()) * t.s;
              cy = t.wy + trunkH + sy * 0.42;
            } else if (form === 'sakura') {
              sx = (5.4 + rng() * 2.6) * t.s;
              sy = sx * (0.42 + rng() * 0.16);
              cy = t.wy + trunkH + sy * 0.55;
            } else if (form === 'crystal') {
              sy = (4.6 + rng() * 3) * t.s;
              sx = (1.9 + rng()) * t.s;
              cy = t.wy + trunkH + sy * 0.4;
            } else { // blob
              sx = (3.6 + rng() * 2.2) * t.s;
              sy = sx * (0.82 + rng() * 0.35);
              cy = t.wy + trunkH + sy * 0.42;
            }
            dummy.position.set(t.wx, cy, t.lz);
            dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
            dummy.scale.set(sx, sy, sx * (0.85 + rng() * 0.3));
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
            const base = pal.canopy[Math.floor(rng() * pal.canopy.length)];
            inst.setColorAt(i, col.copy(base).offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.07));
          });
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          inst.castShadow = !def.glowCanopy;
          inst.receiveShadow = !def.glowCanopy;
          props.add(inst);
        }
      }
    }

    // --- Grass tufts (wind-sway shader) ---------------------------------
    if (!skyBridge) {
      const grassTarget = Math.round(def.grass * qualityScale);
      if (grassTarget > 0) {
        const inst = new THREE.InstancedMesh(this.grassGeo, this.grassMat, grassTarget);
        let placed = 0;
        for (let i = 0; i < grassTarget * 2 && placed < grassTarget; i++) {
          const spot = place(roadHalfWidth + 1.2, 40, 0.68);
          if (!spot) continue;
          const s = 0.75 + rng() * 0.85;
          dummy.position.set(spot.wx, spot.wy - 0.05, spot.lz);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.set(s, s * (0.85 + rng() * 0.55), s);
          dummy.updateMatrix();
          inst.setMatrixAt(placed, dummy.matrix);
          inst.setColorAt(placed, col.copy(pal.grass).offsetHSL((rng() - 0.5) * 0.035, 0, (rng() - 0.5) * 0.09));
          placed++;
        }
        inst.count = placed;
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        props.add(inst);
      }

      // --- Flower / light-dot fields ------------------------------------
      const dotTarget = Math.round(def.flowers * qualityScale);
      if (dotTarget > 0) {
        const inst = new THREE.InstancedMesh(this.dotGeo, this.dotMat, dotTarget);
        let placed = 0;
        // Cluster centres so fields read as drifts, not uniform noise.
        const clusters = [];
        for (let c = 0; c < 5; c++) {
          const spot = place(roadHalfWidth + 2, 34, 0.7);
          if (spot) clusters.push(spot);
        }
        for (let i = 0; i < dotTarget * 2 && placed < dotTarget; i++) {
          let spot;
          if (clusters.length > 0 && rng() < 0.72) {
            const c = clusters[Math.floor(rng() * clusters.length)];
            const wx = c.wx + (rng() - 0.5) * 11;
            const wz = c.wz + (rng() - 0.5) * 11;
            if (Math.abs(wx - ctx.getRoadX(wz)) < roadHalfWidth + 1.4) continue;
            spot = { wx, wz, lz: wz - chunkCenterZ, wy: ctx.getTerrainY(wx, wz) };
          } else {
            spot = place(roadHalfWidth + 1.6, 38, 0.7);
            if (!spot) continue;
          }
          const s = def.glowDots ? 0.22 + rng() * 0.4 : 0.16 + rng() * 0.3;
          dummy.position.set(spot.wx, spot.wy + 0.32 + rng() * 0.35, spot.lz);
          dummy.rotation.set(rng() * 3, rng() * 3, 0);
          dummy.scale.set(s, s * 1.5, s);
          dummy.updateMatrix();
          inst.setMatrixAt(placed, dummy.matrix);
          const base = pal.flowers[Math.floor(rng() * pal.flowers.length)];
          inst.setColorAt(placed, col.copy(base).offsetHSL(0, 0, (rng() - 0.5) * 0.06));
          placed++;
        }
        inst.count = placed;
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        props.add(inst);
      }
    }

    // --- Mid hills + far ridge silhouettes (parallax layers) ------------
    const ridgeCount = 3;
    const ridgeInst = new THREE.InstancedMesh(this.ridgeGeo, this.ridgeMat, ridgeCount + def.hills);
    let rPlaced = 0;
    for (let i = 0; i < ridgeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lz = (rng() - 0.5) * chunkLen;
      const wz = chunkCenterZ + lz;
      const off = 98 + rng() * 68;
      const wx = ctx.getRoadX(wz) + side * off;
      const wy = ctx.getTerrainY(wx, wz);
      const h = 20 + rng() * 26;
      dummy.position.set(wx, wy + h * 0.32, lz);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(52 + rng() * 42, h, 40 + rng() * 30);
      dummy.updateMatrix();
      ridgeInst.setMatrixAt(rPlaced, dummy.matrix);
      ridgeInst.setColorAt(rPlaced, col.copy(pal.ridge).offsetHSL(0, 0, (rng() - 0.5) * 0.045));
      rPlaced++;
    }
    for (let i = 0; i < def.hills; i++) {
      const spot = place(52, 88, 10); // hills ignore slope; they are the slope
      if (!spot) continue;
      const w = 34 + rng() * 30;
      const h = 7 + rng() * 8;
      dummy.position.set(spot.wx, spot.wy - h * 0.32, spot.lz);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(w, h * 2, w * (0.7 + rng() * 0.5));
      dummy.updateMatrix();
      ridgeInst.setMatrixAt(rPlaced, dummy.matrix);
      ridgeInst.setColorAt(rPlaced, col.copy(pal.groundHigh).lerp(pal.ridge, 0.45).offsetHSL(0, 0, (rng() - 0.5) * 0.04));
      rPlaced++;
    }
    ridgeInst.count = rPlaced;
    ridgeInst.instanceMatrix.needsUpdate = true;
    if (ridgeInst.instanceColor) ridgeInst.instanceColor.needsUpdate = true;
    props.add(ridgeInst);
  }
}
