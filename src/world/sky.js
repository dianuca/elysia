// Painted sky, the one light that is sun by day and moon by night, and the
// mood of each season.
import * as THREE from 'three';
import { damp, lerp, smooth } from '../core/noise.js';
import { GLSL, U } from '../core/shared.js';

const C = (h) => new THREE.Color(h);
const mood = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? C(v) : v]));
const DAY = [
  mood({ zenith: '#5b8fc4', mid: '#b9c9e0', horizon: '#ffd3cc', cloudLo: '#8487bd', cloudHi: '#f7e6dc', sun: '#ffdfb0', key: 4.3, skyFill: '#b8c9f0', groundFill: '#6d7a55', fill: 1.22, fogA: '#c9cdd8', fogB: '#a3b8d6', fogSun: '#ffd9b8', fog: 0.0060 }),
  mood({ zenith: '#2f7fae', mid: '#8fc7cf', horizon: '#fbe6b0', cloudLo: '#6f9ab4', cloudHi: '#f6f1dc', sun: '#ffe6a3', key: 4.8, skyFill: '#a5d3e6', groundFill: '#6f7f45', fill: 1.22, fogA: '#bcd6cc', fogB: '#8fbccb', fogSun: '#ffe9b0', fog: 0.0058 }),
  mood({ zenith: '#6b6fae', mid: '#d3a3a0', horizon: '#ffbd73', cloudLo: '#8a5f86', cloudHi: '#ffdcae', sun: '#ffb766', key: 4.5, skyFill: '#b9a9d6', groundFill: '#8a5f3a', fill: 1.12, fogA: '#d9b4a0', fogB: '#a58fb8', fogSun: '#ffb870', fog: 0.0082 }),
  mood({ zenith: '#5f86b8', mid: '#b3c9e0', horizon: '#f3e4ec', cloudLo: '#8fa5c6', cloudHi: '#ffffff', sun: '#ffeed8', key: 2.75, skyFill: '#c3d6f2', groundFill: '#93a5bd', fill: 1.25, fogA: '#d5dfea', fogB: '#a9c0dc', fogSun: '#fff0e0', fog: 0.0092 }),
];
const DARK = [
  mood({ zenith: '#0d1740', mid: '#22336f', horizon: '#5a4f8f', cloudLo: '#141d4a', cloudHi: '#5e68a8', sun: '#a9bcff', key: 1.35, skyFill: '#4b62b8', groundFill: '#1f3040', fill: 1.1, fogA: '#36406f', fogB: '#1b2858', fogSun: '#7f86c9', fog: 0.0082 }),
  mood({ zenith: '#071a3a', mid: '#134058', horizon: '#3c7a80', cloudLo: '#0e2a45', cloudHi: '#4f8a98', sun: '#a9dcf0', key: 1.35, skyFill: '#3d78a8', groundFill: '#1c3a35', fill: 1.1, fogA: '#24505c', fogB: '#123050', fogSun: '#6fb4b8', fog: 0.0074 }),
  mood({ zenith: '#150f38', mid: '#3a2560', horizon: '#8a4a68', cloudLo: '#1d1440', cloudHi: '#7a5088', sun: '#ffc9a8', key: 1.3, skyFill: '#6a55a8', groundFill: '#33241f', fill: 1.1, fogA: '#4a3358', fogB: '#251a4a', fogSun: '#b8746f', fog: 0.0092 }),
  mood({ zenith: '#0a1638', mid: '#1f3f70', horizon: '#5f86b0', cloudLo: '#16264d', cloudHi: '#6f8fc0', sun: '#c9e0ff', key: 1.55, skyFill: '#5f82c4', groundFill: '#3f536f', fill: 1.15, fogA: '#40598a', fogB: '#1f3562', fogSun: '#9ab4e0', fog: 0.0100 }),
];

export class Sky {
  constructor(scene, quality) {
    this.now = {};
    for (const [k, v] of Object.entries(DAY[0])) this.now[k] = v.isColor ? v.clone() : v;
    this.night = 0.25;
    this.uniforms = {
      ...U,
      uZenith: { value: this.now.zenith }, uMid: { value: this.now.mid }, uHorizon: { value: this.now.horizon },
      uCloudLo: { value: this.now.cloudLo }, uCloudHi: { value: this.now.cloudHi }, uStars: { value: 0 }, uAurora: { value: 0 }, uShow: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.uniforms,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */ `
        ${GLSL}
        varying vec3 vD;
        uniform vec3 uZenith, uMid, uHorizon, uCloudLo, uCloudHi; uniform float uStars, uAurora, uShow;
        float puff(vec2 q){
          vec2 m = uWind.xy * uTime * .0016;
          vec2 w = vec2(texture2D(uPaint, q * .021 + m * .5).b, texture2D(uPaint, q * .021 + .5).b) - .5;
          float n = texture2D(uPaint, q * .036 + w * .11 + m).b * .56 + texture2D(uPaint, q * .083 + w * .2 + m * 1.6 + .3).b * .27 + texture2D(uPaint, q * .19 + m * 2.2).b * .12 + texture2D(uPaint, q * .34).r * .06;
          return clamp((n - .515) * 6., 0., 1.);
        }
        void main(){
          vec3 d = normalize(vD);
          float up = max(d.y, 0.);
          float sd = max(dot(d, uSunDir), 0.);
          vec3 c = mix(uHorizon, uMid, smoothstep(0., .28, up));
          c = mix(c, uZenith, smoothstep(.18, .85, up));
          c += uFogSun * (pow(sd, 8.) * .12 + pow(sd, 60.) * .42) * (1. - uNight * .55);
          // stars and a river of milk
          vec2 sp = vec2(atan(d.z, d.x) * 58., asin(clamp(d.y, -1., 1.)) * 74.);
          vec2 id = floor(sp); vec2 f = fract(sp) - .5; float h = hash12(id);
          vec2 off = vec2(hash12(id + 7.) - .5, hash12(id + 19.) - .5) * .7;
          float tw = .6 + .4 * sin(uTime * (1. + h * 3.) + h * 50.);
          float star = step(.80, h) * smoothstep(.14 * h, 0., length((f - off) * vec2(cos(asin(clamp(d.y, -1., 1.))) , 1.))) * tw;
          float band = exp(-pow(dot(d, normalize(vec3(.6, .35, .7))) * 3.2, 2.));
          float dust = texture2D(uPaint, d.xz * .7 + d.y * .4).r * texture2D(uPaint, d.zy * 1.3).b;
          c += (vec3(1., .95, .88) * star * (1. + band) * 1.6 + mix(vec3(.25,.28,.65), vec3(.65,.38,.62), dust) * band * dust * .75) * uStars * smoothstep(.0, .22, d.y);
          // sun or moon: same place, different voice
          float disc = smoothstep(.99885, .9991, sd);
          float maria = texture2D(uPaint, d.xy * 5.).r;
          c = mix(c, mix(uSunColor * 6., vec3(.95,.97,1.) * (1.1 + maria * .9), smoothstep(.45, .7, uNight)), disc);
          // clouds with body: a lit side, a shaded side and a bright rim
          if (d.y > .012) {
            vec2 q = d.xz / (d.y + .20);
            float n0 = puff(q), n1 = puff(q + normalize(uSunDir.xz) * .22);
            float cl = smoothstep(.02, .55, n0) * smoothstep(.012, .15, d.y);
            float lit = clamp(.52 + (n0 - n1) * 1.5 - n0 * .34 + sd * .10, 0., 1.);
            vec3 cc = mix(uCloudLo, uCloudHi, smoothstep(.12, .82, lit));
            cc += uFogSun * pow(sd, 9.) * (1. - n0 * .8) * .42;
            c = mix(c, cc, cl * .93);
          }
          // winter curtains
          if (uAurora > .01 && d.y > .02) {
            float az = atan(d.x, d.z);
            for (int i = 0; i < 2; i++) {
              float fi = float(i);
              float n = texture2D(uPaint, vec2(az * .16 + fi * .37 + uTime * .0011, .2 + fi * .4 + uTime * .0007)).b;
              float foot = .13 + fi * .12 + (n - .5) * .55;                       // a wandering hem
              float h = d.y - foot;
              float ray = texture2D(uPaint, vec2(az * 1.15 + n * .9 + fi, .5 + uTime * .004)).r;
              float cur = smoothstep(-.012, .03, h) * exp(-max(h, 0.) * (4.2 + 5. * (1. - ray)));
              c += mix(vec3(.10,.95,.60), vec3(.55,.25,.95), smoothstep(.02, .34, h)) * cur * (.12 + ray * ray * 1.1) * uAurora * (.85 - fi * .35);
            }
          }
          c = mix(c, uFogA, smoothstep(.07, -.02, d.y) * .8);
          gl_FragColor = vec4(c * uShow, 1.);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.key = new THREE.DirectionalLight(0xffffff, 3);
    this.key.castShadow = quality.shadows > 0;
    this.key.shadow.mapSize.setScalar(quality.shadows || 512);
    const s = this.key.shadow.camera, e = quality.shadowSpan;
    s.left = s.bottom = -e; s.right = s.top = e; s.near = 5; s.far = 190;
    this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 0.09;
    this.key.shadow.radius = quality.shadows > 2048 ? 5 : 3;
    this.span = (2 * e) / (quality.shadows || 512);
    this.fill = new THREE.HemisphereLight(0xffffff, 0x445544, 1.2);
    scene.add(this.key, this.key.target, this.fill);
    this.reach = e;
    this.t = 0;
    this.force = null; // cinematics can pin the hour
    this.cave = 0;
  }

  /** season: four weights at the viewer; night 0..1. */
  update(dt, season, focus, reveal) {
    this.t += dt;
    const wander = 0.42 - 0.40 * Math.cos((this.t / 420) * Math.PI * 2 + 0.75);
    this.night = damp(this.night, this.force ?? wander, this.force == null ? 0.4 : 0.9, dt);
    const n = smooth(0.05, 0.95, this.night);
    const w = [season.x, season.y, season.z, season.w];
    for (const [k, v] of Object.entries(this.now)) {
      if (v.isColor) {
        v.setRGB(0, 0, 0);
        for (let i = 0; i < 4; i++) {
          if (w[i] < 0.001) continue;
          const a = DAY[i][k], b = DARK[i][k];
          v.r += lerp(a.r, b.r, n) * w[i]; v.g += lerp(a.g, b.g, n) * w[i]; v.b += lerp(a.b, b.b, n) * w[i];
        }
      } else this.now[k] = w.reduce((s, x, i) => s + x * lerp(DAY[i][k], DARK[i][k], n), 0);
    }
    const m = this.now, cave = this.cave;
    U.uNight.value = Math.max(n, cave * 0.85);
    U.uSunColor.value.copy(m.sun);
    U.uFogA.value.copy(m.fogA).lerp(CAVE_A, cave * 0.93);
    U.uFogB.value.copy(m.fogB).lerp(CAVE_B, cave * 0.93);
    U.uFogSun.value.copy(m.fogSun).lerp(CAVE_A, cave * 0.93);
    U.uFog.value.x = lerp(m.fog, 0.017, cave);
    this.stars = damp(this.stars ?? 1, this.dim ?? 1, 0.5, dt);
    this.uniforms.uStars.value = smooth(0.35, 0.9, n) * this.stars;
    this.uniforms.uAurora.value = season.w * smooth(0.25, 0.8, n) * 0.9;
    this.uniforms.uShow.value = smooth(125, 232, reveal);
    this.key.color.copy(m.sun);
    this.key.intensity = m.key * smooth(6, 40, reveal) * lerp(1, 0.55, cave);
    this.fill.color.copy(m.skyFill).lerp(CAVE_FILL, cave * 0.7);
    this.fill.groundColor.copy(m.groundFill).lerp(CAVE_B, cave * 0.7);
    this.fill.intensity = m.fill * smooth(0, 55, reveal) * lerp(1, 0.62, cave) + 0.10 * smooth(3, 0, reveal);
    // Snap the shadow frustum to texels so shadows do not swim.
    const g = this.span * 4;
    const x = Math.round(focus.x / g) * g, z = Math.round(focus.z / g) * g, y = Math.round(focus.y / g) * g;
    this.key.target.position.set(x, y, z);
    U.uFocus.value.set(x, z, this.reach);
    this.key.position.set(x, y, z).addScaledVector(U.uSunDir.value, 95);
  }
}
const CAVE_A = C('#1b2a58'), CAVE_B = C('#0f1536'), CAVE_FILL = C('#5f7fd6');
