// The camera operator. It follows the wisp, but any sequence can hand it a
// shot: a list of keyframes it glides through before easing back to follow.
import * as THREE from 'three';
import { WATER, place } from '../config.js';
import { clamp, damp, lerp, smooth } from '../core/noise.js';
import { insideCavern } from '../world/layout.js';

const A = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), L = new THREE.Vector3();
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

export class CameraRig {
  constructor(camera, layout, calm) {
    this.cam = camera; this.layout = layout; this.calm = calm;
    this.yaw = 0.25; this.pitch = 0.16; this.dist = 8.5; this.wantDist = 8.5;
    this.pos = new THREE.Vector3(0, 8, 24); this.look = new THREE.Vector3();
    this.fov = 50; this.focus = 9; this.aperture = 0.22;
    this.shot = null; this.blend = 1; this.fromPos = new THREE.Vector3(); this.fromLook = new THREE.Vector3(); this.fromFov = 50;
    this.t = 0;
  }

  /** frames: [{ p:[x,y,z], l:[x,y,z], fov }]; resolves when finished or cut. */
  play(frames, seconds, { ease: soft = true, aperture = 0.4, blendOut = 2.4, hold = false, cut = false } = {}) {
    this.shot?.done(false);
    return new Promise((res) => {
      const curve = (k) => new THREE.CatmullRomCurve3(frames.map((f) => new THREE.Vector3(...f[k])), false, 'centripetal');
      this.shot = { frames, pc: frames.length > 1 ? curve('p') : null, lc: frames.length > 1 ? curve('l') : null, seconds, t: 0, soft, aperture, blendOut, hold, done: (ok) => { if (!this.shot) return; this.shot = null; if (!hold || !ok) this.release(blendOut); res(ok); } };
      if (!cut) this.release(Math.min(2.2, seconds * 0.4)); else this.blend = 1;
    });
  }
  release(seconds) { this.fromPos.copy(this.pos); this.fromLook.copy(this.look); this.fromFov = this.fov; this.blend = 0; this.blendTime = Math.max(0.01, seconds); }
  cut() { this.shot?.done(false); }

  follow(dt, wisp, input, idle) {
    const { layout } = this;
    if (input) {
      this.yaw -= input.x * 0.0042; this.pitch = clamp(this.pitch + input.y * 0.0032, -0.42, 1.25);
      this.wantDist = clamp(this.wantDist + input.zoom, 3.2, 17);
    }
    if (idle > 14 && !this.calm) this.yaw += dt * 0.045 * smooth(14, 20, idle);
    const cave = insideCavern(wisp.x, wisp.z);
    this.dist = damp(this.dist, lerp(this.wantDist, Math.min(this.wantDist, 6.5), cave), 3, dt);
    const cp = Math.cos(this.pitch);
    L.set(wisp.x, wisp.y + 0.55 + this.dist * 0.055, wisp.z);
    P.set(L.x + Math.sin(this.yaw) * cp * this.dist, L.y + Math.sin(this.pitch) * this.dist, L.z + Math.cos(this.yaw) * cp * this.dist);
    if (cave > 0.05) { // stay under the cavern's roof
      const c = place('caverns'), dx = P.x - c.x, dz = P.z - c.z, r = Math.hypot(dx, dz), m = 17.2;
      if (r > m) { P.x = lerp(P.x, c.x + (dx / r) * m, cave); P.z = lerp(P.z, c.z + (dz / r) * m, cave); }
      P.y = Math.min(P.y, lerp(40, 8.5 - smooth(8, 17, Math.min(r, m)) * 3.4, cave));
    }
    P.y = Math.max(P.y, layout.ground(P.x, P.z) + 0.55, WATER + 0.5);
  }

  update(dt, wisp, input, idle, garden) {
    this.t += dt;
    let fov = 50, focus, ap;
    if (this.shot) {
      const s = this.shot; s.t += dt;
      const u = clamp(s.t / s.seconds), e = s.soft ? ease(u) : u;
      if (s.pc) { s.pc.getPoint(e, P); s.lc.getPoint(e, L); } else { P.set(...s.frames[0].p); L.set(...s.frames[0].l); }
      const k = e * (s.frames.length - 1), i = Math.min(Math.floor(k), Math.max(0, s.frames.length - 2));
      fov = lerp(s.frames[i].fov || 42, (s.frames[i + 1] || s.frames[i]).fov || 42, k - i);
      ap = s.aperture; focus = P.distanceTo(L);
      if (u >= 1 && !s.hold) s.done(true); else if (u >= 1 && s.hold && !s.told) { s.told = true; s.onHold?.(); }
    } else if (garden) {
      const a = garden.angle = (garden.angle ?? 0.7) - (input?.x || 0) * 0.004;
      garden.tilt = clamp((garden.tilt ?? 0.62) + (input?.y || 0) * 0.003, 0.25, 1.3);
      garden.d = clamp((garden.d ?? (this.cam.aspect < 1 ? 19 : 14)) + (input?.zoom || 0), 6, 24);
      L.set(garden.x, garden.y + 0.6, garden.z);
      P.set(L.x + Math.sin(a) * Math.cos(garden.tilt) * garden.d, L.y + Math.sin(garden.tilt) * garden.d, L.z + Math.cos(a) * Math.cos(garden.tilt) * garden.d);
      fov = 40; ap = 0.32; focus = P.distanceTo(L);
    } else {
      this.follow(dt, wisp, input, idle);
      ap = 0.045 + 0.26 * smooth(12, 20, idle); focus = P.distanceTo(L);
    }
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendTime);
      const e = ease(this.blend);
      this.pos.lerpVectors(this.fromPos, P, e); this.look.lerpVectors(this.fromLook, L, e); this.fov = lerp(this.fromFov, fov, e);
    } else if (this.shot) { this.pos.copy(P); this.look.copy(L); this.fov = fov; } else {
      const k = 1 - Math.exp(-7 * dt);
      this.pos.lerp(P, k); this.look.lerp(L, 1 - Math.exp(-9 * dt)); this.fov = damp(this.fov, fov, 4, dt);
    }
    this.focus = damp(this.focus, focus, 3.5, dt); this.aperture = damp(this.aperture, ap, 2.5, dt);
    const c = this.cam;
    c.position.copy(this.pos);
    if (!this.calm) { // a breath of hand-held life
      const k = 0.014 * Math.min(1, this.dist / 8);
      c.position.x += Math.sin(this.t * 0.7) * k; c.position.y += Math.sin(this.t * 0.93 + 1) * k;
    }
    if (!this.shot) c.position.y = Math.max(c.position.y, this.layout.ground(c.position.x, c.position.z) + 0.4);
    c.lookAt(this.look);
    const portrait = c.aspect < 1 ? 1 + (1 - c.aspect) * 0.55 : 1;
    c.fov = Math.min(85, this.fov * portrait);
    // Slide the picture out from under the garden book.
    this.shift = damp(this.shift || 0, garden && !this.shot ? 1 : 0, 3, dt);
    if (this.shift > 0.002) {
      const w = innerWidth, h = innerHeight, tall = w <= 760;
      c.setViewOffset(w, h, tall ? 0 : -w * 0.11 * this.shift, tall ? h * 0.23 * this.shift : 0, w, h);
    } else if (c.view?.enabled) c.clearViewOffset();
    c.updateProjectionMatrix();
  }
}

/** The establishing shot played the first time you reach each place. */
export function arrivalShot(id, layout) {
  const c = place(id), g = (x, z) => Math.max(layout.ground(x, z), WATER);
  const at = (dx, dy, dz) => [c.x + dx, g(c.x + dx, c.z + dz) + dy, c.z + dz];
  const abs = (dx, y, dz) => [c.x + dx, y, c.z + dz];
  return {
    woods: [{ p: at(20, 1.1, -7), l: at(4, 3.4, 0), fov: 34 }, { p: at(12, 2.2, 1), l: at(-4, 4.2, 5), fov: 40 }, { p: at(7, 5.5, 9), l: at(-10, 5.2, 1), fov: 48 }],
    caverns: [{ p: abs(9, 1.7, 12.5), l: abs(0, 2.4, 0), fov: 36 }, { p: abs(2, 2.6, 9.5), l: abs(-3, 3.6, -5), fov: 44 }, { p: abs(-7, 4.2, 6), l: abs(4, 3.2, -8), fov: 52 }],
    falls: [{ p: abs(-20, 1.2, 27), l: abs(-2, 10, -4), fov: 34 }, { p: abs(-4, 4.5, 27), l: abs(1, 13, -5), fov: 44 }, { p: abs(15, 15, 23), l: abs(1, 13, -5), fov: 50 }],
    sanctuary: [{ p: at(-19, 1.0, 6), l: at(2, 3.5, 0), fov: 32 }, { p: at(-8, 1.6, 4), l: at(8, 4.8, 0), fov: 38 }, { p: at(-3, 3.4, -4), l: at(9.5, 5.4, 0), fov: 44 }],
    celestial: [{ p: abs(-13, 11.4, -7), l: abs(0, 13.5, 0), fov: 34 }, { p: abs(-6, 12.2, -11), l: abs(0, 14.8, 0), fov: 44 }, { p: abs(7, 14.6, -11), l: abs(0, 15.4, 1), fov: 50 }],
  }[id];
}
