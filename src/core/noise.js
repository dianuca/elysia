// Seeded randomness and simplex noise, so the forest is the same every visit.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

export function simplex(seed) {
  const r = rng(seed);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  const P = new Uint8Array(512).map((_, i) => p[i & 255]);
  return (x, y) => {
    const s = (x + y) * F2;
    const i = Math.floor(x + s), j = Math.floor(y + s);
    const t = (i + j) * G2;
    const x0 = x - i + t, y0 = y - j + t;
    const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    let n = 0;
    const corner = (dx, dy, g) => {
      const q = 0.5 - dx * dx - dy * dy;
      if (q > 0) n += q * q * q * q * (G[g][0] * dx + G[g][1] * dy);
    };
    const ii = i & 255, jj = j & 255;
    corner(x0, y0, P[ii + P[jj]] & 7);
    corner(x0 - i1 + G2, y0 - j1 + G2, P[ii + i1 + P[jj + j1]] & 7);
    corner(x0 - 1 + 2 * G2, y0 - 1 + 2 * G2, P[ii + 1 + P[jj + 1]] & 7);
    return 60 * n;
  };
}

export function fbm(noise, x, y, octaves = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < octaves; i++) {
    s += a * noise(x, y);
    x = x * 2.03 + 17.1; y = y * 2.03 - 9.4; a *= 0.5;
  }
  return s;
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach towards a target. */
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
