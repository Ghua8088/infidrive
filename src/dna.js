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
      sky = new THREE.Color(0x030408);
      fog = new THREE.Color(0x070912);
      ground.multiplyScalar(0.42);
      road.multiplyScalar(0.5);
    }

    return { baseHue, mood, sky, fog, ground, road, roadLine, accent, sun1, sun2, isDark };
  }

  deriveRadioTag(dna) {
    const { shader, atmosphere, lighting, physics, palette } = dna;
    if (lighting === 'Pitch Black + Car Headlights Only' || shader === 'Glowing Wireframe' || palette.mood === 'Cyberpunk Dark') {
      return 'synthwave';
    }
    if (physics === 'Low-G Moon Float' || atmosphere === 'Deep Starfield Void') {
      return Math.random() < 0.5 ? 'ambient' : 'space';
    }
    if (palette.mood === 'Pastel' || shader === 'Toon/Cel-Shaded') {
      return Math.random() < 0.5 ? 'citypop' : 'lofi';
    }
    if (atmosphere === 'Falling Rain Streaks' || atmosphere === 'Dense Colored Fog') {
      return Math.random() < 0.5 ? 'chillhop' : 'jazz';
    }
    if (lighting === 'Low Golden Sun' || atmosphere === 'Clear Sky' || atmosphere === 'Lush Wind-Swept Grass') {
      return Math.random() < 0.5 ? 'indie' : 'chillout';
    }
    return 'electronic';
  }

  generateNext() {
    const prev = this.history.length > 0 ? this.history[this.history.length - 1] : null;
    let candidate = null;

    for (let attempt = 0; attempt < 80; attempt++) {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      const shader = pick(AXES.shader);
      const mutation = pick(AXES.mutation);
      const terrain = pick(AXES.terrain);
      const physics = pick(AXES.physics);
      const atmosphere = pick(AXES.atmosphere);
      const lighting = pick(AXES.lighting);
      const density = pick(AXES.density);
      const hue = Math.floor(Math.random() * 360);
      const mood = pick(MOOD_RULES);

      if (prev) {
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

      const tooSimilar = this.history.some((h) =>
        h.shader === shader && h.terrain === terrain && h.atmosphere === atmosphere
      );
      if (tooSimilar && attempt < 60) continue;

      candidate = { shader, mutation, terrain, physics, atmosphere, lighting, density, hue, mood };
      break;
    }

    this.counter += Math.floor(17 + Math.random() * 97);
    const palette = this.buildPalette(candidate.hue, candidate.mood, candidate.lighting);
    const dna = {
      id: this.counter,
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

    dna.radioTag = this.deriveRadioTag(dna);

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
