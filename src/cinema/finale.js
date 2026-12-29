// When every wound is healed, the forest lets go of thousands of luminous
// seeds. One draw call; every seed's flight is a function of its birth.
import * as THREE from 'three';
import { HALF, WATER } from '../config.js';
import { rng, smooth } from '../core/noise.js';
import { GLSL, U } from '../core/shared.js';

const COUNT = 16000;

export class Finale {
  constructor(ctx) { Object.assign(this, ctx); this.on = false; }

  build() {
    const r = rng(1999), pos = new Float32Array(COUNT * 3), rnd = new Float32Array(COUNT * 4), g = this.layout.ground;
    for (let i = 0; i < COUNT; i++) {
      let x, y, z;
      if (i % 4 === 0) { // from the Heart Tree's crown
        const a = r() * 6.28, d = Math.sqrt(r()) * 10; x = Math.cos(a) * d; z = Math.sin(a) * d; y = 13 + r() * 9;
      } else { const a = r() * 6.28, d = Math.sqrt(r()) * (HALF - 24); x = Math.cos(a) * d; z = Math.sin(a) * d; y = Math.max(g(x, z), WATER) + r() * 5; }
      pos.set([x, y, z], i * 3); rnd.set([r(), r(), r(), r()], i * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
    this.u = { uT: { value: 0 }, uPxl: { value: 1000 }, uOut: { value: 1 } };
    this.mesh = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, ...this.u },
      vertexShader: /* glsl */ `${GLSL} attribute vec4 aRnd; uniform float uT, uPxl, uOut; varying vec4 vC;
        void main(){
          float d0 = length(position.xz);
          float born = 1.5 + d0 * .085 + aRnd.x * 9.;                // the release rolls outward from the Heart Tree
          float t = max(0., uT - born);
          float rise = t * (.55 + aRnd.y * .75) + .035 * t * t * (1. + aRnd.z);
          float a = atan(position.z, position.x) + (.05 + .10 * aRnd.z) * t * smoothstep(0., 9., t) * (18. / (18. + d0 * .35));
          float rad = d0 * (1. - .22 * smoothstep(4., 30., t)) + sin(t * .35 + aRnd.w * 30.) * 1.6 + smoothstep(25., 48., t) * d0 * .5;
          vec3 w = vec3(cos(a) * rad, position.y + rise, sin(a) * rad);
          w.xz += vec2(sin(t * .9 + aRnd.w * 40.), cos(t * .8 + aRnd.x * 40.)) * .5;
          vec4 mv = viewMatrix * vec4(w, 1.); float d = -mv.z;
          float tw = .72 + .28 * sin(uTime * (1.4 + aRnd.y * 2.6) + aRnd.x * 60.);
          vec3 c = aRnd.w < .62 ? vec3(1.,.62,.20) : aRnd.w < .82 ? vec3(1.,.82,.50) : aRnd.w < .92 ? vec3(.45,1.,.84) : vec3(1.,.55,.78);
          vC = vec4(c * tw * 1.25, smoothstep(0., 1.6, t) * uOut * smoothstep(.6, 3., d));
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((.20 + aRnd.z * .26) * uPxl * projectionMatrix[1][1] / max(d, .2), 2.2, 46.) * step(.001, t);
        }`,
      fragmentShader: 'varying vec4 vC; void main(){ vec2 q = (gl_PointCoord - .5) * 2.; float l = length(q); if (l > 1.) discard; float core = smoothstep(.34, .06, length(q * vec2(1.7, 1.))); gl_FragColor = vec4(vC.rgb * vC.a * (exp(-l * l * 6.) * .55 + core), 1.); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
    this.scene.add(this.mesh);
  }

  async play() {
    if (this.on) return;
    this.on = true; this.t = 0;
    this.build();
    const { rig, ui, audio, sky, wisp, layout } = this, y = layout.ground(0, 0);
    ui.cinema(true); audio.finale(); sky.force = 1;
    wisp.teleport(5, 8);
    await rig.play([
      { p: [8, y + 1.6, 15], l: [4, y + 1.8, 7], fov: 34 },
      { p: [13, y + 3.4, 14], l: [1, y + 6, 1], fov: 40 },
      { p: [18, y + 8, 7], l: [0, y + 12, 0], fov: 50 },
    ], 11, { aperture: 0.3 });
    ui.whisper('Everything you mended is letting go.', 6);
    await rig.play([
      { p: [18, y + 8, 7], l: [0, y + 12, 0], fov: 50 },
      { p: [30, y + 17, -20], l: [0, y + 17, 0], fov: 54 },
      { p: [-14, y + 25, -44], l: [0, y + 20, 0], fov: 54 },
      { p: [-52, y + 33, -6], l: [0, y + 24, 2], fov: 56 },
    ], 19, { cut: true, aperture: 0.08, ease: false });
    ui.whisper('It was only ever one seed.', 7);
    await rig.play([
      { p: [-52, y + 33, -6], l: [0, y + 24, 2], fov: 56 },
      { p: [-44, y + 30, 36], l: [6, y + 38, -8], fov: 58 },
      { p: [-20, y + 24, 42], l: [22, y + 82, -30], fov: 62 },
    ], 13, { cut: true, aperture: 0.05, blendOut: 5 });
    this.ending = true;
    ui.closing(true);
  }
  /** Leaves the last image and goes back to wandering. */
  leave() { if (!this.on) return; this.on = false; this.ending = false; this.sky.force = null; this.fading = 6; this.ui.cinema(false); this.onDone?.(); }

  update(dt, px) {
    this.sky.dim = this.on ? 0.25 : 1;
    if (!this.mesh) return;
    this.t += dt; this.u.uT.value = this.t; this.u.uPxl.value = px;
    U.uGlow.value = 1 + (this.on ? smooth(0, 10, this.t) * 0.6 : 0);
    if (this.fading > 0) { this.fading -= dt; this.u.uOut.value = Math.max(0, this.fading / 6); if (this.fading <= 0) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  }
}
