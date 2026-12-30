// Presets plus a governor that trades resolution and grass for frame rate.
export const PRESETS = {
  high: { ao: 16, reflect: 0.6, grass: 210000, span: 62, density: 1, shadows: 4096, shadowSpan: 52, msaa: 4, dof: true, rays: true, dpr: 2, motes: 2600, leaves: 900, snow: 5200 },
  medium: { ao: 9, reflect: 0.4, grass: 95000, span: 50, density: 0.75, shadows: 2048, shadowSpan: 40, msaa: 2, dof: true, rays: true, dpr: 1.5, motes: 1700, leaves: 560, snow: 3200 },
  low: { ao: 0, reflect: 0, grass: 34000, span: 36, density: 0.45, shadows: 1024, shadowSpan: 30, msaa: 0, dof: false, rays: true, dpr: 1, motes: 800, leaves: 260, snow: 1400 },
};

/** First guess from the graphics chip; the governor corrects it live. */
export function guess() {
  const touch = matchMedia('(pointer: coarse)').matches;
  let chip = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    chip = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* the main renderer reports missing WebGL */ }
  if (/swiftshader|llvmpipe|basic render/i.test(chip)) return 'low';
  if (touch) return /apple/i.test(chip) || (navigator.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low';
  if (/nvidia|geforce|rtx|radeon (rx|pro)|apple m|arc/i.test(chip)) return 'high';
  return 'medium';
}

export class Governor {
  constructor(apply) { this.apply = apply; this.scale = 1; this.acc = 0; this.n = 0; this.hold = 3; }
  tick(dt) {
    if (dt > 0.5) return; // a hidden tab, not a slow frame
    this.acc += dt; this.n++;
    if (this.acc < 1.5) return;
    const fps = this.n / this.acc; this.acc = 0; this.n = 0;
    if (this.hold-- > 0) return;
    const before = this.scale;
    if (fps < 42) this.scale = Math.max(0.55, this.scale * (fps < 25 ? 0.8 : 0.9));
    else if (fps > 57 && this.scale < 1) this.scale = Math.min(1, this.scale * 1.05);
    if (this.scale !== before) { this.apply(this.scale); this.hold = 1; }
  }
}
