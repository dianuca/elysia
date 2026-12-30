// Film finish: bloom, sun rays, depth of field and a painterly grade.
// A small purpose-built chain; each effect can be switched off by quality.
import * as THREE from 'three';
import { U } from './shared.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false });
const T = (v = null) => ({ value: v });

export class Post {
  constructor(renderer, quality) {
    this.r = renderer; this.q = quality;
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, half));
    this.ups = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, half));
    this.rays = new THREE.WebGLRenderTarget(4, 4, half); this.rays2 = new THREE.WebGLRenderTarget(4, 4, half);
    this.dof = new THREE.WebGLRenderTarget(4, 4, half);
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.ao2 = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.quad = new THREE.Mesh(tri, null);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.Camera();
    this.look = { bloom: 0.85, rays: 0.8, focus: 12, aperture: 0.35, vignette: 0.32, fade: 1, warmth: 0, exposure: 1 };

    this.down = pass(/* glsl */ `uniform sampler2D tx; uniform vec2 px; uniform float first;
      void main(){ vec3 c = texture2D(tx, vUv).rgb * .25;
        c += (texture2D(tx, vUv + px * vec2(-1., -1.)).rgb + texture2D(tx, vUv + px * vec2(1., -1.)).rgb + texture2D(tx, vUv + px * vec2(-1., 1.)).rgb + texture2D(tx, vUv + px * vec2(1., 1.)).rgb) * .125;
        c += (texture2D(tx, vUv + px * vec2(-2., 0.)).rgb + texture2D(tx, vUv + px * vec2(2., 0.)).rgb + texture2D(tx, vUv + px * vec2(0., -2.)).rgb + texture2D(tx, vUv + px * vec2(0., 2.)).rgb) * .0625;
        if (first > .5) { c = clamp(c, vec3(0.), vec3(14.)); if (!(c.r + c.g + c.b >= 0.)) c = vec3(0.); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.62, 1.5, l); }
        gl_FragColor = vec4(max(c, vec3(0.)), 1.); }`, { tx: T(), px: T(new THREE.Vector2()), first: T(0) });
    this.up = pass(/* glsl */ `uniform sampler2D tx, base; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D(tx, vUv).rgb * 4.;
        c += (texture2D(tx, vUv + vec2(px.x, 0.)).rgb + texture2D(tx, vUv - vec2(px.x, 0.)).rgb + texture2D(tx, vUv + vec2(0., px.y)).rgb + texture2D(tx, vUv - vec2(0., px.y)).rgb) * 2.;
        c += texture2D(tx, vUv + px).rgb + texture2D(tx, vUv - px).rgb + texture2D(tx, vUv + vec2(px.x, -px.y)).rgb + texture2D(tx, vUv + vec2(-px.x, px.y)).rgb;
        gl_FragColor = vec4(texture2D(base, vUv).rgb + c / 16. * k, 1.); }`, { tx: T(), base: T(), px: T(new THREE.Vector2()), k: T(1) });
    // Rays: keep only sky, then smear it away from the sun twice. Two short
    // smears multiply into a long smooth one, with no noise to hide.
    this.skyOnly = pass(/* glsl */ `uniform sampler2D tx, dz; uniform vec2 sun, px;
      void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { vec2 u = vUv + px * (vec2(float(i / 2), float(i - (i / 2) * 2)) - .5); c += min(texture2D(tx, u).rgb, vec3(3.)) * step(.9999, texture2D(dz, u).r); }
        gl_FragColor = vec4(c * .25 * smoothstep(.6, .0, distance(vUv, sun)), 1.); }`, { tx: T(), dz: T(), sun: T(new THREE.Vector2()), px: T(new THREE.Vector2()) });
    this.shaft = pass(/* glsl */ `uniform sampler2D tx; uniform vec2 sun; uniform float on, len;
      void main(){ vec3 c = vec3(0.); vec2 d = (sun - vUv) * len / 12.; float w = 1., n = 0.;
        for (int i = 0; i < 12; i++) { c += texture2D(tx, vUv + d * float(i)).rgb * w; n += w; w *= .93; }
        gl_FragColor = vec4(c / n * on, 1.); }`, { tx: T(), sun: T(new THREE.Vector2()), on: T(1), len: T(1) });
    // Contact shade: Alchemy-style occlusion at two sizes, creases and hollows.
    const LIN = 'uniform sampler2D dz; uniform float near, far; float dist(vec2 u){ float z = texture2D(dz, u).r * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }';
    this.shade = pass(/* glsl */ `${LIN} uniform vec2 px, lens;
      vec3 at(vec2 u){ float d = dist(u); return vec3((u * 2. - 1.) * lens * d, -d); }
      void main(){
        vec3 P = at(vUv); float d = -P.z;
        if (d > 95.) { gl_FragColor = vec4(1.); return; }
        vec3 a = at(vUv + vec2(px.x, 0.)) - P, b = P - at(vUv - vec2(px.x, 0.)), e = at(vUv + vec2(0., px.y)) - P, f = P - at(vUv - vec2(0., px.y));
        vec3 N = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(e.z) < abs(f.z) ? e : f));
        float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, occ = 0.;
        for (int i = 0; i < ${quality.ao || 1}; i++) {
          float fi = float(i) + .5, big = mod(float(i), 2.);
          float R = mix(.55, 2.6, big) * (1. + d * .012);
          float r = sqrt(fi / ${(quality.ao || 1).toFixed(1)}), an = fi * 2.39996 + spin;
          vec2 o = vec2(cos(an), sin(an)) * r * min(R / (d * lens.y * 2.), .16) * vec2(lens.y / lens.x, 1.);
          vec3 v = at(vUv + o) - P; float l2 = dot(v, v);
          occ += max(0., dot(v, N) - .012 * d * .35 - .015) / (l2 + .06 * R) * R * smoothstep(R * R * 2.2, R * R * .3, l2);
        }
        float k = 1. - occ / ${(quality.ao || 1).toFixed(1)} * 1.05;
        gl_FragColor = vec4(vec3(clamp(mix(k, 1., smoothstep(45., 95., d)), 0., 1.)), 1.); }`, { dz: T(), near: T(0.1), far: T(500), px: T(new THREE.Vector2()), lens: T(new THREE.Vector2()) });
    this.shadeBlur = pass(/* glsl */ `${LIN} uniform sampler2D tx; uniform vec2 px;
      void main(){ float d = dist(vUv), s = 0., w = 0.;
        for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 u = vUv + vec2(float(x), float(y)) * px; float k = exp(-abs(dist(u) - d) / (.10 + d * .035)); s += texture2D(tx, u).r * k; w += k; }
        gl_FragColor = vec4(vec3(s / w), 1.); }`, { dz: T(), tx: T(), near: T(0.1), far: T(500), px: T(new THREE.Vector2()) });
    this.blur = pass(/* glsl */ `uniform sampler2D tx, dz; uniform vec2 px; uniform float focus, ap, near, far;
      float dist(vec2 u){ float z = texture2D(dz, u).r * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
      float coc(float d){ return clamp(abs(1. / focus - 1. / d) * focus * ap - .03, 0., 1.) * (d > focus ? .8 : 1.); }
      void main(){ float d0 = dist(vUv), c0 = coc(d0); vec3 c = texture2D(tx, vUv).rgb; float w = 1.;
        for (int i = 1; i < 40; i++) { float fi = float(i); float r = sqrt(fi / 40.), a = fi * 2.39996; vec2 o = vec2(cos(a), sin(a)) * r;
          vec2 u = vUv + o * px * 9.5; float d = dist(u), k = coc(d); if (d > d0) k = min(k, c0 * 1.6); float m = smoothstep(r - .15, r + .1, k);
          vec3 s = min(texture2D(tx, u).rgb, vec3(9.)); m *= 1. + max(s.r, max(s.g, s.b)) * .35; c += s * m; w += m; }
        gl_FragColor = vec4(c / w, c0); }`, { tx: T(), dz: T(), px: T(new THREE.Vector2()), focus: T(10), ap: T(0.3), near: T(0.1), far: T(500) });
    this.final = pass(/* glsl */ `uniform sampler2D tx, bloomT, rayT, dofT, aoT, paint; uniform float useAo, sharp, bloom, rays, useDof, vig, fade, time, warm, expo; uniform vec2 res;
      vec3 tone(vec3 x){ // filmic with a soft shoulder that keeps painted hues
        x *= .92; float l = dot(x, vec3(.2126, .7152, .0722)); vec3 a = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14);
        float lt = (l * (2.51 * l + .03)) / (l * (2.43 * l + .59) + .14); return clamp(mix(a, x * (lt / max(l, 1e-4)), .28), 0., 1.); }
      void main(){
        vec2 q = vUv - .5; float r2 = dot(q, q);
        vec2 ca = q * r2 * .0022, px = 1. / res;
        vec3 mid = texture2D(tx, vUv).rgb;
        vec3 c = vec3(texture2D(tx, vUv + ca).r, mid.g, texture2D(tx, vUv - ca).b);
        // adaptive sharpening: strong on texture, gentle on hard edges
        vec3 n = texture2D(tx, vUv + vec2(0., px.y)).rgb, s = texture2D(tx, vUv - vec2(0., px.y)).rgb, e = texture2D(tx, vUv + vec2(px.x, 0.)).rgb, w = texture2D(tx, vUv - vec2(px.x, 0.)).rgb;
        vec3 lo = min(mid, min(min(n, s), min(e, w))), hi = max(mid, max(max(n, s), max(e, w)));
        vec3 give = sqrt(clamp(min(lo, 2. - min(hi, vec3(2.))) / (hi + 1e-3), 0., 1.));
        c = max(vec3(0.), clamp(c + (mid * 4. - n - s - e - w) * .25 * give * sharp, lo * .72, hi * 1.22));
        if (useAo > .5) { float ao = texture2D(aoT, vUv).r; float bright = smoothstep(.9, 2.2, max(c.r, max(c.g, c.b))); c *= mix(mix(vec3(.12, .14, .20), vec3(1.), ao), vec3(1.), max(bright, 0.)); }
        if (useDof > .5) { vec4 d = texture2D(dofT, vUv); c = mix(c, d.rgb, smoothstep(.05, .35, d.a)); }
        c += texture2D(bloomT, vUv).rgb * bloom + texture2D(rayT, vUv).rgb * rays;
        c *= expo; c = tone(c);
        float l = dot(c, vec3(.299, .587, .114));
        c = mix(c, c * vec3(.90, .98, 1.12) + vec3(.0008, .002, .005), smoothstep(.45, .0, l) * .7);
        c = mix(c, c * vec3(1.05, 1.005, .93), smoothstep(.45, 1., l) * (.6 + warm));
        c = mix(vec3(l), c, 1.12); c = mix(c, c * c * (3. - 2. * c), .30);
        c *= 1. - vig * smoothstep(.16, .72, r2 * 1.5);
        c = pow(max(c, 0.), vec3(1. / 2.2));
        float canvas = texture2D(paint, vUv * res / 620.).g - .5;
        float grain = fract(sin(dot(gl_FragCoord.xy + time * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5;
        c += canvas * .006 + grain * .010;
        gl_FragColor = vec4(c * fade, 1.); }`,
    { aoT: T(), useAo: T(0), sharp: T(0.62), tx: T(), bloomT: T(), rayT: T(), dofT: T(), paint: U.uPaint, bloom: T(1), rays: T(1), useDof: T(0), vig: T(0.3), fade: T(1), time: T(0), warm: T(0), expo: T(1), res: T(new THREE.Vector2()) });
  }

  setSize(w, h) {
    this.main.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.ups.forEach((m, i) => m.setSize(this.mips[i].width, this.mips[i].height));
    for (const r of [this.rays, this.rays2]) r.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.dof.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    for (const r of [this.ao, this.ao2]) r.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    this.final.uniforms.res.value.set(w, h);
  }

  draw(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera, time) {
    const { r, look } = this;
    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, camera);
    // bloom pyramid
    let src = this.main;
    for (let i = 0; i < this.mips.length; i++) {
      const u = this.down.uniforms;
      u.tx.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0;
      this.draw(this.down, this.mips[i]); src = this.mips[i];
    }
    let low = this.mips[5];
    for (let i = 4; i >= 0; i--) {
      const u = this.up.uniforms;
      u.tx.value = low.texture; u.base.value = this.mips[i].texture; u.px.value.set(1 / low.width, 1 / low.height); u.k.value = 0.92;
      this.draw(this.up, this.ups[i]); low = this.ups[i];
    }
    // rays from the sun or moon when it is in view
    const s = TMP.copy(U.uSunDir.value).multiplyScalar(300).add(camera.position).project(camera);
    const facing = FWD.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(U.uSunDir.value);
    const on = this.q.rays ? Math.max(0, facing) * Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - 0.9) * 1.4) : 0;
    if (on > 0.001) {
      const k = this.skyOnly.uniforms, ru = this.shaft.uniforms;
      k.tx.value = this.main.texture; k.dz.value = this.main.depthTexture; k.px.value.set(2 / this.main.width, 2 / this.main.height); k.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
      this.draw(this.skyOnly, this.rays);
      ru.sun.value.copy(k.sun.value);
      ru.tx.value = this.rays.texture; ru.len.value = 0.85; ru.on.value = 1; this.draw(this.shaft, this.rays2);
      ru.tx.value = this.rays2.texture; ru.len.value = 0.075; ru.on.value = on; this.draw(this.shaft, this.rays);
    }
    const useAo = this.q.ao > 0 && look.ao !== false;
    if (useAo) {
      const a = this.shade.uniforms, b = this.shadeBlur.uniforms, t = Math.tan((camera.fov * Math.PI) / 360);
      for (const u of [a, b]) { u.dz.value = this.main.depthTexture; u.near.value = camera.near; u.far.value = camera.far; u.px.value.set(1 / this.ao.width, 1 / this.ao.height); }
      a.lens.value.set(t * camera.aspect, t);
      this.draw(this.shade, this.ao);
      b.tx.value = this.ao.texture; this.draw(this.shadeBlur, this.ao2);
    }
    const useDof = this.q.dof && look.aperture > 0.02;
    if (useDof) {
      const u = this.blur.uniforms;
      u.tx.value = this.main.texture; u.dz.value = this.main.depthTexture; u.px.value.set(1 / this.dof.width, 1 / this.dof.height);
      u.focus.value = look.focus; u.ap.value = look.aperture; u.near.value = camera.near; u.far.value = camera.far;
      this.draw(this.blur, this.dof);
    }
    const f = this.final.uniforms;
    f.aoT.value = this.ao2.texture; f.useAo.value = useAo ? 1 : 0;
    f.tx.value = this.main.texture; f.bloomT.value = this.ups[0].texture; f.rayT.value = this.rays.texture; f.dofT.value = this.dof.texture;
    f.bloom.value = look.bloom * 0.28; f.rays.value = on > 0.001 ? look.rays : 0; f.useDof.value = useDof ? 1 : 0; f.vig.value = look.vignette; f.fade.value = look.fade; f.time.value = time % 10; f.warm.value = look.warmth; f.expo.value = look.exposure;
    this.draw(this.final, null);
  }
}
const TMP = new THREE.Vector3(), FWD = new THREE.Vector3();
