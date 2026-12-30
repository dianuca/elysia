// River, lake, cavern pool and star pool share one shader. Depth comes from
// the baked height grid, so shorelines foam without a depth pass. In winter
// the same surface becomes ice.
import * as THREE from 'three';
import { HALF, WATER, place } from '../config.js';
import { GLSL, U } from '../core/shared.js';

const WATER_FRAG = /* glsl */ `
  ${GLSL}
  varying vec3 vW;
  uniform vec3 uZenith, uHorizon; uniform float uStar, uReflOn; uniform sampler2D uRefl; uniform mat4 uReflM;
  vec3 skyIn(vec3 r){ return mix(uHorizon, uZenith, smoothstep(0., .7, r.y)); }
  void main(){
    vec2 p = vW.xz;
    vec4 s = seasonAt(p), st = stateAt(p);
    float cave = smoothstep(24., 20., distance(p, vec2(-46., -66.)));
    float ice = s.w * (1. - cave) * (1. - uStar * .4);
    float depth = uStar > .5 ? 1.6 * smoothstep(1.02, .55, length(p - vec2(${place('celestial').x.toFixed(1)}, ${place('celestial').z.toFixed(1)})) / 6.4) : vW.y - groundAt(p);
    if (depth < .0) discard;
    float t = uTime * (1. - ice);
    vec2 flow = vec2(-.35, .22) * t * .16;
    vec3 a = texture2D(uPaint, p * .085 + flow).rgb, b = texture2D(uPaint, p * .19 - flow * 1.4 + .3).rgb;
    float e = .012;
    float hx = texture2D(uPaint, p * .085 + flow + vec2(e, 0.)).r - a.r, hz = texture2D(uPaint, p * .085 + flow + vec2(0., e)).r - a.r;
    vec3 N = normalize(vec3(-hx * .40 + sin(p.x * 2.1 + t * 1.6) * .014, 1., -hz * .40 + cos(p.y * 1.7 + t * 1.3) * .014));
    // rings around anyone skimming the surface
    float ripple = 0.;
    for (int i = 0; i < 4; i++) { float l = distance(p, uActors[i].xz); ripple += sin(l * 7. - uTime * 7.) * exp(-l * .9) * step(abs(uActors[i].y - vW.y), 1.8); }
    N.xz += ripple * .10 * (1. - ice); N = normalize(mix(N, vec3(0., 1., 0.), ice * .8));
    vec3 V = normalize(vW - cameraPosition);
    float fr = .04 + .96 * pow(1. - max(dot(-V, N), 0.), 4.);
    vec3 R = reflect(V, N);
    vec3 deep = bySeason(s, vec3(.035,.17,.22), vec3(.02,.17,.20), vec3(.06,.10,.15), vec3(.05,.16,.26));
    vec3 shal = bySeason(s, vec3(.10,.50,.52), vec3(.08,.54,.48), vec3(.36,.38,.28), vec3(.42,.66,.78));
    deep = mix(deep, vec3(.02,.05,.17), max(cave, uStar)); shal = mix(shal, vec3(.10,.42,.58), max(cave, uStar));
    float day = 1. - uNight * .72;
    vec3 body = mix(shal, deep, smoothstep(.0, 1.9, depth)) * day;
    vec3 refl = mix(skyIn(R) * vec3(.78,.90,.96), vec3(.10,.16,.36), cave);
    float mirror = uReflOn * (1. - uStar);
    if (mirror > .5) {
      vec4 rp = uReflM * vec4(vW, 1.);
      vec2 ru = rp.xy / rp.w + N.xz * vec2(.16, .22) * mix(1., .25, ice);
      vec3 seen = min(texture2D(uRefl, clamp(ru, .002, .998)).rgb, vec3(6.));
      refl = mix(refl, seen, mix(.94, 1., cave));
    }
    vec3 c = mix(body, refl, mix(fr * .62, clamp(fr * .86 + .10, 0., 1.), mirror));
    c += body * smoothstep(.55, .9, a.r * .6 + b.r * .4) * mix(.35, .16, mirror);
    float sp = pow(max(dot(R, uSunDir), 0.), 220.) * step(.35, b.g);
    c += uSunColor * sp * 4. * (1. - cave) * (1. - ice * .6) * sunAt(vW);
    // foam: painted dabs near the shore
    float foam = smoothstep(.42, .0, depth + (b.g - .5) * .55 + sin(t * .9 + p.x * .4) * .05) * step(.38, b.g + a.g * .3);
    c = mix(c, vec3(.88,.95,.96) * (day * .8 + .2), foam * .75 * (1. - ice));
    // bioluminescent bloom drifts at night
    float bl = smoothstep(.62, .95, a.b) * smoothstep(.45, .9, b.r);
    c += vec3(.12,.85,.80) * bl * (uNight * .8 + cave * .7) * (1. - ice) * uGlow;
    if (uStar > .5) { vec2 g = p * 3.2; float h = hash12(floor(g)); c += vec3(1.,.93,.8) * step(.90, h) * smoothstep(.16, 0., length(fract(g) - .5)) * (.5 + .5 * sin(uTime * 1.3 + h * 60.)) * (.4 + uNight * 1.6) * smoothstep(.2, .7, st.r); }
    // ice: frosted plates and white cracks, clear enough to look into
    if (ice > .001) {
      float cr = texture2D(uMatter, p * .055).b + texture2D(uMatter, p * .16 + .5).b * .45;
      float frost = texture2D(uPaint, p * .12).r;
      vec3 ic = mix(vec3(.18,.38,.52), vec3(.58,.77,.88), smoothstep(.15, .95, frost) * .7 + .15) * (day * .85 + .15);
      ic = mix(ic, refl, fr * .55) + vec3(.8,.93,1.) * cr * .42 * day;
      ic = mix(ic, vec3(.90,.95,1.) * (day * .8 + .2), smoothstep(.62, .8, texture2D(uPaint, p * .035).b + smoothstep(.6, 0., depth) * .3) * .5);
      c = mix(c, ic, ice);
    }
    c += c * castLight(vW) * 1.5;
    float alpha = mix(smoothstep(.0, .35, depth) * .5 + smoothstep(.2, 1.5, depth) * .46 + fr * .3, .97, ice);
    alpha = max(alpha, foam * .8);
    gl_FragColor = vec4(applyFog(c, vW), clamp(alpha, 0., 1.) * revealAt(p));
  }`;

export function makeWater(sky) {
  const uniforms = { ...U, uZenith: sky.uniforms.uZenith, uHorizon: sky.uniforms.uHorizon };
  const make = (geo, star) => new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...uniforms, uStar: { value: star } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: WATER_FRAG,
  }));
  const group = new THREE.Group();
  const main = make(new THREE.PlaneGeometry(2 * HALF, 2 * HALF, 1, 1).rotateX(-Math.PI / 2), 0);
  main.position.y = WATER;
  const c = place('celestial');
  const pool = make(new THREE.CircleGeometry(6.6, 48).rotateX(-Math.PI / 2), 1);
  pool.position.set(c.x, 10.62, c.z);
  group.add(main, pool);
  return group;
}

/** Ribbons of falling water. Winter slows them to hanging ice. */
export function makeWaterfall(top, height, width, bow = 1.6, yaw = 0) {
  const geo = new THREE.PlaneGeometry(1, 1, 10, 26);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = 0.5 - p.getY(i); // v 0 top .. 1 bottom
    p.setXYZ(i, u * width * (1 + v * 0.55), -v * height, Math.sqrt(Math.max(0, v)) * bow + Math.cos(u * 3.1) * 0.35);
  }
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...U, uLen: { value: height }, uSeed: { value: Math.random() * 10 } },
    vertexShader: /* glsl */ `${GLSL} varying vec3 vW; varying vec2 vU; uniform float uSeed;
      void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vec4 s = seasonAt(w.xz); float v = 1. - uv.y;
        w.xz += (windAt(w.xz) * .8 + vec2(sin(uTime * 1.7 + v * 7. + uSeed), cos(uTime * 1.3 + v * 6.)) * .12) * v * (1. - s.w);
        vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${GLSL} varying vec3 vW; varying vec2 vU; uniform float uLen, uSeed;
      void main(){
        vec4 s = seasonAt(vW.xz); float ice = s.w, v = clamp(1. - vU.y, .0001, 1.), t = uTime * (1. - ice);
        float n = texture2D(uMatter, vec2(vU.x * .55 + uSeed, sqrt(v) * uLen * .045 - t * .34)).r;
        float n2 = texture2D(uPaint, vec2(vU.x * .8 + uSeed, v * uLen * .05 - t * .55)).r;
        float side = smoothstep(0., .22, vU.x + (n2 - .5) * .25) * smoothstep(1., .78, vU.x - (n - .5) * .25);
        float k = n * .65 + n2 * .5;
        float a = side * (smoothstep(.25, .8, k) * .75 + .22) * smoothstep(1.02, .82, v + n2 * .12);
        vec3 c = mix(vec3(.30,.62,.72), vec3(.95,.99,1.), smoothstep(.3, .95, k));
        c = mix(c, mix(vec3(.38,.62,.82), vec3(.93,.98,1.), smoothstep(.2, .9, n)), ice);
        a = mix(a, side * (.72 + n * .25), ice);
        vec3 V = normalize(vW - cameraPosition);
        c = c * mix(1., .34, uNight) * (uFogA * .5 + .62) + uSunColor * pow(max(dot(V, uSunDir), 0.), 4.) * .4;
        c += vec3(.2,.9,.95) * smoothstep(.7, 1., k) * uNight * .35 * uGlow;
        gl_FragColor = vec4(applyFog(c, vW), a * revealAt(vW.xz));
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(top);
  m.rotation.y = yaw;
  m.renderOrder = 3;
  return m;
}
