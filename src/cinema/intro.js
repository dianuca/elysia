// A single seed falls into darkness. Touch it and it drops; hold, and roots
// feel their way out, ground wells up around them, and the forest follows.
import * as THREE from 'three';
import { clamp, damp, lerp, rng, smooth } from '../core/noise.js';
import { U } from '../core/shared.js';
import { halo } from '../life/wisp.js';

export class Intro {
  constructor({ scene, geo, layout, rig, places, sparks, sky, audio, ui, post, input, wisp, calm }) {
    Object.assign(this, { scene, layout, rig, places, sparks, sky, audio, ui, post, input, wisp, calm });
    this.gy = layout.ground(0, 0);
    const g = this.seed = new THREE.Group();
    this.husk = new THREE.Mesh(geo.seedpod, new THREE.ShaderMaterial({
      uniforms: { ...U, uHeat: { value: 0 } },
      vertexShader: 'attribute vec4 aData; varying vec4 d; varying vec3 n, w; void main(){ d = aData; n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec4 d; varying vec3 n, w; uniform float uTime, uHeat; uniform sampler2D uPaint;
        void main(){ vec3 V = normalize(cameraPosition - w); float f = pow(1. - max(dot(V, normalize(n)), 0.), 2.); float b = texture2D(uPaint, w.xy * .7 + d.a).r;
          float vein = pow(1. - d.b, 5.); vec3 c = mix(vec3(.10,.045,.02), vec3(.55,.27,.09), b * d.r) * (.35 + f);
          c += vec3(1.,.62,.22) * vein * (1.1 + .5 * sin(uTime * 2. + d.a * 5.) + uHeat * 3.) + vec3(1.,.8,.45) * f * (.7 + uHeat); gl_FragColor = vec4(c, 1.); }`,
    }));
    this.halo = halo(new THREE.Color('#ffc36b'), 5.5);
    this.light = new THREE.PointLight('#ffb45e', 0, 30, 1.5);
    this.light.position.y = 1.8;
    g.add(this.husk, this.halo, this.light);
    g.scale.setScalar(0.8);
    scene.add(g);
    this.makeRoots();
    this.phase = 'fall'; this.t = 0; this.wake = 0; this.y = 30; this.press = 0; this.held = false;
    places.heart.visible = false;
    U.uReveal.value = 0.001; U.uGlow.value = 1;
    sky.force = 0.42;
    this.heartScale = 0.001;
    this.cam = { p: new THREE.Vector3(0, 24, 9), l: new THREE.Vector3(0, 24, 0) };
  }

  makeRoots() {
    const r = rng(5), g = new THREE.Group(), y = (x, z) => this.layout.ground(x, z);
    this.rootU = { uGrow: { value: 0 }, uFade: { value: 1 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, ...this.rootU },
      vertexShader: 'attribute vec2 aStart; varying vec2 u; varying float s; varying vec3 n, w; uniform float uGrow; void main(){ u = uv; s = aStart.x + uv.x * (1.05 - aStart.x); float k = sqrt(smoothstep(0., .16, uGrow - s)); vec3 p = position - normal * aStart.y * (1. - k); n = normal; w = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: `varying vec2 u; varying float s; varying vec3 n, w; uniform float uGrow, uTime, uFade; uniform sampler2D uMatter;
        void main(){ if (s > uGrow) discard; float b = texture2D(uMatter, vec2(u.y * 2., u.x * 9.)).r; float tip = exp(-(uGrow - s) * 13.); float run = pow(.5 + .5 * sin(s * 34. - uTime * 3.2), 10.);
          vec3 V = normalize(cameraPosition - w); float f = pow(1. - abs(dot(V, normalize(n))), 2.); float near = exp(-length(w.xz) * .16);
          vec3 c = mix(vec3(.05,.03,.035), vec3(.34,.20,.13), b) * (.12 + near * .75); c += vec3(1.,.58,.20) * (tip * .85 + run * .42 * smoothstep(.45, .85, b) + f * .07); gl_FragColor = vec4(c * uFade, 1.); }`,
    });
    const limb = (x, z, a, len, rad, start, depth) => {
      const pts = [];
      let px = x, pz = z, q = a;
      const n = 13;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        pts.push(new THREE.Vector3(px, y(px, pz) + 0.10 + Math.sin(t * 9 + a * 3) * 0.16 + (depth ? 0 : (1 - t) * 0.35 * (i < 2 ? 1 : 0)), pz));
        q += (r() - 0.5) * 0.55; px += Math.cos(q) * len / n; pz += Math.sin(q) * len / n;
        if (depth < 2 && i > 2 && i % 4 === 0) limb(px, pz, q + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.5), len * (0.35 + r() * 0.25), rad * 0.55, start + t * (1.05 - start), depth + 1);
      }
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, rad, 6);
      const p = geo.attributes.position, u = geo.attributes.uv, nn = geo.attributes.normal;
      for (let i = 0; i < p.count; i++) { const k = -rad * 0.86 * u.getX(i); p.setXYZ(i, p.getX(i) + nn.getX(i) * k, p.getY(i) + nn.getY(i) * k, p.getZ(i) + nn.getZ(i) * k); }
      const at = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { at[i * 2] = start; at[i * 2 + 1] = rad * (1 - 0.86 * u.getX(i)); }
      geo.setAttribute('aStart', new THREE.BufferAttribute(at, 2));
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m);
    };
    for (let i = 0; i < 9; i++) limb(0, 0, (i / 9) * 6.283 + r() * 0.4, 9 + r() * 7, 0.17 + r() * 0.08, r() * 0.06, 0);
    g.visible = false;
    this.roots = g; this.scene.add(g);
  }

  tap() {
    if (this.phase === 'fall' && this.t > 1.2) { this.phase = 'drop'; this.t = 0; this.v = 0; this.audio.touch(); this.ui.prompt(null); }
    else if (this.phase === 'wake') { this.press = 0.35; }
  }
  skip() { if (this.phase !== 'done') this.finish(true); }

  update(dt, time) {
    if (this.phase === 'done') return;
    this.t += dt;
    const { seed, cam, gy } = this;
    const heat = this.husk.material.uniforms.uHeat;
    const near = (p, l, k) => { cam.p.lerp(p, 1 - Math.exp(-k * dt)); cam.l.lerp(l, 1 - Math.exp(-k * 1.3 * dt)); };
    seed.rotation.y = time * 0.5;
    this.halo.scale.setScalar(5 + Math.sin(time * 1.8) * 0.5 + heat.value * 5);

    if (this.phase === 'fall') {
      const e = 1 - Math.exp(-this.t * 0.42);
      this.y = lerp(gy + 24, gy + 7.2, e) + Math.sin(time * 0.9) * 0.18;
      seed.position.set(Math.sin(time * 0.6) * 0.5, this.y, Math.cos(time * 0.45) * 0.4);
      seed.rotation.z = Math.sin(time * 0.6) * 0.25;
      this.light.intensity = 26;
      near(A.set(0.6, this.y + 0.4, 7.8 - e * 1.2), B.set(seed.position.x * 0.5, this.y - 0.1, 0), 2.5);
      if (Math.random() < dt * 16) this.sparks.emit(seed.position.x + (Math.random() - 0.5) * 0.5, this.y + 0.5, seed.position.z + (Math.random() - 0.5) * 0.5, 0, 0.5, 0, 0.1, GOLD, 0.05, 2.4);
      if (this.t > 2.2 && !this.asked) { this.asked = true; this.ui.prompt('Touch the seed'); }
    } else if (this.phase === 'drop') {
      this.v += dt * 9; this.y -= this.v * dt;
      heat.value = damp(heat.value, 0.5, 4, dt);
      if (this.y <= gy + 0.72) {
        this.y = gy + 0.72; this.phase = 'wake'; this.t = 0; heat.value = 1.6; this.roots.visible = true;
        this.sparks.burst(B.set(0, this.y, 0), GOLD, 190, 5.5, 0.12); this.audio.impact();
        setTimeout(() => { if (this.phase === 'wake') this.ui.prompt('Hold to wake it', 0); }, 1100);
      }
      seed.position.set(seed.position.x * 0.94, this.y, seed.position.z * 0.94);
      near(A.set(1.0, this.y * 0.5 + gy * 0.5 + 2.2, 7.6), B.set(0, this.y, 0), 4.5);
    } else if (this.phase === 'wake') {
      const hold = this.input.pointer.down || this.input.keys.has('Space') || this.input.keys.has('Enter') || this.press > 0;
      this.press = Math.max(0, this.press - dt);
      if (hold && this.t > 0.5) this.wake = Math.min(1, this.wake + dt / 9);
      heat.value = damp(heat.value, hold ? 1.1 : 0.15, 2.5, dt);
      this.light.intensity = 14 + heat.value * 26 + this.wake * 26;
      const w = this.wake;
      this.rootU.uGrow.value = damp(this.rootU.uGrow.value, smooth(0, 0.62, w) * 1.22, 2.2, dt);
      U.uReveal.value = damp(U.uReveal.value, 0.01 + smooth(0.34, 1, w) * 19, 1.8, dt);
      if (hold && Math.random() < dt * 30) { const a = Math.random() * 6.28, d = 1 + w * 9 * Math.random(); this.sparks.emit(Math.cos(a) * d, this.layout.ground(Math.cos(a) * d, Math.sin(a) * d) + 0.1, Math.sin(a) * d, 0, 0.8, 0, 0.3, GOLD, 0.06, 1.8); }
      this.grow(dt, smooth(0.7, 1, w) * 0.32);
      const a = 0.12 + w * 0.9, d = 7.6 + w * 7.5;
      near(A.set(Math.sin(a) * d, gy + 2.3 + w * 3.4, Math.cos(a) * d), B.set(0, gy + 0.6 + w * 1.5, 0), 1.6);
      this.ui.prompt(w > 0.985 ? null : w > 0.36 ? 'Keep holding' : 'Hold to wake it', w);
      this.audio.wake(w, hold);
      if (w >= 1) this.bloom();
    } else if (this.phase === 'bloom') {
      const u = clamp(this.t / 12.5);
      U.uReveal.value = 19 + (u * u * (3 - 2 * u)) ** 1.5 * 215;
      this.grow(dt, lerp(0.32, 1, smooth(0, 0.52, u)));
      this.rootU.uFade.value = 1 - smooth(0.1, 0.4, u);
      this.roots.visible = this.rootU.uFade.value > 0.02;
      heat.value = 1.5; this.light.intensity = lerp(66, 0, smooth(0.05, 0.4, u));
      seed.visible = u < 0.28; seed.position.y = this.y + smooth(0, 0.3, u) * 5; this.halo.scale.setScalar(6 + u * 40);
      this.halo.material.opacity = 1 - smooth(0.08, 0.27, u);
      this.places.heartWood.userData.uniforms.uPulse.value = (1 - smooth(0.3, 0.9, u)) * 1.4;
      if (u >= 1) this.finish(false);
    }
    if (this.phase === 'fall' || this.phase === 'drop' || this.phase === 'wake') {
      this.rig.shot = null; this.rig.blend = 1;
      this.rig.cam.position.copy(cam.p); this.rig.cam.lookAt(cam.l);
      this.rig.cam.fov = 42 * (this.rig.cam.aspect < 1 ? 1.35 : 1); this.rig.cam.updateProjectionMatrix();
      this.rig.pos.copy(cam.p); this.rig.look.copy(cam.l); this.rig.fov = 42;
      this.owns = true;
      this.post.look.focus = cam.p.distanceTo(cam.l); this.post.look.aperture = 0.28;
    } else this.owns = false;
  }
  grow(dt, k) {
    const h = this.places.heart;
    this.heartScale = damp(this.heartScale, Math.max(0.001, k), 1.8, dt);
    h.visible = this.heartScale > 0.01; h.scale.setScalar(this.heartScale);
  }
  bloom() {
    this.phase = 'bloom'; this.t = 0; this.ui.prompt(null); this.audio.bloom(); this.ui.title(true);
    this.sparks.burst(B.set(0, this.gy + 1.5, 0), GOLD, 500, 13, 0.18);
    this.sky.force = 0.16;
    const y = this.gy, c = this.cam.p;
    this.rig.play([
      { p: [c.x, c.y, c.z], l: [0, y + 2, 0], fov: 42 },
      { p: [17, y + 3.0, 17], l: [0, y + 8, 0], fov: 46 },
      { p: [35, y + 13, 20], l: [-6, y + 11, -6], fov: 52 },
      { p: [30, y + 17, 45], l: [-6, y + 9, -14], fov: 50 },
      { p: [14, y + 6.0, 38], l: [3, y + 6.5, 8], fov: 46 },
    ], 13.5, { cut: true, aperture: 0.14, blendOut: 3 });
  }
  finish(skipped) {
    this.phase = 'done'; this.owns = false;
    U.uReveal.value = 400; this.sky.force = null;
    this.places.heart.visible = true; this.places.heart.scale.setScalar(1);
    this.places.heartWood.userData.uniforms.uPulse.value = 0;
    this.scene.remove(this.seed, this.roots);
    this.roots.children.forEach((m) => m.geometry.dispose());
    this.ui.prompt(null);
    if (skipped) { this.rig.cut(); this.rig.release(2.5); this.audio.bloom(); }
    this.ui.title(false);
    this.onDone?.(skipped);
  }
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), GOLD = new THREE.Color('#ffc877');
