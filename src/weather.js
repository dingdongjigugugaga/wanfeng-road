import * as THREE from 'three';

/**
 * 晚风路的天气系统：晴 / 微风 / 细雨 / 大雨 / 暴雨。
 * - 完全随机、无需手动：按加权转移矩阵在几种天气间慢慢切换，雨天（细雨 / 大雨 / 暴雨）
 *   占长期时长大头（约八成），并且每种天气都带风；
 * - 雨丝：围绕相机的 LineSegments，按雨强调整可见数量，随风倾斜（风向缓慢摆动、阵风起伏）；
 * - 水花：地面上随机绽放的圆环 Points，贴着地面高度；
 * - 天色：给天空着色器注入 uDim（压暗去饱和）与 uCover（云量），雾变浓变灰，
 *   太阳 / 半球光变暗，PMREM 环境光同步减弱；
 * - 风：全局 uWind uniform 让树叶 / 芦苇 / 灯笼摆得更凶（main/props/wilds 共享），
 *   阵风让摆幅、雨丝斜度和风声一起一阵一阵地起伏；
 * - 声音：audio.setWeather() 平滑推雨声、风声与阵风呼啸，暴雨时 audio.thunder() 打雷，
 *   伴随 gradePass.uFlash 闪电亮帧。
 * - 室内：走进小店 / 摩天轮吊舱时把雨声变闷，店内的雨丝与水花按室内体积裁掉。
 */

const MODES = {
  clear: { label: '晴', rain: 0, wind: 0.32, cloud: 0.05, dim: 0, dur: [60, 95] },
  breeze: { label: '微风', rain: 0, wind: 0.68, cloud: 0.3, dim: 0.1, dur: [65, 100] },
  drizzle: { label: '细雨', rain: 0.34, wind: 0.62, cloud: 0.64, dim: 0.44, dur: [95, 140] },
  rain: { label: '大雨', rain: 0.74, wind: 0.86, cloud: 0.88, dim: 0.64, dur: [100, 150] },
  storm: { label: '暴雨', rain: 1, wind: 1.08, cloud: 1, dim: 0.82, dur: [65, 95] },
};

// 随机天气的转移权重：雨天（细雨 / 大雨 / 暴雨）是常态，晴 / 微风只是偶尔歇一歇
// （配合各天气的停留时间，长期约 79% 的时间在下雨）
const AUTO_NEXT = {
  clear: [['clear', 0.22], ['breeze', 0.32], ['drizzle', 0.32], ['rain', 0.14]],
  breeze: [['clear', 0.2], ['breeze', 0.24], ['drizzle', 0.36], ['rain', 0.18], ['storm', 0.02]],
  drizzle: [['clear', 0.12], ['breeze', 0.16], ['drizzle', 0.34], ['rain', 0.3], ['storm', 0.08]],
  rain: [['clear', 0.04], ['breeze', 0.1], ['drizzle', 0.36], ['rain', 0.34], ['storm', 0.16]],
  storm: [['clear', 0.02], ['breeze', 0.05], ['drizzle', 0.38], ['rain', 0.4], ['storm', 0.15]],
};
// 刚打开游戏时直接从雨里开始（细雨居多，偶尔大雨 / 暴雨），不用等也不用按任何键
const START_MODES = [['drizzle', 0.55], ['rain', 0.35], ['storm', 0.1]];

const RAIN_FOG_COLOR = new THREE.Color('#4c4c62');
const SLANT_ANGLE = Math.atan2(0.4, -0.62); // 雨的基准倾斜方向（风从西北来）

const DROPS = 2400;
const DROP_HEIGHT = 21;
const SPLASHES = 150;
const SPLASH_RADIUS = 10.5;

function pickWeighted(pairs) {
  let total = 0;
  for (const [, w] of pairs) total += w;
  let r = Math.random() * total;
  for (const [k, w] of pairs) {
    r -= w;
    if (r <= 0) return k;
  }
  return pairs[0][0];
}

/** 由转移矩阵和平均停留时间算出长期下雨的时间占比（给调试 / 验收用，约 0.79）。 */
function computeRainShare() {
  const keys = Object.keys(MODES);
  const v = Object.fromEntries(keys.map((k) => [k, 1 / keys.length]));
  for (let it = 0; it < 600; it++) {
    const nv = Object.fromEntries(keys.map((k) => [k, 0]));
    for (const i of keys) {
      for (const [j, w] of AUTO_NEXT[i] || []) nv[j] += v[i] * w;
    }
    for (const k of keys) v[k] = nv[k];
  }
  let total = 0;
  let rain = 0;
  for (const k of keys) {
    const [a, b] = MODES[k].dur;
    const stay = ((a + b) / 2) * v[k];
    total += stay;
    if (MODES[k].rain > 0) rain += stay;
  }
  return total > 0 ? rain / total : 0;
}

const RAIN_SHARE = computeRainShare();

/* ------------------------------------------------------------------ */
/* 雨丝                                                                */
/* ------------------------------------------------------------------ */

const DROP_VERT = /* glsl */ `
attribute vec2 aOff;
attribute float aSpeed;
attribute float aLen;
attribute float aSeed;
attribute float aEnd;
uniform float uTime;
uniform vec3 uBase;
uniform vec2 uSlant;
uniform float uHeight;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
varying float vFade;
float boxHit(vec3 p) {
  return step(uBoxMin.x, p.x) * step(p.x, uBoxMax.x)
       * step(uBoxMin.y, p.y) * step(p.y, uBoxMax.y)
       * step(uBoxMin.z, p.z) * step(p.z, uBoxMax.z);
}
vec3 dropPos(float y) {
  return vec3(uBase.x + aOff.x + uSlant.x * y, uBase.y + y, uBase.z + aOff.y + uSlant.y * y);
}
void main() {
  float cyc = fract(aSeed - uTime * aSpeed / uHeight);
  float y0 = cyc * uHeight;       // 雨滴头
  float y1 = y0 - aLen;           // 雨滴尾
  float y = y0 - aEnd * aLen;
  vec3 wp = dropPos(y);
  // 只要雨滴有一段落在小店室内体积里，整条都不画（避免半截雨丝穿过天花板 / 墙）
  float inBox = min(1.0, boxHit(dropPos(y0)) + boxHit(dropPos(y0 - 0.5 * aLen)) + boxHit(dropPos(y1)));
  float edge = 1.0 - smoothstep(12.0, ${DROP_HEIGHT.toFixed(1)}, length(aOff));
  float top = smoothstep(${DROP_HEIGHT.toFixed(1)}, ${(DROP_HEIGHT - 1.6).toFixed(1)}, y + aLen * aEnd);
  vFade = edge * top * (1.0 - inBox);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  gl_Position.z -= 1e-4 * gl_Position.w; // 稍微前移深度，避免与半透明雨棚 z-fighting
}
`;

const DROP_FRAG = /* glsl */ `
precision mediump float;
uniform float uOpacity;
varying float vFade;
void main() {
  gl_FragColor = vec4(0.63, 0.67, 0.83, vFade * uOpacity);
}
`;

function createDrops(boxMin, boxMax) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(DROPS * 2 * 3);
  const end = new Float32Array(DROPS * 2);
  const off = new Float32Array(DROPS * 2 * 2);
  const speed = new Float32Array(DROPS * 2);
  const len = new Float32Array(DROPS * 2);
  const seed = new Float32Array(DROPS * 2);
  for (let i = 0; i < DROPS; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * (DROP_HEIGHT - 1.5);
    const ox = Math.cos(ang) * rad;
    const oz = Math.sin(ang) * rad;
    const sp = 17 + Math.random() * 9;
    const ln = 0.38 + Math.random() * 0.5;
    const sd = Math.random();
    for (let v = 0; v < 2; v++) {
      const k = i * 2 + v;
      end[k] = v;
      off[k * 2] = ox;
      off[k * 2 + 1] = oz;
      speed[k] = sp;
      len[k] = ln;
      seed[k] = sd;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  geo.setAttribute('aOff', new THREE.BufferAttribute(off, 2));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aLen', new THREE.BufferAttribute(len, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

  const mat = new THREE.ShaderMaterial({
    name: 'RainStreaks',
    uniforms: {
      uTime: { value: 0 },
      uBase: { value: new THREE.Vector3() },
      uSlant: { value: new THREE.Vector2() },
      uHeight: { value: DROP_HEIGHT },
      uOpacity: { value: 0 },
      uBoxMin: { value: boxMin },
      uBoxMax: { value: boxMax },
    },
    vertexShader: DROP_VERT,
    fragmentShader: DROP_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.LineSegments(geo, mat);
  mesh.name = 'weather-rain';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* 地面水花                                                            */
/* ------------------------------------------------------------------ */

const SPLASH_VERT = /* glsl */ `
attribute float aPhase;
attribute float aRate;
attribute float aSize;
uniform float uTime;
uniform float uScale;
uniform vec2 uBase;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
varying float vA;
void main() {
  float c = fract(uTime * aRate + aPhase);
  // position 的 x/z 是相对相机的偏移，y 已是地表高度；补上相机位置得到世界坐标
  vec3 wp = vec3(position.x + uBase.x, position.y, position.z + uBase.y);
  // 小店室内体积里不绽放水花
  float inBox = step(uBoxMin.x, wp.x) * step(wp.x, uBoxMax.x)
              * step(uBoxMin.y, wp.y) * step(wp.y, uBoxMax.y)
              * step(uBoxMin.z, wp.z) * step(wp.z, uBoxMax.z);
  vA = (1.0 - c) * (1.0 - c) * (1.0 - inBox);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  // 雨点落地只剩针尖大小的一点水星，不再画夸张的大圆水花
  float diameter = mix(0.004, 0.022, c) * aSize;
  gl_PointSize = clamp(diameter * uScale / max(0.35, -mv.z), 1.0, 9.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SPLASH_FRAG = /* glsl */ `
precision mediump float;
uniform float uAlpha;
varying float vA;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = length(q);
  // 针尖水星：中心亮、边缘很快消失；真正的涟漪交给湿地面着色器
  float core = 1.0 - smoothstep(0.0, 0.62, d);
  float a = core * vA * uAlpha * 0.7;
  if (a < 0.012) discard;
  gl_FragColor = vec4(0.76, 0.82, 0.95, a);
}
`;

function createSplashes(groundY, pixelHeight, boxMin, boxMax) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(SPLASHES * 3);
  const phase = new Float32Array(SPLASHES);
  const rate = new Float32Array(SPLASHES);
  const size = new Float32Array(SPLASHES);
  for (let i = 0; i < SPLASHES; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 1.6 + Math.sqrt(Math.random()) * SPLASH_RADIUS;
    pos[i * 3] = Math.cos(ang) * rad;
    pos[i * 3 + 1] = 0;
    pos[i * 3 + 2] = Math.sin(ang) * rad;
    phase[i] = Math.random();
    rate[i] = 1.7 + Math.random() * 1.5;
    size[i] = 0.85 + Math.random() * 0.5;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aRate', new THREE.BufferAttribute(rate, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

  const mat = new THREE.ShaderMaterial({
    name: 'RainSplashes',
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: pixelHeight * 0.78 },
      uAlpha: { value: 0 },
      uBase: { value: new THREE.Vector2() },
      uBoxMin: { value: boxMin },
      uBoxMax: { value: boxMax },
    },
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'weather-splash';
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.visible = false;

  const posAttr = geo.getAttribute('position');
  const update = (baseX, baseZ, ground, rain) => {
    const arr = posAttr.array;
    for (let i = 0; i < SPLASHES; i++) {
      const gx = baseX + arr[i * 3];
      const gz = baseZ + arr[i * 3 + 2];
      arr[i * 3 + 1] = ground(gx, gz) + 0.02;
    }
    posAttr.needsUpdate = true;
  };
  return { points, update };
}

/* ------------------------------------------------------------------ */
/* 天气主体                                                            */
/* ------------------------------------------------------------------ */

export function createWeather(scene, { sky, water, sun, hemi, fill, groundY, audio, pixelHeight, windU, indoorAt, indoorBox }) {
  const group = new THREE.Group();
  group.name = 'weather';
  scene.add(group);

  // 室内体积（四间相连小店）：雨丝 / 水花落进来就不画；没有传入时用一个空盒子
  const boxMin = new THREE.Vector3(1e6, 1e6, 1e6);
  const boxMax = new THREE.Vector3(-1e6, -1e6, -1e6);
  if (indoorBox) {
    boxMin.set(indoorBox.xMin, -1000, indoorBox.zMin);
    boxMax.set(indoorBox.xMax, indoorBox.yMax, indoorBox.zMax);
  }

  const drops = createDrops(boxMin, boxMax);
  const splashes = createSplashes(groundY, pixelHeight || window.innerHeight, boxMin, boxMax);
  group.add(drops, splashes.points);

  // 环境基线（天气只在基线上做偏移，保证晴朗时和原来完全一致）
  const baseFogColor = scene.fog.color.clone();
  const baseFogDensity = scene.fog.density;
  const baseSun = sun.intensity;
  const baseFill = fill ? fill.intensity : 0;
  const baseHemi = hemi ? hemi.intensity : 0;
  const baseHaze = water && water.uniforms ? water.uniforms.uHaze.value.clone() : null;
  const baseFogWater = water && water.uniforms ? water.uniforms.uFogDensity.value : 0;
  const baseEnv = scene.environmentIntensity ?? 0.26;

  // 全局风强 uniform：与 props/wilds/buildings 共用同一个对象（world.js 创建）
  const wind = windU || { value: 1 };

  const cur = { rain: 0, wind: MODES.clear.wind, cloud: MODES.clear.cloud, dim: 0 };
  let indoor = 0; // 室内程度 0..1：走进小店 / 摩天轮吊舱时把雨声变闷、吊舱里收起雨丝
  let gust = 1; // 阵风系数：0.7~1.4 左右，让风一阵一阵地呼吸
  let windNow = MODES.drizzle.wind; // 基础风强 × 阵风（驱动雨丝斜度与摆幅）
  const gustPh = [0, 1, 2, 3, 4].map(() => Math.random() * Math.PI * 2);
  const lastCam = { x: 0, z: 0 }; // 给调试用的相机平面位置（水花世界坐标 = 偏移 + 相机）
  const state = {
    auto: true,
    modeKey: 'drizzle',
    nextSwitch: 0,
    nextThunder: 26 + Math.random() * 18,
    flash: 0,
    rainNightTarget: 0,
  };
  let rainNightK = 0; // 雨夜模式程度 0..1：雨丝更亮更直、水花更明显

  function nextDuration(key) {
    const [a, b] = (MODES[key] || MODES.clear).dur;
    return a + Math.random() * (b - a);
  }

  function applyMode(key) {
    state.modeKey = MODES[key] ? key : 'clear';
    state.nextSwitch = nextDuration(state.modeKey);
    // 进入强降雨时，第一声雷别让人等太久
    if ((MODES[state.modeKey] || MODES.clear).rain > 0.5) {
      state.nextThunder = Math.min(state.nextThunder, 4 + Math.random() * 5);
    }
  }

  // 开场就落在雨里（不用手动切换，之后按转移权重随机走）
  applyMode(pickWeighted(START_MODES));

  function setMode(mode, { snap = false } = {}) {
    if (mode === 'auto') {
      state.auto = true;
      applyMode(state.modeKey);
    } else if (MODES[mode]) {
      state.auto = false;
      applyMode(mode);
    }
    if (snap) {
      const target = MODES[state.modeKey] || MODES.clear;
      cur.rain = target.rain;
      cur.wind = target.wind;
      cur.cloud = target.cloud;
      cur.dim = target.dim;
    }
  }

  /** 雨夜模式开关：0..1，由 main 平滑推进；只改雨丝 / 水花的观感，不改天气状态机。 */
  function setRainNight(v) {
    state.rainNightTarget = Math.max(0, Math.min(1, Number(v) || 0));
  }

  function update(dt, t, camPos) {
    // —— 自动模式下天色自己慢慢走 ——
    if (state.auto) {
      state.nextSwitch -= dt;
      if (state.nextSwitch <= 0) {
        const nextKey = pickWeighted(AUTO_NEXT[state.modeKey] || AUTO_NEXT.clear);
        applyMode(nextKey);
      }
    }
    const target = MODES[state.modeKey] || MODES.clear;

    // —— 参数平滑过渡（约 4~5 秒渐变）——
    const k = 1 - Math.exp(-dt * 0.42);
    cur.rain += (target.rain - cur.rain) * k;
    cur.wind += (target.wind - cur.wind) * k;
    cur.cloud += (target.cloud - cur.cloud) * k;
    cur.dim += (target.dim - cur.dim) * k;
    rainNightK += (state.rainNightTarget - rainNightK) * (1 - Math.exp(-dt * 2.0));
    if (rainNightK < 0.001) rainNightK = 0;

    const r = cur.rain;
    const rn = rainNightK;
    const w = cur.wind;
    const dim = cur.dim;

    // —— 室内：走进小店 / 摩天轮吊舱算「在屋里」，雨声变闷；约 0.3 秒淡入 ——
    const wantIndoor = indoorAt && indoorAt(camPos.x, camPos.y, camPos.z) ? 1 : 0;
    indoor += (wantIndoor - indoor) * (1 - Math.exp(-dt * 7));
    if (indoor < 0.002) indoor = 0;
    // 小店里靠 shader 的室内体积裁剪：屋里的雨滴不画，门外 / 窗外的雨照样看得见；
    // 摩天轮吊舱这类没有固定体积的「全封闭」位置，整片雨丝与水花直接淡出
    const inShopBox = indoorBox &&
      camPos.x > indoorBox.xMin && camPos.x < indoorBox.xMax &&
      camPos.z > indoorBox.zMin && camPos.z < indoorBox.zMax &&
      camPos.y < indoorBox.yMax;
    const open = 1 - (inShopBox ? 0 : indoor);

    // —— 风：阵风一阵一阵地起伏（树叶 / 芦苇 / 灯笼摆幅、雨丝斜度、风声一起跟着动）——
    const gRaw = Math.sin(t * 0.37 + gustPh[0]) * 0.5 + Math.sin(t * 0.83 + gustPh[1]) * 0.3 + Math.sin(t * 1.91 + gustPh[2]) * 0.2;
    gust = 1 + gRaw * (0.08 + w * 0.26);
    windNow = w * gust;
    wind.value = Math.min(2.35, 0.8 + windNow * 1.05);

    // —— 天空：云量 + 压暗去饱和 ——
    if (sky && sky.material && sky.material.uniforms.uDim) {
      sky.material.uniforms.uDim.value = dim;
      sky.material.uniforms.uCover.value = cur.cloud;
    }

    // —— 雾：变浓、变灰 ——
    if (scene.fog) {
      scene.fog.density = baseFogDensity + r * 0.003;
      scene.fog.color.copy(baseFogColor).lerp(RAIN_FOG_COLOR, Math.min(1, r * 1.3));
    }

    // —— 江面：雨点打在水面上的碎光 ——
    if (water && water.uniforms) {
      if (water.uniforms.uRain) water.uniforms.uRain.value = r;
      if (water.uniforms.uWind) water.uniforms.uWind.value = windNow;
      if (baseFogWater) water.uniforms.uFogDensity.value = baseFogWater + r * 0.0034;
      if (baseHaze && water.uniforms.uHaze) {
        water.uniforms.uHaze.value.copy(baseHaze).lerp(scene.fog.color, 0.6 * Math.min(1, r * 1.4));
      }
    }

    // —— 灯光与环境：雨天整体变暗 ——
    sun.intensity = baseSun * (1 - dim * 0.78);
    if (fill) fill.intensity = baseFill * (1 + dim * 0.55);
    if (hemi) hemi.intensity = baseHemi * (1 - dim * 0.42);
    scene.environmentIntensity = baseEnv * (1 - dim * 0.55);

    // —— 雨丝（室内收起）——
    const rOut = r * open;
    drops.visible = rOut > 0.015;
    if (drops.visible) {
      const du = drops.material.uniforms;
      du.uTime.value = t;
      du.uBase.value.set(camPos.x, camPos.y - 1.55, camPos.z);
      // 风向慢慢摆、斜度跟着阵风变，雨丝一阵斜一阵直
      const windAng = SLANT_ANGLE + Math.sin(t * 0.061 + gustPh[3]) * 0.24 + Math.sin(t * 0.17 + gustPh[4]) * 0.11;
      // 雨夜：像镜头里的夜雨一样更直、更亮
      const slant = windNow * (0.46 - 0.16 * rn);
      du.uSlant.value.set(Math.cos(windAng) * slant, Math.sin(windAng) * slant);
      du.uOpacity.value = (0.12 + r * 0.24 + rn * 0.20) * open;
      const shown = Math.round(DROPS * (0.22 + 0.78 * rOut));
      drops.geometry.setDrawRange(0, shown * 2);
    }

    // —— 地面水花（室内收起）——
    splashes.points.visible = rOut > 0.05;
    if (splashes.points.visible) {
      const su = splashes.points.material.uniforms;
      su.uTime.value = t;
      su.uAlpha.value = (0.14 + r * 0.5 + rn * 0.30) * open;
      su.uBase.value.set(camPos.x, camPos.z);
      splashes.update(camPos.x, camPos.z, groundY, r);
    }
    lastCam.x = camPos.x;
    lastCam.z = camPos.z;

    // —— 雷与闪电 ——
    if (r > 0.5) {
      state.nextThunder -= dt;
      if (state.nextThunder <= 0) {
        const strong = r > 0.8 && Math.random() < 0.65;
        state.flash = strong ? 0.3 + Math.random() * 0.3 : 0.1 + Math.random() * 0.08;
        if (audio && audio.thunder) {
          const delay = strong ? 120 + Math.random() * 200 : 500 + Math.random() * 900;
          const strength = strong ? 1 : 0.35;
          setTimeout(() => audio.thunder(strength), delay);
        }
        state.nextThunder = strong ? 7 + Math.random() * 9 : 16 + Math.random() * 20;
      }
    } else if (state.nextThunder < 9) {
      state.nextThunder = 9 + Math.random() * 8;
    }
    state.flash = Math.max(0, state.flash - dt * 2.6);

    // —— 声音（室内雨声变闷变小；阵风让风声一阵一阵地起）——
    if (audio && audio.setWeather) audio.setWeather(r, w, indoor, gust);
  }

  /** 调试：当前这一帧有多少雨滴 / 水花落在室内体积里（这些会被 shader 裁掉、不画）。 */
  function rainInBox() {
    const out = { rainInside: 0, splashInside: 0 };
    if (!indoorBox) return out;
    const min = { x: boxMin.x, y: boxMin.y, z: boxMin.z };
    const max = { x: boxMax.x, y: boxMax.y, z: boxMax.z };
    const du = drops.material.uniforms;
    const geo = drops.geometry;
    const aOff = geo.getAttribute('aOff');
    const aSeed = geo.getAttribute('aSeed');
    const aSpeed = geo.getAttribute('aSpeed');
    const t = du.uTime.value;
    const bx = du.uBase.value.x, by = du.uBase.value.y, bz = du.uBase.value.z;
    const sx = du.uSlant.value.x, sz = du.uSlant.value.y;
    const n = drops.visible ? Math.floor((geo.drawRange.count || 0) / 2) : 0;
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      const cyc = (((aSeed.getX(i) - (t * aSpeed.getX(i)) / DROP_HEIGHT) % 1) + 1) % 1;
      const y = cyc * DROP_HEIGHT;
      const wx = bx + aOff.getX(i) + sx * y;
      const wy = by + y;
      const wz = bz + aOff.getY(i) + sz * y;
      if (wx > min.x && wx < max.x && wy > min.y && wy < max.y && wz > min.z && wz < max.z) cnt++;
    }
    out.rainInside = cnt;
    if (splashes.points.visible) {
      const sp = splashes.points.geometry.getAttribute('position');
      let sc = 0;
      for (let i = 0; i < SPLASHES; i++) {
        const x = lastCam.x + sp.getX(i), y = sp.getY(i), z = lastCam.z + sp.getZ(i);
        if (x > min.x && x < max.x && y > min.y && y < max.y && z > min.z && z < max.z) sc++;
      }
      out.splashInside = sc;
    }
    return out;
  }

  return {
    group,
    windU: wind,
    flash: () => state.flash,
    label: () => (MODES[state.modeKey] || MODES.clear).label,
    setMode,
    setRainNight,
    rainInBox,
    info(debug = false) {
      const dr = drops.geometry.drawRange;
      const o = {
        mode: state.auto ? 'auto' : state.modeKey,
        label: (MODES[state.modeKey] || MODES.clear).label,
        auto: state.auto,
        rain: Math.round(cur.rain * 1000) / 1000,
        wind: Math.round(cur.wind * 1000) / 1000,
        gust: Math.round(gust * 1000) / 1000,
        windNow: Math.round(windNow * 1000) / 1000,
        rainShare: Math.round(RAIN_SHARE * 1000) / 1000,
        nextSwitch: Math.round(state.nextSwitch),
        flash: Math.round(state.flash * 1000) / 1000,
        drops: drops.visible ? Math.round((dr.count || 0) / 2) : 0,
        splashes: splashes.points.visible ? SPLASHES : 0,
        indoor: Math.round(indoor * 100) / 100,
        rainNight: Math.round(rainNightK * 100) / 100,
      };
      if (debug) {
        const b = rainInBox();
        o.rainInside = b.rainInside;
        o.splashInside = b.splashInside;
      }
      return o;
    },
    update,
  };
}
