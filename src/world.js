import * as THREE from 'three';
import { worldNoise } from './noise.js';
import {
  createAsphaltTexture,
  createAsphaltRoughnessMap,
  createWetAsphaltRoughnessMap,
  createTerrainTexture,
  createTerrainBumpMap,
  softGlowTexture
} from './assets.js';
import {
  buildHighwayGantry,
  buildToriiGate,
  buildTunnelRib,
  buildChevronSign,
  buildBillboard,
  buildTriumphalArch
} from './landmarks.js';
import { SpectacleFactory, mulberry32, hashSeed } from './spectacles.js';
import { LandscapeSystem } from './landscape.js';

export const CHUNK_LEN = 40;
export const CHUNK_COUNT = 14;
export const ROAD_HALF_WIDTH = 5.8;
export const TERRAIN_WIDTH = 280;
export const TERRAIN_SEG_X = 56;
export const TERRAIN_SEG_Z = 16;
const ROAD_SEG_Z = 16;
const DASHES_PER_CHUNK = 4;

export function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export class MultiverseWorld {
  constructor(scene) {
    this.scene = scene;
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.asphaltTexture = createAsphaltTexture();
    this.asphaltRoughnessMap = createAsphaltRoughnessMap();
    this.wetAsphaltRoughnessMap = createWetAsphaltRoughnessMap();
    this.terrainTexture = createTerrainTexture();
    this.terrainBumpMap = createTerrainBumpMap();

    this.wobbleUniforms = { uTime: { value: 0 }, uWobble: { value: 0 } };
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x0b1026) },
      uMidColor: { value: new THREE.Color(0x1b2749) },
      uHorizonColor: { value: new THREE.Color(0x283558) },
      uBottomColor: { value: new THREE.Color(0x080a12) },
      uGlowColor: { value: new THREE.Color(0x7cf6ff) },
      uStarAmount: { value: 0.0 },
      uBand: { value: 0.0 },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.22, 0.2, -0.95).normalize() },
      uSunColor: { value: new THREE.Color(0xffe6c7) },
      uSun2Dir: { value: new THREE.Vector3(-0.32, 0.28, -0.90).normalize() },
      uSun2Color: { value: new THREE.Color(0xff55aa) },
      uDualSun: { value: 0.0 },
      uAudioGlow: { value: 0.0 },
      uCloudAmount: { value: 0.65 },
      uCloudColor: { value: new THREE.Color(0xffffff) }
  };

    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(560, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uBottomColor;
          uniform vec3 uGlowColor;
          uniform float uStarAmount;
          uniform float uBand;
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSun2Dir;
          uniform vec3 uSun2Color;
          uniform float uDualSun;
          uniform float uAudioGlow;
          uniform float uCloudAmount;
          uniform vec3 uCloudColor;
          varying vec3 vLocalPos;
          float hash13(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.zyx + 31.32);
            return fract((p.x + p.y) * p.z);
          }
          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float noise2(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
          float fbmCloud(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
              v += a * noise2(p);
              p = p * 2.04 + vec2(17.1, 31.7);
              a *= 0.5;
            }
            return v;
          }
          void main() {
            vec3 dir = normalize(vLocalPos);
            float h = dir.y;
            vec3 col;
            if (h >= 0.0) {
              float t1 = smoothstep(0.0, 0.24, h);
              float t2 = smoothstep(0.20, 0.85, h);
              col = mix(uHorizonColor, uMidColor, t1);
              col = mix(col, uTopColor, t2);
              float sunDot = max(dot(dir, normalize(uSunDir)), 0.0001);
              col += uSunColor * pow(sunDot, 10.0) * 0.26;
              col += uSunColor * smoothstep(0.9965, 0.9992, sunDot) * 0.85;
              if (uDualSun > 0.5) {
                float sun2Dot = max(dot(dir, normalize(uSun2Dir)), 0.0001);
                col += uSun2Color * pow(sun2Dot, 12.0) * 0.28;
                col += uSun2Color * smoothstep(0.9972, 0.9994, sun2Dot) * 0.9;
              }
              // Soft volumetric FBM sky clouds (zero polygon edges)
              if (uCloudAmount > 0.01 && h > 0.02) {
                vec2 cUv = dir.xz / (h + 0.14) * 1.15 + vec2(uTime * 0.012, uTime * 0.006);
                float n = fbmCloud(cUv);
                float cloudMask = smoothstep(0.46, 0.78, n) * smoothstep(0.02, 0.18, h) * uCloudAmount;
                vec3 litCloud = mix(uCloudColor * 0.78, uCloudColor * 1.05 + uSunColor * 0.14, smoothstep(0.45, 0.85, n));
                col = mix(col, litCloud, cloudMask * 0.72);
              }
            } else {
              col = mix(uHorizonColor, uBottomColor, pow(max(clamp(-h, 0.0, 1.0), 0.0001), 0.72));
            }
            // Subtle iridescent thin-film sky shimmer + gentle audio-reactive color pulse
            float iridPhase = h * 3.2 + dir.x * 0.9 + dir.z * 0.5 + uTime * 0.14;
            vec3 irid = 0.5 + 0.5 * cos(6.28318 * (iridPhase + vec3(0.0, 0.33, 0.67)));
            float iridMask = smoothstep(-0.05, 0.65, h) * (0.045 + uAudioGlow * 0.085);
            col = mix(col, col * 0.65 + irid * 0.55, iridMask);
            // Accent horizon glow band (neon rim where sky meets fog).
            float band = exp(-abs(h) * 9.0);
            col += mix(uGlowColor, irid, 0.32) * band * (0.20 + uAudioGlow * 0.16);
            // Procedural starfield, denser toward zenith, gentle twinkle.
            if (uStarAmount > 0.001 && h > 0.02) {
              vec3 cell = floor(dir * 220.0);
              float star = step(0.9975, hash13(cell));
              float twinkle = 0.75 + 0.25 * sin(uTime * 2.0 + hash13(cell + 7.0) * 40.0);
              col += vec3(0.9, 0.95, 1.0) * star * twinkle * uStarAmount * smoothstep(0.02, 0.35, h);
            }
            // Anime/toon gradient banding (uBand 0 = smooth).
            if (uBand > 0.001) {
              vec3 banded = floor(col * 7.0) / 7.0;
              col = mix(col, banded, uBand);
            }
            // Dither to kill gradient banding.
            col += (hash13(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
            gl_FragColor = vec4(col, 1.0);
          }
        `
  })
    );
    this.scene.add(this.skyDome);

    this.sharedMats = {
      ground: null,
      road: null,
      roadDeck: null,
      curb: null,
      line: null,
      prop: null
  };

    this.chunks = [];
    this.baseAssets = null;
    this.activeDNA = null;
    this.dimensionAssets = [];
    this.curveFactor = 1.0;
    this.trafficCars = [];
    this.dimensionElapsed = 0;
    this._lastPaletteShiftStep = 0;
    this._baseFogDensity = 0.0038;
    this._tmpColor = new THREE.Color();
    this.milepostGeo = new THREE.BoxGeometry(0.16, 0.95, 0.16);
    this.milepostMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });

    // Instanced small roadside boulders (1 draw call per chunk)
    this.rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x5f6675, flatShading: true, roughness: 0.9 });

    // Procedural roadside spectacles + anime biome landscape.
    this.spectacles = new SpectacleFactory();
    this.landscape = new LandscapeSystem(this.wobbleUniforms.uTime);
    this.propDensityScale = 1.0; // Q quality toggle scales prop counts

    // Shared Bridge / Viaduct geometries & material (when road rises above terrain)
    this.bridgeWingGeo = new THREE.BoxGeometry(2.6, 0.75, CHUNK_LEN, 1, 1, ROAD_SEG_Z);
    this.bridgePierGeo = new THREE.BoxGeometry(1.4, 1.0, 1.8);
    this.bridgeCapGeo = new THREE.BoxGeometry((ROAD_HALF_WIDTH + 2.4) * 2, 0.85, 2.2);
    this.bridgePostGeo = new THREE.BoxGeometry(0.18, 1.05, 0.18);
    this.bridgeRailGeo = new THREE.BoxGeometry(0.14, 0.14, CHUNK_LEN);
    this.bridgeMat = new THREE.MeshStandardMaterial({ color: 0x262d3d, roughness: 0.6, metalness: 0.4 });

    // Floating-road & Floating-island shared geometries
    this.hoverRailGeo = new THREE.BoxGeometry(0.45, 0.26, CHUNK_LEN);
    this.hoverPodGeo = new THREE.OctahedronGeometry(0.85, 0);
    this.islandCapGeo = new THREE.CylinderGeometry(1.0, 0.88, 0.28, 8);
    this.islandBaseGeo = new THREE.ConeGeometry(0.92, 1.45, 7);
    this.islandBaseGeo.rotateX(Math.PI);
    this.islandCoreGeo = new THREE.OctahedronGeometry(0.35, 0);
    this.horizonGroup = new THREE.Group();
    this.horizonLandmarks = [];
    this.scene.add(this.horizonGroup);

    // Reusable raycaster & normal helpers for exact mesh-surface prop grounding
    this._raycaster = new THREE.Raycaster();
    this._rayOrigin = new THREE.Vector3();
    this._rayDir = new THREE.Vector3(0, -1, 0);
    this._normalMatrix = new THREE.Matrix3();
    this._worldNormal = new THREE.Vector3();

    // Atmosphere particles
    this.PARTICLE_COUNT = 900;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(this.PARTICLE_COUNT * 3);
    for (let i = 0; i < this.PARTICLE_COUNT; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 180;
      pPos[i * 3 + 1] = Math.random() * 65 - 5;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 200;
  }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.particleGeo = pGeo;
    this.particleMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: softGlowTexture,
      size: 0.9,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending
  });
    this.particles = new THREE.Points(pGeo, this.particleMat);
    this.scene.add(this.particles);

    // Separate Rain Streak System (THREE.LineSegments)
    this.RAIN_COUNT = 750;
    const rainGeo = new THREE.BufferGeometry();
    const rainPos = new Float32Array(this.RAIN_COUNT * 2 * 3);
    for (let i = 0; i < this.RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * 140;
      const ry = Math.random() * 60 - 5;
      const rz = (Math.random() - 0.5) * 150;
      const idx = i * 6;
      rainPos[idx] = rx;
      rainPos[idx + 1] = ry;
      rainPos[idx + 2] = rz;
      rainPos[idx + 3] = rx + 0.35;
      rainPos[idx + 4] = ry - 3.6;
      rainPos[idx + 5] = rz + 0.2;
  }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainGeo = rainGeo;
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe4ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
  });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Doctor Strange-style Swirling Rift Portal + Orbiting Spark Rim
    this.portalGroup = new THREE.Group();
    this.portalUniforms = {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0xffaa33) },
      uColorB: { value: new THREE.Color(0x7cf6ff) }
  };

    this.ringShadow = new THREE.Mesh(
      new THREE.TorusGeometry(4.55, 0.36, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0x07080e })
    );
    this.ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(4.35, 0.22, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xffaa33 })
    );
    this.ringInner = new THREE.Mesh(
      new THREE.TorusGeometry(3.45, 0.13, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0x7cf6ff })
    );
    this.portalCore = new THREE.Mesh(
      new THREE.CircleGeometry(3.9, 48),
      new THREE.ShaderMaterial({
        uniforms: this.portalUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv * 2.0 - 1.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying vec2 vUv;
          void main() {
            float r = length(vUv);
            if (r > 1.0) discard;
            float angle = atan(vUv.y, vUv.x);
            float swirl = sin(angle * 5.0 - r * 11.0 + uTime * 5.5) * 0.5 + 0.5;
            float rings = sin(r * 18.0 - uTime * 7.0) * 0.5 + 0.5;
            float edge = smoothstep(1.0, 0.25, r);
            vec3 col = mix(uColorB, uColorA, swirl * 0.7 + rings * 0.3);
            float alpha = (0.35 + 0.55 * swirl * rings) * edge;
            gl_FragColor = vec4(col * 1.4, alpha);
  }
        `
  })
    );

    // Orbiting spark particles around the portal rim
    const sparkCount = 120;
    const sparkGeo = new THREE.BufferGeometry();
    const sparkPos = new Float32Array(sparkCount * 3);
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2;
      const rad = 3.8 + (Math.random() - 0.5) * 1.0;
      sparkPos[i * 3] = Math.cos(a) * rad;
      sparkPos[i * 3 + 1] = Math.sin(a) * rad;
      sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
  }
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    this.portalSparkMat = new THREE.PointsMaterial({
      color: 0xffcc66,
      map: softGlowTexture,
      size: 0.75,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending
  });
    this.portalSparks = new THREE.Points(sparkGeo, this.portalSparkMat);

    this.portalGroup.add(this.ringShadow, this.ringOuter, this.ringInner, this.portalCore, this.portalSparks);
    this.portalGroup.visible = false;
    this.scene.add(this.portalGroup);

    this.portalState = {
      active: false,
      z: -320,
      laneOffset: 3.0
    };

    // ---------------------------------------------------------------------
    // ATMOSPHERIC SPECTACLES: Aurora Borealis (Dark), Rainbow (Calm Day),
    // Drifting Clouds, and Thunder & Lightning (Rain)
    // ---------------------------------------------------------------------
    this.auroraUniforms = {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0x18f2b2) },
      uColorB: { value: new THREE.Color(0x8b5cf6) }
    };
    const auroraGeo = new THREE.PlaneGeometry(460, 115, 48, 8);
    // Curve the aurora curtain into a sweeping arc across the sky
    const aPos = auroraGeo.attributes.position;
    for (let i = 0; i < aPos.count; i++) {
      const x = aPos.getX(i);
      const zCurve = -Math.pow(x / 230, 2) * 85;
      aPos.setZ(i, zCurve);
    }
    this.auroraMesh = new THREE.Mesh(
      auroraGeo,
      new THREE.ShaderMaterial({
        uniforms: this.auroraUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 p = position;
            p.z += sin(p.x * 0.025 + uTime * 0.45) * 18.0;
            p.y += cos(p.x * 0.018 - uTime * 0.35) * 8.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying vec2 vUv;
          void main() {
            float wave1 = sin(vUv.x * 18.0 + uTime * 0.7) * 0.5 + 0.5;
            float wave2 = sin(vUv.x * 31.0 - uTime * 1.1) * 0.5 + 0.5;
            float rays = pow(max(wave1 * 0.65 + wave2 * 0.35, 0.0001), 1.8);
            float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
            float horizFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
            vec3 col = mix(uColorA, uColorB, vUv.y * 0.85 + wave2 * 0.2);
            float alpha = rays * vertFade * horizFade * 0.55;
            gl_FragColor = vec4(col, alpha);
          }
        `
      })
    );
    this.auroraMesh.visible = false;
    this.scene.add(this.auroraMesh);

    // Soft spectral Rainbow arc for calmer days
    this.rainbowMesh = new THREE.Mesh(
      new THREE.RingGeometry(155, 178, 64, 1, 0, Math.PI),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vPos;
          void main() {
            vUv = uv;
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vPos;
          void main() {
            float r = length(vPos.xy);
            float t = clamp((r - 155.0) / 23.0, 0.0, 1.0);
            // Smooth spectral band (violet -> blue -> green -> yellow -> red)
            vec3 c1 = vec3(0.45, 0.25, 0.85);
            vec3 c2 = vec3(0.20, 0.65, 0.95);
            vec3 c3 = vec3(0.30, 0.88, 0.45);
            vec3 c4 = vec3(0.98, 0.85, 0.25);
            vec3 c5 = vec3(0.95, 0.30, 0.25);
            vec3 col = t < 0.25 ? mix(c1, c2, t * 4.0)
              : t < 0.5 ? mix(c2, c3, (t - 0.25) * 4.0)
              : t < 0.75 ? mix(c3, c4, (t - 0.5) * 4.0)
              : mix(c4, c5, (t - 0.75) * 4.0);
            float edge = smoothstep(0.0, 0.25, t) * smoothstep(1.0, 0.75, t);
            float horizonFade = smoothstep(0.0, 42.0, vPos.y);
            gl_FragColor = vec4(col, edge * horizonFade * 0.22);
          }
        `
      })
    );
    this.rainbowMesh.visible = false;
    this.scene.add(this.rainbowMesh);

    // Thunder & Lightning for Rain dimensions (clouds are now rendered smoothly in skyDome FBM)
    this.lightningLight = new THREE.DirectionalLight(0xdbeafe, 0);
    this.lightningLight.position.set(-40, 110, -140);
    this.scene.add(this.lightningLight);
    this.lightningTimer = 4.0;
    this.lightningFlash = 0;
    this.onThunder = null;
  }

  getRoadX(z, dna = this.activeDNA) {
    if (!dna) return 0;
    const cf = this.curveFactor || 1.0;
    if (dna.terrain === 'Endless Salt-Flat') {
      return (Math.sin(z * 0.0045) * 14 + Math.sin(z * 0.016) * 3.0) * cf;
    }
    if (dna.terrain === 'Floating Skyway') {
      return (Math.sin(z * 0.0065) * 26 + Math.cos(z * 0.0028) * 16 + Math.sin(z * 0.015) * 3.8) * cf;
    }
    if (dna.terrain === 'Banked Winding Curves') {
      return (Math.sin(z * 0.009) * 28 + Math.cos(z * 0.004) * 18 + Math.sin(z * 0.020) * 4.5) * cf;
    }
    return (Math.sin(z * 0.0075) * 20 + Math.sin(z * 0.003) * 14 + Math.sin(z * 0.018) * 3.5) * cf;
  }

  getRoadY(z, dna = this.activeDNA) {
    if (!dna) return 0;
    if (dna.terrain === 'Endless Salt-Flat') return 0;
    if (dna.terrain === 'Floating Skyway') {
      return 18.0 + Math.sin(z * 0.0085) * 8.5 + Math.cos(z * 0.0035) * 5.0;
    }
    if (dna.terrain === 'Floating Broken Sky-Bridge') {
      return Math.sin(z * 0.011) * 5.0 + 10.0;
  }
    if (dna.terrain === 'Steep Canyon Walls') {
      return Math.sin(z * 0.007) * 3.2;
  }
    return Math.sin(z * 0.009) * 7.2 + Math.cos(z * 0.004) * 4.2;
  }

  getRoadBank(z, dna = this.activeDNA) {
    if (!dna) return 0;
    if (dna.terrain !== 'Banked Winding Curves' && dna.terrain !== 'Floating Skyway') return 0;
    const eps = 2.0;
    const s1 = this.getRoadSlopeX(z - eps, dna);
    const s2 = this.getRoadSlopeX(z + eps, dna);
    const curvature = (s2 - s1) / (2 * eps);
    const maxBank = dna.terrain === 'Floating Skyway' ? 0.14 : 0.18;
    return THREE.MathUtils.clamp(curvature * 18.0, -maxBank, maxBank);
  }

  getRoadSlopeX(z, dna = this.activeDNA) {
    const eps = 0.5;
    return (this.getRoadX(z - eps, dna) - this.getRoadX(z + eps, dna)) / (2 * eps);
  }

  getRoadSlopeY(z, dna = this.activeDNA) {
    const eps = 0.5;
    return (this.getRoadY(z - eps, dna) - this.getRoadY(z + eps, dna)) / (2 * eps);
  }

  getTerrainY(wx, wz, dna = this.activeDNA) {
    const rx = this.getRoadX(wz, dna);
    const ry = this.getRoadY(wz, dna);
    const dist = Math.abs(wx - rx);

    if (dna.terrain === 'Endless Salt-Flat') {
      const ripple = (worldNoise.billow(wx * 0.022, wz * 0.022, 2) - 0.35) * 0.9;
      const farDunes = worldNoise.warpedFbm(wx * 0.008, wz * 0.008, 3) * 12 * smoothstep(55, 115, dist);
      return ry - 0.14 + ripple * smoothstep(ROAD_HALF_WIDTH + 2.0, ROAD_HALF_WIDTH + 18, dist) + farDunes;
    }

    if (dna.terrain === 'Floating Skyway') {
      const chasm = worldNoise.ridged(wx * 0.012, wz * 0.012, 3) * 16;
      const base = worldNoise.fbm(wx * 0.02, wz * 0.02, 3) * 9;
      return -32 + chasm + base;
    }

    if (dna.terrain === 'Floating Broken Sky-Bridge') {
      const chasm = worldNoise.ridged(wx * 0.015, wz * 0.015, 3) * 18;
      const base = worldNoise.fbm(wx * 0.025, wz * 0.025, 3) * 8;
      return -24 + chasm + base;
    }

    const nearBlend = smoothstep(ROAD_HALF_WIDTH + 1.2, ROAD_HALF_WIDTH + 22, dist);
    const farBlend = smoothstep(38, 105, dist);

    // Asymmetric valley vs. ridge bias so one side opens into a scenic vista while the other rises
    const sideSign = wx >= rx ? 1 : -1;
    const asymBias = worldNoise.sample(wz * 0.0032, 17.5) * 1.4;
    const sideScale = THREE.MathUtils.clamp(1.0 + sideSign * asymBias, 0.42, 1.45);

    // Organic domain-warped rolling hills + fine micro-undulation + distant mountain ridges
    const macroHills = worldNoise.warpedFbm(wx * 0.011, wz * 0.011, 4) * 26 * sideScale;
    const microRelief = worldNoise.sample(wx * 0.07, wz * 0.07) * 1.15;
    const farRidges = worldNoise.ridged(wx * 0.0065, wz * 0.0065, 3) * 26 * farBlend;
    let n = macroHills + microRelief + farRidges;

    if (dna.terrain === 'Steep Canyon Walls') {
      const wallFactor = Math.pow(smoothstep(ROAD_HALF_WIDTH + 2.5, ROAD_HALF_WIDTH + 38, dist), 1.35);
      const rawWall = (wallFactor * 40 + worldNoise.ridged(wx * 0.018, wz * 0.018, 4) * 18 * wallFactor) * (0.75 + 0.35 * sideScale);
      const terraced = Math.floor(rawWall * 0.35) / 0.35;
      n = THREE.MathUtils.lerp(rawWall, terraced, 0.28) + worldNoise.fbm(wx * 0.04, wz * 0.04, 2) * 3.0;
    }

    return (ry - 0.16) + n * nearBlend;
  }

  getTerrainSlope(wx, wz, dna = this.activeDNA) {
    const eps = 1.5;
    const dx = (this.getTerrainY(wx + eps, wz, dna) - this.getTerrainY(wx - eps, wz, dna)) / (2 * eps);
    const dz = (this.getTerrainY(wx, wz + eps, dna) - this.getTerrainY(wx, wz - eps, dna)) / (2 * eps);
    return Math.hypot(dx, dz);
  }

  mutateMaterial(dna, role) {
    const p = dna.palette;
    const baseColor = role === 'ground'
      ? p.ground
      : p.ground.clone().lerp(p.accent, 0.5).lerp(p.fog, 0.12);

    if (role === 'ground') {
      if (dna.shader === 'Toon/Cel-Shaded') {
        return new THREE.MeshToonMaterial({
          color: 0xffffff,
          map: this.terrainTexture,
          vertexColors: true
        });
      }
      const groundMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.terrainTexture,
        bumpMap: this.terrainBumpMap,
        bumpScale: 0.75,
        roughnessMap: this.terrainBumpMap,
        vertexColors: true,
        roughness: dna.shader === 'Wet Reflective Chrome' ? 0.28 : 0.92,
        metalness: dna.shader === 'Wet Reflective Chrome' ? 0.55 : 0.03,
        flatShading: dna.shader === 'Flat Low-Poly'
      });
      groundMat.onBeforeCompile = (shader) => {
        shader.vertexShader = 'varying vec3 vWorldNormal;\n' + shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvec3 wn_safe = mat3(modelMatrix) * normal;\nvWorldNormal = length(wn_safe) > 0.0001 ? normalize(wn_safe) : vec3(0.0, 1.0, 0.0);'
        );
        shader.fragmentShader = 'varying vec3 vWorldNormal;\n' + shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float steep = smoothstep(0.92, 0.65, clamp(vWorldNormal.y, 0.0, 1.0));
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.66, 0.64), steep * 0.65);`
        );
      };
      return groundMat;
  }

    switch (dna.shader) {
      case 'Toon/Cel-Shaded':
        return new THREE.MeshToonMaterial({ color: baseColor });
      case 'Glowing Wireframe':
        return new THREE.MeshBasicMaterial({ color: baseColor, wireframe: true });
      case 'Wet Reflective Chrome':
        return new THREE.MeshPhysicalMaterial({
          color: baseColor,
          metalness: 0.9,
          roughness: 0.14,
          iridescence: 0.82,
          iridescenceIOR: 1.35,
          iridescenceThicknessRange: [120, 480]
        });
      case 'Thermal/Acid Emissive':
        return new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: 0.24,
          roughness: 0.42
        });
      case 'Liquid Vertex-Wobble': {
        const mat = new THREE.MeshStandardMaterial({
          color: baseColor,
          roughness: 0.4,
          metalness: 0.25,
          flatShading: true
  });
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = this.wobbleUniforms.uTime;
          shader.uniforms.uWobble = this.wobbleUniforms.uWobble;
          shader.vertexShader = `uniform float uTime;\nuniform float uWobble;\n` + shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             transformed.y += sin(transformed.x * 0.4 + uTime * 2.4) * 0.35 * uWobble;
             transformed.x += cos(transformed.z * 0.35 + uTime * 2.0) * 0.2 * uWobble;`
          );
  };
        return mat;
  }
      default:
        return new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: p.accent,
          emissiveIntensity: p.isDark ? 0.18 : 0.06,
          flatShading: true,
          roughness: 0.78,
          metalness: 0.08
        });
  }
  }

  rebuildSharedMaterials(dna) {
    const p = dna.palette;
    this.sharedMats.ground = this.mutateMaterial(dna, 'ground');

    // Always high-contrast dark asphalt road; wet sheen in Rain or Drift-Ice
    const isWet = dna.atmosphere === 'Falling Rain Streaks' || dna.physics === 'Slippery Drift-Ice';
    const roadTint = p.road.clone().lerp(new THREE.Color(0x141720), 0.72);
    this.sharedMats.road = new THREE.MeshPhysicalMaterial({
      color: roadTint,
      map: this.asphaltTexture,
      roughnessMap: isWet ? this.wetAsphaltRoughnessMap : this.asphaltRoughnessMap,
      bumpMap: this.asphaltRoughnessMap,
      bumpScale: isWet ? 0.02 : 0.035,
      roughness: isWet ? 0.18 : 0.82,
      metalness: isWet ? 0.55 : 0.18,
      iridescence: isWet ? 0.35 : 0.0,
      iridescenceIOR: 1.32,
      envMapIntensity: isWet ? 1.3 : 0.55
    });

    const isFloatingRoad = dna.terrain === 'Floating Broken Sky-Bridge' || dna.terrain === 'Floating Skyway';
    this.sharedMats.roadDeck = new THREE.MeshStandardMaterial({
      color: isFloatingRoad ? p.accent : 0x0b0d14,
      emissive: isFloatingRoad ? p.accent : 0x000000,
      emissiveIntensity: isFloatingRoad ? 0.42 : 0,
      roughness: 0.72,
      metalness: 0.22
  });

    this.sharedMats.curb = new THREE.MeshStandardMaterial({
      color: p.roadLine,
      emissive: p.roadLine,
      emissiveIntensity: p.isDark ? 0.25 : 0.08,
      roughness: 0.55
    });

    this.sharedMats.line = new THREE.MeshBasicMaterial({
      color: p.roadLine.clone().multiplyScalar(p.isDark ? 1.05 : 0.92)
    });
    this.sharedMats.prop = this.mutateMaterial(dna, 'prop');
    this.rockMat.color.copy(p.ground).lerp(p.accent, 0.28).lerp(p.fog, 0.16);
    this.rockMat.emissive.copy(p.accent);
    this.rockMat.emissiveIntensity = p.isDark ? 0.14 : 0.05;
    this.rockMat.wireframe = dna.shader === 'Glowing Wireframe';
    this.milepostMat.emissive.copy(p.roadLine);
    this.milepostMat.emissiveIntensity = p.isDark ? 0.9 : 0.25;
    this.wobbleUniforms.uWobble.value = dna.shader === 'Liquid Vertex-Wobble' ? 1.0 : 0.0;
    // Biome first (spectacle bias depends on it), then spectacle pool.
    const biome = this.landscape.setDimension(dna);
    this.spectacles.setDimension(dna, biome);
    // Anime gradient banding strongest in toon/pastel/sakura/grassland.
    this.skyUniforms.uBand.value =
      dna.shader === 'Toon/Cel-Shaded' || dna.palette.mood === 'Pastel' ||
      biome === 'sakura' || biome === 'grassland' ? 0.55 : 0.12;
    // Drifting petals in sakura, pollen motes in grassland.
    if (biome === 'sakura' || biome === 'grassland') {
      this.particles.visible = true;
      this.particleMat.color.setHex(biome === 'sakura' ? 0xffb7d5 : 0xfff3b0);
      this.particleMat.size = 0.8;
    }
  }

  initChunks(baseAssets, dna) {
    this.baseAssets = baseAssets;
    this.activeDNA = dna;
    this.pickDimensionAssetPalette();
    this.rebuildSharedMaterials(dna);
    for (let i = -2; i < CHUNK_COUNT - 2; i++) {
      this.chunks.push(this.createChunk(i));
  }

    // Initialize 3 chill oncoming traffic cars in the opposite (left) lane
    for (let i = 0; i < 3; i++) {
      const car = this.baseAssets.trafficCar.clone();
      this.scene.add(car);
      this.trafficCars.push({
        mesh: car,
        z: -140 - i * 165,
        y: 0.16,
        velY: 0,
        laneOffset: -2.9,
        speed: 22 + i * 2.5
      });
  }
  }

  raycastTerrain(tMesh, wx, wz) {
    this._rayOrigin.set(wx, 500, wz);
    this._raycaster.set(this._rayOrigin, this._rayDir);
    const hits = this._raycaster.intersectObject(tMesh, false);
    if (hits.length === 0) return null;

    const hit = hits[0];
    this._normalMatrix.getNormalMatrix(tMesh.matrixWorld);
    this._worldNormal.copy(hit.face.normal).applyMatrix3(this._normalMatrix).normalize();
    return {
      y: hit.point.y,
      normalY: this._worldNormal.y
  };
  }

  pickDimensionAssetPalette() {
    if (!this.baseAssets) return;
    // Prefer real high-detail 3D GLB assets when loaded
    const glbStore = [];
    if (this.baseAssets.lantern) glbStore.push({ key: 'lantern', minOffset: ROAD_HALF_WIDTH + 12, maxSpread: 48, minScale: 0.9, maxScale: 1.3, footprint: 1.5 });
    if (this.baseAssets.damagedHelmet) glbStore.push({ key: 'damagedHelmet', minOffset: ROAD_HALF_WIDTH + 12, maxSpread: 48, minScale: 0.9, maxScale: 1.4, footprint: 2.0 });
    if (this.baseAssets.ionDrive) glbStore.push({ key: 'ionDrive', minOffset: ROAD_HALF_WIDTH + 14, maxSpread: 50, minScale: 0.9, maxScale: 1.35, footprint: 2.0 });
    if (this.baseAssets.antiqueCamera) glbStore.push({ key: 'antiqueCamera', minOffset: ROAD_HALF_WIDTH + 14, maxSpread: 50, minScale: 0.9, maxScale: 1.35, footprint: 1.8 });
    if (this.baseAssets.boomBox) glbStore.push({ key: 'boomBox', minOffset: ROAD_HALF_WIDTH + 12, maxSpread: 46, minScale: 0.9, maxScale: 1.35, footprint: 1.8 });

    const fallbackStore = [
      { key: 'colonnade', minOffset: ROAD_HALF_WIDTH + 16, maxSpread: 50, minScale: 0.9, maxScale: 1.25, footprint: 5.2 },
      { key: 'obelisk', minOffset: ROAD_HALF_WIDTH + 13, maxSpread: 52, minScale: 0.9, maxScale: 1.3, footprint: 1.6 },
      { key: 'aqueduct', minOffset: ROAD_HALF_WIDTH + 22, maxSpread: 55, minScale: 0.95, maxScale: 1.3, footprint: 6.8 },
      { key: 'building', minOffset: ROAD_HALF_WIDTH + 18, maxSpread: 65, minScale: 0.85, maxScale: 1.3, footprint: 2.6 },
      { key: 'turbine', minOffset: ROAD_HALF_WIDTH + 16, maxSpread: 58, minScale: 0.9, maxScale: 1.25, footprint: 1.4 },
      { key: 'radioTower', minOffset: ROAD_HALF_WIDTH + 18, maxSpread: 62, minScale: 0.9, maxScale: 1.25, footprint: 1.6 },
      { key: 'outpost', minOffset: ROAD_HALF_WIDTH + 14, maxSpread: 34, minScale: 0.95, maxScale: 1.15, footprint: 4.2 }
    ];

    // Mix real GLB models with architectural/Roman landmarks for rich variety
    const store = [...glbStore, ...fallbackStore];

    // Fisher-Yates shuffle and pick 9 random assets from the store for this dimension
    for (let i = store.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [store[i], store[j]] = [store[j], store[i]];
    }
    this.dimensionAssets = store.slice(0, 9);
  }

  createChunk(chunkIndex) {
    const group = new THREE.Group();

    // 1. Terrain Mesh
    const tGeo = new THREE.PlaneGeometry(TERRAIN_WIDTH, CHUNK_LEN, TERRAIN_SEG_X, TERRAIN_SEG_Z);
    tGeo.rotateX(-Math.PI / 2);
    const tPos = tGeo.attributes.position;
    const tBaseLX = new Float32Array(tPos.count);
    const tBaseLZ = new Float32Array(tPos.count);
    for (let i = 0; i < tPos.count; i++) {
      tBaseLX[i] = tPos.getX(i);
      tBaseLZ[i] = tPos.getZ(i);
  }
    tGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tPos.count * 3), 3));
    const tMesh = new THREE.Mesh(tGeo, this.sharedMats.ground);
    tMesh.receiveShadow = true;
    tMesh.userData.baseLX = tBaseLX;
    tMesh.userData.baseLZ = tBaseLZ;
    group.add(tMesh);

    // 2. Solid Road Top Surface
    const rGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, CHUNK_LEN, 4, ROAD_SEG_Z);
    rGeo.rotateX(-Math.PI / 2);
    const rPos = rGeo.attributes.position;
    const rBaseLX = new Float32Array(rPos.count);
    const rBaseLZ = new Float32Array(rPos.count);
    for (let i = 0; i < rPos.count; i++) {
      rBaseLX[i] = rPos.getX(i);
      rBaseLZ[i] = rPos.getZ(i);
  }
    const rMesh = new THREE.Mesh(rGeo, this.sharedMats.road);
    rMesh.receiveShadow = true;
    rMesh.userData.baseLX = rBaseLX;
    rMesh.userData.baseLZ = rBaseLZ;
    group.add(rMesh);

    // 3. Thick Road Underside Deck
    const deckGeo = new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 0.7, 0.9, CHUNK_LEN, 2, 1, ROAD_SEG_Z);
    const dPos = deckGeo.attributes.position;
    const dBaseLX = new Float32Array(dPos.count);
    const dBaseLY = new Float32Array(dPos.count);
    const dBaseLZ = new Float32Array(dPos.count);
    for (let i = 0; i < dPos.count; i++) {
      dBaseLX[i] = dPos.getX(i);
      dBaseLY[i] = dPos.getY(i);
      dBaseLZ[i] = dPos.getZ(i);
  }
    const deckMesh = new THREE.Mesh(deckGeo, this.sharedMats.roadDeck);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    deckMesh.userData.baseLX = dBaseLX;
    deckMesh.userData.baseLY = dBaseLY;
    deckMesh.userData.baseLZ = dBaseLZ;
    group.add(deckMesh);

    // 4. Side Curbs / Shoulders
    const makeCurb = (sideOffset) => {
      const cGeo = new THREE.BoxGeometry(0.45, 0.36, CHUNK_LEN, 1, 1, ROAD_SEG_Z);
      const cPos = cGeo.attributes.position;
      const cBaseLX = new Float32Array(cPos.count);
      const cBaseLY = new Float32Array(cPos.count);
      const cBaseLZ = new Float32Array(cPos.count);
      for (let i = 0; i < cPos.count; i++) {
        cBaseLX[i] = cPos.getX(i) + sideOffset;
        cBaseLY[i] = cPos.getY(i);
        cBaseLZ[i] = cPos.getZ(i);
  }
      const cMesh = new THREE.Mesh(cGeo, this.sharedMats.curb);
      cMesh.castShadow = true;
      cMesh.receiveShadow = true;
      cMesh.userData.baseLX = cBaseLX;
      cMesh.userData.baseLY = cBaseLY;
      cMesh.userData.baseLZ = cBaseLZ;
      return cMesh;
  };
    const curbL = makeCurb(-ROAD_HALF_WIDTH - 0.22);
    const curbR = makeCurb(ROAD_HALF_WIDTH + 0.22);
    group.add(curbL, curbR);

    // 5. Glowing Dashed Center Lines
    const dashMeshes = [];
    const dashGeo = new THREE.PlaneGeometry(0.28, (CHUNK_LEN / DASHES_PER_CHUNK) * 0.48, 1, 1);
    dashGeo.rotateX(-Math.PI / 2);
    for (let d = 0; d < DASHES_PER_CHUNK; d++) {
      const dm = new THREE.Mesh(dashGeo, this.sharedMats.line);
      group.add(dm);
      dashMeshes.push(dm);
  }

    // 6. Scenery Props
    const props = new THREE.Group();
    group.add(props);

    this.worldGroup.add(group);
    const chunk = { index: chunkIndex, group, tMesh, rMesh, deckMesh, curbL, curbR, dashMeshes, props };
    this.populateChunkGeometry(chunk);
    return chunk;
  }

  populateChunkGeometry(chunk) {
    const { index, group, tMesh, rMesh, deckMesh, curbL, curbR, dashMeshes, props } = chunk;
    const chunkCenterZ = -index * CHUNK_LEN - CHUNK_LEN * 0.5;
    group.position.set(0, 0, chunkCenterZ);

    // 1. Seamless World-Space Terrain + Vertex Shading
    const tPos = tMesh.geometry.attributes.position;
    const tCol = tMesh.geometry.attributes.color;
    const tBaseLX = tMesh.userData.baseLX;
    const tBaseLZ = tMesh.userData.baseLZ;

    for (let i = 0; i < tPos.count; i++) {
      const lx = tBaseLX[i];
      const lz = tBaseLZ[i];
      const wz = chunkCenterZ + lz;
      const rx = this.getRoadX(wz);
      const ry = this.getRoadY(wz);
      const wx = rx + lx;
      const wy = this.getTerrainY(wx, wz);

      tPos.setX(i, wx);
      tPos.setZ(i, lz);
      tPos.setY(i, wy);

      // Biome gradient + height/shoulder/crevice shading in vertex colours
      const dist = Math.abs(lx);
      const shoulder = smoothstep(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + 6, dist);
      const heightShade = THREE.MathUtils.clamp(0.84 + (wy - ry) * 0.015, 0.56, 1.2);
      const microVar = 0.94 + worldNoise.sample(wx * 0.045, wz * 0.045) * 0.12;
      const shade = (0.65 + 0.35 * shoulder) * heightShade * microVar;
      const vc = this.landscape.terrainColor(lx, wy - ry, wx, wz, shade, this._tmpColor);
      tCol.setXYZ(i, vc.r, vc.g, vc.b);
  }
    tPos.needsUpdate = true;
    tCol.needsUpdate = true;
    tMesh.geometry.computeVertexNormals();
    tMesh.geometry.computeBoundingBox();
    tMesh.geometry.computeBoundingSphere();
    tMesh.material = this.sharedMats.ground;
    group.updateMatrixWorld(true);
    tMesh.updateMatrixWorld(true);

    // 2. Continuous Unbroken Road Surface (ry + 0.14)
    const rPos = rMesh.geometry.attributes.position;
    const rBaseLX = rMesh.userData.baseLX;
    const rBaseLZ = rMesh.userData.baseLZ;
    for (let i = 0; i < rPos.count; i++) {
      const lx = rBaseLX[i];
      const lz = rBaseLZ[i];
      const wz = chunkCenterZ + lz;
      const rx = this.getRoadX(wz);
      const ry = this.getRoadY(wz);
      rPos.setX(i, rx + lx);
      rPos.setZ(i, lz);
      rPos.setY(i, ry + 0.14);
  }
    rPos.needsUpdate = true;
    rMesh.geometry.computeVertexNormals();
    rMesh.geometry.computeBoundingBox();
    rMesh.geometry.computeBoundingSphere();
    rMesh.material = this.sharedMats.road;

    // 3. Thick Underside Deck
    const dPos = deckMesh.geometry.attributes.position;
    const dBaseLX = deckMesh.userData.baseLX;
    const dBaseLY = deckMesh.userData.baseLY;
    const dBaseLZ = deckMesh.userData.baseLZ;
    for (let i = 0; i < dPos.count; i++) {
      const lz = dBaseLZ[i];
      const wz = chunkCenterZ + lz;
      const rx = this.getRoadX(wz);
      const ry = this.getRoadY(wz);
      dPos.setX(i, rx + dBaseLX[i]);
      dPos.setZ(i, lz);
      dPos.setY(i, ry - 0.34 + dBaseLY[i]);
  }
    dPos.needsUpdate = true;
    deckMesh.geometry.computeVertexNormals();
    deckMesh.geometry.computeBoundingBox();
    deckMesh.geometry.computeBoundingSphere();
    deckMesh.material = this.sharedMats.roadDeck;

    // 4. Side Curbs
    [curbL, curbR].forEach((curb) => {
      const cPos = curb.geometry.attributes.position;
      const cBaseLX = curb.userData.baseLX;
      const cBaseLY = curb.userData.baseLY;
      const cBaseLZ = curb.userData.baseLZ;
      for (let i = 0; i < cPos.count; i++) {
        const lz = cBaseLZ[i];
        const wz = chunkCenterZ + lz;
        const rx = this.getRoadX(wz);
        const ry = this.getRoadY(wz);
        cPos.setX(i, rx + cBaseLX[i]);
        cPos.setZ(i, lz);
        cPos.setY(i, ry + 0.18 + cBaseLY[i]);
  }
      cPos.needsUpdate = true;
      curb.geometry.computeVertexNormals();
      curb.geometry.computeBoundingBox();
      curb.geometry.computeBoundingSphere();
      curb.material = this.sharedMats.curb;
  });

    // 5. Glowing Dashed Center Lines (local Z relative to chunkCenterZ)
    const dashStep = CHUNK_LEN / DASHES_PER_CHUNK;
    for (let d = 0; d < DASHES_PER_CHUNK; d++) {
      const lz = CHUNK_LEN * 0.5 - (d + 0.5) * dashStep;
      const wz = chunkCenterZ + lz;
      const dm = dashMeshes[d];
      dm.position.set(this.getRoadX(wz), this.getRoadY(wz) + 0.17, lz);
      dm.rotation.set(Math.atan(this.getRoadSlopeY(wz)), Math.atan(-this.getRoadSlopeX(wz)), 0, 'YXZ');
      dm.material = this.sharedMats.line;
  }

    // 6. Grounded Scenery Props, Groves, Abstract Sculptures & Roadside Pylons
    while (props.children.length > 0) {
      const old = props.children[0];
      old.traverse((child) => {
        if (child.isInstancedMesh) child.dispose();
      });
      props.remove(old);
    }
    if (!this.baseAssets) return;

    const applyPropMaterials = (clone, isGLB = false) => {
      clone.traverse((child) => {
        if (child.isSprite && child.userData.keepEmissive) {
          const sm = child.material.clone();
          sm.color.copy(this.activeDNA.palette.roadLine);
          child.material = sm;
        } else if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.userData.keepEmissive) {
            const m = child.material.clone();
            if (m.emissive) {
              m.emissive.copy(this.activeDNA.palette.roadLine);
            } else {
              m.color.copy(this.activeDNA.palette.roadLine);
            }
            child.material = m;
          } else if (isGLB && this.activeDNA.shader !== 'Glowing Wireframe' && this.activeDNA.shader !== 'Wet Reflective Chrome') {
            // Preserve authentic PBR textures/materials on real loaded .glb models
          } else if (!child.userData.keepMat) {
            child.material = this.sharedMats.prop;
          }
        }
      });
    };

    // Roadside Light Pylons (left & right shoulders for speed reference)
    for (let pIdx = 0; pIdx < 2; pIdx++) {
      const side = pIdx === 0 ? -1 : 1;
      const lz = CHUNK_LEN * 0.5 - (pIdx + 0.5) * (CHUNK_LEN * 0.5);
      const wz = chunkCenterZ + lz;
      const wx = this.getRoadX(wz) + side * (ROAD_HALF_WIDTH + 1.8);
      const wy = this.getRoadY(wz);
      const pylon = this.baseAssets.pylon.clone();
      applyPropMaterials(pylon);
      pylon.position.set(wx, wy - 0.15, lz);
      pylon.rotation.y = Math.atan(-this.getRoadSlopeX(wz)) + (side === 1 ? -Math.PI / 2 : Math.PI / 2);
      props.add(pylon);
  }

    const density = this.activeDNA.density || 'Balanced';
    let propCount = density === 'Sparse' ? 2 : (density === 'Dense' ? 9 : 5);
    if (this.activeDNA.terrain === 'Endless Salt-Flat') {
      propCount = Math.max(3, Math.round(propCount * 0.65));
    }
    propCount = Math.max(3, Math.round(propCount * this.propDensityScale));
    const palette = this.dimensionAssets.length > 0 ? this.dimensionAssets : [
      { key: 'tree', minOffset: ROAD_HALF_WIDTH + 7, maxSpread: 55, minScale: 0.9, maxScale: 1.45 }
    ];

    // Seeded per chunk+dimension: stable within a populate, fresh on recycle.
    const rng = mulberry32(hashSeed(index, this.activeDNA.id, 42));
    const chunkUsedForms = new Set();

    for (let i = 0; i < propCount; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const slot = CHUNK_LEN / propCount;
      const lz = CHUNK_LEN * 0.5 - (i + 0.5) * slot + (rng() - 0.5) * slot * 0.85;
      const wz = chunkCenterZ + lz;
      const roadCenterX = this.getRoadX(wz);

      // ~58% procedural spectacles (combinatorial forms), rest legacy assets.
      if (rng() < 0.58) {
        const spectacle = this.spectacles.build(rng, chunkUsedForms);
        chunkUsedForms.add(spectacle.userData.archetype);
        const fp = spectacle.userData.footprint || 2;
        const minOff = ROAD_HALF_WIDTH + 11.5 + fp * 1.1;
        const offset = minOff + Math.pow(rng(), 1.3) * 52;
        const wx = roadCenterX + side * offset;
        const hit = this.raycastTerrain(tMesh, wx, wz);
        if (!hit || hit.normalY < 0.82) continue;
        if (fp > 2.8) {
          let ok = true;
          for (const [cx, cz] of [[wx + fp, wz], [wx - fp, wz], [wx, wz + fp], [wx, wz - fp]]) {
            const ch = this.raycastTerrain(tMesh, cx, cz);
            if (!ch || ch.normalY < 0.8 || Math.abs(ch.y - hit.y) > 2.4) { ok = false; break; }
          }
          if (!ok) continue;
        }
        const anim = spectacle.userData.spectacleAnim;
        spectacle.position.set(wx, hit.y - 0.15 + (anim ? anim.hover : 0), lz);
        spectacle.rotation.y = anim ? anim.baseRotY : rng() * Math.PI * 2;
        spectacle.userData.basePos = spectacle.position.clone();
        spectacle.userData.baseRotY = spectacle.rotation.y;
        spectacle.userData.baseRotZ = spectacle.rotation.z;
        spectacle.userData.baseScale = spectacle.scale.clone();
        props.add(spectacle);
        continue;
      }

      // Legacy dimension assets, anti-repetition against the same window.
      let picked = palette[Math.floor(rng() * palette.length)];
      for (let attempt = 0; attempt < 4; attempt++) {
        if (!this.spectacles.recent.includes(`legacy:${picked.key}`)) break;
        picked = palette[Math.floor(rng() * palette.length)];
      }
      this.spectacles.noteSpawned(`legacy:${picked.key}`);
      const source = this.baseAssets[picked.key] || this.baseAssets.tree;
      const baseScale = (picked.minScale + rng() * (picked.maxScale - picked.minScale)) * (0.8 + rng() * 0.7);

      const offset = picked.minOffset + Math.pow(rng(), 1.25) * picked.maxSpread;
      const wx = roadCenterX + side * offset;

      // Strict road & shoulder buffer so nothing clips near the road or Boost Gates
      const fpPad = (picked.footprint || 0) * (this.activeDNA.mutation === 'Giant Macro Scale' ? 1.85 : 1.0);
      if (Math.abs(wx - roadCenterX) < ROAD_HALF_WIDTH + 9.5 + fpPad) continue;

      // Raycast directly onto the actual terrain mesh
      const centerHit = this.raycastTerrain(tMesh, wx, wz);
      if (!centerHit) continue;
      if (centerHit.normalY < 0.88) continue;

      // Wide structure footprint verification (4 corners)
      if (picked.footprint > 0) {
        const r = picked.footprint * baseScale;
        const corners = [
          [wx + r, wz],
          [wx - r, wz],
          [wx, wz + r],
          [wx, wz - r]
        ];
        let footprintValid = true;
        for (const [cx, cz] of corners) {
          const ch = this.raycastTerrain(tMesh, cx, cz);
          if (!ch || ch.normalY < 0.85 || Math.abs(ch.y - centerHit.y) > 1.8) {
            footprintValid = false;
            break;
          }
        }
        if (!footprintValid) continue;
      }

      const groundedY = centerHit.y - 0.15;
      const clone = source.clone();
      const isGLB = ['lantern', 'damagedHelmet', 'ionDrive', 'antiqueCamera', 'boomBox'].includes(picked.key);
      applyPropMaterials(clone, isGLB);

      const baseRotY = rng() * Math.PI * 2;
      clone.userData.basePos = new THREE.Vector3(wx, groundedY, lz);
      clone.userData.baseRotY = baseRotY;
      clone.userData.floating = false;

      let sx = baseScale, sy = baseScale, sz = baseScale;
      let rotX = 0, rotZ = 0;

      clone.position.copy(clone.userData.basePos);
      clone.rotation.set(0, baseRotY, 0);

      switch (this.activeDNA.mutation) {
        case 'Towering Monoliths':
          sy = baseScale * (2.4 + rng() * 1.2);
          sx = baseScale * 1.15;
          sz = baseScale * 1.15;
          break;
        case 'Slow-Orbiting/Floating':
          clone.userData.floating = true;
          clone.userData.floatHeight = 6 + rng() * 10;
          clone.userData.phase = rng() * Math.PI * 2;
          clone.position.y = clone.userData.basePos.y + clone.userData.floatHeight;
          break;
        case 'Tilted/Shattered':
          rotX = (rng() - 0.5) * 0.5;
          rotZ = side * (0.14 + rng() * 0.26);
          sy = baseScale * 1.15;
          clone.rotation.set(rotX, baseRotY, rotZ);
          break;
        case 'Giant Macro Scale':
          sx = baseScale * 1.85;
          sy = baseScale * 1.85;
          sz = baseScale * 1.85;
          break;
        default:
          break;
      }

      clone.scale.set(sx, sy, sz);
      props.add(clone);
    }

    // Rare roadside spectacle (~1 in 9 chunks): giant ring, floating
    // island, pillar forest, planet, twin arches — far enough to never
    // block the road, big enough to look up from your code for.
    if (rng() < 0.11) {
      const rare = this.spectacles.buildRare(rng);
      const rSide = rng() < 0.5 ? -1 : 1;
      const rOff = 40 + rng() * 34;
      const rwx = this.getRoadX(chunkCenterZ) + rSide * rOff;
      const rHit = this.raycastTerrain(tMesh, rwx, chunkCenterZ);
      const anim = rare.userData.spectacleAnim;
      rare.position.set(
        rwx,
        (rHit ? rHit.y : this.getTerrainY(rwx, chunkCenterZ)) - 0.2 + (anim ? anim.hover : 0),
        (rng() - 0.5) * 16
      );
      rare.rotation.y = anim ? anim.baseRotY : 0;
      rare.userData.basePos = rare.position.clone();
      rare.userData.baseRotY = rare.rotation.y;
      rare.userData.baseRotZ = rare.rotation.z;
      rare.userData.baseScale = rare.scale.clone();
      props.add(rare);
    }

    // 7. Instanced Mileposts (4 per chunk along road shoulders)
    const mileInst = new THREE.InstancedMesh(this.milepostGeo, this.milepostMat, 4);
    const dummy = new THREE.Object3D();
    for (let m = 0; m < 4; m++) {
      const side = m % 2 === 0 ? -1 : 1;
      const lz = CHUNK_LEN * 0.5 - (m + 0.5) * (CHUNK_LEN / 4);
      const wz = chunkCenterZ + lz;
      dummy.position.set(this.getRoadX(wz) + side * (ROAD_HALF_WIDTH + 0.75), this.getRoadY(wz) + 0.45, lz);
      dummy.rotation.set(0, Math.atan(-this.getRoadSlopeX(wz)), 0);
      dummy.updateMatrix();
      mileInst.setMatrixAt(m, dummy.matrix);
  }
    mileInst.instanceMatrix.needsUpdate = true;
    props.add(mileInst);

    // 8. Layer 1 Near-Road Framing: Overhead Arches/Gantries, Curve Chevrons & Billboards
    const absIdx = Math.abs(index);
    if (absIdx % 8 === 4) {
      const lz = 0;
      const wz = chunkCenterZ;
      const rx = this.getRoadX(wz);
      const ry = this.getRoadY(wz);
      const rotY = Math.atan(-this.getRoadSlopeX(wz));

      const frameRng = mulberry32(hashSeed(index, this.activeDNA.id, 55));
      const framePick = frameRng();
      if (framePick < 0.25) {
        const gantry = buildHighwayGantry(ROAD_HALF_WIDTH, this.activeDNA.id, this.activeDNA.palette.roadLine);
        gantry.position.set(rx, ry, lz);
        gantry.rotation.y = rotY;
        props.add(gantry);
      } else if (framePick < 0.50) {
        const triumph = buildTriumphalArch(ROAD_HALF_WIDTH, this.activeDNA.palette.accent);
        triumph.position.set(rx, ry, lz);
        triumph.rotation.y = rotY;
        props.add(triumph);
      } else if (framePick < 0.75) {
        const torii = buildToriiGate(ROAD_HALF_WIDTH, this.activeDNA.palette.accent);
        torii.position.set(rx, ry, lz);
        torii.rotation.y = rotY;
        props.add(torii);
      } else {
        // 3 rhythmic tunnel ribs in one chunk
        for (let r = -1; r <= 1; r++) {
          const rlz = r * 12;
          const rwz = chunkCenterZ + rlz;
          const rib = buildTunnelRib(ROAD_HALF_WIDTH, this.activeDNA.palette.roadLine);
          rib.position.set(this.getRoadX(rwz), this.getRoadY(rwz), rlz);
          rib.rotation.y = Math.atan(-this.getRoadSlopeX(rwz));
          props.add(rib);
  }
  }
  }

    // Curve Chevron Signs on sharp turns
    const midCurvature = this.getRoadSlopeX(chunkCenterZ - 8) - this.getRoadSlopeX(chunkCenterZ + 8);
    if (Math.abs(midCurvature) > 0.085) {
      const outerSide = midCurvature > 0 ? 1 : -1;
      for (let c = 0; c < 2; c++) {
        const clz = (c - 0.5) * 14;
        const cwz = chunkCenterZ + clz;
        const chev = buildChevronSign(this.activeDNA.palette.roadLine);
        chev.position.set(this.getRoadX(cwz) + outerSide * (ROAD_HALF_WIDTH + 1.4), this.getRoadY(cwz) + 0.05, clz);
        chev.rotation.y = Math.atan(-this.getRoadSlopeX(cwz)) - outerSide * 0.25;
        props.add(chev);
  }
  }

    // Occasional Roadside Billboards (seeded, not a fixed cycle)
    const bbRng = mulberry32(hashSeed(index, this.activeDNA.id, 31));
    if (bbRng() < 0.3) {
      const bSide = bbRng() < 0.5 ? 1 : -1;
      const bwx = this.getRoadX(chunkCenterZ) + bSide * (ROAD_HALF_WIDTH + 13.0);
      const bHit = this.raycastTerrain(tMesh, bwx, chunkCenterZ);
      if (bHit && bHit.normalY >= 0.86) {
        const bb = buildBillboard(Math.floor(bbRng() * 9), this.activeDNA.palette.accent);
        bb.position.set(bwx, bHit.y - 0.15, 0);
        bb.rotation.y = -bSide * 0.45;
        props.add(bb);
      }
    }

    // Instanced Roadside Boulders & Rock Clusters (1 draw call per chunk, scaled by DNA density)
    if (this.activeDNA.terrain !== 'Floating Broken Sky-Bridge') {
      const ROCK_COUNT = density === 'Sparse' ? 2 : (density === 'Dense' ? 8 : 5);
      const rockInst = new THREE.InstancedMesh(this.rockGeo, this.rockMat, ROCK_COUNT);
      const rDummy = new THREE.Object3D();
      let rPlaced = 0;
      for (let rIdx = 0; rIdx < ROCK_COUNT * 2 && rPlaced < ROCK_COUNT; rIdx++) {
        const rSide = rIdx % 2 === 0 ? 1 : -1;
        const rHash = Math.abs(index * 71 + rIdx * 109);
        const rlz = ((rHash % 1000) / 1000 - 0.5) * CHUNK_LEN;
        const rwz = chunkCenterZ + rlz;
        const rOff = ROAD_HALF_WIDTH + 6.5 + ((rHash % 180) / 10);
        const rwx = this.getRoadX(rwz) + rSide * rOff;
        if (this.getTerrainSlope(rwx, rwz) > 0.72) continue;
        const rwy = this.getTerrainY(rwx, rwz);
        const rs = 0.65 + ((rHash % 95) / 100);
        rDummy.position.set(rwx, rwy - 0.15, rlz);
        rDummy.rotation.set((rHash % 10) * 0.2, (rHash % 628) / 100, (rHash % 7) * 0.15);
        rDummy.scale.set(rs * 1.25, rs * 0.75, rs);
        rDummy.updateMatrix();
        rockInst.setMatrixAt(rPlaced, rDummy.matrix);
        rPlaced++;
      }
      rockInst.count = rPlaced;
      rockInst.instanceMatrix.needsUpdate = true;
      rockInst.castShadow = true;
      rockInst.receiveShadow = true;
      props.add(rockInst);
    }

    // 9. Layer 3 Far-Ground Megastructures (85-175 units off-road)
    if (absIdx % 5 === 1) {
      const mRng = mulberry32(hashSeed(index, this.activeDNA.id, 99));
      const mSide = mRng() < 0.5 ? -1 : 1;
      const mDist = 95 + mRng() * 80;
      const mwx = this.getRoadX(chunkCenterZ) + mSide * mDist;
      const mwy = this.getTerrainY(mwx, chunkCenterZ);
      const megaChoices = [this.baseAssets.megaRing, this.baseAssets.megaPyramid, this.baseAssets.megaSkyline];
      const mega = megaChoices[Math.floor(mRng() * megaChoices.length)].clone();
      applyPropMaterials(mega);
      mega.position.set(mwx, mwy - 4, (mRng() - 0.5) * 24);
      mega.scale.set(1.1 + mRng() * 0.9, 1.1 + mRng() * 1.1, 1.1 + mRng() * 0.9);
      mega.rotation.y = mRng() * Math.PI * 2;
      props.add(mega);
  }
    // 9.2 Procedural Floating Islands (only in sky/archipelago dimensions)
    const isSkyWorld =
      this.activeDNA.terrain === 'Floating Skyway' ||
      this.activeDNA.terrain === 'Floating Broken Sky-Bridge' ||
      this.activeDNA.personality === 'sky_archipelago';
    const fiRng = mulberry32(hashSeed(index, this.activeDNA.id, 313));
    if (isSkyWorld && fiRng() < 0.65) {
      const count = isSkyWorld && fiRng() < 0.45 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const iSide = (k === 0 ? (fiRng() < 0.5 ? -1 : 1) : -1) * (k === 1 ? -1 : 1);
        const iDist = 34 + fiRng() * 78;
        const iwx = this.getRoadX(chunkCenterZ) + iSide * iDist;
        const iScale = 5.5 + fiRng() * 9.5;
        const iwy = this.getRoadY(chunkCenterZ) + (isSkyWorld ? -4 + fiRng() * 28 : 14 + fiRng() * 24);
        const island = this.buildFloatingIsland(fiRng, iScale, false);
        island.position.set(iwx, iwy, (fiRng() - 0.5) * 26);
        island.userData.basePos = island.position.clone();
        island.userData.baseRotY = fiRng() * Math.PI * 2;
        island.rotation.y = island.userData.baseRotY;
        island.userData.spectacleAnim = {
          type: 'float',
          speed: 0.18 + fiRng() * 0.25,
          phase: fiRng() * Math.PI * 2,
          hover: 0,
          baseRotY: island.userData.baseRotY
        };
        props.add(island);
      }
    }

    // 9.5 Automatic Widened Bridge / Viaduct Deck, Floating Skyway & Guardrails
    const midRx = this.getRoadX(chunkCenterZ);
    const midRy = this.getRoadY(chunkCenterZ);
    const shoulderTerrainY = this.getTerrainY(midRx + ROAD_HALF_WIDTH + 5, chunkCenterZ);
    const clearance = midRy - shoulderTerrainY;
    const isSkyway = this.activeDNA.terrain === 'Floating Skyway';
    const isBrokenBridge = this.activeDNA.terrain === 'Floating Broken Sky-Bridge';
    if (isSkyway || isBrokenBridge || clearance > 2.2) {
      const bridgeRotY = Math.atan(-this.getRoadSlopeX(chunkCenterZ));
      const bridgeSlopeX = Math.atan(this.getRoadSlopeY(chunkCenterZ));

      // Left & right widened bridge shoulder slabs so streetlamps, chevrons & mileposts sit solidly on the bridge
      [-ROAD_HALF_WIDTH - 1.35, ROAD_HALF_WIDTH + 1.35].forEach((wingOff) => {
        const wingGeo = this.bridgeWingGeo.clone();
        const wPos = wingGeo.attributes.position;
        for (let i = 0; i < wPos.count; i++) {
          const lx = wPos.getX(i);
          const ly = wPos.getY(i);
          const lz = wPos.getZ(i);
          const wz = chunkCenterZ + lz;
          wPos.setX(i, this.getRoadX(wz) + wingOff + lx);
          wPos.setY(i, this.getRoadY(wz) - 0.25 + ly);
        }
        wPos.needsUpdate = true;
        wingGeo.computeVertexNormals();
        wingGeo.computeBoundingBox();
        wingGeo.computeBoundingSphere();
        const wingMesh = new THREE.Mesh(wingGeo, this.bridgeMat);
        wingMesh.castShadow = true;
        wingMesh.receiveShadow = true;
        props.add(wingMesh);
      });

      if (isSkyway) {
        // Pier-less Floating Skyway: glowing anti-gravity under-rails + hovering thruster pods
        [-ROAD_HALF_WIDTH + 1.2, ROAD_HALF_WIDTH - 1.2].forEach((railOff) => {
          const glowRail = new THREE.Mesh(this.hoverRailGeo, this.sharedMats.curb);
          glowRail.position.set(midRx + railOff, midRy - 0.62, 0);
          glowRail.rotation.set(bridgeSlopeX, bridgeRotY, 0, 'YXZ');
          glowRail.userData.audioGlow = true;
          props.add(glowRail);
        });
        for (let p = 0; p < 2; p++) {
          const plz = (p - 0.5) * (CHUNK_LEN * 0.5);
          const pwz = chunkCenterZ + plz;
          const prx = this.getRoadX(pwz);
          const pry = this.getRoadY(pwz);
          const pod = new THREE.Mesh(this.hoverPodGeo, this.sharedMats.roadDeck);
          pod.position.set(prx, pry - 1.45, plz);
          pod.scale.set(2.2, 0.75, 1.8);
          pod.userData.audioGlow = true;
          props.add(pod);
        }
      } else if (isBrokenBridge) {
        // Broken Sky-Bridge: suspended mid-air piers ending in glowing anchor crystals (no ground contact)
        for (let p = 0; p < 2; p++) {
          const plz = (p - 0.5) * (CHUNK_LEN * 0.5);
          const pwz = chunkCenterZ + plz;
          const prx = this.getRoadX(pwz);
          const pry = this.getRoadY(pwz);
          const pRotY = Math.atan(-this.getRoadSlopeX(pwz));
          const cap = new THREE.Mesh(this.bridgeCapGeo, this.bridgeMat);
          cap.position.set(prx, pry - 0.72, plz);
          cap.rotation.y = pRotY;
          props.add(cap);

          const stubH = 4.2 + (p % 2) * 2.1;
          [-ROAD_HALF_WIDTH - 0.6, ROAD_HALF_WIDTH + 0.6].forEach((pierOff) => {
            const pier = new THREE.Mesh(this.bridgePierGeo, this.bridgeMat);
            pier.scale.set(1, stubH, 1);
            pier.position.set(prx + pierOff, (pry - 0.72) - stubH * 0.5, plz);
            pier.rotation.y = pRotY;
            props.add(pier);

            const crystal = new THREE.Mesh(this.hoverPodGeo, this.sharedMats.roadDeck);
            crystal.position.set(prx + pierOff, (pry - 0.72) - stubH - 0.85, plz);
            crystal.scale.set(0.95, 1.5, 0.95);
            crystal.userData.audioGlow = true;
            props.add(crystal);
          });
        }
      } else {
        // Standard grounded viaduct piers when terrain dips below road
        for (let p = 0; p < 2; p++) {
          const plz = (p - 0.5) * (CHUNK_LEN * 0.5);
          const pwz = chunkCenterZ + plz;
          const prx = this.getRoadX(pwz);
          const pry = this.getRoadY(pwz);
          const pGroundY = this.getTerrainY(prx + ROAD_HALF_WIDTH + 4, pwz);
          const pierH = THREE.MathUtils.clamp((pry - 0.6) - (pGroundY - 2.0), 3.0, 38.0);
          const pRotY = Math.atan(-this.getRoadSlopeX(pwz));

          const cap = new THREE.Mesh(this.bridgeCapGeo, this.bridgeMat);
          cap.position.set(prx, pry - 0.72, plz);
          cap.rotation.y = pRotY;
          cap.castShadow = true;
          cap.receiveShadow = true;
          props.add(cap);

          [-ROAD_HALF_WIDTH - 0.6, ROAD_HALF_WIDTH + 0.6].forEach((pierOff) => {
            const pier = new THREE.Mesh(this.bridgePierGeo, this.bridgeMat);
            pier.scale.set(1, pierH, 1);
            pier.position.set(prx + pierOff, (pry - 0.72) - pierH * 0.5, plz);
            pier.rotation.y = pRotY;
            pier.castShadow = true;
            pier.receiveShadow = true;
            props.add(pier);
          });
        }
      }

      // Elevated bridge guardrails & stanchion posts along the outer edge of the widened deck
      [-ROAD_HALF_WIDTH - 2.35, ROAD_HALF_WIDTH + 2.35].forEach((railOff) => {
        // In Floating Broken Sky-Bridge, omit occasional guardrail spans for a shattered silhouette
        if (isBrokenBridge && Math.abs(index) % 3 === 1 && railOff < 0) return;
        const rail = new THREE.Mesh(this.bridgeRailGeo, this.bridgeMat);
        rail.position.set(midRx + railOff, midRy + 1.05, 0);
        rail.rotation.set(bridgeSlopeX, bridgeRotY, 0, 'YXZ');
        rail.castShadow = true;
        props.add(rail);

        for (let s = 0; s < 4; s++) {
          const slz = CHUNK_LEN * 0.5 - (s + 0.5) * (CHUNK_LEN / 4);
          const swz = chunkCenterZ + slz;
          const post = new THREE.Mesh(this.bridgePostGeo, this.bridgeMat);
          post.position.set(this.getRoadX(swz) + railOff, this.getRoadY(swz) + 0.58, slz);
          post.rotation.y = Math.atan(-this.getRoadSlopeX(swz));
          props.add(post);
        }
      });
    }

    // 10. Anime biome landscape: instanced trees, wind-sway grass,
    // flower/light-dot fields, hills + far ridge silhouettes.
    this.landscape.populate(props, {
      rng: mulberry32(hashSeed(index, this.activeDNA.id, 7)),
      chunkCenterZ,
      chunkLen: CHUNK_LEN,
      roadHalfWidth: ROAD_HALF_WIDTH,
      qualityScale: this.propDensityScale,
      terrain: this.activeDNA.terrain,
      getRoadX: (z) => this.getRoadX(z),
      getTerrainY: (x, z) => this.getTerrainY(x, z),
      getTerrainSlope: (x, z) => this.getTerrainSlope(x, z)
    });
  }

  buildFloatingIsland(rng, scale = 8, isHorizon = false) {
    const g = new THREE.Group();
    const p = this.activeDNA.palette;
    const capColor = this.landscape && this.landscape.palette && this.landscape.palette.groundHigh
      ? this.landscape.palette.groundHigh
      : p.ground;
    const rockColor = p.ground.clone().lerp(p.fog, 0.25).multiplyScalar(0.62);

    const capMat = new THREE.MeshStandardMaterial({
      color: capColor,
      roughness: 0.85,
      flatShading: true
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: rockColor,
      roughness: 0.92,
      flatShading: true
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: p.accent,
      emissive: p.accent,
      emissiveIntensity: p.isDark ? 1.4 : 0.75,
      roughness: 0.3,
      flatShading: true
    });

    const cap = new THREE.Mesh(this.islandCapGeo, capMat);
    cap.scale.set(scale, scale * 0.45, scale * (0.78 + rng() * 0.36));
    cap.position.y = 0;
    cap.castShadow = !isHorizon;
    cap.receiveShadow = !isHorizon;
    g.add(cap);

    const base = new THREE.Mesh(this.islandBaseGeo, baseMat);
    base.scale.set(scale * 0.92, scale * (0.75 + rng() * 0.55), scale * 0.84);
    base.position.y = -scale * 0.52;
    base.rotation.y = rng() * Math.PI;
    base.castShadow = !isHorizon;
    g.add(base);

    // Secondary rock spire underneath for craggy silhouette
    const sub = new THREE.Mesh(this.islandBaseGeo, baseMat);
    sub.scale.set(scale * 0.45, scale * 0.6, scale * 0.45);
    sub.position.set((rng() - 0.5) * scale * 0.55, -scale * 0.36, (rng() - 0.5) * scale * 0.55);
    sub.rotation.y = rng() * Math.PI;
    g.add(sub);

    // Glowing anti-grav core crystal at bottom tip
    const core = new THREE.Mesh(this.islandCoreGeo, coreMat);
    core.scale.set(scale * 0.34, scale * 0.65, scale * 0.34);
    core.position.y = -scale * 1.05;
    core.userData.audioGlow = true;
    g.add(core);

    // Toppers: mini spires, crystals, or trees on the island surface
    const topperCount = isHorizon ? 4 : 3;
    for (let i = 0; i < topperCount; i++) {
      const a = (i / topperCount) * Math.PI * 2 + rng() * 0.8;
      const r = rng() * scale * 0.52;
      const h = scale * (0.28 + rng() * 0.45);
      const isGlow = rng() < 0.35;
      const topMesh = new THREE.Mesh(
        isGlow ? this.islandCoreGeo : this.bridgePierGeo,
        isGlow ? coreMat : capMat
      );
      topMesh.scale.set(scale * 0.16, h, scale * 0.16);
      topMesh.position.set(Math.cos(a) * r, scale * 0.08 + h * 0.42, Math.sin(a) * r);
      topMesh.rotation.y = rng() * Math.PI;
      if (isGlow) topMesh.userData.audioGlow = true;
      g.add(topMesh);
    }

    return g;
  }

  rebuildHorizonLandmarks(dna) {
    while (this.horizonGroup.children.length > 0) {
      const child = this.horizonGroup.children[0];
      child.traverse((obj) => {
        if (obj.isMesh && obj.material && !obj.userData.sharedMat) {
          obj.material.dispose();
        }
      });
      this.horizonGroup.remove(child);
    }
    this.horizonLandmarks = [];

    const rng = mulberry32(hashSeed(dna.id, dna.seed || 42, 808));
    const p = dna.palette;
    const pers = dna.personality || 'monumental';
    const isSky = dna.terrain === 'Floating Skyway' || dna.terrain === 'Floating Broken Sky-Bridge' || pers === 'sky_archipelago';

    const count = pers === 'liminal' ? 1 : (isSky || pers === 'monumental' ? 3 : 2);
    for (let i = 0; i < count; i++) {
      let landmark;
      if (isSky) {
        landmark = this.buildFloatingIsland(rng, 26 + rng() * 20, true);
      } else {
        // Colossal ringed monolith / horizon portal silhouette
        landmark = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({
          color: p.ground.clone().lerp(p.fog, 0.35),
          emissive: p.accent,
          emissiveIntensity: p.isDark ? 0.45 : 0.15,
          flatShading: true,
          roughness: 0.7
        });
        const ringGeo = new THREE.TorusGeometry(28 + rng() * 14, 1.8, 8, 36);
        const ring = new THREE.Mesh(ringGeo, mat);
        ring.rotation.x = 0.25 + rng() * 0.4;
        ring.rotation.y = rng() * 0.8;
        ring.userData.spinRing = true;
        landmark.add(ring);

        const spire = new THREE.Mesh(new THREE.OctahedronGeometry(12, 0), mat);
        spire.scale.set(0.65, 2.8, 0.65);
        spire.userData.audioGlow = true;
        landmark.add(spire);
      }

      const side = i === 0 ? -1 : (i === 1 ? 1 : (rng() < 0.5 ? -1 : 1));
      const offsetX = side * (95 + rng() * 115);
      const offsetY = isSky ? (22 + rng() * 38) : (18 + rng() * 32);
      const offsetZ = -270 - i * 55 - rng() * 45;

      landmark.userData.horizonOffset = new THREE.Vector3(offsetX, offsetY, offsetZ);
      landmark.userData.phase = rng() * Math.PI * 2;
      this.horizonGroup.add(landmark);
      this.horizonLandmarks.push(landmark);
    }
  }

  applyDimensionDNA(dna) {
    this.activeDNA = dna;
    const p = dna.palette;

    // Slower-tempo vibes get gently more scenic winding turns
    const slowTags = ['ambient', 'space', 'lofi', 'chillhop', 'jazz'];
    this.curveFactor = slowTags.includes(dna.radioTag) ? 1.18 : 1.0;

    this.scene.background = p.fog;
    this.scene.fog.color.copy(p.fog);
    this._baseFogDensity = dna.atmosphere === 'Dense Colored Fog' ? 0.0105 : 0.0031;
    this.scene.fog.density = this._baseFogDensity;

    this.dimensionElapsed = 0;
    this._lastPaletteShiftStep = 0;

    this.skyUniforms.uTopColor.value.copy(p.sky).multiplyScalar(0.62);
    this.skyUniforms.uMidColor.value.copy(p.sky).lerp(p.fog, 0.45);
    this.skyUniforms.uHorizonColor.value.copy(p.fog);
    this.skyUniforms.uBottomColor.value.copy(p.ground).multiplyScalar(0.45);
    this.skyUniforms.uSunColor.value.copy(p.sun1);
    this.skyUniforms.uSun2Color.value.copy(p.sun2);
    this.skyUniforms.uDualSun.value = dna.lighting === 'Dual Colored Suns' ? 1.0 : 0.0;
    this.skyUniforms.uGlowColor.value.copy(p.accent);
    this.skyUniforms.uStarAmount.value =
      dna.atmosphere === 'Deep Starfield Void' ? 1.0
      : dna.lighting === 'Pitch Black + Car Headlights Only' ? 0.85
      : p.isDark ? 0.55
      : 0.0;

    const isRain = dna.atmosphere === 'Falling Rain Streaks';
    this.rainLines.visible = isRain;
    this.rainMat.color.copy(p.roadLine).lerp(new THREE.Color(0xdbeafe), 0.65);

    this.particleMat.color.copy(dna.atmosphere === 'Rising Embers/Sparks' ? p.sun1 : p.roadLine);
    this.particleMat.size = dna.atmosphere === 'Deep Starfield Void' ? 1.15 : 0.85;
    this.particles.visible = !isRain && dna.atmosphere !== 'Clear Sky' && dna.atmosphere !== 'Lush Wind-Swept Grass';

    // High-contrast portal palette: fiery gold/orange on bright/cool worlds, electric cyan/magenta on dark worlds
    const portalPrimary = p.isDark ? new THREE.Color(0x00f5ff) : new THREE.Color(0xff9914);
    const portalSecondary = p.isDark ? new THREE.Color(0xff2ee6) : new THREE.Color(0xff4500);
    this.ringShadow.material.color.setHex(p.isDark ? 0x05060b : 0x160a04);
    this.ringOuter.material.color.copy(portalPrimary).multiplyScalar(1.35);
    this.ringInner.material.color.copy(portalSecondary).multiplyScalar(1.35);
    this.portalUniforms.uColorA.value.copy(portalPrimary);
    this.portalUniforms.uColorB.value.copy(portalSecondary);
    this.portalSparkMat.color.copy(portalPrimary);

    // Aurora Borealis in dark settings
    this.auroraMesh.visible = p.isDark;
    this.auroraUniforms.uColorA.value.copy(p.accent).lerp(new THREE.Color(0x18f2b2), 0.5);
    this.auroraUniforms.uColorB.value.copy(p.roadLine).lerp(new THREE.Color(0x8b5cf6), 0.4);

    // Rainbow on calmer days (non-dark Clear, Grass, Overcast, or Rain)
    const calmDay = !p.isDark && (
      dna.atmosphere === 'Clear Sky' ||
      dna.atmosphere === 'Lush Wind-Swept Grass' ||
      dna.atmosphere === 'Falling Rain Streaks' ||
      dna.lighting === 'Soft Overcast Diffused'
    );
    this.rainbowMesh.visible = calmDay;

    // Procedural FBM sky clouds (hidden in Deep Starfield Void or Pitch Black; extra lush in Skyways)
    const showClouds = dna.atmosphere !== 'Deep Starfield Void' && dna.lighting !== 'Pitch Black + Car Headlights Only';
    const isSky = dna.terrain === 'Floating Skyway' || dna.personality === 'sky_archipelago';
    this.skyUniforms.uCloudAmount.value = showClouds ? (isSky ? 0.92 : (p.isDark ? 0.38 : 0.78)) : 0.0;
    this.skyUniforms.uCloudColor.value.copy(p.fog).lerp(new THREE.Color(0xffffff), p.isDark ? 0.22 : 0.72);

    this.lightningTimer = 3.5 + Math.random() * 5.0;
    this.lightningFlash = 0;
    this.lightningLight.intensity = 0;

    this.rebuildSharedMaterials(dna);
    this.pickDimensionAssetPalette();
    this.rebuildHorizonLandmarks(dna);
    this.chunks.forEach((c) => this.populateChunkGeometry(c));
  }

  spawnPortalAhead(carZ) {
    this.portalState.active = true;
    this.portalState.z = carZ - 340 - Math.random() * 140;
    this.portalState.laneOffset = Math.random() < 0.5 ? -2.8 : 2.8;
    this.portalGroup.visible = true;
  }

  updateMicroEvolution(elapsed) {
    if (!this.activeDNA) return;
    const p = this.activeDNA.palette;
    // Gentle continuous hue & warmth drift the longer you cruise in the same dimension
    const cycle = elapsed * 0.045;
    const hueShift = Math.sin(cycle) * 0.045; // +/- ~16 deg in HSL [0..1]
    const lightShift = Math.sin(cycle * 0.6) * 0.04;

    this._tmpColor.copy(p.fog).offsetHSL(hueShift, 0, lightShift * 0.5);
    this.scene.fog.color.copy(this._tmpColor);
    this.scene.background = this.scene.fog.color;
    this.skyUniforms.uHorizonColor.value.copy(this._tmpColor);

    this._tmpColor.copy(p.sky).multiplyScalar(0.62).offsetHSL(hueShift * 1.2, 0, lightShift);
    this.skyUniforms.uTopColor.value.copy(this._tmpColor);

    this._tmpColor.copy(p.sky).lerp(p.fog, 0.45).offsetHSL(hueShift, 0, lightShift * 0.7);
    this.skyUniforms.uMidColor.value.copy(this._tmpColor);

    // Subtle fog breathing
    this.scene.fog.density = this._baseFogDensity * (1.0 + Math.sin(elapsed * 0.12) * 0.16);

    // Subtle neon curb & road line shimmer (amplified by audio beat/energy)
    const audioBass = this._audio ? this._audio.bass : 0;
    const audioBeat = this._audio ? this._audio.beatPulse : 0;
    if (this.sharedMats.curb && this.sharedMats.line) {
      this._tmpColor.copy(p.roadLine).offsetHSL(hueShift * 1.4, 0, 0);
      this.sharedMats.curb.color.copy(this._tmpColor);
      this.sharedMats.curb.emissive.copy(this._tmpColor);
      this.sharedMats.curb.emissiveIntensity = (p.isDark ? 0.28 : 0.10) + audioBeat * 0.55;
      this.sharedMats.line.color.copy(this._tmpColor).multiplyScalar((p.isDark ? 1.5 : 1.12) + audioBass * 0.35);
    }
    if (this.sharedMats.roadDeck && (this.activeDNA.terrain === 'Floating Skyway' || this.activeDNA.terrain === 'Floating Broken Sky-Bridge')) {
      this.sharedMats.roadDeck.emissiveIntensity = 0.35 + audioBeat * 0.65;
    }

    // Every 35 seconds in the same dimension, swap 1 prop in the 5-asset palette for upcoming chunks
    const step = Math.floor(elapsed / 35);
    if (step > this._lastPaletteShiftStep && this.dimensionAssets.length > 0) {
      this._lastPaletteShiftStep = step;
      const allKeys = ['tree', 'pine', 'palm', 'boulder', 'building', 'crystal', 'monolith', 'torus', 'prism', 'arch', 'turbine', 'radioTower', 'outpost'];
      const pickKey = allKeys[hashSeed(this.activeDNA.id, step, 991) % allKeys.length];
      const replaceIdx = step % this.dimensionAssets.length;
      this.dimensionAssets[replaceIdx] = {
        ...this.dimensionAssets[replaceIdx],
        key: pickKey
      };
    }
  }

  update(carZ, carPos, cameraPos, t, dt, audioFeatures = null) {
    this._audio = audioFeatures;
    const bass = audioFeatures ? audioFeatures.bass : 0;
    const mid = audioFeatures ? audioFeatures.mid : 0;
    const energy = audioFeatures ? audioFeatures.energy : 0;
    const beatPulse = audioFeatures ? audioFeatures.beatPulse : 0;

    this.dimensionElapsed += dt;
    this.updateMicroEvolution(this.dimensionElapsed);
    this.wobbleUniforms.uTime.value = t;
    if (this.activeDNA && this.activeDNA.shader === 'Liquid Vertex-Wobble') {
      this.wobbleUniforms.uWobble.value = 0.75 + mid * 0.65 + bass * 0.45;
    }
    this.skyUniforms.uTime.value = t;
    const targetSkyGlow = 0.35 * mid + 0.45 * energy + 0.20 * bass;
    this.skyUniforms.uAudioGlow.value = THREE.MathUtils.lerp(
      this.skyUniforms.uAudioGlow.value,
      targetSkyGlow,
      Math.min(1, dt * 4.5)
    );
    this.skyDome.position.copy(cameraPos);

    // Chunk Recycling
    const currentChunkIdx = Math.floor(-carZ / CHUNK_LEN);
    const minIdx = currentChunkIdx - 2;
    const maxIdx = minIdx + CHUNK_COUNT - 1;

    for (const chunk of this.chunks) {
      if (chunk.index < minIdx) {
        chunk.index += CHUNK_COUNT;
        this.populateChunkGeometry(chunk);
  } else if (chunk.index > maxIdx) {
        chunk.index -= CHUNK_COUNT;
        this.populateChunkGeometry(chunk);
  }

      for (const prop of chunk.props.children) {
        if (prop.userData.floating && prop.userData.basePos) {
          prop.position.y =
            prop.userData.basePos.y +
            prop.userData.floatHeight +
            Math.sin(t * 1.4 + prop.userData.phase) * 1.8;
  }
        const sAnim = prop.userData.spectacleAnim;
        if (sAnim && prop.userData.basePos) {
          if (sAnim.type === 'float') {
            prop.position.y = prop.userData.basePos.y + Math.sin(t * sAnim.speed * 1.6 + sAnim.phase) * 0.9;
          } else if (sAnim.type === 'pulse' && prop.userData.baseScale) {
            const p = 1 + Math.sin(t * sAnim.speed * 2.2 + sAnim.phase) * 0.045;
            prop.scale.copy(prop.userData.baseScale).multiplyScalar(p);
          } else if (sAnim.type === 'sway') {
            prop.rotation.z = (prop.userData.baseRotZ || 0) + Math.sin(t * sAnim.speed * 1.4 + sAnim.phase) * 0.04;
          }
        }
        prop.traverse((child) => {
          if (child.userData && child.userData.orbit) {
            const o = child.userData.orbit;
            const a = o.phase + t * o.speed;
            child.position.x = Math.cos(a) * o.radius;
            child.position.z = Math.sin(a) * o.radius;
            child.position.y = o.height + Math.sin(t * 1.3 + o.phase) * (o.bob || 0);
          }
          if (child.userData && child.userData.spinRing) {
            child.rotation.y += dt * 0.85;
            child.rotation.x += dt * 0.35;
  }
          if (child.userData && child.userData.spinBlade) {
            child.rotation.z -= dt * 1.6;
  }
          if (child.userData && child.userData.blinkBeacon) {
            child.visible = Math.sin(t * 4.5) > -0.2;
  }
  });
  }
  }

    // Update Chill Oncoming Traffic with vertical gravity
    const worldGravity = this.activeDNA && this.activeDNA.physics === 'Low-G Moon Float' ? -9.5 : -28.0;
    for (const tc of this.trafficCars) {
      tc.z += tc.speed * dt;
      if (tc.z > carZ + 32) {
        tc.z = carZ - 380 - Math.random() * 160;
        tc.y = this.getRoadY(tc.z) + 0.16;
        tc.velY = 0;
      }
      const rx = this.getRoadX(tc.z);
      const ry = this.getRoadY(tc.z) + 0.16;
      tc.velY += worldGravity * dt;
      tc.y += tc.velY * dt;
      if (tc.y <= ry + 0.08) {
        tc.y = ry;
        tc.velY = 0;
      }
      tc.mesh.position.set(rx + tc.laneOffset, tc.y, tc.z);
      tc.mesh.rotation.set(
        -Math.atan(this.getRoadSlopeY(tc.z)),
        Math.atan(-this.getRoadSlopeX(tc.z)),
        0,
        'YXZ'
      );
    }

    // Rain Streaks (LineSegments)
    this.rainLines.position.set(carPos.x, carPos.y, carPos.z - 45);
    if (this.rainLines.visible) {
      const rAttr = this.rainGeo.attributes.position;
      const arr = rAttr.array;
      for (let i = 0; i < this.RAIN_COUNT; i++) {
        const idx = i * 6;
        const fall = dt * 68;
        arr[idx + 1] -= fall;
        arr[idx + 4] -= fall;
        if (arr[idx + 4] < -6) {
          const newY = 54 + Math.random() * 8;
          arr[idx + 1] = newY;
          arr[idx + 4] = newY - 3.6;
  }
  }
      rAttr.needsUpdate = true;
  }

    // Snow / Ash / Embers / Stars (Points)
    this.particles.position.set(carPos.x, carPos.y, carPos.z - 55);
    if (this.particles.visible) {
      const pAttr = this.particleGeo.attributes.position;
      const arr = pAttr.array;
      for (let i = 0; i < this.PARTICLE_COUNT; i++) {
        const idx = i * 3;
        if (this.activeDNA.atmosphere === 'Rising Embers/Sparks') {
          arr[idx + 1] += dt * 9;
          if (arr[idx + 1] > 55) arr[idx + 1] = -5;
  } else if (this.activeDNA.atmosphere === 'Drifting Snow/Ash') {
          arr[idx + 1] -= dt * 5.5;
          arr[idx] += Math.sin(t + i) * dt * 2.2;
          if (arr[idx + 1] < -5) arr[idx + 1] = 55;
  }
  }
      pAttr.needsUpdate = true;
  }

    // Portal update
    this.portalUniforms.uTime.value = t;
    if (this.portalState.active) {
      const px = this.getRoadX(this.portalState.z) + this.portalState.laneOffset;
      const py = this.getRoadY(this.portalState.z) + 3.1;
      this.portalGroup.position.set(px, py, this.portalState.z);
      this.portalGroup.rotation.y = Math.atan(-this.getRoadSlopeX(this.portalState.z));
      this.ringOuter.rotation.z = t * 2.2;
      this.ringInner.rotation.z = -t * 3.1;
      this.portalSparks.rotation.z = t * 1.8;
    }

    // Aurora, Rainbow, Drifting Clouds & Horizon Megastructures follow car horizon smoothly
    for (const lm of this.horizonLandmarks) {
      const off = lm.userData.horizonOffset;
      const ph = lm.userData.phase || 0;
      lm.position.set(
        carPos.x + off.x,
        carPos.y + off.y + Math.sin(t * 0.45 + ph) * (2.2 + bass * 2.0),
        carPos.z + off.z
      );
      lm.traverse((child) => {
        if (child.userData && child.userData.audioGlow && child.material && child.material.emissiveIntensity !== undefined) {
          child.material.emissiveIntensity = 0.65 + beatPulse * 1.1;
        }
      });
    }
    if (this.auroraMesh.visible) {
      this.auroraUniforms.uTime.value = t;
      this.auroraMesh.position.set(carPos.x, carPos.y + 105, carPos.z - 280);
    }
    if (this.rainbowMesh.visible) {
      this.rainbowMesh.position.set(carPos.x + 35, carPos.y - 12, carPos.z - 330);
    }

    // Thunder & Lightning in Rain dimensions
    if (this.activeDNA && this.activeDNA.atmosphere === 'Falling Rain Streaks') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.28;
        this.lightningTimer = 5.5 + Math.random() * 7.5;
        if (this.onThunder) this.onThunder();
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt);
        const flicker = Math.sin(this.lightningFlash * 75) > 0 ? 1.0 : 0.25;
        this.lightningLight.intensity = 4.2 * flicker * (this.lightningFlash / 0.28);
      } else {
        this.lightningLight.intensity = 0;
      }
    } else {
      this.lightningLight.intensity = 0;
    }
  }
}
