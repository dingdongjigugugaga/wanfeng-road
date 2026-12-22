import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { setMaxAnisotropy, clamp, damp, smoothstep, lerp } from './utils.js';
import { initHeroes } from './heroes.js';
import { createWorld } from './world.js';
import { Ambience } from './audio.js';
import { createWeather } from './weather.js';
import { createNightSky } from './nightsky.js';
import { createRainNight, RAIN_NIGHT_START } from './rainNight.js';
import { createPhoneMusic } from './phoneMusic.js';
import { createWindyValley } from './windyValley.js';
import { LAYOUT, AUTO_STROLL_POINTS, zoneAt, groundHeight, insideShop, SOUTH_SHOPS } from './layout.js';

const $ = (id) => document.getElementById(id);

const els = {
  canvas: $('scene'),
  menu: $('menu'),
  pause: $('pause'),
  hud: $('hud'),
  toast: $('toast'),
  toastCn: $('toast-cn'),
  toastSub: $('toast-sub'),
  locCn: $('loc-cn'),
  locSub: $('loc-sub'),
  weatherLabel: $('weather-label'),
  weatherIcon: $('weather-icon'),
  weatherChip: $('weather-chip'),
  pFill: $('p-fill'),
  pDot: $('p-dot'),
  modePill: $('mode-pill'),
  retryHint: $('retry-hint'),
  lookUI: $('look-ui'),
  lookDot: $('look-dot'),
  pauseLoc: $('pause-loc'),
  soundToggle: $('btn-sound'),
  soundLabel: $('sound-label'),
  hintSound: $('hint-sound'),
  joy: $('joy'),
  joyKnob: $('joy-knob'),
  loading: $('loading'),
  loadingText: $('loading-text'),
  prompt: $('prompt'),
  promptText: $('prompt-text'),
  promptFill: $('prompt-fill'),
  promptBar: $('prompt-bar'),
  journal: $('journal'),
  journalCount: $('journal-count'),
  journalLatest: $('journal-latest'),
  journalList: $('journal-list'),
};

const isCoarse = (() => {
  try {
    return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches;
  } catch {
    return false;
  }
})();

// Once a lock request is blocked for good (sandboxed preview iframe / unsupported), stay in the
// free-look fallback for this walk; resetPlayer() re-arms it on a fresh start. Transient failures
// (e.g. the short cooldown right after leaving lock with Esc) keep retrying on the next click.
let lockUnavailable = false;
let lockTimer = 0;
const LOCK_BLOCKED_RE = /sandbox|allow-pointer-lock|not valid for pointer lock|not supported|disallowed|permission|denied/i;

const AUTO_SPEED = 2.45;
const WALK_SPEED = 2.7;
const RUN_SPEED = 5.3;
const EYE = LAYOUT.eyeHeight;
const PLAYER_R = 0.3;
// 可骑车辆：单车与电动车。两种车都比跑步（5.3）快，电动车更快更稳。
const RIDE_KINDS = {
  bike: { label: '骑上自行车', name: '单车', speed: 6.0, fast: 8.4, accel: 4.4, fastAccel: 5.6, drag: 2.4, steer: 1.55, lean: 0.2, eye: 1.62 },
  ebike: { label: '骑上电动车', name: '电动车', speed: 8.2, fast: 11.0, accel: 5.2, fastAccel: 6.4, drag: 1.9, steer: 1.22, lean: 0.13, eye: 1.66 },
};
const TAU = Math.PI * 2;
const FERRIS_LAP = TAU * 0.975;

/** 手账：11 件在城里可以做的暖小事。 */
const JOURNAL_IDS = ['cat', 'bike', 'ferris', 'restaurant', 'dessert', 'grocery', 'record', 'bench', 'vending', 'postbox', 'snack', 'meteor', 'fishing'];
const JOURNAL_LABELS = {
  cat: '摸了摸小猫',
  bike: '骑上单车',
  ferris: '坐了一圈摩天轮',
  restaurant: '小馆吃了阳春面',
  dessert: '糖水喝了桂花酒酿',
  grocery: '杂货铺买了热可可',
  record: '唱片行听了黑胶',
  bench: '长椅上歇了脚',
  vending: '售货机买了热饮',
  postbox: '寄出一张明信片',
  snack: '小吃部买了小笼包',
  meteor: '对着流星许了愿',
  fishing: '望见江心一点渔火',
};

/** 短互动（买 / 听 / 寄 / 外带）的时长、音效与文案。 */
const SIMPLE_DEFS = {
  buy: { dur: 1.5, sfx: 'buy', busy: '在货架上挑一罐热可可…', done: '热可可捧在手心，甜得很踏实', sub: 'XINGHE STORE · 星河杂货铺', journal: 'grocery' },
  listen: { dur: 1.7, sfx: 'vinyl', busy: '唱针轻轻落下…', done: '黑胶沙沙转着，像把黄昏放慢了一点', sub: 'VINYL & BOOKS · 星河唱片行', journal: 'record' },
  vending: { dur: 1.1, sfx: 'buy', busy: '投币，哐当一声…', done: '热饮滚落，暖手暖心', sub: 'VENDING · 自动售货机', journal: 'vending' },
  postbox: { dur: 1.0, sfx: 'mail', busy: '把明信片投进邮筒…', done: '明信片寄出，带着江风的味道', sub: 'POSTBOX · 绿色邮筒', journal: 'postbox' },
  snack: { dur: 1.3, sfx: 'buy', busy: '师傅正掀开蒸笼…', done: '一笼小笼包打包好了，边走边吃', sub: 'LINJIANG SNACKS · 临江小吃部', journal: 'snack' },
};

const state = {
  mode: 'loading', // loading | menu | walk | auto | paused
  pausedFrom: 'walk',
  yaw: LAYOUT.start.yaw,
  pitch: LAYOUT.start.pitch,
  pos: new THREE.Vector3(LAYOUT.start.x, 0, LAYOUT.start.z),
  camY: EYE + 0.13,
  stepAccum: 0,
  moving: 0,
  locked: false,
  hadLock: false,
  wantLock: false,
  fallback: false,
  dragging: false,
  hudVisible: true,
  soundOn: true,
  zoneId: '',
  weatherLabel: '',
  weatherShown: false,
  nightIcon: false,
  autoU: 0,
  autoFovKick: 0,
  timeScale: 1,
  elapsed: 0,
  fps: 0,
  toastTimer: 0,
  retryTimer: 0,
  keys: new Set(),
  joyX: 0,
  joyY: 0,
  // interactions
  bike: null,
  bikeSpeed: 0,
  bikeLean: 0,
  ride: null,
  seat: null,
  action: null,
  journal: new Set(),
  promptTarget: null,
  promptLabel: '',
  promptVisible: false,
  journalFlash: 0,
  // 夜色：Y 键循环提示、流星雨 toast、夜渔船 toast、许愿进度
  nightToastShown: 0,
  showerToastAt: 0,
  wishCount: 0,
  // 雨夜模式（WANFENG 24H）：N 键 / 标题「雨夜漫步」/ 暂停菜单切换
  rainNightOn: false,
  rainNight: 0,
  // 雨夜 · 手机 + 耳机听歌（P 键）：歌曲独立淡入淡出，雨声保留
  phoneOpen: false,
  // 去有风的地方（V 键 / 标题按钮 / 暂停菜单）：独立吉卜力风山谷，六章自动电影镜头
  valleyOn: false,
  valleyPaused: false,
  valleyFrom: 'menu', // menu | walk | auto
  valleyUiHidden: false,
};

let renderer, scene, camera, composer, bloomPass, gradePass, renderPass, world, audio, timer, weather, nightsky, rainNight, phoneMusic, valley;
let valleyClock = 0;
let pauseDefaults = null;
const hearts = [];
let heartTex = null;

// Final look pass (runs in linear HDR before OutputPass): gentle split-tone and soft vignette.
// No grain / temporal noise — the frame stays clean and crisp while walking.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.28 },
    uFlash: { value: 0 },
    uRainNight: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uFlash;
    uniform float uRainNight;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // warm highlights, cool violet shadows
      c *= mix(vec3(0.95, 0.96, 1.09), vec3(1.055, 1.0, 0.945), smoothstep(0.015, 0.5, lum));
      // 雨夜：冷蓝阴影 + 暖灯高光，轻微对比与细颗粒（成片雨夜质感）
      if (uRainNight > 0.001) {
        vec3 rc = max(c, 0.0);
        float rl = dot(rc, vec3(0.2126, 0.7152, 0.0722));
        rc *= mix(vec3(0.80, 0.92, 1.17), vec3(1.11, 1.0, 0.87), smoothstep(0.02, 0.6, rl));
        rc = pow(rc, vec3(1.06));
        float grain = fract(sin(dot(gl_FragCoord.xy + vec2(uTime * 57.0, uTime * 31.0), vec2(12.9898, 78.233))) * 43758.5453);
        rc += (grain - 0.5) * 0.016;
        c = mix(c, rc, uRainNight);
      }
      // 天气：闪电亮帧（远处打雷时整幅短促发白）
      c += vec3(0.9, 0.95, 1.1) * uFlash;
      // soft vignette（雨夜稍微收暗一点四角）
      vec2 q = (vUv - 0.5) * vec2(1.04, 1.16);
      float v = smoothstep(0.86, 0.28, length(q));
      c *= mix(1.0 - (uVignette + 0.1 * uRainNight), 1.0, v);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }
  `,
};
let curve, curveLen;
let fpsFrames = 0;
let fpsClock = 0;
let attractTime = 0;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const groundY = groundHeight;

/** Drop any bike / ferris ride / seat / timed action without moving the player. */
function clearActivity({ restoreBikes = false } = {}) {
  if (state.bike) {
    const b = state.bike;
    const gy = groundY(state.pos.x, state.pos.z);
    b.x = state.pos.x;
    b.z = state.pos.z;
    b.yaw = state.yaw;
    b.parkedY = gy;
    b.vel = 0;
    b.group.position.set(b.x, gy, b.z);
    b.group.rotation.order = 'YXZ';
    b.group.rotation.set(0, b.yaw, 0);
  }
  state.bike = null;
  state.bikeSpeed = 0;
  state.bikeLean = 0;
  state.ride = null;
  state.seat = null;
  state.action = null;
  document.body.classList.remove('state-bike');
  hidePrompt();
  if (restoreBikes && world && world.bikes) {
    for (const b of world.bikes) {
      b.x = b.home.x;
      b.z = b.home.z;
      b.yaw = b.home.yaw;
      b.vel = 0;
      b.parkedY = groundY(b.x, b.z);
      b.group.position.set(b.x, b.parkedY, b.z);
      b.group.rotation.order = 'YXZ';
      b.group.rotation.set(0, b.yaw, 0);
    }
  }
}

function resetPlayer() {
  const s = LAYOUT.start;
  lockUnavailable = false;
  resetFreeLook();
  clearActivity({ restoreBikes: true });
  state.keys.clear();
  resetJoy();
  state.pos.set(s.x, 0, s.z);
  state.yaw = s.yaw;
  state.pitch = s.pitch;
  state.camY = groundY(s.x, s.z) + EYE;
  state.stepAccum = 0;
  state.zoneId = '';
}

function setMode(mode) {
  state.mode = mode;
  document.body.classList.toggle('state-walk', mode === 'walk');
  const showJoy = isCoarse && mode === 'walk';
  els.joy.classList.toggle('hidden', !showJoy);
  if (!showJoy) resetJoy();
  if (mode !== 'walk') {
    document.body.classList.remove('state-drag', 'dragging');
    hidePrompt();
  }
}

function showEl(el) {
  el.classList.remove('hidden');
}
function hideEl(el) {
  el.classList.add('hidden');
}

function showToast(zone, { delay = 0 } = {}) {
  clearTimeout(state.toastTimer);
  const run = () => {
    els.toastCn.textContent = zone.label;
    els.toastSub.textContent = zone.sub;
    els.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3800);
  };
  if (delay > 0) state.toastTimer = setTimeout(run, delay);
  else run();
}

function updateZone(force = false, toastDelay = 0) {
  const z = zoneAt(state.pos.x, state.pos.z);
  if (z.id === state.zoneId && !force) return;
  state.zoneId = z.id;
  els.locCn.textContent = z.label;
  els.locSub.textContent = z.sub.split(' · ')[0];
  if (state.hudVisible) showToast(z, { delay: toastDelay });
}

function updateProgress() {
  const b = LAYOUT.bounds;
  const t = clamp((b.zMax - state.pos.z) / (b.zMax - b.zMin), 0, 1);
  els.pFill.style.width = `${(t * 100).toFixed(2)}%`;
  els.pDot.style.left = `${(t * 100).toFixed(2)}%`;
}

const WEATHER_ICONS = { '晴': '✦', '微风': '〜', '细雨': '﹏', '大雨': '☂', '暴雨': '⚡', '雨夜': '☂' };

function updateWeatherLabel() {
  if (!weather) return;
  const label = state.rainNightOn ? '雨夜' : weather.label();
  const isNight = nightsky ? nightsky.nightValue() > 0.55 : false;
  const icon = state.rainNightOn ? '☂' : (isNight ? '☾' : (WEATHER_ICONS[label] || '✦'));
  const key = label + '|' + icon;
  if (key !== state.weatherLabel) {
    state.weatherLabel = key;
    els.weatherLabel.textContent = label;
    els.weatherIcon.textContent = icon;
  }
  // 入夜后第一次走到 HUD 激活时，天气芯片淡入（不抢 toast 的戏）
  if (!state.weatherShown) {
    state.weatherShown = true;
    els.weatherChip.classList.add('show');
  }
}

/** 同步雨夜模式相关的界面文字（标题 / 暂停菜单按钮、HUD 芯片）。 */
function syncRainUi() {
  const on = state.rainNightOn;
  document.body.classList.toggle('rain-night-on', on);
  const pBtn = $('btn-pause-rain');
  if (pBtn) {
    const b = pBtn.querySelector('b');
    const sub = $('pause-rain-sub');
    if (b) b.textContent = on ? '关闭雨夜模式' : '雨夜模式';
    if (sub) sub.textContent = on ? '回到随机天气，夜色慢慢呼吸' : '暴雨深夜 · 撑伞看 WANFENG 灯箱';
    pBtn.classList.toggle('is-on', on);
  }
  state.weatherLabel = '';
  state.nightIcon = null;
  updateWeatherLabel();
}

/**
 * 雨夜模式开关：
 * 开 → 锁暴雨 + 深夜，湿地面、灯箱、光晕、黑货车、撑伞 POV 一起淡入；
 * 关 → 天气与夜色回到自动节奏。snap=true 时立刻生效（「雨夜漫步」一键直达用）。
 */
function applyRainNightMode(on, { silent = false, snap = false } = {}) {
  const next = Boolean(on);
  if (state.rainNightOn === next && !snap) return;
  state.rainNightOn = next;
  // 离开雨夜模式时自动把手机收好、耳机音乐淡出（雨声恢复原样）
  if (!next && state.phoneOpen) setPhoneMusic(false, { silent: true });
  if (weather) {
    weather.setRainNight(next ? 1 : 0);
    if (next) weather.setMode('storm', { snap });
    else weather.setMode('auto');
  }
  if (nightsky) {
    if (next) nightsky.setNight(1, { snap });
    else nightsky.setNight('auto');
  }
  if (rainNight) {
    if (next) rainNight.resetVan();
    if (snap) rainNight.snap();
  }
  if (snap) state.rainNight = next ? 1 : 0;
  syncRainUi();
  if (!silent) {
    if (next) showToast({ label: '雨夜模式', sub: '暴雨深夜 · WANFENG 24H 灯箱亮了，黑货车正经过' });
    else showToast({ label: '雨夜模式 · 关', sub: '天色回到自己的节奏，随机天气继续' });
  }
}

function syncSoundUI() {
  els.soundToggle.setAttribute('aria-pressed', String(state.soundOn));
  els.soundLabel.textContent = state.soundOn ? '声音 开' : '声音 关';
  els.hintSound.classList.toggle('off', !state.soundOn);
}

/* ------------------------------------------------------------------ */
/* journal · prompt · interactions                                     */
/* ------------------------------------------------------------------ */

function updateJournalUI(latestId) {
  if (!els.journalCount) return;
  els.journalCount.textContent = `${state.journal.size}/${JOURNAL_IDS.length}`;
  if (latestId && els.journalLatest) {
    els.journalLatest.textContent = `新解锁 · ${JOURNAL_LABELS[latestId] || latestId}`;
    els.journalLatest.classList.add('fresh');
    clearTimeout(state.journalFlash);
    state.journalFlash = setTimeout(() => {
      if (els.journalLatest) els.journalLatest.classList.remove('fresh');
    }, 2800);
  }
  if (els.journalList) {
    els.journalList.querySelectorAll('li').forEach((li) => {
      li.classList.toggle('done', state.journal.has(li.dataset.jid));
    });
  }
}

function journalAdd(id) {
  if (!id || state.journal.has(id)) return false;
  state.journal.add(id);
  if (audio) audio.journal();
  updateJournalUI(id);
  return true;
}

function hidePrompt() {
  if (els.prompt) els.prompt.classList.add('hidden');
  state.promptVisible = false;
  state.promptLabel = '';
}

function setPrompt(label, { progress = -1, busy = false } = {}) {
  if (!els.prompt) return;
  els.prompt.classList.remove('hidden');
  els.prompt.classList.toggle('busy', busy);
  if (els.promptText.textContent !== label) els.promptText.textContent = label;
  if (progress >= 0) {
    els.promptBar.classList.remove('hidden');
    els.promptFill.style.width = `${(clamp(progress, 0, 1) * 100).toFixed(1)}%`;
  } else {
    els.promptBar.classList.add('hidden');
    els.promptFill.style.width = '0%';
  }
  state.promptVisible = true;
  state.promptLabel = label;
}

/** Nearest thing the player can interact with right now (walking, not busy). */
function findInteractable() {
  if (state.mode !== 'walk') return null;
  if (state.ride || state.seat || state.action || state.bike) return null;
  let best = null;
  let bestScore = Infinity;
  for (const it of world.interactables) {
    const d = Math.hypot(state.pos.x - it.x, state.pos.z - it.z);
    if (d > it.r) continue;
    // cats sit on benches / beside planters: give them a small nudge so they win over the bench
    const score = d - (it.kind === 'cat' ? 0.28 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = it;
    }
  }
  for (const b of world.bikes) {
    const d = Math.hypot(state.pos.x - b.x, state.pos.z - b.z);
    if (d < 2.0) {
      const score = d - 0.42;
      if (score < bestScore) {
        bestScore = score;
        const rk = RIDE_KINDS[b.kind] || RIDE_KINDS.bike;
        best = { id: 'bike:' + b.id, kind: 'bike', bike: b, label: rk.label, x: b.x, z: b.z };
      }
    }
  }
  return best;
}

function updatePrompt() {
  if (state.mode !== 'walk') {
    hidePrompt();
    return;
  }
  if (state.ride) {
    const f = world.ferris;
    const r = state.ride;
    const c = f.cabinInfo(r.index);
    const bottom = -c.cos;
    let label;
    if (r.travel >= FERRIS_LAP && bottom > 0.985) label = '一圈到了 · 按 F 下舱';
    else if (bottom > 0.9 && r.travel > 0.3) label = '按 F 下舱 · 或再转一圈';
    else label = '摩天轮慢慢转 · 到最下方再下舱';
    state.promptTarget = null;
    setPrompt(label, { progress: clamp(r.travel / (FERRIS_LAP + 0.05), 0, 1) });
    return;
  }
  if (state.action) {
    state.promptTarget = null;
    setPrompt(state.action.label, { progress: state.action.t / state.action.dur, busy: true });
    return;
  }
  if (state.seat) {
    const it = state.seat.it;
    state.promptTarget = null;
    if (state.seat.kind === 'shop-seat' && !state.seat.done) setPrompt(it.seat.eat.prompt);
    else setPrompt(state.seat.kind === 'bench' ? '起身 · 继续散步' : '起身');
    return;
  }
  if (state.bike) {
    state.promptTarget = null;
    const isE = state.bike.kind === 'ebike';
    setPrompt(isE ? '拧电门兜风 · F 下车 · B 车铃' : '踩踏板兜风 · F 下车 · B 车铃');
    return;
  }
  const it = findInteractable();
  state.promptTarget = it;
  if (!it) {
    hidePrompt();
    return;
  }
  if (it.kind === 'cat' && it.cat && it.cat.cool > 0) setPrompt('小猫正眯着眼打呼噜…');
  else setPrompt(it.label);
}

function doInteract() {
  if (state.mode !== 'walk') return;
  if (state.ride) {
    tryLeaveRide();
    return;
  }
  if (state.action) return;
  if (state.seat) {
    if (state.seat.kind === 'shop-seat' && !state.seat.done) startEat();
    else standUp();
    return;
  }
  if (state.bike) {
    dismountBike();
    return;
  }
  const it = findInteractable();
  if (!it) return;
  if (it.kind === 'bike') {
    mountBike(it.bike);
  } else if (it.kind === 'bench' || it.kind === 'shop-seat') {
    sitAt(it);
  } else if (it.kind === 'ferris') {
    boardFerris();
  } else if (it.kind === 'cat') {
    petCat(it);
  } else if (SIMPLE_DEFS[it.kind]) {
    startSimpleAction(it);
  }
}

/* ---- benches & shop seats ---- */

function sitAt(it) {
  const s = it.seat;
  if (!s) return;
  state.keys.clear();
  state.joyX = 0;
  state.joyY = 0;
  state.moving = 0;
  state.seat = { it, kind: it.kind, done: false };
  state.pos.x = s.x;
  state.pos.z = s.z;
  state.yaw = s.yaw;
  state.pitch = s.pitch ?? -0.03;
  state.camY = s.camY;
  state.stepAccum = 0;
  if (it.kind === 'bench') {
    const first = journalAdd('bench');
    if (first) showToast({ label: '在长椅上坐下', sub: 'TAKE A SEAT · 晚风正好' });
  }
}

function standUp() {
  const it = state.seat && state.seat.it;
  state.seat = null;
  state.action = null;
  const dest = it && (it.stand || (it.seat && it.seat.stand));
  if (dest) {
    const [nx, nz] = resolveCollisions(dest.x, dest.z);
    state.pos.x = nx;
    state.pos.z = nz;
    state.yaw = dest.yaw;
    state.pitch = 0.02;
    state.camY = groundY(nx, nz) + EYE;
  }
}

function startEat() {
  const it = state.seat && state.seat.it;
  const eat = it && it.seat && it.seat.eat;
  if (!eat) return;
  if (audio && audio[eat.sfx]) audio[eat.sfx]();
  state.action = { type: 'eat', t: 0, dur: eat.dur, label: eat.busy, it, eat };
  showToast({ label: eat.busy, sub: eat.sub });
}

function startSimpleAction(it) {
  const base = SIMPLE_DEFS[it.kind];
  if (!base) return;
  const def = {
    ...base,
    done: it.done || base.done,
    sub: it.sub || base.sub,
    journal: it.journal || base.journal,
  };
  const sfx = it.sfx || base.sfx;
  if (audio && audio[sfx]) audio[sfx]();
  state.action = { type: it.kind, t: 0, dur: base.dur, label: base.busy, it, def };
  showToast({ label: base.busy, sub: def.sub });
}

function updateAction(dt) {
  const a = state.action;
  if (!a) return;
  a.t += dt;
  if (a.t < a.dur) return;
  state.action = null;
  if (a.type === 'eat') {
    if (state.seat) state.seat.done = true;
    journalAdd(a.eat.journal);
    showToast({ label: a.eat.done, sub: a.eat.sub });
    return;
  }
  journalAdd(a.def.journal);
  showToast({ label: a.def.done, sub: a.def.sub });
}

/* ---- cats & hearts ---- */

function makeHeartTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.save();
  g.translate(32, 33);
  g.beginPath();
  g.moveTo(0, 19);
  g.bezierCurveTo(-28, 2, -23, -22, -8, -22);
  g.bezierCurveTo(-2, -22, 0, -16, 0, -11);
  g.bezierCurveTo(0, -16, 2, -22, 8, -22);
  g.bezierCurveTo(23, -22, 28, 2, 0, 19);
  g.closePath();
  const grd = g.createLinearGradient(-20, -22, 20, 20);
  grd.addColorStop(0, '#fff2f5');
  grd.addColorStop(0.45, '#ffb3cb');
  grd.addColorStop(1, '#ff7aa8');
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.stroke();
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function initHearts() {
  heartTex = makeHeartTexture();
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.SpriteMaterial({ map: heartTex, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    sp.frustumCulled = false;
    scene.add(sp);
    hearts.push({ sp, life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 0.2 });
  }
}

function spawnHearts(x, y, z) {
  let n = 0;
  for (const h of hearts) {
    if (h.life > 0) continue;
    h.life = h.max = 1.0 + Math.random() * 0.5;
    h.vx = (Math.random() - 0.5) * 0.6;
    h.vy = 0.55 + Math.random() * 0.45;
    h.vz = (Math.random() - 0.5) * 0.6;
    h.size = 0.17 + Math.random() * 0.11;
    h.sp.position.set(x + (Math.random() - 0.5) * 0.34, y + Math.random() * 0.16, z + (Math.random() - 0.5) * 0.34);
    h.sp.visible = true;
    h.sp.material.opacity = 1;
    h.sp.scale.set(h.size, h.size, 1);
    if (++n >= 6) break;
  }
}

function updateHearts(dt) {
  for (const h of hearts) {
    if (h.life <= 0) continue;
    h.life -= dt;
    if (h.life <= 0) {
      h.life = 0;
      h.sp.visible = false;
      continue;
    }
    const k = h.life / h.max;
    h.sp.position.x += h.vx * dt;
    h.sp.position.y += h.vy * dt;
    h.sp.position.z += h.vz * dt;
    h.vy -= 0.16 * dt;
    h.vx *= 1 - 0.6 * dt;
    const s = h.size * (1.25 - 0.45 * k);
    h.sp.scale.set(s, s, 1);
    h.sp.material.opacity = Math.min(1, k * 2.2);
  }
}

function petCat(it) {
  const c = it.cat;
  if (!c) return;
  if (c.cool > 0) {
    showToast({ label: '小猫舒服地眯起眼睛', sub: 'PURR…' });
    return;
  }
  c.react = 1;
  c.cool = 6;
  const s = c.baseS || 1;
  spawnHearts(c.x, c.y + 0.5 * s, c.z);
  if (audio) {
    audio.meow();
    setTimeout(() => {
      if (audio) audio.purr();
    }, 380);
  }
  const first = journalAdd('cat');
  showToast({ label: first ? '小猫蹭了蹭你的手心' : '小猫呼噜呼噜地打起滚', sub: 'CAT · 晚风路的小住客' });
}

function updateCats(dt) {
  if (!world || !world.cats) return;
  for (const c of world.cats) {
    if (c.cool > 0) c.cool = Math.max(0, c.cool - dt);
    if (!(c.react > 0)) continue;
    c.react = Math.max(0, c.react - dt / 1.15);
    const g = c.group;
    const t = 1 - c.react;
    const fade = Math.max(0, 1 - t * 1.1);
    const hop = Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.13;
    const wig = Math.sin(t * Math.PI * 5.5) * 0.3 * fade;
    g.position.y = c.y + hop;
    g.rotation.y = c.baseRy + wig;
    g.scale.setScalar(c.baseS * (1 + Math.sin(t * Math.PI * 3) * 0.045 * fade));
    if (c.react === 0) {
      g.position.y = c.y;
      g.rotation.y = c.baseRy;
      g.scale.setScalar(c.baseS);
    }
  }
}

/* ---- ferris wheel ---- */

function boardFerris() {
  const f = world.ferris;
  if (!f) return;
  const nb = f.nearestBottom();
  state.keys.clear();
  state.joyX = 0;
  state.joyY = 0;
  state.moving = 0;
  state.ride = { index: nb.index, travel: 0, prevAngle: f.state.angle, t: 0, entryY: camera.position.y };
  state.pitch = 0.04;
  showToast({ label: '星河摩天轮', sub: 'XINGHE WHEEL · 慢慢升起来' });
  if (audio) audio.ferrisChime();
}

function updateRide(dt) {
  const f = world.ferris;
  const r = state.ride;
  if (!f || !r) return;
  // track the real wheel angle so pausing never desyncs the lap counter
  let d = f.state.angle - r.prevAngle;
  if (d < 0) d += TAU;
  r.prevAngle = f.state.angle;
  r.travel += d;
  r.t += dt;
  const c = f.cabinInfo(r.index);
  const bottom = -c.cos;
  const k = smoothstep(0, 0.9, r.t);
  const y = r.entryY + (c.y - 0.89 - r.entryY) * k;
  state.camY = y;
  camera.position.set(c.x, y, c.z);
  camera.rotation.set(state.pitch, state.yaw, 0);
  updateFov();
  if (r.travel >= FERRIS_LAP && bottom > 0.985) finishRide(true);
}

function tryLeaveRide() {
  const r = state.ride;
  const f = world.ferris;
  if (!r || !f) return;
  const c = f.cabinInfo(r.index);
  const bottom = -c.cos;
  if (r.travel >= FERRIS_LAP && bottom > 0.985) {
    finishRide(true);
    return;
  }
  if (r.travel < 0.3) {
    showToast({ label: '吊舱刚离地', sub: '坐稳啦，转一圈再下来' });
    return;
  }
  if (bottom > 0.9) {
    finishRide(false);
    return;
  }
  showToast({ label: '等吊舱转到最下面再下舱', sub: 'XINGHE WHEEL · 慢慢来' });
}

function finishRide(completed) {
  const f = world.ferris;
  if (!state.ride || !f) return;
  state.ride = null;
  const ex = f.exit;
  state.pos.x = ex.x;
  state.pos.z = ex.z;
  state.yaw = ex.yaw;
  state.pitch = 0.02;
  state.camY = groundY(ex.x, ex.z) + EYE;
  state.stepAccum = 0;
  if (completed) {
    const first = journalAdd('ferris');
    if (audio) audio.ferrisChime();
    showToast({ label: first ? '一圈星河，慢慢落地' : '又绕星河一圈', sub: 'XINGHE WHEEL · 星河摩天轮' });
  } else {
    showToast({ label: '提前下了吊舱', sub: 'XINGHE WHEEL · 星河摩天轮' });
  }
}

/* ---- bicycle ---- */

function mountBike(b) {
  if (!b || state.bike) return;
  const rk = RIDE_KINDS[b.kind] || RIDE_KINDS.bike;
  const isE = b.kind === 'ebike';
  state.keys.clear();
  state.bike = b;
  state.bikeSpeed = 0;
  state.bikeLean = 0;
  state.stepAccum = 0;
  state.pos.x = b.x;
  state.pos.z = b.z;
  state.yaw = b.yaw;
  state.pitch = 0.02;
  state.camY = groundY(b.x, b.z) + rk.eye;
  b.group.rotation.order = 'YXZ';
  b.group.rotation.set(0, b.yaw, 0);
  if (typeof b.onMount === 'function') b.onMount();
  document.body.classList.add('state-bike');
  const first = journalAdd('bike');
  showToast({
    label: first ? (isE ? '拧一下电门，骑上电动车' : '骑上单车') : (isE ? '跨上电动车' : '跨上单车'),
    sub: (isE ? 'W 拧电门 · Shift 全速 · ' : 'W / S 加减速 · Shift 快骑 · ') + 'A / D 转向 · B 车铃 · F 下车',
  });
}

function dismountBike() {
  const b = state.bike;
  if (!b) return;
  const gy = groundY(state.pos.x, state.pos.z);
  b.x = state.pos.x;
  b.z = state.pos.z;
  b.yaw = state.yaw;
  b.parkedY = gy;
  b.vel = 0;
  b.group.position.set(b.x, gy, b.z);
  b.group.rotation.order = 'YXZ';
  b.group.rotation.set(0, b.yaw, 0);
  // step off to the left of the bike (or the right if a wall is in the way)
  const lx = -Math.cos(state.yaw);
  const lz = Math.sin(state.yaw);
  let [nx, nz] = resolveCollisions(state.pos.x + lx * 0.64, state.pos.z + lz * 0.64);
  if (Math.hypot(nx - (state.pos.x + lx * 0.64), nz - (state.pos.z + lz * 0.64)) > 0.3) {
    [nx, nz] = resolveCollisions(state.pos.x - lx * 0.64, state.pos.z - lz * 0.64);
  }
  state.pos.x = nx;
  state.pos.z = nz;
  const rk = RIDE_KINDS[b.kind] || RIDE_KINDS.bike;
  state.camY = groundY(nx, nz) + rk.eye;
  state.bike = null;
  state.bikeSpeed = 0;
  state.bikeLean = 0;
  state.stepAccum = 0;
  document.body.classList.remove('state-bike');
}

function updateBike(dt) {
  const b = state.bike;
  const rk = RIDE_KINDS[b.kind] || RIDE_KINDS.bike;
  const k = state.keys;
  let acc = 0;
  let steer = 0;
  if (k.has('KeyW') || k.has('ArrowUp')) acc += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) acc -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) steer += 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) steer -= 1;
  if (Math.abs(state.joyY) > 0.12) acc += -state.joyY;
  if (Math.abs(state.joyX) > 0.12) steer += state.joyX;
  acc = clamp(acc, -1, 1);
  steer = clamp(steer, -1, 1);
  const boost = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(state.joyX, state.joyY) > 0.92;
  const maxF = boost ? rk.fast : rk.speed;
  if (acc > 0) {
    state.bikeSpeed = Math.min(maxF, state.bikeSpeed + (boost ? rk.fastAccel : rk.accel) * acc * dt);
  } else if (acc < 0) {
    state.bikeSpeed = Math.max(-1.3, state.bikeSpeed + 6.5 * acc * dt);
  } else {
    const drag = rk.drag * dt;
    if (state.bikeSpeed > 0) state.bikeSpeed = Math.max(0, state.bikeSpeed - drag);
    else state.bikeSpeed = Math.min(0, state.bikeSpeed + drag);
  }
  if (state.bikeSpeed > maxF) state.bikeSpeed = Math.max(maxF, state.bikeSpeed - 9 * dt);
  const sp = Math.abs(state.bikeSpeed);
  const dir = state.bikeSpeed >= 0 ? 1 : -1;
  state.yaw -= steer * rk.steer * Math.min(1, sp / 1.3) * dir * dt;

  // sub-step the move so thin colliders (lamps, hedges) can't be tunnelled at speed
  const total = state.bikeSpeed * dt;
  const steps = Math.max(1, Math.ceil(Math.abs(total) / 0.16));
  const stepD = total / steps;
  let blocked = false;
  for (let i = 0; i < steps; i++) {
    const sx = -Math.sin(state.yaw) * stepD;
    const sz = -Math.cos(state.yaw) * stepD;
    const ox = state.pos.x;
    const oz = state.pos.z;
    const [nx, nz] = resolveCollisions(ox + sx, oz + sz);
    state.pos.x = nx;
    state.pos.z = nz;
    if (Math.abs(stepD) > 0.004 && Math.hypot(nx - ox, nz - oz) < Math.abs(stepD) * 0.45) {
      blocked = true;
      break;
    }
  }
  if (blocked) state.bikeSpeed *= 0.3;

  const leanTarget = -steer * rk.lean * Math.min(1, sp / 3.6) * dir;
  state.bikeLean = damp(state.bikeLean, leanTarget, 7, dt);
  const gy = groundY(state.pos.x, state.pos.z);
  b.x = state.pos.x;
  b.z = state.pos.z;
  b.yaw = state.yaw;
  b.parkedY = gy;
  b.group.position.set(state.pos.x, gy, state.pos.z);
  b.group.rotation.set(0, state.yaw, state.bikeLean);

  state.moving = Math.min(1, sp / WALK_SPEED);
  const targetY = gy + rk.eye;
  state.camY = damp(state.camY, targetY, 12, dt);
  camera.position.set(state.pos.x, state.camY, state.pos.z);
  camera.rotation.set(state.pitch, state.yaw, 0);
  updateFov();
}

function updateFov() {
  const fovTarget = camera.aspect < 0.85 ? 76 : 64;
  if (Math.abs(camera.fov - fovTarget) > 0.02) {
    camera.fov = fovTarget;
    camera.updateProjectionMatrix();
  }
}

/* ------------------------------------------------------------------ */
/* audio                                                               */
/* ------------------------------------------------------------------ */

async function setSound(on, { gesture = false } = {}) {
  if (on) {
    if (gesture || state.mode === 'walk' || state.mode === 'auto') {
      const ok = await audio.enable();
      state.soundOn = ok ? true : state.soundOn;
    } else {
      state.soundOn = true;
    }
  } else {
    audio.disable();
    state.soundOn = false;
  }
  // 耳机里的歌跟随全局声音开关：M 静音时音乐也淡出暂停，再按 M 继续
  if (phoneMusic) phoneMusic.setMuted(!state.soundOn);
  syncSoundUI();
}

async function toggleSound() {
  const next = !state.soundOn;
  await setSound(next, { gesture: true });
  if (state.mode !== 'menu' && state.mode !== 'loading') {
    els.toastCn.textContent = next ? '声音 · 开' : '声音 · 关';
    els.toastSub.textContent = next ? '晚风、江水与远处的风铃' : 'MUTE';
    els.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1500);
  }
}

/* ------------------------------------------------------------------ */
/* pointer lock & drag look                                            */
/* ------------------------------------------------------------------ */

function showRetryHint(text, ms = 5000) {
  els.retryHint.textContent = text;
  showEl(els.retryHint);
  clearTimeout(state.retryTimer);
  state.retryTimer = setTimeout(() => hideEl(els.retryHint), ms);
}

function setFallbackDrag() {
  const wasFallback = state.fallback;
  state.fallback = true;
  state.locked = false;
  state.wantLock = false;
  resetFreeLook();
  if (state.mode === 'walk') {
    document.body.classList.add('state-drag');
    if (!wasFallback || els.retryHint.classList.contains('hidden')) {
      showRetryHint(
        isCoarse ? '按住画面拖动环顾四周 · 左下角摇杆行走' : '移动鼠标转向（越靠边越快）· 按住左键可精细拖动 · WASD 行走',
        9000,
      );
    }
  }
}

function lockFailed(err) {
  clearTimeout(lockTimer);
  lockTimer = 0;
  const msg = err && err.message ? String(err.message) : '';
  // Sandboxed frames / blocked permissions can never lock: stop retrying for this walk.
  // Anything else (e.g. the short cooldown right after leaving lock with Esc) is transient.
  if (err && (LOCK_BLOCKED_RE.test(msg) || err.name === 'NotSupportedError')) lockUnavailable = true;
  state.wantLock = false;
  if (state.mode === 'walk' && !state.locked) setFallbackDrag();
}

function requestLock() {
  if (isCoarse || lockUnavailable || !els.canvas.requestPointerLock) {
    setFallbackDrag();
    return;
  }
  if (state.wantLock && lockTimer) return;
  state.wantLock = true;
  const fail = (err) => {
    if (!state.locked && state.mode === 'walk') lockFailed(err);
  };
  try {
    const p = els.canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(fail);
  } catch (err) {
    fail(err);
    return;
  }
  // Some embedded webviews neither reject nor fire pointerlockerror: don't leave the player stuck.
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => {
    if (state.wantLock && !state.locked && state.mode === 'walk') {
      lockUnavailable = true;
      lockFailed();
    }
  }, 700);
}

function onPointerLockChange() {
  clearTimeout(lockTimer);
  lockTimer = 0;
  if (document.pointerLockElement === els.canvas) {
    lockUnavailable = false;
    state.locked = true;
    state.hadLock = true;
    state.fallback = false;
    state.wantLock = false;
    document.body.classList.remove('state-drag', 'dragging');
    state.dragging = false;
    resetFreeLook();
    hideEl(els.retryHint);
  } else {
    const wasLocked = state.locked;
    state.locked = false;
    if (wasLocked && state.mode === 'walk' && !state.valleyOn) {
      pause();
    }
  }
}

function onPointerLockError() {
  lockFailed();
}

/* ------------------------------------------------------------------ */
/* mode transitions                                                    */
/* ------------------------------------------------------------------ */

function enterWalk({ fresh = false, autoFirst = false, fromAuto = false } = {}) {
  if (fresh) resetPlayer();
  hideEl(els.menu);
  hideEl(els.pause);
  showEl(els.hud);
  els.modePill.classList.add('hidden');
  setMode('walk');
  state.zoneId = '';
  updateZone(true, fromAuto || autoFirst ? 300 : 520);
  updateProgress();
  if (state.soundOn) audio.enable().then(() => syncSoundUI());
  else syncSoundUI();
  if (!isCoarse) requestLock();
  else setFallbackDrag();
}

/**
 * 雨夜 · 手机 + 耳机听歌（P 键）：
 * 开 → 手机从右下角滑出，耳机里放《东京不太热》（封茗囧菌翻唱），雨声保留（-8%），风声 / 铺底 / 风铃让位；
 * 关 → 手机收起、歌曲淡出。离开雨夜模式或回到标题时自动收起。
 */
function setPhoneMusic(on, { silent = false } = {}) {
  const next = Boolean(on);
  if (next === state.phoneOpen) return next;
  if (next) {
    if (!state.rainNightOn) {
      if (!silent) showToast({ label: '雨夜才听歌', sub: '先按 N 进入雨夜模式，再按 P 掏出手机戴上耳机' });
      return false;
    }
    state.phoneOpen = true;
    if (!state.soundOn) state.soundOn = true;
    if (audio) {
      audio.enable().then(() => {
        syncSoundUI();
        if (phoneMusic) phoneMusic.setMuted(false);
      });
      audio.setHeadphones(1);
    }
    if (phoneMusic) {
      phoneMusic.setMuted(false);
      phoneMusic.open();
    }
    if (!silent) showToast({ label: '雨夜 · 手机听歌', sub: '《东京不太热》— 封茗囧菌 · 雨声会一直陪着你' });
  } else {
    state.phoneOpen = false;
    if (phoneMusic) phoneMusic.close();
    if (audio) audio.setHeadphones(0);
    if (!silent) showToast({ label: '手机收好', sub: '耳机里的歌停了，雨还在下' });
  }
  document.body.classList.toggle('phone-open', state.phoneOpen);
  return state.phoneOpen;
}

/** 标题页「雨夜漫步」：暴雨深夜 + 撑伞 POV，直接落在晚风路老街左侧人行道，面朝 WANFENG 灯箱。 */
function enterRainNightWalk() {
  if (state.mode === 'paused') hideEl(els.pause);
  resetPlayer();
  state.pos.set(RAIN_NIGHT_START.x, 0, RAIN_NIGHT_START.z);
  state.yaw = RAIN_NIGHT_START.yaw;
  state.pitch = RAIN_NIGHT_START.pitch;
  state.camY = groundY(RAIN_NIGHT_START.x, RAIN_NIGHT_START.z) + EYE;
  state.stepAccum = 0;
  state.zoneId = '';
  applyRainNightMode(true, { silent: true, snap: true });
  enterWalk({ fresh: false, autoFirst: false });
  showToast({ label: '雨夜 · 晚风商店 24H', sub: '撑伞往前走，看灯箱、湿路倒影和经过的小货车' });
}

function nearestU(x, z) {
  let best = 0;
  let bestD = Infinity;
  const N = 260;
  const p = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const u = i / N;
    curve.getPointAt(u, p);
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

function enterAuto({ fresh = false } = {}) {
  if (fresh) resetPlayer();
  else clearActivity();
  hideEl(els.menu);
  hideEl(els.pause);
  showEl(els.hud);
  els.modePill.classList.remove('hidden');
  hideEl(els.retryHint);
  if (document.pointerLockElement === els.canvas) document.exitPointerLock();
  clearTimeout(lockTimer);
  lockTimer = 0;
  state.locked = false;
  state.wantLock = false;
  state.fallback = false;
  resetFreeLook();
  state.autoU = nearestU(state.pos.x, state.pos.z);
  const p = curve.getPointAt(state.autoU);
  state.pos.x = p.x;
  state.pos.z = p.z;
  const tan = curve.getTangentAt(state.autoU);
  state.yaw = Math.atan2(-tan.x, -tan.z);
  state.pitch = 0.03;
  state.camY = groundY(p.x, p.z) + EYE;
  state.zoneId = '';
  setMode('auto');
  updateZone(true, 600);
  updateProgress();
  if (state.soundOn) audio.enable().then(() => syncSoundUI());
  else syncSoundUI();
}

function pause() {
  if (state.mode !== 'walk' && state.mode !== 'auto') return;
  state.pausedFrom = state.mode;
  state.keys.clear();
  state.dragging = false;
  resetFreeLook();
  if (document.pointerLockElement === els.canvas) document.exitPointerLock();
  clearTimeout(lockTimer);
  lockTimer = 0;
  state.locked = false;
  state.wantLock = false;
  hideEl(els.modePill);
  hideEl(els.retryHint);
  els.pauseLoc.textContent = zoneAt(state.pos.x, state.pos.z).label;
  syncRainUi();
  setMode('paused');
  showEl(els.pause);
}

function resumeFromPause() {
  if (state.mode !== 'paused') return;
  hideEl(els.pause);
  if (state.pausedFrom === 'auto') {
    showEl(els.modePill);
    setMode('auto');
    if (isCoarse) els.joy.classList.add('hidden');
  } else {
    setMode('walk');
    updateZone(true);
    if (state.soundOn) audio.enable().then(() => syncSoundUI());
    if (!isCoarse) requestLock();
    else setFallbackDrag();
  }
}

function backToTitle() {
  if (state.rainNightOn) applyRainNightMode(false, { silent: true });
  state.keys.clear();
  state.dragging = false;
  resetFreeLook();
  if (document.pointerLockElement === els.canvas) document.exitPointerLock();
  clearTimeout(lockTimer);
  lockTimer = 0;
  state.locked = false;
  state.wantLock = false;
  state.fallback = false;
  lockUnavailable = false;
  resetPlayer();
  hideEl(els.pause);
  hideEl(els.hud);
  els.toast.classList.remove('show');
  els.modePill.classList.add('hidden');
  attractTime = 0;
  setMode('menu');
  showEl(els.menu);
}

/* ------------------------------------------------------------------ */
/* 去有风的地方 · WINDY VALLEY 模式                                     */
/* ------------------------------------------------------------------ */

function initPauseDefaults() {
  if (pauseDefaults) return;
  const $ = (id) => document.getElementById(id);
  const btn = (id) => document.getElementById(id);
  pauseDefaults = {
    clock: $('pause-clock')?.textContent ?? '18:42',
    h2: document.querySelector('#pause h2')?.textContent ?? '歇一会儿',
    loc: $('pause-loc')?.textContent ?? '晚风路',
    resumeB: btn('btn-resume')?.querySelector('.btn-text b')?.textContent ?? '继续漫步',
    resumeSmall: btn('btn-resume')?.querySelector('.btn-text small')?.textContent ?? 'Esc 或点击继续',
    titleB: btn('btn-title')?.querySelector('.btn-text b')?.textContent ?? '回到标题',
    titleSmall: btn('btn-title')?.querySelector('.btn-text small')?.textContent ?? '重新出发',
    windySub: $('pause-windy-sub')?.textContent ?? '绿野晚霞 · 草海、积雨云与风车',
    tip: document.querySelector('.pause-tip')?.innerHTML ?? '',
  };
}

/** 暂停面板：普通暂停是晚风路按钮；在风谷里暂停时改成「风停了一会儿」+ 离开风谷 / 回到标题。 */
function configurePauseUI(forValley) {
  initPauseDefaults();
  const $ = (id) => document.getElementById(id);
  const setText = (el, text) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  const clock = $('pause-clock');
  const h2 = document.querySelector('#pause h2');
  const loc = $('pause-loc');
  const resumeB = $('btn-resume')?.querySelector('.btn-text b');
  const resumeSmall = $('btn-resume')?.querySelector('.btn-text small');
  const titleB = $('btn-title')?.querySelector('.btn-text b');
  const titleSmall = $('btn-title')?.querySelector('.btn-text small');
  const autoBtn = $('btn-pause-auto');
  const rainBtn = $('btn-pause-rain');
  const windyBtn = $('btn-pause-windy');
  const windyB = windyBtn?.querySelector('.btn-text b');
  const windySub = $('pause-windy-sub');
  const tip = document.querySelector('.pause-tip');
  if (forValley) {
    setText(clock, 'WINDY VALLEY');
    setText(h2, '风停了一会儿');
    setText(loc, '去有风的地方');
    setText(resumeB, '继续吹风');
    setText(resumeSmall, 'Esc 或点击继续');
    // 风谷暂停时把城市专属按钮收起（.hidden 只透明不占位，这里用 display 彻底隐藏）
    if (autoBtn) { autoBtn.classList.add('hidden'); autoBtn.style.display = 'none'; }
    if (rainBtn) { rainBtn.classList.add('hidden'); rainBtn.style.display = 'none'; }
    if (windyBtn) {
      windyBtn.classList.remove('hidden');
      windyBtn.classList.add('is-on');
    }
    setText(windyB, '离开风谷');
    setText(windySub, '回到刚才的晚风路');
    setText(titleB, '回到标题');
    setText(titleSmall, '从标题页重新出发');
    if (tip) {
      tip.innerHTML =
        '风谷里镜头会自己慢慢走，六章一轮约 100 秒：<kbd>←</kbd> <kbd>→</kbd> 切换章节，<kbd>1</kbd>–<kbd>4</kbd> 切换四时色板（正午 / 午后 / 黄金 / 日落），<kbd>空格</kbd> 暂停 / 继续，<kbd>H</kbd> 隐藏字幕与卡片，<kbd>V</kbd> 或 <kbd>Esc</kbd> 暂停后可离开风谷。回到晚风路时雨夜、位置和手账都会原样保留。';
    }
  } else {
    setText(clock, pauseDefaults.clock);
    setText(h2, pauseDefaults.h2);
    setText(loc, pauseDefaults.loc);
    setText(resumeB, pauseDefaults.resumeB);
    setText(resumeSmall, pauseDefaults.resumeSmall);
    if (autoBtn) { autoBtn.classList.remove('hidden'); autoBtn.style.display = ''; }
    if (rainBtn) { rainBtn.classList.remove('hidden'); rainBtn.style.display = ''; }
    if (windyBtn) {
      windyBtn.classList.remove('hidden', 'is-on');
    }
    setText(windyB, '去有风的地方');
    setText(windySub, pauseDefaults.windySub);
    setText(titleB, pauseDefaults.titleB);
    setText(titleSmall, pauseDefaults.titleSmall);
    if (tip) tip.innerHTML = pauseDefaults.tip;
  }
}

/** 进入「去有风的地方」。fromMode 可以是 menu / walk / auto（从暂停菜单进时传暂停前的模式）。 */
function enterValley(fromMode) {
  if (!valley || state.valleyOn) return;
  const from = fromMode === 'walk' || fromMode === 'auto' ? fromMode : 'menu';
  initPauseDefaults();
  if (state.phoneOpen) setPhoneMusic(false, { silent: true });
  // 先手动清掉锁定状态再退出指针锁定，避免 onPointerLockChange 把城市里的 pause() 触发出来
  state.locked = false;
  state.wantLock = false;
  clearTimeout(lockTimer);
  lockTimer = 0;
  if (document.pointerLockElement === els.canvas) document.exitPointerLock();
  state.keys.clear();
  state.dragging = false;
  resetFreeLook();
  hideEl(els.retryHint);
  document.body.classList.remove('state-drag', 'dragging');
  if (els.journal) els.journal.classList.remove('open');
  state.fallback = false;
  state.valleyOn = true;
  state.valleyPaused = false;
  state.valleyFrom = from;
  state.valleyUiHidden = false;
  document.body.classList.add('valley-on');
  hideEl(els.menu);
  hideEl(els.pause);
  hideEl(els.hud);
  hideEl(els.modePill);
  hideEl(els.retryHint);
  els.toast.classList.remove('show');
  if (els.joy) els.joy.classList.add('hidden');
  configurePauseUI(false);
  setMode(from); // 记录「回来时去哪个模式」，风谷里不走 updateWalk / updateAuto
  if (els.joy) els.joy.classList.add('hidden');
  valleyClock = 0;
  valley.start();
  if (audio) {
    audio.setWindy(1);
    if (state.soundOn) audio.enable().then(() => syncSoundUI());
    else syncSoundUI();
  }
}

/** 暂停风谷：不退出风谷，只把暂停面板切成风谷版本。 */
function valleyPause() {
  if (!state.valleyOn || state.valleyPaused) return;
  state.valleyPaused = true;
  valley?.setPaused(true);
  configurePauseUI(true);
  setMode('paused');
  if (els.pauseLoc) els.pauseLoc.textContent = '去有风的地方';
  showEl(els.pause);
}

function valleyResume() {
  if (!state.valleyOn || !state.valleyPaused) return;
  hideEl(els.pause);
  state.valleyPaused = false;
  valley?.setPaused(false);
  setMode(state.valleyFrom);
  if (audio && state.soundOn) audio.enable().then(() => syncSoundUI());
}

/** 离开风谷。target='menu' 回标题；'return' 回进入前的晚风路模式（位置 / 雨夜状态原样保留）。 */
function leaveValley(target = 'return') {
  if (!state.valleyOn) return;
  state.valleyOn = false;
  state.valleyPaused = false;
  state.valleyUiHidden = false;
  valley?.stop();
  if (audio) audio.setWindy(0);
  document.body.classList.remove('valley-on');
  hideEl(els.pause);
  configurePauseUI(false);
  if (gradePass) {
    gradePass.uniforms.uVignette.value = 0.28;
    gradePass.uniforms.uRainNight.value = state.rainNightOn ? state.rainNight : 0;
  }
  if (target === 'menu' || state.valleyFrom === 'menu') {
    state.valleyFrom = 'menu';
    backToTitle();
    return;
  }
  const from = state.valleyFrom;
  hideEl(els.menu);
  hideEl(els.pause);
  showEl(els.hud);
  if (from === 'auto') {
    showEl(els.modePill);
    setMode('auto');
    if (isCoarse) els.joy.classList.add('hidden');
  } else {
    els.modePill.classList.add('hidden');
    setMode('walk');
    updateZone(true);
    updateProgress();
    if (state.soundOn) audio.enable().then(() => syncSoundUI());
    if (!isCoarse) requestLock();
    else setFallbackDrag();
  }
  state.zoneId = '';
  updateWeatherLabel();
}

function handleValleyKey(e) {
  if (e.code === 'KeyM') {
    toggleSound();
    return;
  }
  if (e.code === 'KeyV') {
    e.preventDefault?.();
    if (state.valleyPaused) valleyResume();
    leaveValley('return');
    return;
  }
  if (e.code === 'Escape' || e.code === 'Space') {
    e.preventDefault?.();
    if (state.valleyPaused) valleyResume();
    else valleyPause();
    return;
  }
  if (e.code === 'KeyH') {
    state.valleyUiHidden = !state.valleyUiHidden;
    valley?.setUiHidden(state.valleyUiHidden);
    e.preventDefault?.();
    return;
  }
  if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
    e.preventDefault?.();
    if (valley && !state.valleyPaused) valley.nextChapter(state.elapsed, e.code === 'ArrowRight' ? 1 : -1);
    return;
  }
  if (/^Digit[1-4]$/.test(e.code) || /^Numpad[1-4]$/.test(e.code)) {
    const n = Number(e.code.slice(-1)) - 1;
    if (valley) valley.setPalette(n, true);
    e.preventDefault?.();
  }
}

/** Take over from auto-stroll into manual walking. */
function takeoverWalk() {
  if (state.mode !== 'auto') return;
  els.modePill.classList.add('hidden');
  state.pitch = clamp(state.pitch, -0.6, 0.6);
  setMode('walk');
  state.zoneId = '';
  updateZone(true);
  if (!isCoarse) requestLock();
  else setFallbackDrag();
}

/* ------------------------------------------------------------------ */
/* input                                                               */
/* ------------------------------------------------------------------ */

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

function onKeyDown(e) {
  if (e.repeat) {
    if (MOVE_KEYS.has(e.code) || e.code === 'Space') e.preventDefault?.();
    return;
  }
  if (state.valleyOn) {
    handleValleyKey(e);
    return;
  }
  if (e.code === 'KeyV') {
    if (state.mode === 'menu') enterValley('menu');
    else if (state.mode === 'walk' || state.mode === 'auto') enterValley(state.mode);
    else if (state.mode === 'paused') enterValley(state.pausedFrom || 'walk');
    e.preventDefault?.();
    return;
  }
  if (e.code === 'KeyM') {
    toggleSound();
    return;
  }
  if (e.code === 'KeyN') {
    if (state.mode === 'menu') {
      // 标题页直接按 N：和点「雨夜漫步」一样，进入雨夜漫步（同样是真实的用户手势，可正常锁定鼠标）
      enterRainNightWalk();
      e.preventDefault?.();
    } else if (state.mode === 'walk' || state.mode === 'auto') {
      applyRainNightMode(!state.rainNightOn);
      e.preventDefault?.();
    }
    return;
  }
  if (e.code === 'KeyP') {
    if (state.mode === 'walk' || state.mode === 'auto') {
      if (!state.rainNightOn) showToast({ label: '雨夜才听歌', sub: '先按 N 进入雨夜模式，再按 P 掏出手机戴上耳机' });
      else setPhoneMusic(!state.phoneOpen);
      e.preventDefault?.();
    }
    return;
  }
  // 线上未部署歌曲音频时：鼠标被指针锁定后点不到手机上的按钮，按 Enter 在用户手势里打开文件选择器
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    const tag = e.target && e.target.tagName;
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((state.mode === 'walk' || state.mode === 'auto') && state.rainNightOn && phoneMusic && phoneMusic.canPickFile()) {
      phoneMusic.pickFile();
      e.preventDefault?.();
    }
    return;
  }
  if (e.code === 'KeyY') {
    if (!nightsky) return;
    if (state.rainNightOn) {
      showToast({ label: '雨夜模式中', sub: '按 N 退出雨夜，再切换夜色' });
      e.preventDefault?.();
      return;
    }
    const info = nightsky.info();
    const cur = info.auto ? 'auto' : info.mode;
    const next = cur === 'auto' ? 'blue' : cur === 'blue' ? 'night' : cur === 'night' ? 'dusk' : 'auto';
    if (next === 'auto') {
      nightsky.setNight('auto');
      showToast({ label: '夜色 · 自动', sub: '天色会在黄昏与深夜之间慢慢呼吸' });
    } else if (next === 'blue') {
      nightsky.setNight(0.6);
      showToast({ label: '夜色 · 蓝调', sub: '晚霞还挂在天上，星星和银河先出来了' });
    } else if (next === 'night') {
      nightsky.setNight(1);
      showToast({ label: '夜色 · 深夜', sub: '月光铺在江面上，抬头看流星' });
    } else {
      nightsky.setNight(0);
      showToast({ label: '夜色 · 黄昏', sub: '晚霞回到江面上' });
    }
    e.preventDefault?.();
    return;
  }
  if (e.code === 'KeyH') {
    if (state.mode === 'walk' || state.mode === 'auto') {
      state.hudVisible = !state.hudVisible;
      els.hud.classList.toggle('hidden', !state.hudVisible);
      if (!state.hudVisible) hideEl(els.retryHint);
    }
    return;
  }
  if (e.code === 'KeyJ') {
    if (state.mode === 'walk' || state.mode === 'auto') {
      els.journal.classList.toggle('open');
      e.preventDefault?.();
    }
    return;
  }
  if (e.code === 'KeyF') {
    if (state.mode === 'walk') {
      doInteract();
      e.preventDefault?.();
    }
    return;
  }
  if (e.code === 'KeyB') {
    if (state.mode === 'walk' && state.bike) {
      if (audio) audio.bikeBell();
      e.preventDefault?.();
    }
    return;
  }
  if (e.code === 'Space') {
    if (state.mode === 'walk' && state.bike && audio) audio.bikeBell();
    if (state.mode === 'walk' || state.mode === 'auto') e.preventDefault?.();
    return;
  }
  if (e.code === 'Escape') {
    if (state.mode === 'walk' || state.mode === 'auto') pause();
    else if (state.mode === 'paused') resumeFromPause();
    return;
  }
  if (MOVE_KEYS.has(e.code) || e.code.startsWith('Shift')) {
    if (state.mode === 'auto') {
      if (MOVE_KEYS.has(e.code)) takeoverWalk();
    }
    if (state.mode === 'walk') {
      state.keys.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault?.();
    }
  }
  if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD') {
    if (state.mode === 'walk') e.preventDefault?.();
  }
}

function onKeyUp(e) {
  state.keys.delete(e.code);
}

function onWindowBlur() {
  state.keys.clear();
  state.dragging = false;
  document.body.classList.remove('dragging');
  resetFreeLook();
}

/* ---- free look without pointer lock ------------------------------------
 * When the browser / embedded preview blocks pointer lock (e.g. a sandboxed iframe), the view
 * still follows the mouse without holding any button: moving the cursor away from the centre
 * of the canvas turns the camera, faster the further out it goes, and returning to the centre
 * ring stops. Holding the left button still gives precise drag-to-look. */
const look = { x: 0, y: 0, has: false, over: false, armed: false };

function resetFreeLook() {
  look.has = false;
  look.over = false;
  look.armed = false;
  if (els.lookUI) els.lookUI.classList.add('look-off');
}

function updateLookDot() {
  if (!els.lookUI || !els.lookDot) return;
  els.lookDot.style.transform = `translate(${look.x.toFixed(1)}px, ${look.y.toFixed(1)}px)`;
  els.lookUI.classList.toggle('look-off', !look.has || !look.over);
}

function updateFreeLook(dt) {
  if (isCoarse || !state.fallback || state.locked || state.dragging) return;
  if (!look.has || !look.over || !look.armed) return;
  const cx = window.innerWidth * 0.5;
  const cy = window.innerHeight * 0.5;
  const R = Math.min(cx, cy);
  if (R < 10) return;
  const dead = 0.07;
  const span = 0.86 - dead;
  const shape = (v) => {
    const a = Math.abs(v);
    if (a <= dead) return 0;
    const t = Math.min(1, (a - dead) / span);
    return Math.sign(v) * t * t * (0.55 + 0.45 * t);
  };
  const sx = shape((look.x - cx) / R);
  const sy = shape((look.y - cy) / R);
  if (sx !== 0) state.yaw -= sx * 2.1 * dt;
  if (sy !== 0) {
    state.pitch -= sy * 1.3 * dt;
    state.pitch = clamp(state.pitch, -1.05, 1.05);
  }
}

function onMouseMove(e) {
  if (state.mode !== 'walk') return;
  if (state.fallback && !state.locked && !isCoarse && e.pointerType !== 'touch') {
    look.x = e.clientX;
    look.y = e.clientY;
    look.has = true;
    look.over = e.target === els.canvas;
    if (!state.dragging) look.armed = true;
    updateLookDot();
  }
  if (!state.locked) return;
  const sens = 0.00215;
  state.yaw -= (e.movementX || 0) * sens;
  state.pitch -= (e.movementY || 0) * sens;
  state.pitch = clamp(state.pitch, -1.05, 1.05);
}

function onCanvasPointerDown(e) {
  if (state.valleyOn) return;
  if (e.pointerType === 'touch') {
    if (state.mode === 'auto') {
      takeoverWalk();
      return;
    }
    if (state.mode === 'walk') {
      if (e.target !== els.canvas) return;
      touchLook.id = e.pointerId;
      touchLook.x = e.clientX;
      touchLook.y = e.clientY;
      try {
        els.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
    return;
  }
  // mouse / pen
  if (state.mode === 'auto') takeoverWalk();
  if (state.mode !== 'walk') return;
  if (state.locked) return;
  // Drag-look starts right away even before / without pointer lock, so a blocked or failed
  // lock never leaves the player unable to turn around. If the lock is granted, the
  // pointerlockchange handler switches us over seamlessly.
  state.dragging = true;
  dragPos.x = e.clientX;
  dragPos.y = e.clientY;
  dragPos.moved = 0;
  look.armed = false;
  document.body.classList.add('dragging');
  try {
    els.canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  if (state.fallback) hideEl(els.retryHint);
  else requestLock();
}

const dragPos = { x: 0, y: 0, moved: 0 };
const touchLook = { id: null, x: 0, y: 0 };

function onCanvasPointerMove(e) {
  if (e.pointerType === 'touch') {
    if (touchLook.id !== e.pointerId || state.mode !== 'walk') return;
    const dx = e.clientX - touchLook.x;
    const dy = e.clientY - touchLook.y;
    touchLook.x = e.clientX;
    touchLook.y = e.clientY;
    const sens = 0.0042;
    state.yaw -= dx * sens;
    state.pitch -= dy * sens;
    state.pitch = clamp(state.pitch, -0.95, 0.95);
    return;
  }
  if (!state.dragging || state.mode !== 'walk') return;
  const dx = e.clientX - dragPos.x;
  const dy = e.clientY - dragPos.y;
  dragPos.x = e.clientX;
  dragPos.y = e.clientY;
  dragPos.moved += Math.abs(dx) + Math.abs(dy);
  if (dragPos.moved > 6) hideEl(els.retryHint);
  const sens = 0.0032;
  state.yaw -= dx * sens;
  state.pitch -= dy * sens;
  state.pitch = clamp(state.pitch, -1.0, 1.0);
}

function onCanvasPointerUp(e) {
  if (e.pointerType === 'touch') {
    if (touchLook.id === e.pointerId) touchLook.id = null;
    return;
  }
  if (state.dragging) {
    state.dragging = false;
    look.armed = false; // re-arms on the next mouse move, so releasing off-centre doesn't keep turning
    document.body.classList.remove('dragging');
  }
  try {
    if (els.canvas.hasPointerCapture?.(e.pointerId)) els.canvas.releasePointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
}

/* ---- touch joystick ---- */
let joyPointer = null;

function updateJoyFromEvent(e) {
  const rect = els.joy.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const R = rect.width * 0.42;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > R) {
    dx = (dx / len) * R;
    dy = (dy / len) * R;
  }
  els.joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  state.joyX = dx / R;
  state.joyY = dy / R;
}

function resetJoy() {
  joyPointer = null;
  state.joyX = 0;
  state.joyY = 0;
  if (els.joyKnob) els.joyKnob.style.transform = 'translate(0px, 0px)';
}

function bindEvents() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseleave', () => {
    look.has = false;
    look.over = false;
    look.armed = false;
    updateLookDot();
  });
  window.addEventListener('resize', onResize);

  els.canvas.addEventListener('pointerdown', onCanvasPointerDown);
  els.canvas.addEventListener('pointermove', onCanvasPointerMove);
  els.canvas.addEventListener('pointerup', onCanvasPointerUp);
  els.canvas.addEventListener('pointercancel', onCanvasPointerUp);
  els.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  $('btn-start').addEventListener('click', () => enterWalk({ fresh: true, autoFirst: true }));
  $('btn-auto').addEventListener('click', () => enterAuto({ fresh: true }));
  const btnRain = $('btn-rain');
  if (btnRain) btnRain.addEventListener('click', () => enterRainNightWalk());
  const btnPauseRain = $('btn-pause-rain');
  if (btnPauseRain) {
    btnPauseRain.addEventListener('click', () => {
      if (state.mode !== 'paused' || state.valleyOn) return;
      applyRainNightMode(!state.rainNightOn);
      resumeFromPause();
    });
  }
  initPauseDefaults();
  const btnWindy = $('btn-windy');
  if (btnWindy) btnWindy.addEventListener('click', () => enterValley('menu'));
  const btnPauseWindy = $('btn-pause-windy');
  if (btnPauseWindy) {
    btnPauseWindy.addEventListener('click', () => {
      if (state.valleyOn) {
        leaveValley('return');
        return;
      }
      if (state.mode !== 'paused') return;
      enterValley(state.pausedFrom || 'walk');
    });
  }
  $('btn-sound').addEventListener('click', (e) => {
    e.stopPropagation();
    state.soundOn = !state.soundOn;
    setSound(state.soundOn, { gesture: true });
  });
  $('btn-resume').addEventListener('click', () => {
    if (state.valleyOn) valleyResume();
    else resumeFromPause();
  });
  $('btn-pause-auto').addEventListener('click', () => {
    if (state.mode !== 'paused' || state.valleyOn) return;
    hideEl(els.pause);
    if (state.pausedFrom === 'auto') {
      resumeFromPause();
    } else {
      enterAuto({ fresh: false });
    }
  });
  $('btn-title').addEventListener('click', () => {
    if (state.valleyOn) leaveValley('menu');
    else backToTitle();
  });

  if (els.prompt) {
    els.prompt.addEventListener('click', (e) => {
      e.stopPropagation();
      doInteract();
    });
    els.prompt.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  els.joy.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'walk') return;
    joyPointer = e.pointerId;
    try {
      els.joy.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    updateJoyFromEvent(e);
    e.preventDefault();
    e.stopPropagation();
  });
  els.joy.addEventListener('pointermove', (e) => {
    if (joyPointer !== e.pointerId) return;
    updateJoyFromEvent(e);
    e.preventDefault();
  });
  const endJoy = (e) => {
    if (joyPointer === e.pointerId) resetJoy();
  };
  els.joy.addEventListener('pointerup', endJoy);
  els.joy.addEventListener('pointercancel', endJoy);

  // Pause overlay: clicking the dim background resumes
  els.pause.addEventListener('pointerdown', (e) => {
    if (e.target !== els.pause) return;
    if (state.valleyOn) valleyResume();
    else resumeFromPause();
  });
}

/* ------------------------------------------------------------------ */
/* movement & simulation                                               */
/* ------------------------------------------------------------------ */

function resolveCollisions(x, z) {
  const col = world.colliders;
  const b = col.bounds;
  for (let it = 0; it < 2; it++) {
    for (const c of col.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const rr = c.r + PLAYER_R;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.0001;
        x = c.x + (dx / d) * rr;
        z = c.z + (dz / d) * rr;
      }
    }
    for (const bx of col.boxes) {
      const minX = bx.xMin - PLAYER_R;
      const maxX = bx.xMax + PLAYER_R;
      const minZ = bx.zMin - PLAYER_R;
      const maxZ = bx.zMax + PLAYER_R;
      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        const dl = x - minX;
        const dr = maxX - x;
        const dn = z - minZ;
        const df = maxZ - z;
        const m = Math.min(dl, dr, dn, df);
        if (m === dl) x = minX;
        else if (m === dr) x = maxX;
        else if (m === dn) z = minZ;
        else z = maxZ;
      }
    }
    x = clamp(x, b.xMin, b.xMax);
    z = clamp(z, b.zMin, b.zMax);
  }
  // 行人也是软障碍（迎面会侧身让开）
  if (world.crowd) [x, z] = world.crowd.resolvePlayer(x, z, PLAYER_R);
  return [x, z];
}

function updateAttractCamera(dt, t) {
  const s = LAYOUT.start;
  attractTime += dt;
  const k = attractTime;
  camera.position.set(
    s.x + 0.35 + Math.sin(k * 0.07) * 0.42,
    1.76 + Math.sin(k * 0.12) * 0.04,
    s.z + 0.55 + Math.cos(k * 0.055) * 0.35,
  );
  camera.rotation.set(0.055 + Math.sin(k * 0.06 + 0.8) * 0.03, 0.19 + Math.sin(k * 0.075) * 0.12, 0);
}

function updateWalk(dt) {
  updateFreeLook(dt);
  const k = state.keys;

  // 1) riding the ferris wheel: the cabin carries the camera
  if (state.ride) {
    state.moving = 0;
    updateRide(dt);
    updatePrompt();
    return;
  }

  // 2) seated on a bench / shop stool (optionally eating or sipping)
  if (state.seat) {
    state.moving = 0;
    if (state.action) updateAction(dt);
    const s = state.seat.it.seat;
    state.camY = damp(state.camY, s.camY, 10, dt);
    camera.position.set(s.x, state.camY, s.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
    updateFov();
    updatePrompt();
    return;
  }

  // 3) riding a bicycle
  if (state.bike) {
    updateBike(dt);
    updatePrompt();
    return;
  }

  // 4) standing still for a timed interaction (buy / listen / post / snack)
  if (state.action) {
    state.moving = 0;
    updateAction(dt);
    const ty = groundY(state.pos.x, state.pos.z) + EYE;
    state.camY = damp(state.camY, ty, 12, dt);
    camera.position.set(state.pos.x, state.camY, state.pos.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
    updateFov();
    updatePrompt();
    return;
  }

  let f = 0;
  let s = 0;
  if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
  f += -state.joyY;
  s += state.joyX;
  const len = Math.hypot(f, s);
  if (len > 1) {
    f /= len;
    s /= len;
  }
  const run = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(state.joyX, state.joyY) > 0.92;
  const speed = run ? RUN_SPEED : WALK_SPEED;
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  // forward = (-sin, -cos), right = (cos, -sin)
  const dx = (-sinY * f + cosY * s) * speed * dt;
  const dz = (-cosY * f - sinY * s) * speed * dt;
  const moving = Math.min(1, len);
  state.moving = moving;
  if (moving > 0.01) {
    const [nx, nz] = resolveCollisions(state.pos.x + dx, state.pos.z + dz);
    const moved = Math.hypot(nx - state.pos.x, nz - state.pos.z);
    state.pos.x = nx;
    state.pos.z = nz;
    state.stepAccum += moved;
    const stride = run ? 1.05 : 0.8;
    if (state.stepAccum > stride) {
      state.stepAccum = 0;
      audio.footstep();
    }
  } else {
    state.stepAccum = Math.min(state.stepAccum, 0.4);
  }
  // steady eye-level camera: no head-bob, no roll, no run FOV pumping
  const targetY = groundY(state.pos.x, state.pos.z) + EYE;
  state.camY = damp(state.camY, targetY, 12, dt);
  camera.position.set(state.pos.x, state.camY, state.pos.z);
  camera.rotation.set(state.pitch, state.yaw, 0);
  updateFov();
  updatePrompt();
}

function updateAuto(dt, t) {
  state.autoU = (state.autoU + (AUTO_SPEED * dt) / curveLen) % 1;
  const p = curve.getPointAt(state.autoU);
  const tan = curve.getTangentAt(state.autoU);
  // sub-step collision guard (the loop is built to stay clear, but be safe)
  const [nx, nz] = resolveCollisions(p.x, p.z);
  state.pos.x = nx;
  state.pos.z = nz;

  const baseYaw = Math.atan2(-tan.x, -tan.z);
  const snackZ = world.snackZ;
  // Gaze toward the river on the promenade leg (+Z), toward the shops on the road leg (-Z).
  const alongZ = tan.z > 0 ? 1 : -1;
  const riverBias = alongZ * 0.36 * smoothstep(2.05, 3.05, nx) * smoothstep(-127, -112, nz);
  const snackBias = 0.62 * smoothstep(-2.0, -4.1, nx) * Math.exp(-((nz - snackZ + 1.5) ** 2) / (2 * 5.2 ** 2));
  const targetYaw = baseYaw + riverBias + snackBias;
  let dYaw = targetYaw - state.yaw;
  dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
  state.yaw += dYaw * (1 - Math.exp(-2.0 * dt));
  const targetPitch = 0.02 + 0.075 * smoothstep(2.3, 3.1, nx);
  state.pitch = damp(state.pitch, targetPitch, 1.8, dt);

  const moved = AUTO_SPEED * dt;
  state.stepAccum += moved;
  if (state.stepAccum > 0.82) {
    state.stepAccum = 0;
    audio.footstep();
  }
  state.moving = 1;
  const targetY = groundY(nx, nz) + EYE;
  state.camY = damp(state.camY, targetY, 9, dt);
  camera.position.set(nx, state.camY, nz);
  camera.rotation.set(state.pitch, state.yaw, 0);
}

/* ------------------------------------------------------------------ */
/* frame loop                                                          */
/* ------------------------------------------------------------------ */

function update(dt) {
  const t = state.elapsed;
  // 坐在临河长椅上（bench-0..9）时把近景石栏杆整段隐去，视线直接落在河面上；
  // 起身、换座、传送或回标题时 state.seat 清空，栏杆立即恢复（栈桥长椅 pier-bench 不受影响）。
  if (world && world.railingGroup) {
    const seatView = !!(state.seat && state.seat.kind === 'bench' && /^bench-\d+$/.test(state.seat.it.id || ''));
    if (world.railingGroup.visible === seatView) world.railingGroup.visible = !seatView;
  }
  // 去有风的地方：独立风谷场景接管。风谷里暂停也保留自己的时间轴（冻结），不影响城市时间。
  if (state.valleyOn && valley) {
    if (!state.valleyPaused) valleyClock += dt;
    const vr = valley.update(dt, valleyClock);
    if (bloomPass) {
      bloomPass.strength = 0.12;
      bloomPass.radius = 0.32;
      bloomPass.threshold = 0.96;
    }
    if (gradePass) {
      gradePass.uniforms.uRainNight.value = 0;
      gradePass.uniforms.uFlash.value = 0;
      gradePass.uniforms.uVignette.value = 0.12;
    }
    if (renderer) renderer.toneMappingExposure = vr.exposure;
    if (audio) {
      audio.setWindy(state.valleyPaused ? 0.35 : 1);
      audio.update();
    }
    if (phoneMusic) phoneMusic.update(dt);
    return;
  }
  if (state.mode === 'menu' || state.mode === 'loading') {
    updateAttractCamera(dt, t);
  } else if (state.mode === 'walk') {
    updateWalk(dt);
  } else if (state.mode === 'auto') {
    updateAuto(dt, t);
  }
  // paused: keep camera frozen in place

  updateCats(dt);
  updateHearts(dt);
  world.update(dt, t, t, camera, weather ? weather.info() : null);
  if (weather) {
    weather.update(dt, t, camera.position);
    if (gradePass) gradePass.uniforms.uFlash.value = weather.flash();
  }
  if (nightsky) {
    nightsky.update(dt, t, camera.position, { yaw: state.yaw, pitch: state.pitch });
  }
  if (rainNight) {
    // 雨夜模式：在天气 / 夜空之后叠加，保证深蓝雨夜不被暴雨的灰紫盖掉
    const target = state.rainNightOn ? 1 : 0;
    state.rainNight += (target - state.rainNight) * (1 - Math.exp(-dt * 1.7));
    if (state.rainNight < 0.001) state.rainNight = 0;
    const indoor = insideShop(camera.position.x, camera.position.y, camera.position.z) || Boolean(state.ride);
    rainNight.update(dt, t, state.rainNight, {
      indoor,
      hideUmbrella: Boolean(state.bike) || Boolean(state.ride) || state.mode === 'menu' || state.mode === 'loading',
      moving: state.moving,
      stepPhase: state.stepAccum / 0.82,
    });
    const rn = state.rainNight;
    if (bloomPass) {
      bloomPass.strength = lerp(0.2, 0.46, rn);
      bloomPass.radius = lerp(0.42, 0.5, rn);
      bloomPass.threshold = lerp(0.9, 0.72, rn);
    }
    if (gradePass) gradePass.uniforms.uRainNight.value = rn;
    if (renderer) renderer.toneMappingExposure = lerp(0.94, 0.96, rn);
    if (state.mode !== 'menu' && state.mode !== 'loading') updateWeatherLabel();
  }
  audio.update();
  if (phoneMusic) phoneMusic.update(dt);

  if (state.mode === 'walk' || state.mode === 'auto' || state.mode === 'paused') {
    updateZone();
    updateProgress();
    updateWeatherLabel();
    updateNightCues();
  }
}

/**
 * 夜色里的关键时刻：入夜问候、流星雨预告、许愿与渔火手账。
 * 全部走轻量查询 + 标志位，不产生每帧对象。
 */
function updateNightCues() {
  if (!nightsky) return;
  const nv = nightsky.nightValue();
  // 头两次入夜：一句轻轻的提示
  if (nv > 0.72 && state.nightToastShown < 2 && state.toastTimer <= 0) {
    state.nightToastShown++;
    showToast({
      label: '夜深了',
      sub: state.nightToastShown === 1 ? '抬头看——星星全出来了，银河横在江上' : '夜风更轻了，江心有一点渔火',
    });
    return;
  }
  // 流星雨：爆发开始时预告一次
  if (nightsky.consumeShowerStart()) {
    showToast({ label: '流星雨', sub: '快抬头——一颗接着一颗' });
    state.showerToastAt = state.elapsed;
    return;
  }
  // 许愿：看见 3 颗流星（抬头时）自动记入手账
  const wish = nightsky.wishProgress();
  if (wish >= 3 && !state.journal.has('meteor')) {
    journalAdd('meteor');
    showToast({ label: '✦ 对流星许了愿', sub: '听说对着流星许愿，特别灵' });
    return;
  }
  // 江心渔火
  if (nightsky.boatDone() && !state.journal.has('fishing')) {
    journalAdd('fishing');
    showToast({ label: '江心渔火', sub: '一盏灯，慢慢漂过整条江的安静' });
  }
}

function frame() {
  requestAnimationFrame(frame);
  timer.update();
  let raw = timer.getDelta();
  if (!(raw > 0)) raw = 0.016;
  if (raw > 0.1) raw = 0.1;
  const dt = raw * state.timeScale;
  state.elapsed += dt;

  update(dt);
  if (gradePass) gradePass.uniforms.uTime.value = state.valleyOn ? valleyClock : state.elapsed;
  if (state.valleyOn && valley && renderPass) {
    // 去有风的地方：用同一套后期管线渲染独立山谷场景
    renderPass.scene = valley.scene;
    renderPass.camera = valley.camera;
  } else {
    if (renderPass) {
      renderPass.scene = scene;
      renderPass.camera = camera;
    }
    // 湿地面倒影 pass（半分辨率、与河面反射错帧）：更新主相机矩阵后、进入后期之前渲染
    if (world && world.wetGround) world.wetGround.beforeRender(scene, camera);
  }
  renderer.info.reset();
  composer.render(dt);

  fpsFrames++;
  fpsClock += raw;
  if (fpsClock >= 0.5) {
    state.fps = Math.round(fpsFrames / fpsClock);
    fpsFrames = 0;
    fpsClock = 0;
  }
}

/* ------------------------------------------------------------------ */
/* resize / boot                                                       */
/* ------------------------------------------------------------------ */

function pixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  let pr = Math.min(dpr, 1.6);
  // keep the internal resolution sane on very large / high-dpi screens
  const pixels = w * h * pr * pr;
  const maxPixels = 1920 * 1080 * 2.1;
  if (pixels > maxPixels) pr *= Math.sqrt(maxPixels / pixels);
  return Math.max(0.75, pr);
}

function onResize() {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = pixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  if (composer) {
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
  }
  if (camera) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  if (valley) valley.setAspect(w / h);
}

function showFatal(msg) {
  hideEl(els.loading);
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;inset:0;z-index:99;display:grid;place-items:center;padding:32px;text-align:center;background:radial-gradient(circle at 50% 40%,#3a1c54,#120a22);color:#ffeede;font-family:var(--font-serif);line-height:1.8;letter-spacing:.08em;';
  box.innerHTML = `<div><div style="font-size:30px;margin-bottom:12px;">晚风路暂时走不通</div><div style="font-size:13px;opacity:.75;font-family:var(--font-sans);max-width:520px;">${msg}</div></div>`;
  document.body.appendChild(box);
}

async function boot() {
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));

  try {
    renderer = new THREE.WebGLRenderer({
      canvas: els.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    showFatal('当前浏览器或设备似乎不支持 WebGL2。请使用新版 Chrome / Edge / Firefox，并确认已开启硬件加速。');
    console.error(err);
    return;
  }

  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.08, 1400);
  camera.rotation.order = 'YXZ';
  camera.position.set(LAYOUT.start.x + 0.3, 1.76, LAYOUT.start.z + 0.5);

  // Blender-built hero assets (street lamps, benches, camphor trees, railing, AC units, bikes, snack-shop furniture)
  try {
    await initHeroes();
  } catch (err) {
    console.warn('[heroes] unavailable, using procedural props', err);
  }

  world = createWorld(scene, renderer, camera);
  world.snackZ = world.snackZ ?? 0;
  initHearts();

  // auto-stroll loop
  curve = new THREE.CatmullRomCurve3(
    AUTO_STROLL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'catmullrom',
    0.35,
  );
  curveLen = curve.getLength();

  // post-processing
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = pixelRatio();
  const rt = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr)), {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, 0.42, 0.9);
  composer.addPass(bloomPass);
  gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());

  audio = new Ambience();
  // 雨夜手机 + 耳机听歌：独立歌曲淡入淡出，和环境声混在一起（雨声保留）
  phoneMusic = createPhoneMusic();
  // 天气系统：雨 / 风 / 雷，全程随机演变（雨天居多、风不停），接管天色、雾、灯光与部分音效
  weather = createWeather(scene, {
    sky: world.sky,
    water: world.water,
    sun: world.sun,
    hemi: world.hemi,
    fill: world.fill,
    groundY,
    audio,
    pixelHeight: Math.round(window.innerHeight * pr),
    windU: world.windU,
    // 室内避雨：四间可进入小店与摩天轮吊舱里不落雨
    indoorAt: (x, y, z) => Boolean(state.ride) || insideShop(x, y, z),
    // 四间小店连成一整排，合成一个室内体积给雨丝 / 水花做裁剪
    indoorBox: {
      xMin: -21.3,
      xMax: -10.2,
      yMax: 3.55,
      zMin: Math.min(...SOUTH_SHOPS.map((s) => s.zFar)) - 0.1,
      zMax: Math.max(...SOUTH_SHOPS.map((s) => s.zNear)) + 0.1,
    },
  });
  // 雨丝 / 雨点放进图层 1：只给主相机看，不进入湿地面的倒影 pass
  weather.group.traverse((o) => o.layers.set(1));
  // 夜空与流星雨：在天气之后每帧叠加（深夜银河、月亮、流星、夜渔船、夜枭）
  nightsky = createNightSky(scene, {
    sky: world.sky,
    water: world.water,
    sun: world.sun,
    hemi: world.hemi,
    fill: world.fill,
    groundY,
    audio,
    weather,
  });
  // 雨夜模式：WANFENG 灯箱 / 暖光晕 / 湿路倒影 / 黑色小货车 / 撑伞 POV / 雨滴涟漪
  rainNight = createRainNight(scene, renderer, camera, world);
  // 雨夜挂件（灯箱、货车、地面光带、撑伞 POV）也不进湿地面倒影，避免"倒影里再倒影"
  rainNight.group.traverse((o) => o.layers.set(1));
  if (rainNight.umbrella) rainNight.umbrella.traverse((o) => o.layers.set(1));
  // 去有风的地方：独立吉卜力风山谷场景（含六章自动镜头、字幕卡、四时色板）
  valley = createWindyValley({ width: window.innerWidth, height: window.innerHeight });
  timer = new THREE.Timer();
  timer.connect(document);

  bindEvents();
  syncSoundUI();
  updateJournalUI();
  resetPlayer();
  state.camY = groundY(state.pos.x, state.pos.z) + EYE;

  // debug / playtest hook
  window.__WANFENG__ = {
    get mode() {
      return state.mode;
    },
    get player() {
      return { x: state.pos.x, z: state.pos.z, yaw: state.yaw, pitch: state.pitch, camY: camera.position.y };
    },
    get zone() {
      return state.zoneId;
    },
    get fps() {
      return state.fps;
    },
    get elapsed() {
      return state.elapsed;
    },
    get locked() {
      return state.locked;
    },
    get fallback() {
      return state.fallback;
    },
    get audioState() {
      return { enabled: audio.enabled, state: audio.state, soundOn: state.soundOn };
    },
    get phone() {
      return { on: state.phoneOpen, ...(phoneMusic ? phoneMusic.info() : {}) };
    },
    setPhone(on) {
      setPhoneMusic(Boolean(on), { silent: true });
      return { on: state.phoneOpen, ...(phoneMusic ? phoneMusic.info() : {}) };
    },
    get renderInfo() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        pixelRatio: renderer.getPixelRatio(),
      };
    },
    get bike() {
      const b = state.bike;
      if (!b) return { riding: false, index: -1, kind: '', x: 0, z: 0, yaw: 0, speed: 0 };
      return {
        riding: true,
        id: b.id,
        kind: b.kind || 'bike',
        index: world.bikes.indexOf(b),
        x: state.pos.x,
        z: state.pos.z,
        yaw: state.yaw,
        speed: state.bikeSpeed,
      };
    },
    get bikes() {
      return world.bikes.map((b) => ({ id: b.id, kind: b.kind || 'bike', x: b.x, z: b.z, yaw: b.yaw, parkedY: b.parkedY }));
    },
    get wildlife() {
      return world.wildlife ? world.wildlife.info() : null;
    },
    get wilds() {
      const w = world.wilds;
      return w ? w.info : null;
    },
    get weather() {
      return weather ? weather.info(true) : null;
    },
    setWeather(mode) {
      if (weather) weather.setMode(mode);
      return weather ? weather.info(true) : null;
    },
    get night() {
      return nightsky ? nightsky.info() : null;
    },
    setNight(v) {
      if (nightsky) nightsky.setNight(v);
      return nightsky ? nightsky.info() : null;
    },
    get rainNight() {
      return {
        on: state.rainNightOn,
        factor: Math.round(state.rainNight * 1000) / 1000,
        ...(rainNight ? rainNight.info() : {}),
      };
    },
    setRainNight(on, snap = false) {
      applyRainNightMode(on, { silent: true, snap: Boolean(snap) });
      return { on: state.rainNightOn, factor: Math.round(state.rainNight * 1000) / 1000 };
    },
    forceShower() {
      if (nightsky) nightsky.forceShower();
      return nightsky ? nightsky.info() : null;
    },
    get ride() {
      if (!state.ride) return null;
      const c = world.ferris.cabinInfo(state.ride.index);
      return {
        index: state.ride.index,
        travel: state.ride.travel,
        cos: c.cos,
        bottom: -c.cos,
        x: c.x,
        y: c.y,
        z: c.z,
        camY: camera.position.y,
      };
    },
    get action() {
      const a = state.action;
      return a ? { type: a.type, t: a.t, dur: a.dur, progress: a.t / a.dur } : null;
    },
    get seat() {
      return state.seat ? { kind: state.seat.kind, id: state.seat.it.id, done: !!state.seat.done } : null;
    },
    get journal() {
      return [...state.journal];
    },
    get journalCount() {
      return state.journal.size;
    },
    get journalTotal() {
      return JOURNAL_IDS.length;
    },
    get prompt() {
      return {
        visible: state.promptVisible,
        label: state.promptLabel,
        target: state.promptTarget ? state.promptTarget.id || state.promptTarget.kind : null,
      };
    },
    get interactables() {
      return world.interactables.map((i) => ({ id: i.id, kind: i.kind, x: i.x, z: i.z, r: i.r, label: i.label }));
    },
    get cats() {
      return world.cats.map((c) => ({ id: c.id, x: c.x, z: c.z, react: c.react, cool: c.cool || 0 }));
    },
    get pedestrians() {
      return world.crowd ? world.crowd.info() : null;
    },
    get ferris() {
      return { angle: world.ferris.state.angle, speed: world.ferris.state.speed, nearest: world.ferris.nearestBottom().index };
    },
    get shops() {
      return Object.keys(world.shops);
    },
    get hearts() {
      return hearts.filter((h) => h.life > 0).length;
    },
    doInteract() {
      doInteract();
    },
    teleport(x, z, yaw = state.yaw, pitch = state.pitch) {
      clearActivity();
      state.pos.x = x;
      state.pos.z = z;
      state.yaw = yaw;
      state.pitch = pitch;
      state.camY = groundY(x, z) + EYE;
      state.zoneId = '';
      return true;
    },
    setTimeScale(s) {
      state.timeScale = s;
    },
    setAutoU(u) {
      state.autoU = ((u % 1) + 1) % 1;
    },
    get valley() {
      return {
        on: state.valleyOn,
        paused: state.valleyPaused,
        from: state.valleyFrom,
        uiHidden: state.valleyUiHidden,
        ...(valley ? valley.info() : {}),
      };
    },
    setValley(on) {
      if (on) {
        if (!state.valleyOn) enterValley(state.mode === 'paused' ? state.pausedFrom || 'walk' : state.mode);
      } else if (state.valleyOn) {
        leaveValley('return');
      }
      return { on: state.valleyOn, paused: state.valleyPaused, from: state.valleyFrom };
    },
    valleyPalette(i, manual = true) {
      if (valley) valley.setPalette(i, manual);
      return valley ? valley.info() : null;
    },
    valleyChapter(i) {
      if (valley) valley.setChapter(i, state.elapsed);
      return valley ? valley.info() : null;
    },
    valleyPause(p = true) {
      if (!state.valleyOn) return null;
      if (p) valleyPause();
      else valleyResume();
      return { paused: state.valleyPaused, mode: state.mode };
    },
    get snapshots() {
      return { scene, camera, renderer, composer, bloomPass, gradePass, renderPass, world, curve, curveLen, rainNight, weather, nightsky, audio, state, phoneMusic, valley };
    },
  };

  // first render + show menu
  onResize();
  state.elapsed = 0;
  update(0.016);
  if (world.wetGround) world.wetGround.beforeRender(scene, camera);
  composer.render(0.016);
  hideEl(els.loading);
  attractTime = 0;
  setMode('menu');
  showEl(els.menu);
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  showFatal('初始化场景时出了点问题：' + (err && err.message ? err.message : String(err)));
});
