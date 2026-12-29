import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GARDEN, GROW_MS, PLACES, WATER, WOUNDS } from '../src/config.js';
import { grown, LAYOUTS, PLOTS, shape } from '../src/garden/growth.js';
import { bakeLayout, hiddenLines, insideCavern, pathLines, rawHeight } from '../src/world/layout.js';
import { advance } from '../src/magic/rules.js';

const map = bakeLayout(130);

test('the world is the same on every visit', () => {
  for (const [x, z] of [[0, 0], [-72, 22], [40.5, -68.2]]) assert.equal(rawHeight(x, z), rawHeight(x, z));
});

test('arrival points stand on dry, gentle ground inside their place', () => {
  for (const p of PLACES) {
    const [x, z] = p.stand;
    assert.ok(Math.hypot(x - p.x, z - p.z) < p.r * 0.8, `${p.id} arrival is outside its radius`);
    assert.ok(map.slope(x, z) < 1.2, `${p.id} arrival is too steep`);
  }
});

test('the falls hold a lake and the garden is dry', () => {
  assert.ok(map.ground(40, -68) < WATER - 2);
  assert.ok(map.ground(GARDEN.x, GARDEN.z) > WATER + 1);
  assert.ok(map.grass(40, -68) === 0);
});

test('wounds do not overlap and sit within reach', () => {
  WOUNDS.forEach((a, i) => {
    assert.ok(Math.hypot(a.x, a.z) < 106);
    for (const b of WOUNDS.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 10, `${a.title} touches ${b.title}`);
  });
});

test('paths and hidden paths were baked', () => {
  const mid = (l) => l[Math.floor(l.length / 2)];
  assert.ok(pathLines.some((l) => map.path(...mid(l)) > 0.5));
  assert.ok(hiddenLines.every((l) => map.hidden(...mid(l)) > 0.4));
  assert.equal(insideCavern(-46, -66), 1);
  assert.equal(insideCavern(0, 0), 0);
});

test('a wound only answers the magic it needs, in order', () => {
  const need = ['wind', 'growth'];
  assert.equal(advance(0, need, 'water', 1), 0);
  assert.ok(advance(0, need, 'wind', 1) > 0);
  assert.equal(advance(0.99, need, 'wind', 5), 1); // never spills into the next step
  assert.equal(advance(1, need, 'wind', 1), 1);
  assert.equal(advance(1.9, need, 'growth', 5), 2);
  assert.equal(advance(2, need, 'growth', 5), 2);
});

test('garden plants grow with time, faster with care, and stop when grown', () => {
  const p = { at: 0, care: 0 };
  assert.equal(grown(p, 0), 0);
  assert.equal(grown(p, GROW_MS / 2), 0.5);
  assert.ok(grown({ at: 0, care: GROW_MS / 4 }, GROW_MS / 2) > 0.7);
  assert.equal(grown(p, GROW_MS * 9), 1);
  assert.equal(grown(null, 5), 0);
  assert.ok(Math.abs(shape(1).height - 1) < 1e-9 && shape(0).height < 0.2);
});

test('every arrangement keeps its beds apart and inside the stones', () => {
  for (const [id, l] of Object.entries(LAYOUTS)) {
    const beds = Array.from({ length: PLOTS }, (_, i) => l.at(i));
    beds.forEach(([x, z], i) => {
      assert.ok(Math.hypot(x, z) < GARDEN.r - 0.5, `${id} bed ${i} is outside`);
      for (const [a, b] of beds.slice(i + 1)) assert.ok(Math.hypot(a - x, b - z) > 0.85, `${id} beds collide`);
    });
  }
});
