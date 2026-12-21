import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeBark, makeWhitewash } from './textures.js';

// Blender-built hero assets, embedded by esbuild's binary loader (see build.mjs).
// Each GLB only carries geometry + material names (M_xxx); Three.js swaps in PBR materials by name.
import lampGlb from './assets/models/street_lamp.glb';
import railingGlb from './assets/models/railing.glb';
import benchGlb from './assets/models/bench.glb';
import treeGlb from './assets/models/camphor_tree.glb';
import acGlb from './assets/models/ac_unit.glb';
import bikeGlb from './assets/models/bike_frame.glb';
import stoolGlb from './assets/models/stool.glb';
import tableGlb from './assets/models/snack_table.glb';
import steamerGlb from './assets/models/steamer_stack.glb';
import binGlb from './assets/models/trash_bin.glb';
import bollardGlb from './assets/models/stone_bollard.glb';
import planterGlb from './assets/models/planter.glb';
import postboxGlb from './assets/models/postbox.glb';
import hydrantGlb from './assets/models/hydrant.glb';
import scooterGlb from './assets/models/scooter.glb';
import vendingGlb from './assets/models/vending_machine.glb';
import catGlb from './assets/models/cat.glb';

const SOURCES = {
  lamp: lampGlb,
  railing: railingGlb,
  bench: benchGlb,
  tree: treeGlb,
  ac: acGlb,
  bike: bikeGlb,
  stool: stoolGlb,
  table: tableGlb,
  steamer: steamerGlb,
  bin: binGlb,
  bollard: bollardGlb,
  planter: planterGlb,
  postbox: postboxGlb,
  hydrant: hydrantGlb,
  scooter: scooterGlb,
  vending: vendingGlb,
  cat: catGlb,
};

const TAU = Math.PI * 2;
const assets = new Map();
const materials = new Map();
let ready = false;

function std(color, roughness, metalness, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/** PBR look-dev for the hero assets, keyed by the Blender material name. */
function heroMaterial(name) {
  if (materials.has(name)) return materials.get(name);
  let m;
  switch (name) {
    case 'M_iron':
      m = std('#27352f', 0.46, 0.62);
      break;
    case 'M_iron_dark':
      m = std('#1b1d26', 0.5, 0.6);
      break;
    case 'M_brass':
      m = std('#c9974a', 0.3, 0.9);
      break;
    case 'M_wood':
      m = std('#8a5a3a', 0.72, 0.0);
      break;
    case 'M_wood_light':
      m = std('#b98c5e', 0.66, 0.0);
      break;
    case 'M_wood_dark':
      m = std('#4b2e21', 0.78, 0.0);
      break;
    case 'M_bamboo':
      m = std('#b58449', 0.68, 0.0);
      break;
    case 'M_bamboo_dark':
      m = std('#6e4b27', 0.74, 0.0);
      break;
    case 'M_bark': {
      const bark = makeBark(606);
      m = new THREE.MeshStandardMaterial({ map: bark, color: '#f2ded2', roughness: 0.9, metalness: 0 });
      break;
    }
    case 'M_bark_white': {
      const wash = makeWhitewash(909);
      m = new THREE.MeshStandardMaterial({ map: wash, color: '#f6efe6', roughness: 0.92, metalness: 0 });
      break;
    }
    case 'M_emit_warm':
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe6c2').multiplyScalar(2.7) });
      break;
    case 'M_emit_globe':
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a8').multiplyScalar(2.2) });
      break;
    case 'M_ac_body':
      m = std('#c4bcc2', 0.5, 0.25);
      break;
    case 'M_ac_dark':
      m = std('#23202c', 0.6, 0.2);
      break;
    case 'M_grille':
      m = std('#5b5666', 0.42, 0.55);
      break;
    case 'M_chrome':
      m = std('#cfd2dc', 0.18, 0.95);
      break;
    case 'M_rubber':
      m = std('#141218', 0.92, 0.0);
      break;
    case 'M_leather':
      m = std('#6b3d24', 0.55, 0.0);
      break;
    case 'M_bike_frame':
      m = std('#173c35', 0.38, 0.55);
      break;
    case 'M_stone':
      m = std('#b9aec8', 0.88, 0.0);
      break;
    case 'M_stone_trim':
      m = std('#d2c8dd', 0.82, 0.0);
      break;
    case 'M_ceramic':
      m = std('#f1ebe2', 0.25, 0.0);
      break;
    case 'M_red':
      m = std('#a3342a', 0.55, 0.0);
      break;
    case 'M_post_green':
      m = std('#1f6b4a', 0.42, 0.35);
      break;
    case 'M_hydrant':
      m = std('#b32a22', 0.42, 0.35);
      break;
    case 'M_scooter':
      m = std('#bcd8c8', 0.38, 0.25);
      break;
    case 'M_scooter_trim':
      m = std('#2b3a40', 0.46, 0.4);
      break;
    case 'M_hedge':
      m = std('#2c5a34', 0.92, 0.0);
      break;
    case 'M_soil':
      m = std('#2a1e1c', 1.0, 0.0);
      break;
    case 'M_bloom':
      m = std('#e88aa8', 0.7, 0.0);
      break;
    case 'M_vend_body':
      m = std('#c9d2dc', 0.38, 0.3);
      break;
    case 'M_vend_glow':
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color('#cfeaff').multiplyScalar(1.9) });
      break;
    case 'M_vend_dark':
      m = std('#1b1f2a', 0.5, 0.4);
      break;
    case 'M_fur':
      m = std('#3a3230', 0.95, 0.0);
      break;
    case 'M_fur_light':
      m = std('#d9cdbb', 0.92, 0.0);
      break;
    case 'M_cat_eye':
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe27a').multiplyScalar(1.5) });
      break;
    default:
      m = std('#999999', 0.7, 0.1);
  }
  m.name = 'hero:' + name;
  materials.set(name, m);
  return m;
}

/** Generate simple cylindrical UVs so the bark texture can wrap the trunk and limbs. */
function addCylindricalUV(geo) {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    uv[i * 2] = (Math.atan2(z, x) / TAU + 0.5) * 1.7;
    uv[i * 2 + 1] = y * 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Parse every embedded GLB once (before world creation). Never throws: failures fall back to procedural props. */
export async function initHeroes() {
  const loader = new GLTFLoader();
  const jobs = Object.entries(SOURCES).map(async ([key, bytes]) => {
    try {
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const gltf = await loader.parseAsync(buf, '');
      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        // drop attributes we don't use (GLB carries no UVs) to keep GPU memory lean
        for (const k of Object.keys(g.attributes)) {
          if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
        }
        const matName = o.material && o.material.name ? o.material.name : '';
        if (key === 'tree' && (matName === 'M_bark' || matName === 'M_bark_white')) addCylindricalUV(g);
        g.computeBoundingSphere();
        parts.push({ materialName: matName, geometry: g });
        o.geometry.dispose();
      });
      assets.set(key, parts);
    } catch (err) {
      console.warn('[heroes] failed to parse ' + key, err);
    }
  });
  await Promise.all(jobs);
  ready = assets.size > 0;
  return assets.size;
}

export function hasHero(key) {
  return ready && assets.has(key);
}

function toMatrix(p) {
  if (p.isMatrix4) return p;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ'));
  const s = p.s ?? 1;
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0), q, new THREE.Vector3(s, p.sy ?? s, s));
}

/**
 * Create one InstancedMesh per material of a hero asset.
 * placements: [{ x, y, z, rx, ry, rz, s }] or Matrix4[]
 */
export function heroInstances(key, placements, { name, cast = true, receive = true } = {}) {
  const parts = assets.get(key);
  if (!parts || !placements.length) return null;
  const group = new THREE.Group();
  group.name = name || 'hero-' + key;
  const mats = placements.map(toMatrix);
  for (const part of parts) {
    const mat = heroMaterial(part.materialName);
    const mesh = new THREE.InstancedMesh(part.geometry, mat, mats.length);
    for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
    mesh.instanceMatrix.needsUpdate = true;
    const emissive = mat.isMeshBasicMaterial;
    mesh.castShadow = cast && !emissive;
    mesh.receiveShadow = receive && !emissive;
    mesh.frustumCulled = false;
    mesh.name = `${group.name}:${part.materialName}`;
    group.add(mesh);
  }
  return group;
}

/**
 * Create a single movable hero object (Group of meshes sharing the parsed geometry).
 * Used for rideable bikes, pettable cats and other interactive props.
 * `tints` maps a Blender material name to a replacement base colour (materials are cloned).
 */
export function heroObject(key, { name, cast = true, receive = true, tints = null } = {}) {
  const parts = assets.get(key);
  if (!parts) return null;
  const group = new THREE.Group();
  group.name = name || 'hero-obj-' + key;
  for (const part of parts) {
    let mat = heroMaterial(part.materialName);
    if (tints && tints[part.materialName]) {
      mat = mat.clone();
      mat.color.set(tints[part.materialName]);
    }
    const mesh = new THREE.Mesh(part.geometry, mat);
    const emissive = mat.isMeshBasicMaterial;
    mesh.castShadow = cast && !emissive;
    mesh.receiveShadow = receive && !emissive;
    mesh.name = `${group.name}:${part.materialName}`;
    group.add(mesh);
  }
  return group;
}

export const HERO_ANCHORS = {
  // local-space anchor points (glTF coords) used for lights / glows
  lampBulb: new THREE.Vector3(-1.62, 4.99, 0),
  lampGlobe: new THREE.Vector3(0.64, 5.22, 0),
};
