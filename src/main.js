import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DimensionDNAEngine } from './dna.js';
import { SoundFXEngine, MultiverseRadio } from './audio.js';
import { loadBaseAssets, createContactShadowTexture, softGlowTexture } from './assets.js';
import { MultiverseWorld, ROAD_HALF_WIDTH } from './world.js';

const ui = {
  startOverlay: document.getElementById('start-overlay'),
  hud: document.getElementById('hud'),
  dimTitle: document.getElementById('hud-dim-title'),
  speed: document.getElementById('hud-speed'),
  radioDot: document.getElementById('radio-dot'),
  radioStatus: document.getElementById('radio-status-text'),
  radioStation: document.getElementById('radio-station'),
  badgeAuto: document.getElementById('badge-auto'),
  badgeMute: document.getElementById('badge-mute'),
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
scene.fog = new THREE.FogExp2(0x111524, 0.0038);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 620);

// Post-Processing Composer with High-Threshold UnrealBloomPass (prevents bright-world washout)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.35, // low strength
  0.40, // tight radius
  0.90  // high threshold so only true HDR emissives bloom
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// Lighting Rig with Soft Shadows
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x222233, 0.9);
scene.add(hemiLight);

const sunLight1 = new THREE.DirectionalLight(0xffe6c7, 1.6);
sunLight1.position.set(45, 68, -55);
sunLight1.castShadow = true;
sunLight1.shadow.mapSize.set(1024, 1024);
sunLight1.shadow.camera.near = 10;
sunLight1.shadow.camera.far = 260;
sunLight1.shadow.camera.left = -85;
sunLight1.shadow.camera.right = 85;
sunLight1.shadow.camera.top = 85;
sunLight1.shadow.camera.bottom = -85;
sunLight1.shadow.bias = -0.0005;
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
let activeDNA = dnaEngine.generateNext();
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
    if (child.isMesh && child.material && (child.name || '').toLowerCase().includes('body')) {
      child.material = child.material.clone();
      child.material.color.setHex(paintHex);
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
      hemiLight.intensity = 0.2;
      sunLight1.intensity = 0.2;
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

  world.applyDimensionDNA(dna);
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
  } else if (code === 'KeyH') {
    hudVisible = !hudVisible;
    ui.hud.classList.toggle('hud-hidden', !hudVisible);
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
    const onRoadSurface = Math.abs(carState.laneOffset) <= ROAD_HALF_WIDTH + 0.6;
    const surfaceY = onRoadSurface
      ? roadY + 0.16
      : world.getTerrainY(roadX + carState.laneOffset, carState.z) + 0.16;

    const groundVelY = (surfaceY - carState.prevSurfaceY) / Math.max(dt, 0.001);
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
    carRoot.rotation.set(carState.pitch, carState.yaw, 0, 'YXZ');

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

    // Side-of-screen motion blur + speed lines ramping up with speed and surge during boosts
    const linesAlpha = THREE.MathUtils.clamp((speedKmh - 110) / 90 + (boostAmount / 34) * 0.35, 0, 0.78);
    ui.speedLines.style.opacity = linesAlpha.toFixed(2);

    // 6. Update World, Shadow Light & Suns (with subtle time-of-day micro-drift)
    world.update(carState.z, carRoot.position, camera.position, t, dt);

    const dimEl = world.dimensionElapsed;
    const sunDriftX = Math.sin(dimEl * 0.03) * 45;
    const sunDriftY = Math.cos(dimEl * 0.025) * 18;
    sunDisc1.position.set(carRoot.position.x + 80 + sunDriftX, carRoot.position.y + 68 + sunDriftY, carRoot.position.z - 340);
    sunDisc1.lookAt(camera.position);
    sunDisc2.position.set(carRoot.position.x - 95 - sunDriftX * 0.7, carRoot.position.y + 58 - sunDriftY * 0.6, carRoot.position.z - 330);
    sunDisc2.lookAt(camera.position);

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
