import * as THREE from 'three';
import { GARDEN, MAGICS, PLACES, SEEDS, WATER, place } from './config.js';
import { loadAssets } from './core/assets.js';
import { Input } from './core/input.js';
import { clamp, damp, smooth } from './core/noise.js';
import { Post } from './core/post.js';
import { Reflection, REFLECTED } from './core/reflection.js';
import { Governor, guess, PRESETS } from './core/quality.js';
import { multisampled, U } from './core/shared.js';
import { Store } from './core/store.js';
import { Audio } from './audio/audio.js';
import { arrivalShot, CameraRig } from './cinema/camera.js';
import { Finale } from './cinema/finale.js';
import { Intro } from './cinema/intro.js';
import { Garden } from './garden/garden.js';
import { grown, stage } from './garden/growth.js';
import { SeedFinder } from './garden/seeds.js';
import { Creatures } from './life/creatures.js';
import { Wisp } from './life/wisp.js';
import { Magic } from './magic/magic.js';
import { Wounds } from './magic/wounds.js';
import { UI } from './ui/ui.js';
import { bakeCanopy } from './world/canopy.js';
import { cullFlora, plantForest } from './world/flora.js';
import { makeGrass } from './world/grass.js';
import { bakeLayout, insideCavern, lineDistance, riverLine } from './world/layout.js';
import { makeLeaves, makeMotes, makeSnow, particleClock, Sparks } from './world/particles.js';
import { buildPlaces } from './world/places.js';
import { Sky } from './world/sky.js';
import { StateMap } from './world/statemap.js';
import { makeTerrain } from './world/terrain.js';
import { makeWater } from './world/water.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = new Store();
const save = store.data;
const level = params.get('q') || save.settings.quality || guess();
const quality = PRESETS[level] || PRESETS.medium;
const audio = new Audio(save.settings.sound);
const nextFrame = () => new Promise((r) => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });

const ui = new UI(document.getElementById('ui'), {
  skip: () => intro?.skip(),
  season: (i) => setSeason(i),
  cast: (i, on) => cast(i, on),
  travel: (id) => travel(id),
  garden: (on) => openGarden(on),
  arrange: (k) => { garden.arrange(k); refreshSeeds(); },
  choose: (k) => { chosen = chosen === k ? null : k; picked = -1; refreshSeeds(); },
  lift: (i) => { const k = garden.lift(i); picked = -1; if (k) ui.toast(`${SEEDS.find((s) => s.id === k).name} seed kept`); refreshSeeds(); },
  sound: () => { save.settings.sound = !save.settings.sound; audio.start(); audio.mute(!save.settings.sound); syncUi(); store.save(); },
  quality: (v) => { save.settings.quality = v === 'auto' ? null : v; store.write(); location.reload(); },
  replay: () => { save.intro = false; store.write(); location.reload(); },
  reset: () => { store.wipe(); location.reload(); },
  finale: () => playFinale(),
  leaveFinale: () => finale.leave(),
  drawMap: () => ui.chart(layout, wisp.pos, wounds.list.filter((w) => !wounds.whole(w)), here),
});

let renderer, scene, camera, post, rig, input, layout, state, sky, grass, places, water, creatures, wisp, magic, sparks, wounds, finder, garden, finale, mirror, intro = null;
let chosen = null, picked = -1, here = null, time = 0, lesson = save.intro ? 3 : 0, moved = 0;
const season = new THREE.Vector4(), wind = { boost: 0, now: 0.4 };
let seasonIndex = clamp(save.season | 0, 0, 3), wave = null, queued = null, lastIdle = 0;
const trail = Array.from({ length: 3 }, () => new THREE.Vector4(0, -99, 0, 0));
const oneHot = (v, i) => v.set(+(i === 0), +(i === 1), +(i === 2), +(i === 3));

async function boot() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  } catch {
    ui.fail('This forest needs WebGL 2. Turn on hardware acceleration in your browser settings, or open ELYSIA in a current version of Chrome, Edge, Firefox or Safari.');
    return;
  }
  renderer.shadowMap.enabled = quality.shadows > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // frame() decides, so shadows and mirror can take turns
  renderer.info.autoReset = false;
  multisampled.on = quality.msaa > 0;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 0.12, 420);
  const assets = await loadAssets((k) => ui.progress(k * 0.8));
  await nextFrame();
  layout = bakeLayout();
  ui.progress(0.87); await nextFrame();
  state = new StateMap(save.state);
  store.onSave((d) => { d.state = state.encode(); });
  oneHot(U.uSeasonA.value, seasonIndex); oneHot(U.uSeasonB.value, seasonIndex); oneHot(season, seasonIndex);

  sky = new Sky(scene, quality);
  scene.add(makeTerrain(layout));
  water = makeWater(sky); scene.add(water);
  grass = makeGrass(quality.grass, quality.span); scene.add(grass);
  const forest = plantForest(scene, layout, assets.geo, quality.density);
  bakeCanopy(layout, forest.spots);
  ui.progress(0.95); await nextFrame();
  places = buildPlaces(scene, layout, assets.geo, forest);
  sparks = new Sparks(); scene.add(sparks.mesh);
  const drifting = [makeMotes(quality.motes), makeLeaves(quality.leaves), makeSnow(quality.snow)];
  for (const o of [grass, ...water.children, ...drifting]) o.userData.plain = true; // no place in reflections
  scene.add(...drifting);
  creatures = new Creatures(scene, layout, assets.creatures);
  wisp = new Wisp(scene, layout, assets.geo, sparks);
  const m = place('meadow'); wisp.teleport(...m.stand);
  magic = new Magic(state, sparks, layout);
  garden = new Garden(scene, layout, assets.geo, store, sparks);
  finder = new SeedFinder(scene, layout, assets.geo, store, foundSeed);
  wounds = new Wounds(scene, layout, state, store, sparks, {
    step: (w, next) => { audio.step(); ui.toast(`Better. Now it needs ${next.name.toLowerCase()}.`); },
    healed: (w, gift) => {
      for (const s of gift) save.seeds[s.id] = (save.seeds[s.id] || 0) + 1;
      audio.healed(); ui.toast(`${w.title} mended. You found ${gift[0].name} and ${gift[1].name} seeds.`, 5);
      syncUi(); refreshSeeds(); store.save();
      if (wounds.healed === wounds.total) setTimeout(() => ui.whisper('The forest is whole. It has something to give back.', 7), 5200);
    },
  });
  scene.traverse((o) => { if (o.isLight || (o.isMesh && !o.userData.reach && !o.userData.plain && !(o.renderOrder > 3))) o.layers.enable(REFLECTED); });
  mirror = new Reflection(renderer, quality.reflect);
  post = new Post(renderer, quality);
  input = new Input(canvas);
  rig = new CameraRig(camera, layout, calm);
  finale = new Finale({ scene, layout, rig, ui, audio, sky, wisp, onDone: () => { save.finale = true; ui.finaleSeen = true; syncUi(); ui.closing(false); store.save(); } });
  bindInput();
  resize(); addEventListener('resize', resize);
  ui.finaleSeen = save.finale; ui.season(seasonIndex); syncUi(); refreshSeeds();
  ui.progress(1);
  // Compile and upload everything while the screen is still dark.
  U.uReveal.value = 400;
  wisp.update(0.016, { x: 0, y: 0 }, 0, magic.rest);
  await renderer.compileAsync(scene, camera).catch(() => {});

  if (save.intro || params.has('skip')) {
    U.uReveal.value = 400;
    rig.pos.set(14, 14, 44); rig.look.set(0, 8, 0); rig.release(4);
    ui.mode('play');
    const spot = place(params.get('at')) || (save.at && place(save.at));
    if (spot) { wisp.teleport(...spot.stand); rig.yaw = Math.atan2(spot.stand[0] - spot.x, spot.stand[1] - spot.z); rig.pos.set(spot.stand[0], wisp.pos.y + 9, spot.stand[1] + 9); }
  } else {
    wisp.group.visible = false;
    intro = new Intro({ scene, geo: assets.geo, layout, rig, places, sparks, sky, audio, ui, post, input, wisp, calm });
    intro.onDone = () => { intro = null; wisp.group.visible = true; save.intro = true; here = 'meadow'; if (!save.seen.includes('meadow')) save.seen.push('meadow'); ui.mode('play'); rig.yaw = 0.3; store.save(); };
    ui.mode('intro');
  }
  if (params.has('debug')) window.elysia = { U, rig, wisp, magic, wounds, garden, state, sky, creatures, store, scene, renderer, camera, post, layout, ui, finder, setSeason, travel, playFinale, openGarden, input, governor, season, set blind(v) { blind = v; }, get finale() { return finale; }, get intro() { return intro; }, step: frame };
  renderer.setAnimationLoop(params.has('manual') ? null : loop);
}

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, quality.dpr) * (governor?.scale ?? 1) * (parseFloat(params.get('scale')) || 1);
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
  post.setSize(Math.round(w * dpr), Math.round(h * dpr));
  mirror.setSize(Math.round(w * dpr), Math.round(h * dpr));
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
const governor = new Governor((s) => { resize(); grass.geometry.instanceCount = Math.round(quality.grass * clamp(s * 1.1, 0.4, 1)); });

function syncUi() { ui.healed(wounds.healed, wounds.total); ui.sync({ sound: save.settings.sound, quality: save.settings.quality, finale: save.finale }); }
function refreshSeeds() { if (chosen && !(save.seeds[chosen] > 0)) chosen = null; ui.seeds(save.seeds, chosen, garden.layoutId); }
function foundSeed(kind, p) { save.seeds[kind.id] = (save.seeds[kind.id] || 0) + 1; sparks.burst(p, new THREE.Color(kind.color), 60, 2.4, 0.1); audio.seed(); ui.toast(`${kind.name} seed`); refreshSeeds(); store.save(); }

function setSeason(i) {
  if (i === seasonIndex && queued == null) return; // spring is 0, so test for null
  if (wave) { queued = i; ui.season(i); return; }
  seasonIndex = i; save.season = i; store.save();
  U.uSeasonA.value.copy(U.uSeasonB.value); oneHot(U.uSeasonB.value, i);
  U.uWave.value.set(wisp.pos.x, wisp.pos.z, 0);
  wave = { r: 0 }; ui.season(i); audio.start(); audio.season();
}

function cast(i, on) {
  if (intro || finale.on) return;
  audio.start(); input.touch();
  if (on) { magic.start(i); if (lesson === 1) lesson = 2; } else magic.stop(i);
  ui.casting(magic.active);
}

function openGarden(on) {
  if (intro || finale.on || garden.open === on) return;
  garden.open = on; picked = -1; ui.garden(on); rig.cut(); rig.release(1.9);
  if (on) { ui.cinema(false); ui.hint(null); const d = Math.hypot(wisp.pos.x - GARDEN.x, wisp.pos.z - GARDEN.z); if (d > 9) wisp.flyTo(GARDEN.x - 5, GARDEN.z - 6.5); here = 'meadow'; refreshSeeds(); } else { chosen = null; }
}

async function travel(id) {
  if (garden.open) openGarden(false);
  const p = place(id); rig.cut();
  const ok = await wisp.flyTo(...p.stand);
  if (ok) { rig.yaw = nearestTurn(rig.yaw, Math.atan2(p.stand[0] - p.x, p.stand[1] - p.z)); }
}
const nearestTurn = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));

function playFinale() {
  if (finale.on || intro) return;
  if (garden.open) openGarden(false);
  magic.stop(); ui.casting(-1); ui.hint(null);
  finale.play();
}

function arrive(p) {
  here = p.id; save.at = p.id;
  if (save.seen.includes(p.id) || garden.open || finale.on) { if (!garden.open && !finale.on) ui.place(p.name, p.line, true); return; }
  save.seen.push(p.id); store.save();
  const frames = arrivalShot(p.id, layout);
  audio.arrive(); ui.cinema(true); ui.place(p.name, p.line);
  if (!frames || calm) { setTimeout(() => ui.cinema(false), 5200); return; }
  rig.play(frames, 8.5, { cut: false, aperture: 0.3, blendOut: 2.6 }).then(() => { if (!finale.on) ui.cinema(false); });
}

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function groundUnder(e) {
  ray.setFromCamera(ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  for (let t = 0.5, s = 0.4; t < 130; t += s, s *= 1.03) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < Math.max(layout.ground(x, z), WATER)) return { x, z };
  }
  return null;
}

function bindInput() {
  input.on('down', () => { audio.start(); if (intro) intro.tap(); });
  input.on('tap', (e) => {
    if (intro || finale.on) return;
    if (ui.anyOpen) { ui.close(); return; }
    if (rig.shot) { rig.cut(); return; }
    if (garden.open) {
      const i = garden.pick(e.clientX, e.clientY, camera, innerWidth, innerHeight);
      if (i < 0) { picked = -1; return; }
      if (!garden.plots[i] && chosen) { if (garden.plant(i, chosen)) { audio.plant(); picked = i; } refreshSeeds(); } else picked = i;
      return;
    }
    const g = groundUnder(e);
    if (!g) return;
    const a = creatures.near(g.x, g.z);
    if (a) { a.greet(); audio.voice(a.kind, 'curious', 2); const dx = wisp.pos.x - a.pos.x, dz = wisp.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1; if (d > 3) wisp.goal = { x: a.pos.x + (dx / d) * 2.2, z: a.pos.z + (dz / d) * 2.2 }; return; }
    if (!wisp.flight) wisp.goal = g;
    sparks.burst(new THREE.Vector3(g.x, Math.max(layout.ground(g.x, g.z), WATER) + 0.15, g.z), magic.tint, 14, 1, 0.07);
  });
  input.on('key', (e) => {
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (intro) { if (e.code === 'Escape') intro.skip(); else if (e.code === 'Space' || e.code === 'Enter') { if (!e.target.closest?.('button')) { audio.start(); intro.tap(); } } return; }
    if (finale.on) { if (e.code === 'Escape' && finale.ending) finale.leave(); return; }
    if (rig.shot && !e.target.closest?.('button')) rig.cut();
    if (n) cast(+n[1] - 1, true);
    else if (e.code === 'Escape') { if (garden.open) openGarden(false); else ui.close(); } else if (e.code === 'KeyG') openGarden(!garden.open); else if (e.code === 'KeyM') ui.toggle('map');
  });
  input.on('keyup', (e) => { const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (n) cast(+n[1] - 1, false); });
  input.on('blur', () => { magic.stop(); ui.casting(-1); });
}

function guide(cur) {
  if (garden.open) {
    const p = picked >= 0 && garden.plots[picked];
    if (p) { const g = grown(p, Date.now()); ui.bed({ i: picked, name: SEEDS.find((s) => s.id === p.kind).name, stage: `${stage(g)}. ${g < 1 ? 'Hold Growth or Water to help it along.' : 'It will stay as long as you like.'}`, g }); } else ui.bed({ text: chosen ? 'Tap an empty bed to plant.' : 'Choose a seed, then tap an empty bed. Tap a plant to see how it is doing.' });
    ui.want(-1); return;
  }
  if (rig.shot || ui.anyOpen) { ui.hint(null); ui.want(-1); return; }
  if (cur) {
    const i = MAGICS.findIndex((m) => m.id === cur.need), why = { water: 'The ground here has dried out.', growth: 'Nothing has the strength to grow here.', light: 'Something dark is sitting on this place.', wind: 'Ash is smothering everything.' }[cur.need];
    ui.hint(`<b>${cur.w.title}</b>${why} Hold ${MAGICS[i].name}.`); ui.want(i, cur.w.progress - cur.step); lesson = 3; return;
  }
  ui.want(-1);
  if (lesson === 0) { ui.hint(touch ? 'Drag to look around. Tap the ground to glide there.' : 'Drag, or use the arrow keys, to look around. Click the ground, or use W A S D, to glide.'); if (moved > 7) lesson = 1; } else if (lesson === 1) ui.hint(touch ? 'Press and hold one of the four pods to use magic.' : 'Hold one of the four pods, or keys 1 to 4, to use magic.');
  else if (lesson === 2) { const n = wounds.nearest(wisp.pos.x, wisp.pos.z); ui.hint(n ? 'Threads of light mark places that are hurt. Follow the nearest one.' : null); } else ui.hint(null);
}

let last = 0, slow = 0, tick = 0, blind = false; // blind: tests step the world without drawing
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  if (!document.hidden && !params.has('fixed')) governor.tick((now - last) / 1000 || 0.016);
  last = now;
  frame(dt);
}

function frame(dt) {
  time += dt; U.uTime.value = time;
  const p = wisp.pos;

  // season wave
  if (wave) {
    wave.r += dt * (queued != null ? 90 : 14 + wave.r * 0.28);
    U.uWave.value.z = wave.r;
    if (wave.r > 285) { wave = null; U.uSeasonA.value.copy(U.uSeasonB.value); U.uWave.value.z = 999; if (queued != null) { const q = queued; queued = null; if (q !== seasonIndex) setSeason(q); } }
  }
  oneHot(TARGET, seasonIndex);
  season.lerp(TARGET, 1 - Math.exp(-0.75 * dt));

  // wind
  const base = season.x * 0.42 + season.y * 0.34 + season.z * 0.72 + season.w * 0.5;
  wind.now = damp(wind.now, base * (0.75 + 0.45 * Math.sin(time * 0.13) + 0.2 * Math.sin(time * 0.37)) + wind.boost, 1.2, dt);
  const wa = 0.65 + Math.sin(time * 0.031) * 0.7;
  U.uWind.value.set(Math.cos(wa), Math.sin(wa), Math.max(0.05, wind.now), U.uWind.value.w + dt * (0.6 + wind.now * 1.7));

  const idle = input.idle();
  input.keyLook(dt);
  const look = input.drain();
  const busy = intro || finale.on;
  if (!busy) {
    wisp.update(dt, garden.open || rig.shot ? { x: 0, y: 0 } : input.axis(), rig.yaw, magic.tint);
    moved += wisp.speed * dt;
    magic.update(dt, wisp, wind);
    wounds.update(dt, time, wisp, magic, smooth(120, 300, U.uReveal.value));
    // arrivals
    if (!wisp.flight) { const at = PLACES.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r * 0.8); if (at && at.id !== here) arrive(at); else if (!at && here && Math.hypot(place(here).x - p.x, place(here).z - p.z) > place(here).r * 1.15) here = null; }
    slow += dt;
    if (slow > 0.12) { slow = 0; guide(wounds.current); }
  } else { wisp.update(dt, { x: 0, y: 0 }, 0, magic.rest); if (finale.on) magic.update(dt, wisp, wind); }
  if (lastIdle > 26 !== idle > 26) ui.idle(idle > 26 && !garden.open && !busy && !ui.anyOpen);
  if (idle < 1 && ui.isIdle) ui.idle(false);
  lastIdle = idle;

  // who parts the grass: you, your fading wake, then the animals
  const act = U.uActors.value;
  act[0].set(p.x, p.y - 1, p.z, wisp.group.visible ? 1.55 : 0);
  trail.forEach((t, i) => { const k = 1 - Math.exp(-dt * (2.4 - i * 0.7)); if (t.y < -50) t.set(p.x, p.y - 1, p.z, 1); t.x += (p.x - t.x) * k; t.y += (p.y - 1 - t.y) * k; t.z += (p.z - t.z) * k; t.w = 1.25 - i * 0.28; act[i + 1].copy(t); });
  creatures.actors(act, p, 4);

  if (intro) intro.update(dt, time);
  finale.update(dt, post.main.height);
  if (!intro?.owns) rig.update(dt, p, busy || rig.shot ? null : look, busy ? 0 : idle, garden.open ? GARDEN_VIEW : null);
  const cp = camera.position;

  sky.cave = damp(sky.cave, insideCavern(cp.x, cp.z) * smooth(16, 10, cp.y), 2.4, dt);
  FOCUS.copy(cp).lerp(rig.look, 0.55); if (intro?.owns) FOCUS.set(0, layout.ground(0, 0), 0);
  FOCUS.y = clamp(FOCUS.y, -1, 16);
  sky.update(dt, season, FOCUS, U.uReveal.value);
  U.uFog.value.y = clamp(layout.ground(p.x, p.z) - 0.5, -1, 10);
  places.update(time, season.w);
  places.caveLight.intensity = 90 * smooth(60, 30, Math.hypot(cp.x - place('caverns').x, cp.z - place('caverns').z));
  state.update(dt);
  if (!intro) { finder.update(time, wisp, !finale.on); garden.update(dt, time, wisp, magic); }
  creatures.update(dt, { wisp: busy ? NOBODY : wisp, season, night: U.uNight.value, cam: cp, t: time, voice: (k, m, d) => audio.voice(k, m, d), befriend: (a) => { save.friends++; audio.seed(); sparks.burst(TMP.copy(a.pos).setY(a.pos.y + 1), FOND, 40, 1.4, 0.09); ui.toast({ fenlop: 'A fenlop has decided to walk with you.', puffkin: 'A puffkin has decided to follow you.', glimmoth: 'A glimmoth likes your light.' }[a.kind]); store.save(); } });
  if ((tick++ & 7) === 0) cullFlora(cp);
  particleClock.update(dt, post.main.height);
  sparks.flush();
  grass.setCenter(cp.x + (rig.look.x - cp.x) * 0.9, cp.z + (rig.look.z - cp.z) * 0.9);

  if (!intro?.owns) { post.look.focus = rig.focus; post.look.aperture = rig.aperture; }
  post.look.warmth = season.z * 0.5 + season.y * 0.2 - season.w * 0.5;
  post.look.exposure = damp(post.look.exposure, 1 + sky.cave * 0.35 + U.uNight.value * 0.16 + layout.woods(cp.x, cp.z) * 0.42, 1.2, dt); // eyes adjust under the trees
  post.look.rays = damp(post.look.rays, 0.52 - U.uNight.value * 0.16, 2, dt);

  const river = lineDistance(riverLine, p.x, p.z), falls = Math.hypot(p.x - place('falls').x, p.z - place('falls').z);
  audio.update(dt, { season, night: U.uNight.value, cave: insideCavern(p.x, p.z), wind: wind.now, water: Math.max(smooth(22, 4, river) * 0.35, smooth(52, 12, falls)), magic: magic.mix, music: !intro && !finale.on });

  if (blind) return;
  post.look.ao = governor.scale > 0.62; // struggling machines drop contact shade first
  renderer.info.reset();
  // The mirror is only drawn when water can be in view.
  const wet = Math.min(lineDistance(riverLine, cp.x, cp.z), Math.hypot(cp.x - place('falls').x, cp.z - place('falls').z) - 18, Math.hypot(cp.x - place('caverns').x - 8, cp.z - place('caverns').z + 6) - 4);
  if (level === 'high' || tick % 2 === 0) mirror.render(scene, camera, wet < 34 + Math.max(0, cp.y) * 1.5 && U.uReveal.value > 60 && governor.scale > 0.7);
  if (level === 'high' || tick % 2 === 1 || tick < 4) renderer.shadowMap.needsUpdate = true;
  post.render(scene, camera, time);
}
const TARGET = new THREE.Vector4(), FOCUS = new THREE.Vector3(), TMP = new THREE.Vector3(), FOND = new THREE.Color('#ffb3c9');
const NOBODY = { pos: new THREE.Vector3(0, -50, 999), speed: 9 };
const GARDEN_VIEW = { x: GARDEN.x, z: GARDEN.z, y: 1.15 };

boot().catch((e) => { console.error(e); ui.fail('The forest could not be loaded. Check your connection and reload the page.'); });
