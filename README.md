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
