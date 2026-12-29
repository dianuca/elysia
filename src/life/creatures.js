// Minds for the animals. Each one drifts between a few simple desires that
// depend on the hour, the season and how gently you approach.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { WATER, place } from '../config.js';
import { damp, rng } from '../core/noise.js';
import { enchant } from '../core/shared.js';

const furMaterial = (kind) => enchant(new THREE.MeshLambertMaterial({ vertexColors: true, side: kind === 'glimmoth' ? THREE.DoubleSide : THREE.FrontSide }), {
  id: `fur-${kind}`,
  attrs: 'attribute vec4 aData;',
  vary: 'varying vec4 vD; varying vec3 vLocal;',
  local: 'vD = aData; vLocal = position;',
  world: kind === 'veilray' ? '' : 'float rv = revealAt(root.xz); wp = root + (wp - root) * smoothstep(.4, 1., rv);',
  color: /* glsl */ `
    float br = texture2D(uPaint, vLocal.xz * ${kind === 'veilray' ? '.35' : '1.9'} + vLocal.y * ${kind === 'veilray' ? '.35' : '1.6'}).r;
    diffuseColor.rgb *= mix(.7, 1.25, vD.r) * (.85 + .45 * br);
    vec3 V = normalize(vWorld - cameraPosition);
    vec3 N = normalize((vec4(nrm, 0.) * viewMatrix).xyz);
    float rim = pow(1. - abs(dot(V, N)), 3.);
    glow += (uFogB * .35 + uSunColor * max(0., dot(V, uSunDir)) * .7) * rim * ${kind === 'glimmoth' ? '.2' : '.55'};
    ${kind === 'glimmoth' || kind === 'veilray' ? 'glow += diffuseColor.rgb * uSunColor * pow(max(dot(V, uSunDir), 0.), 2.) * .5;' : ''}
    glow += vColor.rgb * vD.b * (.12 + uNight * 1.35) * (.8 + .2 * sin(uTime * 2. + vLocal.y * 4.)) * uGlow;
  `,
});

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Animal {
  constructor(kind, gltf, mat, home, r, world) {
    this.kind = kind; this.r = r; this.world = world; this.home = home;
    this.obj = clone(gltf.scene);
    this.obj.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = kind !== 'veilray'; o.receiveShadow = true; o.frustumCulled = false; } });
    this.mixer = new THREE.AnimationMixer(this.obj);
    this.acts = Object.fromEntries(gltf.animations.map((a) => [a.name, this.mixer.clipAction(a)]));
    const a = r() * 6.28, d = r() * home.r * 0.7;
    this.pos = new THREE.Vector3(home.x + Math.cos(a) * d, 0, home.z + Math.sin(a) * d);
    this.yaw = r() * 6.28; this.speed = 0; this.state = 'idle'; this.timer = r() * 4; this.trust = 0; this.friend = 0; this.goal = new THREE.Vector3().copy(this.pos);
    this.size = { fenlop: 1.15, puffkin: 1.25, glimmoth: 1.15, veilray: 1.15 }[kind] * (0.88 + r() * 0.26);
    this.obj.scale.setScalar(this.size);
    this.alt = kind === 'veilray' ? 17 + r() * 8 : 1.5; this.phase = r() * 100; this.bank = 0;
    this.play(this.flying ? 'fly' : 'idle', 0);
    this.mixer.update(r() * 3);
  }
  get flying() { return this.kind === 'glimmoth' || this.kind === 'veilray'; }
  play(name, fade = 0.45, rate = 1) {
    const n = this.acts[name] ? name : this.flying ? 'glide' : 'idle';
    const a = this.acts[n];
    a.timeScale = rate;
    if (this.cur === a) return;
    a.reset().fadeIn(fade).play();
    this.cur?.fadeOut(fade);
    this.cur = a;
  }
  ok(x, z) {
    const g = this.world.layout.ground(x, z);
    return (this.flying || g > WATER + 0.25) && this.world.layout.slope(x, z) < 1.1 && Math.hypot(x, z) > 4 && Math.hypot(x, z) < 112;
  }
  wander(R = this.home.r) {
    for (let i = 0; i < 10; i++) {
      const a = this.r() * 6.28, d = Math.sqrt(this.r()) * R, x = this.home.x + Math.cos(a) * d, z = this.home.z + Math.sin(a) * d;
      if (this.ok(x, z)) { this.goal.set(x, 0, z); return true; }
    }
    return false;
  }
  set(state, seconds) { this.state = state; this.timer = seconds; }

  choose(season, night) {
    const winter = season.w, q = this.r();
    // Winter naps, summer energy, autumn mushrooms, night moths.
    const sleepy = { fenlop: 0.10 + night * 0.55 + winter * 0.25, puffkin: 0.08 + winter * 0.75 + season.y * 0.12 - season.z * 0.08, glimmoth: 0.45 - night * 0.45 + winter * 0.5, veilray: 0 }[this.kind];
    if (q < sleepy) return this.set('sleep', 10 + this.r() * 16);
    if (q < sleepy + 0.42 && this.wander()) return this.set('walk', 14);
    if (this.kind === 'fenlop' && this.r() < 0.5 - winter * 0.3) return this.set('graze', 6 + this.r() * 5);
    this.set('idle', 3 + this.r() * 5);
  }

  greet() { this.trust += 2.5; this.set('curious', 4); }

  update(dt, ctx) {
    const { wisp, season, night, cam } = ctx, p = this.pos;
    const far = Math.hypot(p.x - cam.x, p.z - cam.z);
    const hidden = far > (this.kind === 'veilray' ? 170 : 62) || (this.kind === 'glimmoth' && season.w > 0.6 && this.phase % 3 > 1);
    this.obj.visible = !hidden;
    if (this.kind === 'veilray') return this.soar(dt, ctx);
    if (hidden && this.friend <= 0) return;
    const dx = wisp.pos.x - p.x, dz = wisp.pos.z - p.z, d = Math.hypot(dx, dz);
    this.timer -= dt; this.friend = Math.max(0, this.friend - dt);
    const calm = wisp.speed < 2.2 && !wisp.flight;
    if (d < 7.5 && calm && this.state !== 'sleep' && this.state !== 'flee') {
      if (this.state !== 'curious' && this.state !== 'approach') this.set(d > 2.6 ? 'approach' : 'curious', 6);
    } else if (d < 2.6 && wisp.speed > 8 && this.friend <= 0 && this.state !== 'flee') {
      const l = d || 1; this.goal.set(p.x - (dx / l) * 9, 0, p.z - (dz / l) * 9); this.set('flee', 2.4); ctx.voice?.(this.kind, 'flee', d);
    } else if (this.friend > 0 && d > 4.5 && this.state !== 'sleep') { this.goal.set(wisp.pos.x, 0, wisp.pos.z); this.state = 'walk'; this.timer = 1; }
    let want = 0;
    const top = { fenlop: 1.5, puffkin: 1.25, glimmoth: 3.2 }[this.kind] * (1 + season.x * 0.15);
    let face = this.yaw;
    const to = (x, z) => Math.atan2(x - p.x, z - p.z);
    switch (this.state) {
      case 'walk': case 'flee': {
        const gd = Math.hypot(this.goal.x - p.x, this.goal.z - p.z);
        face = to(this.goal.x, this.goal.z);
        want = this.state === 'flee' ? top * 2.6 : this.friend > 0 ? Math.min(top * 3.2, Math.max(top, (d - 2) * 1.4)) : top;
        if (gd < 0.7 || this.timer < 0) this.choose(season, night);
        break;
      }
      case 'approach':
        face = to(wisp.pos.x, wisp.pos.z); want = top * 0.75;
        if (d < 2.5) { this.set('curious', 5); ctx.voice?.(this.kind, 'curious', d); }
        if (!calm || d > 9) this.set('idle', 2);
        break;
      case 'curious':
        face = to(wisp.pos.x, wisp.pos.z);
        if (d < 4) this.trust += dt;
        if (this.trust > 5 && this.friend <= 0) { this.trust = 0; this.friend = 50; ctx.befriend(this); }
        if (d > 9 || this.timer < -6) this.choose(season, night);
        break;
      case 'sleep':
        if (d < 1.8 && !calm) this.set('curious', 4);
        if (this.timer < 0) this.choose(season, night);
        break;
      default: if (this.timer < 0) this.choose(season, night);
    }
    this.speed = damp(this.speed, want, 3, dt);
    this.yaw += angle(face - this.yaw) * (1 - Math.exp(-(this.kind === 'glimmoth' ? 2.6 : 3.4) * dt));
    if (this.speed > 0.05) {
      const x = p.x + Math.sin(this.yaw) * this.speed * dt, z = p.z + Math.cos(this.yaw) * this.speed * dt;
      if (this.ok(x, z)) { p.x = x; p.z = z; } else { this.wander(); this.speed *= 0.5; this.yaw += dt * 2; }
    }
    const g = Math.max(this.world.layout.ground(p.x, p.z), WATER);
    if (this.kind === 'glimmoth') {
      const land = this.state === 'sleep' || (this.state === 'idle' && this.phase % 2 > 1);
      this.alt = damp(this.alt, land ? 0.16 : this.state === 'curious' ? 1.35 : 1.7 + Math.sin(this.phase + ctx.t * 0.7) * 0.7, 1.3, dt);
      p.y = g + this.alt + (land ? 0 : Math.sin(ctx.t * 2.1 + this.phase) * 0.12);
      this.play(this.alt > 0.4 ? (this.state === 'curious' ? 'curious' : this.speed > 1 || Math.sin(ctx.t + this.phase) > 0.2 ? 'fly' : 'glide') : this.state === 'sleep' ? 'sleep' : 'idle');
    } else {
      p.y = damp(p.y || g, g, 12, dt);
      const moving = this.speed > 0.25;
      this.play(moving ? 'walk' : this.state === 'approach' ? 'curious' : this.state === 'flee' ? 'walk' : this.state, 0.4, moving ? this.speed / ({ fenlop: 1.05, puffkin: 0.95 }[this.kind] * this.size) : 1);
      if (this.kind === 'fenlop') {
        const s = 0.35, fx = Math.sin(this.yaw) * s, fz = Math.cos(this.yaw) * s;
        this.bank = damp(this.bank, -Math.atan2(this.world.layout.ground(p.x + fx, p.z + fz) - this.world.layout.ground(p.x - fx, p.z - fz), 2 * s), 6, dt);
      }
    }
    this.obj.position.copy(p);
    this.obj.rotation.set(this.bank, this.yaw, 0, 'YXZ');
    this.mixer.update(dt);
  }

  /** Veilrays ride one great slow circuit over the falls and the forest. */
  soar(dt, ctx) {
    const t = ctx.t * 0.045 * (1 - ctx.season.w * 0.35) + this.phase, R = this.home.r;
    const at = (q, o) => o.set(this.home.x + Math.cos(q) * R + Math.sin(q * 2.3) * R * 0.22, this.alt + Math.sin(q * 1.7) * 3.6, this.home.z + Math.sin(q) * R * 0.8);
    at(t, this.pos); at(t + 0.03, NEXT);
    const yaw = Math.atan2(NEXT.x - this.pos.x, NEXT.z - this.pos.z), pitch = -Math.atan2(NEXT.y - this.pos.y, Math.hypot(NEXT.x - this.pos.x, NEXT.z - this.pos.z));
    this.bank = damp(this.bank, -angle(yaw - this.yaw) / Math.max(dt, 0.004) * 0.9, 1.2, dt); this.yaw = yaw;
    this.obj.position.copy(this.pos); this.obj.rotation.set(pitch, yaw, Math.max(-0.6, Math.min(0.6, this.bank)), 'YXZ');
    this.play(Math.sin(ctx.t * 0.17 + this.phase) > 0.1 ? 'glide' : 'fly', 1.6);
    if (this.obj.visible) this.mixer.update(dt);
  }
}
const NEXT = new THREE.Vector3();

export class Creatures {
  constructor(scene, layout, gltfs) {
    this.list = [];
    const r = rng(612), world = { layout };
    const mats = Object.fromEntries(['fenlop', 'puffkin', 'glimmoth', 'veilray'].map((k) => [k, furMaterial(k)]));
    for (const g of Object.values(gltfs)) g.scene.traverse((o) => { if (o.isMesh && !o.geometry.attributes.aData) o.geometry.setAttribute('aData', o.geometry.attributes._data); });
    const add = (kind, id, n, rad, off = [0, 0]) => {
      const p = place(id);
      for (let i = 0; i < n; i++) { const a = new Animal(kind, gltfs[kind], mats[kind], { x: p.x + off[0], z: p.z + off[1], r: rad }, r, world); this.list.push(a); scene.add(a.obj); }
    };
    add('fenlop', 'meadow', 3, 15, [0, 16]); add('fenlop', 'woods', 3, 20); add('fenlop', 'sanctuary', 1, 14); add('fenlop', 'celestial', 1, 13);
    add('puffkin', 'meadow', 2, 11, [6, 14]); add('puffkin', 'woods', 5, 16); add('puffkin', 'caverns', 3, 11);
    add('glimmoth', 'meadow', 5, 16, [2, 10]); add('glimmoth', 'woods', 4, 20); add('glimmoth', 'celestial', 5, 14); add('glimmoth', 'caverns', 2, 9);
    add('veilray', 'falls', 2, 34); add('veilray', 'meadow', 1, 58);
  }
  update(dt, ctx) { for (const a of this.list) a.update(dt, ctx); }
  /** Nearest ground creature to a point, for taps. */
  near(x, z, R = 1.6) { let best = null, bd = R; for (const a of this.list) { if (a.kind === 'veilray') continue; const d = Math.hypot(a.pos.x - x, a.pos.z - z); if (d < bd) { bd = d; best = a; } } return best; }
  /** Fills the shared list of things that part the grass. */
  actors(out, wisp, start = 1) {
    const s = this.list.filter((a) => a.kind !== 'veilray' && a.obj.visible).map((a) => [a, a.pos.distanceToSquared(wisp)]).sort((a, b) => a[1] - b[1]);
    for (let i = start; i < out.length; i++) {
      const a = s[i - start]?.[0];
      if (a) out[i].set(a.pos.x, a.pos.y, a.pos.z, { fenlop: 0.85, puffkin: 0.55, glimmoth: 0.4 }[a.kind]); else out[i].set(0, -99, 0, 0);
    }
  }
}
