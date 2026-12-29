// You. The seed that fell becomes a small spirit carrying a light.
import * as THREE from 'three';
import { CAVERN_YAW } from '../world/places.js';
import { HALF, WATER, place } from '../config.js';
import { clamp, damp } from '../core/noise.js';
import { U } from '../core/shared.js';

function halo(color, size) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), im = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const r = Math.min(1, Math.hypot((i % 128) - 63.5, (i >> 7) - 63.5) / 63.5);
    const a = (Math.exp(-r * r * 26) * 0.8 + Math.exp(-r * 5.2) * 0.32) * (1 - r) ** 1.5 + (Math.random() - 0.5) * 0.006;
    im.data.set([255, 255, 255, Math.max(0, Math.min(1, a)) * 255], i * 4);
  }
  g.putImageData(im, 0, 0);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
}

export class Wisp {
  constructor(scene, layout, geo, sparks) {
    this.layout = layout; this.sparks = sparks;
    this.pos = new THREE.Vector3(6, 3, 21); this.vel = new THREE.Vector3(); this.goal = null; this.flight = null;
    this.group = new THREE.Group();
    this.color = new THREE.Color('#ffdf9c');
    this.body = new THREE.Mesh(geo.seedpod, new THREE.MeshBasicMaterial({ color: '#ffe9bd' }));
    this.body.scale.setScalar(0.2);
    const wing = new THREE.PlaneGeometry(0.34, 0.6, 1, 4).translate(0, 0.3, 0);
    const wm = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: U.uBits, c: { value: this.color } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform vec3 c; void main(){ vec2 q = vec2(u.x * .5 + .5, 1. - u.y * .5); vec4 k = texture2D(t, q); if (k.a < .4) discard; gl_FragColor = vec4(c * (.35 + pow(k.r, 3.) * .9), 1.); }' });
    this.wings = [-1, 1, -1, 1].map((s, i) => { const w = new THREE.Mesh(wing, wm); w.userData = { s, low: i > 1 }; w.scale.setScalar(i > 1 ? 0.55 : 0.85); this.group.add(w); return w; });
    this.halo = halo(this.color, 1.7);
    this.light = new THREE.PointLight('#ffdf9c', 9, 13, 1.7);
    this.group.add(this.body, this.halo, this.light);
    scene.add(this.group);
    this.trail = 0; this.t = 0; this.speed = 0; this.lift = 0;
  }

  teleport(x, z) { this.goal = null; this.flight = null; this.vel.set(0, 0, 0); this.pos.set(x, this.floor(x, z) + 1.15, z); }
  floor(x, z) { return Math.max(this.layout.ground(x, z), WATER); }

  /** A long glide above the canopy to another place. */
  flyTo(x, z) {
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    this.goal = null;
    return new Promise((res) => { this.flight?.res(false); this.flight = { a: this.pos.clone(), b: new THREE.Vector3(x, this.floor(x, z) + 1.15, z), t: 0, d: clamp(d / 17, 1.6, 7), h: clamp(d * 0.2, 3, 17), res }; });
  }

  /** Cavern walls are solid; its two mouths are not. */
  walls(p, prev) {
    const c = place('caverns');
    const inside = (q) => Math.hypot(q.x - c.x, q.z - c.z);
    const r = inside(p), r0 = inside(prev);
    if (r < 18.4 || r > 26.5) return;
    const dx = p.x - c.x, dz = p.z - c.z, s = Math.sin(-CAVERN_YAW), k = Math.cos(-CAVERN_YAW);
    const lx = dx * k + dz * s;
    if (Math.abs(lx - 0.8) < 3.7) return;
    const m = r0 < 22 ? 18.4 : 26.5;
    p.x = c.x + (dx / r) * m; p.z = c.z + (dz / r) * m;
    this.goal = null;
  }

  update(dt, axis, yaw, tint) {
    this.t += dt;
    const p = this.pos, prev = PREV.copy(p);
    if (this.flight) {
      const f = this.flight; f.t += dt / f.d;
      const u = clamp(f.t), e = u * u * (3 - 2 * u);
      p.lerpVectors(f.a, f.b, e); p.y += Math.sin(u * Math.PI) * f.h;
      p.y = Math.max(p.y, this.floor(p.x, p.z) + 1);
      if (u >= 1) { this.flight = null; this.vel.set(0, 0, 0); f.res(true); }
    } else {
      let wx = 0, wz = 0;
      const max = axis.fast ? 13 : 7.2;
      if (axis.x || axis.y) {
        this.goal = null;
        const l = Math.hypot(axis.x, axis.y), s = Math.sin(yaw), c = Math.cos(yaw);
        wx = ((axis.x * c - axis.y * s) / l) * max; wz = ((-axis.x * s - axis.y * c) / l) * max;
      } else if (this.goal) {
        const dx = this.goal.x - p.x, dz = this.goal.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.4) this.goal = null; else { const s = Math.min(9.5, d * 2.2); wx = (dx / d) * s; wz = (dz / d) * s; }
      }
      this.vel.x = damp(this.vel.x, wx, 4.2, dt); this.vel.z = damp(this.vel.z, wz, 4.2, dt);
      p.x += this.vel.x * dt; p.z += this.vel.z * dt;
      const r = Math.hypot(p.x, p.z), lim = HALF - 24;
      if (r > lim) { p.x *= lim / r; p.z *= lim / r; }
      const h = Math.hypot(p.x, p.z);
      if (h < 3.1) { p.x *= 3.1 / Math.max(h, 0.01); p.z *= 3.1 / Math.max(h, 0.01); }
      this.walls(p, prev);
      const want = Math.max(this.floor(p.x, p.z), this.floor(p.x + this.vel.x * 0.35, p.z + this.vel.z * 0.35)) + 1.15 + this.lift;
      p.y = damp(p.y, want, 4.5, dt);
    }
    this.speed = p.distanceTo(prev) / Math.max(dt, 1e-4);
    const g = this.group;
    g.position.copy(p); g.position.y += Math.sin(this.t * 1.7) * 0.10;
    this.color.lerp(tint, 1 - Math.exp(-3 * dt));
    this.light.color.copy(this.color); this.halo.material.color.copy(this.color);
    this.body.rotation.set(clamp(this.vel.z * 0.06, -0.7, 0.7), this.t * 0.8, clamp(-this.vel.x * 0.06, -0.7, 0.7));
    const beat = Math.sin(this.t * (5 + Math.min(12, this.speed))) * 0.35;
    const face = this.speed > 0.5 ? Math.atan2(p.x - prev.x, p.z - prev.z) : this.face ?? 0;
    this.face = damp(this.face ?? face, this.face + Math.atan2(Math.sin(face - this.face), Math.cos(face - this.face)), 6, dt) || 0;
    for (const w of this.wings) { w.rotation.set(-0.35, this.face + Math.PI, w.userData.s * ((w.userData.low ? 1.9 : 0.95) + beat), 'YXZ'); w.position.y = w.userData.low ? -0.02 : 0.04; }
    this.halo.scale.setScalar(1.6 + Math.sin(this.t * 2.3) * 0.12);
    this.trail += dt * (3 + this.speed * 5);
    while (this.trail > 1) { this.trail--; this.sparks.emit(g.position.x + (Math.random() - 0.5) * 0.2, g.position.y + (Math.random() - 0.5) * 0.2, g.position.z + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.4, -0.05, (Math.random() - 0.5) * 0.4, -0.12, this.color, 0.045 + Math.random() * 0.05, 1.2 + Math.random()); }
    U.uWisp.value.copy(g.position);
  }
}
const PREV = new THREE.Vector3();
export { halo };
