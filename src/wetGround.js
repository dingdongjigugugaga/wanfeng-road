import * as THREE from 'three';
import { canvasTexture, makeRng } from './utils.js';

/**
 * 晚风路 · 雨水湿地面
 * ------------------------------------------------------------------
 * 在车道 / 人行道 / 步道 / 路口 / 小巷的地面上叠一层轻量的湿面着色器：
 *   - 独立平面反射（半分辨率、隔帧更新，与河面反射错帧）：真实倒映招牌、窗灯、
 *     路灯和霓虹，在湿沥青上竖向拉成长长的光柱，在水坑里接近镜面；
 *   - 低洼处的水坑由「手工水坑椭圆 + 噪声水坑」混合，边缘被噪声打碎；
 *   - 细雨打在水坑里只有很小的涟漪圆环并轻推倒影，不再用夸张的大圆水花；
 *   - 湿砖 / 湿沥青表面有细碎闪烁的雨珠高光，近处可见、远处淡出；
 *   - 雨停后湿气与倒影会在几秒内慢慢收干。
 */

// 水坑贴图覆盖的世界范围：x -60..12，z -236..46（把所有湿地面块都包进来）
const PX0 = -60, PX1 = 12, PZ0 = -236, PZ1 = 46;

// 手工水坑：x, z, 半径 x, 半径 z（与老街路灯 / 店铺灯 / 路口 / 小巷对齐，让主要视角都有水坑）
export const WET_PUDDLES = [
  // 晚风路车道
  [-6.2, 4.2, 1.5, 2.7],
  [-1.4, -7.4, 1.3, 2.9],
  [-5.4, -19.5, 1.7, 2.6],
  [-0.9, -30.5, 1.2, 2.3],
  [-6.6, -44.0, 1.8, 3.1],
  [-2.1, -61.0, 1.5, 3.2],
  [-5.8, -77.0, 1.6, 2.6],
  [-1.1, -94.0, 1.3, 2.9],
  [-6.3, -108.0, 1.6, 2.4],
  [-4.0, -122.0, 1.8, 2.2],
  // 江畔步道 / 路口
  [4.2, -21.0, 1.3, 2.6],
  [3.4, -63.0, 1.5, 2.5],
  [-9.5, -134.5, 2.6, 1.7],
  [-22.5, -138.6, 3.0, 1.9],
  // 灯影巷（新片区）
  [-33.2, -131.4, 1.6, 2.0],
  [-33.1, -111.0, 1.3, 2.3],
  [-33.2, -67.0, 1.2, 2.4],
  [-46.9, -72.0, 1.1, 2.1],
  [-33.0, -45.0, 1.4, 2.3],
  [-46.9, -40.0, 1.1, 1.9],
];

const WET_VERT = /* glsl */ `
uniform mat4 uReflMat;
varying vec3 vWorldPos;
varying vec4 vRefl;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vRefl = uReflMat * vec4(wp.xyz, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WET_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tRefl;
uniform sampler2D tPuddle;
uniform float uTime;
uniform float uWet;
uniform float uRain;
uniform float uFogDensity;

varying vec3 vWorldPos;
varying vec4 vRefl;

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

float fbm2(vec2 p) {
  return 0.62 * vnoise(p) + 0.38 * vnoise(p * 2.07 + vec2(4.1, 1.7));
}

// 很小的雨滴涟漪：每个格子里随机落一滴，圆环由内向外扩散并很快消失。
// 被风向/噪声撕碎成不完整的小弧，只在水坑与积水里出现。
vec3 groundRing(vec2 p, float t, float scale, float seed) {
  vec2 q = p * scale + seed * 9.13;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float rnd = hash21(id * 1.13 + seed * 2.7);
  float rnd2 = hash21(id * 0.71 + 5.3 - seed);
  vec2 off = (vec2(rnd, rnd2) - 0.5) * 0.46;
  vec2 d = f - off;
  float l = length(d);
  float phase = fract(t * (0.85 + rnd2 * 0.55) + rnd * 11.0);
  float radius = phase * 0.44;
  float ring = 1.0 - smoothstep(0.0, 0.055, abs(l - radius));
  ring *= (1.0 - phase) * (1.0 - phase);
  ring *= step(0.4, rnd2);
  ring *= 0.45 + 0.55 * sin(d.x * 39.0 + d.y * 31.0 + rnd * 19.0);
  vec2 dir = d / max(l, 0.0001);
  return vec3(dir * ring, ring);
}

float puddleField(vec2 p) {
  // 手工水坑 + 随机积水洼都预烘在一张 512x1024 的遮罩贴图里：只取一次样，再用噪声打碎边缘
  vec2 warp = vec2(vnoise(p * 1.35 + vec2(1.3, 4.7)), vnoise(p * 1.35 + vec2(7.1, 2.3))) - 0.5;
  vec2 uv = (p + warp * 0.9 - vec2(${PX0.toFixed(1)}, ${PZ0.toFixed(1)})) / vec2(${(PX1 - PX0).toFixed(1)}, ${(PZ1 - PZ0).toFixed(1)});
  float pf = 0.0;
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) pf = texture2D(tPuddle, uv).r;
  return smoothstep(0.16, 0.72, pf);
}

void main() {
  if (uWet < 0.004) discard;

  vec2 p = vWorldPos.xz;
  float t = uTime;
  vec3 toCam = cameraPosition - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 0.0001);
  float grazing = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.3);
  float rainK = clamp(uRain, 0.0, 1.0);

  // ---- 1) 水坑：手工椭圆 + 噪声积水 ----
  float puddle = puddleField(p) * smoothstep(0.0, 0.35, uWet);
  float puddleSoft = smoothstep(0.15, 0.8, puddle);

  // ---- 2) 湿面细波 + 雨滴小涟漪 ----
  float w1 = vnoise(vec2(p.x * 2.9 + t * 0.45, p.y * 1.4 - t * 0.28));
  float w2 = vnoise(vec2(p.x * 5.7 - t * 0.34, p.y * 4.1 + t * 0.52));
  vec2 micro = vec2(w1 - 0.5, w2 - 0.5);

  // 一层小雨滴涟漪就够：很细、只在积水里出现并轻轻推开倒影
  vec3 ringA = vec3(0.0);
  if (rainK > 0.03) ringA = groundRing(p, t, 8.0, 1.0);
  float ringFade = 1.0 - smoothstep(16.0, 34.0, dist);
  float ringAmt = ringA.z * ringFade * rainK * (0.25 + 0.75 * puddleSoft);
  vec2 ringSlope = ringA.xy * ringFade * rainK;

  // ---- 3) 平面反射：湿路面竖向模糊拉长，水坑接近镜面（3 tap 足够拉出光柱） ----
  vec2 uv = vRefl.xy / max(vRefl.w, 0.0001);
  float distAtten = 1.0 / (1.0 + dist * 0.09);
  vec2 distort = micro * (0.016 + 0.022 * (1.0 - puddleSoft)) * distAtten;
  distort += ringSlope * 0.014 * (0.4 + 0.6 * puddleSoft) * distAtten;
  float blur = mix(0.042, 0.009, puddleSoft) * (0.85 + 0.3 * (1.0 - grazing));
  vec2 uvC = clamp(uv + distort, vec2(0.002), vec2(0.998));
  vec3 refl = texture2D(tRefl, uvC).rgb * 0.46;
  refl += texture2D(tRefl, clamp(uvC + vec2(0.0, blur), vec2(0.002), vec2(0.998))).rgb * 0.27;
  refl += texture2D(tRefl, clamp(uvC - vec2(0.0, blur * 0.9), vec2(0.002), vec2(0.998))).rgb * 0.27;

  // ---- 4) 湿面反射强度：掠射角更强，水坑在脚下也有镜面感 ----
  float damp = 0.5 + 0.5 * mix(w1, w2, 0.55);
  float reflK = mix(0.16 + 0.6 * grazing, 0.34 + 0.66 * grazing, puddleSoft);
  reflK *= damp * uWet;
  vec3 add = refl * reflK * vec3(0.93, 0.97, 1.04);

  // ---- 5) 湿砖 / 湿沥青上的细碎雨珠高光（参考片里那种细密的闪点，近处才有、很小很克制） ----
  vec2 gp = p * 36.0;
  vec2 gid = floor(gp);
  vec2 gf = fract(gp) - 0.5;
  float rnd = hash21(gid * 1.31 + 3.7);
  float rnd2 = hash21(gid * 0.73 + 9.1);
  vec2 goff = (vec2(rnd, rnd2) - 0.5) * 0.56;
  float spot = 1.0 - smoothstep(0.02, 0.2, length(gf - goff));
  float tw = 0.5 + 0.5 * sin(t * (2.4 + rnd2 * 5.5) + rnd * 43.0);
  float glint = step(0.87, rnd) * spot * smoothstep(0.4, 0.88, tw);
  float glintFade = (1.0 - smoothstep(4.5, 10.5, dist)) * smoothstep(0.55, 1.7, dist);
  float roadLum = dot(refl, vec3(0.299, 0.587, 0.114));
  glint *= glintFade * (1.0 - puddleSoft * 0.72) * (0.35 + 0.65 * damp);
  vec3 glintCol = mix(vec3(0.56, 0.66, 0.86), vec3(1.0, 0.9, 0.74), smoothstep(0.35, 0.9, rnd2));
  add += glintCol * glint * (0.12 + 0.55 * roadLum) * uWet;

  // ---- 6) 小涟漪高光 + 雨后水膜微光 ----
  add += vec3(0.52, 0.62, 0.82) * ringAmt * 0.16 * (0.5 + 0.5 * roadLum) * uWet;
  add += vec3(0.5, 0.6, 0.82) * smoothstep(0.55, 0.85, w2) * (0.02 + 0.05 * grazing) * (1.0 - puddleSoft) * damp * uWet;

  // 远处融进雨雾
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  add *= 1.0 - fogF * 0.86;

  gl_FragColor = vec4(add, 1.0);
}
`;

// 地面覆盖块：xMin, xMax, zMin, zMax, y
export const WET_PATCHES = [
  // 晚风路老街车道（路口以北 / 以南）
  { x0: -8.2, x1: 0.6, z0: -128.2, z1: 45, y: 0.018 },
  { x0: -8.2, x1: 0.6, z0: -234, z1: -143.5, y: 0.018 },
  // 星河里路口横街
  { x0: -46, x1: 9.2, z0: -143.5, z1: -128.2, y: 0.018 },
  // 江畔步道（北段 / 南段）
  { x0: 0.85, x1: 8.6, z0: -128.2, z1: 45, y: 0.136 },
  { x0: 0.85, x1: 8.6, z0: -232.4, z1: -143.5, y: 0.136 },
  // 左侧人行道（北段 / 南段）
  { x0: -10.95, x1: -8.45, z0: -128.2, z1: 45, y: 0.136 },
  { x0: -10.2, x1: -8.2, z0: -232.4, z1: -143.5, y: 0.136 },
  // 河岸桥口与桥头前的湿铺地（望江桥入口）
  { x0: 0.6, x1: 9.2, z0: -143.5, z1: -128.2, y: 0.136 },
  // 灯影巷片区（新扩展的小巷街区，铺地标高同人行道 0.13）
  { x0: -56.2, x1: -22.6, z0: -128.2, z1: -27.8, y: 0.136 },
];

function makePuddleTexture(puddles) {
  const W = 512;
  const H = 1024;
  const sx = W / (PX1 - PX0);
  const sz = H / (PZ1 - PZ0);
  const rng = makeRng(20261222);
  const paint = (ctx, x, z, rx, rz, alpha) => {
    const px = (x - PX0) * sx;
    const py = (PZ1 - z) * sz; // 画布 y 向下、z 向上增大
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rx * sx, rz * sz);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.62, `rgba(255,255,255,${alpha * 0.96})`);
    g.addColorStop(0.86, `rgba(255,255,255,${alpha * 0.6})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  return canvasTexture(
    W,
    H,
    (ctx) => {
      ctx.clearRect(0, 0, W, H);
      // 随机积水洼（预烘，省掉着色器里每像素的噪声场）
      for (let i = 0; i < 95; i++) {
        const x = PX0 + rng() * (PX1 - PX0);
        const z = PZ0 + rng() * (PZ1 - PZ0);
        paint(ctx, x, z, rng.range(0.55, 1.6), rng.range(0.8, 2.4), rng.range(0.45, 0.78));
      }
      // 主要视角的手工水坑
      for (const [x, z, rx, rz] of puddles) paint(ctx, x, z, rx, rz, 1);
    },
    { wrap: false, anisotropy: 2, srgb: false },
  );
}

export function createWetGround(scene, renderer, camera, { puddles = WET_PUDDLES } = {}) {
  const quality = 0.42;
  const rt = new THREE.WebGLRenderTarget(640, 360, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
  });
  const mirrorCam = new THREE.PerspectiveCamera();
  mirrorCam.layers.set(0);
  const normal = new THREE.Vector3(0, 1, 0);
  const mirrorY = 0.07; // 近似地面镜面高度（车道 0.012 / 步道 0.13 共用）
  const mirrorPoint = new THREE.Vector3(0, mirrorY, 0);
  const camPos = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const target = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const reflMat = new THREE.Matrix4();

  const puddleTex = makePuddleTexture(puddles);
  const uniforms = {
    tRefl: { value: rt.texture },
    tPuddle: { value: puddleTex },
    uReflMat: { value: reflMat },
    uTime: { value: 0 },
    uWet: { value: 0 },
    uRain: { value: 0 },
    uFogDensity: { value: 0.008 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'WetGround',
    uniforms,
    vertexShader: WET_VERT,
    fragmentShader: WET_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const group = new THREE.Group();
  group.name = 'wet-ground';
  group.visible = false;
  scene.add(group);

  const geos = new Map();
  for (const patch of WET_PATCHES) {
    const w = patch.x1 - patch.x0;
    const d = patch.z1 - patch.z0;
    const key = `${w.toFixed(2)}x${d.toFixed(2)}`;
    let geo = geos.get(key);
    if (!geo) {
      geo = new THREE.PlaneGeometry(w, d);
      geos.set(key, geo);
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((patch.x0 + patch.x1) / 2, patch.y, (patch.z0 + patch.z1) / 2);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.layers.set(1); // 只在主相机图层渲染，不进入自己的倒影 pass
    group.add(mesh);
  }

  let wetLevel = 0;
  let lastWet = 0;
  let frameCount = 0;
  let rtW = 0;
  let rtH = 0;
  let lastReflMs = -1e9;
  let lastReflFrame = -100;
  const lastPos = new THREE.Vector3(1e9, 1e9, 1e9);
  const lastQuat = new THREE.Quaternion();
  const oldClear = new THREE.Color();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    rtW = Math.max(256, Math.round(Math.min(1280, window.innerWidth * dpr * quality)));
    rtH = Math.max(144, Math.round(Math.min(800, window.innerHeight * dpr * quality)));
    rt.setSize(rtW, rtH);
  }
  resize();
  window.addEventListener('resize', resize);

  function renderReflection(scn, cam) {
    if (!group.visible) return;
    cam.updateMatrixWorld();
    const rc = mirrorCam;
    rc.fov = cam.fov;
    rc.aspect = cam.aspect;
    rc.near = cam.near;
    rc.far = cam.far;
    rc.updateProjectionMatrix();

    camPos.setFromMatrixPosition(cam.matrixWorld);
    rot.extractRotation(cam.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    target.set(lookAt.x, 2 * mirrorY - lookAt.y, lookAt.z);
    rc.position.set(camPos.x, 2 * mirrorY - camPos.y, camPos.z);
    rc.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    rc.lookAt(target);
    rc.updateMatrixWorld();
    rc.projectionMatrix.copy(cam.projectionMatrix);

    // 倒影采样矩阵（世界坐标 → 倒影相机 NDC → 0..1 屏幕 uv）
    reflMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    reflMat.multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);

    // 斜裁剪近平面：只把镜面以上的场景渲进倒影
    plane.setFromNormalAndCoplanarPoint(normal, mirrorPoint).applyMatrix4(rc.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = rc.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + pm[8]) / pm[0], (Math.sign(clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    pm[2] = clip.x;
    pm[6] = clip.y;
    pm[10] = clip.z + 1;
    pm[14] = clip.w;
    rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();

    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(oldClear);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scn, rc);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(oldClear, prevAlpha);
  }

  function update(dt, time, weatherInfo) {
    const r = weatherInfo && Number.isFinite(weatherInfo.rain) ? weatherInfo.rain : 0;
    const rn = weatherInfo && Number.isFinite(weatherInfo.rainNight) ? weatherInfo.rainNight : 0;
    // 下雨 / 雨夜时地面湿透；雨停后慢慢收干
    const targetWet = Math.max(0, Math.min(1, Math.max(r * 1.45, rn)));
    const k = 1 - Math.exp(-Math.max(0, dt) * (targetWet > wetLevel ? 1.6 : 0.35));
    wetLevel += (targetWet - wetLevel) * k;
    if (wetLevel < 0.004) wetLevel = 0;
    if (Math.abs(wetLevel - lastWet) > 0.002) {
      uniforms.uWet.value = wetLevel;
      lastWet = wetLevel;
    }
    uniforms.uTime.value = time;
    uniforms.uRain.value = r;
    uniforms.uFogDensity.value = scene.fog ? scene.fog.density : 0.008;
    group.visible = wetLevel > 0.008;
  }

  /**
   * 由主循环调用：地面倒影按需刷新 ——
   *   - 相机在走动 / 转头时：每隔一帧刷新一次（约 20~30 Hz），倒影跟着脚步和视线走；
   *   - 相机站定看风景时：只在每 0.7 秒补一帧（让雨滴、灯笼、霓虹的倒影继续呼吸），
   *     不再白白重绘整座城，把帧率留给主画面。
   */
  function beforeRender(scn, cam) {
    if (!group.visible) return;
    frameCount++;
    const moved =
      cam.position.distanceToSquared(lastPos) > 0.0004 ||
      1 - Math.abs(cam.quaternion.dot(lastQuat)) > 0.000012;
    const nowMs = performance.now();
    const due = moved ? frameCount - lastReflFrame >= 2 : nowMs - lastReflMs > 3000;
    if (!due) return;
    lastPos.copy(cam.position);
    lastQuat.copy(cam.quaternion);
    lastReflMs = nowMs;
    lastReflFrame = frameCount;
    renderReflection(scn, cam);
  }

  return {
    group,
    material,
    uniforms,
    update,
    beforeRender,
    renderReflection,
    info: () => ({ wet: Math.round(wetLevel * 1000) / 1000, visible: group.visible, patches: group.children.length, rtW, rtH }),
  };
}
