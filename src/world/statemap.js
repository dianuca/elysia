// The forest's memory. A 128x128 texture holds health, growth, light and
// wetness for every two metres of ground. Magic paints into it, all shaders
// read it, and it is saved so the forest stays the way you left it.
import { HALF, WOUNDS } from '../config.js';
import { dataTexture, U } from '../core/shared.js';
import { clamp, smooth } from '../core/noise.js';

export const SIZE = 128;
const CELL = (2 * HALF) / SIZE;

export class StateMap {
  constructor(saved) {
    this.data = new Uint8Array(SIZE * SIZE * 4);
    this.live = new Float32Array(SIZE * SIZE * 4);
    if (!saved || !this.decode(saved)) this.wound();
    this.data.set(this.live);
    this.texture = dataTexture(this.data, SIZE);
    U.uState.value = this.texture;
    this.dirty = false;
  }

  wound() {
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, k = (j * SIZE + i) * 4;
        let health = 1, growth = 0.3;
        for (const w of WOUNDS) {
          const d = Math.hypot(x - w.x, z - w.z);
          health = Math.min(health, smooth(w.r * 0.75, w.r * 1.45, d));
          growth = Math.min(growth, 0.3 * smooth(w.r * 0.6, w.r * 1.3, d));
        }
        this.live.set([health * 255, growth * 255, 0, 0], k);
      }
    }
  }

  /** Adds `amount` (0..1 per call) to a channel inside a soft circle. */
  paint(x, z, radius, channel, amount, max = 1) {
    const i0 = Math.max(0, Math.floor((x - radius + HALF) / CELL)), i1 = Math.min(SIZE - 1, Math.ceil((x + radius + HALF) / CELL));
    const j0 = Math.max(0, Math.floor((z - radius + HALF) / CELL)), j1 = Math.min(SIZE - 1, Math.ceil((z + radius + HALF) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot((i + 0.5) * CELL - HALF - x, (j + 0.5) * CELL - HALF - z);
        const f = smooth(radius, radius * 0.45, d);
        if (f <= 0) continue;
        const k = (j * SIZE + i) * 4 + channel;
        if (amount > 0 && this.live[k] >= max * 255) continue;
        this.live[k] = clamp(this.live[k] + amount * f * 255, 0, amount > 0 ? max * 255 : 255);
        this.data[k] = this.live[k];
      }
    }
    this.dirty = true;
  }

  read(x, z, channel) {
    const i = clamp(Math.floor((x + HALF) / CELL), 0, SIZE - 1), j = clamp(Math.floor((z + HALF) / CELL), 0, SIZE - 1);
    return this.live[(j * SIZE + i) * 4 + channel] / 255;
  }

  /** Wetness dries; everything else is remembered. */
  update(dt) {
    this.dry = (this.dry || 0) + dt;
    if (this.dry > 0.25) {
      const f = this.dry * 14;
      this.dry = 0;
      for (let k = 3; k < this.live.length; k += 4) {
        if (this.live[k] > 0) { this.live[k] = Math.max(0, this.live[k] - f); this.data[k] = this.live[k]; this.dirty = true; }
      }
    }
    if (this.dirty) { this.texture.needsUpdate = true; this.dirty = false; }
  }

  encode() {
    const out = new Uint8Array(SIZE * SIZE * 3);
    for (let i = 0, k = 0; i < this.live.length; i += 4) { out[k++] = this.live[i]; out[k++] = this.live[i + 1]; out[k++] = this.live[i + 2]; }
    let s = '';
    for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.subarray(i, i + 8192));
    return btoa(s);
  }

  decode(text) {
    try {
      const s = atob(text);
      if (s.length !== SIZE * SIZE * 3) return false;
      for (let i = 0, k = 0; k < s.length; i += 4) {
        this.live[i] = s.charCodeAt(k++); this.live[i + 1] = s.charCodeAt(k++); this.live[i + 2] = s.charCodeAt(k++); this.live[i + 3] = 0;
      }
      return true;
    } catch { return false; }
  }
}
