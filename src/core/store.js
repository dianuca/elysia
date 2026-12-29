// Everything that outlives a visit, kept in this browser only.
const KEY = 'elysia.v1';
const fresh = () => ({ state: null, wounds: {}, seeds: { moonbell: 1, sunwhorl: 1 }, found: {}, garden: { layout: 'spiral', plots: [] }, season: 0, seen: [], intro: false, finale: false, friends: 0, settings: { sound: true, quality: null } });

export class Store {
  constructor() {
    this.data = fresh();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && typeof raw === 'object') this.data = { ...this.data, ...raw, settings: { ...this.data.settings, ...raw.settings }, garden: { ...this.data.garden, ...raw.garden } };
    } catch { /* private mode or damaged save: begin fresh */ }
    this.before = [];
    const flush = () => this.write();
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }
  /** Register work that must run just before saving. */
  onSave(fn) { this.before.push(fn); }
  save() { clearTimeout(this.t); this.t = setTimeout(() => this.write(), 700); }
  write() {
    if (this.wiped) return;
    clearTimeout(this.t);
    for (const f of this.before) f(this.data);
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage full or blocked */ }
  }
  wipe() { this.wiped = true; try { localStorage.removeItem(KEY); } catch { /* nothing to remove */ } }
}
