// Every sound is synthesised here: weather, water, animals, magic and a slow
// generative score whose scale changes with the season.

const SCALES = [ // semitones from D3, per season
  { chords: [[0, 7, 14, 16], [-3, 4, 12, 16], [5, 9, 12, 19], [-5, 2, 11, 14]], notes: [12, 14, 16, 19, 21, 24, 26, 28] },
  { chords: [[-7, 5, 9, 16], [0, 4, 11, 14], [-5, 7, 11, 16], [2, 6, 9, 16]], notes: [9, 12, 14, 16, 18, 21, 24, 26] },
  { chords: [[-5, 2, 5, 12], [-3, 0, 7, 9], [-10, 2, 5, 9], [-8, 4, 7, 11]], notes: [7, 9, 12, 14, 17, 19, 21, 24] },
  { chords: [[-3, 4, 9, 11], [-8, 4, 11, 14], [-5, 2, 9, 14], [-10, 5, 9, 16]], notes: [16, 19, 21, 23, 26, 28, 31, 33] },
];
const hz = (n) => 146.83 * 2 ** (n / 12);

export class Audio {
  constructor(enabled) { this.enabled = enabled; this.ctx = null; this.level = {}; this.next = { chord: 0, note: 0, bird: 0, cricket: 0, chime: 0, voice: 0 }; this.chord = 0; this.swell = 0; }

  /** Browsers only allow sound after a gesture, so this runs on first touch. */
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(comp).connect(c.destination);
    const len = c.sampleRate * 4.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.55; this.verb.connect(wet).connect(this.master);
    this.dry = c.createGain(); this.dry.connect(this.master); this.dry.connect(this.verb);
    const n = c.createBuffer(1, c.sampleRate * 5, c.sampleRate), d = n.getChannelData(0);
    let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.18; d[i] = b + (Math.random() * 2 - 1) * 0.12; }
    this.noise = n;
    const bed = (type, f, q) => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.dry); s.start(0, Math.random() * 4); return { g: g.gain, f: fl.frequency }; };
    this.beds = { wind: bed('bandpass', 380, 0.5), leaves: bed('highpass', 2600, 0.3), water: bed('lowpass', 1500, 0.4), rain: bed('highpass', 1900, 0.2), gust: bed('bandpass', 620, 1.1), cave: bed('lowpass', 150, 2) };
    const hum = (f, type = 'sine') => { const g = c.createGain(); g.gain.value = 0; for (const k of [1, 1.4983, 2.005]) { const o = c.createOscillator(); o.type = type; o.frequency.value = f * k; const l = c.createGain(); l.gain.value = 1 / (k * 3); o.connect(l).connect(g); o.start(); } g.connect(this.dry); return g.gain; };
    this.hums = { growth: hum(hz(0), 'triangle'), light: hum(hz(24)) };
    this.master.gain.linearRampToValueAtTime(this.enabled ? 0.8 : 0, c.currentTime + 2.5);
  }
  mute(off) { this.enabled = !off; if (this.ctx) { this.master.gain.cancelScheduledValues(0); this.master.gain.setTargetAtTime(off ? 0 : 0.8, this.ctx.currentTime, 0.25); } }

  tone(f, { at = 0, dur = 2, gain = 0.1, type = 'sine', attack = 0.01, to = null, pan = 0 } = {}) {
    const c = this.ctx; if (!c || !this.enabled) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner?.();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); if (p) { p.pan.value = pan; g.connect(p).connect(this.dry); } else g.connect(this.dry);
    o.start(t); o.stop(t + dur + 0.05);
  }
  pluck(n, gain = 0.07, at = 0) { const f = hz(n), pan = Math.random() * 1.2 - 0.6; this.tone(f, { gain, at, dur: 2.6, pan }); this.tone(f * 3.01, { gain: gain * 0.22, at, dur: 0.6, pan }); }

  // Moments
  touch() { this.start(); this.pluck(12, 0.12); this.pluck(19, 0.08, 0.12); }
  impact() { this.tone(70, { dur: 3.5, gain: 0.5, to: 34 }); [0, 7, 12, 16].forEach((n, i) => this.pluck(n + 12, 0.08, 0.1 + i * 0.12)); }
  wake(w, hold) { if (!this.ctx || !hold) return; this.wt = (this.wt || 0) + 1; if (this.wt % 34 === 0) this.pluck(SCALES[0].notes[Math.floor(w * 7.9)], 0.07); }
  bloom() { this.start(); [0, 7, 12, 16, 19, 24, 28, 31].forEach((n, i) => { this.pluck(n, 0.11, i * 0.2); this.tone(hz(n), { at: 0.6 + i * 0.1, dur: 9, attack: 2.5, gain: 0.035, type: 'triangle' }); }); this.swell = 1; }
  seed() { [16, 19, 24].forEach((n, i) => this.pluck(n + 5, 0.09, i * 0.07)); }
  plant() { this.pluck(4, 0.12); this.pluck(11, 0.08, 0.1); this.tone(120, { dur: 0.3, gain: 0.2, to: 60 }); }
  healed() { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.pluck(n + 5, 0.1, i * 0.11)); this.tone(hz(-7), { dur: 6, attack: 0.8, gain: 0.12, type: 'triangle' }); }
  step() { [7, 14].forEach((n, i) => this.pluck(n, 0.1, i * 0.12)); }
  season() { [24, 19, 16, 12, 7].forEach((n, i) => this.pluck(n, 0.08, i * 0.16)); }
  arrive() { [0, 7, 14, 19].forEach((n, i) => this.tone(hz(n), { at: i * 0.25, dur: 6, attack: 1.4, gain: 0.05, type: 'triangle' })); }
  finale() { this.start(); this.swell = 2; for (let k = 0; k < 14; k++) { const ch = SCALES[k % 2 ? 0 : 1].chords[k % 4]; ch.forEach((n, i) => { this.tone(hz(n), { at: k * 3 + i * 0.12, dur: 5.5, attack: 1.6, gain: 0.05 + k * 0.002, type: 'triangle' }); this.pluck(n + 12, 0.06, k * 3 + 0.4 + i * 0.36); }); } this.tone(hz(-12), { dur: 40, attack: 12, gain: 0.12 }); }
  voice(kind, mood, d) {
    if (!this.ctx || d > 14 || this.ctx.currentTime < this.next.voice) return;
    this.next.voice = this.ctx.currentTime + 1.2;
    const g = 0.08 * (1 - d / 16);
    if (kind === 'fenlop') this.tone(mood === 'flee' ? 720 : 520, { dur: 0.5, gain: g, type: 'triangle', to: mood === 'flee' ? 480 : 660, attack: 0.05 });
    if (kind === 'puffkin') [0, 1, 2].forEach((i) => this.tone(880 + i * 170, { at: i * 0.09, dur: 0.12, gain: g, type: 'sine', to: 1200 + i * 100 }));
    if (kind === 'glimmoth') this.tone(1500, { dur: 0.7, gain: g * 0.5, to: 2300, attack: 0.1 });
  }

  update(dt, s) {
    const c = this.ctx; if (!c) return;
    const now = c.currentTime, set = (p, v, k = 0.35) => p.setTargetAtTime(v, now, k);
    this.swell = Math.max(0, this.swell - dt * 0.05);
    const w = s.season, b = this.beds, out = 1 - s.cave;
    set(b.wind.g, (0.05 + s.wind * 0.10 + w.w * 0.05) * (0.35 + 0.65 * out)); set(b.wind.f, 260 + s.wind * 380 + w.w * 260);
    set(b.leaves.g, s.wind * (0.018 * w.x + 0.022 * w.y + 0.034 * w.z + 0.004 * w.w) * out);
    set(b.water.g, s.water * 0.30 * (1 - w.w * 0.75) + 0.02 * s.cave); set(b.cave.g, s.cave * 0.35);
    set(b.rain.g, s.magic[2] * 0.075); set(b.gust.g, s.magic[3] * 0.30); set(b.gust.f, 420 + 520 * (0.5 + 0.5 * Math.sin(now * 2.2)));
    set(this.hums.growth, s.magic[0] * 0.085); set(this.hums.light, s.magic[1] * 0.045);
    if (!this.enabled || document.hidden) return;
    const k = [w.x, w.y, w.z, w.w].reduce((m, v, i, a) => (v > a[m] ? i : m), 0), scale = SCALES[k], day = 1 - s.night;
    if (now > this.next.chord && s.music) {
      this.next.chord = now + 9.5;
      scale.chords[this.chord++ % 4].forEach((n, i) => { for (const dt2 of [0.998, 1.003]) this.tone(hz(n) * dt2, { at: i * 0.35, dur: 12.5, attack: 4, gain: 0.020, type: i ? 'triangle' : 'sine', pan: (i - 1.5) * 0.35 }); });
    }
    if (now > this.next.note && s.music) { this.next.note = now + 1.1 + Math.random() * 4.2; const n = scale.notes[(Math.random() * 8) | 0]; this.pluck(n, 0.035 + Math.random() * 0.02); if (Math.random() < 0.4) this.pluck(scale.notes[(Math.random() * 8) | 0], 0.03, 0.3); }
    if (now > this.next.bird) {
      this.next.bird = now + 1.5 + Math.random() * 6;
      if (Math.random() < (w.x + w.y * 0.7 + w.z * 0.2) * day * out) { const f = 2100 + Math.random() * 1900, m = 2 + ((Math.random() * 5) | 0), pan = Math.random() * 1.8 - 0.9; for (let i = 0; i < m; i++) this.tone(f * (1 + (Math.random() - 0.5) * 0.3), { at: i * (0.09 + Math.random() * 0.06), dur: 0.11, gain: 0.018, to: f * (0.8 + Math.random() * 0.6), pan }); }
    }
    if (now > this.next.cricket) {
      this.next.cricket = now + 0.65 + Math.random() * 0.8;
      if (Math.random() < (w.y + w.z * 0.6 + w.x * 0.3) * s.night * out) { const pan = Math.random() * 1.8 - 0.9; for (let i = 0; i < 3; i++) this.tone(4300 + Math.random() * 60, { at: i * 0.055, dur: 0.05, gain: 0.010, pan, type: 'triangle' }); }
    }
    if (now > this.next.chime) { this.next.chime = now + 2.5 + Math.random() * 6; if (Math.random() < Math.max(w.w * 0.8, s.cave)) { const n = 28 + [0, 3, 5, 7, 10, 12][(Math.random() * 6) | 0]; this.tone(hz(n), { dur: 4, gain: 0.022, pan: Math.random() - 0.5 }); this.tone(hz(n) * 2.76, { dur: 1.6, gain: 0.008 }); } }
  }
}
