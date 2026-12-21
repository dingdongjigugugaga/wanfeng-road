/**
 * 星河湾 · 南岸新城区
 * ------------------------------------------------------------------
 * 过了路口的横街，晚风路继续向南：
 *   - 左手边四间可以走进去的小店：星河杂货铺 / 江畔小馆 / 晚风糖水 / 星河唱片行
 *   - 右手边是伸进江面的星河湾栈桥，栈桥中央立着 12 舱的「星河摩天轮」
 *   - 栈桥上还有长椅、自动售货机、邮筒、小猫和三辆可骑行的单车
 * 这里同时负责旧城区两侧的隐形边界墙，防止玩家从老街走进立面 / 江里。
 */
import * as THREE from 'three';
import { Batch, canvasTexture, makeRng, TAU, tiled } from './utils.js';
import { makeBoard, makeFacade, makeVendingDisplay } from './textures.js';
import { LAYOUT, SOUTH_SHOPS, groundHeight } from './layout.js';
import { hasHero, heroInstances, heroObject, HERO_ANCHORS } from './heroes.js';
import { makeRideable } from './vehicles.js';

const Y0 = 0.13;

/* ------------------------------------------------------------------ */
/* small procedural textures                                           */
/* ------------------------------------------------------------------ */

function makePlankTexture(seed, base, plankPx = 64) {
  const rng = makeRng(seed);
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += plankPx) {
      const sh = rng.range(-0.09, 0.09);
      ctx.fillStyle = sh > 0 ? `rgba(255,236,208,${sh})` : `rgba(8,4,10,${-sh})`;
      ctx.fillRect(0, y, w, plankPx);
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = rng.chance(0.5) ? `rgba(0,0,0,${rng.range(0.04, 0.13)})` : `rgba(255,224,186,${rng.range(0.03, 0.08)})`;
        ctx.lineWidth = rng.range(0.6, 1.6);
        const yy = y + rng() * plankPx;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.bezierCurveTo(w * 0.3, yy + rng.range(-3, 3), w * 0.7, yy + rng.range(-3, 3), w, yy + rng.range(-2, 2));
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10,6,10,0.5)';
      ctx.fillRect(0, y, w, 3);
      const jx = rng.range(40, w - 40);
      ctx.fillRect(jx, y, 2, plankPx);
      ctx.fillStyle = 'rgba(20,12,14,0.55)';
      ctx.fillRect(jx - 5, y + 10, 3, 3);
      ctx.fillRect(jx - 5, y + plankPx - 13, 3, 3);
    }
  });
}

/** Glowing kitchen hatch / cold-drinks fridge front. */
function makeHatchTexture(seed = 1, tone = 'warm') {
  const rng = makeRng(seed);
  return canvasTexture(512, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (tone === 'warm') {
      g.addColorStop(0, '#ffe7b4');
      g.addColorStop(0.55, '#ffb062');
      g.addColorStop(1, '#8a3a1c');
    } else {
      g.addColorStop(0, '#dcf4ff');
      g.addColorStop(0.6, '#8fc8ee');
      g.addColorStop(1, '#2c4a66');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = tone === 'warm' ? 'rgba(64,24,12,.5)' : 'rgba(20,40,70,.5)';
    for (let i = 0; i < 6; i++) {
      const x = rng.range(30, w - 30);
      ctx.fillRect(x, 0, 3, rng.range(18, 52));
      ctx.beginPath();
      ctx.arc(x, rng.range(58, 82), rng.range(7, 13), 0, TAU);
      ctx.fill();
    }
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
    if (tone === 'warm') {
      ctx.strokeStyle = 'rgba(255,242,222,.34)';
      ctx.lineWidth = 5;
      for (let i = 0; i < 4; i++) {
        const x = rng.range(40, w - 40);
        ctx.beginPath();
        ctx.moveTo(x, h * 0.7);
        ctx.bezierCurveTo(x - 16, h * 0.5, x + 16, h * 0.36, x - 6, h * 0.14);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      for (let i = 0; i < 7; i++) ctx.fillRect(30 + i * 66, 40, 34, h * 0.62);
    }
  }, { wrap: false });
}

function signMaterial(text, opts, emissiveIntensity = 0.85) {
  const tex = makeBoard(text, opts);
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness: 0.72,
    metalness: 0,
  });
}

function facadeMat(opts, { emissiveIntensity = 1.1, size = 512, roughness = 0.9 } = {}) {
  const { map, emissiveMap } = makeFacade({ ...opts, size });
  return new THREE.MeshStandardMaterial({
    map,
    emissiveMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness,
    metalness: 0,
  });
}

function addBox(list, xMin, xMax, zMin, zMax) {
  list.push({ xMin, xMax, zMin, zMax });
}
function addCircle(list, x, z, r) {
  list.push({ x, z, r });
}

/* ------------------------------------------------------------------ */
/* shop definitions                                                    */
/* ------------------------------------------------------------------ */

const SHOP_DEFS = {
  grocery: {
    title: '星河杂货铺',
    sub: 'XINGHE STORE · 热饮 · 汽水 · 明信片',
    wall: '#b8a27c',
    trim: '#e6d5b0',
    awn: '#48562f',
    h: 8.8,
    signBg: '#3d4a2b',
    signFg: '#ffeec2',
    accent: '#ffd27a',
    seed: 24,
    light: '#ffe2b8',
    lightI: 11,
    floorTint: '#c9a37e',
  },
  restaurant: {
    title: '江畔小馆',
    sub: 'RIVERSIDE KITCHEN · 面饭小炒',
    wall: '#b58c76',
    trim: '#dab79c',
    awn: '#7a2c26',
    h: 9.6,
    signBg: '#5b1a18',
    signFg: '#ffe2b0',
    accent: '#ff9a5a',
    seed: 21,
    light: '#ffb070',
    lightI: 16,
    floorTint: '#b07f5c',
  },
  dessert: {
    title: '晚风糖水',
    sub: 'SWEET SOUP · 南岸店',
    wall: '#7fa39c',
    trim: '#d3e5df',
    awn: '#245a5c',
    h: 8.4,
    signBg: '#17403f',
    signFg: '#ffe8c2',
    accent: '#9ad9c8',
    seed: 23,
    light: '#ffe0b0',
    lightI: 12,
    floorTint: '#c8b9a2',
  },
  record: {
    title: '星河唱片行',
    sub: 'VINYL & BOOKS · 黑胶 · 旧书 · 试听',
    wall: '#8779a2',
    trim: '#b8abcf',
    awn: '#3a2a5a',
    h: 9.2,
    signBg: '#2a1f44',
    signFg: '#ffe6b8',
    accent: '#ffb27a',
    seed: 25,
    light: '#ffcf90',
    lightI: 12,
    floorTint: '#8a6a62',
  },
};

const GOODS_COLORS = ['#e8a85a', '#d96c5a', '#7fb3c8', '#e6d27a', '#9ac48a', '#c98fb0', '#f0e2c8', '#6f8fb8', '#d88a4a', '#b8d0c0'];

/* ------------------------------------------------------------------ */
/* shops with walk-in interiors                                        */
/* ------------------------------------------------------------------ */

function buildShops(root, K) {
  const { struct, woodB, glowB, metalB, cylB, goodsB, boxes, circles, interactables, tableSpots, stoolSpots, steamerSpots } = K;
  const floorTex = makePlankTexture(511, '#e2d2be', 52);
  const shops = {};
  let recordDisc = null;

  for (const shop of SOUTH_SHOPS) {
    const D = SHOP_DEFS[shop.id];
    const W = shop.zNear - shop.zFar;
    const cZ = (shop.zNear + shop.zFar) / 2;
    const h = D.h;
    const CEIL = 3.55;
    const doorZ = shop.doorZ;
    const winW = W >= 16 ? 4.0 : 3.2;
    const winOff = W >= 16 ? 4.6 : 3.8;

    /* ---- structure ---- */
    // upper storeys (box body doubles as the interior ceiling)
    struct.box(11.0, h - CEIL, W, -15.7, CEIL + (h - CEIL) / 2, cZ, { color: D.wall });
    struct.box(11.5, 0.32, W + 0.34, -15.7, h + 0.14, cZ, { color: '#3a3444' });
    struct.box(2.3, 1.1, 2.3, -17.6, h + 0.85, cZ + W * 0.22, { color: '#59526a' });
    // side walls + back wall (ground floor)
    struct.box(11.0, CEIL - Y0, 0.3, -15.7, Y0 + (CEIL - Y0) / 2, shop.zNear - 0.15, { color: D.wall });
    struct.box(11.0, CEIL - Y0, 0.3, -15.7, Y0 + (CEIL - Y0) / 2, shop.zFar + 0.15, { color: D.wall });
    struct.box(0.3, CEIL - Y0, W, -21.05, Y0 + (CEIL - Y0) / 2, cZ, { color: D.wall });
    // front lintel
    struct.box(0.3, CEIL - 2.85, W, -10.35, 2.85 + (CEIL - 2.85) / 2, cZ, { color: D.trim });
    // piers + window sills on both sides of the door
    for (const s of [-1, 1]) {
      const pIn = doorZ + s * 1.0;
      const pOut = doorZ + s * (winOff - winW / 2);
      struct.box(0.3, 2.72, Math.abs(pOut - pIn), -10.35, Y0 + 1.36, (pIn + pOut) / 2, { color: D.wall });
      const oIn = doorZ + s * (winOff + winW / 2);
      const oOut = s > 0 ? shop.zNear : shop.zFar;
      const oLen = Math.abs(oOut - oIn);
      if (oLen > 0.05) struct.box(0.3, 2.72, oLen, -10.35, Y0 + 1.36, (oIn + oOut) / 2, { color: D.wall });
      struct.box(0.36, 0.82, winW, -10.33, Y0 + 0.41, doorZ + s * winOff, { color: D.trim });
    }
    // door frame + interior ceiling beams
    woodB.box(0.16, 2.66, 0.14, -10.34, Y0 + 1.33, doorZ + 1.04, { color: '#3a2622' });
    woodB.box(0.16, 2.66, 0.14, -10.34, Y0 + 1.33, doorZ - 1.04, { color: '#3a2622' });
    woodB.box(0.36, 0.14, 2.36, -10.34, 2.78, doorZ, { color: '#3a2622' });
    for (let i = 0; i < 4; i++) {
      woodB.box(10.4, 0.18, 0.24, -15.7, CEIL - 0.12, shop.zFar + W * (0.14 + i * 0.24), { color: '#3b2822' });
    }
    // floor (top at 0.13, flush with the sidewalk)
    const floorMat = new THREE.MeshStandardMaterial({
      map: tiled(floorTex, 5, W / 2.4),
      color: D.floorTint,
      roughness: 0.72,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.18, W), floorMat);
    floor.position.set(-15.65, 0.04, cZ);
    floor.receiveShadow = true;
    root.add(floor);
    // door mats
    woodB.box(0.9, 0.025, 1.6, -9.95, Y0 + 0.012, doorZ, { color: '#7a2f2a' });
    woodB.box(1.0, 0.025, 1.6, -11.1, Y0 + 0.012, doorZ, { color: '#5a2a28' });

    // glass panes + mullions
    const glassMat = new THREE.MeshBasicMaterial({ color: '#ffe7cc', transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, 1.9), glassMat);
      glass.rotation.y = Math.PI / 2;
      glass.position.set(-10.36, Y0 + 0.82 + 0.95, doorZ + s * winOff);
      glass.renderOrder = 2;
      root.add(glass);
      woodB.box(0.1, 1.9, 0.06, -10.34, Y0 + 1.77, doorZ + s * winOff, { color: '#3a2622' });
      woodB.box(0.1, 0.06, winW, -10.34, Y0 + 1.77, doorZ + s * winOff, { color: '#3a2622' });
    }

    // upper facade
    const upH = h - 3.6;
    const upMat = facadeMat(
      {
        seed: D.seed,
        cols: Math.max(2, Math.round(W / 3.4)),
        floors: Math.max(1, Math.round(upH / 3.0)),
        wall: D.wall,
        trim: D.trim,
        warmProb: 0.52,
        coolProb: 0.06,
        balconies: false,
        ac: false,
        door: false,
      },
      { emissiveIntensity: 1.12, size: 512 },
    );
    const up = new THREE.Mesh(new THREE.PlaneGeometry(W, upH), upMat);
    up.rotation.y = Math.PI / 2;
    up.position.set(-10.17, 3.6 + upH / 2, cZ);
    root.add(up);

    // sign board + awning
    struct.box(0.14, 1.3, 5.9, -10.1, 3.98, doorZ, { color: '#241c28' });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.12),
      signMaterial(D.title, { w: 1024, h: 208, bg: D.signBg, fg: D.signFg, sub: D.sub, accent: D.accent, fontPx: 136, seed: D.seed + 100 }, 0.92),
    );
    sign.rotation.y = Math.PI / 2;
    sign.position.set(-10.01, 3.98, doorZ);
    root.add(sign);
    const awnMat = new THREE.MeshStandardMaterial({ color: D.awn, roughness: 0.95, side: THREE.DoubleSide });
    const awnW = W * 0.56;
    const awn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, awnW), awnMat);
    awn.position.set(-9.64, 3.2, cZ);
    awn.rotation.z = -0.3;
    awn.castShadow = true;
    root.add(awn);
    const valance = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, awnW), awnMat);
    valance.position.set(-9.03, 2.99, cZ);
    root.add(valance);

    // glowing door lanterns
    for (const s of [-1, 1]) {
      const lz = doorZ + s * 1.3;
      glowB.sphere(0.2, -9.86, 2.62, lz, { color: new THREE.Color(2.4, 1.15, 0.6) });
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: K.glowTex, color: '#ff9a5a', transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      sp.scale.set(1.5, 1.5, 1);
      sp.position.set(-9.86, 2.62, lz);
      root.add(sp);
    }

    // interior point light
    const light = new THREE.PointLight(D.light, D.lightI, 16, 2);
    light.position.set(-15.2, 2.72, doorZ);
    root.add(light);

    // collision: front wall (leaving the door gap), sides, back
    addBox(boxes, -10.6, -10.2, doorZ + 1.0, shop.zNear);
    addBox(boxes, -10.6, -10.2, shop.zFar, doorZ - 1.0);
    addBox(boxes, -21.3, -10.2, shop.zNear - 0.3, shop.zNear);
    addBox(boxes, -21.3, -10.2, shop.zFar, shop.zFar + 0.3);
    addBox(boxes, -21.4, -20.9, shop.zFar, shop.zNear);

    /* ---- per-shop interior ---- */
    const addPendant = (x, y, z) => {
      glowB.sphere(0.26, x, y, z, { color: new THREE.Color(2.7, 2.0, 1.25) });
      woodB.box(0.035, CEIL - y - 0.1, 0.035, x, y + (CEIL - y) / 2, z, { color: '#2a2024' });
    };
    const addBoard = (text, opts, x, y, z, w, bh, rotY = Math.PI / 2, em = 0.8) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, bh), signMaterial(text, opts, em));
      m.rotation.y = rotY;
      m.position.set(x, y, z);
      root.add(m);
      return m;
    };
    const addHatch = (x, y, z, w, bh, seed, tone) => {
      const tex = makeHatchTexture(seed, tone);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, bh), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.12, 1.06, 0.98) }));
      m.rotation.y = Math.PI / 2;
      m.position.set(x, y, z);
      root.add(m);
      return m;
    };
    const addGoods = (x, y, z, w, bh, d) => goodsB.box(w, bh, d, x, y, z, { color: GOODS_COLORS[Math.floor(K.rng() * GOODS_COLORS.length)] });

    if (shop.id === 'grocery') {
      // back-wall shelf + goods
      woodB.box(0.5, 2.3, 9.4, -20.45, Y0 + 1.15, -154.8, { color: '#5c4030' });
      for (let r = 0; r < 4; r++) {
        const sy = 0.52 + r * 0.47;
        woodB.box(0.52, 0.05, 9.4, -20.44, Y0 + sy, -154.8, { color: '#3f2a20' });
        for (let i = 0; i < 22; i++) {
          const gz = -159.2 + i * 0.42;
          addGoods(-20.12, Y0 + sy + 0.18, gz, 0.2, 0.26 + K.rng() * 0.08, 0.3);
        }
      }
      addBox(boxes, -20.8, -20.0, -159.7, -149.9);
      // north-wall shelf + goods
      woodB.box(7.2, 2.0, 0.45, -16.0, Y0 + 1.0, -149.05, { color: '#5c4030' });
      for (let r = 0; r < 3; r++) {
        const sy = 0.5 + r * 0.5;
        woodB.box(7.2, 0.05, 0.47, -16.0, Y0 + sy, -149.04, { color: '#3f2a20' });
        for (let i = 0; i < 17; i++) addGoods(-19.3 + i * 0.42, Y0 + sy + 0.18, -148.8, 0.3, 0.26, 0.18);
      }
      addBox(boxes, -19.7, -12.3, -149.35, -148.6);
      // glowing drinks fridge
      woodB.box(0.9, 1.95, 1.3, -20.4, Y0 + 0.975, -160.55, { color: '#4a4038' });
      addHatch(-19.93, Y0 + 1.15, -160.55, 1.05, 1.55, 61, 'cool');
      addBox(boxes, -20.9, -19.9, -161.3, -159.85);
      // counter with cash register + candy jar
      woodB.box(1.3, 1.0, 3.6, -15.0, Y0 + 0.5, -159.1, { color: '#6b4630' });
      woodB.box(1.46, 0.08, 3.76, -15.0, Y0 + 1.04, -159.1, { color: '#d8b88a' });
      metalB.box(0.42, 0.3, 0.46, -14.92, Y0 + 1.23, -159.85, { color: '#c9b070' });
      glowB.sphere(0.26, -14.92, Y0 + 1.22, -158.0, { color: new THREE.Color(2.0, 1.25, 0.62) });
      addBox(boxes, -15.72, -14.28, -161.0, -157.2);
      // postcard rack near the south wall
      woodB.box(0.08, 1.5, 0.08, -11.25, Y0 + 0.75, -160.5, { color: '#4a3024' });
      for (let r = 0; r < 3; r++) {
        woodB.box(0.62, 0.05, 0.62, -11.25, Y0 + 0.55 + r * 0.38, -160.5, { color: '#6b4630' });
        for (let i = 0; i < 4; i++) addGoods(-11.25 + (i - 1.5) * 0.13, Y0 + 0.72 + r * 0.38, -160.5 + (i % 2 ? 0.16 : -0.16), 0.05, 0.26, 0.2);
      }
      addCircle(circles, -11.25, -160.5, 0.42);
      addPendant(-15.4, 2.98, -152.6);
      addPendant(-15.4, 2.98, -158.2);
      interactables.push({
        id: 'grocery',
        kind: 'buy',
        x: -13.55,
        z: -158.9,
        r: 2.25,
        label: '买一罐热可可',
        journal: 'grocery',
        done: '热可可捧在手心，甜得很踏实',
        sub: 'XINGHE STORE · 星河杂货铺',
        sfx: 'buy',
      });
    } else if (shop.id === 'restaurant') {
      // kitchen counter along the back wall
      woodB.box(1.2, 1.0, 12.4, -20.0, Y0 + 0.5, cZ, { color: '#6b3a2a' });
      woodB.box(1.36, 0.08, 12.62, -20.0, Y0 + 1.04, cZ, { color: '#d9b98c' });
      addBox(boxes, -20.72, -19.28, -177.8, -165.2);
      addHatch(-20.86, 2.02, cZ, 4.8, 1.28, 62, 'warm');
      addBoard('江畔小馆', { w: 1024, h: 160, bg: '#4a1512', fg: '#ffe2b0', sub: '热汤面 · 小馄饨 · 酒酿圆子', accent: '#ff9a5a', fontPx: 96, seed: 121 }, -20.84, 3.02, cZ, 4.8, 0.68, Math.PI / 2, 0.85);
      // steamers + bowls on the counter
      for (const sz of [-175.0, -172.3, -168.6]) {
        steamerSpots.push({ x: -19.95, y: Y0 + 1.08, z: sz, ry: K.rng() * 2, s: 0.92 });
        cylB.cyl(0.28, 0.07, -19.6, Y0 + 1.1, sz + 0.8, { color: '#f2ebe0' });
        cylB.cyl(0.26, 0.06, -19.6, Y0 + 1.16, sz + 0.8, { color: '#f2ebe0' });
      }
      // four tables with stools (table T1's south stool is the "eat" seat)
      const tables = [
        [-14.0, -167.2],
        [-14.0, -175.8],
        [-17.4, -167.2],
        [-17.4, -175.8],
      ];
      for (const [tx, tz] of tables) {
        tableSpots.push({ x: tx, y: Y0, z: tz, ry: 0 });
        addBox(boxes, tx - 0.68, tx + 0.68, tz - 0.42, tz + 0.42);
        for (const [dx, dz] of [[0, 0.86], [0, -0.86], [-0.86, 0]]) {
          stoolSpots.push({ x: tx + dx, y: Y0, z: tz + dz, ry: K.rng() * TAU });
          addCircle(circles, tx + dx, tz + dz, 0.17);
        }
      }
      addPendant(-14.0, 2.98, -168.4);
      addPendant(-14.0, 2.98, -174.6);
      addPendant(-17.2, 2.98, -171.5);
      // A-frame menu board outside on the sidewalk
      woodB.box(0.5, 0.86, 0.05, -9.35, Y0 + 0.42, -173.15, { rx: -0.16, color: '#3a2622' });
      woodB.box(0.5, 0.86, 0.05, -9.35, Y0 + 0.42, -173.0, { rx: 0.16, color: '#4a322a' });
      addCircle(circles, -9.35, -173.08, 0.3);
      interactables.push({
        id: 'restaurant-seat',
        kind: 'shop-seat',
        x: -14.0,
        z: -168.06,
        r: 2.5,
        label: '坐下吃一碗热汤面',
        seat: {
          x: -14.0,
          z: -168.08,
          yaw: Math.PI,
          camY: Y0 + 1.22,
          stand: { x: -12.82, z: -168.15, yaw: Math.PI / 2 },
          eat: {
            journal: 'restaurant',
            prompt: '动筷 · 阳春面',
            busy: '热汤面正冒着热气…',
            done: '一碗阳春面下肚，浑身都暖了',
            sub: 'RIVERSIDE KITCHEN · 江畔小馆',
            sfx: 'eat',
            dur: 2.4,
          },
        },
      });
    } else if (shop.id === 'dessert') {
      // counter + glowing display case
      woodB.box(1.15, 1.0, 8.0, -20.05, Y0 + 0.5, -187.4, { color: '#2f5a5c' });
      woodB.box(1.3, 0.08, 8.16, -20.05, Y0 + 1.04, -187.4, { color: '#e6d8c2' });
      addBox(boxes, -20.72, -19.38, -191.5, -183.3);
      const caseGlow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 2.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.28, 0.82) }));
      caseGlow.position.set(-19.95, Y0 + 1.34, -189.4);
      root.add(caseGlow);
      addHatch(-20.86, 2.02, -187.4, 3.8, 1.2, 63, 'warm');
      addBoard('晚风糖水', { w: 1024, h: 160, bg: '#123a39', fg: '#ffe8c2', sub: '桂花酒酿 · 双皮奶 · 杨枝甘露', accent: '#9ad9c8', fontPx: 96, seed: 122 }, -20.84, 3.02, -187.4, 3.8, 0.66, Math.PI / 2, 0.85);
      // round tables + stools
      const roundTables = [
        [-14.2, -184.2],
        [-14.2, -190.6],
        [-17.3, -183.8],
      ];
      for (const [tx, tz] of roundTables) {
        cylB.cyl(0.5, 0.05, tx, Y0 + 0.025, tz, { color: '#2c2222' });
        cylB.cyl(0.14, 0.72, tx, Y0 + 0.38, tz, { color: '#3a2c2a' });
        cylB.cyl(0.96, 0.07, tx, Y0 + 0.76, tz, { color: '#e8d9c2' });
        addCircle(circles, tx, tz, 0.5);
        for (const [dx, dz] of [[0, 0.82], [0, -0.82], [-0.82, 0]]) {
          stoolSpots.push({ x: tx + dx, y: Y0, z: tz + dz, ry: K.rng() * TAU });
          addCircle(circles, tx + dx, tz + dz, 0.17);
        }
      }
      addPendant(-14.2, 2.96, -184.2);
      addPendant(-14.2, 2.96, -190.6);
      addPendant(-17.0, 2.96, -187.4);
      interactables.push({
        id: 'dessert-seat',
        kind: 'shop-seat',
        x: -14.2,
        z: -185.04,
        r: 2.5,
        label: '坐下喝一碗糖水',
        seat: {
          x: -14.2,
          z: -185.06,
          yaw: Math.PI,
          camY: Y0 + 1.16,
          stand: { x: -13.0, z: -185.12, yaw: Math.PI / 2 },
          eat: {
            journal: 'dessert',
            prompt: '喝糖水 · 桂花酒酿小圆子',
            busy: '桂花香慢慢飘起来…',
            done: '一碗桂花酒酿下肚，连晚风都是甜的',
            sub: 'SWEET SOUP SOUTH · 晚风糖水',
            sfx: 'eat',
            dur: 2.2,
          },
        },
      });
    } else if (shop.id === 'record') {
      // listening counter + turntable + speakers
      woodB.box(1.1, 1.0, 4.2, -20.1, Y0 + 0.5, -201.5, { color: '#3d2b3c' });
      woodB.box(1.26, 0.08, 4.36, -20.1, Y0 + 1.04, -201.5, { color: '#b99a78' });
      addBox(boxes, -20.72, -19.5, -203.65, -199.35);
      woodB.box(0.72, 0.12, 0.72, -20.0, Y0 + 1.1, -201.5, { color: '#221a22' });
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.29, 0.29, 0.035, 26),
        new THREE.MeshStandardMaterial({ color: '#16121a', roughness: 0.32, metalness: 0.35 }),
      );
      disc.position.set(-20.0, Y0 + 1.2, -201.5);
      root.add(disc);
      const label = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.095, 0.04, 18),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.95, 0.5) }),
      );
      label.position.y = 0.005;
      disc.add(label);
      recordDisc = disc;
      for (const sz of [-203.05, -199.95]) {
        woodB.box(0.42, 0.78, 0.4, -20.0, Y0 + 1.47, sz, { color: '#33262c' });
        cylB.cyl(0.26, 0.04, -19.78, Y0 + 1.62, sz, { rx: Math.PI / 2, color: '#8a7a86' });
        cylB.cyl(0.14, 0.045, -19.77, Y0 + 1.62, sz, { rx: Math.PI / 2, color: '#2a2228' });
      }
      // record bins in the middle of the floor
      for (const bz of [-197.4, -205.6]) {
        woodB.box(1.7, 0.95, 0.95, -16.6, Y0 + 0.475, bz, { color: '#4a3228' });
        for (let ix = 0; ix < 10; ix++) {
          for (let iz = 0; iz < 3; iz++) {
            addGoods(-17.28 + ix * 0.15, Y0 + 1.02, bz - 0.28 + iz * 0.28, 0.045, 0.34, 0.24);
          }
        }
        addBox(boxes, -17.5, -15.7, bz - 0.52, bz + 0.52);
      }
      // cover display shelves on the back wall (both sides of the counter)
      for (const sz of [-206.4, -196.6]) {
        woodB.box(0.3, 2.3, 3.3, -20.55, Y0 + 1.15, sz, { color: '#3a2a32' });
        for (let r = 0; r < 3; r++) {
          woodB.box(0.32, 0.05, 3.3, -20.54, Y0 + 0.8 + r * 0.62, sz, { color: '#241a22' });
          for (let i = 0; i < 5; i++) addGoods(-20.38, Y0 + 1.14 + r * 0.62, sz - 1.24 + i * 0.62, 0.04, 0.52, 0.52);
        }
        addBox(boxes, -20.8, -20.25, sz - 1.68, sz + 1.68);
      }
      addBoard('星河唱片行', { w: 1024, h: 176, bg: '#241a3c', fg: '#ffe6b8', sub: 'NOW PLAYING · 正在播放：晚风', accent: '#ffb27a', fontPx: 100, seed: 123 }, -20.82, 3.02, -201.5, 4.2, 0.78, Math.PI / 2, 0.9);
      addPendant(-15.6, 2.96, -198.4);
      addPendant(-15.6, 2.96, -204.6);
      interactables.push({
        id: 'record',
        kind: 'listen',
        x: -18.55,
        z: -201.5,
        r: 2.6,
        label: '听一张黑胶',
        journal: 'record',
        done: '黑胶沙沙转着，像把黄昏放慢了一点',
        sub: 'VINYL & BOOKS · 星河唱片行',
        sfx: 'vinyl',
      });
    }

    shops[shop.id] = { ...shop, width: W, centerZ: cZ, def: D };
  }

  // hero tables, stools and steamers shared across all shops
  if (hasHero('table') && tableSpots.length) {
    const m = heroInstances('table', tableSpots, { name: 'hero-shop-tables-south' });
    if (m) root.add(m);
  } else {
    for (const t of tableSpots) {
      woodB.box(1.24, 0.06, 0.76, t.x, t.y + 0.74, t.z, { color: '#b0805a' });
      woodB.box(0.1, 0.72, 0.1, t.x, t.y + 0.36, t.z, { color: '#5a3c2a' });
    }
  }
  if (hasHero('stool') && stoolSpots.length) {
    const m = heroInstances('stool', stoolSpots, { name: 'hero-shop-stools-south' });
    if (m) root.add(m);
  } else {
    for (const s of stoolSpots) cylB.cyl(0.34, 0.46, s.x, s.y + 0.23, s.z, { color: '#8a5e3c' });
  }
  if (hasHero('steamer') && steamerSpots.length) {
    const m = heroInstances('steamer', steamerSpots, { name: 'hero-shop-steamers-south' });
    if (m) root.add(m);
  }

  return { shops, recordDisc };
}

/* ------------------------------------------------------------------ */
/* ground: pier deck, curbs, retaining walls                           */
/* ------------------------------------------------------------------ */

function buildPierAndGround(root, K) {
  const { struct, woodB, boxes, circles, glowTex, poolTex } = K;
  const P = LAYOUT.south.pier;
  const pierW = P.xMax - P.xMin;
  const pierD = P.zMax - P.zMin;
  const cx = (P.xMin + P.xMax) / 2;
  const cz = (P.zMin + P.zMax) / 2;

  // ---- wooden pier deck ----
  const plankTex = makePlankTexture(502, '#a8876c', 46);
  const deckMat = new THREE.MeshStandardMaterial({
    map: tiled(plankTex, 9, 17),
    roughness: 0.82,
    metalness: 0.04,
    color: '#d9c3b2',
  });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(pierW, 0.3, pierD), deckMat);
  deck.position.set(cx, P.y - 0.15, cz);
  deck.receiveShadow = true;
  deck.castShadow = true;
  root.add(deck);
  // dark edge trim
  for (const [x, z, w, d] of [
    [cx, P.zMax - 0.12, pierW, 0.24],
    [cx, P.zMin + 0.12, pierW, 0.24],
    [P.xMax - 0.12, cz, 0.24, pierD],
  ]) {
    woodB.box(w, 0.46, d, x, P.y - 0.16, z, { color: '#4a3428' });
  }

  // ---- support piles down into the river ----
  for (const x of [10.6, 17.0, 23.4, 29.8, 36.2, 42.6]) {
    for (const z of [P.zMax - 0.7, P.zMin + 0.7]) {
      K.cylB.cyl(0.72, 2.0, x, -0.95, z, { color: '#3a2c2a' });
    }
  }
  for (const z of [-168.5, -176.5, -184.5, -192.5, -200.5, -208.5, -216.5, -224.5]) {
    K.cylB.cyl(0.72, 2.0, P.xMax - 0.7, -0.95, z, { color: '#3a2c2a' });
  }

  // ---- pier railings (wood posts + double rails) ----
  const railRun = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const n = Math.max(1, Math.round(len / 2.3));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      woodB.box(0.14, 1.08, 0.14, x, Y0 + 0.54, z, { color: '#4e362c' });
      woodB.box(0.2, 0.08, 0.2, x, Y0 + 1.1, z, { color: '#6b4c3c' });
    }
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const w = alongX ? len : 0.11;
    const d = alongX ? 0.11 : len;
    woodB.box(w, 0.1, d, mx, Y0 + 1.03, mz, { color: '#6b4c3c' });
    woodB.box(w, 0.07, d, mx, Y0 + 0.58, mz, { color: '#5a4034' });
  };
  railRun(8.95, P.zMax - 0.16, P.xMax - 0.16, P.zMax - 0.16); // north
  railRun(P.xMax - 0.16, P.zMax - 0.16, P.xMax - 0.16, P.zMin + 0.16); // east
  railRun(8.62, P.zMin + 0.16, P.xMax - 0.16, P.zMin + 0.16); // south

  // ---- stone railing along the south promenade ----
  const stoneRail = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const n = Math.max(1, Math.round(len / 3.0));
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const w = alongX ? len : 0.26;
    const d = alongX ? 0.26 : len;
    woodB.box(w, 0.22, d, mx, Y0 + 0.11, mz, { color: '#a89db2' });
    woodB.box(w * 1.02, 0.1, d * 1.02, mx, Y0 + 1.25, mz, { color: '#c2b7cc' });
    woodB.box(alongX ? len : 0.11, 0.06, alongX ? 0.11 : len, mx, Y0 + 0.955, mz, { color: '#b1a6bb' });
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      woodB.box(0.32, 1.34, 0.32, x, Y0 + 0.67, z, { color: '#b9aec4' });
      woodB.box(0.42, 0.1, 0.42, x, Y0 + 1.4, z, { color: '#cabfd4' });
      K.glowB.sphere(0.26, x, Y0 + 1.62, z, { color: new THREE.Color(1.6, 1.35, 1.0) });
    }
    const balN = Math.floor(len / 0.42);
    for (let i = 1; i < balN; i++) {
      const t = i / balN;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      woodB.box(0.08, 0.6, 0.08, x, Y0 + 0.62, z, { color: '#b9aec4' });
    }
  };
  stoneRail(8.98, -143.62, 8.98, P.zMax - 0.12); // promenade east edge, junction -> pier
  stoneRail(0.72, -232.25, 8.9, -232.25); // promenade south end

  // ---- south curbs + river retaining ledge ----
  const curbMat = new THREE.MeshStandardMaterial({ color: '#817893', roughness: 0.9 });
  const ledgeMat = new THREE.MeshStandardMaterial({ color: '#5c5470', roughness: 0.92 });
  const curbR = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.18, 88.9), curbMat);
  curbR.position.set(0.73, 0.082, -187.95);
  curbR.receiveShadow = true;
  curbR.castShadow = true;
  root.add(curbR);
  const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 90.6), curbMat);
  curbL.position.set(-8.2, 0.082, -188.8);
  curbL.receiveShadow = true;
  curbL.castShadow = true;
  root.add(curbL);
  const ledgeN = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.5, 18.0), ledgeMat);
  ledgeN.position.set(8.98, -0.59, -152.45);
  ledgeN.receiveShadow = true;
  root.add(ledgeN);
  const ledgeS = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.5, 2.0), ledgeMat);
  ledgeS.position.set(8.98, -0.59, -231.45);
  ledgeS.receiveShadow = true;
  root.add(ledgeS);

  // ---- pocket gardens / hedges closing the two gaps beside the shop row ----
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#2c4a34', roughness: 0.95 });
  for (const [zA, zB] of [[-148.5, -143.5], [-232.3, -208.5]]) {
    const len = Math.abs(zB - zA);
    const zc = (zA + zB) / 2;
    struct.box(0.45, 0.92, len, -10.22, Y0 + 0.46, zc, { color: '#8d8398' });
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, len - 0.3), hedgeMat);
    hedge.position.set(-11.05, Y0 + 0.62, zc);
    hedge.castShadow = true;
    hedge.receiveShadow = true;
    root.add(hedge);
    // a small flowering shrub on top for a bit of colour
    for (let i = 0; i < Math.max(2, Math.round(len / 4)); i++) {
      const z = Math.min(zA, zB) + 1.6 + i * 3.4;
      K.glowB.sphere(0.24, -11.0, Y0 + 1.32, z, { color: new THREE.Color(1.5, 0.7, 0.95) });
    }
  }
}

/* ------------------------------------------------------------------ */
/* invisible boundaries (old district + junction + pier perimeter)     */
/* ------------------------------------------------------------------ */

function buildInvisibleWalls(boxes) {
  // old town corridor (x -9.35 .. 8.28)
  addBox(boxes, -10.7, -9.35, -128.2, 19.6);
  addBox(boxes, 8.28, 9.6, -128.2, 19.6);
  // junction: river edge (留出望江桥桥口 z -141.05..-130.65), west end, north edge west of the old houses
  addBox(boxes, 8.28, 9.9, -143.8, -141.3);
  addBox(boxes, 8.28, 9.9, -130.4, -128.0);
  addBox(boxes, -24.5, -23.5, -144.0, -128.0);
  addBox(boxes, -24.0, -9.3, -128.9, -128.2);
  // pocket garden north of the grocery + south of the record shop
  addBox(boxes, -11.8, -10.05, -148.6, -143.4);
  addBox(boxes, -11.8, -10.05, -232.4, -208.4);
  // south promenade east edge between junction and pier
  addBox(boxes, 8.28, 9.5, -161.6, -143.5);
  // pier perimeter (west side stays open to the promenade)
  addBox(boxes, 8.6, 46.4, -161.6, -161.15);
  addBox(boxes, 45.45, 46.6, -231.2, -161.1);
  addBox(boxes, 8.6, 46.6, -231.2, -230.45);
}

/* ------------------------------------------------------------------ */
/* backdrop blocks                                                     */
/* ------------------------------------------------------------------ */

function buildBackdrop(root, K) {
  const { struct } = K;
  const blocks = [
    // end of the street
    { x: -15.5, z: -240.5, w: 13, h: 17, face: 'N', seed: 71, wall: '#7d7488', trim: '#9c93aa' },
    { x: -1.5, z: -240.5, w: 13, h: 21, face: 'N', seed: 72, wall: '#8a7a80', trim: '#a99aa0' },
    // west end of the cross street
    { x: -48.2, z: -135.8, w: 18.6, h: 19, face: 'E', seed: 73, wall: '#706c86', trim: '#8e8aa4' },
    // north side of the cross street, west of the old houses
    { x: -24.8, z: -128.2, w: 10.4, h: 14.5, face: 'S', seed: 74, wall: '#8f7c84', trim: '#ad9aa2' },
    { x: -36.6, z: -128.2, w: 12.0, h: 18, face: 'S', seed: 75, wall: '#7a7b94', trim: '#9899b2' },
    // south side of the cross street, west of the grocery
    { x: -28.8, z: -148.6, w: 12.6, h: 15, face: 'N', seed: 76, wall: '#9a8276', trim: '#b8a094' },
    { x: -42.6, z: -148.6, w: 12.6, h: 12.5, face: 'N', seed: 77, wall: '#7c7890', trim: '#9a96ae' },
    // taller residential blocks rising behind the four shops
    { x: -25.2, z: -155, w: 15, h: 17, face: 'E', seed: 78, wall: '#807a96', trim: '#9e98b4' },
    { x: -25.2, z: -170, w: 12, h: 22, face: 'E', seed: 79, wall: '#8c7c86', trim: '#aa9aa4' },
    { x: -25.2, z: -187, w: 16, h: 15.5, face: 'E', seed: 80, wall: '#7d8298', trim: '#9ba0b6' },
    { x: -25.2, z: -204, w: 12, h: 20, face: 'E', seed: 81, wall: '#94808a', trim: '#b29ea8' },
  ];
  const depth = 10;
  for (const b of blocks) {
    const floors = Math.max(3, Math.round(b.h / 3.25));
    const cols = Math.max(3, Math.round(b.w / 3.3));
    const mat = facadeMat(
      {
        seed: b.seed,
        cols,
        floors,
        wall: b.wall,
        trim: b.trim,
        warmProb: 0.42,
        coolProb: 0.08,
        balconies: b.seed % 2 === 0,
        ac: false,
        door: false,
      },
      { emissiveIntensity: 1.0, size: 512 },
    );
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), mat);
    let bx = b.x;
    let bz = b.z;
    if (b.face === 'N') {
      bz = b.z - depth / 2 - 0.02;
    } else if (b.face === 'S') {
      plane.rotation.y = Math.PI;
      bz = b.z + depth / 2 + 0.02;
    } else if (b.face === 'E') {
      plane.rotation.y = Math.PI / 2;
      bx = b.x - depth / 2 - 0.02;
    }
    plane.position.set(b.x, b.h / 2, b.z);
    root.add(plane);
    struct.box(depth, b.h + 0.6, b.w + 0.4, bx, b.h / 2 - 0.3, bz, { color: b.wall });
  }
}

/* ------------------------------------------------------------------ */
/* ferris wheel                                                        */
/* ------------------------------------------------------------------ */

function buildFerris(root, K) {
  const { struct, woodB, metalB, boxes, circles, interactables, glowTex, poolTex } = K;
  const F = LAYOUT.south.ferris;
  const FX = F.x;
  const FZ = F.z;
  const HY = F.hubY;
  const R = F.R;
  const N = F.cabins;
  const fg = new THREE.Group();
  fg.name = 'ferris';
  root.add(fg);

  const wheel = new THREE.Group();
  wheel.position.set(FX, HY, FZ);
  fg.add(wheel);

  // rims + inner ring + hub
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cdb8da', roughness: 0.4, metalness: 0.45, emissive: new THREE.Color('#5a3a66'), emissiveIntensity: 0.35 });
  const ringGeo = new THREE.TorusGeometry(R, 0.13, 6, 84);
  for (const dx of [-0.95, 0.95]) {
    const ring = new THREE.Mesh(ringGeo, rimMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = dx;
    wheel.add(ring);
  }
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.6, 0.085, 6, 60), rimMat);
  ring2.rotation.y = Math.PI / 2;
  wheel.add(ring2);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.05, 2.9, 18),
    new THREE.MeshStandardMaterial({ color: '#3a3348', roughness: 0.4, metalness: 0.6 }),
  );
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);

  // spokes on both sides
  const spokes = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0.55 }), { geometry: 'cyl', name: 'ferris-spokes', cast: true, receive: false });
  for (const dx of [-0.95, 0.95]) {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      spokes.beam(new THREE.Vector3(dx, 0, 0), new THREE.Vector3(dx, Math.cos(a) * R, Math.sin(a) * R), 0.085, { color: '#8d7fa6' });
      const a2 = ((i + 0.5) / N) * TAU;
      spokes.beam(new THREE.Vector3(dx, Math.cos(a2) * R * 0.6, Math.sin(a2) * R * 0.6), new THREE.Vector3(dx, Math.cos(a) * R, Math.sin(a) * R), 0.055, { color: '#7a6e94' });
    }
  }
  spokes.build(wheel);

  // rim bulbs (warm + pink alternating)
  const bulbsWarm = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'ferris-bulbs-warm', cast: false, receive: false });
  const bulbsPink = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'ferris-bulbs-pink', cast: false, receive: false });
  const WARM = new THREE.Color(2.5, 1.75, 1.1);
  const PINK = new THREE.Color(2.5, 1.15, 1.65);
  for (let i = 0; i < N * 2; i++) {
    const a = (i / (N * 2)) * TAU;
    const y = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const warm = i % 2 === 0;
    const b = warm ? bulbsWarm : bulbsPink;
    b.sphere(0.36, 1.1, y, z, { color: warm ? WARM : PINK });
    b.sphere(0.36, -1.1, y, z, { color: warm ? WARM : PINK });
  }
  bulbsWarm.build(wheel);
  bulbsPink.build(wheel);
  // inner ring bulbs
  const innerBulbs = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'ferris-bulbs-inner', cast: false, receive: false });
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    innerBulbs.sphere(0.28, 0, Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, { color: new THREE.Color(2.2, 1.5, 1.0) });
  }
  innerBulbs.build(wheel);

  // hub glow sprite
  const hubGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd2e2', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  hubGlow.scale.set(9, 9, 1);
  hubGlow.position.set(FX - 1.6, HY, FZ);
  fg.add(hubGlow);

  // ---- hanging cabins (instanced, kept upright) ----
  const cabinCount = N;
  const mkInst = (geo, mat, cast = true) => {
    const m = new THREE.InstancedMesh(geo, mat, cabinCount);
    m.frustumCulled = false;
    m.castShadow = cast;
    m.receiveShadow = cast;
    fg.add(m);
    return m;
  };
  const bodyMesh = mkInst(
    new THREE.BoxGeometry(1.55, 1.3, 1.55),
    new THREE.MeshStandardMaterial({ color: '#f1dcc8', roughness: 0.62, metalness: 0.05, emissive: new THREE.Color('#5a2a30'), emissiveIntensity: 0.2 }),
  );
  const winMesh = mkInst(new THREE.BoxGeometry(1.6, 0.5, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.95, 1.45, 0.92) }), false);
  const floorMesh = mkInst(new THREE.BoxGeometry(1.62, 0.1, 1.62), new THREE.MeshStandardMaterial({ color: '#4a3440', roughness: 0.7 }));
  // open-ended so the roof has no dark underside cap blocking the sky from inside the cabin
  const roofGeo = new THREE.ConeGeometry(1.3, 0.56, 4, 1, true);
  roofGeo.rotateY(Math.PI / 4);
  const roofMesh = mkInst(roofGeo, new THREE.MeshStandardMaterial({ color: '#9c3f50', roughness: 0.55, metalness: 0.1 }));
  const rodMesh = mkInst(new THREE.BoxGeometry(0.09, 0.5, 0.09), new THREE.MeshStandardMaterial({ color: '#3a3348', roughness: 0.5, metalness: 0.5 }));

  // ---- A-frame supports + footings ----
  const frame = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.45 }), { geometry: 'box', name: 'ferris-frame' });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const base = new THREE.Vector3(FX + sx * 3.0, Y0, FZ + sz * 6.6);
      const top = new THREE.Vector3(FX + sx * 1.5, HY, FZ);
      frame.beam(base, top, 0.42, { color: '#4a4258' });
      addCircle(circles, base.x, base.z, 0.72);
      struct.box(1.3, 0.5, 1.3, base.x, Y0 + 0.25, base.z, { color: '#6a6278' });
    }
    const a = new THREE.Vector3(FX + sx * 3.0, Y0, FZ + 6.6).lerp(new THREE.Vector3(FX + sx * 1.5, HY, FZ), 0.4);
    const b = new THREE.Vector3(FX + sx * 3.0, Y0, FZ - 6.6).lerp(new THREE.Vector3(FX + sx * 1.5, HY, FZ), 0.4);
    frame.beam(a, b, 0.26, { color: '#4a4258' });
  }
  frame.box(4.4, 0.34, 0.34, FX, HY - 0.55, FZ, { color: '#3a3348' });
  frame.build(fg);
  // the bottom cabin sweeps around the hub axis: keep the player from standing inside it
  addCircle(circles, FX, FZ, 2.05);

  // ---- boarding dock arch + sign + glowing landing circle ----
  struct.box(0.28, 3.7, 0.28, 23.9, Y0 + 1.85, -198.6, { color: '#3a2c46' });
  struct.box(0.28, 3.7, 0.28, 23.9, Y0 + 1.85, -193.4, { color: '#3a2c46' });
  struct.box(0.3, 0.28, 5.7, 23.9, Y0 + 3.74, -196.0, { color: '#3a2c46' });
  addCircle(circles, 23.9, -198.6, 0.28);
  addCircle(circles, 23.9, -193.4, 0.28);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.9, 1.06),
    signMaterial('星河摩天轮', { w: 1024, h: 220, bg: '#3a1a44', fg: '#ffe4c4', sub: 'XINGHE WHEEL · 登舱处', accent: '#ff9ec4', fontPx: 132, seed: 131 }, 1.05),
  );
  sign.rotation.y = -Math.PI / 2;
  sign.position.set(23.72, Y0 + 3.08, -196.0);
  fg.add(sign);
  // string of lanterns along the arch beam
  for (let i = 0; i < 7; i++) {
    const lz = -198.3 + i * 0.77;
    K.glowB.sphere(0.2, 23.72, Y0 + 3.56, lz, { color: new THREE.Color(2.5, 1.3, 0.8) });
  }
  const dockRing = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.5, 36),
    new THREE.MeshBasicMaterial({ map: poolTex, color: '#ff9ec4', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  dockRing.rotation.x = -Math.PI / 2;
  dockRing.position.set(24.95, Y0 + 0.02, -196.0);
  fg.add(dockRing);
  const dockPool = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 5.2),
    new THREE.MeshBasicMaterial({ map: poolTex, color: '#ff8fbe', transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  dockPool.rotation.x = -Math.PI / 2;
  dockPool.position.set(25.4, Y0 + 0.015, -196.0);
  fg.add(dockPool);

  // pink wash light from the wheel
  const wheelLight = new THREE.PointLight('#ffb0d4', 30, 38, 2);
  wheelLight.position.set(FX - 3.0, 8.2, FZ);
  fg.add(wheelLight);

  interactables.push({
    id: 'ferris',
    kind: 'ferris',
    x: 24.55,
    z: -196.0,
    r: 2.9,
    label: '坐一圈星河摩天轮',
  });

  const state = { angle: 0.35, speed: F.speed };
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);
  const _e = new THREE.Euler();

  function cabinInfo(i) {
    const a = state.angle + (i / N) * TAU;
    const py = HY + Math.cos(a) * R;
    const pz = FZ + Math.sin(a) * R;
    return { x: FX, y: py, z: pz, floorY: py - 2.0, cos: Math.cos(a) };
  }

  function updateCabins(time) {
    for (let i = 0; i < N; i++) {
      const c = cabinInfo(i);
      const cy = c.y - 1.25;
      const sway = Math.sin(time * 0.9 + i * 1.3) * 0.025;
      _e.set(sway, 0, sway * 0.6);
      _q.setFromEuler(_e);
      // body
      _p.set(c.x, cy, c.z);
      _m.compose(_p, _q, _s);
      bodyMesh.setMatrixAt(i, _m);
      // lit window band
      _p.set(c.x, cy + 0.2, c.z);
      _m.compose(_p, _q, _s);
      winMesh.setMatrixAt(i, _m);
      // floor
      _p.set(c.x, cy - 0.72, c.z);
      _m.compose(_p, _q, _s);
      floorMesh.setMatrixAt(i, _m);
      // roof
      _p.set(c.x, cy + 0.92, c.z);
      _m.compose(_p, _q, _s);
      roofMesh.setMatrixAt(i, _m);
      // hanger rod
      _p.set(c.x, cy + 1.28, c.z);
      _m.compose(_p, _q, _s);
      rodMesh.setMatrixAt(i, _m);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    winMesh.instanceMatrix.needsUpdate = true;
    floorMesh.instanceMatrix.needsUpdate = true;
    roofMesh.instanceMatrix.needsUpdate = true;
    rodMesh.instanceMatrix.needsUpdate = true;
  }
  updateCabins(0);

  return {
    group: fg,
    state,
    R,
    N,
    x: FX,
    z: FZ,
    hubY: HY,
    dock: { x: 24.55, z: -196.0, yaw: -Math.PI / 2 },
    exit: { x: 24.55, z: -196.0, yaw: -Math.PI / 2 },
    cabinInfo,
    nearestBottom() {
      let best = 0;
      let bestCos = 2;
      for (let i = 0; i < N; i++) {
        const c = cabinInfo(i);
        if (c.cos < bestCos) {
          bestCos = c.cos;
          best = i;
        }
      }
      return { index: best, cos: bestCos, ...cabinInfo(best) };
    },
    update(time, dt) {
      state.angle = (state.angle + state.speed * dt) % TAU;
      wheel.rotation.x = state.angle;
      updateCabins(time);
      dockRing.material.opacity = 0.62 + Math.sin(time * 2.4) * 0.16;
    },
  };
}

/* ------------------------------------------------------------------ */
/* pier + south street props (lamps, benches, vending, postbox, bikes, cats) */
/* ------------------------------------------------------------------ */

function buildDistrictProps(root, K) {
  const { struct, woodB, glowB, metalB, cylB, boxes, circles, interactables, cats, bikes, glowTex, poolTex } = K;
  const rng = makeRng(7331);

  // ---- south + pier lamps (glow sprites + light pools, no extra real lights) ----
  const lampSpots = [...LAYOUT.southLamps, ...LAYOUT.pierLamps];
  if (hasHero('lamp')) {
    const m = heroInstances('lamp', lampSpots.map((l) => ({ x: l.x, y: Y0, z: l.z })), { name: 'hero-lamps-south' });
    if (m) root.add(m);
  } else {
    for (const l of lampSpots) {
      cylB.cyl(0.3, 5.4, l.x, Y0 + 2.7, l.z, { color: '#25302d' });
      glowB.sphere(0.34, l.x - 1.62, Y0 + 4.99, l.z, { color: new THREE.Color(2.6, 2.0, 1.25) });
    }
  }
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  for (const l of lampSpots) {
    addCircle(circles, l.x, l.z, 0.36);
    const hx = l.x + HERO_ANCHORS.lampBulb.x;
    const hy = Y0 + HERO_ANCHORS.lampBulb.y;
    const gx = l.x + HERO_ANCHORS.lampGlobe.x;
    const gy = Y0 + HERO_ANCHORS.lampGlobe.y;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd6a6', transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(2.6, 2.6, 1);
    glow.position.set(hx, hy + 0.02, l.z);
    root.add(glow);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd6a6', transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(4.4, 4.4, 1);
    halo.position.set(hx, hy + 0.02, l.z);
    root.add(halo);
    const gglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd6a6', transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false }));
    gglow.scale.set(1.4, 1.4, 1);
    gglow.position.set(gx, gy + 0.02, l.z);
    root.add(gglow);
    const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: poolTex, color: '#ffbf8a', transparent: true, opacity: 0.19, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(7.8, 10.5, 1);
    pool.position.set(l.x - 0.7, 0.045, l.z);
    root.add(pool);
  }

  // ---- pier benches (facing north / west) ----
  const pierBenches = [
    { x: 20.0, z: -229.35, ry: Math.PI / 2, face: 'N' },
    { x: 34.0, z: -229.35, ry: Math.PI / 2, face: 'N' },
    { x: 44.15, z: -186.5, ry: Math.PI, face: 'W' },
  ];
  if (hasHero('bench')) {
    const m = heroInstances('bench', pierBenches.map((b) => ({ x: b.x, y: Y0, z: b.z, ry: b.ry })), { name: 'hero-benches-pier' });
    if (m) root.add(m);
  } else {
    for (const b of pierBenches) {
      const alongX = b.face === 'N';
      woodB.box(alongX ? 1.8 : 0.5, 0.08, alongX ? 0.5 : 1.8, b.x, Y0 + 0.46, b.z, { color: '#7f5f49' });
      woodB.box(alongX ? 1.8 : 0.08, 0.5, alongX ? 0.08 : 1.8, b.x, Y0 + 0.72, b.z + (alongX ? 0.24 : 0), { color: '#775744' });
    }
  }
  pierBenches.forEach((b, i) => {
    if (b.face === 'N') {
      addBox(boxes, b.x - 1.02, b.x + 1.02, b.z - 0.5, b.z + 0.45);
      interactables.push({
        id: 'pier-bench-' + i,
        kind: 'bench',
        x: b.x,
        z: b.z - 0.1,
        r: 2.2,
        label: '坐在栈桥边歇一会儿',
        seat: { x: b.x, z: b.z, yaw: 0, camY: Y0 + 1.1 },
        stand: { x: b.x, z: b.z - 0.95, yaw: 0 },
      });
    } else {
      addBox(boxes, b.x - 0.45, b.x + 0.5, b.z - 1.02, b.z + 1.02);
      interactables.push({
        id: 'pier-bench-' + i,
        kind: 'bench',
        x: b.x - 0.1,
        z: b.z,
        r: 2.2,
        label: '坐在栈桥边歇一会儿',
        seat: { x: b.x, z: b.z, yaw: Math.PI / 2, camY: Y0 + 1.1 },
        stand: { x: b.x - 0.95, z: b.z, yaw: Math.PI / 2 },
      });
    }
  });

  // ---- pier vending machine (facing west, -X) ----
  const vend = { x: 44.02, y: Y0, z: -218.0, ry: -Math.PI / 2 };
  if (hasHero('vending')) {
    const m = heroInstances('vending', [{ x: vend.x, y: vend.y, z: vend.z, ry: vend.ry }], { name: 'hero-vending-pier' });
    if (m) root.add(m);
  } else {
    woodB.box(0.98, 1.86, 0.72, vend.x, Y0 + 0.97, vend.z, { color: '#c9d2dc' });
  }
  {
    const g = new THREE.Group();
    g.position.set(vend.x, vend.y, vend.z);
    g.rotation.y = vend.ry;
    const disp = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.96),
      new THREE.MeshBasicMaterial({ map: makeVendingDisplay(78), color: new THREE.Color(1.16, 1.18, 1.22) }),
    );
    disp.position.set(-0.06, 1.24, 0.409);
    g.add(disp);
    root.add(g);
    const fx = Math.sin(vend.ry);
    const fz = Math.cos(vend.ry);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#bfe2ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(2.6, 3.0, 1);
    sp.position.set(vend.x + fx * 0.7, Y0 + 1.35, vend.z + fz * 0.7);
    root.add(sp);
    addBox(boxes, vend.x - 0.44, vend.x + 0.44, vend.z - 0.54, vend.z + 0.54);
    interactables.push({
      id: 'vending-pier',
      kind: 'vending',
      x: vend.x + fx * 1.05,
      z: vend.z + fz * 1.05,
      r: 1.8,
      label: '买一罐热饮',
    });
  }

  // ---- pier postbox ----
  const pb = { x: 10.65, y: Y0, z: -221.2, ry: Math.PI / 2 };
  if (hasHero('postbox')) {
    const m = heroInstances('postbox', [{ x: pb.x, y: pb.y, z: pb.z, ry: pb.ry }], { name: 'hero-postbox-pier' });
    if (m) root.add(m);
  } else {
    cylB.cyl(0.48, 1.3, pb.x, Y0 + 0.65, pb.z, { color: '#1f6b4a' });
  }
  addCircle(circles, pb.x, pb.z, 0.4);
  interactables.push({
    id: 'postbox-pier',
    kind: 'postbox',
    x: pb.x + 0.95,
    z: pb.z,
    r: 1.8,
    label: '寄一张明信片',
  });

  // ---- rideable bicycles ----
  const bikeSpots = [
    { x: 6.95, z: 12.15, yaw: 0.22 },
    // 路口正对望江桥的一辆：骑上去就是过桥
    { x: 2.1, z: -138.0, yaw: -Math.PI / 2 },
    { x: 12.3, z: -176.4, yaw: 0.6 },
  ];
  for (let i = 0; i < bikeSpots.length; i++) {
    const b = bikeSpots[i];
    const bike = makeRideable('bike', { id: 'bike-' + i, x: b.x, z: b.z, yaw: b.yaw, name: 'ride-bike-' + i });
    root.add(bike.group);
    bikes.push(bike);
  }

  // ---- pettable cats on the pier ----
  const catSpots = [
    { id: 'cat-4', x: 34.0, y: Y0 + 0.476, z: -229.32, ry: 0.35, s: 0.9, tint: '#c98a56' },
    { id: 'cat-5', x: -9.42, y: Y0, z: -191.6, ry: 1.2, s: 0.86, tint: '#e2d6c4' },
  ];
  for (const c of catSpots) {
    let g = hasHero('cat') ? heroObject('cat', { name: c.id, tints: { M_fur: c.tint } }) : null;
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
    root.add(g);
    const cat = { id: c.id, group: g, x: c.x, y: c.y, z: c.z, baseRy: c.ry, baseS: c.s, react: 0, seed: rng() * 6 };
    cats.push(cat);
    interactables.push({ id: c.id, kind: 'cat', x: c.x, z: c.z, r: 2.15, label: '摸摸小猫', cat });
  }

  // ---- pier planter boxes along the east edge (extra colour) ----
  for (const pz of [-170.5, -197.0, -223.5]) {
    struct.box(0.8, 0.55, 2.2, 44.6, Y0 + 0.275, pz, { color: '#8d8398' });
    struct.box(0.7, 0.5, 2.0, 44.6, Y0 + 0.78, pz, { color: '#2c4a34' });
    addBox(boxes, 44.15, 45.05, pz - 1.15, pz + 1.15);
    for (let i = 0; i < 4; i++) {
      glowB.sphere(0.2, 44.6 + (i % 2 ? 0.12 : -0.12), Y0 + 1.08, pz - 0.75 + i * 0.5, { color: new THREE.Color(1.5, 0.72, 0.95) });
    }
  }
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */

export function createDistrict(scene, mats, assets) {
  const root = new THREE.Group();
  root.name = 'south-district';
  scene.add(root);

  const boxes = [];
  const circles = [];
  const interactables = [];
  const cats = [];
  const bikes = [];
  const tableSpots = [];
  const stoolSpots = [];
  const steamerSpots = [];

  // shared batches (keeps the whole district at a handful of draw calls)
  const struct = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }), { geometry: 'box', name: 'south-struct' });
  const woodB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 }), { geometry: 'box', name: 'south-wood' });
  const metalB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0.55 }), { geometry: 'box', name: 'south-metal' });
  const cylB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), { geometry: 'cyl', name: 'south-cyl' });
  const goodsB = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 }), { geometry: 'box', name: 'south-goods' });
  const glowB = new Batch(new THREE.MeshBasicMaterial({ color: '#ffffff' }), { geometry: 'sphere', name: 'south-glow', cast: false, receive: false });

  const K = {
    struct,
    woodB,
    metalB,
    cylB,
    goodsB,
    glowB,
    boxes,
    circles,
    interactables,
    cats,
    bikes,
    tableSpots,
    stoolSpots,
    steamerSpots,
    glowTex: assets.glowTex,
    poolTex: assets.poolTex,
    rng: makeRng(4242),
  };

  buildPierAndGround(root, K);
  buildInvisibleWalls(boxes);
  buildBackdrop(root, K);
  const shopInfo = buildShops(root, K);
  const ferris = buildFerris(root, K);
  buildDistrictProps(root, K);

  // build the batches last so every builder could add to them
  struct.build(root);
  woodB.build(root);
  metalB.build(root);
  cylB.build(root);
  goodsB.build(root);
  glowB.build(root);

  return {
    group: root,
    boxes,
    circles,
    interactables,
    cats,
    bikes,
    shops: shopInfo.shops,
    ferris,
    update(time, dt) {
      ferris.update(time, dt);
      if (shopInfo.recordDisc) shopInfo.recordDisc.rotation.y -= dt * 1.6;
    },
  };
}
