// Four abilities that share one body. Holding a magic grows a ring of light
// around the wisp and paints into the forest's state map; switching from one
// to another cross-fades colour, particles, wind and sound.
import * as THREE from 'three';
import { MAGICS, WATER } from '../config.js';
import { clamp, damp, smooth } from '../core/noise.js';
import { U } from '../core/shared.js';

export const REACH = 8.5;

export class Magic {
  constructor(state, sparks, layout) {
    this.state = state; this.sparks = sparks; this.layout = layout;
    this.colors = MAGICS.map((m) => new THREE.Color(m.color));
    this.mix = [0, 0, 0, 0]; this.active = -1; this.last = 1;
    this.power = 0; this.radius = 0; this.tint = new THREE.Color('#ffdf9c'); this.rest = new THREE.Color('#ffdf9c');
    this.acc = 0; this.brush = 0; this.gust = 0; this.gustR = 0;
  }
  start(i) { if (this.active === i) return; this.active = i; this.last = i; if (i === 3) { this.gustR = 0; } }
  stop(i) { if (i == null || this.active === i) this.active = -1; }

  update(dt, wisp, windBase) {
    const on = this.active >= 0;
    for (let i = 0; i < 4; i++) this.mix[i] = damp(this.mix[i], this.active === i ? 1 : 0, this.active === i ? 3.2 : 2.2, dt);
    this.power = damp(this.power, on ? 1 : 0, on ? 2.4 : 1.8, dt);
    this.radius = damp(this.radius, on ? REACH : 0.6, on ? 1.5 : 1.1, dt);
    const sum = this.mix.reduce((a, b) => a + b, 0);
    TINT.setRGB(0, 0, 0);
    this.mix.forEach((m, i) => { TINT.r += this.colors[i].r * m; TINT.g += this.colors[i].g * m; TINT.b += this.colors[i].b * m; });
    if (sum > 0.02) { TINT.multiplyScalar(1 / sum); this.tint.lerpColors(this.rest, TINT, clamp(sum)); } else this.tint.copy(this.rest);
    const p = wisp.pos;
    U.uCast.value.set(p.x, p.z, this.radius, this.power * 0.85);
    U.uCastColor.value.copy(this.tint);
    wisp.light.intensity = 3.4 + this.mix[1] * 22 + this.power * 3;
    wisp.light.distance = 13 + this.mix[1] * 13;
    wisp.lift = damp(wisp.lift, this.power * 0.55, 2, dt);

    // wind: a pulse that rolls outwards again and again while held
    if (this.active === 3) { this.gustR += dt * 11; if (this.gustR > 21) this.gustR = 0.5; }
    else this.gustR = Math.min(26, this.gustR + dt * 11);
    this.gust = damp(this.gust, this.active === 3 ? 1.9 : 0, this.active === 3 ? 4 : 1.1, dt);
    U.uGust.value.set(p.x, p.z, this.gustR, this.gust * smooth(26, 14, this.gustR));
    windBase.boost = this.mix[3] * 0.9;

    if (this.power > 0.15 && on) {
      this.brush += dt;
      if (this.brush > 0.05) {
        const k = this.brush * this.power, s = this.state; this.brush = 0;
        const R = this.radius;
        if (this.active === 0) { s.paint(p.x, p.z, R, 1, k * 0.42); }
        if (this.active === 1) { s.paint(p.x, p.z, R * 1.1, 2, k * 0.65); }
        if (this.active === 2) { s.paint(p.x, p.z, R, 3, k * 1.3); s.paint(p.x, p.z, R, 0, k * 0.10, 0.8); }
      }
    }
    this.acc += dt * this.power * 130;
    while (this.acc > 1) { this.acc--; this.spark(p); }
  }

  spark(p) {
    let q = Math.random() * this.mix.reduce((a, b) => a + b, 0), i = 0;
    for (; i < 3; i++) if ((q -= this.mix[i]) <= 0) break;
    const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * this.radius, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    const g = Math.max(this.layout.ground(x, z), WATER), c = this.colors[i], s = this.sparks;
    if (i === 0) s.emit(x, g + 0.05, z, -Math.sin(a) * 0.9, 0.7 + Math.random() * 1.1, Math.cos(a) * 0.9, 0.25, c, 0.06 + Math.random() * 0.07, 1.6 + Math.random());
    else if (i === 1) s.emit(p.x + Math.cos(a) * 0.4, p.y + Math.random() * 0.5, p.z + Math.sin(a) * 0.4, Math.cos(a) * 3.4, (Math.random() - 0.35) * 2.2, Math.sin(a) * 3.4, -0.05, c, 0.05 + Math.random() * 0.08, 1.8 + Math.random() * 1.4);
    else if (i === 2) s.emit(x, g + 5.6, z, 0, -2.6, 0, -7.5, c, 0.11, 0.98);
    else s.emit(x, g + 0.2 + Math.random() * 2.6, z, Math.cos(a) * 3 - Math.sin(a) * 6, 0.6 + Math.random() * 1.4, Math.sin(a) * 3 + Math.cos(a) * 6, 0.1, c, 0.035 + Math.random() * 0.05, 1.1 + Math.random() * 0.8);
  }
}
const TINT = new THREE.Color();
