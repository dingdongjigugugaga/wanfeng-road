import * as THREE from 'three';
import { Batch, canvasTexture, makeRng, tiled, TAU } from './utils.js';
import { ALLEY, LAYOUT } from './layout.js';
import { makeBrickMaps, makeFacade, makeBoard, makeShopfront, makeVendingDisplay } from './textures.js';
import { hasHero, heroInstances } from './heroes.js';

/**
 * 灯影巷 —— 晚风路西侧的新巷子街区
 * ------------------------------------------------------------------
 * 从星河里路口北侧的口子进去是一条南北向窄巷（主巷），两侧是带骑楼雨棚、
 * 竖招牌、红灯笼、旧式店面与空调外机的窄面宽小楼；中段和北段各有一条横巷
 * 通到西侧平行的小巷，围成一圈可以绕行的「回」字。
 *
 * 这一片区是纯氛围街区：可自由步行探索，有 5 间亮着灯的小店门脸、架空电线、
 * 挂灯、换气扇蒸汽、售货机、垃圾桶、旧式排水沟和雨夜霓虹；没有新增任务或交互。
 */

const Y0 = 0.13; // 巷子铺地标高（与人行道 / 步道一致）

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function facadeMat(opts, { emissiveIntensity = 0.82, size = 512 } = {}) {
  const { map, emissiveMap } = makeFacade({ ...opts, size });
  return new THREE.MeshStandardMaterial({
    map,
    emissiveMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.9,
    metalness: 0,
  });
}

function boardMat(text, opts, emissiveIntensity = 1.35) {
  const tex = makeBoard(text, opts);
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.62,
    metalness: 0,
  });
}

function shopMat(seed, { title, tone = 'warm' }, emissiveIntensity = 0.95) {
  const tex = makeShopfront(seed, { title, tone });
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.58,
    metalness: 0.02,
  });
}

function stripeTexture(a, b, stripes = 10) {
  return canvasTexture(
    512,
    64,
    (ctx, w, h) => {
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? a : b;
        ctx.fillRect(Math.floor((i * w) / stripes), 0, Math.ceil(w / stripes) + 1, h);
      }
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,0.12)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { wrap: true, anisotropy: 4 },
  );
}

function addBox(list, xMin, xMax, zMin, zMax) {
  list.push({ xMin, xMax, zMin, zMax });
}
function addCircle(list, x, z, r) {
  list.push({ x, z, r });
}

/* ------------------------------------------------------------------ */
/* ground: wet brick lanes, gutter channels, drain grates              */
/* ------------------------------------------------------------------ */

function buildGround(root) {
  const brick = makeBrickMaps(606);
  const mat = new THREE.MeshStandardMaterial({
    map: tiled(brick.map, 16, 50),
    bumpMap: tiled(brick.bump, 16, 50),
    bumpScale: 0.9,
    roughness: 0.72,
    metalness: 0.06,
    color: '#b3a9c4',
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(34.2, 101.0), mat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-39.3, Y0 - 0.002, -78.1);
  ground.receiveShadow = true;
  ground.name = 'alley-ground';
  root.add(ground);

  // 巷子中间的旧石排水沟（两条纵沟 + 两条横沟）
  const gutterMat = new THREE.MeshStandardMaterial({ color: '#3c3747', roughness: 0.34, metalness: 0.2 });
  const gutter = new Batch(gutterMat, { geometry: 'box', cast: false, receive: true, name: 'alley-gutters' });
  gutter.box(0.34, 0.012, 96.0, -33.3, Y0 + 0.008, -80.1, { color: '#3c3747' });
  gutter.box(0.32, 0.012, 55.2, -46.8, Y0 + 0.008, -59.6, { color: '#3a3544' });
  gutter.box(13.2, 0.012, 0.32, -40.0, Y0 + 0.008, -85.7, { color: '#3c3747' });
  gutter.box(13.2, 0.012, 0.32, -40.0, Y0 + 0.008, -33.7, { color: '#3a3544' });
  // 巷口与横街衔接处的一条石门槛
  gutter.box(3.8, 0.016, 0.34, -33.3, Y0 + 0.006, -127.95, { color: '#463f52' });
  gutter.build(root);

  // 铁栅排水篦子
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e1c24', roughness: 0.48, metalness: 0.62 });
  const grate = new Batch(ironMat, { geometry: 'box', cast: false, receive: true, name: 'alley-grates' });
  const grates = [
    [-33.3, -122.4, 0, 0],
    [-33.3, -104.6, 0, 0],
    [-33.3, -82.2, 0, 0],
    [-33.3, -58.4, 0, 0],
    [-33.3, -40.2, 0, 0],
    [-46.8, -70.4, 0, 0],
    [-46.8, -47.0, 0, 0],
    [-40.1, -85.7, Math.PI / 2, 0],
    [-40.1, -33.7, Math.PI / 2, 0],
  ];
  for (const [gx, gz, rot] of grates) {
    const along = Math.abs(rot) > 0.1 ? 0.62 : 0.4; // x size
    const across = Math.abs(rot) > 0.1 ? 0.4 : 0.62; // z size
    grate.box(along + 0.1, 0.022, across + 0.08, gx, Y0 + 0.018, gz, { color: '#17161d' });
    // 栅条
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      if (Math.abs(rot) > 0.1) {
        grate.box(0.03, 0.028, across, gx + t * along, Y0 + 0.024, gz, { color: '#5b5d6c' });
      } else {
        grate.box(along, 0.028, 0.03, gx, Y0 + 0.024, gz + t * across, { color: '#5b5d6c' });
      }
    }
  }
  grate.build(root);
}

/* ------------------------------------------------------------------ */
/* building shells + facades                                           */
/* ------------------------------------------------------------------ */

function buildBlocks(root, boxes) {
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.04 });
  const bodies = new Batch(bodyMat, { geometry: 'box', cast: true, receive: true, name: 'alley-bodies' });
  const trims = new Batch(trimMat, { geometry: 'box', cast: true, receive: true, name: 'alley-trims' });
  const tanks = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0.1 }), {
    geometry: 'cyl',
    cast: true,
    receive: true,
    name: 'alley-roof-tanks',
  });
  const rng = makeRng(8806);
  const facades = new THREE.Group();
  facades.name = 'alley-facades';
  root.add(facades);
  const blockList = [];

  const addFacade = (b, face, seedOffset) => {
    const w = face === 'E' || face === 'W' ? b.z1 - b.z0 : b.x1 - b.x0;
    const cols = Math.max(2, Math.round(w / 2.9));
    const floors = Math.max(2, Math.round(b.h / 3.15));
    const wall = face === 'S' || face === 'N' ? b.wallSide || b.wall : b.wall;
    const trim = face === 'S' || face === 'N' ? b.trimSide || b.trim : b.trim;
    const mat = facadeMat(
      {
        seed: b.seed + seedOffset,
        cols,
        floors,
        wall,
        trim,
        warmProb: b.warmProb ?? 0.36,
        coolProb: 0.08,
        balconies: b.balconies ?? true,
        ac: false,
        door: !(b.noDoorFaces && b.noDoorFaces.includes(face)),
      },
      { emissiveIntensity: b.emissive ?? 0.82, size: 512 },
    );
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, b.h), mat);
    plane.receiveShadow = true;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    if (face === 'W') {
      plane.rotation.y = -Math.PI / 2;
      plane.position.set(b.x0 - 0.025, Y0 + b.h / 2, cz);
    } else if (face === 'E') {
      plane.rotation.y = Math.PI / 2;
      plane.position.set(b.x1 + 0.025, Y0 + b.h / 2, cz);
    } else if (face === 'S') {
      plane.rotation.y = Math.PI;
      plane.position.set(cx, Y0 + b.h / 2, b.z0 - 0.025);
    } else {
      plane.position.set(cx, Y0 + b.h / 2, b.z1 + 0.025);
    }
    facades.add(plane);
  };

  for (const b of blockListSpecs) {
    blockList.push(b);
    const w = b.x1 - b.x0;
    const d = b.z1 - b.z0;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    // 主体
    bodies.box(w, b.h, d, cx, Y0 + b.h / 2, cz, { color: b.wall });
    // 女儿墙 / 檐口压顶
    trims.box(w + 0.34, 0.26, d + 0.34, cx, Y0 + b.h + 0.1, cz, { color: b.trim });
    trims.box(w + 0.5, 0.12, d + 0.5, cx, Y0 + b.h + 0.26, cz, { color: '#2b2736' });
    // 一层与二层之间的腰线
    trims.box(w + 0.12, 0.14, d + 0.12, cx, Y0 + 3.25, cz, { color: b.trim });
    // 屋顶水箱 / 杂物，给巷子上空一点剪影
    if (b.roofTank !== false) {
      const tx = cx + rng.range(-w * 0.22, w * 0.22);
      const tz = cz + rng.range(-d * 0.22, d * 0.22);
      tanks.cyl(1.15, 1.35, tx, Y0 + b.h + 0.78, tz, { color: '#5b566c' });
      tanks.cyl(1.28, 0.12, tx, Y0 + b.h + 1.48, tz, { color: '#403c50' });
      trims.box(0.9, 0.45, 1.15, cx + rng.range(-w * 0.28, w * 0.28), Y0 + b.h + 0.52, cz - d * 0.2, { color: '#39354a' });
    }
    // 外墙立管
    for (const px of [b.x0 + 0.16, b.x1 - 0.16]) {
      tanks.cyl(0.15, b.h - 0.4, px, Y0 + (b.h - 0.4) / 2, b.z1 - 0.25, { color: '#2f2c38' });
    }
    for (const face of b.faces || []) addFacade(b, face, face.charCodeAt(0));
    // 碰撞盒
    addBox(boxes, b.x0, b.x1, b.z0, b.z1);
  }

  bodies.build(root);
  trims.build(root);
  tanks.build(root);
  return { blockList, facades };
}

/* 所有建筑体块（x0<x1, z0<z1）与朝向巷道的立面 */
const blockListSpecs = [
  // 主巷东侧（立面朝西 W，巷口转角楼另带朝南立面）
  { id: 'E1', x0: -31.4, x1: -23.8, z0: -128.2, z1: -106.8, h: 11.4, wall: '#6e6f88', trim: '#9c9eb8', wallSide: '#77758b', trimSide: '#a5a1b6', seed: 4101, faces: ['W', 'S'], warmProb: 0.38, roofTank: true },
  { id: 'E2', x0: -31.4, x1: -23.8, z0: -106.8, z1: -86.0, h: 9.4, wall: '#897680', trim: '#b0a0aa', seed: 4111, faces: ['W'], warmProb: 0.4, balconies: false },
  { id: 'E3', x0: -31.4, x1: -23.8, z0: -86.0, z1: -64.2, h: 12.2, wall: '#7b7890', trim: '#9b99b0', seed: 4121, faces: ['W'], warmProb: 0.34 },
  { id: 'E4', x0: -31.4, x1: -23.8, z0: -64.2, z1: -46.6, h: 8.8, wall: '#967f74', trim: '#b9a69c', seed: 4131, faces: ['W'], warmProb: 0.42, balconies: false },
  { id: 'E5', x0: -31.4, x1: -23.8, z0: -46.6, z1: -32.0, h: 10.6, wall: '#6c6a82', trim: '#9492aa', seed: 4141, faces: ['W'], warmProb: 0.36 },

  // 主巷西侧：南段大块（B1，东/西/北三面朝巷），中段三连楼（B2a/b/c，东西两面朝巷），北端横向收口（B4）
  { id: 'B1', x0: -48.4, x1: -35.2, z0: -128.2, z1: -87.4, h: 10.9, wall: '#7c7488', trim: '#a59eb0', wallSide: '#736c82', trimSide: '#9b95a8', seed: 4201, faces: ['E', 'N', 'S'], warmProb: 0.36 },
  { id: 'B2a', x0: -45.2, x1: -35.2, z0: -84.0, z1: -66.0, h: 9.6, wall: '#847580', trim: '#ad9ea8', seed: 4211, faces: ['E', 'W', 'S'], warmProb: 0.4, balconies: false },
  { id: 'B2b', x0: -45.2, x1: -35.2, z0: -66.0, z1: -48.0, h: 11.0, wall: '#727189', trim: '#9b9ab2', seed: 4221, faces: ['E', 'W'], warmProb: 0.36 },
  { id: 'B2c', x0: -45.2, x1: -35.2, z0: -48.0, z1: -35.6, h: 8.6, wall: '#907c72', trim: '#b8a49a', seed: 4231, faces: ['E', 'W', 'N'], warmProb: 0.42, balconies: false },
  { id: 'B3', x0: -56.0, x1: -35.2, z0: -32.0, z1: -28.0, h: 8.8, wall: '#716d84', trim: '#9894ac', seed: 4241, faces: ['S'], warmProb: 0.34 },
  { id: 'B4', x0: -35.2, x1: -31.4, z0: -32.0, z1: -28.0, h: 9.4, wall: '#7e6c74', trim: '#aa99a2', seed: 4251, faces: ['S'], warmProb: 0.42, balconies: false, roofTank: false },

  // 西巷西侧（C 排，立面朝东 E）
  { id: 'C1', x0: -56.0, x1: -48.4, z0: -128.2, z1: -104.0, h: 11.6, wall: '#6b6b82', trim: '#9697b0', seed: 4301, faces: ['E'], warmProb: 0.36 },
  { id: 'C2', x0: -56.0, x1: -48.4, z0: -104.0, z1: -80.0, h: 9.2, wall: '#897a7e', trim: '#b1a2a6', seed: 4311, faces: ['E'], warmProb: 0.4, balconies: false },
  { id: 'C3', x0: -56.0, x1: -48.4, z0: -80.0, z1: -56.0, h: 10.8, wall: '#76738a', trim: '#a09db2', seed: 4321, faces: ['E'], warmProb: 0.34 },
  { id: 'C4', x0: -56.0, x1: -48.4, z0: -56.0, z1: -32.0, h: 9.0, wall: '#8f7e76', trim: '#b7a69c', seed: 4331, faces: ['E'], warmProb: 0.42, balconies: false },
];

/* ------------------------------------------------------------------ */
/* shopfronts, signs, awnings                                          */
/* ------------------------------------------------------------------ */

function addShopfront(root, { x, y, z, w, h, ry, seed, title, tone = 'warm', emissive = 0.95, frameColor = '#2b1c1b' }) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shopMat(seed, { title, tone }, emissive));
  g.add(front);
  // 深色木门套 + 下槛
  const frameMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.82 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, 0.12, 0.1), frameMat);
  top.position.set(0, h / 2 + 0.05, 0.02);
  g.add(top);
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, 0.14, 0.14), frameMat);
  bottom.position.set(0, -h / 2 - 0.05, 0.03);
  g.add(bottom);
  for (const sx of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.12, h + 0.14, 0.1), frameMat);
    jamb.position.set(sx * (w / 2 + 0.06), 0, 0.02);
    g.add(jamb);
  }
  root.add(g);
  return g;
}

function addSignBoard(root, { x, y, z, w, h, ry, text, opts = {}, emissive = 1.5 }) {
  const mat = boardMat(text, { w: 512, h: 192, fontPx: 116, seed: 1, ...opts }, emissive);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plane.position.z = 0.055;
  g.add(plane);
  // 木框 / 金属框 + 背板
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.1, 0.1), new THREE.MeshStandardMaterial({ color: '#231b1e', roughness: 0.66, metalness: 0.25 }));
  g.add(frame);
  // 顶上小雨檐
  const hood = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.06, 0.26), new THREE.MeshStandardMaterial({ color: '#2d2a3c', roughness: 0.7, metalness: 0.25 }));
  hood.position.set(0, h / 2 + 0.09, 0.12);
  hood.rotation.x = 0.28;
  g.add(hood);
  root.add(g);
  return g;
}

function addVerticalSign(root, { x, y, z, text, bg, fg, accent, seed, w = 0.5, h = 1.55, emissive = 1.45, fontPx = 172 }) {
  const mat = boardMat(text, { w: 256, h: 768, bg, fg, accent, fontPx, seed, vertical: true }, emissive);
  const dark = new THREE.MeshStandardMaterial({ color: '#1d181d', roughness: 0.58, metalness: 0.32 });
  // 一块薄灯箱：+Z / -Z 两个大面都贴字，正反两面都能读，只用 1 次绘制
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.085), [dark, dark, dark, dark, mat, mat]);
  sign.position.set(x, y, z);
  root.add(sign);
  return sign;
}

function addBracket(batch, x0, x1, y, z) {
  const len = Math.abs(x1 - x0);
  batch.box(len, 0.055, 0.055, (x0 + x1) / 2, y, z, { color: '#211d24' });
  // 斜撑：从挑臂外端下方回撑到墙面
  const bx = x1 + (x0 < x1 ? -0.2 : 0.2);
  const ang = x0 < x1 ? 0.72 : -0.72;
  batch.box(0.045, 0.56, 0.045, bx, y - 0.21, z, { rz: ang, color: '#211d24' });
}

function addAwning(root, { x, y, z, w, dir = -1, colorA = '#6e2a2e', colorB = '#e3d3b4', depth = 0.95 }) {
  const tex = stripeTexture(colorA, colorB, 10);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(Math.max(1, w / 1.9), 1);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(depth, 0.05, w), mat);
  canopy.position.set(x + dir * (depth / 2), y, z);
  canopy.rotation.z = dir * 0.2;
  canopy.castShadow = true;
  root.add(canopy);
  // 前沿垂边
  const valance = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.2), mat);
  valance.position.set(x + dir * depth * 0.96, y - 0.13, z);
  valance.rotation.y = Math.PI / 2;
  valance.rotation.x = 0.0;
  valance.rotation.z = 0.0;
  root.add(valance);
}

/* ------------------------------------------------------------------ */
/* lanterns, wires, AC units, vending machine, clutter                 */
/* ------------------------------------------------------------------ */

function makeLantern(glowTex, tone = 'red', scale = 1) {
  const g = new THREE.Group();
  const col = tone === 'amber' ? '#ffb35e' : '#ff6a4e';
  const bodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2) });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), bodyMat);
  body.scale.set(1, 1.18, 1);
  g.add(body);
  const capMat = new THREE.MeshStandardMaterial({ color: '#b78a45', roughness: 0.4, metalness: 0.75 });
  for (const sy of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.055, 12), capMat);
    cap.position.y = sy * 0.21;
    g.add(cap);
  }
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.26, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#a52a1d') }));
  tassel.position.y = -0.35;
  g.add(tassel);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  glow.scale.set(1.5, 1.5, 1);
  g.add(glow);
  g.scale.setScalar(scale);
  return { group: g, glow };
}

function addWireCurve(root, a, b, sag, color = '#14121b', opacity = 0.88) {
  const pts = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  root.add(line);
  return pts;
}

function buildLife(root, assets, circles) {
  const { glowTex, poolTex } = assets;
  const rng = makeRng(9341);
  const swayers = [];
  const wireGroup = new THREE.Group();
  wireGroup.name = 'alley-wires';
  root.add(wireGroup);
  const metalDark = new THREE.MeshStandardMaterial({ color: '#25222c', roughness: 0.52, metalness: 0.58 });
  const brackets = new Batch(metalDark, { geometry: 'box', cast: false, receive: false, name: 'alley-brackets' });

  // 全部灯笼合并成 3 个 InstancedMesh（灯身 / 灯帽 / 流苏），光晕用 1 个 Points —— 只剩 4 次绘制
  const lanternBodies = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', cast: false, receive: false, name: 'alley-lanterns' });
  const lanternCaps = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.75 }), { geometry: 'cyl', cast: false, receive: false, name: 'alley-lantern-caps' });
  const lanternTassels = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'box', cast: false, receive: false, name: 'alley-lantern-tassels' });
  const glowPos = [];
  const glowCol = [];
  const addLanternLocal = (x, y, z, tone = 'red', scale = 1) => {
    const col = tone === 'amber' ? '#ffb35e' : '#ff6a4e';
    const bodyCol = new THREE.Color(col).multiplyScalar(2.25);
    lanternBodies.sphere(0.34 * scale, x, y, z, { sy: 1.18, color: bodyCol });
    lanternCaps.cyl(0.17 * scale, 0.055 * scale, x, y + 0.21 * scale, z, { color: '#b78a45' });
    lanternCaps.cyl(0.17 * scale, 0.055 * scale, x, y - 0.21 * scale, z, { color: '#b78a45' });
    lanternTassels.box(0.055 * scale, 0.26 * scale, 0.055 * scale, x, y - 0.35 * scale, z, { color: '#a52a1d' });
    glowPos.push(x, y, z);
    const gc = new THREE.Color(col).multiplyScalar(1.55);
    glowCol.push(gc.r, gc.g, gc.b);
  };

  /* ---- 巷口牌坊（灯影巷） ---- */
  {
    const arch = new THREE.Group();
    arch.name = 'alley-gate';
    const postMat = new THREE.MeshStandardMaterial({ color: '#2a2422', roughness: 0.72, metalness: 0.2 });
    for (const px of [-35.02, -31.58]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.55, 0.26), postMat);
      post.position.set(px, Y0 + 2.275, -128.1);
      post.castShadow = true;
      arch.add(post);
      const baseStone = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), new THREE.MeshStandardMaterial({ color: '#585264', roughness: 0.86 }));
      baseStone.position.set(px, Y0 + 0.17, -128.1);
      arch.add(baseStone);
      addCircle(circles, px, -128.1, 0.24);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.34, 0.36), postMat);
    beam.position.set(-33.3, Y0 + 4.7, -128.1);
    beam.castShadow = true;
    arch.add(beam);
    // 小瓦檐
    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.12, 0.72), new THREE.MeshStandardMaterial({ color: '#242236', roughness: 0.7, metalness: 0.15 }));
    roofMesh.position.set(-33.3, Y0 + 4.96, -128.1);
    roofMesh.rotation.x = 0.08;
    arch.add(roofMesh);
    // 双面匾额
    const gateMat = boardMat('灯影巷', { w: 640, h: 160, bg: '#10292c', fg: '#f8e8c8', accent: '#7fe6d8', sub: 'LANTERN ALLEY', fontPx: 108, seed: 621 }, 1.55);
    for (const dir of [1, -1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 0.57), gateMat);
      p.position.set(-33.3, Y0 + 4.42, -128.1 + dir * 0.2);
      p.rotation.y = dir > 0 ? 0 : Math.PI;
      arch.add(p);
    }
    // 牌坊下两盏红灯笼
    addLanternLocal(-34.55, Y0 + 4.08, -128.02, 'red', 0.98);
    addLanternLocal(-32.05, Y0 + 4.08, -128.02, 'amber', 0.98);
    root.add(arch);
  }

  /* ---- 店面门脸 ---- */
  const shopfronts = [
    // 雨夜面馆：主巷东侧 E2（贴在立面外侧 x=-31.425 之外）
    { x: -31.48, y: Y0 + 1.0, z: -96.6, w: 3.9, h: 1.74, ry: -Math.PI / 2, seed: 731, title: '阳春面 · 小馄饨 · 热汤', tone: 'warm', emissive: 0.94 },
    // 晚风茶铺：主巷西侧 B2b 东面
    { x: -35.12, y: Y0 + 0.98, z: -57.0, w: 4.1, h: 1.72, ry: Math.PI / 2, seed: 732, title: '桂花酒酿 · 热茶 · 莲子羹', tone: 'warm', emissive: 0.9 },
    // 巷底酒馆：主巷最北端 B4 南面
    { x: -33.3, y: Y0 + 0.96, z: -32.1, w: 3.1, h: 1.62, ry: Math.PI, seed: 733, title: '清酒 · 小菜 · 关东煮', tone: 'warm', emissive: 0.96 },
    // 灯影杂货：西巷 B2a 西面
    { x: -45.27, y: Y0 + 0.96, z: -74.4, w: 3.3, h: 1.58, ry: -Math.PI / 2, seed: 734, title: '汽水 · 火柴 · 旧磁带', tone: 'cool', emissive: 0.88 },
    // 弄堂缝补：西巷 C2 东面
    { x: -48.33, y: Y0 + 0.94, z: -91.4, w: 2.8, h: 1.5, ry: Math.PI / 2, seed: 735, title: '裁缝 · 改衣 · 修表', tone: 'cool', emissive: 0.76 },
    // 老街汤圆：主巷西侧 B1 东面（巷口中段，给入口深处一盏暖灯）
    { x: -35.12, y: Y0 + 0.96, z: -113.4, w: 3.25, h: 1.6, ry: Math.PI / 2, seed: 736, title: '桂花汤圆 · 酒酿 · 热豆浆', tone: 'warm', emissive: 0.9 },
  ];
  for (const s of shopfronts) addShopfront(root, s);

  /* ---- 横匾招牌 ---- */
  addSignBoard(root, { x: -31.46, y: Y0 + 2.95, z: -96.6, w: 3.65, h: 0.82, ry: -Math.PI / 2, text: '雨夜面馆', opts: { bg: '#5c1512', fg: '#ffe6b4', accent: '#ffb168', sub: 'NOODLES · 深夜营业', seed: 801 }, emissive: 1.55 });
  addSignBoard(root, { x: -35.11, y: Y0 + 2.95, z: -57.0, w: 3.75, h: 0.8, ry: Math.PI / 2, text: '晚风茶铺', opts: { bg: '#0d3430', fg: '#e4fff5', accent: '#7fe4cf', sub: 'TEA & SWEET SOUP', seed: 802 }, emissive: 1.4 });
  addSignBoard(root, { x: -33.3, y: Y0 + 2.9, z: -32.1, w: 3.0, h: 0.76, ry: Math.PI, text: '巷底酒馆', opts: { bg: '#32131a', fg: '#ffddb0', accent: '#ff9166', sub: 'LAST CALL', seed: 803 }, emissive: 1.55 });
  addSignBoard(root, { x: -45.29, y: Y0 + 2.8, z: -74.4, w: 3.1, h: 0.72, ry: -Math.PI / 2, text: '灯影杂货', opts: { bg: '#173246', fg: '#e2f6ff', accent: '#8fd2ff', sub: 'SUNDRIES', seed: 804 }, emissive: 1.35 });
  addSignBoard(root, { x: -48.31, y: Y0 + 2.74, z: -91.4, w: 2.65, h: 0.68, ry: Math.PI / 2, text: '弄堂缝补', opts: { bg: '#2c2148', fg: '#f1e4ff', accent: '#c9a2ff', sub: 'TAILOR', seed: 805 }, emissive: 1.3 });
  addSignBoard(root, { x: -35.11, y: Y0 + 2.86, z: -113.4, w: 2.95, h: 0.74, ry: Math.PI / 2, text: '老街汤圆', opts: { bg: '#4b211c', fg: '#ffe9c2', accent: '#ffb875', sub: 'SWEET RICE BALLS', seed: 806 }, emissive: 1.42 });

  /* ---- 竖挂灯牌（正反面可读） ---- */
  const vsigns = [
    { x: -32.02, y: Y0 + 3.78, z: -100.8, text: '面', bg: '#781510', fg: '#ffe9bd', accent: '#ffb168', seed: 811 },
    { x: -32.0, y: Y0 + 3.72, z: -79.4, text: '茶', bg: '#0d3a33', fg: '#e4fff6', accent: '#7fe6d0', seed: 812 },
    { x: -32.0, y: Y0 + 3.78, z: -57.8, text: '书', bg: '#1c2a55', fg: '#ffe9c9', accent: '#93b8ff', seed: 813 },
    { x: -32.0, y: Y0 + 3.74, z: -44.6, text: '酒', bg: '#3a1418', fg: '#ffdfab', accent: '#ff9a62', seed: 814 },
    { x: -34.58, y: Y0 + 3.48, z: -43.0, text: '馄饨', bg: '#73370f', fg: '#fff2d7', accent: '#ffc471', seed: 815, h: 1.34 },
    { x: -34.58, y: Y0 + 3.72, z: -64.3, text: '面', bg: '#701711', fg: '#ffe7bc', accent: '#ffab62', seed: 816 },
    { x: -45.82, y: Y0 + 3.46, z: -68.2, text: '修表', bg: '#103248', fg: '#e0f6ff', accent: '#8fd4ff', seed: 817, h: 1.34 },
    { x: -45.82, y: Y0 + 3.7, z: -55.0, text: '酒', bg: '#37151b', fg: '#ffdfb3', accent: '#ff9a68', seed: 818 },
    { x: -47.78, y: Y0 + 3.46, z: -64.0, text: '理发', bg: '#2e1b45', fg: '#f6e8ff', accent: '#d7a8ff', seed: 819, h: 1.34 },
    { x: -47.78, y: Y0 + 3.72, z: -110.0, text: '旧书', bg: '#1a3550', fg: '#fff0cf', accent: '#9dccff', seed: 820, h: 1.34 },
    { x: -32.02, y: Y0 + 3.6, z: -114.0, text: '杂货', bg: '#1d3b2f', fg: '#e8ffe0', accent: '#9ce7b0', seed: 821, h: 1.34 },
  ];
  for (const s of vsigns) {
    const sign = addVerticalSign(root, s);
    // 从墙上伸出的铁挑臂
    const wallX = s.x < -34.0 && s.x > -36.0 ? -35.2 : s.x > -32.5 ? -31.4 : s.x > -46.5 ? -45.2 : -48.4;
    addBracket(brackets, wallX, s.x, s.y + 0.86, s.z);
    // 偶有轻摆（结构上略松的灯牌）
    if (s.z < -60) swayers.push({ obj: sign, phase: s.z * 0.37, amp: 0.02, speed: 0.9 });
  }
  brackets.build(root);

  /* ---- 条纹雨棚 ---- */
  addAwning(root, { x: -31.4, y: Y0 + 2.62, z: -96.6, w: 4.3, dir: -1, colorA: '#7a2622', colorB: '#e9d9ba', depth: 0.95 });
  addAwning(root, { x: -35.2, y: Y0 + 2.62, z: -57.0, w: 4.5, dir: 1, colorA: '#18564b', colorB: '#e8e0c6', depth: 0.95 });
  addAwning(root, { x: -45.2, y: Y0 + 2.5, z: -74.4, w: 3.7, dir: -1, colorA: '#274c66', colorB: '#ebe1c8', depth: 0.9 });
  addAwning(root, { x: -35.2, y: Y0 + 2.5, z: -113.4, w: 3.6, dir: 1, colorA: '#7d3a23', colorB: '#eadfc2', depth: 0.9 });

  /* ---- 挂灯串（跨巷） ---- */
  const stringDefs = [
    { z: -120.0, y: 4.55, n: 4 },
    { z: -108.0, y: 4.35, n: 4 },
    { z: -85.5, y: 4.2, n: 3 },
    { z: -72.0, y: 4.3, n: 4 },
    { z: -55.0, y: 4.5, n: 4 },
    { z: -40.5, y: 4.2, n: 3 },
  ];
  for (let si = 0; si < stringDefs.length; si++) {
    const d = stringDefs[si];
    const y0 = d.y;
    addWireCurve(wireGroup, [-35.3, y0, d.z], [-31.3, y0 + 0.12, d.z], 0.42, '#131019', 0.9);
    for (let i = 0; i < d.n; i++) {
      const t = (i + 0.5) / d.n;
      const lx = -35.3 + 4.0 * t;
      const ly = y0 + 0.12 * t - 0.42 * 4 * t * (1 - t) - 0.23;
      addLanternLocal(lx, ly, d.z, (i + si) % 3 === 0 ? 'amber' : 'red', 0.82 + rng.range(0, 0.14));
    }
  }
  // 西巷挂灯（沿巷纵向一段）
  for (const [z0, z1, n] of [[-78, -60, 3], [-52, -36, 3]]) {
    addWireCurve(wireGroup, [-48.4, 4.25, z0], [-45.2, 4.32, z1], 0.28, '#131019', 0.82);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      addLanternLocal(-48.4 + 3.2 * t, 4.25 + 0.07 * t - 0.28 * 4 * t * (1 - t) - 0.23, z0 + (z1 - z0) * t, i % 2 ? 'amber' : 'red', 0.82);
    }
  }
  // 灯笼主体与光晕落盘（光晕合成 1 个 Points）
  lanternBodies.build(root);
  lanternCaps.build(root);
  lanternTassels.build(root);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
  glowGeo.setAttribute('color', new THREE.Float32BufferAttribute(glowCol, 3));
  const glowMat = new THREE.PointsMaterial({
    map: glowTex,
    size: 0.62,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowPoints = new THREE.Points(glowGeo, glowMat);
  glowPoints.name = 'alley-lantern-glows';
  glowPoints.frustumCulled = false;
  glowPoints.renderOrder = 5;
  root.add(glowPoints);

  /* ---- 架空电线 ---- */
  const wireEnds = [
    [-35.2, 6.2, -123.0, -31.4, 6.6, -121.5, 0.5], [-35.2, 7.4, -112.0, -31.4, 7.1, -116.0, 0.42],
    [-35.2, 5.6, -102.0, -31.4, 6.0, -100.0, 0.36], [-35.2, 6.8, -88.0, -31.4, 6.3, -91.0, 0.48],
    [-35.2, 5.2, -76.0, -31.4, 5.8, -73.0, 0.35], [-35.2, 6.1, -61.0, -31.4, 6.6, -53.0, 0.5],
    [-35.2, 5.4, -46.0, -31.4, 5.0, -43.0, 0.38], [-48.4, 5.8, -83.0, -45.2, 6.2, -80.5, 0.36],
    [-48.4, 6.1, -66.0, -45.2, 5.6, -68.5, 0.32], [-48.4, 5.2, -47.0, -45.2, 5.7, -44.0, 0.34],
    [-48.4, 5.9, -37.0, -45.2, 5.4, -34.5, 0.3], [-45.2, 6.0, -36.0, -35.2, 6.4, -34.2, 0.3],
  ];
  for (const w of wireEnds) {
    addWireCurve(wireGroup, [w[0], Y0 + w[1], w[2]], [w[3], Y0 + w[4], w[5]], w[6], '#100e16', 0.82);
  }

  /* ---- 空调外机 / 落水管 / 电表盒 ---- */
  const acPlacements = [];
  const addAc = (x, y, z, ry) => acPlacements.push({ x, y, z, ry });
  addAc(-31.36, Y0 + 4.35, -101.8, -Math.PI / 2);
  addAc(-31.36, Y0 + 5.05, -90.6, -Math.PI / 2);
  addAc(-31.36, Y0 + 4.4, -83.2, -Math.PI / 2);
  addAc(-31.36, Y0 + 5.1, -70.4, -Math.PI / 2);
  addAc(-31.36, Y0 + 4.3, -60.2, -Math.PI / 2);
  addAc(-31.36, Y0 + 4.9, -50.8, -Math.PI / 2);
  addAc(-35.16, Y0 + 4.5, -92.2, Math.PI / 2);
  addAc(-35.16, Y0 + 5.2, -78.4, Math.PI / 2);
  addAc(-35.16, Y0 + 4.4, -70.6, Math.PI / 2);
  addAc(-35.16, Y0 + 5.0, -52.8, Math.PI / 2);
  addAc(-35.16, Y0 + 4.3, -40.2, Math.PI / 2);
  addAc(-45.18, Y0 + 4.5, -79.6, -Math.PI / 2);
  addAc(-45.18, Y0 + 5.1, -62.2, -Math.PI / 2);
  addAc(-48.38, Y0 + 4.5, -99.2, Math.PI / 2);
  addAc(-48.38, Y0 + 5.0, -72.0, Math.PI / 2);
  addAc(-48.38, Y0 + 4.3, -52.0, Math.PI / 2);
  addAc(-27.6, Y0 + 4.6, -128.16, Math.PI);
  addAc(-41.6, Y0 + 4.4, -128.16, Math.PI);
  addAc(-40.2, Y0 + 4.2, -32.04, 0);
  if (acPlacements.length && hasHero('ac')) {
    const acHero = heroInstances('ac', acPlacements, { name: 'alley-ac-units', cast: true, receive: false });
    if (acHero) root.add(acHero);
  }

  /* ---- 自动售货机（主巷西侧，冷白光） ---- */
  {
    const vend = { x: -34.72, y: Y0, z: -68.5, ry: Math.PI / 2 };
    if (hasHero('vending')) {
      const m = heroInstances('vending', [vend], { name: 'alley-vending' });
      if (m) root.add(m);
    } else {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.86, 1.0), new THREE.MeshStandardMaterial({ color: '#b9c4d0', roughness: 0.45 }));
      b.position.set(vend.x, Y0 + 0.95, vend.z);
      root.add(b);
    }
    const disp = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.96),
      new THREE.MeshBasicMaterial({ map: makeVendingDisplay(83), color: new THREE.Color(1.08, 1.18, 1.35) }),
    );
    disp.position.set(vend.x + 0.375, Y0 + 1.24, vend.z - 0.06);
    disp.rotation.y = Math.PI / 2;
    root.add(disp);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: '#a9d8ff', transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    halo.scale.set(2.6, 3.2, 1);
    halo.position.set(vend.x + 0.42, Y0 + 1.3, vend.z);
    root.add(halo);
    addBox(root.userData.boxes || (root.userData.boxes = []), vend.x - 0.38, vend.x + 0.38, vend.z - 0.56, vend.z + 0.56);
  }

  /* ---- 垃圾桶（巷子里隔一段一个） ---- */
  const binSpots = [
    { x: -34.82, y: Y0, z: -110.6, ry: 0.4 },
    { x: -31.78, y: Y0, z: -78.2, ry: 1.8 },
    { x: -45.58, y: Y0, z: -63.0, ry: 2.4 },
    { x: -48.02, y: Y0, z: -97.4, ry: 0.9 },
    { x: -36.1, y: Y0, z: -86.6, ry: 0.2 },
  ];
  if (hasHero('bin')) {
    const m = heroInstances('bin', binSpots, { name: 'alley-bins' });
    if (m) root.add(m);
  } else {
    const binMat = new THREE.MeshStandardMaterial({ color: '#4a3a34', roughness: 0.8 });
    const b = new Batch(binMat, { geometry: 'cyl', name: 'alley-bins-fallback' });
    for (const p of binSpots) b.cyl(0.54, 0.86, p.x, Y0 + 0.43, p.z, { color: '#4a3a34' });
    b.build(root);
  }
  for (const p of binSpots) addCircle(circles, p.x, p.z, 0.34);

  /* ---- 墙边盆栽、木箱、旧凳子 ---- */
  const pots = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: 'box', name: 'alley-pots' });
  const leaves = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), { geometry: 'sphere', name: 'alley-pot-leaves' });
  const potSpots = [
    [-34.86, -116.6], [-31.74, -118.2], [-34.88, -98.8], [-31.72, -92.4], [-34.85, -58.8], [-31.72, -51.2],
    [-45.55, -71.3], [-48.02, -76.0], [-45.55, -46.5], [-48.02, -43.8], [-31.75, -38.6], [-35.8, -86.9],
  ];
  const rng2 = makeRng(5521);
  for (const [px, pz] of potSpots) {
    const c = rng2.chance(0.5) ? '#6f4a3a' : '#4c4358';
    pots.box(0.42, 0.34, 0.42, px, Y0 + 0.17, pz, { color: c });
    const g = rng2.chance(0.5) ? '#2e5a3a' : '#3d6a45';
    leaves.sphere(0.56 + rng2.range(0, 0.14), px, Y0 + 0.58 + rng2.range(0, 0.1), pz, { sy: 0.95 + rng2.range(0, 0.3), color: g });
  }
  pots.build(root);
  leaves.build(root);
  // 早点摊收起来的木箱、矮凳
  const crates = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: 'box', name: 'alley-crates' });
  crates.box(0.54, 0.36, 0.42, -34.86, Y0 + 0.18, -93.4, { color: '#6f5442' });
  crates.box(0.46, 0.32, 0.38, -34.86, Y0 + 0.52, -93.32, { ry: 0.12, color: '#7a5c46' });
  crates.box(0.4, 0.3, 0.4, -34.84, Y0 + 0.15, -94.0, { ry: -0.08, color: '#5e4738' });
  crates.box(0.46, 0.33, 0.4, -48.0, Y0 + 0.17, -88.6, { color: '#675142' });
  crates.build(root);

  /* ---- 灯光全靠自发光门脸 / 招牌 / 灯笼光晕 / 地面光斑与湿地面倒影 ----
   * 这里刻意不再加点光源：three 的前向渲染会让场景里每一个受光材质的片元都多算一遍
   * 点光源，加两盏巷内点光就会把整座城的帧率一起拖下去。 */

  /* ---- 地面暖光斑（店铺灯光洒在砖面上） ---- */
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: '#ffb070', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  const poolDefs = [
    [-33.0, -96.4, 5.2, 4.0, 0.5], [-34.0, -57.0, 5.0, 3.8, 0.45], [-33.3, -35.0, 4.0, 3.6, 0.5],
    [-34.9, -68.5, 3.4, 3.0, 0.34], [-46.6, -74.2, 4.4, 3.4, 0.35], [-47.6, -91.2, 3.6, 3.0, 0.3], [-33.3, -124.8, 5.0, 4.2, 0.34],
    [-34.0, -113.4, 4.2, 3.4, 0.4],
  ];
  for (const [px, pz, sx, sz, op] of poolDefs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat.clone());
    m.material.opacity = op;
    m.material.color.set(px < -46 ? '#9fd4ff' : '#ffae6c');
    m.rotation.x = -Math.PI / 2;
    m.position.set(px, Y0 + 0.012, pz);
    m.scale.set(sx, sz, 1);
    m.renderOrder = 2;
    root.add(m);
  }

  /* ---- 面馆后门排出的蒸汽 ---- */
  const steam = [];
  const steamMatBase = new THREE.SpriteMaterial({ map: glowTex, color: '#ffd8b4', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 7; i++) {
    const m = steamMatBase.clone();
    const s = new THREE.Sprite(m);
    s.position.set(-31.52, Y0 + 2.9, -99.2);
    s.scale.set(0.7, 0.7, 1);
    root.add(s);
    steam.push({ sprite: s, mat: m, phase: i / 7, ox: (i % 3 - 1) * 0.12, drift: 0.32 + (i % 2) * 0.12 });
  }

  return {
    update(time, dt) {
      for (const s of swayers) {
        s.obj.rotation.z = Math.sin(time * s.speed + s.phase) * s.amp;
        s.obj.rotation.x = Math.cos(time * s.speed * 0.73 + s.phase * 1.3) * s.amp * 0.55;
      }
      glowMat.opacity = 0.5 * (0.9 + 0.1 * Math.sin(time * 2.1));
      for (const st of steam) {
        const cyc = (time * 0.22 + st.phase) % 1;
        st.sprite.position.y = Y0 + 2.8 + cyc * 2.1;
        st.sprite.position.x = -31.5 + st.ox + cyc * st.drift;
        const sc = 0.5 + cyc * 1.9;
        st.sprite.scale.set(sc, sc, 1);
        st.mat.opacity = Math.sin(cyc * Math.PI) * 0.17;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */

export function createAlley(scene, mats, assets) {
  const root = new THREE.Group();
  root.name = 'alley-district';
  scene.add(root);
  const boxes = [];
  const circles = [];

  buildGround(root);
  buildBlocks(root, boxes);
  const life = buildLife(root, assets, circles);

  // 售货机 / 杂物等零散碰撞盒（buildLife 收集到 root.userData.boxes）
  if (root.userData.boxes) boxes.push(...root.userData.boxes);

  // 横街北侧、老街最后一栋房子与新东排之间的 4.6m 缝隙：用一堵旧木栅墙封住，避免看进空地
  const fenceMat = new THREE.MeshStandardMaterial({ color: '#3c3340', roughness: 0.9 });
  const fence = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.7, 0.22), fenceMat);
  fence.position.set(-21.35, Y0 + 1.35, -128.25);
  fence.receiveShadow = true;
  root.add(fence);
  const slats = new Batch(new THREE.MeshStandardMaterial({ color: '#2a2430', roughness: 0.86 }), { geometry: 'box', name: 'alley-fence-slats' });
  for (let x = -23.7; x <= -19.0; x += 0.46) slats.box(0.1, 2.95, 0.12, x, Y0 + 1.475, -128.05, { color: '#4b3b38' });
  slats.box(4.9, 0.14, 0.16, -21.35, Y0 + 2.78, -128.02, { color: '#3a2d2b' });
  slats.build(root);

  return {
    group: root,
    boxes,
    circles,
    update: life.update,
    info: {
      lanes: ALLEY.lanes.map((l) => ({ ...l })),
      signs: 12,
      shopfronts: 6,
      lanterns: 30,
    },
  };
}
