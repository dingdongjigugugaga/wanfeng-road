import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { mergeGeometries };

/** Deterministic PRNG (mulberry32). */
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const f = mulberry32(seed);
  const rng = () => f();
  rng.range = (a, b) => a + (b - a) * f();
  rng.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  rng.pick = (arr) => arr[Math.floor(f() * arr.length) % arr.length];
  rng.chance = (p) => f() < p;
  rng.sign = () => (f() < 0.5 ? -1 : 1);
  return rng;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

let MAX_ANISO = 8;
export function setMaxAnisotropy(v) {
  MAX_ANISO = Math.max(1, Math.min(16, v || 1));
}
export function getMaxAnisotropy() {
  return MAX_ANISO;
}

/** Create a canvas-backed texture using a 2D draw callback. */
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? MAX_ANISO;
  const wrap = opts.wrap !== false;
  if (wrap) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  if (opts.offset) tex.offset.set(opts.offset[0], opts.offset[1]);
  tex.needsUpdate = true;
  return tex;
}

/** Clone a texture and give it its own repeat / offset. */
export function tiled(tex, rx, ry, ox = 0, oy = 0) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.offset.set(ox, oy);
  t.needsUpdate = true;
  return t;
}

const _unit = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cylLow: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  taper: new THREE.CylinderGeometry(0.34, 0.5, 1, 10),
  taperLow: new THREE.CylinderGeometry(0.36, 0.5, 1, 7),
  sphere: new THREE.SphereGeometry(0.5, 10, 8),
};

/**
 * Collects transforms for one material + primitive and turns them into a single
 * InstancedMesh. Keeps draw calls low for railings, window frames, beams, poles...
 */
export class Batch {
  constructor(material, { geometry = 'box', cast = true, receive = true, name = '' } = {}) {
    this.material = material;
    this.geometry = typeof geometry === 'string' ? _unit[geometry] : geometry;
    this.cast = cast;
    this.receive = receive;
    this.name = name;
    this.matrices = [];
    this.colors = [];
    this.hasColor = false;
  }

  _push(matrix, color = null) {
    this.matrices.push(matrix.clone());
    if (color) this.hasColor = true;
    this.colors.push(color == null ? null : new THREE.Color(color));
  }

  _compose(x, y, z, rx, ry, rz, sx, sy, sz, color) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    this._push(m, color);
  }

  box(w, h, d, x, y, z, { rx = 0, ry = 0, rz = 0, color = null } = {}) {
    this._compose(x, y, z, rx, ry, rz, w, h, d, color);
  }

  cyl(d, h, x, y, z, { rx = 0, ry = 0, rz = 0, color = null } = {}) {
    this._compose(x, y, z, rx, ry, rz, d, h, d, color);
  }

  sphere(d, x, y, z, { sx = 1, sy = 1, sz = 1, color = null } = {}) {
    this._compose(x, y, z, 0, 0, 0, d * sx, d * sy, d * sz, color);
  }

  /** Beam along local Y from point a to point b. Works for box or cylinder geometry. */
  beam(a, b, thick, { color = null, thick2 = null } = {}) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.multiplyScalar(1 / len);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(thick, len, thick2 ?? thick));
    this._push(m, color);
  }

  build(parent) {
    if (!this.matrices.length) return null;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.matrices.length);
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < this.matrices.length; i++) {
      mesh.setMatrixAt(i, this.matrices[i]);
      if (this.hasColor) mesh.setColorAt(i, this.colors[i] || white);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = this.cast;
    mesh.receiveShadow = this.receive;
    mesh.frustumCulled = false;
    mesh.name = this.name || 'batch';
    mesh.computeBoundingSphere?.();
    parent.add(mesh);
    return mesh;
  }
}

/** Compose a Matrix4 from position / euler / scale. */
export function composeMatrix(x, y, z, rx, ry, rz, sx, sy, sz) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

/** Set castShadow / receiveShadow recursively. */
export function shadow(obj, cast = true, receive = true) {
  obj.traverse((o) => {
    if (o.isMesh || o.isInstancedMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
  return obj;
}
