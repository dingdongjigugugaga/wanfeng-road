import { lerp, smoothstep } from './utils.js';

export const LAYOUT = {
  road: { xMin: -8.2, xMax: 0.6, zMin: -234, zMax: 45 },
  promenade: { xMin: 0.6, xMax: 8.6, zMin: -232.4, zMax: 45, y: 0.13 },
  river: { xMin: 9.1, xMax: 132, zMin: -256, zMax: 60, y: -0.7 },
  railingX: 8.95,
  housesX: -10.2,
  junction: { zMin: -143.5, zMax: -128.2, xMin: -46, xMax: 9.2 },
  // 南岸新城区「星河湾」：过了路口，沿街是四间能走进去的小店，右手边是伸进江面的摩天轮乐园。
  south: {
    zStart: -143.5,
    zEnd: -232.4,
    facadeX: -10.2,
    backX: -21.2,
    centerX: -15.7,
    depth: 11,
    pier: { xMin: 8.6, xMax: 45.6, zMin: -230.6, zMax: -161.4, y: 0.13 },
    ferris: { x: 27, z: -196, hubY: 16.35, R: 14.2, cabins: 12, speed: 0.36 },
  },
  trees: [
    ...[22, 6, -10, -26, -42, -58, -74, -90, -106, -122].map((z) => ({ x: 4.3, z })),
    // 南岸步道
    ...[-150, -170, -190, -210, -226].map((z) => ({ x: 4.3, z })),
    // 星河湾栈桥四角
    { x: 12.6, z: -164.6 },
    { x: 41.6, z: -164.6 },
    { x: 41.6, z: -180.2 },
    { x: 41.6, z: -212.0 },
    { x: 41.6, z: -227.4 },
    { x: 12.6, z: -227.4 },
  ],
  lamps: [31, 10, -12, -34, -56, -78, -100, -120].map((z) => ({ x: 1.35, z })),
  southLamps: [-150, -172, -194, -216].map((z) => ({ x: 1.35, z })),
  pierLamps: [
    { x: 10.3, z: -163.5 },
    { x: 44.3, z: -163.5 },
    { x: 44.3, z: -228.6 },
    { x: 10.3, z: -228.6 },
  ],
  // 临河赏景长椅：沿江畔步道隔一段一张，面朝江面。前 7 张是原有位置（其中 1.5 / -47.5 有猫，索引不要动），
  // 后 3 张是补在长空档里的「听雨座」：-6.6 / -31.4 / -101.2。
  // 新座位避开石栏杆立柱 / 小柱的遮挡（落在两柱之间），坐下视线正对江面；-6.6 也避开了
  // 步道巡检路线 z=-8 的河堤边界测试直线。
  benches: [16.5, 1.5, -18.5, -47.5, -66, -85, -113.5, -6.6, -31.4, -101.2].map((z) => ({ x: 8.02, z })),
  poles: [30, 4, -25, -55, -85, -115].map((z) => ({ x: -8.95, z })),
  // 全城可活动范围（旧城边界 / 新巷子由碰撞盒限制，见 district.js / alley.js 的 invisible walls；
  // xMin 向西扩到 -60，把「灯影巷」新街区包进来）
  bounds: { xMin: -60.0, xMax: 226.4, zMin: -232.2, zMax: 18.6 },
  oldBounds: { xMin: -9.35, xMax: 8.28, zMin: -124.2, zMax: 18.6 },
  start: { x: 3.6, z: 14.6, yaw: 0.03, pitch: 0.05 },
  eyeHeight: 1.68,
};

/**
 * 望江桥：从路口横街东端（x≈9）向东横跨江面，落到对岸的野甸。
 * 桥面与野外地面同高（0.06），方便推车 / 骑行；两侧石栏由 wilds.js 提供碰撞。
 */
export const BRIDGE = {
  xMin: 9.0,
  xMax: 122.4,
  zMin: -141.05,
  zMax: -130.65,
  cx: 65.7,
  cz: -135.85,
  y: 0.06,
  width: 10.4,
  rise: 5.2, // 桥心拱起的弧度：让桥下的货船能稳稳通过
};

/** 望江桥桥面高度：两端 0.06，桥心缓缓拱起到 0.06 + rise。 */
export function bridgeHeight(x) {
  const B = BRIDGE;
  if (x <= B.xMin || x >= B.xMax) return B.y;
  const up = smoothstep(B.xMin + 0.6, B.xMin + 39, x);
  const down = 1 - smoothstep(B.xMax - 38, B.xMax - 0.6, x);
  return B.y + B.rise * up * down;
}

/** 江对岸的野甸：草甸、镜水塘、芦苇荡、小木栈台、山坡亭子。 */
export const WILDS = {
  xMin: 122.4,
  xMax: 226.0,
  zMin: -190.0,
  zMax: -84.0,
  y: 0.06,
  pond: { x: 171.0, z: -158.0, r: 13.5, rim: 17.0, bank: 0.35, waterY: 0.025 },
  dock: { xMin: 114.0, xMax: 122.4, zMin: -167.4, zMax: -163.8, y: 0.06 },
  hut: { x: 198.0, z: -104.0 },
};

/**
 * 野甸地形高度：平缓起伏的草甸 + 东侧缓缓抬升的低丘 + 镜水塘的浅盆地。
 * 桥头落点一带保持平整，方便上下桥。
 */
export function wildHeight(x, z) {
  const W = WILDS;
  const dx = x - W.xMin;
  const dz = z - W.zMin;
  const sx = dx / (W.xMax - W.xMin);
  let h = 0.06;
  // 草甸的轻微起伏（靠岸一带收平）
  const shoreK = smoothstep(0, 14, dx);
  h += shoreK * (0.36 * Math.sin(dx * 0.082 + 0.5) * Math.cos(dz * 0.068 - 0.3) + 0.2 * Math.sin(dx * 0.16 - dz * 0.12 + 1.2));
  // 东侧低丘
  h += 3.0 * Math.pow(smoothstep(0.55, 1.0, sx), 1.6);
  // 东北小坡（亭子所在）
  h += 1.5 * smoothstep(-124, -88, z) * smoothstep(166, 222, x);
  // 东南缓坡
  h += 1.1 * smoothstep(-150, -190, z) * smoothstep(176, 226, x);
  // 桥头一小块平地
  const pad = 1 - smoothstep(3.5, 9.0, Math.hypot(x - (W.xMin + 3), z - BRIDGE.cz));
  if (pad > 0) h = h * (1 - pad) + W.y * pad;
  // 镜水塘：先把塘畔收平到 bank 高度，再挖出碗状浅盆地（水面 waterY，水线约在 r = 13.5）
  const P = W.pond;
  const pd = Math.hypot(x - P.x, z - P.z);
  if (pd < P.rim + 8) h = lerp(h, P.bank, smoothstep(P.rim + 8, P.rim, pd));
  if (pd < P.rim) {
    let t = P.bank;
    t = lerp(t, P.waterY, smoothstep(P.rim, P.r, pd));
    t = lerp(t, P.waterY - 0.62, smoothstep(P.r, P.r - 4.2, pd));
    h = t;
  }
  return h;
}

/** 是否站在望江桥桥面上。 */
export function onBridge(x, z) {
  return x >= BRIDGE.xMin && x < WILDS.xMin && z >= BRIDGE.zMin && z <= BRIDGE.zMax;
}

/** 是否站在野甸西岸伸进江里的小木栈台上。 */
export function onDock(x, z) {
  const d = WILDS.dock;
  return x >= d.xMin && x < WILDS.xMin && z >= d.zMin && z <= d.zMax;
}

/** House strip on the left side of the street (near -> far). Index 0 is behind the start. */
export const HOUSE_WIDTHS = [15, 14, 12, 13, 11.4, 13.2, 11.4, 13.6, 12.0, 13.0, 12.2, 13.6, 12.6];
export const HOUSE_STYLES = [
  { height: 10.6, seed: 10, wall: '#958b9d', trim: '#b0a5b8', balconies: true, warmProb: 0.3 },
  { height: 10.2, seed: 11, wall: '#9c8e9f', trim: '#b7a7b2', balconies: true, warmProb: 0.3 },
  { height: 8.2, seed: 12, wall: '#c6b29b', trim: '#a28c7a', balconies: false, warmProb: 0.36 },
  { height: 11.4, seed: 13, wall: '#8d89a4', trim: '#a6a2bb', balconies: true, warmProb: 0.26 },
  { height: 7.6, seed: 14, wall: '#b09a90', trim: '#c8b3a8', balconies: false, warmProb: 0.44 }, // 临江小吃部
  { height: 12.4, seed: 15, wall: '#7d8198', trim: '#989cb3', balconies: true, warmProb: 0.28 },
  { height: 9.4, seed: 16, wall: '#cdb8a4', trim: '#a89282', balconies: true, warmProb: 0.34 }, // 晚风糖水
  { height: 11.0, seed: 17, wall: '#8b8598', trim: '#a39eb2', balconies: true, warmProb: 0.3 },
  { height: 8.6, seed: 18, wall: '#bfa998', trim: '#9d8878', balconies: false, warmProb: 0.38 },
  { height: 10.6, seed: 19, wall: '#958d9c', trim: '#aea6b5', balconies: true, warmProb: 0.3 },
  { height: 9.2, seed: 20, wall: '#a99a8f', trim: '#8c7d73', balconies: false, warmProb: 0.34 },
  { height: 12.0, seed: 21, wall: '#7f8399', trim: '#9a9eb4', balconies: true, warmProb: 0.28 },
  { height: 10.0, seed: 22, wall: '#b09a98', trim: '#92807f', balconies: true, warmProb: 0.3 },
];

const HOUSES_START_Z = 42.5;
const HOUSE_GAP = 0.28;
const HOUSE_DEPTH = 9;

export function computeHouses() {
  const houses = [];
  let cursor = HOUSES_START_Z;
  for (let i = 0; i < HOUSE_WIDTHS.length; i++) {
    const w = HOUSE_WIDTHS[i];
    const centerZ = cursor - w / 2;
    houses.push({
      index: i,
      width: w,
      depth: HOUSE_DEPTH,
      centerZ,
      zNear: cursor,
      zFar: cursor - w,
      ...HOUSE_STYLES[i],
    });
    cursor -= w + HOUSE_GAP;
  }
  return houses;
}

export const HOUSES = computeHouses();
export const SNACK_HOUSE = HOUSES.find((h) => h.seed === 14);
export const DESSERT_HOUSE = HOUSES.find((h) => h.seed === 16);

export const SNACK_ZONE_Z = [SNACK_HOUSE.zFar - 1.5, SNACK_HOUSE.zNear + 1.5];

/** 南岸新城区四间可进入小店的 z 范围（与 district.js 的建筑一致）。 */
export const SOUTH_SHOPS = [
  { id: 'grocery', zNear: -148.5, zFar: -162.5, doorZ: -155.5 },
  { id: 'restaurant', zNear: -162.5, zFar: -180.5, doorZ: -171.5 },
  { id: 'dessert', zNear: -180.5, zFar: -194.5, doorZ: -187.5 },
  { id: 'record', zNear: -194.5, zFar: -208.5, doorZ: -201.5 },
];

/** 点是否在可进入小店的室内（用来在屋里收起雨丝与水花；店内天花板高 3.55）。 */
export function insideShop(x, y, z) {
  if (x > -10.18 || x < -21.3 || y > 3.5) return false;
  for (const s of SOUTH_SHOPS) {
    if (z > s.zFar + 0.25 && z < s.zNear - 0.25) return true;
  }
  return false;
}

/**
 * 可行走地表高度：车道 0.012，步道 / 人行道 / 栈桥 / 店内地板 0.13，路口横街 0.012，
 * 望江桥 0.06，对岸野甸随地形起伏（wildHeight）。
 */
export function groundHeight(x, z) {
  if (x >= WILDS.xMin) return wildHeight(x, z);
  if (onDock(x, z)) return WILDS.dock.y;
  if (onBridge(x, z)) return bridgeHeight(x);
  if (z > -128.2) return x > 0.6 || x < -8.2 ? 0.13 : 0.012;
  if (z > -143.5) return 0.012;
  return x > 0.6 || x < -8.2 ? 0.13 : 0.012;
}

/**
 * 灯影巷（晚风路西侧、星河里路口北面的新巷子街区）：
 * 从路口北侧的口子进去是一条南北向窄巷（主巷），
 * 中段与北段各有一条横向支巷通到西侧平行的小巷，围成一个可以绕一圈的「回」字。
 * 所有坐标都是可行走巷道的范围，建筑体块把其余地方填满。
 */
export const ALLEY = {
  xMin: -56.0,
  xMax: -23.8,
  zMin: -128.2,
  zMax: -28.0,
  lanes: [
    { id: 'main', x0: -35.2, x1: -31.4, z0: -128.2, z1: -32.0 },
    { id: 'west', x0: -48.4, x1: -45.2, z0: -87.4, z1: -32.0 },
    { id: 'northLink', x0: -48.4, x1: -35.2, z0: -35.6, z1: -32.0 },
    { id: 'southLink', x0: -48.4, x1: -35.2, z0: -87.4, z1: -84.0 },
  ],
};

/** 是否站在灯影巷的可行走巷道里（主巷 / 西巷 / 两条横巷）。 */
export function insideAlley(x, z) {
  for (const l of ALLEY.lanes) {
    if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) return true;
  }
  return false;
}

export const ZONES = [
  {
    id: 'pond',
    label: '镜水塘',
    sub: 'MIRROR POND · 野鸭、睡莲与萤火',
    test: (x, z) => x > 150 && Math.hypot(x - WILDS.pond.x, z - WILDS.pond.z) < WILDS.pond.r + 7,
  },
  {
    id: 'dock',
    label: '野甸小栈台',
    sub: 'WILDS DOCK · 木船、灯影与江风',
    test: (x, z) => x >= WILDS.dock.xMin && x < WILDS.xMin && z >= WILDS.dock.zMin && z <= WILDS.dock.zMax,
  },
  {
    id: 'wilds',
    label: '城外野甸',
    sub: 'THE WILDS · 白鹭、芦苇与晚风',
    test: (x) => x >= WILDS.xMin,
  },
  {
    id: 'bridge',
    label: '望江桥',
    sub: 'WANGJIANG BRIDGE · 跨过江面，出城去野外',
    test: (x, z) => x > 9.0 && x < WILDS.xMin && z > -141.8 && z < -129.9,
  },
  {
    id: 'restaurant',
    label: '江畔小馆',
    sub: 'RIVERSIDE KITCHEN · 一锅热汤，半城灯火',
    test: (x, z) => x < -10.2 && z <= -162.5 && z >= -180.5,
  },
  {
    id: 'dessert',
    label: '晚风糖水·南岸',
    sub: 'SWEET SOUP SOUTH · 桂花酒酿小圆子',
    test: (x, z) => x < -10.2 && z <= -180.5 && z >= -194.5,
  },
  {
    id: 'record',
    label: '星河唱片行',
    sub: 'VINYL & BOOKS · 黑胶与旧书',
    test: (x, z) => x < -10.2 && z <= -194.5 && z >= -208.5,
  },
  {
    id: 'grocery',
    label: '星河杂货铺',
    sub: 'XINGHE STORE · 汽水、明信片与旧时光',
    test: (x, z) => x < -10.2 && z <= -148.5 && z >= -162.5,
  },
  {
    id: 'xinghewan',
    label: '星河湾',
    sub: 'XINGHE BAY · 江畔乐园与摩天轮',
    test: (x, z) => z < -146,
  },
  {
    id: 'snack',
    label: '临江小吃部',
    sub: 'LINJIANG SNACKS · 亮了二十年的灯',
    test: (x, z) => x < -3.0 && z > SNACK_ZONE_Z[0] && z < SNACK_ZONE_Z[1],
  },
  {
    id: 'alley',
    label: '灯影巷',
    sub: 'LANTERN ALLEY · 雨声、霓虹与拐角的小酒馆',
    test: (x, z) => x < -22.2 && z > -129.0 && z < -27.5,
  },
  {
    id: 'xinghe',
    label: '星河里',
    sub: 'XINGHE LI · 江边的风慢了下来',
    test: (x, z) => z < -108,
  },
  {
    id: 'wanfeng',
    label: '晚风路',
    sub: 'WANFENG ROAD · 黄昏 18:42',
    test: (x, z) => x < 0.95,
  },
  {
    id: 'promenade',
    label: '江畔步道',
    sub: 'RIVERSIDE PROMENADE',
    test: () => true,
  },
];

export function zoneAt(x, z) {
  for (const zone of ZONES) if (zone.test(x, z)) return zone;
  return ZONES[ZONES.length - 1];
}

/** Closed loop used by the auto-stroll mode (now extended into 星河湾 & the pier). */
export const AUTO_STROLL_POINTS = [
  [-2.0, 13.5],
  [-1.7, 3],
  [-1.3, -10],
  [-2.0, -18],
  [-4.2, -25],
  [-4.4, -31],
  [-2.0, -37],
  [-1.4, -50],
  [-1.9, -64],
  [-1.3, -78],
  [-1.7, -92],
  [-1.3, -106],
  [-1.4, -114],
  [-1.6, -121.3],
  [0.1, -123.9],
  [1.2, -131],
  [2.4, -138],
  [2.55, -146],
  [2.55, -162],
  [2.55, -178],
  [2.55, -196],
  [2.55, -212],
  [2.55, -222],
  [3.2, -228.2],
  [6.2, -229.6],
  [10.5, -226.5],
  [17.0, -224.5],
  [24.0, -227.2],
  [31.5, -228.2],
  [37.5, -224.5],
  [41.0, -216],
  [41.4, -202],
  [41.2, -188],
  [38.8, -177.5],
  [33.5, -169.8],
  [26.5, -167.2],
  [19.0, -166.8],
  [12.5, -168.4],
  [9.4, -172.5],
  [6.0, -176.5],
  [3.6, -171],
  [3.0, -160],
  [3.0, -146],
  [3.2, -134],
  [3.4, -122],
  [3.4, -117],
  [2.7, -104],
  [3.1, -88],
  [2.6, -70],
  [3.0, -52],
  [2.5, -34],
  [2.9, -16],
  [2.6, 2],
  [3.2, 11.5],
  [1.2, 15.4],
  [-0.6, 15.8],
];
