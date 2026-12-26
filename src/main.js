import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DimensionDNAEngine } from './dna.js';
import { SoundFXEngine, MultiverseRadio } from './audio.js';
import { loadBaseAssets, createContactShadowTexture, softGlowTexture } from './assets.js';
import { MultiverseWorld, ROAD_HALF_WIDTH } from './world.js';

const ui = {
  startOverlay: document.getElementById('start-overlay'),
  hud: document.getElementById('hud'),
  scoreHud: document.getElementById('score-hud'),
  dimTitle: document.getElementById('hud-dim-title'),
  speed: document.getElementById('hud-speed'),
  radioDot: document.getElementById('radio-dot'),
  radioStatus: document.getElementById('radio-status-text'),
  radioStation: document.getElementById('radio-station'),
  badgeAuto: document.getElementById('badge-auto'),
  badgeMute: document.getElementById('badge-mute'),
  badgeQuality: document.getElementById('badge-quality'),
  banner: document.getElementById('dimension-banner'),
  warpFlash: document.getElementById('warp-flash'),
  speedLines: document.getElementById('speed-lines'),
  score: document.getElementById('hud-score'),
  distance: document.getElementById('hud-distance'),
  combo: document.getElementById('combo-val'),
  best: document.getElementById('hud-best'),
  nitroBar: document.getElementById('nitro-bar'),
  nitroPct: document.getElementById('nitro-pct'),
  toast: document.getElementById('event-toast'),
  pauseOverlay: document.getElementById('pause-overlay'),

  setRadioState(state, text) {
    this.radioDot.className = 'live-dot';
    if (state === 'live') {
      this.radioStatus.textContent = 'LIVE';
    } else if (state === 'tuning') {
      this.radioDot.classList.add('tuning');
      this.radioStatus.textContent = 'TUNING...';
    } else {
      this.radioDot.classList.add('fallback');
      this.radioStatus.textContent = 'SYNTH PAD';
    }
    this.radioStation.textContent = text;
  },

  showToast(text) {
    this.toast.textContent = text;
    this.toast.classList.add('visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toast.classList.remove('visible'), 1400);
  },

  showDimensionBanner(title) {
    this.banner.textContent = title;
    this.banner.classList.add('visible');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this.banner.classList.remove('visible');
    }, 3600);
  }
};

const soundFX = new SoundFXEngine();
const radio = new MultiverseRadio(soundFX, ui);
const dnaEngine = new DimensionDNAEngine();

// Renderer & Scene
const container = document.getElementById('canvas-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x111524, 0.0032);

// Dynamic sky-matched Image-Based Lighting (re-baked per dimension warp)
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envDome = new THREE.Mesh(
  new THREE.SphereGeometry(20, 16, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(0x1b2749) },
      uHoriz: { value: new THREE.Color(0x3a4d7a) },
      uBot: { value: new THREE.Color(0x111520) }
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uTop, uHoriz, uBot; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = h >= 0.0 ? mix(uHoriz, uTop, pow(max(h, 0.0001), 0.55)) : mix(uHoriz, uBot, pow(max(-h, 0.0001), 0.7)); gl_FragColor = vec4(c, 1.0); }`
  })
);
envScene.add(envDome);
let envRenderTarget = pmrem.fromScene(envScene, 0.04);
scene.environment = envRenderTarget.texture;
scene.environmentIntensity = 0.28;

function updateSkyEnvironment(skyCol, fogCol, groundCol) {
  envDome.material.uniforms.uTop.value.copy(skyCol);
  envDome.material.uniforms.uHoriz.value.copy(fogCol);
  envDome.material.uniforms.uBot.value.copy(groundCol).multiplyScalar(0.55);
  const nextRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = nextRT.texture;
  if (envRenderTarget) envRenderTarget.dispose();
  envRenderTarget = nextRT;
}

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 620);

// Standard EffectComposer (no MSAA samples on render target, preventing ANGLE black-box artifact)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.20, // subtle strength
  0.32, // tight halo
  0.92  // high threshold so only true bright emissives bloom
);
const outputPass = new OutputPass();

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.42 },
    uGrain: { value: 0.028 },
    uAberration: { value: 0.0 },
    uSaturation: { value: 1.12 },
    uTint: { value: new THREE.Color(0x7cf6ff) },
    uTintAmount: { value: 0.05 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uAberration;
    uniform float uSaturation;
    uniform vec3 uTint;
    uniform float uTintAmount;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 ca = centered * uAberration;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - ca).b;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = mix(col, col * (0.85 + uTint * 0.45), uTintAmount);
      col *= 1.0 - uVignette * smoothstep(0.42, 0.92, dist);
      col += (hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 371.0) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`
};
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(12.0)), 1.0);
    }
  `
};
const sanitizePass = new ShaderPass(SanitizeShader);
const gradePass = new ShaderPass(GradeShader);
composer.addPass(renderPass);
composer.addPass(sanitizePass);
composer.addPass(bloomPass);
composer.addPass(outputPass);
composer.addPass(gradePass);

// Quality tiers (Q cycles). Default: High on desktop, Medium on coarse pointers.
const QUALITY_LEVELS = [
  { name: 'HIGH', pixelRatio: 2, bloom: 0.20, shadow: 2048, grain: 0.022 },
  { name: 'MED', pixelRatio: 1.5, bloom: 0.14, shadow: 1024, grain: 0.015 },
  { name: 'LOW', pixelRatio: 1, bloom: 0, shadow: 0, grain: 0 }
];
let qualityIdx = Number(localStorage.getItem('infidrive.quality'));
if (!Number.isInteger(qualityIdx) || qualityIdx < 0 || qualityIdx > 2) {
  qualityIdx = window.matchMedia('(pointer: coarse)').matches ? 1 : 0;
}
let exposureTarget = 1.05;

function applyQuality(announce = false) {
  const q = QUALITY_LEVELS[qualityIdx];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
  composer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.enabled = q.bloom > 0;
  gradePass.uniforms.uGrain.value = q.grain;
  // Shadow map resize needs the map disposed so three reallocates it.
  if (typeof sunLight1 !== 'undefined') {
    sunLight1.castShadow = q.shadow > 0;
    if (q.shadow > 0 && sunLight1.shadow.mapSize.x !== q.shadow) {
      sunLight1.shadow.mapSize.set(q.shadow, q.shadow);
      if (sunLight1.shadow.map) {
        sunLight1.shadow.map.dispose();
        sunLight1.shadow.map = null;
      }
    }
  }
  if (ui.badgeQuality) {
    ui.badgeQuality.textContent = `Q:${q.name}`;
    ui.badgeQuality.classList.add('active');
  }
  localStorage.setItem('infidrive.quality', String(qualityIdx));
  // Roadside density follows quality too (spectacles/trees/grass counts).
  if (typeof world !== 'undefined' && world.chunks) {
    world.propDensityScale = [1.0, 0.75, 0.5][qualityIdx];
    if (announce && world.chunks.length > 0) {
      world.chunks.forEach((c) => world.populateChunkGeometry(c));
    }
  }
  if (announce) ui.showDimensionBanner(`Graphics: ${q.name}`);
}

// Lighting Rig with Soft Shadows
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x222233, 0.9);
scene.add(hemiLight);

const sunLight1 = new THREE.DirectionalLight(0xffe6c7, 1.6);
sunLight1.position.set(45, 68, -55);
sunLight1.castShadow = true;
sunLight1.shadow.mapSize.set(2048, 2048);
sunLight1.shadow.normalBias = 0.6;
sunLight1.shadow.camera.near = 10;
sunLight1.shadow.camera.far = 220;
sunLight1.shadow.camera.left = -52;
sunLight1.shadow.camera.right = 52;
sunLight1.shadow.camera.top = 52;
sunLight1.shadow.camera.bottom = -52;
sunLight1.shadow.bias = -0.0004;
scene.add(sunLight1);
scene.add(sunLight1.target);

const sunLight2 = new THREE.DirectionalLight(0x64dfdf, 0.0);
sunLight2.position.set(-55, 35, -90);
scene.add(sunLight2);

const sunDisc1 = new THREE.Mesh(
  new THREE.CircleGeometry(18, 32),
  new THREE.MeshBasicMaterial({ color: 0xffe6c7, fog: false })
);
scene.add(sunDisc1);

const sunDisc2 = new THREE.Mesh(
  new THREE.CircleGeometry(12, 32),
  new THREE.MeshBasicMaterial({ color: 0x64dfdf, fog: false })
);
scene.add(sunDisc2);

// Additive halo sprites behind the sun discs so suns bloom/glow instead of
// reading as flat circles. Tint/visibility follow the dimension in applyDimension.
function makeSunGlow(scale) {
  const mat = new THREE.SpriteMaterial({
    map: softGlowTexture,
    color: 0xffe6c7,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  scene.add(sprite);
  return sprite;
}
const sunGlow1 = makeSunGlow(150);
const sunGlow2 = makeSunGlow(105);

// Car Container + Inherent Car Lighting (NO headlights; Silhouette Light, Underglow & Taillights)
const carRoot = new THREE.Group();
scene.add(carRoot);

// Dedicated car silhouette / rim light so the Ferrari stays clearly visible in dark dimensions
const carBodyLight = new THREE.PointLight(0xffffff, 2.2, 9, 1.4);
carBodyLight.position.set(0, 3.1, 2.0);
carRoot.add(carBodyLight);

// Dimension-tinted underglow & brake-reactive taillight aura
const underglowLight = new THREE.PointLight(0x7cf6ff, 1.6, 11, 1.5);
underglowLight.position.set(0, 0.35, 0);
carRoot.add(underglowLight);

const taillightLight = new THREE.PointLight(0xff1f4b, 1.0, 9, 1.6);
taillightLight.position.set(0, 0.65, 2.45);
carRoot.add(taillightLight);

// Soft dark contact-shadow plane directly underneath the car
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(2.65, 5.1),
  new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  })
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.set(0, 0.03, 0.05);
carRoot.add(contactShadow);

// Soft additive glow sprites around the Ferrari's taillights
const tailGlowMat = new THREE.SpriteMaterial({
  map: softGlowTexture,
  color: 0xff2244,
  transparent: true,
  opacity: 0.75,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const tailGlowL = new THREE.Sprite(tailGlowMat);
tailGlowL.position.set(-0.72, 0.76, 2.15);
tailGlowL.scale.set(1.15, 0.85, 1);
const tailGlowR = new THREE.Sprite(tailGlowMat);
tailGlowR.position.set(0.72, 0.76, 2.15);
tailGlowR.scale.set(1.15, 0.85, 1);
carRoot.add(tailGlowL, tailGlowR);

// Additive accent pool under the car (fake light spill on the road).
const underglowPoolMat = new THREE.MeshBasicMaterial({
  map: softGlowTexture,
  color: 0x7cf6ff,
  transparent: true,
  opacity: 0.34,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const underglowPool = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 7.2), underglowPoolMat);
underglowPool.rotation.x = -Math.PI / 2;
underglowPool.position.set(0, 0.045, 0.1);
carRoot.add(underglowPool);

// Nitro exhaust flames: additive cones that stretch/flicker while boosting.
const flameMat = new THREE.MeshBasicMaterial({
  color: 0x7cf6ff,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false
});
function makeFlame(x) {
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.21, 1.6, 12, 1, true), flameMat);
  flame.rotation.x = Math.PI / 2;
  flame.position.set(x, 0.42, 2.55);
  carRoot.add(flame);
  return flame;
}
const flameL = makeFlame(-0.62);
const flameR = makeFlame(0.62);

// 3D speed streaks: short line segments in a tunnel around the car that
// stream past at speed (complements the CSS speed-lines overlay).
const STREAK_COUNT = 130;
const streakPos = new Float32Array(STREAK_COUNT * 2 * 3);
const streakSeed = [];
for (let i = 0; i < STREAK_COUNT; i++) {
  const angle = Math.random() * Math.PI * 2;
  const radius = 4.5 + Math.random() * 9;
  streakSeed.push({
    x: Math.cos(angle) * radius,
    y: Math.max(0.4, 2.2 + Math.sin(angle) * radius * 0.55),
    z: -Math.random() * 90
  });
}
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
const streakMat = new THREE.LineBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const speedStreaks = new THREE.LineSegments(streakGeo, streakMat);
speedStreaks.frustumCulled = false;
scene.add(speedStreaks);

// Smooth fading rear tire ribbons / trails in world space
const TRAIL_POINTS = 26;
function createTireTrail() {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(TRAIL_POINTS * 2 * 3);
  const colors = new Float32Array(TRAIL_POINTS * 2 * 3);
  const indices = [];
  for (let i = 0; i < TRAIL_POINTS - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const history = [];
  return {
    mesh,
    mat,
    history,
    pushPoint(wx, wy, wz, color, width) {
      history.unshift({ x: wx, y: wy, z: wz });
      if (history.length > TRAIL_POINTS) history.pop();

      const pos = geo.attributes.position;
      const col = geo.attributes.color;
      for (let i = 0; i < TRAIL_POINTS; i++) {
        const pt = history[Math.min(i, history.length - 1)] || { x: wx, y: wy, z: wz };
        const tNorm = i / (TRAIL_POINTS - 1);
        const fade = Math.pow(1 - tNorm, 2.4);
        const halfW = width * (1 - tNorm * 0.85);
        pos.setXYZ(i * 2, pt.x - halfW, pt.y, pt.z);
        pos.setXYZ(i * 2 + 1, pt.x + halfW, pt.y, pt.z);
        col.setXYZ(i * 2, color.r * fade, color.g * fade, color.b * fade);
        col.setXYZ(i * 2 + 1, color.r * fade, color.g * fade, color.b * fade);
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
    },
    reset() {
      history.length = 0;
    }
  };
}

const trailL = createTireTrail();
const trailR = createTireTrail();

// Dynamic Rear-Tire Drift Particles (spray / powder / sparks)
const DRIFT_PARTICLE_MAX = 120;
const driftGeo = new THREE.BufferGeometry();
const driftPos = new Float32Array(DRIFT_PARTICLE_MAX * 3);
const driftCol = new Float32Array(DRIFT_PARTICLE_MAX * 3);
const driftVel = Array.from({ length: DRIFT_PARTICLE_MAX }, () => new THREE.Vector3());
const driftLife = new Float32Array(DRIFT_PARTICLE_MAX);
let driftCursor = 0;
driftGeo.setAttribute('position', new THREE.BufferAttribute(driftPos, 3));
driftGeo.setAttribute('color', new THREE.BufferAttribute(driftCol, 3));
const driftPointsMat = new THREE.PointsMaterial({
  map: softGlowTexture,
  size: 1.05,
  vertexColors: true,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
  blending: THREE.AdditiveBlending
});
const driftPoints = new THREE.Points(driftGeo, driftPointsMat);
driftPoints.frustumCulled = false;
scene.add(driftPoints);

function spawnDriftParticle(x, y, z, color) {
  const idx = driftCursor;
  driftCursor = (driftCursor + 1) % DRIFT_PARTICLE_MAX;
  driftPos[idx * 3] = x + (Math.random() - 0.5) * 0.35;
  driftPos[idx * 3 + 1] = y + 0.08;
  driftPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
  driftVel[idx].set((Math.random() - 0.5) * 3.5, 1.4 + Math.random() * 2.2, 2.0 + Math.random() * 2.5);
  driftCol[idx * 3] = color.r;
  driftCol[idx * 3 + 1] = color.g;
  driftCol[idx * 3 + 2] = color.b;
  driftLife[idx] = 0.55;
}

const world = new MultiverseWorld(scene);
world.onThunder = () => soundFX.playThunder();
const urlSeed = new URLSearchParams(window.location.search).get('seed');
let activeDNA = dnaEngine.generateNext(urlSeed && /^\d+$/.test(urlSeed) ? Number(urlSeed) : null);
let loadedAssets = null;
let carMesh = null;
let currentCarIdx = 0;

function swapRandomCar(isInitial = false) {
  if (!loadedAssets || !loadedAssets.cars || loadedAssets.cars.length === 0) return;
  const fleet = loadedAssets.cars;
  let nextIdx = isInitial ? 0 : Math.floor(Math.random() * fleet.length);
  if (!isInitial && fleet.length > 1 && nextIdx === currentCarIdx) {
    nextIdx = (nextIdx + 1) % fleet.length;
  }
  currentCarIdx = nextIdx;
  if (carMesh) carRoot.remove(carMesh);
  carMesh = fleet[currentCarIdx].clone();
  // Give the Ferrari fresh per-dimension paint finishes (Red, Pearlescent White, Midnight, Silver, or Accent)
  const paintChoices = [0xdc143c, 0xf4f6fa, 0x161922, 0xc8d0dc, activeDNA.palette.accent.getHex()];
  const paintHex = isInitial ? 0xdc143c : paintChoices[Math.floor(Math.random() * paintChoices.length)];
  carMesh.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((m) => { if ('envMapIntensity' in m) m.envMapIntensity = 1.15; });
    if ((child.name || '').toLowerCase().includes('body')) {
      // Clearcoat physical paint: deep color + sharp env reflection layer.
      child.material = new THREE.MeshPhysicalMaterial({
        color: paintHex,
        metalness: 0.55,
        roughness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.35
      });
    }
  });
  carRoot.add(carMesh);
}

function applyDimension(dna, isInitial = false) {
  activeDNA = dna;
  const p = dna.palette;

  document.documentElement.style.setProperty('--accent', `#${p.accent.getHexString()}`);

  sunDisc1.visible = true;
  sunDisc2.visible = false;
  carBodyLight.intensity = p.isDark ? 3.5 : 1.25;
  underglowLight.color.copy(p.accent);
  underglowLight.intensity = p.isDark ? 2.4 : 1.1;
  underglowPoolMat.color.copy(p.accent);
  underglowPoolMat.opacity = p.isDark ? 0.42 : 0.2;
  flameMat.color.copy(p.accent).lerp(new THREE.Color(0xffffff), 0.35);
  streakMat.color.copy(p.roadLine).lerp(new THREE.Color(0xffffff), 0.55);

  // Per-dimension grade: dark worlds get more saturation/tint/exposure.
  gradePass.uniforms.uTint.value.copy(p.accent);
  gradePass.uniforms.uTintAmount.value = p.isDark ? 0.09 : 0.04;
  gradePass.uniforms.uSaturation.value = p.isDark ? 1.2 : 1.1;
  exposureTarget = p.isDark ? 1.02 : 0.92;
  scene.environmentIntensity = p.isDark ? 0.22 : 0.30;
  updateSkyEnvironment(p.sky, p.fog, p.ground);

  sunGlow1.visible = sunDisc1.visible;
  sunGlow2.visible = false;

  hemiLight.color.copy(p.sky).lerp(new THREE.Color(0xffffff), 0.25);
  hemiLight.groundColor.copy(p.ground);

  switch (dna.lighting) {
    case 'Low Golden Sun':
      hemiLight.intensity = 0.8;
      sunLight1.color.copy(p.sun1);
      sunLight1.intensity = 1.45;
      sunLight2.intensity = 0;
      sunDisc1.material.color.copy(p.sun1);
      break;
    case 'Dual Colored Suns':
      hemiLight.intensity = 0.8;
      sunLight1.color.copy(p.sun1);
      sunLight1.intensity = 1.25;
      sunLight2.color.copy(p.sun2);
      sunLight2.intensity = 1.05;
      sunDisc1.material.color.copy(p.sun1);
      sunDisc2.material.color.copy(p.sun2);
      sunDisc2.visible = true;
      break;
    case 'Pitch Black + Car Headlights Only':
      hemiLight.intensity = 0.42;
      sunLight1.intensity = 0.38;
      sunLight2.intensity = 0;
      sunDisc1.visible = false;
      carBodyLight.intensity = 4.2;
      break;
    case 'Neon Horizon Glow':
      hemiLight.intensity = 0.65;
      sunLight1.color.copy(p.accent);
      sunLight1.intensity = 1.35;
      sunLight2.color.copy(p.roadLine);
      sunLight2.intensity = 0.8;
      sunDisc1.material.color.copy(p.accent);
      break;
    default:
      hemiLight.intensity = 1.2;
      sunLight1.intensity = 0.7;
      sunLight2.intensity = 0;
      sunDisc1.visible = false;
      break;
  }

  sunGlow1.visible = sunDisc1.visible;
  sunGlow2.visible = sunDisc2.visible;
  sunGlow1.material.color.copy(sunDisc1.material.color);
  sunGlow2.material.color.copy(sunDisc2.material.color);
  sunGlow1.material.opacity = p.isDark ? 0.7 : 0.45;
  sunGlow2.material.opacity = p.isDark ? 0.6 : 0.4;

  world.applyDimensionDNA(dna);
  if (dna.seed && window.history && window.history.replaceState) {
    try {
      window.history.replaceState(null, '', `?seed=${dna.seed}`);
    } catch (_) {}
  }
  if (!isInitial) {
    swapRandomCar(false);
  }

  ui.dimTitle.textContent = dna.title;
  if (!isInitial) {
    ui.showDimensionBanner(dna.title);
  }
  radio.tuneToTag(dna.radioTag, !isInitial);
}

// Warp, Boost & Controls State
let isWarping = false;
let warpElapsed = 0;
let warpSwapped = false;
let boostTimer = 0;
let boostAmount = 0;

// Game loop state: score, combo, nitro, forgiving crashes
const game = {
  score: 0,
  distance: 0,
  combo: 0,
  comboTimer: 0,
  nitro: 35,
  best: Number(localStorage.getItem('infidrive.bestScore') || 0),
  crashCooldown: 0,
  driftBank: 0,
  warps: 0
};
let paused = false;
let touchNitro = false;

function comboMultiplier() {
  return Math.min(1 + game.combo * 0.5, 8);
}

function addScore(base, label) {
  const pts = Math.round(base * comboMultiplier());
  game.score += pts;
  if (label) ui.showToast(`+${pts} ${label}  x${comboMultiplier().toFixed(1)}`);
  return pts;
}

function bumpCombo() {
  game.combo = Math.min(game.combo + 1, 14);
  game.comboTimer = 4.5;
}

function restartRun() {
  game.score = 0;
  game.distance = 0;
  game.combo = 0;
  game.comboTimer = 0;
  game.nitro = 35;
  game.driftBank = 0;
  carState.speed = Math.min(carState.speed, 24);
  carState.laneOffset = 2.6;
  carState.latVel = 0;
  ui.showToast('RUN RESTARTED');
}

function setPaused(next) {
  if (!gameStarted) return;
  paused = next;
  ui.pauseOverlay.classList.toggle('visible', paused);
}

function triggerWarp() {
  if (isWarping) return;
  isWarping = true;
  warpElapsed = 0;
  warpSwapped = false;
  soundFX.playStaticBurst(0.42);
}

const keys = {};
let autodrive = false;
let hudVisible = true;
let muted = false;
let gameStarted = false;
let cameraMode = 0; // 0: Dynamic Chase, 1: Low Bumper/Hood Cam, 2: Cinematic Side-Orbit
const CAMERA_MODE_NAMES = ['Dynamic Chase', 'Bumper Cam', 'Cinematic Orbit'];

const carState = {
  z: 0,
  y: 0.16,
  velY: 0,
  prevSurfaceY: 0.16,
  grounded: true,
  suspensionDip: 0,
  laneOffset: 0,
  latVel: 0,
  speed: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  steerAngle: 0,
  bodyRoll: 0,
  bodyPitch: 0,
  driftFactor: 0,
  driftAngle: 0,
  roadYaw: 0
};

function startExperience() {
  if (gameStarted) return;
  gameStarted = true;
  ui.startOverlay.classList.add('hidden');
  soundFX.init();
  soundFX.resume();
  soundFX.playStaticBurst(0.35);
  radio.start();
  // Cool warp-in entry flash & FOV punch
  isWarping = true;
  warpElapsed = 0.25;
  warpSwapped = true;
  ui.showDimensionBanner(activeDNA.title);
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (!gameStarted) {
    if (code === 'Space') {
      e.preventDefault();
      startExperience();
    } else if (code === 'KeyQ') {
      qualityIdx = (qualityIdx + 1) % QUALITY_LEVELS.length;
      applyQuality(true);
    }
    return;
  }
  keys[code] = true;

  if (code === 'KeyP' || code === 'Escape') {
    setPaused(!paused);
    return;
  }
  if (paused) return;
  if (code === 'KeyR') {
    restartRun();
  } else if (code === 'Space') {
    e.preventDefault();
    triggerWarp();
  } else if (code === 'KeyE') {
    autodrive = !autodrive;
    ui.badgeAuto.classList.toggle('active', autodrive);
  } else if (code === 'KeyC') {
    cameraMode = (cameraMode + 1) % 3;
    ui.showDimensionBanner(`Camera: ${CAMERA_MODE_NAMES[cameraMode]}`);
  } else if (code === 'BracketRight') {
    radio.skipNext(true);
  } else if (code === 'BracketLeft') {
    radio.skipPrev();
  } else if (code === 'KeyM') {
    muted = !muted;
    soundFX.setMuted(muted);
    radio.setMuted(muted);
    ui.badgeMute.classList.toggle('active', muted);
  } else if (code === 'KeyQ') {
    qualityIdx = (qualityIdx + 1) % QUALITY_LEVELS.length;
    applyQuality(true);
  } else if (code === 'KeyH') {
    hudVisible = !hudVisible;
    ui.hud.classList.toggle('hud-hidden', !hudVisible);
    if (ui.scoreHud) ui.scoreHud.classList.toggle('hud-hidden', !hudVisible);
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

ui.startOverlay.addEventListener('pointerdown', () => startExperience());

document.querySelectorAll('.touch-btn').forEach((btn) => {
  const press = (e) => {
    e.preventDefault();
    if (!gameStarted) { startExperience(); return; }
    if (btn.dataset.key) keys[btn.dataset.key] = true;
    if (btn.dataset.action === 'nitro') touchNitro = true;
    if (btn.dataset.action === 'warp') triggerWarp();
  };
  const release = (e) => {
    e.preventDefault();
    if (btn.dataset.key) keys[btn.dataset.key] = false;
    if (btn.dataset.action === 'nitro') touchNitro = false;
  };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('pointerleave', release);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
});

async function bootstrap() {
  applyQuality(false);
  loadedAssets = await loadBaseAssets();
  swapRandomCar(true);

  world.initChunks(loadedAssets, activeDNA);
  applyDimension(activeDNA, true);
  world.spawnPortalAhead(0);

  let lastTime = performance.now();
  const camPos = new THREE.Vector3(0, 6, 12);
  const camTarget = new THREE.Vector3();
  const rearLWorld = new THREE.Vector3();
  const rearRWorld = new THREE.Vector3();
  const mistTrailColor = new THREE.Color(0xd8e0f0);

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = paused ? 0 : Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const t = now * 0.001;

    // 1. Physics Parameters + Radio Vibe Tempo Multiplier + Boost Gate
    if (boostTimer > 0) boostTimer = Math.max(0, boostTimer - dt);
    const nitroHeld = Boolean(keys['KeyF'] || touchNitro);
    const nitroActive = gameStarted && !autodrive && nitroHeld && game.nitro > 0 && carState.speed > 8;
    if (nitroActive) game.nitro = Math.max(0, game.nitro - 34 * dt);
    boostAmount = THREE.MathUtils.lerp(boostAmount, (boostTimer > 0 || nitroActive) ? 34 : 0, dt * 5.0);

    const tempoMult = gameStarted ? radio.getVibeTempoMultiplier() : 1.0;
    let maxSpeed = 62 * tempoMult + boostAmount;
    let accel = 34 * tempoMult;
    let steerGrip = 9.8;
    let latDamping = 6.0;

    switch (activeDNA.physics) {
      case 'Low-G Moon Float':
        maxSpeed = 58 * tempoMult + boostAmount;
        accel = 28 * tempoMult;
        steerGrip = 6.8;
        latDamping = 3.6;
        break;
      case 'Slippery Drift-Ice':
        maxSpeed = 66 * tempoMult + boostAmount;
        accel = 32 * tempoMult;
        steerGrip = 7.6;
        latDamping = 1.9;
        break;
      case 'Hyper-Cruise':
        maxSpeed = 90 * tempoMult + boostAmount;
        accel = 52 * tempoMult;
        steerGrip = 11.8;
        latDamping = 6.8;
        break;
    }

    // 2. Input, Autodrive & Drift Vibes
    const throttle = (keys['KeyW'] || keys['ArrowUp']) ? 1 : 0;
    const brake = (keys['KeyS'] || keys['ArrowDown']) ? 1 : 0;
    const steerL = (keys['KeyA'] || keys['ArrowLeft']) ? 1 : 0;
    const steerR = (keys['KeyD'] || keys['ArrowRight']) ? 1 : 0;
    const driftKey = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
    let steerInput = steerR - steerL;

    if (gameStarted) {
      if (autodrive) {
        const targetSpeed = (maxSpeed - boostAmount) * 0.82 + boostAmount;
        carState.speed += (targetSpeed - carState.speed) * dt * (boostTimer > 0 ? 4.5 : 2.2);
        // Cruise comfortably in the right lane (+2.6), clear of oncoming traffic (-2.9)
        const desiredOffset = 2.6;
        steerInput = THREE.MathUtils.clamp((desiredOffset - carState.laneOffset) * 0.3, -0.7, 0.7);
      } else if (throttle) {
        carState.speed += accel * dt * (boostTimer > 0 ? 1.8 : 1.0);
      } else if (brake) {
        carState.speed -= accel * 1.3 * dt;
      } else {
        const coastTarget = boostTimer > 0 ? maxSpeed * 0.92 : 28 * tempoMult;
        carState.speed += (coastTarget - carState.speed) * dt * (boostTimer > 0 ? 3.5 : 0.6);
      }
    } else {
      carState.speed = 32;
      steerInput = (2.6 - carState.laneOffset) * 0.25;
    }

    carState.speed = THREE.MathUtils.clamp(carState.speed, 0, maxSpeed);
    carState.z -= carState.speed * dt;

    // Critically-damped lateral steering (zero wobble) + clean visual drift angle
    const isDrifting = (driftKey || activeDNA.physics === 'Slippery Drift-Ice') && Math.abs(steerInput) > 0.12 && carState.speed > 18;
    carState.driftFactor = THREE.MathUtils.lerp(carState.driftFactor, isDrifting ? 1.0 : 0.0, dt * 6.5);

    const latSpeedMax = (13.5 + carState.driftFactor * 5.0) * THREE.MathUtils.clamp(carState.speed / 24, 0.35, 1.25);
    const targetLatVel = steerInput * latSpeedMax;
    const latResponse = autodrive ? 8.5 : (isDrifting ? 6.5 : 10.5);
    carState.latVel = THREE.MathUtils.lerp(carState.latVel, targetLatVel, dt * latResponse);
    carState.laneOffset += carState.latVel * dt;

    if (Math.abs(carState.laneOffset) > ROAD_HALF_WIDTH + 5.5) {
      carState.laneOffset = THREE.MathUtils.lerp(
        carState.laneOffset,
        Math.sign(carState.laneOffset) * (ROAD_HALF_WIDTH + 5.5),
        dt * 6
      );
      carState.latVel *= 0.85;
    }

    const roadX = world.getRoadX(carState.z);
    const roadY = world.getRoadY(carState.z);
    const slopeX = world.getRoadSlopeX(carState.z);
    const slopeY = world.getRoadSlopeY(carState.z);

    // Real vertical gravity with 0.08m ground-snap tolerance (zero uphill micro-bouncing!)
    const gravity = activeDNA.physics === 'Low-G Moon Float' ? -9.5 : -28.0;
    const isBridgeRoad = activeDNA.terrain === 'Floating Skyway' || activeDNA.terrain === 'Floating Broken Sky-Bridge';
    const onRoadSurface = Math.abs(carState.laneOffset) <= ROAD_HALF_WIDTH + (isBridgeRoad ? 2.2 : 0.6);
    const surfaceY = onRoadSurface
      ? roadY + 0.16
      : world.getTerrainY(roadX + carState.laneOffset, carState.z) + 0.16;

    // Clamp groundVelY so sudden height transitions (e.g. warp or bridge edge) never launch the car into orbit
    const rawGroundVelY = (surfaceY - carState.prevSurfaceY) / Math.max(dt, 0.008);
    const groundVelY = THREE.MathUtils.clamp(rawGroundVelY, -16, 16);
    carState.prevSurfaceY = surfaceY;

    if (carState.grounded) {
      // Check if hill crest drops away faster than gravity can pull the car down
      const projectedY = carState.y + carState.velY * dt + 0.5 * gravity * dt * dt;
      if (projectedY > surfaceY + 0.12 && carState.velY > groundVelY + 1.2) {
        carState.grounded = false;
        carState.y = projectedY;
        carState.velY += gravity * dt;
      } else {
        carState.y = surfaceY;
        carState.velY = groundVelY;
        carState.grounded = true;
      }
    } else {
      carState.velY += gravity * dt;
      carState.y += carState.velY * dt;
      if (carState.y <= surfaceY) {
        if (carState.velY < -7.5) {
          carState.suspensionDip = Math.min(0.16, Math.abs(carState.velY) * 0.012);
        }
        carState.y = surfaceY;
        carState.velY = groundVelY;
        carState.grounded = true;
      }
    }

    carState.suspensionDip = THREE.MathUtils.lerp(carState.suspensionDip, 0, dt * 10);
    carRoot.position.set(roadX + carState.laneOffset, carState.y - carState.suspensionDip, carState.z);

    const roadYawTarget = Math.atan(-slopeX);
    carState.roadYaw = THREE.MathUtils.lerp(carState.roadYaw, roadYawTarget, dt * 8);

    // Subtle steering yaw + clean drift kick-out on carMesh (so camera stays rock-steady)
    const targetYaw = roadYawTarget - (carState.latVel * 0.015);
    const targetPitch = carState.grounded ? Math.atan(slopeY) : THREE.MathUtils.clamp(carState.velY * 0.025, -0.35, 0.35);
    carState.yaw = THREE.MathUtils.lerp(carState.yaw, targetYaw, dt * 9);
    carState.pitch = THREE.MathUtils.lerp(carState.pitch, targetPitch, dt * 9);
    // Subtle banking on Banked Winding Curves & Floating Skyway
    const roadBank = world.getRoadBank ? world.getRoadBank(carState.z) : 0;
    carRoot.rotation.set(carState.pitch, carState.yaw, roadBank * 0.55, 'YXZ');

    // Drift tail-out angle + spring-damped body roll & accel/brake pitch
    const targetDriftAngle = -steerInput * 0.28 * carState.driftFactor;
    carState.driftAngle = THREE.MathUtils.lerp(carState.driftAngle, targetDriftAngle, dt * 6.5);
    carMesh.rotation.y = carState.driftAngle;

    const targetBodyRoll = -steerInput * (0.045 + carState.driftFactor * 0.035);
    const targetBodyPitch = throttle ? -0.022 : (brake ? 0.032 : 0);
    carState.bodyRoll = THREE.MathUtils.lerp(carState.bodyRoll, targetBodyRoll, dt * 8);
    carState.bodyPitch = THREE.MathUtils.lerp(carState.bodyPitch, targetBodyPitch, dt * 8);
    carMesh.rotation.z = carState.bodyRoll;
    carMesh.rotation.x = carState.bodyPitch;

    // Spin all 4 wheels & angle front wheels when steering
    carState.steerAngle = THREE.MathUtils.lerp(carState.steerAngle, -steerInput * 0.36, dt * 10);
    carRoot.traverse((obj) => {
      if (obj.userData && obj.userData.isWheel) {
        obj.rotation.x -= carState.speed * dt * 1.45;
        if (obj.userData.isFrontWheel) {
          obj.rotation.y = carState.steerAngle;
        }
      }
    });

    // Contact shadow fades naturally with height above ground during airtime
    const airHeight = Math.max(0, carState.y - surfaceY);
    contactShadow.material.opacity = THREE.MathUtils.clamp(0.72 - airHeight * 0.16, 0.12, 0.72);
    const shadowScale = 1.0 + airHeight * 0.08;
    contactShadow.scale.set(shadowScale, shadowScale, 1);

    // Update fading rear tire ribbons & dynamic drift spray/sparks (only when grounded)
    rearLWorld.set(-0.82, 0.07, 1.45).applyMatrix4(carRoot.matrixWorld);
    rearRWorld.set(0.82, 0.07, 1.45).applyMatrix4(carRoot.matrixWorld);
    const isGlowTrail = activeDNA.palette.isDark || activeDNA.shader === 'Glowing Wireframe' || activeDNA.physics === 'Hyper-Cruise';
    const trailCol = isGlowTrail ? activeDNA.palette.accent : mistTrailColor;
    const trailWidth = 0.11 + carState.driftFactor * 0.12;
    trailL.mat.opacity = carState.grounded ? (0.18 + carState.driftFactor * 0.28 + (carState.speed / 90) * 0.1) : 0.0;
    trailR.mat.opacity = trailL.mat.opacity;
    trailL.pushPoint(rearLWorld.x, rearLWorld.y, rearLWorld.z, trailCol, trailWidth);
    trailR.pushPoint(rearRWorld.x, rearRWorld.y, rearRWorld.z, trailCol, trailWidth);

    if (carState.grounded && carState.driftFactor > 0.25 && carState.speed > 18) {
      let sprayCol = new THREE.Color(0xd8dce6);
      if (activeDNA.atmosphere === 'Falling Rain Streaks') sprayCol.setHex(0xcce6ff);
      else if (activeDNA.atmosphere === 'Drifting Snow/Ash' || activeDNA.physics === 'Slippery Drift-Ice') sprayCol.setHex(0xf2f7ff);
      else if (activeDNA.palette.isDark || activeDNA.shader === 'Glowing Wireframe') sprayCol.copy(activeDNA.palette.accent);
      spawnDriftParticle(rearLWorld.x, rearLWorld.y, rearLWorld.z, sprayCol);
      spawnDriftParticle(rearRWorld.x, rearRWorld.y, rearRWorld.z, sprayCol);
    }

    for (let i = 0; i < DRIFT_PARTICLE_MAX; i++) {
      if (driftLife[i] > 0) {
        driftLife[i] -= dt;
        driftVel[i].y += gravity * 0.35 * dt;
        driftPos[i * 3] += driftVel[i].x * dt;
        driftPos[i * 3 + 1] = Math.max(carRoot.position.y - 0.1, driftPos[i * 3 + 1] + driftVel[i].y * dt);
        driftPos[i * 3 + 2] += driftVel[i].z * dt;
        const fade = Math.max(0, driftLife[i] / 0.55);
        driftCol[i * 3] *= (0.94 + 0.04 * fade);
        driftCol[i * 3 + 1] *= (0.94 + 0.04 * fade);
        driftCol[i * 3 + 2] *= (0.94 + 0.04 * fade);
      } else {
        driftPos[i * 3 + 1] = -999;
      }
    }
    driftGeo.attributes.position.needsUpdate = true;
    driftGeo.attributes.color.needsUpdate = true;

    // Traffic: near-miss rewards, forgiving crashes (combo loss, no game over)
    if (game.crashCooldown > 0) game.crashCooldown -= dt;
    for (const tc of world.trafficCars) {
      const relZ = tc.z - carState.z;
      const dz = Math.abs(relZ);
      const dx = Math.abs(carState.laneOffset - tc.laneOffset);
      if (relZ < -60) tc.counted = false;
      if (gameStarted && !tc.counted && tc.prevRelZ !== undefined && tc.prevRelZ < 0 && relZ >= 0) {
        tc.counted = true;
        if (dx >= 2.1 && dx < 4.4 && carState.speed > 25) {
          bumpCombo();
          game.nitro = Math.min(100, game.nitro + 18);
          addScore(150, 'NEAR MISS');
          soundFX.playStaticBurst(0.08);
        }
      }
      tc.prevRelZ = relZ;
      if (dz < 3.6 && dx < 2.1) {
        const pushDir = carState.laneOffset >= tc.laneOffset ? 1 : -1;
        carState.laneOffset += pushDir * 12 * dt;
        if (gameStarted && dx < 1.7 && carState.speed > 22 && game.crashCooldown <= 0) {
          game.crashCooldown = 2.0;
          carState.speed *= 0.45;
          game.combo = 0;
          game.comboTimer = 0;
          game.nitro = Math.max(0, game.nitro - 20);
          ui.showToast('CRASH — COMBO LOST');
          soundFX.playStaticBurst(0.3);
        }
      }
    }

    // Score: distance, drift banking, combo decay
    if (gameStarted && !paused) {
      game.distance += carState.speed * dt;
      game.score += carState.speed * dt * 0.6 * comboMultiplier() * (autodrive ? 0.25 : 1);
      if (carState.driftFactor > 0.5 && carState.speed > 25 && !autodrive) {
        game.driftBank += dt;
        game.nitro = Math.min(100, game.nitro + 8 * dt);
        game.score += 45 * dt * comboMultiplier();
        if (game.driftBank >= 1.5) {
          game.driftBank = 0;
          bumpCombo();
          addScore(100, 'DRIFT');
        }
      } else {
        game.driftBank = Math.max(0, game.driftBank - dt);
      }
      if (game.comboTimer > 0) {
        game.comboTimer -= dt;
        if (game.comboTimer <= 0) game.combo = 0;
      }
      if (game.score > game.best) {
        game.best = Math.floor(game.score);
        localStorage.setItem('infidrive.bestScore', String(game.best));
      }
    }

    // 3. Boost Gate Collision & Respawn (Spacebar handles Dimension Warps)
    if (world.portalState.active) {
      const dz = Math.abs(carState.z - world.portalState.z);
      const dx = Math.abs(carState.laneOffset - world.portalState.laneOffset);
      if (dz < 3.8 && dx < 3.8) {
        world.portalState.active = false;
        world.portalGroup.visible = false;
        boostTimer = 3.2;
        if (gameStarted) {
          bumpCombo();
          game.nitro = Math.min(100, game.nitro + 25);
          addScore(200, 'BOOST GATE');
        }
        soundFX.playStaticBurst(0.18);
        world.spawnPortalAhead(carState.z);
      } else if (carState.z < world.portalState.z - 25) {
        world.spawnPortalAhead(carState.z);
      }
    } else if (!isWarping) {
      world.spawnPortalAhead(carState.z);
    }

    // 4. Warp Transition
    let warpFovBoost = 0;
    if (isWarping) {
      warpElapsed += dt;
      const progress = Math.min(warpElapsed / 1.0, 1);
      const flash = Math.sin(progress * Math.PI);
      ui.warpFlash.style.opacity = (flash * 0.92).toFixed(3);
      warpFovBoost = flash * 42;

      if (progress >= 0.45 && !warpSwapped) {
        warpSwapped = true;
        if (gameStarted) {
          game.warps += 1;
          bumpCombo();
          game.nitro = Math.min(100, game.nitro + 15);
          addScore(250, 'DIMENSION WARP');
        }
        const nextDNA = dnaEngine.generateNext();
        applyDimension(nextDNA, false);
        carState.y = world.getRoadY(carState.z) + 0.16;
        carState.prevSurfaceY = carState.y;
        carState.velY = 0;
        carState.grounded = true;
        carRoot.position.y = carState.y;
        camPos.y = carState.y + 3.4;
        trailL.reset();
        trailR.reset();
        world.spawnPortalAhead(carState.z);
      }

      if (progress >= 1) {
        isWarping = false;
        ui.warpFlash.style.opacity = '0';
      }
    }

    // 5. 3 Camera Modes (0: Dynamic Chase, 1: Low Bumper Cam, 2: Cinematic Side-Orbit)
    let desiredCamX, desiredCamY, desiredCamZ;
    let targetX, targetY, targetZ;

    if (cameraMode === 1) {
      // Low Bumper / Hood Cam
      desiredCamX = carRoot.position.x - Math.sin(carState.roadYaw) * 1.1;
      desiredCamY = carRoot.position.y + 1.02;
      desiredCamZ = carRoot.position.z - Math.cos(carState.roadYaw) * 1.1;
      targetX = carRoot.position.x - Math.sin(carState.roadYaw) * 32;
      targetY = carRoot.position.y + 0.9;
      targetZ = carRoot.position.z - 32;
      camPos.lerp(new THREE.Vector3(desiredCamX, desiredCamY, desiredCamZ), dt * 14);
      camPos.z = desiredCamZ;
    } else if (cameraMode === 2) {
      // Cinematic Side-Orbit
      const orbitAngle = t * 0.28;
      const orbitRadius = 9.4;
      desiredCamX = carRoot.position.x + Math.sin(orbitAngle) * orbitRadius;
      desiredCamY = carRoot.position.y + 3.1;
      desiredCamZ = carRoot.position.z + Math.cos(orbitAngle) * orbitRadius;
      targetX = carRoot.position.x;
      targetY = carRoot.position.y + 0.8;
      targetZ = carRoot.position.z - 2.0;
      camPos.x = THREE.MathUtils.lerp(camPos.x, desiredCamX, dt * 5.0);
      camPos.y = THREE.MathUtils.lerp(camPos.y, desiredCamY, dt * 5.0);
      camPos.z = THREE.MathUtils.lerp(camPos.z, desiredCamZ, dt * 8.0);
    } else {
      // Dynamic Chase (widens subtly during drifts + gentle drift sway)
      const backDist = 8.6 + carState.driftFactor * 1.15;
      const upDist = 3.4 + carState.driftFactor * 0.25;
      const driftSway = carState.driftAngle * 1.9;
      desiredCamX = carRoot.position.x + Math.sin(carState.roadYaw + driftSway * 0.18) * backDist;
      desiredCamY = carRoot.position.y + upDist;
      desiredCamZ = carRoot.position.z + Math.cos(carState.roadYaw) * backDist;
      targetX = carRoot.position.x - Math.sin(carState.roadYaw) * 14;
      targetY = carRoot.position.y + 1.3;
      targetZ = carRoot.position.z - 16;
      camPos.x = THREE.MathUtils.lerp(camPos.x, desiredCamX, dt * 8.0);
      camPos.y = THREE.MathUtils.lerp(camPos.y, desiredCamY, dt * 7.0);
      camPos.z = desiredCamZ;
    }

    camera.position.copy(camPos);
    camTarget.set(targetX, targetY, targetZ);
    camera.lookAt(camTarget);
    if (cameraMode === 0) {
      camera.rotation.z += carState.bodyRoll * 0.18;
    }

    const speedKmh = Math.round(carState.speed * 2.8);
    const speedNorm = THREE.MathUtils.clamp((speedKmh - 60) / 140, 0, 1);
    const baseFov = activeDNA.physics === 'Hyper-Cruise' ? 66 : 60;
    const boostFov = (boostAmount / 34) * 8;
    const targetFov = baseFov + speedNorm * 18 + boostFov + warpFovBoost;
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 7);
    camera.updateProjectionMatrix();

    const audioFeatures = radio.getAudioFeatures(dt);

    // Side-of-screen motion blur + speed lines ramping up with speed and surge during boosts
    const linesAlpha = THREE.MathUtils.clamp((speedKmh - 110) / 90 + (boostAmount / 34) * 0.35, 0, 0.78);
    ui.speedLines.style.opacity = linesAlpha.toFixed(2);

    // Cinematic grade dynamics: aberration at speed, hard during warp.
    gradePass.uniforms.uTime.value = t;
    const warpAberration = isWarping ? Math.sin(Math.min(warpElapsed, 1) * Math.PI) * 0.012 : 0;
    gradePass.uniforms.uAberration.value =
      speedNorm * 0.0022 + (boostAmount / 34) * 0.0028 + warpAberration;
    bloomPass.strength = QUALITY_LEVELS[qualityIdx].bloom * (1 + (boostAmount / 34) * 0.35 + (isWarping ? 0.5 : 0) + audioFeatures.beatPulse * 0.14);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, exposureTarget, dt * 2.5);

    // Nitro flames stretch + flicker while boosting.
    const flameTarget = (boostTimer > 0 || nitroActive) ? 0.85 : 0;
    flameMat.opacity = THREE.MathUtils.lerp(flameMat.opacity, flameTarget, dt * 10);
    const flameLen = 0.8 + (boostAmount / 34) * 1.5 + Math.sin(t * 47) * 0.18;
    flameL.scale.set(1, flameLen, 1);
    flameR.scale.set(1, flameLen * (0.92 + Math.sin(t * 53) * 0.1), 1);
    underglowPoolMat.opacity = (activeDNA.palette.isDark ? 0.42 : 0.2) * (1 + (boostAmount / 34) * 0.7 + audioFeatures.beatPulse * 0.25);

    // Speed streaks stream past the car; length/opacity scale with speed.
    const streakAlpha = THREE.MathUtils.clamp((speedKmh - 130) / 130, 0, 0.55) + (boostAmount / 34) * 0.2;
    streakMat.opacity = Math.min(streakAlpha, 0.7);
    if (streakMat.opacity > 0.01) {
      const streakLen = 1.2 + speedNorm * 4.5;
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = streakSeed[i];
        s.z += (carState.speed * 1.15 + 18) * dt;
        if (s.z > 8) s.z = -90 - Math.random() * 20;
        const wx = carRoot.position.x + s.x;
        const wy = carRoot.position.y + s.y;
        const wz = carRoot.position.z + s.z;
        streakPos[i * 6] = wx;
        streakPos[i * 6 + 1] = wy;
        streakPos[i * 6 + 2] = wz;
        streakPos[i * 6 + 3] = wx;
        streakPos[i * 6 + 4] = wy;
        streakPos[i * 6 + 5] = wz + streakLen;
      }
      streakGeo.attributes.position.needsUpdate = true;
    }

    // 6. Update World, Shadow Light & Suns (with subtle time-of-day micro-drift)
    world.update(carState.z, carRoot.position, camera.position, t, dt, audioFeatures);

    const dimEl = world.dimensionElapsed;
    const sunDriftX = Math.sin(dimEl * 0.03) * 45;
    const sunDriftY = Math.cos(dimEl * 0.025) * 18;
    sunDisc1.position.set(carRoot.position.x + 80 + sunDriftX, carRoot.position.y + 68 + sunDriftY, carRoot.position.z - 340);
    sunDisc1.lookAt(camera.position);
    sunDisc2.position.set(carRoot.position.x - 95 - sunDriftX * 0.7, carRoot.position.y + 58 - sunDriftY * 0.6, carRoot.position.z - 330);
    sunDisc2.lookAt(camera.position);
    sunGlow1.position.copy(sunDisc1.position);
    sunGlow2.position.copy(sunDisc2.position);

    sunLight1.position.set(carRoot.position.x + 45 + sunDriftX * 0.5, carRoot.position.y + 68 + sunDriftY * 0.4, carRoot.position.z - 55);
    sunLight1.target.position.set(carRoot.position.x, carRoot.position.y, carRoot.position.z - 25);
    sunLight1.target.updateMatrixWorld();

    underglowLight.color.copy(activeDNA.palette.accent).offsetHSL(Math.sin(dimEl * 0.045) * 0.05, 0, 0);

    // 7. Audio, Car Taillight Glow & HUD
    const targetTailIntensity = brake ? 2.8 : 1.0;
    taillightLight.intensity = THREE.MathUtils.lerp(taillightLight.intensity, targetTailIntensity, dt * 10);
    tailGlowMat.opacity = THREE.MathUtils.lerp(tailGlowMat.opacity, brake ? 1.0 : 0.68, dt * 10);
    const glowScale = brake ? 1.45 : 1.1;
    tailGlowL.scale.set(glowScale, glowScale * 0.72, 1);
    tailGlowR.scale.set(glowScale, glowScale * 0.72, 1);
    ui.speed.textContent = Math.round(carState.speed * 2.8);
    ui.score.textContent = Math.floor(game.score).toLocaleString();
    ui.distance.textContent = `${(game.distance / 1000).toFixed(2)} km`;
    ui.combo.textContent = `COMBO x${comboMultiplier().toFixed(1)}`;
    ui.best.textContent = `BEST ${game.best.toLocaleString()}`;
    ui.nitroBar.style.width = `${game.nitro.toFixed(0)}%`;
    ui.nitroPct.textContent = `${Math.round(game.nitro)}%`;
    soundFX.updateEngine(carState.speed / 76);

    composer.render();
  }

  requestAnimationFrame(animate);
}

bootstrap();
