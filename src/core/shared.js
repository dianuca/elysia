// One set of uniforms and GLSL helpers that every material in the forest
// shares. Season, wind, magic and healing are functions of world position,
// so grass, leaves, water and sky always agree about what is happening where.
import * as THREE from 'three';
import { HALF } from '../config.js';

export const ACTORS = 10;

export const U = {
  uTime: { value: 0 },
  uReveal: { value: 0 }, // radius of the world that exists yet (opening sequence)
  uNight: { value: 0.3 },
  uSeasonA: { value: new THREE.Vector4(1, 0, 0, 0) },
  uSeasonB: { value: new THREE.Vector4(1, 0, 0, 0) },
  uWave: { value: new THREE.Vector3(0, 0, 999) }, // the change of season, sweeping outwards
  uWind: { value: new THREE.Vector4(0.8, 0.6, 0.5, 0) }, // direction, strength, travelled phase
  uGust: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, z, radius, strength
  uCast: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, z, radius, intensity
  uCastColor: { value: new THREE.Color('#ffd98a') },
  uActors: { value: Array.from({ length: ACTORS }, () => new THREE.Vector4(0, -99, 0, 0)) },
  uState: { value: null },
  uHeight: { value: null },
  uMask: { value: null },
  uZones: { value: null },
  uPaint: { value: null },
  uMatter: { value: null },
  uFoliage: { value: null },
  uBits: { value: null },
  uDetail: { value: null }, // relief: soil, bark, stone
  uShade: { value: null }, // baked canopy: r shelter, g cast shadow
  uFocus: { value: new THREE.Vector3(0, 0, 40) }, // x, z, reach of the live shadow map
  uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.45, -0.7).normalize() },
  uSunColor: { value: new THREE.Color('#ffe2b0') },
  uFogA: { value: new THREE.Color('#9fb7c9') },
  uFogB: { value: new THREE.Color('#7f9cc0') },
  uFogSun: { value: new THREE.Color('#ffd9a8') },
  uFog: { value: new THREE.Vector4(0.0105, 0, 0.12, 0.96) }, // density, floor, falloff, max
  uWisp: { value: new THREE.Vector3() },
  uGlow: { value: 1 }, // global bioluminescence
};

export const GLSL = /* glsl */ `
#define HALF ${HALF.toFixed(1)}
uniform float uTime, uReveal, uNight, uGlow;
uniform vec4 uSeasonA, uSeasonB, uWind, uGust, uCast, uFog;
uniform vec3 uWave, uSunDir, uSunColor, uFogA, uFogB, uFogSun, uCastColor, uWisp;
uniform vec4 uActors[${ACTORS}];
uniform sampler2D uState, uHeight, uMask, uZones, uPaint, uMatter, uFoliage, uBits, uDetail, uShade;
uniform vec3 uFocus;

float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 worldUv(vec2 p){ return p / (2. * HALF) + .5; }
vec2 gridUv(vec2 p){ return ((p / (2. * HALF) + .5) * 260. + .5) / 261.; } // baked 261x261 grids
float groundAt(vec2 p){ return texture2D(uHeight, gridUv(p)).r; }
vec4 seasonAt(vec2 p){
  float d = distance(p, uWave.xy) + sin(p.x * .31) * 2. + sin(p.y * .27 + p.x * .11) * 2.5;
  return mix(uSeasonA, uSeasonB, 1. - smoothstep(uWave.z - 16., uWave.z, d));
}
// r health, g growth, b light, a wetness
vec4 stateAt(vec2 p){ return texture2D(uState, worldUv(p)); }
float revealAt(vec2 p){ return 1. - smoothstep(uReveal * .72, uReveal, length(p) + sin(atan(p.y, p.x) * 9.) * uReveal * .05); }
vec3 bySeason(vec4 s, vec3 a, vec3 b, vec3 c, vec3 d){ return a * s.x + b * s.y + c * s.z + d * s.w; }

vec2 windAt(vec2 p){
  float gust = texture2D(uPaint, p * .0055 - uWind.xy * uWind.w * .011).b;
  float ripple = sin(dot(p, uWind.xy) * .9 - uWind.w * 2.6) * .5 + .5;
  vec2 w = uWind.xy * uWind.z * (.15 + gust * gust * 1.7 + ripple * .22 * gust);
  vec2 d = p - uGust.xy; float l = length(d) + .001;
  float ring = exp(-pow((l - uGust.z) / 3.2, 2.)) * uGust.w * smoothstep(26., 8., l);
  return w + d / l * ring;
}
vec2 pushAt(vec3 p){
  vec2 o = vec2(0.);
  for (int i = 0; i < ${ACTORS}; i++) {
    vec4 a = uActors[i];
    vec2 d = p.xz - a.xz; float l = length(d);
    float r = abs(a.w);
    if (l < r && abs(p.y - a.y) < 2.4) { float f = 1. - l / r; o += d / (l + .05) * f * (2. - f); }
  }
  return o;
}
// Bends a vertex h metres above its root.
vec3 bend(vec3 wp, vec3 root, float h, float flex, float touch){
  vec2 b = windAt(root.xz) * flex;
  if (touch > 0.) b += pushAt(root) * touch;
  float m = length(b); b *= 1. / (1. + m * .45);
  wp.xz += b * h; wp.y -= dot(b, b) * h * .42;
  return wp;
}

// Slow cloud shadows, and the shade of trees beyond the live shadow map.
float sunAt(vec3 w){
  vec2 p = w.xz - uSunDir.xz / uSunDir.y * w.y;
  float n = texture2D(uPaint, p * .0040 + uWind.xy * uTime * .0011).b * .62 + texture2D(uPaint, p * .0105 - uWind.yx * uTime * .0013).r * .38;
  float cloud = mix(1., smoothstep(.34, .56, n), .46 * (1. - uNight * .6));
  float far = smoothstep(uFocus.z * .72, uFocus.z * .94, distance(w.xz, uFocus.xy));
  float leafy = dot(seasonAt(w.xz), vec4(1., 1., .8, .3));
  return cloud * (1. - texture2D(uShade, gridUv(w.xz)).g * far * .8 * leafy * smoothstep(6., 1.5, w.y - groundAt(w.xz)));
}
// Less sky reaches the forest floor.
float skyAt(vec3 w){
  float leafy = dot(seasonAt(w.xz), vec4(1., 1., .85, .35));
  return 1. - texture2D(uShade, gridUv(w.xz)).r * .36 * leafy * smoothstep(5., .5, w.y - groundAt(w.xz));
}
vec3 applyFog(vec3 c, vec3 w){
  c = max(c, vec3(0.));
  vec3 d = w - cameraPosition; float L = length(d); vec3 v = d / L;
  float low = exp(-max(w.y - uFog.y, 0.) * uFog.z);
  float f = 1. - exp(-pow(L * uFog.x, 1.55) * (.5 + low * .7));
  float s = pow(max(dot(v, uSunDir), 0.), 7.);
  vec3 fc = mix(uFogA, uFogB, clamp(v.y * 2.5 + .25, 0., 1.));
  fc = mix(fc, uFogSun, s * .5);
  return mix(c, fc, f * uFog.w) * revealAt(w.xz);
}
// The ring of coloured light around whoever is casting.
vec3 castLight(vec3 w){
  if (uCast.w < .001) return vec3(0.);
  float l = distance(w.xz, uCast.xy);
  float n = texture2D(uPaint, w.xz * .11 + uTime * .02).g;
  float ring = exp(-pow((l - uCast.z + n * .9) / .55, 2.));
  float fill = smoothstep(uCast.z, 0., l) * .22;
  return uCastColor * (ring * (.5 + n) + fill) * uCast.w;
}
// Grass colour, used by both blades and the ground beneath them.
vec3 meadowTint(vec2 p, vec4 s, vec4 st, float k){
  vec4 z = texture2D(uZones, gridUv(p));
  float hue = texture2D(uPaint, p * .013).b;
  vec3 lo = bySeason(s, vec3(.055,.20,.085), vec3(.030,.150,.070), vec3(.240,.115,.040), vec3(.30,.42,.52));
  vec3 hi = bySeason(s, vec3(.44,.66,.17), vec3(.33,.56,.12), vec3(.80,.43,.10), vec3(.82,.90,.96));
  vec3 alt = bySeason(s, vec3(.62,.68,.30), vec3(.58,.60,.16), vec3(.72,.24,.10), vec3(.70,.82,.93));
  hi = mix(hi, alt, smoothstep(.45, .85, hue) * .75);
  lo = mix(lo, bySeason(s, vec3(.02,.13,.12), vec3(.012,.10,.10), vec3(.12,.06,.06), vec3(.22,.33,.46)), z.r * .8);
  hi = mix(hi, bySeason(s, vec3(.20,.52,.28), vec3(.13,.42,.24), vec3(.60,.27,.10), vec3(.66,.80,.90)), z.r * .7);
  vec3 dream = bySeason(s, mix(vec3(.30,.66,.58), vec3(.66,.52,.82), hue), mix(vec3(.20,.60,.50), vec3(.44,.46,.80), hue), mix(vec3(.78,.40,.38), vec3(.86,.58,.30), hue), vec3(.82,.88,1.));
  hi = mix(hi, dream, z.a * .45); lo = mix(lo, dream * vec3(.12,.26,.30), z.a * .55);
  vec3 c = mix(lo, hi, k);
  vec3 dry = mix(vec3(.10,.085,.075), vec3(.40,.34,.27), k);
  c = mix(dry, c, smoothstep(.12, .85, st.r));
  return c * (1. + .25 * (st.g - .3));
}
`;

const PROJECT = /* glsl */ `
  vec4 wp4 = vec4(transformed, 1.);
  vec3 root = vec3(0.);
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4; root = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  #endif
  wp4 = modelMatrix * wp4; root = (modelMatrix * vec4(root, 1.)).xyz;
  vec3 wp = wp4.xyz;
  //WORLD
  vWorld = wp;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.);
  gl_Position = projectionMatrix * mvPosition;
`;

/** Leaf edges use MSAA coverage when the frame buffer has samples. */
export const multisampled = { on: false };

/** Bump from a height texture: three taps, stable up close. */
export const RELIEF = /* glsl */ `
vec3 relief(vec3 N, vec3 vp, sampler2D t, vec2 u, vec3 ch, float k){
  vec2 dx = dFdx(u), dy = dFdy(u);
  float h = dot(texture2D(t, u).rgb, ch), hx = dot(texture2D(t, u + dx).rgb, ch) - h, hy = dot(texture2D(t, u + dy).rgb, ch) - h;
  vec3 px = dFdx(vp), py = dFdy(vp), r1 = cross(py, N), r2 = cross(N, px);
  float det = dot(px, r1);
  return normalize(abs(det) * N - k * sign(det) * (hx * r1 + hy * r2));
}
`;

/**
 * Turns a built-in lit material into a forest material.
 * local  – GLSL run on `transformed` in model space
 * world  – GLSL run on `wp` in world space; `root` is the instance origin
 * color  – fragment GLSL that edits `diffuseColor`, `glow` and `nrm`
 */
export function enchant(mat, { local = '', world = '', color = '', vary = '', attrs = '', pars = '', uniforms = {}, flatNormal = false, after = '', id, cutout = false }) {
  if (cutout && multisampled.on && !mat.isMeshDepthMaterial) mat.alphaToCoverage = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, uniforms);
    const head = `${GLSL}\nvarying vec3 vWorld;\n${vary}\n${pars}\n`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${head}${attrs}\n`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${local}`)
      .replace('#include <project_vertex>', PROJECT.replace('//WORLD', world))
      .replace('#include <worldpos_vertex>', '#if defined(USE_SHADOWMAP) || defined(DISTANCE) || defined(USE_ENVMAP)\n vec4 worldPosition = vec4(wp, 1.);\n#endif');
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\n${head}${RELIEF}`);
    if (mat.isMeshDepthMaterial && !cutout) { /* solid shapes need no shading to cast a shadow */ } else if (mat.isMeshDepthMaterial) {
      f = f.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n { vec3 glow = vec3(0.); float occl = 1.; vec3 nrm = vec3(0., 1., 0.);\n${color}\n }`);
    } else {
      f = f.replace('#include <color_fragment>', `#include <color_fragment>\n vec3 glow = vec3(0.);\n float occl = 1.;\n vec3 nrm = normalize(vNormal);\n${color}`)
        .replace('#include <normal_fragment_begin>', flatNormal ? 'vec3 normal = nrm; vec3 nonPerturbedNormal = nrm;' : 'float faceDirection = gl_FrontFacing ? 1. : -1.;\n#ifdef DOUBLE_SIDED\n nrm *= faceDirection;\n#endif\n vec3 normal = nrm; vec3 nonPerturbedNormal = nrm;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= sunAt(vWorld);\n reflectedLight.indirectDiffuse *= skyAt(vWorld) * occl;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow + diffuseColor.rgb * castLight(vWorld);')
        .replace('#include <opaque_fragment>', `${after}\n#include <opaque_fragment>`)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWorld);');
    }
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `${id}-${mat.type}`;
  return mat;
}

/** The matching depth material, so swaying leaves cast swaying shadows. */
export function shadowOf(opts, side = THREE.DoubleSide) {
  return enchant(new THREE.MeshDepthMaterial({ side }), { ...opts, id: `${opts.id}-depth` });
}

export function dataTexture(data, n, type = THREE.UnsignedByteType, format = THREE.RGBAFormat) {
  const t = new THREE.DataTexture(data, n, n, format, type);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
