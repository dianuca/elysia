// True mirror images on the water: the big shapes of the world are drawn a
// second time from beneath the surface into a small buffer.
import * as THREE from 'three';
import { WATER } from '../config.js';
import { U } from './shared.js';

export const REFLECTED = 1; // layer of things worth reflecting

const normal = new THREE.Vector3(0, 1, 0), point = new THREE.Vector3(0, WATER, 0);
const view = new THREE.Vector3(), target = new THREE.Vector3(), rot = new THREE.Matrix4(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();

export class Reflection {
  constructor(renderer, scale) {
    this.r = renderer; this.scale = scale; this.on = scale > 0;
    if (!this.on) return;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(REFLECTED);
    U.uRefl.value = this.rt.texture;
  }
  setSize(w, h) { this.rt?.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale))); }

  render(scene, camera, wanted) {
    if (!this.on || !wanted || camera.position.y < WATER + 0.1) { U.uReflOn.value = 0; return; }
    const { cam, r } = this;
    camera.updateMatrixWorld();
    view.subVectors(point, camera.position).reflect(normal).negate().add(point);
    rot.extractRotation(camera.matrixWorld);
    target.set(0, 0, -1).applyMatrix4(rot).add(camera.position);
    target.subVectors(point, target).reflect(normal).negate().add(point);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    cam.lookAt(target);
    cam.near = camera.near; cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    U.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // Skew the near plane onto the water so nothing beneath it leaks in.
    plane.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam); // reuses the last shadow map
    U.uReflOn.value = 1;
  }
}
