/**
 * 晚风路 · 行人 / 烟火气
 * ------------------------------------------------------------------
 * 纯氛围向的开放世界行人系统：不接任务、不做玩法，只让街上有人。
 *   - 20 位步行者沿旧城步道、南岸步道与星河湾栈桥三条环线散步，
 *     会在看江、拍照、看手机的点位停一会儿；
 *   - 27 位驻留者：长椅小坐、店门口张望、栈桥边垂钓/凭栏、摩天轮下排队、街角闲聊。
 * 渲染用一组 InstancedMesh（身体部件各一个 draw call），每帧只更新实例矩阵，
 * 颜色 / 体型 / 发型 / 配件按人实例化；步行用程序化步态（不依赖骨骼动画）。
 * 寻路用路点 + 局部避让 + 碰撞兜底；停下/起步/坐下/抬手都用阻尼过渡。
 */
import * as THREE from 'three';
import { makeRng, TAU, clamp, lerp, smoothstep, damp, mergeGeometries } from './utils.js';
import { LAYOUT, groundHeight } from './layout.js';

const HIP_Y = 0.91;
const SEAT_TOP = 0.476; // 长椅木条顶面到地面的高度
const THIGH_R = 0.076;
const SHOULDER_Y = 0.45;
const HEAD_Y = 0.57;
const UPPER_ARM = 0.28;
const LOWER_ARM = 0.26;
const UPPER_LEG = 0.42;
const LOWER_LEG = 0.40;
const FISH_WATER_Y = -0.7;

const SKINS = ['#f2c9a8', '#e8b690', '#d69a72', '#bb7d57', '#9a6547', '#f5d4ba'];
const HAIRS = ['#22191b', '#34231f', '#4a2e22', '#1b1a22', '#6a4932', '#8f7058', '#b9ada4'];
const TOPS = ['#d9776a', '#e3aa62', '#6f9fb5', '#7e9c7c', '#a987bd', '#e8d9c4', '#4f5f7d', '#c95d5d', '#8b6f59', '#3e6f6a', '#d8a2b1', '#f1e4cc', '#5c7091', '#a5b6d0', '#c88f5a', '#7a5c79', '#e6dccd', '#4a4e66', '#b5533f', '#8c9c6a'];
const PANTS = ['#2f3448', '#3a3e52', '#4a3a34', '#2a2a32', '#594a3d', '#3c4955', '#6a5a4a', '#202530', '#7e776e', '#40364a'];
const SHOES = ['#e8e2da', '#1c1a20', '#5a3c2c', '#8a2f2f', '#3a3a44', '#c9b8a0', '#2f4a5a'];
const BAGS = ['#6b3f2a', '#2f4a5a', '#b88a4a', '#7a2f3a', '#3d5a3a', '#d9c6a8'];
const HATS = ['#c9b48a', '#3a4a5a', '#7a3a34', '#e6d7c4', '#2f3b3a', '#b88a4a'];
// 行人雨伞的伞面配色：深蓝 / 黑 / 酒红 / 米白 / 墨绿 / 芥末黄 / 透明灰 / 雾粉 / 天蓝……
const UMBRELLAS = [
  '#1c2740', '#101218', '#7a2f3a', '#c9b48a', '#2f5d62', '#d9a441', '#d8e1e8',
  '#6e4766', '#3f4658', '#b5483a', '#4f7f5a', '#dfb7c2', '#ece8df', '#355c8a',
  '#6d4c41', '#e07a5f', '#24384a', '#f0e6d2', '#7f8fa6', '#8c2f39',
];

/* ------------------------------------------------------------------ */
/* geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function capsule(total, r, radial = 8) {
  return new THREE.CapsuleGeometry(r, Math.max(0.02, total - 2 * r), 4, radial);
}

function mergeParts(parts) {
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

function buildGeometry() {
  // torso: pivot at hip, spans y -0.02 .. 0.58
  const torso = capsule(0.6, 0.16, 10);
  torso.translate(0, 0.28, 0);
  torso.scale(1.16, 1, 0.74);

  // A-line 裙摆 / 长外套下摆
  const skirt = new THREE.CylinderGeometry(0.175, 0.27, 0.4, 12, 1, true);
  skirt.translate(0, -0.14, 0);
  skirt.scale(1, 1, 0.82);

  // head: pivot at neck, face toward +Z
  const headBall = new THREE.SphereGeometry(0.115, 12, 10);
  headBall.scale(0.92, 1.08, 0.98);
  headBall.translate(0, 0.09, 0.005);
  const nose = new THREE.SphereGeometry(0.03, 8, 6);
  nose.scale(0.72, 0.82, 1.0);
  nose.translate(0, 0.078, 0.112);
  const earL = new THREE.SphereGeometry(0.032, 8, 6);
  earL.scale(0.55, 1, 0.8);
  earL.translate(0.102, 0.09, 0.0);
  const earR = earL.clone();
  earR.translate(-0.204, 0, 0);
  const head = mergeParts([headBall, nose, earL, earR]);

  // hair cap + back volume
  const cap = new THREE.SphereGeometry(0.124, 12, 8, 0, TAU, 0, Math.PI * 0.5);
  cap.scale(0.98, 1.06, 1.02);
  cap.translate(0, 0.1, -0.006);
  const back = new THREE.SphereGeometry(0.118, 10, 8);
  back.scale(0.96, 0.98, 0.72);
  back.translate(0, 0.07, -0.04);
  const hair = mergeParts([cap, back]);

  // optional long hair / ponytail volume (behind the head)
  const hairExtra = capsule(0.34, 0.08, 8);
  hairExtra.translate(0, -0.06, -0.105);

  // baseball cap
  const capDome = new THREE.SphereGeometry(0.128, 12, 6, 0, TAU, 0, Math.PI * 0.42);
  capDome.scale(1.0, 0.82, 1.05);
  capDome.translate(0, 0.112, 0);
  const brim = new THREE.SphereGeometry(1, 12, 6);
  brim.scale(0.112, 0.014, 0.09);
  brim.translate(0, 0.108, 0.148);
  const hat = mergeParts([capDome, brim]);

  // limbs (pivot at the top joint, geometry hangs down -Y)
  const armUpper = capsule(UPPER_ARM, 0.052, 8);
  armUpper.translate(0, -UPPER_ARM / 2, 0);
  const armLower = capsule(LOWER_ARM, 0.045, 8);
  armLower.translate(0, -LOWER_ARM / 2, 0);
  const hand = new THREE.SphereGeometry(0.048, 8, 6);
  hand.translate(0, -0.015, 0);
  const legUpper = capsule(UPPER_LEG, 0.076, 8);
  legUpper.translate(0, -UPPER_LEG / 2, 0);
  const legLower = capsule(LOWER_LEG, 0.06, 8);
  legLower.translate(0, -LOWER_LEG / 2, 0);
  const shoe = new THREE.CapsuleGeometry(0.045, 0.16, 3, 8);
  shoe.rotateX(Math.PI / 2);
  shoe.scale(1.05, 0.82, 1);
  shoe.translate(0, -0.045, 0.055);

  // cross-body tote bag + strap (relative to torso)
  const pouch = new THREE.SphereGeometry(1, 10, 8);
  pouch.scale(0.1, 0.135, 0.048);
  pouch.translate(0.235, -0.035, 0.035);
  const strap = new THREE.BoxGeometry(0.028, 0.52, 0.018);
  strap.rotateZ(0.82);
  strap.translate(0.035, 0.3, 0.126);
  const bag = mergeParts([pouch, strap]);

  // fishing rod + line
  const rod = new THREE.CylinderGeometry(0.012, 0.028, 2.6, 6);
  rod.translate(0, 1.3, 0);
  const line = new THREE.CylinderGeometry(0.006, 0.006, 1, 4);
  line.translate(0, -0.5, 0);

  // phone (portrait slab, screen normal ±Z)
  const phone = new THREE.BoxGeometry(0.075, 0.142, 0.012);

  return { torso, skirt, head, hair, hairExtra, hat, armUpper, armLower, hand, legUpper, legLower, shoe, bag, rod, line, phone };
}

/** 行人雨伞：伞面（浅锥形、12 片分片明暗，随实例颜色换色）+ 伞杆/伞尖/握把（细圆柱）。 */
function buildUmbrellaGeometry() {
  const canopy = new THREE.ConeGeometry(0.58, 0.24, 12, 2, true);
  canopy.translate(0, 1.05, 0); // 伞沿 y≈0.93，伞顶 y≈1.17（单位：握把在原点，举在胸前时伞面高过头顶）

  const shaft = new THREE.CylinderGeometry(0.008, 0.008, 1.09, 5);
  shaft.translate(0, 0.56, 0);
  const ferrule = new THREE.ConeGeometry(0.016, 0.1, 6);
  ferrule.translate(0, 1.195, 0);
  const grip = new THREE.CylinderGeometry(0.02, 0.02, 0.13, 6);
  grip.translate(0, 0.02, 0);
  return { canopy, shaft: mergeParts([shaft, ferrule, grip]) };
}

/** 小狗（柯基 / 柴犬体型）：一个 group + 四条可摆动的腿 + 会摇的尾巴 + 可低头的脑袋。 */
function buildDog(def) {
  const g = new THREE.Group();
  g.name = 'crowd-dog';
  const matBody = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.88, metalness: 0 });
  const matAccent = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.8, metalness: 0 });
  const matDark = new THREE.MeshStandardMaterial({ color: '#17151a', roughness: 0.55, metalness: 0.1 });
  const matCollar = new THREE.MeshStandardMaterial({ color: def.collar || '#b5483a', roughness: 0.6, metalness: 0.1 });

  const bodyGeo = capsule(0.46, 0.105, 8);
  bodyGeo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, matBody);
  body.position.set(0, 0.36, 0);
  body.scale.set(1.02, 1.0, 1.0);
  g.add(body);

  // 胸口/脖子
  const chest = new THREE.Mesh(capsule(0.24, 0.1, 8), matAccent);
  chest.position.set(0, 0.42, 0.2);
  chest.rotation.x = 0.5;
  chest.scale.set(0.96, 1, 1.0);
  g.add(chest);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.016, 6, 14), matCollar);
  collar.position.set(0, 0.46, 0.25);
  collar.rotation.x = 0.38;
  g.add(collar);

  // 头（组内可低头嗅地）
  const head = new THREE.Group();
  head.position.set(0, 0.51, 0.31);
  g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), matBody);
  skull.scale.set(1.0, 0.95, 1.05);
  head.add(skull);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), matAccent);
  snout.scale.set(0.78, 0.62, 1.05);
  snout.position.set(0, -0.022, 0.095);
  head.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), matDark);
  nose.position.set(0, -0.012, 0.176);
  head.add(nose);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.115, 4), def.earColor ? matAccent : matBody);
    ear.position.set(sx * 0.062, 0.085, -0.012);
    ear.rotation.z = -sx * 0.24;
    ear.rotation.x = -0.1;
    head.add(ear);
  }

  // 四条腿（枢轴在腿根，绕 X 摆动）
  const legGeo = capsule(0.24, 0.034, 6);
  legGeo.translate(0, -0.12, 0);
  const legs = [];
  for (const [lx, lz] of [[0.072, 0.17], [-0.072, 0.17], [0.072, -0.17], [-0.072, -0.17]]) {
    const leg = new THREE.Mesh(legGeo, matBody);
    leg.position.set(lx, 0.27, lz);
    g.add(leg);
    legs.push(leg);
  }

  // 尾巴（枢轴在尾根，向上翘）
  const tailGeo = capsule(0.22, 0.036, 6);
  tailGeo.translate(0, 0.1, 0);
  const tail = new THREE.Mesh(tailGeo, def.tailAccent ? matAccent : matBody);
  tail.position.set(0, 0.43, -0.225);
  tail.rotation.x = -0.85;
  g.add(tail);

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  g.scale.setScalar(def.scale || 1);
  return { group: g, legs, tail, head };
}

/* ------------------------------------------------------------------ */
/* routes & spots                                                      */
/* ------------------------------------------------------------------ */

/** 旧城江畔步道：去程走靠车道一侧（x=2.35），回程走靠江一侧（x=6.15）。 */
const OLD_LOOP = [
  { x: 2.35, z: 15.2 },
  { x: 2.35, z: 7.5, stop: { type: 'look', dur: [5, 10], face: 1.32 } },
  { x: 2.35, z: -8.5, stop: { type: 'photo', dur: [6, 11], face: 1.55 } },
  { x: 2.35, z: -25.0 },
  { x: 2.35, z: -41.0 },
  { x: 2.35, z: -56.0, stop: { type: 'look', dur: [6, 12], face: 1.5 } },
  { x: 2.35, z: -72.0 },
  { x: 2.35, z: -88.0 },
  { x: 2.35, z: -104.0, stop: { type: 'photo', dur: [6, 11], face: 1.6 } },
  { x: 2.35, z: -118.0 },
  { x: 2.35, z: -123.4 },
  { x: 6.15, z: -123.4 },
  { x: 6.15, z: -110.0 },
  { x: 6.15, z: -92.0, stop: { type: 'phone', dur: [5, 9], face: 1.2 } },
  { x: 6.15, z: -74.0 },
  { x: 6.15, z: -56.0 },
  { x: 6.15, z: -38.0, stop: { type: 'photo', dur: [6, 11], face: 1.57 } },
  { x: 6.15, z: -20.0 },
  { x: 6.15, z: -2.0 },
  { x: 6.15, z: 10.0, stop: { type: 'look', dur: [5, 10], face: 1.42 } },
  { x: 6.15, z: 15.2 },
];

/** 南岸步道：四间小店门口来回，去程靠车道、回程靠江。 */
const SOUTH_LOOP = [
  { x: 2.35, z: -145.2 },
  { x: 2.35, z: -155.5, stop: { type: 'look', dur: [5, 10], face: 1.5 } },
  { x: 2.35, z: -166.0 },
  { x: 2.35, z: -178.0, stop: { type: 'photo', dur: [6, 11], face: 1.57 } },
  { x: 2.35, z: -194.0 },
  { x: 2.35, z: -205.0, stop: { type: 'look', dur: [5, 11], face: 1.5 } },
  { x: 2.35, z: -216.0 },
  { x: 2.35, z: -228.6 },
  { x: 6.15, z: -228.6 },
  { x: 6.15, z: -220.0 },
  { x: 6.15, z: -206.0, stop: { type: 'photo', dur: [6, 11], face: 1.5 } },
  { x: 6.15, z: -190.0 },
  { x: 6.15, z: -174.0 },
  { x: 6.15, z: -158.0, stop: { type: 'look', dur: [5, 10], face: 1.45 } },
  { x: 6.15, z: -145.2 },
];

/** 星河湾栈桥：绕摩天轮与栈桥外圈散步。 */
const PIER_LOOP = [
  { x: 9.55, z: -166.4 },
  { x: 16.0, z: -166.9, stop: { type: 'look', dur: [5, 11], face: 2.3 } },
  { x: 24.0, z: -166.9, stop: { type: 'photo', dur: [6, 11], face: 2.3 } },
  { x: 32.0, z: -166.9 },
  { x: 38.6, z: -167.6 },
  { x: 40.25, z: -172.5 },
  { x: 40.25, z: -179.0 },
  { x: 40.25, z: -186.0, stop: { type: 'look', dur: [5, 10], face: 1.45 } },
  { x: 40.25, z: -194.0 },
  { x: 40.25, z: -202.0 },
  { x: 40.25, z: -210.0, stop: { type: 'photo', dur: [6, 11], face: 1.5 } },
  { x: 40.25, z: -218.0 },
  { x: 39.3, z: -223.0 },
  { x: 36.8, z: -225.7 },
  { x: 31.0, z: -225.7 },
  { x: 25.0, z: -225.7, stop: { type: 'look', dur: [5, 11], face: Math.PI } },
  { x: 19.0, z: -225.7 },
  { x: 14.0, z: -224.9 },
  { x: 9.85, z: -222.8 },
  { x: 9.3, z: -218.0 },
  { x: 9.55, z: -208.0 },
  { x: 9.55, z: -198.0 },
  { x: 9.55, z: -188.0, stop: { type: 'look', dur: [5, 10], face: 1.57 } },
  { x: 9.55, z: -178.0 },
  { x: 9.55, z: -170.5 },
];

/* ------------------------------------------------------------------ */
/* outfit + people                                                     */
/* ------------------------------------------------------------------ */

function makeOutfit(rng, { hatChance = 0.18, bagChance = 0.55, elder = false } = {}) {
  const female = rng.chance(0.52);
  const skin = rng.pick(SKINS);
  const hair = elder ? rng.pick(['#b9ada4', '#9a948e', '#d0c6ba']) : rng.pick(HAIRS);
  const top = rng.pick(TOPS);
  const pants = rng.pick(PANTS);
  const shoes = rng.pick(SHOES);
  const shortSleeves = rng.chance(0.46);
  const skirt = female && rng.chance(0.42);
  const tights = skirt && rng.chance(0.35);
  const legColor = skirt ? (tights ? '#2a2630' : skin) : pants;
  let hairStyle = 'short';
  if (female) hairStyle = rng.chance(0.46) ? 'long' : rng.chance(0.3) ? 'pony' : 'short';
  else if (rng.chance(0.12)) hairStyle = 'pony';
  const hat = rng.chance(hatChance) ? rng.pick(HATS) : null;
  return {
    female,
    skin,
    hair,
    top,
    pants,
    shoes,
    shortSleeves,
    skirt,
    legUpperColor: legColor,
    legLowerColor: legColor,
    armUpperColor: shortSleeves ? skin : top,
    armLowerColor: skin,
    hairStyle,
    hat,
    bag: rng.chance(bagChance) ? rng.pick(BAGS) : null,
  };
}

function makePerson(rng, id, kind, x, z, yaw, opts = {}) {
  const kid = kind === 'kid';
  const outfit = makeOutfit(rng, {
    hatChance: kind === 'fisher' ? 0.6 : 0.18,
    bagChance: kind === 'walker' ? 0.5 : 0.32,
    elder: !!opts.elder,
  });
  if (kind === 'fisher' && !outfit.hat) outfit.hat = rng.pick(HATS);
  if (opts.outfit) Object.assign(outfit, opts.outfit);
  const scale = kid ? rng.range(0.7, 0.78) : rng.range(0.93, 1.06);
  const p = {
    id,
    kind,
    kid,
    x,
    z,
    y: groundHeight(x, z),
    yaw,
    targetYaw: yaw,
    face: yaw,
    scale,
    headScale: kid ? 1.12 : rng.range(0.95, 1.04),
    torsoW: rng.range(0.92, 1.08) * (kid ? 0.96 : 1),
    outfit,
    state: opts.state || 'idle',
    stateT: 0,
    stateDur: opts.stateDur || 0,
    sitStyle: opts.sitStyle || 'lap',
    gestureSide: opts.gestureSide || 1,
    route: null,
    routeName: '',
    target: 0,
    loopCount: 0,
    baseSpeed: 1.05,
    curSpeed: 0,
    gait: rng() * TAU,
    stuckT: 0,
    seed: rng() * 10,
    rng,
    // smoothed pose
    pelvisY: HIP_Y,
    torsoPitch: 0,
    torsoYaw: 0,
    torsoRoll: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    armLUx: 0,
    armLUz: 0.1,
    armLElbow: -0.2,
    armRUx: 0,
    armRUz: 0.1,
    armRElbow: -0.2,
    thighLX: kind === 'sit' ? -1.48 : 0,
    kneeLX: kind === 'sit' ? 1.46 : 0.03,
    shoeLX: 0,
    thighRX: kind === 'sit' ? -1.42 : 0,
    kneeRX: kind === 'sit' ? 1.40 : 0.03,
    shoeRX: 0,
    phoneMode: null,
    phoneK: 0,
    // 雨伞：umbSlot 对应实例化雨伞网格的下标（-1 = 没有伞 / 不撑伞的角色）
    umbSlot: -1,
    umbEnabled: false,
    umbK: 0,
    umbColor: '#1c2740',
    umbScale: 1,
    umbLean: 0,
    umbM: new THREE.Matrix4(),
    // 遛狗：p.dogDef 由遛狗人定义，p.dog 在创建后挂上运行时状态
    dogDef: null,
    dog: null,
    // matrices (reused each frame)
    rootM: new THREE.Matrix4(),
    pelvisM: new THREE.Matrix4(),
    torsoM: new THREE.Matrix4(),
    headM: new THREE.Matrix4(),
    hairExtraL: new THREE.Matrix4(),
    armLUM: new THREE.Matrix4(),
    armLLM: new THREE.Matrix4(),
    handLM: new THREE.Matrix4(),
    armRUM: new THREE.Matrix4(),
    armRLM: new THREE.Matrix4(),
    handRM: new THREE.Matrix4(),
    legLUM: new THREE.Matrix4(),
    legLLM: new THREE.Matrix4(),
    shoeLM: new THREE.Matrix4(),
    legRUM: new THREE.Matrix4(),
    legRLM: new THREE.Matrix4(),
    shoeRM: new THREE.Matrix4(),
    rodM: new THREE.Matrix4(),
    phoneM: new THREE.Matrix4(),
  };
  if (outfit.hairStyle === 'long') p.hairExtraL.compose(new THREE.Vector3(0, 0.01, 0), new THREE.Quaternion(), new THREE.Vector3(1.1, 1.25, 0.85));
  else if (outfit.hairStyle === 'pony') p.hairExtraL.compose(new THREE.Vector3(0, 0.075, 0.01), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0, 0)), new THREE.Vector3(0.52, 0.72, 0.52));
  return p;
}

function hash01(n) {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function wrapAngle(a) {
  return ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

/** 把步行者放到环线某个弧长位置，并指向下一个路点。 */
function placeOnRoute(p, route, startDist) {
  const n = route.length;
  let remaining = ((startDist % 1) + 1) % 1;
  // startDist 是 0..1 的环线比例；先算总长
  let total = 0;
  const lens = [];
  for (let i = 0; i < n; i++) {
    const a = route[i];
    const b = route[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    lens.push(l);
    total += l;
  }
  let d = remaining * total;
  for (let i = 0; i < n; i++) {
    if (d <= lens[i] || i === n - 1) {
      const a = route[i];
      const b = route[(i + 1) % n];
      const t = lens[i] > 0 ? clamp(d / lens[i], 0, 1) : 0;
      p.x = lerp(a.x, b.x, t);
      p.z = lerp(a.z, b.z, t);
      p.target = (i + 1) % n;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      p.yaw = p.targetYaw = Math.atan2(dx, dz);
      p.face = p.yaw;
      return;
    }
    d -= lens[i];
  }
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */

export function createCrowd(scene, { colliders = null, seed = 20261 } = {}) {
  const group = new THREE.Group();
  group.name = 'crowd';
  scene.add(group);

  const geo = buildGeometry();
  const umbGeo = buildUmbrellaGeometry();
  const rng = makeRng(seed);
  const people = [];
  const walkers = [];

  /* ---------------- materials & instanced meshes ---------------- */
  const matCloth = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0.0 });
  const matSkirt = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide });
  const matSkin = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.64, metalness: 0.0 });
  const matHair = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.58, metalness: 0.0 });
  const matRod = new THREE.MeshStandardMaterial({ color: '#4a3324', roughness: 0.55, metalness: 0.25 });
  const matLine = new THREE.MeshBasicMaterial({ color: '#d9e6f2', transparent: true, opacity: 0.42, depthWrite: false });
  const matPhone = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.38,
    metalness: 0.25,
    emissive: '#5d84b8',
    emissiveIntensity: 0.55,
  });
  // 伞面材质与裙子同一种着色器定义（白底 + 双面 + 实例色），不引入新的着色器变体，冷启动不必多编译一套管线
  const matUmbrella = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.52,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const matUmbrellaShaft = new THREE.MeshStandardMaterial({ color: '#20242c', roughness: 0.42, metalness: 0.55 });

  function makeInst(geometry, material, count, name, cast = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = cast;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (count > 0) {
      const white = new THREE.Color('#ffffff');
      for (let i = 0; i < count; i++) mesh.setColorAt(i, white);
      mesh.instanceColor.needsUpdate = true;
      mesh.count = count;
    } else {
      mesh.count = 0;
      mesh.visible = false;
    }
    group.add(mesh);
    return mesh;
  }

  /* ---------------- build the population ---------------- */

  // 1) 旧城步道步行者：14 位（含 1 位小孩跟着大人）
  const OLD_N = 14;
  const oldSpeeds = [1.02, 1.18, 0.92, 1.26, 1.08, 0.88, 1.15, 1.0, 1.22, 0.96, 1.12, 0.9, 1.2, 1.04];
  for (let i = 0; i < OLD_N; i++) {
    const kid = i === 8;
    const p = makePerson(rng, 'old-' + i, kid ? 'kid' : 'walker', 2.35, 15.2, 0, { state: 'walk' });
    p.route = OLD_LOOP;
    p.routeName = 'old';
    p.baseSpeed = kid ? 0.96 : oldSpeeds[i];
    p.gait = rng() * TAU;
    placeOnRoute(p, OLD_LOOP, (i + 0.18 + (kid ? 0.01 : 0)) / OLD_N);
    if (kid) {
      // 小孩跟着前面的大人（i=7）走，位置稍微靠后一点
      const parent = walkers[7];
      p.x = parent.x - Math.sin(parent.yaw) * 0.8 + 0.3;
      p.z = parent.z - Math.cos(parent.yaw) * 0.8;
      p.target = parent.target;
      p.yaw = p.targetYaw = parent.yaw;
    }
    people.push(p);
    walkers.push(p);
  }

  // 2) 南岸步道步行者：5 位
  const SOUTH_N = 5;
  for (let i = 0; i < SOUTH_N; i++) {
    const p = makePerson(rng, 'south-' + i, 'walker', 2.35, -145.2, 0, { state: 'walk' });
    p.route = SOUTH_LOOP;
    p.routeName = 'south';
    p.baseSpeed = rng.range(0.9, 1.24);
    placeOnRoute(p, SOUTH_LOOP, (i + 0.15) / SOUTH_N);
    people.push(p);
    walkers.push(p);
  }

  // 3) 栈桥步行者：7 位
  const PIER_N = 7;
  for (let i = 0; i < PIER_N; i++) {
    const p = makePerson(rng, 'pier-' + i, 'walker', 9.55, -166.4, 0, { state: 'walk' });
    p.route = PIER_LOOP;
    p.routeName = 'pier';
    p.baseSpeed = rng.range(0.88, 1.2);
    placeOnRoute(p, PIER_LOOP, (i + 0.12) / PIER_N);
    people.push(p);
    walkers.push(p);
  }

  // 3b) 跑步的人：2 位（不打伞，雨天照跑；配速比散步快一倍）
  const JOGGERS = [
    { frac: 0.08, speed: 2.05 },
    { frac: 0.57, speed: 2.25 },
  ];
  for (let i = 0; i < JOGGERS.length; i++) {
    const j = JOGGERS[i];
    const p = makePerson(rng, 'jog-' + i, 'jogger', 2.35, 15.2, 0, { state: 'walk' });
    p.route = OLD_LOOP;
    p.routeName = 'old';
    p.baseSpeed = j.speed;
    placeOnRoute(p, OLD_LOOP, j.frac);
    people.push(p);
    walkers.push(p);
  }

  // 3c) 遛狗的人：2 位（小狗跟在主人前面，左手牵着狗绳）
  const DOG_WALKERS = [
    {
      id: 'dogwalk-0', frac: 0.31, speed: 0.95, umb: '#2f5d62',
      dog: { name: '豆包', color: '#c9955f', accent: '#f3e4cc', scale: 0.86, tailAccent: true, collar: '#b5483a' },
    },
    {
      id: 'dogwalk-1', frac: 0.69, speed: 1.02, umb: '#7a2f3a',
      dog: { name: '芝麻', color: '#2a2725', accent: '#cdb797', scale: 0.98, earColor: true, collar: '#d9a441' },
    },
  ];
  for (const d of DOG_WALKERS) {
    const p = makePerson(rng, d.id, 'dogwalker', 2.35, 15.2, 0, { state: 'walk' });
    p.route = OLD_LOOP;
    p.routeName = 'old';
    p.baseSpeed = d.speed;
    p.dogDef = d.dog;
    p.preferUmbColor = d.umb;
    placeOnRoute(p, OLD_LOOP, d.frac);
    people.push(p);
    walkers.push(p);
  }

  // 4) 长椅小坐的人：旧城 3 位 + 栈桥 2 位（都坐在长椅一侧，给玩家留出位置）
  const sitters = [
    { id: 'sit-old-0', x: 7.98, z: 16.5 + 0.55, yaw: Math.PI / 2, elder: true, sitStyle: 'lap' },
    { id: 'sit-old-1', x: 7.98, z: -18.5 - 0.55, yaw: Math.PI / 2, sitStyle: 'phone' },
    { id: 'sit-old-2', x: 7.98, z: -66 + 0.55, yaw: Math.PI / 2, elder: true, sitStyle: 'lap' },
    { id: 'sit-pier-0', x: 20.0 - 0.58, z: -229.35, yaw: Math.PI, sitStyle: 'lap' },
    { id: 'sit-pier-1', x: 44.15, z: -186.5 + 0.55, yaw: -Math.PI / 2, sitStyle: 'phone' },
  ];
  for (const s of sitters) {
    const p = makePerson(rng, s.id, 'sit', s.x, s.z, s.yaw, { state: 'sit', elder: s.elder, sitStyle: s.sitStyle });
    p.sitStyle = s.sitStyle;
    people.push(p);
  }

  // 5) 栈桥边钓鱼的人：3 位（面朝江面，有鱼竿和鱼线）
  const fishers = [
    { id: 'fish-0', x: 13.8, z: -229.82, yaw: Math.PI },
    { id: 'fish-1', x: 23.8, z: -229.82, yaw: Math.PI },
    { id: 'fish-2', x: 44.72, z: -207.2, yaw: Math.PI / 2 },
  ];
  const fisherPeople = [];
  for (const f of fishers) {
    const p = makePerson(rng, f.id, 'fisher', f.x, f.z, f.yaw, { state: 'fish' });
    people.push(p);
    fisherPeople.push(p);
  }

  // 6) 凭栏看江的人：旧城 1 位 + 栈桥 3 位
  const leaners = [
    { id: 'lean-old-0', x: 8.2, z: -37.5, yaw: Math.PI / 2 },
    { id: 'lean-pier-0', x: 22.5, z: -162.15, yaw: 0 },
    { id: 'lean-pier-1', x: 33.5, z: -162.15, yaw: 0 },
    { id: 'lean-pier-2', x: 44.85, z: -176.2, yaw: Math.PI / 2 },
  ];
  for (const l of leaners) {
    const p = makePerson(rng, l.id, 'lean', l.x, l.z, l.yaw, { state: 'lean' });
    people.push(p);
  }

  // 7) 四间小店橱窗前张望的人：6 位（都站在人行道上，不挡门洞）
  const browsers = [
    { id: 'browse-0', x: -9.05, z: -151.8 },
    { id: 'browse-1', x: -9.02, z: -166.0 },
    { id: 'browse-2', x: -9.02, z: -177.6 },
    { id: 'browse-3', x: -9.05, z: -183.3 },
    { id: 'browse-4', x: -9.05, z: -197.6 },
    { id: 'browse-5', x: -9.05, z: -206.2 },
  ];
  for (const b of browsers) {
    const p = makePerson(rng, b.id, 'browse', b.x, b.z, -Math.PI / 2, { state: 'browse' });
    people.push(p);
  }

  // 8) 临江小吃部门口等出餐的人
  {
    const snackZ = LAYOUT.snackZ ?? -18.32;
    const p = makePerson(rng, 'wait-snack', 'wait', -8.62, snackZ + 1.45, -Math.PI / 2, { state: 'wait' });
    people.push(p);
  }

  // 9) 摩天轮下排队的人：3 位（在登舱口西北侧排成一列，抬头看摩天轮，不挡主通道）
  const queueYaw = Math.atan2(27 - 22.2, -196 - -193.7);
  const queue = [
    { id: 'queue-0', x: 22.6, z: -193.5 },
    { id: 'queue-1', x: 21.8, z: -193.75 },
    { id: 'queue-2', x: 21.0, z: -194.0 },
  ];
  for (const q of queue) {
    const p = makePerson(rng, q.id, 'queue', q.x, q.z, queueYaw, { state: 'queue' });
    people.push(p);
  }

  // 10) 街角闲聊的两对
  const chats = [
    { id: 'chat-old-0', x: 7.25, z: -32.25, yaw: 0, side: 1 },
    { id: 'chat-old-1', x: 7.25, z: -31.55, yaw: Math.PI, side: -1 },
    { id: 'chat-pier-0', x: 17.1, z: -174.0, yaw: 0.75, side: 1 },
    { id: 'chat-pier-1', x: 17.7, z: -173.45, yaw: 0.75 + Math.PI, side: -1 },
  ];
  for (const c of chats) {
    const p = makePerson(rng, c.id, 'chat', c.x, c.z, c.yaw, { state: 'chat', gestureSide: c.side });
    people.push(p);
  }

  // 10b) 在雨里慢慢转伞的人：1 位（晴天改打太极 / 伸展；雨天撑着伞转着玩）
  {
    const p = makePerson(rng, 'twirl-0', 'twirl', 7.25, -34.2, 0.62, { state: 'twirl' });
    p.preferUmbColor = '#e0a23c';
    people.push(p);
  }

  // 10c) 在临江小吃部雨棚下躲雨 / 看雨的人：1 位（抱臂站着，偶尔抬头看天、低头看水洼）
  {
    const snackZ2 = LAYOUT.snackZ ?? -18.32;
    const p = makePerson(rng, 'shelter-0', 'shelter', -9.0, snackZ2 - 2.25, Math.PI / 2, { state: 'shelter' });
    people.push(p);
  }

  /* ---------------- 雨伞分配 ---------------- */
  // 绝大多数站着 / 走着的行人都有一把伞（颜色、大小各不相同）；坐长椅、钓鱼、凭栏、
  // 跑步和檐下躲雨的人不撑伞；闲聊的两对共撑一把大伞；小孩撑小黄伞。
  const umbRng = makeRng(seed + 977);
  const umbUsers = [];
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    let enabled = true;
    let scale = umbRng.range(0.9, 1.05);
    let color = umbRng.pick(UMBRELLAS);
    let lean = umbRng.range(-0.05, 0.05);
    if (p.kind === 'sit' || p.kind === 'fish' || p.kind === 'lean' || p.kind === 'jogger' || p.kind === 'shelter') enabled = false;
    if (p.kind === 'chat') {
      // 每对只有第一个人撑一把大伞，另一个人躲在他/她伞下；撑伞的人改用左手比划
      enabled = p.gestureSide > 0;
      if (enabled) {
        scale = 1.26;
        p.gestureSide = -1;
      } else {
        p.gestureSide = 1;
      }
    }
    if (p.kind === 'kid') {
      scale = 0.8;
      color = '#f2c14e';
    }
    if (p.kind === 'twirl') {
      scale = 1.06;
      color = p.preferUmbColor || '#e0a23c';
    }
    if (p.kind === 'dogwalker') {
      scale = 1.04;
      color = p.preferUmbColor || color;
    }
    if (p.kind === 'browse' || p.kind === 'wait' || p.kind === 'queue') scale = umbRng.range(0.88, 0.98);
    p.umbEnabled = enabled;
    p.umbColor = color;
    p.umbScale = scale;
    p.umbLean = lean;
    if (enabled) {
      p.umbSlot = umbUsers.length;
      umbUsers.push(i);
    }
  }

  /* ---------------- index users & color instances ---------------- */
  const N = people.length;
  const skirtUsers = [];
  const hairExtraUsers = [];
  const hatUsers = [];
  const bagUsers = [];
  const fisherSlots = [];
  people.forEach((p, i) => {
    if (p.outfit.skirt) skirtUsers.push(i);
    if (p.outfit.hairStyle !== 'short') hairExtraUsers.push(i);
    if (p.outfit.hat) hatUsers.push(i);
    if (p.outfit.bag) bagUsers.push(i);
    if (p.kind === 'fisher') fisherSlots.push(i);
  });

  const meshes = {
    torso: makeInst(geo.torso, matCloth, N, 'crowd-torso'),
    skirt: makeInst(geo.skirt, matSkirt, skirtUsers.length, 'crowd-skirt'),
    head: makeInst(geo.head, matSkin, N, 'crowd-head'),
    hair: makeInst(geo.hair, matHair, N, 'crowd-hair'),
    hairExtra: makeInst(geo.hairExtra, matHair, hairExtraUsers.length, 'crowd-hair-extra'),
    hat: makeInst(geo.hat, matCloth, hatUsers.length, 'crowd-hat'),
    bag: makeInst(geo.bag, matCloth, bagUsers.length, 'crowd-bag'),
    armUpper: makeInst(geo.armUpper, matCloth, N * 2, 'crowd-arm-upper'),
    armLower: makeInst(geo.armLower, matSkin, N * 2, 'crowd-arm-lower'),
    hand: makeInst(geo.hand, matSkin, N * 2, 'crowd-hand'),
    legUpper: makeInst(geo.legUpper, matCloth, N * 2, 'crowd-leg-upper'),
    legLower: makeInst(geo.legLower, matCloth, N * 2, 'crowd-leg-lower'),
    shoe: makeInst(geo.shoe, matCloth, N * 2, 'crowd-shoe'),
    rod: makeInst(geo.rod, matRod, fisherSlots.length, 'crowd-rod'),
    line: makeInst(geo.line, matLine, fisherSlots.length, 'crowd-fishing-line', false),
    phone: makeInst(geo.phone, matPhone, N, 'crowd-phone', false),
    umbCanopy: makeInst(umbGeo.canopy, matUmbrella, umbUsers.length, 'crowd-umbrella-canopy'),
    umbShaft: makeInst(umbGeo.shaft, matUmbrellaShaft, umbUsers.length, 'crowd-umbrella-shaft'),
  };

  const col = new THREE.Color();
  const setCol = (mesh, idx, hex) => mesh.setColorAt(idx, col.set(hex));
  for (let i = 0; i < N; i++) {
    const o = people[i].outfit;
    setCol(meshes.torso, i, o.top);
    setCol(meshes.head, i, o.skin);
    setCol(meshes.hair, i, o.hair);
    setCol(meshes.armUpper, i * 2, o.armUpperColor);
    setCol(meshes.armUpper, i * 2 + 1, o.armUpperColor);
    setCol(meshes.armLower, i * 2, o.armLowerColor);
    setCol(meshes.armLower, i * 2 + 1, o.armLowerColor);
    setCol(meshes.hand, i * 2, o.skin);
    setCol(meshes.hand, i * 2 + 1, o.skin);
    setCol(meshes.legUpper, i * 2, o.legUpperColor);
    setCol(meshes.legUpper, i * 2 + 1, o.legUpperColor);
    setCol(meshes.legLower, i * 2, o.legLowerColor);
    setCol(meshes.legLower, i * 2 + 1, o.legLowerColor);
    setCol(meshes.shoe, i * 2, o.shoes);
    setCol(meshes.shoe, i * 2 + 1, o.shoes);
    setCol(meshes.phone, i, i % 3 === 0 ? '#2b3140' : i % 3 === 1 ? '#e9dcc6' : '#3a2f38');
  }
  skirtUsers.forEach((pi, k) => setCol(meshes.skirt, k, people[pi].outfit.top));
  hairExtraUsers.forEach((pi, k) => setCol(meshes.hairExtra, k, people[pi].outfit.hair));
  hatUsers.forEach((pi, k) => setCol(meshes.hat, k, people[pi].outfit.hat));
  bagUsers.forEach((pi, k) => setCol(meshes.bag, k, people[pi].outfit.bag));
  fisherSlots.forEach((pi, k) => {
    setCol(meshes.rod, k, '#4a3324');
    setCol(meshes.line, k, '#d9e6f2');
  });
  // 雨伞：每把伞一个颜色，初始收拢（矩阵缩到 0，下雨时才撑开）
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  umbUsers.forEach((pi, k) => {
    setCol(meshes.umbCanopy, k, people[pi].umbColor);
    setCol(meshes.umbShaft, k, '#ffffff');
    meshes.umbCanopy.setMatrixAt(k, zeroM);
    meshes.umbShaft.setMatrixAt(k, zeroM);
  });
  if (umbUsers.length) {
    meshes.umbCanopy.instanceMatrix.needsUpdate = true;
    meshes.umbShaft.instanceMatrix.needsUpdate = true;
  }
  for (const m of Object.values(meshes)) {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /* ---------------- update helpers ---------------- */
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qI = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _s = new THREE.Vector3();
  const _m = new THREE.Matrix4();

  /* ---------------- 遛狗人的小狗 + 狗绳 ---------------- */
  const dogs = [];
  for (const p of people) {
    if (!p.dogDef) continue;
    const built = buildDog(p.dogDef);
    group.add(built.group);
    const leashPos = new Float32Array(7 * 3);
    const fx0 = Math.sin(p.yaw);
    const fz0 = Math.cos(p.yaw);
    const dog = {
      owner: p,
      ...built,
      idx: dogs.length,
      x: p.x + fx0 * 1.1 + Math.cos(p.yaw) * 0.32,
      z: p.z + fz0 * 1.1 - Math.sin(p.yaw) * 0.32,
      y: p.y,
      yaw: p.yaw,
      gait: rng() * TAU,
      seed: rng() * 10,
      moving: 0,
      runSpeed: 3.6,
      scale: p.dogDef.scale || 1,
      leashPos,
    };
    p.dog = dog;
    dogs.push(dog);
  }
  // 狗绳用 5 段细圆柱拼成（普通 Line 只有 1px，太细看不清）
  const LEASH_SEGS = 5;
  const leashMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.0065, 0.0065, 1, 5),
    new THREE.MeshStandardMaterial({ color: '#d9c7a4', roughness: 0.72, metalness: 0.05 }),
    Math.max(1, dogs.length * LEASH_SEGS),
  );
  leashMesh.name = 'crowd-dog-leash';
  leashMesh.count = dogs.length * LEASH_SEGS;
  leashMesh.frustumCulled = false;
  leashMesh.castShadow = false;
  leashMesh.visible = dogs.length > 0;
  leashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(leashMesh);
  const _leashQ = new THREE.Quaternion();
  const _leashA = new THREE.Vector3();
  const _leashB = new THREE.Vector3();
  const _leashDir = new THREE.Vector3();
  const _leashMid = new THREE.Vector3();
  const _leashUp = new THREE.Vector3(0, 1, 0);

  function localTRS(parent, out, x, y, z, rx, ry, rz, sx = 1, sy = 1, sz = 1) {
    _v.set(x, y, z);
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    _s.set(sx, sy, sz);
    out.compose(_v, _q, _s);
    out.premultiply(parent);
    return out;
  }

  function dampAngle(a, b, lambda, dt) {
    const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    return a + d * (1 - Math.exp(-lambda * dt));
  }

  function resolveStatic(x, z, r) {
    if (!colliders) return [x, z];
    for (let it = 0; it < 2; it++) {
      for (const c of colliders.circles) {
        const dx = x - c.x;
        const dz = z - c.z;
        const rr = c.r + r;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.0001;
          x = c.x + (dx / d) * rr;
          z = c.z + (dz / d) * rr;
        }
      }
      for (const b of colliders.boxes) {
        const minX = b.xMin - r;
        const maxX = b.xMax + r;
        const minZ = b.zMin - r;
        const maxZ = b.zMax + r;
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
    }
    return [x, z];
  }

  /* ---------------- behaviour ---------------- */

  function updateWalker(p, dt, env) {
    p.stateT += dt;
    if (p.state === 'walk') {
      let node = p.route[p.target];
      let dx = node.x - p.x;
      let dz = node.z - p.z;
      let dist = Math.hypot(dx, dz);
      if (dist < 0.26) {
        // 到达路点：可能停下来看江 / 拍照 / 看手机
        // 跑步的人和遛狗的人不停下来拍照 / 看手机，保持“路过”的节奏
        if (node.stop && p.kind !== 'jogger' && p.kind !== 'dogwalker' && hash01(p.seed * 13.7 + p.loopCount * 7.3 + p.target * 3.1) < 0.8) {
          p.state = node.stop.type;
          p.stateT = 0;
          p.stateDur = p.rng.range(node.stop.dur[0], node.stop.dur[1]);
          p.face = node.stop.face ?? p.yaw;
          p.curSpeed = damp(p.curSpeed, 0, 12, dt);
          return;
        }
        p.target = (p.target + 1) % p.route.length;
        if (p.target === 0) p.loopCount++;
        node = p.route[p.target];
        dx = node.x - p.x;
        dz = node.z - p.z;
        dist = Math.hypot(dx, dz) || 0.001;
      }

      // 局部避让：玩家 + 其他行人
      let ax = 0;
      let az = 0;
      const repel = (ox, oz, radius, weight) => {
        const ddx = p.x - ox;
        const ddz = p.z - oz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 < radius * radius && d2 > 1e-5) {
          const d = Math.sqrt(d2);
          const k = ((1 - d / radius) * weight) / d;
          ax += ddx * k;
          az += ddz * k;
        }
      };
      if (env.playerPos) repel(env.playerPos.x, env.playerPos.z, 1.3, 1.7);
      for (const o of people) {
        if (o === p) continue;
        const ddx = p.x - o.x;
        const ddz = p.z - o.z;
        if (ddx * ddx + ddz * ddz < 1.0) repel(o.x, o.z, 0.95, 1.0);
      }

      const dirX = dx / dist;
      const dirZ = dz / dist;
      let vx = dirX + ax;
      let vz = dirZ + az;
      const vn = Math.hypot(vx, vz) || 1;
      vx /= vn;
      vz /= vn;
      p.targetYaw = Math.atan2(vx, vz);
      p.yaw = dampAngle(p.yaw, p.targetYaw, 5.5, dt);

      const arrive = clamp(dist / 0.8, 0.28, 1);
      const v = p.baseSpeed * arrive;
      let nx = p.x + vx * v * dt;
      let nz = p.z + vz * v * dt;
      [nx, nz] = resolveStatic(nx, nz, 0.26);
      nx = clamp(nx, LAYOUT.bounds.xMin + 0.3, LAYOUT.bounds.xMax - 0.3);
      nz = clamp(nz, LAYOUT.bounds.zMin + 0.3, LAYOUT.bounds.zMax - 0.3);

      const moved = Math.hypot(nx - p.x, nz - p.z);
      p.x = nx;
      p.z = nz;
      p.y = damp(p.y, groundHeight(nx, nz), 8, dt);
      p.gait += moved * (TAU / 1.32);
      p.curSpeed = damp(p.curSpeed, moved / Math.max(dt, 1e-4), 9, dt);

      // 卡住兜底：被玩家或同伴堵住太久就跳过当前路点
      if (moved < v * dt * 0.22) p.stuckT += dt;
      else p.stuckT = Math.max(0, p.stuckT - dt * 2.5);
      if (p.stuckT > 1.8) {
        p.stuckT = 0;
        p.target = (p.target + 1) % p.route.length;
        if (p.target === 0) p.loopCount++;
      }
    } else {
      // 停下来：面向景点，计时结束后回到步行
      p.curSpeed = damp(p.curSpeed, 0, 12, dt);
      p.yaw = dampAngle(p.yaw, p.face, 4.2, dt);
      if (p.stateT >= p.stateDur) {
        p.state = 'walk';
        p.stateT = 0;
        p.target = (p.target + 1) % p.route.length;
        if (p.target === 0) p.loopCount++;
        p.stuckT = 0;
      }
    }
  }

  /* ---------------- pose targets ---------------- */

  function applyTargets(p, dt, time, env) {
    const t = time;
    const s = p.seed;
    const st = p.state;
    const rain = env.rain || 0;
    const wind = env.wind || 0.4;
    const wet = rain > 0.2;
    p.phoneMode = null;
    p.phoneK = 0;

    // 基础站姿（呼吸、重心轻移、东张西望）
    let pelvisY = HIP_Y + 0.004 * Math.sin(t * 1.5 + s * 2.1);
    let torsoPitch = 0.015 + 0.012 * Math.sin(t * 0.9 + s);
    let torsoYaw = 0.03 * Math.sin(t * 0.45 + s * 1.3);
    let torsoRoll = 0.025 * Math.sin(t * 0.6 + s * 2.3);
    let headYaw = 0.36 * Math.sin(t * 0.33 + s * 1.7) + 0.14 * Math.sin(t * 0.71 + s);
    let headPitch = -0.02 + 0.045 * Math.sin(t * 0.41 + s * 0.7);
    let headRoll = 0.03 * Math.sin(t * 0.5 + s);
    let aLUx = 0.035 * Math.sin(t * 0.7 + s);
    let aLUz = 0.1;
    let aLE = -0.18 + 0.04 * Math.sin(t * 0.8 + s);
    let aRUx = 0.035 * Math.sin(t * 0.7 + s + 1.2);
    let aRUz = 0.1;
    let aRE = -0.18 + 0.04 * Math.sin(t * 0.8 + s + 0.8);
    let thL = 0;
    let knL = 0.03;
    let shL = 0;
    let thR = 0;
    let knR = 0.03;
    let shR = 0;

    if (st === 'walk' && p.curSpeed > 0.05) {
      const amp = clamp(p.curSpeed * 0.44, 0.16, 0.78);
      const kAmp = clamp(p.curSpeed / 1.0, 0.3, 1.25);
      const sw = Math.sin(p.gait);
      const cw = Math.cos(p.gait);
      thL = -amp * sw;
      thR = amp * sw;
      knL = 0.06 + Math.max(0, cw) * 0.82 * kAmp;
      knR = 0.06 + Math.max(0, -cw) * 0.82 * kAmp;
      shL = -(thL + knL) + 0.05 * Math.max(0, -sw);
      shR = -(thR + knR) + 0.05 * Math.max(0, sw);
      pelvisY = HIP_Y - 0.012 + 0.016 * Math.cos(2 * p.gait) * clamp(p.curSpeed, 0, 1.2);
      torsoPitch = 0.04 + 0.02 * p.curSpeed;
      torsoYaw = 0.07 * sw;
      torsoRoll = 0.03 * sw;
      const b = clamp(0.16 + 0.3 * p.curSpeed, 0.15, 0.62);
      aLUx = b * sw;
      aRUx = -b * sw;
      aLE = -0.26 - 0.24 * Math.max(0, -sw);
      aRE = -0.26 - 0.24 * Math.max(0, sw);
      aLUz = 0.08;
      aRUz = 0.08;
      headYaw = 0.12 * Math.sin(t * 0.37 + s);
      headPitch = -0.02;
      headRoll = 0.02 * Math.sin(p.gait);
      if (p.kind === 'jogger') {
        // 跑步：身体前倾、手肘端起来前后摆、步幅更大
        const amp2 = 0.82;
        thL = -amp2 * sw;
        thR = amp2 * sw;
        knL = 0.12 + Math.max(0, cw) * 1.18;
        knR = 0.12 + Math.max(0, -cw) * 1.18;
        shL = -(thL + knL) + 0.08;
        shR = -(thR + knR) + 0.08;
        pelvisY = HIP_Y - 0.02 + 0.032 * Math.cos(2 * p.gait);
        torsoPitch = 0.17 + 0.03 * clamp(p.curSpeed / 2.2, 0, 1);
        torsoYaw = 0.11 * sw;
        torsoRoll = 0.035 * sw;
        aLUx = -0.3 + 0.74 * sw;
        aRUx = -0.3 - 0.74 * sw;
        aLE = -1.38 + 0.16 * sw;
        aRE = -1.38 - 0.16 * sw;
        aLUz = 0.1;
        aRUz = 0.1;
        headPitch = wet ? 0.06 : 0.02;
        headYaw = 0.05 * Math.sin(t * 0.5 + s);
        headRoll = 0.02 * sw;
      } else if (p.kid && wet) {
        // 雨天踩水的小朋友：步子更欢，偶尔蹦一下
        const hop = Math.max(0, Math.sin(p.gait * 2 + 0.6));
        pelvisY += 0.03 * hop;
        knL += 0.13 * hop;
        knR += 0.13 * hop;
        aLUx = 0.26 * sw;
        torsoRoll += 0.035 * sw;
      }
    } else if (st === 'sit') {
      // 让臀部正好落在椅面上（个体缩放不同，按比例换算）
      pelvisY = SEAT_TOP / p.scale + THIGH_R + 0.004 * Math.sin(t * 1.2 + s);
      torsoPitch = -0.1 + 0.02 * Math.sin(t * 0.5 + s);
      torsoYaw = 0.04 * Math.sin(t * 0.42 + s * 1.4);
      torsoRoll = 0.03 * Math.sin(t * 0.4 + s * 2);
      headYaw = 0.3 * Math.sin(t * 0.27 + s * 1.6) + 0.1 * Math.sin(t * 0.63 + s);
      headPitch = -0.03 + 0.05 * Math.sin(t * 0.31 + s * 2);
      headRoll = 0.03 * Math.sin(t * 0.45 + s);
      thL = -1.48 + 0.04 * Math.sin(t * 0.33 + s);
      thR = -1.42 + 0.05 * Math.sin(t * 0.31 + s + 1.1);
      knL = 1.46;
      knR = 1.40;
      shL = -(thL + knL);
      shR = -(thR + knR);
      aLUx = -0.42;
      aLUz = 0.16;
      aLE = -0.86 + 0.05 * Math.sin(t * 0.5 + s);
      aRUx = -0.38;
      aRUz = 0.16;
      aRE = -0.92 + 0.05 * Math.sin(t * 0.5 + s + 1.3);
      if (p.sitStyle === 'phone') {
        aRUx = -0.62;
        aRUz = 0.02;
        aRE = -1.42;
        headPitch = 0.36 + 0.04 * Math.sin(t * 0.6 + s);
        headYaw = 0.1 * Math.sin(t * 0.4 + s);
        p.phoneMode = 'sit';
      }
    } else if (st === 'lean') {
      pelvisY = HIP_Y - 0.025 + 0.004 * Math.sin(t * 1.1 + s);
      torsoPitch = 0.29 + 0.02 * Math.sin(t * 0.6 + s);
      torsoYaw = 0.04 * Math.sin(t * 0.35 + s);
      torsoRoll = 0.025 * Math.sin(t * 0.5 + s * 2);
      headPitch = -0.06 + 0.05 * Math.sin(t * 0.4 + s);
      headYaw = 0.28 * Math.sin(t * 0.24 + s * 1.5);
      thL = -0.06;
      thR = 0.06;
      knL = 0.05;
      knR = 0.06;
      aLUx = -0.78;
      aLUz = 0.14;
      aLE = -0.5 + 0.04 * Math.sin(t * 0.5 + s);
      aRUx = -0.82;
      aRUz = 0.14;
      aRE = -0.46 + 0.04 * Math.sin(t * 0.5 + s + 1);
    } else if (st === 'fish') {
      pelvisY = HIP_Y - 0.015 + 0.004 * Math.sin(t * 1.2 + s);
      torsoPitch = 0.12 + 0.015 * Math.sin(t * 0.5 + s);
      torsoRoll = 0.02 * Math.sin(t * 0.4 + s);
      headPitch = 0.12 + 0.04 * Math.sin(t * 0.35 + s);
      headYaw = 0.12 * Math.sin(t * 0.22 + s * 1.3);
      thL = -0.1;
      thR = 0.08;
      knL = 0.08;
      knR = 0.06;
      const reel = 0.5 + 0.5 * Math.sin(t * 0.55 + s * 2);
      const tug = Math.pow(Math.max(0, Math.sin(t * 0.33 + s)), 6) * 0.12;
      aLUx = -0.78;
      aLUz = 0.2;
      aLE = -0.9;
      aRUx = -1.05 + 0.05 * reel;
      aRUz = 0.26;
      aRE = -0.42 - 0.25 * reel + tug;
    } else if (st === 'browse') {
      torsoPitch = 0.06 + 0.02 * Math.sin(t * 0.5 + s);
      headYaw = 0.3 * Math.sin(t * 0.25 + s * 1.4) + 0.12 * Math.sin(t * 0.6 + s);
      headPitch = 0.02 + 0.04 * Math.sin(t * 0.33 + s);
      const g = smoothstep(0.35, 0.8, 0.5 + 0.5 * Math.sin(t * 0.28 + s * 1.7));
      aRUx = lerp(aRUx, -0.72, g);
      aRUz = lerp(0.1, 0.22, g);
      aRE = lerp(aRE, -1.65, g);
    } else if (st === 'queue') {
      torsoPitch = -0.03 + 0.02 * Math.sin(t * 0.5 + s);
      torsoRoll = 0.04 * Math.sin(t * 0.45 + s);
      headPitch = -0.26 + 0.06 * Math.sin(t * 0.4 + s);
      headYaw = 0.2 * Math.sin(t * 0.3 + s * 1.2);
      aLUx = -0.18;
      aRUx = -0.18;
      aLE = -0.55;
      aRE = -0.55;
    } else if (st === 'wait') {
      torsoPitch = 0.03 + 0.015 * Math.sin(t * 0.6 + s);
      headYaw = 0.25 * Math.sin(t * 0.3 + s);
      headPitch = 0.02 + 0.03 * Math.sin(t * 0.4 + s);
      aLUx = -0.22;
      aLE = -0.7;
      aRUx = -0.22;
      aRE = -0.7;
    } else if (st === 'chat') {
      const g = Math.pow(Math.max(0, Math.sin(t * 0.85 + s * 2.2)), 3);
      torsoYaw = 0.05 * Math.sin(t * 0.6 + s);
      headPitch = 0.02 + 0.06 * Math.sin(t * 1.7 + s) * (0.4 + 0.6 * g);
      headYaw = 0.08 * Math.sin(t * 0.5 + s);
      if (p.gestureSide > 0) {
        aRUx = -0.15 - 0.62 * g;
        aRUz = 0.14 + 0.22 * g;
        aRE = -0.35 - 0.95 * g;
      } else {
        aLUx = -0.15 - 0.62 * g;
        aLUz = 0.14 + 0.22 * g;
        aLE = -0.35 - 0.95 * g;
      }
    } else if (st === 'twirl') {
      // 在雨里慢慢转伞的人（晴天改打太极 / 伸展）
      const beat = Math.sin(t * 1.45 + s);
      const beat2 = Math.sin(t * 2.9 + s * 1.3);
      torsoYaw = 0.16 * Math.sin(t * 0.55 + s);
      torsoRoll = 0.075 * Math.sin(t * 1.1 + s);
      torsoPitch = 0.02 + 0.03 * Math.sin(t * 0.9 + s * 2);
      pelvisY = HIP_Y - 0.035 + 0.022 * Math.abs(beat) + 0.01 * Math.sin(t * 2.9 + s);
      thL = -0.12 + 0.12 * beat;
      thR = -0.12 - 0.12 * beat;
      knL = 0.2 + 0.16 * Math.max(0, beat);
      knR = 0.2 + 0.16 * Math.max(0, -beat);
      shL = -(thL + knL);
      shR = -(thR + knR);
      headPitch = wet ? -0.2 + 0.07 * Math.sin(t * 1.45 + s) : -0.02 + 0.04 * Math.sin(t * 0.5 + s);
      headYaw = 0.25 * Math.sin(t * 0.7 + s);
      if (wet) {
        aRUx = -0.92 + 0.06 * beat;
        aRUz = 0.22;
        aRE = -1.48;
        aLUx = -0.35 + 0.25 * beat2;
        aLUz = 0.55 + 0.28 * Math.sin(t * 1.45 + 0.8);
        aLE = -0.35 + 0.25 * Math.sin(t * 1.45 + 1.2);
      } else {
        const slow = t * 0.55 + s;
        aLUx = -0.55 + 0.3 * Math.sin(slow);
        aLUz = 0.55 + 0.3 * Math.cos(slow);
        aLE = -0.45 + 0.2 * Math.sin(slow * 1.1);
        aRUx = -0.55 - 0.3 * Math.sin(slow);
        aRUz = 0.55 - 0.3 * Math.cos(slow);
        aRE = -0.45 - 0.2 * Math.sin(slow * 1.1);
      }
    } else if (st === 'shelter') {
      // 在檐下躲雨 / 看雨：抱着手臂，偶尔抬头看天、重心左右换脚
      const shift = 0.5 + 0.5 * Math.sin(t * 0.21 + s * 1.3);
      pelvisY = HIP_Y - 0.01 + 0.006 * Math.sin(t * 1.3 + s);
      torsoPitch = 0.04 + 0.03 * Math.sin(t * 0.45 + s);
      torsoYaw = 0.14 * Math.sin(t * 0.27 + s * 1.6) + 0.05 * Math.sin(t * 0.7 + s);
      torsoRoll = 0.03 * Math.sin(t * 0.5 + s + 1) + 0.03 * (shift - 0.5);
      headPitch = -0.05 + 0.08 * Math.sin(t * 0.33 + s * 2) - 0.13 * Math.max(0, Math.sin(t * 0.23 + s));
      headYaw = 0.32 * Math.sin(t * 0.22 + s * 1.2);
      aLUx = -0.5;
      aLUz = -0.22;
      aLE = -1.75 + 0.04 * Math.sin(t * 0.6 + s);
      aRUx = -0.54;
      aRUz = -0.22;
      aRE = -1.72 + 0.04 * Math.sin(t * 0.6 + s + 1);
      thL = -0.03 + 0.03 * shift;
      thR = 0.03 - 0.03 * shift;
      knL = 0.06;
      knR = 0.06;
    } else if (st === 'photo') {
      // 双手举着手机/小相机拍江景
      const k = smoothstep(0, 1.2, p.stateT) * (1 - smoothstep(p.stateDur - 1.2, p.stateDur, p.stateT));
      headPitch = lerp(headPitch, -0.05, k);
      headYaw = lerp(headYaw, 0.04, k);
      aLUx = lerp(aLUx, -1.3, k);
      aLUz = lerp(aLUz, -0.4, k);
      aLE = lerp(aLE, -1.55, k);
      aRUx = lerp(aRUx, -1.34, k);
      aRUz = lerp(aRUz, -0.4, k);
      aRE = lerp(aRE, -1.58, k);
      p.phoneMode = 'photo';
      p.phoneK = k;
    } else if (st === 'phone') {
      // 单手举起手机，低头看屏幕
      const k = smoothstep(0, 1.0, p.stateT) * (1 - smoothstep(p.stateDur - 1.0, p.stateDur, p.stateT));
      headPitch = lerp(headPitch, 0.36, k);
      headYaw = lerp(headYaw, 0.05, k);
      aRUx = lerp(aRUx, -0.5, k);
      aRUz = lerp(aRUz, 0.02, k);
      aRE = lerp(aRE, -1.45, k);
      p.phoneMode = 'phone';
      p.phoneK = k;
    }

    // ---- 雨伞：下雨自动撑开（拍照 / 看手机时收起），右手举伞；聊天撑伞的人改用左手比划 ----
    const busyHands = st === 'photo' || st === 'phone';
    const wantUmb = p.umbEnabled && rain > 0.18 && !busyHands ? 1 : 0;
    p.umbK = damp(p.umbK, wantUmb, wantUmb ? 3.6 : 5.0, dt);
    if (p.umbK < 0.004) p.umbK = 0;
    const holdU = smoothstep(0.02, 0.82, p.umbK);
    if (holdU > 0.001) {
      const twirl = p.kind === 'twirl';
      aRUx = lerp(aRUx, twirl ? -0.92 + 0.06 * Math.sin(t * 2.9 + s) : -0.56 + 0.025 * Math.sin(t * 1.6 + s * 1.1), holdU);
      aRUz = lerp(aRUz, twirl ? 0.22 : 0.31, holdU);
      aRE = lerp(aRE, twirl ? -1.48 : -1.74, holdU);
      if (p.kind === 'browse') {
        // 逛橱窗的人右手撑伞，左手抬起来指指点点
        const g = smoothstep(0.3, 0.8, 0.5 + 0.5 * Math.sin(t * 0.32 + s * 1.7 + 1.2));
        aLUx = lerp(aLUx, -0.64, g * holdU);
        aLUz = lerp(aLUz, 0.24, g * holdU);
        aLE = lerp(aLE, -1.62, g * holdU);
      }
    }
    // 遛狗：左手牵绳（随步伐轻晃）
    if (p.kind === 'dogwalker') {
      aLUx = lerp(aLUx, -0.46 + 0.08 * Math.sin(p.gait * 0.5), 0.9);
      aLUz = lerp(aLUz, 0.2, 0.9);
      aLE = lerp(aLE, -0.78 + 0.04 * Math.sin(p.gait), 0.9);
    }
    // 举伞时不太低头看手机；风大时头和肩微微缩一点
    if (holdU > 0.01) {
      headRoll += 0.025 * Math.sin(t * 0.8 + s) * holdU;
      torsoRoll += 0.015 * wind * holdU;
    }

    // 轻反应：站定的人会稍微转头看走近的玩家（纯氛围，不触发任何玩法）
    if (env && env.playerPos && st !== 'walk' && st !== 'fish' && st !== 'photo' && st !== 'phone') {
      const pdx = env.playerPos.x - p.x;
      const pdz = env.playerPos.z - p.z;
      const pdist = Math.hypot(pdx, pdz);
      if (pdist < 2.9 && pdist > 0.2) {
        const rel = wrapAngle(Math.atan2(pdx, pdz) - p.yaw);
        if (Math.abs(rel) < 1.5) {
          const k = smoothstep(2.9, 1.5, pdist) * (st === 'queue' || st === 'browse' ? 0.35 : 0.62);
          headYaw = lerp(headYaw, clamp(rel * 0.9, -0.85, 0.85), k);
        }
      }
    }

    // 平滑过渡（走路振荡频率高，给稍快的阻尼）
    const L = 12;
    p.pelvisY = damp(p.pelvisY, pelvisY, 14, dt);
    p.torsoPitch = damp(p.torsoPitch, torsoPitch, 10, dt);
    p.torsoYaw = damp(p.torsoYaw, torsoYaw, L, dt);
    p.torsoRoll = damp(p.torsoRoll, torsoRoll, L, dt);
    p.headPitch = damp(p.headPitch, headPitch, 8, dt);
    p.headYaw = damp(p.headYaw, headYaw, 7, dt);
    p.headRoll = damp(p.headRoll, headRoll, 8, dt);
    p.armLUx = damp(p.armLUx, aLUx, L, dt);
    p.armLUz = damp(p.armLUz, aLUz, L, dt);
    p.armLElbow = damp(p.armLElbow, aLE, L, dt);
    p.armRUx = damp(p.armRUx, aRUx, L, dt);
    p.armRUz = damp(p.armRUz, aRUz, L, dt);
    p.armRElbow = damp(p.armRElbow, aRE, L, dt);
    p.thighLX = damp(p.thighLX, thL, 14, dt);
    p.kneeLX = damp(p.kneeLX, knL, 14, dt);
    p.shoeLX = damp(p.shoeLX, shL, 14, dt);
    p.thighRX = damp(p.thighRX, thR, 14, dt);
    p.kneeRX = damp(p.kneeRX, knR, 14, dt);
    p.shoeRX = damp(p.shoeRX, shR, 14, dt);
  }

  /* ---------------- write matrices ---------------- */

  function writePose(p, i) {
    _v.set(p.x, p.y, p.z);
    _q.setFromEuler(_e.set(0, p.yaw, 0));
    _s.set(p.scale, p.scale, p.scale);
    p.rootM.compose(_v, _q, _s);

    // pelvis (translation only)
    _v.set(0, p.pelvisY, 0);
    _qI.identity();
    _s.set(1, 1, 1);
    p.pelvisM.compose(_v, _qI, _s).premultiply(p.rootM);

    // torso (rotates around hip, keeps per-person width)
    localTRS(p.pelvisM, p.torsoM, 0, 0, 0, p.torsoPitch, p.torsoYaw, p.torsoRoll, p.torsoW, 1, p.torsoW);

    // head
    localTRS(p.torsoM, p.headM, 0, HEAD_Y, 0, p.headPitch, p.headYaw, p.headRoll, p.headScale, p.headScale, p.headScale);

    // arms: +X side ("L" in our naming) and -X side ("R")
    localTRS(p.torsoM, p.armLUM, 0.205, SHOULDER_Y, 0, p.armLUx, 0, p.armLUz, 1, 1, 1);
    localTRS(p.armLUM, p.armLLM, 0, -UPPER_ARM, 0, p.armLElbow, 0, 0, 1, 1, 1);
    localTRS(p.armLLM, p.handLM, 0, -LOWER_ARM, 0, 0, 0, 0, 1, 1, 1);
    localTRS(p.torsoM, p.armRUM, -0.205, SHOULDER_Y, 0, p.armRUx, 0, -p.armRUz, 1, 1, 1);
    localTRS(p.armRUM, p.armRLM, 0, -UPPER_ARM, 0, p.armRElbow, 0, 0, 1, 1, 1);
    localTRS(p.armRLM, p.handRM, 0, -LOWER_ARM, 0, 0, 0, 0, 1, 1, 1);

    // legs (attach to pelvis, not torso)
    localTRS(p.pelvisM, p.legLUM, 0.095, 0, 0, p.thighLX, 0, 0.025, 1, 1, 1);
    localTRS(p.legLUM, p.legLLM, 0, -UPPER_LEG, 0, p.kneeLX, 0, 0, 1, 1, 1);
    localTRS(p.legLLM, p.shoeLM, 0, -LOWER_LEG, 0, p.shoeLX, 0, 0, 1, 1, 1);
    localTRS(p.pelvisM, p.legRUM, -0.095, 0, 0, p.thighRX, 0, -0.025, 1, 1, 1);
    localTRS(p.legRUM, p.legRLM, 0, -UPPER_LEG, 0, p.kneeRX, 0, 0, 1, 1, 1);
    localTRS(p.legRLM, p.shoeRM, 0, -LOWER_LEG, 0, p.shoeRX, 0, 0, 1, 1, 1);

    // 写实例矩阵
    meshes.torso.setMatrixAt(i, p.torsoM);
    meshes.head.setMatrixAt(i, p.headM);
    meshes.hair.setMatrixAt(i, p.headM);
    meshes.armUpper.setMatrixAt(i * 2, p.armLUM);
    meshes.armUpper.setMatrixAt(i * 2 + 1, p.armRUM);
    meshes.armLower.setMatrixAt(i * 2, p.armLLM);
    meshes.armLower.setMatrixAt(i * 2 + 1, p.armRLM);
    meshes.hand.setMatrixAt(i * 2, p.handLM);
    meshes.hand.setMatrixAt(i * 2 + 1, p.handRM);
    meshes.legUpper.setMatrixAt(i * 2, p.legLUM);
    meshes.legUpper.setMatrixAt(i * 2 + 1, p.legRUM);
    meshes.legLower.setMatrixAt(i * 2, p.legLLM);
    meshes.legLower.setMatrixAt(i * 2 + 1, p.legRLM);
    meshes.shoe.setMatrixAt(i * 2, p.shoeLM);
    meshes.shoe.setMatrixAt(i * 2 + 1, p.shoeRM);

    // 手机 / 小相机：只在拍照、看手机时出现（缩放过渡）
    if (p.phoneMode && p.phoneK > 0.02) {
      const k = p.phoneK;
      if (p.phoneMode === 'photo') localTRS(p.torsoM, p.phoneM, 0.0, 0.6, 0.34, -0.12, 0, 0, k, k, k);
      else if (p.phoneMode === 'phone') localTRS(p.torsoM, p.phoneM, -0.15, 0.35, 0.42, -1.0, -0.15, 0, k, k, k);
      else localTRS(p.torsoM, p.phoneM, -0.15, 0.39, 0.44, -0.95, -0.12, 0, k, k, k);
      meshes.phone.setMatrixAt(i, p.phoneM);
    } else {
      _m.makeScale(0, 0, 0);
      meshes.phone.setMatrixAt(i, _m);
    }
  }

  function updateFishing(time) {
    for (let k = 0; k < fisherSlots.length; k++) {
      const p = people[fisherSlots[k]];
      // 手的位置（右手矩阵平移部分）
      _v.setFromMatrixPosition(p.handRM);
      const tilt = 0.95 + 0.05 * Math.sin(time * 0.6 + p.seed * 2) + 0.035 * Math.sin(time * 1.4 + p.seed);
      _e.set(tilt, p.yaw, 0, 'YXZ');
      _q.setFromEuler(_e);
      _s.set(1, 1, 1);
      p.rodM.compose(_v, _q, _s);
      meshes.rod.setMatrixAt(k, p.rodM);
      // 竿尖位置 → 鱼线垂到水面
      _v2.set(0, 2.6, 0).applyQuaternion(_q).add(_v);
      const len = Math.max(0.3, _v2.y - FISH_WATER_Y);
      _qI.identity();
      _s.set(1, len, 1);
      _m.compose(_v2, _qI, _s);
      meshes.line.setMatrixAt(k, _m);
    }
    if (fisherSlots.length) {
      meshes.rod.instanceMatrix.needsUpdate = true;
      meshes.line.instanceMatrix.needsUpdate = true;
    }
  }

  /** 遛狗：小狗跑在主人左前方，主人停下时在脚边嗅地打转；四腿摆动、摇尾、低头、狗绳弧线。 */
  function updateDogs(dt, time) {
    for (const d of dogs) {
      const p = d.owner;
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const lx = Math.cos(p.yaw);
      const lz = -Math.sin(p.yaw);
      const walking = p.state === 'walk' && p.curSpeed > 0.15;
      const lead = walking ? 1.12 + 0.1 * Math.sin(time * 0.6 + d.seed) : 0.86;
      const side = walking ? 0.33 + 0.05 * Math.sin(time * 0.5 + d.seed * 1.7) : 0.42;
      let tx = p.x + fx * lead + lx * side;
      let tz = p.z + fz * lead + lz * side;
      if (!walking) {
        tx += Math.sin(time * 0.42 + d.seed) * 0.2;
        tz += Math.cos(time * 0.36 + d.seed * 1.3) * 0.18;
      }
      tx = clamp(tx, LAYOUT.bounds.xMin + 0.6, LAYOUT.bounds.xMax - 0.6);
      tz = clamp(tz, LAYOUT.bounds.zMin + 0.6, LAYOUT.bounds.zMax - 0.6);
      const dx = tx - d.x;
      const dz = tz - d.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const step = Math.min(dist, Math.min(dist * 7, d.runSpeed) * dt);
      const ox = d.x;
      const oz = d.z;
      if (dist > 0.04) {
        d.x += (dx / dist) * step;
        d.z += (dz / dist) * step;
        d.yaw = dampAngle(d.yaw, Math.atan2(dx, dz), 7, dt);
      }
      d.y = damp(d.y, groundHeight(d.x, d.z), 10, dt);
      const moved = Math.hypot(d.x - ox, d.z - oz);
      d.moving = damp(d.moving, moved / Math.max(dt, 1e-4), 8, dt);
      d.gait += moved * (TAU / 0.42);
      const run = clamp(d.moving * 0.55, 0, 1);
      const bob = 0.014 * Math.abs(Math.sin(d.gait)) * run;
      d.group.position.set(d.x, d.y + bob, d.z);
      d.group.rotation.set(0, d.yaw, 0);
      const sw = Math.sin(d.gait) * 0.6 * run;
      d.legs[0].rotation.x = sw;
      d.legs[1].rotation.x = -sw;
      d.legs[2].rotation.x = -sw;
      d.legs[3].rotation.x = sw;
      const wag = Math.sin(time * (7.5 + run * 3.5) + d.seed) * (0.42 + 0.18 * run);
      d.tail.rotation.set(-0.85 - 0.2 * run, 0, wag);
      const sniff = walking ? 0 : Math.pow(0.5 + 0.5 * Math.sin(time * 0.45 + d.seed * 2), 3);
      d.head.rotation.x = damp(d.head.rotation.x, 0.06 * run + 0.52 * sniff, 6, dt) + 0.02 * Math.sin(d.gait * 2) * run;
      d.head.rotation.y = 0.12 * Math.sin(time * 0.8 + d.seed) * (1 - sniff);

      // 狗绳：主人左手 → 小狗项圈，带一点下垂的弧线
      _v.setFromMatrixPosition(p.handLM);
      const hx = _v.x;
      const hy = _v.y;
      const hz = _v.z;
      const cx = d.x - Math.sin(d.yaw) * 0.22 * d.scale;
      const cz = d.z - Math.cos(d.yaw) * 0.22 * d.scale;
      const cy = d.y + 0.47 * d.scale;
      for (let i = 0; i < 7; i++) {
        const u = i / 6;
        const sag = 0.18 * 4 * u * (1 - u);
        const bow = Math.sin(u * Math.PI) * 0.06 * Math.sin(time * 1.3 + d.seed);
        d.leashPos[i * 3] = lerp(hx, cx, u) + bow * Math.cos(d.yaw);
        d.leashPos[i * 3 + 1] = lerp(hy, cy, u) - sag;
        d.leashPos[i * 3 + 2] = lerp(hz, cz, u) - bow * Math.sin(d.yaw);
      }
      for (let j = 0; j < LEASH_SEGS; j++) {
        _leashA.set(d.leashPos[j * 3], d.leashPos[j * 3 + 1], d.leashPos[j * 3 + 2]);
        _leashB.set(d.leashPos[j * 3 + 3], d.leashPos[j * 3 + 4], d.leashPos[j * 3 + 5]);
        _leashDir.subVectors(_leashB, _leashA);
        const len = _leashDir.length() || 0.001;
        _leashMid.addVectors(_leashA, _leashB).multiplyScalar(0.5);
        _leashQ.setFromUnitVectors(_leashUp, _leashDir.divideScalar(len));
        _s.set(1, len + 0.012, 1);
        _m.compose(_leashMid, _leashQ, _s);
        leashMesh.setMatrixAt(d.idx * LEASH_SEGS + j, _m);
      }
    }
    if (dogs.length) leashMesh.instanceMatrix.needsUpdate = true;
  }

  /** 雨伞：伞柄握在右手（handRM 的世界坐标），伞面朝向头顶并随风雨轻摆；twirl 的人会让伞慢慢旋转。 */
  function writeUmbrella(p, time, env) {
    const slot = p.umbSlot;
    if (slot < 0) return;
    const k = p.umbK;
    if (k <= 0.015) {
      _m.makeScale(0, 0, 0);
      meshes.umbCanopy.setMatrixAt(slot, _m);
      meshes.umbShaft.setMatrixAt(slot, _m);
      return;
    }
    _v.setFromMatrixPosition(p.handRM);
    const s = p.seed;
    const wind = clamp(env.wind || 0, 0, 1.6);
    const spin = p.kind === 'twirl' ? time * 1.9 : 0;
    const tiltX = -0.11 + 0.03 * Math.sin(time * 1.5 + s) - wind * 0.05;
    const tiltZ = -0.135 + p.umbLean + 0.035 * Math.sin(time * 1.2 + s * 1.7) - wind * 0.055;
    _e.set(tiltX, p.yaw + spin + 0.03 * Math.sin(time * 0.7 + s), tiltZ, 'YXZ');
    _q.setFromEuler(_e);
    const sc = p.scale * p.umbScale * (0.42 + 0.58 * k);
    _s.set(sc, sc * k, sc * k);
    p.umbM.compose(_v, _q, _s);
    meshes.umbCanopy.setMatrixAt(slot, p.umbM);
    meshes.umbShaft.setMatrixAt(slot, p.umbM);
  }

  /* ---------------- main update ---------------- */

  function update(dt, time, playerPos = null, weatherInfo = null) {
    const safeDt = Math.min(Math.max(dt, 0), 0.08);
    const rain = weatherInfo && Number.isFinite(weatherInfo.rain) ? clamp(weatherInfo.rain, 0, 1) : 0;
    const wind = weatherInfo && Number.isFinite(weatherInfo.windNow) ? clamp(weatherInfo.windNow, 0, 1.6) : 0.4;
    const env = { playerPos, rain, wind };
    for (let i = 0; i < N; i++) {
      const p = people[i];
      if (p.route) updateWalker(p, safeDt, env);
      else p.stateT += safeDt;
    }

    // 硬分离：避免行人互相重叠（小孩跟得太紧、或有人停在路中间时兜底）
    for (let i = 0; i < walkers.length; i++) {
      const a = walkers[i];
      if (a.state !== 'walk') continue;
      const ra = a.kid ? 0.2 : 0.24;
      for (let j = 0; j < N; j++) {
        const b = people[j];
        if (b === a) continue;
        const rb = b.kid ? 0.2 : 0.24;
        const rr = ra + rb + 0.05;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.0001;
        const push = rr - d;
        const nx = dx / d;
        const nz = dz / d;
        const bMoves = !!b.route && b.state === 'walk';
        if (bMoves) {
          a.x += nx * push * 0.5;
          a.z += nz * push * 0.5;
          b.x -= nx * push * 0.5;
          b.z -= nz * push * 0.5;
        } else {
          a.x += nx * push;
          a.z += nz * push;
        }
        const [sx, sz] = resolveStatic(a.x, a.z, 0.24);
        a.x = clamp(sx, LAYOUT.bounds.xMin + 0.3, LAYOUT.bounds.xMax - 0.3);
        a.z = clamp(sz, LAYOUT.bounds.zMin + 0.3, LAYOUT.bounds.zMax - 0.3);
      }
    }

    for (let i = 0; i < N; i++) {
      const p = people[i];
      applyTargets(p, safeDt, time, env);
      writePose(p, i);
      writeUmbrella(p, time, env);
    }
    for (const m of [meshes.torso, meshes.skirt, meshes.head, meshes.hair, meshes.hairExtra, meshes.hat, meshes.bag, meshes.armUpper, meshes.armLower, meshes.hand, meshes.legUpper, meshes.legLower, meshes.shoe, meshes.phone, meshes.umbCanopy, meshes.umbShaft]) {
      if (m.count > 0) m.instanceMatrix.needsUpdate = true;
    }
    skirtUsers.forEach((pi, k) => meshes.skirt.setMatrixAt(k, people[pi].torsoM));
    hairExtraUsers.forEach((pi, k) => {
      _m.multiplyMatrices(people[pi].headM, people[pi].hairExtraL);
      meshes.hairExtra.setMatrixAt(k, _m);
    });
    hatUsers.forEach((pi, k) => meshes.hat.setMatrixAt(k, people[pi].headM));
    bagUsers.forEach((pi, k) => meshes.bag.setMatrixAt(k, people[pi].torsoM));
    updateFishing(time);
    updateDogs(safeDt, time);
  }

  /* ---------------- player collision ---------------- */

  function resolvePlayer(x, z, r) {
    let px = x;
    let pz = z;
    for (const p of people) {
      const pr = p.kind === 'walker' || p.kind === 'kid' ? 0.24 : 0.27;
      const rr = r + pr;
      const dx = px - p.x;
      const dz = pz - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.0001;
        px = p.x + (dx / d) * rr;
        pz = p.z + (dz / d) * rr;
      }
    }
    return [px, pz];
  }

  function info() {
    const states = {};
    let out = 0;
    let bad = 0;
    let phones = 0;
    let umbrellas = 0;
    const list = [];
    for (const p of people) {
      states[p.state] = (states[p.state] || 0) + 1;
      if (p.phoneMode && p.phoneK > 0.5) phones++;
      if (p.umbK > 0.5) umbrellas++;
      const ok = Number.isFinite(p.x) && Number.isFinite(p.z) && p.x >= LAYOUT.bounds.xMin && p.x <= LAYOUT.bounds.xMax && p.z >= LAYOUT.bounds.zMin && p.z <= LAYOUT.bounds.zMax;
      if (!ok) out++;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(p.yaw)) bad++;
      list.push({
        id: p.id,
        kind: p.kind,
        route: p.routeName || null,
        state: p.state,
        x: Math.round(p.x * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        yaw: Math.round(p.yaw * 1000) / 1000,
      });
    }
    return {
      count: N,
      walkers: walkers.length,
      states,
      phones,
      umbrellas,
      umbrellaCarriers: umbUsers.length,
      dogs: dogs.length,
      outOfBounds: out,
      bad,
      people: list,
    };
  }

  // 让静态姿态在首帧前就位（坐姿、垂钓、凭栏），避免从站姿慢慢过渡
  for (let i = 0; i < 45; i++) update(0.03, i * 0.03, null);

  return { group, people, walkers, update, resolvePlayer, info };
}
