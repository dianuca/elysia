import * as THREE from 'three';
import { HALF, WATER } from '../config.js';
import { dataTexture, enchant, U } from '../core/shared.js';

export function makeTerrain(layout) {
  const { n, size, height } = layout;
  const half = new Uint16Array(n * n);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(height[i]);
  U.uHeight.value = dataTexture(half, n, THREE.HalfFloatType, THREE.RedFormat);
  U.uMask.value = dataTexture(layout.mask, n);
  U.uZones.value = dataTexture(layout.zones, n);

  const geo = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, size, size).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height[i]);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = enchant(new THREE.MeshLambertMaterial(), {
    id: 'terrain',
    vary: 'varying vec3 vN;',
    local: 'vN = normal;',
    // While the world is being born the ground wells up out of the dark.
    world: 'float rv = revealAt(wp.xz); wp.y -= (1. - rv) * (2.5 + 2. * sin(wp.x * .7) * cos(wp.z * .6)) * smoothstep(3., 12., uReveal);',
    color: /* glsl */ `
      vec2 p = vWorld.xz;
      vec4 m = texture2D(uMask, gridUv(p));
      vec4 s = seasonAt(p), st = stateAt(p), z = texture2D(uZones, gridUv(p));
      vec3 A = texture2D(uPaint, p * .115).rgb, B = texture2D(uPaint, p * .031 + .37).rgb;
      float br = A.r * .6 + B.r * .4;
      vec3 g = meadowTint(p, s, st, smoothstep(.1, 1., br) * .62 + A.g * .16);
      vec3 rockUv = vWorld * .10;
      vec3 w3 = pow(abs(vN), vec3(5.)); w3 /= w3.x + w3.y + w3.z;
      vec3 mt = texture2D(uMatter, rockUv.zy).rgb * w3.x + texture2D(uMatter, rockUv.xz).rgb * w3.y + texture2D(uMatter, rockUv.xy).rgb * w3.z;
      vec3 stone = mix(vec3(.13,.15,.20), vec3(.50,.50,.50), mt.g * .8 + A.g * .2);
      stone = mix(stone, stone * vec3(.62,.80,1.15), z.g);
      vec3 earth = mix(vec3(.15,.092,.065), vec3(.44,.31,.20), br);
      earth = mix(earth, bySeason(s, earth, earth * 1.08, earth * vec3(1.2,.9,.75), vec3(.62,.70,.78)), .85);
      float edge = (A.g - .5) * .55;
      float rock = smoothstep(.35, .75, m.a + edge * .8);
      float path = smoothstep(.30, .66, m.g + edge);
      vec3 c = mix(g, earth, path);
      // fallen leaves drift over autumn paths
      float litter = s.z * smoothstep(.62, .75, texture2D(uPaint, p * .31).g) * (1. - rock);
      c = mix(c, mix(vec3(.62,.22,.05), vec3(.85,.52,.12), A.b), litter * .75);
      c = mix(c, stone, rock);
      float shore = smoothstep(${(WATER + 0.75).toFixed(2)}, ${(WATER + 0.15).toFixed(2)}, vWorld.y + edge * .5);
      c = mix(c, mix(vec3(.33,.29,.24), vec3(.66,.60,.48), br) * mix(1., .45, smoothstep(-1., -2.6, vWorld.y)), shore * (1. - z.g * .7));
      // wounds: cracked, ashen
      float dead = 1. - smoothstep(.15, .75, st.r + (A.r - .5) * .3);
      float crack = texture2D(uMatter, p * .19).b;
      c = mix(c, mix(vec3(.17,.15,.15), vec3(.42,.38,.35), br) * (1. - crack * .75), dead * .92);
      // snow gathers where the sky can see
      float snow = s.w * smoothstep(.52, .78, vN.y + (A.r - .5) * .4) * (1. - z.g * smoothstep(24., 20., distance(p, vec2(-46., -66.)))) * (1. - shore) * (1. - path * .45);
      c = mix(c, mix(vec3(.55,.68,.84), vec3(.96,.97,.98), smoothstep(.0, .8, br)), snow * .94);
      c *= 1. - st.a * .4;
      diffuseColor.rgb = c;
      // hidden paths answer to light
      float lit = m.b * smoothstep(.12, .7, st.b);
      float vein = pow(texture2D(uPaint, p * .22).g, 2.) + texture2D(uMatter, p * .16).b;
      glow += vec3(1., .74, .36) * lit * (.16 + vein * 1.1) * (.8 + .2 * sin(uTime * 1.4 + p.x + p.y));
      // moss veins breathe at night in the caverns and the celestial garden
      float mv = texture2D(uMatter, p * .07).b * smoothstep(.4, .7, B.b);
      glow += mix(vec3(.10,.85,.75), vec3(.75,.45,1.), z.a) * mv * (z.g * .85 + z.a * .4 * uNight + z.r * .22 * uNight) * st.r * uGlow * (.7 + .3 * sin(uTime * .8 + p.x * .3));
      vec3 bump = vec3(A.r - texture2D(uPaint, p * .115 + vec2(.006, 0.)).r, 0., A.r - texture2D(uPaint, p * .115 + vec2(0., .006)).r);
      nrm = normalize(nrm + (viewMatrix * vec4(bump * mix(.55, 1.4, rock), 0.)).xyz);
    `,
    flatNormal: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
