// Pure functions of position: ground height, paths, rivers, zone weights.
// No three.js here, so the layout can be unit-tested in Node.
import { GARDEN, HALF, HIDDEN_PATHS, PATHS, PLACES, RIVER, WATER, place } from '../config.js';
import { clamp, fbm, lerp, simplex, smooth } from '../core/noise.js';

const n1 = simplex(11), n2 = simplex(23), n3 = simplex(57);

function catmull(pts, steps = 9) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t2 + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export const riverLine = catmull(RIVER);
export const pathLines = PATHS.map((p) => catmull(p));
export const hiddenLines = HIDDEN_PATHS.map((p) => catmull(p));

export function lineDistance(line, x, z) {
  let best = 1e9;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
const nearest = (lines, x, z) => lines.reduce((m, l) => Math.min(m, lineDistance(l, x, z)), 1e9);

const P = Object.fromEntries(PLACES.map((p) => [p.id, p]));
const dist = (p, x, z) => Math.hypot(x - p.x, z - p.z);

export function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = 1.7 + fbm(n1, x * 0.012, z * 0.012, 4) * 5.2 + fbm(n2, x * 0.05, z * 0.05, 3) * 0.9;
  h = Math.max(h, 0.1 + 0.25 * h);
  h += smooth(34, 10, dist(P.woods, x, z)) * Math.abs(n2(x * 0.045, z * 0.045)) * 2.2;
  // the meadow is a shallow bowl with the Heart Tree on a knoll
  h = lerp(h, 0.9 + fbm(n2, x * 0.07, z * 0.07, 2) * 0.5, smooth(33, 14, r));
  h += 1.5 * Math.exp(-(r * r) / 70);
  h = lerp(h, 0.55 + n2(x * 0.12, z * 0.12) * 0.22, smooth(31, 21, dist(P.caverns, x, z)));
  h = lerp(h, 3.1 + n2(x * 0.1, z * 0.1) * 0.08, smooth(30, 16, dist(P.sanctuary, x, z)));
  h = lerp(h, 10.4 + n2(x * 0.09, z * 0.09) * 0.35, smooth(33, 18, dist(P.celestial, x, z)));
  h = lerp(h, 1.15, smooth(GARDEN.r + 5, GARDEN.r, Math.hypot(x - GARDEN.x, z - GARDEN.z)));
  // hills close the horizon
  h += smooth(102, 134, r) * 27 * (0.75 + 0.6 * fbm(n3, x * 0.018, z * 0.018, 4));
  // water carves last: the falls' lake, the cavern pool, the river
  const lake = dist(P.falls, x, z) + n2(x * 0.06, z * 0.06) * 3;
  h = lerp(h, -4.6, smooth(23, 10, lake));
  h = lerp(h, -3.0, smooth(7.5, 3.2, Math.hypot(x - P.caverns.x - 8, z - P.caverns.z + 6) + n2(x * 0.2, z * 0.2)));
  const rd = lineDistance(riverLine, x, z) + n2(x * 0.08, z * 0.08) * 1.4;
  h = lerp(h, Math.min(h, -2.5), smooth(9, 2.2, rd));
  return h;
}

/** Bakes the whole layout into grids the CPU and GPU both read. */
export function bakeLayout(size = 260) {
  const n = size + 1;
  const height = new Float32Array(n * n);
  const mask = new Uint8Array(n * n * 4); // grass, path, hidden path, rockiness
  const zones = new Uint8Array(n * n * 4); // woods, caverns, sanctuary, celestial
  const at = (i) => (i / size) * 2 * HALF - HALF;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = rawHeight(at(i), at(j));
  const H = (i, j) => height[clamp(j, 0, size) * n + clamp(i, 0, size)];
  const step = (2 * HALF) / size;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = at(i), z = at(j), k = (j * n + i) * 4, h = height[j * n + i];
      const slope = Math.hypot(H(i + 1, j) - H(i - 1, j), H(i, j + 1) - H(i, j - 1)) / (2 * step);
      const wob = n2(x * 0.22, z * 0.22) * 0.55;
      let path = smooth(2.5, 1.0, nearest(pathLines, x, z) + wob);
      const garden = smooth(GARDEN.r, GARDEN.r - 1.4, Math.hypot(x - GARDEN.x, z - GARDEN.z) + wob * 0.5);
      const hidden = smooth(1.9, 0.7, nearest(hiddenLines, x, z) + wob);
      const cave = smooth(24, 20, dist(P.caverns, x, z));
      const court = smooth(8.5, 7, dist(P.sanctuary, x, z));
      const rock = smooth(0.55, 0.95, slope);
      const wet = smooth(WATER + 0.12, WATER + 0.75, h);
      const heart = smooth(2.6, 4.2, Math.hypot(x, z));
      const patch = 0.72 + 0.4 * fbm(n3, x * 0.06, z * 0.06, 2);
      const grass = clamp((1 - path * 0.96) * (1 - rock) * wet * (1 - cave * 0.9) * (1 - court) * (1 - garden * 0.62) * heart * patch * smooth(126, 116, Math.hypot(x, z)));
      path = Math.max(path, garden * 0.47, court * 0.5);
      mask.set([grass * 255, path * 255, hidden * 255, Math.max(rock, cave * 0.75, court * 0.6) * 255], k);
      const w = (id, a, b) => smooth(a, b, dist(P[id], x, z) + wob * 4) * 255;
      zones.set([w('woods', 42, 22), w('caverns', 34, 22), w('sanctuary', 32, 18), w('celestial', 32, 18)], k);
    }
  }
  const sample = (x, z) => {
    const u = clamp((x + HALF) / step, 0, size - 1e-4), v = clamp((z + HALF) / step, 0, size - 1e-4);
    const i = u | 0, j = v | 0, a = u - i, b = v - j;
    return lerp(lerp(H(i, j), H(i + 1, j), a), lerp(H(i, j + 1), H(i + 1, j + 1), a), b);
  };
  const read = (arr, c) => (x, z) => arr[(clamp(Math.round((z + HALF) / step), 0, size) * n + clamp(Math.round((x + HALF) / step), 0, size)) * 4 + c] / 255;
  return {
    n, size, step, height, mask, zones, ground: sample,
    slope: (x, z) => Math.hypot(sample(x + 0.8, z) - sample(x - 0.8, z), sample(x, z + 0.8) - sample(x, z - 0.8)) / 1.6,
    grass: read(mask, 0), path: read(mask, 1), hidden: read(mask, 2),
    woods: read(zones, 0), caverns: read(zones, 1), sanctuary: read(zones, 2), celestial: read(zones, 3),
  };
}

/** Is a point under the cavern's roof? 0 outside, 1 deep inside. */
export function insideCavern(x, z) {
  const c = place('caverns');
  return smooth(24, 17, Math.hypot(x - c.x, z - c.z));
}
