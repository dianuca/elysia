// Plants the forest. Every species has a rule that says how much it likes a
// spot; candidates are thrown at the map and kept when they fit. Instances
// are grouped into sectors so whole groves can be culled at once.
import * as THREE from 'three';
import { GARDEN, HALF, WATER, WOUNDS, place } from '../config.js';
import { rng, smooth } from '../core/noise.js';
import { lineDistance } from './layout.js';
import { barkMaterial, crystalMaterial, flowerMaterial, leafMaterial, stoneMaterial } from './materials.js';

const SECTOR = 44;
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), M = new THREE.Matrix4();

const small = [];
/** Undergrowth far beyond the fog line is not worth drawing. */
export function cullFlora(cam) {
  for (const m of small) m.visible = m.boundingSphere.center.distanceTo(cam) < m.userData.reach + m.boundingSphere.radius;
}

export function instances(scene, parts, spots, { cast = true, receive = true, bound = 9, reach = 0, sector = reach ? 30 : SECTOR } = {}) {
  const cells = new Map();
  for (const s of spots) {
    const k = `${Math.floor((s.x + HALF) / sector)},${Math.floor((s.z + HALF) / sector)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(s);
  }
  const out = [];
  for (const list of cells.values()) {
    for (const [geometry, material] of parts) {
      const m = new THREE.InstancedMesh(geometry, material, list.length);
      const box = new THREE.Box3();
      list.forEach((s, i) => {
        M.compose(V.set(s.x, s.y, s.z), Q.setFromEuler(E.set(s.tx || 0, s.ry || 0, s.tz || 0)), S.setScalar(s.s || 1));
        m.setMatrixAt(i, M);
        box.expandByPoint(V);
      });
      m.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      m.boundingSphere.radius += bound * Math.max(...list.map((s) => s.s || 1));
      m.castShadow = cast; m.receiveShadow = receive;
      m.customDepthMaterial = material.userData.shadow;
      m.matrixAutoUpdate = false;
      if (reach) { m.userData.reach = reach; small.push(m); }
      scene.add(m);
      out.push(m);
    }
  }
  return out;
}

export function plantForest(scene, layout, geo, density) {
  const r = rng(2024);
  const { ground, slope, path, woods, caverns, sanctuary, celestial } = layout;
  const D = (id, x, z) => Math.hypot(x - place(id).x, z - place(id).z);
  const grid = new Map();
  const key = (x, z) => `${Math.floor(x / 5)},${Math.floor(z / 5)}`;
  const crowded = (x, z, d) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const p of grid.get(key(x + i * 5, z + j * 5)) || []) if (Math.hypot(p[0] - x, p[1] - z) < Math.min(d, p[2])) return true;
    }
    return false;
  };
  const claim = (x, z, d) => { const k = key(x, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z, d]); };
  const open = (x, z) => Math.hypot(x, z) > 15 && path(x, z) < 0.18 && ground(x, z) > WATER + 0.55 && slope(x, z) < 0.85
    && Math.hypot(x - GARDEN.x, z - GARDEN.z) > GARDEN.r + 4 && D('caverns', x, z) > 27 && D('sanctuary', x, z) > 16.5 && D('celestial', x, z) > 9
    && Math.hypot(x, z) < 124;
  const spots = { elder: [], whisper: [], willow: [], spire: [], blossom: [], mooncap: [] };
  const roll = (weights) => {
    let t = r() * Object.values(weights).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(weights)) if ((t -= w) <= 0) return k;
    return 'elder';
  };
  const tries = 5200;
  for (let i = 0; i < tries; i++) {
    const x = (r() * 2 - 1) * 124, z = (r() * 2 - 1) * 124;
    if (!open(x, z)) continue;
    const w = woods(x, z), c = celestial(x, z), sa = sanctuary(x, z), h = ground(x, z), rad = Math.hypot(x, z);
    const wet = smooth(3.0, 0.2, h) * smooth(WATER + 0.3, WATER + 0.9, h);
    let like = 0.13 + w * 0.85 + smooth(94, 112, rad) * 0.55;
    like *= rad < 36 ? smooth(15, 36, rad) * 0.55 : 1;
    like *= 1 - c * 0.72;
    if (WOUNDS.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 0.9)) like *= 0.15;
    if (r() > like) continue;
    const kind = roll({
      elder: 0.55 + w * 0.6, whisper: 0.45 + w * 0.6 + c * 0.8, willow: wet * 1.1,
      spire: 0.15 + smooth(6, 14, h) * 2.4 + smooth(70, 105, rad) * 0.9 + (D('falls', x, z) < 42 ? 0.7 : 0),
      blossom: (rad < 48 ? 0.75 : 0.08) + sa * 0.7 + c * 1.1, mooncap: w * 0.42 + (D('caverns', x, z) < 40 ? 0.5 : 0),
    });
    const gap = { elder: 6.2, whisper: 3.9, willow: 7, spire: 4.6, blossom: 5.2, mooncap: 4.6 }[kind] * (1 - w * 0.12);
    if (crowded(x, z, gap)) continue;
    claim(x, z, gap);
    spots[kind].push({ x, z, y: h - 0.15 - slope(x, z) * 0.3, ry: r() * 6.28, s: (kind === 'spire' ? 0.7 + r() * 0.65 : 0.78 + r() * 0.5), tx: (r() - 0.5) * 0.08, tz: (r() - 0.5) * 0.08 });
  }
  for (const [k, list] of Object.entries(spots)) {
    const parts = [[geo[`${k}_wood`], barkMaterial(k)]];
    if (geo[`${k}_leaf`]) parts.push([geo[`${k}_leaf`], leafMaterial(k)]);
    instances(scene, parts, list, { bound: 14 });
    if (geo[`${k}_vine`]) {
      const near = list.filter(() => r() < 0.55);
      instances(scene, [[geo[`${k}_vine`], barkMaterial('vine', { climb: true })], [geo[`${k}_ivy`], leafMaterial('ivy', { map: 'uBits', climb: true, card: 0 })]], near, { cast: false, bound: 10 });
    }
  }

  // Undergrowth
  const scatter = (n, like, make, clump = 0) => {
    const list = [];
    for (let i = 0; i < n * density; i++) {
      const x = (r() * 2 - 1) * 112, z = (r() * 2 - 1) * 112;
      const p = like(x, z);
      if (p <= 0 || r() > p) continue;
      list.push({ x, z, y: ground(x, z) - 0.03, ry: r() * 6.28, ...make(x, z) });
      for (let j = Math.floor(r() * clump); j > 0; j--) {
        const a = r() * 6.28, d = 0.35 + r() * 1.5, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d;
        if (soft(X, Z)) list.push({ x: X, z: Z, y: ground(X, Z) - 0.03, ry: r() * 6.28, ...make(X, Z) });
      }
    }
    return list;
  };
  const soft = (x, z) => (path(x, z) < 0.3 && ground(x, z) > WATER + 0.35 && slope(x, z) < 0.7 && Math.hypot(x, z) > 4.6 && Math.hypot(x - GARDEN.x, z - GARDEN.z) > GARDEN.r + 0.6 && D('caverns', x, z) > 24 && D('sanctuary', x, z) > 7 ? 1 : 0);
  const near = (x, z) => smooth(46, 12, Math.hypot(x, z));
  const drift = (x, z, f) => smooth(0.1, 0.75, 0.5 + 0.5 * Math.sin(x * f + Math.cos(z * f * 1.3) * 2) * Math.cos(z * f * 0.9));
  const sz = (a, b) => () => ({ s: a + r() * b });
  const flower = (kind, list, o) => instances(scene, [[geo[kind], flowerMaterial(kind, o)]], list, { cast: false, bound: 2, reach: { starmoss: 44, lilypad: 70, reed: 70 }[kind] || 52 });
  flower('starmoss', scatter(15000, (x, z) => soft(x, z) * drift(x, z, 0.16) * (0.25 + near(x, z) * 0.7 + celestial(x, z) * 0.5 - woods(x, z) * 0.15), sz(1.0, 1.0), 9));
  flower('moonbell', scatter(5200, (x, z) => soft(x, z) * drift(x + 40, z, 0.12) * (0.1 + woods(x, z) * 0.5 + near(x, z) * 0.25 + celestial(x, z) * 0.4), sz(0.6, 0.6), 5));
  flower('sunwhorl', scatter(5200, (x, z) => soft(x, z) * drift(x, z + 30, 0.13) * (0.12 + near(x, z) * 0.5 + sanctuary(x, z) * 0.4), sz(0.6, 0.6), 5));
  flower('frostlily', scatter(5000, (x, z) => soft(x, z) * drift(x + 9, z + 70, 0.14) * (0.25 + near(x, z) * 0.4), sz(0.7, 0.7), 6));
  flower('glasscap', [
    ...scatter(5200, (x, z) => soft(x, z) * (0.05 + woods(x, z) * 0.55), sz(0.7, 1.3)),
    ...scatter(5200, (x, z) => (D('caverns', x, z) < 18.5 && ground(x, z) > WATER + 0.3 && path(x, z) < 0.4 ? 0.6 : 0), sz(0.8, 1.7)),
  ], { flex: 0.12 });
  instances(scene, [[geo.fern, leafMaterial('fern', { map: 'uBits', flex: 0.6, touch: 1.2, card: 0 })]], scatter(6500, (x, z) => soft(x, z) * (0.05 + woods(x, z) * 0.6 + sanctuary(x, z) * 0.18), sz(0.7, 0.9), 3), { cast: false, bound: 2, reach: 60 });
  instances(scene, [[geo.bush, leafMaterial('bush', { flex: 0.22, touch: 0.5 })]], scatter(1900, (x, z) => soft(x, z) * (Math.hypot(x, z) > 20 ? 0.32 + woods(x, z) * 0.2 : 0), sz(0.7, 0.9)), { bound: 2, reach: 85 });
  const bank = (x, z) => { const h = ground(x, z); return h > WATER - 0.75 && h < WATER + 0.3 && D('caverns', x, z) > 20 ? 1 : 0; };
  flower('reed', scatter(16000, (x, z) => bank(x, z) * drift(x, z, 0.2) * 0.8, sz(0.7, 0.6)), { flex: 0.4 });
  const pads = scatter(7000, (x, z) => { const h = ground(x, z); return h < WATER - 0.7 && h > WATER - 2.6 && D('falls', x, z) > 12 && D('caverns', x, z) > 20 ? drift(x, z, 0.3) * 0.3 : 0; }, sz(0.8, 0.9));
  pads.forEach((p) => { p.y = WATER + 0.02; });
  flower('lilypad', pads, { flex: 0.01, touch: 0 });
  const giants = scatter(26000 / density, (x, z) => { const d = D('celestial', x, z); return d > 8.8 && d < 24 && path(x, z) < 0.25 ? 0.10 * smooth(26, 14, d) : 0; }, sz(0.7, 0.75));
  instances(scene, [[geo.starflower, flowerMaterial('starflower', { flex: 0.10, touch: 0.12 })]], giants, { bound: 5 });

  // Stones: scree on slopes, boulders by water
  const stone = stoneMaterial('rock');
  ['rock_a', 'rock_b', 'rock_c'].forEach((k, i) => {
    const list = [];
    for (let j = 0; j < 1500; j++) {
      const x = (r() * 2 - 1) * 122, z = (r() * 2 - 1) * 122, h = ground(x, z), s = slope(x, z);
      const like = (s > 0.55 ? 0.25 : 0.018) + (h > WATER - 1 && h < WATER + 0.7 ? 0.14 : 0) + (D('caverns', x, z) > 25 && D('caverns', x, z) < 34 ? 0.12 : 0);
      if (r() > like || path(x, z) > 0.2 || Math.hypot(x, z) < 9 || Math.hypot(x - GARDEN.x, z - GARDEN.z) < GARDEN.r + 2 || D('sanctuary', x, z) < 15 || D('celestial', x, z) < 8 || D('caverns', x, z) < 23) continue;
      list.push({ x, z, y: h - 0.1, ry: r() * 6.28, s: 0.3 + r() ** 3 * 2.3, tx: (r() - 0.5) * 0.4 });
    }
    instances(scene, [[geo[k], stone]], list, { bound: 2 });
  });

  // Crystals line the cavern floor and leak outside
  const cry = crystalMaterial();
  const c = place('caverns');
  const list = { crystal_a: [], crystal_b: [], crystal_c: [] };
  for (let i = 0; i < 1500; i++) {
    const a = r() * 6.283, d = 5 + Math.sqrt(r()) * 25, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    const h = ground(x, z), wall = smooth(9, 17, d);
    if (h < WATER + 0.2 || path(x, z) > 0.12 || (d > 18.6 && d < 26.5) || r() > (d > 18 ? 0.10 : 0.10 + wall * 0.4)) continue;
    const kind = wall > 0.6 && r() < 0.16 && d < 18 ? 'crystal_c' : r() < 0.5 ? 'crystal_a' : 'crystal_b';
    if (lineDistance([[c.x + 9, c.z + 12.5], [c.x + 2, c.z + 9.5], [c.x - 7, c.z + 6]], x, z) < 2.6) continue; // keep the arrival shot clear
    if (crowded(x, z, kind === 'crystal_c' ? 3 : 1.1)) continue;
    claim(x, z, kind === 'crystal_c' ? 3 : 1.1);
    list[kind].push({ x, z, y: h - 0.1, ry: r() * 6.28, s: 0.5 + r() * 0.75, tx: Math.sin(a) * -0.25 * wall, tz: Math.cos(a) * 0.25 * wall });
  }
  for (const [k, l] of Object.entries(list)) instances(scene, [[geo[k], cry]], l, { bound: 5 });

  // Thorns over the wounds; the shader lets them sink as health returns
  const thorns = [];
  for (const w of WOUNDS) for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + r(), d = w.r * 0.92 * Math.sqrt((i + 0.4) / 11), x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d;
    if (ground(x, z) > WATER - 0.2) thorns.push({ x, z, y: ground(x, z), ry: r() * 6.28, s: 0.55 + r() * 0.75 });
  }
  instances(scene, [[geo.bramble, barkMaterial('bramble')]], thorns, { bound: 2 });
  return { spots };
}
