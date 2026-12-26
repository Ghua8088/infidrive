import * as THREE from 'three';

export const AXES = {
  shader: [
    'Toon/Cel-Shaded',
    'Glowing Wireframe',
    'Wet Reflective Chrome',
    'Liquid Vertex-Wobble',
    'Thermal/Acid Emissive',
    'Flat Low-Poly'
  ],
  mutation: [
    'Normal',
    'Towering Monoliths',
    'Slow-Orbiting/Floating',
    'Tilted/Shattered',
    'Giant Macro Scale'
  ],
  terrain: [
    'Rolling Hills',
    'Endless Salt-Flat',
    'Steep Canyon Walls',
    'Floating Broken Sky-Bridge',
    'Floating Skyway',
    'Banked Winding Curves'
  ],
  physics: [
    'Smooth Cruiser',
    'Low-G Moon Float',
    'Slippery Drift-Ice',
    'Hyper-Cruise'
  ],
  atmosphere: [
    'Clear Sky',
    'Lush Wind-Swept Grass',
    'Dense Colored Fog',
    'Falling Rain Streaks',
    'Rising Embers/Sparks',
    'Deep Starfield Void',
    'Drifting Snow/Ash'
  ],
  lighting: [
    'Low Golden Sun',
    'Dual Colored Suns',
    'Pitch Black + Car Headlights Only',
    'Neon Horizon Glow',
    'Soft Overcast Diffused'
  ],
  density: [
    'Sparse',
    'Balanced',
    'Dense'
  ]
};

const PERSONALITIES = {
  sky_archipelago: {
    terrain: ['Floating Skyway', 'Floating Broken Sky-Bridge'],
    mutation: ['Slow-Orbiting/Floating', 'Giant Macro Scale'],
    physics: ['Low-G Moon Float', 'Smooth Cruiser'],
    atmosphere: ['Clear Sky', 'Lush Wind-Swept Grass', 'Dense Colored Fog', 'Deep Starfield Void'],
    mood: ['Pastel', 'Warm Sunset', 'Cyberpunk Dark']
  },
  monumental: {
    terrain: ['Steep Canyon Walls', 'Endless Salt-Flat', 'Rolling Hills'],
    mutation: ['Towering Monoliths', 'Giant Macro Scale'],
    lighting: ['Low Golden Sun', 'Dual Colored Suns', 'Soft Overcast Diffused'],
    density: ['Balanced', 'Dense'],
    mood: ['Warm Sunset', 'Monochrome + 1 Neon Accent', 'Pastel']
  },
  kinetic: {
    terrain: ['Banked Winding Curves', 'Floating Skyway'],
    shader: ['Wet Reflective Chrome', 'Glowing Wireframe', 'Thermal/Acid Emissive'],
    physics: ['Hyper-Cruise', 'Slippery Drift-Ice'],
    lighting: ['Neon Horizon Glow', 'Pitch Black + Car Headlights Only'],
    mood: ['Cyberpunk Dark', 'Acid Inverted']
  },
  ethereal: {
    terrain: ['Rolling Hills', 'Floating Skyway', 'Endless Salt-Flat'],
    shader: ['Toon/Cel-Shaded', 'Liquid Vertex-Wobble', 'Wet Reflective Chrome'],
    atmosphere: ['Lush Wind-Swept Grass', 'Drifting Snow/Ash', 'Dense Colored Fog'],
    lighting: ['Soft Overcast Diffused', 'Dual Colored Suns', 'Low Golden Sun'],
    mood: ['Pastel', 'Warm Sunset']
  },
  liminal: {
    terrain: ['Endless Salt-Flat', 'Floating Broken Sky-Bridge'],
    shader: ['Flat Low-Poly', 'Glowing Wireframe', 'Wet Reflective Chrome'],
    atmosphere: ['Dense Colored Fog', 'Deep Starfield Void', 'Drifting Snow/Ash'],
    density: ['Sparse'],
    mood: ['Monochrome + 1 Neon Accent', 'Cyberpunk Dark', 'Pastel']
  },
  volcanic: {
    terrain: ['Steep Canyon Walls', 'Floating Broken Sky-Bridge'],
    shader: ['Thermal/Acid Emissive', 'Flat Low-Poly', 'Liquid Vertex-Wobble'],
    mutation: ['Tilted/Shattered', 'Towering Monoliths'],
    atmosphere: ['Rising Embers/Sparks', 'Dense Colored Fog'],
    lighting: ['Dual Colored Suns', 'Low Golden Sun', 'Neon Horizon Glow'],
    mood: ['Acid Inverted', 'Cyberpunk Dark', 'Warm Sunset']
  }
};

export const MOOD_RULES = [
  'Pastel',
  'Cyberpunk Dark',
  'Monochrome + 1 Neon Accent',
  'Warm Sunset',
  'Acid Inverted'
];

const SHORT_LABELS = {
  shader: {
    'Toon/Cel-Shaded': 'Cel',
    'Glowing Wireframe': 'Wireframe',
    'Wet Reflective Chrome': 'Chrome',
    'Liquid Vertex-Wobble': 'Liquid',
    'Thermal/Acid Emissive': 'Acid',
    'Flat Low-Poly': 'Low-Poly'
  },
  mutation: {
    'Normal': 'Classic',
    'Towering Monoliths': 'Monolith',
    'Slow-Orbiting/Floating': 'Orbital',
    'Tilted/Shattered': 'Shattered',
    'Giant Macro Scale': 'Macro'
  },
  terrain: {
    'Rolling Hills': 'Hills',
    'Endless Salt-Flat': 'Salt-Flat',
    'Steep Canyon Walls': 'Canyon',
    'Floating Broken Sky-Bridge': 'Sky-Bridge',
    'Floating Skyway': 'Skyway',
    'Banked Winding Curves': 'Serpentine'
  },
  physics: {
    'Smooth Cruiser': 'Cruiser',
    'Low-G Moon Float': 'Low-G',
    'Slippery Drift-Ice': 'Drift-Ice',
    'Hyper-Cruise': 'Hyper'
  },
  atmosphere: {
    'Clear Sky': 'Clear',
    'Lush Wind-Swept Grass': 'Grass',
    'Dense Colored Fog': 'Fog',
    'Falling Rain Streaks': 'Rain',
    'Rising Embers/Sparks': 'Embers',
    'Deep Starfield Void': 'Void',
    'Drifting Snow/Ash': 'Snow'
  },
  lighting: {
    'Low Golden Sun': 'Golden',
    'Dual Colored Suns': 'Twin-Sun',
    'Pitch Black + Car Headlights Only': 'Midnight',
    'Neon Horizon Glow': 'Neon',
    'Soft Overcast Diffused': 'Overcast'
  }
};

function hslToColor(h, s, l) {
  const c = new THREE.Color();
  c.setHSL(((h % 360) + 360) % 360 / 360, THREE.MathUtils.clamp(s, 0, 1), THREE.MathUtils.clamp(l, 0, 1));
  return c;
}

function circularHueDist(h1, h2) {
  const d = Math.abs(h1 - h2) % 360;
  return Math.min(d, 360 - d);
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class DimensionDNAEngine {
  constructor() {
    this.history = [];
    this.counter = 100;
  }

  buildPalette(baseHue, mood, lighting) {
    const compHue = (baseHue + 180) % 360;
    const triHue1 = (baseHue + 120) % 360;
    const triHue2 = (baseHue + 240) % 360;
    const anaHue = (baseHue + 30) % 360;

    let sky, fog, ground, road, roadLine, accent, sun1, sun2, isDark = false;

    switch (mood) {
      case 'Pastel':
        sky = hslToColor(baseHue, 0.52, 0.56);
        fog = hslToColor(anaHue, 0.46, 0.62);
        ground = hslToColor(triHue1, 0.38, 0.40);
        road = hslToColor(baseHue, 0.14, 0.15);
        roadLine = hslToColor(compHue, 0.85, 0.72);
        accent = hslToColor(compHue, 0.68, 0.52);
        sun1 = hslToColor(anaHue, 0.88, 0.78);
        sun2 = hslToColor(triHue2, 0.8, 0.72);
        break;

      case 'Cyberpunk Dark':
        isDark = true;
        sky = hslToColor(baseHue, 0.62, 0.08);
        fog = hslToColor(anaHue, 0.58, 0.14);
        ground = hslToColor(baseHue, 0.38, 0.14);
        road = hslToColor(baseHue, 0.2, 0.07);
        roadLine = hslToColor(compHue, 1.0, 0.64);
        accent = hslToColor(compHue, 0.95, 0.52);
        sun1 = hslToColor(compHue, 1.0, 0.64);
        sun2 = hslToColor(triHue1, 1.0, 0.58);
        break;

      case 'Monochrome + 1 Neon Accent':
        isDark = true;
        sky = hslToColor(baseHue, 0.08, 0.12);
        fog = hslToColor(baseHue, 0.08, 0.18);
        ground = hslToColor(baseHue, 0.06, 0.22);
        road = hslToColor(baseHue, 0.04, 0.08);
        roadLine = hslToColor(compHue, 1.0, 0.62);
        accent = hslToColor(compHue, 0.95, 0.55);
        sun1 = hslToColor(baseHue, 0.12, 0.88);
        sun2 = hslToColor(compHue, 1.0, 0.64);
        break;

      case 'Warm Sunset':
        sky = hslToColor(baseHue, 0.65, 0.46);
        fog = hslToColor(anaHue, 0.62, 0.56);
        ground = hslToColor(triHue2, 0.42, 0.26);
        road = hslToColor(baseHue, 0.18, 0.12);
        roadLine = hslToColor(anaHue, 0.95, 0.78);
        accent = hslToColor(compHue, 0.75, 0.52);
        sun1 = hslToColor(anaHue, 1.0, 0.75);
        sun2 = hslToColor(triHue1, 0.9, 0.68);
        break;

      case 'Acid Inverted':
        isDark = true;
        sky = hslToColor(compHue, 0.72, 0.18);
        fog = hslToColor(triHue1, 0.65, 0.24);
        ground = hslToColor(baseHue, 0.65, 0.32);
        road = hslToColor(triHue2, 0.45, 0.1);
        roadLine = hslToColor(baseHue, 1.0, 0.72);
        accent = hslToColor(triHue1, 0.9, 0.56);
        sun1 = hslToColor(baseHue, 1.0, 0.68);
        sun2 = hslToColor(compHue, 1.0, 0.68);
        break;
    }

    if (lighting === 'Pitch Black + Car Headlights Only') {
      isDark = true;
      sky = hslToColor(baseHue, 0.35, 0.11);
      fog = hslToColor(anaHue, 0.32, 0.15);
      ground = hslToColor(baseHue, 0.25, 0.18);
      road = hslToColor(baseHue, 0.15, 0.09);
    }

    // Enforce minimum brightness floor so dark/Sky-Bridge worlds never turn pure black
    if (isDark) {
      const tmpHSL = {};
      ground.getHSL(tmpHSL);
      if (tmpHSL.l < 0.17) ground.setHSL(tmpHSL.h, tmpHSL.s, 0.17);
      sky.getHSL(tmpHSL);
      if (tmpHSL.l < 0.10) sky.setHSL(tmpHSL.h, tmpHSL.s, 0.10);
      fog.getHSL(tmpHSL);
      if (tmpHSL.l < 0.13) fog.setHSL(tmpHSL.h, tmpHSL.s, 0.13);
    }

    return { baseHue, mood, sky, fog, ground, road, roadLine, accent, sun1, sun2, isDark };
  }

  deriveRadioTag(dna, rng = Math.random) {
    const { shader, atmosphere, lighting, physics, palette } = dna;
    if (lighting === 'Pitch Black + Car Headlights Only' || shader === 'Glowing Wireframe' || palette.mood === 'Cyberpunk Dark') {
      return 'synthwave';
    }
    if (physics === 'Low-G Moon Float' || atmosphere === 'Deep Starfield Void') {
      return rng() < 0.5 ? 'ambient' : 'space';
    }
    if (palette.mood === 'Pastel' || shader === 'Toon/Cel-Shaded') {
      return rng() < 0.5 ? 'citypop' : 'lofi';
    }
    if (atmosphere === 'Falling Rain Streaks' || atmosphere === 'Dense Colored Fog') {
      return rng() < 0.5 ? 'chillhop' : 'jazz';
    }
    if (lighting === 'Low Golden Sun' || atmosphere === 'Clear Sky' || atmosphere === 'Lush Wind-Swept Grass') {
      return rng() < 0.5 ? 'indie' : 'chillout';
    }
    return 'electronic';
  }

  generateNext(forcedSeed = null) {
    const seed = forcedSeed !== null
      ? (Number(forcedSeed) >>> 0)
      : (Math.floor(Math.random() * 900000) + 100000);
    const rng = seededRng(seed);
    const prev = this.history.length > 0 ? this.history[this.history.length - 1] : null;
    const personalityKeys = Object.keys(PERSONALITIES);
    const availablePersonalities = prev && forcedSeed === null
      ? personalityKeys.filter((k) => k !== prev.personality)
      : personalityKeys;
    const personality = availablePersonalities[Math.floor(rng() * availablePersonalities.length)];
    const profile = PERSONALITIES[personality];

    const pickBiased = (axis, fallbackArr) => {
      const preferred = profile[axis];
      if (preferred && preferred.length > 0 && rng() < 0.72) {
        return preferred[Math.floor(rng() * preferred.length)];
      }
      return fallbackArr[Math.floor(rng() * fallbackArr.length)];
    };

    let candidate = null;
    let fallbackCandidate = null;

    for (let attempt = 0; attempt < 80; attempt++) {
      const shader = pickBiased('shader', AXES.shader);
      const mutation = pickBiased('mutation', AXES.mutation);
      const terrain = pickBiased('terrain', AXES.terrain);
      const physics = pickBiased('physics', AXES.physics);
      const atmosphere = pickBiased('atmosphere', AXES.atmosphere);
      const lighting = pickBiased('lighting', AXES.lighting);
      const density = pickBiased('density', AXES.density);
      const hue = Math.floor(rng() * 360);
      const mood = pickBiased('mood', MOOD_RULES);

      fallbackCandidate = { shader, mutation, terrain, physics, atmosphere, lighting, density, hue, mood };

      if (prev && forcedSeed === null) {
        let diffCount = 0;
        if (shader !== prev.shader) diffCount++;
        if (mutation !== prev.mutation) diffCount++;
        if (terrain !== prev.terrain) diffCount++;
        if (physics !== prev.physics) diffCount++;
        if (atmosphere !== prev.atmosphere) diffCount++;
        if (lighting !== prev.lighting) diffCount++;
        if (density !== prev.density) diffCount++;

        if (diffCount < 4) continue;
        if (circularHueDist(hue, prev.palette.baseHue) < 90) continue;
      }

      const tooSimilar = forcedSeed === null && this.history.some((h) =>
        h.shader === shader && h.terrain === terrain && h.atmosphere === atmosphere
      );
      if (tooSimilar && attempt < 60) continue;

      candidate = fallbackCandidate;
      break;
    }

    if (!candidate) candidate = fallbackCandidate;

    this.counter += Math.floor(17 + rng() * 97);
    const palette = this.buildPalette(candidate.hue, candidate.mood, candidate.lighting);
    const dna = {
      id: this.counter,
      seed,
      personality,
      shader: candidate.shader,
      mutation: candidate.mutation,
      terrain: candidate.terrain,
      physics: candidate.physics,
      atmosphere: candidate.atmosphere,
      lighting: candidate.lighting,
      density: candidate.density,
      palette,
      radioTag: '',
      title: '',
      shortPill: ''
    };

    dna.radioTag = this.deriveRadioTag(dna, rng);

    const adj1 = SHORT_LABELS.mutation[dna.mutation] === 'Classic'
      ? SHORT_LABELS.physics[dna.physics]
      : SHORT_LABELS.mutation[dna.mutation];
    const adj2 = SHORT_LABELS.shader[dna.shader];
    const noun = SHORT_LABELS.terrain[dna.terrain];
    dna.title = `${adj1} ${adj2} ${noun}`;

    dna.shortPill = [
      dna.density,
      SHORT_LABELS.physics[dna.physics],
      SHORT_LABELS.shader[dna.shader],
      SHORT_LABELS.atmosphere[dna.atmosphere]
    ].join(' • ');

    this.history.push(dna);
    if (this.history.length > 4) this.history.shift();
    return dna;
  }
}
