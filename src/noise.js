// Fast deterministic 2D Gradient Noise + fBm for procedural terrain

export class Noise2D {
  constructor(seed = 1337) {
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = seed >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  lerp(a, b, t) {
    return a + t * (b - a);
  }

  grad(hash, x, y) {
    const h = hash & 7;
    const u = h < 4 ? x : y;
    const v = h < 4 ? y : x;
    return ((h & 1) ? -u : u) + ((h & 2) ? -2.0 * v : 2.0 * v);
  }

  sample(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = this.fade(xf);
    const v = this.fade(yf);

    const aa = this.perm[this.perm[X] + Y];
    const ab = this.perm[this.perm[X] + Y + 1];
    const ba = this.perm[this.perm[X + 1] + Y];
    const bb = this.perm[this.perm[X + 1] + Y + 1];

    const x1 = this.lerp(this.grad(aa, xf, yf), this.grad(ba, xf - 1, yf), u);
    const x2 = this.lerp(this.grad(ab, xf, yf - 1), this.grad(bb, xf - 1, yf - 1), u);
    return this.lerp(x1, x2, v) * 0.45;
  }

  fbm(x, y, octaves = 3) {
    let val = 0;
    let amp = 0.55;
    let freq = 1.0;
    for (let i = 0; i < octaves; i++) {
      val += this.sample(x * freq, y * freq) * amp;
      freq *= 2.05;
      amp *= 0.48;
    }
    return val;
  }

  // Ridged multifractal noise [0..~1] for natural mountain ridges & canyon rims
  ridged(x, y, octaves = 4) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1.0;
    let weight = 1.0;
    for (let i = 0; i < octaves; i++) {
      let n = 1.0 - Math.abs(this.sample(x * freq, y * freq) * 2.2);
      n = Math.max(0, n);
      n = n * n * weight;
      weight = Math.min(1.0, Math.max(0.0, n * 1.6));
      sum += n * amp;
      freq *= 2.12;
      amp *= 0.5;
    }
    return sum;
  }

  // Soft billow noise [0..~1] for dunes and rolling meadows
  billow(x, y, octaves = 3) {
    let sum = 0;
    let amp = 0.55;
    let freq = 1.0;
    for (let i = 0; i < octaves; i++) {
      sum += Math.abs(this.sample(x * freq, y * freq) * 1.8) * amp;
      freq *= 2.03;
      amp *= 0.48;
    }
    return sum;
  }

  // Domain-warped fBm for organic, non-repetitive hills and valleys
  warpedFbm(x, y, octaves = 4) {
    const qx = this.fbm(x + 1.7, y + 9.2, 2) * 1.45;
    const qy = this.fbm(x + 8.3, y + 2.8, 2) * 1.45;
    return this.fbm(x + qx, y + qy, octaves);
  }
}

export const worldNoise = new Noise2D(4242);
