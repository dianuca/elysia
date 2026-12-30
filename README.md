# ELYSIA

A living enchanted forest in the browser. A single seed falls into darkness; you wake it, walk the forest it grows, mend what is hurt, change the seasons and keep a garden there.

![The opening](docs/opening.jpg)

| | |
|---|---|
| ![The Floating Waterfalls](docs/waterfalls.jpg) | ![The Crystal Caverns](docs/caverns.jpg) |
| ![Winter night](docs/winter-night.jpg) | ![The Ancient Sanctuary in autumn](docs/autumn-sanctuary.jpg) |
| ![Your garden](docs/garden.jpg) | ![The finale](docs/finale.jpg) |

**Live:** https://dianuca.github.io/elysia/

## Run it

Needs Node 20.19 or newer.

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # static site in dist/, works from any folder or host
npm test
```

Every push to `main` is built, tested and published by `.github/workflows/pages.yml`. In the repository settings, Pages must use **GitHub Actions** as its source; publishing the branch directly serves unbuilt source and shows a blank page.

## Controls

| Action | Mouse and keyboard | Touch |
|---|---|---|
| Look around | Drag, arrow keys, or Q and E | Drag |
| Move | Click the ground, or W A S D (Shift to hurry) | Tap the ground |
| Closer, further | Scroll, or + and - | Pinch |
| Magic | Hold a pod, or keys 1 to 4 | Hold a pod |
| Places, garden | M, G | Menu |

Move slowly near animals and they come to look at you. Stay a while and one may follow you.

## What is in it

- **Six connected places**: Awakening Meadow, Whispering Woods, Crystal Caverns, Floating Waterfalls, Ancient Sanctuary, Celestial Garden. Each has its own establishing shot the first time you arrive.
- **Four magics**: Growth, Light, Water, Wind. They cross-fade into each other and paint into the ground, so every blade of grass knows what happened there.
- **Twelve wounds** to mend. Each asks for one or two magics in order. Mending all twelve unlocks the finale.
- **Four seasons** that sweep outward from where you stand and change foliage, flowers, ice, sky, animals, sound and particles.
- **A garden** with thirteen beds, six plants and four arrangements. Plants grow in real time, also while the page is closed.
- **Hidden paths** that only Light reveals.

Everything is saved in the browser's local storage. Nothing is sent anywhere.

## How it works

| Part | Where |
|---|---|
| Map, places, wounds, seeds, tuning | `src/config.js` |
| Terrain, rivers, paths as pure functions | `src/world/layout.js` |
| Shared uniforms and GLSL: wind, season wave, magic, fog | `src/core/shared.js` |
| The forest's memory: 128×128 texture of health, growth, light, wetness | `src/world/statemap.js` |
| Camera-following GPU grass | `src/world/grass.js` |
| Foliage, bark, flower, stone and crystal shaders | `src/world/materials.js` |
| Procedural planting, instanced by sector | `src/world/flora.js` |
| Pollen, spores, fireflies, leaves, snow, mist | `src/world/particles.js` |
| Animal behaviour | `src/life/creatures.js` |
| Opening, camera, finale | `src/cinema/` |
| Mirror images on water | `src/core/reflection.js` |
| Baked tree shade for the distance | `src/world/canopy.js` |
| Contact shade, bloom, sun rays, depth of field, sharpening, grade | `src/core/post.js` |
| Synthesised sound and score | `src/audio/audio.js` |

### Models and textures

All 3D models are built by scripts in `blender/` and all textures are painted, stroke by stroke, by `tools/paint_textures.py`. The results are committed, so you only need this to change them:

```sh
pip install bpy numpy scipy pillow   # Blender as a Python module
npm run models
npm run textures
```

To edit a model by hand, import its `.glb` from `public/models/` into Blender and export over it. Keep the `_DATA` and `_CENTER` vertex attributes: the shaders use them for wind, glow and growth.

### Performance

Quality is chosen from the graphics chip and can be changed in Settings. High has 210,000 blades of grass, 4K shadows and full reflections; Medium takes turns between shadows and reflections; Low drops reflections and contact shade. While running, resolution and grass density adjust to the frame rate.

Useful URL options: `?q=low|medium|high`, `?skip` (no opening), `?at=falls` (start at a place), `?debug` (exposes `window.elysia`).
