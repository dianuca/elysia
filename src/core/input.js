// Drag, arrows or Q/E to look, tap to go, WASD to glide, 1-4 to cast. Mouse,
// touch and keyboard through one small event hub.
export class Input {
  constructor(el) {
    this.el = el; this.keys = new Set(); this.look = { x: 0, y: 0 }; this.zoom = 0; this.turn = { x: 0, y: 0, z: 0 }; this.last = performance.now();
    this.handlers = {}; this.pointers = new Map(); this.pointer = { x: 0, y: 0, down: false };
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0 && e.pointerType === 'mouse' && e.button !== 2) return;
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
      Object.assign(this.pointer, { x: e.clientX, y: e.clientY, down: true });
      this.touch(); this.emit('down', e);
    });
    el.addEventListener('pointermove', (e) => {
      Object.assign(this.pointer, { x: e.clientX, y: e.clientY });
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (this.pointers.size === 2) {
        const o = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)[1];
        this.zoom -= (Math.hypot(e.clientX - o.x, e.clientY - o.y) - Math.hypot(p.x - o.x, p.y - o.y)) * 0.012;
      } else { this.look.x += dx; this.look.y += dy; }
      p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > 7) p.moved = true;
      this.touch();
    });
    const up = (e) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      this.pointer.down = this.pointers.size > 0;
      this.emit('up', e);
      if (p && !p.moved && performance.now() - p.t < 420 && e.type === 'pointerup') this.emit('tap', e);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom += e.deltaY * 0.004; this.touch(); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
      this.touch();
      if (!e.repeat) { this.keys.add(e.code); this.emit('key', e); }
      if (/^Arrow|Space/.test(e.code) && !e.target.closest?.('button, [role=radiogroup]')) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.emit('keyup', e); });
    addEventListener('blur', () => { this.keys.clear(); this.pointers.clear(); this.pointer.down = false; this.emit('blur'); });
  }
  touch() { this.last = performance.now(); }
  idle() { return (performance.now() - this.last) / 1000; }
  on(name, fn) { (this.handlers[name] ??= []).push(fn); }
  emit(name, e) { for (const f of this.handlers[name] || []) f(e); }
  axis() {
    const k = (...c) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    return { x: k('KeyD') - k('KeyA'), y: k('KeyW') - k('KeyS'), fast: k('ShiftLeft', 'ShiftRight') };
  }
  /** Turns held keys into the same signal as dragging, easing in and out. */
  keyLook(dt) {
    const k = (...c) => (c.some((x) => this.keys.has(x)) ? 1 : 0), t = this.turn;
    const want = { x: k('ArrowRight', 'KeyE') - k('ArrowLeft', 'KeyQ'), y: k('ArrowDown') - k('ArrowUp'), z: k('Minus', 'NumpadSubtract') - k('Equal', 'NumpadAdd') };
    for (const a of ['x', 'y', 'z']) { t[a] += (want[a] - t[a]) * (1 - Math.exp(-dt * 9)); if (!want[a] && Math.abs(t[a]) < 0.002) t[a] = 0; }
    this.look.x += t.x * 430 * dt; this.look.y += t.y * 300 * dt; this.zoom += t.z * 9 * dt;
  }
  drain() { const o = { x: this.look.x, y: this.look.y, zoom: this.zoom }; this.look.x = this.look.y = this.zoom = 0; return o; }
}
