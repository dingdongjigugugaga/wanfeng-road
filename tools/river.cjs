// 河面渲染与临河赏景座椅专项验收 / 截图：node tools/river.cjs
// 验收点：河面紧贴石驳岸、新水面着色器（波场 / 雨圈 / 倒影 / 岸线）、风强联动、
// 10 张临河长椅的间距与落位、新「听雨座」可坐下赏河、雨夜坐姿视角。
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'shots');
fs.mkdirSync(outDir, { recursive: true });
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');
const results = { checks: [], shots: [] };
const check = (name, ok, detail = '') => {
  results.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__WANFENG__.mode === 'walk', null, { timeout: 15000 });
  await wait(700);

  // 1) 河面几何与着色器：水面起点紧贴驳岸，暗色 base 地面不再盖住河面
  const waterInfo = await page.evaluate(() => {
    const w = window.__WANFENG__.snapshots.world;
    const water = w.water.mesh;
    const u = w.water.uniforms;
    let base = null;
    w.ground.traverse((o) => {
      const p = o.geometry && o.geometry.parameters;
      if (o.isMesh && p && p.width === 262 && p.height === 440) base = o;
    });
    const gw = water.geometry.parameters;
    return {
      waterMinX: water.position.x - gw.width / 2,
      waterMaxX: water.position.x + gw.width / 2,
      baseRight: base ? base.position.x + base.geometry.parameters.width / 2 : null,
      bankNear: u.uBankNear.value,
      bankFar: u.uBankFar.value,
      hasWind: !!u.uWind,
      frag: water.material.fragmentShader,
    };
  });
  check('河面水线紧贴石驳岸（x≈9.37），不再隔着一大块暗地', Math.abs(waterInfo.waterMinX - 9.1) < 0.01 && Math.abs(waterInfo.bankNear - 9.37) < 0.02, `waterMinX=${waterInfo.waterMinX} bankNear=${waterInfo.bankNear}`);
  check('暗色 base 地面退到驳岸内侧（右缘 9.0 < 水面 9.1）', waterInfo.baseRight !== null && waterInfo.baseRight <= 9.001 && waterInfo.baseRight < waterInfo.waterMinX, `baseRight=${waterInfo.baseRight} waterMinX=${waterInfo.waterMinX}`);
  check('对岸水线与远岸驳岸对齐（x≈118.6）', Math.abs(waterInfo.bankFar - (waterInfo.waterMaxX - 13.4)) < 0.02, `bankFar=${waterInfo.bankFar}`);
  const frag = waterInfo.frag;
  check('水面着色器包含分层波浪 / 雨滴圆环 / 垂直倒影拖影 / 天空补光 / 岸边浪花',
    ['rainRings', 'fbm3', 'swellB', 'streak', 'skyFill', 'foamNear', 'foamFar', 'uWind'].every((k) => frag.includes(k)));

  // 2) 风强联动：uWind 随天气 windNow 变化
  await page.evaluate(() => window.__WANFENG__.setWeather('storm'));
  await wait(1500);
  const windSync = await page.evaluate(() => ({ uWind: window.__WANFENG__.snapshots.world.water.uniforms.uWind.value, windNow: window.__WANFENG__.weather.windNow, rain: window.__WANFENG__.weather.rain }));
  check('河面风强 uniform 跟随实际风强 windNow', windSync.uWind > 0.1 && Math.abs(windSync.uWind - windSync.windNow) < 0.05, `uWind=${windSync.uWind.toFixed(3)} windNow=${windSync.windNow.toFixed(3)}`);

  // 3) 临河长椅：原有 7 张 + 新补 3 张「听雨座」
  const benchInfo = await page.evaluate(() => {
    const list = window.__WANFENG__.interactables.filter((i) => /^bench-\d+$/.test(i.id));
    return list.map((i) => ({ id: i.id, x: i.x, z: i.z, label: i.label, r: i.r })).sort((a, b) => a.z - b.z);
  });
  const zs = benchInfo.map((b) => b.z);
  const gaps = zs.slice(1).map((z, i) => +(z - zs[i]).toFixed(2));
  const newZ = [-6.6, -31.4, -101.2];
  check('临河长椅共 10 张（新增 3 张听雨座）', benchInfo.length === 10, `count=${benchInfo.length} z=[${zs.join(', ')}]`);
  check('三张新听雨座落在空档且避开立柱遮挡（z=-6.6 / -31.4 / -101.2）', newZ.every((z) => zs.some((v) => Math.abs(v - z) < 0.01)), newZ.join(', '));
  check('长椅沿江间断分布（相邻最小间距 ≥ 8m）', gaps.length > 0 && Math.min(...gaps) >= 8, `gaps=[${gaps.join(', ')}]`);
  check('临河长椅都带「坐下赏河 · 听雨」提示', benchInfo.every((b) => b.label === '坐下赏河 · 听雨'), benchInfo[0]?.label || '');

  // 4) 在新听雨座 bench-7（z=-6.6）坐下：镜头越过栏杆、看得见江面
  await page.evaluate(() => window.__WANFENG__.setWeather('rain'));
  await page.evaluate(() => window.__WANFENG__.teleport(6.9, -6.6, -Math.PI / 2, -0.02));
  await wait(900);
  const before = await page.evaluate(() => ({ prompt: window.__WANFENG__.prompt, player: window.__WANFENG__.player }));
  check('走近新听雨座出现坐下提示', before.prompt.visible && before.prompt.target === 'bench-7' && before.prompt.label === '坐下赏河 · 听雨', JSON.stringify(before.prompt));
  const beforeRail = await page.evaluate(() => ({ visible: window.__WANFENG__.snapshots.world.railingGroup.visible }));
  await page.keyboard.press('KeyF');
  await wait(900);
  const seated = await page.evaluate(() => ({ seat: window.__WANFENG__.seat, prompt: window.__WANFENG__.prompt, player: window.__WANFENG__.player, journal: window.__WANFENG__.journal, railVisible: window.__WANFENG__.snapshots.world.railingGroup.visible }));
  check('按 F 在新听雨座坐下（记账「在长椅坐下歇脚」）', seated.seat && seated.seat.kind === 'bench' && seated.seat.id === 'bench-7' && seated.journal.includes('bench'), JSON.stringify(seated.seat));
  check('坐姿镜头抬高并前移：石栏杆顶落到画面下方，视线整个越过栏杆', seated.player.camY >= 1.66 && seated.player.camY <= 1.76 && seated.player.pitch <= -0.14 && seated.player.x >= 8.2, `camY=${seated.player.camY.toFixed(2)} pitch=${seated.player.pitch.toFixed(2)} x=${seated.player.x.toFixed(2)}`);
  check('坐下时近景石栏杆自动隐去（虚化掉栏杆，直接看河面）', beforeRail.visible === true && seated.railVisible === false, `坐前 railing.visible=${beforeRail.visible} → 坐后 ${seated.railVisible}`);
  await page.screenshot({ path: path.join(outDir, 'river-1-seated.png') });
  results.shots.push('river-1-seated.png');
  await page.keyboard.press('KeyF');
  await wait(700);
  const stood = await page.evaluate(() => ({ seat: window.__WANFENG__.seat, player: window.__WANFENG__.player, railVisible: window.__WANFENG__.snapshots.world.railingGroup.visible }));
  check('再按 F 起身回到步道，石栏杆恢复', stood.seat === null && Math.abs(stood.player.x - 7.07) < 0.35 && stood.railVisible === true, `x=${stood.player.x.toFixed(2)} camY=${stood.player.camY.toFixed(2)} railing=${stood.railVisible}`);

  // 5) 雨夜里的临河听雨座：bench-9（z=-101.2）正对望江桥与江心
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await wait(1200);
  await page.evaluate(() => window.__WANFENG__.teleport(6.9, -101.2, -Math.PI / 2, -0.02));
  await wait(700);
  const nightPrompt = await page.evaluate(() => window.__WANFENG__.prompt);
  await page.keyboard.press('KeyF');
  await wait(1000);
  const nightSeat = await page.evaluate(() => ({ seat: window.__WANFENG__.seat, player: window.__WANFENG__.player, rn: window.__WANFENG__.rainNight.on }));
  check('雨夜里也能在听雨座坐下赏河（bench-9）', nightSeat.rn && nightPrompt.target === 'bench-9' && nightSeat.seat && nightSeat.seat.id === 'bench-9' && nightSeat.player.pitch <= -0.1, `target=${nightPrompt.target} camY=${nightSeat.player.camY.toFixed(2)}`);
  const nightRail = await page.evaluate(() => window.__WANFENG__.snapshots.world.railingGroup.visible);
  check('雨夜坐听雨座时石栏杆同样隐去', nightSeat.rn && nightRail === false, `railing.visible=${nightRail}`);
  await page.screenshot({ path: path.join(outDir, 'river-2-seat-rain-night.png') });
  results.shots.push('river-2-seat-rain-night.png');
  await page.keyboard.press('KeyF');
  await wait(600);
  const nightStoodRail = await page.evaluate(() => window.__WANFENG__.snapshots.world.railingGroup.visible);
  check('雨夜起身后石栏杆恢复', nightStoodRail === true, `railing.visible=${nightStoodRail}`);

  // 6) 站姿临河全景 + 俯看水面（雨夜）
  await page.evaluate(() => window.__WANFENG__.teleport(5.6, -44, -1.25, 0.05));
  await wait(900);
  await page.screenshot({ path: path.join(outDir, 'river-3-rain-night-open.png') });
  results.shots.push('river-3-rain-night-open.png');

  // 7) 白天 / 黄昏的河面与岸边
  await page.keyboard.press('KeyN');
  await wait(1500);
  await page.evaluate(() => window.__WANFENG__.setWeather('rain'));
  await page.evaluate(() => window.__WANFENG__.teleport(5.6, -44, -1.25, 0.06));
  await wait(1500);
  await page.screenshot({ path: path.join(outDir, 'river-4-dusk-open.png') });
  results.shots.push('river-4-dusk-open.png');
  await page.evaluate(() => window.__WANFENG__.teleport(7.2, -22.0, -1.05, -0.32));
  await wait(700);
  await page.screenshot({ path: path.join(outDir, 'river-5-shore-reeds.png') });
  results.shots.push('river-5-shore-reeds.png');

  const fps = await page.evaluate(() => window.__WANFENG__.fps);
  check('河面新着色器运行流畅（无报错，FPS ≥ 40）', errors.length === 0 && fps >= 40, `fps=${fps}`);
  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  results.errors = errors;
  results.fps = fps;
  results.pass = results.checks.every((c) => c.ok);
  fs.writeFileSync(path.join(outDir, 'river-report.json'), JSON.stringify(results, null, 2));
  console.log(`\nRIVER ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('RIVER_CRASH', e); process.exit(1); });
