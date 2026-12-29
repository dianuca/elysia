// The six places' landmarks: Heart Tree, cavern, floating islands and falls,
// the kneeling guardian's court, and the star pool with its drifting orrery.
import * as THREE from 'three';
import { HIDDEN_PATHS, WATER, WOUNDS, place } from '../config.js';
import { rng } from '../core/noise.js';
import { hiddenLines } from './layout.js';
import { instances } from './flora.js';
import { barkMaterial, flowerMaterial, leafMaterial, stoneMaterial } from './materials.js';
import { makePuffs, makeShafts } from './particles.js';
import { makeWaterfall } from './water.js';

const mesh = (geo, mat, x, y, z, ry = 0, s = 1, cast = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(s);
  m.castShadow = cast; m.receiveShadow = true;
  m.customDepthMaterial = mat.userData.shadow;
  return m;
};

export const CAVERN_YAW = Math.atan2(46, 66);

export function buildPlaces(scene, layout, geo, forest) {
  const { ground } = layout;
  const r = rng(404);
  const live = [];

  // Heart Tree
  const heartWood = barkMaterial('heart'), heartLeaf = leafMaterial('heart', { flex: 0.05 });
  const vine = barkMaterial('vine', { climb: true }), ivy = leafMaterial('ivy', { map: 'uBits', climb: true, card: 0 });
  const heart = new THREE.Group();
  heart.position.set(0, ground(0, 0) - 0.35, 0);
  heart.add(mesh(geo.heart_wood, heartWood, 0, 0, 0), mesh(geo.heart_leaf, heartLeaf, 0, 0, 0), mesh(geo.heart_vine, vine, 0, 0, 0, 0, 1, false), mesh(geo.heart_ivy, ivy, 0, 0, 0, 0, 1, false));
  scene.add(heart);

  // Caverns
  const c = place('caverns');
  const cavernMat = stoneMaterial('cavern');
  cavernMat.side = THREE.DoubleSide;
  scene.add(mesh(geo.cavern, cavernMat, c.x, 0.2, c.z, CAVERN_YAW));
  const caveLight = new THREE.PointLight('#7fa8ff', 90, 34, 1.6);
  caveLight.position.set(c.x + 3, 7.5, c.z);
  scene.add(caveLight);

  // Floating islands
  const f = place('falls');
  const islandMat = stoneMaterial('island');
  const tree = { elder: [barkMaterial('elder'), leafMaterial('elder')], whisper: [barkMaterial('whisper'), leafMaterial('whisper')], spire: [barkMaterial('spire'), leafMaterial('spire')], blossom: [barkMaterial('blossom'), leafMaterial('blossom')], willow: [barkMaterial('willow'), leafMaterial('willow')] };
  const isle = (kind, x, y, z, s, ry, trees) => {
    const g = new THREE.Group();
    g.position.set(f.x + x, y, f.z + z); g.rotation.y = ry; g.scale.setScalar(s);
    g.add(mesh(geo[kind], islandMat, 0, 0, 0));
    const R = kind === 'island_a' ? 7 : 4.2;
    for (const [k, tx, tz, ts] of trees) {
      const [w, l] = tree[k];
      const y0 = R * 0.09 * (1 - (Math.hypot(tx, tz) / R) ** 3) - 0.15;
      g.add(mesh(geo[`${k}_wood`], w, tx, y0, tz, r() * 6, ts), mesh(geo[`${k}_leaf`], l, tx, y0, tz, 0, ts));
    }
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * R * 0.8;
      g.add(mesh(geo.bush, tree.bush ??= leafMaterial('bush', { flex: 0.22 }), Math.cos(a) * d, R * 0.05, Math.sin(a) * d, a, 0.6 + r() * 0.5, false));
    }
    scene.add(g);
    const ph = r() * 6.28;
    live.push((t) => { g.position.y = y + Math.sin(t * 0.32 + ph) * 0.45 * (1 - 0.6 * live.ice); g.rotation.y = ry + Math.sin(t * 0.07 + ph) * 0.05; });
    return g;
  };
  isle('island_a', 2, 15.5, -5, 1.15, 0.4, [['willow', -1.2, -1, 0.75], ['whisper', 3.2, 2.2, 0.6], ['blossom', -3.6, 2.8, 0.6]]);
  isle('island_b', -13, 9.5, 6, 1.1, 2.0, [['blossom', 0.3, -0.4, 0.72]]);
  isle('island_b', 15, 20, 3, 1.25, 4.0, [['spire', -0.8, 0.4, 0.55], ['spire', 1.2, -1.1, 0.4]]);
  isle('island_b', 11, 7.2, -17, 1.0, 1.0, [['whisper', 0.2, 0.6, 0.6]]);
  isle('island_a', -12, 24, -21, 0.95, 3.0, [['elder', 0, 0, 0.7], ['spire', 3.6, 1.0, 0.45]]);
  isle('island_b', 25, 11.5, -9, 0.8, 5.0, [['elder', 0, 0, 0.45]]);
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28, d = 7 + r() * 20, y = 4 + r() * 20;
    const k = mesh(geo[['rock_a', 'rock_b', 'rock_c'][i % 3]], islandMat, f.x + Math.cos(a) * d, y, f.z + Math.sin(a) * d, a, 0.35 + r() * 0.7);
    scene.add(k);
    const sp = 0.1 + r() * 0.2, ph = r() * 6;
    live.push((t) => { k.position.y = y + Math.sin(t * sp * 2 + ph) * 0.5; k.rotation.set(Math.sin(t * sp + ph) * 0.3, a + t * sp * 0.3, 0); });
  }
  const falls = [
    [2, 15.3, 2.6, 16.5, 3.6, 2.2, 0.1], [-4.6, 15.1, 0.5, 16.3, 1.9, 1.4, -0.9], [-13, 9.3, 10.3, 10.6, 1.9, 1.3, 0.05],
    [13.5, 19.8, 7.6, 21, 2.0, 2.0, -0.25], [10, 7.1, -12.8, 8.3, 1.8, 1.2, -0.3], [-10, 23.8, -14.6, 25, 2.8, 2.8, 0.3], [23, 11.3, -6, 12.5, 1.5, 1.2, -0.6],
  ];
  const puffs = [];
  for (const [x, y, z, h, w, bow, yaw] of falls) {
    scene.add(makeWaterfall(new THREE.Vector3(f.x + x, y, f.z + z), h, w, bow, yaw));
    for (let i = 0; i < 9; i++) puffs.push({ x: f.x + x + Math.sin(yaw) * bow + (r() - 0.5) * w * 1.6, y: WATER + 0.2 + r() * 0.8, z: f.z + z + Math.cos(yaw) * bow + (r() - 0.5) * 2, size: 1.6 + r() * 1.7, kind: 0, alpha: 0.34 });
  }

  // Sanctuary
  const s = place('sanctuary');
  const y = ground(s.x, s.z);
  const ruin = stoneMaterial('ruin');
  scene.add(mesh(geo.altar, ruin, s.x, y - 0.05, s.z));
  scene.add(mesh(geo.guardian, ruin, s.x + 9.6, ground(s.x + 9.6, s.z) - 0.12, s.z, -Math.PI / 2, 1.3));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI;
    if (i === 6) continue; // the guardian sits here
    const x = s.x + Math.cos(a) * 12.4, z = s.z + Math.sin(a) * 12.4, gy = ground(x, z) - 0.1;
    const face = Math.atan2(s.x - x, s.z - z);
    if (i % 2 === 0) scene.add(mesh(geo[[4, 8].includes(i) ? 'arch_broken' : 'arch'], ruin, x, gy, z, face, 1.2));
    else scene.add(mesh(geo[i % 3 === 0 ? 'pillar_broken' : 'pillar'], ruin, x, gy, z, a, 1.15));
  }
  for (const [dx, dz, ry, tz] of [[-15.5, 8, 0.4, 1.45], [6, -16, 2.2, 1.5], [14, 13, 1.2, 1.42]]) {
    const p = mesh(geo.pillar, ruin, s.x + dx, ground(s.x + dx, s.z + dz) + 0.35, s.z + dz, ry, 1);
    p.rotation.z = tz; scene.add(p);
  }

  // Celestial Garden: a stone orrery turns above the star pool
  const ce = place('celestial');
  const orrery = new THREE.Group();
  orrery.position.set(ce.x, 14.4, ce.z);
  const rings = [2.9, 2.3, 1.7].map((R, i) => {
    const g = new THREE.TorusGeometry(R, 0.085, 6, 72);
    const n = g.attributes.position.count, d = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) d.set([1, 0, k % 73 % 6 === 0 ? 1 : 0.06, 0.5], k * 4);
    g.setAttribute('aData', new THREE.BufferAttribute(d, 4));
    const m = mesh(g, ruin, 0, 0, 0);
    m.userData.spin = [0.21, -0.31, 0.43][i];
    orrery.add(m);
    return m;
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9c0').multiplyScalar(2.4) }));
  orrery.add(core);
  scene.add(orrery);
  live.push((t) => rings.forEach((m, i) => { m.rotation.set(t * m.userData.spin + i, t * m.userData.spin * 0.7, i * 1.1); }));
  for (let i = 0; i < 26; i++) {
    const a = i * 0.62, k = mesh(geo[['rock_a', 'rock_c', 'rock_b'][i % 3]], islandMat, 0, 0, 0, a, 0.10 + (i / 26) * 0.42);
    scene.add(k);
    const R = 3.4 + i * 0.36, h = 12.2 + i * 0.46;
    live.push((t) => { const q = a + t * 0.03; k.position.set(ce.x + Math.cos(q) * R, h + Math.sin(t * 0.4 + i) * 0.25, ce.z + Math.sin(q) * R); k.rotation.y = t * 0.1 + i; });
  }

  // Step stones that rise where the Light finds a hidden path
  const step = stoneMaterial('step');
  const stones = [[], []];
  hiddenLines.forEach((l) => {
    let acc = 0;
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i];
      acc += Math.hypot(bx - ax, bz - az);
      if (acc > 1.5) { acc = 0; const x = bx + (r() - 0.5) * 0.5, z = bz + (r() - 0.5) * 0.5; if (ground(x, z) > WATER) stones[i % 2].push({ x, z, y: ground(x, z) + 0.02, ry: r() * 6.28, s: 0.8 + r() * 0.4 }); }
    }
  });
  instances(scene, [[geo.step_a, step]], stones[0], { cast: false, bound: 1 });
  instances(scene, [[geo.step_b, step]], stones[1], { cast: false, bound: 1 });
  // A secret clump of giant flowers waits at the end of each
  const secret = HIDDEN_PATHS.flatMap((p) => { const [x, z] = p[p.length - 1]; return [0, 1, 2, 3, 4].map((i) => { const a = i * 1.26, X = x + Math.cos(a) * 3, Z = z + Math.sin(a) * 3; return { x: X, z: Z, y: ground(X, Z) - 0.05, ry: a, s: 0.5 + r() * 0.4 }; }); }).filter((p) => p.y > WATER);
  instances(scene, [[geo.starflower, flowerMaterial('starflower', { flex: 0.1, touch: 0.12, garden: true })]], secret, { bound: 5 });

  // Mist, ash, veils
  const w = place('woods');
  for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 36, x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d; puffs.push({ x, z, y: ground(x, z) + 0.9, size: 5 + r() * 5, kind: 1, alpha: 0.13 }); }
  for (let i = 0; i < 46; i++) { const x = (r() * 2 - 1) * 95, z = (r() * 2 - 1) * 95; const h = ground(x, z); if (h < 0.6) puffs.push({ x, z, y: Math.max(h, WATER) + 0.8, size: 5 + r() * 5, kind: 1, alpha: 0.15 }); }
  for (const q of WOUNDS) {
    const dark = q.need.includes('light'), n = 15;
    for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * q.r, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; puffs.push({ x, z, y: Math.max(ground(x, z), WATER) + 0.5 + r() * (dark ? 2.6 : 1.5), size: dark ? 2.4 + r() * 2.2 : 1.6 + r() * 2, kind: dark ? 3 : 2, alpha: dark ? 0.62 : q.need.includes('wind') ? 0.5 : 0.2 }); }
  }
  scene.add(makePuffs(puffs));

  const shafts = [];
  for (const t of [...forest.spots.elder, ...forest.spots.whisper]) if (layout.woods(t.x, t.z) > 0.25 && r() < 0.5) shafts.push({ x: t.x + (r() - 0.5) * 6, z: t.z + (r() - 0.5) * 6, y: t.y });
  for (let i = 0; i < 6; i++) shafts.push({ x: c.x + 1 + (r() - 0.5) * 5, z: c.z - 1 + (r() - 0.5) * 5, y: 0, w: 1.4 + r() * 2 });
  for (let i = 0; i < 9; i++) { const a = r() * 6.28; shafts.push({ x: s.x + Math.cos(a) * 9, z: s.z + Math.sin(a) * 9, y }); }
  for (let i = 0; i < 8; i++) { const a = r() * 6.28; shafts.push({ x: Math.cos(a) * 7, z: Math.sin(a) * 7, y: ground(0, 0) - 1 }); }
  scene.add(makeShafts(shafts));

  return {
    heart, heartWood, heartLeaf, caveLight, ruin,
    update(t, winter) { live.ice = winter; for (const f of live) f(t); },
  };
}
