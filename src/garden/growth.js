// Garden arithmetic kept apart from rendering so it can be tested.
import { GROW_MS } from '../config.js';

export const PLOTS = 13;
export const LAYOUTS = {
  spiral: { name: 'Spiral', at: (i) => { const a = i * 0.86, r = 0.9 + i * 0.41; return [Math.cos(a) * r, Math.sin(a) * r]; } },
  rings: { name: 'Rings', at: (i) => { if (!i) return [0, 0]; const inner = i <= 5, n = inner ? 5 : 7, a = ((i - (inner ? 1 : 6)) / n) * Math.PI * 2 + (inner ? 0 : 0.4), r = inner ? 2.7 : 5.4; return [Math.cos(a) * r, Math.sin(a) * r]; } },
  rows: { name: 'Rows', at: (i) => { const row = i < 4 ? 0 : i < 9 ? 1 : 2, n = [4, 5, 4][row], k = i - [0, 4, 9][row]; return [(k - (n - 1) / 2) * 2.3, (row - 1) * 2.7]; } },
  crescent: { name: 'Crescent', at: (i) => { const inner = i > 7, n = inner ? 5 : 8, k = inner ? i - 8 : i, a = Math.PI * (0.98 + (k / (n - 1)) * 1.04), r = inner ? 3.0 : 5.6; return [Math.cos(a) * r, Math.sin(a) * r + 1.6]; } },
};

/** 0..1 growth. Time passes whether or not the page is open; care adds more. */
export function grown(plot, now) {
  if (!plot) return 0;
  return Math.min(1, Math.max(0, (now - plot.at + (plot.care || 0)) / GROW_MS));
}
export function stage(g) { return g >= 1 ? 'In bloom' : g > 0.6 ? 'Budding' : g > 0.22 ? 'Growing' : 'Sprouting'; }
/** Shape over time: a quick sprout, a long climb, a small flourish at bloom. */
export function shape(g) {
  const up = 0.10 + 0.90 * (1 - (1 - g) ** 1.7);
  return { height: up, width: 0.10 + 0.9 * g ** 0.85 };
}
