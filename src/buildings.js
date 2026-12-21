import * as THREE from 'three';
import { Batch, canvasTexture, makeRng } from './utils.js';
import { makeBoard, makeFacade, makeShopfront, makeLanternTexture } from './textures.js';
import { LAYOUT, HOUSES, SNACK_HOUSE, DESSERT_HOUSE } from './layout.js';
import { hasHero, heroInstances } from './heroes.js';

let lanternTexRed = null;
let lanternTexAmber = null;
let lanternCapMat = null;
let lanternTasselMat = null;

/** Ribbed hanging lantern (lathe body + brass caps + tassel). Origin at lantern centre. */
function makeLantern(tone = 'red', scale = 1) {
  if (!lanternTexRed) {
    lanternTexRed = makeLanternTexture('red');
    lanternTexAmber = makeLanternTexture('amber');
    lanternCapMat = new THREE.MeshStandardMaterial({ color: '#b4843c', roughness: 0.38, metalness: 0.85 });
    lanternTasselMat = new THREE.MeshStandardMaterial({ color: '#a82a1c', roughness: 0.8, metalness: 0 });
  }
  const amber = tone === 'amber';
  const bodyMat = new THREE.MeshBasicMaterial({
    map: amber ? lanternTexAmber : lanternTexRed,
    color: new THREE.Color(amber ? '#ffd2a0' : '#ffe2cc').multiplyScalar(amber ? 1.55 : 1.85),
  });
  const capMat = lanternCapMat;
  const g = new THREE.Group();
  // radius profile: a plump sphere-ish belly with a gentle top/bottom lip
  const pts = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = -0.235 + t * 0.47;
    const bulge = Math.sin(Math.pow(t, 0.86) * Math.PI);
    const lip = 1 + 0.06 * Math.pow(Math.abs(t * 2 - 1), 6);
    pts.push(new THREE.Vector2(Math.max(0.001, 0.238 * bulge * lip), y));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), bodyMat);
  g.add(body);
  // brass caps: stepped cylinder + thin gold collar ring where the paper gathers
  const capGeo = new THREE.CylinderGeometry(0.1, 0.125, 0.05, 20);
  const capTop = new THREE.Mesh(capGeo, capMat);
  capTop.position.y = 0.248;
  g.add(capTop);
  const capBot = new THREE.Mesh(capGeo, capMat);
  capBot.position.y = -0.248;
  g.add(capBot);
  const ringGeo = new THREE.TorusGeometry(0.1, 0.012, 6, 24);
  const ringTop = new THREE.Mesh(ringGeo, capMat);
  ringTop.rotation.x = Math.PI / 2;
  ringTop.position.y = 0.222;
  g.add(ringTop);
  const ringBot = new THREE.Mesh(ringGeo, capMat);
  ringBot.rotation.x = Math.PI / 2;
  ringBot.position.y = -0.222;
  g.add(ringBot);
  // finial + hanging loop on top
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 0.035, 16), capMat);
  finial.position.y = 0.288;
  g.add(finial);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 6, 14), capMat);
  loop.position.y = 0.322;
  g.add(loop);
  // tassel: knot bead + flared silk skirt
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), capMat);
  knot.position.y = -0.288;
  g.add(knot);
  const tasselPts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    tasselPts.push(new THREE.Vector2(0.016 + t * 0.022 + 0.008 * Math.sin(t * Math.PI), -0.3 - t * 0.3));
  }
  const tassel = new THREE.Mesh(new THREE.LatheGeometry(tasselPts, 10), lanternTasselMat);
  g.add(tassel);
  g.scale.setScalar(scale);
  return g;
}

/* ------------------------------------------------------------------ */
/* roofs                                                              */
/* ------------------------------------------------------------------ */

function buildGableRoofGeometry(w, d, roofH, overhangX = 0.55, overhangZ = 0.42) {
  const hd = d / 2 + overhangX;
  const hw = w / 2 + overhangZ;
  const slopeLen = Math.hypot(hd, roofH);
  const tile = 2.3;
  const pos = [];
  const uv = [];
  const idx = [];

  const pushV = (x, y, z, u, v) => {
    pos.push(x, y, z);
    uv.push(u, v);
    return pos.length / 3 - 1;
  };

  // street-side slope (+X)
  const e1 = pushV(hd, 0, -hw, -hw / tile, 0);
  const r1 = pushV(0, roofH, -hw, -hw / tile, slopeLen / tile);
  const e2 = pushV(hd, 0, hw, hw / tile, 0);
  const r2 = pushV(0, roofH, hw, hw / tile, slopeLen / tile);
  idx.push(e1, r1, e2, e2, r1, r2);

  // back slope (-X)
  const f1 = pushV(-hd, 0, -hw, hw / tile, 0);
  const g1 = pushV(0, roofH, -hw, hw / tile, slopeLen / tile);
  const f2 = pushV(-hd, 0, hw, -hw / tile, 0);
  const g2 = pushV(0, roofH, hw, -hw / tile, slopeLen / tile);
  idx.push(f1, f2, g2, f1, g2, g1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildGableEndsGeometry(w, d, roofH) {
  const hw = w / 2;
  const hd = d / 2;
  const pos = [];
  const pushTri = (z, flip) => {
    const a = [-hd, 0, z];
    const b = [hd, 0, z];
    const c = [0, roofH, z];
    if (flip) pos.push(...a, ...c, ...b);
    else pos.push(...a, ...b, ...c);
  };
  pushTri(-hw, false);
  pushTri(hw, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/* facade materials                                                    */
/* ------------------------------------------------------------------ */

function facadeMaterial(opts, { emissiveIntensity = 1.6, roughness = 0.9, size = 640 } = {}) {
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

/* ------------------------------------------------------------------ */
/* left-side old houses + shops                                        */
/* ------------------------------------------------------------------ */

function buildHouses(scene, mats, glowTex) {
  const group = new THREE.Group();
  group.name = 'houses';
  scene.add(group);

  const boxes = new Batch(mats.plasterBatch, { geometry: 'box', name: 'house-bodies' });
  const woodBatch = new Batch(mats.wood, { geometry: 'box', name: 'house-wood' });
  const ridgeBatch = new Batch(mats.roofRidge, { geometry: 'cylLow', name: 'ridge-caps' });
  const tankBatch = new Batch(mats.metal, { geometry: 'box', name: 'roof-clutter' });
  const tankCyl = new Batch(mats.metalLight, { geometry: 'cyl', name: 'roof-tanks' });
  const pipeBatch = new Batch(mats.metalDark, { geometry: 'cylLow', name: 'house-downpipes' });
  const sillBatch = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }), { geometry: 'box', name: 'window-sills' });
  const acPlacements = [];
  const sway = [];

  const cX = LAYOUT.housesX - HOUSE_DEPTH_HALF();
  const gableMats = {};
  const getGableMat = (color) => {
    if (!gableMats[color]) gableMats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
    return gableMats[color];
  };

  for (const h of HOUSES) {
    const floors = Math.max(2, Math.round(h.height / 3.25));
    const cols = Math.max(2, Math.round(h.width / 3.5));
    const mat = facadeMaterial(
      {
        seed: h.seed,
        cols,
        floors,
        wall: h.wall,
        trim: h.trim,
        warmProb: h.warmProb,
        coolProb: 0.07,
        balconies: h.balconies,
        // AC units are real instanced meshes (ac_unit.glb) on the near houses
        ac: false,
        door: h.seed !== SNACK_HOUSE.seed && h.seed !== DESSERT_HOUSE.seed,
      },
      { emissiveIntensity: 1.12, size: 1024 },
    );
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h.width, h.height), mat);
    plane.rotation.y = Math.PI / 2;
    plane.position.set(LAYOUT.housesX + 0.02, h.height / 2, h.centerZ);
    plane.receiveShadow = true;
    group.add(plane);

    // 3D window sills + wall-mounted AC units aligned with the baked facade grid
    {
      const side = Math.round(1024 * 0.045);
      const top = Math.round(1024 * 0.052);
      const bottom = Math.round(1024 * 0.035);
      const cw = (1024 - side * 2) / cols;
      const ch = (1024 - top - bottom) / floors;
      const arng = makeRng(h.seed * 131 + 7);
      const skipGround = h.seed === SNACK_HOUSE.seed || h.seed === DESSERT_HOUSE.seed;
      for (let r = 0; r < floors; r++) {
        if (skipGround && r === floors - 1) continue;
        for (let c = 0; c < cols; c++) {
          const wx = side + c * cw + cw * 0.17;
          const wy = top + r * ch + ch * 0.2;
          const ww = cw * 0.66;
          const wh = ch * 0.52;
          const balconyCol = h.balconies && c % 3 === 1;
          const winBottomY = h.height * (1 - (wy + wh) / 1024);
          const winCenterZ = h.centerZ - ((wx + ww / 2) / 1024 - 0.5) * h.width;
          // projecting stone sill
          if (!(balconyCol && r > 0)) {
            sillBatch.box(0.16, 0.07, (ww / 1024) * h.width + 0.16, LAYOUT.housesX + 0.1, winBottomY - 0.02, winCenterZ, { color: h.trim });
          }
          // AC condenser beside the window (texture draws its shadow; the real unit is instanced below)
          const roll = arng();
          if (roll < 0.22 && !balconyCol && r < floors - 1) {
            const cxCanvas = wx + ww * (arng.chance(0.5) ? 0.9 : -0.12);
            if (cxCanvas > side + 10 && cxCanvas < 1024 - side - 10) {
              const acZ = h.centerZ - (cxCanvas / 1024 - 0.5) * h.width;
              acPlacements.push({ x: LAYOUT.housesX + 0.04, y: winBottomY - 0.34, z: acZ, ry: Math.PI / 2 });
            }
          }
        }
      }
    }

    // rain downpipe at the far edge of each house
    {
      const pz = h.zFar + 0.16;
      const py0 = 0.13;
      pipeBatch.cyl(0.085, h.height - 0.5, LAYOUT.housesX + 0.1, py0 + (h.height - 0.5) / 2, pz, { color: '#383244' });
      pipeBatch.cyl(0.085, 0.46, LAYOUT.housesX + 0.26, py0 + 0.2, pz, { rx: Math.PI / 2 - 0.3, color: '#383244' });
      for (const fy of [2.2, 5.4, 8.4]) {
        if (fy < h.height - 0.8) sillBatch.box(0.16, 0.06, 0.26, LAYOUT.housesX + 0.08, fy, pz, { color: '#2c2838' });
      }
    }

    // body (sides / back / top)
    boxes.box(h.depth, h.height, h.width, cX, h.height / 2, h.centerZ, { color: h.wall });

    // pitched tiled roof
    const roofH = 1.5 + (h.width % 3) * 0.18;
    const roof = new THREE.Mesh(buildGableRoofGeometry(h.width, h.depth, roofH), mats.roof);
    roof.position.set(cX, h.height, h.centerZ);
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);

    const gables = new THREE.Mesh(buildGableEndsGeometry(h.width, h.depth, roofH - 0.06), getGableMat(h.wall));
    gables.position.set(cX, h.height, h.centerZ);
    group.add(gables);

    // ridge cap + eave boards
    ridgeBatch.cyl(0.2, h.width + 0.95, cX, h.height + roofH + 0.02, h.centerZ, { rx: Math.PI / 2, color: '#2c2a40' });
    woodBatch.box(0.16, 0.2, h.width + 0.3, LAYOUT.housesX + 0.2, h.height - 0.1, h.centerZ, { color: '#33231f' });
    // street-side eave underside shadow board
    woodBatch.box(0.5, 0.12, h.width + 0.2, LAYOUT.housesX + 0.12, h.height - 0.18, h.centerZ, { color: '#2a1c1c' });

    // small parapet / roof clutter on some houses
    if (h.seed % 2 === 0) {
      tankCyl.cyl(1.05, 1.5, cX - 1.8, h.height + roofH * 0.55 + 0.75, h.centerZ + h.width * 0.24, { color: '#8f8aa0' });
      tankBatch.box(1.25, 0.12, 1.25, cX - 1.8, h.height + roofH * 0.55 + 0.06, h.centerZ + h.width * 0.24, { color: '#4a4458' });
    }
    if (h.seed % 3 === 0) {
      tankBatch.box(2.3, 0.1, 1.5, cX - 0.2, h.height + roofH * 0.72, h.centerZ - h.width * 0.2, { rx: 0.5, color: '#3d3a55' });
      tankBatch.box(0.09, 1.4, 0.09, cX + 0.6, h.height + roofH * 0.45 + 0.7, h.centerZ - h.width * 0.2 - 0.5, { color: '#3a3648' });
    }
  }

  boxes.build(group);
  woodBatch.build(group);
  ridgeBatch.build(group);
  tankBatch.build(group);
  tankCyl.build(group);
  pipeBatch.build(group);
  sillBatch.build(group);
  if (acPlacements.length && hasHero('ac')) {
    const acHero = heroInstances('ac', acPlacements, { name: 'hero-ac-units', cast: true, receive: false });
    if (acHero) group.add(acHero);
  }

  // ---- 临江小吃部 shopfront ------------------------------------------------
  const snackZ = SNACK_HOUSE.centerZ;
  const shopTex = makeShopfront(71, { title: '小馄饨 · 糖粥 · 绿豆汤' });
  const shopMat = new THREE.MeshStandardMaterial({
    map: shopTex,
    emissiveMap: shopTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.52,
    roughness: 0.75,
  });
  const shopW = 9.0;
  const shopH = 3.25;
  const shop = new THREE.Mesh(new THREE.PlaneGeometry(shopW, shopH), shopMat);
  shop.rotation.y = Math.PI / 2;
  shop.position.set(LAYOUT.housesX + 0.06, 0.14 + shopH / 2, snackZ);
  group.add(shop);

  // sign board
  const signTex = makeBoard('临江小吃部', {
    w: 1024,
    h: 240,
    bg: '#4c171c',
    fg: '#ffe3ab',
    sub: 'LINJIANG SNACKS · 自 1998',
    accent: '#f0b468',
    fontPx: 128,
    seed: 5,
  });
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 1.42),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.46,
      roughness: 0.72,
    }),
  );
  sign.rotation.y = Math.PI / 2;
  sign.position.set(LAYOUT.housesX + 0.16, 4.32, snackZ);
  group.add(sign);
  // sign backing box + carved wooden frame + little tiled eave
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.56, 7.78), mats.woodDark);
  signBack.position.set(LAYOUT.housesX + 0.08, 4.32, snackZ);
  signBack.castShadow = true;
  group.add(signBack);
  {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#3b1a1c', roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#b9863f', roughness: 0.42, metalness: 0.65 });
    const fx = LAYOUT.housesX + 0.19;
    for (const dy of [-0.76, 0.76]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 8.04), frameMat);
      rail.position.set(fx, 4.32 + dy, snackZ);
      rail.castShadow = true;
      group.add(rail);
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 7.8), trimMat);
      inlay.position.set(fx + 0.085, 4.32 + dy, snackZ);
      group.add(inlay);
    }
    for (const dz of [-3.97, 3.97]) {
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.65, 0.14), frameMat);
      stile.position.set(fx, 4.32, snackZ + dz);
      stile.castShadow = true;
      group.add(stile);
    }
    // tiled hood over the sign
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 8.3), mats.roof);
    hood.position.set(LAYOUT.housesX + 0.34, 5.16, snackZ);
    hood.rotation.z = 0.3;
    hood.castShadow = true;
    group.add(hood);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 8.3), frameMat);
    fascia.position.set(LAYOUT.housesX + 0.62, 5.02, snackZ);
    group.add(fascia);
    // carved brackets under the sign
    for (const dz of [-3.4, 0, 3.4]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.14), frameMat);
      br.position.set(LAYOUT.housesX + 0.24, 3.5, snackZ + dz);
      br.castShadow = true;
      group.add(br);
      const br2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.14), frameMat);
      br2.position.set(LAYOUT.housesX + 0.12, 3.64, snackZ + dz);
      group.add(br2);
    }
  }

  // striped awning: woven canvas with fade, folds and a weathered lower edge
  const awnTex = canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c7b08a';
    ctx.fillRect(0, 0, w, h);
    // alternating wine-red / cream stripes with soft fabric shading
    for (let x = 0; x < w; x += 128) {
      const rg = ctx.createLinearGradient(x, 0, x + 64, 0);
      rg.addColorStop(0, '#8d2f2b');
      rg.addColorStop(0.5, '#a23c34');
      rg.addColorStop(1, '#7c2828');
      ctx.fillStyle = rg;
      ctx.fillRect(x, 0, 64, h);
    }
    // canvas weave
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = 'rgba(0,0,0,.05)';
      ctx.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = 'rgba(255,240,214,.035)';
      ctx.fillRect(x, 0, 1, h);
    }
    // fold shading across the slope + darker top tucked under the fascia
    const fg = ctx.createLinearGradient(0, 0, 0, h);
    fg.addColorStop(0, 'rgba(10,6,10,.42)');
    fg.addColorStop(0.18, 'rgba(10,6,10,.08)');
    fg.addColorStop(0.62, 'rgba(255,236,206,.08)');
    fg.addColorStop(1, 'rgba(10,6,10,.24)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);
    // sun-bleach and rain marks
    const arng = makeRng(4242);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = arng.chance(0.5) ? `rgba(255,236,206,${arng.range(0.03, 0.09)})` : `rgba(30,18,14,${arng.range(0.04, 0.12)})`;
      ctx.fillRect(arng() * w, arng() * h, arng.range(8, 34), arng.range(4, 22));
    }
    // thin stitched hem at the bottom
    ctx.fillStyle = 'rgba(40,20,16,.4)';
    ctx.fillRect(0, h - 7, w, 2);
  }, { repeat: [5, 1] });
  const awnMat = new THREE.MeshStandardMaterial({ map: awnTex, roughness: 1.0, metalness: 0, side: THREE.DoubleSide });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.05, 9.2), awnMat);
  awning.position.set(LAYOUT.housesX + 0.9, 3.12, snackZ);
  awning.rotation.z = -0.3;
  awning.castShadow = true;
  group.add(awning);
  const valance = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 9.2), awnMat);
  valance.position.set(LAYOUT.housesX + 1.66, 2.72, snackZ);
  group.add(valance);

  // lanterns hanging from the awning edge (pivoted at the cord so they sway in the river breeze)
  const cordMat = mats.metalDark;
  for (const dz of [-4.2, -2.1, 2.1, 4.2]) {
    const lx = LAYOUT.housesX + 1.5;
    const pivot = new THREE.Group();
    pivot.position.set(lx, 2.86, snackZ + dz);
    const gy = makeLantern('red', 1.0);
    gy.position.y = -0.56;
    pivot.add(gy);
    // hanging cord up to the awning edge
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 5), cordMat);
    cord.position.y = -0.18;
    pivot.add(cord);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: '#ff7a3c', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.scale.set(1.15, 1.15, 1);
    glow.position.y = -0.56;
    pivot.add(glow);
    group.add(pivot);
    sway.push({ obj: pivot, phase: (dz + 4.2) * 1.37 + 0.6, amp: 0.075, speed: 0.95 });
  }
  const shopLight = new THREE.PointLight('#ffb066', 4.6, 14, 2);
  shopLight.position.set(LAYOUT.housesX + 2.9, 2.05, snackZ);
  group.add(shopLight);

  // ---- 晚风糖水 small dessert shop -----------------------------------------
  const dZ = DESSERT_HOUSE.centerZ;
  const shop2Tex = makeShopfront(93, { title: '双皮奶 · 绿豆沙 · 桂花糕', tone: 'cool' });
  const shop2Mat = new THREE.MeshStandardMaterial({
    map: shop2Tex,
    emissiveMap: shop2Tex,
    emissive: 0xffffff,
    emissiveIntensity: 0.56,
    roughness: 0.75,
  });
  const shop2 = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.7), shop2Mat);
  shop2.rotation.y = Math.PI / 2;
  shop2.position.set(LAYOUT.housesX + 0.06, 0.14 + 1.35, dZ + 0.4);
  group.add(shop2);
  const sign2Tex = makeBoard('晚风糖水', {
    w: 768,
    h: 192,
    bg: '#17403f',
    fg: '#ffe8c2',
    sub: 'SWEET SOUP · 手作',
    accent: '#9ad9c8',
    fontPx: 108,
    seed: 9,
  });
  const sign2 = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.15),
    new THREE.MeshStandardMaterial({ map: sign2Tex, emissiveMap: sign2Tex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.72 }),
  );
  sign2.rotation.y = Math.PI / 2;
  sign2.position.set(LAYOUT.housesX + 0.14, 3.72, dZ + 0.4);
  group.add(sign2);
  const awn2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 6.6), new THREE.MeshStandardMaterial({ color: '#2c4a55', roughness: 0.95, side: THREE.DoubleSide }));
  awn2.position.set(LAYOUT.housesX + 0.56, 2.86, dZ + 0.4);
  awn2.rotation.z = -0.32;
  awn2.castShadow = true;
  group.add(awn2);
  const dessertLight = new THREE.PointLight('#ffd08a', 5, 11, 2);
  dessertLight.position.set(LAYOUT.housesX + 2.0, 2.2, dZ + 0.4);
  group.add(dessertLight);
  for (const dz of [-2.4, 2.4]) {
    const pivot = new THREE.Group();
    pivot.position.set(LAYOUT.housesX + 1.3, 2.8, dZ + 0.4 + dz);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: '#ffb570', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.scale.set(1.0, 1.0, 1);
    glow.position.y = -0.35;
    pivot.add(glow);
    group.add(pivot);
    sway.push({ obj: pivot, phase: dz * 1.3 + 4.0, amp: 0.05, speed: 0.85 });
  }

  // ---- pavement life in front of the two shops ------------------------------
  const furnitureBoxes = addShopFurniture(group, snackZ, dZ, sway);

  // 店门口停着的两辆单车现在都是可骑的（见 world.js 用 vehicles.js 统一创建）
  const bikeSpots = [
    { x: -8.78, z: snackZ - 4.72, yaw: 0.1 },
    { x: -8.8, z: dZ - 2.3, yaw: -0.12 },
  ];

  return { group, snackZ, boxes: furnitureBoxes, sway, bikeSpots };
}

/** Folding tables, wooden stools, bamboo steamers outside the shops. */
function addShopFurniture(group, snackZ, dZ, sway) {
  const Y0 = 0.13;
  const boxes = [];
  const tables = [
    { x: -8.84, y: Y0, z: snackZ + 2.78, ry: Math.PI / 2 },
    { x: -8.84, y: Y0, z: snackZ - 2.28, ry: Math.PI / 2 },
    { x: -8.86, y: Y0, z: dZ + 2.25, ry: Math.PI / 2 },
  ];
  const stools = [];
  for (const t of tables) {
    stools.push({ x: t.x, y: Y0, z: t.z + 0.86, ry: 0.3 });
    stools.push({ x: t.x, y: Y0, z: t.z - 0.86, ry: 1.1 });
    stools.push({ x: t.x + 0.6, y: Y0, z: t.z + 0.12, ry: 2.0 });
    boxes.push({ xMin: t.x - 0.38, xMax: t.x + 0.38, zMin: t.z - 0.62, zMax: t.z + 0.62 });
  }
  // spare stools stacked by the snack-shop door
  stools.push({ x: -9.6, y: Y0, z: snackZ - 0.62, ry: 0.2 });
  stools.push({ x: -9.6, y: Y0, z: snackZ - 0.98, ry: 0.7 });
  if (hasHero('table')) {
    const m = heroInstances('table', tables, { name: 'hero-shop-tables' });
    if (m) group.add(m);
  }
  if (hasHero('stool')) {
    const m = heroInstances('stool', stools, { name: 'hero-shop-stools' });
    if (m) group.add(m);
  }

  // bamboo steamers: on the tables and on a crate by the door
  const topY = Y0 + 0.762;
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.34, 0.64), new THREE.MeshStandardMaterial({ color: '#6d4a30', roughness: 0.86 }));
  crate.position.set(-9.56, Y0 + 0.17, snackZ + 0.42);
  crate.castShadow = true;
  crate.receiveShadow = true;
  group.add(crate);
  const steamers = [
    { x: tables[0].x - 0.05, y: topY, z: tables[0].z + 0.18, ry: 0.4, s: 0.9 },
    { x: tables[1].x - 0.02, y: topY, z: tables[1].z - 0.12, ry: 1.3, s: 0.84 },
    { x: tables[2].x, y: topY, z: tables[2].z + 0.05, ry: 0.8, s: 0.8 },
    { x: -9.56, y: Y0 + 0.34, z: snackZ + 0.42, ry: 0.15, s: 1.12 },
  ];
  if (hasHero('steamer')) {
    const m = heroInstances('steamer', steamers, { name: 'hero-steamers' });
    if (m) group.add(m);
  }

  // two warm lanterns by the dessert-shop door, hung from short cords so they sway
  const cordMat = new THREE.MeshStandardMaterial({ color: '#2a2530', roughness: 0.5, metalness: 0.5 });
  for (const dz of [-2.4, 2.4]) {
    const pivot = new THREE.Group();
    pivot.position.set(LAYOUT.housesX + 0.95, 2.82, dZ + 0.4 + dz);
    const lan = makeLantern('amber', 0.72);
    lan.position.y = -0.4;
    pivot.add(lan);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.4, 5), cordMat);
    cord.position.y = -0.2;
    pivot.add(cord);
    group.add(pivot);
    if (sway) sway.push({ obj: pivot, phase: dz * 1.9 + 2.1, amp: 0.065, speed: 1.05 });
  }
  return boxes;
}

function HOUSE_DEPTH_HALF() {
  return 4.5;
}

/* ------------------------------------------------------------------ */
/* far-bank apartments & street-end blocks                             */
/* ------------------------------------------------------------------ */

const FAR_BLOCKS = [
  { z: 62, w: 24, depth: 16, h: 20, x: 123.0, tex: 3 },
  { z: 34, w: 24, depth: 16, h: 15, x: 122.5, tex: 0 },
  { z: 9, w: 22, depth: 15, h: 19, x: 124.5, tex: 1 },
  { z: -16, w: 24, depth: 18, h: 23, x: 121.8, tex: 2 },
  { z: -42, w: 22, depth: 16, h: 17, x: 124.2, tex: 3 },
  { z: -67, w: 24, depth: 18, h: 21, x: 122.0, tex: 4 },
  // z = -92 .. -198 的几栋对岸公寓已移除：那里现在是望江桥落点与城外野甸（见 wilds.js）
];

const FAR_TEX_OPTS = [
  { seed: 31, wall: '#4c4166', trim: '#63577f', warmProb: 0.26, coolProb: 0.07 },
  { seed: 32, wall: '#564660', trim: '#6f5d79', warmProb: 0.22, coolProb: 0.06 },
  { seed: 33, wall: '#414668', trim: '#595e82', warmProb: 0.24, coolProb: 0.09 },
  { seed: 34, wall: '#51445c', trim: '#6a5c77', warmProb: 0.26, coolProb: 0.06 },
  { seed: 35, wall: '#3e4266', trim: '#565b82', warmProb: 0.22, coolProb: 0.09 },
  { seed: 36, wall: '#564860', trim: '#70617a', warmProb: 0.25, coolProb: 0.06 },
  { seed: 37, wall: '#484a6a', trim: '#616386', warmProb: 0.24, coolProb: 0.08 },
];

function buildFarBank(scene, mats, glowTex) {
  const group = new THREE.Group();
  group.name = 'far-bank';
  scene.add(group);

  const texMats = FAR_TEX_OPTS.map((o) => facadeMaterial({ ...o, balconies: true, cols: 7, floors: 6 }, { emissiveIntensity: 0.9, size: 512 }));
  // matte, dark bodies: the far bank should read as a hazy violet silhouette with lit windows
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const bodyBatch = new Batch(bodyMat, { geometry: 'box', name: 'far-bank-bodies' });
  const roofBatch = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { geometry: 'box', name: 'far-bank-roofs' });
  const tankBatch = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { geometry: 'cyl', name: 'far-bank-tanks' });
  const beacons = [];

  for (const b of FAR_BLOCKS) {
    const o = FAR_TEX_OPTS[b.tex];
    bodyBatch.box(b.depth, b.h + 1.2, b.w, b.x + b.depth / 2, b.h / 2 - 0.4, b.z, { color: o.wall });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 0.3, b.h), texMats[b.tex]);
    plane.rotation.y = -Math.PI / 2;
    plane.position.set(b.x - 0.03, b.h / 2, b.z);
    group.add(plane);
    // parapet + roof details
    roofBatch.box(b.depth * 0.9, 0.5, b.w * 0.94, b.x + b.depth / 2, b.h + 0.45, b.z, { color: '#2b2742' });
    roofBatch.box(3.4, 1.8, 4.6, b.x + b.depth * 0.55, b.h + 1.5, b.z + b.w * 0.18, { color: '#342f4e' });
    tankBatch.cyl(2.0, 2.2, b.x + b.depth * 0.45, b.h + 1.7, b.z - b.w * 0.25, { color: '#4b4663' });
    if (b.h > 24) beacons.push({ x: b.x + b.depth * 0.55, y: b.h + 3.2, z: b.z + b.w * 0.18, phase: b.z });
    // emissive glow sprites at the base (street-level shop lights on the waterfront)
    if (b.tex % 2 === 0) {
      const g = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTex, color: '#ffae6e', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      g.scale.set(6.5, 2.6, 1);
      g.position.set(b.x - 1, 1.8, b.z + (b.tex % 4 === 0 ? -4 : 4));
      group.add(g);
    }
  }
  bodyBatch.build(group);
  roofBatch.build(group);
  tankBatch.build(group);

  // second row behind (taller, hazier) for depth
  const backRow = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const backBatch = new Batch(backRow, { geometry: 'box', cast: false, receive: false, name: 'far-back-row' });
  const rng = makeRng(4041);
  for (let i = 0; i < 10; i++) {
    const z = 56 - i * 30 + rng.range(-4, 4);
    const h = rng.range(26, 46);
    const w = rng.range(20, 30);
    const x = 150 + rng.range(0, 18);
    // 野甸（x 122.4..226, z -190..-84）上空不再立第二排高楼
    if (z < -76 && z > -204) continue;
    backBatch.box(18, h, w, x + 9, h / 2 - 1, z, { color: i % 2 ? '#2c2748' : '#342e52' });
  }
  backBatch.build(group);

  // aviation beacons
  for (const bc of beacons) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: '#ff5a4a', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    s.scale.set(3.0, 3.0, 1);
    s.position.set(bc.x, bc.y, bc.z);
    group.add(s);
  }

  // embankment wall along the river — split into two runs so the bridge deck (z -141.05..-130.65)
  // can pass through. North run z -130.5..88, south run z -280..-141.2.
  for (const [zA, zB] of [[-130.5, 88], [-280, -141.2]]) {
    const len = zB - zA;
    const zc = (zA + zB) / 2;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.2, len), mats.embankment);
    wall.position.set(120.4, -0.95, zc);
    wall.receiveShadow = true;
    group.add(wall);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, len), mats.embankmentCap);
    cap.position.set(120.3, 0.78, zc);
    group.add(cap);
  }

  return { group, beacons };
}

/* ------------------------------------------------------------------ */
/* street-end blocks (T-junction backdrop), skyline, hills, city lights */
/* ------------------------------------------------------------------ */

// NOTE: the old street-end blocks (front z = -148.6) were removed when 星河湾
// was built south of the junction; district.js now provides the south backdrop.

function buildHillsAndSkyline(scene, mats) {
  const group = new THREE.Group();
  group.name = 'horizon';
  scene.add(group);

  // --- layered hills: far (light pink) and near (violet) --------------------
  const makeHillLayer = (width, height, seed, top, bottom, fogMix) => {
    const seg = 64;
    const rng = makeRng(seed);
    const pos = [];
    const col = [];
    const idx = [];
    let y = rng.range(0.3, 0.62);
    let vel = rng.range(-0.1, 0.1);
    const cT = new THREE.Color(top);
    const cB = new THREE.Color(bottom);
    let cur = y;
    for (let i = 0; i <= seg; i++) {
      vel = (vel + rng.range(-0.26, 0.26)) * 0.7;
      cur += vel;
      cur = Math.max(0.08, Math.min(1, cur));
      const x = -width / 2 + (i / seg) * width;
      const hh = height * (0.16 + cur * 0.84);
      pos.push(x, 0, 0, x, hh, 0);
      const cb = cB.clone().lerp(cT, 0.25);
      col.push(cb.r, cb.g, cb.b, cT.r, cT.g, cT.b);
      if (i < seg) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: true }));
    mesh.position.y = -1;
    mesh.renderOrder = -5;
    return mesh;
  };

  const hillsFar = makeHillLayer(1100, 74, 901, '#d47fa6', '#f39a9a');
  hillsFar.position.set(-20, -2, -470);
  group.add(hillsFar);

  const hillsNear = makeHillLayer(900, 54, 902, '#7a4f92', '#d47f9e');
  hillsNear.position.set(60, -2, -400);
  group.add(hillsNear);

  const hillsRight = makeHillLayer(700, 60, 903, '#7d5296', '#dd88a2');
  hillsRight.rotation.y = -Math.PI / 2;
  hillsRight.position.set(300, -2, -60);
  group.add(hillsRight);

  // --- dark distant skyline (towers between street end and hills) -----------
  const rng = makeRng(707);
  const skyMat = new THREE.MeshBasicMaterial({ color: '#41305f', fog: true });
  const skyBat = new Batch(skyMat, { geometry: 'box', cast: false, receive: false, name: 'distant-skyline' });
  for (let i = 0; i < 26; i++) {
    const x = -110 + i * 9 + rng.range(-3, 3);
    const w = rng.range(5, 9);
    const h = rng.range(16, 46) * (1.0 - Math.abs(x + 10) / 260);
    const z = -276 - rng.range(0, 46);
    skyBat.box(w, h, 10, x, h / 2 - 1, z, { color: i % 3 === 0 ? '#3b2b58' : i % 3 === 1 ? '#4a3568' : '#44305f' });
  }
  // a couple of skyline towers to the far right beyond the apartments
  // （落在野甸范围内的几栋跳过：野甸上空要保持开阔的晚霞）
  for (let i = 0; i < 8; i++) {
    const z = -60 - i * 16 + rng.range(-4, 4);
    const h = rng.range(40, 60);
    const x = 156 + rng.range(0, 20);
    if (z < -72 && z > -206) continue;
    skyBat.box(12, h, rng.range(10, 16), x, h / 2 - 1, z, { color: '#33284f' });
  }
  skyBat.build(group);

  // far embankment tree line: clumped silhouettes, hazy across the water
  const bankRng = makeRng(811);
  const bankTrees = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), { geometry: 'sphere', cast: false, receive: false, name: 'far-bank-trees' });
  for (let i = 0; i < 52; i++) {
    const z = 66 - i * 5.4 + bankRng.range(-2.0, 2.0);
    const d = bankRng.range(1.5, 2.4);
    const x = 121.2 + bankRng.range(-0.5, 0.6);
    const col = i % 2 ? '#2b2542' : '#332b49';
    // 野甸沿岸（z -194..-80）不再放远景剪影树：这一带由 wilds.js 自己布置树、芦苇与草甸
    const skip = z > -194 && z < -80;
    if (!skip) {
      bankTrees.sphere(d, x, 1.0 + d * 0.85, z, { sy: 1.1, color: col });
      bankTrees.sphere(d * 0.72, x + bankRng.range(-0.4, 0.5), 1.0 + d * 1.5, z + bankRng.range(-1.6, 1.6), { sy: 1.0, color: i % 3 ? '#302944' : '#38304e' });
      bankTrees.sphere(d * 0.6, x + 0.2, 1.0 + d * 0.7, z + bankRng.range(-2.2, 2.2), { sy: 0.95, color: '#28223e' });
    }
  }
  bankTrees.build(group);

  return group;
}

/** Warm speckle of city lights in the far distance. */
function buildCityLights(scene) {
  const rng = makeRng(6061);
  const count = 240;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const x = rng.range(-170, 190);
    const z = rng.range(-250, -330);
    const y = rng.range(2, 36) * (0.5 + 0.5 * rng());
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    c.set(rng.chance(0.72) ? '#ffbf7e' : rng.chance(0.5) ? '#ff8c9f' : '#bcd2ff');
    const b = rng.range(0.5, 1);
    col[i * 3] = c.r * b;
    col[i * 3 + 1] = c.g * b;
    col[i * 3 + 2] = c.b * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.5,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'city-lights';
  scene.add(pts);
  return pts;
}

/** Distant cable-stayed bridge crossing the river behind the street-end blocks. */
function buildBridge(scene, glowTex) {
  const group = new THREE.Group();
  group.name = 'far-bridge';
  scene.add(group);
  // sits beyond the south end of 星河湾 so it never crosses the pier / ferris wheel
  const zB = -246;
  const b = new Batch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), { geometry: 'box', name: 'far-bridge', cast: false, receive: false });
  const colDeck = '#3a3154';
  const colPylon = '#473c64';
  const colCable = '#3f355a';
  // deck + parapets
  b.box(80, 1.1, 4.6, 93, 9.0, zB, { color: colDeck });
  b.box(80, 0.34, 0.26, 93, 10.55, zB - 2.2, { color: colDeck });
  b.box(80, 0.34, 0.26, 93, 10.55, zB + 2.2, { color: colDeck });
  // piers
  for (const x of [58, 74, 90, 106, 122]) {
    b.box(2.4, 9.6, 3.2, x, 4.0, zB, { color: colPylon });
    b.box(3.6, 0.8, 4.4, x, 1.2, zB, { color: colDeck });
  }
  // A-frame pylon
  b.beam(new THREE.Vector3(89.2, 0, zB), new THREE.Vector3(92, 37, zB), 1.1, { color: colPylon });
  b.beam(new THREE.Vector3(94.8, 0, zB), new THREE.Vector3(92, 37, zB), 1.1, { color: colPylon });
  b.box(3.4, 0.6, 1.0, 92, 21.5, zB, { color: colPylon });
  b.box(2.6, 0.5, 0.9, 92, 30.5, zB, { color: colPylon });
  // fanned stay cables
  for (let k = 1; k <= 7; k++) {
    const dx = k * 3.4;
    const yTop = 36.4 - k * 2.15;
    for (const side of [-1, 1]) {
      b.beam(new THREE.Vector3(92, yTop, zB), new THREE.Vector3(92 + side * dx, 9.7, zB), 0.16, { color: colCable });
    }
  }
  b.build(group);

  // row of warm deck lamps + red aviation beacon on the pylon
  const pts = [];
  for (let x = 56; x <= 130; x += 4.6) {
    pts.push(x, 11.25, zB + 2.3);
    pts.push(x, 11.25, zB - 2.3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lamps = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map: glowTex,
      color: '#ffd09a',
      size: 2.1,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: true,
    }),
  );
  lamps.name = 'bridge-lights';
  lamps.frustumCulled = false;
  group.add(lamps);
  const beacon = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: '#ff5a4a', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
  );
  beacon.scale.set(5.0, 5.0, 1);
  beacon.position.set(92, 38.4, zB);
  group.add(beacon);
  return group;
}

export function createBuildings(scene, mats, glowTex) {
  const houses = buildHouses(scene, mats, glowTex);
  const farBank = buildFarBank(scene, mats, glowTex);
  buildHillsAndSkyline(scene, mats);
  buildCityLights(scene);
  buildBridge(scene, glowTex);
  const sway = houses.sway || [];
  return {
    snackZ: houses.snackZ,
    boxes: houses.boxes,
    bikeSpots: houses.bikeSpots,
    update(time, wind = 1) {
      for (const s of sway) {
        const amp = s.amp * wind;
        s.obj.rotation.z = Math.sin(time * s.speed + s.phase) * amp + Math.sin(time * s.speed * 2.3 + s.phase * 1.7) * amp * 0.35;
        s.obj.rotation.x = Math.cos(time * s.speed * 0.83 + s.phase * 1.3) * amp * 0.7;
      }
    },
  };
}
