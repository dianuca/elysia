import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { U } from './shared.js';

const base = import.meta.env.BASE_URL;

export async function loadAssets(onProgress) {
  const files = ['trees', 'plants', 'props', 'fenlop', 'puffkin', 'glimmoth', 'veilray'];
  const maps = { uPaint: 'paint', uMatter: 'matter', uFoliage: 'foliage', uBits: 'bits', uDetail: 'detail' };
  let done = 0;
  const total = files.length + Object.keys(maps).length;
  const tick = (x) => { onProgress?.(++done / total); return x; };
  const gltf = new GLTFLoader(), tex = new THREE.TextureLoader();
  const textures = Object.entries(maps).map(async ([u, f]) => {
    const t = await tex.loadAsync(`${base}textures/${f}.webp`);
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (u === 'uFoliage' || u === 'uBits') t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    U[u].value = tick(t);
  });
  const loaded = await Promise.all(files.map((f) => gltf.loadAsync(`${base}models/${f}.glb`).then(tick)));
  await Promise.all(textures);
  const geo = {};
  loaded.slice(0, 3).forEach((g) => g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const q = o.geometry;
    q.setAttribute('aData', q.attributes._data);
    q.setAttribute('aCenter', q.attributes._center);
    q.deleteAttribute('_data'); q.deleteAttribute('_center');
    geo[o.name] = q;
  }));
  const creatures = {};
  loaded.slice(3).forEach((g, i) => { creatures[files[i + 3]] = g; });
  return { geo, creatures };
}
