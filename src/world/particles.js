// Pollen, spores, fireflies, leaves, petals, snow, mist and light shafts.
// Everything ambient is stateless: positions wrap around the camera in the
// vertex shader and drift with an integrated wind, so thousands cost nothing
// on the CPU.
import * as THREE from 'three';
import { rng } from '../core/noise.js';
import { GLSL, U } from '../core/shared.js';

const drift = { value: new THREE.Vector3() };
const uPx = { value: 1 };
export const particleClock = {
  update(dt, height) {
    const w = U.uWind.value;
    const s = w.z * 1.5 * dt;
    drift.value.x += w.x * s; drift.value.z += w.y * s;
    uPx.value = height;
  },
};

// Shared GLSL: ring of the wind magic shoves particles outwards.
const SHOVE = /* glsl */ `
  uniform vec3 uDrift; uniform float uPx;
  vec3 shove(vec3 w){
    vec2 d = w.xz - uGust.xy; float l = length(d) + .01;
    float f = uGust.w * smoothstep(uGust.z + 2., uGust.z - 5., l) * smoothstep(24., 6., l);
    w.xz += (d / l * .8 + vec2(-d.y, d.x) / l * .9) * f * 1.7; w.y += f * (1.2 + sin(l * 2. + uTime * 3.) * .6);
    return w;
  }
  vec3 wrapBox(vec3 seed, vec3 box, vec3 c){ vec3 q = seed * box; return q + floor((c - q) / box + .5) * box; }
`;

function points(n, seedN, material) {
  const r = rng(seedN), a = new Float32Array(n * 3), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a.set([r(), r(), r()], i * 3); b.set([r(), r(), r(), r()], i * 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.setAttribute('aRnd', new THREE.BufferAttribute(b, 4));
  const p = new THREE.Points(g, material);
  p.frustumCulled = false;
  p.renderOrder = 5;
  return p;
}
const glowMat = (vertexShader, fragmentShader, extra = {}, blending = THREE.AdditiveBlending) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending,
  uniforms: { ...U, uDrift: drift, uPx, ...extra },
  vertexShader: `${GLSL}${SHOVE}attribute vec4 aRnd; varying vec4 vC; ${vertexShader}`,
  fragmentShader: `${GLSL} varying vec4 vC; ${fragmentShader}`,
});

export function makeMotes(n) {
  return points(n, 5, glowMat(/* glsl */ `
    void main(){
      vec3 box = vec3(52., 15., 52.);
      float kind = aRnd.x; // <.4 pollen, <.68 spores, else fireflies
      vec3 fl = vec3(sin(uTime * (.4 + aRnd.y) + aRnd.z * 40.), sin(uTime * (.5 + aRnd.z) + aRnd.w * 30.), cos(uTime * (.35 + aRnd.w) + aRnd.y * 50.));
      vec3 mv = uDrift * (kind < .4 ? 1. : kind < .68 ? .35 : .05) + vec3(0., kind < .4 ? -uTime * .05 : kind < .68 ? uTime * .22 : 0., 0.);
      vec3 w = wrapBox(position + mv / box, box, cameraPosition);
      w += fl * (kind < .68 ? .5 : 1.9);
      float gy = groundAt(w.xz);
      float hgt = kind < .68 ? 9. : 3.4;
      w.y = max(gy, -1.) + .15 + fract(position.y + mv.y / hgt) * hgt + fl.y * .3;
      w = shove(w);
      vec4 s = seasonAt(w.xz), st = stateAt(w.xz), z = texture2D(uZones, gridUv(w.xz));
      float inCave = z.g;
      float amt, size; vec3 col;
      if (kind < .4) { amt = dot(s, vec4(1., .75, .35, .0)) * (1. - uNight * .6) * (1. - inCave); size = .032; col = vec3(1., .86, .5) * .9; }
      else if (kind < .68) { amt = max(dot(s, vec4(.55, .6, .8, .25)), inCave) * (.25 + uNight * .75) * (.35 + .65 * max(z.r, max(z.g, z.a))); size = .055; col = mix(vec3(.25, 1., .82), vec3(.78, .5, 1.), step(.5, aRnd.y) * max(z.a, z.g)); }
      else { float bl = .5 + .5 * sin(uTime * (1.1 + aRnd.y * 1.4) + aRnd.z * 60.); bl = max(bl, 0.); bl *= bl * bl; amt = dot(s, vec4(.55, 1., .45, .06)) * smoothstep(.25, .7, uNight) * bl * (1. - inCave); size = .075; col = vec3(1., .88, .34) * 1.9; }
      amt *= smoothstep(.15, .7, st.r) * step(aRnd.w, .25 + amt) * revealAt(w.xz);
      vec4 mvp = viewMatrix * vec4(w, 1.);
      float d = -mvp.z;
      vC = vec4(col, amt * smoothstep(26., 14., d) * smoothstep(.4, 1.6, d));
      gl_Position = projectionMatrix * mvp;
      gl_PointSize = clamp(size * uPx * projectionMatrix[1][1] / max(d, .1) * 2.2, 0., 60.) * step(.01, vC.a);
    }`, /* glsl */ `
    void main(){ float l = length(gl_PointCoord - .5) * 2.; float g = exp(-l * l * 5.) + smoothstep(.35, .05, l) * .8; gl_FragColor = vec4(vC.rgb * g * vC.a, g * vC.a); if (l > 1.) discard; }`));
}

export function makeSnow(n) {
  const p = points(n, 9, glowMat(/* glsl */ `
    void main(){
      vec3 box = vec3(40., 20., 40.);
      vec3 mv = uDrift * 1.3 + vec3(0., -uTime * (.75 + aRnd.x * .7), 0.);
      vec3 q = position; q.y = fract(q.y + mv.y / 20.);
      vec3 w = wrapBox(vec3(q.x + mv.x / 40., q.y, q.z + mv.z / 40.), box, cameraPosition);
      w.x += sin(uTime * .9 + aRnd.y * 30.) * .35; w.z += cos(uTime * .7 + aRnd.z * 30.) * .35;
      w = shove(w);
      float snow = seasonAt(w.xz).w * (1. - texture2D(uZones, gridUv(w.xz)).g);
      vec4 mvp = viewMatrix * vec4(w, 1.); float d = -mvp.z;
      vC = vec4(mix(uFogA * 1.5, vec3(1.), .6) * (1. - uNight * .45), snow * step(aRnd.w, snow) * smoothstep(22., 12., d) * smoothstep(.3, 1.4, d) * .85 * step(groundAt(w.xz), w.y));
      gl_Position = projectionMatrix * mvp;
      gl_PointSize = clamp((.022 + aRnd.x * .03) * uPx * projectionMatrix[1][1] / max(d, .1), 0., 26.) * step(.01, vC.a);
    }`, 'void main(){ float l = length(gl_PointCoord - .5) * 2.; if (l > 1.) discard; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(1., .3, l)); }', {}, THREE.NormalBlending));
  return p;
}

/** Tumbling leaves in autumn, petals in spring; Wind sends them flying. */
export function makeLeaves(n) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1, 1, 2);
  g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const r = rng(31), a = new Float32Array(n * 3), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a.set([r(), r(), r()], i * 3); b.set([r(), r(), r(), r()], i * 4); }
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(a, 3));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...U, uDrift: drift, uPx },
    vertexShader: /* glsl */ `${GLSL}${SHOVE}
      attribute vec3 aPos; attribute vec4 aRnd; varying vec2 vU; varying vec3 vCol, vW; varying float vPet;
      mat3 rot(vec3 a, float t){ a = normalize(a); float s = sin(t), c = cos(t), o = 1. - c; return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
      void main(){
        float H = 13.;
        vec3 box = vec3(46., H, 46.);
        float fall = uTime * (.42 + aRnd.x * .45);
        vec3 w = wrapBox(aPos + vec3(uDrift.x * 1.5 / 46., 0., uDrift.z * 1.5 / 46.), box, cameraPosition);
        float yy = fract(aPos.y - fall / H) * H;
        w.x += sin(fall * 1.7 + aRnd.y * 20.) * .8; w.z += cos(fall * 1.4 + aRnd.z * 20.) * .8;
        float gy = max(groundAt(w.xz), -.98);
        w.y = gy + max(yy - 1.2, .03 + aRnd.x * .02);
        float rest = smoothstep(1.35, 1.15, yy);
        vec3 w0 = w; w = shove(w); rest *= 1. - smoothstep(.02, .3, distance(w0, w));
        vec4 s = seasonAt(w.xz);
        float amt = s.z * 1. + s.x * .42 + s.y * .07 + uGust.w * .5 * (1. - s.w);
        amt *= (1. - texture2D(uZones, gridUv(w.xz)).g) * revealAt(w.xz);
        vPet = step(.3, s.x);
        float size = mix(.17, .075, vPet) * (.7 + aRnd.w * .7) * step(aRnd.w, amt) * smoothstep(23., 18., distance(w.xz, cameraPosition.xz));
        float sp = uTime * (1.5 + aRnd.y * 2.5) * (1. - rest) + aRnd.z * 6.28;
        vec3 p = position; p.z += p.y * p.y * .35;
        vec3 lying = vec3(p.x * cos(aRnd.z * 6.) - p.y * sin(aRnd.z * 6.), p.z * .4, p.x * sin(aRnd.z * 6.) + p.y * cos(aRnd.z * 6.));
        p = mix(rot(vec3(aRnd.x - .5, aRnd.y - .3, aRnd.z - .5), sp) * p, lying, rest);
        vec3 aut = aRnd.x < .33 ? vec3(.85,.30,.06) : aRnd.x < .7 ? vec3(.95,.58,.10) : vec3(.62,.14,.08);
        vCol = mix(mix(vec3(.38,.52,.14), aut, s.z), vec3(1.,.72,.82), vPet) * (.75 + aRnd.y * .4);
        vU = uv; vW = w + p * size; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
      }`,
    fragmentShader: /* glsl */ `${GLSL} varying vec2 vU; varying vec3 vCol, vW; varying float vPet;
      void main(){ vec2 u = vU * .5 + vec2(vPet > .5 ? .5 : 0., 0.); u.y = 1. - u.y; vec4 t = texture2D(uBits, u); if (t.a < .45) discard;
        vec3 V = normalize(vW - cameraPosition); vec3 c = vCol * (.35 + t.r * .8) * mix(1., .28, uNight) * (uFogA * .55 + .55) + vCol * uSunColor * pow(max(dot(V, uSunDir), 0.), 3.) * .7 * (1. - uNight * .6);
        gl_FragColor = vec4(applyFog(c, vW), 1.); }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Soft billboards: spray, ground mist, ash and the dark veils of wounds. */
export function makePuffs(list) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(2, 2);
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  const n = list.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4), r = rng(77);
  list.forEach((p, i) => { a.set([p.x, p.y, p.z, p.size], i * 4); b.set([p.kind, r(), r(), p.alpha ?? 0.3], i * 4); });
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uDrift: drift, uPx },
    vertexShader: /* glsl */ `${GLSL}${SHOVE} attribute vec4 aPos, aInfo; varying vec2 vP; varying vec4 vI; varying vec3 vW;
      void main(){
        vec3 w = aPos.xyz; float k = aInfo.x, t = uTime * (.05 + aInfo.y * .05) + aInfo.z;
        float cyc = fract(t);
        vec4 s = seasonAt(w.xz), st = stateAt(w.xz);
        if (k < .5) { w.y += cyc * 3.2; w.xz += (vec2(aInfo.y, aInfo.z) - .5) * cyc * 5.; } // spray
        else { w.xz += vec2(sin(t * 6.), cos(t * 5.)) * 1.3; w.y += sin(t * 7.) * .3; }
        w = shove(w);
        float a = aInfo.w;
        if (k < .5) a *= sin(cyc * 3.1416) * (1. - s.w * .85);
        else if (k < 1.5) a *= .34 + .55 * uNight;             // ground mist
        else if (k < 2.5) a *= smoothstep(.75, .2, st.r);     // ash
        else a *= smoothstep(.7, .15, st.r) * smoothstep(.75, .2, st.b); // dark veil
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = normalize(mix(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), vec3(0., 1., 0.), .5));
        float sz = aPos.w * (k < .5 ? .5 + cyc : 1.);
        vP = position.xy; w += (right * position.x + up * position.y * (k > .5 && k < 1.5 ? .35 : .8)) * sz * step(.004, a);
        float d = distance(w, cameraPosition);
        vI = vec4(k, aInfo.y, aInfo.z, a * smoothstep(1.5, 7., d) * revealAt(w.xz)); vW = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: /* glsl */ `${GLSL} varying vec2 vP; varying vec4 vI; varying vec3 vW;
      void main(){
        float l = length(vP); if (l > 1.) discard;
        float n = texture2D(uPaint, vP * .16 + vI.yz + uTime * .006).r;
        float a = smoothstep(1., .0, l + (n - .5) * .7) * vI.w;
        vec3 c = vI.x < 1.5 ? mix(uFogA, vec3(1.), .30) * mix(1., .62, uNight) + uFogSun * (.10 + .55 * pow(max(dot(normalize(vW - cameraPosition), uSunDir), 0.), 3.)) : vI.x < 2.5 ? mix(vec3(.16,.14,.15), vec3(.42,.38,.37), n) * mix(1., .4, uNight) : mix(vec3(.012,.008,.03), vec3(.10,.05,.18), n * n);
        gl_FragColor = vec4(applyFog(c, vW), a);
      }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 6;
  return m;
}

/** Slanted shafts of light between trunks. */
export function makeShafts(list) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0);
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  const a = new Float32Array(list.length * 4), r = rng(13);
  list.forEach((p, i) => a.set([p.x, p.y, p.z, p.w ?? 1 + r() * 1.8], i * 4));
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...U },
    vertexShader: /* glsl */ `${GLSL} attribute vec4 aPos; varying vec2 vP; varying float vA; varying vec3 vW;
      void main(){ vec3 dir = normalize(uSunDir + vec3(0., .55, 0.)); vec3 base = aPos.xyz; vec3 V = normalize(cameraPosition - base);
        vec3 side = normalize(cross(dir, V)); vec3 w = base + dir * position.y * 17. + side * position.x * aPos.w * (1.5 - position.y * .5);
        vP = vec2(position.x * 2., position.y); vA = smoothstep(4., 12., distance(cameraPosition, base)) * revealAt(base.xz); vW = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: /* glsl */ `${GLSL} varying vec2 vP; varying float vA; varying vec3 vW;
      void main(){ float n = texture2D(uPaint, vec2(vP.x * .09 + vW.x * .013, uTime * .008 + vW.z * .01)).r;
        float a = smoothstep(1., .1, abs(vP.x)) * smoothstep(0., .18, vP.y) * smoothstep(1., .45, vP.y) * smoothstep(.2, .85, n);
        gl_FragColor = vec4(mix(uSunColor, uFogSun, .4) * a * vA * mix(.26, .15, uNight), 1.); }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 4;
  return m;
}

/** A ring buffer of short-lived sparks for magic, healing and collecting. */
export class Sparks {
  constructor(n = 2600) {
    this.n = n; this.head = 0;
    const g = new THREE.BufferGeometry();
    this.a = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.v = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.c = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.k = new THREE.BufferAttribute(new Float32Array(n * 2).fill(-99), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.a); g.setAttribute('aVel', this.v); g.setAttribute('aCol', this.c); g.setAttribute('aLife', this.k);
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uDrift: drift, uPx },
      vertexShader: /* glsl */ `${GLSL}${SHOVE} attribute vec4 aVel, aCol; attribute vec2 aLife; varying vec4 vC; varying float vK;
        void main(){ float t = (uTime - aLife.x) / aLife.y; float life = step(0., t) * step(t, 1.);
          float s = t * aLife.y; vec3 w = position + aVel.xyz * (1. - exp(-s * 1.4)) / 1.4;
          w.y += aVel.w * s * s * .5; float sw = s * 2. + position.x * 9.;
          w.xz += vec2(sin(sw), cos(sw)) * .22 * s * step(-3., aVel.w);
          vK = step(aVel.w, -3.); vec4 mv = viewMatrix * vec4(w, 1.);
          vC = vec4(aCol.rgb, life * sin(3.1416 * pow(clamp(t, 0., 1.), .55)));
          gl_Position = projectionMatrix * mv; gl_PointSize = life * clamp(aCol.a * uPx * projectionMatrix[1][1] / max(-mv.z, .2), 0., 70.); }`,
      fragmentShader: 'varying vec4 vC; varying float vK; void main(){ vec2 q = (gl_PointCoord - .5) * 2.; q.x *= 1. + vK * 5.; float l = length(q); if (l > 1.) discard; gl_FragColor = vec4(vC.rgb * vC.a * (exp(-l * l * 4.) + smoothstep(.3, 0., l)), 1.); }',
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }

  /** velocity w is gravity: positive floats, strongly negative is rain. */
  emit(x, y, z, vx, vy, vz, g, color, size, life) {
    const i = this.head; this.head = (this.head + 1) % this.n;
    this.a.setXYZ(i, x, y, z); this.v.setXYZW(i, vx, vy, vz, g); this.c.setXYZW(i, color.r, color.g, color.b, size); this.k.setXY(i, U.uTime.value, life);
    this.touched = true;
  }

  burst(p, color, count = 60, speed = 3, size = 0.12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 1.4 - 0.4, r = Math.sqrt(1 - Math.min(1, u * u)), s = speed * (0.3 + Math.random());
      this.emit(p.x, p.y, p.z, Math.cos(a) * r * s, u * s + 0.8, Math.sin(a) * r * s, 0.35, color, size * (0.5 + Math.random()), 1.4 + Math.random() * 1.8);
    }
  }

  flush() {
    if (!this.touched) return;
    this.touched = false;
    for (const b of [this.a, this.v, this.c, this.k]) b.needsUpdate = true;
  }
}
