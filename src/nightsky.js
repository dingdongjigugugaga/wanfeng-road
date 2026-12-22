import * as THREE from 'three';

/**
 * 夜空与流星雨系统（与天气系统并列的第二条时间线）：
 * - 夜色呼吸：黄昏 ⇄ 深夜缓慢交替（默认自动，约 5 分 20 秒一个周期，开局从黄昏开始）。
 *   深夜时天空沉入深蓝、银河与星海浮现、一弯月亮挂起、街灯相对更暖、雾更沉、环境声更静。
 * - 流星：单个 Pool 的拖尾流星围绕玩家天区划过；夜里偶发「流星雨爆发」，一连串流星
 *   从同一辐射点散开，江面倒影里也能看到。抬头看流星（累计 3 颗）会解锁手账「对着流星许了愿」。
 * - 江上夜渔船：一盏孤灯的小船在江心缓慢漂移，深夜灯更亮——孤独感的注脚。
 *
 * 注意：本模块在 weather.update() 之后每帧调用，直接在天气结果上做夜间衰减
 * （weather 每帧从基线重写灯光 / 雾，因此这里用 *= 叠加不会产生复利）。
 */

const NIGHT_FOG_COLOR = new THREE.Color('#0a0e20');
const NIGHT_WATER_HAZE = new THREE.Color('#0d1226');
const PERIOD = 320; // 黄昏 ⇄ 深夜周期（秒）
const METEOR_POOL = 10;

/* ---------------- meteor: a fading streak with a bright head ---------------- */

const METEOR_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const METEOR_FRAG = /* glsl */ `
precision mediump float;
uniform float uLife;   // 0..1 lifetime progress
uniform float uBright;
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.x;                    // u=0 头部 -> u=1 尾
  float head = exp(-u * 6.5);
  float tail = smoothstep(1.0, 0.0, u) * 0.3;
  float core = exp(-u * 26.0) * 1.8;
  float side = exp(-pow((vUv.y - 0.5) * 2.0, 2.0) * 7.0);
  float env = smoothstep(0.0, 0.07, uLife) * (1.0 - smoothstep(0.68, 1.0, uLife));
  vec3 col = mix(vec3(0.60, 0.76, 1.0), vec3(1.0, 0.96, 0.88), core * 0.4);
  float a = (head + tail) * side * env * uBright;
  gl_FragColor = vec4(col * a + vec3(1.0, 1.0, 0.95) * core * side * env * uBright * 0.55, 1.0);
}
`;

/* ------------- milky-way highlight stars: twinkling point sprites ------------ */

const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aTint;
uniform float uTime;
uniform float uNight;
varying float vA;
varying vec3 vTint;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (900.0 / max(1.0, -mv.z));
  float tw = 0.5 + 0.5 * sin(uTime * (0.5 + fract(aPhase) * 1.9) + aPhase * 41.0);
  vA = (0.5 + 0.5 * tw) * uNight;
  vTint = aTint;
  gl_Position = projectionMatrix * mv;
}
`;

const STAR_FRAG = /* glsl */ `
precision mediump float;
varying float vA;
varying vec3 vTint;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.12, d);
  gl_FragColor = vec4(vTint * a * vA * 2.1, 1.0);
}
`;

/* ------------------------------- helpers ------------------------------------ */

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 程序化光斑贴图（灯晕 / 星点用），不依赖外部素材。 */
function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 银河亮星：与 sky.js 银河带同一平面法线（mwN），70% 的星落在带内，
 * 其余散在全穹。跟随相机水平位置，半径 300 的穹顶。
 */
function buildMilkyStars() {
  const N = 1400;
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const phase = new Float32Array(N);
  const tint = new Float32Array(N * 3);
  const mwN = new THREE.Vector3(0.58, 0.3, 0.76).normalize();
  const mwU = new THREE.Vector3().crossVectors(mwN, new THREE.Vector3(0, 1, 0)).normalize();
  const mwV = new THREE.Vector3().crossVectors(mwN, mwU).normalize();
  const d = new THREE.Vector3();
  const TINTS = [
    [0.82, 0.87, 1.0],
    [1.0, 0.94, 0.82],
    [0.72, 0.82, 1.0],
    [1.0, 0.85, 0.78],
    [0.9, 0.92, 1.0],
  ];
  for (let i = 0; i < N; i++) {
    if (Math.random() < 0.72) {
      // 带内：沿银河走向铺开，横向收窄
      d.set(0, 0, 0)
        .addScaledVector(mwU, (Math.random() * 2 - 1) * 0.96)
        .addScaledVector(mwV, (Math.random() * 2 - 1) * 0.2)
        .addScaledVector(mwN, (Math.random() * 2 - 1) * 0.14)
        .normalize();
    } else {
      do {
        d.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      } while (d.y < 0.05);
    }
    if (d.y < 0.045) d.y = 0.045;
    d.normalize().multiplyScalar(300);
    pos[i * 3] = d.x;
    pos[i * 3 + 1] = d.y;
    pos[i * 3 + 2] = d.z;
    size[i] = 0.9 + Math.random() * Math.random() * 3.4;
    phase[i] = Math.random();
    const t = TINTS[Math.floor(Math.random() * TINTS.length)];
    tint[i * 3] = t[0];
    tint[i * 3 + 1] = t[1];
    tint[i * 3 + 2] = t[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    name: 'NightStars',
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'milky-stars';
  points.frustumCulled = false;
  points.renderOrder = 5;
  return points;
}

/* ----------------------------- night fishing boat --------------------------- */

function buildFishingBoat() {
  const group = new THREE.Group();
  group.name = 'night-fishing-boat';

  const hullMat = new THREE.MeshStandardMaterial({ color: '#3a2c21', roughness: 0.86, metalness: 0 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 1.15), hullMat);
  hull.position.y = 0.1;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.12, 1.3), new THREE.MeshStandardMaterial({ color: '#59422c', roughness: 0.8 }));
  trim.position.y = 0.36;
  group.add(hull, trim);

  // 篷：压扁的半球沿船长拉长
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#4c3a28', roughness: 0.92 }),
  );
  canopy.scale.set(1.8, 0.72, 1.0);
  canopy.position.set(-0.25, 0.4, 0);
  group.add(canopy);

  // 篷口的暖灯 + 光晕
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#2b1d12',
    emissive: new THREE.Color('#ffb45e'),
    emissiveIntensity: 0.6,
  });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), lampMat);
  lamp.position.set(1.32, 0.52, 0);
  const glowTex = makeGlowTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color('#ffc479'),
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  glow.scale.set(3.4, 3.4, 1);
  glow.position.copy(lamp.position);
  group.add(lamp, glow);

  return { group, lampMat, glow };
}

/* ============================== createNightSky ============================== */

export function createNightSky(scene, { sky, sun, hemi, fill, water, groundY, audio, weather }) {
  const group = new THREE.Group();
  group.name = 'night-sky';
  scene.add(group);

  // 天气基线（与 weather.js 同一批基线，供 info 对照；灯光叠加直接 *=）
  const nightFog = NIGHT_FOG_COLOR.clone();

  const stars = buildMilkyStars();
  group.add(stars);

  // ---- 流星池 ----
  const meteors = [];
  for (let i = 0; i < METEOR_POOL; i++) {
    const mat = new THREE.ShaderMaterial({
      name: 'Meteor',
      uniforms: { uLife: { value: 0 }, uBright: { value: 1.2 } },
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    group.add(mesh);
    meteors.push({
      mesh, mat,
      active: false,
      pos: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      speed: 0, age: 0, dur: 1, len: 14, wide: 0.55,
    });
  }

  const boat = buildFishingBoat();
  group.add(boat.group);

  const state = {
    auto: true,
    manual: 'dusk',
    night: 0,
    target: 0,
    // 流星
    nextMeteor: 5,
    shower: false,
    showerT: 0,
    showerAz: 0,
    showerSign: 1,
    nextShowerRoll: 95 + Math.random() * 70,
    showerFlag: false,
    meteorsSeen: 0,
    wishSeen: 0,
    // 夜渔船
    boatSeenT: 0,
    boatDone: false,
  };

  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _v4 = new THREE.Vector3();
  const _m4 = new THREE.Matrix4();

  function spawnMeteor(camPos, showerMode) {
    const m = meteors.find((x) => !x.active);
    if (!m) return;
    const bolide = !showerMode && Math.random() < 0.15;
    const az = showerMode
      ? state.showerAz + (Math.random() - 0.5) * 0.85
      : Math.random() * Math.PI * 2;
    const d = showerMode ? 85 + Math.random() * 60 : 80 + Math.random() * 80;
    const h = showerMode ? 44 + Math.random() * 50 : 38 + Math.random() * 60;
    m.pos.set(
      camPos.x + Math.cos(az) * d,
      h,
      camPos.z + Math.sin(az) * d,
    );
    // 方向：水平切向为主（流星雨同向散开）+ 向下坠
    const sign = showerMode ? state.showerSign : Math.random() < 0.5 ? 1 : -1;
    const down = showerMode ? 0.42 + Math.random() * 0.25 : 0.5 + Math.random() * 0.4;
    m.dir.set(-Math.sin(az) * sign * (0.5 + Math.random() * 0.5), -down, Math.cos(az) * sign * (0.5 + Math.random() * 0.5)).normalize();
    m.speed = bolide ? 55 + Math.random() * 20 : showerMode ? 85 + Math.random() * 55 : 75 + Math.random() * 65;
    m.dur = bolide ? 2.1 + Math.random() * 0.9 : showerMode ? 1.2 + Math.random() * 1.0 : 1.0 + Math.random() * 0.9;
    m.len = bolide ? 26 + Math.random() * 10 : showerMode ? 11 + Math.random() * 7 : 12 + Math.random() * 8;
    m.wide = bolide ? 1.0 : 0.5 + Math.random() * 0.2;
    m.age = 0;
    m.active = true;
    m.mesh.visible = true;
    m.mat.uniforms.uBright.value = bolide ? 2.5 : showerMode ? 1.05 + Math.random() * 0.5 : 1.2 + Math.random() * 0.5;
    state.meteorsSeen++;

    // 抬头且流星在天区附近 -> 记一颗「看见」（累计 3 颗解锁许愿）
    // 若玩家明显在仰望星空（仰角 > 0.9 rad），划过的流星都算看见
    if (state.night > 0.35 && state.wishSeen < 3) {
      _v1.copy(m.pos).sub(camPos).normalize();
      const cp = Math.cos(lookPitch);
      _v2.set(Math.sin(lookYaw) * cp, Math.sin(lookPitch), -Math.cos(lookYaw) * cp);
      if (_v1.dot(_v2) > 0.4 || lookPitch > 0.9) state.wishSeen++;
    }
  }

  // spawnMeteor 里用到的最新视角（update 每帧刷新）
  let lookYaw = 0;
  let lookPitch = 0;

  function startShower() {
    state.shower = true;
    state.showerT = 20 + Math.random() * 14;
    state.showerAz = Math.random() * Math.PI * 2;
    state.showerSign = Math.random() < 0.5 ? 1 : -1;
    state.showerFlag = true;
  }

  function update(dt, t, camPos, look) {
    lookYaw = look ? look.yaw : 0;
    lookPitch = look ? Math.max(-0.2, look.pitch) : 0;

    // —— 天气快照（阴雨 / 阴天时星与银河被云水掩住）——
    let rain = 0;
    let dim = 0;
    if (weather && weather.info) {
      const wi = weather.info();
      rain = wi.rain;
      dim = wi.dim !== undefined ? wi.dim : 0;
    }
    const veil = Math.min(1, rain * 1.15) * 0.85 + dim * 0.6;

    // —— 夜色推进 ——
    if (state.auto) {
      const raw = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / PERIOD - 1.35);
      state.target = smoothstep(0.34, 0.66, raw);
    }
    state.night += (state.target - state.night) * (1 - Math.exp(-dt * 0.55));
    const n = state.night;

    // —— 天空：夜色 uniform（银河 / 星海 / 月亮都在 shader 里）——
    // 蓝调时刻（黄昏→深夜中段）：粉紫晚霞与深蓝星空同框，星星/银河提前亮起
    const bh = smoothstep(0.08, 0.36, n) * (1 - smoothstep(0.78, 0.98, n));
    const nightVis = Math.max(n, bh * 0.94);
    if (sky && sky.material && sky.material.uniforms.uNight) {
      sky.material.uniforms.uNight.value = n * (1 - Math.min(1, veil));
    }

    // —— 灯光：夜里日辉退场，路灯窗灯成为主角 ——
    if (sun) sun.intensity *= 1 - n * 0.62;
    if (hemi) hemi.intensity *= 1 - n * 0.3;
    if (fill) fill.intensity *= 1 - n * 0.16;
    scene.environmentIntensity *= 1 - n * 0.35;

    // —— 雾：夜里更沉、更蓝黑 ——
    if (scene.fog) {
      scene.fog.density *= 1 + n * 0.16;
      scene.fog.color.lerp(nightFog, n * 0.72);
    }
    if (water && water.uniforms) {
      if (water.uniforms.uFogDensity) water.uniforms.uFogDensity.value *= 1 + n * 0.12;
      if (water.uniforms.uHaze) water.uniforms.uHaze.value.lerp(NIGHT_WATER_HAZE, n * 0.55);
    }

    // —— 银河亮星跟随相机 ——
    stars.position.set(camPos.x, 0, camPos.z);
    const su = stars.material.uniforms;
    su.uTime.value = t;
    su.uNight.value = nightVis * (1 - Math.min(1, veil));

    // —— 流星调度 ——
    const nightFactor = Math.max(0, (n - 0.22) / 0.78);
    if (state.shower) {
      state.showerT -= dt;
      state.nextMeteor -= dt;
      if (state.showerT <= 0) {
        state.shower = false;
        state.nextMeteor = 4 + Math.random() * 6;
      } else if (state.nextMeteor <= 0) {
        spawnMeteor(camPos, true);
        if (Math.random() < 0.45) spawnMeteor(camPos, true); // 一 burst 常常两三颗
        state.nextMeteor = 0.45 + Math.random() * 0.85;
      }
    } else {
      state.nextMeteor -= dt * nightFactor * (rain > 0.45 ? 0 : 1);
      if (state.nextMeteor <= 0) {
        if (nightFactor > 0 && rain <= 0.45) spawnMeteor(camPos, false);
        state.nextMeteor = 4.5 + Math.random() * 7;
      }
      state.nextShowerRoll -= dt * nightFactor * nightFactor;
      if (state.nextShowerRoll <= 0) {
        state.nextShowerRoll = 80 + Math.random() * 70;
        if (nightFactor > 0.45 && rain <= 0.45 && Math.random() < 0.6) startShower();
      }
    }

    // —— 流星推进 ——
    for (const m of meteors) {
      if (!m.active) continue;
      m.age += dt;
      const life = m.age / m.dur;
      if (life >= 1) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      _v3.copy(m.dir).multiplyScalar(m.speed * dt);
      m.pos.add(_v3);
      m.mesh.position.copy(m.pos).addScaledVector(m.dir, m.len * 0.5);
      // 拖尾平面：X 轴沿飞行方向，平面法向朝向相机（billboard）
      _v4.copy(camPos).sub(m.mesh.position).normalize();
      _v3.crossVectors(m.dir, _v4).normalize();
      _v2.crossVectors(_v3, m.dir).normalize();
      _m4.makeBasis(m.dir, _v2, _v3);
      m.mesh.quaternion.setFromRotationMatrix(_m4);
      m.mesh.scale.set(m.len, m.wide, 1);
      m.mat.uniforms.uLife.value = life;
    }

    // —— 夜渔船 ——
    const bt = t * 0.12;
    const bx = 56 + Math.sin(t * 0.011 + 1.7) * 13 + Math.sin(t * 0.0043) * 8;
    const bz = -76 + Math.cos(t * 0.0072) * 19 + Math.sin(t * 0.0029 + 0.6) * 9;
    boat.group.position.set(bx, (groundY !== undefined ? groundY : 0) * 0 - 0.62 + Math.sin(bt) * 0.05, bz);
    boat.group.rotation.set(Math.sin(bt * 0.8) * 0.02, 0.25 + Math.sin(t * 0.006) * 0.4, Math.sin(bt * 0.6 + 1) * 0.03);
    boat.lampMat.emissiveIntensity = 0.5 + n * 2.1;
    boat.glow.material.opacity = 0.16 + n * 0.55;
    const gs = 3.0 + n * 2.2;
    boat.glow.scale.set(gs, gs, 1);
    // 看见夜渔灯（夜里在河边、离船足够近）
    if (!state.boatDone) {
      const dist = Math.hypot(camPos.x - bx, camPos.z - bz);
      if (n > 0.5 && camPos.x > 3.5 && dist < 68) {
        state.boatSeenT += dt;
        if (state.boatSeenT > 1.6) state.boatDone = true;
      }
    }

    // —— 声音：夜里更静、偶有夜枭 ——
    if (audio && audio.setNight) audio.setNight(n);
  }

  return {
    group,
    nightValue: () => Math.round(state.night * 1000) / 1000,
    wishProgress: () => Math.min(3, state.wishSeen),
    boatDone: () => state.boatDone,
    consumeShowerStart: () => {
      const f = state.showerFlag;
      state.showerFlag = false;
      return f;
    },
    /** 手动定夜：数字 0..1，或 'auto' 回到自动呼吸。snap=true 时立刻生效（雨夜模式一键直达）。 */
    setNight(v, { snap = false } = {}) {
      if (v === 'auto') {
        state.auto = true;
        return;
      }
      state.auto = false;
      state.target = Math.min(1, Math.max(0, Number(v) || 0));
      state.manual = state.target > 0.8 ? 'night' : state.target > 0.25 ? 'blue' : 'dusk';
      if (snap) state.night = state.target;
    },
    forceShower() {
      startShower();
    },
    info() {
      return {
        night: Math.round(state.night * 1000) / 1000,
        auto: state.auto,
        mode: state.auto ? 'auto' : state.manual,
        meteorsActive: meteors.filter((m) => m.active).length,
        meteorsSeen: state.meteorsSeen,
        shower: state.shower,
        wishSeen: Math.min(3, state.wishSeen),
        boatDone: state.boatDone,
      };
    },
    update,
  };
}
