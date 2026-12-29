// The twelve damaged places. Each asks for one or two magics in turn; when
// it is whole it blooms outward and gives seeds back.
import * as THREE from 'three';
import { MAGICS, SEEDS, WATER, WOUNDS, place, PLACES } from '../config.js';
import { clamp } from '../core/noise.js';
import { REACH } from './magic.js';
import { advance } from './rules.js';

const idx = (id) => MAGICS.findIndex((m) => m.id === id);

export class Wounds {
  constructor(scene, layout, state, store, sparks, hooks) {
    Object.assign(this, { layout, state, store, sparks, hooks });
    this.list = WOUNDS.map((w, i) => {
      const home = PLACES.reduce((a, b) => (Math.hypot(a.x - w.x, a.z - w.z) < Math.hypot(b.x - w.x, b.z - w.z) ? a : b));
      const y = Math.max(layout.ground(w.x, w.z), WATER);
      return { ...w, i, y, place: home.id, progress: store.data.wounds[i] || 0, bloom: 0 };
    });
    // a thin thread of light marks each wound from afar
    const geo = new THREE.PlaneGeometry(0.16, 1, 1, 1).translate(0, 0.5, 0);
    for (const w of this.list) {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { c: { value: new THREE.Color() }, a: { value: 0 }, t: { value: 0 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; vec3 b = (modelMatrix * vec4(0., 0., 0., 1.)).xyz; vec3 r = normalize(cross(vec3(0., 1., 0.), cameraPosition - b)); vec3 w = b + r * position.x * 2. + vec3(0., position.y * 9., 0.); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
        fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float a, t; void main(){ float x = 1. - abs(u.x - .5) * 2.; float k = pow(x, 6.) * smoothstep(0., .06, u.y) * pow(1. - u.y, 1.6) * (.6 + .4 * sin(u.y * 18. - t * 2.4)); gl_FragColor = vec4(c * k * a, 1.); }',
      }));
      m.position.set(w.x, w.y, w.z); m.frustumCulled = false; m.renderOrder = 6;
      scene.add(m); w.mark = m;
    }
  }
  get healed() { return this.list.filter((w) => w.progress >= w.need.length).length; }
  get total() { return this.list.length; }
  whole(w) { return w.progress >= w.need.length; }
  nearest(x, z) { let b = null, bd = 1e9; for (const w of this.list) { if (this.whole(w)) continue; const d = Math.hypot(w.x - x, w.z - z); if (d < bd) { bd = d; b = w; } } return b && { w: b, d: bd }; }

  update(dt, t, wisp, magic, reveal) {
    const casting = magic.active >= 0 && magic.power > 0.4 ? MAGICS[magic.active].id : null;
    this.current = null;
    for (const w of this.list) {
      const d = Math.hypot(w.x - wisp.pos.x, w.z - wisp.pos.z), u = w.mark.material.uniforms;
      if (this.whole(w)) {
        u.a.value *= 1 - Math.min(1, dt * 1.5);
        w.mark.visible = u.a.value > 0.01;
        if (w.bloom > 0) { // the healed ring keeps widening for a while
          w.bloom -= dt;
          const R = w.r * (1.25 + (1 - w.bloom / 4) * 0.5);
          this.state.paint(w.x, w.z, R, 0, dt * 0.9); this.state.paint(w.x, w.z, R, 1, dt * 0.34, 0.85);
          if (Math.random() < dt * 40) { const a = Math.random() * 6.28, r = Math.random() * R; this.sparks.emit(w.x + Math.cos(a) * r, w.y + 0.1, w.z + Math.sin(a) * r, 0, 0.8 + Math.random(), 0, 0.3, HEAL, 0.09, 2.4); }
        }
        continue;
      }
      const step = Math.floor(w.progress), need = w.need[step];
      u.c.value.set(MAGICS[idx(need)].color); u.t.value = t; u.a.value = 1.5 * reveal * clamp((58 - d) / 18) * clamp((d - 1.5) / 3);
      w.mark.visible = u.a.value > 0.01;
      if (d < w.r + REACH * 0.45 && (!this.current || d < this.current.d)) this.current = { w, d, need, step };
      if (!casting || d > w.r + REACH * 0.45) continue;
      const before = w.progress;
      w.progress = advance(w.progress, w.need, casting, dt);
      if (w.progress === before) continue;
      const k = (w.progress - before) / w.need.length;
      this.state.paint(w.x, w.z, w.r * 1.4, 0, k * 0.8); this.state.paint(w.x, w.z, w.r * 1.3, 1, k * 0.35, 0.6);
      if (need === 'light') this.state.paint(w.x, w.z, w.r * 1.4, 2, k * w.need.length);
      if (Math.floor(w.progress) > step) {
        this.store.data.wounds[w.i] = w.progress; this.store.save();
        if (this.whole(w)) this.finish(w); else this.hooks.step(w, MAGICS[idx(w.need[step + 1])]);
      }
    }
  }
  finish(w) {
    w.bloom = 4;
    this.sparks.burst(TMP.set(w.x, w.y + 1, w.z), HEAL, 170, 6, 0.16);
    const gift = [SEEDS[w.i % SEEDS.length], SEEDS[(w.i * 2 + 3) % SEEDS.length]];
    this.hooks.healed(w, gift, place(w.place));
  }
}
const HEAL = new THREE.Color('#ffe7a8'), TMP = new THREE.Vector3();
