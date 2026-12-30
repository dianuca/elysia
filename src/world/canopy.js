// Where the trees keep the light out. Two soft maps baked once from the
// planted forest: shelter straight beneath each crown, and the shadow it
// throws away from the sun. They ground distant trees that the live shadow
// map cannot reach.
import * as THREE from 'three';
import { HALF } from '../config.js';
import { smooth } from '../core/noise.js';
import { dataTexture, U } from '../core/shared.js';

const CROWN = { elder: [5.0, 6.5, 0.85], whisper: [2.7, 8, 0.6], willow: [5.6, 5, 0.9], spire: [3.0, 5, 0.75], blossom: [4.1, 4, 0.75], mooncap: [2.7, 5.5, 0.8], heart: [11.5, 15, 0.85] };

export function bakeCanopy(layout, spots) {
  const { n, step } = layout, out = new Uint8Array(n * n * 2);
  const keep = [new Float32Array(n * n).fill(1), new Float32Array(n * n).fill(1)];
  const sun = U.uSunDir.value, k = 1 / sun.y;
  const splat = (field, x, z, r, a, stretch) => {
    const R = r * (1 + stretch), i0 = Math.max(0, Math.floor((x - R + HALF) / step)), i1 = Math.min(n - 1, Math.ceil((x + R + HALF) / step)), j0 = Math.max(0, Math.floor((z - R + HALF) / step)), j1 = Math.min(n - 1, Math.ceil((z + R + HALF) / step));
    const l = Math.hypot(sun.x, sun.z), ux = sun.x / l, uz = sun.z / l;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * step - HALF - x, dz = j * step - HALF - z, along = (dx * ux + dz * uz) / (1 + stretch), across = -dx * uz + dz * ux;
      field[j * n + i] *= 1 - a * smooth(r * 1.12, r * 0.35, Math.hypot(along, across));
    }
  };
  const all = [...Object.entries(spots).flatMap(([kind, list]) => list.map((s) => ({ ...s, kind }))), { kind: 'heart', x: 0, z: 0, s: 1 }];
  for (const t of all) {
    const [r, h, a] = CROWN[t.kind], s = t.s || 1;
    splat(keep[0], t.x, t.z, r * s, a, 0);
    splat(keep[1], t.x - sun.x * k * h * s, t.z - sun.z * k * h * s, r * s, a, 0.7);
  }
  for (let i = 0; i < n * n; i++) { out[i * 2] = (1 - keep[0][i]) * 255; out[i * 2 + 1] = (1 - keep[1][i]) * 255; }
  U.uShade.value = dataTexture(out, n, THREE.UnsignedByteType, THREE.RGFormat);
}
