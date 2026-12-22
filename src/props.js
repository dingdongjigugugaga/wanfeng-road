import * as THREE from 'three';
import { Batch, makeRng, TAU, clamp, lerp, composeMatrix, mulberry32, mergeGeometries } from './utils.js';
import {
  makeBark,
  makeLeafTexture,
  makeLeafParticleTexture,
  makeHazard,
  makeStreetSign,
  makeStone,
  makeReedTexture,
  makeLilyTexture,
  makeLotusTexture,
  makeVendingDisplay,
} from './textures.js';
import { LAYOUT } from './layout.js';
import { hasHero, heroInstances, heroObject, HERO_ANCHORS } from './heroes.js';
import { makeRideable } from './vehicles.js';

const Y0 = 0.13; // promenade top

function addWireSeg(list, a, b, sag = 0.8, segs = 16) {
  let prev = null;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = [
      lerp(a[0], b[0], t),
      lerp(a[1], b[1], t) - sag * 4 * t * (1 - t),
      lerp(a[2], b[2], t),
    ];
    if (prev) list.push(prev[0], prev[1], prev[2], p[0], p[1], p[2]);
    prev = p;
  }
}

/* ------------------------------------------------------------------ */
/* foliage                                                             */
/* ------------------------------------------------------------------ */

function leafMeshMaterial(tex, timeU, windU) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.74,
    metalness: 0,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.05,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeU;
    shader.uniforms.uWind = windU || { value: 1 };
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        vec3 iOrigin = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
        float ph = iOrigin.x * 0.7 + iOrigin.z * 1.13 + iOrigin.y * 0.9;
        float bend = position.y + 0.5;
        float sway = sin(uTime * 1.05 + ph) * 0.6 + sin(uTime * 2.2 + ph * 1.9) * 0.3 + sin(uTime * 0.47 + ph * 0.37) * 0.45;
        float flutter = sin(uTime * 5.6 + ph * 3.1 + position.y * 4.0) * 0.035;
        transformed.x += sway * 0.055 * bend * uWind + flutter * (0.6 + bend);
        transformed.z += sway * 0.04 * bend * uWind + cos(uTime * 4.8 + ph + position.x * 3.0) * 0.03 * bend;
        transformed.y += sin(uTime * 3.4 + ph * 2.0 + position.x * 2.5) * 0.03;
      #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-leaf-sway-v2';
  return mat;
}

function buildTreesAndShrubs(scene, timeU, assets) {
  const group = new THREE.Group();
  group.name = 'trees';
  scene.add(group);

  const rng = makeRng(2025);
  const leafTints = ['#c6dcae', '#b2cd98', '#d9e4ac', '#efdcaa', '#a6c2a2', '#e2c9a4', '#c0d8c4'];
  const shrubTints = ['#cfe0bc', '#eef2e0', '#bdd3a8', '#dde2b2', '#b6cdc2'];

  const cards = [[], [], []];
  const pushCard = (variant, x, y, z, size, rx, ry, rz, tint) => {
    const m = composeMatrix(x, y, z, rx, ry, rz, size, size, size);
    cards[variant].push({ m, c: new THREE.Color(tint) });
  };

  // --- shared batches ---
  const barkMat = new THREE.MeshStandardMaterial({ map: makeBark(606), roughness: 0.92, color: '#cdbcb8' });
  const bark = new Batch(barkMat, { geometry: 'taper', name: 'tree-bark' });
  const white = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { geometry: 'taper', name: 'tree-whitewash' });
  const soilMat = new THREE.MeshStandardMaterial({ color: '#2a2029', roughness: 1 });
  const border = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }), { geometry: 'box', name: 'tree-pit-border' });

  const colliders = [];
  const useHeroTree = hasHero('tree');
  const treePlacements = [];

  for (let ti = 0; ti < LAYOUT.trees.length; ti++) {
    const t = LAYOUT.trees[ti];
    const tr = makeRng(300 + ti * 37);
    const s = tr.range(0.92, 1.1);
    const x = t.x + tr.range(-0.1, 0.1);
    const z = t.z + tr.range(-0.25, 0.25);
    colliders.push({ x, z, r: 0.52 });

    // soil bed + stone border
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.5), soilMat);
    soil.rotation.x = -Math.PI / 2;
    soil.position.set(x, Y0 + 0.012, z);
    soil.receiveShadow = true;
    group.add(soil);
    border.box(0.14, 0.15, 2.65, x - 1.06, Y0 + 0.075, z, { color: '#8f8498' });
    border.box(0.14, 0.15, 2.65, x + 1.06, Y0 + 0.075, z, { color: '#8f8498' });
    border.box(2.26, 0.15, 0.14, x, Y0 + 0.075, z - 1.31, { color: '#8b8094' });
    border.box(2.26, 0.15, 0.14, x, Y0 + 0.075, z + 1.31, { color: '#8b8094' });
    // iron tree-pit grate ring
    border.box(0.05, 0.03, 1.3, x - 0.62, Y0 + 0.02, z, { color: '#3a3444' });
    border.box(0.05, 0.03, 1.3, x + 0.62, Y0 + 0.02, z, { color: '#3a3444' });
    border.box(1.3, 0.03, 0.05, x, Y0 + 0.02, z - 0.62, { color: '#3a3444' });
    border.box(1.3, 0.03, 0.05, x, Y0 + 0.02, z + 0.62, { color: '#3a3444' });

    const crownY = Y0 + 5.2 * s + tr.range(-0.2, 0.3);

    if (useHeroTree) {
      treePlacements.push({ x, y: Y0, z, ry: tr() * TAU, s });
    } else {
      // trunk: whitewashed base + bark upper
      white.cyl(0.56 * s, 1.32, x, Y0 + 0.66, z, { color: tr.chance(0.5) ? '#e3dbd3' : '#d9d0ca' });
      white.cyl(0.64 * s, 0.16, x, Y0 + 0.08, z, { color: '#cfc6c2' });
      bark.cyl(0.5 * s, 2.75, x + tr.range(-0.04, 0.04), Y0 + 1.32 + 1.37, z + tr.range(-0.04, 0.04), { rx: tr.range(-0.03, 0.03), rz: tr.range(-0.04, 0.04) });

      // main branches reaching into the canopy
      const nB = 5;
      for (let b = 0; b < nB; b++) {
        const ang = (b / nB) * TAU + tr.range(-0.4, 0.4) + ti;
        const r0 = tr.range(1.0, 1.8) * s;
        const yTop = tr.range(0.9, 2.0) * s;
        const a = new THREE.Vector3(x + tr.range(-0.1, 0.1), Y0 + tr.range(3.3, 3.9), z + tr.range(-0.1, 0.1));
        const bpt = new THREE.Vector3(x + Math.cos(ang) * r0, crownY + yTop * 0.45, z + Math.sin(ang) * r0);
        bark.beam(a, bpt, 0.13 * s);
        const end = new THREE.Vector3(x + Math.cos(ang) * r0 * 1.55, crownY + yTop, z + Math.sin(ang) * r0 * 1.55);
        bark.beam(bpt, end, 0.075 * s);
        // one twig
        const tw = new THREE.Vector3(end.x + tr.range(-0.9, 0.9), end.y + tr.range(0.2, 0.8), end.z + tr.range(-0.9, 0.9));
        bark.beam(bpt.clone().lerp(end, tr.range(0.3, 0.6)), tw, 0.045 * s);
      }
    }

    // canopy leaf cards
    const rx = 3.25 * s;
    const ry = 2.0 * s;
    const rz = 3.55 * s;
    const perVariant = 30;
    for (let v = 0; v < 3; v++) {
      for (let k = 0; k < perVariant; k++) {
        // point in ellipsoid, denser towards the shell
        let dx, dy, dz;
        let rr;
        do {
          dx = tr.range(-1, 1);
          dy = tr.range(-1, 1);
          dz = tr.range(-1, 1);
          rr = dx * dx + dy * dy + dz * dz;
        } while (rr > 1 || rr < 0.08);
        const shrink = 0.5 + 0.5 * Math.cbrt(rr);
        const cx = x + dx * rx * shrink;
        const cy = Math.max(Y0 + 3.35, crownY + dy * ry * shrink + 0.25);
        const cz = z + dz * rz * shrink;
        const size = tr.range(1.65, 2.45) * s;
        const spin = tr() * TAU;
        const tilt = tr.range(-1.05, 1.05);
        const roll = tr.range(-0.9, 0.9);
        pushCard(v, cx, cy, cz, size, tilt, spin, roll, tr.pick(leafTints));
      }
    }
    // a few drooping lower sprays that hang over the walkway
    for (let k = 0; k < 8; k++) {
      const v = k % 3;
      const side = k % 2 === 0 ? -1 : 1;
      const cx = x + side * tr.range(1.5, 2.8) * s;
      const cy = Y0 + tr.range(3.5, 4.7);
      const cz = z + tr.range(-2.5, 2.5);
      pushCard(v, cx, cy, cz, tr.range(1.35, 1.95) * s, tr.range(-0.3, 0.3), tr() * TAU, tr.range(-0.4, 0.4), tr.pick(leafTints));
    }
  }

  if (useHeroTree) {
    const heroTrees = heroInstances('tree', treePlacements, { name: 'hero-trees' });
    if (heroTrees) group.add(heroTrees);
  }

  // --- shrubbery along the curb side ---- -----------------------------------
  const shrubRng = makeRng(888);
  for (let z = 13; z > -122; z -= 1.28) {
    const zz = z + shrubRng.range(-0.35, 0.35);
    // leave room around lamp posts
    let nearLamp = false;
    for (const l of LAYOUT.lamps) if (Math.abs(l.z - zz) < 0.95) nearLamp = true;
    if (nearLamp) continue;
    if (shrubRng.chance(0.16)) continue;
    const cx = 1.55 + shrubRng.range(-0.22, 0.34);
    const clumpScale = shrubRng.range(0.95, 1.3);
    const n = shrubRng.int(2, 3);
    for (let k = 0; k < n; k++) {
      const v = shrubRng.int(0, 2);
      pushCard(
        v,
        cx + shrubRng.range(-0.24, 0.24),
        Y0 + 0.02,
        zz + shrubRng.range(-0.5, 0.5),
        clumpScale * shrubRng.range(1.05, 1.5),
        shrubRng.range(-0.14, 0.16),
        shrubRng() * TAU,
        shrubRng.range(-0.2, 0.2),
        shrubRng.pick(shrubTints),
      );
    }
  }
  // occasional clumps on the railing side (not blocking benches)
  for (let i = 0; i < 22; i++) {
    const zz = 12 - i * 6.1 + shrubRng.range(-1.6, 1.6);
    let blocked = false;
    for (const b of LAYOUT.benches) if (Math.abs(b.z - zz) < 2.2) blocked = true;
    if (blocked) continue;
    const cx = 8.45 + shrubRng.range(-0.18, 0.12);
    for (let k = 0; k < 2; k++) {
      pushCard(
        shrubRng.int(0, 2),
        cx + shrubRng.range(-0.15, 0.15),
        Y0 + 0.02,
        zz + shrubRng.range(-0.4, 0.4),
        shrubRng.range(0.95, 1.35),
        shrubRng.range(-0.15, 0.15),
        shrubRng() * TAU,
        shrubRng.range(-0.2, 0.2),
        shrubRng.pick(shrubTints),
      );
    }
  }

  bark.build(group);
  white.build(group);
  border.build(group);

  // --- leaf card instanced meshes with wind shader ---
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  const leafMeshes = [];
  for (let v = 0; v < 3; v++) {
    const tex = makeLeafTexture(v, 11 + v * 7);
    const mat = leafMeshMaterial(tex, timeU, assets && assets.windU);
    const list = cards[v];
    const mesh = new THREE.InstancedMesh(leafGeo, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      mesh.setMatrixAt(i, list[i].m);
      mesh.setColorAt(i, list[i].c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = `foliage-${v}`;
    group.add(mesh);
    leafMeshes.push(mesh);
  }

  return { group, colliders, leafMeshes };
}

/* ------------------------------------------------------------------ */
/* railing, benches                                                    */
/* ------------------------------------------------------------------ */

function buildRailing(scene) {
  const group = new THREE.Group();
  group.name = 'railing';
  scene.add(group);
  const rng = makeRng(1357);
  const stone = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), { geometry: 'box', name: 'railing' });
  const rX = LAYOUT.railingX;
  const zStart = 42.5;
  const zEnd = -127.2;
  const pillarSpan = 11.17;
  const postCols = ['#b9aec4', '#c2b7cc', '#b2a7bd', '#beb3c8'];

  if (hasHero('railing')) {
    // Blender module: carved pillar + turned balusters, 11.17 m toward -Z from its origin
    const placements = [];
    let lastZ = zStart;
    for (let zP = zStart; zP - pillarSpan >= zEnd - 0.01; zP -= pillarSpan) {
      placements.push({ x: rX + 0.04, y: Y0, z: zP });
      lastZ = zP - pillarSpan;
    }
    const hero = heroInstances('railing', placements, { name: 'hero-railing' });
    if (hero) group.add(hero);
    // short tail segment down to zEnd (simple continuation of the stone rails)
    const tailLen = lastZ - zEnd;
    if (tailLen > 0.05) {
      const zc = (lastZ + zEnd) / 2;
      stone.box(0.28, 0.22, tailLen, rX + 0.04, Y0 + 0.11, zc, { color: '#a89db2' });
      stone.box(0.24, 0.10, tailLen, rX + 0.04, Y0 + 1.25, zc, { color: '#c2b7cc' });
      stone.box(0.11, 0.06, tailLen, rX + 0.04, Y0 + 0.955, zc, { color: '#b1a6bb' });
      stone.box(0.15, 0.085, tailLen, rX + 0.04, Y0 + 0.34, zc, { color: '#aea3b8' });
      for (let z = lastZ - 0.24; z > zEnd + 0.05; z -= 0.34) {
        stone.cyl(0.075, 0.55, rX + 0.04, Y0 + 0.65, z, { color: '#b9aec4', seg: 8 });
      }
      stone.box(0.30, 1.32, 0.30, rX + 0.04, Y0 + 0.68, zEnd, { color: '#b9aec4' });
      stone.box(0.38, 0.10, 0.38, rX + 0.04, Y0 + 1.38, zEnd, { color: '#cabfd4' });
    }
    stone.build(group);
    return group;
  }

  // procedural fallback
  for (let z = zStart - 0.2; z > zEnd; z -= 0.34) {
    stone.box(0.04, 0.58, 0.04, rX, Y0 + 0.66, z, { color: '#a99eb4' });
  }
  for (let zP = zStart; zP >= zEnd - 0.01; zP -= pillarSpan) {
    stone.box(0.48, 1.42, 0.48, rX + 0.04, Y0 + 0.71, zP, { color: tr(rng, postCols) });
    stone.box(0.64, 0.14, 0.64, rX + 0.04, Y0 + 1.48, zP, { color: '#c9bfd3' });
    stone.box(0.54, 0.1, 0.54, rX + 0.04, Y0 + 0.05, zP, { color: '#b3a8bd' });
    stone.sphere(0.22, rX + 0.04, Y0 + 1.66, zP, { sy: 1.25, color: '#d2c8dc' });
  }
  const segs = Math.ceil((zStart - zEnd) / 2.7);
  for (let i = 0; i < segs; i++) {
    const za = zStart - (i * (zStart - zEnd)) / segs;
    const zb = zStart - ((i + 1) * (zStart - zEnd)) / segs;
    const len = za - zb;
    const zc = (za + zb) / 2;
    stone.box(0.22, 0.11, len, rX, Y0 + 1.3, zc, { color: tr(rng, postCols) });
    stone.box(0.11, 0.07, len, rX, Y0 + 0.98, zc, { color: '#b1a6bb' });
    stone.box(0.14, 0.09, len, rX, Y0 + 0.37, zc, { color: '#aea3b8' });
    stone.box(0.2, 0.26, len, rX, Y0 + 0.13, zc, { color: '#a89db2' });
    stone.box(0.24, 1.18, 0.24, rX, Y0 + 0.71, za, { color: '#bfb4c9' });
    stone.box(0.32, 0.08, 0.32, rX, Y0 + 1.33, za, { color: '#cabfd4' });
  }
  stone.build(group);
  return group;
}

function tr(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function buildBenches(scene) {
  const group = new THREE.Group();
  group.name = 'benches';
  scene.add(group);
  const wood = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 }), { geometry: 'box', name: 'bench-wood' });
  const iron = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.45 }), { geometry: 'box', name: 'bench-iron' });
  const rng = makeRng(2468);
  const woods = ['#7f5f49', '#775744', '#876652', '#6d5040'];
  const boxes = [];
  for (const b of LAYOUT.benches) {
    boxes.push({ xMin: b.x - 0.5, xMax: b.x + 0.42, zMin: b.z - 1.02, zMax: b.z + 1.02 });
  }

  if (hasHero('bench')) {
    // Blender bench: cast-iron scroll frames + five slatted seat + four back slats, origin at ground center
    const hero = heroInstances('bench', LAYOUT.benches.map((b) => ({ x: b.x, y: Y0, z: b.z })), { name: 'hero-benches' });
    if (hero) group.add(hero);
    return { group, boxes };
  }

  for (const b of LAYOUT.benches) {
    const x = b.x;
    const z = b.z;
    const seatY = Y0 + 0.46;
    const wc = () => tr(rng, woods);
    // seat slats (length along Z)
    for (let i = 0; i < 4; i++) {
      wood.box(0.115, 0.045, 1.78, x - 0.22 + i * 0.14, seatY, z, { color: wc() });
    }
    // backrest slats leaning slightly
    for (let i = 0; i < 3; i++) {
      wood.box(0.045, 0.115, 1.78, x - 0.34 - i * 0.028, seatY + 0.22 + i * 0.155, z, { rz: -0.2, color: wc() });
    }
    // iron frames at both ends
    for (const dz of [-0.78, 0.78]) {
      const zz = z + dz;
      iron.box(0.05, 0.47, 0.055, x + 0.22, Y0 + 0.235, zz, { color: '#2a2530' });
      iron.box(0.05, 0.47, 0.055, x - 0.2, Y0 + 0.235, zz, { color: '#2a2530' });
      iron.box(0.56, 0.05, 0.055, x + 0.01, Y0 + 0.03, zz, { color: '#2a2530' });
      iron.box(0.5, 0.05, 0.05, x + 0.01, seatY - 0.045, zz, { color: '#262129' });
      // back support
      iron.beam(new THREE.Vector3(x - 0.24, Y0 + 0.02, zz), new THREE.Vector3(x - 0.4, seatY + 0.58, zz), 0.055, { color: '#2a2530' });
      // armrest support + armrest
      iron.box(0.05, 0.36, 0.05, x + 0.23, seatY + 0.2, zz, { color: '#2a2530' });
      wood.box(0.52, 0.045, 0.075, x - 0.02, seatY + 0.39, zz, { color: '#6f523f' });
    }
    // cross stretcher
    iron.box(0.045, 0.045, 1.56, x + 0.01, Y0 + 0.2, z, { color: '#262129' });
  }
  wood.build(group);
  iron.build(group);
  return { group, boxes };
}

/* ------------------------------------------------------------------ */
/* street lamps                                                        */
/* ------------------------------------------------------------------ */

function buildLamps(scene, assets, timeU) {
  const group = new THREE.Group();
  group.name = 'lamps';
  scene.add(group);

  const dark = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.55 }), { geometry: 'box', name: 'lamp-box' });
  const pole = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.55 }), { geometry: 'taper', name: 'lamp-poles' });
  const cylB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.55 }), { geometry: 'cyl', name: 'lamp-arms' });

  const poleCol = '#25302d';
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe6c2').multiplyScalar(2.6) });
  const globeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a8').multiplyScalar(2.1) });
  const headGeo = new THREE.CylinderGeometry(0.09, 0.36, 0.3, 14, 1, true);
  const headMat = new THREE.MeshStandardMaterial({ color: '#26332d', roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide });
  const bulbGeo = new THREE.SphereGeometry(0.17, 12, 8);
  const globeGeo = new THREE.SphereGeometry(0.22, 14, 10);
  const poolMat = new THREE.MeshBasicMaterial({
    map: assets.poolTex,
    color: '#ffbf8a',
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  const glowMatBase = new THREE.SpriteMaterial({
    map: assets.glowTex,
    color: '#ffd6a6',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const colliders = [];
  const lights = [];
  const useHero = hasHero('lamp');

  if (useHero) {
    const hero = heroInstances('lamp', LAYOUT.lamps.map((l) => ({ x: l.x, y: Y0, z: l.z })), { name: 'hero-lamps' });
    if (hero) group.add(hero);
  }

  for (let i = 0; i < LAYOUT.lamps.length; i++) {
    const l = LAYOUT.lamps[i];
    const x = l.x;
    const z = l.z;
    colliders.push({ x, z, r: 0.36 });
    let hx, hy, gx, gy;

    if (useHero) {
      // anchors of the Blender lantern / globe (see HERO_ANCHORS)
      hx = x + HERO_ANCHORS.lampBulb.x;
      hy = Y0 + HERO_ANCHORS.lampBulb.y;
      gx = x + HERO_ANCHORS.lampGlobe.x;
      gy = Y0 + HERO_ANCHORS.lampGlobe.y;
    } else {
      const topY = Y0 + 5.5;
      // base
      cylB.cyl(0.5, 0.2, x, Y0 + 0.1, z, { color: '#1f2826' });
      pole.cyl(0.36, 0.6, x, Y0 + 0.5, z, { color: poleCol });
      cylB.cyl(0.42, 0.07, x, Y0 + 0.83, z, { color: '#2c3835' });
      // main tall pole
      pole.cyl(0.26, 5.3, x, Y0 + 0.8 + 2.65, z, { color: poleCol });
      cylB.cyl(0.2, 0.12, x, Y0 + 4.35, z, { color: '#2f3b38' });
      cylB.cyl(0.16, 0.1, x, topY - 0.05, z, { color: '#2f3b38' });
      // decorative finial
      pole.cyl(0.15, 0.55, x, topY + 0.22, z, { color: poleCol });

      // curved arm over the road (-X)
      const armPts = [];
      const N = 8;
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        // cubic bezier in (dx, dy) from (0, 0) to (-1.65, -0.32) with arch up
        const p0 = [0, topY - 0.15];
        const p1 = [-0.25, topY + 0.5];
        const p2 = [-1.0, topY + 0.62];
        const p3 = [-1.62, topY + 0.18];
        const mt = 1 - t;
        const dx = mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t * t * t * p3[0];
        const dy = mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t * t * t * p3[1];
        armPts.push(new THREE.Vector3(x + dx, dy, z));
      }
      for (let k = 0; k < N; k++) {
        cylB.beam(armPts[k], armPts[k + 1], 0.105, { color: poleCol });
      }
      // scroll brace under the arm
      cylB.beam(new THREE.Vector3(x, topY - 0.65, z), new THREE.Vector3(x - 0.62, topY + 0.36, z), 0.05, { color: poleCol });

      hx = x - 1.62;
      hy = topY + 0.02;
      // lamp shade + glowing bulb
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(hx, hy, z);
      group.add(head);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 12), headMat);
      cap.position.set(hx, hy + 0.17, z);
      group.add(cap);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(hx, hy - 0.12, z);
      group.add(bulb);

      // small promenade globe on a short arm (+X)
      cylB.beam(new THREE.Vector3(x, Y0 + 4.55, z), new THREE.Vector3(x + 0.62, Y0 + 4.85, z), 0.06, { color: poleCol });
      cylB.beam(new THREE.Vector3(x, Y0 + 4.2, z), new THREE.Vector3(x + 0.34, Y0 + 4.78, z), 0.04, { color: poleCol });
      gx = x + 0.68;
      gy = Y0 + 4.72;
      const globe = new THREE.Mesh(globeGeo, globeMat);
      globe.position.set(gx, gy, z);
      group.add(globe);
      const gcap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 0.1, 10), headMat);
      gcap.position.set(gx, gy + 0.23, z);
      group.add(gcap);
    }

    const glow = new THREE.Sprite(glowMatBase.clone());
    glow.scale.set(2.6, 2.6, 1);
    glow.position.set(hx, hy + (useHero ? 0.02 : -0.08), z);
    group.add(glow);
    const halo = new THREE.Sprite(glowMatBase.clone());
    halo.material.opacity = 0.13;
    halo.scale.set(4.4, 4.4, 1);
    halo.position.set(hx, hy + (useHero ? 0.02 : -0.08), z);
    group.add(halo);

    const gglow = new THREE.Sprite(glowMatBase.clone());
    gglow.material.opacity = 0.46;
    gglow.scale.set(1.4, 1.4, 1);
    gglow.position.set(gx, gy + (useHero ? 0.02 : 0.02), z);
    group.add(gglow);

    // warm light pooling on road + walkway
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(7.8, 10.5, 1);
    pool.position.set(x - 0.7, 0.045, z);
    group.add(pool);
    const pool2 = new THREE.Mesh(poolGeo, poolMat);
    pool2.rotation.x = -Math.PI / 2;
    pool2.material = poolMat.clone();
    pool2.material.opacity = 0.15;
    pool2.scale.set(4.6, 7.4, 1);
    pool2.position.set(x + 1.3, Y0 + 0.018, z);
    group.add(pool2);

    // actual point light
    const light = new THREE.PointLight('#ffd8c0', 10, 20, 2);
    light.position.set(hx + 0.35, hy - (useHero ? 0.05 : 0.3), z);
    group.add(light);
    lights.push(light);
  }

  if (!useHero) {
    dark.build(group);
    pole.build(group);
    cylB.build(group);
  }
  return { group, colliders, lights };
}

/* ------------------------------------------------------------------ */
/* utility poles, wires, transmission pylons                           */
/* ------------------------------------------------------------------ */

function buildPylon(batch, insul, x, z, H, baseHalf, yBase, armSpecs) {
  const levels = 10;
  const topHalf = 0.85;
  const halfAt = (y) => lerp(baseHalf, topHalf, (y - yBase) / H);
  const corners = (y) => {
    const h = halfAt(y);
    return [
      new THREE.Vector3(x - h, y, z - h),
      new THREE.Vector3(x + h, y, z - h),
      new THREE.Vector3(x + h, y, z + h),
      new THREE.Vector3(x - h, y, z + h),
    ];
  };
  const ys = [];
  for (let i = 0; i <= levels; i++) ys.push(yBase + (i / levels) * H);

  // legs
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < levels; i++) {
      const a = corners(ys[i])[c];
      const b = corners(ys[i + 1])[c];
      batch.beam(a, b, 0.24, { color: c % 2 ? '#393348' : '#3f3950' });
    }
  }
  // rings + X braces
  for (let i = 1; i <= levels; i++) {
    const cs = corners(ys[i]);
    for (let c = 0; c < 4; c++) {
      const a = cs[c];
      const b = cs[(c + 1) % 4];
      batch.beam(a, b, 0.11, { color: '#343047' });
      if (i < levels) {
        const ns = corners(ys[i + 1]);
        const a2 = ns[c];
        const b2 = ns[(c + 1) % 4];
        batch.beam(a, b2, 0.085, { color: i % 2 ? '#3a354c' : '#332f44' });
        batch.beam(b, a2, 0.085, { color: i % 2 ? '#332f44' : '#3a354c' });
      }
    }
  }
  // top spike
  const topCs = corners(yBase + H);
  batch.beam(new THREE.Vector3(x, yBase + H, z), new THREE.Vector3(x, yBase + H + 2.6, z), 0.12, { color: '#3a354c' });

  // crossarms with hanging insulator strings; return wire anchors
  const anchors = [];
  const bodyAt = (y) => halfAt(y) * 1.03;
  for (const arm of armSpecs) {
    const y = yBase + H * arm.f;
    const L = arm.len;
    const hb = bodyAt(y);
    // arm chords (slightly V shaped)
    batch.beam(new THREE.Vector3(x - L, y - 0.35, z), new THREE.Vector3(x + L, y - 0.35, z), 0.2, { color: '#3a354c' });
    batch.beam(new THREE.Vector3(x - L, y + 0.55, z), new THREE.Vector3(x + L, y + 0.55, z), 0.16, { color: '#373248' });
    // lattice fill
    const n = 6;
    for (let k = 0; k < n; k++) {
      const xa = lerp(-L, L, k / n);
      const xb = lerp(-L, L, (k + 1) / n);
      batch.beam(new THREE.Vector3(x + xa, y - 0.35, z), new THREE.Vector3(x + xb, y + 0.55, z), 0.07, { color: '#3a354c' });
    }
    // ties back into the tower
    batch.beam(new THREE.Vector3(x - L, y - 0.35, z), new THREE.Vector3(x - hb, y - 2.4, z), 0.13, { color: '#3a354c' });
    batch.beam(new THREE.Vector3(x + L, y - 0.35, z), new THREE.Vector3(x + hb, y - 2.4, z), 0.13, { color: '#3a354c' });
    // anchors + insulator strings at both tips
    for (const side of [-1, 1]) {
      const ax = x + side * (L - 0.35);
      const ay = y - 0.4;
      insul.cyl(0.16, 1.25, ax, ay - 0.62, z, { color: '#b9b2c8' });
      insul.cyl(0.3, 0.14, ax, ay - 0.1, z, { color: '#a7a0b8' });
      insul.cyl(0.28, 0.12, ax, ay - 0.55, z, { color: '#a7a0b8' });
      insul.cyl(0.26, 0.12, ax, ay - 1.0, z, { color: '#a7a0b8' });
      anchors.push([ax, ay - 1.25, z]);
    }
  }
  return anchors;
}

function buildUtilities(scene) {
  const group = new THREE.Group();
  group.name = 'utilities';
  scene.add(group);

  const rng = makeRng(5150);
  const concrete = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }), { geometry: 'taper', name: 'utility-poles' });
  const small = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0.2 }), { geometry: 'box', name: 'utility-hardware' });
  const insulB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.1 }), { geometry: 'cyl', name: 'insulators' });

  const wirePts = [];
  const poleTops = [];

  // ---- distribution poles on the left sidewalk ----
  for (let i = 0; i < LAYOUT.poles.length; i++) {
    const p = LAYOUT.poles[i];
    const x = p.x;
    const z = p.z;
    const H = 9.6;
    const top = Y0 + H;
    concrete.cyl(0.42, H, x, Y0 + H / 2, z, { color: rng.chance(0.5) ? '#a19aa6' : '#978f9c' });
    concrete.cyl(0.5, 0.5, x, Y0 + 0.25, z, { color: '#8b8391' });
    // crossarms
    small.box(2.3, 0.11, 0.12, x, top - 0.7, z, { color: '#4a4350' });
    small.box(2.0, 0.1, 0.11, x, top - 1.35, z, { color: '#453f4c' });
    small.box(0.11, 0.1, 1.5, x, top - 2.0, z, { color: '#453f4c' });
    // insulators
    for (const dx of [-0.98, 0, 0.98]) {
      insulB.cyl(0.11, 0.24, x + dx, top - 0.53, z, { color: '#d3cbdc' });
      insulB.cyl(0.16, 0.06, x + dx, top - 0.6, z, { color: '#b6aec4' });
    }
    for (const dx of [-0.82, 0.82]) {
      insulB.cyl(0.1, 0.22, x + dx, top - 1.19, z, { color: '#cfc7d8' });
    }
    for (const dz of [-0.62, 0.62]) {
      insulB.cyl(0.11, 0.22, x, top - 1.86, z + dz, { color: '#cfc7d8' });
      insulB.cyl(0.09, 0.2, x, top - 1.86, z + dz * 0.5, { color: '#c2bacd' });
    }
    poleTops.push({ x, z, top });
  }

  // hazard stripes wrapped around the base of each pole
  const hazardTex = makeHazard(505);
  hazardTex.repeat.set(3, 1);
  const hzGeo = new THREE.CylinderGeometry(0.232, 0.25, 1.65, 14, 1, true);
  const hzMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.8 });
  for (const p of LAYOUT.poles) {
    const m = new THREE.Mesh(hzGeo, hzMat);
    m.position.set(p.x, Y0 + 1.02, p.z);
    group.add(m);
  }
  // hazard stripes on the promenade lamp-adjacent pylon-ish posts are skipped

  // ---- wires along the poles ----
  for (let i = 0; i < poleTops.length - 1; i++) {
    const a = poleTops[i];
    const b = poleTops[i + 1];
    for (const [dx, dy, sag] of [
      [-0.98, -0.42, 0.85],
      [0.0, -0.42, 0.95],
      [0.98, -0.42, 0.82],
      [-0.82, -1.1, 1.15],
      [0.82, -1.1, 1.08],
      [-0.0, -1.88, 1.35],
      [0.0, -2.2, 1.6],
    ]) {
      addWireSeg(wirePts, [a.x + dx, a.top + dy, a.z], [b.x + dx, b.top + dy, b.z], sag + (dx === 0 ? 0.15 : 0), 20);
    }
    // a service drop crossing to the street-facing houses
    addWireSeg(wirePts, [a.x + 0.7, a.top - 1.3, a.z], [-10.3, Math.max(5.0, a.top - 4.2 - rng.range(0, 1.4)), a.z - 4.5], 0.7, 12);
    addWireSeg(wirePts, [b.x - 0.6, b.top - 2.0, b.z], [-10.3, 5.6 + rng.range(0, 1.2), b.z + 3.8], 0.55, 12);
  }
  // wires extending beyond the last pole and behind the first
  addWireSeg(wirePts, [poleTops[0].x, poleTops[0].top - 0.42, poleTops[0].z], [poleTops[0].x - 0.3, poleTops[0].top - 1.6, 44], 1.8, 22);
  const last = poleTops[poleTops.length - 1];
  addWireSeg(wirePts, [last.x, last.top - 0.42, last.z], [last.x + 0.2, last.top - 2.6, -146], 2.4, 22);

  // ---- transmission pylons ----
  const steelMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0.45 });
  const pylonB = new Batch(steelMat, { geometry: 'box', name: 'pylon-steel' });
  const pylonI = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.1 }), { geometry: 'cyl', name: 'pylon-insulators' });

  const main = { x: -23, z: -60, H: 48, yBase: -2 };
  const nearP = { x: -17, z: 54, H: 41, yBase: -1 };
  const farP = { x: 26, z: -182, H: 46, yBase: -2 };
  const backP = { x: -46, z: 138, H: 40, yBase: -1 };
  const armSpecs = [
    { f: 0.67, len: 5.6 },
    { f: 0.8, len: 6.8 },
    { f: 0.93, len: 4.8 },
  ];
  const aMain = buildPylon(pylonB, pylonI, main.x, main.z, main.H, 4.3, main.yBase, armSpecs);
  const aNear = buildPylon(pylonB, pylonI, nearP.x, nearP.z, nearP.H, 3.7, nearP.yBase, armSpecs.map((a) => ({ ...a, len: a.len * 0.88 })));
  const aFar = buildPylon(pylonB, pylonI, farP.x, farP.z, farP.H, 4.0, farP.yBase, armSpecs.map((a) => ({ ...a, len: a.len * 0.95 })));
  const aBack = buildPylon(pylonB, pylonI, backP.x, backP.z, backP.H, 3.6, backP.yBase, armSpecs.map((a) => ({ ...a, len: a.len * 0.85 })));

  const span = (a, b, sagBase, segs = 26) => {
    for (let k = 0; k < Math.min(a.length, b.length); k++) {
      const sag = sagBase + (k % 3 === 1 ? 0.9 : 0) + (k % 2) * 0.35;
      addWireSeg(wirePts, a[k], b[k], sag, segs);
    }
  };
  span(aMain, aFar, 9.5, 30);
  span(aMain, aNear, 8.2, 28);
  span(aNear, aBack, 7.5, 26);
  // extra far span fading toward horizon
  const aHorizon = aFar.map(([x, y, z]) => [x + 34, y - 6, z - 58]);
  span(aFar, aHorizon, 8.5, 20);

  wirelessBuild(wirePts, group);

  concrete.build(group);
  small.build(group);
  insulB.build(group);
  pylonB.build(group);
  pylonI.build(group);

  return { group, mainPylon: main };
}

function wirelessBuild(pts, group) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#16121f', transparent: true, opacity: 0.92 });
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = 'wires';
  lines.frustumCulled = false;
  group.add(lines);
}

/* ------------------------------------------------------------------ */
/* street signs                                                        */
/* ------------------------------------------------------------------ */

function buildSigns(scene, mats) {
  const group = new THREE.Group();
  group.name = 'signs';
  scene.add(group);
  const poles = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.5 }), { geometry: 'cyl', name: 'sign-poles' });

  const makeBoardMesh = (tex, w, h, emissive = 0.38) => {
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: emissive,
      roughness: 0.62,
      metalness: 0.1,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#5b6270', roughness: 0.6, metalness: 0.5 }));
    back.rotation.y = Math.PI;
    back.position.z = -0.02;
    const g = new THREE.Group();
    g.add(mesh, back);
    return { g, mesh, back };
  };

  // 晚风路 (blue) near the start, left sidewalk
  const s1 = makeBoardMesh(makeStreetSign('晚风路', 'WANFENG RD', '#1b4b8f', 3), 2.5, 0.84, 0.42);
  s1.g.position.set(-8.55, 4.72, 0.6);
  group.add(s1.g);
  poles.cyl(0.16, 5.1, -8.55, Y0 + 2.55, 0.52, { color: '#6f7684' });
  poles.cyl(0.1, 0.75, -8.55, 4.72, 0.56, { rx: Math.PI / 2, color: '#7a8190' });
  // small secondary blade under it
  const p1 = makeBoardMesh(makeStreetSign('星河里', 'XINGHE LI', '#1e5c5a', 8), 1.5, 0.52, 0.3);
  p1.g.position.set(-8.55, 3.98, 0.6);
  group.add(p1.g);

  // 星河里 (green) far end, right side by the railing
  const s2 = makeBoardMesh(makeStreetSign('星河里', 'XINGHE LI', '#1c6a50', 5), 2.3, 0.78, 0.44);
  s2.g.position.set(7.85, 4.15, -109.6);
  group.add(s2.g);
  poles.cyl(0.15, 4.6, 7.85, Y0 + 2.3, -109.7, { color: '#66707a' });
  poles.cyl(0.09, 0.72, 7.85, 4.15, -109.64, { rx: Math.PI / 2, color: '#717b85' });

  poles.build(group);
  return { group, colliders: [{ x: -8.55, z: 0.55, r: 0.3 }, { x: 7.85, z: -109.7, r: 0.3 }] };
}

/* ------------------------------------------------------------------ */
/* string lights near the snack shop                                   */
/* ------------------------------------------------------------------ */

function buildStringLights(scene, snackZ, assets, wirePtsRef) {
  const group = new THREE.Group();
  group.name = 'string-lights';
  scene.add(group);

  const bulbGeo = new THREE.IcosahedronGeometry(0.062, 1);
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd58f').multiplyScalar(2.6) });
  const glowMat = new THREE.SpriteMaterial({ map: assets.glowTex, color: '#ffc27a', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const bulbs = [];
  const treeShore = LAYOUT.trees.find((t) => t.z === -26);
  const treeDest = LAYOUT.trees.find((t) => t.z === -42);
  const lampShore = LAYOUT.lamps.find((l) => l.z === -34);
  const spans = [
    { a: [-10.05, 5.0, snackZ + 4.2], b: [4.25, 4.9, treeShore.z + 0.2], sag: 1.05 },
    { a: [-10.05, 5.0, snackZ - 4.6], b: [4.25, 5.0, treeDest.z - 0.2], sag: 1.15 },
    { a: [4.25, 4.55, treeShore.z + 0.3], b: [4.25, 4.55, treeDest.z - 0.3], sag: 0.8 },
    { a: [1.35, Y0 + 4.95, lampShore.z], b: [4.25, 4.65, treeShore.z + 0.3], sag: 0.55 },
  ];
  let glowEvery = 0;
  for (const s of spans) {
    addWireSeg(wirePtsRef.pts, s.a, s.b, s.sag, 22);
    const len = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
    const count = Math.max(4, Math.round(len / 0.62));
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const x = lerp(s.a[0], s.b[0], t);
      const y = lerp(s.a[1], s.b[1], t) - s.sag * 4 * t * (1 - t) - 0.07;
      const z = lerp(s.a[2], s.b[2], t);
      bulbs.push([x, y, z]);
      glowEvery++;
    }
  }
  const inst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbs.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const phases = bulbs.map((b) => b[0] * 0.55 + b[2] * 0.83 + b[1] * 0.4);
  for (let i = 0; i < bulbs.length; i++) {
    m.makeTranslation(bulbs[i][0], bulbs[i][1], bulbs[i][2]);
    inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.frustumCulled = false;
  group.add(inst);
  const glows = [];
  for (let i = 0; i < bulbs.length; i += 3) {
    const sp = new THREE.Sprite(glowMat);
    sp.position.set(bulbs[i][0], bulbs[i][1], bulbs[i][2]);
    sp.scale.set(0.85, 0.85, 1);
    sp.userData.bi = i;
    group.add(sp);
    glows.push(sp);
  }
  const swayOff = (i, time) => {
    const ph = phases[i];
    return [
      Math.sin(time * 1.15 + ph) * 0.055 + Math.sin(time * 2.3 + ph * 1.7) * 0.018,
      Math.cos(time * 0.95 + ph * 1.3) * 0.04,
    ];
  };
  function update(time) {
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i];
      const [dx, dz] = swayOff(i, time);
      e.set(dz * 2.2, 0, -dx * 2.2);
      q.setFromEuler(e);
      v.set(b[0] + dx, b[1], b[2] + dz);
      m.compose(v, q, one);
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    for (const sp of glows) {
      const i = sp.userData.bi;
      const b = bulbs[i];
      const [dx, dz] = swayOff(i, time);
      sp.position.set(b[0] + dx, b[1], b[2] + dz);
    }
  }
  return { group, update };
}

/* ------------------------------------------------------------------ */
/* boats & buoys on the river                                          */
/* ------------------------------------------------------------------ */

function buildRiverLife(scene, assets) {
  const group = new THREE.Group();
  group.name = 'river-life';
  scene.add(group);
  const glowMat = (color, opacity, scale) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: assets.glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.set(scale, scale, 1);
    return s;
  };
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc57e').multiplyScalar(2.1) });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#221a2c', roughness: 0.85 });
  const hullMat = new THREE.MeshStandardMaterial({ color: '#2c2436', roughness: 0.8, metalness: 0.15 });

  // --- cargo barge drifting slowly down the river ---
  const barge = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.6, 21), hullMat);
  hull.position.y = 0.2;
  barge.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.16, 20.4), new THREE.MeshStandardMaterial({ color: '#4a3f53', roughness: 0.9 }));
  deck.position.y = 1.05;
  barge.add(deck);
  // cargo hold covers
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 4.4), new THREE.MeshStandardMaterial({ color: ['#3a3348', '#453a4e', '#39304a'][i], roughness: 0.9 }));
    c.position.set(0, 1.6, -6.2 + i * 5.1);
    barge.add(c);
  }
  const wheelhouse = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.3, 3.6), new THREE.MeshStandardMaterial({ color: '#5c4a55', roughness: 0.85 }));
  wheelhouse.position.set(0, 2.3, 8.0);
  barge.add(wheelhouse);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.16, 4.0), darkMat);
  roof.position.set(0, 3.53, 8.0);
  barge.add(roof);
  for (const dz of [7.2, 8.9]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.62), winMat);
    w.position.set(-1.76, 2.5, dz);
    w.rotation.y = -Math.PI / 2;
    barge.add(w);
  }
  // 桅杆做得矮一些，货船能从望江桥拱下穿过
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6), darkMat);
  mast.position.set(0, 4.05, 8.6);
  barge.add(mast);
  const mastLight = glowMat('#ffd9a0', 0.85, 1.8);
  mastLight.position.set(0, 4.62, 8.6);
  barge.add(mastLight);
  const mastBulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe0ad').multiplyScalar(3) }));
  mastBulb.position.copy(mastLight.position);
  barge.add(mastBulb);
  barge.position.set(54, -0.7, -30);
  barge.rotation.y = Math.PI;
  group.add(barge);

  // --- small moored fishing boat with a lantern ---
  const sampan = new THREE.Group();
  const hull2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 6.6), new THREE.MeshStandardMaterial({ color: '#33283a', roughness: 0.85 }));
  hull2.position.y = 0.25;
  sampan.add(hull2);
  const prow = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 4), hullMat);
  prow.rotation.x = -Math.PI / 2;
  prow.rotation.y = Math.PI / 4;
  prow.scale.set(1.05, 1, 0.4);
  prow.position.set(0, 0.5, -3.9);
  sampan.add(prow);
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.4, 12, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#4b3f4d', roughness: 0.9, side: THREE.DoubleSide }));
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.y = Math.PI / 2;
  canopy.position.set(0, 0.95, 0.3);
  sampan.add(canopy);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 3.4, 6), darkMat);
  pole.position.set(-0.7, 2.0, -2.6);
  pole.rotation.x = 0.25;
  sampan.add(pole);
  const lanternGlow = glowMat('#ffb066', 0.9, 2.8);
  lanternGlow.position.set(-0.7, 2.3, -3.02);
  sampan.add(lanternGlow);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb066').multiplyScalar(3.2) }));
  lantern.position.copy(lanternGlow.position);
  sampan.add(lantern);
  sampan.position.set(21, -0.55, -76);
  sampan.rotation.y = 0.45;
  group.add(sampan);

  // --- blinking buoy lights ---
  const buoys = [];
  const buoyRng = makeRng(9191);
  for (let i = 0; i < 5; i++) {
    const bx = buoyRng.range(15, 31);
    const bz = buoyRng.range(-112, 6);
    const g = glowMat(i % 2 === 0 ? '#ff6a52' : '#ffd58a', 0.8, 1.6);
    g.position.set(bx, -0.52, bz);
    group.add(g);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.5, 8), new THREE.MeshStandardMaterial({ color: '#c84c3c', roughness: 0.6 }));
    body.position.set(bx, -0.66, bz);
    group.add(body);
    buoys.push({ sprite: g, phase: buoyRng() * TAU, speed: buoyRng.range(0.5, 1.3) });
  }

  // --- floating river lanterns (河灯) drifting downstream near the embankment ---
  const LN = 12;
  const lrng = makeRng(2468);
  const lCupGeo = new THREE.CylinderGeometry(0.2, 0.085, 0.115, 7, 1, true);
  const lCupMat = new THREE.MeshStandardMaterial({
    color: '#f2a6b4',
    roughness: 0.72,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#ff8a6a'),
    emissiveIntensity: 1.55,
  });
  const lCoreGeo = new THREE.SphereGeometry(0.07, 10, 8);
  const lCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdca6').multiplyScalar(3.0) });
  const lCups = new THREE.InstancedMesh(lCupGeo, lCupMat, LN);
  const lCores = new THREE.InstancedMesh(lCoreGeo, lCoreMat, LN);
  lCups.frustumCulled = false;
  lCores.frustumCulled = false;
  lCups.name = 'river-lantern-cups';
  lCores.name = 'river-lantern-cores';
  group.add(lCups, lCores);
  const lanterns = [];
  const lm = new THREE.Matrix4();
  const lq = new THREE.Quaternion();
  const le = new THREE.Euler();
  const lp = new THREE.Vector3();
  const ls = new THREE.Vector3();
  for (let i = 0; i < LN; i++) {
    const sprite = glowMat('#ffb066', 0.62, 1.7);
    group.add(sprite);
    lanterns.push({
      x: lrng.range(15.0, 25.0),
      z0: -112 + (i / LN) * 126 + lrng.range(-4.5, 4.5),
      speed: lrng.range(0.22, 0.42),
      phase: lrng() * TAU,
      yaw: lrng() * TAU,
      yawSpeed: lrng.range(-0.25, 0.25),
      drift: lrng.range(0.4, 0.9),
      scale: lrng.range(1.25, 1.75),
      sprite,
    });
  }

  return {
    group,
    update(time) {
      // barge drifts toward +Z, loops far behind the player
      barge.position.z = -150 + ((time * 0.75 + 40) % 210);
      barge.position.y = -0.7 + Math.sin(time * 0.7) * 0.035;
      barge.rotation.z = Math.sin(time * 0.5) * 0.008;
      barge.rotation.x = Math.sin(time * 0.63 + 1) * 0.006;
      sampan.position.y = -0.55 + Math.sin(time * 1.05) * 0.045;
      sampan.rotation.z = Math.sin(time * 0.8) * 0.02;
      sampan.rotation.x = Math.sin(time * 0.67 + 1.3) * 0.015;
      for (const b of buoys) {
        b.sprite.material.opacity = 0.25 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * b.speed + b.phase), 2);
      }
      for (let i = 0; i < LN; i++) {
        const l = lanterns[i];
        const z = -116 + ((((l.z0 + 116 + time * l.speed) % 132) + 132) % 132);
        const x = l.x + Math.sin(time * 0.21 + l.phase) * l.drift;
        const y = -0.675 + Math.sin(time * 1.35 + l.phase) * 0.026;
        const tilt = Math.sin(time * 1.1 + l.phase * 1.7) * 0.09;
        le.set(tilt, l.yaw + time * l.yawSpeed, Math.cos(time * 0.9 + l.phase) * 0.08);
        lq.setFromEuler(le);
        ls.setScalar(l.scale);
        lp.set(x, y, z);
        lm.compose(lp, lq, ls);
        lCups.setMatrixAt(i, lm);
        lp.set(x, y + 0.03 * l.scale, z);
        ls.setScalar(l.scale);
        lm.compose(lp, lq, ls);
        lCores.setMatrixAt(i, lm);
        l.sprite.position.set(x, y + 0.09, z);
        l.sprite.material.opacity = 0.58 + 0.15 * Math.sin(time * 2.2 + l.phase * 2.0);
      }
      lCups.instanceMatrix.needsUpdate = true;
      lCores.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ------------------------------------------------------------------ */
/* particles: falling leaves + floating motes                          */
/* ------------------------------------------------------------------ */

function buildParticles(scene, assets) {
  const group = new THREE.Group();
  group.name = 'particles';
  scene.add(group);

  // ---- falling leaves ----
  const N = 46;
  const rng = makeRng(4321);
  const leafGeo = new THREE.PlaneGeometry(0.12, 0.15);
  const leafMat = new THREE.MeshBasicMaterial({
    map: makeLeafParticleTexture(),
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    transparent: false,
  });
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, N);
  leaves.frustumCulled = false;
  leaves.name = 'falling-leaves';
  const leafCols = ['#b9cc86', '#d8dc9a', '#9fb977', '#e6cf95', '#f0b8c8', '#c8d690'];
  const col = new THREE.Color();
  const states = [];
  for (let i = 0; i < N; i++) {
    col.set(leafCols[i % leafCols.length]);
    leaves.setColorAt(i, col);
    states.push({
      x: rng.range(-9, 9),
      y: rng.range(0.3, 8),
      z: rng.range(-16, 10),
      fall: rng.range(0.32, 0.72),
      phase: rng() * TAU,
      spin: rng.range(0.8, 2.4),
      size: rng.range(0.6, 1.0),
      dir: rng.sign(),
    });
  }
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  group.add(leaves);

  const dummy = new THREE.Object3D();

  // ---- drifting motes / pollen ----
  const M = 190;
  const mPos = new Float32Array(M * 3);
  const mCol = new Float32Array(M * 3);
  const mBase = [];
  const c1 = new THREE.Color('#ffe4c4');
  const c2 = new THREE.Color('#ffb6d6');
  const c3 = new THREE.Color('#d9c8ff');
  for (let i = 0; i < M; i++) {
    mBase.push({
      x: rng.range(-10, 10),
      y: rng.range(0.35, 5.6),
      z: rng.range(-14, 10),
      ph: rng() * TAU,
      sp: rng.range(0.25, 0.9),
      amp: rng.range(0.25, 0.9),
    });
    const cc = i % 3 === 0 ? c2 : i % 3 === 1 ? c1 : c3;
    mCol[i * 3] = cc.r;
    mCol[i * 3 + 1] = cc.g;
    mCol[i * 3 + 2] = cc.b;
  }
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
  const mMat = new THREE.PointsMaterial({
    map: assets.dotTex,
    size: 0.085,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.7,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(mGeo, mMat);
  motes.frustumCulled = false;
  motes.name = 'motes';
  group.add(motes);

  function updateLeaves(time, dt, camPos) {
    const cx = camPos.x;
    const cz = camPos.z;
    for (let i = 0; i < N; i++) {
      const s = states[i];
      // wind drift + swirl + fall
      s.x += (0.42 + Math.sin(time * 0.6 + s.phase) * 0.35 + Math.sin(time * 1.7 + s.phase * 2.0) * 0.2) * dt;
      s.z += (0.16 + Math.cos(time * 0.45 + s.phase) * 0.28) * s.dir * dt;
      s.y -= s.fall * dt * (0.85 + 0.25 * Math.sin(time * 2.1 + s.phase));
      // wrap around camera within a box 20 x 26
      if (s.x - cx > 11) s.x -= 22;
      else if (s.x - cx < -11) s.x += 22;
      if (s.z - cz > 9) s.z -= 20;
      else if (s.z - cz < -11) s.z += 20;
      if (s.y < 0.12) {
        s.y = rng.range(5.5, 9.0);
        s.x = cx + rng.range(-9, 9);
        s.z = cz - rng.range(1, 12);
      }
      dummy.position.set(s.x + Math.sin(time * 1.3 + s.phase) * 0.35, s.y, s.z + Math.cos(time * 1.1 + s.phase) * 0.3);
      dummy.rotation.set(time * s.spin + s.phase, s.phase + time * s.spin * 0.6, Math.sin(time * 1.9 + s.phase) * 1.1);
      dummy.scale.setScalar(s.size);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;
  }

  function updateMotes(time, camPos) {
    const cx = camPos.x;
    const cz = camPos.z;
    for (let i = 0; i < M; i++) {
      const b = mBase[i];
      let x = b.x + Math.sin(time * b.sp * 0.6 + b.ph) * b.amp + time * 0.16;
      let y = b.y + Math.sin(time * b.sp * 0.8 + b.ph * 1.7) * 0.34;
      const z = b.z + Math.cos(time * b.sp * 0.5 + b.ph) * b.amp * 0.8;
      // wrap x relative to camera
      x = ((((x - cx + 11) % 22) + 22) % 22) - 11 + cx;
      const zw = ((((z - cz + 10) % 22) + 22) % 22) - 10 + cz;
      // hide motes that drift right in front of the lens (they would balloon into soft blobs)
      const ddx = x - cx;
      const ddz = zw - cz;
      mPos[i * 3] = x;
      mPos[i * 3 + 1] = ddx * ddx + ddz * ddz < 1.7 ? -50 : y;
      mPos[i * 3 + 2] = zw;
    }
    mGeo.attributes.position.needsUpdate = true;
  }

  return { group, updateLeaves, updateMotes };
}

/* ------------------------------------------------------------------ */
/* street furniture: bins, manholes, drain grates                      */
/* ------------------------------------------------------------------ */

function buildStreetFurniture(scene) {
  const group = new THREE.Group();
  group.name = 'street-furniture';
  scene.add(group);
  const colliders = [];

  // slatted iron trash bins beside a few benches
  const binSpots = [
    { x: 8.12, z: 18.15 },
    { x: 8.12, z: -16.9 },
    { x: 8.12, z: -68.1 },
    { x: 8.12, z: -111.7 },
  ];
  if (hasHero('bin')) {
    const hero = heroInstances('bin', binSpots.map((p) => ({ x: p.x, y: Y0, z: p.z, ry: (p.z * 1.7) % TAU })), { name: 'hero-bins' });
    if (hero) group.add(hero);
  } else {
    const binMat = new THREE.MeshStandardMaterial({ color: '#4a3a34', roughness: 0.8 });
    const binGeo = new THREE.CylinderGeometry(0.27, 0.24, 0.86, 12);
    for (const p of binSpots) {
      const m = new THREE.Mesh(binGeo, binMat);
      m.position.set(p.x, Y0 + 0.43, p.z);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  }
  for (const p of binSpots) colliders.push({ x: p.x, z: p.z, r: 0.36 });

  // manhole covers on the asphalt + storm drain grates along the curb
  const ironMat = new THREE.MeshStandardMaterial({ color: '#231f2b', roughness: 0.86, metalness: 0.25 });
  const coverGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.02, 20);
  const coverSpots = [[-4.2, 12], [-3.4, -8], [-4.6, -31], [-3.8, -54], [-4.3, -79], [-3.6, -103], [-4.0, -121]];
  for (const [mx, mz] of coverSpots) {
    const m = new THREE.Mesh(coverGeo, ironMat);
    m.position.set(mx, 0.026, mz);
    m.receiveShadow = true;
    group.add(m);
  }
  const grateMat = new THREE.MeshStandardMaterial({ color: '#25222b', roughness: 0.7, metalness: 0.5 });
  const grateGeo = new THREE.BoxGeometry(0.34, 0.025, 0.62);
  for (let z = 26; z > -126; z -= 11.5) {
    const g = new THREE.Mesh(grateGeo, grateMat);
    g.position.set(0.3, 0.028, z + 1.3);
    g.receiveShadow = true;
    group.add(g);
  }
  return { group, colliders };
}

/* ------------------------------------------------------------------ */
/* street life: bollards, planters, postbox, hydrant, scooter,         */
/* vending machines, cats                                              */
/* ------------------------------------------------------------------ */

function buildStreetLife(scene, assets) {
  const group = new THREE.Group();
  group.name = 'street-life';
  scene.add(group);
  const circles = [];
  const boxes = [];
  const Y = Y0;
  const snackZ = assets.snackZ ?? 0;

  // ---- stone bollards at both thresholds of the promenade ----
  const bollards = [];
  for (const x of [1.3, 3.3, 5.3, 7.2]) {
    bollards.push({ x, y: Y, z: 18.15, ry: 0.0 });
    bollards.push({ x: x + 0.05, y: Y, z: -126.7, ry: 0.0 });
  }
  if (hasHero('bollard')) {
    const m = heroInstances('bollard', bollards, { name: 'hero-bollards' });
    if (m) group.add(m);
  } else {
    const b = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: 'cyl', name: 'fallback-bollards' });
    for (const p of bollards) {
      b.cyl(0.42, 0.11, p.x, Y + 0.055, p.z, { color: '#b9aec8' });
      b.cyl(0.32, 0.62, p.x, Y + 0.42, p.z, { color: '#b2a7c0' });
      b.sphere(0.34, p.x, Y + 0.86, p.z, { color: '#c6bbd2' });
    }
    b.build(group);
  }
  for (const p of bollards) if (p.z > -125) circles.push({ x: p.x, z: p.z, r: 0.28 });

  // ---- clipped evergreen planters along the railing + shop sidewalk ----
  const planters = [
    { x: 8.08, y: Y, z: 13.35, ry: 0.4 },
    { x: 8.08, y: Y, z: -4.2, ry: 1.7 },
    { x: 8.08, y: Y, z: -28.5, ry: 2.5 },
    { x: 8.08, y: Y, z: -56.5, ry: 0.9 },
    { x: 8.08, y: Y, z: -76.0, ry: 3.4 },
    { x: 8.08, y: Y, z: -98.5, ry: 4.6 },
    { x: -9.62, y: Y, z: -13.3, ry: 0.3 },
    { x: -9.62, y: Y, z: -39.9, ry: 1.2 },
    { x: -9.62, y: Y, z: -61.0, ry: 2.2 },
    { x: -9.62, y: Y, z: -92.5, ry: 3.0 },
  ];
  if (hasHero('planter')) {
    const m = heroInstances('planter', planters, { name: 'hero-planters' });
    if (m) group.add(m);
  } else {
    const b = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: 'cyl', name: 'fallback-planters' });
    for (const p of planters) {
      b.cyl(0.95, 0.55, p.x, Y + 0.275, p.z, { color: '#b9aec8' });
      b.sphere(0.72, p.x, Y + 0.86, p.z, { color: '#2c5a34' });
    }
    b.build(group);
  }
  for (const p of planters) circles.push({ x: p.x, z: p.z, r: 0.5 });

  // ---- green pillar postboxes ----
  const postboxes = [
    { x: 7.45, y: Y, z: 11.6, ry: -0.65 },
    { x: 7.85, y: Y, z: -117.6, ry: -0.55 },
  ];
  if (hasHero('postbox')) {
    const m = heroInstances('postbox', postboxes, { name: 'hero-postboxes' });
    if (m) group.add(m);
  } else {
    const b = new Batch(new THREE.MeshStandardMaterial({ color: '#1f6b4a', roughness: 0.5 }), { geometry: 'cyl', name: 'fallback-postboxes' });
    for (const p of postboxes) {
      b.cyl(0.48, 1.25, p.x, Y + 0.625, p.z);
      b.sphere(0.52, p.x, Y + 1.38, p.z);
    }
    b.build(group);
  }
  for (const p of postboxes) circles.push({ x: p.x, z: p.z, r: 0.4 });

  // ---- red fire hydrants on the kerbs ----
  const hydrants = [
    { x: -8.55, y: Y, z: 9.2, ry: 0.6 },
    { x: 1.08, y: Y, z: 4.2, ry: -0.4 },
    { x: 1.08, y: Y, z: -44.6, ry: 0.9 },
  ];
  if (hasHero('hydrant')) {
    const m = heroInstances('hydrant', hydrants, { name: 'hero-hydrants' });
    if (m) group.add(m);
  } else {
    const b = new Batch(new THREE.MeshStandardMaterial({ color: '#b32a22', roughness: 0.5 }), { geometry: 'cyl', name: 'fallback-hydrants' });
    for (const p of hydrants) {
      b.cyl(0.24, 0.62, p.x, Y + 0.31, p.z);
      b.sphere(0.26, p.x, Y + 0.68, p.z);
    }
    b.build(group);
  }
  for (const p of hydrants) circles.push({ x: p.x, z: p.z, r: 0.24 });

  // ---- electric scooters with delivery boxes — now all rideable (kind: 'ebike') ----
  const scooters = [
    { x: -8.66, y: Y, z: snackZ + 4.95, ry: Math.PI + 0.14 },
    { x: 7.52, y: Y, z: 5.6, ry: Math.PI - 0.2 },
    { x: -7.6, y: Y, z: -31.4, ry: 0.02 },
  ];
  const bikes = scooters.map((p, i) => {
    const b = makeRideable('ebike', { id: 'ebike-' + i, x: p.x, z: p.z, yaw: p.ry, name: 'ride-ebike-' + i });
    group.add(b.group);
    return b;
  });

  // ---- glowing vending machines (lit drinks window + cool spill light) ----
  const vendors = [
    { x: 7.95, y: Y, z: 8.6, ry: -Math.PI / 2, light: 2.6 },
    { x: -9.66, y: Y, z: -28.4, ry: Math.PI / 2, light: 2.0 },
    { x: 7.95, y: Y, z: -106.2, ry: -Math.PI / 2 + 0.06, light: 0 },
  ];
  if (hasHero('vending')) {
    const m = heroInstances('vending', vendors.map(({ x, y, z, ry }) => ({ x, y, z, ry })), { name: 'hero-vending' });
    if (m) group.add(m);
  } else {
    const b = new Batch(new THREE.MeshStandardMaterial({ color: '#c9d2dc', roughness: 0.45 }), { geometry: 'box', name: 'fallback-vending' });
    for (const p of vendors) {
      b.box(0.98, 1.86, 0.72, p.x, Y + 0.97, p.z, { ry: p.ry });
    }
    b.build(group);
  }
  const dispTex = makeVendingDisplay(77);
  const dispMat = new THREE.MeshBasicMaterial({ map: dispTex, color: new THREE.Color(1.16, 1.18, 1.22) });
  const dispGeo = new THREE.PlaneGeometry(0.68, 0.96);
  for (const p of vendors) {
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.ry;
    const disp = new THREE.Mesh(dispGeo, dispMat);
    disp.position.set(-0.06, 1.24, 0.409);
    g.add(disp);
    group.add(g);
    // spill light in front of the machine (local +Z)
    if (p.light > 0) {
      const fx = Math.sin(p.ry);
      const fz = Math.cos(p.ry);
      const light = new THREE.PointLight('#bfe2ff', p.light, 6.0, 2);
      light.position.set(p.x + fx * 0.85, Y + 1.35, p.z + fz * 0.85);
      group.add(light);
    }
    boxes.push({
      xMin: p.x - (Math.abs(Math.cos(p.ry)) * 0.52 + Math.abs(Math.sin(p.ry)) * 0.42),
      xMax: p.x + (Math.abs(Math.cos(p.ry)) * 0.52 + Math.abs(Math.sin(p.ry)) * 0.42),
      zMin: p.z - (Math.abs(Math.sin(p.ry)) * 0.52 + Math.abs(Math.cos(p.ry)) * 0.42),
      zMax: p.z + (Math.abs(Math.sin(p.ry)) * 0.52 + Math.abs(Math.cos(p.ry)) * 0.42),
    });
  }

  // ---- neighbourhood cats: two on benches, one on the scooter seat, one by a planter ----
  // Each cat is an independent Group so the player can walk up and pet it.
  const sc = scooters[0];
  const seatX = sc.x + 0.3 * Math.sin(sc.ry);
  const seatZ = sc.z + 0.3 * Math.cos(sc.ry);
  const catSpots = [
    { x: 8.0, y: Y + 0.476, z: 1.92, ry: -Math.PI / 2 - 0.25, s: 0.95, tint: '#3a3230' },
    { x: 8.0, y: Y + 0.476, z: -47.9, ry: -Math.PI / 2 + 0.35, s: 0.9, tint: '#b67a4e' },
    { x: seatX, y: Y + 0.845, z: seatZ, ry: -Math.PI / 2 + sc.ry - 0.12, s: 0.82, tint: '#6d6460' },
    { x: 7.32, y: Y, z: -56.15, ry: 1.35, s: 0.9, tint: '#d8cbb8' },
  ];
  const catList = [];
  for (let i = 0; i < catSpots.length; i++) {
    const c = catSpots[i];
    let g = hasHero('cat') ? heroObject('cat', { name: 'cat-' + i, tints: { M_fur: c.tint } }) : null;
    if (!g) {
      g = new THREE.Group();
      const fm = new THREE.MeshStandardMaterial({ color: c.tint, roughness: 0.95 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), fm);
      body.position.y = 0.18;
      body.scale.set(1, 0.9, 1.2);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), fm);
      head.position.set(0, 0.4, -0.2);
      g.add(body, head);
    }
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = c.ry;
    g.scale.setScalar(c.s);
    group.add(g);
    catList.push({
      id: 'cat-' + i,
      group: g,
      x: c.x,
      y: c.y,
      z: c.z,
      baseRy: c.ry,
      baseS: c.s,
      react: 0,
      seed: i * 1.7 + 0.4,
    });
  }

  return { group, circles, boxes, cats: catList, bikes, scooters, vendors, postboxes, snackZ };
}

/* ------------------------------------------------------------------ */
/* gulls wheeling over the river                                       */
/* ------------------------------------------------------------------ */

function buildBirds(scene, timeU) {
  const group = new THREE.Group();
  group.name = 'birds';
  scene.add(group);

  const pos = [];
  const idx = [];
  const quad = (a, b, c, d) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const tri = (a, b, c) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c);
    idx.push(i, i + 1, i + 2);
  };
  // slim body: nose +Z, tail -Z
  const N = [0, 0, 0.36];
  const T = [0, 0.012, -0.46];
  const U = [0, 0.08, 0.02];
  const D = [0, -0.062, 0.0];
  const L = [0.078, 0, 0.02];
  const R = [-0.078, 0, 0.02];
  tri(N, U, L); tri(N, L, D); tri(N, D, R); tri(N, R, U);
  tri(T, L, U); tri(T, D, L); tri(T, R, D); tri(T, U, R);
  // wings: inner panel + swept-back outer panel (both sides)
  for (const sx of [1, -1]) {
    const m = (p) => [p[0] * sx, p[1], p[2]];
    quad(m([0.05, 0, 0.16]), m([0.54, 0, 0.1]), m([0.5, 0, -0.14]), m([0.05, 0, -0.14]));
    quad(m([0.54, 0, 0.1]), m([1.08, 0, -0.08]), m([0.9, 0, -0.28]), m([0.5, 0, -0.14]));
  }
  // tail fan
  quad([-0.11, 0.012, -0.44], [0.11, 0.012, -0.44], [0.055, 0.022, -0.68], [-0.055, 0.022, -0.68]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const rng = makeRng(7331);
  const flocks = [
    { cx: 34, cy: 13.5, cz: -50, rx: 26, rz: 15, n: 8 },
    { cx: 60, cy: 18.5, cz: -92, rx: 18, rz: 11, n: 6 },
  ];
  const birds = [];
  for (const f of flocks) {
    for (let k = 0; k < f.n; k++) {
      birds.push({
        f,
        a0: rng() * TAU,
        speed: rng.range(0.045, 0.072),
        rs: rng.range(0.72, 1.12),
        hOff: rng.range(-2.6, 3.2),
        phase: rng() * TAU,
        bob: rng.range(0.6, 1.5),
        s: rng.range(1.05, 1.5),
        dir: rng.chance(0.75) ? 1 : -1,
      });
    }
  }
  const phases = new Float32Array(birds.length);
  for (let i = 0; i < birds.length; i++) phases[i] = birds[i].phase;
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

  const mat = new THREE.MeshBasicMaterial({ color: '#2e263f', side: THREE.DoubleSide, fog: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeU;
    shader.vertexShader =
      'uniform float uTime;\nattribute float aPhase;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      vec3 transformed = vec3(position);
      float wx = abs(position.x);
      float ph = aPhase;
      float sp = 4.7 + 1.0 * sin(ph * 3.7);
      float glide = 0.42 + 0.58 * sin(uTime * 0.36 + ph * 2.3);
      glide = max(glide, 0.0);
      float flap = sin(uTime * sp + ph) * (0.35 + 0.65 * glide);
      transformed.y += flap * wx * 0.58 + wx * wx * 0.05 * (0.4 + 0.6 * glide);
      transformed.z += wx * flap * 0.05;
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-bird-flap-v1';

  const mesh = new THREE.InstancedMesh(geo, mat, birds.length);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = 'gulls';
  group.add(mesh);

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const update = (time) => {
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const f = b.f;
      const a = b.a0 + time * b.speed * b.dir;
      const x = f.cx + Math.cos(a) * f.rx * b.rs;
      const z = f.cz + Math.sin(a) * f.rz * b.rs;
      const y = f.cy + b.hOff + Math.sin(time * 0.47 + b.phase) * b.bob;
      const dx = -Math.sin(a) * f.rx * b.dir;
      const dz = Math.cos(a) * f.rz * b.dir;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.06 * Math.sin(time * 0.6 + b.phase), Math.atan2(dx, dz), -0.24 * b.dir);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { group, update };
}

/* ------------------------------------------------------------------ */
/* shoreline: reeds, lily pads, lotus blooms                           */
/* ------------------------------------------------------------------ */

function buildShore(scene, timeU, assets) {
  const group = new THREE.Group();
  group.name = 'shore';
  scene.add(group);
  const rng = makeRng(606);

  // ---- reeds + cattails swaying against the retaining wall ----
  const reedTex = makeReedTexture(3);
  const reedMat = new THREE.MeshStandardMaterial({
    map: reedTex,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0,
    emissiveMap: reedTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.05,
  });
  reedMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeU;
    shader.uniforms.uWind = (assets && assets.windU) || { value: 1 };
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        vec3 iOrigin = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
        float ph = iOrigin.z * 0.41 + iOrigin.x * 0.9;
        float bend = position.y;
        float sw = sin(uTime * 1.2 + ph) * 0.72 + sin(uTime * 2.35 + ph * 1.7) * 0.28;
        transformed.x += (sw * 0.17 * bend * bend + sin(uTime * 4.4 + ph + position.y * 3.2) * 0.028 * bend) * uWind;
        transformed.z += cos(uTime * 1.05 + ph * 1.3) * 0.1 * bend * bend * uWind;
      #endif
        `,
      );
  };
  reedMat.customProgramCacheKey = () => 'wf-reed-sway-v2';

  const reedGeo = new THREE.PlaneGeometry(1, 1);
  reedGeo.translate(0, 0.5, 0);
  const reedPlacements = [];
  const padPlacements = [];
  const lotusPlacements = [];
  const clusters = [];
  for (let z = 15.5; z > -123; z -= 5.1) {
    if (rng.chance(0.26)) continue;
    const cz = z + rng.range(-1.4, 1.4);
    const cx = 9.86 + rng.range(-0.12, 0.5);
    clusters.push([cx, cz]);
    const n = rng.int(3, 5);
    for (let k = 0; k < n; k++) {
      reedPlacements.push({
        x: cx + rng.range(-0.55, 0.75),
        y: -0.8,
        z: cz + rng.range(-1.9, 1.9),
        ry: rng() * TAU,
        rx: rng.range(-0.06, 0.06),
        rz: rng.range(-0.06, 0.06),
        s: rng.range(1.35, 1.95),
        sy: rng.range(1.5, 2.45),
      });
    }
    // lily pads + lotus blooms floating just off the reeds
    const np = rng.int(4, 7);
    for (let k = 0; k < np; k++) {
      const px = cx + rng.range(0.4, 3.2);
      const pz = cz + rng.range(-2.4, 2.4);
      const sc = rng.range(0.3, 0.62);
      padPlacements.push({ x: px, y: -0.692 + rng.range(0, 0.004), z: pz, rx: -Math.PI / 2, rz: rng() * TAU, s: sc });
      if (rng.chance(0.22)) {
        lotusPlacements.push({ x: px + rng.range(-0.12, 0.12), y: -0.675, z: pz + rng.range(-0.12, 0.12), ry: rng() * TAU, s: rng.range(0.22, 0.34) });
      }
    }
  }
  const reedMesh = heroStyleInstances(reedGeo, reedMat, reedPlacements);
  reedMesh.name = 'reeds';
  group.add(reedMesh);

  // ---- lily pads ----
  const padMat = new THREE.MeshStandardMaterial({
    map: makeLilyTexture(),
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.55,
    metalness: 0.04,
    color: '#cfe0c2',
  });
  const padGeo = new THREE.PlaneGeometry(1, 1);
  const padMesh = heroStyleInstances(padGeo, padMat, padPlacements);
  padMesh.name = 'lily-pads';
  padMesh.castShadow = false;
  padMesh.receiveShadow = false;
  group.add(padMesh);

  // ---- lotus blooms (crossed cards) ----
  const lotusTex = makeLotusTexture();
  const lotusMat = new THREE.MeshStandardMaterial({
    map: lotusTex,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.7,
    metalness: 0,
    emissiveMap: lotusTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.14,
  });
  const p1 = new THREE.PlaneGeometry(1, 1);
  p1.translate(0, 0.5, 0);
  const p2 = p1.clone();
  p2.rotateY(Math.PI / 2);
  const lotusGeo = mergeGeometries([p1, p2], false);
  const lotusMesh = heroStyleInstances(lotusGeo, lotusMat, lotusPlacements);
  lotusMesh.name = 'lotus';
  lotusMesh.castShadow = false;
  lotusMesh.receiveShadow = false;
  group.add(lotusMesh);

  return group;
}

/** Small helper: build an InstancedMesh from placement objects (position / euler / scale). */
function heroStyleInstances(geo, mat, list) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    e.set(p.rx || 0, p.ry || 0, p.rz || 0);
    q.setFromEuler(e);
    v.set(p.x, p.y, p.z);
    const sc = p.s ?? 1;
    s.set(sc, p.sy ?? sc, sc);
    m.compose(v, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */

export function createProps(scene, assets, timeU) {
  const trees = buildTreesAndShrubs(scene, timeU, assets);
  const railing = buildRailing(scene);
  const benches = buildBenches(scene);
  const lamps = buildLamps(scene, assets, timeU);
  const furniture = buildStreetFurniture(scene);
  const streetLife = buildStreetLife(scene, assets);
  const utilities = buildUtilities(scene);
  const signs = buildSigns(scene);
  buildShore(scene, timeU, assets);
  const birds = buildBirds(scene, timeU);
  const wireRef = { pts: [] };

  // rebuild wire geometry bucket for string lights by hooking into utilities wires:
  // simplest: string lights have their own LineSegments
  const slGroup = new THREE.Group();
  slGroup.name = 'string-light-wires';
  scene.add(slGroup);
  const stringLights = buildStringLights(scene, assets.snackZ, assets, wireRef);
  {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(wireRef.pts, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#1a1422', transparent: true, opacity: 0.85 }));
    lines.frustumCulled = false;
    slGroup.add(lines);
  }

  const riverLife = buildRiverLife(scene, assets);
  const particles = buildParticles(scene, assets);

  const circles = [
    ...trees.colliders,
    ...lamps.colliders,
    ...furniture.colliders,
    ...signs.colliders,
    ...streetLife.circles,
    ...LAYOUT.poles.map((p) => ({ x: p.x, z: p.z, r: 0.4 })),
  ];
  const colliders = {
    circles,
    boxes: [...benches.boxes, ...streetLife.boxes],
  };

  // ---- interaction spots (old district) ------------------------------------
  const interactables = [];
  // benches: sit facing the river (+X)
  LAYOUT.benches.forEach((b, i) => {
    interactables.push({
      id: 'bench-' + i,
      kind: 'bench',
      x: b.x - 0.1,
      z: b.z,
      r: 2.1,
      label: '坐下赏河 · 听雨',
      // 坐姿镜头前移并抬高、视线略微下压：石栏杆顶落到画面下方约四分之一处，
      // 视线整个越过栏杆，江面、对岸灯火和近岸莲花都无遮挡（再按 F 起身仍在椅边步道上）。
      seat: { x: b.x + 0.24, z: b.z, yaw: -Math.PI / 2, pitch: -0.16, camY: Y0 + 1.57 },
      stand: { x: b.x - 0.95, z: b.z, yaw: -Math.PI / 2 },
    });
  });
  // glowing vending machines: stand in front (local +Z)
  streetLife.vendors.forEach((p, i) => {
    const fx = Math.sin(p.ry);
    const fz = Math.cos(p.ry);
    interactables.push({
      id: 'vending-' + i,
      kind: 'vending',
      x: p.x + fx * 1.0,
      z: p.z + fz * 1.0,
      r: 1.7,
      label: '买一罐热饮',
    });
  });
  // green pillar postboxes: approach from the promenade side
  streetLife.postboxes.forEach((p, i) => {
    interactables.push({
      id: 'postbox-' + i,
      kind: 'postbox',
      x: p.x - 0.95,
      z: p.z,
      r: 1.7,
      label: '寄一张明信片',
    });
  });
  // 临江小吃部 takeaway window
  interactables.push({
    id: 'snack',
    kind: 'snack',
    x: -8.72,
    z: (streetLife.snackZ ?? 0) + 0.25,
    r: 2.0,
    label: '外带一笼小笼包',
  });
  // pettable cats
  for (const c of streetLife.cats) {
    interactables.push({
      id: c.id,
      kind: 'cat',
      x: c.x,
      z: c.z,
      r: 2.15,
      label: '摸摸小猫',
      cat: c,
    });
  }
  // 电动车座上的小猫（cat-2）：有人把车骑走时，它跳到旁边的人行道上
  {
    const seatBike = streetLife.bikes[0];
    const seatCat = streetLife.cats[2];
    const seatCatIt = interactables.find((i) => i.kind === 'cat' && i.cat === seatCat);
    if (seatBike && seatCat) {
      seatBike.onMount = () => {
        if (seatBike.catHopped) return;
        seatBike.catHopped = true;
        const nx = -9.2;
        const nz = seatBike.home.z + 1.35;
        seatCat.x = nx;
        seatCat.y = Y0;
        seatCat.z = nz;
        seatCat.baseRy = 0.85;
        seatCat.group.position.set(nx, Y0, nz);
        seatCat.group.rotation.y = 0.85;
        if (seatCatIt) {
          seatCatIt.x = nx;
          seatCatIt.z = nz;
        }
      };
    }
  }

  return {
    colliders,
    railingGroup: railing,
    bikes: streetLife.bikes,
    cats: streetLife.cats,
    interactables,
    lampLights: lamps.lights,
    update(time, dt, camPos) {
      riverLife.update(time);
      stringLights.update(time);
      birds.update(time);
      particles.updateLeaves(time, dt, camPos);
      particles.updateMotes(time, camPos);
    },
  };
}
