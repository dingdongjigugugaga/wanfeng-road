import * as THREE from 'three';
import { canvasTexture, makeRng, clamp, lerp, smoothstep } from './utils.js';
import { LAYOUT, SNACK_HOUSE, DESSERT_HOUSE } from './layout.js';
import { buildRainNightDetail, makeWanfengShopfront } from './rainNightDetail.js';

/**
 * 雨夜模式（WANFENG 24H）：
 * 把「雨夜名古屋」式镜头搬进晚风路老街——撑伞 POV、发光灯箱、湿地面倒影、
 * 暖色路灯光晕、黑色小货车红尾灯与水面涟漪。全部程序化、纯 Three.js 实时。
 *
 * 坐标约定：老街左侧人行道 x∈[-9.7,-8.2]，车道 x∈[-8.2,0.6]，房子立面 x=-10.2，
 * 向南为 -Z。雨夜漫步入场点就在左侧人行道上，面朝南方的 WANFENG 灯箱。
 */
export const RAIN_NIGHT_START = { x: -8.5, z: 13.4, yaw: 0.02, pitch: 0.055 };

const SIGN = { x: -8.72, y: 3.72, z: 8.1, w: 1.56, h: 1.22, t: 0.16 };
const SHOP_Z = 8.1;
const SHOP_W = 5.4;
const SHOP_H = 2.56;

const VAN_LANE_X = -5.55;
const VAN_SPEED = 6.2;
const VAN_Z0 = 22;
const VAN_ZRESET = 44;

const NIGHT_FOG = new THREE.Color('#060b19');
const NIGHT_WATER_HAZE = new THREE.Color('#070c1a');
const NIGHT_HEMI_SKY = new THREE.Color('#5f7fbe');
const NIGHT_HEMI_GROUND = new THREE.Color('#0d1220');
const NIGHT_FILL = new THREE.Color('#5a78d8');

/* ------------------------------------------------------------------ */
/* small procedural textures                                           */
/* ------------------------------------------------------------------ */

function makeSoftGlow() {
  return canvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.22, 'rgba(255,255,255,0.62)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { wrap: false, anisotropy: 1 },
  );
}

function makeStreakTexture() {
  return canvasTexture(
    96,
    384,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(w / 2, h / 2);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.2, 'rgba(255,255,255,0.62)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      // 湿地面反光的横向波纹断带
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 16; i++) {
        const y = -0.9 + i * 0.12 + Math.sin(i * 2.7) * 0.025;
        ctx.fillStyle = `rgba(0,0,0,${0.10 + 0.08 * ((i * 7) % 3)})`;
        ctx.fillRect(-1, y, 2, 0.022 + 0.012 * ((i * 5) % 2));
      }
      ctx.restore();
    },
    { wrap: false, anisotropy: 1 },
  );
}

function makeDotTexture() {
  return canvasTexture(
    48,
    48,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(236,245,255,0.92)');
      g.addColorStop(0.62, 'rgba(190,220,255,0.35)');
      g.addColorStop(1, 'rgba(160,200,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { wrap: false, anisotropy: 1 },
  );
}

function makeSignTexture() {
  return canvasTexture(
    1408,
    1056,
    (ctx, w, h) => {
      // 冷白灯箱底
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#f7fdff');
      bg.addColorStop(0.5, '#eefaff');
      bg.addColorStop(1, '#e2f4fb');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      // 背光不均的柔光斑
      const bloom = ctx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.42, w * 0.62);
      bloom.addColorStop(0, 'rgba(255,255,255,0.9)');
      bloom.addColorStop(0.55, 'rgba(214,246,250,0.25)');
      bloom.addColorStop(1, 'rgba(150,213,224,0.35)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, w, h);
      // 青绿边框
      ctx.strokeStyle = '#0fa79d';
      ctx.lineWidth = 34;
      ctx.strokeRect(32, 32, w - 64, h - 64);
      ctx.strokeStyle = 'rgba(8,92,96,0.5)';
      ctx.lineWidth = 4;
      ctx.strokeRect(66, 66, w - 132, h - 132);
      // WANFENG
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#04514f';
      if ('letterSpacing' in ctx) ctx.letterSpacing = '12px';
      ctx.font = '900 196px "Arial Black", "Arial Bold", "Microsoft YaHei", sans-serif';
      ctx.fillText('WANFENG', w / 2 + 8, h * 0.395);
      // 电波/雨丝装饰线
      ctx.strokeStyle = 'rgba(6,92,88,0.82)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const y = h * 0.535 + k * 20;
        const half = (w * 0.2) * (1 - k * 0.26);
        ctx.beginPath();
        ctx.moveTo(w / 2 - half, y);
        ctx.quadraticCurveTo(w / 2, y + (k % 2 ? 10 : -10), w / 2 + half, y);
        ctx.stroke();
      }
      if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
      ctx.fillStyle = '#064744';
      ctx.font = '700 96px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.fillText('晚风商店 · 24H', w / 2, h * 0.72);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '7px';
      ctx.fillStyle = 'rgba(8,76,74,0.9)';
      ctx.font = '700 30px "Arial", "Microsoft YaHei", sans-serif';
      ctx.fillText('WANFENG MART  ·  OPEN ALL NIGHT  ·  热饮 / 关东煮 / 雨具', w / 2, h * 0.865);
    },
    { wrap: false, anisotropy: 8 },
  );
}

function makeAwningTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0f3d43';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#0f3d43' : '#d8e9e2';
      ctx.fillRect((i * w) / 8, 0, w / 16, h);
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(6,18,22,0.45)');
    g.addColorStop(0.5, 'rgba(6,18,22,0.05)');
    g.addColorStop(1, 'rgba(4,12,16,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/* ------------------------------------------------------------------ */
/* geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function addBox(parent, w, h, d, x, y, z, mat, cast = true, receive = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function addRod(parent, a, b, r, mat, seg = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ */
/* main factory                                                        */
/* ------------------------------------------------------------------ */

export function createRainNight(scene, renderer, camera, world) {
  const group = new THREE.Group();
  group.name = 'rain-night';
  scene.add(group);

  // 相机挂到场景里，伞才能作为相机的子节点被渲染
  scene.add(camera);

  const rng = makeRng(2468);
  const glowTex = makeSoftGlow();
  const streakTex = makeStreakTexture();
  const dotTex = makeDotTexture();

  // 远山是雾关掉的粉紫顶点色剪影（黄昏专属）；雨夜里把它压成深蓝灰的近黑剪影
  const hills = [];
  scene.traverse((o) => {
    if (o.isMesh && o.material && o.material.vertexColors && o.material.fog === false && o.parent && o.parent.name === 'horizon') {
      const attr = o.geometry.getAttribute('color');
      if (attr) hills.push({ attr, base: new Float32Array(attr.array) });
    }
  });

  // base values (never mutated)
  const wu0 = (world.water && world.water.uniforms) || null;
  const sk0 = world.sky && world.sky.material && world.sky.material.uniforms ? world.sky.material.uniforms : null;
  const skyBase = sk0
    ? {
        low: sk0.uLow ? sk0.uLow.value.clone() : null,
        horizon: sk0.uHorizon ? sk0.uHorizon.value.clone() : null,
        warm: sk0.uWarm ? sk0.uWarm.value.clone() : null,
      }
    : null;
  const NIGHT_SKY_LOW = new THREE.Color('#0a1020');
  const NIGHT_SKY_HORIZON = new THREE.Color('#0e172b');
  const NIGHT_SKY_WARM = new THREE.Color('#2a2d3c');
  const base = {
    fogColor: scene.fog.color.clone(),
    fogDensity: scene.fog.density,
    hemiSky: world.hemi.color.clone(),
    hemiGround: world.hemi.groundColor.clone(),
    fillColor: world.fill.color.clone(),
    sunColor: world.sun.color.clone(),
    water: wu0
      ? {
          haze: wu0.uHaze ? wu0.uHaze.value.clone() : null,
          tint: wu0.uTint ? wu0.uTint.value.clone() : null,
          warm: wu0.uWarm ? wu0.uWarm.value.clone() : null,
          deep: wu0.uDeep ? wu0.uDeep.value.clone() : null,
          near: wu0.uNear ? wu0.uNear.value.clone() : null,
        }
      : null,
  };
  const NIGHT_TINT = new THREE.Color('#9fb4dd');
  const NIGHT_WARM = new THREE.Color('#6e82ad');
  const NIGHT_DEEP = new THREE.Color('#050b16');
  const NIGHT_NEAR = new THREE.Color('#0c1a2e');

  // ---- wet material bookkeeping -------------------------------------------
  const gm = (world.ground && world.ground.mats) || {};
  const wetSpecs = [];
  function regMat(mat, { rough, colorMul = 1, metal = 0, env = 0, opacity = null, bump = null } = {}) {
    if (!mat || rough === undefined) return;
    wetSpecs.push({
      mat,
      baseRough: mat.roughness,
      baseMetal: mat.metalness,
      baseColor: mat.color.clone(),
      baseEnv: mat.envMapIntensity ?? 1,
      baseOpacity: mat.opacity,
      baseBump: mat.bumpScale ?? 1,
      rough, colorMul, metal, env, opacity, bump: bump ?? 1,
    });
  }
  regMat(gm.roadMat, { rough: 0.17, colorMul: 0.44, metal: 0.34, env: 1.7, bump: 0.55 });
  regMat(gm.crossMat, { rough: 0.19, colorMul: 0.46, metal: 0.32, env: 1.6, bump: 0.55 });
  regMat(gm.walkMat, { rough: 0.24, colorMul: 0.46, metal: 0.24, env: 1.5, bump: 0.7 });
  regMat(gm.walkSouthMat, { rough: 0.24, colorMul: 0.46, metal: 0.24, env: 1.5, bump: 0.7 });
  regMat(gm.walkLeft, { rough: 0.21, colorMul: 0.46, metal: 0.26, env: 1.55, bump: 0.7 });
  regMat(gm.walkLeftSouth, { rough: 0.22, colorMul: 0.46, metal: 0.26, env: 1.55, bump: 0.7 });
  regMat(gm.curbMat, { rough: 0.3, colorMul: 0.6, metal: 0.12, env: 1.0 });
  regMat(gm.paintMat, { rough: 0.32, opacity: 0.72, metal: 0.15, env: 0.8 });
  regMat(gm.puddleMat, { rough: 0.015, colorMul: 0.55, metal: 0.86, env: 2.8, opacity: 0.82 });
  const dappleBase = (world.ground && world.ground.dapples ? world.ground.dapples : []).map((d) => ({
    mat: d.material,
    opacity: d.material.opacity,
  }));
  // puddle color needs to go deep blue-black at night (handle separately)
  const puddleSpec = wetSpecs.find((s) => s.mat === gm.puddleMat);
  const puddleNightColor = new THREE.Color('#07101f');

  const applyWet = (k) => {
    for (const s of wetSpecs) {
      s.mat.roughness = lerp(s.baseRough, s.rough, k);
      s.mat.metalness = lerp(s.baseMetal, s.metal, k);
      s.mat.color.copy(s.baseColor).multiplyScalar(lerp(1, s.colorMul, k));
      s.mat.envMapIntensity = lerp(s.baseEnv, s.env, k);
      if (s.opacity !== null) s.mat.opacity = lerp(s.baseOpacity, s.opacity, k);
      if (s.mat.bumpScale !== undefined) s.mat.bumpScale = s.baseBump * lerp(1, s.bump, k);
    }
    if (puddleSpec) puddleSpec.mat.color.copy(puddleSpec.baseColor).lerp(puddleNightColor, k);
    for (const d of dappleBase) d.mat.opacity = d.opacity * (1 - 0.94 * k);
  };

  /* ================================================================== */
  /* 1) 永久地标：WANFENG 晚风商店 · 24H 灯箱 + 夜宵店橱窗 + 条纹雨棚    */
  /* ================================================================== */
  const landmark = new THREE.Group();
  landmark.name = 'wanfeng-mart-landmark';
  group.add(landmark);

  const signTex = makeSignTexture();
  const signFaceMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, fog: false });
  signFaceMat.color.setRGB(0.62, 0.62, 0.65);
  const signFrameMat = new THREE.MeshStandardMaterial({ color: '#0b1018', roughness: 0.42, metalness: 0.62 });
  const signMetal = new THREE.MeshStandardMaterial({ color: '#20262e', roughness: 0.4, metalness: 0.75 });

  addBox(landmark, SIGN.w + 0.06, SIGN.h + 0.06, SIGN.t, SIGN.x, SIGN.y, SIGN.z, signFrameMat);
  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.w, SIGN.h), signFaceMat);
  signFront.position.set(SIGN.x, SIGN.y, SIGN.z + SIGN.t / 2 + 0.004);
  landmark.add(signFront);
  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.w, SIGN.h), signFaceMat);
  signBack.position.set(SIGN.x, SIGN.y, SIGN.z - SIGN.t / 2 - 0.004);
  signBack.rotation.y = Math.PI;
  landmark.add(signBack);
  // cold white edge strip on the bottom (tube light look)
  const edgeStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.25, 1.22), toneMapped: false, fog: false });
  addBox(landmark, SIGN.w - 0.14, 0.025, 0.03, SIGN.x, SIGN.y - SIGN.h / 2 - 0.02, SIGN.z + SIGN.t / 2, edgeStripMat, false);

  // 支撑：立柱 + 下托臂 + 上拉杆（从房子立面伸出去）
  const poleX = SIGN.x - 0.72;
  addRod(
    landmark,
    new THREE.Vector3(poleX, 0.13, SIGN.z),
    new THREE.Vector3(poleX, SIGN.y - SIGN.h / 2 - 0.02, SIGN.z),
    0.062,
    signMetal,
    12,
  );
  addBox(landmark, Math.abs(poleX - (SIGN.x - SIGN.w / 2)) + 0.08, 0.075, 0.1, (poleX + SIGN.x - SIGN.w / 2) / 2, SIGN.y - SIGN.h / 2 - 0.03, SIGN.z, signMetal);
  addRod(
    landmark,
    new THREE.Vector3(LAYOUT.housesX + 0.04, SIGN.y + 0.92, SIGN.z),
    new THREE.Vector3(SIGN.x - SIGN.w / 2 + 0.06, SIGN.y + SIGN.h / 2 - 0.04, SIGN.z),
    0.028,
    signMetal,
    8,
  );
  addRod(
    landmark,
    new THREE.Vector3(poleX, SIGN.y - SIGN.h / 2 - 0.55, SIGN.z),
    new THREE.Vector3(SIGN.x - SIGN.w / 2 + 0.1, SIGN.y - SIGN.h / 2 - 0.04, SIGN.z),
    0.028,
    signMetal,
    8,
  );

  // 灯箱背后的冷白光晕（Sprite）
  const signGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#a8f4ee',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const signGlow = new THREE.Sprite(signGlowMat);
  // 光晕放在灯箱后面：只在灯箱四周晕开，不糊住灯箱上的字
  signGlow.position.set(SIGN.x, SIGN.y, SIGN.z - 0.32);
  signGlow.scale.set(4.4, 3.4, 1);
  group.add(signGlow);
  const signLight = new THREE.PointLight('#c8f7f3', 0, 9, 2);
  signLight.position.set(SIGN.x + 0.25, SIGN.y - 0.3, SIGN.z + 0.75);
  group.add(signLight);

  // 灯箱下的夜宵小店橱窗（makeShopfront 程序化贴图）
  const shopTex = makeWanfengShopfront();
  const shopMat = new THREE.MeshStandardMaterial({
    map: shopTex,
    emissiveMap: shopTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.36,
    roughness: 0.76,
  });
  const shopPlane = new THREE.Mesh(new THREE.PlaneGeometry(SHOP_W, SHOP_H), shopMat);
  shopPlane.rotation.y = Math.PI / 2;
  shopPlane.position.set(LAYOUT.housesX + 0.055, 0.14 + SHOP_H / 2, SHOP_Z);
  landmark.add(shopPlane);
  // 青绿/米白条纹雨棚 + 垂边
  const awningTex = makeAwningTexture();
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72, side: THREE.DoubleSide });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.055, SHOP_W + 0.3), awningMat);
  awning.position.set(LAYOUT.housesX + 0.62, 2.9, SHOP_Z);
  awning.rotation.z = -0.2;
  awning.castShadow = true;
  landmark.add(awning);
  const valance = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, SHOP_W + 0.3), awningMat);
  valance.position.set(LAYOUT.housesX + 1.22, 2.66, SHOP_Z);
  landmark.add(valance);
  // 雨棚下的暖灯（只负责把雨棚边和地面轻轻染暖，亮度克制）
  const shopLight = new THREE.PointLight('#ffb168', 0, 8, 2);
  shopLight.position.set(LAYOUT.housesX + 1.5, 2.2, SHOP_Z + 0.6);
  landmark.add(shopLight);
  // 起点旁的木格栅屏风：竖条之间透出暖光，像一间已经打烊的小铺，比一整块黑板更有层次
  const FZ0 = 10.96, FZ1 = 14.75, FZMID = (FZ0 + FZ1) / 2, FLEN = FZ1 - FZ0;
  const fenceMat = new THREE.MeshStandardMaterial({ color: '#1a1f28', roughness: 0.6, metalness: 0.2, envMapIntensity: 0.6 });
  const fenceTrim = new THREE.MeshStandardMaterial({ color: '#262d38', roughness: 0.5, metalness: 0.3 });
  const fenceWarmMat = new THREE.MeshStandardMaterial({ color: '#3a2418', roughness: 0.9, emissive: '#ff9a50', emissiveIntensity: 0.04 });
  addBox(landmark, 0.06, 2.12, FLEN, LAYOUT.housesX + 0.02, 0.16 + 1.08, FZMID, fenceWarmMat, false);
  addBox(landmark, 0.26, 0.42, FLEN + 0.08, LAYOUT.housesX + 0.16, 0.16 + 0.21, FZMID, new THREE.MeshStandardMaterial({ color: '#3a3632', roughness: 0.92 }));
  addBox(landmark, 0.3, 0.08, FLEN + 0.12, LAYOUT.housesX + 0.16, 0.6, FZMID, fenceTrim);
  addBox(landmark, 0.22, 0.1, FLEN + 0.1, LAYOUT.housesX + 0.16, 2.34, FZMID, fenceTrim);
  const slatN = 21;
  for (let i = 0; i < slatN; i++) {
    const pz = FZ0 + 0.09 + (i * (FLEN - 0.18)) / (slatN - 1);
    addBox(landmark, 0.05, 1.66, 0.085, LAYOUT.housesX + 0.19, 1.47, pz, fenceMat, false);
  }
  for (const ry of [1.05, 1.92]) addBox(landmark, 0.035, 0.055, FLEN - 0.08, LAYOUT.housesX + 0.22, ry, FZMID, fenceTrim, false);
  // 挂在格栅上的小壁灯（雨夜里亮起暖光）
  const wallLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.22, 0.16), toneMapped: false, fog: false });
  addBox(landmark, 0.11, 0.2, 0.13, LAYOUT.housesX + 0.3, 2.03, FZ0 + 0.7, wallLampMat, false);
  addBox(landmark, 0.2, 0.05, 0.22, LAYOUT.housesX + 0.31, 2.2, FZ0 + 0.7, signMetal, false);
  addBox(landmark, 0.19, 0.035, 0.21, LAYOUT.housesX + 0.31, 1.92, FZ0 + 0.7, signMetal, false);
  addBox(landmark, 0.2, 0.035, 0.035, LAYOUT.housesX + 0.31, 2.03, FZ0 + 0.7, signMetal, false);
  // 半遮的常春藤
  const ivyMat = new THREE.MeshStandardMaterial({ color: '#2e5c42', roughness: 0.9, emissive: '#0e2016', emissiveIntensity: 0.3 });
  for (let i = 0; i < 20; i++) {
    const iz = FZ1 - 0.15 - (i % 7) * 0.15 - (i > 13 ? 0.62 : 0);
    const iy = 2.24 - Math.floor(i / 7) * 0.38 - (i % 3) * 0.09;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09 + (i % 3) * 0.025, 7, 5), ivyMat);
    leaf.scale.set(0.45, 0.8, 1.25);
    leaf.position.set(LAYOUT.housesX + 0.255, iy, iz);
    landmark.add(leaf);
  }
  // 小挂牌（晚风商店 · 24H）
  const bladeTex = canvasTexture(
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#0d2f34';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6fe0d6';
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#e8fffb';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 104px "Microsoft YaHei", "PingFang SC", sans-serif';
      ['晚', '风', '商', '店'].forEach((ch, i) => ctx.fillText(ch, w / 2, 94 + i * 108));
      ctx.fillStyle = '#7fe4dc';
      ctx.font = '700 36px "Arial", sans-serif';
      ctx.fillText('24H', w / 2, h - 46);
    },
    { wrap: false, anisotropy: 4 },
  );
  const bladeMat = new THREE.MeshStandardMaterial({
    map: bladeTex,
    emissiveMap: bladeTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.55,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.86), bladeMat);
  blade.rotation.y = Math.PI / 2;
  blade.position.set(LAYOUT.housesX + 0.95, 2.1, SHOP_Z - 2.95);
  landmark.add(blade);

  /* ================================================================== */
  /* 2) 黑色 Kei van：红尾灯 + 湿路红倒影 + 红色点光                      */
  /* ================================================================== */
  const van = new THREE.Group();
  van.name = 'rain-night-kei-van';
  group.add(van);
  const vanBody = new THREE.MeshStandardMaterial({ color: '#070a10', roughness: 0.2, metalness: 0.68, envMapIntensity: 1.3 });
  const vanTrim = new THREE.MeshStandardMaterial({ color: '#04060a', roughness: 0.42, metalness: 0.55 });
  const vanGlass = new THREE.MeshStandardMaterial({ color: '#0b111c', roughness: 0.1, metalness: 0.5, envMapIntensity: 1.4 });
  const vanChrome = new THREE.MeshStandardMaterial({ color: '#8a929e', roughness: 0.28, metalness: 0.85 });
  const vanTailMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  vanTailMat.color.setRGB(3.0, 0.2, 0.1);
  const vanTailDimMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  vanTailDimMat.color.setRGB(1.25, 0.07, 0.04);
  const vanHeadMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  vanHeadMat.color.setRGB(1.5, 1.32, 1.0);
  const vanPlateMat = new THREE.MeshStandardMaterial({ color: '#aab2ab', roughness: 0.45, metalness: 0.1, emissive: '#8e978c', emissiveIntensity: 0.25 });
  const vanPlateLight = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  vanPlateLight.color.setRGB(1.0, 0.95, 0.82);

  addBox(van, 1.44, 1.32, 3.16, 0, 1.05, 0, vanBody);
  addBox(van, 1.50, 0.24, 3.22, 0, 0.44, 0, vanTrim);
  addBox(van, 1.32, 0.06, 3.0, 0, 1.72, 0, vanBody);
  addBox(van, 1.38, 0.08, 3.02, 0, 1.69, 0, vanTrim, false);
  // side windows + pillars + mirrors
  for (const sx of [-1, 1]) {
    addBox(van, 0.02, 0.44, 2.05, sx * 0.725, 1.45, 0.02, vanGlass, false);
    addBox(van, 0.028, 0.46, 0.08, sx * 0.73, 1.45, 0.34, vanBody, false);
    addBox(van, 0.028, 0.46, 0.08, sx * 0.73, 1.45, -0.82, vanBody, false);
    addBox(van, 0.12, 0.11, 0.16, sx * 0.82, 1.3, -1.2, vanBody, false);
    // 尾灯：竖条 + 侧面包角
    addBox(van, 0.16, 0.5, 0.035, sx * 0.54, 1.05, 1.592, vanTailMat, false);
    addBox(van, 0.055, 0.34, 0.24, sx * 0.705, 1.05, 1.445, vanTailDimMat, false);
    addBox(van, 0.07, 0.12, 0.035, sx * 0.54, 1.335, 1.594, vanTailDimMat, false);
    // 前灯
    addBox(van, 0.26, 0.15, 0.035, sx * 0.48, 0.84, -1.592, vanHeadMat, false);
    // 轮子
    for (const wz of [-1.03, 1.03]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.19, 20), vanTrim);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(sx * 0.63, 0.3, wz);
      tire.castShadow = true;
      van.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.2, 16), vanChrome);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(sx * 0.64, 0.3, wz);
      van.add(hub);
      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.205, 12), vanTrim);
      hubCap.rotation.z = Math.PI / 2;
      hubCap.position.set(sx * 0.645, 0.3, wz);
      van.add(hubCap);
    }
  }
  addBox(van, 1.08, 0.42, 0.02, 0, 1.46, 1.588, vanGlass, false);
  addBox(van, 1.14, 0.44, 0.02, 0, 1.46, -1.588, vanGlass, false);
  addBox(van, 1.2, 0.045, 0.026, 0, 1.69, 1.59, vanBody, false);
  addBox(van, 1.2, 0.045, 0.026, 0, 1.23, 1.59, vanBody, false);
  addBox(van, 0.03, 0.42, 0.022, -0.18, 1.46, 1.596, vanBody, false);
  addBox(van, 1.52, 0.2, 0.12, 0, 0.46, 1.6, vanTrim);
  addBox(van, 1.52, 0.2, 0.12, 0, 0.46, -1.6, vanTrim);
  addBox(van, 0.38, 0.19, 0.022, 0, 0.69, 1.606, vanPlateMat, false);
  addBox(van, 0.2, 0.04, 0.028, 0, 0.82, 1.61, vanPlateLight, false);
  addBox(van, 0.07, 0.07, 0.03, 0.42, 0.67, 1.6, vanBody, false);
  addBox(van, 0.07, 0.07, 0.03, -0.42, 0.67, 1.6, vanBody, false);
  // roof rack
  addBox(van, 0.05, 0.06, 2.3, -0.52, 1.79, 0, vanChrome, false);
  addBox(van, 0.05, 0.06, 2.3, 0.52, 1.79, 0, vanChrome, false);
  addBox(van, 1.04, 0.05, 0.06, 0, 1.79, 0.7, vanChrome, false);
  addBox(van, 1.04, 0.05, 0.06, 0, 1.79, -0.7, vanChrome, false);
  // 白车牌字
  // 尾灯真实点光：挂在始终可见的 group 上，避免运行中改变灯光数量触发全场景材质重编译
  const vanLights = [];
  for (const sx of [-0.5, 0.5]) {
    const l = new THREE.PointLight('#ff2c14', 0, 15, 2);
    l.position.set(VAN_LANE_X + sx, 0.82, VAN_Z0 + 2.25);
    group.add(l);
    vanLights.push({ light: l, sx });
  }
  // 路面反射：整体红晕 + 两条更亮的尾灯拖影 + 中间第三刹车灯
  const redStreakMats = [];
  function addStreak(parent, color, w, l, x, y, z, opacity, extra = {}) {
    const mat = new THREE.MeshBasicMaterial({
      map: streakTex,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      ...extra,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(w, l, 1);
    m.position.set(x, y, z);
    m.renderOrder = 3;
    parent.add(m);
    return { mesh: m, mat, base: opacity };
  }
  const vanStreaks = [
    addStreak(van, new THREE.Color(1.0, 0.14, 0.08), 2.7, 8.6, 0, 0.052, 5.9, 0.34),
    addStreak(van, new THREE.Color(1.0, 0.22, 0.14), 0.56, 5.2, -0.54, 0.058, 4.15, 0.56),
    addStreak(van, new THREE.Color(1.0, 0.22, 0.14), 0.56, 5.2, 0.54, 0.058, 4.15, 0.56),
    addStreak(van, new THREE.Color(1.0, 0.4, 0.28), 0.32, 2.6, 0.0, 0.064, 3.0, 0.3),
  ];

  /* ================================================================== */
  /* 3) 光晕、湿路反光条、补水面 + 涟漪                                   */
  /* ================================================================== */
  const nightGlows = []; // Sprites / materials tied to k
  const streaks = []; // additive reflection streaks on ground
  const addGlowSprite = (color, x, y, z, sx, sy, opacity, parent = group) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z);
    s.scale.set(sx, sy, 1);
    parent.add(s);
    nightGlows.push({ mat, base: opacity, kind: 'sprite' });
    return s;
  };

  // 路灯暖色光晕（右侧步道 x≈1.99, y≈5.35）
  for (const l of LAYOUT.lamps) {
    addGlowSprite('#ffc184', 1.99, 5.35, l.z, 3.2, 3.2, 0.36);
    addGlowSprite('#ffd2a6', 1.99, 5.35, l.z, 1.1, 1.1, 0.62);
  }
  // 临江小吃部 & 晚风糖水招牌光晕
  const snackZ = SNACK_HOUSE.centerZ;
  const dessertZ = DESSERT_HOUSE.centerZ;
  addGlowSprite('#ffb060', LAYOUT.housesX + 0.45, 4.35, snackZ, 6.8, 2.6, 0.22);
  addGlowSprite('#8fe9df', LAYOUT.housesX + 0.45, 3.95, dessertZ + 0.4, 4.8, 2.0, 0.2);
  // 自动售货机冷白光晕（老街）
  addGlowSprite('#bfe9ff', -8.55, 1.55, -26.6, 1.8, 2.4, 0.22);
  // 起点木格栅壁灯的暖光
  addGlowSprite('#ffb066', LAYOUT.housesX + 0.33, 2.05, FZ0 + 0.7, 1.5, 1.5, 0.22);
  // 路灯光晕落在湿路上的长条倒影（靠近镜头的老街一段）
  const lampRefl = [];
  for (const l of LAYOUT.lamps) {
    if (l.z < -70 || l.z > 34) continue;
    const s = addStreak(group, new THREE.Color('#ffb165'), 1.3, 7.0, -0.15, 0.043, l.z - 0.8, 0.26);
    streaks.push(s);
    lampRefl.push(s);
  }
  // 临江小吃部 / 晚风糖水 / 晚风商店 在湿地面上的倒影
  streaks.push(addStreak(group, new THREE.Color('#ff9d55'), 2.0, 5.6, -8.55, 0.147, snackZ + 0.8, 0.24));
  streaks.push(addStreak(group, new THREE.Color('#8fe9df'), 1.8, 5.0, -8.55, 0.147, dessertZ + 0.8, 0.2));
  const signRefl = addStreak(group, new THREE.Color('#a9f5ee'), 1.45, 5.8, -9.06, 0.147, SIGN.z + 2.9, 0.42);
  const signReflCore = addStreak(group, new THREE.Color('#ffffff'), 0.66, 3.9, -9.06, 0.149, SIGN.z + 2.3, 0.26);
  streaks.push(signRefl, signReflCore);
  // 冷色天空在湿路上的大片微光（增加“整条路都是湿的”的感觉）
  const roadSheen = addStreak(group, new THREE.Color('#5676b6'), 7.4, 44, -3.7, 0.04, -8, 0.085);
  streaks.push(roadSheen);

  // 额外补水面（老街 + 左侧人行道）
  const puddleMat = new THREE.MeshStandardMaterial({
    color: '#0a1628',
    roughness: 0.02,
    metalness: 0.8,
    transparent: true,
    opacity: 0,
    envMapIntensity: 2.8,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const extraPuddleGeo = new THREE.CircleGeometry(1, 30);
  const extraPuddleDefs = [
    [-8.98, 9.7, 0.62, 0.86, 0.1385],
    [-8.55, 6.2, 0.52, 0.74, 0.1385],
    [-9.0, -2.2, 0.6, 0.95, 0.1385],
    [-8.6, -9.8, 0.55, 0.8, 0.1385],
    [-6.5, 5.4, 1.25, 1.9, 0.031],
    [-3.0, 10.4, 1.3, 1.7, 0.031],
    [-6.9, -6.8, 1.45, 2.2, 0.031],
    [-2.6, -17.5, 1.3, 2.0, 0.031],
    [-5.4, 15.2, 1.2, 1.8, 0.031],
  ];
  const extraPuddles = [];
  for (const [x, z, sx, sz, y] of extraPuddleDefs) {
    const m = new THREE.Mesh(extraPuddleGeo, puddleMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.scale.set(sx, sz, 1);
    m.renderOrder = 2;
    m.visible = false;
    group.add(m);
    extraPuddles.push(m);
  }

  // 雨滴涟漪：16 个扩散的圆环
  const ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
  const rings = [];
  const ringDefs = [];
  for (let i = 0; i < 10; i++) {
    // 左侧人行道
    ringDefs.push({
      x: rng.range(-8.55, -9.5),
      z: rng.range(-9.5, 14.2),
      y: 0.1435,
      maxR: rng.range(0.13, 0.24),
      rate: rng.range(0.75, 1.25),
      phase: rng(),
    });
  }
  for (let i = 0; i < 10; i++) {
    // 车道
    ringDefs.push({
      x: rng.range(-7.6, -1.2),
      z: rng.range(-22, 16.5),
      y: 0.047,
      maxR: rng.range(0.22, 0.42),
      rate: rng.range(0.6, 1.1),
      phase: rng(),
    });
  }
  const ringBaseMat = new THREE.MeshBasicMaterial({
    color: '#c8ddff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  for (const d of ringDefs) {
    const mat = ringBaseMat.clone();
    const m = new THREE.Mesh(ringGeo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(d.x, d.y, d.z);
    m.visible = false;
    m.renderOrder = 4;
    group.add(m);
    rings.push({ mesh: m, mat, ...d });
  }

  // 一个跟车尾巴的红色小光晕（增强尾灯在雨雾里的光晕）
  const tailGlow = addGlowSprite('#ff2e18', 0, 1.02, 1.78, 2.4, 1.9, 0.26, van);

  /* ================================================================== */
  /* 4) 撑伞 POV：相机挂载的伞面 + 伞骨 + 水珠                            */
  /* ================================================================== */
  const umbrella = new THREE.Group();
  umbrella.name = 'rain-night-umbrella';
  camera.add(umbrella);
  const UMB_POS = { y: 0.315, z: -0.09 };
  umbrella.position.set(0, UMB_POS.y, UMB_POS.z);
  umbrella.visible = false;

  const UMB_R = 0.68;
  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#0c1019',
    roughness: 0.34,
    metalness: 0.18,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#0a1526'),
    emissiveIntensity: 0.55,
    envMapIntensity: 0.5,
  });
  const canopyGeo = new THREE.SphereGeometry(UMB_R, 56, 18, 0, Math.PI * 2, 0, Math.PI * 0.5);
  canopyGeo.scale(1, 0.5, 1);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  // 伞尖
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.11, 8), new THREE.MeshStandardMaterial({ color: '#1a1e26', roughness: 0.35, metalness: 0.8 }));
  tip.position.y = UMB_R * 0.5 + 0.05;
  umbrella.add(canopy, tip);

  const umbMetal = new THREE.MeshStandardMaterial({ color: '#2a2f3a', roughness: 0.36, metalness: 0.8 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(UMB_R, 0.0048, 6, 72), umbMetal);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.002;
  umbrella.add(rim);
  const apex = new THREE.Vector3(0, UMB_R * 0.5, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.15;
    const p = new THREE.Vector3(Math.cos(a) * UMB_R, 0.004, Math.sin(a) * UMB_R);
    addRod(umbrella, apex, p, 0.0028, umbMetal, 5);
  }
  // 伞杆与握把（在视野下方，基本看不见，但保留结构）
  addRod(umbrella, new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, -0.95, 0.18), 0.006, umbMetal, 8);

  // 伞面上的水珠（Points，被泛光点亮成小亮点）
  const dropCount = 170;
  const dropPos = new Float32Array(dropCount * 3);
  for (let i = 0; i < dropCount; i++) {
    const phi = rng.range(0, Math.PI * 2);
    const theta = Math.acos(rng.range(0.08, 0.96)); // 从伞顶到伞沿
    const r = UMB_R * 0.985;
    const sx = Math.sin(theta);
    dropPos[i * 3] = Math.cos(phi) * sx * r;
    dropPos[i * 3 + 1] = Math.cos(theta) * r * 0.5 - 0.007;
    dropPos[i * 3 + 2] = Math.sin(phi) * sx * r;
  }
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  const dropMat = new THREE.PointsMaterial({
    map: dotTex,
    color: '#d7e8ff',
    size: 0.017,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  dropMat.color.setRGB(1.25, 1.45, 1.85);
  const drops = new THREE.Points(dropGeo, dropMat);
  drops.renderOrder = 8;
  umbrella.add(drops);

  // 三间新夜店门脸 + 纸灯笼 + 花店 / 书局门口小物（rainNightDetail.js）
  const detail = buildRainNightDetail({ root: group, addGlowSprite, addStreak, streaks, glowTex });

  /* ================================================================== */
  /* 5) update                                                          */
  /* ================================================================== */
  let vanZ = VAN_Z0;
  let umbK = 0; // 伞出现的平滑值

  function update(dt, t, k, ctx = {}) {
    const rn = clamp(k, 0, 1);
    const { indoor = false, hideUmbrella = false, moving = 0, stepPhase = 0 } = ctx;

    // ---- 环境与天气观感：深蓝夜空、湿冷雾、夜蓝环境光 ----
    const su = world.sky && world.sky.material && world.sky.material.uniforms;
    if (su) {
      if (su.uNight) su.uNight.value = Math.max(su.uNight.value, rn * 0.985);
      // 阴云保留约三成：天空是深蓝夜雨，而不是被压成灰紫
      if (su.uDim) su.uDim.value = lerp(su.uDim.value, 0.3, rn);
      if (su.uCover) su.uCover.value = Math.max(su.uCover.value, rn * 0.9);
      if (su.uRainNight) su.uRainNight.value = rn;
      // 把黄昏的粉紫地平线 / 暖色霞光换成雨夜城市余光，避免低空和云底泛粉
      if (skyBase) {
        if (su.uLow && skyBase.low) su.uLow.value.copy(skyBase.low).lerp(NIGHT_SKY_LOW, rn);
        if (su.uHorizon && skyBase.horizon) su.uHorizon.value.copy(skyBase.horizon).lerp(NIGHT_SKY_HORIZON, rn);
        if (su.uWarm && skyBase.warm) su.uWarm.value.copy(skyBase.warm).lerp(NIGHT_SKY_WARM, rn);
      }
    }
    if (scene.fog) {
      scene.fog.color.copy(base.fogColor).lerp(NIGHT_FOG, rn * 0.985);
      // weather/nightsky 已经把密度调高，这里只在雨夜时进一步收到深蓝夜雾
      scene.fog.density = lerp(scene.fog.density, 0.0125, rn);
    }
    if (wu0 && base.water) {
      if (wu0.uHaze && base.water.haze) wu0.uHaze.value.copy(base.water.haze).lerp(NIGHT_WATER_HAZE, rn * 0.97);
      if (wu0.uFogDensity) wu0.uFogDensity.value = lerp(wu0.uFogDensity.value, 0.017, rn);
      if (wu0.uTint && base.water.tint) wu0.uTint.value.copy(base.water.tint).lerp(NIGHT_TINT, rn);
      if (wu0.uWarm && base.water.warm) wu0.uWarm.value.copy(base.water.warm).lerp(NIGHT_WARM, rn);
      if (wu0.uDeep && base.water.deep) wu0.uDeep.value.copy(base.water.deep).lerp(NIGHT_DEEP, rn * 0.85);
      if (wu0.uNear && base.water.near) wu0.uNear.value.copy(base.water.near).lerp(NIGHT_NEAR, rn * 0.85);
    }
    if (rn > 0.001) {
      world.sun.intensity *= 1 - 0.55 * rn;
      world.hemi.intensity *= 1 - 0.22 * rn;
      world.hemi.color.copy(base.hemiSky).lerp(NIGHT_HEMI_SKY, rn);
      world.hemi.groundColor.copy(base.hemiGround).lerp(NIGHT_HEMI_GROUND, rn);
      world.fill.intensity *= 1 - 0.5 * rn;
      world.fill.color.copy(base.fillColor).lerp(NIGHT_FILL, rn);
      scene.environmentIntensity *= 1 - 0.2 * rn;
    }
    // ---- 湿地面 ----
    applyWet(rn);

    // 远山剪影：粉紫 → 深蓝灰
    if (hills.length) {
      for (const h of hills) {
        const arr = h.attr.array;
        const bb = h.base;
        for (let i = 0; i < arr.length; i += 3) {
          const lum = bb[i] * 0.2126 + bb[i + 1] * 0.7152 + bb[i + 2] * 0.0722;
          arr[i] = bb[i] + (bb[i] * 0.1 + lum * 0.045 + 0.004 - bb[i]) * rn;
          arr[i + 1] = bb[i + 1] + (bb[i + 1] * 0.14 + lum * 0.06 + 0.006 - bb[i + 1]) * rn;
          arr[i + 2] = bb[i + 2] + (bb[i + 2] * 0.22 + lum * 0.1 + 0.012 - bb[i + 2]) * rn;
        }
        h.attr.needsUpdate = true;
      }
    }

    // ---- 灯箱 / 店铺 / 光晕 / 倒影 ----
    const s = lerp(0.62, 0.72, rn);
    signFaceMat.color.setRGB(s, s, s * 1.04);
    signGlowMat.opacity = rn * 0.3 * (0.92 + 0.08 * Math.sin(t * 1.7));
    signLight.intensity = 1.4 * rn;
    shopLight.intensity = 1.7 * rn;
    shopMat.emissiveIntensity = lerp(0.3, 0.86, rn) * (0.985 + 0.015 * Math.sin(t * 2.1));
    fenceWarmMat.emissiveIntensity = lerp(0.03, 0.4, rn);
    wallLampMat.color.setRGB(lerp(0.16, 1.42, rn), lerp(0.14, 0.74, rn), lerp(0.12, 0.34, rn));
    bladeMat.emissiveIntensity = lerp(0.5, 0.8, rn);

    for (const g of nightGlows) {
      if (g.kind === 'sprite') {
        g.mat.opacity = g.base * rn * (0.9 + 0.1 * Math.sin(t * 2.1 + g.mat.id * 0.7));
      }
    }
    detail.update(dt, t, rn);
    // 路面反光条随水面碎光轻微呼吸
    for (let i = 0; i < streaks.length; i++) {
      const st = streaks[i];
      const breathe = 0.86 + 0.1 * Math.sin(t * (0.7 + (i % 4) * 0.17) + i * 1.3) + 0.04 * Math.sin(t * 3.1 + i);
      st.mat.opacity = st.base * rn * breathe;
    }
    // 招牌倒影也随水波轻微伸缩
    signReflCore.mesh.scale.x = 0.66 * (0.92 + 0.08 * Math.sin(t * 1.9));
    signRefl.mesh.scale.x = 1.45 * (0.95 + 0.05 * Math.sin(t * 1.3 + 0.7));

    // ---- 补水面与涟漪 ----
    puddleMat.opacity = 0.6 * smoothstep(0, 0.5, rn);
    for (const p of extraPuddles) p.visible = rn > 0.02;
    for (const r of rings) {
      const c = (t * r.rate + r.phase) % 1;
      const life = Math.pow(1 - c, 1.7);
      const rad = r.maxR * (0.1 + c * 0.95);
      r.mesh.visible = rn > 0.02 && life > 0.02;
      if (r.mesh.visible) {
        r.mesh.scale.set(rad, rad, 1);
        r.mat.opacity = life * 0.36 * rn;
      }
    }

    // ---- Kei van ----
    vanZ -= dt * VAN_SPEED;
    if (vanZ < -134) vanZ = VAN_ZRESET;
    for (const vl of vanLights) {
      if (!(rn > 0.02)) vl.light.intensity = 0;
    }
    van.visible = rn > 0.02;
    if (van.visible) {
      van.position.set(VAN_LANE_X, 0.0 + 0.006 * Math.sin(t * 17.0), vanZ);
      const flick = 0.94 + 0.06 * Math.sin(t * 23.0) * Math.sin(t * 3.1 + 1.0);
      vanTailMat.color.setRGB(3.0 * flick, 0.2 * flick, 0.1 * flick);
      for (const vl of vanLights) {
        vl.light.intensity = 6.0 * rn * (0.92 + 0.08 * flick);
        vl.light.position.set(VAN_LANE_X + vl.sx, 0.82, vanZ + 2.25);
      }
      for (let i = 0; i < vanStreaks.length; i++) {
        const st = vanStreaks[i];
        st.mat.opacity = st.base * rn * (0.86 + 0.14 * Math.sin(t * 7.5 + i * 1.9) * Math.sin(t * 2.3 + i));
      }
      const tg = tailGlow.material;
      tg.opacity = 0.26 * rn * (0.9 + 0.1 * flick);
      tailGlow.scale.set(2.4 + 0.12 * Math.sin(t * 8.1), 1.9, 1);
    }

    // ---- 撑伞 POV ----
    const wantUmb = rn > 0.35 && !indoor && !hideUmbrella ? 1 : 0;
    umbK += (wantUmb - umbK) * (1 - Math.exp(-dt * 4.2));
    if (umbK < 0.01) umbK = 0;
    umbrella.visible = umbK > 0.01;
    if (umbrella.visible) {
      const bob = moving ? Math.sin(stepPhase * Math.PI * 2) * 0.008 : 0;
      const sway = Math.sin(t * 1.25) * 0.018 + Math.sin(t * 2.6 + 1.1) * 0.007;
      umbrella.position.set(sway * 0.7, lerp(UMB_POS.y + 0.55, UMB_POS.y, smoothstep(0, 1, umbK)) + bob, UMB_POS.z);
      umbrella.rotation.set(0.045 + Math.sin(t * 1.7) * 0.008, 0, -0.035 + sway);
      umbrella.scale.setScalar(lerp(0.82, 1.0, umbK));
      // 水珠越多越亮，随雨滴轻轻闪
      dropMat.opacity = (0.65 + 0.25 * Math.sin(t * 3.1)) * umbK;
      dropMat.size = 0.017;
    }
  }

  function snap() {
    // 给「雨夜漫步」按钮用：立即把材质、环境切到雨夜，不等平滑
    applyWet(1);
  }

  /** 每次打开雨夜模式都让小货车从起点身后重新驶过（到灯箱前刚好经过镜头右侧）。 */
  function resetVan(z = VAN_Z0) {
    vanZ = z;
  }

  function info() {
    return {
      vanZ: Math.round(vanZ * 10) / 10,
      vanVisible: van.visible,
      sign: { x: SIGN.x, y: SIGN.y, z: SIGN.z, text: 'WANFENG 晚风商店 · 24H' },
      umbrella: umbrella.visible,
      umbrellaK: Math.round(umbK * 100) / 100,
      start: RAIN_NIGHT_START,
      detail: detail.info(),
    };
  }

  // 初始：白天/黄昏时把额外发光层归零
  applyWet(0);
  for (const st of streaks) st.mat.opacity = 0;
  for (const g of nightGlows) g.mat.opacity = 0;
  for (const st of vanStreaks) st.mat.opacity = 0;
  tailGlow.material.opacity = 0;
  van.visible = false;
  signGlowMat.opacity = 0;

  return { group, landmark, van, umbrella, update, snap, resetVan, info };
}
