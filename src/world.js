import * as THREE from 'three';
import { Batch, makeRng, tiled, TAU } from './utils.js';
import {
  makeAsphalt,
  makeAsphaltMaps,
  makeBrick,
  makeBrickMaps,
  makeDapple,
  makeDotTexture,
  makeGlowTexture,
  makePlaster,
  makePoolTexture,
  makeRoofTiles,
  makeStone,
} from './textures.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';
import { createWetGround } from './wetGround.js';
import { createBuildings } from './buildings.js';
import { createProps } from './props.js';
import { createDistrict } from './district.js';
import { createAlley } from './alley.js';
import { createCrowd } from './crowd.js';
import { createWilds } from './wilds.js';
import { createWildlife } from './wildlife.js';
import { makeRideable } from './vehicles.js';
import { LAYOUT } from './layout.js';

function groundPlane(w, d, mat, x, y, z, receive = true) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = receive;
  return m;
}

function createGround(scene) {
  const g = new THREE.Group();
  g.name = 'ground';
  scene.add(g);

  const asphalt = makeAsphaltMaps(101);
  const brick = makeBrickMaps(202);
  const stone = makeStone(404, '#6f6779');

  // base earth far to the left / behind — stops just short of the water (x = 9.0) so it
  // never covers the river: the water plane starts right at the retaining wall and the
  // road now truly sits beside the river instead of across a dark strip of base earth.
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(262, 440),
    new THREE.MeshStandardMaterial({ color: '#1c1629', roughness: 1 }),
  );
  base.rotation.x = -Math.PI / 2;
  base.position.set(-122, -0.09, -70); // spans x -253 … 9.0, just shy of the water at x = 9.1
  g.add(base);

  // road (runs from the start all the way south through the junction into 星河湾)
  const roadMat = new THREE.MeshStandardMaterial({
    map: tiled(asphalt.map, 2.0, 69),
    bumpMap: tiled(asphalt.bump, 2.0, 69),
    bumpScale: 0.9,
    roughness: 0.8,
    metalness: 0.08,
    color: '#b3aac6',
  });
  g.add(groundPlane(8.8, 279, roadMat, -3.8, 0.012, -94.5));

  // cross street at the far T-junction
  const crossMat = new THREE.MeshStandardMaterial({
    map: tiled(asphalt.map, 13, 3.5),
    bumpMap: tiled(asphalt.bump, 13, 3.5),
    bumpScale: 0.9,
    roughness: 0.8,
    metalness: 0.08,
    color: '#a9a0bc',
  });
  g.add(groundPlane(55.2, 15.3, crossMat, -18.4, 0.012, -135.85));

  // promenade (right) — brick paving, north of the junction
  const walkMat = new THREE.MeshStandardMaterial({
    map: tiled(brick.map, 3.7, 84),
    bumpMap: tiled(brick.bump, 3.7, 84),
    bumpScale: 1.0,
    roughness: 0.76,
    metalness: 0.05,
    color: '#d2c8e4',
  });
  g.add(groundPlane(7.75, 173.2, walkMat, 4.725, 0.13, -41.6));

  // promenade south of the junction (in front of the four shops, up to the pier)
  const walkSouthMat = new THREE.MeshStandardMaterial({
    map: tiled(brick.map, 3.7, 43.2),
    bumpMap: tiled(brick.bump, 3.7, 43.2),
    bumpScale: 1.0,
    roughness: 0.76,
    metalness: 0.05,
    color: '#d2c8e4',
  });
  g.add(groundPlane(7.75, 88.9, walkSouthMat, 4.725, 0.13, -187.95));

  // left sidewalk (north part)
  const walkLeft = new THREE.MeshStandardMaterial({
    map: tiled(brick.map, 1.1, 80),
    bumpMap: tiled(brick.bump, 1.1, 80),
    bumpScale: 1.0,
    roughness: 0.78,
    metalness: 0.05,
    color: '#c3b9d6',
  });
  g.add(groundPlane(2.5, 173.2, walkLeft, -9.35 - 0.35, 0.13, -41.6));

  // left sidewalk (south part, flush against the shop fronts at x = -10.2)
  const walkLeftSouth = new THREE.MeshStandardMaterial({
    map: tiled(brick.map, 0.9, 43.2),
    bumpMap: tiled(brick.bump, 0.9, 43.2),
    bumpScale: 1.0,
    roughness: 0.78,
    metalness: 0.05,
    color: '#c3b9d6',
  });
  g.add(groundPlane(2.0, 88.9, walkLeftSouth, -9.2, 0.13, -187.95));

  // curbs + retaining wall on the river side
  const curbMat = new THREE.MeshStandardMaterial({ color: '#817893', roughness: 0.9 });
  const curbDark = new THREE.MeshStandardMaterial({ color: '#655c78', roughness: 0.92 });
  const curbR = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.18, 173.4), curbMat);
  curbR.position.set(0.73, 0.082, -41.4);
  curbR.receiveShadow = true;
  curbR.castShadow = true;
  g.add(curbR);
  const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 176.4), curbMat);
  curbL.position.set(-8.2, 0.082, -40);
  curbL.receiveShadow = true;
  curbL.castShadow = true;
  g.add(curbL);
  // river-side stone ledge + retaining wall
  const ledgeMat = new THREE.MeshStandardMaterial({ color: '#5c5470', roughness: 0.92 });
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.5, 170.0), ledgeMat);
  ledge.position.set(8.98, -0.59, -42.5);
  ledge.receiveShadow = true;
  g.add(ledge);
  // wall closing the promenade/river edge at the far junction — split so the 望江桥 can leave east
  for (const [zA, zB] of [[-143.6, -141.1], [-130.6, -128.0]]) {
    const farWall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, zB - zA), ledgeMat);
    farWall.position.set(9.32, -0.66, (zA + zB) / 2);
    g.add(farWall);
  }

  // ---- worn road paint (batch) --------------------------------------------
  const paintMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.86,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const paint = new Batch(paintMat, { geometry: 'box', cast: false, receive: false, name: 'road-paint' });
  // faded centre line
  for (let z = 26; z > -118; z -= 6.2) {
    paint.box(0.12, 0.002, 2.7, -3.8, 0.03, z, { color: z < -50 ? '#b89a55' : '#c9ab62' });
  }
  // zebra crossing before the junction
  for (let i = 0; i < 8; i++) {
    const x = -7.78 + i * 1.06;
    paint.box(0.52, 0.002, 3.3, x, 0.032, -124.3, { color: '#e9dfe8' });
  }
  paint.box(7.6, 0.002, 0.26, -4.2, 0.03, -121.6, { color: '#e3d8e4' });
  // crossing markings on the cross street (short dashes)
  for (let i = 0; i < 6; i++) {
    paint.box(0.42, 0.002, 3.4, -1.6, 0.032, -131.4 - i * 1.25, { color: '#dcd2dd' });
  }
  paint.build(g);

  // ---- pink dapple light under the trees ----------------------------------
  const dappleRoadTex = makeDapple(31, {
    W: 384,
    H: 2048,
    sizeX: 5.6,
    sizeZ: 172,
    clusters: 32,
    per: 14,
    rMin: 0.12,
    rMax: 0.56,
    alphaMax: 0.13,
    petals: 430,
  });
  const dappleWalkTex = makeDapple(32, {
    W: 384,
    H: 2048,
    sizeX: 6.2,
    sizeZ: 170,
    clusters: 30,
    per: 14,
    rMin: 0.12,
    rMax: 0.58,
    alphaMax: 0.13,
    petals: 420,
  });
  const dappleLeftTex = makeDapple(33, {
    W: 256,
    H: 1536,
    sizeX: 3.8,
    sizeZ: 160,
    clusters: 15,
    per: 12,
    rMin: 0.12,
    rMax: 0.48,
    alphaMax: 0.1,
    petals: 190,
  });
  const dappleMat = (map) =>
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  const d1 = groundPlane(5.6, 172, dappleMat(dappleRoadTex), -2.0, 0.027, -54, false);
  d1.renderOrder = 2;
  g.add(d1);
  const d2 = groundPlane(6.2, 170, dappleMat(dappleWalkTex), 4.15, 0.145, -52, false);
  d2.renderOrder = 3;
  g.add(d2);
  const d3 = groundPlane(3.8, 160, dappleMat(dappleLeftTex), -6.2, 0.026, -48, false);
  d3.renderOrder = 2;
  g.add(d3);

  // ---- rain puddles reflecting the dusk sky --------------------------------
  const puddleMat = new THREE.MeshStandardMaterial({
    color: '#241c3e',
    roughness: 0.08,
    metalness: 0.5,
    transparent: true,
    opacity: 0.3,
    envMapIntensity: 1.4,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const puddleGeo = new THREE.CircleGeometry(1, 26);
  const puddleRng = makeRng(1771);
  const puddleMeshes = [];
  const puddles = [
    [-6.2, 4.2, 1.2, 2.4],
    [-1.2, -7.5, 1.0, 2.9],
    [-5.4, -19.5, 1.4, 2.2],
    [-0.9, -30.5, 0.9, 2.0],
    [-6.6, -44, 1.5, 2.8],
    [-2.1, -61, 1.15, 3.1],
    [-5.8, -77, 1.3, 2.3],
    [-1.1, -94, 1.0, 2.6],
    [-6.3, -108, 1.25, 2.1],
    [-4.0, -122, 1.4, 1.9],
  ];
  for (const [x, z, sx, sz] of puddles) {
    const m = new THREE.Mesh(puddleGeo, puddleMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x + puddleRng.range(-0.3, 0.3), 0.034, z + puddleRng.range(-0.5, 0.5));
    m.scale.set(sx, sz, 1);
    m.renderOrder = 1;
    g.add(m);
    puddleMeshes.push(m);
  }
  const walkPuddles = [
    [2.15, -4.5, 0.75, 1.4],
    [6.3, -37.5, 0.8, 1.7],
    [2.4, -64.5, 0.7, 1.3],
    [6.0, -99.5, 0.85, 1.6],
  ];
  for (const [x, z, sx, sz] of walkPuddles) {
    const m = new THREE.Mesh(puddleGeo, puddleMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.137, z);
    m.scale.set(sx, sz, 1);
    m.renderOrder = 4;
    g.add(m);
    puddleMeshes.push(m);
  }

  // 雨夜模式会直接调这些湿面材质（粗糙度、颜色、金属度、环境反射），统一挂到 ground 上
  g.mats = { roadMat, crossMat, walkMat, walkSouthMat, walkLeft, walkLeftSouth, curbMat, puddleMat, paintMat };
  g.dapples = [d1, d2, d3];
  g.puddles = puddleMeshes;

  return g;
}

export function createWorld(scene, renderer, camera) {
  scene.fog = new THREE.FogExp2('#6e4788', 0.0056);

  // ---- sky + environment ----
  const sky = createSky({ scene, renderer, camera });

  // ---- lighting ----
  const hemi = new THREE.HemisphereLight('#8f86e8', '#2e2038', 0.5);
  scene.add(hemi);

  const sunDir = new THREE.Vector3(-0.42, 0.26, -1).normalize();
  const sunOffset = sunDir.clone().multiplyScalar(72);
  const sun = new THREE.DirectionalLight('#ffc4a8', 1.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = -27;
  sun.shadow.camera.right = 27;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -27;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(2, 0, 0);
  sun.position.copy(sun.target.position).add(sunOffset);

  const fill = new THREE.DirectionalLight('#7f8cff', 0.3);
  fill.position.set(24, 18, 26);
  fill.target.position.set(0, 1, -20);
  scene.add(fill);
  scene.add(fill.target);

  // ---- materials shared by batched geometry ----
  const stoneTex = makeStone(405, '#6f6779');
  const mats = {
    plasterBatch: new THREE.MeshStandardMaterial({
      map: makePlaster(909, '#cbc2d6', { damp: 0.16, streakN: 6, blobN: 14 }),
      roughness: 0.94,
      metalness: 0,
    }),
    wood: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, metalness: 0 }),
    woodDark: new THREE.MeshStandardMaterial({ color: '#33201d', roughness: 0.82 }),
    roof: new THREE.MeshStandardMaterial({
      map: makeRoofTiles(303, '#34324c'),
      roughness: 0.8,
      metalness: 0.06,
      color: '#d9d2ea',
    }),
    roofRidge: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, metalness: 0.15 }),
    metal: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.4 }),
    metalLight: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.35 }),
    metalDark: new THREE.MeshStandardMaterial({ color: '#2a2530', roughness: 0.5, metalness: 0.5 }),
    embankment: new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 9, 1), color: '#4b4560', roughness: 0.95 }),
    embankmentCap: new THREE.MeshStandardMaterial({ color: '#6b6482', roughness: 0.9 }),
  };

  // ---- ground, water ----
  const ground = createGround(scene);

  const water = createWater({
    scene,
    x0: LAYOUT.river.xMin,
    x1: LAYOUT.river.xMax,
    z0: LAYOUT.river.zMin,
    z1: LAYOUT.river.zMax,
    y: LAYOUT.river.y,
    fogDensity: scene.fog.density,
  });

  // 湿地面的独立倒影 pass 使用图层 0（不含河面 / 自身 / 雨丝 / 雨夜挂件），
  // 主相机同时渲染图层 0 与 1；河面只进主相机（图层 1），避免倒影 pass 里再触发一次河面倒影。
  camera.layers.enable(1);
  water.mesh.layers.set(1);
  const wetGround = createWetGround(scene, renderer, camera);

  // ---- buildings & props ----
  const glowTex = makeGlowTexture();
  const poolTex = makePoolTexture();
  const dotTex = makeDotTexture();
  const buildings = createBuildings(scene, mats, glowTex);
  const timeU = { value: 0 };
  // 全局风强 uniform：树叶 / 芦苇 / 灯笼的摆幅都乘上它（weather.js 每帧更新）
  const windU = { value: 1 };
  const assets = { glowTex, poolTex, dotTex, snackZ: buildings.snackZ, windU };
  const props = createProps(scene, assets, timeU);
  // 星河湾：南岸店铺、栈桥、摩天轮、可骑单车、新猫、隐形边界
  const district = createDistrict(scene, mats, assets);
  // 灯影巷：晚风路西侧的新巷子街区（主巷 + 西巷 + 两条横巷围成一圈）
  const alley = createAlley(scene, mats, assets);
  // 望江桥与城外野甸：拱桥、草甸、镜水塘、小村舍、木栈台、桥头桥尾的电动车
  const wilds = createWilds(scene, mats, assets);
  // 野甸里的小动物：白鹭、野鸭、野兔、松鼠、小鹿、蝴蝶、萤火虫、小飞鸟
  const wildlife = createWildlife(scene, { glowTex });

  const colliders = {
    circles: [...props.colliders.circles, ...district.circles, ...alley.circles, ...wilds.circles],
    boxes: [...props.colliders.boxes, ...buildings.boxes, ...district.boxes, ...alley.boxes, ...wilds.boxes],
    bounds: LAYOUT.bounds,
  };

  // 行人 / 城市烟火气（纯氛围，不接玩法）
  const crowd = createCrowd(scene, { colliders });

  // 可骑车辆：单车（bike-0..4）+ 电动车（ebike-0..4），全部走 vehicles.js 的统一对象
  const buildingBikes = buildings.bikeSpots.map((s, i) =>
    makeRideable('bike', { id: 'bike-' + (district.bikes.length + i), x: s.x, z: s.z, yaw: s.yaw, name: 'ride-bike-' + (district.bikes.length + i) }),
  );
  for (const b of buildingBikes) scene.add(b.group);
  const bikes = [...district.bikes, ...buildingBikes, ...props.bikes, ...wilds.bikes];

  return {
    sky,
    water,
    wetGround,
    sun,
    hemi,
    fill,
    ground,
    windU,
    railingGroup: props.railingGroup,
    colliders,
    snackZ: buildings.snackZ,
    lampLights: props.lampLights,
    bounds: LAYOUT.bounds,
    district,
    alley,
    crowd,
    wilds,
    wildlife,
    shops: district.shops,
    ferris: district.ferris,
    bikes,
    cats: [...props.cats, ...district.cats],
    interactables: [...props.interactables, ...district.interactables],
    update(dt, time, timeSinceStart, cam, weatherInfo = null) {
      timeU.value = time;
      sky.update(time, cam);
      water.update(time);
      wetGround.update(dt, time, weatherInfo);
      buildings.update(time, windU.value);
      props.update(time, dt, cam.position);
      district.update(time, dt);
      alley.update(time, dt);
      wilds.update(time, dt);
      wildlife.update(time, dt, cam.position);
      // 天气（雨量、阵风）传给行人：下雨自动撑伞、雨里转伞、遛狗与跑步的人照常活动
      crowd.update(dt, time, cam.position, weatherInfo);
      // follow the player with the shadow frustum
      const tx = Math.round(cam.position.x * 2) / 2;
      const tz = Math.round((cam.position.z - 7) * 2) / 2;
      sun.target.position.set(tx, 0, tz);
      sun.target.updateMatrixWorld();
      sun.position.set(tx + sunOffset.x, sunOffset.y, tz + sunOffset.z);
    },
  };
}
