// Bark, leaves, flowers, stone and crystal. Each palette lists a shaded and
// a lit colour for spring, summer, autumn and winter.
import * as THREE from 'three';
import { enchant, shadowOf } from '../core/shared.js';

const ATTR = 'attribute vec4 aData; attribute vec3 aCenter;';
const colors = (list) => ({ value: list.map((c) => new THREE.Color(c)) });

const PALETTES = {
  elder: [['#1d4a3a', '#a9cf5c'], ['#123b30', '#7fb04a'], ['#6b2418', '#f0a03c'], ['#5b7488', '#e8f1f7']],
  whisper: [['#2c5c46', '#cfe08a'], ['#1c4d3a', '#a5c85a'], ['#8a4a12', '#ffd257'], ['#5b7488', '#e8f1f7']],
  willow: [['#1f5548', '#a6dca0'], ['#134238', '#6fbf8c'], ['#70501c', '#e8c65a'], ['#54708a', '#dcebf5']],
  spire: [['#0f3a3a', '#4f9a7a'], ['#0c332f', '#3f8764'], ['#123a38', '#5a9272'], ['#1f4a55', '#e6f0f5']],
  blossom: [['#a34a72', '#ffd9e4'], ['#1f5a40', '#9fce6a'], ['#8f2a30', '#ff8a5c'], ['#6f7fa0', '#f3eefa']],
  heart: [['#1f5a4c', '#c8e88a'], ['#144a3c', '#94cf6a'], ['#7a3018', '#ffbe55'], ['#5f86a6', '#e6fbff']],
  ivy: [['#1e4f34', '#8fc060'], ['#173f2c', '#6fa84c'], ['#6e1f22', '#d8553a'], ['#3c5a55', '#c9d9da']],
  fern: [['#164838', '#8cd06c'], ['#10402f', '#5fae54'], ['#6a2d14', '#ee8b3e'], ['#4a6a7c', '#d8e8f0']],
  bush: [['#1c4a35', '#98c860'], ['#123b2a', '#6ea548'], ['#6e2a1a', '#e7893a'], ['#5b7488', '#e8f1f7']],
};
// How much canopy survives each season.
const KEEP = { spire: [1, 1, 1, 1], fern: [1, 1, 0.9, 0.3], ivy: [1, 1, 0.9, 0.35], bush: [1, 1, 0.9, 0.18], heart: [1, 1, 0.92, 0.42], blossom: [1, 1, 0.75, 0.05] };

const GROWN = /* glsl */ `
  vec4 st = stateAt(root.xz), s = seasonAt(root.xz);
  float rv = revealAt(root.xz);
  float rnd = hash12(root.xz * 3.7);
`;
const SCALE_UP = 'wp = root + (wp - root) * smoothstep(0., 1., clamp(rv * 1.35 - rnd * .35, 0., 1.)) * (.93 + .16 * st.g);';

/** Leaves on cards. `map` picks the atlas; `flex` scales the wind. */
export function leafMaterial(kind, { map = 'uFoliage', flex = 0.055, touch = 0, card = 1, climb = false, garden = false } = {}) {
  const pal = PALETTES[kind];
  const keep = garden ? [1, 1, 1, 1] : KEEP[kind] || [1, 1, 0.8, 0.07];
  const uniforms = { uLo: colors(pal.map((p) => p[0])), uHi: colors(pal.map((p) => p[1])), uKeep: { value: new THREE.Vector4(...keep) }, uGrow: { value: 1 } };
  const opts = {
    id: `leaf-${kind}-${map}-${climb}-${garden}`,
    uniforms,
    attrs: ATTR,
    pars: 'uniform vec3 uLo[4], uHi[4]; uniform vec4 uKeep; uniform float uGrow;',
    vary: 'varying vec4 vL; varying vec2 vUvL; varying float vRnd;',
    local: 'vUvL = uv;',
    world: /* glsl */ `
      ${GROWN}
      float keep = dot(s, uKeep) * mix(.10, 1., smoothstep(.15, .7, st.r));
      float leaf = ${card ? 'smoothstep(-.02, .14, keep - aData.b * .97)' : '1.'} * (.88 + .3 * st.g);
      ${climb ? 'leaf *= smoothstep(0., .08, (.35 + st.g * 1.1) * uGrow - aData.a);' : ''}
      vec4 pc = vec4(aCenter, 1.);
      #ifdef USE_INSTANCING
        pc = instanceMatrix * pc;
      #endif
      vec3 pivot = (modelMatrix * pc).xyz;
      leaf *= smoothstep(2.2, 6., distance(pivot, cameraPosition)); // leaves draw back from the lens
      wp = mix(pivot, wp, leaf);
      ${SCALE_UP}
      float h = max(0., wp.y - root.y);
      float fl = aData.g * ${flex.toFixed(3)} * ${touch ? '(h + .25)' : 'sqrt(h) * 1.6'};
      vec2 flut = windAt(pivot.xz + pivot.y * .7);
      wp = bend(wp, root, fl, 1., ${touch.toFixed(2)});
      float ph = aData.b * 40. + uTime * (2.2 + aData.b * 2.);
      wp += vec3(sin(ph), cos(ph * 1.3) * .6, sin(ph * .8)) * length(flut) * .055 * aData.g;
      vL = vec4(aData.r, aData.b, aData.a, st.r); vRnd = rnd;
    `,
    color: /* glsl */ `
      vec4 tx = texture2D(${map}, vUvL);
      float al = tx.a * (1. + max(0., log2(max(fwidth(vUvL.x), fwidth(vUvL.y)) * 2048.)) * .24);
      #ifdef ALPHA_TO_COVERAGE
        al = clamp((al - .46) / max(fwidth(al), .0001) + .5, 0., 1.);
        if (al <= 0.) discard;
        diffuseColor.a = al;
      #else
        if (al < .46) discard;
      #endif
      vec4 s = seasonAt(vWorld.xz);
      vec3 lo = uLo[0] * s.x + uLo[1] * s.y + uLo[2] * s.z + uLo[3] * s.w;
      vec3 hi = uHi[0] * s.x + uHi[1] * s.y + uHi[2] * s.z + uHi[3] * s.w;
      float br = texture2D(uPaint, vWorld.xz * .06 + vWorld.y * .05).r;
      float k = clamp(vL.x * .80 + tx.r * .70 + (br - .5) * .5 - .50, 0., 1.);
      vec3 c = mix(lo, hi, k);
      c = mix(c, c * mix(vec3(.72,.95,1.1), vec3(1.22,1.02,.78), vRnd), .75);
      c = mix(c, mix(vec3(.13,.10,.09), vec3(.42,.34,.26), k), 1. - smoothstep(.1, .8, vL.w));
      vec3 nw = normalize((vec4(nrm, 0.) * viewMatrix).xyz);
      float snow = s.w * smoothstep(.15, .7, nw.y + (tx.r - .5) * .9);
      c = mix(c, vec3(.92,.96,1.), snow * .9);
      diffuseColor.rgb = c * mix(.58, 1.14, vL.x);
      occl = mix(.72, 1.12, vL.x) * mix(.85, 1.1, tx.r);
      #ifndef DEPTH_PACKING
        vec3 V = normalize(vWorld - cameraPosition);
        float thru = pow(max(dot(V, uSunDir), 0.), 3.) * (.35 + .65 * vL.x);
        glow += c * uSunColor * thru * (.18 + tx.r * .62) * (1. - uNight * .75) * sunAt(vWorld);
        float edgeLit = pow(1. - abs(dot(V, nw)), 3.) * max(0., dot(nw, uSunDir) * .5 + .5);
        glow += hi * uSunColor * edgeLit * .16 * vL.x * (1. - uNight * .7);
        ${kind === 'heart' ? 'glow += mix(vec3(1.,.74,.32), vec3(.45,1.,.80), step(.6, fract(vL.y * 53.))) * smoothstep(.80, .97, vL.y) * tx.r * (.25 + uNight) * .9 * uGlow;' : ''}
        ${kind === 'fern' ? 'glow += hi * smoothstep(.45, 1., vL.z) * tx.r * uNight * .9 * vL.w * uGlow;' : ''}
        ${kind === 'blossom' ? 'glow += hi * uNight * .10 * vL.w * uGlow;' : ''}
      #endif
    `,
    flatNormal: true,
    cutout: true,
  };
  const mat = enchant(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), opts);
  mat.userData.shadow = shadowOf(opts);
  mat.userData.uniforms = uniforms;
  return mat;
}

/** Bark and roots; `climb` grows a vine stem along its length. */
export function barkMaterial(kind, { climb = false } = {}) {
  const tone = { elder: ['#2b2230', '#a08674'], whisper: ['#5b5560', '#efe6d8'], willow: ['#2c2a30', '#8f8672'], spire: ['#2a1f28', '#8a6555'], blossom: ['#33222e', '#a3786f'], heart: ['#2f2632', '#b9987c'], mooncap: ['#4c4668', '#efe3ea'], vine: ['#2a2a22', '#6d7a48'], bramble: ['#120e14', '#4b3b42'] }[kind];
  const glowCol = { heart: '#ffd27a', mooncap: '#7ff5dd', bramble: '#c8324a' }[kind] || '#000000';
  const uniforms = { uDark: { value: new THREE.Color(tone[0]) }, uLite: { value: new THREE.Color(tone[1]) }, uGlowCol: { value: new THREE.Color(glowCol) }, uPulse: { value: 0 }, uGrow: { value: 1 } };
  const opts = {
    id: `bark-${kind}-${climb}`,
    uniforms,
    attrs: ATTR,
    pars: 'uniform vec3 uDark, uLite, uGlowCol; uniform float uPulse, uGrow;',
    vary: 'varying vec4 vB; varying vec2 vUvB; varying float vH;',
    local: 'vUvB = uv; vB = aData;',
    world: /* glsl */ `
      ${GROWN}
      ${climb ? 'float up = smoothstep(0., .06, (.35 + st.g * 1.1) * uGrow - aData.a); wp = mix(wp, wp - normalize(vec3(wp.xz - root.xz, 0.).xzy + 1e-4) * .08, 1. - up); if (up < .01) wp = root;' : ''}
      ${kind === 'bramble' ? 'wp = root + (wp - root) * smoothstep(.72, .25, st.r) * rv;' : SCALE_UP}
      vH = wp.y - root.y;
      wp = bend(wp, root, aData.g * .055 * sqrt(max(0., vH)) * 1.6, 1., 0.);
    `,
    color: /* glsl */ `
      vec4 s = seasonAt(vWorld.xz);
      vec2 bu = vUvB * vec2(1., 1.15);
      float b = ${kind === 'mooncap' || kind === 'whisper' ? 'texture2D(uMatter, vUvB).r * .4 + .45' : 'texture2D(uDetail, bu).g'};
      float d = texture2D(uPaint, vWorld.xz * .2 + vWorld.y * .23).g;
      float strokes = texture2D(uMatter, vUvB * 2.3).r;
      float k = clamp(b * .62 + strokes * .22 + d * .24 - .06, 0., 1.);
      vec3 c = mix(uDark, uLite, k);
      c = mix(c, c * mix(vec3(.86,.96,1.10), vec3(1.14,1.0,.84), texture2D(uPaint, vWorld.xz * .05 + vWorld.y * .06).b), .8);
      ${kind === 'bramble' || kind === 'vine' || kind === 'mooncap' ? '' : `nrm = relief(nrm, -vViewPosition, uDetail, bu, vec3(0., 1., 0.), ${kind === 'whisper' ? '.012' : kind === 'heart' ? '.15' : '.060'} * smoothstep(60., 12., distance(vWorld, cameraPosition)));
      occl = mix(.5, 1.1, b);`}
      ${kind === 'whisper' ? 'c = mix(c, uDark * .5, smoothstep(.72, .86, texture2D(uMatter, vUvB.yx * vec2(1.7, .6)).r) * .85);' : ''}
      ${kind === 'mooncap' ? 'c = mix(c, mix(vec3(.16,.13,.38), vec3(.62,.44,.86), k), step(.8, vB.a)); c = mix(c, vec3(.55,.9,.85), step(.8, vB.a) * vB.b);' : ''}
      vec3 nw = normalize((vec4(nrm, 0.) * viewMatrix).xyz);
      ${kind === 'bramble' || kind === 'vine' ? '' : `
      float moss = smoothstep(.42, .82, nw.y * .55 + d * .42 + (1. - b) * .16 + smoothstep(2.4, 0., vH) * .30) * (1. - s.w);
      c = mix(c, bySeason(s, vec3(.20,.38,.12), vec3(.15,.33,.11), vec3(.36,.30,.09), vec3(.3)) * (.6 + d * .8), moss * .85);`}
      c = mix(c, vec3(.92,.95,1.), s.w * smoothstep(.45, .8, nw.y + (d - .5) * .5) * .9);
      diffuseColor.rgb = c * mix(.35, 1.08, vB.r);
      float beat = .55 + .45 * sin(uTime * 1.1 - vH * .55 + vUvB.x * 3.);
      glow += uGlowCol * vB.b * (${kind === 'heart' ? '(.10 + .55 * smoothstep(.35, .9, b)) * beat * (.35 + uNight * .8) + uPulse * vB.b' : kind === 'mooncap' ? '(.18 + uNight * 1.3) * (.75 + .25 * beat)' : '.35'}) * uGlow;
    `,
    flatNormal: true,
  };
  const mat = enchant(new THREE.MeshLambertMaterial(), opts);
  mat.userData.shadow = shadowOf(opts, THREE.FrontSide);
  mat.userData.uniforms = uniforms;
  return mat;
}

const FLOWER = {
  moonbell: { petal: ['#6f5bd6', '#e4dcff'], second: ['#d8b8ff', '#ffffff'], glow: '#a08bff', live: [1, 0.85, 0.25, 0] },
  sunwhorl: { petal: ['#e07a2e', '#ffe08a'], second: ['#c9443a', '#ffb45c'], glow: '#ffb347', live: [0.45, 1, 0.55, 0] },
  frostlily: { petal: ['#7fb6e8', '#ffffff'], second: ['#5f8fe0', '#d8f4ff'], glow: '#8fe4ff', live: [0.2, 0.05, 0.1, 1] },
  glasscap: { petal: ['#1f8f8a', '#b8fff0'], second: ['#8fb8b0', '#eafff8'], glow: '#4ff2cf', live: [0.55, 0.6, 1, 0.4] },
  starmoss: { petal: ['#e58fb8', '#fff4f7'], second: ['#ffb83d', '#ffe89a'], glow: '#ffd3e4', live: [1, 0.8, 0.12, 0] },
  reed: { petal: ['#8a4f2a', '#e8b070'], second: ['#8a4f2a', '#e8b070'], glow: '#ffcf8a', live: [0.9, 1, 1, 0.6] },
  lilypad: { petal: ['#d86a9c', '#ffe6f0'], second: ['#ffb84d', '#fff0b0'], glow: '#ff9fd0', live: [1, 1, 0.5, 0] },
  starflower: { petal: ['#5a3fc0', '#ffb3e0'], second: ['#ff9ac8', '#fff2c8'], glow: '#c79bff', live: [1, 1, 0.85, 0.55] },
};

/** Solid flowers and mushrooms. In the garden they ignore the season. */
export function flowerMaterial(kind, { flex = 0.55, touch = 0.9, garden = false } = {}) {
  const f = FLOWER[kind];
  const pair = (p) => ({ value: p.map((c) => new THREE.Color(c)) });
  const uniforms = { uPet: pair(f.petal), uSec: pair(f.second), uGlowCol: { value: new THREE.Color(f.glow) }, uLive: { value: new THREE.Vector4(...f.live) } };
  const opts = {
    id: `flower-${kind}-${garden}`,
    uniforms,
    attrs: ATTR,
    pars: 'uniform vec3 uPet[2], uSec[2], uGlowCol; uniform vec4 uLive;',
    vary: 'varying vec4 vF; varying float vRnd, vHp;',
    local: 'vF = aData;',
    world: /* glsl */ `
      ${GROWN}
      ${garden ? '' : `
      float live = dot(s, uLive) * smoothstep(.2, .75, st.r) * (.62 + st.g * 1.05);
      float up = smoothstep(0., .22, live - rnd * .98);
      wp = root + (wp - root) * up * rv * (.85 + st.g * .5);
      if (up < .01) wp = root - vec3(0., 1., 0.);`}
      float h = max(0., wp.y - root.y);
      wp = bend(wp, root, h, aData.g * ${flex.toFixed(2)}, ${touch.toFixed(2)});
      vRnd = rnd; vHp = st.r;
    `,
    color: /* glsl */ `
      vec4 s = seasonAt(vWorld.xz);
      float br = texture2D(uPaint, vWorld.xz * .9 + vWorld.y * .7).r;
      float k = clamp(vF.r * 1.15 - .25 + (br - .5) * .35, 0., 1.);
      vec3 stem = meadowTint(vWorld.xz, vec4(s.x, s.y + s.w * .5, s.z, s.w * .5), vec4(1., .4, 0., 0.), k * .8);
      vec3 pet = mix(uPet[0], uPet[1], k);
      pet = mix(pet, pet.gbr, (vRnd - .5) * .28);
      vec3 sec = mix(uSec[0], uSec[1], k);
      pet = max(pet, vec3(0.));
      vec3 c = vF.b < .25 ? stem : (vF.b < .75 ? sec : pet);
      diffuseColor.rgb = c * mix(.55, 1.05, vF.r);
      vec3 V = normalize(vWorld - cameraPosition);
      glow += c * uSunColor * pow(max(dot(V, uSunDir), 0.), 3.) * .35 * (1. - uNight * .6);
      glow += uGlowCol * vF.a * (.10 + uNight * 1.25) * (.8 + .2 * sin(uTime * 1.3 + vRnd * 30.)) * uGlow;
    `,
  };
  const mat = enchant(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), opts);
  mat.userData.shadow = shadowOf(opts);
  return mat;
}

/** Stone of every kind: moss, lichen, carved runes and cavern veins. */
export function stoneMaterial(kind = 'rock') {
  const rune = { ruin: '#8fe9ff', cavern: '#5ff0e0', step: '#ffd98a' }[kind] || '#9fe';
  const uniforms = { uRune: { value: new THREE.Color(rune) }, uWake: { value: 0 } };
  const opts = {
    id: `stone-${kind}`,
    uniforms,
    attrs: ATTR,
    pars: 'uniform vec3 uRune; uniform float uWake;',
    vary: 'varying vec4 vS; varying vec3 vNw; varying vec3 vP;',
    local: 'vS = aData;',
    world: /* glsl */ `
      float rv = revealAt(root.xz);
      wp.y -= (1. - rv) * 7.;
      ${kind === 'step' ? 'wp = root + (wp - root) * smoothstep(.12, .5, stateAt(root.xz).b); wp.y -= (1. - smoothstep(.12, .5, stateAt(root.xz).b)) * .6;' : ''}
      vec3 on = normal;
      #ifdef USE_INSTANCING
        on = mat3(instanceMatrix) * on;
      #endif
      vNw = normalize(mat3(modelMatrix) * on);
      vP = ${kind === 'island' ? 'position' : 'wp'};
    `,
    color: /* glsl */ `
      vec4 s = seasonAt(vWorld.xz), st = stateAt(vWorld.xz);
      vec3 w3 = pow(abs(vNw), vec3(4.)); w3 /= w3.x + w3.y + w3.z;
      vec3 q = vP * ${kind === 'ruin' ? '.30' : '.13'};
      vec3 mt = texture2D(uMatter, q.zy).rgb * w3.x + texture2D(uMatter, q.xz).rgb * w3.y + texture2D(uMatter, q.xy).rgb * w3.z;
      vec3 pt = texture2D(uPaint, q.zy * 1.3).rgb * w3.x + texture2D(uPaint, q.xz * 1.3).rgb * w3.y + texture2D(uPaint, q.xy * 1.3).rgb * w3.z;
      vec3 c = mix(${{ ruin: 'vec3(.20,.20,.25), vec3(.80,.76,.66)', cavern: 'vec3(.055,.065,.14), vec3(.34,.36,.50)', island: 'vec3(.19,.16,.24), vec3(.80,.69,.63)' }[kind] || 'vec3(.12,.14,.19), vec3(.56,.56,.55)'}, clamp(mt.g * .75 + pt.g * .3, 0., 1.));
      vec2 ru = w3.x > .5 ? vP.zy : (w3.y > .5 ? vP.xz : vP.xy);
      float rk = ${kind === 'ruin' ? '.34' : '.21'};
      float chip = texture2D(uDetail, ru * rk).b, grit = texture2D(uDetail, ru * rk * 3.1).b;
      c *= (.60 + .52 * chip + .22 * grit) * (.86 + .28 * vS.a);
      c = mix(c, vec3(.55,.58,.34), smoothstep(.72, .86, pt.r) * smoothstep(.4, .6, pt.b) * ${kind === 'cavern' ? '0.' : '.5'});
      vec3 green = meadowTint(vWorld.xz, s, vec4(max(st.r, ${kind === 'island' ? '1.' : '.4'}), .3, 0., 0.), clamp(pt.r * .8 + pt.g * .2, 0., 1.));
      c = mix(c, green, smoothstep(.25, .6, vS.g + (pt.g - .5) * .5));
      ${kind === 'cavern' ? 'float inside = smoothstep(23., 20., length(vWorld.xz - vec2(-46., -66.))) * smoothstep(12.6, 11., vWorld.y);' : 'float inside = 0.;'}
      c = mix(c, vec3(.92,.95,1.), s.w * smoothstep(.45, .75, vNw.y + (pt.r - .5) * .5) * (1. - inside) * .92);
      diffuseColor.rgb = c * mix(.28, 1.06, vS.r);
      ${kind === 'cavern' ? `
        glow += c * inside * vec3(.10,.16,.30) * vS.r;
        glow += mix(uRune, vec3(.75,.45,1.), smoothstep(.35, .7, pt.b)) * vS.b * (.35 + .65 * mt.b) * inside * (.6 + .4 * sin(uTime * .7 + vWorld.x * .4 + vWorld.y)) * .9;` : `
        glow += uRune * vS.b * (.12 + uNight * .5 + smoothstep(.1, .6, st.b) * 1.1 + uWake) * (.75 + .25 * sin(uTime * 1.6 + vWorld.y * 2.)) * uGlow;`}
      nrm = relief(nrm, -vViewPosition, uDetail, ru * rk, vec3(0., 0., 1.), ${kind === 'ruin' ? '.07' : '.16'} * smoothstep(80., 14., distance(vWorld, cameraPosition)));
      occl = mix(.5, 1.05, vS.r) * mix(.8, 1.1, chip);
    `,
    flatNormal: true,
  };
  const mat = enchant(new THREE.MeshLambertMaterial(), opts);
  mat.userData.shadow = shadowOf(opts, THREE.DoubleSide);
  mat.userData.uniforms = uniforms;
  return mat;
}

/** Crystals are faked: fresnel edges, a refracted painting inside, inner fire. */
export function crystalMaterial() {
  return enchant(new THREE.MeshLambertMaterial({ flatShading: false }), {
    id: 'crystal',
    attrs: ATTR,
    vary: 'varying vec4 vC; varying float vR;',
    local: 'vC = aData;',
    world: 'float rv = revealAt(root.xz) * smoothstep(1., 3.4, distance(root.xz, cameraPosition.xz)); wp = root + (wp - root) * rv; vR = hash12(root.xz * 5.1);',
    color: /* glsl */ `
      vec4 st = stateAt(vWorld.xz);
      vec3 V = normalize(vWorld - cameraPosition);
      vec3 N = normalize((vec4(nrm, 0.) * viewMatrix).xyz);
      vec3 R = refract(V, N, .72);
      float in1 = texture2D(uPaint, R.xz * .35 + vWorld.xy * .22 + vC.a).r;
      float in2 = texture2D(uMatter, R.xy * .5 + vWorld.zy * .3).b;
      float fr = pow(1. - max(0., -dot(V, N)), 2.5);
      float t = fract(vC.a * .5 + vR);
      vec3 a = t < .33 ? vec3(.10,.62,.72) : (t < .66 ? vec3(.40,.25,.85) : vec3(.88,.32,.62));
      vec3 b = t < .33 ? vec3(.62,1.,.92) : (t < .66 ? vec3(.80,.72,1.) : vec3(1.,.80,.78));
      float awake = mix(.12, 1., smoothstep(.2, .85, st.r)) * (1. + st.b * .7);
      diffuseColor.rgb = mix(a * .35, b, in1 * .5 + vC.b * .3);
      glow += (a * (.16 + in1 * .45) + b * (in2 * .5 + fr * .55) + b * pow(vC.b, 3.) * .28) * awake * (.75 + .25 * sin(uTime * .6 + vR * 20. + vC.b * 2.)) * (.65 + .5 * uNight);
    `,
    flatNormal: true,
  });
}
