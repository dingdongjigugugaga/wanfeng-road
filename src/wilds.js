/**
 * 望江桥与城外野甸
 * ------------------------------------------------------------------
 * 从路口横街东端出发，一座微微拱起的「望江桥」横跨江面（货船从桥下穿过），
 * 桥的那头是开阔的城外野甸：
 *   - 起伏的草甸与一条环形土路（桥尾 → 小木栈台 → 镜水塘 → 回桥尾）
 *   - 镜水塘：睡莲、荷花、芦苇、野鸭、白鹭、萤火虫（动物见 wildlife.js）
 *   - 北边的小村舍（亮着暖窗）、东北山坡上的六角木亭、伸进江里的小木栈台与小木船
 *   - 两辆可骑的电动车：一辆停在桥头城里侧，一辆停在桥尾野甸侧
 * 同时负责桥栏、野甸边界、池塘的隐形碰撞。
 */
import * as THREE from 'three';
import { Batch, makeRng, TAU, clamp, lerp, smoothstep, tiled, mergeGeometries, canvasTexture } from './utils.js';
import { BRIDGE, WILDS, bridgeHeight, wildHeight } from './layout.js';
import {
  makeReedTexture,
  makeLilyTexture,
  makeLotusTexture,
  makeStone,
  makeStreetSign,
  makeBoard,
  makeLeafTexture,
} from './textures.js';
import { hasHero, heroInstances } from './heroes.js';
import { makeRideable } from './vehicles.js';

const B = BRIDGE;
const W = WILDS;
const P = W.pond;
const YW = W.y;

/* ------------------------------------------------------------------ */
/* dirt paths                                                          */
/* ------------------------------------------------------------------ */

const PATH_MAIN = [
  [124.6, -135.85],
  [125.0, -143.0],
  [125.6, -152.0],
  [125.6, -160.5],
  [124.4, -165.6],
  [128.5, -166.8],
  [135.0, -167.8],
  [142.0, -169.8],
  [149.0, -172.6],
  [156.0, -175.2],
  [164.0, -176.8],
  [173.0, -176.8],
  [181.0, -174.4],
  [187.5, -169.2],
  [191.0, -161.5],
  [191.0, -152.5],
  [187.5, -145.2],
  [181.0, -142.2],
  [172.5, -142.0],
  [164.0, -144.0],
  [158.0, -149.4],
  [152.5, -147.0],
  [147.5, -139.2],
  [141.5, -132.2],
  [134.5, -131.6],
  [128.5, -133.2],
  [124.6, -135.85],
];
const PATH_HAMLET = [
  [172.5, -142.0],
  [177.0, -133.0],
  [181.5, -124.0],
  [186.0, -116.0],
  [190.0, -110.0],
  [193.5, -105.0],
  [195.5, -102.5],
];
const PATH_PAVILION = [
  [191.0, -152.5],
  [195.5, -144.0],
  [200.0, -135.5],
  [205.0, -126.5],
  [209.0, -117.5],
  [210.6, -111.0],
];

const PATH_SEGS = [];
for (const line of [PATH_MAIN, PATH_HAMLET, PATH_PAVILION]) {
  for (let i = 0; i < line.length - 1; i++) {
    PATH_SEGS.push([line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]]);
  }
}

/** 到最近土路中心线的距离（米）。 */
function distToPaths(x, z) {
  let best = Infinity;
  for (let i = 0; i < PATH_SEGS.length; i++) {
    const s = PATH_SEGS[i];
    const ax = s[0], az = s[1], bx = s[2], bz = s[3];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    const d = Math.hypot(px, pz);
    if (d < best) best = d;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* small procedural textures                                           */
/* ------------------------------------------------------------------ */

function makeGrassTexture() {
  const rng = makeRng(5151);
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e4e4e4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const x = rng.range(0, w);
      const y = rng.range(0, h);
      const len = rng.range(2.5, 8);
      const lean = rng.range(-2.5, 2.5);
      const v = rng.range(0.74, 1.0);
      const b = Math.round(205 * v);
      ctx.strokeStyle = `rgba(${b},${Math.min(255, Math.round(222 * v))},${Math.round(190 * v)},0.55)`;
      ctx.lineWidth = rng.range(0.8, 1.8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - len);
      ctx.stroke();
    }
    // tiny dusk wildflower specks baked into the ground
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rng.pick(['rgba(255,225,170,.5)', 'rgba(255,200,215,.45)', 'rgba(225,215,255,.4)']);
      ctx.beginPath();
      ctx.arc(rng.range(0, w), rng.range(0, h), rng.range(0.6, 1.5), 0, TAU);
      ctx.fill();
    }
  });
}

function makeRippleTexture() {
  const rng = makeRng(5252);
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b9c2d8';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const y = rng.range(0, h);
      const x = rng.range(0, w);
      const len = rng.range(24, 120);
      const g = ctx.createLinearGradient(x, y, x + len, y);
      g.addColorStop(0, 'rgba(255,240,220,0)');
      g.addColorStop(0.5, `rgba(255,238,214,${rng.range(0.16, 0.42)})`);
      g.addColorStop(1, 'rgba(255,240,220,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = rng.range(1.2, 3.2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * 0.5, y + rng.range(-3, 3), x + len, y);
      ctx.stroke();
    }
  });
}

/* ------------------------------------------------------------------ */
/* foliage helpers                                                     */
/* ------------------------------------------------------------------ */

function leafCardMaterial(tex, timeU, windU) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.76,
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
        float sway = sin(uTime * 1.0 + ph) * 0.6 + sin(uTime * 2.1 + ph * 1.9) * 0.3;
        float flutter = sin(uTime * 5.2 + ph * 3.1 + position.y * 4.0) * 0.035;
        transformed.x += sway * 0.06 * bend * uWind + flutter * (0.6 + bend);
        transformed.z += sway * 0.045 * bend * uWind;
      #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-wilds-leaf-sway-v2';
  return mat;
}

function reedMaterial(tex, timeU, windU) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.06,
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
        float ph = iOrigin.z * 0.41 + iOrigin.x * 0.9;
        float bend = position.y;
        float sw = sin(uTime * 1.2 + ph) * 0.72 + sin(uTime * 2.35 + ph * 1.7) * 0.28;
        transformed.x += sw * 0.15 * bend * bend * uWind;
        transformed.z += cos(uTime * 1.05 + ph * 1.3) * 0.09 * bend * bend * uWind;
      #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-wilds-reed-sway-v2';
  return mat;
}

function instanced(geo, mat, list, { cast = true, receive = true } = {}) {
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
    s.set(sc * (p.sx ?? 1), p.sy ?? sc, sc * (p.sz ?? 1));
    m.compose(v, q, s);
    mesh.setMatrixAt(i, m);
    if (p.color) mesh.setColorAt(i, p.color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* 望江桥                                                              */
/* ------------------------------------------------------------------ */

function buildBridge(root, timeU, boxes, circles) {
  const deckMat = new THREE.MeshStandardMaterial({
    map: tiled(makeStone(812, '#7a718f'), 1, 1),
    color: '#d2c9e2',
    roughness: 0.86,
    metalness: 0.02,
  });
  const stoneB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0.02 }), { geometry: 'box', name: 'bridge-stone' });
  const deckB = new Batch(deckMat, { geometry: 'box', name: 'bridge-deck' });
  const cylB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: 'cyl', name: 'bridge-cyl' });
  const glowB = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'bridge-glow', cast: false, receive: false });

  const x0 = B.xMin;
  const x1 = B.xMax;
  const N = 38;
  const step = (x1 - x0) / N;
  const halfW = B.width / 2;

  for (let i = 0; i < N; i++) {
    const xa = x0 + i * step;
    const xb = xa + step;
    const xm = (xa + xb) / 2;
    const ya = bridgeHeight(xa);
    const yb = bridgeHeight(xb);
    const ym = (ya + yb) / 2;
    const slope = Math.atan2(yb - ya, xb - xa);
    const len = Math.hypot(xb - xa, yb - ya) + 0.05;
    // 桥面石板
    deckB.box(len, 0.34, B.width, xm, ym - 0.17, B.cz, { rz: slope, color: i % 2 ? '#dcd4ec' : '#cfc6e2' });
    // 拱下纵梁
    for (const dz of [-halfW + 0.44, halfW - 0.44]) {
      stoneB.box(len + 0.03, 0.64, 0.46, xm, ym - 0.62, B.cz + dz, { rz: slope, color: '#7b7290' });
    }
    // 两侧石栏：底座 / 中栏 / 扶手
    for (const side of [-1, 1]) {
      const zr = B.cz + side * (halfW - 0.22);
      stoneB.box(len + 0.05, 0.2, 0.34, xm, ym + 0.1, zr, { rz: slope, color: '#9a90b0' });
      stoneB.box(len + 0.05, 0.13, 0.26, xm, ym + 1.06, zr, { rz: slope, color: '#c9c0d8' });
      stoneB.box(len + 0.05, 0.08, 0.14, xm, ym + 0.64, zr, { rz: slope, color: '#b3a9c6' });
    }
  }

  // 望柱
  for (let x = x0 + 0.5; x <= x1 - 0.3; x += 4.15) {
    const y = bridgeHeight(x);
    for (const side of [-1, 1]) {
      const zr = B.cz + side * (halfW - 0.22);
      stoneB.box(0.28, 1.26, 0.32, x, y + 0.6, zr, { color: '#d8cfe6' });
      stoneB.box(0.36, 0.1, 0.4, x, y + 1.27, zr, { color: '#e6dff0' });
      stoneB.box(0.2, 0.14, 0.22, x, y + 1.39, zr, { color: '#cfc5df' });
    }
  }

  // 桥墩：六对石柱 + 横梁 + 分水尖（避开 x≈54 的货船航道）
  const pierXs = [24.0, 40.0, 58.0, 73.5, 90.0, 106.0];
  for (const px of pierXs) {
    const dy = bridgeHeight(px);
    const top = dy - 0.56;
    const bottom = -2.8;
    const h = top - bottom;
    for (const dz of [-2.7, 2.7]) {
      stoneB.box(1.25, h, 1.5, px, bottom + h / 2, B.cz + dz, { color: '#6f6688' });
      stoneB.box(1.0, h, 1.0, px, bottom + h / 2, B.cz + dz, { ry: Math.PI / 4, color: '#655c7e' });
    }
    stoneB.box(1.5, 0.62, 8.4, px, dy - 0.66, B.cz, { color: '#776e90' });
  }

  // 桥台：城市侧 + 野甸侧
  stoneB.box(1.8, 2.9, B.width, 9.9, -1.42, B.cz, { color: '#6a6184' });
  stoneB.box(6.8, 2.86, B.width, 119.0, -1.4, B.cz, { color: '#6a6184' });
  stoneB.box(1.5, 0.5, B.width + 0.3, 9.75, -0.19, B.cz, { color: '#857b9c' });

  // 桥头门牌（两端各一座）：望江桥
  const signTex = makeStreetSign('望江桥', 'WANGJIANG BRIDGE', '#234a56', 91);
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.62,
    metalness: 0.05,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: signTex,
    emissiveIntensity: 0.24,
  });
  const plaqueGeo = new THREE.PlaneGeometry(3.3, 1.1);
  for (const gx of [10.1, 121.3]) {
    const gy = bridgeHeight(gx);
    for (const side of [-1, 1]) {
      const gz = B.cz + side * 4.55;
      stoneB.box(0.5, 4.4, 0.5, gx, gy + 2.2, gz, { color: '#8a809f' });
      stoneB.box(0.74, 0.34, 0.74, gx, gy + 0.17, gz, { color: '#a79dbb' });
      stoneB.box(0.66, 0.2, 0.66, gx, gy + 4.42, gz, { color: '#b9afc9' });
      stoneB.box(0.12, 0.5, 0.12, gx, gy + 4.77, gz, { color: '#4a4458' });
      glowB.sphere(0.36, gx, gy + 5.12, gz, { color: new THREE.Color(2.2, 1.5, 0.84) });
      circles.push({ x: gx, z: gz, r: 0.34 });
    }
    stoneB.box(0.42, 0.42, 9.8, gx, gy + 4.3, B.cz, { color: '#7d7395' });
    stoneB.box(0.62, 0.16, 10.2, gx, gy + 4.6, B.cz, { color: '#968cae' });
    for (const face of [-1, 1]) {
      const pl = new THREE.Mesh(plaqueGeo, plaqueMat);
      pl.position.set(gx + face * 0.27, gy + 3.68, B.cz);
      pl.rotation.y = (face * Math.PI) / 2;
      root.add(pl);
    }
  }

  // 桥灯：单侧交替挑臂灯
  const lampXs = [19, 33, 47, 61, 75, 89, 103, 115.5];
  const lampSides = [-1, 1, -1, 1, -1, 1, -1, 1];
  for (let i = 0; i < lampXs.length; i++) {
    const lx = lampXs[i];
    const ly = bridgeHeight(lx);
    const side = lampSides[i];
    const lz = B.cz + side * (halfW - 0.22);
    stoneB.box(0.15, 3.35, 0.15, lx, ly + 1.65, lz, { color: '#3d3948' });
    stoneB.box(0.1, 0.1, 0.95, lx, ly + 3.34, lz - side * 0.42, { color: '#3d3948' });
    stoneB.box(0.1, 0.26, 0.1, lx, ly + 3.21, lz - side * 0.88, { color: '#3d3948' });
    glowB.sphere(0.32, lx, ly + 3.02, lz - side * 0.88, { color: new THREE.Color(2.3, 1.6, 0.92) });
    if (i === 1 || i === 3 || i === 5 || i === 7) {
      const light = new THREE.PointLight('#ffcf96', 9, 20, 1.8);
      light.position.set(lx, ly + 2.9, lz - side * 0.88);
      root.add(light);
    }
  }

  stoneB.build(root);
  deckB.build(root);
  cylB.build(root);
  glowB.build(root);
}

/* ------------------------------------------------------------------ */
/* 野甸地形                                                            */
/* ------------------------------------------------------------------ */

function buildTerrain(root) {
  const w = W.xMax - W.xMin;
  const d = W.zMax - W.zMin;
  const cx = (W.xMin + W.xMax) / 2;
  const cz = (W.zMin + W.zMax) / 2;
  const geo = new THREE.PlaneGeometry(w, d, 104, 106);
  geo.rotateX(-Math.PI / 2);
  geo.translate(cx, 0, cz);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cA = new THREE.Color('#5a7a44');
  const cB = new THREE.Color('#7b9152');
  const cDry = new THREE.Color('#a09a60');
  const cDirt = new THREE.Color('#96795c');
  const cSand = new THREE.Color('#a6977a');
  const cMud = new THREE.Color('#4c5a4a');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = wildHeight(x, z);
    pos.setY(i, h);
    // 草地底色
    const n1 = 0.5 + 0.5 * Math.sin(x * 0.37 + z * 0.21) * Math.cos(z * 0.29 - x * 0.13);
    tmp.copy(cA).lerp(cB, n1);
    const dry = smoothstep(0.62, 0.96, 0.5 + 0.5 * Math.sin(x * 0.085 + z * 0.06 + 2.1));
    if (dry > 0) tmp.lerp(cDry, dry * 0.55);
    // 土路
    const dp = distToPaths(x, z);
    const pk = 1 - smoothstep(1.0, 2.6, dp);
    if (pk > 0) tmp.lerp(cDirt, pk * (0.82 + 0.18 * n1));
    // 池塘泥岸
    const pd = Math.hypot(x - P.x, z - P.z);
    if (pd < 16.5) {
      const mk = 1 - smoothstep(13.2, 15.6, pd);
      if (mk > 0) tmp.lerp(cMud, mk * 0.78);
    }
    // 西岸沙土
    if (x < 126) {
      const sk = 1 - smoothstep(123.2, 125.8, x);
      if (sk > 0) tmp.lerp(cSand, sk * 0.7);
    }
    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: tiled(makeGrassTexture(), 26, 26),
    vertexColors: true,
    roughness: 0.97,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'wilds-terrain';
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ */
/* 树、灌木、石头、野花                                                */
/* ------------------------------------------------------------------ */

function buildFlora(root, timeU, rng, circles, windU) {
  const treeSpots = [];

  // ---- 乔木：Blender 树干 + 程序化叶卡树冠 ----
  const okSpot = (x, z, pathGap = 3.4, pondGap = 17.5) => {
    if (x < 127 || x > W.xMax - 4 || z < W.zMin + 4 || z > W.zMax - 4) return false;
    if (distToPaths(x, z) < pathGap) return false;
    if (Math.hypot(x - P.x, z - P.z) < pondGap) return false;
    if (x > 181 && x < 213 && z > -114 && z < -93) return false; // 村舍
    if (Math.hypot(x - 211, z + 110) < 8.5) return false; // 亭子
    for (const t of treeSpots) if (Math.hypot(x - t.x, z - t.z) < 5.2) return false;
    return true;
  };
  // 先放几棵构图树（桥尾两侧、路边、池塘东侧、亭子旁）
  const heroSpots = [
    [130.2, -143.8, 1.12],
    [131.0, -128.2, 1.0],
    [137.2, -137.6, 1.08],
    [143.5, -158.0, 1.05],
    [155.5, -133.2, 1.15],
    [160.5, -169.5, 1.0],
    [182.5, -163.0, 1.12],
    [196.5, -152.5, 1.06],
    [203.0, -117.5, 1.1],
    [170.5, -125.5, 0.98],
  ];
  for (const [x, z, s] of heroSpots) {
    if (okSpot(x, z, 3.0, 16.5)) treeSpots.push({ x, z, s });
  }
  // 再随机补一些
  for (let tries = 0; tries < 260 && treeSpots.length < 22; tries++) {
    const x = rng.range(127, W.xMax - 4);
    const z = rng.range(W.zMin + 4, W.zMax - 4);
    if (!okSpot(x, z)) continue;
    treeSpots.push({ x, z, s: rng.range(0.86, 1.2) });
  }

  const treePlacements = [];
  const cards = [[], [], []];
  const leafTints = ['#c6dcae', '#b2cd98', '#d9e4ac', '#efdcaa', '#a6c2a2', '#e2c9a4', '#c0d8c4'];
  const pushCard = (variant, x, y, z, size, rx, ry, rz, tint) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(size, size, size));
    cards[variant].push({ m, c: new THREE.Color(tint) });
  };
  const useHero = hasHero('tree');
  const fallbackTrunks = new Batch(new THREE.MeshStandardMaterial({ color: '#5a4338', roughness: 0.95 }), { geometry: 'taper', name: 'wilds-tree-trunks' });
  const fallbackCrowns = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), { geometry: 'sphere', name: 'wilds-tree-crowns' });
  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    const s = t.s;
    const gy = wildHeight(t.x, t.z);
    t.y = gy;
    const tr = makeRng(700 + i * 31);
    if (useHero) {
      treePlacements.push({ x: t.x, y: gy - 0.04, z: t.z, ry: tr() * TAU, s });
    } else {
      fallbackTrunks.cyl(0.46 * s, 4.6 * s, t.x, gy + 2.3 * s, t.z, { color: '#5a4338' });
      fallbackCrowns.sphere(5.2 * s, t.x, gy + 5.3 * s, t.z, { sy: 0.72, color: '#3f5a3c' });
    }
    circles.push({ x: t.x, z: t.z, r: 0.5 });
    const crownY = gy + 5.25 * s;
    const rx = 3.1 * s;
    const ry = 1.95 * s;
    const rz = 3.35 * s;
    for (let v = 0; v < 3; v++) {
      for (let k = 0; k < 22; k++) {
        let dx, dy, dz, rr;
        do {
          dx = tr.range(-1, 1);
          dy = tr.range(-1, 1);
          dz = tr.range(-1, 1);
          rr = dx * dx + dy * dy + dz * dz;
        } while (rr > 1 || rr < 0.06);
        const shrink = 0.52 + 0.48 * Math.cbrt(rr);
        const cxp = t.x + dx * rx * shrink;
        const cyp = Math.max(gy + 3.4, crownY + dy * ry * shrink + 0.25);
        const czp = t.z + dz * rz * shrink;
        pushCard(v, cxp, cyp, czp, tr.range(1.55, 2.35) * s, tr.range(-1.0, 1.0), tr() * TAU, tr.range(-0.85, 0.85), tr.pick(leafTints));
      }
    }
  }
  if (useHero) {
    const heroTrees = heroInstances('tree', treePlacements, { name: 'wilds-trees' });
    if (heroTrees) root.add(heroTrees);
  } else {
    fallbackTrunks.build(root);
    fallbackCrowns.build(root);
  }
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  for (let v = 0; v < 3; v++) {
    if (!cards[v].length) continue;
    const mat = leafCardMaterial(makeLeafTexture(v, 21 + v * 9), timeU, windU);
    const mesh = new THREE.InstancedMesh(leafGeo, mat, cards[v].length);
    for (let i = 0; i < cards[v].length; i++) {
      mesh.setMatrixAt(i, cards[v][i].m);
      mesh.setColorAt(i, cards[v][i].c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = 'wilds-foliage-' + v;
    root.add(mesh);
  }

  // ---- 灌木丛 ----
  const bushB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { geometry: 'sphere', name: 'wilds-bushes' });
  const bushCols = ['#33503a', '#3d5a3c', '#455a34', '#4d4f3a', '#3a4a44'];
  let bushN = 0;
  for (let tries = 0; tries < 420 && bushN < 92; tries++) {
    const x = rng.range(W.xMin + 2, W.xMax - 2);
    const z = rng.range(W.zMin + 2, W.zMax - 2);
    if (distToPaths(x, z) < 2.2) continue;
    if (Math.hypot(x - P.x, z - P.z) < 15.2) continue;
    if (x > 182 && x < 212 && z > -113 && z < -94) continue;
    if (Math.hypot(x - 211, z + 110) < 5.5) continue;
    const gy = wildHeight(x, z);
    const s = rng.range(0.8, 1.5);
    const n = rng.int(2, 3);
    for (let k = 0; k < n; k++) {
      const d = s * rng.range(0.7, 1.25);
      bushB.sphere(d, x + rng.range(-0.7, 0.7) * s, gy + d * 0.34, z + rng.range(-0.7, 0.7) * s, {
        sy: rng.range(0.62, 0.82),
        color: rng.pick(bushCols),
      });
    }
    bushN++;
  }
  bushB.build(root);

  // ---- 石头（大块的给碰撞） ----
  const rockB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { geometry: 'sphere', name: 'wilds-rocks' });
  const rockCols = ['#7d7690', '#6c6680', '#8a8298', '#736e86'];
  let rockN = 0;
  for (let tries = 0; tries < 200 && rockN < 34; tries++) {
    const x = rng.range(W.xMin + 3, W.xMax - 3);
    const z = rng.range(W.zMin + 3, W.zMax - 3);
    if (distToPaths(x, z) < 2.4) continue;
    const pd = Math.hypot(x - P.x, z - P.z);
    if (pd < 14.8 || pd > 18.5) continue;
    const gy = wildHeight(x, z);
    const s = rng.range(0.55, 1.25);
    rockB.sphere(1.0, x, gy + 0.16 * s, z, { sx: 1.25 * s, sy: 0.62 * s, sz: 0.95 * s, color: rng.pick(rockCols) });
    if (s > 0.78) {
      rockB.sphere(1.0, x + 0.75 * s, gy + 0.1 * s, z + 0.35 * s, { sx: 0.75 * s, sy: 0.45 * s, sz: 0.62 * s, color: rng.pick(rockCols) });
      circles.push({ x, z, r: 0.62 * s });
    }
    rockN++;
  }
  // 几块大石头点缀在草甸里
  for (const [x, z, s] of [[136, -152, 1.0], [152, -139, 0.85], [166, -167, 1.1], [184, -150, 0.9], [195, -129, 1.0], [174, -118, 0.8]]) {
    const gy = wildHeight(x, z);
    rockB.sphere(1.0, x, gy + 0.16 * s, z, { sx: 1.3 * s, sy: 0.66 * s, sz: 1.0 * s, color: rng.pick(rockCols) });
    rockB.sphere(1.0, x + 0.7 * s, gy + 0.1 * s, z - 0.4 * s, { sx: 0.7 * s, sy: 0.42 * s, sz: 0.6 * s, color: rng.pick(rockCols) });
    circles.push({ x, z, r: 0.66 * s });
  }
  rockB.build(root);

  // ---- 野花 ----
  const flowerB = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'wilds-flowers', cast: false, receive: false });
  const flowerCols = ['#ffd2dc', '#ffe8ae', '#fff6e6', '#e2bcff', '#ffb6a6', '#fff0c8'];
  let flowerN = 0;
  for (let tries = 0; tries < 900 && flowerN < 360; tries++) {
    const x = rng.range(W.xMin + 2, W.xMax - 4);
    const z = rng.range(W.zMin + 2, W.zMax - 4);
    if (distToPaths(x, z) < 1.4) continue;
    if (Math.hypot(x - P.x, z - P.z) < 14.2) continue;
    if (x > 183 && x < 211 && z > -112 && z < -95) continue;
    if (Math.hypot(x - 211, z + 110) < 4.6) continue;
    // 成簇分布
    if (Math.sin(x * 0.31 + z * 0.17) * Math.cos(z * 0.23 - x * 0.11) < 0.05) continue;
    const gy = wildHeight(x, z);
    const d = rng.range(0.1, 0.2);
    flowerB.sphere(d, x, gy + rng.range(0.16, 0.36), z, { color: new THREE.Color(rng.pick(flowerCols)).multiplyScalar(1.15) });
    flowerN++;
  }
  flowerB.build(root);

  return treeSpots;
}

/* ------------------------------------------------------------------ */
/* 镜水塘：水面、睡莲、荷花、芦苇                                      */
/* ------------------------------------------------------------------ */

function buildPond(root, timeU, rng, assets) {
  // 水面
  const rippleTex = tiled(makeRippleTexture(), 4, 4);
  const pondMat = new THREE.MeshStandardMaterial({
    map: rippleTex,
    color: '#4a5a94',
    roughness: 0.07,
    metalness: 0.55,
    envMapIntensity: 1.8,
    transparent: true,
    opacity: 0.9,
  });
  const pondGeo = new THREE.CircleGeometry(P.r + 0.42, 56);
  pondGeo.rotateX(-Math.PI / 2);
  const pond = new THREE.Mesh(pondGeo, pondMat);
  pond.name = 'mirror-pond';
  pond.position.set(P.x, P.waterY, P.z);
  pond.renderOrder = 1;
  root.add(pond);

  // 睡莲叶
  const padList = [];
  for (let i = 0; i < 52; i++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng.range(0.04, 1)) * (P.r - 1.4);
    const x = P.x + Math.cos(a) * rr;
    const z = P.z + Math.sin(a) * rr;
    padList.push({ x, y: P.waterY + 0.012 + rng() * 0.004, z, rx: -Math.PI / 2, rz: rng() * TAU, s: rng.range(0.42, 0.82) });
  }
  const padMat = new THREE.MeshStandardMaterial({
    map: makeLilyTexture(),
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.55,
    metalness: 0.04,
    color: '#d4e4c6',
  });
  const pads = instanced(new THREE.PlaneGeometry(1, 1), padMat, padList, { cast: false, receive: false });
  pads.name = 'wilds-lily-pads';
  root.add(pads);

  // 荷花（交叉面片）
  const lotusTex = makeLotusTexture();
  const lotusMat = new THREE.MeshStandardMaterial({
    map: lotusTex,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.7,
    metalness: 0,
    emissiveMap: lotusTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.16,
  });
  const p1 = new THREE.PlaneGeometry(1, 1);
  p1.translate(0, 0.5, 0);
  const p2 = p1.clone();
  p2.rotateY(Math.PI / 2);
  const lotusGeo = mergeGeometries([p1, p2], false);
  const lotusList = [];
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng.range(0.08, 1)) * (P.r - 2.2);
    lotusList.push({
      x: P.x + Math.cos(a) * rr,
      y: P.waterY - 0.01,
      z: P.z + Math.sin(a) * rr,
      ry: rng() * TAU,
      s: rng.range(0.34, 0.5),
    });
  }
  const lotus = instanced(lotusGeo, lotusMat, lotusList, { cast: false, receive: false });
  lotus.name = 'wilds-lotus';
  root.add(lotus);

  // 芦苇：塘畔一圈 + 西岸沿线
  const reedTex = makeReedTexture(5);
  const reedMat = reedMaterial(reedTex, timeU, (assets && assets.windU) || { value: 1 });
  const reedGeo = mergeGeometries([p1.clone(), p2.clone()], false);
  const reeds = [];
  for (let i = 0; i < 190; i++) {
    const a = rng() * TAU;
    const pd = rng.range(P.r + 0.1, P.rim - 1.2);
    const x = P.x + Math.cos(a) * pd;
    const z = P.z + Math.sin(a) * pd;
    if (distToPaths(x, z) < 1.35) continue;
    const gy = wildHeight(x, z);
    reeds.push({ x, y: gy - 0.06, z, ry: rng() * TAU, rx: rng.range(-0.07, 0.07), rz: rng.range(-0.07, 0.07), s: rng.range(0.95, 1.45), sy: rng.range(1.35, 2.05) });
  }
  for (let z = W.zMin + 1.5; z < W.zMax - 1.5; z += 1.25) {
    if (z > -142.6 && z < -129.1) continue; // 桥口
    if (z > -168.6 && z < -162.9) continue; // 小栈台
    if (rng.chance(0.2)) continue;
    const x = rng.range(W.xMin + 0.35, W.xMin + 2.4);
    if (distToPaths(x, z) < 1.15) continue;
    const gy = wildHeight(x, z);
    reeds.push({ x, y: gy - 0.05, z: z + rng.range(-0.4, 0.4), ry: rng() * TAU, rx: rng.range(-0.07, 0.07), rz: rng.range(-0.07, 0.07), s: rng.range(0.9, 1.4), sy: rng.range(1.3, 1.95) });
  }
  const reedMesh = instanced(reedGeo, reedMat, reeds, { cast: false, receive: false });
  reedMesh.name = 'wilds-reeds';
  root.add(reedMesh);

  return { pond, rippleTex };
}

/* ------------------------------------------------------------------ */
/* 小村舍、山坡亭、木栈台、小木船、路牌                                */
/* ------------------------------------------------------------------ */

function addCottage(K, { x, z, w, d, h, wall, roof, seed, windows = 2, door = true, chimney = false, sprite = true }) {
  const { struct, roofB, woodB, glowB, boxes, assets, root } = K;
  const y0 = wildHeight(x, z);
  // 石基（往下埋，避免坡地悬空）
  struct.box(w + 0.24, 1.5, d + 0.24, x, y0 - 0.5, z, { color: '#7d7590' });
  // 墙体
  struct.box(w, h, d, x, y0 + 0.25 + h / 2, z, { color: wall });
  // 屋檐木梁
  woodB.box(w + 0.3, 0.16, d + 0.3, x, y0 + 0.25 + h - 0.06, z, { color: '#4a3226' });
  // 四坡屋顶
  roofB.box(w + 1.0, h * 0.62 + 0.5, d + 1.0, x, y0 + 0.25 + h + 0.02, z, { color: roof });
  // 烟囱
  if (chimney) {
    struct.box(0.6, 1.7, 0.6, x + w * 0.24, y0 + 0.25 + h + h * 0.42 + 0.4, z - d * 0.16, { color: '#6d6580' });
    struct.box(0.74, 0.16, 0.74, x + w * 0.24, y0 + 0.25 + h + h * 0.42 + 1.28, z - d * 0.16, { color: '#544c68' });
  }
  const rng = makeRng(seed);
  // 窗（朝向 -Z 与 -X，来客从南边和西边看见）
  const winY = y0 + 0.25 + h * 0.58;
  const warm = new THREE.Color(1.9, 1.28, 0.66);
  const warm2 = new THREE.Color(1.5, 1.05, 0.62);
  const zFace = z - d / 2 - 0.035;
  for (let i = 0; i < windows; i++) {
    const wx = x - w * 0.28 + (i * w * 0.5) / Math.max(1, windows - 1 || 1);
    const px = windows === 1 ? x + w * 0.2 : wx;
    glowB.box(0.74, 0.86, 0.06, px, winY, zFace, { color: i === 0 ? warm : warm2 });
    woodB.box(0.92, 0.1, 0.1, px, winY + 0.48, zFace - 0.02, { color: '#3d2a20' });
    woodB.box(0.92, 0.1, 0.1, px, winY - 0.48, zFace - 0.02, { color: '#3d2a20' });
    woodB.box(0.07, 0.86, 0.08, px, winY, zFace - 0.02, { color: '#3d2a20' });
  }
  const xFace = x - w / 2 - 0.035;
  glowB.box(0.06, 0.8, 0.66, xFace, winY, z + d * 0.18, { color: warm2 });
  woodB.box(0.1, 0.1, 0.84, xFace - 0.02, winY + 0.45, z + d * 0.18, { color: '#3d2a20' });
  woodB.box(0.1, 0.1, 0.84, xFace - 0.02, winY - 0.45, z + d * 0.18, { color: '#3d2a20' });
  // 门（-Z 面，带门檐小灯）
  if (door) {
    const dx = x + w * 0.28;
    woodB.box(0.92, 1.95, 0.1, dx, y0 + 0.25 + 0.98, zFace - 0.02, { color: '#3b261c' });
    woodB.box(1.16, 0.14, 0.22, dx, y0 + 0.25 + 2.02, zFace - 0.06, { color: '#55392a' });
    glowB.sphere(0.16, dx + 0.72, y0 + 0.25 + 2.1, zFace - 0.16, { color: new THREE.Color(2.4, 1.65, 0.95) });
  }
  if (sprite) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.glowTex, color: '#ffb46a', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    s.scale.set(5.5, 3.0, 1);
    s.position.set(x, winY + 0.1, z - d / 2 - 0.5);
    root.add(s);
  }
  boxes.push({ xMin: x - w / 2 - 0.16, xMax: x + w / 2 + 0.16, zMin: z - d / 2 - 0.16, zMax: z + d / 2 + 0.16 });
  return y0;
}

function buildHamlet(root, assets, rng, boxes, circles) {
  const struct = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }), { geometry: 'box', name: 'wilds-struct' });
  const woodB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), { geometry: 'box', name: 'wilds-wood' });
  const cylB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84 }), { geometry: 'cyl', name: 'wilds-cyl' });
  const glowB = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'wilds-glow', cast: false, receive: false });
  const glowBoxB = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'box', name: 'wilds-glow-box', cast: false, receive: false });
  const roofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.translate(0, 0.5, 0);
  const roofB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: roofGeo, name: 'wilds-roofs' });

  const K = { struct, roofB, woodB, glowB: glowBoxB, boxes, assets, root };

  // ---- 小村舍 ----
  addCottage(K, { x: 188, z: -100, w: 7.0, d: 5.4, h: 3.0, wall: '#c8b396', roof: '#3d3852', seed: 301, windows: 2, door: true });
  addCottage(K, { x: 199, z: -99, w: 8.2, d: 6.2, h: 3.6, wall: '#b7a084', roof: '#35304a', seed: 302, windows: 2, door: true, chimney: true });
  addCottage(K, { x: 206, z: -108, w: 6.0, d: 5.0, h: 2.8, wall: '#c2ad98', roof: '#443c56', seed: 303, windows: 1, door: true, sprite: false });
  addCottage(K, { x: 185, z: -108, w: 4.0, d: 3.4, h: 2.2, wall: '#9c8a76', roof: '#3a344c', seed: 304, windows: 1, door: false, sprite: false });
  const hamletLight = new THREE.PointLight('#ffc98a', 11, 24, 1.8);
  hamletLight.position.set(195, wildHeight(195, -104) + 3.2, -104);
  root.add(hamletLight);

  // ---- 东北山坡六角木亭 ----
  {
    const px = 211, pz = -110;
    const y0 = wildHeight(px, pz);
    cylB.cyl(5.4, 0.16, px, y0 - 0.02, pz, { color: '#7a728e' });
    cylB.cyl(4.6, 0.2, px, y0 + 0.08, pz, { color: '#948ba8' });
    const posts = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + Math.PI / 6;
      const x = px + Math.cos(a) * 2.05;
      const z = pz + Math.sin(a) * 2.05;
      posts.push(new THREE.Vector3(x, y0 + 0.2 + 1.45, z));
      cylB.cyl(0.2, 2.9, x, y0 + 0.2 + 1.45, z, { color: '#7a3b30' });
      circles.push({ x, z, r: 0.2 });
    }
    for (let k = 0; k < 6; k++) {
      const a = posts[k];
      const b = posts[(k + 1) % 6];
      cylB.beam(new THREE.Vector3(a.x, a.y + 1.42, a.z), new THREE.Vector3(b.x, b.y + 1.42, b.z), 0.16, { color: '#6b342c' });
      cylB.beam(new THREE.Vector3(a.x, a.y - 0.15, a.z), new THREE.Vector3(b.x, b.y - 0.15, b.z), 0.11, { color: '#6b342c' });
    }
    // 两层六角攒尖顶
    const roof6 = new THREE.ConeGeometry(1, 1, 6, 1);
    roof6.translate(0, 0.5, 0);
    const roof6B = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84 }), { geometry: roof6, name: 'wilds-pavilion-roof' });
    roof6B.box(6.4, 1.55, 6.4, px, y0 + 3.18, pz, { ry: 0, color: '#3b3550' });
    roof6B.box(3.4, 1.15, 3.4, px, y0 + 4.3, pz, { ry: 0, color: '#463f5c' });
    roof6B.build(root);
    cylB.cyl(0.22, 0.75, px, y0 + 5.42, pz, { color: '#c9974a' });
    glowB.sphere(0.36, px, y0 + 2.95, pz, { color: new THREE.Color(2.4, 1.65, 0.95) });
    const pvLight = new THREE.PointLight('#ffc98a', 6.5, 15, 1.8);
    pvLight.position.set(px, y0 + 2.8, pz);
    root.add(pvLight);
    // 亭中一条木凳
    woodB.box(1.8, 0.09, 0.42, px + 1.25, y0 + 0.62, pz - 0.3, { ry: 0.4, color: '#7d5f44' });
    woodB.box(0.12, 0.4, 0.36, px + 0.8, y0 + 0.42, pz - 0.46, { color: '#5c4534' });
    woodB.box(0.12, 0.4, 0.36, px + 1.7, y0 + 0.42, pz - 0.14, { color: '#5c4534' });
  }

  // ---- 西岸小木栈台 ----
  const D = W.dock;
  {
    const zc = (D.zMin + D.zMax) / 2;
    const len = D.zMax - D.zMin;
    const x0 = D.xMin;
    const x1 = W.xMin + 0.25;
    const plankCols = ['#8a6a4c', '#94724f', '#7d5f44', '#9c7a55', '#83644a'];
    const pw = 0.32;
    for (let x = x0; x < x1; x += pw) {
      woodB.box(pw - 0.02, 0.1, len, x + pw / 2, D.y - 0.05 + rng.range(-0.012, 0.012), zc, { color: rng.pick(plankCols) });
    }
    // 边梁
    woodB.box(x1 - x0, 0.16, 0.2, (x0 + x1) / 2, D.y - 0.2, D.zMin + 0.1, { color: '#5a4434' });
    woodB.box(x1 - x0, 0.16, 0.2, (x0 + x1) / 2, D.y - 0.2, D.zMax - 0.1, { color: '#5a4434' });
    woodB.box(0.2, 0.16, len, x0 + 0.1, D.y - 0.2, zc, { color: '#5a4434' });
    // 木桩
    for (const px of [x0 + 0.35, (x0 + x1) / 2, x1 - 0.4]) {
      for (const pz of [D.zMin + 0.25, D.zMax - 0.25]) {
        cylB.cyl(0.24, 2.9, px, -1.35, pz, { color: '#57412f' });
        cylB.cyl(0.3, 0.1, px, D.y + 0.12, pz, { color: '#6d5440' });
      }
    }
    // 码头灯
    for (const [lx, lz] of [[x0 + 0.25, D.zMin + 0.2], [x0 + 0.25, D.zMax - 0.2]]) {
      cylB.cyl(0.12, 1.35, lx, D.y + 0.62, lz, { color: '#3d3948' });
      glowB.sphere(0.26, lx, D.y + 1.42, lz, { color: new THREE.Color(2.3, 1.6, 0.92) });
    }
    const dockLight = new THREE.PointLight('#ffcf96', 6, 13, 1.8);
    dockLight.position.set(x0 + 0.6, D.y + 1.5, zc);
    root.add(dockLight);
    // 碰撞：三面栏（东侧开口通向野甸）
    boxes.push({ xMin: x0 - 0.35, xMax: x1, zMin: D.zMin - 0.35, zMax: D.zMin });
    boxes.push({ xMin: x0 - 0.35, xMax: x1, zMin: D.zMax, zMax: D.zMax + 0.35 });
    boxes.push({ xMin: x0 - 0.4, xMax: x0, zMin: D.zMin - 0.35, zMax: D.zMax + 0.35 });
  }

  // ---- 泊在栈台边的小木船 ----
  const boat = new THREE.Group();
  boat.name = 'wilds-boat';
  {
    const hullMat = new THREE.MeshStandardMaterial({ color: '#4c3a32', roughness: 0.86 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#7a5a40', roughness: 0.8 });
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), hullMat);
    hull.scale.set(1.35, 0.62, 4.1);
    hull.position.y = 0.06;
    boat.add(hull);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), trimMat);
    inner.scale.set(1.12, 0.2, 3.5);
    inner.position.y = 0.27;
    boat.add(inner);
    for (const dz of [-0.85, 0.55]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.07, 0.3), trimMat);
      seat.position.set(0, 0.3, dz);
      boat.add(seat);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 2.6, 6), trimMat);
    pole.position.set(0.34, 0.35, 0.2);
    pole.rotation.x = Math.PI / 2 - 0.08;
    pole.rotation.z = 0.14;
    boat.add(pole);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb066').multiplyScalar(3) }));
    lantern.position.set(0, 0.58, 1.62);
    boat.add(lantern);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.glowTex, color: '#ffb066', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.scale.set(2.2, 2.2, 1);
    glow.position.copy(lantern.position);
    boat.add(glow);
    boat.position.set(116.6, -0.66, -169.9);
    boat.rotation.y = 0.12;
    root.add(boat);
  }

  // ---- 桥尾路牌：城外野甸 ----
  {
    const sx = 124.7, sz = -131.0;
    const gy = wildHeight(sx, sz);
    woodB.box(0.14, 2.35, 0.14, sx, gy + 1.12, sz, { color: '#5a3f2c' });
    woodB.box(0.5, 0.12, 0.3, sx, gy + 0.06, sz, { color: '#6b4c34' });
    const tex = makeBoard('城外野甸', { sub: 'THE WILDS · 望江桥东', w: 768, h: 256, bg: '#4a2f22', fg: '#ffe7bd', accent: '#ffcf8a', seed: 92 });
    const bm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.74, emissive: new THREE.Color('#ffffff'), emissiveMap: tex, emissiveIntensity: 0.14 });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.67), bm);
    board.position.set(sx, gy + 1.86, sz + 0.09);
    board.rotation.y = 0.22;
    root.add(board);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.72, 0.07), new THREE.MeshStandardMaterial({ color: '#4a3226', roughness: 0.85 }));
    back.position.set(sx, gy + 1.86, sz + 0.045);
    back.rotation.y = 0.22;
    root.add(back);
    circles.push({ x: sx, z: sz, r: 0.2 });
  }

  struct.build(root);
  woodB.build(root);
  cylB.build(root);
  glowB.build(root);
  glowBoxB.build(root);
  roofB.build(root);

  return { boat, hamletLight };
}

/* ------------------------------------------------------------------ */
/* 边界                                                                */
/* ------------------------------------------------------------------ */

function buildBoundaries(boxes, circles) {
  // 桥栏两侧
  boxes.push({ xMin: 8.8, xMax: 123.0, zMin: B.zMin - 0.25, zMax: B.zMin + 0.5 });
  boxes.push({ xMin: 8.8, xMax: 123.0, zMin: B.zMax - 0.5, zMax: B.zMax + 0.25 });
  // 桥面以外、横街东端的江面：封住桥栏外侧，防止从路口沿桥边走出江面
  boxes.push({ xMin: 8.6, xMax: 122.6, zMin: B.zMin - 4.0, zMax: B.zMin - 0.25 });
  boxes.push({ xMin: 8.6, xMax: 122.6, zMin: B.zMax + 0.25, zMax: B.zMax + 4.0 });
  // 野甸北 / 南 / 东
  boxes.push({ xMin: 121.8, xMax: W.xMax + 0.6, zMin: W.zMax + 0.2, zMax: W.zMax + 1.2 });
  boxes.push({ xMin: 121.8, xMax: W.xMax + 0.6, zMin: W.zMin - 1.2, zMax: W.zMin - 0.2 });
  boxes.push({ xMin: W.xMax - 0.4, xMax: W.xMax + 0.6, zMin: W.zMin - 1.2, zMax: W.zMax + 1.2 });
  // 西岸河堤（留出望江桥口与小栈台口）
  boxes.push({ xMin: 121.6, xMax: 122.55, zMin: W.zMin - 0.6, zMax: W.dock.zMin - 0.3 });
  boxes.push({ xMin: 121.6, xMax: 122.55, zMin: W.dock.zMax + 0.3, zMax: B.zMin - 0.25 });
  boxes.push({ xMin: 121.6, xMax: 122.55, zMin: B.zMax + 0.25, zMax: W.zMax + 0.4 });
  // 镜水塘：不能走进水里
  circles.push({ x: P.x, z: P.z, r: P.r });
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */

export function createWilds(scene, mats, assets) {
  const root = new THREE.Group();
  root.name = 'wilds';
  scene.add(root);
  const rng = makeRng(9091);
  const timeU = { value: 0 };
  const boxes = [];
  const circles = [];
  const bikes = [];
  const interactables = [];

  buildBridge(root, timeU, boxes, circles);
  buildTerrain(root);
  const wildsWindU = (assets && assets.windU) || { value: 1 };
  const treeSpots = buildFlora(root, timeU, rng, circles, wildsWindU);
  const { pond, rippleTex } = buildPond(root, timeU, rng, assets);
  const { boat } = buildHamlet(root, assets, rng, boxes, circles);
  buildBoundaries(boxes, circles);

  // 两辆可骑电动车：桥头城里侧 + 桥尾野甸侧
  const ebikeSpots = [
    { id: 'ebike-3', x: 7.4, z: -133.5, yaw: -Math.PI / 2 + 0.12, tint: '#a9c6de' },
    { id: 'ebike-4', x: 126.6, z: -132.9, yaw: -Math.PI / 2 - 0.16, tint: '#e8c27a' },
  ];
  for (const s of ebikeSpots) {
    const b = makeRideable('ebike', { id: s.id, x: s.x, z: s.z, yaw: s.yaw, tint: s.tint, name: 'ride-' + s.id });
    root.add(b.group);
    bikes.push(b);
  }

  return {
    group: root,
    boxes,
    circles,
    bikes,
    interactables,
    treeSpots,
    info: {
      ebikes: bikes.length,
      trees: treeSpots.length,
      bridge: { xMin: B.xMin, xMax: B.xMax, zMin: B.zMin, zMax: B.zMax, rise: B.rise },
      pond: { x: P.x, z: P.z, r: P.r },
    },
    update(time, dt) {
      timeU.value = time;
      // 塘面涟漪缓缓流动
      rippleTex.offset.set(time * 0.009, Math.sin(time * 0.11) * 0.025);
      // 小木船随波轻晃
      boat.position.y = -0.66 + Math.sin(time * 0.9) * 0.03;
      boat.rotation.z = Math.sin(time * 0.72) * 0.028;
      boat.rotation.x = Math.sin(time * 0.58 + 1.1) * 0.018;
    },
  };
}
