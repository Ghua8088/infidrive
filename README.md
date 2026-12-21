# INFIDRIVE // Endless Multiverse Highway

A Three.js endless driver: warp between procedurally-generated dimensions,
drift through neon highways, and let the multiverse radio pick the tempo.

## Play

Serve the folder statically (ES modules + import map) and open `index.html`:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Press **SPACE** (or tap) to warp in.

## Controls

| Key | Action |
| --- | --- |
| W A S D / Arrows | Drive & steer |
| Shift | Drift |
| F | Nitro (earned, see below) |
| Space | Dimension warp |
| E | Autodrive |
| C | Camera mode |
| [ ] | Radio station |
| M | Mute |
| H | Toggle HUD |
| P / Esc | Pause |
| R | Restart run |
| Q | Graphics quality (High / Med / Low) |

Touch controls appear automatically on coarse-pointer devices.

## Game loop

- **Score** grows with distance and speed; best score persists in `localStorage`.
- **Near misses** (threading past oncoming traffic), sustained **drifts**,
  **boost gates**, and **dimension warps** build your **combo multiplier**
  (up to x8). The combo decays after 4.5s without a scoring event.
- **Nitro** is earned by drifting, near misses, gates, and warps — spend it
  with **F** for a boost.
- **Crashes** are forgiving: you lose speed, combo, and some nitro, but the
  drive never ends. This is still a vibe-drive, now with stakes.

## Graphics

- Post chain: HDR bloom (emissive curbs, lane lines, portal, taillights)
  into a cinematic grade pass — vignette, film grain, speed/warp chromatic
  aberration, and a per-dimension accent tint + saturation/exposure.
- Image-based lighting (PMREM room environment) for clearcoat car paint,
  chrome, and wet-road reflections; rain/drift-ice dimensions get a glossy
  low-roughness road.
- Sky shader: accent horizon glow band, procedural twinkling starfield in
  dark/void dimensions, dithering against banding. Suns get additive halos.
- Dark dimensions get a real headlight spotlight + volumetric cone,
  accent underglow pool, nitro exhaust flames, and 3D speed streaks.
- **Q** cycles quality: High (2x pixel ratio, bloom, 2048 shadows, grain),
  Med (1.5x, softer bloom, 1024 shadows), Low (1x, no bloom/shadows/grain).
  Defaults to Med on touch devices; choice persists in `localStorage`.

## Roadside variety & biomes

The roadside is procedurally generated so long chill drives don't repeat:

- **Spectacles** (`src/spectacles.js`): 18 abstract forms (ring stacks,
  helixes, crystal clusters, lantern trees, wave ribs, floating shards…)
  × 5 finishes (matte / emissive / chrome / glass / wireframe) × dimension
  palette roles × continuous scale/tilt/count/animation variation, seeded
  per chunk. An anti-repetition window avoids recently-seen forms (legacy
  assets included), and ~1 in 9 chunks rolls a rare event — giant ring,
  floating island, pillar forest, ringed planet, twin arches.
- **Biomes** (`src/landscape.js`): every dimension rolls a landscape —
  grassland, sakura, desert, crystal, void, snowfield, ember, or neon —
  biased by its DNA, so warp changes the whole biome: terrain gradient
  vertex colours, instanced stylized trees (blob / pine / sakura /
  crystal canopies with per-instance colours), wind-sway grass shader,
  flower & light-dot fields, hills and far ridge silhouettes, anime
  gradient banding in the sky, and drifting petals/pollen where it fits.
- Dimension DNA biases both systems (wireframe worlds get wire rings and
  helixes, toon/pastel worlds lean sakura, pitch-black worlds glow), and
  the previous biome is penalised so consecutive warps change scenery.
- Performance: shared unit geometries, a per-dimension material pool, and
  instancing throughout (a handful of landscape draw calls per chunk).
  **Q** quality also scales roadside density (High 100% / Med 75% / Low 50%).
