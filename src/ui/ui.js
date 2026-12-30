// The interface: a sprig that fills leaf by leaf, a growth ring of seasons,
// four pods of magic, a map, a garden book and the words of the forest.
import { HALF, MAGICS, PLACES, SEASONS, SEEDS, WOUNDS } from '../config.js';
import { LAYOUTS } from '../garden/growth.js';

const MAP = 1.2; // how much of the world the chart shows
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const HUSK = 'M31 3C33 15 56 24 56 45a25 23 0 0 1-50 0C6 24 29 15 31 3z';
const MARKS = {
  growth: '<path class="mark" d="M31 58V37M31 44c-9 1-14-4-14-12 9-1 14 4 14 12zM31 38c8 0 13-5 12-13-8 0-13 5-12 13z"/>',
  light: '<circle class="fillmark" cx="31" cy="43" r="5.5"/><path class="mark" d="M31 31v-4M31 59v-4M43 43h4M15 43h4M40 34l3-3M19 55l3-3M40 52l3 3M19 31l3 3"/>',
  water: '<path class="mark" d="M31 27c2 7 11 12 11 20a11 11 0 0 1-22 0c0-8 9-13 11-20z"/><path class="mark" d="M31 52c3 0 5-2 5-5"/>',
  wind: '<path class="mark" d="M15 40h23c7 0 7-10 0-10-4 0-5 3-4 5M15 47h31c6 0 6 9 0 9-3 0-4-2-4-4M19 54h13"/>',
};
const TITLE = [
  // E L Y S I A, grown rather than drawn
  ['M92 38C58 26 34 50 58 70 32 78 22 126 66 134c18 2 32-8 38-22', 6.4], ['M58 70c12 6 24 6 34-2', 4.2],
  ['M152 26c-12 36-14 74-6 104 18 10 40 4 52-14', 6.5], ['M152 26c6-14 22-16 24-4 1 8-9 10-11 3', 3.4],
  ['M226 40c4 26 18 42 38 42', 6.4], ['M306 32c-8 40-24 72-52 112-6 9-18 10-20 0', 6.4],
  ['M392 48c-16-20-46-8-40 14 6 20 46 20 42 50-4 24-40 28-54 4', 6.4],
  ['M446 38c-6 32-6 62 0 96', 6.4],
  ['M492 136c22-34 34-68 42-106 10 40 24 74 48 104', 6.4], ['M508 100c18-10 38-10 54-4', 4.2], ['M582 134c16 12 38 4 36-14-2-12-18-12-18-1 0 6 6 8 9 4', 3.4],
  ['M66 134c-16 14-40 12-44-2-3-10 10-14 14-6', 3.4], ['M446 134c4 14 18 16 22 8', 3.4],
];
const LEAVES = [[176, 20, -30], [92, 38, -50], [22, 130, 190], [304, 40, -8], [446, 62, 195], [540, 52, -12], [620, 118, -20], [468, 142, 20], [234, 146, 170], [392, 48, -30]];

export class UI {
  constructor(root, handlers) {
    this.h = handlers; this.root = root; this.timers = {};
    root.append(
      el('<div class="bar top"></div>'), el('<div class="bar bottom"></div>'),
      this.hud = el(`<div class="hud">
        <div class="sprig" role="img"><svg viewBox="0 0 168 52" aria-hidden="true"></svg><p></p></div>
        <nav class="menu" aria-label="Forest">
          <button data-open="map" aria-expanded="false">Places</button>
          <button data-open="garden" aria-expanded="false">Garden<span class="count"></span></button>
          <button data-open="settings" aria-expanded="false">Settings</button>
        </nav>
        <div class="seasons" role="radiogroup" aria-label="Season"></div>
        <div class="hint" aria-live="polite"></div>
        <button class="release" hidden>Release the seeds</button>
        <div class="pods" role="group" aria-label="Magic, press and hold"></div>
      </div>`),
      this.where = el('<div class="where" aria-live="polite"><h2></h2><p></p></div>'),
      this.whisperEl = el('<p class="whisper" aria-live="polite"></p>'),
      this.toastEl = el('<p class="toast" role="status"></p>'),
      this.titleEl = el(`<div class="title" role="img" aria-label="ELYSIA"><svg viewBox="0 0 640 165">${TITLE.map(([d, w], i) => `<path pathLength="1" style="--i:${i * 0.62}" stroke-width="${w}" d="${d}"/>`).join('')}${LEAVES.map(([x, y, a], i) => `<g transform="translate(${x} ${y}) rotate(${a})"><path class="leaf" style="--i:${i}" d="M0 0C4-9 16-11 24-6 18 3 8 6 0 0z"/></g>`).join('')}</svg></div>`),
      this.promptEl = el('<div class="prompt" aria-live="polite"><span></span><svg viewBox="0 0 170 22" aria-hidden="true"><path d="M4 14C30 4 52 20 84 11s54-6 82 0" stroke="rgba(244,238,221,.25)"/><path class="go" pathLength="100" d="M4 14C30 4 52 20 84 11s54-6 82 0" stroke="#ffcf87" stroke-dasharray="100" stroke-dashoffset="100"/></svg></div>'),
      this.skipEl = el('<button class="skip" hidden>Skip opening</button>'),
      this.closingEl = el('<div class="closing"><h2>The forest remembers you.</h2><button>Stay a while</button></div>'),
      this.loadingEl = el(`<div class="loading"><svg viewBox="0 0 62 72" role="img" aria-label="Loading"><path d="${HUSK}" fill="none" stroke="rgba(255,207,135,.25)" stroke-width="2"/><path class="go" pathLength="100" d="${HUSK}" fill="none" stroke="#ffcf87" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="100" stroke-dashoffset="100"/></svg></div>`),
    );
    this.sprig(); this.seasons(); this.pods(); this.panels();
    this.skipEl.onclick = () => handlers.skip();
    this.closingEl.querySelector('button').onclick = () => handlers.leaveFinale();
    this.hud.querySelector('.release').onclick = () => handlers.finale();
  }

  after(name, ms, fn) { clearTimeout(this.timers[name]); this.timers[name] = setTimeout(fn, ms); }
  mode(m) { document.body.dataset.mode = m; if (m !== 'loading') this.after('load', 1900, () => { this.loadingEl.hidden = true; }); this.skipEl.hidden = m !== 'intro'; }
  cinema(on) { document.body.dataset.cinema = on; if (on) this.close(); }
  idle(on) { if (this.isIdle !== on) { this.isIdle = on; document.body.dataset.idle = on; } }
  progress(k) { this.loadingEl.querySelector('.go').style.strokeDashoffset = 100 - k * 100; }
  fail(text) { this.loadingEl.replaceChildren(el(`<p>${text}</p>`)); }

  sprig() {
    const svg = this.hud.querySelector('.sprig svg'), n = WOUNDS.length;
    const at = (t) => [6 + t * 156, 34 - Math.sin(t * 2.7) * 13 + t * 4];
    let s = `<path class="stem" d="M${Array.from({ length: 25 }, (_, i) => at(i / 24).map((v) => v.toFixed(1)).join(' ')).join('L')}"/>`;
    for (let i = 0; i < n; i++) { const [x, y] = at((i + 0.9) / (n + 0.3)), a = i % 2 ? 48 : -58; s += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a})"><path class="leaf" d="M0 0C3-7 12-8 18-4 13 3 6 5 0 0z"/></g>`; }
    svg.innerHTML = s;
  }
  healed(n, total) {
    this.hud.querySelectorAll('.sprig .leaf').forEach((l, i) => l.classList.toggle('on', i < n));
    const t = n === total ? 'The forest is whole' : `${n} of ${total} places mended`;
    this.hud.querySelector('.sprig p').textContent = t;
    this.hud.querySelector('.sprig').setAttribute('aria-label', t);
    this.hud.querySelector('.release').hidden = n < total || this.finaleSeen;
  }

  seasons() {
    const box = this.hud.querySelector('.seasons'), col = ['#f2a9c0', '#9fc95b', '#f0a04b', '#cfe6f5'], R = 46;
    const arc = (r, i) => { const g = 0.12, a = (i * Math.PI) / 2 - Math.PI / 2 + g, b = a + Math.PI / 2 - 2 * g, p = (q) => `${(62 + Math.cos(q) * r).toFixed(1)} ${(62 + Math.sin(q) * r).toFixed(1)}`; return `M${p(a)}A${r} ${r} 0 0 1 ${p(b)}`; };
    box.innerHTML = `<svg viewBox="0 0 124 124">${SEASONS.map((s, i) => `<g role="radio" tabindex="-1" aria-label="${s.name}" aria-checked="false" data-i="${i}" stroke="${col[i]}"><path class="ring" d="${arc(33, i)}"/><path class="ring" d="${arc(60, i)}"/><path class="arc" d="${arc(R, i)}"/><path class="hit" d="${arc(R, i)}"/></g>`).join('')}<text x="62" y="68"></text></svg>`;
    this.seasonEls = [...box.querySelectorAll('[role=radio]')];
    this.seasonEls.forEach((g, i) => {
      g.onclick = (e) => { this.h.season(i); if (e.detail) document.getElementById('stage').focus({ preventScroll: true }); }; // after a mouse click the arrows turn the camera again
      g.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const n = (i + d + 4) % 4; this.h.season(n); this.seasonEls[n].focus(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.h.season(i); } };
      g.onpointerenter = () => this.seasonLabel(SEASONS[i].name); g.onpointerleave = () => this.seasonLabel();
    });
  }
  seasonLabel(t) { this.hud.querySelector('.seasons text').textContent = t || SEASONS[this.seasonNow || 0].name; }
  season(i) { this.seasonNow = i; this.seasonEls.forEach((g, k) => { g.setAttribute('aria-checked', k === i); g.tabIndex = k === i ? 0 : -1; }); this.seasonLabel(); }

  pods() {
    const box = this.hud.querySelector('.pods');
    this.podEls = MAGICS.map((m, i) => {
      const b = el(`<button class="pod" style="--c:${m.color}" title="${m.hint} Hold, or hold ${i + 1}." aria-label="${m.name}: ${m.hint} Press and hold."><svg viewBox="0 0 62 72" aria-hidden="true"><path class="husk" d="${HUSK}"/><path class="meter" pathLength="100" d="${HUSK}"/>${MARKS[m.id]}</svg><span>${m.name}</span></button>`);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.h.cast(i, true); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => this.h.cast(i, false));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); this.h.cast(i, true); } });
      b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') this.h.cast(i, false); });
      b.addEventListener('blur', () => this.h.cast(i, false));
      box.append(b);
      return b;
    });
  }
  casting(i) { if (this.castNow === i) return; this.castNow = i; this.podEls.forEach((b, k) => b.classList.toggle('on', k === i)); }
  want(i, k = 0) { this.podEls.forEach((b, j) => { b.classList.toggle('wanted', j === i && this.castNow !== i); b.querySelector('.meter').style.strokeDashoffset = j === i && k > 0 ? 100 - k * 100 : 100; }); }
  hint(html) { const h = this.hud.querySelector('.hint'); if (this.hintNow === html) return; this.hintNow = html; h.classList.toggle('show', !!html); if (html) h.innerHTML = html; }

  place(name, line, small) { const w = this.where; w.classList.toggle('small', !!small); w.querySelector('h2').textContent = name; w.querySelector('p').textContent = line; w.classList.add('show'); this.after('where', small ? 3200 : 5600, () => w.classList.remove('show')); }
  whisper(text, s = 5) { this.whisperEl.textContent = text; this.whisperEl.classList.add('show'); this.after('whisper', s * 1000, () => this.whisperEl.classList.remove('show')); }
  /** Toasts wait their turn so good news is never cut short. */
  toast(text, s = 3.2) {
    if (text) { this.queue = (this.queue || []).slice(-3); this.queue.push([text, s]); if (this.toasting) return; }
    const next = this.queue.shift();
    this.toasting = !!next;
    this.toastEl.classList.toggle('show', !!next);
    if (!next) return;
    this.toastEl.textContent = next[0];
    this.after('toast', next[1] * 1000, () => { this.toastEl.classList.remove('show'); this.after('toast', 450, () => this.toast()); });
  }
  prompt(text, k = null) {
    const p = this.promptEl; p.classList.toggle('show', !!text);
    if (text && this.promptNow !== text) { this.promptNow = text; p.querySelector('span').textContent = text; }
    const svg = p.querySelector('svg'); svg.style.visibility = k == null ? 'hidden' : 'visible';
    if (k != null) p.querySelector('.go').style.strokeDashoffset = 100 - k * 100;
  }
  title(on) { this.titleEl.classList.toggle('show', on); }
  closing(on) { this.closingEl.classList.toggle('show', on); if (on) this.closingEl.querySelector('button').focus({ preventScroll: true }); }

  // ---- panels
  panels() {
    const map = this.map = el(`<section class="panel map" aria-label="Places"><h3>Places</h3><button class="close">Close</button><div class="chart"><canvas width="520" height="520" aria-hidden="true"></canvas>${PLACES.map((p) => `<button data-id="${p.id}" style="left:${(((p.x * MAP) / HALF) * 50 + 50).toFixed(1)}%;top:${(((p.z * MAP) / HALF) * 50 + 50).toFixed(1)}%">${p.name.replace('The ', '')}</button>`).join('')}<span class="you"></span></div><p class="key"><i></i>Still needs you</p></section>`);
    const book = this.book = el(`<section class="panel gardenbook" aria-label="Your garden"><h3>Your garden</h3><button class="close">Leave</button><h4>Seeds</h4><div class="seedlist"></div><h4>Arrangement</h4><div class="shapes">${Object.entries(LAYOUTS).map(([k, l]) => `<button data-k="${k}">${l.name}</button>`).join('')}</div><div class="bedinfo" aria-live="polite"></div></section>`);
    const set = this.settings = el(`<section class="panel settings" aria-label="Settings"><h3>Settings</h3><button class="close">Close</button>
      <div class="row"><span id="snd">Sound</span><button class="switch" role="switch" aria-labelledby="snd"></button></div>
      <div class="row"><label for="q">Picture quality</label><select id="q"><option value="auto">Automatic</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></div>
      <h4>Controls</h4><dl><dt>Drag</dt><dd>Look around</dd><dt>Arrow keys</dt><dd>Turn the camera, or Q and E</dd><dt>Tap the ground</dt><dd>Glide there</dd><dt>W A S D</dt><dd>Move, Shift to hurry</dd><dt>Hold 1 to 4</dt><dd>Use magic</dd><dt>Scroll or pinch</dt><dd>Move the camera closer or away, or + and -</dd><dt>M, G</dt><dd>Places, garden</dd></dl>
      <h4>Your forest</h4><button class="act" data-a="intro">Watch the opening again</button><button class="act" data-a="finale" hidden>Release the seeds again</button><button class="act" data-a="reset">Start a new forest</button></section>`);
    this.root.append(map, book, set);
    for (const b of this.hud.querySelectorAll('[data-open]')) b.onclick = () => this.toggle(b.dataset.open);
    map.querySelector('.close').onclick = set.querySelector('.close').onclick = () => this.close();
    book.querySelector('.close').onclick = () => this.h.garden(false);
    for (const b of map.querySelectorAll('[data-id]')) b.onclick = () => { this.close(); this.h.travel(b.dataset.id); };
    for (const b of book.querySelectorAll('.shapes button')) b.onclick = () => this.h.arrange(b.dataset.k);
    set.querySelector('.switch').onclick = () => this.h.sound();
    set.querySelector('select').onchange = (e) => this.h.quality(e.target.value);
    set.querySelector('[data-a=intro]').onclick = () => this.h.replay();
    set.querySelector('[data-a=finale]').onclick = () => { this.close(); this.h.finale(); };
    const reset = set.querySelector('[data-a=reset]');
    reset.onclick = () => { if (reset.dataset.sure) this.h.reset(); else { reset.dataset.sure = 1; reset.textContent = 'Erase this forest and its garden? Tap again to confirm'; this.after('sure', 5000, () => { delete reset.dataset.sure; reset.textContent = 'Start a new forest'; }); } };
  }
  toggle(name) {
    if (name === 'garden') { this.close(); this.h.garden(!this.gardenOpen); return; }
    const p = name === 'map' ? this.map : this.settings, open = p.classList.contains('open');
    this.close(); if (this.gardenOpen) this.h.garden(false);
    if (!open) { p.classList.add('open'); this.expand(name, true); if (name === 'map') this.h.drawMap(); p.querySelector('.close').focus({ preventScroll: true }); }
  }
  expand(name, on) { this.hud.querySelector(`[data-open=${name}]`)?.setAttribute('aria-expanded', on); }
  close() { for (const [p, n] of [[this.map, 'map'], [this.settings, 'settings']]) { p.classList.remove('open'); this.expand(n, false); } }
  get anyOpen() { return this.map.classList.contains('open') || this.settings.classList.contains('open'); }
  garden(on) { this.gardenOpen = on; document.body.dataset.garden = on; this.book.classList.toggle('open', on); this.expand('garden', on); }

  seeds(counts, chosen, layout) {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    this.hud.querySelector('.count').textContent = total || '';
    const list = this.book.querySelector('.seedlist');
    list.replaceChildren(...SEEDS.map((s) => {
      const n = counts[s.id] || 0, b = el(`<button aria-pressed="${chosen === s.id}" ${n ? '' : 'disabled'}><svg viewBox="0 0 62 72" aria-hidden="true"><path d="${HUSK}" fill="${s.color}"/></svg>${s.name}<output>${n}</output></button>`);
      b.onclick = () => this.h.choose(s.id);
      return b;
    }));
    for (const b of this.book.querySelectorAll('.shapes button')) b.setAttribute('aria-pressed', b.dataset.k === layout);
  }
  bed(info) {
    const box = this.book.querySelector('.bedinfo');
    if (!info) return;
    if (info.text) { if (box.dataset.k !== info.text) { box.dataset.k = info.text; box.innerHTML = `<p>${info.text}</p>`; } return; }
    const k = `${info.i}:${info.name}`;
    if (box.dataset.k !== k) { box.dataset.k = k; box.innerHTML = `<strong>${info.name}</strong><p class="st"></p><progress max="1"></progress><button class="act">Lift this plant and keep its seed</button>`; box.querySelector('button').onclick = () => this.h.lift(info.i); }
    box.querySelector('.st').textContent = info.stage; box.querySelector('progress').value = info.g;
  }
  sync({ sound, quality, finale }) { this.settings.querySelector('.switch').setAttribute('aria-checked', sound); this.settings.querySelector('select').value = quality || 'auto'; this.settings.querySelector('[data-a=finale]').hidden = !finale; }

  /** A small painted chart made from the real terrain. */
  chart(layout, wisp, wounds, here) {
    const cv = this.map.querySelector('canvas'), g = cv.getContext('2d'), N = cv.width;
    if (!this.charted) {
      const im = g.createImageData(N, N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = ((i / N) * 2 - 1) * (HALF / MAP), z = ((j / N) * 2 - 1) * (HALF / MAP), k = (j * N + i) * 4;
        const h = layout.ground(x, z), s = layout.ground(x - 1.5, z - 1.5) - h, w = layout.woods(x, z), p = layout.path(x, z), c = layout.celestial(x, z), v = layout.caverns(x, z);
        let col = [58 + s * 20 - w * 22 + c * 30 + v * 8, 96 + s * 24 - w * 22 - v * 40, 74 + s * 16 + c * 46 + v * 26];
        if (p > 0.3) col = [186 + s * 20, 160 + s * 20, 118]; if (h < -1) col = [44, 104 - h * -6, 124];
        const e = Math.hypot(i / N - 0.5, j / N - 0.5) * 2;
        im.data.set([...col, 255 * Math.min(1, Math.max(0, (1 - e) * 14))], k);
      }
      g.putImageData(im, 0, 0); this.charted = true;
    }
    const pos = (n, x, z) => { n.style.left = `${((x * MAP) / HALF) * 50 + 50}%`; n.style.top = `${((z * MAP) / HALF) * 50 + 50}%`; };
    pos(this.map.querySelector('.you'), wisp.x, wisp.z);
    this.map.querySelectorAll('.hurt').forEach((n) => n.remove());
    for (const w of wounds) { const n = el('<span class="hurt"></span>'); pos(n, w.x, w.z); this.map.querySelector('.chart').append(n); }
    this.map.querySelector('.key').hidden = !wounds.length;
    for (const b of this.map.querySelectorAll('[data-id]')) b.setAttribute('aria-current', b.dataset.id === here);
  }
}
