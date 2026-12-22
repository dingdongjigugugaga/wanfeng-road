import * as THREE from 'three';
import { canvasTexture, makeRng, clamp, lerp, smoothstep, TAU } from './utils.js';

/**
 * 去有风的地方 · WINDY VALLEY
 * ------------------------------------------------------------------
 * 一个独立的吉卜力风绿色山谷场景（不占用晚风路城市的世界）：
 *   - 六层构图：笔触感草坡地形 → 风吹草海与野花 → 球团积雨云与雪山 → 球簇树冠、
 *     白墙橘瓦村庄与风车 → 草帽蓝披风旅人沿小路走过 → 四时色板（正午 / 午后 / 黄金 / 日落）；
 *   - 镜头自动播放 6 章（约 100 秒一轮），左上章节胶囊、右侧深色卡片、底部白字黑描边字幕
 *     的样式照着参考片做；← → 切章、1–4 切色板、空格暂停、V 离开、Esc 菜单、H 隐藏字幕；
 *   - 场景全部由代码实时生成：没有外部贴图，只有程序化 Canvas 贴图与着色器。
 */

export const VALLEY_PALETTES = [
  {
    id: 'noon', name: '12:30 正午', short: '正午',
    skyTop: '#0f6fd8', skyMid: '#4fa8e8', skyHorizon: '#a8dcf4', haze: '#bfe0ee', glow: '#fff7df', sun: '#fffdf2', sunDir: [-0.4, 0.68, 0.34],
    groundLight: '#8fd457', groundMid: '#4fb546', groundShadow: '#2a844e', groundDeep: '#1f6d4b', field: '#c2dd5c', sand: '#d9cfa2',
    grassRoot: '#226f38', grassBase: '#4daf42', grassTip: '#b8ea5c', grassLight: '#e0f38a',
    pathLight: '#f0e6c8', pathDark: '#cfbd93', straw: '#f2ecc0',
    cloudLit: '#ffffff', cloudRim: '#fff4d6', cloudMid: '#e6effa', cloudShade: '#a3bddf', cloudDeep: '#6f8dc3',
    treeLit: '#a4d95e', treeMid: '#3d9047', treeShadow: '#1a5d41',
    mountainNear: '#4f8f77', mountainMid: '#5e96a5', mountainFar: '#7ba6c4', snow: '#ffffff', snowShade: '#a3bcdc', rock: '#7f8da6',
    forestNear: '#1f6a54', forestFar: '#3c7f7f',
    waterDeep: '#2a79b6', waterShallow: '#7fd0dd', waterShine: '#eafaff',
    fog: '#b6daeb', fogDensity: 0.0010, exposure: 1.05, hemiSky: '#d8efff', hemiGround: '#78a364', sunIntensity: 2.15, hemiIntensity: 0.8,
  },
  {
    id: 'afternoon', name: '15:30 午后', short: '午后',
    skyTop: '#1d6fd0', skyMid: '#69b6e8', skyHorizon: '#e8e2c2', haze: '#d8e0d2', glow: '#ffe6b0', sun: '#ffe9b8', sunDir: [-0.52, 0.52, 0.42],
    groundLight: '#82c950', groundMid: '#4da743', groundShadow: '#2c7f4a', groundDeep: '#226c4c', field: '#bdd65a', sand: '#dfd0a4',
    grassRoot: '#246c38', grassBase: '#4fae40', grassTip: '#b4e658', grassLight: '#e0f38a',
    pathLight: '#f2e4c4', pathDark: '#cfb98f', straw: '#e9e2a8',
    cloudLit: '#fffdf6', cloudRim: '#ffe9be', cloudMid: '#e9edf4', cloudShade: '#a6bbdd', cloudDeep: '#728cc0',
    treeLit: '#a6d95f', treeMid: '#3f9148', treeShadow: '#1c5d42',
    mountainNear: '#548a72', mountainMid: '#6b9096', mountainFar: '#88a3b8', snow: '#fff8ef', snowShade: '#a9c0dd', rock: '#7f8aa0',
    forestNear: '#236a50', forestFar: '#47858a',
    waterDeep: '#356fa4', waterShallow: '#88c7cf', waterShine: '#fff0d2',
    fog: '#cfe0dc', fogDensity: 0.0011, exposure: 1.04, hemiSky: '#e6ebf0', hemiGround: '#8aa262', sunIntensity: 2.35, hemiIntensity: 0.8,
  },
  {
    id: 'golden', name: '19:00 黄金', short: '黄金',
    skyTop: '#2850a8', skyMid: '#d48c8c', skyHorizon: '#ffb970', haze: '#e9b587', glow: '#ffb45f', sun: '#ffd093', sunDir: [-0.7, 0.28, 0.36],
    groundLight: '#e0c258', groundMid: '#6f9a45', groundShadow: '#326848', groundDeep: '#265a49', field: '#e8cc5a', sand: '#e4bd88',
    grassRoot: '#356a3a', grassBase: '#7c9e45', grassTip: '#f6d96a', grassLight: '#fbe894',
    pathLight: '#f4d5a4', pathDark: '#cb9f72', straw: '#f6d98e',
    cloudLit: '#fff2d8', cloudRim: '#ffd089', cloudMid: '#ffd3a2', cloudShade: '#b585a8', cloudDeep: '#7f6496',
    treeLit: '#cfc060', treeMid: '#4d7f45', treeShadow: '#244f45',
    mountainNear: '#667a75', mountainMid: '#7a7996', mountainFar: '#9488b0', snow: '#ffece0', snowShade: '#d59aa8', rock: '#857890',
    forestNear: '#2a5d45', forestFar: '#5b6f6c',
    waterDeep: '#3d6099', waterShallow: '#e3b18f', waterShine: '#ffd79a',
    fog: '#e6b88f', fogDensity: 0.0012, exposure: 1.02, hemiSky: '#ffe2c2', hemiGround: '#857354', sunIntensity: 2.55, hemiIntensity: 0.72,
  },
  {
    id: 'sunset', name: '20:15 日落', short: '日落',
    skyTop: '#202e72', skyMid: '#a35a8c', skyHorizon: '#ff7f80', haze: '#c98eab', glow: '#ff8d7d', sun: '#ffab92', sunDir: [-0.74, 0.16, 0.38],
    groundLight: '#cc9752', groundMid: '#55874a', groundShadow: '#2a5550', groundDeep: '#234a4e', field: '#d6a05a', sand: '#c99986',
    grassRoot: '#2b5440', grassBase: '#547f47', grassTip: '#e0ad66', grassLight: '#f0c886',
    pathLight: '#e8bfa2', pathDark: '#b18483', straw: '#e8bd92',
    cloudLit: '#ffd4c2', cloudRim: '#ffb28a', cloudMid: '#e8a2b5', cloudShade: '#9179b0', cloudDeep: '#655e98',
    treeLit: '#b8935e', treeMid: '#3f6049', treeShadow: '#1f3b46',
    mountainNear: '#4a636d', mountainMid: '#5d6990', mountainFar: '#766fa6', snow: '#ffe6e4', snowShade: '#c58fb5', rock: '#6f638c',
    forestNear: '#253f4a', forestFar: '#4a5578',
    waterDeep: '#36558d', waterShallow: '#dd9bab', waterShine: '#ffc3b0',
    fog: '#c68aa8', fogDensity: 0.0013, exposure: 1.0, hemiSky: '#f4c4d2', hemiGround: '#686362', sunIntensity: 2.2, hemiIntensity: 0.68,
  },
];

const PAL_KEYS = [
  'skyTop', 'skyMid', 'skyHorizon', 'haze', 'glow', 'sun', 'groundLight', 'groundMid', 'groundShadow', 'groundDeep', 'field', 'sand',
  'grassRoot', 'grassBase', 'grassTip', 'grassLight', 'pathLight', 'pathDark', 'straw',
  'cloudLit', 'cloudRim', 'cloudMid', 'cloudShade', 'cloudDeep', 'treeLit', 'treeMid', 'treeShadow',
  'mountainNear', 'mountainMid', 'mountainFar', 'snow', 'snowShade', 'rock', 'forestNear', 'forestFar',
  'waterDeep', 'waterShallow', 'waterShine',
  'fog', 'hemiSky', 'hemiGround',
];

/* ------------------------------------------------------------------ */
/* layout / terrain                                                    */
/* ------------------------------------------------------------------ */

const LAKE = { x: 78, z: -62, rx: 42, rz: 29, y: -0.9 };
const VILLAGE = { x: -88, z: -148, rx: 58, rz: 31, y: 9.6 };
const WINDMILL = { x: 96, z: -138, y: 21.0 };

const PATH_PTS = [
  [-4, 100], [2, 80], [10, 60], [9, 40], [2, 23], [-8, 6], [-14, -14], [-10, -34],
  [0, -52], [13, -68], [18, -86], [11, -104], [-3, -120], [-24, -134], [-48, -143],
];

function pathCurve() {
  return new THREE.CatmullRomCurve3(
    PATH_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5,
  );
}

function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function vnoise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}
function fbm2(x, z, oct = 3) {
  let v = 0, amp = 0.5, fx = x, fz = z;
  for (let i = 0; i < oct; i++) {
    v += amp * vnoise2(fx, fz);
    const nx = fx * 1.7 - fz * 1.1 + 3.1;
    const nz = fx * 1.1 + fz * 1.7 + 5.2;
    fx = nx; fz = nz;
    amp *= 0.5;
  }
  return v;
}
function sstep(a, b, x) {
  return smoothstep(a, b, x);
}

/** 山谷地形高度（全场景共用：地形网格、草、树、村庄、小路、相机都按它落位）。 */
export function valleyHeight(x, z) {
  // 谷底 gentle 起伏
  let h =
    1.7 * Math.sin(x * 0.021 + 0.6) * Math.cos(z * 0.018 - 0.4) +
    1.0 * Math.sin((x + z) * 0.045 + 1.1) +
    0.55 * Math.sin(x * 0.08 - z * 0.06 + 2.0) +
    (fbm2(x * 0.024 + 10, z * 0.024 + 20, 3) - 0.5) * 4.6;
  // 两侧山坡：西侧（村后）更高、东侧（风车丘）稍缓
  const sx = sstep(52, 235, Math.abs(x));
  const sideBase = x < 0 ? 34 : 26;
  const side =
    sideBase * (0.48 + 0.52 * Math.sin(z * 0.013 + (x < 0 ? 0.5 : 2.0))) +
    7.5 * Math.sin(x * 0.036 + 0.5) +
    (fbm2(x * 0.019 + 3, z * 0.019 + 7, 3) - 0.5) * 13;
  h += sx * side;
  // 北边朝雪山方向缓缓抬升
  const north = sstep(115, 440, -z);
  h += north * (26 + 18 * Math.sin(x * 0.018 + 0.8) + 22 * (fbm2(x * 0.018, z * 0.016, 3) - 0.35));
  // 南边远处也抬一点，形成谷口
  h += sstep(105, 235, z) * 10;
  // 村庄所在的半山坡台地
  const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
  const vk = 1 - sstep(0.58, 1.35, vd);
  h = lerp(h, VILLAGE.y + 0.35 * Math.sin(x * 0.08 + 0.6) * Math.cos(z * 0.07), vk * 0.94);
  // 风车小丘
  const wd = Math.hypot((x - WINDMILL.x) / 38, (z - WINDMILL.z) / 33);
  const wk = 1 - sstep(0.12, 1.12, wd);
  h = lerp(h, WINDMILL.y, wk * 0.9);
  // 湖泊盆地
  const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  const lk = 1 - sstep(0.62, 1.14, ld);
  h = lerp(h, -2.8, lk);
  return h;
}

function makePathInfo(curve) {
  const N = 260;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const p = curve.getPointAt(i / (N - 1));
    pts.push([p.x, p.z, terrainSafeY(p.x, p.z)]);
  }
  const len = curve.getLength();
  return { pts, len };
}
function terrainSafeY(x, z) {
  return valleyHeight(x, z);
}

/* ------------------------------------------------------------------ */
/* GLSL chunks                                                         */
/* ------------------------------------------------------------------ */

const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = m * p * 2.03 + vec2(5.2, 1.3);
    a *= 0.5;
  }
  return v;
}
float hazeFade(vec3 wp, float density) {
  float d = length(cameraPosition - wp);
  return 1.0 - exp(-density * density * d * d);
}
// 漂过山谷的云影：地形与草叶共用同一片噪声，明暗才会对齐
float cloudShadow(vec2 p, float t) {
  vec2 q = vec2(p.x * 0.0055 + t * 0.0085, p.y * 0.0075 - t * 0.0035) + vec2(6.3, 1.4);
  float v = vnoise(q) * 0.68 + vnoise(q * 2.13 + vec2(4.7, 2.1)) * 0.32;
  return smoothstep(0.52, 0.74, v);
}
`;

/* ------------------------------------------------------------------ */
/* sky                                                                 */
/* ------------------------------------------------------------------ */

function makeSky() {
  const geo = new THREE.SphereGeometry(1500, 48, 28);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#1d6fd0') },
      uMid: { value: new THREE.Color('#69b6e8') },
      uHorizon: { value: new THREE.Color('#e8e2c2') },
      uHaze: { value: new THREE.Color('#d8e0d2') },
      uGlow: { value: new THREE.Color('#ffe6b0') },
      uSun: { value: new THREE.Color('#ffe9b8') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uCloudWisp: { value: new THREE.Color('#fffbf0') },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uTop, uMid, uHorizon, uHaze, uGlow, uSun, uSunDir, uCloudWisp;
      uniform float uTime;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        // 三段式渐变：暖亮地平线 → 清透的天中 → 饱和的穹顶（ACES 会把大面积亮色洗淡，所以颜色给得深一点）
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));
        col = mix(col, uTop, smoothstep(0.16, 0.72, h));
        // 地平线附近的一层亮雾
        col = mix(col, uHaze, (1.0 - smoothstep(0.0, 0.10, h)) * 0.55);
        // 太阳：大范围暖光 + 两层光晕 + 柔边日轮
        vec3 sdir = normalize(uSunDir);
        float sd = max(dot(dir, sdir), 0.0);
        col = mix(col, uGlow, pow(sd, 3.2) * 0.26 + pow(sd, 13.0) * 0.24);
        col += uSun * pow(sd, 110.0) * 0.42;
        col += uSun * smoothstep(0.9990, 0.99975, sd) * 1.35;
        // 高空卷云丝：两层拉长的 fbm，像水粉扫出来的笔触
        float ang = atan(dir.x, -dir.z);
        float c1 = fbm3(vec2(ang * 2.7 + uTime * 0.004, h * 6.2 + 1.7));
        float c2 = fbm3(vec2(ang * 6.1 - uTime * 0.003, h * 14.0 + 4.2));
        float cir = smoothstep(0.52, 0.82, c1 * 0.64 + c2 * 0.36);
        cir *= smoothstep(0.10, 0.28, h) * (1.0 - smoothstep(0.62, 0.96, h));
        col = mix(col, uCloudWisp, cir * 0.36);
        // 极轻的手绘色阶：让天空不是死板的数学渐变
        float band = vnoise(vec2(ang * 1.4 + 3.0, h * 9.0 + 2.0));
        col *= 0.985 + 0.03 * band;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* clouds: instanced cumulus puffs with 4 posterized bands             */
/* ------------------------------------------------------------------ */

function makeClouds() {
  // 球团积雨云：一团云里分成「压扁的云底 → 逐渐收窄的塔身 → 圆滚滚的塔顶 → 花椰菜肩部 → 外飘小团」。
  // 每个球团带一个云心坐标 aHub，着色时把球面法线往云心方向混合——整座云塔像一个大体积一样受光，
  // 小鼓包只负责打碎轮廓和高光，不会变成一颗颗独立的小球。
  const base = new THREE.SphereGeometry(1, 22, 14);
  const centers = [], scales = [], tones = [], hubs = [];
  const rng = makeRng(7731);

  const addCluster = (angleDeg, dist, baseH, width, height, seed, opts = {}) => {
    const a = (angleDeg * Math.PI) / 180;
    const cx = Math.sin(a) * dist;
    const cz = -Math.cos(a) * dist;
    const r = makeRng(seed);
    const hy = baseH + height * 0.36;
    const put = (ox, oy, oz, rad, sy, tone) => {
      centers.push(cx + ox, baseH + oy, cz + oz);
      scales.push(rad, rad * sy, rad);
      tones.push(tone);
      hubs.push(cx, hy, cz);
    };
    // 1) 云底：几个大团铺开，纵向压扁，形成平而稳的底
    const baseN = opts.baseN ?? 6;
    for (let i = 0; i < baseN; i++) {
      const u = baseN === 1 ? 0 : i / (baseN - 1) - 0.5;
      const rad = width * r.range(0.12, 0.17) * (1 - 0.22 * Math.abs(u) * 2);
      put(u * width * 0.66 + r.range(-0.03, 0.03) * width, rad * 0.52 + r.range(-0.015, 0.035) * height, r.range(-0.11, 0.11) * width * 0.5, rad, r.range(0.6, 0.76), r());
    }
    // 2) 塔身：3~5 层逐渐收窄的团块
    const tiers = opts.tiers ?? 4;
    for (let t = 0; t < tiers; t++) {
      const f = (t + 1) / tiers; // 0..1
      const y = height * (0.13 + 0.62 * f) + r.range(-0.025, 0.025) * height;
      const spread = width * (0.5 - 0.36 * f);
      const n = Math.max(1, Math.round(4.2 - 2.1 * f));
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0 : i / (n - 1) - 0.5;
        const rad = width * (0.14 - 0.05 * f) * r.range(0.82, 1.12);
        put(u * spread * 1.65 + r.range(-0.045, 0.045) * width, y, r.range(-0.12, 0.12) * width * 0.45, rad, r.range(0.82, 1.05), r());
      }
    }
    // 3) 塔顶：两三个圆顶 + 小鼓包
    const topN = 2 + Math.floor(r() * 2);
    for (let i = 0; i < topN; i++) {
      const u = (i - (topN - 1) / 2) * 0.55;
      const rad = width * r.range(0.085, 0.125);
      put(u * width * 0.2 + r.range(-0.025, 0.025) * width, height * (0.85 + r.range(-0.02, 0.07)), r.range(-0.06, 0.06) * width, rad, r.range(0.9, 1.06), r());
    }
    // 4) 肩部：左右伸出的鼓包，让轮廓像花椰菜
    const shoulders = opts.shoulders ?? 4;
    for (let i = 0; i < shoulders; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const f = r.range(0.28, 0.66);
      const rad = width * r.range(0.075, 0.118);
      put(side * width * (0.44 - 0.16 * f) + r.range(-0.04, 0.04) * width, height * f + r.range(-0.04, 0.05) * height, r.range(-0.16, 0.16) * width, rad, r.range(0.8, 1.0), r());
    }
    // 5) 外飘小团 / 云底拖尾
    const wisps = opts.wisps ?? 3;
    for (let i = 0; i < wisps; i++) {
      const side = r() < 0.5 ? -1 : 1;
      const rad = width * r.range(0.05, 0.085);
      put(side * width * r.range(0.52, 0.76), rad * 0.58 + r.range(0.0, 0.08) * height, r.range(-0.2, 0.2) * width, rad, r.range(0.58, 0.78), r());
    }
  };

  // 北面（主视角）：三座最壮观的积雨云塔 + 两侧云墙，留出蓝色天窗
  addCluster(-66, 760, 96, 300, 230, 9001, { tiers: 4, shoulders: 5, wisps: 4 });
  addCluster(-36, 820, 104, 360, 285, 9013, { tiers: 5, shoulders: 6, wisps: 5, baseN: 7 });
  addCluster(-8, 900, 96, 280, 235, 9029, { tiers: 4, shoulders: 4, wisps: 4 });
  addCluster(20, 840, 106, 390, 310, 9041, { tiers: 5, shoulders: 6, wisps: 5, baseN: 7 });
  addCluster(50, 780, 94, 320, 250, 9053, { tiers: 4, shoulders: 5, wisps: 4 });
  addCluster(78, 700, 84, 250, 180, 9067, { tiers: 3, shoulders: 4, wisps: 3, baseN: 5 });
  addCluster(-88, 690, 82, 250, 175, 9079, { tiers: 3, shoulders: 4, wisps: 3, baseN: 5 });
  // 其余方位：镜头转到哪里都有云塔
  addCluster(112, 720, 92, 270, 200, 9083, {});
  addCluster(146, 760, 100, 300, 220, 9097, { tiers: 4 });
  addCluster(182, 730, 94, 280, 210, 9101, {});
  addCluster(216, 750, 104, 300, 225, 9113, { tiers: 4 });
  addCluster(250, 700, 90, 260, 190, 9127, {});
  addCluster(284, 720, 96, 270, 200, 9131, {});
  addCluster(318, 700, 88, 250, 180, 9139, { tiers: 3 });
  // 贴近山腰的云带：压在远山和天空之间，把山脚藏起来
  addCluster(-52, 610, 74, 240, 96, 9201, { tiers: 2, shoulders: 3, wisps: 4, baseN: 6 });
  addCluster(4, 640, 70, 210, 88, 9211, { tiers: 2, shoulders: 3, wisps: 4, baseN: 6 });
  addCluster(42, 600, 72, 230, 92, 9223, { tiers: 2, shoulders: 3, wisps: 4, baseN: 6 });
  // 低矮的远云带，压在地平线上
  for (let i = 0; i < 14; i++) {
    const a = -92 + i * 14 + rng.range(-3, 3);
    addCluster(a, 960, 46 + rng.range(-8, 12), 260 + rng.range(-30, 40), 60 + rng.range(-10, 18), 9300 + i * 17, { tiers: 2, shoulders: 2, wisps: 3, baseN: 5 });
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(centers), 3));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(new Float32Array(scales), 3));
  geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 1));
  geo.setAttribute('aHub', new THREE.InstancedBufferAttribute(new Float32Array(hubs), 3));
  geo.instanceCount = tones.length;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLit: { value: new THREE.Color('#fffbf0') },
      uRim: { value: new THREE.Color('#ffe6b8') },
      uMid: { value: new THREE.Color('#e6eaf2') },
      uShade: { value: new THREE.Color('#8fa6d2') },
      uDeep: { value: new THREE.Color('#617cae') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uHazeDensity: { value: 0.00055 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute vec3 aScale;
      attribute float aTone;
      attribute vec3 aHub;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying vec3 vHubDir;
      varying vec3 vHub;
      varying float vTone;
      void main() {
        vec3 p = position;
        // 极轻的呼吸：云团自己慢慢鼓一下、散一下，不破坏云的形状
        float br = 1.0 + 0.012 * sin(uTime * 0.17 + aCenter.x * 0.006 + aCenter.z * 0.005);
        vec3 wp = aCenter + p * aScale * br;
        vN = normalize(p / (aScale + 0.0001));
        vWorldPos = wp;
        vHub = aHub;
        vHubDir = normalize(wp - aHub + vec3(0.0, 0.001, 0.0));
        vTone = aTone;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLit, uRim, uMid, uShade, uDeep, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying vec3 vHubDir;
      varying vec3 vHub;
      varying float vTone;
      ${NOISE_GLSL}
      void main() {
        // 球面法线 + 云心方向：整座云塔统一受光（上亮下暗、迎光面暖白）
        vec3 nl = normalize(vN);
        vec3 nh = normalize(vHubDir);
        vec3 n = normalize(mix(nl, nh, 0.44));
        vec3 sdir = normalize(uSunDir + vec3(0.05, 0.5, 0.08));
        float ndl = dot(n, sdir);
        float lump = (vnoise(vWorldPos.xz * 0.021 + vWorldPos.y * 0.017) - 0.5) * 0.22;
        float lit = n.y * 0.34 + ndl * 0.5 + 0.28 + lump + (vTone - 0.5) * 0.16;
        // 云底更沉一点，塔身中段留出过渡带
        lit -= smoothstep(0.0, -0.75, vHubDir.y) * 0.16;
        float b1 = smoothstep(0.12, 0.21, lit);
        float b2 = smoothstep(0.34, 0.43, lit);
        float b3 = smoothstep(0.58, 0.67, lit);
        vec3 c = mix(uDeep, uShade, b1);
        c = mix(c, uMid, b2);
        c = mix(c, uLit, b3);
        // 顶光奶油白
        c = mix(c, uLit, smoothstep(0.5, 0.95, n.y) * 0.4);
        // 向阳边缘的暖色轮廓光
        vec3 vdir = normalize(cameraPosition - vWorldPos);
        float rim = pow(1.0 - max(dot(n, vdir), 0.0), 2.4) * smoothstep(0.0, 0.75, ndl);
        c = mix(c, uRim, rim * 0.46);
        // 水粉笔触：大色块轻微深浅，不要细碎噪点
        float brush = vnoise(vWorldPos.xy * 0.010 + vWorldPos.z * 0.013);
        c *= 0.955 + 0.085 * smoothstep(0.33, 0.67, brush);
        // 远处融进一点天光
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.18);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.name = 'valley-clouds';
  return mesh;
}

function makeForestBands() {
  // 远山与村庄背后的针叶林带：单 draw call 的实例化细高杉树，按距离融进天光里。
  // 参考片里中景那一圈深青色林带就是它们——把村子、湖泊和天空隔开层次。
  const rng = makeRng(44117);
  const spots = [];
  const addBand = (x0, x1, z0, z1, count, hMin, hMax, sMin, sMax, seed) => {
    const r = makeRng(seed);
    let placed = 0, guard = 0;
    while (placed < count && guard++ < count * 16) {
      const x = r.range(x0, x1), z = r.range(z0, z1);
      const y = valleyHeight(x, z);
      if (y < hMin || y > hMax) continue;
      // 成片成簇：噪声低的地方不长
      const clump = vnoise2(x * 0.03 + 11, z * 0.03 + 7) * 0.65 + vnoise2(x * 0.09 + 3, z * 0.09 + 1) * 0.35;
      if (clump < 0.45 + r() * 0.14) continue;
      if (Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz) < 1.12) continue;
      if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.22) continue;
      if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 34) continue;
      spots.push({ x, y, z, s: r.range(sMin, sMax), tone: r() });
      placed++;
    }
  };
  // 村后与北面山坡主林带
  addBand(-400, 420, -430, -192, 1050, 4, 74, 5.5, 11.5, 501);
  // 东西两侧山坡的林带
  addBand(-470, -135, -280, 40, 420, 9, 66, 5, 10, 511);
  addBand(145, 470, -270, 50, 380, 9, 66, 5, 10, 521);
  // 远处更稀疏的树影，把天际线打碎
  addBand(-520, 520, -560, -420, 380, 16, 96, 9, 16, 531);

  // 三层的针叶树几何（下宽上尖的锥体 + 小树干）
  const pos = [], nor = [];
  const addCone = (rad, h, y0, seg = 6) => {
    // 侧面
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
      const x0 = Math.cos(a0) * rad, z0 = Math.sin(a0) * rad;
      const x1 = Math.cos(a1) * rad, z1 = Math.sin(a1) * rad;
      const nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
      const ny = rad / h * 0.9;
      const n = [nx, ny, nz];
      pos.push(x0, y0, z0, x1, y0, z1, 0, y0 + h, 0);
      for (let k = 0; k < 3; k++) nor.push(...n);
    }
  };
  addCone(0.36, 0.52, 0.0);
  addCone(0.29, 0.5, 0.24);
  addCone(0.21, 0.48, 0.48);
  addCone(0.11, 0.28, 0.74, 5);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const offs = new Float32Array(spots.length * 3);
  const scales = new Float32Array(spots.length);
  const tones = new Float32Array(spots.length);
  spots.forEach((t, i) => {
    offs[i * 3] = t.x; offs[i * 3 + 1] = t.y - 0.15; offs[i * 3 + 2] = t.z;
    scales[i] = t.s;
    tones[i] = t.tone;
  });
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offs, 3));
  geo.setAttribute('aScaleR', new THREE.InstancedBufferAttribute(scales, 1));
  geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(tones, 1));
  geo.instanceCount = spots.length;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uNear: { value: new THREE.Color('#1f6a54') },
      uFar: { value: new THREE.Color('#3c7f7f') },
      uLit: { value: new THREE.Color('#4f9a7a') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uHazeDensity: { value: 0.0011 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute float aScaleR;
      attribute float aTone;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vTone;
      varying float vY;
      void main() {
        vec3 p = position;
        vec3 wp = vec3(aOffset.x + p.x * aScaleR, aOffset.y + p.y * aScaleR, aOffset.z + p.z * aScaleR);
        vN = normalize(normal);
        vWorldPos = wp;
        vTone = aTone;
        vY = p.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uNear, uFar, uLit, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vTone;
      varying float vY;
      ${NOISE_GLSL}
      void main() {
        vec3 n = normalize(vN);
        // 针叶树是横向分层的：迎光一侧亮、背光一侧深，再带一点自下而上的明暗
        float sun = clamp(dot(n, normalize(uSunDir + vec3(0.0, 0.5, 0.0))) * 0.5 + 0.5, 0.0, 1.0);
        float dist = length(cameraPosition - vWorldPos);
        vec3 base = mix(uNear, uFar, smoothstep(70.0, 300.0, dist) * 0.7 + (vTone - 0.5) * 0.22);
        vec3 c = mix(base * 0.72, mix(base, uLit, 0.35), smoothstep(0.25, 0.85, sun + (vTone - 0.5) * 0.2));
        c = mix(c, uLit, smoothstep(0.5, 0.95, vY) * 0.22);
        c *= 0.94 + 0.12 * vTone;
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, clamp(hz * 0.74, 0.0, 0.8));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'valley-forest-bands';
  return { mesh, mat, count: spots.length };
}

/* ------------------------------------------------------------------ */
/* distant mountain rings + snow peak                                  */
/* ------------------------------------------------------------------ */

function makeRidgeWall(radius, minH, maxH, seed, colorBottom, colorTop, hazeAmt = 0.4) {
  const seg = 128;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const a = t * TAU;
    const x = Math.sin(a) * radius, z = -Math.cos(a) * radius;
    const h =
      maxH * (0.34 + 0.66 * (0.5 + 0.5 * Math.sin(a * 3 + seed) * Math.sin(a * 7 + seed * 2.3))) +
      (maxH - minH) * 0.34 * (fbm2(Math.cos(a) * 3 + seed, Math.sin(a) * 3 + 2, 3) - 0.35);
    const yTop = Math.max(minH, h);
    pos.push(x, -24, z, x, yTop, z);
    uv.push(t, 0, t, 1);
    if (i < seg) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uBottom: { value: new THREE.Color(colorBottom) },
      uTop: { value: new THREE.Color(colorTop) },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uHazeDensity: { value: 0.0012 },
      uHazeAmt: { value: hazeAmt },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uBottom, uTop, uHaze;
      uniform float uHazeDensity, uHazeAmt;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        float facet = vnoise(vec2(vUv.x * 42.0, vUv.y * 5.0)) * 0.6 + vnoise(vec2(vUv.x * 110.0, vUv.y * 10.0)) * 0.4;
        vec3 c = mix(uBottom, uTop, smoothstep(0.15, 0.95, vUv.y + (facet - 0.5) * 0.25));
        // 手绘感：亮暗面切成几块
        c = mix(c, c * 1.12 + 0.03, smoothstep(0.55, 0.72, facet) * 0.5);
        c = mix(c, c * 0.82, smoothstep(0.42, 0.28, facet) * 0.45);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, clamp(hz * 1.25 + 0.18, 0.0, 0.94) * uHazeAmt);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function makeMountainRange() {
  // 北面的雪山山脉：十来个山峰叠成一条锯齿状山脊（非索引三角面 → 平面法线，有分面岩壁的质感）。
  // 主峰在正中偏左，高约 330；前排还有几座矮的灰蓝岩峰；山腰以下被云带和森林丘陵遮住。
  const peaks = [
    // x, z, 高度, 半宽 x, 半宽 z, 尖锐度
    [-70, -700, 332, 195, 158, 1.28],
    [78, -742, 286, 175, 142, 1.25],
    [-238, -728, 258, 186, 144, 1.22],
    [216, -712, 244, 174, 150, 1.25],
    [-408, -700, 208, 196, 142, 1.2],
    [378, -730, 218, 184, 150, 1.2],
    [-552, -668, 172, 176, 144, 1.16],
    [548, -678, 184, 174, 144, 1.16],
    [-692, -640, 140, 180, 140, 1.14],
    [690, -650, 148, 180, 140, 1.14],
    [-158, -614, 122, 122, 92, 1.12],
    [118, -600, 112, 120, 92, 1.12],
    [306, -606, 100, 132, 92, 1.12],
    [-338, -610, 96, 124, 92, 1.12],
  ];
  const hAt = (x, z) => {
    let sum = 0;
    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i];
      const dx = Math.abs(x - p[0]) / p[3];
      const dz = Math.abs(z - p[1]) / p[4];
      // 欧氏距离 + 棱角距离混合：山脊更像刀削出来的三角形而不是馒头
      const r = Math.hypot(dx, dz) * 0.55 + Math.max(dx, dz) * 0.45;
      if (r < 1) {
        const t = 1 - r;
        const c = p[2] * Math.pow(t, p[5]);
        sum += c * c * c;
      }
    }
    let h = Math.pow(sum, 1 / 3);
    if (h > 0.5) {
      // 岩棱与冲沟：沿高度加一点噪声，越往上越碎
      const k = Math.min(1, h / 250);
      h += (fbm2(x * 0.019 + 4.1, z * 0.016 + 8.3, 4) - 0.48) * 96 * k;
      h += (fbm2(x * 0.055 + 1.7, z * 0.04 + 2.2, 3) - 0.5) * 34 * k;
      // 山脚缓坡
      h += 18;
    }
    // 前排缓坡底座，让山体和远处丘陵衔接
    const base = 8 + 24 * Math.min(1, Math.max(0, (-z - 480) / 260));
    return Math.max(h, base * smoothstep(-540, -760, z) * 0 + base * 0.6);
  };
  const x0 = -760, x1 = 760, z0 = -900, z1 = -500;
  const nx = 190, nz = 42;
  const pos = [];
  const P = [];
  for (let j = 0; j <= nz; j++) {
    const z = lerp(z1, z0, j / nz);
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      P.push([x, hAt(x, z), z]);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = P[j * (nx + 1) + i], b = P[j * (nx + 1) + i + 1];
      const c = P[(j + 1) * (nx + 1) + i], d = P[(j + 1) * (nx + 1) + i + 1];
      // 交替对角线，避免规则网格感
      if ((i + j) & 1) {
        pos.push(...a, ...c, ...b, ...b, ...c, ...d);
      } else {
        pos.push(...a, ...c, ...d, ...a, ...d, ...b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSnow: { value: new THREE.Color('#fff6ec') },
      uSnowShade: { value: new THREE.Color('#c3d2e6') },
      uRock: { value: new THREE.Color('#8b93a6') },
      uRockDark: { value: new THREE.Color('#4d5c7c') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uHazeDensity: { value: 0.00112 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vY;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSnow, uSnowShade, uRock, uRockDark, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vY;
      ${NOISE_GLSL}
      void main() {
        vec3 n = normalize(vN);
        vec3 sdir = normalize(uSunDir + vec3(0.0, 0.42, 0.0));
        float ndl = dot(n, sdir);
        float sun = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
        // 分面岩壁：背光面压成冷蓝紫，迎光面是亮灰蓝，再加一点手绘色块
        float facet = vnoise(vWorldPos.xy * 0.021 + vWorldPos.z * 0.017);
        float rockT = smoothstep(0.24, 0.74, sun + (facet - 0.5) * 0.26);
        vec3 rock = mix(uRockDark, uRock, rockT);
        rock = mix(rock, rock * 1.16 + vec3(0.02), smoothstep(0.8, 0.98, sun) * 0.5);
        // 雪线：越高越多雪，陡坡挂不住雪，雪沿冲沟往下拖出几道白舌
        float vh = vY / 330.0;
        float gully = vnoise(vec2(vWorldPos.x * 0.085, vWorldPos.z * 0.028) + 3.0) - 0.5;
        float snowLine = 0.52 + (vnoise(vWorldPos.xz * 0.026 + 5.0) - 0.5) * 0.15 + gully * 0.2;
        float flatness = smoothstep(0.3, 0.78, abs(n.y));
        float snow = smoothstep(snowLine - 0.035, snowLine + 0.035, vh + (flatness - 0.62) * 0.14);
        float snowSun = clamp(ndl * 0.55 + 0.58, 0.0, 1.0);
        vec3 snowCol = mix(uSnowShade, uSnow, smoothstep(0.28, 0.86, snowSun));
        snowCol = mix(snowCol, uSnow, smoothstep(0.5, 0.92, flatness) * 0.22);
        vec3 c = mix(rock, snowCol, snow);
        // 手绘笔触与暗部
        c *= 0.93 + 0.14 * smoothstep(0.3, 0.72, vnoise(vWorldPos.xy * 0.035 + vWorldPos.z * 0.028 + 7.0));
        c = mix(c, uRockDark * 0.92, smoothstep(0.25, 0.05, sun) * 0.35 * (1.0 - snow * 0.5));
        // 越远越融进天光（但保留雪顶的亮）
        float dist = length(cameraPosition - vWorldPos);
        float hz = 1.0 - exp(-pow(dist * uHazeDensity, 2.0));
        c = mix(c, uHaze, clamp(hz * 0.46, 0.0, 0.44));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'valley-mountain-range';
  return mesh;
}

/* ------------------------------------------------------------------ */
/* terrain                                                             */
/* ------------------------------------------------------------------ */

function makeTerrain() {
  const size = 980, seg = 232;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i) - 170; // 平面中心挪到 z=-170
    p.setXYZ(i, x, valleyHeight(x, z), z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLight: { value: new THREE.Color('#82c950') },
      uMid: { value: new THREE.Color('#4da743') },
      uShadow: { value: new THREE.Color('#2c7f4a') },
      uDeep: { value: new THREE.Color('#226c4c') },
      uField: { value: new THREE.Color('#bdd65a') },
      uSand: { value: new THREE.Color('#dfd0a4') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uHazeDensity: { value: 0.0011 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vN;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLight, uMid, uShadow, uDeep, uField, uSand, uHaze, uSunDir;
      uniform float uHazeDensity, uTime;
      varying vec3 vWorldPos;
      varying vec3 vN;
      ${NOISE_GLSL}
      void main() {
        vec2 p = vWorldPos.xz;
        vec3 n = normalize(vN);
        float sun = clamp(dot(n, normalize(uSunDir)) * 0.62 + 0.46, 0.0, 1.0);
        // 手绘大笔触：沿坡面拉长的椭圆色块 + 斜向水粉扫痕
        float brush = fbm3(vec2(p.x * 0.09 + p.y * 0.02, p.y * 0.18));
        float brush2 = fbm3(vec2(p.x * 0.32 - p.y * 0.11, p.y * 0.11 + 3.7));
        float blot = vnoise(vec2(p.x * 0.55 + p.y * 0.12, p.y * 0.22 + 8.0));
        float lightK = clamp(sun + (brush - 0.5) * 0.42 + (brush2 - 0.5) * 0.22, 0.0, 1.0);
        vec3 c = mix(uShadow, uMid, smoothstep(0.16, 0.5, lightK));
        c = mix(c, uLight, smoothstep(0.48, 0.86, lightK + (blot - 0.5) * 0.2));
        // 低洼与背阴处的深绿
        c = mix(c, uDeep, smoothstep(0.52, 0.78, brush2) * (1.0 - sun * 0.6) * 0.55);
        // 大片偏黄绿的草场 / 干草坡：只铺在平缓的高处与远处，给山谷一点色块层次
        float dry = fbm3(vec2(p.x * 0.013 + 3.0, p.y * 0.019 + 9.0)) * 0.68 + fbm3(vec2(p.x * 0.041, p.y * 0.052 + 2.0)) * 0.32;
        float dryK = smoothstep(0.52, 0.78, dry) * smoothstep(0.78, 0.94, n.y) * smoothstep(42.0, -30.0, p.y);
        c = mix(c, uField, dryK * 0.34 * (0.5 + 0.5 * sun));
        // 高处 / 远坡偏黄绿，受光更亮
        float high = smoothstep(8.0, 42.0, vWorldPos.y);
        c = mix(c, uLight * 1.04, high * 0.2 * sun);
        // 手绘草丝：中远景的竖向 / 斜向细笔触，让整片草坡不是光滑塑料
        float strokes = fbm3(vec2(p.x * 0.26 + p.y * 0.06, p.y * 0.72));
        c *= 0.93 + 0.14 * smoothstep(0.34, 0.66, strokes);
        float turf = vnoise(vec2(p.x * 1.9 + p.y * 0.5, p.y * 2.4 + 1.7)) * 0.58 + vnoise(vec2(p.x * 4.4 - p.y * 1.3, p.y * 3.7 + 5.0)) * 0.42;
        // 云影：大团云影慢慢从草坡上走过（和草叶、树冠的明暗一起呼吸）
        float cloudShade = cloudShadow(p, uTime);
        // 湖岸浅色沙地与水下湖床只出现在湖盆附近（谷底其它低洼草地仍是绿的）
        float ld = length((p - vec2(${LAKE.x.toFixed(1)}, ${LAKE.z.toFixed(1)})) / vec2(${LAKE.rx.toFixed(1)}, ${LAKE.rz.toFixed(1)}));
        float nearLake = 1.0 - smoothstep(0.9, 1.16, ld);
        float shore = nearLake * (1.0 - smoothstep(-0.95, -0.35, vWorldPos.y - 0.15));
        c *= mix(0.86 + 0.28 * turf, 1.0, shore);
        c = mix(c, uSand, shore * 0.78);
        c = mix(c, uDeep * 0.55, nearLake * smoothstep(-1.0, -2.2, vWorldPos.y) * 0.85);
        // 云影：压暗并略偏冷青
        c = mix(c, c * vec3(0.74, 0.84, 0.92), cloudShade * 0.72 * (1.0 - shore));
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.72);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'valley-terrain';
  return mesh;
}

/* ------------------------------------------------------------------ */
/* lake                                                                */
/* ------------------------------------------------------------------ */

function makeLake() {
  const geo = new THREE.CircleGeometry(1, 96);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uDeep: { value: new THREE.Color('#356fa4') },
      uShallow: { value: new THREE.Color('#88c7cf') },
      uSkyTop: { value: new THREE.Color('#1d6fd0') },
      uSkyMid: { value: new THREE.Color('#69b6e8') },
      uSkyHorizon: { value: new THREE.Color('#e8e2c2') },
      uCloudLit: { value: new THREE.Color('#fffdf6') },
      uMountainFar: { value: new THREE.Color('#88a3b8') },
      uSnow: { value: new THREE.Color('#fff8ef') },
      uShine: { value: new THREE.Color('#fff0d2') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uLake: { value: new THREE.Vector3(LAKE.x, 0, LAKE.z) },
      uTime: { value: 0 },
      uHazeDensity: { value: 0.0011 },
    },
    transparent: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uDeep, uShallow, uSkyTop, uSkyMid, uSkyHorizon, uCloudLit, uMountainFar, uSnow, uShine, uHaze, uSunDir, uLake;
      uniform float uTime, uHazeDensity;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        vec2 p = vWorldPos.xz;
        vec2 rel = (p - uLake.xz) / vec2(${LAKE.rx.toFixed(1)}, ${LAKE.rz.toFixed(1)});
        float r = length(rel);
        // 风皱：大中小三层波纹一起揉碎倒影
        float n1 = fbm3(vec2(p.x * 0.11 + uTime * 0.12, p.y * 0.2 - uTime * 0.17));
        float n2 = vnoise(vec2(p.x * 0.72 - uTime * 0.4, p.y * 0.52 + uTime * 0.28));
        float n3 = vnoise(vec2(p.x * 2.0 + uTime * 0.75, p.y * 1.5 - uTime * 0.55));
        float n4 = vnoise(vec2(p.x * 5.2 - uTime * 1.3, p.y * 3.9 + uTime * 0.9));
        // 水面法线（只有小幅度扰动，整体还是镜面）
        vec3 N = normalize(vec3((n2 - 0.5) * 0.2 + (n1 - 0.5) * 0.12 + (n4 - 0.5) * 0.05, 1.0, (n3 - 0.5) * 0.18 + (n1 - 0.5) * 0.08));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);
        vec3 R = reflect(-V, N);
        float ry = clamp(R.y * 1.25, 0.0, 1.0);
        // 倒映天空：地平线暖色 → 天中蓝 → 穹顶
        vec3 skyRef = mix(uSkyHorizon, uSkyMid, smoothstep(0.02, 0.36, ry));
        skyRef = mix(skyRef, uSkyTop, smoothstep(0.3, 0.85, ry));
        // 倒映北面的雪山（朝北且仰角低的反射里出现一条锯齿白带）
        float north = clamp(-R.z * 1.2, 0.0, 1.0);
        float ridge = vnoise(vec2(R.x * 5.2 + 2.1, 0.4)) * 0.6 + vnoise(vec2(R.x * 13.0, 1.7)) * 0.4;
        float mnt = north * (1.0 - smoothstep(0.08, 0.34, ry)) * smoothstep(0.3, 0.56, ridge + 0.25 * north);
        vec3 mntCol = mix(uMountainFar, uSnow, smoothstep(0.55, 0.78, ridge));
        skyRef = mix(skyRef, mntCol, mnt * 0.62);
        // 倒映云团：用拉长的 fbm 在反射方位上切出一朵朵亮云
        float ca = atan(R.x, -R.z);
        float cloud = fbm3(vec2(ca * 2.6 + uTime * 0.012, ry * 7.0 + 2.2));
        cloud = smoothstep(0.47, 0.62, cloud) * (1.0 - smoothstep(0.55, 0.95, ry)) * north;
        skyRef = mix(skyRef, uCloudLit, cloud * 0.68);
        // 湖体颜色：近岸浅青，湖心深蓝
        vec3 body = mix(uDeep, uShallow, smoothstep(0.3, 1.02, r + (n1 - 0.5) * 0.16));
        body = mix(body, uDeep * 0.82, smoothstep(0.75, 0.35, r) * 0.35);
        float k = clamp(0.38 + 0.52 * fres + (n2 - 0.5) * 0.1, 0.0, 0.94);
        vec3 col = mix(body, skyRef, k);
        // 细碎波光
        float ripple = smoothstep(0.62, 0.86, n2 * 0.6 + n3 * 0.4);
        float glint = smoothstep(0.86, 0.96, n4 * 0.55 + n3 * 0.45);
        col += uShine * ripple * 0.16;
        col += uShine * glint * 0.3;
        // 太阳高光与碎金
        vec3 hv = normalize(V + normalize(uSunDir));
        float spec = pow(max(dot(N, hv), 0.0), 180.0) * 2.2 + pow(max(dot(N, hv), 0.0), 22.0) * 0.28;
        col += uShine * spec;
        // 岸边浅水与一圈细白水线
        col = mix(col, uShallow * 1.12, (1.0 - smoothstep(0.84, 1.02, r)) * 0.34);
        float foam = smoothstep(0.86, 0.97, r + (n1 - 0.5) * 0.07) * smoothstep(1.02, 0.96, r + (n3 - 0.5) * 0.03);
        foam *= 0.55 + 0.45 * sin(uTime * 1.6 + p.x * 0.25 + p.y * 0.18);
        col = mix(col, uShine, clamp(foam, 0.0, 1.0) * 0.6);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        col = mix(col, uHaze, hz * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(LAKE.x, LAKE.y, LAKE.z);
  mesh.scale.set(LAKE.rx * 1.02, 1, LAKE.rz * 1.02);
  mesh.renderOrder = 0;
  mesh.name = 'valley-lake';
  return mesh;
}

function makeLakeShoreProps() {
  // 湖岸一圈的细节：芦苇 / 香蒲、睡莲与荷花、木栈桥、小木船、岸石。
  const group = new THREE.Group();
  group.name = 'valley-lake-shore';
  const rng = makeRng(60913);
  const pt = (a, rr) => [LAKE.x + Math.cos(a) * LAKE.rx * rr, LAKE.z + Math.sin(a) * LAKE.rz * rr];
  const yAt = (x, z) => valleyHeight(x, z);

  // ---- 芦苇 / 香蒲（实例化，随风摆） ----
  const segs = 4, bpos = [], buv = [], bidx = [];
  for (let i = 0; i <= segs; i++) {
    const y = i / segs;
    const hw = 0.5 * Math.pow(1 - y, 0.55) + 0.03;
    bpos.push(-hw, y, 0, hw, y, 0);
    buv.push(0, y, 1, y);
    if (i < segs) { const k = i * 2; bidx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3));
  bgeo.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2));
  bgeo.setIndex(bidx);
  const roots = [], sizes = [], yaws = [], phases = [], kinds = [], tones = [];
  let made = 0, guard = 0;
  const reedTarget = 1250;
  while (made < reedTarget && guard++ < 14000) {
    const a = rng() * TAU;
    const rr = rng.range(0.99, 1.11);
    const [x, z] = pt(a, rr);
    // 成片：噪声低不长
    if (vnoise2(x * 0.11 + 3.3, z * 0.11 + 8.1) < 0.44 + rng() * 0.12) continue;
    const gy = Math.max(yAt(x, z), LAKE.y - 0.25);
    roots.push(x, gy, z);
    const tall = rng() < 0.2;
    sizes.push(tall ? rng.range(0.03, 0.045) : rng.range(0.04, 0.065), tall ? rng.range(1.35, 1.95) : rng.range(0.8, 1.45));
    yaws.push(rng() * TAU);
    phases.push(rng());
    kinds.push(tall ? 1 : 0);
    tones.push(rng());
    made++;
  }
  const rgeo = new THREE.InstancedBufferGeometry();
  rgeo.index = bgeo.index;
  rgeo.setAttribute('position', bgeo.getAttribute('position'));
  rgeo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(roots), 3));
  rgeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(sizes), 2));
  rgeo.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(yaws), 1));
  rgeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(phases), 1));
  rgeo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
  rgeo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 1));
  rgeo.instanceCount = tones.length;
  const reedMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uWind: { value: 1 },
      uRoot: { value: new THREE.Color('#3f6b3c') }, uTip: { value: new THREE.Color('#c6c46c') },
      uHead: { value: new THREE.Color('#7d4d2c') }, uHaze: { value: new THREE.Color('#cfe0dc') },
      uHazeDensity: { value: 0.0011 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRoot;
      attribute vec2 aSize;
      attribute float aYaw, aPhase, aKind, aTone;
      uniform float uTime, uWind;
      varying float vH; varying float vKind; varying float vTone; varying vec3 vWorldPos;
      void main() {
        float c = cos(aYaw), s = sin(aYaw);
        float lx = position.x * aSize.x * 2.2;
        float ly = position.y * aSize.y;
        float bend = uWind * (0.55 + 0.45 * sin(uTime * 1.6 + aPhase * 6.28 + aRoot.x * 0.15)) * 0.5;
        float t = position.y;
        float sw = bend * t * t * aSize.y * 0.55;
        vec3 wp = vec3(aRoot.x + lx * c + sw, aRoot.y + ly * (1.0 - 0.06 * abs(bend) * t), aRoot.z + lx * s + sw * 0.35);
        vH = t; vKind = aKind; vTone = aTone; vWorldPos = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uRoot, uTip, uHead, uHaze;
      uniform float uHazeDensity;
      varying float vH; varying float vKind; varying float vTone; varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        vec3 c = mix(uRoot, uTip, smoothstep(0.0, 0.95, vH));
        c *= 0.85 + 0.26 * vTone;
        // 香蒲的蒲棒：顶端一小截棕色
        float head = step(0.5, vKind) * smoothstep(0.78, 0.84, vH) * smoothstep(1.0, 0.95, vH);
        c = mix(c, uHead * (0.82 + 0.3 * vTone), head);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.7);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const reeds = new THREE.Mesh(rgeo, reedMat);
  reeds.frustumCulled = false;
  reeds.renderOrder = 3;
  group.add(reeds);

  // ---- 睡莲叶 + 荷花（实例化） ----
  const padGeo = new THREE.CircleGeometry(0.52, 11);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, emissive: '#12301a', emissiveIntensity: 0.25, side: THREE.DoubleSide });
  const pads = new THREE.InstancedMesh(padGeo, padMat, 120);
  pads.frustumCulled = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const padCols = ['#3f8a4c', '#5aa35a', '#357c48', '#6cae5e', '#2f7046'];
  const skipA = 3.5, skipHalf = 0.34;
  const jettyA = Math.PI * (200 / 180);
  let pi = 0, pguard = 0;
  while (pi < 120 && pguard++ < 1400) {
    const a = rng() * TAU, rr = rng.range(0.58, 0.9);
    if (Math.abs(((a - jettyA + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > Math.PI - skipHalf) continue;
    const [x, z] = pt(a, rr);
    if (vnoise2(x * 0.17 + 1.2, z * 0.17 + 4.6) < 0.46) continue;
    const s = rng.range(0.55, 1.3);
    eu.set(0, rng() * TAU, 0); q.setFromEuler(eu);
    m4.compose(new THREE.Vector3(x, LAKE.y + 0.035 + rng() * 0.008, z), q, new THREE.Vector3(s, 1, s));
    pads.setMatrixAt(pi, m4);
    pads.setColorAt(pi, new THREE.Color(padCols[pi % padCols.length]));
    pi++;
  }
  pads.count = pi;
  pads.instanceMatrix.needsUpdate = true;
  if (pads.instanceColor) pads.instanceColor.needsUpdate = true;
  group.add(pads);
  // 荷花：粉白花瓣的小花苞
  const lotusGeo = new THREE.ConeGeometry(0.17, 0.34, 6);
  const lotusInst = new THREE.InstancedMesh(lotusGeo, new THREE.MeshStandardMaterial({ color: '#ffc3d2', roughness: 0.7, emissive: '#4a1c2a', emissiveIntensity: 0.3 }), 16);
  lotusInst.frustumCulled = false;
  for (let i = 0; i < 16; i++) {
    const [x, z] = pt(rng() * TAU, rng.range(0.6, 0.88));
    const s = rng.range(0.8, 1.3);
    m4.compose(new THREE.Vector3(x, LAKE.y + 0.16, z), q.setFromEuler(eu.set(0, rng() * TAU, 0)), new THREE.Vector3(s, s, s));
    lotusInst.setMatrixAt(i, m4);
  }
  lotusInst.instanceMatrix.needsUpdate = true;
  group.add(lotusInst);

  // ---- 木栈桥（西岸伸进湖里） ----
  const woodM = new THREE.MeshStandardMaterial({ color: '#8a6343', roughness: 0.9 });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#5c3f2b', roughness: 0.92 });
  const woodLight = new THREE.MeshStandardMaterial({ color: '#b08a62', roughness: 0.9 });
  const [sx0, sz0] = pt(jettyA, 0.97);
  const dirX = (LAKE.x - sx0), dirZ = (LAKE.z - sz0);
  const dl = Math.hypot(dirX, dirZ);
  const ux = dirX / dl, uz = dirZ / dl;
  const nx = -uz, nz = ux;
  const deckY = LAKE.y + 0.62;
  const jetty = new THREE.Group();
  const addJ = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; jetty.add(m); return m; };
  const yaw = Math.atan2(ux, uz);
  // 桥板
  for (let i = 0; i < 17; i++) {
    const f = i * 0.64 + 0.2;
    const px = sx0 + ux * f, pz = sz0 + uz * f;
    const plank = addJ(new THREE.BoxGeometry(2.35, 0.09, 0.52), i % 3 === 0 ? woodLight : woodM, px, deckY + Math.sin(i * 1.7) * 0.015, pz, yaw);
    plank.rotation.x = Math.sin(i * 2.3) * 0.015;
  }
  // 纵梁
  for (const sd of [-0.82, 0.82]) {
    const f0 = 1.5, f1 = 10.4;
    const beam = addJ(new THREE.BoxGeometry(0.18, 0.2, f1 - f0), woodDark, sx0 + ux * (f0 + f1) / 2 + nx * sd, deckY - 0.14, sz0 + uz * (f0 + f1) / 2 + nz * sd, yaw);
    void beam;
  }
  // 桥桩
  for (const f of [1.6, 4.4, 7.2, 10.0]) {
    for (const sd of [-1.02, 1.02]) {
      const px = sx0 + ux * f + nx * sd, pz = sz0 + uz * f + nz * sd;
      const post = addJ(new THREE.CylinderGeometry(0.13, 0.15, 2.1, 8), woodDark, px, deckY - 0.72, pz);
      addJ(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8), woodLight, px, deckY + 0.42, pz);
      void post;
    }
  }
  // 单侧栏杆
  for (let i = 0; i < 5; i++) {
    const f = 2.0 + i * 2.0;
    const px = sx0 + ux * f + nx * 1.02, pz = sz0 + uz * f + nz * 1.02;
    addJ(new THREE.CylinderGeometry(0.07, 0.08, 1.0, 7), woodLight, px, deckY + 0.5, pz);
  }
  const railLen = 8.4;
  const railF = 2.0 + railLen / 2;
  const rail = addJ(new THREE.BoxGeometry(0.1, 0.1, railLen), woodLight, sx0 + ux * railF + nx * 1.02, deckY + 0.98, sz0 + uz * railF + nz * 1.02, yaw);
  const rail2 = addJ(new THREE.BoxGeometry(0.08, 0.08, railLen), woodM, sx0 + ux * railF + nx * 1.02, deckY + 0.55, sz0 + uz * railF + nz * 1.02, yaw);
  void rail; void rail2;
  group.add(jetty);

  // ---- 系在栈桥尽头的小木船 ----
  {
    const boat = new THREE.Group();
    const endF = 9.3;
    const bx = sx0 + ux * endF - nx * 1.9, bz = sz0 + uz * endF - nz * 1.9;
    boat.position.set(bx, LAKE.y + 0.12, bz);
    boat.rotation.y = yaw + 0.14;
    const hullMat = new THREE.MeshStandardMaterial({ color: '#9a643f', roughness: 0.85, emissive: '#2c1a0f', emissiveIntensity: 0.2 });
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 2.7, 4, 10), hullMat);
    hull.rotation.x = Math.PI / 2;
    hull.scale.set(1.0, 1.0, 0.62);
    boat.add(hull);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 6, 16), woodLight);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1, 2.9, 1);
    rim.position.y = 0.3;
    boat.add(rim);
    const seat1 = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.07, 0.28), woodLight);
    seat1.position.set(0, 0.26, 0.6); boat.add(seat1);
    const seat2 = seat1.clone(); seat2.position.z = -0.55; boat.add(seat2);
    const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 6), woodLight);
    oar.rotation.set(0.1, 0.3, Math.PI / 2 - 0.15);
    oar.position.set(0.22, 0.36, 0.1);
    boat.add(oar);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 2.4, 7), woodDark);
    mast.position.set(0, 1.55, -0.65); boat.add(mast);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 5), new THREE.MeshStandardMaterial({ color: '#d9c59c', roughness: 0.9 }));
    rope.position.set(0.62, 0.55, -0.5); rope.rotation.z = 1.0;
    boat.add(rope);
    group.add(boat);
  }

  // ---- 岸石 ----
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 46);
  rocks.frustumCulled = false;
  const rockCols = ['#b9b4a6', '#cfc8b8', '#9ea39c', '#c2b6a0', '#aeb0ad'];
  for (let i = 0; i < 46; i++) {
    const a = rng() * TAU, rr = rng.range(0.97, 1.1);
    const [x, z] = pt(a, rr);
    const gy = Math.max(yAt(x, z), LAKE.y - 0.2);
    const s = rng.range(0.24, 0.95) * (rng() < 0.2 ? 1.5 : 1);
    eu.set(rng() * 0.5, rng() * TAU, rng() * 0.4); q.setFromEuler(eu);
    m4.compose(new THREE.Vector3(x, gy + s * 0.2, z), q, new THREE.Vector3(s * rng.range(0.9, 1.4), s * 0.58, s * rng.range(0.8, 1.2)));
    rocks.setMatrixAt(i, m4);
    rocks.setColorAt(i, new THREE.Color(rockCols[i % rockCols.length]));
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  group.add(rocks);

  return { group, reedMat, reeds: riesInfo(tones.length), pads: pi };
  function riesInfo(n) { return n; }
}

/* ------------------------------------------------------------------ */
/* winding dirt path                                                   */
/* ------------------------------------------------------------------ */

function makePath(curve, pathInfo) {
  const segs = 280;
  const pos = [], uv = [], idx = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    const nx = -t.z, nz = t.x;
    const nl = Math.hypot(nx, nz) || 1;
    const width = 1.12 + 0.26 * Math.sin(u * 26.0 + 0.6) + 0.14 * Math.sin(u * 63.0 + 2.1);
    for (const side of [-1, 1]) {
      const x = p.x + (nx / nl) * width * side;
      const z = p.z + (nz / nl) * width * side;
      pos.push(x, valleyHeight(x, z) + 0.07, z);
    }
    uv.push(0, u * 52, 1, u * 52);
    if (i < segs) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uLight: { value: new THREE.Color('#f0dfba') },
      uDark: { value: new THREE.Color('#cdb78c') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uTime: { value: 0 },
      uHazeDensity: { value: 0.00145 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec2 vPathUv;
      void main() {
        vPathUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vUv = vec2(uv.x, uv.y);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLight, uDark, uHaze;
      uniform float uTime, uHazeDensity;
      varying vec3 vWorldPos;
      varying vec2 vPathUv;
      ${NOISE_GLSL}
      void main() {
        float edge = abs(vPathUv.x * 2.0 - 1.0);
        float n = fbm3(vWorldPos.xz * 0.55 + vec2(uTime * 0.015, 0.0));
        float n2 = vnoise(vWorldPos.xz * 2.4);
        vec3 c = mix(uDark, uLight, smoothstep(0.2, 0.82, n * 0.65 + n2 * 0.35));
        // 车辙与碎石
        c = mix(c, uDark * 0.92, smoothstep(0.62, 0.85, vnoise(vWorldPos.xz * 4.5)) * 0.4);
        float alpha = 1.0 - smoothstep(0.72, 1.0, edge + (n2 - 0.5) * 0.16);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.68);
        gl_FragColor = vec4(c, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* grass sea                                                           */
/* ------------------------------------------------------------------ */

function makeBladeGeometry() {
  const segs = 5;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const y = i / segs;
    // 草叶下宽上尖，收尖更柔和，不再是一根根宽竹片
    const hw = 0.5 * Math.pow(1 - y, 0.78) + 0.012;
    pos.push(-hw, y, 0, hw, y, 0);
    uv.push(0, y, 1, y);
    if (i < segs) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function makeGrass(curve, pathInfo) {
  const base = makeBladeGeometry();
  const rng = makeRng(55119);
  const roots = [], sizes = [], yaws = [], phases = [], tints = [], kinds = [];
  const pathPts = pathInfo.pts;
  const nearPathDist = (x, z) => {
    let best = 1e9;
    for (let i = 0; i < pathPts.length; i++) {
      const dx = x - pathPts[i][0], dz = z - pathPts[i][1];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  const LAKE_LIM = 1.07;
  const tryAdd = (x, z, height, width, kind = 0) => {
    const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    if (ld < LAKE_LIM) return false;
    const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
    if (vd < 0.9) return false;
    const wd = Math.hypot(x - WINDMILL.x, z - WINDMILL.z);
    if (wd < 9) return false;
    if (nearPathDist(x, z) < 0.94) return false;
    const y = valleyHeight(x, z);
    if (y > 42) return false;
    roots.push(x, y + 0.01, z);
    sizes.push(width, height);
    yaws.push(rng() * TAU);
    phases.push(rng());
    tints.push(rng());
    kinds.push(kind);
    return true;
  };

  // 一簇一簇的草：先抽簇心，再在旁边长 8~12 根。
  // 权重：谷底主体 / 第二章低机位前景 / 小路与旅人走廊 / 四周山坡；近景密、远景疏，铺成一整片草海
  const zones = [
    { w: 0.30, x0: -58, x1: 74, z0: -122, z1: 88 },
    { w: 0.26, x0: 6, x1: 56, z0: 2, z1: 62 },
    { w: 0.18, x0: -50, x1: 36, z0: -112, z1: 34 },
    { w: 0.26, x0: -108, x1: 122, z0: -140, z1: 118 },
  ];
  let made = 0;
  let guard = 0;
  const target = 150000;
  while (made < target && guard++ < 62000) {
    let pick = rng(), zi = 0;
    while (zi < zones.length - 1 && pick > zones[zi].w) { pick -= zones[zi].w; zi++; }
    const zn = zones[zi];
    const cx = rng.range(zn.x0, zn.x1);
    const cz = rng.range(zn.z0, zn.z1);
    const tallPatch = 1 + 0.26 * (vnoise2(cx * 0.05 + 2.1, cz * 0.05 + 4.2) - 0.35);
    const n = rng.int(8, 13);
    const near = zi === 1 || zi === 2;
    for (let k = 0; k < n && made < target; k++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 0.36;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const h = clamp(rng.range(0.42, 0.86) * tallPatch * (near ? 1.04 : 0.98), 0.3, 1.04);
      if (tryAdd(x, z, h, rng.range(0.034, 0.062))) made++;
    }
  }
  // 高草 / 草穗：小路两侧、湖岸一圈和草甸里几片高草丛，给草海一点高低层次
  let tall = 0, tally = 0;
  while (tall < 5200 && tally++ < 26000) {
    const mode = rng();
    let x, z;
    if (mode < 0.36) {
      // 湖岸
      const a = rng() * TAU, rr = rng.range(1.02, 1.16);
      x = LAKE.x + Math.cos(a) * LAKE.rx * rr;
      z = LAKE.z + Math.sin(a) * LAKE.rz * rr;
    } else if (mode < 0.68) {
      // 小路两侧 0.95~1.9m
      const pt = pathPts[rng.int(0, pathPts.length - 1)];
      const a = rng() * TAU, r = rng.range(0.95, 1.95);
      x = pt[0] + Math.cos(a) * r;
      z = pt[1] + Math.sin(a) * r;
    } else {
      // 草甸里的高草丛（成片）
      x = rng.range(-70, 86); z = rng.range(-128, 104);
      if (vnoise2(x * 0.06 + 7.3, z * 0.06 + 2.9) < 0.58) continue;
    }
    const h = rng.range(0.9, 1.42);
    if (tryAdd(x, z, h, rng.range(0.022, 0.036), 1)) tall++;
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(roots), 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(sizes), 2));
  geo.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(yaws), 1));
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(phases), 1));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(tints), 1));
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
  geo.instanceCount = tints.length;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 1 },
      uRoot: { value: new THREE.Color('#246c38') },
      uBase: { value: new THREE.Color('#4fae40') },
      uTip: { value: new THREE.Color('#b4e658') },
      uLight: { value: new THREE.Color('#e0f38a') },
      uStraw: { value: new THREE.Color('#e9e2a8') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uHazeDensity: { value: 0.0011 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRoot;
      attribute vec2 aSize;
      attribute float aYaw;
      attribute float aPhase;
      attribute float aTint;
      attribute float aKind;
      uniform float uTime, uWind;
      varying float vH;
      varying float vTint;
      varying float vWave;
      varying float vKind;
      varying float vCloud;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        float c = cos(aYaw), s = sin(aYaw);
        // 远处把草叶加宽一点，既保持覆盖度又缓解细碎闪烁（草色仍由近处密度主导）
        float camDist = length(cameraPosition.xz - aRoot.xz);
        float widen = 1.0 + smoothstep(26.0, 130.0, camDist) * 0.9;
        float lx = position.x * aSize.x * widen;
        float ly = position.y * aSize.y;
        vec2 bp = vec2(lx * c, lx * s);
        float wx = aRoot.x, wz = aRoot.z;
        // 三组行波：大浪从远山往近处推，小浪让草尖各自打颤
        float w1 = sin(wx * 0.19 + wz * 0.08 - uTime * 1.9 + aPhase * 6.283) * 0.5 + 0.5;
        float w2 = sin(wx * 0.055 - wz * 0.03 - uTime * 0.8 + 1.4) * 0.5 + 0.5;
        float w3 = sin(wx * 0.57 + wz * 0.36 - uTime * 3.7 + aPhase * 4.0) * 0.5 + 0.5;
        float gust = clamp(w2 * 0.56 + w1 * 0.44, 0.0, 1.0);
        float bend = uWind * (0.13 + 0.87 * gust) * (0.8 + 0.2 * w3) * (1.0 + aKind * 0.35);
        float t = position.y;
        float bendX = bend * t * t * aSize.y * 0.86;
        float cross = sin(w3 * 6.283 + aPhase * 5.0) * 0.11 * bend * t * aSize.y;
        vec3 wp = vec3(
          wx + bp.x + bendX + cross * 0.45,
          aRoot.y + ly * (1.0 - 0.17 * bend * t),
          wz + bp.y + bendX * 0.38 + cross
        );
        vH = t;
        vTint = aTint;
        vWave = gust;
        vKind = aKind;
        vCloud = cloudShadow(wxz, uTime);
        vWorldPos = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `.replace('wxz', 'vec2(wx, wz)'),
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uRoot, uBase, uTip, uLight, uStraw, uHaze;
      uniform float uHazeDensity;
      varying float vH;
      varying float vTint;
      varying float vWave;
      varying float vKind;
      varying float vCloud;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        // 根部深、叶身亮、叶尖偏黄绿；每根草的颜色略有冷暖差异
        vec3 c = mix(uRoot, uBase, smoothstep(0.0, 0.44, vH));
        c = mix(c, uTip, smoothstep(0.36, 0.96, vH));
        c = mix(c, uTip * 1.06, (vTint - 0.5) * 0.28 * smoothstep(0.2, 0.9, vH));
        // 风过时草尖翻出亮面
        float sun = smoothstep(0.28, 0.94, vWave) * vH * (0.35 + 0.65 * vTint);
        c = mix(c, uLight, sun * 0.38);
        // 草穗 / 高草：上半段混进淡麦色，最尖处发白
        c = mix(c, uStraw, smoothstep(0.34, 0.95, vH) * vKind * 0.6);
        c = mix(c, vec3(1.0, 0.98, 0.86), smoothstep(0.86, 1.0, vH) * vKind * 0.45);
        c *= 0.88 + 0.22 * vTint;
        c *= 0.76 + 0.24 * smoothstep(0.0, 0.32, vH);
        // 云影
        c *= 1.0 - vCloud * 0.24;
        // 远处融进天光
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.86);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = 'valley-grass-sea';
  return { mesh, mat, count: tints.length, tall };
}

/* ------------------------------------------------------------------ */
/* wildflowers (clustered point sprites in four species)               */
/* ------------------------------------------------------------------ */

function flowerTexture(kind) {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    const petal = (angle, len, wid, fill, shade) => {
      ctx.save();
      ctx.rotate(angle);
      const g = ctx.createLinearGradient(0, -len * 0.2, 0, -len);
      g.addColorStop(0, fill);
      g.addColorStop(1, shade);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -len * 0.62, wid, len * 0.46, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    };
    const center = (r, fill, inner) => {
      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
      g.addColorStop(0, inner);
      g.addColorStop(1, fill);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
    };
    if (kind === 'daisy') {
      for (let i = 0; i < 12; i++) petal((i / 12) * TAU, 27, 5.6, '#ffffff', '#e7ecf4');
      for (let i = 0; i < 9; i++) petal((i / 9) * TAU + 0.3, 18, 4.2, '#fffdf6', '#f0eee4');
      center(6.6, '#f2b024', '#ffe27a');
    } else if (kind === 'buttercup') {
      for (let i = 0; i < 5; i++) petal((i / 5) * TAU, 22, 7.6, '#ffd94a', '#f2a81c');
      for (let i = 0; i < 5; i++) petal((i / 5) * TAU + 0.6, 15, 5.6, '#ffe97a', '#f7bd2e');
      center(5.2, '#e88a12', '#ffcf4a');
    } else if (kind === 'clover') {
      for (let i = 0; i < 9; i++) petal((i / 9) * TAU, 21, 6.2, '#ffb7d2', '#e784ae');
      for (let i = 0; i < 6; i++) petal((i / 6) * TAU + 0.4, 14, 4.6, '#ffd4e4', '#f2a3c2');
      center(5.4, '#e56c9c', '#ffe1ec');
    } else {
      for (let i = 0; i < 8; i++) petal((i / 8) * TAU, 24, 5.0, '#9fc8ff', '#6688e0');
      for (let i = 0; i < 6; i++) petal((i / 6) * TAU + 0.5, 15, 3.8, '#c3ddff', '#8aa8f0');
      center(4.8, '#5a66c9', '#d9e6ff');
    }
  }, { wrap: false, anisotropy: 2 });
}

function makeFlowers(curve, pathInfo) {
  const pathPts = pathInfo.pts;
  const nearPath = (x, z, lim) => {
    let best = 1e9;
    for (let i = 0; i < pathPts.length; i += 2) {
      const dx = x - pathPts[i][0], dz = z - pathPts[i][1];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return best < lim * lim;
  };
  const species = [
    { kind: 'daisy', count: 5600, size: 0.27, seed: 811, freq: 0.034, thresh: 0.5, drift: 0.5, tint: ['#ffffff', '#fff7df', '#f4f7ff'] },
    { kind: 'buttercup', count: 1700, size: 0.22, seed: 822, freq: 0.042, thresh: 0.56, drift: 0.6, tint: ['#ffe06a', '#ffd04a', '#fff09a'] },
    { kind: 'clover', count: 1500, size: 0.23, seed: 833, freq: 0.046, thresh: 0.57, drift: 0.65, tint: ['#ffc2da', '#ff9fc4', '#ffe0ec'] },
    { kind: 'cornflower', count: 700, size: 0.22, seed: 844, freq: 0.05, thresh: 0.6, drift: 0.7, tint: ['#b4d4ff', '#94b8ff', '#d9e8ff'] },
  ];
  const group = new THREE.Group();
  group.name = 'valley-wildflowers';
  const total = { daisy: 0, buttercup: 0, clover: 0, cornflower: 0 };
  for (const sp of species) {
    const rng = makeRng(sp.seed);
    const pos = [], col = [];
    let made = 0, guard = 0;
    while (made < sp.count && guard++ < sp.count * 24) {
      // 前景草甸（第二、五、六章镜头附近）占一半，其余撒向整片山谷
      let x, z;
      if (rng() < 0.52) {
        x = rng.range(-46, 64); z = rng.range(-106, 84);
      } else {
        x = rng.range(-100, 112); z = rng.range(-132, 108);
      }
      // 成片开：用低频噪声圈出花丛，花丛外只留零星几朵
      const drift = vnoise2(x * sp.freq + sp.seed * 0.37, z * sp.freq + sp.seed * 0.19) * 0.7
        + vnoise2(x * sp.freq * 2.7 + 3.1, z * sp.freq * 2.7 + 8.4) * 0.3;
      if (drift < sp.thresh - 0.06 + rng() * 0.16) continue;
      const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
      if (ld < 1.05) continue;
      const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
      if (vd < 0.94) continue;
      if (nearPath(x, z, 1.05)) continue;
      if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 10) continue;
      const y = valleyHeight(x, z);
      if (y > 34) continue;
      // 花丛中心高、边缘低一点；每朵再随机一点，像长在草叶中
      const bloom = 0.34 + 0.32 * Math.min(1, drift * 1.15) + rng.range(-0.08, 0.16);
      pos.push(x, y + bloom, z);
      const c = new THREE.Color(sp.tint[rng.int(0, sp.tint.length - 1)]);
      const k = rng.range(0.88, 1.04);
      col.push(c.r * k, c.g * k, c.b * k);
      made++;
    }
    total[sp.kind] = made;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      map: flowerTexture(sp.kind), size: sp.size, sizeAttenuation: true, vertexColors: true,
      transparent: true, alphaTest: 0.24, depthWrite: false, opacity: 0.97,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    group.add(points);
  }
  return { group, counts: total, total: total.daisy + total.buttercup + total.clover + total.cornflower };
}

/* ------------------------------------------------------------------ */
/* ball-cluster trees                                                  */
/* ------------------------------------------------------------------ */

function makeTrees(pathInfo) {
  const rng = makeRng(3341);
  const trees = [];
  const shrubs = [];
  const addTree = (x, z, s, opts = {}) => {
    const y = valleyHeight(x, z);
    trees.push({ x, y, z, s, tint: opts.tint ?? rng(), kind: opts.kind || 'broad', seed: opts.seed ?? Math.floor(rng() * 100000) });
  };
  const addShrub = (x, z, s, tint = null) => {
    const y = valleyHeight(x, z);
    shrubs.push({ x, y, z, s, tint: tint ?? rng(), seed: Math.floor(rng() * 100000) });
  };
  // 近景：左前方的大树与路边树（成丛，不再东一棵西一棵）
  addTree(-36, 10, 2.3, { tint: 0.6 });
  addTree(-47, 4, 1.8, { tint: 0.36 });
  addTree(-55, 13, 1.45, { tint: 0.5 });
  addTree(-43, 20, 1.35, { tint: 0.64 });
  addTree(-29, 25, 1.35, { tint: 0.72 });
  addTree(42, 40, 1.25, { tint: 0.46 });
  addTree(50, 31, 1.55, { tint: 0.58 });
  addTree(37, -16, 1.2, { tint: 0.66 });
  addTree(46, -24, 1.45, { tint: 0.5 });
  addTree(57, -13, 1.5, { tint: 0.44 });
  addTree(-38, -34, 1.55, { tint: 0.58 });
  addTree(-46, -44, 1.25, { tint: 0.48 });
  addTree(-56, -56, 1.8, { tint: 0.42 });
  addTree(-45, -66, 1.4, { tint: 0.6 });
  addTree(-52, -82, 1.45, { tint: 0.68 });
  addTree(-22, -45, 1.25, { tint: 0.52 });
  addTree(-30, -72, 1.3, { tint: 0.56 });
  // 两棵细高的杨树 / 柏树：放在远处天际线上做竖向变化
  addTree(-120, -92, 1.15, { kind: 'slim', tint: 0.5 });
  addTree(-127, -84, 0.95, { kind: 'slim', tint: 0.6 });
  addTree(146, -92, 1.2, { kind: 'slim', tint: 0.54 });
  addTree(152, -84, 1.0, { kind: 'slim', tint: 0.44 });
  addTree(-70, -30, 1.05, { kind: 'slim', tint: 0.52 });
  // 村边树：围着村子种成几丛
  for (const [dx, dz, s] of [
    [-42, 8, 1.55], [-31, 14, 1.7], [-16, 17, 1.35], [8, 17, 1.55], [24, 13, 1.5], [36, 6, 1.7], [43, -8, 1.3],
    [-36, -20, 1.5], [-48, -8, 1.25], [30, 24, 1.45], [-20, -24, 1.3], [4, -26, 1.25], [-58, -22, 1.4],
    [-72, -176, 1.5], [-28, -180, 1.45], [14, -176, 1.35], [-110, -182, 1.55], [-140, -168, 1.4], [-100, -186, 1.3],
  ]) addTree(VILLAGE.x + dx, VILLAGE.z + dz, s);
  // 湖岸树
  for (const [a, s] of [[-118, 1.6], [-78, 1.35], [-42, 1.5], [-8, 1.35], [34, 1.5], [76, 1.7], [112, 1.45], [150, 1.6], [186, 1.4], [222, 1.5]]) {
    const rad = (a * Math.PI) / 180;
    addTree(LAKE.x + Math.cos(rad) * LAKE.rx * 1.34, LAKE.z + Math.sin(rad) * LAKE.rz * 1.44, s);
  }
  // 风车丘与零散树
  addTree(66, -126, 1.7, { tint: 0.55 });
  addTree(124, -152, 1.55, { tint: 0.48 });
  addTree(118, -116, 1.3, { tint: 0.6 });
  addTree(74, -166, 1.5, { tint: 0.52 });
  addTree(124, -128, 1.35, { tint: 0.56 });
  // 中远景的树丛：成组撒在草甸与山坡上
  const groves = [
    [88, 14, 3, 8], [112, -6, 2, 7], [134, -38, 3, 9], [162, -72, 2, 8], [-96, 18, 3, 8], [-124, -14, 2, 8],
    [-150, -46, 3, 9], [-118, -70, 2, 8], [56, -112, 2, 7], [-88, -194, 3, 8], [92, -196, 3, 8],
    [-190, -122, 3, 9], [188, -138, 2, 8], [-208, -184, 2, 9], [232, -92, 2, 8],
  ];
  for (const [gx, gz, n, spread] of groves) {
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * spread;
      const x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r * 0.8;
      if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.28) continue;
      if (Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz) < 1.2) continue;
      if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 28) continue;
      addTree(x, z, rng.range(1.2, 1.9));
    }
  }
  // 远处林带（山坡与北面）
  let placed = 0, guard = 0;
  while (placed < 180 && guard++ < 2400) {
    const x = rng.range(-250, 255), z = rng.range(-310, 20);
    const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
    if (vd < 1.3) continue;
    const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    if (ld < 1.3) continue;
    if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 30) continue;
    const far = Math.abs(x) > 95 || z < -172;
    if (!far && rng.chance(0.7)) continue;
    // 成片才长
    if (vnoise2(x * 0.05 + 4.2, z * 0.05 + 1.7) < 0.46) continue;
    const y = valleyHeight(x, z);
    if (y > 46) continue;
    addTree(x, z, rng.range(1.2, 2.2) * (far ? 1.05 : 0.9));
    placed++;
  }
  // 灌木丛：小路边、湖岸、村口与草甸里一丛一丛的圆灌木
  for (let i = 0; i < 150; i++) {
    let x, z;
    const mode = rng();
    if (mode < 0.34) {
      const a = rng() * TAU, rr = rng.range(1.06, 1.2);
      x = LAKE.x + Math.cos(a) * LAKE.rx * rr;
      z = LAKE.z + Math.sin(a) * LAKE.rz * rr;
    } else if (mode < 0.62) {
      const pt = pathInfo.pts[rng.int(0, pathInfo.pts.length - 1)];
      const a = rng() * TAU, r = rng.range(2.6, 6.5);
      x = pt[0] + Math.cos(a) * r;
      z = pt[1] + Math.sin(a) * r;
    } else {
      x = rng.range(-120, 130); z = rng.range(-170, 100);
      if (vnoise2(x * 0.055 + 9.1, z * 0.055 + 2.3) < 0.56) continue;
    }
    // 终章镜头与旅人前景（小路 z 4~34 一带）不放灌木，免得挡住人物和村庄
    if (x > -16 && x < 17 && z > 2 && z < 38) continue;
    const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
    const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    if (vd < 0.9 || ld < 0.98) continue;
    addShrub(x, z, rng.range(0.42, 0.78));
  }

  // 树干 InstancedMesh（带一点根部外扩）
  const trunkGeo = new THREE.CylinderGeometry(0.68, 1.02, 1, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a563d', roughness: 0.95 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunks.frustumCulled = false;
  trunks.name = 'valley-trunks';
  const m4 = new THREE.Matrix4();
  const q0 = new THREE.Quaternion();
  const hubList = [];

  // 树冠球团：每棵树由十几颗大小不一的球团堆成蓬松的一团云；每颗球带树心 aHub，
  // 法线往树心方向混合 → 整个树冠像一整个大球团一样明暗干净（参考片的「球团中心法线」）
  const centers = [], scales = [], tones = [], hubs = [];
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    const s = tr.s * (tr.kind === 'slim' ? 0.86 : 0.64);
    const th = (tr.kind === 'slim' ? 3.6 : 2.9) * s;
    m4.compose(new THREE.Vector3(tr.x, tr.y + th / 2 - 0.1, tr.z), q0, new THREE.Vector3(0.4 * s, th, 0.4 * s));
    trunks.setMatrixAt(i, m4);
    const r = makeRng(tr.seed + 17);
    const far = Math.abs(tr.x) > 140 || tr.z < -190;
    if (tr.kind === 'slim') {
      const hub = new THREE.Vector3(tr.x, tr.y + 5.6 * s, tr.z);
      for (let k = 0; k < 7; k++) {
        const f = k / 6;
        const rad = (1.0 - 0.38 * f) * s * r.range(0.92, 1.08);
        centers.push(tr.x + r.range(-0.22, 0.22) * s, tr.y + (2.1 + 6.4 * f) * s, tr.z + r.range(-0.22, 0.22) * s);
        scales.push(rad, rad * 1.12, rad);
        tones.push(clamp(tr.tint + (r() - 0.5) * 0.16, 0, 1));
        hubs.push(hub.x, hub.y, hub.z);
      }
      continue;
    }
    // 阔叶树：中心大团 + 底圈 + 中圈 + 顶团 + 垂边
    const cy = 4.35 * s;
    const hub = [tr.x, tr.y + cy, tr.z];
    const put = (ox, oy, oz, sx, sy, sz) => {
      centers.push(tr.x + ox, tr.y + oy, tr.z + oz);
      scales.push(sx, sy, sz);
      tones.push(clamp(tr.tint + (r() - 0.5) * 0.2, 0, 1));
      hubs.push(hub[0], hub[1], hub[2]);
    };
    put(r.range(-0.2, 0.2) * s, cy, r.range(-0.2, 0.2) * s, 2.15 * s, 1.75 * s, 2.15 * s);
    const lowN = far ? 3 : 4;
    for (let k = 0; k < lowN; k++) {
      const a = (k / lowN) * TAU + r() * 0.8;
      const rr = r.range(1.45, 1.75) * s;
      const sc = r.range(1.5, 1.82) * s;
      put(Math.cos(a) * rr, (3.45 + r.range(-0.15, 0.2)) * s, Math.sin(a) * rr, sc, sc * r.range(0.78, 0.92), sc);
    }
    const midN = far ? 2 : 4;
    for (let k = 0; k < midN; k++) {
      const a = (k / midN) * TAU + 0.7 + r() * 0.7;
      const rr = r.range(0.85, 1.2) * s;
      const sc = r.range(1.35, 1.68) * s;
      put(Math.cos(a) * rr, (4.75 + r.range(-0.2, 0.3)) * s, Math.sin(a) * rr, sc, sc * r.range(0.82, 0.96), sc);
    }
    // 顶团
    const topN = far ? 1 : 2;
    for (let k = 0; k < topN; k++) {
      const a = k * 2.1 + r();
      const rr = r.range(0.15, 0.6) * s;
      const sc = r.range(1.08, 1.4) * s;
      put(Math.cos(a) * rr, (5.55 + k * 0.25 + r.range(-0.1, 0.15)) * s, Math.sin(a) * rr, sc, sc * r.range(0.86, 1.0), sc);
    }
    // 垂边小团（让轮廓不那么规整）
    if (!far) {
      for (let k = 0; k < 2; k++) {
        const a = r() * TAU;
        const rr = r.range(1.7, 2.0) * s;
        const sc = r.range(0.95, 1.2) * s;
        put(Math.cos(a) * rr, (3.05 + r.range(-0.1, 0.2)) * s, Math.sin(a) * rr, sc, sc * 0.86, sc);
      }
    }
  }
  // 灌木球团：不带树干，直接贴着地面
  for (const sh of shrubs) {
    const r = makeRng(sh.seed + 7);
    const n = 2 + (r() < 0.45 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + r() * 0.8;
      const rr = k === 0 ? 0 : sh.s * r.range(0.5, 0.85);
      const sc = sh.s * (k === 0 ? r.range(0.95, 1.1) : r.range(0.6, 0.85));
      centers.push(sh.x + Math.cos(a) * rr, sh.y + sc * 0.5, sh.z + Math.sin(a) * rr);
      scales.push(sc * 1.12, sc * 0.82, sc * 1.12);
      tones.push(clamp(sh.tint + (r() - 0.5) * 0.2, 0, 1));
      hubs.push(sh.x, sh.y + sc * 0.45, sh.z);
    }
  }
  trunks.instanceMatrix.needsUpdate = true;
  trunks.castShadow = false;
  trunks.receiveShadow = false;

  const base = new THREE.SphereGeometry(1, 16, 11);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(centers), 3));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(new Float32Array(scales), 3));
  geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 1));
  geo.setAttribute('aHub', new THREE.InstancedBufferAttribute(new Float32Array(hubs), 3));
  geo.instanceCount = tones.length;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLit: { value: new THREE.Color('#a5d85f') },
      uMid: { value: new THREE.Color('#469a4a') },
      uShadow: { value: new THREE.Color('#1f6545') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uSunDir: { value: new THREE.Vector3(-0.52, 0.52, 0.42).normalize() },
      uHazeDensity: { value: 0.0011 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute vec3 aScale;
      attribute float aTone;
      attribute vec3 aHub;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vHubDir;
      varying vec3 vWorldPos;
      varying float vTone;
      varying float vCloud;
      ${NOISE_GLSL}
      void main() {
        vec3 p = position;
        // 树冠随风轻摇：整团一起摆，越高摆得越明显
        float sway = sin(uTime * 0.85 + aCenter.x * 0.045 + aCenter.z * 0.032) * 0.11 + sin(uTime * 1.7 + aCenter.x * 0.09) * 0.035;
        float hFac = smoothstep(aHub.y - 3.4, aHub.y + 2.2, aCenter.y);
        vec3 c = aCenter + vec3(sway * (0.5 + hFac), 0.0, sway * 0.35 * (0.5 + hFac));
        vec3 wp = c + p * aScale;
        vN = normalize(p / (aScale + 0.0001));
        vHubDir = normalize(wp - aHub + vec3(0.0, 0.001, 0.0));
        vWorldPos = wp;
        vTone = aTone;
        vCloud = cloudShadow(wp.xz, uTime);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLit, uMid, uShadow, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vHubDir;
      varying vec3 vWorldPos;
      varying float vTone;
      varying float vCloud;
      ${NOISE_GLSL}
      void main() {
        // 球团中心法线：球面法线 + 树心方向，明暗按整个树冠来走（亮面偏黄、暗面偏青）
        vec3 nl = normalize(vN);
        vec3 nh = normalize(vHubDir);
        vec3 n = normalize(mix(nl, nh, 0.52));
        vec3 sdir = normalize(uSunDir + vec3(0.06, 0.45, 0.1));
        float ndl = dot(n, sdir);
        float lump = (vnoise(vWorldPos.xz * 0.8 + vWorldPos.y * 0.55) - 0.5) * 0.26;
        float lit = ndl * 0.54 + n.y * 0.28 + 0.28 + lump + (vTone - 0.5) * 0.16;
        float b1 = smoothstep(0.24, 0.34, lit);
        float b2 = smoothstep(0.46, 0.54, lit);
        float b3 = smoothstep(0.66, 0.74, lit);
        vec3 c = mix(uShadow, uMid, b1);
        c = mix(c, uMid * 1.08, b2 * 0.62);
        c = mix(c, uLit, b3 * 0.9);
        // 顶部受光
        c = mix(c, uLit, smoothstep(0.45, 0.92, nh.y) * 0.18);
        // 迎光边缘的浅黄绿轮廓光
        vec3 vdir = normalize(cameraPosition - vWorldPos);
        float rim = pow(1.0 - max(dot(n, vdir), 0.0), 2.6) * smoothstep(0.05, 0.8, ndl);
        c = mix(c, uLit * 1.06, rim * 0.22);
        c *= 0.92 + 0.16 * vTone;
        c *= 1.0 - vCloud * 0.2;
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.66);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.name = 'valley-tree-canopies';
  return { trunks, mesh, mat, count: trees.length, bushes: shrubs.length, puffs: tones.length / 3 };
}

/* ------------------------------------------------------------------ */
/* village + church                                                    */
/* ------------------------------------------------------------------ */

function gableRoofGeometry(houses, yBase) {
  // 人字形橘瓦屋顶：沿坡面分四排瓦、沿屋脊分列，每片瓦有轻微的色差与上下明暗；
  // 屋脊压一条深色脊瓦，屋檐加一圈浅色封檐板，比原来的两块三角形精致得多。
  const pos = [], col = [];
  const wallCol = new THREE.Color('#e9dcc0');
  const roofCols = [new THREE.Color('#dd6a3c'), new THREE.Color('#e9814c'), new THREE.Color('#cf5d36'), new THREE.Color('#e58a55'), new THREE.Color('#d8744a')];
  const tri = (a, b, c, color) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
  };
  const quad = (a, b, c, d, color) => { tri(a, b, c, color); tri(a, c, d, color); };
  for (let hi = 0; hi < houses.length; hi++) {
    const h = houses[hi];
    const w = h.w / 2 + 0.26, d = h.d / 2 + 0.34, rh = h.roofH;
    const ry = h.ry || 0;
    const baseY = h.baseY !== undefined ? h.baseY : yBase;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const y = baseY + h.h;
    const T = (lx, ly, lz) => [h.x + lx * cs + lz * sn, y + ly, h.z - lx * sn + lz * cs];
    const rc = roofCols[(hi + (h.seed || 0)) % roofCols.length];
    const rcDark = rc.clone().multiplyScalar(0.8);
    const rcLight = rc.clone().lerp(new THREE.Color('#ffd9a8'), 0.22);
    const rows = 4, cols = Math.max(4, Math.round(h.w / 1.15));
    const colTints = [];
    for (let cI = 0; cI <= cols; cI++) colTints.push(0.9 + 0.2 * hash2(hi * 17.3 + cI * 3.1, h.x * 0.11 + cI));
    // 前后坡
    for (const side of [-1, 1]) {
      const zEave = side * d, zRidge = 0;
      for (let r = 0; r < rows; r++) {
        const f0 = r / rows, f1 = (r + 1) / rows;
        const y0 = f0 * rh, y1 = f1 * rh;
        const z0 = zEave * (1 - f0) + zRidge * f0;
        const z1 = zEave * (1 - f1) + zRidge * f1;
        const shade = side < 0 ? 0.82 : 1.0;
        for (let cI = 0; cI < cols; cI++) {
          const x0 = -w + (cI / cols) * 2 * w, x1 = -w + ((cI + 1) / cols) * 2 * w;
          const a = T(x0, y0, z0), b = T(x1, y0, z0), c = T(x1, y1, z1), dd = T(x0, y1, z1);
          const tint = colTints[cI] * (0.94 + 0.12 * hash2(hi * 3.7 + r, cI * 2.3 + side));
          const color = rc.clone().multiplyScalar(shade * tint * (0.92 + 0.1 * (1 - f0)));
          color.r = Math.min(1, color.r * 1.04);
          if (side > 0) quad(a, b, c, dd, color); else quad(b, a, dd, c, color);
        }
      }
      // 屋脊压顶瓦：一条深色窄带
      const rw = w + 0.04;
      quad(T(-rw, rh + 0.04, -0.14), T(rw, rh + 0.04, -0.14), T(rw, rh + 0.04, 0.14), T(-rw, rh + 0.04, 0.14), rcDark.clone().multiplyScalar(0.9));
      quad(T(-rw, rh - 0.02, 0.14), T(rw, rh - 0.02, 0.14), T(rw, rh + 0.04, 0.14), T(-rw, rh + 0.04, 0.14), rcDark);
      // 封檐板
      quad(T(-w, -0.12, zEave + side * 0.02), T(w, -0.12, zEave + side * 0.02), T(w, 0.06, zEave + side * 0.02), T(-w, 0.06, zEave + side * 0.02), new THREE.Color('#f0e3c8').multiplyScalar(0.95));
    }
    // 山墙三角（两端墙面）
    const wallA = wallCol.clone().multiplyScalar(0.92);
    tri(T(-w * 0.98, 0, -d * 0.96), T(-w * 0.98, 0, d * 0.96), T(-w * 0.98, rh * 0.96, 0), wallA);
    tri(T(w * 0.98, 0, d * 0.96), T(w * 0.98, 0, -d * 0.96), T(w * 0.98, rh * 0.96, 0), wallCol);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function makeVillage() {
  const group = new THREE.Group();
  group.name = 'valley-village';
  const houses = [
    // 前排（朝山谷）
    { x: -122, z: -134, w: 7.6, d: 5.2, h: 4.4, roofH: 2.5, ry: 0.1, wall: '#f4ecd9', seed: 1 },
    { x: -111, z: -136, w: 6.4, d: 5.0, h: 5.0, roofH: 2.6, ry: 0.04, wall: '#efe4cc', seed: 2 },
    { x: -74, z: -134, w: 7.2, d: 5.2, h: 4.5, roofH: 2.5, ry: -0.08, wall: '#f8f0de', seed: 0 },
    { x: -62, z: -136, w: 6.6, d: 5.0, h: 4.9, roofH: 2.6, ry: 0.14, wall: '#f2e7d0', seed: 3 },
    { x: -50, z: -140, w: 6.0, d: 4.8, h: 4.2, roofH: 2.3, ry: -0.2, wall: '#f4ead6', seed: 2 },
    // 中排
    { x: -126, z: -148, w: 6.6, d: 5.0, h: 4.8, roofH: 2.5, ry: -0.12, wall: '#f1e6cf', seed: 1 },
    { x: -116, z: -150, w: 5.8, d: 4.8, h: 4.3, roofH: 2.2, ry: 0.2, wall: '#f6eddb', seed: 0 },
    { x: -72, z: -148, w: 7.8, d: 5.4, h: 5.0, roofH: 2.7, ry: 0.06, wall: '#f8f1e0', seed: 3 },
    { x: -61, z: -152, w: 6.4, d: 5.0, h: 4.6, roofH: 2.4, ry: -0.14, wall: '#f0e5ce', seed: 2 },
    { x: -48, z: -154, w: 6.8, d: 5.2, h: 4.8, roofH: 2.5, ry: 0.1, wall: '#f4ebd9', seed: 1 },
    { x: -76, z: -160, w: 5.8, d: 4.8, h: 4.3, roofH: 2.3, ry: 0.18, wall: '#efe4cd', seed: 0 },
    // 后排
    { x: -120, z: -162, w: 6.4, d: 5.0, h: 4.6, roofH: 2.4, ry: 0.08, wall: '#f5ecda', seed: 2 },
    { x: -108, z: -166, w: 6.0, d: 4.8, h: 5.2, roofH: 2.6, ry: -0.1, wall: '#f2e8d2', seed: 1 },
    { x: -84, z: -171, w: 6.6, d: 5.2, h: 4.8, roofH: 2.5, ry: 0.12, wall: '#f7efdd', seed: 3 },
    { x: -64, z: -168, w: 6.0, d: 4.8, h: 4.4, roofH: 2.3, ry: -0.16, wall: '#eee3cc', seed: 0 },
    { x: -50, z: -166, w: 5.8, d: 4.8, h: 4.5, roofH: 2.3, ry: 0.22, wall: '#f3e9d4', seed: 2 },
    { x: -134, z: -140, w: 6.0, d: 4.8, h: 4.3, roofH: 2.3, ry: 0.18, wall: '#f1e7cf', seed: 1 },
    { x: -40, z: -150, w: 5.6, d: 4.6, h: 4.2, roofH: 2.2, ry: -0.1, wall: '#f4ead4', seed: 0 },
    { x: -98, z: -178, w: 6.8, d: 5.2, h: 4.6, roofH: 2.4, ry: 0.05, wall: '#f6eddb', seed: 2 },
    { x: -128, z: -174, w: 6.2, d: 5.0, h: 4.5, roofH: 2.4, ry: 0.1, wall: '#efe3cb', seed: 3 },
    { x: -76, z: -181, w: 5.8, d: 4.6, h: 4.2, roofH: 2.2, ry: -0.12, wall: '#f3e9d4', seed: 1 },
    { x: -142, z: -156, w: 5.6, d: 4.6, h: 4.4, roofH: 2.2, ry: 0.22, wall: '#f2e7d0', seed: 0 },
    // 谷仓（村东口，体量大一点，土黄色墙）
    { x: -36, z: -162, w: 9.0, d: 6.2, h: 4.8, roofH: 3.0, ry: 0.08, wall: '#e6d2ac', seed: 2 },
  ];
  const baseYDefault = VILLAGE.y + 0.02;
  for (const h of houses) {
    h.baseY = Math.max(valleyHeight(h.x, h.z) - 0.12, baseYDefault - 0.9) + 0.02;
  }
  const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#4a4338', emissiveIntensity: 0.22 });
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wallInst = new THREE.InstancedMesh(boxGeo, wallMat, houses.length);
  wallInst.frustumCulled = false;
  const plinthInst = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: '#d8cdb8', roughness: 0.95 }), houses.length);
  plinthInst.frustumCulled = false;

  const winMat = new THREE.MeshStandardMaterial({ color: '#314a68', roughness: 0.38, metalness: 0.15, emissive: '#15263c', emissiveIntensity: 0.35 });
  const warmWinMat = new THREE.MeshStandardMaterial({ color: '#ffd68a', roughness: 0.55, emissive: '#b87a30', emissiveIntensity: 0.62 });
  const sillMat = new THREE.MeshStandardMaterial({ color: '#f7f0e0', roughness: 0.85 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#7a5238', roughness: 0.82 });
  const winList = [], warmList = [], sillList = [], shutterList = [], doorList = [], boxGreenList = [], boxBloomList = [];
  const boxM4 = new THREE.Matrix4(), boxQ = new THREE.Quaternion(), boxE = new THREE.Euler();
  const putBox = (inst, idx, cx, cy, cz, sx, sy, sz, ry) => {
    boxE.set(0, ry, 0);
    boxQ.setFromEuler(boxE);
    boxM4.compose(new THREE.Vector3(cx, cy, cz), boxQ, new THREE.Vector3(sx, sy, sz));
    inst.setMatrixAt(idx, boxM4);
  };
  const l2w = (h, lx, lz) => [h.x + lx * Math.cos(h.ry) + lz * Math.sin(h.ry), h.z - lx * Math.sin(h.ry) + lz * Math.cos(h.ry)];
  const shutterCols = ['#5c7d6b', '#8a5f45', '#4f7185', '#9a7a4f', '#6d7f5a'];
  const bloomCols = ['#ff7d92', '#ffd24a', '#ff9fbe', '#fff0f0', '#ff8b5a'];
  let wi = 0, si = 0, shi = 0, di = 0, gi = 0, bi = 0, ci = 0;
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    const by = h.baseY;
    putBox(wallInst, i, h.x, by + h.h / 2, h.z, h.w, h.h, h.d, h.ry);
    putBox(plinthInst, i, h.x, by + 0.28, h.z, h.w + 0.14, 0.56, h.d + 0.14, h.ry);
    // 正面（+Z）与侧面（±X）的窗、门、百叶、花箱
    const nWin = h.w > 7.4 ? 3 : 2;
    const upY = by + h.h * 0.64;
    const loY = by + h.h * 0.34;
    const flush = h.d / 2 + 0.045;
    const addWin = (lx, ly, lz, sx, sy, sz, ry, warm, shutters, flower) => {
      const [wx, wz] = l2w(h, lx, lz);
      (warm ? warmList : winList).push([wx, ly, wz, sx, sy, sz, ry]);
      const [sx1, sz1] = l2w(h, lx, lz + 0.035);
      if (Math.abs(ry - h.ry) < 0.01) sillList.push([sx1, ly - sy / 2 - 0.05, sz1, sx + 0.14, 0.07, 0.16, ry]);
      else sillList.push([sx1, ly - sy / 2 - 0.05, sz1, 0.16, 0.07, sx + 0.14, ry]);
      if (shutters) {
        const [ax, az] = l2w(h, lx - sx * 0.68, lz + 0.02);
        const [bx, bz] = l2w(h, lx + sx * 0.68, lz + 0.02);
        shutterList.push([ax, ly, az, 0.3, sy, 0.06, ry, 0]);
        shutterList.push([bx, ly, bz, 0.3, sy, 0.06, ry, 0]);
      }
      if (flower) {
        const [gx2, gz2] = l2w(h, lx, lz + 0.1);
        boxGreenList.push([gx2, ly - sy / 2 - 0.13, gz2, sx + 0.08, 0.16, 0.2, ry]);
        boxBloomList.push([gx2, ly - sy / 2 - 0.02, gz2, sx + 0.04, 0.12, 0.24, ry]);
      }
    };
    // 二层窗（带百叶，部分带花箱）
    for (let k = 0; k < nWin; k++) {
      const lx = ((k + 0.5) / nWin - 0.5) * h.w * 0.74;
      const warm = (h.seed + k + i) % 5 === 1;
      const shut = (h.w > 6.4) && ((k + h.seed) % 3 !== 0);
      const flower = shut && ((k + i) % 2 === 0);
      addWin(lx, upY, flush, 0.58, 0.82, 0.08, h.ry, warm, shut, flower);
    }
    // 一层：门 + 两侧窗
    if (h.w < 7.5) {
      const [dx, dz] = l2w(h, 0, flush + 0.005);
      doorList.push([dx, by + 0.95 + 0.0, dz, 0.86, 1.86, 0.1, h.ry]);
      for (const s of [-1, 1]) {
        if (h.w > 6.2) addWin(s * h.w * 0.3, loY, flush, 0.52, 0.76, 0.08, h.ry, (h.seed + s + 2) % 4 === 0, false, false);
      }
    } else {
      // 谷仓式大门
      const [dx, dz] = l2w(h, 0, flush + 0.005);
      doorList.push([dx, by + 1.35, dz, 2.0, 2.66, 0.12, h.ry]);
      for (const s of [-1, 1]) addWin(s * h.w * 0.34, loY + 0.3, flush, 0.62, 0.86, 0.08, h.ry, false, false, false);
    }
    // 山墙阁楼窗（两端三角）
    for (const s of [-1, 1]) {
      const [gx2, gz2] = l2w(h, s * (h.w / 2 + 0.035), 0);
      winList.push([gx2, by + h.h + h.roofH * 0.34, gz2, 0.08, 0.5, 0.46, h.ry]);
    }
  }
  // 写回实例化窗口 / 门 / 装饰
  const makeInst = (geo, mat, list, colorFn) => {
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((w, i) => {
      putBox(inst, i, w[0], w[1], w[2], w[3], w[4], w[5], w[6]);
      if (colorFn) inst.setColorAt(i, colorFn(w, i));
    });
    inst.count = list.length;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    return inst;
  };
  wallInst.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < houses.length; i++) wallInst.setColorAt(i, new THREE.Color(houses[i].wall));
  if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
  plinthInst.instanceMatrix.needsUpdate = true;
  group.add(wallInst, plinthInst);
  const winInst = makeInst(boxGeo, winMat, winList);
  const warmInst = makeInst(boxGeo, warmWinMat, warmList);
  const sillInst = makeInst(boxGeo, sillMat, sillList);
  const shutterInst = makeInst(boxGeo, shutterMat, shutterList, (w) => new THREE.Color(shutterCols[(Math.round(w[1] * 7 + w[0] * 0.3) % shutterCols.length + shutterCols.length) % shutterCols.length]));
  const doorInst = makeInst(boxGeo, doorMat, doorList);
  const boxGreenInst = makeInst(boxGeo, new THREE.MeshStandardMaterial({ color: '#4e7d45', roughness: 0.9 }), boxGreenList);
  const boxBloomInst = makeInst(boxGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, emissive: '#3a1f1f', emissiveIntensity: 0.2 }), boxBloomList, (w, i) => new THREE.Color(bloomCols[i % bloomCols.length]));
  group.add(winInst, warmInst, sillInst, shutterInst, doorInst, boxGreenInst, boxBloomInst);

  // 屋顶（合并几何 + 顶点色瓦片）
  const roofGeo = gableRoofGeometry(houses, baseYDefault);
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0, emissive: '#3a2014', emissiveIntensity: 0.14 });
  const roofs = new THREE.Mesh(roofGeo, roofMat);
  roofs.frustumCulled = false;
  group.add(roofs);

  // 烟囱 + 烟囱帽
  const chimList = [];
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    if (h.w > 8.6) continue;
    if (i % 2 === 1 && i % 3 !== 0) continue;
    const [cx2, cz2] = l2w(h, h.w * 0.25, -h.d * 0.14);
    chimList.push([cx2, h.baseY + h.h + h.roofH * 0.56 + 0.55, cz2, 0.58, 1.9, 0.58, h.ry]);
  }
  const chimMat = new THREE.MeshStandardMaterial({ color: '#cf9d84', roughness: 0.9 });
  const chim = makeInst(boxGeo, chimMat, chimList);
  const chimCapMat = new THREE.MeshStandardMaterial({ color: '#9b7562', roughness: 0.9 });
  const chimCaps = makeInst(boxGeo, chimCapMat, chimList.map((c) => [c[0], c[1] + 1.02, c[2], 0.74, 0.12, 0.74, c[6]]));
  group.add(chim, chimCaps);

  // 教堂：中殿 + 侧廊 + 钟楼 + 钟面 + 尖顶 + 小尖塔 + 扶壁 + 拱窗 + 台阶
  {
    const churchBase = VILLAGE.y + 0.04;
    const church = new THREE.Group();
    church.position.set(-92, churchBase, -153);
    const wallM = new THREE.MeshStandardMaterial({ color: '#f7f0e0', roughness: 0.9, emissive: '#4a4338', emissiveIntensity: 0.24 });
    const roofM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, emissive: '#3a2014', emissiveIntensity: 0.14 });
    const darkM = new THREE.MeshStandardMaterial({ color: '#3a4f6c', roughness: 0.5 });
    const stoneM = new THREE.MeshStandardMaterial({ color: '#d9cfba', roughness: 0.94 });
    const trimM = new THREE.MeshStandardMaterial({ color: '#e9dcc4', roughness: 0.88 });
    const goldenM = new THREE.MeshStandardMaterial({ color: '#d9a84e', roughness: 0.4, metalness: 0.55 });
    // 台基
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.5, 11.2), stoneM);
    plinth.position.set(0.2, 0.25, 0);
    church.add(plinth);
    // 中殿
    const nave = new THREE.Mesh(new THREE.BoxGeometry(15.6, 6.8, 8.4), wallM);
    nave.position.set(2.6, 3.4 + 0.5, 0);
    church.add(nave);
    // 中殿屋顶
    const naveRoof = new THREE.Mesh(
      (() => {
        const h = { x: 2.6, z: 0, w: 15.6, d: 8.4, h: 6.8, roofH: 3.1, ry: 0, seed: 1, baseY: 0.5 };
        const g = gableRoofGeometry([h], 0);
        return g;
      })(),
      roofM,
    );
    church.add(naveRoof);
    // 侧廊（南侧低一点）
    const aisle = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.2, 2.7), wallM);
    aisle.position.set(4.0, 2.1 + 0.5, 5.35);
    church.add(aisle);
    const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.24, 3.0), new THREE.MeshStandardMaterial({ color: '#cf5d36', roughness: 0.85 }));
    aisleRoof.position.set(4.0, 4.72, 5.3);
    aisleRoof.rotation.x = 0.2;
    church.add(aisleRoof);
    // 扶壁
    for (const lx of [1.0, 4.2, 7.4]) {
      const butt = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.6, 0.5), trimM);
      butt.position.set(lx, 2.6, 4.42 + 0.1);
      church.add(butt);
    }
    // 钟楼
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5.5, 14.6, 5.5), wallM);
    tower.position.set(-5.5, 7.3 + 0.5, 0.5);
    church.add(tower);
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.7, 6.0), stoneM);
    towerBase.position.set(-5.5, 0.65, 0.5);
    church.add(towerBase);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.42, 6.1), trimM);
    cornice.position.set(-5.5, 14.7, 0.5);
    church.add(cornice);
    // 钟楼百叶开口（四面）
    const belM = new THREE.MeshStandardMaterial({ color: '#2c3b55', roughness: 0.6 });
    for (const [ox, oz, sx, sz, rotY] of [[0, 2.79, 1.7, 0.12, 0], [0, -2.79, 1.7, 0.12, Math.PI], [2.79, 0, 0.12, 1.7, Math.PI / 2], [-2.79, 0, 0.12, 1.7, -Math.PI / 2]]) {
      for (const [yy, hh] of [[11.7, 2.4], [8.6, 1.5]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(sx, hh, sz), belM);
        b.position.set(-5.5 + ox, yy, 0.5 + oz);
        church.add(b);
        // 半圆拱顶（贴在开口上沿）
        const arch = new THREE.Mesh(new THREE.CircleGeometry(sx > sz ? 0.85 : 0.85, 14, 0, Math.PI), belM);
        arch.position.set(-5.5 + ox + Math.sign(ox) * 0.005, yy + hh / 2, 0.5 + oz + Math.sign(oz) * 0.005);
        arch.rotation.y = rotY;
        church.add(arch);
      }
    }
    // 钟面（南面 + 东面）
    const clockTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.fillStyle = '#f7efd8';
      ctx.beginPath(); ctx.arc(0, 0, 58, 0, TAU); ctx.fill();
      ctx.lineWidth = 7; ctx.strokeStyle = '#b98a42';
      ctx.beginPath(); ctx.arc(0, 0, 57, 0, TAU); ctx.stroke();
      for (let i = 0; i < 12; i++) {
        ctx.save(); ctx.rotate((i / 12) * TAU);
        ctx.fillStyle = '#5a4630';
        ctx.fillRect(-2.5, -50, 5, i % 3 === 0 ? 14 : 9);
        ctx.restore();
      }
      ctx.strokeStyle = '#3c2c1c'; ctx.lineCap = 'round';
      ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-16, -22); ctx.stroke();
      ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, 10); ctx.stroke();
      ctx.fillStyle = '#b98a42'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
    }, { wrap: false, anisotropy: 2 });
    const clockMat = new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.7, emissive: '#3a2f1f', emissiveIntensity: 0.25 });
    const clockS = new THREE.Mesh(new THREE.CircleGeometry(1.25, 28), clockMat);
    clockS.position.set(-5.5, 6.6, 0.5 + 2.76);
    church.add(clockS);
    const clockE = new THREE.Mesh(new THREE.CircleGeometry(1.25, 28), clockMat);
    clockE.position.set(-5.5 + 2.76, 6.6, 0.5);
    clockE.rotation.y = Math.PI / 2;
    church.add(clockE);
    // 尖顶 + 四角小尖塔
    const spire = new THREE.Mesh(new THREE.ConeGeometry(4.4, 10.6, 4), new THREE.MeshStandardMaterial({ color: '#d15c38', roughness: 0.82, emissive: '#3f180e', emissiveIntensity: 0.16 }));
    spire.position.set(-5.5, 20.4, 0.5);
    spire.rotation.y = Math.PI / 4;
    church.add(spire);
    for (const [px, pz] of [[-2.2, 3.8], [-8.8, 3.8], [-2.2, -2.8], [-8.8, -2.8]]) {
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.0, 4), trimM);
      pin.position.set(px, 16.0, pz);
      pin.rotation.y = Math.PI / 4;
      church.add(pin);
    }
    // 十字架 + 风向标
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.14), goldenM);
    crossV.position.set(-5.5, 26.3, 0.5);
    church.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.14), goldenM);
    crossH.position.set(-5.5, 26.6, 0.5);
    church.add(crossH);
    const vane = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 4), goldenM);
    vane.position.set(-4.85, 25.6, 0.5);
    vane.rotation.z = -Math.PI / 2;
    church.add(vane);
    // 大门 + 台阶 + 玫瑰窗 + 侧高窗
    const doorM = new THREE.MeshStandardMaterial({ color: '#6d4a35', roughness: 0.8 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.2, 0.16), doorM);
    door.position.set(4.0, 2.1, 4.28 + 0.1);
    church.add(door);
    const archTop = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.16, 16, 1, false, 0, Math.PI), doorM);
    archTop.rotation.x = Math.PI / 2;
    archTop.rotation.z = Math.PI;
    archTop.position.set(4.0, 3.7, 4.38);
    church.add(archTop);
    for (let st = 0; st < 3; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.4 + st * 0.6, 0.2, 0.65), stoneM);
      step.position.set(4.0, 0.5 + 0.06 - st * 0.18, 5.25 + st * 0.45);
      church.add(step);
    }
    const roseTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.fillStyle = '#2f4466';
      ctx.beginPath(); ctx.arc(0, 0, 60, 0, TAU); ctx.fill();
      const cols = ['#ffcf6a', '#ff8d6a', '#8fc7ff', '#ffe6a8', '#b38cff', '#ff9fc0'];
      for (let i = 0; i < 8; i++) {
        ctx.save(); ctx.rotate((i / 8) * TAU);
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath(); ctx.ellipse(0, -32, 11, 22, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#ffd77a'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e9dcc4'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 56, 0, TAU); ctx.stroke();
    }, { wrap: false, anisotropy: 2 });
    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.15, 28), new THREE.MeshStandardMaterial({ map: roseTex, roughness: 0.55, emissive: '#3a2a1a', emissiveIntensity: 0.3 }));
    rose.position.set(4.0, 6.1, 4.28 + 0.12);
    church.add(rose);
    for (const lx of [0.6, 7.3]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.4, 0.1), darkM);
      win.position.set(lx, 4.3, 4.22 + 0.05);
      church.add(win);
      const wt = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.1, 12, 1, false, 0, Math.PI), darkM);
      wt.rotation.x = Math.PI / 2; wt.rotation.z = Math.PI;
      wt.position.set(lx, 5.5, 4.27);
      church.add(wt);
    }
    // 侧廊小窗
    for (const lx of [1.6, 4.4, 7.0]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.5, 0.1), darkM);
      w.position.set(lx, 3.1, 6.7 + 0.03);
      church.add(w);
    }
    group.add(church);
  }

  // 草垛（谷仓旁）
  const hayGeo = new THREE.CylinderGeometry(0.72, 0.72, 1.3, 12);
  const hayMat = new THREE.MeshStandardMaterial({ color: '#e4c66f', roughness: 0.95 });
  const hay = new THREE.InstancedMesh(hayGeo, hayMat, 7);
  const hayPos = [[-29, -157, 0.4, 0.3], [-27.6, -159.2, 0.6, 1.2], [-31.4, -160.2, 0.2, -0.4], [-28.6, -155.6, 0.4, 0.9], [-33.2, -158.4, 0.5, 1.7], [-45.6, -166.8, 0.35, 0.5], [-43.4, -168.2, 0.55, 1.1]];
  hayPos.forEach((p, i) => {
    const y = valleyHeight(p[0], p[1]) + 0.62;
    boxE.set(Math.PI / 2, p[3], 0.18, 'YXZ');
    boxQ.setFromEuler(new THREE.Euler(0, p[3], Math.PI / 2 + 0.05));
    boxM4.compose(new THREE.Vector3(p[0], y, p[1]), boxQ, new THREE.Vector3(p[2], 1, p[2]));
    hay.setMatrixAt(i, boxM4);
  });
  hay.instanceMatrix.needsUpdate = true;
  hay.frustumCulled = false;
  group.add(hay);

  // 炊烟：几缕从烟囱里慢慢升起来的软白烟（Sprite 循环）
  const smokeTex = canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, 30);
    g.addColorStop(0, 'rgba(255,252,245,0.85)');
    g.addColorStop(0.55, 'rgba(248,246,240,0.4)');
    g.addColorStop(1, 'rgba(245,244,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false, anisotropy: 1 });
  const smokeList = [];
  for (let i = 0; i < Math.min(5, chimList.length); i++) {
    const idx = Math.floor((i / Math.min(5, chimList.length)) * chimList.length);
    const c = chimList[idx];
    if (!c) continue;
    const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.0, depthWrite: false, color: '#fbf7ee' });
    const s = new THREE.Sprite(mat);
    s.position.set(c[0], c[1] + 1.2, c[2]);
    s.scale.set(2.0, 2.0, 1);
    group.add(s);
    smokeList.push({ sprite: s, base: new THREE.Vector3(c[0], c[1] + 1.2, c[2]), phase: i * 1.37, rate: 0.09 + i * 0.011 });
  }
  group.userData.smoke = smokeList;
  group.userData.update = (time) => {
    for (const sm of smokeList) {
      const cyc = ((time * sm.rate + sm.phase) % 1 + 1) % 1;
      sm.sprite.position.set(sm.base.x + cyc * 3.2 + Math.sin(time * 0.7 + sm.phase * 5) * 0.5, sm.base.y + cyc * 7.5, sm.base.z + cyc * 1.2 + Math.cos(time * 0.5 + sm.phase * 3) * 0.4);
      const sc = 1.2 + cyc * 2.6;
      sm.sprite.scale.set(sc, sc, 1);
      sm.sprite.material.opacity = Math.sin(Math.min(1, cyc * 1.25) * Math.PI) * 0.3 * (1 - cyc * 0.35);
    }
  };
  return group;
}

function makeVillageLanes() {
  // 村里的石板小路与教堂前的小广场：把主土路接进村子，房子之间有几条浅色巷道。
  const paths = [
    [[-48, -143], [-58, -141], [-70, -139], [-84, -139], [-100, -139.5], [-112, -139.5], [-126, -139]],
    [[-86, -139], [-87, -146], [-89, -150]],
    [[-130, -157], [-116, -157.5], [-100, -157], [-82, -156.5], [-62, -157], [-48, -157.5], [-38, -158]],
    [[-88, -150], [-90, -154], [-92, -157]],
    [[-102, -148], [-103, -157]],
  ];
  const pos = [], uv = [];
  for (const pts of paths) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
    const N = 40;
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const nx = -t.z, nz = t.x;
      const w = 1.25 + 0.22 * Math.sin(u * 17 + pts[0][0]);
      const a = [p.x + nx * w, valleyHeight(p.x + nx * w, p.z + nz * w) + 0.09, p.z + nz * w];
      const b = [p.x - nx * w, valleyHeight(p.x - nx * w, p.z - nz * w) + 0.09, p.z - nz * w];
      if (prev) {
        pos.push(...prev.a, ...prev.b, ...a, ...prev.b, ...b, ...a);
        uv.push(0, prev.u, 1, prev.u, 0, u, 1, prev.u, 1, u, 0, u);
      }
      prev = { a, b, u };
    }
  }
  // 教堂前小广场：小块椭圆
  const pcx = -88, pcz = -146.5, prx = 8.2, prz = 3.6, segs = 28;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    const x0 = pcx + Math.cos(a0) * prx, z0 = pcz + Math.sin(a0) * prz;
    const x1 = pcx + Math.cos(a1) * prx, z1 = pcz + Math.sin(a1) * prz;
    pos.push(pcx, valleyHeight(pcx, pcz) + 0.095, pcz, x0, valleyHeight(x0, z0) + 0.095, z0, x1, valleyHeight(x1, z1) + 0.095, z1);
    uv.push(0.5, 0.5, 0, 0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uLight: { value: new THREE.Color('#f1e4c4') },
      uDark: { value: new THREE.Color('#cfbb98') },
      uHaze: { value: new THREE.Color('#cfe0dc') },
      uHazeDensity: { value: 0.0011 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLight, uDark, uHaze;
      uniform float uHazeDensity;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        // 小石板：把地面切成方块，砖缝略深，每块砖轻微色差
        vec2 q = vWorldPos.xz * 1.15;
        vec2 cell = floor(q);
        vec2 f = fract(q);
        float edge = smoothstep(0.0, 0.07, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        float tone = hash21(cell + 3.7);
        vec3 c = mix(uDark, uLight, 0.35 + 0.5 * tone);
        c = mix(c * 0.8, c, edge);
        float n = fbm3(vWorldPos.xz * 0.5 + 2.0);
        c = mix(c, uDark, (n - 0.5) * 0.3);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.6);
        gl_FragColor = vec4(c, 0.94);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.name = 'valley-village-lanes';
  return mesh;
}

/* ------------------------------------------------------------------ */
/* windmill                                                            */
/* ------------------------------------------------------------------ */

function makeWindmill() {
  const group = new THREE.Group();
  group.name = 'valley-windmill';
  const baseY = valleyHeight(WINDMILL.x, WINDMILL.z) - 0.25;
  group.position.set(WINDMILL.x, baseY, WINDMILL.z);
  // 逆光时塔身 / 帆布也要保持奶白暖色，加一点自发光托底
  const wallM = new THREE.MeshStandardMaterial({ color: '#f8f1e2', roughness: 0.88, emissive: '#4a4336', emissiveIntensity: 0.26 });
  const trimM = new THREE.MeshStandardMaterial({ color: '#c98c5e', roughness: 0.82, emissive: '#3d2818', emissiveIntensity: 0.22 });
  const roofM = new THREE.MeshStandardMaterial({ color: '#d9663e', roughness: 0.8, emissive: '#4a1c0e', emissiveIntensity: 0.22 });
  const woodM = new THREE.MeshStandardMaterial({ color: '#77533a', roughness: 0.86, emissive: '#2c1d12', emissiveIntensity: 0.26 });
  const woodLightM = new THREE.MeshStandardMaterial({ color: '#a67b52', roughness: 0.88, emissive: '#33241a', emissiveIntensity: 0.2 });
  const stoneM = new THREE.MeshStandardMaterial({ color: '#cfc5b2', roughness: 0.95 });
  const darkM = new THREE.MeshStandardMaterial({ color: '#3d5370', roughness: 0.45, metalness: 0.1 });
  const metalM = new THREE.MeshStandardMaterial({ color: '#39404a', roughness: 0.45, metalness: 0.65 });
  const addBox = (w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    group.add(m);
    return m;
  };
  const addCyl = (rt, rb, h, y, mat, seg = 16, x = 0, z = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  // 石基座 + 白塔
  addCyl(5.15, 5.55, 2.0, 1.0, stoneM, 18);
  addCyl(5.3, 5.42, 0.28, 1.95, trimM, 18);
  addCyl(3.0, 4.98, 18.4, 11.2, wallM, 18);
  // 塔身腰线
  for (const [by, r] of [[5.4, 4.72], [9.35, 4.1], [13.8, 3.42]]) addCyl(r + 0.06, r + 0.06, 0.24, by, trimM, 18);
  // 小窗与百叶
  for (const [wy, wz, wr] of [[6.6, 4.52, -0.11], [12.6, 3.82, -0.19], [15.9, 3.3, -0.26]]) {
    const w = addBox(0.86, 1.26, 0.14, 0.55, wy, wz, darkM);
    addBox(1.06, 0.12, 0.2, 0.55, wy - 0.68, wz + 0.02, wallM);
    addBox(1.02, 0.14, 0.2, 0.55, wy + 0.68, wz - 0.01, trimM);
    const shL = addBox(0.34, 1.3, 0.08, 0.02, wy, wz + 0.03, woodM);
    const shR = addBox(0.34, 1.3, 0.08, 1.08, wy, wz - 0.02, woodM);
    shL.rotation.y = shR.rotation.y = Math.PI / 2;
    void wr;
  }
  // 门 + 拱顶 + 石台阶
  addBox(1.8, 2.9, 0.22, 0, 3.05, 4.62, woodM, -0.09);
  addBox(1.5, 0.12, 0.16, 0, 2.2, 4.76, woodLightM, -0.09);
  addBox(1.5, 0.12, 0.16, 0, 3.6, 4.62, woodLightM, -0.09);
  addBox(1.2, 0.12, 0.14, 0, 2.9, 4.72, metalM, -0.09);
  addBox(2.7, 0.26, 0.9, 0, 1.7, 5.1, stoneM);
  addBox(3.3, 0.26, 0.8, 0, 1.05, 5.75, stoneM);
  // 环廊木平台 + 栏杆
  addCyl(5.05, 4.55, 0.36, 9.3, woodM, 20);
  addCyl(5.12, 5.12, 0.1, 9.52, woodLightM, 20);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const px = Math.cos(a) * 4.82, pz = Math.sin(a) * 4.82;
    const post = addBox(0.12, 0.98, 0.12, px, 10.02, pz, woodLightM);
    post.rotation.y = -a;
  }
  for (const ry of [9.98, 10.42]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(4.82, 0.065, 6, 44), woodM);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = ry;
    group.add(rail);
  }
  // 锥形帽顶 + 顶珠 + 小风向标
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.75, 4.3, 18), roofM);
  cap.position.y = 22.55;
  group.add(cap);
  addCyl(3.82, 3.82, 0.26, 20.58, trimM, 18);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), trimM);
  finial.position.y = 24.9;
  group.add(finial);
  const vaneRod = addBox(0.06, 1.35, 0.06, 0, 25.6, 0, metalM);
  const vaneArrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 4), metalM);
  vaneArrow.position.set(0.46, 25.95, 0);
  vaneArrow.rotation.z = -Math.PI / 2;
  group.add(vaneArrow);
  void vaneRod;
  // 尾杆 + 地面的转盘（荷兰风车的尾巴）
  const tailPole = addBox(0.26, 6.4, 0.26, 0, 18.2, -3.3, woodM);
  tailPole.rotation.x = -0.52;
  for (const sx of [-0.9, 0.9]) {
    const strut = addBox(0.14, 4.6, 0.14, sx, 17.0, -2.9, woodM);
    strut.rotation.x = -0.62;
    strut.rotation.z = sx * 0.16;
  }
  const tailWheel = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.11, 6, 22), woodM);
  tailWheel.rotation.x = Math.PI / 2;
  tailWheel.position.set(0, 0.32, -7.7);
  group.add(tailWheel);
  for (let i = 0; i < 4; i++) {
    const sp = addBox(2.6, 0.1, 0.1, 0, 0.34, -7.7, woodM);
    sp.rotation.y = (i / 4) * Math.PI;
  }
  // 风车叶片：帆布纹理（缝线 + 斜向十字纹）
  const sailTex = canvasTexture(256, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#f6ecd4'); g.addColorStop(0.5, '#fff9ea'); g.addColorStop(1, '#eadfc4');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(150,120,84,0.34)'; ctx.lineWidth = 3;
    for (let i = 1; i < 8; i++) { ctx.beginPath(); ctx.moveTo(0, (i / 8) * h); ctx.lineTo(w, (i / 8) * h); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(150,120,84,0.22)'; ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64 + 92); ctx.stroke();
    }
    ctx.strokeStyle = '#c9a276'; ctx.lineWidth = 18; ctx.strokeRect(0, 0, w, h);
  }, { anisotropy: 4 });
  const sailM = new THREE.MeshStandardMaterial({ map: sailTex, roughness: 0.86, emissive: '#5c5342', emissiveIntensity: 0.3, side: THREE.DoubleSide });
  // 轮毂（朝山谷南面 +Z）
  const hub = new THREE.Group();
  hub.position.set(0, 19.9, 4.15);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 2.4, 12), woodM);
  axle.rotation.x = Math.PI / 2;
  axle.position.z = -1.15;
  hub.add(axle);
  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.26, 14), trimM);
  hubCap.rotation.x = Math.PI / 2;
  hubCap.position.z = 0.12;
  hub.add(hubCap);
  const hubBoss = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), metalM);
  hubBoss.position.z = 0.34;
  hub.add(hubBoss);
  const bladeProto = new THREE.Group();
  const spar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 14.8, 0.28), woodM);
  spar.position.y = 6.9;
  bladeProto.add(spar);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 10.9), sailM);
  sail.position.set(1.16, 7.35, 0.1);
  bladeProto.add(sail);
  const sailBack = sail.clone();
  sailBack.position.z = -0.08;
  sailBack.rotation.y = Math.PI;
  bladeProto.add(sailBack);
  for (let i = 0; i < 8; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.13, 0.16), woodLightM);
    slat.position.set(1.02, 2.25 + i * 1.44, 0.13);
    bladeProto.add(slat);
    const slatB = slat.clone();
    slatB.position.z = -0.13;
    bladeProto.add(slatB);
  }
  for (const sy of [2.3, 7.3, 12.75]) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.2), woodM);
    cross.position.set(1.0, sy, 0);
    bladeProto.add(cross);
  }
  const bladeTip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.34), woodM);
  bladeTip.position.y = 14.32;
  bladeProto.add(bladeTip);
  for (let i = 0; i < 4; i++) {
    const b = i === 0 ? bladeProto : bladeProto.clone();
    b.rotation.z = i * (Math.PI / 2);
    hub.add(b);
  }
  group.add(hub);
  // 山坡上的木栅栏与小草垛
  const fenceMat = woodLightM;
  for (let i = 0; i < 12; i++) {
    const a = (-0.95 + i * 0.19) + Math.PI / 2;
    const rr = 13.5 + 0.5 * Math.sin(i * 1.7);
    const fx = Math.cos(a) * rr, fz = Math.sin(a) * rr;
    const gy = valleyHeight(WINDMILL.x + fx, WINDMILL.z + fz) - baseY;
    const post = addBox(0.18, 1.3, 0.18, fx, gy + 0.6, fz, fenceMat);
    post.rotation.y = -a;
    if (i < 11) {
      const a2 = a + 0.19;
      const rr2 = 13.5 + 0.5 * Math.sin((i + 1) * 1.7);
      const fx2 = Math.cos(a2) * rr2, fz2 = Math.sin(a2) * rr2;
      const gy2 = valleyHeight(WINDMILL.x + fx2, WINDMILL.z + fz2) - baseY;
      const mx = (fx + fx2) / 2, mz = (fz + fz2) / 2, my = (gy + gy2) / 2;
      const len = Math.hypot(fx2 - fx, fz2 - fz);
      for (const ry of [0.55, 0.98]) {
        const rail = addBox(len, 0.1, 0.08, mx, my + ry, mz, fenceMat);
        rail.rotation.y = -Math.atan2(fz2 - fz, fx2 - fx);
      }
    }
  }
  const hayM = new THREE.MeshStandardMaterial({ color: '#e4c66f', roughness: 0.95 });
  for (const [hx, hz, hs, hr] of [[-9.5, 7.5, 1.0, 0.4], [-10.8, 9.0, 0.85, 1.3], [8.8, -7.2, 0.9, 0.8]]) {
    const gy = valleyHeight(WINDMILL.x + hx, WINDMILL.z + hz) - baseY;
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.85 * hs, 0.85 * hs, 1.5 * hs, 12), hayM);
    hb.rotation.z = Math.PI / 2 + 0.05; hb.rotation.y = hr;
    hb.position.set(hx, gy + 0.78 * hs, hz);
    group.add(hb);
  }
  // 风车丘的小土路（从山丘脚下绕上来）
  {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const a = 0.2 + u * 2.2;
      const rr = 36 - u * 29;
      const wx = Math.cos(a) * rr, wz = Math.sin(a) * rr + 8;
      pts.push([wx, valleyHeight(WINDMILL.x + wx, WINDMILL.z + wz) - baseY + 0.07, wz]);
    }
    const pos = [], uv = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const w = 0.9 + 0.25 * Math.sin(i * 1.3);
      let tx, tz;
      if (i === 0) { tx = pts[1][0] - p[0]; tz = pts[1][2] - p[2]; }
      else if (i === pts.length - 1) { tx = p[0] - pts[i - 1][0]; tz = p[2] - pts[i - 1][2]; }
      else { tx = pts[i + 1][0] - pts[i - 1][0]; tz = pts[i + 1][2] - pts[i - 1][2]; }
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl;
      pos.push(p[0] - nx * w, p[1], p[2] - nz * w, p[0] + nx * w, p[1], p[2] + nz * w);
      uv.push(0, i / 4, 1, i / 4);
      if (i < pts.length - 1) {
        const k = i * 2;
        pos.length; // noop
      }
    }
    const idx = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const laneMat = new THREE.MeshStandardMaterial({ color: '#e9d9b8', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const lane = new THREE.Mesh(g, laneMat);
    lane.renderOrder = 1;
    group.add(lane);
  }
  return { group, hub, bladeCount: 4 };
}

/* ------------------------------------------------------------------ */
/* traveler: straw hat + blue cape                                     */
/* ------------------------------------------------------------------ */

function makeTraveler() {
  const group = new THREE.Group();
  group.name = 'valley-traveler';
  const skin = new THREE.MeshStandardMaterial({ color: '#e9b78f', roughness: 0.82, emissive: '#3c2618', emissiveIntensity: 0.2 });
  const pants = new THREE.MeshStandardMaterial({ color: '#c2763f', roughness: 0.88, emissive: '#3a1d0e', emissiveIntensity: 0.2 });
  const pantsDark = new THREE.MeshStandardMaterial({ color: '#a86234', roughness: 0.9, emissive: '#2e160a', emissiveIntensity: 0.2 });
  const boots = new THREE.MeshStandardMaterial({ color: '#5a3a28', roughness: 0.86, emissive: '#23150d', emissiveIntensity: 0.2 });
  const shirt = new THREE.MeshStandardMaterial({ color: '#f1e7d2', roughness: 0.88, emissive: '#3f3a30', emissiveIntensity: 0.22 });
  const hair = new THREE.MeshStandardMaterial({ color: '#32241f', roughness: 0.9, emissive: '#160e0b', emissiveIntensity: 0.2 });
  const straw = new THREE.MeshStandardMaterial({ color: '#edc567', roughness: 0.8, emissive: '#4a3716', emissiveIntensity: 0.22 });
  const strawDark = new THREE.MeshStandardMaterial({ color: '#c8974a', roughness: 0.85, emissive: '#3a2810', emissiveIntensity: 0.2 });
  const leather = new THREE.MeshStandardMaterial({ color: '#7c5339', roughness: 0.82, emissive: '#2b1a10', emissiveIntensity: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e2b55f', roughness: 0.4, metalness: 0.5 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: '#d6e4ff', roughness: 0.8, emissive: '#3a4a66', emissiveIntensity: 0.2, side: THREE.DoubleSide });

  // ---- 蓝披风：带竖褶的斗篷，顶点色做褶皱明暗，顶点着色器里随风鼓动 ----
  const capeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide,
    emissive: '#0e1c40', emissiveIntensity: 0.32,
  });
  const capeUni = { uTime: { value: 0 }, uWind: { value: 1 } };
  capeMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = capeUni.uTime;
    shader.uniforms.uWind = capeUni.uWind;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      vec3 transformed = vec3(position);
      // 肩部 0 → 下摆 1
      float hem = clamp((1.34 - position.y) / 0.86, 0.0, 1.0);
      float fold = sin(position.x * 38.0 + position.y * 5.0 + 0.8) * 0.5 + 0.5;
      // 大摆随风向后（-Z）鼓起 + 两组翻滚的波浪 + 两侧衣摆左右抖
      float big = hem * hem * (0.2 * uWind + 0.15 * uWind);
      float wave1 = sin(uTime * 3.1 + position.x * 6.0 + position.z * 5.0 + position.y * 2.6 + 0.4) * 0.5 + 0.5;
      float wave2 = sin(uTime * 5.3 + position.x * 10.0 + position.y * 5.5 + 1.3) * 0.5 + 0.5;
      float gust = 0.72 + 0.28 * sin(uTime * 0.9);
      float k = uWind * gust * (0.5 + 0.5 * hem);
      transformed.z -= big * (0.72 + 0.55 * wave1 * k) + 0.055 * wave2 * hem * k;
      transformed.x += (wave1 - 0.5) * 0.2 * hem * k + 0.05 * sin(uTime * 2.2 + position.y * 6.0) * hem * k;
      transformed.y += (wave1 - 0.5) * 0.065 * hem * k + 0.05 * big * wave2;
      // 竖褶在风里轻微起伏
      transformed.z += fold * (wave2 - 0.5) * 0.035 * hem * k;
      `,
    );
  };
  capeMat.customProgramCacheKey = () => 'valley-cape-v2';

  // 两条腿：髋 → 大腿 → 膝 → 小腿 → 靴子（膝盖会随步伐弯曲）
  const mkLeg = (sx) => {
    const hip = new THREE.Group();
    hip.position.set(sx, 0.77, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.09, 0.38, 9), pants);
    thigh.position.y = -0.19;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.38;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.36, 9), pantsDark);
    shin.position.y = -0.18;
    knee.add(shin);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.086, 0.1, 9), boots);
    cuff.position.y = -0.34;
    knee.add(cuff);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.3), boots);
    boot.position.set(0, -0.4, 0.06);
    knee.add(boot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.045, 0.325), new THREE.MeshStandardMaterial({ color: '#3a261a', roughness: 0.95 }));
    sole.position.set(0, -0.462, 0.06);
    knee.add(sole);
    hip.add(knee);
    group.add(hip);
    return { hip, knee };
  };
  const legL = mkLeg(-0.115);
  const legR = mkLeg(0.115);

  // 躯干 + 腰带
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.25, 0.62, 12), shirt);
  torso.position.y = 1.07;
  group.add(torso);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.256, 0.07, 12, 1, true), leather);
  belt.position.y = 0.86;
  group.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), gold);
  buckle.position.set(0, 0.86, 0.245);
  group.add(buckle);

  // 两条手臂：肩 → 上臂 → 肘 → 前臂 → 手（走路时前后摆）
  const mkArm = (sx) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.235, 1.27, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.3, 8), shirt);
    upper.position.y = -0.15;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.27, 8), shirt);
    fore.position.y = -0.135;
    elbow.add(fore);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.05, 8), shirt);
    cuff.position.y = -0.255;
    elbow.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 9, 7), skin);
    hand.position.y = -0.31;
    elbow.add(hand);
    shoulder.add(elbow);
    group.add(shoulder);
    return { shoulder, elbow };
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  armL.shoulder.rotation.z = 0.1;
  armR.shoulder.rotation.z = -0.1;

  // 头 + 头发 + 后脑发髻
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skin);
  head.position.set(0, 1.53, 0.015);
  group.add(head);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.172, 14, 11, 0, Math.PI * 2, 0, Math.PI * 0.6), hair);
  hairCap.position.set(0, 1.55, -0.012);
  hairCap.rotation.x = 0.24;
  group.add(hairCap);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), hair);
  bun.position.set(0, 1.45, -0.185);
  group.add(bun);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.11, 8), skin);
  neck.position.set(0, 1.385, 0);
  group.add(neck);

  // 草帽：宽帽檐（边缘带一点波浪），圆顶帽冠，草编帽带 + 蓝色发带结
  const hat = new THREE.Group();
  hat.position.set(0, 1.67, -0.005);
  hat.rotation.x = -0.07;
  const brimGeo = new THREE.CylinderGeometry(0.49, 0.52, 0.035, 32, 3);
  {
    const bp = brimGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      const rr = Math.hypot(x, z);
      if (rr > 0.25) {
        const a = Math.atan2(z, x);
        const edge = (rr - 0.25) / 0.27;
        bp.setY(i, y + Math.sin(a * 5.0 + 0.6) * 0.02 * edge + 0.03 * edge * Math.sin(a * 2.0));
      }
    }
    brimGeo.computeVertexNormals();
  }
  const brim = new THREE.Mesh(brimGeo, straw);
  hat.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.255, 0.2, 20), straw);
  crown.position.y = 0.115;
  hat.add(crown);
  const crownTop = new THREE.Mesh(new THREE.SphereGeometry(0.168, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), straw);
  crownTop.position.y = 0.205;
  crownTop.scale.y = 0.62;
  hat.add(crownTop);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.262, 0.06, 20, 1, true), strawDark);
  band.position.y = 0.032;
  hat.add(band);
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.241, 0.247, 0.03, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#5b86e0', roughness: 0.8, emissive: '#1c2c52', emissiveIntensity: 0.25 }));
  ribbon.position.y = 0.07;
  hat.add(ribbon);
  // 帽带飘出的两条小飘带（走路时摆动）
  const mkRibbonTail = (sx, len) => {
    const g = new THREE.Group();
    g.position.set(sx, 0.05, -0.25);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.075, len, 1, 4), ribbonMat);
    m.position.y = -len / 2;
    g.add(m);
    hat.add(g);
    return g;
  };
  const ribbonL = mkRibbonTail(-0.028, 0.34);
  const ribbonR = mkRibbonTail(0.035, 0.28);
  group.add(hat);

  // 披风网格：16 × 44，竖褶 + 下摆起伏 + 顶点色
  const rows = 16, cols = 44;
  const capePos = [], capeUv = [], capeIdx = [], capeCol = [];
  const cBase = new THREE.Color('#3a6bd8');
  const cLight = new THREE.Color('#5c8cf0');
  const cDark = new THREE.Color('#274ca8');
  const tmpC = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const v = j / rows; // 0 肩 → 1 下摆
    const y = 1.34 - v * 0.86;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const ang = -2.32 + u * 4.64; // 以背后 -Z 为中心展开，前面留开口
      const fold = Math.sin(u * Math.PI * 2 * 6 + 0.6) * 0.5 + 0.5;
      const foldK = Math.pow(v, 0.9);
      let rad = 0.27 + 0.33 * Math.pow(v, 0.82) + 0.06 * Math.sin(v * Math.PI * 1.1);
      rad *= 1 + (fold - 0.5) * 0.11 * foldK;
      const x = Math.sin(ang) * rad;
      const z = -Math.cos(ang) * rad * 0.86 - 0.035 * foldK * fold;
      // 下摆高低略有起伏，不像一刀切的钟形
      const yy = y + (Math.sin(u * Math.PI * 5.0 + 0.4) * 0.035 + Math.sin(u * Math.PI * 9.0) * 0.018) * v * v;
      capePos.push(x, yy, z);
      capeUv.push(u, v);
      // 褶皱暗、凸起亮、下摆深一点
      tmpC.copy(cBase).lerp(cDark, (1 - fold) * 0.5 * foldK + v * 0.22);
      tmpC.lerp(cLight, fold * foldK * 0.36 + Math.max(0, 1 - v * 4) * 0.2);
      capeCol.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      capeIdx.push(a, c, b, b, c, d);
    }
  }
  const capeGeo = new THREE.BufferGeometry();
  capeGeo.setAttribute('position', new THREE.Float32BufferAttribute(capePos, 3));
  capeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capeUv, 2));
  capeGeo.setAttribute('color', new THREE.Float32BufferAttribute(capeCol, 3));
  capeGeo.setIndex(capeIdx);
  capeGeo.computeVertexNormals();
  const cape = new THREE.Mesh(capeGeo, capeMat);
  cape.name = 'valley-cape';
  group.add(cape);
  // 披风领口卷边 + 兜帽堆在后颈 + 金色肩扣
  const collarMat = new THREE.MeshStandardMaterial({ color: '#2a52b4', roughness: 0.86, emissive: '#0c1a3c', emissiveIntensity: 0.3 });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.06, 8, 24, Math.PI * 1.5), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.rotation.z = Math.PI * 0.75;
  collar.position.set(0, 1.335, -0.03);
  collar.scale.set(1, 0.86, 1);
  group.add(collar);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), collarMat);
  hood.scale.set(0.95, 0.62, 0.75);
  hood.position.set(0, 1.35, -0.23);
  group.add(hood);
  const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), gold);
  clasp.position.set(0, 1.3, 0.255);
  group.add(clasp);
  const claspRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 6, 14), gold);
  claspRing.position.set(0, 1.3, 0.245);
  group.add(claspRing);

  // 斜挎小包：挂在右胯外侧（从披风边缘露出来）
  const bag = new THREE.Group();
  bag.position.set(0.41, 0.72, 0.07);
  bag.rotation.set(0.1, 0.35, -0.16);
  const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.27, 0.15), leather);
  bag.add(bagBody);
  const bagFlap = new THREE.Mesh(new THREE.BoxGeometry(0.232, 0.13, 0.165), new THREE.MeshStandardMaterial({ color: '#956646', roughness: 0.8 }));
  bagFlap.position.set(0, 0.085, 0.005);
  bag.add(bagFlap);
  const bagBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), gold);
  bagBuckle.position.set(0, 0.045, 0.088);
  bag.add(bagBuckle);
  group.add(bag);

  // 脚底接触阴影（软椭圆）
  const shadowTex = canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, 30);
    g.addColorStop(0, 'rgba(18,32,24,0.62)');
    g.addColorStop(0.6, 'rgba(18,32,24,0.28)');
    g.addColorStop(1, 'rgba(18,32,24,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false, anisotropy: 1 });
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.5),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: true }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.06, 0.02);
  shadow.renderOrder = 5;
  group.add(shadow);

  group.scale.setScalar(0.96);
  return { group, legL: legL.hip, legR: legR.hip, kneeL: legL.knee, kneeR: legR.knee, armL: armL.shoulder, armR: armR.shoulder, elbowL: armL.elbow, elbowR: armR.elbow, capeMat, capeUni, hat, ribbonL, ribbonR, shadow, torso, head, bun, walk: 0, amp: 1 };
}

/* ------------------------------------------------------------------ */
/* particles: dandelion seeds + birds                                  */
/* ------------------------------------------------------------------ */

function makeParticles() {
  const seedTex = canvasTexture(48, 48, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * TAU);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -11);
      ctx.stroke();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 8);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TAU);
    ctx.fill();
  }, { wrap: false, anisotropy: 1 });
  const N = 240;
  const pos = new Float32Array(N * 3);
  const meta = [];
  const rng = makeRng(8021);
  for (let i = 0; i < N; i++) {
    meta.push({ x: rng.range(-26, 30), y: rng.range(0.8, 8.5), z: rng.range(-28, 28), sp: rng.range(0.6, 1.7), ph: rng() * TAU, fr: rng.range(0.5, 1.5) });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: seedTex, size: 0.22, sizeAttenuation: true, color: '#fffbe8', transparent: true, opacity: 0.86, depthWrite: false, blending: THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;

  // 远处盘旋的小鸟（小 V 字贴图）
  const birdTex = canvasTexture(64, 32, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(48,57,72,0.92)';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, 18); ctx.quadraticCurveTo(20, 5, 32, 17); ctx.quadraticCurveTo(44, 5, 58, 18);
    ctx.stroke();
  }, { wrap: false, anisotropy: 1 });
  const birds = [];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.SpriteMaterial({ map: birdTex, transparent: true, opacity: 0.72 + rng() * 0.16, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.scale.set(3.4, 1.7, 1);
    const flock = i < 10 ? 0 : 1;
    birds.push({
      sprite: s, r: 28 + rng() * 48, y: 44 + rng() * 34, speed: 0.07 + rng() * 0.08, ph: rng() * TAU,
      cx: flock === 0 ? -24 + rng() * 30 : 64 + rng() * 34, cz: flock === 0 ? -150 + rng() * 40 : -112 + rng() * 36,
      flap: 0.65 + rng() * 0.6, size: 2.8 + rng() * 1.3,
    });
  }
  // 花丛边的小蝴蝶：粉白/淡黄/淡蓝的小翅膀，忽高忽低地绕着花飞
  const bflyTex = canvasTexture(64, 48, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const wing = (sx, rot, colA, colB) => {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(sx, 1);
      ctx.rotate(rot);
      const g = ctx.createLinearGradient(0, -16, 22, 8);
      g.addColorStop(0, colA); g.addColorStop(1, colB);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(13, -9, 13, 10, 0.5, 0, TAU); ctx.fill();
      ctx.beginPath();
      ctx.ellipse(10, 7, 8, 7, -0.4, 0, TAU); ctx.fill();
      ctx.restore();
    };
    wing(1, 0, '#fff7fb', '#ffc3dd');
    wing(-1, 0, '#fff7fb', '#ffc3dd');
    ctx.fillStyle = '#5a4034';
    ctx.fillRect(w / 2 - 1.5, h / 2 - 9, 3, 18);
  }, { wrap: false, anisotropy: 1 });
  const butterflies = [];
  const bCols = ['#fff0f6', '#ffe27a', '#cfe4ff', '#ffd0e4', '#fff7e0'];
  for (let i = 0; i < 22; i++) {
    const m = new THREE.SpriteMaterial({ map: bflyTex, transparent: true, opacity: 0.95, depthWrite: false, color: bCols[i % bCols.length] });
    const sp = new THREE.Sprite(m);
    const zone = i < 12 ? 0 : i < 19 ? 1 : 2;
    const hx = zone === 0 ? rng.range(-34, 34) : zone === 1 ? rng.range(8, 52) : rng.range(-14, 14);
    const hz = zone === 0 ? rng.range(-78, 12) : zone === 1 ? rng.range(0, 52) : rng.range(6, 32);
    sp.scale.set(0.5, 0.38, 1);
    butterflies.push({ sprite: sp, hx, hz, y: 0, r: rng.range(0.8, 2.6), sp: rng.range(0.35, 0.85), ph: rng() * TAU, fr: rng.range(0.5, 1.1) });
  }
  return { points, geo, meta, birdGroup: birds, butterflies, seedMat: mat };
}

/* ------------------------------------------------------------------ */
/* chapters                                                            */
/* ------------------------------------------------------------------ */

const CHAPTERS = [
  {
    badge: '01 / 06', label: '第一层 · 风起山谷', kicker: 'SCENE CARD #01 · VALLEY + WIND', title: '风从很远的地方来',
    bullets: ['整座山谷先用大笔触铺一层嫩绿', '四圈草海由浅到深，从脚下铺到远山', '云影和风影一起慢慢走过草坡'],
    subs: [[1.0, 6.4, '风从山那边来，草先知道了。'], [7.5, 13.6, '一片绿接着一片绿，往很远的地方去。']],
    dur: 16, char: { u: 0.17, v: 0.0068 },
  },
  {
    badge: '02 / 06', label: '第二层 · 风吹草海', kicker: 'SCENE CARD #02 · GRASS IN WIND', title: '草浪一层接一层',
    bullets: ['近处是能碰到裤脚的草叶和野花', '中景草地从嫩绿过渡到深绿', '风一阵一阵，草尖低下去又慢慢抬起来'],
    subs: [[1.2, 6.6, '草尖先低下去，又慢慢抬起来。'], [7.8, 13.8, '风没有形状，草替它画了出来。']],
    dur: 16, char: { u: 0.33, v: 0.0062 },
  },
  {
    badge: '03 / 06', label: '第三层 · 云与远山', kicker: 'SCENE CARD #03 · CLOUDS + PEAKS', title: '云慢慢堆高',
    bullets: ['积雨云是一堆软乎乎的球团堆出来的', '亮面奶油白，暗面是淡淡的蓝紫', '远处雪峰只留一条白，藏在云后面'],
    subs: [[1.2, 6.8, '云在山那边堆得很高，像一场还没落下的雨。'], [8.0, 14.0, '雪线只是远远的一条白。']],
    dur: 15, char: { u: 0.45, v: 0.0058 },
  },
  {
    badge: '04 / 06', label: '第四层 · 树与村庄', kicker: 'SCENE CARD #04 · TREES + VILLAGE', title: '山坡上的白墙与风车',
    bullets: ['树冠是一团团球簇，亮面偏黄、暗面偏青', '白墙橘瓦的小村子坐在半山坡', '风车慢慢转，把风分给整片草海'],
    subs: [[1.2, 6.8, '白墙、橘色的屋顶，风车慢慢转。'], [8.0, 14.2, '风经过村子的时候，会顺便带走一点炊烟。']],
    dur: 16, char: { u: 0.55, v: 0.0068 },
  },
  {
    badge: '05 / 06', label: '第五层 · 戴草帽的人', kicker: 'SCENE CARD #05 · THE TRAVELER', title: '沿着小路往前走',
    bullets: ['草帽、蓝披风，披风被风鼓成一面小帆', '不赶路，只是沿着土路往有风的地方走', '蒲公英和花瓣从身边慢慢飘过去'],
    subs: [[1.2, 6.8, '戴草帽的人走在小路上，蓝披风被风鼓起来。'], [8.0, 14.4, '不赶路，只是往有风的地方走。']],
    dur: 16, char: { u: 0.60, v: 0.0086 },
  },
  {
    badge: 'FINALE', label: '四时色板 · 一键穿梭四时', kicker: 'FINALE · FOUR PALETTES', title: '同一阵风，四种天色',
    bullets: ['12:30 正午：天最蓝，草最亮', '15:30 午后 / 19:00 黄金 / 20:15 日落', '按 1–4 或点色板，把同一阵风换个天色'],
    subs: [[1.6, 7.0, '从正午到日落，风一直在吹。'], [8.4, 14.2, '去有风的地方，待一会儿就好。']],
    dur: 21, char: { u: 0.305, v: 0.0 }, paletteCycle: true,
  },
];
const LOOP_DUR = CHAPTERS.reduce((s, c) => s + c.dur, 0);

const ease = (t) => t * t * (3 - 2 * t);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ------------------------------------------------------------------ */
/* scene factory                                                       */
/* ------------------------------------------------------------------ */

export function createWindyValley({ width = 1600, height = 900 } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2300);
  camera.rotation.order = 'YXZ';

  // ---- lights（只照房子 / 风车 / 旅人这些标准材质，植被和云是自有着色器） ----
  const hemi = new THREE.HemisphereLight('#e6ebf0', '#93aa6a', 0.82);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe4a8', 2.35);
  sun.position.set(-200, 260, -200);
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(0, 0, -80);

  // ---- sky ----
  const sky = makeSky();
  scene.add(sky);

  // ---- distant rings + mountain range + clouds ----
  const ridgeNear = makeRidgeWall(372, 28, 82, 1.7, '#4d8673', '#7fa98c', 0.36);
  const ridgeMid = makeRidgeWall(525, 66, 142, 4.2, '#5d8d92', '#8db4ac', 0.5);
  const ridgeFar = makeRidgeWall(1010, 150, 300, 8.6, '#7895b6', '#b1c5d6', 0.6);
  scene.add(ridgeNear, ridgeMid, ridgeFar);
  const mountainRange = makeMountainRange();
  scene.add(mountainRange);
  const forestBands = makeForestBands();
  scene.add(forestBands.mesh);
  const clouds = makeClouds();
  scene.add(clouds);

  // ---- terrain / lake / path ----
  const terrain = makeTerrain();
  scene.add(terrain);
  const lake = makeLake();
  scene.add(lake);
  const lakeShore = makeLakeShoreProps();
  scene.add(lakeShore.group);
  const curve = pathCurve();
  const pathInfo = makePathInfo(curve);
  const pathMesh = makePath(curve, pathInfo);
  scene.add(pathMesh);

  // ---- grass + flowers ----
  const grass = makeGrass(curve, pathInfo);
  scene.add(grass.mesh);
  const flowers = makeFlowers(curve, pathInfo);
  scene.add(flowers.group);

  // ---- trees / village / windmill ----
  const trees = makeTrees(pathInfo);
  scene.add(trees.trunks, trees.mesh);
  const village = makeVillage();
  scene.add(village);
  const villageLanes = makeVillageLanes();
  scene.add(villageLanes);
  const windmill = makeWindmill();
  scene.add(windmill.group);

  // ---- traveler ----
  const traveler = makeTraveler();
  scene.add(traveler.group);

  // ---- particles ----
  const particles = makeParticles();
  scene.add(particles.points);
  const birds = particles.birdGroup;
  for (const b of birds) scene.add(b.sprite);
  const butterflies = particles.butterflies;
  for (const bf of butterflies) scene.add(bf.sprite);

  // ---- palette state ----
  const cur = {};
  for (const k of PAL_KEYS) cur[k] = new THREE.Color(VALLEY_PALETTES[1][k]);
  const curSunDir = new THREE.Vector3(-0.52, 0.52, 0.42).normalize();
  let curExposure = 1.04, curFogDensity = 0.00145, curSunIntensity = 2.35, curHemiIntensity = 0.82;
  let paletteIndex = 1;
  let paletteTarget = 1;

  // ---- timeline state ----
  let t = 0, chapterIdx = -1, chapterTime = 0, paused = false;
  let manualPaletteT = 0;
  let fadeT = 0;
  let enteredAt = 0;
  let uiHidden = false;
  let inspectCam = null;
  let charU = 0;
  let windNow = 1;
  let lastSubKey = '';
  let lastCardKey = '', lastBadgeKey = '', lastPaletteKey = '';
  const camPos = new THREE.Vector3(0, 12, 100);
  const camTarget = new THREE.Vector3(0, 8, -80);
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

  // ---- DOM UI ----
  const $ = (id) => document.getElementById(id);
  const ui = {
    root: $('valley-ui'), title: $('valley-title'), badge: $('valley-chapter-badge'), label: $('valley-chapter-label'),
    card: $('valley-card'), kicker: $('valley-card-kicker'), cardTitle: $('valley-card-title'), cardList: $('valley-card-list'),
    palettes: $('valley-palettes'), sub: $('valley-sub'), subText: $('valley-sub-text'), hint: $('valley-hint'), fade: $('valley-fade'),
  };
  if (ui.palettes) {
    for (const btn of ui.palettes.querySelectorAll('button[data-palette]')) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setPalette(Number(btn.dataset.palette), true);
      });
    }
  }

  function applyPalette(dt) {
    const target = VALLEY_PALETTES[paletteTarget];
    const k = 1 - Math.exp(-Math.max(0, dt) * 2.4);
    for (const key of PAL_KEYS) {
      cur[key].lerp(tmpColor.set(target[key]), k);
    }
    curSunDir.lerp(tmpV.set(target.sunDir[0], target.sunDir[1], target.sunDir[2]).normalize(), k).normalize();
    curExposure = lerp(curExposure, target.exposure, k);
    curFogDensity = lerp(curFogDensity, target.fogDensity, k);
    curSunIntensity = lerp(curSunIntensity, target.sunIntensity, k);
    curHemiIntensity = lerp(curHemiIntensity, target.hemiIntensity, k);
    paletteIndex = paletteTarget;

    // update uniforms
    const su = sky.material.uniforms;
    su.uTop.value.copy(cur.skyTop); su.uMid.value.copy(cur.skyMid); su.uHorizon.value.copy(cur.skyHorizon); su.uHaze.value.copy(cur.haze);
    su.uGlow.value.copy(cur.glow); su.uSun.value.copy(cur.sun); su.uSunDir.value.copy(curSunDir);
    su.uCloudWisp.value.copy(cur.cloudLit);
    const cu = clouds.material.uniforms;
    cu.uLit.value.copy(cur.cloudLit); cu.uRim.value.copy(cur.cloudRim); cu.uMid.value.copy(cur.cloudMid);
    cu.uShade.value.copy(cur.cloudShade); cu.uDeep.value.copy(cur.cloudDeep);
    cu.uHaze.value.copy(cur.haze); cu.uSunDir.value.copy(curSunDir);
    for (const rw of [ridgeNear, ridgeMid, ridgeFar]) {
      rw.material.uniforms.uHaze.value.copy(cur.haze);
    }
    ridgeNear.material.uniforms.uBottom.value.copy(cur.mountainNear).multiplyScalar(0.86);
    ridgeNear.material.uniforms.uTop.value.copy(cur.mountainNear).lerp(cur.groundMid, 0.25);
    ridgeMid.material.uniforms.uBottom.value.copy(cur.mountainMid).multiplyScalar(0.86);
    ridgeMid.material.uniforms.uTop.value.copy(cur.mountainMid).lerp(cur.skyHorizon, 0.2);
    ridgeFar.material.uniforms.uBottom.value.copy(cur.mountainFar).multiplyScalar(0.86);
    ridgeFar.material.uniforms.uTop.value.copy(cur.mountainFar).lerp(cur.skyHorizon, 0.28);
    const sn = mountainRange.material.uniforms;
    sn.uSnow.value.copy(cur.snow); sn.uSnowShade.value.copy(cur.snowShade); sn.uRock.value.copy(cur.rock);
    sn.uRockDark.value.copy(cur.rock).multiplyScalar(0.55).lerp(cur.skyTop, 0.16);
    sn.uHaze.value.copy(cur.haze).lerp(cur.skyHorizon, 0.25); sn.uSunDir.value.copy(curSunDir);
    const fu = forestBands.mat.uniforms;
    fu.uNear.value.copy(cur.forestNear); fu.uFar.value.copy(cur.forestFar); fu.uLit.value.copy(cur.treeMid).lerp(cur.forestNear, 0.35);
    fu.uHaze.value.copy(cur.haze); fu.uSunDir.value.copy(curSunDir); fu.uHazeDensity.value = curFogDensity;
    const tu = terrain.material.uniforms;
    tu.uLight.value.copy(cur.groundLight); tu.uMid.value.copy(cur.groundMid); tu.uShadow.value.copy(cur.groundShadow);
    tu.uDeep.value.copy(cur.groundDeep); tu.uField.value.copy(cur.field); tu.uSand.value.copy(cur.sand);
    tu.uHaze.value.copy(cur.haze); tu.uSunDir.value.copy(curSunDir);
    tu.uHazeDensity.value = curFogDensity;
    const lu = lake.material.uniforms;
    lu.uDeep.value.copy(cur.waterDeep); lu.uShallow.value.copy(cur.waterShallow); lu.uSkyTop.value.copy(cur.skyTop); lu.uSkyMid.value.copy(cur.skyMid); lu.uSkyHorizon.value.copy(cur.skyHorizon);
    lu.uCloudLit.value.copy(cur.cloudLit); lu.uMountainFar.value.copy(cur.mountainFar).lerp(cur.skyTop, 0.18); lu.uSnow.value.copy(cur.snowShade).lerp(cur.snow, 0.55);
    lu.uShine.value.copy(cur.waterShine); lu.uHaze.value.copy(cur.haze); lu.uSunDir.value.copy(curSunDir);
    lu.uHazeDensity.value = curFogDensity;
    lakeShore.reedMat.uniforms.uHaze.value.copy(cur.haze); lakeShore.reedMat.uniforms.uHazeDensity.value = curFogDensity;
    const pu = pathMesh.material.uniforms;
    pu.uLight.value.copy(cur.pathLight); pu.uDark.value.copy(cur.pathDark); pu.uHaze.value.copy(cur.haze); pu.uHazeDensity.value = curFogDensity;
    const vlu = villageLanes.material.uniforms;
    vlu.uLight.value.copy(cur.pathLight).lerp(new THREE.Color('#f5e8ca'), 0.3); vlu.uDark.value.copy(cur.pathDark); vlu.uHaze.value.copy(cur.haze); vlu.uHazeDensity.value = curFogDensity;
    const gu = grass.mat.uniforms;
    gu.uRoot.value.copy(cur.grassRoot); gu.uBase.value.copy(cur.grassBase); gu.uTip.value.copy(cur.grassTip); gu.uLight.value.copy(cur.grassLight);
    gu.uStraw.value.copy(cur.straw); gu.uHaze.value.copy(cur.haze); gu.uHazeDensity.value = curFogDensity;
    const tru = trees.mat.uniforms;
    tru.uLit.value.copy(cur.treeLit); tru.uMid.value.copy(cur.treeMid); tru.uShadow.value.copy(cur.treeShadow); tru.uHaze.value.copy(cur.haze);
    tru.uSunDir.value.copy(curSunDir); tru.uHazeDensity.value = curFogDensity;

    // lights / fog
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround); hemi.intensity = curHemiIntensity;
    sun.color.copy(cur.sun); sun.intensity = curSunIntensity;
    sun.position.set(curSunDir.x * 320, Math.max(curSunDir.y, 0.2) * 320, curSunDir.z * 320 - 60);
    scene.fog.color.copy(cur.fog);
    scene.fog.density = curFogDensity;
    particles.seedMat.color.copy(cur.cloudLit);
  }
  const tmpColor = new THREE.Color();

  // scene fog（自定义材质都用手动 haze，fog 只影响标准材质的标准雾；指数雾让房子远处融进天色）
  scene.fog = new THREE.FogExp2(cur.fog.getHex(), curFogDensity);
  applyPalette(0.016);

  /* ---------------- character path helpers ---------------- */
  function placeTraveler(u, time, dt) {
    const c = curve.getPointAt(clamp(u, 0, 1));
    const tan = curve.getTangentAt(clamp(u, 0, 1));
    const gy = valleyHeight(c.x, c.z);
    const moving = dt > 0.0001;
    // 走 / 停之间平滑过渡（终章旅人站在草坡上看山谷）
    traveler.amp += ((moving ? 1 : 0) - traveler.amp) * Math.min(1, dt * 4.5 + (moving ? 0.02 : 0.14));
    traveler.walk += dt * 5.6;
    const ph = traveler.walk;
    const sw = Math.sin(ph) * traveler.amp;
    const cw = Math.cos(ph);
    traveler.group.position.set(c.x, gy + 0.02 + Math.abs(cw) * 0.035 * traveler.amp, c.z);
    traveler.group.rotation.y = Math.atan2(tan.x, tan.z);
    traveler.group.rotation.x = 0.05 * traveler.amp + 0.015;
    // 腿：髋前后摆 + 膝盖只往后弯（抬脚时弯得多）
    traveler.legL.rotation.x = sw * 0.58;
    traveler.legR.rotation.x = -sw * 0.58;
    traveler.kneeL.rotation.x = Math.max(0, -sw) * 0.95 + 0.06;
    traveler.kneeR.rotation.x = Math.max(0, sw) * 0.95 + 0.06;
    // 手臂与腿反向摆
    traveler.armL.rotation.x = -sw * 0.42 - 0.06;
    traveler.armR.rotation.x = sw * 0.42 - 0.06;
    traveler.elbowL.rotation.x = -0.22 - Math.max(0, -sw) * 0.3;
    traveler.elbowR.rotation.x = -0.22 - Math.max(0, sw) * 0.3;
    // 躯干 / 头 / 帽子的轻微起伏与摇摆
    const breathe = Math.sin(time * 1.3 + 0.5) * 0.012;
    const bounce = Math.abs(Math.sin(ph)) * 0.03 * traveler.amp;
    traveler.torso.position.y = 1.07 + bounce * 0.5;
    traveler.head.position.y = 1.53 + bounce * 0.8 + breathe;
    traveler.bun.position.y = 1.45 + bounce * 0.8 + breathe;
    traveler.hat.position.y = 1.67 + bounce * 0.9 + breathe + Math.sin(ph * 2) * 0.012 * traveler.amp;
    traveler.hat.rotation.x = -0.07 - 0.04 * traveler.amp + Math.sin(ph * 2 + 0.4) * 0.02 * traveler.amp;
    traveler.hat.rotation.z = Math.sin(ph) * 0.035 * traveler.amp;
    // 帽带飘带 & 披风
    const rsw = Math.sin(time * 3.3 + 0.7) * 0.28 + Math.cos(ph) * 0.14 * traveler.amp;
    traveler.ribbonL.rotation.x = 0.55 + windNow * 0.28 + rsw;
    traveler.ribbonL.rotation.z = 0.22 + Math.sin(time * 4.1) * 0.2;
    traveler.ribbonR.rotation.x = 0.45 + windNow * 0.24 + Math.sin(time * 3.7 + 1.1) * 0.26 + Math.cos(ph + 0.6) * 0.12 * traveler.amp;
    traveler.ribbonR.rotation.z = -0.26 + Math.sin(time * 4.6 + 0.5) * 0.22;
    traveler.capeUni.uTime.value = time;
    traveler.capeUni.uWind.value = 0.82 + 0.26 * windNow + 0.1 * traveler.amp;
    traveler.shadow.material.opacity = 0.46 + 0.06 * windNow;
    charU = clamp(u, 0, 1);
    return { pos: traveler.group.position, tan };
  }

  /* ---------------- camera scripts ---------------- */
  function chapterCamera(ch, lt) {
    const p = ease(clamp(lt / ch.dur, 0, 1));
    if (ch === CHAPTERS[0]) {
      // 第一章：高处大远景，慢慢向前推
      const pos = V3(lerp(10, 3, p), lerp(16.5, 11.5, p), lerp(112, 94, p));
      const target = V3(lerp(-2, -6, p), lerp(10, 8, p), lerp(-85, -95, p));
      return { pos, target, fov: 42 };
    }
    if (ch === CHAPTERS[1]) {
      // 第二章：贴近草叶的低机位横移
      const pos = V3(lerp(40, 25, p), valleyHeight(lerp(40, 25, p), lerp(40, 24, p)) + lerp(1.5, 2.2, ease(p)), lerp(40, 24, p));
      const target = V3(lerp(-6, -16, p), lerp(6, 7.5, p), lerp(-92, -104, p));
      return { pos, target, fov: 48 };
    }
    if (ch === CHAPTERS[2]) {
      // 第三章：草地低机位仰望积雨云与雪峰
      const px = lerp(12, -2, p), pz = lerp(28, 16, p);
      const pos = V3(px, valleyHeight(px, pz) + lerp(2.4, 3.0, p), pz);
      const target = V3(lerp(-28, -38, p), lerp(92, 104, p), -430);
      return { pos, target, fov: 50 };
    }
    if (ch === CHAPTERS[3]) {
      // 第四章：从湖坡高处慢慢横摇——先看白墙橘瓦的村庄与教堂，再摇到山丘上的风车
      const pos = V3(lerp(52, 26, p), lerp(25, 17, p), lerp(36, 0, p));
      const target = V3(lerp(-108, 92, p), lerp(12, 25, p), lerp(-146, -140, p));
      return { pos, target, fov: 44 };
    }
    if (ch === CHAPTERS[4]) {
      // 第五章：跟在草帽旅人身后偏右，像一台慢慢跟着走的摄影机
      const c = curve.getPointAt(clamp(charU, 0, 1));
      const tan = curve.getTangentAt(clamp(charU, 0, 1));
      const gy = valleyHeight(c.x, c.z);
      const side = 1.15 + 0.3 * Math.sin(lt * 0.5 + 0.5);
      const nx = tan.z, nz = -tan.x; // 右侧方向
      const back = 8.6;
      const px = c.x - tan.x * back + nx * side, pz = c.z - tan.z * back + nz * side;
      const py = Math.max(valleyHeight(px, pz) + 1.45, gy + 3.15);
      return {
        pos: V3(px, py, pz),
        target: V3(c.x + tan.x * 9.5, gy + 1.05 + 0.3 * Math.sin(lt * 0.45), c.z + tan.z * 9.5),
        fov: 43,
      };
    }
    // FINALE：站在旅人身后，慢慢推近——旅人、左侧村庄、右侧风车与湖面、正中雪山同框
    const pz0 = lerp(26.0, 23.6, p), px0 = lerp(-2.0, -1.0, p);
    const py0 = valleyHeight(px0, pz0) + lerp(3.15, 2.95, p);
    return {
      pos: V3(px0, py0, pz0),
      target: V3(lerp(4, 6, p), lerp(7.5, 8.5, p), -124),
      fov: 50,
    };
  }

  /* ---------------- chapter switching / UI ---------------- */
  function chapterStartIndex(idx) {
    let s = 0;
    for (let i = 0; i < idx; i++) s += CHAPTERS[i].dur;
    return s;
  }

  function updateUI(ch, lt) {
    if (!ui.root) return;
    // 章节胶囊
    const badgeKey = `${ch.badge}|${ch.label}`;
    if (badgeKey !== lastBadgeKey) {
      lastBadgeKey = badgeKey;
      if (ui.badge) ui.badge.textContent = ch.badge;
      if (ui.label) ui.label.textContent = ch.label;
    }
    // 右侧卡片
    const cardKey = `${ch.kicker}|${ch.title}|${ch.bullets.join('|')}`;
    if (cardKey !== lastCardKey) {
      lastCardKey = cardKey;
      if (ui.kicker) ui.kicker.textContent = ch.kicker;
      if (ui.cardTitle) ui.cardTitle.textContent = ch.title;
      if (ui.cardList) ui.cardList.innerHTML = ch.bullets.map((b) => `<li>${b}</li>`).join('');
    }
    // 字幕
    let sub = '';
    for (const s of ch.subs) if (lt >= s[0] && lt <= s[1]) { sub = s[2]; break; }
    const subKey = sub + '|' + (sub ? 'on' : 'off');
    if (subKey !== lastSubKey) {
      lastSubKey = subKey;
      if (ui.subText) ui.subText.textContent = sub;
      if (ui.sub) ui.sub.classList.toggle('show', !!sub);
    }
    // 色板栏（FINALE 出现；其它章节也允许按 1–4 瞬切）
    const showPal = !!ch.paletteCycle;
    if (ui.palettes) ui.palettes.classList.toggle('show', showPal || manualPaletteT > 0);
    const palKey = String(paletteIndex);
    if (palKey !== lastPaletteKey) {
      lastPaletteKey = palKey;
      if (ui.palettes) {
        for (const b of ui.palettes.querySelectorAll('button[data-palette]')) b.classList.toggle('active', Number(b.dataset.palette) === paletteIndex);
      }
    }
    // 开场标题
    const titleT = enteredAt;
    if (ui.title) ui.title.classList.toggle('show', titleT > 0 && titleT < 3.6);
    // 淡入淡出遮罩
    if (ui.fade) ui.fade.style.opacity = String(clamp(fadeT, 0, 1) * 0.8);
    // 切章时的 UI 入场
    if (ui.card) ui.card.classList.toggle('show', lt > 0.45);
    if (ui.root) {
      ui.root.classList.toggle('ui-hidden', uiHidden);
      const palOn = (showPal || manualPaletteT > 0) && !uiHidden;
      if (ui.palettes) ui.palettes.classList.toggle('show', palOn);
      // 色板条出现时把右侧卡片往下让一格，避免叠在一起
      ui.root.classList.toggle('pal-visible', palOn);
    }
  }

  function enterChapter(idx, time) {
    chapterIdx = ((idx % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length;
    chapterTime = 0;
    const ch = CHAPTERS[chapterIdx];
    // 换章时角色回到本章起点
    placeTraveler(ch.char.u, time, 0);
    // 前五章统一用 15:30 午后（第一次进第六章会自动开始轮换色板）
    if (!ch.paletteCycle) { paletteTarget = 1; manualPaletteT = 0; }
    else { paletteTarget = 0; manualPaletteT = 0; }
    fadeT = 1;
    lastSubKey = '';
    lastBadgeKey = '';
    lastCardKey = '';
    lastPaletteKey = '';
    ui.root?.classList.remove('chapter-in');
    // 等一帧再加动画类，使卡片重新滑入
    requestAnimationFrame(() => ui.root?.classList.add('chapter-in'));
  }

  /* ---------------- main update ---------------- */
  function update(dt, time) {
    const adv = paused ? 0 : Math.min(dt, 0.08);
    if (enteredAt > 0) enteredAt += adv;
    if (fadeT > 0) fadeT = Math.max(0, fadeT - adv * 2.4);
    if (manualPaletteT > 0) manualPaletteT = Math.max(0, manualPaletteT - adv);
    if (adv > 0) {
      t += adv;
      if (t >= LOOP_DUR) t -= LOOP_DUR;
      // 找当前章节
      let acc = 0, idx = 0;
      for (let i = 0; i < CHAPTERS.length; i++) {
        if (t < acc + CHAPTERS[i].dur) { idx = i; break; }
        acc += CHAPTERS[i].dur;
      }
      const ch = CHAPTERS[idx];
      const lt = t - acc;
      if (idx !== chapterIdx) {
        enterChapter(idx, time);
        chapterTime = lt;
      } else {
        chapterTime = lt;
      }
    }
    const ch = CHAPTERS[Math.max(0, chapterIdx)];
    const lt = chapterTime;

    // 风：几组慢波叠成一阵一阵的谷风，阵风大时草浪和披风一起鼓起来
    windNow = 1.0 + 0.26 * Math.sin(time * 0.43 + 0.7) + 0.16 * Math.sin(time * 0.91 + 2.1) + 0.09 * Math.sin(time * 1.7 + 4.2);
    windNow = clamp(windNow, 0.55, 1.5);

    // 色板：FINALE 自动轮换，或手动固定
    if (ch.paletteCycle && manualPaletteT <= 0 && adv > 0) {
      const cyc = Math.floor(lt / 5.0) % 4;
      paletteTarget = cyc;
    }
    applyPalette(adv || 0.016);

    // 时间给各着色器
    grass.mat.uniforms.uTime.value = time;
    grass.mat.uniforms.uWind.value = windNow;
    terrain.material.uniforms.uHazeDensity.value = curFogDensity;
    terrain.material.uniforms.uTime.value = time;
    clouds.material.uniforms.uTime.value = time;
    pathMesh.material.uniforms.uTime.value = time;
    lake.material.uniforms.uTime.value = time;
    lakeShore.reedMat.uniforms.uTime.value = time;
    lakeShore.reedMat.uniforms.uWind.value = windNow;
    trees.mat.uniforms.uTime.value = time;
    sky.material.uniforms.uTime.value = time;
    sky.position.copy(camera.position);
    clouds.rotation.y = time * 0.003;
    windmill.hub.rotation.z = -time * 0.42 * (0.75 + 0.25 * windNow);
    if (village.userData.update) village.userData.update(time);

    // 旅人沿着小路往前走
    const charSpeed = paused ? 0 : ch.char.v;
    const targetU = ch.char.u + ch.char.v * lt;
    placeTraveler(clamp(targetU, 0, 0.985), time, paused ? 0 : dt);

    // 相机（inspectCam 仅用于取景 / 验收截图时临时固定机位）
    const cam = inspectCam || chapterCamera(ch, lt);
    camPos.copy(cam.pos);
    camTarget.copy(cam.target);
    // 轻微呼吸感与风摆
    camPos.x += Math.sin(time * 0.37) * 0.05;
    camPos.y += Math.sin(time * 0.53 + 1.2) * 0.035;
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // 云 / 鸟 / 蒲公英
    for (const b of birds) {
      const a = time * b.speed + b.ph;
      const x = b.cx + Math.cos(a) * b.r;
      const z = b.cz + Math.sin(a) * b.r;
      b.sprite.position.set(x, b.y + Math.sin(a * 2.1) * 3.2, z);
      const fl = 0.72 + 0.2 * Math.sin(time * 5.2 * b.flap + b.ph);
      const bs = b.size || 3.6;
      b.sprite.scale.set(bs, bs * 0.5 * fl, 1);
    }
    // 蝴蝶：绕着一小片花打转，翅膀一开一合
    for (const bf of butterflies) {
      const a = time * bf.sp + bf.ph;
      const bx = bf.hx + Math.cos(a) * bf.r + Math.sin(a * 2.3) * 0.6;
      const bz = bf.hz + Math.sin(a * 1.3) * bf.r * 0.8 + Math.cos(a * 2.9) * 0.4;
      const by = valleyHeight(bx, bz) + 0.72 + Math.sin(a * 3.1) * 0.26 + Math.sin(time * 1.7 + bf.ph) * 0.1;
      bf.sprite.position.set(bx, by, bz);
      const flap = 0.55 + 0.45 * Math.abs(Math.sin(time * 11.0 * bf.fr + bf.ph));
      bf.sprite.scale.set(0.34 * flap, 0.27, 1);
    }
    const posAttr = particles.geo.getAttribute('position');
    const cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < particles.meta.length; i++) {
      const m = particles.meta[i];
      const span = 84;
      let x = m.x + time * m.sp * 1.05 + Math.sin(time * m.fr + m.ph) * 1.7;
      let z = m.z + time * m.sp * 0.38 + Math.cos(time * m.fr * 0.8 + m.ph) * 1.3;
      let y = m.y + Math.sin(time * m.fr * 1.3 + m.ph) * 0.8;
      x = (((x - cx + span / 2) % span) + span) % span + cx - span / 2;
      z = (((z - cz + span / 2) % span) + span) % span + cz - span / 2;
      posAttr.setXYZ(i, x, y + 0.6, z);
    }
    posAttr.needsUpdate = true;

    // UI
    updateUI(ch, lt);
    // fade 衰减在 paused 时也继续回落一点
    if (paused && fadeT > 0) { fadeT = Math.max(0, fadeT - dt * 2.4); if (ui.fade) ui.fade.style.opacity = String(fadeT * 0.8); }

    return { exposure: curExposure, bloom: 0.14, palette: paletteTarget, chapter: chapterIdx };
  }

  function setPalette(i, manual = false) {
    const idx = ((Number(i) | 0) % 4 + 4) % 4;
    paletteTarget = idx;
    if (manual) manualPaletteT = 7.0;
    lastPaletteKey = '';
  }
  function setChapter(i, time = 0) {
    const idx = ((Number(i) | 0) % CHAPTERS.length + CHAPTERS.length) % CHAPTERS.length;
    t = chapterStartIndex(idx);
    enterChapter(idx, time);
    if (ui.root) ui.root.classList.add('chapter-in');
  }
  function nextChapter(time = 0, dir = 1) {
    setChapter((Math.max(0, chapterIdx) + dir + CHAPTERS.length) % CHAPTERS.length, time);
  }
  function start() {
    t = 0;
    chapterIdx = -1;
    enteredAt = 0.0001;
    paused = false;
    uiHidden = false;
    fadeT = 1;
    manualPaletteT = 0;
    paletteTarget = 1;
    paletteIndex = 1;
    lastSubKey = lastCardKey = lastBadgeKey = lastPaletteKey = '';
    if (ui.root) {
      ui.root.classList.add('show');
      ui.root.classList.remove('ui-hidden');
      ui.root.setAttribute('aria-hidden', 'false');
    }
    enterChapter(0, 0);
    update(0.016, 0);
  }
  function stop() {
    paused = false;
    uiHidden = false;
    if (ui.root) {
      ui.root.classList.remove('show');
      ui.root.setAttribute('aria-hidden', 'true');
    }
  }
  function setPaused(p) {
    paused = !!p;
  }
  function setUiHidden(h) {
    uiHidden = !!h;
    if (ui.root) ui.root.classList.toggle('ui-hidden', uiHidden);
  }
  function setAspect(aspect) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  function setInspect(pos, target, fov = 45) {
    inspectCam = pos ? { pos: V3(pos[0], pos[1], pos[2]), target: V3(target[0], target[1], target[2]), fov } : null;
  }
  function info() {
    const ch = CHAPTERS[Math.max(0, chapterIdx)] || CHAPTERS[0];
    return {
      active: !!(ui.root && ui.root.classList.contains('show')),
      chapter: Math.max(0, chapterIdx),
      chapters: CHAPTERS.length,
      chapterLabel: ch.label,
      cardTitle: ch.title,
      palette: paletteIndex,
      paletteName: VALLEY_PALETTES[paletteIndex].name,
      time: Math.round(t * 100) / 100,
      loop: LOOP_DUR,
      paused,
      uiHidden,
      wind: Math.round(windNow * 100) / 100,
      charU: Math.round(charU * 1000) / 1000,
      grass: grass.count,
      tallGrass: grass.tall,
      flowers: flowers.total,
      trees: trees.count,
      bushes: trees.bushes,
      cloudPuffs: clouds.geometry.attributes.aCenter.count,
      forest: forestBands.count,
      snowPeak: true,
      mountains: true,
      reeds: lakeShore.reeds,
      butterflies: butterflies.length,
    };
  }

  return {
    scene, camera, update, start, stop, setPaused, setPalette, setChapter, nextChapter, setUiHidden, setAspect, setInspect, info,
    chapters: CHAPTERS, palettes: VALLEY_PALETTES,
  };
}
