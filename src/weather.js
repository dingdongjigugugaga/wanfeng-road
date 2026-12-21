import * as THREE from 'three';

/**
 * 晚风路的天气系统：晴 / 微风 / 细雨 / 大雨 / 暴雨。
 * - 雨丝：围绕相机的 LineSegments，按雨强调整可见数量，随风倾斜；
 * - 水花：地面上随机绽放的圆环 Points，贴着地面高度；
 * - 天色：给天空着色器注入 uDim（压暗去饱和）与 uCover（云量），雾变浓变灰，
 *   太阳 / 半球光变暗，PMREM 环境光同步减弱；
 * - 风：全局 uWind uniform 让树叶 / 芦苇 / 灯笼摆得更凶（main/props/wilds 共享）；
 * - 声音：audio.setWeather() 平滑推雨声与风声，暴雨时 audio.thunder() 打雷，
 *   伴随 gradePass.uFlash 闪电亮帧。
 * - 默认「自动」模式：天色自己慢慢变化（晴 → 微风 → 细雨 → …），按 T 可手动切换。
 */

const MODES = {
  clear: { label: '晴', rain: 0, wind: 0.18, cloud: 0.05, dim: 0 },
  breeze: { label: '微风', rain: 0, wind: 0.55, cloud: 0.3, dim: 0.1 },
  drizzle: { label: '细雨', rain: 0.32, wind: 0.34, cloud: 0.62, dim: 0.42 },
  rain: { label: '大雨', rain: 0.72, wind: 0.55, cloud: 0.85, dim: 0.62 },
  storm: { label: '暴雨', rain: 1, wind: 0.88, cloud: 1, dim: 0.8 },
};

const ORDER = ['clear', 'breeze', 'drizzle', 'rain', 'storm'];
const CYCLE = ['auto', ...ORDER];

// 自动模式的转移权重：多数时候晴 / 微风，暴雨比较少见，且暴雨之后总会缓下来
const AUTO_NEXT = {
  clear: [['breeze', 0.44], ['drizzle', 0.26], ['clear', 0.3]],
  breeze: [['clear', 0.36], ['drizzle', 0.3], ['rain', 0.2], ['breeze', 0.14]],
  drizzle: [['rain', 0.3], ['clear', 0.26], ['breeze', 0.22], ['drizzle', 0.22]],
  rain: [['drizzle', 0.38], ['storm', 0.24], ['breeze', 0.2], ['rain', 0.18]],
  storm: [['rain', 0.5], ['drizzle', 0.34], ['storm', 0.16]],
};

const RAIN_FOG_COLOR = new THREE.Color('#4c4c62');
const SLANT_DIR = new THREE.Vector2(-0.62, 0.4); // 雨的倾斜方向（风向）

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
varying float vFade;
void main() {
  float cyc = fract(aSeed - uTime * aSpeed / uHeight);
  float y = cyc * uHeight - aEnd * aLen;
  vec3 wp = vec3(
    uBase.x + aOff.x + uSlant.x * y,
    uBase.y + y,
    uBase.z + aOff.y + uSlant.y * y
  );
  float edge = 1.0 - smoothstep(12.0, ${DROP_HEIGHT.toFixed(1)}, length(aOff));
  float top = smoothstep(${DROP_HEIGHT.toFixed(1)}, ${(DROP_HEIGHT - 1.6).toFixed(1)}, y + aLen * aEnd);
  vFade = edge * top;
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

function createDrops() {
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
varying float vA;
void main() {
  float c = fract(uTime * aRate + aPhase);
  vA = (1.0 - c) * (1.0 - c);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float diameter = mix(0.05, 0.34, c) * aSize;
  gl_PointSize = clamp(diameter * uScale / max(0.35, -mv.z), 1.0, 42.0);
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
  float ring = smoothstep(0.5, 0.82, d) * (1.0 - smoothstep(0.86, 1.0, d));
  float a = ring * vA * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.72, 0.76, 0.9, a);
}
`;

function createSplashes(groundY, pixelHeight) {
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

export function createWeather(scene, { sky, water, sun, hemi, fill, groundY, audio, pixelHeight, windU }) {
  const group = new THREE.Group();
  group.name = 'weather';
  scene.add(group);

  const drops = createDrops();
  const splashes = createSplashes(groundY, pixelHeight || window.innerHeight);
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
  const state = {
    auto: true,
    modeKey: 'clear',
    nextSwitch: 90 + Math.random() * 60,
    nextThunder: 26 + Math.random() * 18,
    flash: 0,
  };

  function applyMode(key) {
    state.modeKey = key;
    state.nextSwitch = 70 + Math.random() * 70;
    // 进入强降雨时，第一声雷别让人等太久
    if ((MODES[key] || MODES.clear).rain > 0.5) {
      state.nextThunder = Math.min(state.nextThunder, 4 + Math.random() * 5);
    }
  }

  function setMode(mode) {
    if (mode === 'auto') {
      state.auto = true;
      applyMode(state.modeKey);
    } else if (MODES[mode]) {
      state.auto = false;
      applyMode(mode);
    }
  }

  function cycle() {
    const at = CYCLE.indexOf(state.auto ? 'auto' : state.modeKey);
    const next = CYCLE[(at + 1) % CYCLE.length];
    setMode(next);
    return { mode: next, label: MODES[state.modeKey].label, auto: state.auto };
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

    const r = cur.rain;
    const w = cur.wind;
    const dim = cur.dim;

    // —— 风：树叶 / 芦苇 / 灯笼的共享摆幅 ——
    wind.value = 1 + (w - MODES.clear.wind) * 1.25;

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

    // —— 雨丝 ——
    drops.visible = r > 0.015;
    if (drops.visible) {
      const du = drops.material.uniforms;
      du.uTime.value = t;
      du.uBase.value.set(camPos.x, camPos.y - 1.55, camPos.z);
      du.uSlant.value.set(SLANT_DIR.x * w * 0.5, SLANT_DIR.y * w * 0.5);
      du.uOpacity.value = 0.12 + r * 0.24;
      const shown = Math.round(DROPS * (0.22 + 0.78 * r));
      drops.geometry.setDrawRange(0, shown * 2);
    }

    // —— 地面水花 ——
    splashes.points.visible = r > 0.05;
    if (splashes.points.visible) {
      const su = splashes.points.material.uniforms;
      su.uTime.value = t;
      su.uAlpha.value = 0.14 + r * 0.5;
      splashes.update(camPos.x, camPos.z, groundY, r);
    }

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

    // —— 声音 ——
    if (audio && audio.setWeather) audio.setWeather(r, w);
  }

  return {
    group,
    windU: wind,
    flash: () => state.flash,
    label: () => (MODES[state.modeKey] || MODES.clear).label,
    setMode,
    cycle,
    info() {
      const dr = drops.geometry.drawRange;
      return {
        mode: state.auto ? 'auto' : state.modeKey,
        label: (MODES[state.modeKey] || MODES.clear).label,
        rain: Math.round(cur.rain * 1000) / 1000,
        wind: Math.round(cur.wind * 1000) / 1000,
        flash: Math.round(state.flash * 1000) / 1000,
        drops: drops.visible ? Math.round((dr.count || 0) / 2) : 0,
        splashes: splashes.points.visible ? SPLASHES : 0,
      };
    },
    update,
  };
}
