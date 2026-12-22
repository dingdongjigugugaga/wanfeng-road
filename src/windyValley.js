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
    skyTop: '#1474dc', skyHorizon: '#9ad8f5', haze: '#b9def0', glow: '#fff6d8', sun: '#fffbe9', sunDir: [-0.35, 0.68, -0.45],
    groundLight: '#8fd457', groundMid: '#4fb546', groundShadow: '#2a844e', groundDeep: '#1f6d4b', sand: '#d9cfa2',
    grassRoot: '#226f38', grassBase: '#4daf42', grassTip: '#b8ea5c', grassLight: '#dff284',
    pathLight: '#eadfbe', pathDark: '#c9b88e',
    cloudLit: '#ffffff', cloudMid: '#dceafa', cloudShade: '#9ab8e2', cloudDeep: '#6c8cc4',
    treeLit: '#9fd65f', treeMid: '#41984a', treeShadow: '#1d6545',
    mountainNear: '#54927b', mountainMid: '#5f98a6', mountainFar: '#7da8c4', snow: '#f8fcff',
    waterDeep: '#2a79b6', waterShallow: '#7fd0dd', waterShine: '#eafaff',
    fog: '#b6daeb', fogDensity: 0.00105, exposure: 1.05, hemiSky: '#d8efff', hemiGround: '#78a364', sunIntensity: 2.15, hemiIntensity: 0.8,
  },
  {
    id: 'afternoon', name: '15:30 午后', short: '午后',
    skyTop: '#1d6fd0', skyHorizon: '#e6e2c6', haze: '#d8e0d2', glow: '#ffe6b0', sun: '#ffe4a8', sunDir: [-0.5, 0.52, -0.5],
    groundLight: '#82c950', groundMid: '#4da743', groundShadow: '#2c7f4a', groundDeep: '#226c4c', sand: '#dfd0a4',
    grassRoot: '#246c38', grassBase: '#4fae40', grassTip: '#b4e658', grassLight: '#dbf07a',
    pathLight: '#f0dfba', pathDark: '#cdb78c',
    cloudLit: '#fffbf0', cloudMid: '#e8eaf2', cloudShade: '#93a9d4', cloudDeep: '#6680b4',
    treeLit: '#a5d85f', treeMid: '#469a4a', treeShadow: '#1f6545',
    mountainNear: '#548a72', mountainMid: '#6b9096', mountainFar: '#88a3b8', snow: '#fff4ea',
    waterDeep: '#356fa4', waterShallow: '#88c7cf', waterShine: '#fff0d2',
    fog: '#cfe0dc', fogDensity: 0.00115, exposure: 1.04, hemiSky: '#e6ebf0', hemiGround: '#8aa262', sunIntensity: 2.35, hemiIntensity: 0.8,
  },
  {
    id: 'golden', name: '19:00 黄金', short: '黄金',
    skyTop: '#2850a8', skyHorizon: '#ffb970', haze: '#e9b587', glow: '#ffb45f', sun: '#ffbf75', sunDir: [-0.72, 0.28, -0.42],
    groundLight: '#e0c258', groundMid: '#6f9a45', groundShadow: '#326848', groundDeep: '#265a49', sand: '#e4bd88',
    grassRoot: '#356a3a', grassBase: '#7c9e45', grassTip: '#f6d96a', grassLight: '#fbe894',
    pathLight: '#f4d5a4', pathDark: '#cb9f72',
    cloudLit: '#fff0d4', cloudMid: '#ffcf9a', cloudShade: '#a8789f', cloudDeep: '#6f588f',
    treeLit: '#cdbf5e', treeMid: '#528648', treeShadow: '#285649',
    mountainNear: '#667a75', mountainMid: '#7a7996', mountainFar: '#9488b0', snow: '#ffe8dc',
    waterDeep: '#3d6099', waterShallow: '#e3b18f', waterShine: '#ffd79a',
    fog: '#e6b88f', fogDensity: 0.00125, exposure: 1.02, hemiSky: '#ffe2c2', hemiGround: '#857354', sunIntensity: 2.55, hemiIntensity: 0.72,
  },
  {
    id: 'sunset', name: '20:15 日落', short: '日落',
    skyTop: '#202e72', skyHorizon: '#ff7f80', haze: '#c98eab', glow: '#ff8d7d', sun: '#ff9c84', sunDir: [-0.78, 0.16, -0.5],
    groundLight: '#cc9752', groundMid: '#55874a', groundShadow: '#2a5550', groundDeep: '#234a4e', sand: '#c99986',
    grassRoot: '#2b5440', grassBase: '#547f47', grassTip: '#e0ad66', grassLight: '#f0c886',
    pathLight: '#e3b69a', pathDark: '#b18483',
    cloudLit: '#ffd0be', cloudMid: '#dc97ae', cloudShade: '#8069a4', cloudDeep: '#54508a',
    treeLit: '#b58f5a', treeMid: '#44674c', treeShadow: '#23424b',
    mountainNear: '#4a636d', mountainMid: '#5d6990', mountainFar: '#766fa6', snow: '#ffe4e4',
    waterDeep: '#36558d', waterShallow: '#dd9bab', waterShine: '#ffc3b0',
    fog: '#c68aa8', fogDensity: 0.00135, exposure: 1.0, hemiSky: '#f4c4d2', hemiGround: '#686362', sunIntensity: 2.2, hemiIntensity: 0.68,
  },
];

const PAL_KEYS = [
  'skyTop', 'skyHorizon', 'haze', 'glow', 'sun', 'groundLight', 'groundMid', 'groundShadow', 'groundDeep', 'sand',
  'grassRoot', 'grassBase', 'grassTip', 'grassLight', 'pathLight', 'pathDark',
  'cloudLit', 'cloudMid', 'cloudShade', 'cloudDeep', 'treeLit', 'treeMid', 'treeShadow',
  'mountainNear', 'mountainMid', 'mountainFar', 'snow', 'waterDeep', 'waterShallow', 'waterShine',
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
`;

/* ------------------------------------------------------------------ */
/* sky                                                                 */
/* ------------------------------------------------------------------ */

function makeSky() {
  const geo = new THREE.SphereGeometry(1250, 40, 22);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#3389d8') },
      uHorizon: { value: new THREE.Color('#f0e4bd') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uGlow: { value: new THREE.Color('#ffe6b0') },
      uSun: { value: new THREE.Color('#ffe4a8') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.52, -0.5).normalize() },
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
      uniform vec3 uTop, uHorizon, uHaze, uGlow, uSun, uSunDir, uCloudWisp;
      uniform float uTime;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        // 地平线附近保留一点暖色，往上很快转成清澈的蓝（ACES 会把大面积的亮色洗淡）
        float t = pow(clamp(h * 1.55, 0.0, 1.0), 0.5);
        vec3 col = mix(uHorizon, uTop, t);
        // 地平线附近的一层亮雾
        col = mix(col, uHaze, (1.0 - smoothstep(0.0, 0.16, h)) * 0.34);
        // 太阳周围的大范围暖光 + 太阳本体
        float sd = max(dot(dir, normalize(uSunDir)), 0.0);
        col = mix(col, uGlow, pow(sd, 5.0) * 0.36 + pow(sd, 26.0) * 0.3);
        col += uSun * pow(sd, 360.0) * 0.95;
        // 高空淡淡的手绘云丝
        float ang = atan(dir.x, -dir.z);
        float wisp = fbm3(vec2(ang * 3.2 + uTime * 0.006, h * 5.5));
        wisp = smoothstep(0.52, 0.78, wisp) * smoothstep(0.08, 0.3, h) * (1.0 - smoothstep(0.55, 0.95, h));
        col = mix(col, uCloudWisp, wisp * 0.2);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  // 让高空云丝有一个可更新的颜色
  mat.uniforms.uCloudWisp = { value: new THREE.Color('#fff7e6') };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* clouds: instanced cumulus puffs with 4 posterized bands             */
/* ------------------------------------------------------------------ */

function makeClouds() {
  const base = new THREE.SphereGeometry(1, 18, 12);
  const centers = [], scales = [], tones = [];
  const rng = makeRng(7731);

  const addCluster = (angleDeg, dist, baseH, width, height, count, seedShift = 0) => {
    const a = (angleDeg * Math.PI) / 180;
    const cx = Math.sin(a) * dist;
    const cz = -Math.cos(a) * dist;
    const r = makeRng(9000 + Math.round(angleDeg * 13 + dist) + seedShift);
    // 低层 4 个大团
    for (let i = 0; i < 4; i++) {
      const sx = (i - 1.5) / 1.5;
      const rad = width * r.range(0.17, 0.24);
      centers.push(cx + sx * width * 0.34 + r.range(-8, 8), baseH + rad * 0.42 + r.range(-6, 6), cz + r.range(-16, 16));
      scales.push(rad * 1.12, rad * r.range(0.72, 0.9), rad);
      tones.push(r());
    }
    // 中层 3 团
    for (let i = 0; i < 3; i++) {
      const sx = (i - 1) / 1;
      const rad = width * r.range(0.16, 0.21);
      centers.push(cx + sx * width * 0.22 + r.range(-10, 10), baseH + height * 0.42 + r.range(-6, 8), cz + r.range(-14, 14));
      scales.push(rad * 1.08, rad * r.range(0.85, 1.0), rad);
      tones.push(r());
    }
    // 塔顶 2~3 团，堆成高耸的积雨云
    const tops = Math.min(count, 3);
    for (let i = 0; i < tops; i++) {
      const sx = (i - (tops - 1) / 2) * 0.8;
      const rad = width * (0.135 - i * 0.012) * r.range(0.9, 1.12);
      centers.push(cx + sx * width * 0.16 + r.range(-8, 8), baseH + height * (0.72 + i * 0.1) + r.range(-4, 4), cz + r.range(-12, 12));
      scales.push(rad, rad * r.range(0.95, 1.14), rad);
      tones.push(r());
    }
  };

  // 北面（主视角）几座最壮观的积雨云
  addCluster(-58, 640, 92, 240, 155, 3, 11);
  addCluster(-28, 760, 110, 280, 190, 3, 23);
  addCluster(-4, 850, 120, 230, 160, 3, 37);
  addCluster(24, 700, 96, 250, 170, 3, 41);
  addCluster(52, 650, 86, 210, 130, 3, 53);
  addCluster(-86, 600, 80, 190, 120, 3, 61);
  addCluster(84, 610, 88, 210, 135, 3, 73);
  // 四周其余方位，镜头转到哪里都有云
  addCluster(118, 690, 90, 230, 150, 3, 83);
  addCluster(152, 730, 100, 250, 160, 3, 97);
  addCluster(186, 700, 92, 240, 160, 3, 101);
  addCluster(220, 720, 104, 260, 165, 3, 113);
  addCluster(252, 660, 88, 220, 140, 3, 127);
  addCluster(286, 690, 96, 230, 155, 3, 131);
  addCluster(318, 660, 86, 220, 140, 3, 139);
  // 低矮的远云带，压在地平线上
  for (let i = 0; i < 10; i++) {
    const a = -85 + i * 19 + rng.range(-4, 4);
    addCluster(a, 880, 54 + rng.range(-8, 12), 200 + rng.range(-25, 35), 58 + rng.range(-10, 16), 2, i * 7);
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(centers), 3));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(new Float32Array(scales), 3));
  geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 1));
  geo.instanceCount = tones.length;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLit: { value: new THREE.Color('#fff4dc') },
      uMid: { value: new THREE.Color('#f0e6d6') },
      uShade: { value: new THREE.Color('#b8b9d6') },
      uDeep: { value: new THREE.Color('#8d96c0') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.52, -0.5).normalize() },
      uHazeDensity: { value: 0.0012 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute vec3 aScale;
      attribute float aTone;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vTone;
      void main() {
        vec3 p = position;
        vec3 wp = aCenter + p * aScale;
        vN = normalize(p / (aScale + 0.0001));
        vWorldPos = wp;
        vTone = aTone;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLit, uMid, uShade, uDeep, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vTone;
      ${NOISE_GLSL}
      void main() {
        vec3 n = normalize(vN);
        float ndl = dot(n, normalize(uSunDir + vec3(0.0, 0.35, 0.0)));
        float lump = (vnoise(vWorldPos.xz * 0.028 + vWorldPos.y * 0.021) - 0.5) * 0.34;
        float lit = n.y * 0.52 + ndl * 0.42 + 0.2 + lump + (vTone - 0.5) * 0.12;
        float b1 = smoothstep(0.28, 0.36, lit);
        float b2 = smoothstep(0.5, 0.58, lit);
        float b3 = smoothstep(0.71, 0.79, lit);
        vec3 c = mix(uDeep, uShade, b1);
        c = mix(c, uMid, b2);
        c = mix(c, uLit, b3);
        c = mix(c, uLit, smoothstep(0.45, 0.9, n.y) * 0.28);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.16);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  mat.uniforms.uHazeDensity.value = 0.0007;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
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

function makeSnowPeak() {
  let g = new THREE.ConeGeometry(185, 345, 11, 6, false);
  g = g.toNonIndexed();
  g.translate(0, 172.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = y / 345;
    const a = Math.atan2(z, x);
    const jag = 1 + 0.16 * Math.sin(a * 3 + 0.7) + 0.1 * Math.sin(a * 5 + 2.1) + 0.12 * (vnoise2(Math.cos(a) * 4 + 3, h * 8) - 0.5);
    x *= jag; z *= jag * 0.82;
    // 雪峰略向一侧偏，峰顶更尖
    x += 14 * Math.pow(1 - h, 1.5) + 6 * Math.sin(a * 2);
    z += 10 * Math.pow(1 - h, 1.5);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSnow: { value: new THREE.Color('#fff2e6') },
      uRock: { value: new THREE.Color('#7c8ba4') },
      uRockDark: { value: new THREE.Color('#546887') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.52, -0.5).normalize() },
      uHazeDensity: { value: 0.0012 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vH;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vH = clamp(position.y / 345.0, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSnow, uRock, uRockDark, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vH;
      ${NOISE_GLSL}
      void main() {
        vec3 n = normalize(vN);
        float sun = clamp(dot(n, normalize(uSunDir + vec3(0.0, 0.4, 0.0))) * 0.5 + 0.55, 0.0, 1.0);
        float snowLine = 0.54 + (vnoise(vWorldPos.xz * 0.02 + 4.0) - 0.5) * 0.2 + (vnoise(vWorldPos.xz * 0.08) - 0.5) * 0.08;
        float snow = smoothstep(snowLine - 0.04, snowLine + 0.04, vH);
        vec3 rock = mix(uRockDark, uRock, smoothstep(0.25, 0.8, sun));
        rock = mix(rock, uRock * 1.16, smoothstep(0.58, 0.78, sun) * 0.55);
        vec3 c = mix(rock, uSnow, snow);
        c = mix(c, c * 0.86, (1.0 - sun) * 0.35 * (1.0 - snow));
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, clamp(hz * 0.5 + 0.03, 0.0, 0.38));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.set(-62, -14, -605);
  mesh.rotation.y = 0.35;
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* terrain                                                             */
/* ------------------------------------------------------------------ */

function makeTerrain() {
  const size = 980, seg = 190;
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
      uLight: { value: new THREE.Color('#d2e46a') },
      uMid: { value: new THREE.Color('#72c04c') },
      uShadow: { value: new THREE.Color('#32864f') },
      uDeep: { value: new THREE.Color('#236d6a') },
      uSand: { value: new THREE.Color('#dfd0a4') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.52, -0.5).normalize() },
      uHazeDensity: { value: 0.00145 },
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
      uniform vec3 uLight, uMid, uShadow, uDeep, uSand, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vWorldPos;
      varying vec3 vN;
      ${NOISE_GLSL}
      void main() {
        vec2 p = vWorldPos.xz;
        vec3 n = normalize(vN);
        float sun = clamp(dot(n, normalize(uSunDir)) * 0.62 + 0.46, 0.0, 1.0);
        // 手绘笔触：沿坡面拉长的椭圆色块
        float brush = fbm3(vec2(p.x * 0.09 + p.y * 0.02, p.y * 0.18));
        float brush2 = fbm3(vec2(p.x * 0.32 - p.y * 0.11, p.y * 0.11 + 3.7));
        float blot = vnoise(vec2(p.x * 0.55 + p.y * 0.12, p.y * 0.22 + 8.0));
        float lightK = clamp(sun + (brush - 0.5) * 0.42 + (brush2 - 0.5) * 0.22, 0.0, 1.0);
        vec3 c = mix(uShadow, uMid, smoothstep(0.18, 0.52, lightK));
        c = mix(c, uLight, smoothstep(0.5, 0.86, lightK + (blot - 0.5) * 0.2));
        // 低洼与背阴处的深绿
        c = mix(c, uDeep, smoothstep(0.52, 0.78, brush2) * (1.0 - sun * 0.6) * 0.55);
        // 高处/远坡偏黄绿，受光更亮
        float high = smoothstep(8.0, 42.0, vWorldPos.y);
        c = mix(c, uLight * 1.04, high * 0.2 * sun);
        // 草皮细纹：给近景草地一点手绘草丝感，避免大片纯色
        float turf = vnoise(vec2(p.x * 1.9 + p.y * 0.5, p.y * 2.4 + 1.7)) * 0.58 + vnoise(vec2(p.x * 4.4 - p.y * 1.3, p.y * 3.7 + 5.0)) * 0.42;
        // 湖岸浅色沙地与水下湖床只出现在湖盆附近（谷底其它低洼草地仍是绿的）
        float ld = length((p - vec2(${LAKE.x.toFixed(1)}, ${LAKE.z.toFixed(1)})) / vec2(${LAKE.rx.toFixed(1)}, ${LAKE.rz.toFixed(1)}));
        float nearLake = 1.0 - smoothstep(0.9, 1.16, ld);
        float shore = nearLake * (1.0 - smoothstep(-0.95, -0.35, vWorldPos.y - 0.15));
        c *= mix(0.86 + 0.28 * turf, 1.0, shore);
        c = mix(c, uSand, shore * 0.78);
        c = mix(c, uDeep * 0.55, nearLake * smoothstep(-1.0, -2.2, vWorldPos.y) * 0.85);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.72);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* lake                                                                */
/* ------------------------------------------------------------------ */

function makeLake() {
  const geo = new THREE.CircleGeometry(1, 72);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uDeep: { value: new THREE.Color('#356fa4') },
      uShallow: { value: new THREE.Color('#88c7cf') },
      uSkyTop: { value: new THREE.Color('#3389d8') },
      uSkyHorizon: { value: new THREE.Color('#f0e4bd') },
      uCloudLit: { value: new THREE.Color('#fff4dc') },
      uShine: { value: new THREE.Color('#fff0d2') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.52, -0.5).normalize() },
      uLake: { value: new THREE.Vector3(LAKE.x, 0, LAKE.z) },
      uTime: { value: 0 },
      uHazeDensity: { value: 0.00145 },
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
      uniform vec3 uDeep, uShallow, uSkyTop, uSkyHorizon, uCloudLit, uShine, uHaze, uSunDir, uLake;
      uniform float uTime, uHazeDensity;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        vec2 p = vWorldPos.xz;
        vec2 rel = (p - uLake.xz) / vec2(${LAKE.rx.toFixed(1)}, ${LAKE.rz.toFixed(1)});
        float r = length(rel);
        float n1 = fbm3(vec2(p.x * 0.12 + uTime * 0.12, p.y * 0.22 - uTime * 0.18));
        float n2 = vnoise(vec2(p.x * 0.75 - uTime * 0.45, p.y * 0.55 + uTime * 0.3));
        float n3 = vnoise(vec2(p.x * 2.1 + uTime * 0.8, p.y * 1.6 - uTime * 0.6));
        // 天空倒影：靠近对岸映远山/天空，近处映云
        vec3 skyRef = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.8, clamp(0.55 + (rel.y + 0.4) * 0.5 + (n1 - 0.5) * 0.3, 0.0, 1.0)));
        float cloud = smoothstep(0.46, 0.64, fbm3(vec2(p.x * 0.055 + uTime * 0.02, p.y * 0.07 + 3.4)));
        skyRef = mix(skyRef, uCloudLit, cloud * 0.6);
        vec3 body = mix(uDeep, uShallow, smoothstep(0.25, 1.0, r + (n1 - 0.5) * 0.2));
        vec3 col = mix(body, skyRef, 0.56 + (n2 - 0.5) * 0.1);
        // 细碎波光与太阳高光
        float ripple = smoothstep(0.62, 0.86, n2 * 0.62 + n3 * 0.38);
        col += uShine * ripple * 0.22;
        vec3 v = normalize(cameraPosition - vWorldPos);
        vec3 hv = normalize(v + normalize(uSunDir));
        float spec = pow(max(n3 * hv.y, 0.0), 24.0) * 1.2 + pow(max(dot(reflect(-v, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 0.0), 48.0) * 0.8;
        col += uShine * spec * (0.35 + 0.65 * ripple);
        // 岸边一圈浅色水线
        col = mix(col, uShallow * 1.1, (1.0 - smoothstep(0.86, 1.02, r)) * 0.32);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        col = mix(col, uHaze, hz * 0.7);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(LAKE.x, LAKE.y, LAKE.z);
  mesh.scale.set(LAKE.rx * 1.02, 1, LAKE.rz * 1.02);
  mesh.renderOrder = 0;
  return mesh;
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
  const segs = 4;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const y = i / segs;
    const hw = 0.5 * Math.pow(1 - y, 0.62) + 0.02;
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
  const roots = [], sizes = [], yaws = [], phases = [], tints = [];
  const pathPts = pathInfo.pts;
  const nearPath = (x, z, lim) => {
    let best = 1e9;
    for (let i = 0; i < pathPts.length; i++) {
      const dx = x - pathPts[i][0], dz = z - pathPts[i][1];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return best < lim * lim;
  };
  const LAKE_LIM = 1.07;
  const tryAdd = (x, z, height, width) => {
    const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    if (ld < LAKE_LIM) return false;
    const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
    if (vd < 0.9) return false;
    const wd = Math.hypot(x - WINDMILL.x, z - WINDMILL.z);
    if (wd < 9) return false;
    if (nearPath(x, z, 0.98)) return false;
    const y = valleyHeight(x, z);
    if (y > 40) return false;
    roots.push(x, y + 0.01, z);
    sizes.push(width, height);
    yaws.push(rng() * TAU);
    phases.push(rng());
    tints.push(rng());
    return true;
  };
  // 一簇一簇的草：先抽簇心，再在旁边长 7~11 根。
  // 权重：谷底主体 / 第二章低机位前景 / 小路与旅人走廊 / 四周山坡，近景密、远景疏，铺成一整片草海
  const zones = [
    { w: 0.40, x0: -54, x1: 70, z0: -118, z1: 86 },
    { w: 0.24, x0: 8, x1: 54, z0: 4, z1: 58 },
    { w: 0.16, x0: -46, x1: 34, z0: -108, z1: 32 },
    { w: 0.20, x0: -104, x1: 118, z0: -138, z1: 116 },
  ];
  let made = 0;
  let guard = 0;
  const target = 88000;
  while (made < target && guard++ < 36000) {
    let pick = rng(), zi = 0;
    while (zi < zones.length - 1 && pick > zones[zi].w) { pick -= zones[zi].w; zi++; }
    const zn = zones[zi];
    const cx = rng.range(zn.x0, zn.x1);
    const cz = rng.range(zn.z0, zn.z1);
    const tallPatch = 1 + 0.28 * (vnoise2(cx * 0.05 + 2.1, cz * 0.05 + 4.2) - 0.35);
    const n = rng.int(7, 11);
    const near = zi === 1 || zi === 2;
    for (let k = 0; k < n && made < target; k++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 0.34;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const h = clamp(rng.range(0.48, 0.92) * tallPatch * (near ? 1.02 : 0.98), 0.34, 1.16);
      if (tryAdd(x, z, h, rng.range(0.085, 0.14))) made++;
    }
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(roots), 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(sizes), 2));
  geo.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(yaws), 1));
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(phases), 1));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(tints), 1));
  geo.instanceCount = tints.length;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 1 },
      uRoot: { value: new THREE.Color('#2f7a3d') },
      uBase: { value: new THREE.Color('#6dbe49') },
      uTip: { value: new THREE.Color('#e0f279') },
      uLight: { value: new THREE.Color('#f6f6a4') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uHazeDensity: { value: 0.00145 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRoot;
      attribute vec2 aSize;
      attribute float aYaw;
      attribute float aPhase;
      attribute float aTint;
      uniform float uTime, uWind;
      varying float vH;
      varying float vTint;
      varying float vWave;
      varying vec3 vWorldPos;
      void main() {
        float c = cos(aYaw), s = sin(aYaw);
        float lx = position.x * aSize.x;
        float ly = position.y * aSize.y;
        vec2 bp = vec2(lx * c, lx * s);
        float wx = aRoot.x, wz = aRoot.z;
        float w1 = sin(wx * 0.19 + wz * 0.08 - uTime * 1.9 + aPhase * 6.283) * 0.5 + 0.5;
        float w2 = sin(wx * 0.055 - wz * 0.03 - uTime * 0.8 + 1.4) * 0.5 + 0.5;
        float w3 = sin(wx * 0.57 + wz * 0.36 - uTime * 3.7 + aPhase * 4.0) * 0.5 + 0.5;
        float gust = clamp(w2 * 0.56 + w1 * 0.44, 0.0, 1.0);
        float bend = uWind * (0.14 + 0.86 * gust) * (0.8 + 0.2 * w3);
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
        vWorldPos = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uRoot, uBase, uTip, uLight, uHaze;
      uniform float uHazeDensity;
      varying float vH;
      varying float vTint;
      varying float vWave;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main() {
        vec3 c = mix(uRoot, uBase, smoothstep(0.0, 0.52, vH));
        c = mix(c, uTip, smoothstep(0.46, 1.0, vH));
        float sun = smoothstep(0.3, 0.95, vWave) * vH * (0.35 + 0.65 * vTint);
        c = mix(c, uLight, sun * 0.42);
        c *= 0.88 + 0.22 * vTint;
        // 根部压暗一点，草丛才有体积
        c *= 0.78 + 0.22 * smoothstep(0.0, 0.3, vH);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.72);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { mesh, mat, count: tints.length };
}

/* ------------------------------------------------------------------ */
/* wildflowers (Points)                                                */
/* ------------------------------------------------------------------ */

function makeFlowers(curve, pathInfo) {
  const tex = canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * TAU);
      const g = ctx.createRadialGradient(0, -13, 1, 0, -13, 12);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0.72)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -13, 7.5, 12, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#ffd65a';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, TAU);
    ctx.fill();
  }, { wrap: false, anisotropy: 2 });
  const rng = makeRng(6617);
  const pos = [], col = [];
  const palette = ['#fff9e8', '#fff4c2', '#ffe37a', '#ffc7dd', '#d6ecff', '#ffffff'];
  const pathPts = pathInfo.pts;
  const nearPath = (x, z, lim) => {
    let best = 1e9;
    for (let i = 0; i < pathPts.length; i += 3) {
      const dx = x - pathPts[i][0], dz = z - pathPts[i][1];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return best < lim * lim;
  };
  let made = 0, guard = 0;
  while (made < 2200 && guard++ < 12000) {
    const x = rng.range(-84, 100), z = rng.range(-124, 96);
    const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    if (ld < 1.05) continue;
    const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
    if (vd < 0.92) continue;
    if (nearPath(x, z, 1.55)) continue;
    if (rng.chance(0.35)) continue;
    pos.push(x, valleyHeight(x, z) + rng.range(0.32, 0.72), z);
    const c = new THREE.Color(palette[rng.int(0, palette.length - 1)]);
    col.push(c.r, c.g, c.b);
    made++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    map: tex, size: 0.42, sizeAttenuation: true, vertexColors: true, transparent: true, alphaTest: 0.28, depthWrite: false, opacity: 0.96,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

/* ------------------------------------------------------------------ */
/* ball-cluster trees                                                  */
/* ------------------------------------------------------------------ */

function makeTrees(pathInfo) {
  const rng = makeRng(3341);
  const trees = [];
  const addTree = (x, z, s, tint = null) => {
    const y = valleyHeight(x, z);
    trees.push({ x, y, z, s, tint: tint ?? rng() });
  };
  // 近景树（左前方的大树与路边树）
  addTree(-36, 10, 2.25, 0.6);
  addTree(-48, 4, 1.75, 0.35);
  addTree(-29, 25, 1.35, 0.72);
  addTree(42, 40, 1.25, 0.46);
  addTree(-38, -34, 1.55, 0.58);
  addTree(-56, -56, 1.8, 0.42);
  addTree(-52, -82, 1.45, 0.68);
  addTree(46, -24, 1.45, 0.5);
  addTree(36, -16, 1.2, 0.66);
  // 村边树
  for (const [dx, dz, s] of [
    [-36, 8, 1.55], [-24, 14, 1.7], [-8, 16, 1.35], [16, 13, 1.5], [30, 6, 1.7], [36, -8, 1.3], [10, -16, 1.55],
    [-28, -18, 1.4], [-40, -4, 1.25], [24, 20, 1.45], [-16, -22, 1.3], [2, -24, 1.2],
  ]) addTree(VILLAGE.x + dx, VILLAGE.z + dz, s);
  // 湖岸树
  for (const [a, s] of [[-118, 1.6], [-78, 1.35], [-42, 1.5], [-8, 1.35], [34, 1.5], [76, 1.7], [112, 1.45], [150, 1.6], [186, 1.4]]) {
    const rad = (a * Math.PI) / 180;
    addTree(LAKE.x + Math.cos(rad) * LAKE.rx * 1.32, LAKE.z + Math.sin(rad) * LAKE.rz * 1.42, s);
  }
  // 风车丘与零散树
  addTree(66, -126, 1.7, 0.55);
  addTree(124, -152, 1.55, 0.48);
  addTree(118, -116, 1.3, 0.6);
  addTree(74, -166, 1.5, 0.52);
  // 远处林带（山坡与北面）
  let placed = 0, guard = 0;
  while (placed < 150 && guard++ < 1600) {
    const x = rng.range(-235, 240), z = rng.range(-300, 15);
    const vd = Math.hypot((x - VILLAGE.x) / VILLAGE.rx, (z - VILLAGE.z) / VILLAGE.rz);
    if (vd < 1.25) continue;
    const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    if (ld < 1.25) continue;
    const wd = Math.hypot(x - WINDMILL.x, z - WINDMILL.z);
    if (wd < 26) continue;
    const fy = rng.range(-0.1, 0.16) * 0;
    // 林带主要长在山坡和远处
    const far = Math.abs(x) > 88 || z < -165;
    if (!far && rng.chance(0.72)) continue;
    const y = valleyHeight(x, z);
    if (y > 44) continue;
    addTree(x, z, rng.range(1.15, 2.15) * (far ? 1.05 : 0.9));
    placed++;
  }

  // 树冠球团
  const base = new THREE.SphereGeometry(1, 14, 10);
  const centers = [], scales = [], tones = [];
  // 树干 InstancedMesh
  const trunkGeo = new THREE.CylinderGeometry(0.75, 1.0, 1, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4a36', roughness: 0.95 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunks.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  const q0 = new THREE.Quaternion();
  const P = (x, y, z, rx, ry, rz, s) => {
    const c = Math.cos(ry), sn = Math.sin(ry);
    return [x + rx * c + rz * sn, y + ry, z - rx * sn + rz * c];
  };
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    const s = tr.s;
    // 树干：高 2.8s，半径 0.2s
    const th = 2.9 * s;
    m4.compose(new THREE.Vector3(tr.x, tr.y + th / 2, tr.z), q0, new THREE.Vector3(0.42 * s, th, 0.42 * s));
    trunks.setMatrixAt(i, m4);
    const puffDefs = [
      [0.0, 4.35, 0.0, 2.25, 1.82, 2.25],
      [-1.72, 3.55, 0.2, 1.9, 1.58, 1.9],
      [1.72, 3.62, -0.15, 1.95, 1.62, 1.95],
      [0.1, 3.42, 1.62, 1.78, 1.5, 1.78],
      [-0.1, 3.5, -1.6, 1.82, 1.54, 1.82],
      [0.86, 5.25, 0.2, 1.62, 1.42, 1.62],
      [-0.92, 5.05, -0.3, 1.52, 1.36, 1.52],
      [0.05, 2.55, 0.05, 2.05, 1.35, 2.05],
    ];
    const nP = i < 70 ? puffDefs.length : 5;
    for (let k = 0; k < nP; k++) {
      const d = puffDefs[k];
      const [wx, wy, wz] = P(tr.x, tr.y, tr.z, d[0] * s, 0, d[2] * s, 0);
      centers.push(wx, tr.y + d[1] * s, wz);
      scales.push(d[3] * s, d[4] * s, d[5] * s);
      tones.push(clamp(tr.tint + (rng() - 0.5) * 0.18, 0, 1));
    }
  }
  trunks.instanceMatrix.needsUpdate = true;
  trunks.castShadow = false;
  trunks.receiveShadow = false;
  trunks.name = 'valley-trunks';

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(centers), 3));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(new Float32Array(scales), 3));
  geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 1));
  geo.instanceCount = tones.length;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLit: { value: new THREE.Color('#b7dc68') },
      uMid: { value: new THREE.Color('#4f9f50') },
      uShadow: { value: new THREE.Color('#236c4a') },
      uHaze: { value: new THREE.Color('#e8dfc4') },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.52, -0.5).normalize() },
      uHazeDensity: { value: 0.00145 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute vec3 aScale;
      attribute float aTone;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vTone;
      void main() {
        vec3 p = position;
        // 树冠随风轻轻摇一下
        float sway = sin(uTime * 0.9 + aCenter.x * 0.11 + aCenter.z * 0.07) * 0.07 * smoothstep(1.5, 5.0, p.y + 1.0);
        vec3 c = aCenter + vec3(sway + 0.045 * sway * 6.0, 0.0, sway * 0.4);
        vec3 wp = c + p * aScale;
        vN = normalize(p / (aScale + 0.0001));
        vWorldPos = wp;
        vTone = aTone;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uLit, uMid, uShadow, uHaze, uSunDir;
      uniform float uHazeDensity;
      varying vec3 vN;
      varying vec3 vWorldPos;
      varying float vTone;
      ${NOISE_GLSL}
      void main() {
        vec3 n = normalize(vN);
        float ndl = dot(n, normalize(uSunDir + vec3(0.0, 0.35, 0.0)));
        float lump = (vnoise(vWorldPos.xz * 0.85 + vWorldPos.y * 0.6) - 0.5) * 0.3;
        float lit = n.y * 0.5 + ndl * 0.46 + 0.22 + lump + (vTone - 0.5) * 0.16;
        float b1 = smoothstep(0.3, 0.38, lit);
        float b2 = smoothstep(0.52, 0.6, lit);
        float b3 = smoothstep(0.72, 0.8, lit);
        vec3 c = mix(uShadow, uMid, max(b1 * 0.72, smoothstep(0.22, 0.5, lit)));
        c = mix(c, uMid * 1.06, b2 * 0.6);
        c = mix(c, uLit, b3 * 0.86);
        c *= 0.9 + 0.22 * vTone;
        // 顶部受光更亮
        c = mix(c, uLit, smoothstep(0.45, 0.9, n.y) * 0.2);
        float hz = hazeFade(vWorldPos, uHazeDensity);
        c = mix(c, uHaze, hz * 0.66);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'valley-canopies';
  return { trunks, mesh, mat, count: trees.length, puffCount: tones.length };
}

/* ------------------------------------------------------------------ */
/* village + church                                                    */
/* ------------------------------------------------------------------ */

function gableRoofGeometry(houses, yBase) {
  const pos = [], col = [];
  const wallCol = new THREE.Color('#e9dcc0');
  const roofCols = [new THREE.Color('#df6c3d'), new THREE.Color('#e9814c'), new THREE.Color('#cf5d36'), new THREE.Color('#e58a55')];
  for (let hi = 0; hi < houses.length; hi++) {
    const h = houses[hi];
    const w = h.w / 2 + 0.28, d = h.d / 2 + 0.32, rh = h.roofH;
    const ry = h.ry;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const y = yBase + h.h;
    const T = (lx, ly, lz) => {
      const x = h.x + lx * cs + lz * sn;
      const z = h.z - lx * sn + lz * cs;
      return [x, y + ly, z];
    };
    const rc = roofCols[(hi + (h.seed || 0)) % roofCols.length];
    const rcDark = rc.clone().multiplyScalar(0.82);
    const tri = (a, b, c, color) => {
      pos.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
    };
    const L0 = T(-w, 0, -d), L1 = T(w, 0, -d), R0 = T(-w, rh, 0), R1 = T(w, rh, 0);
    const F0 = T(-w, 0, d), F1 = T(w, 0, d);
    // 后坡（朝 -Z）
    tri(L0, L1, R1, rcDark); tri(L0, R1, R0, rcDark);
    // 前坡（朝 +Z，亮一些）
    tri(F0, F1, R1, rc); tri(F0, R1, R0, rc);
    // 山墙（两端三角，墙色）
    tri(L0, F0, R0, wallCol.clone().multiplyScalar(0.9));
    tri(L1, R1, F1, wallCol);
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
  const baseY = VILLAGE.y + 0.02;
  const houses = [
    { x: -114, z: -157, w: 8.2, d: 5.4, h: 4.8, roofH: 2.5, ry: 0.28, wall: '#f2e8d2', seed: 1 },
    { x: -104, z: -154, w: 6.0, d: 5.0, h: 5.6, roofH: 2.7, ry: 0.1, wall: '#ede2ca', seed: 2 },
    { x: -98, z: -163, w: 6.8, d: 5.0, h: 4.5, roofH: 2.3, ry: -0.15, wall: '#f4ead7', seed: 3 },
    { x: -76, z: -156, w: 8.4, d: 5.8, h: 5.0, roofH: 2.6, ry: -0.08, wall: '#f1e6ce', seed: 0 },
    { x: -68, z: -164, w: 6.2, d: 5.2, h: 4.6, roofH: 2.4, ry: 0.22, wall: '#eadfc8', seed: 2 },
    { x: -60, z: -157, w: 7.2, d: 5.4, h: 4.7, roofH: 2.5, ry: 0.05, wall: '#f4ebd9', seed: 1 },
    { x: -81, z: -143, w: 7.6, d: 5.6, h: 4.5, roofH: 2.5, ry: 0.12, wall: '#eee3cc', seed: 3 },
    { x: -67, z: -144, w: 6.0, d: 5.0, h: 4.2, roofH: 2.2, ry: -0.12, wall: '#f5ecda', seed: 1 },
    { x: -106, z: -142, w: 6.6, d: 5.0, h: 4.7, roofH: 2.4, ry: 0.18, wall: '#ede1c8', seed: 0 },
    { x: -118, z: -147, w: 5.6, d: 4.8, h: 4.3, roofH: 2.2, ry: -0.25, wall: '#f2e8d3', seed: 2 },
    { x: -52, z: -150, w: 6.6, d: 5.2, h: 4.9, roofH: 2.5, ry: 0.2, wall: '#f1e6cf', seed: 3 },
    { x: -74, z: -152, w: 5.6, d: 4.8, h: 4.3, roofH: 2.3, ry: 0.06, wall: '#eee2ca', seed: 0 },
    { x: -122, z: -161, w: 6.0, d: 5.0, h: 5.2, roofH: 2.5, ry: 0.1, wall: '#efe4ce', seed: 1 },
    { x: -56, z: -166, w: 5.6, d: 4.8, h: 4.4, roofH: 2.2, ry: 0.3, wall: '#f3e9d5', seed: 2 },
  ];
  const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, emissive: '#3a352d', emissiveIntensity: 0.26 });
  // 用 InstancedMesh 构建墙 / 窗 / 门（盒子）
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wallInst = new THREE.InstancedMesh(boxGeo, wallMat, houses.length + 10);
  wallInst.frustumCulled = false;
  const winMat = new THREE.MeshStandardMaterial({ color: '#39506e', roughness: 0.5, metalness: 0.1 });
  const warmWinMat = new THREE.MeshStandardMaterial({ color: '#ffd68a', emissive: '#7a4e1c', emissiveIntensity: 0.35, roughness: 0.6 });
  const winList = [], warmList = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const putBox = (inst, idx, cx, cy, cz, sx, sy, sz, ry) => {
    eu.set(0, ry, 0);
    q.setFromEuler(eu);
    m4.compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(sx, sy, sz));
    inst.setMatrixAt(idx, m4);
  };
  const l2w = (h, lx, lz) => [h.x + lx * Math.cos(h.ry) + lz * Math.sin(h.ry), h.z - lx * Math.sin(h.ry) + lz * Math.cos(h.ry)];
  let wi = 0;
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    putBox(wallInst, i, h.x, baseY + h.h / 2, h.z, h.w, h.h, h.d, h.ry);
    // 正面（朝山谷 +Z 方向）与侧面的门窗
    const nWin = h.w > 6.6 ? 3 : 2;
    for (let k = 0; k < nWin; k++) {
      const lx = ((k + 0.5) / nWin - 0.5) * h.w * 0.74;
      const [wx, wz] = l2w(h, lx, h.d / 2 + 0.04);
      (h.seed + k) % 4 === 1 ? warmList.push([wx, baseY + h.h * 0.62, wz, 0.52, 0.72, 0.08, h.ry]) : winList.push([wx, baseY + h.h * 0.62, wz, 0.52, 0.72, 0.08, h.ry]);
    }
    const [dx, dz] = l2w(h, 0, h.d / 2 + 0.045);
    winList.push([dx, baseY + 0.95, dz, 0.82, 1.75, 0.09, h.ry]);
    // 阁楼小窗
    const [ax, az] = l2w(h, 0, h.d / 2 + 0.04);
    winList.push([ax, baseY + h.h + 0.55, az, 0.45, 0.6, 0.08, h.ry]);
  }
  wallInst.instanceMatrix.needsUpdate = true;
  wallInst.count = houses.length;
  group.add(wallInst);
  // 颜色逐栋上（奶白墙）
  for (let i = 0; i < houses.length; i++) wallInst.setColorAt(i, new THREE.Color(houses[i].wall));
  if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;

  const winInst = new THREE.InstancedMesh(boxGeo, winMat, Math.max(1, winList.length));
  winList.forEach((w, i) => putBox(winInst, i, w[0], w[1], w[2], w[3], w[4], w[5], w[6]));
  winInst.count = winList.length;
  winInst.instanceMatrix.needsUpdate = true;
  winInst.frustumCulled = false;
  group.add(winInst);
  const warmInst = new THREE.InstancedMesh(boxGeo, warmWinMat, Math.max(1, warmList.length));
  warmList.forEach((w, i) => putBox(warmInst, i, w[0], w[1], w[2], w[3], w[4], w[5], w[6]));
  warmInst.count = warmList.length;
  warmInst.instanceMatrix.needsUpdate = true;
  warmInst.frustumCulled = false;
  group.add(warmInst);

  // 屋顶（合并几何体 + 顶点色）
  const roofGeo = gableRoofGeometry(houses, baseY);
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0 });
  const roofs = new THREE.Mesh(roofGeo, roofMat);
  roofs.frustumCulled = false;
  group.add(roofs);

  // 烟囱
  const chimMat = new THREE.MeshStandardMaterial({ color: '#cf9d84', roughness: 0.9 });
  const chim = new THREE.InstancedMesh(boxGeo, chimMat, 6);
  for (let i = 0; i < 6; i++) {
    const h = houses[(i * 2 + 1) % houses.length];
    const [cx, cz] = l2w(h, h.w * 0.24, -h.d * 0.12);
    putBox(chim, i, cx, baseY + h.h + h.roofH * 0.58, cz, 0.55, 1.9, 0.55, h.ry);
  }
  chim.instanceMatrix.needsUpdate = true;
  chim.frustumCulled = false;
  group.add(chim);

  /* 教堂：方形钟楼 + 橘红尖顶 */
  {
    const church = new THREE.Group();
    church.position.set(-92, baseY, -153);
    const wallM = new THREE.MeshStandardMaterial({ color: '#f4ecd9', roughness: 0.9 });
    const roofM = new THREE.MeshStandardMaterial({ color: '#d86038', roughness: 0.82 });
    const darkM = new THREE.MeshStandardMaterial({ color: '#3a4f6c', roughness: 0.6 });
    const nave = new THREE.Mesh(new THREE.BoxGeometry(15, 6.6, 8.2), wallM);
    nave.position.set(2.5, 3.3, 0);
    church.add(nave);
    const naveRoof = new THREE.Mesh(
      (() => {
        const h = { x: 2.5, z: 0, w: 15, d: 8.2, h: 6.6, roofH: 3.0, ry: 0, seed: 1 };
        // 屋顶几何在教堂局部坐标里生成：x/z 已经相对教堂，只需把 baseY 偏掉
        const g = gableRoofGeometry([h], baseY);
        g.translate(0, -baseY, 0);
        return g;
      })(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 }),
    );
    church.add(naveRoof);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 13.5, 5.2), wallM);
    tower.position.set(-5.2, 6.75, 0.4);
    church.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(4.4, 9.0, 4), roofM);
    spire.position.set(-5.2, 18.0, 0.4);
    spire.rotation.y = Math.PI / 4;
    church.add(spire);
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.12), darkM);
    belfry.position.set(-5.2, 11.6, 3.03);
    church.add(belfry);
    const belfry2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 1.5), darkM);
    belfry2.position.set(-2.57, 11.6, 0.4);
    church.add(belfry2);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.1, 0.14), new THREE.MeshStandardMaterial({ color: '#6d4a35', roughness: 0.8 }));
    door.position.set(4.0, 1.55, 4.13);
    church.add(door);
    for (const lx of [0.6, 7.4]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.12), darkM);
      w.position.set(lx, 3.5, 4.12);
      church.add(w);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.45, 0.13), new THREE.MeshStandardMaterial({ color: '#b07b43', roughness: 0.45, metalness: 0.6 }));
    cross.position.set(-5.2, 23.1, 0.4);
    church.add(cross);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.13, 0.13), cross.material);
    cross2.position.set(-5.2, 23.3, 0.4);
    church.add(cross2);
    group.add(church);
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* windmill                                                            */
/* ------------------------------------------------------------------ */

function makeWindmill() {
  const group = new THREE.Group();
  group.name = 'valley-windmill';
  const baseY = valleyHeight(WINDMILL.x, WINDMILL.z) - 0.25;
  group.position.set(WINDMILL.x, baseY, WINDMILL.z);
  // 逆光时帆布和塔身也要保持奶白暖色，加一点自发光托底
  const wallM = new THREE.MeshStandardMaterial({ color: '#f1e7d0', roughness: 0.9, emissive: '#4a4237', emissiveIntensity: 0.28 });
  const trimM = new THREE.MeshStandardMaterial({ color: '#c98c5e', roughness: 0.82, emissive: '#3d2818', emissiveIntensity: 0.25 });
  const roofM = new THREE.MeshStandardMaterial({ color: '#d9663e', roughness: 0.8, emissive: '#4a1c0e', emissiveIntensity: 0.25 });
  const woodM = new THREE.MeshStandardMaterial({ color: '#6c4b36', roughness: 0.86, emissive: '#2c1d12', emissiveIntensity: 0.3 });
  const sailM = new THREE.MeshStandardMaterial({ color: '#fbf3df', roughness: 0.85, emissive: '#5a5140', emissiveIntensity: 0.32, side: THREE.DoubleSide });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 5.1, 20, 12), wallM);
  tower.position.y = 10;
  group.add(tower);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(5.25, 5.5, 1.2, 12), trimM);
  skirt.position.y = 0.6;
  group.add(skirt);
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 3.9, 0.35, 12), woodM);
  gallery.position.y = 9.2;
  group.add(gallery);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.9, 4.2, 12), roofM);
  cap.position.y = 22.1;
  group.add(cap);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.0, 0.2), woodM);
  door.position.set(0, 1.5, 4.72);
  door.rotation.x = -0.066;
  group.add(door);
  for (const [wy, wz, wr] of [[7.0, 4.15, -0.07], [13.5, 3.55, -0.14]]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.16), new THREE.MeshStandardMaterial({ color: '#3f5574', roughness: 0.5 }));
    w.position.set(0.8, wy, wz);
    w.rotation.x = wr;
    group.add(w);
  }
  // 风车叶片
  const hub = new THREE.Group();
  hub.position.set(0, 19.6, 4.25);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.0, 10), woodM);
  axle.rotation.x = Math.PI / 2;
  axle.position.z = -1.0;
  hub.add(axle);
  const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), trimM);
  hubCap.position.z = 0.1;
  hub.add(hubCap);
  const blade = new THREE.Group();
  const spar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 13.5, 0.34), woodM);
  spar.position.y = 6.2;
  blade.add(spar);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 10.4), sailM);
  sail.position.set(1.05, 7.0, 0.06);
  blade.add(sail);
  for (let i = 0; i < 7; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 0.18), woodM);
    slat.position.set(0.95, 2.4 + i * 1.55, 0.1);
    blade.add(slat);
  }
  for (let i = 0; i < 4; i++) {
    const b = i === 0 ? blade : blade.clone();
    b.rotation.z = i * (Math.PI / 2);
    hub.add(b);
  }
  group.add(hub);
  return { group, hub, bladeCount: 4 };
}

/* ------------------------------------------------------------------ */
/* traveler: straw hat + blue cape                                     */
/* ------------------------------------------------------------------ */

function makeTraveler() {
  const group = new THREE.Group();
  group.name = 'valley-traveler';
  const skin = new THREE.MeshStandardMaterial({ color: '#e7b58e', roughness: 0.85 });
  const pants = new THREE.MeshStandardMaterial({ color: '#3b4660', roughness: 0.9 });
  const boots = new THREE.MeshStandardMaterial({ color: '#5c3d2a', roughness: 0.88 });
  const shirt = new THREE.MeshStandardMaterial({ color: '#e8dfc9', roughness: 0.9 });
  const hair = new THREE.MeshStandardMaterial({ color: '#2c211d', roughness: 0.9 });
  const straw = new THREE.MeshStandardMaterial({ color: '#e6bd63', roughness: 0.82 });
  const strawDark = new THREE.MeshStandardMaterial({ color: '#c69847', roughness: 0.86 });
  const capeMat = new THREE.MeshStandardMaterial({
    color: '#2e5cc4', roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide,
  });
  const capeUni = { uTime: { value: 0 }, uWind: { value: 1 } };
  capeMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = capeUni.uTime;
    shader.uniforms.uWind = capeUni.uWind;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      vec3 transformed = vec3(position);
      float hem = clamp(1.0 - position.y / 1.02, 0.0, 1.0);
      float wv = sin(uTime * 3.3 + position.x * 5.2 + position.z * 4.1 + position.y * 2.0 + 0.6) * 0.5 + 0.5;
      float wv2 = sin(uTime * 5.7 + position.x * 9.0 + position.y * 5.0) * 0.5 + 0.5;
      float k = uWind * (0.55 + 0.45 * hem);
      transformed.z -= hem * hem * (0.24 * uWind + 0.13 * wv * k) + 0.035 * wv2 * hem * uWind;
      transformed.x += (wv - 0.5) * 0.18 * hem * uWind + 0.05 * sin(uTime * 2.3 + position.y * 5.0) * hem * uWind;
      transformed.y += (wv - 0.5) * 0.045 * hem * uWind;
      `,
    );
  };
  capeMat.customProgramCacheKey = () => 'valley-cape-v1';

  // 两条腿（走路时前后摆）
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  for (const [lg, sx] of [[legL, -0.11], [legR, 0.11]]) {
    lg.position.set(sx, 0.74, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.68, 8), pants);
    thigh.position.y = -0.34;
    lg.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.3), boots);
    boot.position.set(0, -0.69, 0.055);
    lg.add(boot);
    group.add(lg);
  }
  // 躯干
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.66, 10), shirt);
  torso.position.y = 1.02;
  group.add(torso);
  // 头 + 头发
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), skin);
  head.position.set(0, 1.52, 0.02);
  group.add(head);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.68), hair);
  hairBack.position.set(0, 1.54, -0.015);
  hairBack.rotation.x = 0.28;
  group.add(hairBack);
  // 草帽
  const hat = new THREE.Group();
  hat.position.set(0, 1.66, 0.0);
  hat.rotation.x = -0.08;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.47, 0.045, 20), straw);
  hat.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.2, 16), straw);
  crown.position.y = 0.12;
  hat.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.238, 0.055, 16, 1, true), strawDark);
  band.position.y = 0.055;
  hat.add(band);
  group.add(hat);
  // 披风：一个从肩到脚踝的半开放锥面
  const rows = 12, cols = 26;
  const capePos = [], capeUv = [], capeIdx = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows; // 0 肩 → 1 下摆
    const y = 1.32 - v * 1.04;
    const rad = 0.25 + v * 0.44 + 0.07 * Math.sin(v * Math.PI);
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const ang = -2.18 + u * 4.36; // 以背后 -Z 为中心展开，前面留开口
      const x = Math.sin(ang) * rad;
      const z = -Math.cos(ang) * rad * 0.9;
      capePos.push(x, y, z);
      capeUv.push(u, v);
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
  capeGeo.setIndex(capeIdx);
  capeGeo.computeVertexNormals();
  const cape = new THREE.Mesh(capeGeo, capeMat);
  cape.name = 'valley-cape';
  group.add(cape);
  // 披风肩扣
  const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshStandardMaterial({ color: '#e2b55f', roughness: 0.4, metalness: 0.5 }));
  clasp.position.set(0, 1.27, 0.25);
  group.add(clasp);
  // 斜挎小包
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.14), new THREE.MeshStandardMaterial({ color: '#7a533b', roughness: 0.86 }));
  bag.position.set(0.33, 0.86, 0.06);
  bag.rotation.z = -0.18;
  group.add(bag);
  group.scale.setScalar(0.95);
  return { group, legL, legR, capeMat, capeUni, hat };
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
  const N = 170;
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
  for (let i = 0; i < 12; i++) {
    const m = new THREE.SpriteMaterial({ map: birdTex, transparent: true, opacity: 0.8, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.scale.set(3.6, 1.8, 1);
    birds.push({ sprite: s, r: 32 + rng() * 46, y: 42 + rng() * 30, speed: 0.08 + rng() * 0.08, ph: rng() * TAU, cx: -20 + rng() * 80, cz: -150 + rng() * 70, flap: 0.7 + rng() * 0.6 });
  }
  return { points, geo, meta, birdGroup: birds, seedMat: mat };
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
    dur: 21, char: { u: 0.34, v: 0.0030 }, paletteCycle: true,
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

  // ---- distant rings + snow peak + clouds ----
  const ridgeNear = makeRidgeWall(390, 34, 92, 1.7, '#4d8673', '#7fa98c', 0.4);
  const ridgeMid = makeRidgeWall(535, 78, 158, 4.2, '#5d8d92', '#8db4ac', 0.55);
  const ridgeFar = makeRidgeWall(735, 145, 255, 8.6, '#7895b6', '#b1c5d6', 0.68);
  scene.add(ridgeNear, ridgeMid, ridgeFar);
  const snowPeak = makeSnowPeak();
  scene.add(snowPeak);
  const clouds = makeClouds();
  scene.add(clouds);

  // ---- terrain / lake / path ----
  const terrain = makeTerrain();
  scene.add(terrain);
  const lake = makeLake();
  scene.add(lake);
  const curve = pathCurve();
  const pathInfo = makePathInfo(curve);
  const pathMesh = makePath(curve, pathInfo);
  scene.add(pathMesh);

  // ---- grass + flowers ----
  const grass = makeGrass(curve, pathInfo);
  scene.add(grass.mesh);
  const flowers = makeFlowers(curve, pathInfo);
  scene.add(flowers);

  // ---- trees / village / windmill ----
  const trees = makeTrees(pathInfo);
  scene.add(trees.trunks, trees.mesh);
  const village = makeVillage();
  scene.add(village);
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

  // ---- palette state ----
  const cur = {};
  for (const k of PAL_KEYS) cur[k] = new THREE.Color(VALLEY_PALETTES[1][k]);
  const curSunDir = new THREE.Vector3(-0.5, 0.52, -0.5).normalize();
  let curExposure = 1.04, curFogDensity = 0.00145, curSunIntensity = 2.35, curHemiIntensity = 0.82;
  let paletteIndex = 1;
  let paletteTarget = 1;

  // ---- timeline state ----
  let t = 0, chapterIdx = -1, chapterTime = 0, paused = false;
  let manualPaletteT = 0;
  let fadeT = 0;
  let enteredAt = 0;
  let uiHidden = false;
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
    su.uTop.value.copy(cur.skyTop); su.uHorizon.value.copy(cur.skyHorizon); su.uHaze.value.copy(cur.haze);
    su.uGlow.value.copy(cur.glow); su.uSun.value.copy(cur.sun); su.uSunDir.value.copy(curSunDir);
    su.uCloudWisp.value.copy(cur.cloudLit);
    const cu = clouds.material.uniforms;
    cu.uLit.value.copy(cur.cloudLit); cu.uMid.value.copy(cur.cloudMid); cu.uShade.value.copy(cur.cloudShade); cu.uDeep.value.copy(cur.cloudDeep);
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
    const sn = snowPeak.material.uniforms;
    sn.uSnow.value.copy(cur.snow); sn.uRock.value.copy(cur.mountainFar).lerp(cur.skyTop, 0.25); sn.uRockDark.value.copy(cur.mountainFar).multiplyScalar(0.62);
    sn.uHaze.value.copy(cur.haze); sn.uSunDir.value.copy(curSunDir);
    const tu = terrain.material.uniforms;
    tu.uLight.value.copy(cur.groundLight); tu.uMid.value.copy(cur.groundMid); tu.uShadow.value.copy(cur.groundShadow);
    tu.uDeep.value.copy(cur.groundDeep); tu.uSand.value.copy(cur.sand); tu.uHaze.value.copy(cur.haze); tu.uSunDir.value.copy(curSunDir);
    tu.uHazeDensity.value = curFogDensity;
    const lu = lake.material.uniforms;
    lu.uDeep.value.copy(cur.waterDeep); lu.uShallow.value.copy(cur.waterShallow); lu.uSkyTop.value.copy(cur.skyTop); lu.uSkyHorizon.value.copy(cur.skyHorizon);
    lu.uCloudLit.value.copy(cur.cloudLit); lu.uShine.value.copy(cur.waterShine); lu.uHaze.value.copy(cur.haze); lu.uSunDir.value.copy(curSunDir);
    lu.uHazeDensity.value = curFogDensity;
    const pu = pathMesh.material.uniforms;
    pu.uLight.value.copy(cur.pathLight); pu.uDark.value.copy(cur.pathDark); pu.uHaze.value.copy(cur.haze); pu.uHazeDensity.value = curFogDensity;
    const gu = grass.mat.uniforms;
    gu.uRoot.value.copy(cur.grassRoot); gu.uBase.value.copy(cur.grassBase); gu.uTip.value.copy(cur.grassTip); gu.uLight.value.copy(cur.grassLight);
    gu.uHaze.value.copy(cur.haze); gu.uHazeDensity.value = curFogDensity;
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
    traveler.group.position.set(c.x, gy + 0.02, c.z);
    traveler.group.rotation.y = Math.atan2(tan.x, tan.z);
    traveler.walk = (traveler.walk || 0) + dt * 5.4;
    const sw = Math.sin(traveler.walk);
    traveler.legL.rotation.x = sw * 0.62;
    traveler.legR.rotation.x = -sw * 0.62;
    traveler.group.position.y += Math.abs(Math.cos(traveler.walk)) * 0.035;
    traveler.group.rotation.x = 0.055;
    traveler.capeUni.uTime.value = time;
    traveler.capeUni.uWind.value = 0.85 + 0.22 * windNow;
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
    // FINALE：在草坡上慢慢横移，蓝披风旅人站在前景
    const px = lerp(8, -3, p), pz = lerp(33, 25, p);
    return {
      pos: V3(px, valleyHeight(px, pz) + lerp(3.3, 3.0, p), pz),
      target: V3(lerp(-26, -36, p), lerp(11, 12, p), -138),
      fov: 45,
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
    pathMesh.material.uniforms.uTime.value = time;
    lake.material.uniforms.uTime.value = time;
    trees.mat.uniforms.uTime.value = time;
    sky.material.uniforms.uTime.value = time;
    sky.position.copy(camera.position);
    clouds.rotation.y = time * 0.003;
    windmill.hub.rotation.z = -time * 0.42 * (0.75 + 0.25 * windNow);

    // 旅人沿着小路往前走
    const charSpeed = paused ? 0 : ch.char.v;
    const targetU = ch.char.u + ch.char.v * lt;
    placeTraveler(clamp(targetU, 0, 0.985), time, paused ? 0 : dt);

    // 相机
    const cam = chapterCamera(ch, lt);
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
      b.sprite.scale.set(3.8, 1.9 * fl, 1);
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
      trees: trees.count,
      cloudPuffs: clouds.geometry.attributes.aCenter.count,
      snowPeak: true,
    };
  }

  return {
    scene, camera, update, start, stop, setPaused, setPalette, setChapter, nextChapter, setUiHidden, setAspect, info,
    chapters: CHAPTERS, palettes: VALLEY_PALETTES,
  };
}
