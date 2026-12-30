// One draw call of grass that follows the camera. Blades live on an endless
// lattice: each one keeps its place in the world and is recycled only when
// it falls off the edge of the patch, far from where you are looking.
import * as THREE from 'three';
import { WATER } from '../config.js';
import { rng } from '../core/noise.js';
import { enchant } from '../core/shared.js';

export function makeGrass(count, span) {
  const segs = 3;
  const pos = [], idx = [], t = [];
  for (let i = 0; i <= segs; i++) {
    const v = i / segs;
    if (i < segs) { pos.push(-1, v, 0, 1, v, 0); t.push(v, v); } else { pos.push(0, 1, 0); t.push(1); }
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    if (i < segs - 1) idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else idx.push(a, a + 1, a + 2);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  const seed = new Float32Array(count * 4), r = rng(91);
  const side = Math.ceil(Math.sqrt(count));
  for (let i = 0; i < count; i++) {
    seed.set([((i % side) + r()) / side * span, (Math.floor(i / side) + r()) / side * span, r(), r()], i * 4);
  }
  // Shuffle so that drawing fewer blades thins the field evenly.
  for (let i = count - 1; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    for (let k = 0; k < 4; k++) { const q = seed[i * 4 + k]; seed[i * 4 + k] = seed[j * 4 + k]; seed[j * 4 + k] = q; }
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;

  const uniforms = { uSpan: { value: span }, uCenter: { value: new THREE.Vector2() } };
  const mat = enchant(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    id: 'grass',
    uniforms,
    attrs: 'attribute vec4 aSeed;',
    pars: 'uniform float uSpan; uniform vec2 uCenter;',
    vary: 'varying vec4 vG;',
    world: /* glsl */ `
      vec2 b = aSeed.xy + floor((uCenter - aSeed.xy) / uSpan + .5) * uSpan;
      vec4 m = texture2D(uMask, gridUv(b));
      vec4 st = stateAt(b), s = seasonAt(b), z = texture2D(uZones, gridUv(b));
      float y = groundAt(b);
      float edge = distance(b, uCenter) / (uSpan * .5);
      float keep = smoothstep(.7, 1.9, distance(vec3(b.x, y + .2, b.y), cameraPosition)) * step(aSeed.z * .9 + .04, m.r) * smoothstep(1., .8, edge) * revealAt(b) * step(${WATER.toFixed(1)}, y);
      float clump = texture2D(uPaint, b * .045).r;
      float H = (.20 + .46 * clump + .34 * aSeed.w * aSeed.w) * dot(s, vec4(1., 1.22, 1.02, .55)) * (1. + z.r * .25 + z.a * .3) * (.55 + .45 * smoothstep(0., .8, st.r)) * (.82 + .75 * st.g) * (1. - m.g * .6);
      H *= smoothstep(.0, .5, keep);
      float a = aSeed.w * 43.7 + aSeed.z * 17.;
      vec2 f = vec2(cos(a), sin(a));
      float v = position.y;
      float w = mix(.0095, .019, aSeed.z) * (1. - v * v * .72) * (1. + edge * 2.4) * (1. + s.w * .3);
      root = vec3(b.x, y - .02, b.y);
      wp = root + vec3(f.x, 0., f.y) * position.x * w + vec3(0., v * H, 0.);
      wp.xz += vec2(-f.y, f.x) * v * v * H * (.18 + .38 * aSeed.z);
      wp = bend(wp, root, v * v * H, 1.15, 1.7);
      vG = vec4(v, aSeed.w, H, st.r);
    `,
    color: /* glsl */ `
      vec2 p = vWorld.xz;
      vec4 s = seasonAt(p), st = stateAt(p);
      float br = texture2D(uPaint, p * .115).r * .6 + texture2D(uPaint, p * .031 + .37).r * .4;
      vec3 c = meadowTint(p, s, st, clamp(vG.x * .85 + (br - .5) * .55 + (vG.y - .5) * .28, 0., 1.));
      c = mix(c, vec3(.93,.96,1.), s.w * smoothstep(.45, 1., vG.x) * .8);
      diffuseColor.rgb = c * mix(.40, 1.16, smoothstep(0., .9, vG.x));
      occl = mix(.45, 1.05, vG.x);
      nrm = normalize((viewMatrix * vec4(normalize(vec3((vG.y - .5) * .7, 1., (fract(vG.y * 7.) - .5) * .7)), 0.)).xyz);
      vec3 V = normalize(vWorld - cameraPosition);
      float sun = sunAt(vWorld);
      glow += c * uSunColor * pow(max(dot(V, uSunDir), 0.), 3.) * vG.x * .62 * (1. - uNight * .6) * sun;
      float gloss = pow(max(dot(reflect(V, normalize(vec3((vG.y - .5) * .9, 1., (fract(vG.y * 7.) - .5) * .9))), uSunDir), 0.), 22.);
      glow += uSunColor * gloss * smoothstep(.35, 1., vG.x) * .16 * (1. - uNight * .5) * sun;
      // a few tips carry light after dark
      float tip = step(.94, vG.y) * smoothstep(.75, 1., vG.x) * uNight * st.r * (1. - s.w * .6);
      glow += mix(vec3(.25,1.,.8), vec3(1.,.7,.95), texture2D(uZones, gridUv(p)).a) * tip * 1.5 * uGlow;
    `,
    flatNormal: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.setCenter = (x, z) => uniforms.uCenter.value.set(x, z);
  return mesh;
}
