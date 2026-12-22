/**
 * 晚风路 · 自动验收脚本
 * 用真实的 Edge（Playwright headless）打开 index.html，真实点击 / 键盘 / 鼠标 / 触屏操作，
 * 检查场景渲染、行走、视角、碰撞、自动散步、界面切换、暂停、声音、多视口与报错。
 *
 * 用法： npm test      （或 node verify.mjs）
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'shots');
fs.mkdirSync(outDir, { recursive: true });
const url = 'file:///' + path.join(__dirname, 'index.html').replace(/\\/g, '/');
const ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (!ok) failed++;
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n, d = 2) => Number(n).toFixed(d);

async function waitReady(page, timeout = 45000) {
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout });
}
async function player(page) {
  return page.evaluate(() => window.__WANFENG__.player);
}
async function mode(page) {
  return page.evaluate(() => window.__WANFENG__.mode);
}
async function holdKey(page, code, ms) {
  await page.keyboard.down(code);
  await sleep(ms);
  await page.keyboard.up(code);
  await sleep(80);
}
function watchErrors(page, bag) {
  page.on('pageerror', (e) => bag.push('[pageerror] ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') bag.push('[console.error] ' + m.text());
  });
  page.on('requestfailed', (r) => bag.push('[requestfailed] ' + r.url()));
}

/* ================================================================== */
/* 1. 桌面端：启动、标题页、开始漫步、行走、视角、暂停等                 */
/* ================================================================== */

async function desktopSuite(browser) {
  console.log('\n=== 桌面端 1600×900 ===');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  watchErrors(page, errs);

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await waitReady(page);
  const bootMs = Date.now() - t0;
  // 全新无头 Edge 进程的首帧要一次性编译全部着色器（冷启动约 12s，机器同时跑游戏 / 占用显卡时可到 20s+），热启动约 2s；这里按冷启动放宽到 30s。
  check('标题页在 30 秒内完成加载（含冷启动着色器编译）', bootMs < 30000, `${bootMs} ms`);
  await sleep(900);

  const menuInfo = await page.evaluate(() => {
    const menu = document.getElementById('menu');
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    return {
      mode: window.__WANFENG__.mode,
      menuVisible: !menu.classList.contains('hidden'),
      loadingHidden: document.getElementById('loading').classList.contains('hidden'),
      btnStart: r('btn-start').toJSON(),
      btnAuto: r('btn-auto').toJSON(),
      vw: innerWidth,
      vh: innerHeight,
      webgl2: window.__WANFENG__.snapshots.renderer.capabilities.isWebGL2,
    };
  });
  check('进入标题页（menu 可见、loading 已隐藏）', menuInfo.mode === 'menu' && menuInfo.menuVisible && menuInfo.loadingHidden);
  check('标题页按钮完整落在视口内', menuInfo.btnStart.right <= menuInfo.vw && menuInfo.btnStart.bottom <= menuInfo.vh && menuInfo.btnStart.left >= 0 && menuInfo.btnStart.top >= 0);
  check('WebGL2 渲染器就绪', menuInfo.webgl2 === true);
  await page.screenshot({ path: path.join(outDir, 'verify_menu.png') });

  // ---- 开始漫步 ----
  await page.click('#btn-start');
  await sleep(700);
  const afterStart = await page.evaluate(() => ({
    mode: window.__WANFENG__.mode,
    locked: window.__WANFENG__.locked,
    fallback: window.__WANFENG__.fallback,
    menuHidden: document.getElementById('menu').classList.contains('hidden'),
    hudVisible: !document.getElementById('hud').classList.contains('hidden'),
    audio: window.__WANFENG__.audioState,
    zone: window.__WANFENG__.zone,
  }));
  check('点击「开始漫步」进入 walk 模式', afterStart.mode === 'walk');
  check('标题页隐去、HUD 出现', afterStart.menuHidden && afterStart.hudVisible);
  check('进入后获得鼠标锁定或进入拖拽视角兜底', afterStart.locked || afterStart.fallback, afterStart.locked ? 'pointer lock' : 'drag fallback');

  // 音频（用户手势后启用）
  try {
    await page.waitForFunction(() => window.__WANFENG__.audioState.state === 'running', null, { timeout: 4000 });
    check('用户手势后程序化环境声启动', true);
  } catch {
    const a = await page.evaluate(() => window.__WANFENG__.audioState);
    check('用户手势后程序化环境声启动', a.state === 'running', JSON.stringify(a));
  }

  // ---- 行走 W / D / A / S ----
  const p0 = await player(page);
  await holdKey(page, 'KeyW', 1200);
  const p1 = await player(page);
  const dW = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('按住 W 向前走（>1.8m）', dW > 1.8 && p1.z < p0.z - 1.5, `位移 ${fmt(dW)}m, z ${fmt(p0.z)}→${fmt(p1.z)}`);

  const p2 = await player(page);
  await holdKey(page, 'KeyD', 600);
  const p3 = await player(page);
  check('按住 D 向右横移', p3.x > p2.x + 0.6, `x ${fmt(p2.x)}→${fmt(p3.x)}`);
  await holdKey(page, 'KeyA', 600);

  const p4 = await player(page);
  await holdKey(page, 'KeyS', 700);
  const p5 = await player(page);
  check('按住 S 向后退', p5.z > p4.z + 0.8, `z ${fmt(p4.z)}→${fmt(p5.z)}`);

  // 方向键也能走
  const pk0 = await player(page);
  await holdKey(page, 'ArrowUp', 500);
  const pk1 = await player(page);
  check('方向键 ↑ 同样可行走', Math.hypot(pk1.x - pk0.x, pk1.z - pk0.z) > 0.6);

  // Shift 快走
  const ps0 = await player(page);
  await page.keyboard.down('ShiftLeft');
  await holdKey(page, 'KeyW', 800);
  await page.keyboard.up('ShiftLeft');
  const ps1 = await player(page);
  const dRun = Math.hypot(ps1.x - ps0.x, ps1.z - ps0.z);
  check('Shift + W 快走（>2.8m / 0.8s）', dRun > 2.8, `位移 ${fmt(dRun)}m`);

  // ---- 视角（鼠标锁定移动 或 拖拽兜底）----
  const lk = await page.evaluate(() => ({ locked: window.__WANFENG__.locked, fallback: window.__WANFENG__.fallback }));
  const yaw0 = (await player(page)).yaw;
  if (lk.locked) {
    await page.mouse.move(800, 450);
    await page.mouse.move(1000, 430, { steps: 10 });
    await sleep(200);
    let yaw1 = (await player(page)).yaw;
    if (Math.abs(yaw1 - yaw0) < 0.02) {
      // 某些 headless 环境锁定后不产生 movementX：用连续派发 mousemove 验证逻辑
      await page.evaluate(() => {
        for (let i = 0; i < 8; i++) document.dispatchEvent(new MouseEvent('mousemove', { movementX: 24, movementY: -4, bubbles: true }));
      });
      await sleep(120);
      yaw1 = (await player(page)).yaw;
    }
    check('鼠标移动改变视角（yaw）', Math.abs(yaw1 - yaw0) > 0.05, `Δyaw ${fmt(yaw1 - yaw0, 3)}`);
  } else {
    await page.mouse.move(800, 450);
    await page.mouse.down();
    await page.mouse.move(980, 440, { steps: 8 });
    await page.mouse.up();
    await sleep(150);
    const yaw1 = (await player(page)).yaw;
    check('拖拽画面改变视角（yaw）', Math.abs(yaw1 - yaw0) > 0.05, `Δyaw ${fmt(yaw1 - yaw0, 3)}`);
  }

  // ---- H 隐藏 HUD ----
  await page.keyboard.press('KeyH');
  await sleep(450);
  const hudHidden = await page.evaluate(() => document.getElementById('hud').classList.contains('hidden'));
  await page.keyboard.press('KeyH');
  await sleep(450);
  const hudShown = await page.evaluate(() => !document.getElementById('hud').classList.contains('hidden'));
  check('H 键隐藏 / 恢复界面', hudHidden && hudShown);

  // ---- M 静音 ----
  await page.keyboard.press('KeyM');
  await sleep(300);
  const soundOff = await page.evaluate(() => ({ on: window.__WANFENG__.audioState.soundOn, label: document.getElementById('sound-label').textContent }));
  await page.keyboard.press('KeyM');
  await sleep(300);
  const soundOn = await page.evaluate(() => ({ on: window.__WANFENG__.audioState.soundOn, label: document.getElementById('sound-label').textContent }));
  check('M 键开关环境声', soundOff.on === false && soundOff.label.includes('关') && soundOn.on === true && soundOn.label.includes('开'));

  // ---- Esc 暂停 / 继续 ----
  await page.keyboard.press('Escape');
  await sleep(400);
  let paused = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, visible: !document.getElementById('pause').classList.contains('hidden') }));
  if (!paused.visible) {
    // 兜底：模拟浏览器接管 Esc 后解除指针锁定
    await page.evaluate(() => document.pointerLockElement && document.exitPointerLock());
    await sleep(450);
    paused = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, visible: !document.getElementById('pause').classList.contains('hidden') }));
  }
  check('Esc / 解除鼠标锁定 → 暂停面板', paused.mode === 'paused' && paused.visible);
  await page.screenshot({ path: path.join(outDir, 'verify_pause.png') });

  await page.click('#btn-resume');
  await sleep(500);
  const resumed = await mode(page);
  check('点击「继续漫步」恢复 walk', resumed === 'walk');

  // ---- 回到标题 ----
  await page.keyboard.press('Escape');
  await sleep(350);
  if ((await mode(page)) !== 'paused') {
    await page.evaluate(() => document.pointerLockElement && document.exitPointerLock());
    await sleep(350);
  }
  await page.click('#btn-title');
  await sleep(500);
  const backTitle = await page.evaluate(() => ({
    mode: window.__WANFENG__.mode,
    menu: !document.getElementById('menu').classList.contains('hidden'),
    pauseHidden: document.getElementById('pause').classList.contains('hidden'),
    hudHidden: document.getElementById('hud').classList.contains('hidden'),
  }));
  check('暂停 → 回到标题页', backTitle.mode === 'menu' && backTitle.menu && backTitle.pauseHidden && backTitle.hudHidden);

  // ---- 自动散步 ----
  await page.click('#btn-auto');
  await sleep(600);
  const auto0 = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, player: window.__WANFENG__.player, pill: !document.getElementById('mode-pill').classList.contains('hidden') }));
  await sleep(2600);
  const auto1 = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, player: window.__WANFENG__.player }));
  const dAuto = Math.hypot(auto1.player.x - auto0.player.x, auto1.player.z - auto0.player.z);
  check('点击「自动散步」进入 auto 模式并沿路径前进', auto0.mode === 'auto' && auto0.pill && auto1.mode === 'auto' && dAuto > 3.5, `2.6s 前进 ${fmt(dAuto)}m`);

  // 跳到江畔步道返程段，确认面向江面
  const uInfo = await page.evaluate(() => {
    const w = window.__WANFENG__;
    const { curve } = w.snapshots;
    let best = 0;
    let bestD = 1e9;
    for (let i = 0; i < 800; i++) {
      const u = i / 800;
      const p = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      if (p.x > 2.3 && tan.z > 0.5) {
        const d = Math.abs(p.z + 62);
        if (d < bestD) {
          bestD = d;
          best = u;
        }
      }
    }
    w.setAutoU(best);
    return { u: best };
  });
  await sleep(2800);
  const riverLeg = await player(page);
  const zoneRiver = await page.evaluate(() => ({ zone: window.__WANFENG__.zone, loc: document.getElementById('loc-cn').textContent, u: window.__WANFENG__.snapshots.curve.getUtoTmapping ? 0 : 0 }));
  // 返程沿 +Z，偏航角应大于 π/2 且朝向江面（+X），即 sin(yaw) < 0 → yaw ∈ (π, π+0.7)
  const yawNorm = ((riverLeg.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const lookRiver = yawNorm > Math.PI - 0.15 && yawNorm < Math.PI + 0.85;
  check('自动散步返程段：沿步道向 +Z 且镜头偏向江面', riverLeg.z > -62 + 2 && lookRiver, `z=${fmt(riverLeg.z)}, yaw=${fmt(yawNorm, 2)} (π≈3.14)`);
  await page.screenshot({ path: path.join(outDir, 'verify_auto_river.png') });

  // 自动散步中按 W 接管
  await holdKey(page, 'KeyW', 500);
  const took = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, pillHidden: document.getElementById('mode-pill').classList.contains('hidden') }));
  check('自动散步中按方向键 → 接管为手动行走', took.mode === 'walk' && took.pillHidden);

  // ---- 分区与文案 ----
  const zoneChecks = [];
  for (const [x, z, id, label] of [
    [-4.2, -18.3, 'snack', '临江小吃部'],
    [2.6, -112, 'xinghe', '星河里'],
    [-2.0, -5, 'wanfeng', '晚风路'],
    [3.0, 5, 'promenade', '江畔步道'],
    [-14.0, -155.5, 'grocery', '星河杂货铺'],
    [-14.0, -171.5, 'restaurant', '江畔小馆'],
    [-14.2, -187.5, 'dessert', '晚风糖水·南岸'],
    [-16.0, -201.5, 'record', '星河唱片行'],
    [25.0, -196.0, 'xinghewan', '星河湾'],
    [65.7, -135.85, 'bridge', '望江桥'],
    [140.0, -150.0, 'wilds', '城外野甸'],
    [157.0, -158.0, 'pond', '镜水塘'],
    [118.0, -165.6, 'dock', '野甸小栈台'],
  ]) {
    await page.evaluate(({ x, z }) => window.__WANFENG__.teleport(x, z, 0.05, 0.03), { x, z });
    await sleep(280);
    const st = await page.evaluate(() => ({ zone: window.__WANFENG__.zone, loc: document.getElementById('loc-cn').textContent }));
    zoneChecks.push(st.zone === id && st.loc === label);
    if (!(st.zone === id && st.loc === label)) console.log('   zone mismatch', { x, z, expect: [id, label], got: st });
  }
  check('十三个区域（小吃部/星河里/晚风路/步道 + 四店 + 星河湾 + 望江桥/野甸/镜水塘/小栈台）识别与 HUD 文案', zoneChecks.every(Boolean));

  // ---- 碰撞：树 ----
  const treeCol = await page.evaluate(() => {
    const list = window.__WANFENG__.snapshots.world.colliders.circles;
    let best = null;
    for (const c of list) {
      if (!best || Math.hypot(c.x - 4.3, c.z - 6) < Math.hypot(best.x - 4.3, best.z - 6)) best = c;
    }
    return best;
  });
  await page.evaluate(({ x, z }) => window.__WANFENG__.teleport(x, z + 2.6, 0, 0.02), treeCol);
  await sleep(150);
  await holdKey(page, 'KeyW', 1500);
  const treeP = await player(page);
  const treeDist = Math.hypot(treeP.x - treeCol.x, treeP.z - treeCol.z);
  check('树干碰撞：不能穿过行道树', treeDist >= treeCol.r + 0.26 && treeP.z > treeCol.z + 0.5, `距树心 ${fmt(treeDist)}m (碰撞半径 ${fmt(treeCol.r + 0.3)}m), z=${fmt(treeP.z)}`);

  // ---- 碰撞：江边栏杆边界 ----
  await page.evaluate(() => window.__WANFENG__.teleport(6.0, -8.0, -Math.PI / 2, 0.0));
  await sleep(150);
  await holdKey(page, 'KeyW', 1500);
  const edgeP = await player(page);
  check('河堤边界：无法越过护栏走进江里', edgeP.x <= 8.29 && edgeP.x >= 7.9, `x=${fmt(edgeP.x)} (上限 8.28)`);

  // ---- 碰撞：长椅 ----
  await page.evaluate(() => window.__WANFENG__.teleport(6.9, 1.5, -Math.PI / 2, 0.0));
  await sleep(150);
  await holdKey(page, 'KeyW', 1100);
  const benchP = await player(page);
  check('长椅碰撞：走到长椅前被挡住', benchP.x <= 7.55, `x=${fmt(benchP.x)} (椅面 xMin≈7.52)`);

  // ---- 关键画面截图 ----
  const snackZ = await page.evaluate(() => window.__WANFENG__.snapshots.world.snackZ);
  const poses = [
    ['verify_start', 3.6, 14.6, 0.03, 0.05],
    ['verify_snack', -3.2, snackZ + 1.2, 1.25, 0.06],
    ['verify_street', -2.2, -30, -0.22, 0.05],
    ['verify_river', 5.6, -44, -1.25, 0.1],
    ['verify_xinghe', 2.6, -111, 0.04, 0.04],
    ['verify_south_street', -2.2, -136, 0.02, 0.05],
    ['verify_pier', 13.5, -168, 0.42, 0.08],
    ['verify_ferris', 15.0, -172, -0.46, 0.36],
    ['verify_crowd_street', 5.0, -27.5, 0.05, 0.02],
    ['verify_crowd_pier', 17.2, -223.6, 0.42, -0.02],
    ['verify_crowd_ferris', 19.2, -191.0, -0.72, 0.26],
    ['verify_shop', -13.6, -170.2, 1.15, 0.02],
    ['verify_bridge', 60.0, -135.85, -Math.PI / 2, 0.02],
    ['verify_bridge_lookback', 118.0, -135.85, Math.PI / 2, 0.03],
    ['verify_wilds_meadow', 148.0, -146.0, -0.5, 0.02],
    ['verify_pond', 154.5, -150.0, -0.85, 0.03],
    ['verify_hamlet', 190.0, -118.0, 0.3, 0.02],
    ['verify_dock', 118.0, -165.6, Math.PI / 2, 0.02],
  ];
  for (const [name, x, z, yaw, pitch] of poses) {
    await page.evaluate(({ x, z, yaw, pitch }) => window.__WANFENG__.teleport(x, z, yaw, pitch), { x, z, yaw, pitch });
    await sleep(500);
    await page.screenshot({ path: path.join(outDir, name + '.png') });
  }

  // 性能 / 渲染统计（最重视角：起点望向整条街 + 星河湾；以及 verify_xinghe 视角）
  await sleep(900);
  const perf = await page.evaluate(() => ({
    fps: window.__WANFENG__.fps,
    info: window.__WANFENG__.renderInfo,
    elapsed: window.__WANFENG__.elapsed,
  }));
  check('帧率 ≥ 40 fps（1600×900 headless + GPU）', perf.fps >= 40, `${perf.fps} fps, calls=${perf.info.calls}, tris=${perf.info.triangles}, tex=${perf.info.textures}`);

  await page.evaluate(() => window.__WANFENG__.teleport(3.6, 14.6, 0.03, 0.05));
  await sleep(2400);
  const perfStart = await page.evaluate(() => ({ fps: window.__WANFENG__.fps, info: window.__WANFENG__.renderInfo }));
  check('起点全城视角帧率 ≥ 40 fps', perfStart.fps >= 40, `${perfStart.fps} fps, calls=${perfStart.info.calls}, tris=${perfStart.info.triangles}`);

  // 望江桥与野甸视角：新增区域也必须流畅
  await page.evaluate(() => window.__WANFENG__.teleport(65.7, -135.85, -Math.PI / 2, 0.02));
  await sleep(2400);
  const perfBridge = await page.evaluate(() => ({ fps: window.__WANFENG__.fps, info: window.__WANFENG__.renderInfo }));
  check('望江桥桥面视角帧率 ≥ 40 fps', perfBridge.fps >= 40, `${perfBridge.fps} fps, calls=${perfBridge.info.calls}, tris=${perfBridge.info.triangles}`);

  await page.evaluate(() => window.__WANFENG__.teleport(160.0, -148.0, -0.85, 0.02));
  await sleep(2400);
  const perfPond = await page.evaluate(() => ({ fps: window.__WANFENG__.fps, info: window.__WANFENG__.renderInfo }));
  check('镜水塘野甸视角帧率 ≥ 40 fps', perfPond.fps >= 40, `${perfPond.fps} fps, calls=${perfPond.info.calls}, tris=${perfPond.info.triangles}`);

  // ---- 天气系统：随机演变（雨天居多）、风与阵风、暴雨 / 雷电、室内避雨 ----
  const w0 = await page.evaluate(() => window.__WANFENG__.weather);
  check('天气随机演变（自动、雨天长期占比 ≥ 65%、始终有风）',
    w0 && w0.mode === 'auto' && w0.auto === true && w0.rainShare >= 0.65 && w0.wind >= 0.25 && w0.windNow > 0,
    JSON.stringify(w0));
  const chipLabel = await page.evaluate(() => document.getElementById('weather-label').textContent);
  check('HUD 天气芯片显示当前天气', chipLabel === w0.label, `${chipLabel} / ${w0.label}`);

  await page.evaluate(() => window.__WANFENG__.setWeather('storm'));
  await page.waitForFunction(() => window.__WANFENG__.weather.rain > 0.8, null, { timeout: 15000 });
  await sleep(1200);
  const wStorm = await page.evaluate(() => ({ w: window.__WANFENG__.weather, fps: window.__WANFENG__.fps, info: window.__WANFENG__.renderInfo }));
  check('暴雨：雨强拉满、雨丝与地面水花出现、不拖帧',
    wStorm.w.rain > 0.8 && wStorm.w.drops > 800 && wStorm.w.splashes > 0 && wStorm.fps >= 40,
    `rain=${wStorm.w.rain} drops=${wStorm.w.drops} splashes=${wStorm.w.splashes} ${wStorm.fps} fps, tris=${wStorm.info.triangles}`);
  // 风：暴雨时风强拉高，阵风让 windNow 随时间起伏
  const gustSamples = [wStorm.w.gust];
  const windNowSamples = [wStorm.w.windNow];
  for (let i = 0; i < 4; i++) {
    await sleep(450);
    const g = await page.evaluate(() => ({ gust: window.__WANFENG__.weather.gust, windNow: window.__WANFENG__.weather.windNow }));
    gustSamples.push(g.gust);
    windNowSamples.push(g.windNow);
  }
  const gustRange = Math.max(...gustSamples) - Math.min(...gustSamples);
  const wWind = await page.evaluate(() => window.__WANFENG__.weather);
  check('有风：暴雨时风强够大、阵风一阵一阵地起伏',
    wWind.wind > 0.85 && Math.max(...windNowSamples) > 0.8 && gustRange > 0.015,
    `wind=${wWind.wind} windNow=${windNowSamples.map((v) => fmt(v)).join(' → ')} gust=${gustSamples.join(' → ')} range=${gustRange.toFixed(3)}`);
  // 室内避雨：走进星河杂货铺，雨声变闷、店内的雨滴 / 水花被室内体积裁掉（门外 / 窗外仍有雨）
  await page.evaluate(() => window.__WANFENG__.teleport(-15.5, -155.5, Math.PI / 2, 0.02));
  const inShop = await page.waitForFunction(
    () => { const w = window.__WANFENG__.weather; return w.indoor > 0.9 && w.rainInside > 0 && w.splashInside > 0 && w.drops > 0; },
    null, { timeout: 6000 },
  ).then(() => true).catch(() => false);
  check('室内避雨：商店里的雨滴与水花被裁掉、门外仍在下雨', inShop, JSON.stringify(await page.evaluate(() => window.__WANFENG__.weather)));
  await page.evaluate(() => window.__WANFENG__.teleport(-8.6, -155.5, Math.PI / 2, 0.02));
  const outShop = await page.waitForFunction(
    () => { const w = window.__WANFENG__.weather; return w.indoor < 0.05 && w.drops > 800 && w.splashes > 0 && w.rainInside > 0; },
    null, { timeout: 6000 },
  ).then(() => true).catch(() => false);
  check('走出商店：室外雨丝与水花齐全、屋里的雨仍被裁掉', outShop, JSON.stringify(await page.evaluate(() => window.__WANFENG__.weather)));
  const gotFlash = await page.waitForFunction(() => window.__WANFENG__.weather.flash > 0, null, { timeout: 30000 }).then(() => true).catch(() => false);
  check('暴雨有雷：10~30 秒内出现闪电亮帧', gotFlash);

  // 天气全自动：没有手动切换，按 T 不改变天气，天色只按自己的节奏随机走
  await page.evaluate(() => window.__WANFENG__.setWeather('auto'));
  await sleep(500);
  const beforeT = await page.evaluate(() => { const w = window.__WANFENG__.weather; return { mode: w.mode, label: w.label }; });
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('KeyT');
    await sleep(180);
  }
  const afterT = await page.evaluate(() => { const w = window.__WANFENG__.weather; return { mode: w.mode, label: w.label }; });
  check('没有手动换天气：按 T 不改变天气，天色自己随机走',
    beforeT.mode === 'auto' && afterT.mode === 'auto' && afterT.label === beforeT.label && afterT.label !== '',
    `${beforeT.label} → ${afterT.label}`);

  await sleep(200);

  // ---- 夜空与流星雨：深夜银河 / 流星 / 许愿 / 渔火 / Y 键 ----
  const n0 = await page.evaluate(() => window.__WANFENG__.night);
  check('夜色系统就位（自动模式在呼吸）', n0 && n0.auto && n0.night <= 0.9 && typeof n0.meteorsSeen === 'number', JSON.stringify(n0));
  // 起点抬头看：切到深夜，银河亮星与流星池可见且不拖帧
  await page.evaluate(() => { window.__WANFENG__.setNight(1); window.__WANFENG__.teleport(3.6, 14.6, 0.03, 1.2); });
  await sleep(3600);
  const nNight = await page.evaluate(() => ({ n: window.__WANFENG__.night, fps: window.__WANFENG__.fps, info: window.__WANFENG__.renderInfo }));
  check('深夜：夜色拉满、抬头看星不拖帧（≥40fps）', nNight.n.night > 0.8 && nNight.fps >= 40, `night=${nNight.n.night}, ${nNight.fps} fps, tris=${nNight.info.triangles}`);
  // 蓝调时刻：黄昏 → 深夜的中段（粉紫晚霞云 + 深蓝星空同框，参考视频的招牌画面）
  await page.evaluate(() => window.__WANFENG__.setNight(0.6));
  const seenBlue = await page.waitForFunction(() => { const n = window.__WANFENG__.night.night; return n > 0.5 && n < 0.74; }, null, { timeout: 20000 }).then(() => true).catch(() => false);
  const nBlue = await page.evaluate(() => ({ n: window.__WANFENG__.night, fps: window.__WANFENG__.fps }));
  check('蓝调时刻：夜色中段（粉云与星空同框）画面正常不掉帧', seenBlue && nBlue.fps >= 40, `night=${nBlue.n.night}, ${nBlue.fps} fps`);
  // 回深夜继续测流星雨
  await page.evaluate(() => window.__WANFENG__.setNight(1));
  await page.waitForFunction(() => window.__WANFENG__.night.night > 0.92, null, { timeout: 20000 }).catch(() => {});
  // 流星雨：强制爆发，4 秒内应见到活跃流星
  await page.evaluate(() => window.__WANFENG__.forceShower());
  const seenMeteor = await page.waitForFunction(() => window.__WANFENG__.night.meteorsActive > 0 || window.__WANFENG__.night.meteorsSeen > 0, null, { timeout: 6000 }).then(() => true).catch(() => false);
  check('流星雨：爆发后出现流星', seenMeteor, JSON.stringify(await page.evaluate(() => window.__WANFENG__.night)));
  // 保持抬头，等看见 3 颗流星 -> 自动记入「对着流星许了愿」
  const wished = await page.waitForFunction(() => window.__WANFENG__.journal.includes('meteor'), null, { timeout: 30000 }).then(() => true).catch(() => false);
  check('抬头看 3 颗流星：手账记下「对着流星许了愿」', wished, JSON.stringify(await page.evaluate(() => window.__WANFENG__.night)));
  // 走到江边等夜渔船的灯 -> 「望见江心一点渔火」
  await page.evaluate(() => window.__WANFENG__.teleport(7.5, -34, -1.2, 0.1));
  const boatSeen = await page.waitForFunction(() => window.__WANFENG__.journal.includes('fishing'), null, { timeout: 20000 }).then(() => true).catch(() => false);
  check('夜里走到江边：望见江心渔火并记入手账', boatSeen, JSON.stringify(await page.evaluate(() => window.__WANFENG__.night)));
  // Y 键循环：深夜 -> 黄昏（等渐变落下来）-> 自动
  await page.keyboard.press('KeyY');
  await page.waitForFunction(() => window.__WANFENG__.night.night < 0.35, null, { timeout: 4000 }).then(() => true).catch(() => false);
  await page.keyboard.press('KeyY');
  await sleep(320);
  const yAuto = await page.evaluate(() => window.__WANFENG__.night);
  check('Y 键循环夜色：深夜 -> 黄昏 -> 自动', yAuto.auto && yAuto.night < 0.5, `auto=${yAuto.auto}, night=${yAuto.night}`);
  // 自动 -> 蓝调：再按一次 Y 进入蓝调时刻
  await page.keyboard.press('KeyY');
  const yBlue = await page.waitForFunction(() => { const n = window.__WANFENG__.night; return !n.auto && n.night > 0.42 && n.night < 0.85; }, null, { timeout: 20000 }).then(() => true).catch(() => false);
  check('Y 键循环夜色：自动 -> 蓝调时刻', yBlue, JSON.stringify(await page.evaluate(() => window.__WANFENG__.night)));
  // 回到自动夜色并把视角放平，别影响后续用例
  await page.evaluate(() => { window.__WANFENG__.setNight('auto'); window.__WANFENG__.teleport(3.6, 14.6, 0.03, 0.05); });
  await sleep(400);

  check('桌面端无 console.error / pageerror / 资源加载失败', errs.length === 0, errs.slice(0, 6).join(' | '));
  await ctx.close();
  return { perf };
}

/* ================================================================== */
/* 2. 小桌面视口 1024×600                                              */
/* ================================================================== */

async function smallDesktopSuite(browser) {
  console.log('\n=== 小桌面视口 1024×600 ===');
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 600 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  watchErrors(page, errs);
  await page.goto(url, { waitUntil: 'load' });
  await waitReady(page);
  await sleep(700);
  const layout = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect().toJSON();
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
      btnStart: r('btn-start'),
      btnAuto: r('btn-auto'),
      foot: document.querySelector('.menu-foot').getBoundingClientRect().toJSON(),
      inner: document.querySelector('.menu-inner').getBoundingClientRect().toJSON(),
    };
  });
  check('1024×600 无页面滚动溢出', layout.scrollW <= layout.vw && layout.scrollH <= layout.vh);
  check('1024×600 按钮与页脚不重叠且在视口内',
    layout.btnStart.bottom <= layout.foot.top && layout.btnAuto.right <= layout.vw && layout.foot.bottom <= layout.vh && layout.inner.top >= 0,
    `btn.bottom=${fmt(layout.btnStart.bottom)} foot.top=${fmt(layout.foot.top)}`);
  await page.screenshot({ path: path.join(outDir, 'verify_1024_menu.png') });
  await page.click('#btn-start');
  await sleep(800);
  const hud = await page.evaluate(() => {
    const top = document.querySelector('.hud-top').getBoundingClientRect().toJSON();
    const bottom = document.querySelector('.hud-bottom').getBoundingClientRect().toJSON();
    return { mode: window.__WANFENG__.mode, top, bottom, vh: innerHeight, vw: innerWidth };
  });
  check('1024×600 进入游戏后 HUD 正常', hud.mode === 'walk' && hud.bottom.bottom <= hud.vh && hud.top.top >= 0);
  await page.screenshot({ path: path.join(outDir, 'verify_1024_walk.png') });
  check('小桌面视口无报错', errs.length === 0, errs.slice(0, 4).join(' | '));
  await ctx.close();
}

/* ================================================================== */
/* 3. 手机竖屏 390×844（触屏）                                          */
/* ================================================================== */

async function mobileSuite(browser) {
  console.log('\n=== 手机触屏 390×844 ===');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const errs = [];
  watchErrors(page, errs);
  await page.goto(url, { waitUntil: 'load' });
  await waitReady(page);
  await sleep(900);
  const layout = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect().toJSON();
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      btnStart: r('btn-start'),
      btnAuto: r('btn-auto'),
      foot: document.querySelector('.menu-foot').getBoundingClientRect().toJSON(),
      coarse: matchMedia('(pointer: coarse)').matches,
    };
  });
  check('手机竖屏无横向溢出', layout.scrollW <= layout.vw);
  check('手机端按钮不超出屏幕且位于页脚上方',
    layout.btnStart.right <= layout.vw && layout.btnStart.left >= 0 && layout.btnAuto.bottom <= layout.foot.top && layout.foot.bottom <= layout.vh,
    `auto.bottom=${fmt(layout.btnAuto.bottom)} foot.top=${fmt(layout.foot.top)}`);
  await page.screenshot({ path: path.join(outDir, 'verify_mobile_menu.png') });

  await page.tap('#btn-auto');
  await sleep(2800);
  const auto = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, player: window.__WANFENG__.player }));
  check('手机端点击「自动散步」可运行', auto.mode === 'auto');

  // 触屏接管：点一下画面 → walk，摇杆出现
  await page.touchscreen.tap(200, 420);
  await sleep(600);
  const walkState = await page.evaluate(() => ({
    mode: window.__WANFENG__.mode,
    fallback: window.__WANFENG__.fallback,
    joy: !document.getElementById('joy').classList.contains('hidden'),
    hudBottom: document.querySelector('.hud-bottom').getBoundingClientRect().toJSON(),
    vh: innerHeight,
  }));
  check('手机端点按画面从自动散步接管为手动', walkState.mode === 'walk');
  check('手机端显示虚拟摇杆', walkState.joy === true);

  // 拖动摇杆：从摇杆中心向上拖 → 前进
  const joy = await page.evaluate(() => document.getElementById('joy').getBoundingClientRect().toJSON());
  const jx = joy.left + joy.width / 2;
  const jy = joy.top + joy.height / 2;
  const before = await player(page);
  // 用 CDP 触摸序列拖动摇杆
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 1 }] });
  for (let i = 1; i <= 5; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx, y: jy - i * 7, id: 1 }] });
    await sleep(40);
  }
  await sleep(900);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(200);
  const after = await player(page);
  const dJoy = Math.hypot(after.x - before.x, after.z - before.z);
  check('虚拟摇杆向上拖动可向前走', dJoy > 0.8, `位移 ${fmt(dJoy)}m`);

  // 触屏拖动画面转视角
  const yawA = (await player(page)).yaw;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 250, y: 360, id: 2 }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 250 + i * 14, y: 360, id: 2 }] });
    await sleep(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(250);
  const yawB = (await player(page)).yaw;
  check('触屏拖动画面可转动视角', Math.abs(yawB - yawA) > 0.08, `Δyaw=${fmt(yawB - yawA, 3)}`);
  await page.screenshot({ path: path.join(outDir, 'verify_mobile_walk.png') });

  check('手机端无报错', errs.length === 0, errs.slice(0, 4).join(' | '));
  await ctx.close();
}

/* ================================================================== */
/* 4. 城市互动：骑车 / 进店吃饭 / 摩天轮 / 撸猫 / 手账 / 新片区边界       */
/* ================================================================== */

async function interactionSuite(browser) {
  console.log('\n=== 城市互动：星河湾 / 骑车 / 进店 / 摩天轮 / 撸猫 / 手账 ===');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  watchErrors(page, errs);
  await page.goto(url, { waitUntil: 'load' });
  await waitReady(page, 45000);
  await sleep(700);
  await page.click('#btn-start');
  await sleep(700);

  const W = (fn, arg) => page.evaluate(fn, arg);
  const tp = async (x, z, yaw = 0.02, pitch = 0.02) => {
    await W(({ x, z, yaw, pitch }) => window.__WANFENG__.teleport(x, z, yaw, pitch), { x, z, yaw, pitch });
    await sleep(280);
  };
  const snap = () => W(() => {
    const w = window.__WANFENG__;
    return {
      p: w.player, zone: w.zone, loc: document.getElementById('loc-cn').textContent,
      prompt: w.prompt, bike: w.bike, bikes: w.bikes, ride: w.ride, seat: w.seat, action: w.action,
      journal: w.journal, cats: w.cats, hearts: w.hearts,
      toast: document.getElementById('toast-cn').textContent,
      journalText: document.getElementById('journal-count').textContent,
    };
  });
  const waitActionDone = (timeout = 7000) => page.waitForFunction(() => window.__WANFENG__.action === null, null, { timeout });
  const press = async (code, ms = 260) => { await page.keyboard.press(code); await sleep(ms); };

  // ---- 互动点总览 ----
  const inter = await W(() => window.__WANFENG__.interactables.map((i) => i.kind));
  const kinds = new Set(inter);
  const needKinds = ['bench', 'vending', 'postbox', 'snack', 'cat', 'buy', 'shop-seat', 'listen', 'ferris'];
  check('互动点覆盖长椅/售货机/邮筒/小吃/猫/店铺/摩天轮/栈桥', needKinds.every((k) => kinds.has(k)), `${inter.length} 个互动点`);
  const bikeCount = await W(() => window.__WANFENG__.bikes.length);
  const bikeKinds = await W(() => window.__WANFENG__.bikes.map((b) => b.kind));
  const shopIds = await W(() => window.__WANFENG__.shops);
  check('十辆可骑车辆（5 单车 + 5 电动车）+ 四间可进入店铺',
    bikeCount === 10 && bikeKinds.filter((k) => k === 'bike').length === 5 && bikeKinds.filter((k) => k === 'ebike').length === 5 && shopIds.length === 4,
    `bikes=${bikeCount} (${bikeKinds.join(',')}), shops=${shopIds.join(',')}`);

  // ---- 骑车 ----
  await tp(6.2, 12.9, 0.22);
  let s = await snap();
  check('靠近单车出现「骑上自行车」提示', s.prompt.visible && s.prompt.target === 'bike:bike-0' && s.prompt.label.includes('骑上自行车'), s.prompt.label);
  await press('KeyF', 320);
  s = await snap();
  check('按 F 上车：进入骑行并记入手账', s.bike.riding && s.journal.includes('bike') && Math.abs(s.p.camY - (0.13 + 1.62)) < 0.04, `camY=${fmt(s.p.camY)}, journal=${s.journal.join(',')}`);
  check('骑行提示显示下车与车铃', s.prompt.visible && s.prompt.label.includes('下车') && s.prompt.label.includes('车铃'), s.prompt.label);
  const b0 = s.bike;
  await holdKey(page, 'KeyW', 1100);
  s = await snap();
  const dBike = Math.hypot(s.bike.x - b0.x, s.bike.z - b0.z);
  check('W 加速骑行（>2.5m）', s.bike.speed > 2.0 && dBike > 2.5, `speed=${fmt(s.bike.speed)} 位移 ${fmt(dBike)}m`);
  const yawBefore = s.bike.yaw;
  await holdKey(page, 'KeyA', 500);
  s = await snap();
  check('A 转向改变车头朝向', Math.abs(s.bike.yaw - yawBefore) > 0.25, `Δyaw=${fmt(s.bike.yaw - yawBefore, 2)}`);
  await press('KeyB', 140);
  await press('Space', 140);
  s = await snap();
  const bikePark = { x: s.bike.x, z: s.bike.z };
  await press('KeyF', 360);
  s = await snap();
  check('按 F 下车：车留在原地、玩家站到车旁',
    !s.bike.riding && Math.hypot(s.bikes[0].x - bikePark.x, s.bikes[0].z - bikePark.z) < 0.2 &&
    Math.hypot(s.p.x - bikePark.x, s.p.z - bikePark.z) > 0.4 && Math.abs(s.p.camY - (0.13 + 1.62)) < 0.07,
    `车 (${fmt(s.bikes[0].x)},${fmt(s.bikes[0].z)}) 人 (${fmt(s.p.x)},${fmt(s.p.z)})`);
  check('下车后提示可重新上车', s.prompt.visible && !!s.prompt.target && s.prompt.target.startsWith('bike:'), s.prompt.label);
  await press('KeyF', 300);
  s = await snap();
  check('再次按 F 可重新上车', s.bike.riding);
  await press('KeyF', 320);

  // ---- 电动车：更快，猫会从车座上跳开 ----
  const snackZv = await W(() => window.__WANFENG__.snapshots.world.snackZ);
  await tp(-7.3, snackZv + 4.95, -Math.PI / 2);
  s = await snap();
  const catOnSeat = s.cats.find((c) => c.id === 'cat-2');
  check('靠近电动车出现「骑上电动车」提示', s.prompt.visible && s.prompt.target === 'bike:ebike-0' && s.prompt.label.includes('骑上电动车'), s.prompt.label);
  await press('KeyF', 340);
  s = await snap();
  const catOff = s.cats.find((c) => c.id === 'cat-2');
  const catHop = catOnSeat && catOff ? Math.hypot(catOff.x - catOnSeat.x, catOff.z - catOnSeat.z) : 0;
  check('骑上电动车：kind=ebike、眼高 1.66，座位上的猫跳到一旁',
    s.bike.riding && s.bike.kind === 'ebike' && Math.abs(s.p.camY - (0.13 + 1.66)) < 0.05 && catHop > 0.8,
    `camY=${fmt(s.p.camY)}, 猫位移 ${fmt(catHop)}m`);
  const e0 = s.bike;
  await holdKey(page, 'KeyW', 1400);
  s = await snap();
  check('电动车 W 加速到 6.5+（比跑步 5.3 快）', s.bike.speed > 6.5 && Math.hypot(s.bike.x - e0.x, s.bike.z - e0.z) > 4, `speed=${fmt(s.bike.speed)}`);
  await page.keyboard.down('ShiftLeft');
  await holdKey(page, 'KeyW', 1600);
  await page.keyboard.up('ShiftLeft');
  s = await snap();
  check('Shift 拧电门到 9.5+（比单车 8.4 快）', s.bike.speed > 9.5, `speed=${fmt(s.bike.speed)}`);
  await press('KeyF', 320);

  // ---- 骑车过望江桥 ----
  await tp(2.1, -139.2, -Math.PI / 2);
  s = await snap();
  check('路口的单车正对望江桥', s.prompt.visible && s.prompt.target === 'bike:bike-1', s.prompt.label);
  await press('KeyF', 340);
  s = await snap();
  await holdKey(page, 'KeyW', 5000);
  s = await snap();
  const onBridge = s.zone === 'bridge' && s.bike.x > 20 && s.p.camY > 2.2;
  check('骑车向西上桥：zone=望江桥、桥面升高', onBridge, `x=${fmt(s.bike.x)}, zone=${s.zone}, camY=${fmt(s.p.camY)}`);
  await press('KeyF', 320);

  // ---- 野甸与动物 ----
  const wCounts = await W(() => window.__WANFENG__.wildlife.counts);
  check('野甸动物齐活：白鹭9/野鸭8/野兔8/松鼠4/小鹿4/蝴蝶30/萤火虫120/飞鸟16',
    wCounts.egret === 9 && wCounts.duck === 8 && wCounts.rabbit === 8 && wCounts.squirrel === 4 && wCounts.deer === 4 && wCounts.butterfly === 30 && wCounts.firefly === 120 && wCounts.bird === 16,
    JSON.stringify(wCounts));
  const wMove1 = await W(() => {
    const w = window.__WANFENG__.wildlife;
    return { rabbits: w.rabbits.map((r) => [r.x, r.z]), ducks: w.ducks.map((d) => [d.x, d.z]) };
  });
  await sleep(2400);
  const wGeo = await W(() => {
    const w = window.__WANFENG__.wildlife;
    const pond = w.pond;
    const land = [...w.rabbits, ...w.squirrels, ...w.deer];
    return {
      landOk: land.every((a) => a.x > 123.5 && a.x < 224.5 && a.z > -188.5 && a.z < -85.5),
      landGrounded: land.every((a) => a.y > -0.6 && a.y < 4.5),
      duckOk: w.ducks.every((d) => Math.hypot(d.x - pond.x, d.z - pond.z) < pond.r - 0.3),
      duckY: Math.min(...w.ducks.map((d) => d.y)),
      egretOk: w.egrets.every((e) => (e.state === 'fly' ? e.y > 5 : true)),
      flyCount: w.egrets.filter((e) => e.state === 'fly').length,
    };
  });
  const wMove2 = await W(() => window.__WANFENG__.wildlife.ducks.map((d) => [d.x, d.z]));
  const duckMoved = Math.max(...wMove2.map((d, i) => Math.hypot(d[0] - wMove1.ducks[i][0], d[1] - wMove1.ducks[i][1])));
  check('动物各就各位：走兽在野甸地面、野鸭在塘里游动、白鹭有盘旋',
    wGeo.landOk && wGeo.landGrounded && wGeo.duckOk && wGeo.duckY > 0 && wGeo.egretOk && wGeo.flyCount >= 2 && duckMoved > 0.5,
    `鸭子最大移动 ${fmt(duckMoved)}m, 盘旋白鹭 ${wGeo.flyCount} 只`);
  const wildsInfo = await W(() => window.__WANFENG__.wilds);
  const bridgeGapOk = await W(() => {
    const w = window.__WANFENG__;
    return w.snapshots.world.colliders.boxes.some((b) => b.xMin >= 8 && b.xMax > 120 && b.zMin <= -141 && b.zMax >= -140.5);
  });
  check('骑车去野外：桥侧隐形墙封住江面缺口，桥/塘/树信息齐全',
    !!bridgeGapOk && !!wildsInfo && !!wildsInfo.bridge && !!wildsInfo.pond && wildsInfo.trees >= 18,
    JSON.stringify(wildsInfo));

  // ---- 四间店铺：从门洞进入 + 墙体碰撞 ----
  const shopList = [
    ['grocery', -155.5, '星河杂货铺'],
    ['restaurant', -171.5, '江畔小馆'],
    ['dessert', -187.5, '晚风糖水·南岸'],
    ['record', -201.5, '星河唱片行'],
  ];
  let allEntered = true;
  let allZones = true;
  const enterDetail = [];
  for (const [id, doorZ, label] of shopList) {
    await tp(-7.6, doorZ, Math.PI / 2);
    await holdKey(page, 'KeyW', 1500);
    const st = await snap();
    allEntered = allEntered && st.p.x < -11.5;
    allZones = allZones && st.zone === id && st.loc === label;
    enterDetail.push(`${id}:x=${fmt(st.p.x)},zone=${st.zone}`);
  }
  check('四间店铺都可从门洞走进室内', allEntered, enterDetail.join(' '));
  check('店内区域识别与 HUD 文案（杂货铺/小馆/糖水/唱片行）', allZones);
  await tp(-8.6, -168.5, Math.PI / 2);
  await holdKey(page, 'KeyW', 1000);
  s = await snap();
  check('店铺外墙不可穿行（只能走门洞）', s.p.x > -10.25, `x=${fmt(s.p.x)}`);

  // ---- 小馆：落座 + 吃阳春面 ----
  await tp(-14.0, -169.0, Math.PI);
  s = await snap();
  check('靠近小馆餐桌出现「坐下吃一碗热汤面」', s.prompt.visible && s.prompt.target === 'restaurant-seat' && s.prompt.label.includes('热汤面'), s.prompt.label);
  await press('KeyF', 320);
  s = await snap();
  check('落座：镜头降到桌边高度并提示动筷', s.seat && s.seat.kind === 'shop-seat' && Math.abs(s.p.camY - 1.35) < 0.08 && s.prompt.label.includes('动筷'), `camY=${fmt(s.p.camY)}, ${s.prompt.label}`);
  await press('KeyF', 380);
  s = await snap();
  check('动筷：出现带进度的吃饭动作', s.action && s.action.type === 'eat' && s.action.progress > 0.02 && s.prompt.visible, s.action ? `progress=${fmt(s.action.progress)}` : 'no action');
  await waitActionDone(7000);
  await sleep(180);
  s = await snap();
  check('吃完阳春面：解锁手账并弹出提示', s.journal.includes('restaurant') && s.seat && s.seat.done && s.toast.includes('阳春面'), s.toast);
  await press('KeyF', 320);
  s = await snap();
  check('起身回到桌旁过道并恢复站姿眼高', s.seat === null && s.p.x > -13.4 && Math.abs(s.p.camY - 1.81) < 0.08, `x=${fmt(s.p.x)}, z=${fmt(s.p.z)}, camY=${fmt(s.p.camY)}`);

  // ---- 糖水店：喝桂花酒酿 ----
  await tp(-14.2, -186.0, Math.PI);
  s = await snap();
  check('靠近糖水店圆桌出现喝糖水提示', s.prompt.visible && s.prompt.target === 'dessert-seat' && s.prompt.label.includes('糖水'), s.prompt.label);
  await press('KeyF', 300);
  await press('KeyF', 260);
  await waitActionDone(7000);
  await sleep(180);
  s = await snap();
  check('喝完桂花酒酿：解锁手账', s.journal.includes('dessert') && s.toast.includes('桂花'), s.toast);
  await press('KeyF', 300);

  // ---- 杂货铺：买热可可 ----
  await tp(-13.55, -159.8, Math.PI);
  s = await snap();
  check('杂货铺柜台提示买热可可', s.prompt.visible && s.prompt.target === 'grocery' && s.prompt.label.includes('热可可'), s.prompt.label);
  await press('KeyF', 320);
  s = await snap();
  const buyBusy = !!(s.action && s.action.type === 'buy');
  await waitActionDone(5000);
  await sleep(180);
  s = await snap();
  check('买热可可：有进度动作并解锁手账', buyBusy && s.journal.includes('grocery') && s.toast.includes('热可可'), s.toast);

  // ---- 唱片行：听一张黑胶 ----
  await tp(-18.0, -201.5, Math.PI / 2);
  s = await snap();
  check('唱片行试听台提示听黑胶', s.prompt.visible && s.prompt.target === 'record' && s.prompt.label.includes('黑胶'), s.prompt.label);
  await press('KeyF', 320);
  s = await snap();
  const listenBusy = !!(s.action && s.action.type === 'listen');
  await waitActionDone(5000);
  await sleep(180);
  s = await snap();
  check('听黑胶：有进度动作并解锁手账', listenBusy && s.journal.includes('record') && s.toast.includes('黑胶'), s.toast);

  // ---- 临江小吃部：外带小笼包 ----
  const snackZ = await W(() => window.__WANFENG__.snapshots.world.snackZ);
  await tp(-8.72, snackZ + 0.25, Math.PI / 2);
  s = await snap();
  check('临江小吃部提示外带小笼包', s.prompt.visible && s.prompt.target === 'snack', s.prompt.label);
  await press('KeyF', 250);
  await waitActionDone(5000);
  await sleep(180);
  s = await snap();
  check('外带小笼包：解锁手账', s.journal.includes('snack') && s.toast.includes('小笼包'), s.toast);

  // ---- 栈桥：长椅、售货机、邮筒 ----
  await tp(20.0, -228.2, Math.PI);
  s = await snap();
  check('栈桥长椅提示坐下歇脚', s.prompt.visible && s.prompt.target === 'pier-bench-0', s.prompt.label);
  await press('KeyF', 340);
  s = await snap();
  check('长椅落座：镜头降低并解锁手账', s.seat && s.seat.kind === 'bench' && s.journal.includes('bench') && s.p.camY < 1.35, `camY=${fmt(s.p.camY)}`);
  await press('KeyF', 320);
  s = await snap();
  check('从长椅起身', s.seat === null && Math.abs(s.p.camY - 1.81) < 0.08, `z=${fmt(s.p.z)}, camY=${fmt(s.p.camY)}`);

  await tp(42.97, -218, -Math.PI / 2);
  s = await snap();
  check('栈桥售货机提示买热饮', s.prompt.visible && s.prompt.target === 'vending-pier', s.prompt.label);
  await press('KeyF', 250);
  await waitActionDone(5000);
  await sleep(180);
  s = await snap();
  check('栈桥售货机买热饮：解锁手账', s.journal.includes('vending') && s.toast.includes('热饮'), s.toast);

  await tp(11.6, -221.2, -Math.PI / 2);
  s = await snap();
  check('栈桥邮筒提示寄明信片', s.prompt.visible && s.prompt.target === 'postbox-pier', s.prompt.label);
  await press('KeyF', 250);
  await waitActionDone(5000);
  await sleep(180);
  s = await snap();
  check('栈桥邮筒寄明信片：解锁手账', s.journal.includes('postbox') && s.toast.includes('明信片'), s.toast);

  // ---- 撸猫 ----
  await tp(33.3, -228.6, 0.3);
  s = await snap();
  check('靠近栈桥小猫提示摸摸', s.prompt.visible && s.prompt.target === 'cat-4' && s.prompt.label.includes('摸摸小猫'), s.prompt.label);
  await press('KeyF', 240);
  s = await snap();
  const cat4 = s.cats.find((c) => c.id === 'cat-4');
  check('按 F 撸猫：小猫弹跳、冒出爱心、解锁手账', cat4.react > 0.5 && s.hearts > 0 && s.journal.includes('cat'), `react=${fmt(cat4.react)}, hearts=${s.hearts}`);
  const catToast1 = s.toast;
  await press('KeyF', 200);
  s = await snap();
  check('冷却期间再按 F 只提示小猫眯眼', s.toast.includes('眯起眼睛') && s.toast !== catToast1, s.toast);
  await W(() => window.__WANFENG__.teleport(33.0, -228.0, -0.65, -0.42));
  await sleep(420);
  await page.screenshot({ path: path.join(outDir, 'verify_cat.png') });

  // ---- 摩天轮 ----
  await tp(24.2, -196, -Math.PI / 2);
  s = await snap();
  check('摩天轮登舱口提示坐一圈', s.prompt.visible && s.prompt.target === 'ferris' && s.prompt.label.includes('摩天轮'), s.prompt.label);
  await press('KeyF', 350);
  s = await snap();
  check('按 F 登上摩天轮吊舱', s.ride !== null && s.prompt.visible && s.prompt.label.includes('摩天轮'), s.ride ? `舱 ${s.ride.index}` : 'no ride');
  await press('KeyF', 160);
  const early = await snap();
  check('吊舱刚离地时按 F 不会中途掉下去', early.ride !== null && early.toast.includes('吊舱刚离地'), early.toast);
  const boardCamY = early.ride ? early.ride.camY : 0;
  await sleep(900);
  const mid = await snap();
  check('吊舱带着镜头缓缓转动', mid.ride && mid.ride.travel > 0.2 && Math.abs(mid.ride.camY - boardCamY) > 0.2, `camY ${fmt(boardCamY)}→${fmt(mid.ride && mid.ride.camY)}, travel=${fmt(mid.ride && mid.ride.travel)}`);
  await W(() => window.__WANFENG__.setTimeScale(4));
  await page.waitForFunction(() => window.__WANFENG__.ride === null, null, { timeout: 15000 });
  await W(() => window.__WANFENG__.setTimeScale(1));
  await sleep(280);
  s = await snap();
  check('坐满一圈自动落地：回到登舱口并解锁手账',
    Math.hypot(s.p.x - 24.55, s.p.z + 196) < 0.06 && Math.abs(s.p.camY - 1.81) < 0.08 && s.journal.includes('ferris') && s.toast.includes('一圈星河'),
    `p=(${fmt(s.p.x)},${fmt(s.p.z)}), camY=${fmt(s.p.camY)}, ${s.toast}`);

  // ---- 手账 UI ----
  await press('KeyJ', 480);
  const jui = await W(() => ({
    open: document.getElementById('journal').classList.contains('open'),
    done: document.querySelectorAll('#journal-list li.done').length,
    total: document.querySelectorAll('#journal-list li').length,
    text: document.getElementById('journal-count').textContent,
  }));
  check('J 键展开晚风手账：13 项清单、本局解锁的全部点亮（夜空 2 项已在桌面套件走真实流程验证）',
    jui.open && jui.total === 13 && jui.done >= 11 && jui.text === `${jui.done}/13`, `${jui.done}/${jui.total}, ${jui.text}`);
  await page.screenshot({ path: path.join(outDir, 'verify_journal.png') });
  await press('KeyJ', 320);
  const juiClosed = await W(() => document.getElementById('journal').classList.contains('open'));
  check('再按 J 收起手账清单', juiClosed === false);

  // ---- 新片区边界：栈桥三面与树篱 ----
  await tp(25, -228.2, 0);
  await holdKey(page, 'KeyW', 1600);
  let bp = await player(page);
  check('栈桥南侧栏杆：走到尽头不会掉进江里', bp.z <= -229.9 && bp.z >= -230.6, `z=${fmt(bp.z)}`);
  await tp(43.4, -205, -Math.PI / 2);
  await holdKey(page, 'KeyW', 1600);
  bp = await player(page);
  check('栈桥东侧栏杆：走到尽头被挡住', bp.x <= 45.2 && bp.x >= 44.5, `x=${fmt(bp.x)}`);
  await tp(25, -166, Math.PI);
  await holdKey(page, 'KeyW', 1500);
  bp = await player(page);
  check('栈桥北侧栏杆：不会从侧面落水', bp.z <= -161.4 && bp.z >= -162.3, `z=${fmt(bp.z)}`);
  await tp(-8.0, -220, Math.PI / 2);
  await holdKey(page, 'KeyW', 1300);
  bp = await player(page);
  check('店铺南侧树篱：无法穿进店铺背面', bp.x >= -10.1 && bp.x <= -9.3, `x=${fmt(bp.x)}`);

  // ---- 城市行人 / 烟火气（纯氛围） ----
  const peds = () => W(() => window.__WANFENG__.pedestrians);
  const ped0 = await peds();
  const stayKinds = ['sit', 'fish', 'lean', 'browse', 'queue', 'chat', 'wait'];
  check('街上有 50+ 位行人：散步 / 闲坐 / 钓鱼 / 凭栏 / 看店 / 排队 / 闲聊',
    ped0.count >= 50 && ped0.walkers >= 24 && stayKinds.every((k) => (ped0.states[k] || 0) >= 1),
    `${ped0.count} 人，步行 ${ped0.walkers}，${JSON.stringify(ped0.states)}`);
  check('行人位置全部有效且在城市场景边界内', ped0.outOfBounds === 0 && ped0.bad === 0, `oob=${ped0.outOfBounds}, bad=${ped0.bad}`);
  await sleep(4200);
  const ped1 = await peds();
  const walkers0 = ped0.people.filter((q) => q.route);
  const movedFar = ped1.people.filter((q, i) => q.route && Math.hypot(q.x - ped0.people[i].x, q.z - ped0.people[i].z) > 1.3).length;
  check('步行者沿路散步（4.2s 内 18+ 人前行 >1.3m）', movedFar >= 18, `${movedFar}/${walkers0.length} 人前行`);
  const onPath = ped1.people.filter((q) => q.route).every((q) => q.route === 'pier'
    ? (q.x > 8.8 && q.x < 45.1 && q.z > -230.4 && q.z < -161.7)
    : (q.x > 0.6 && q.x < 8.6 && q.z > -230.0 && q.z < 18.6));
  check('步行者始终走在步道 / 栈桥上（不上车道、不下水）', onPath);
  let stoppedSeen = null;
  for (let i = 0; i < 44 && !stoppedSeen; i++) {
    const st = await W(() => window.__WANFENG__.pedestrians.states);
    const k = ['photo', 'phone', 'look'].find((n) => (st[n] || 0) > 0);
    if (k) stoppedSeen = k;
    else await sleep(350);
  }
  check('行人会停下来看江 / 举手机拍照 / 低头看手机', !!stoppedSeen, stoppedSeen || 'none');
  const ped2 = await peds();
  const keyKinds = ['sit', 'fish', 'lean', 'browse', 'queue', 'chat', 'wait'];
  check('驻留者姿态齐全：长椅小坐 / 栈桥垂钓 / 凭栏 / 橱窗 / 摩天轮排队 / 闲聊',
    keyKinds.every((k) => (ped2.states[k] || 0) >= 1), JSON.stringify(ped2.states));
  const pedPose = await W(() => {
    const w = window.__WANFENG__;
    const s = w.pedestrians.people.find((p) => p.state === 'sit');
    const f = w.pedestrians.people.find((p) => p.state === 'fish');
    const l = w.pedestrians.people.find((p) => p.state === 'lean');
    return { sit: !!s, fish: !!f, lean: !!l, seats: s ? Math.hypot(s.x - 7.98, s.z - 17.05) : 99 };
  });
  check('长椅 / 垂钓 / 凭栏的驻留者位置与姿态对应', pedPose.sit && pedPose.fish && pedPose.lean && pedPose.seats < 0.6, `sitter 距长椅 ${fmt(pedPose.seats)}m`);

  check('互动流程无 console.error / pageerror / 资源加载失败', errs.length === 0, errs.slice(0, 6).join(' | '));
  await ctx.close();
}

/* ================================================================== */

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ARGS });
  let perf = null;
  try {
    perf = await desktopSuite(browser);
    await interactionSuite(browser);
    await smallDesktopSuite(browser);
    await mobileSuite(browser);
  } catch (e) {
    failed++;
    console.log('FAIL  验收脚本异常 — ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e));
  } finally {
    await browser.close();
  }
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n===== 验收结果：${pass}/${results.length} 通过，${failed} 失败 · 用时 ${((Date.now() - t0) / 1000).toFixed(1)}s =====`);
  if (perf) console.log('性能：', JSON.stringify(perf));
  fs.writeFileSync(path.join(outDir, 'verify-report.json'), JSON.stringify({ when: new Date().toISOString(), pass, total: results.length, failed, results, perf }, null, 2));
  process.exit(failed ? 1 : 0);
})();
