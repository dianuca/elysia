// Your garden: a ring of stones beside the Heart Tree with thirteen beds.
import * as THREE from 'three';
import { GARDEN, GROW_MS, SEEDS } from '../config.js';
import { damp } from '../core/noise.js';
import { flowerMaterial, leafMaterial, stoneMaterial } from '../world/materials.js';
import { grown, LAYOUTS, PLOTS, shape } from './growth.js';

export class Garden {
  constructor(scene, layout, geo, store, sparks) {
    Object.assign(this, { layout, store, sparks, geo });
    this.group = new THREE.Group();
    this.group.position.set(GARDEN.x, 0, GARDEN.z);
    scene.add(this.group);
    this.y = layout.ground(GARDEN.x, GARDEN.z);
    const stone = stoneMaterial('ruin');
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2;
      if (Math.abs(a - Math.PI * 1.25) < 0.16) continue; // the way in, facing the Heart Tree
      const m = new THREE.Mesh(geo[['rock_a', 'rock_c', 'rock_b'][i % 3]], stone);
      const x = Math.cos(a) * GARDEN.r, z = Math.sin(a) * GARDEN.r;
      m.position.set(x, layout.ground(GARDEN.x + x, GARDEN.z + z) + 0.02, z); m.rotation.y = i * 2.4; m.scale.setScalar(0.34 + ((i * 7) % 5) * 0.035);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
    this.mats = Object.fromEntries(SEEDS.map((s) => [s.id, s.model === 'fern' ? leafMaterial('fern', { map: 'uBits', flex: 0.5, touch: 0.8, card: 0, garden: true }) : flowerMaterial(s.model, { garden: true, flex: s.model === 'starflower' ? 0.1 : 0.4 })]));
    // bed markers, visible while gardening
    const ring = new THREE.RingGeometry(0.36, 0.44, 28).rotateX(-Math.PI / 2);
    this.beds = Array.from({ length: PLOTS }, (_, i) => {
      const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#ffe3a0', transparent: true, opacity: 0, depthWrite: false }));
      const [x, z] = LAYOUTS[store.data.garden.layout].at(i);
      m.position.set(x, 0, z);
      this.group.add(m);
      return { i, mark: m, x, z, plant: null };
    });
    store.data.garden.plots = Array.from({ length: PLOTS }, (_, i) => store.data.garden.plots[i] || null);
    this.beds.forEach((b) => this.dress(b));
    this.open = false; this.hover = -1; this.show = 0;
  }
  get plots() { return this.store.data.garden.plots; }
  get layoutId() { return this.store.data.garden.layout; }

  dress(b) {
    if (b.plant) { this.group.remove(b.plant); b.plant = null; }
    const p = this.plots[b.i];
    if (!p) return;
    const s = SEEDS.find((q) => q.id === p.kind);
    if (!s) { this.plots[b.i] = null; return; }
    const m = new THREE.Mesh(this.geo[s.model], this.mats[s.id]);
    m.castShadow = m.receiveShadow = true; m.customDepthMaterial = m.material.userData.shadow;
    m.rotation.y = b.i * 2.4; m.userData = s; m.frustumCulled = false; m.scale.setScalar(0.001);
    b.plant = m; this.group.add(m);
  }
  plant(i, kind) {
    const seeds = this.store.data.seeds;
    if (this.plots[i] || !(seeds[kind] > 0)) return false;
    seeds[kind]--; this.plots[i] = { kind, at: Date.now(), care: 0 };
    this.dress(this.beds[i]);
    this.sparks.burst(this.world(i, TMP), new THREE.Color(SEEDS.find((s) => s.id === kind).color), 40, 1.8, 0.09);
    this.store.save();
    return true;
  }
  lift(i) {
    const p = this.plots[i];
    if (!p) return null;
    this.store.data.seeds[p.kind] = (this.store.data.seeds[p.kind] || 0) + 1;
    this.plots[i] = null; this.dress(this.beds[i]); this.store.save();
    return p.kind;
  }
  arrange(id) { this.store.data.garden.layout = id; this.store.save(); }
  world(i, out) { const b = this.beds[i]; return out.set(GARDEN.x + b.x, this.y + 0.3, GARDEN.z + b.z); }

  /** The bed under a screen point, or -1. */
  pick(x, y, camera, w, h) {
    let best = -1, bd = 46;
    this.beds.forEach((b) => { this.world(b.i, TMP).project(camera); const d = Math.hypot((TMP.x * 0.5 + 0.5) * w - x, (-TMP.y * 0.5 + 0.5) * h - y); if (TMP.z < 1 && d < bd) { bd = d; best = b.i; } });
    return best;
  }

  update(dt, t, wisp, magic) {
    this.show = damp(this.show, this.open ? 1 : 0, 4, dt);
    const near = this.open || Math.hypot(wisp.pos.x - GARDEN.x, wisp.pos.z - GARDEN.z) < 10;
    const care = near ? (magic.mix[0] * 22 + magic.mix[2] * 12) * dt * 1000 : 0;
    const now = Date.now(), at = LAYOUTS[this.layoutId].at;
    for (const b of this.beds) {
      const [x, z] = at(b.i);
      b.x = damp(b.x, x, 2.2, dt); b.z = damp(b.z, z, 2.2, dt);
      const y = this.layout.ground(GARDEN.x + b.x, GARDEN.z + b.z);
      b.mark.position.set(b.x, y + 0.07, b.z);
      b.mark.visible = this.show > 0.02;
      b.mark.material.opacity = this.show * (this.hover === b.i ? 1 : this.plots[b.i] ? 0.16 : 0.55);
      b.mark.scale.setScalar(this.hover === b.i ? 1.2 : 1);
      const p = this.plots[b.i];
      if (!p || !b.plant) continue;
      if (care && now - p.at + p.care < GROW_MS) p.care += care;
      const g = grown(p, now), s = shape(g), k = b.plant.userData.scale;
      b.grow = damp(b.grow ?? 0, 1, 1.5, dt);
      b.plant.scale.set(s.width * k * b.grow, s.height * k * b.grow, s.width * k * b.grow);
      b.plant.position.set(b.x, y - 0.02, b.z);
      if (g >= 1 && Math.random() < dt * 0.35) this.sparks.emit(GARDEN.x + b.x, y + 0.6 * k, GARDEN.z + b.z, (Math.random() - 0.5) * 0.3, 0.3, (Math.random() - 0.5) * 0.3, 0.05, TINT.set(b.plant.userData.color), 0.07, 3);
    }
  }
}
const TMP = new THREE.Vector3(), TINT = new THREE.Color();
