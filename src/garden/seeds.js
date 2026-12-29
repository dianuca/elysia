// Seeds drift in the world waiting to be found. Common ones come back a few
// minutes after you take them; rare ones wait at the ends of hidden paths.
import * as THREE from 'three';
import { HIDDEN_PATHS, SEEDS, WATER } from '../config.js';
import { rng } from '../core/noise.js';
import { halo } from '../life/wisp.js';

const BACK_MS = 4 * 60 * 1000;

export class SeedFinder {
  constructor(scene, layout, geo, store, onFound) {
    this.store = store; this.onFound = onFound;
    const r = rng(88);
    const spots = [];
    let guard = 0;
    while (spots.length < 20 && guard++ < 900) {
      const a = r() * 6.28, d = 12 + Math.sqrt(r()) * 82, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (layout.ground(x, z) < WATER + 0.3 || layout.slope(x, z) > 0.6 || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 14)) continue;
      spots.push({ x, z, kind: SEEDS[spots.length % 5] });
    }
    for (const p of HIDDEN_PATHS) { const [x, z] = p[p.length - 1]; if (layout.ground(x, z) > WATER) spots.push({ x, z, kind: SEEDS[5], rare: true }); }
    this.list = spots.map((s, i) => {
      const g = new THREE.Group(), c = new THREE.Color(s.kind.color);
      const body = new THREE.Mesh(geo.seedpod, new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.3) }));
      body.scale.setScalar(s.rare ? 0.34 : 0.24);
      const h = halo(c, s.rare ? 1.9 : 1.15);
      g.add(body, h);
      const y = Math.max(layout.ground(s.x, s.z), WATER) + 0.85;
      g.position.set(s.x, y, s.z);
      g.visible = false;
      scene.add(g);
      return { ...s, i, y, g, body };
    });
  }
  there(s) { return Date.now() - (this.store.data.found[s.i] || 0) > (s.rare ? BACK_MS * 3 : BACK_MS); }
  update(t, wisp, visible) {
    for (const s of this.list) {
      const d = Math.hypot(s.x - wisp.pos.x, s.z - wisp.pos.z);
      s.g.visible = visible && d < 60 && this.there(s);
      if (!s.g.visible) continue;
      s.g.position.y = s.y + Math.sin(t * 1.3 + s.i) * 0.14; s.body.rotation.y = t * 0.9 + s.i;
      if (d < 1.7) { this.store.data.found[s.i] = Date.now(); this.onFound(s.kind, s.g.position); }
    }
  }
}
