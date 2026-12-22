// 灯影巷（新巷子街区）专项验收 / 截图：node tools/alley.cjs
// 验收点：巷口牌坊与门脸、建筑碰撞、从横街走进主巷、主巷→横巷→西巷→北横巷可绕一圈、
// 区域识别「灯影巷」、雨夜/黄昏观感、帧率与无报错。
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
const holdKey = async (page, code, ms) => {
  await page.keyboard.down(code);
  await wait(ms);
  await page.keyboard.up(code);
  await wait(90);
};
// 按住 Shift 快走（5.3 m/s），赶路测试用
const holdRun = async (page, code, ms) => {
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down(code);
  await wait(ms);
  await page.keyboard.up(code);
  await page.keyboard.up('ShiftLeft');
  await wait(90);
};
const player = (page) => page.evaluate(() => window.__WANFENG__.player);
const zone = (page) => page.evaluate(() => ({ zone: window.__WANFENG__.zone, loc: document.getElementById('loc-cn').textContent, sub: document.getElementById('loc-sub').textContent }));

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
  await wait(900);

  // 1) 街区规模与内容
  const info = await page.evaluate(() => {
    const w = window.__WANFENG__.snapshots.world;
    return { alley: w.alley.info, wet: w.wetGround.info(), bounds: w.colliders.bounds, groups: w.alley.group.children.length };
  });
  check('新街区「灯影巷」有 4 条互通巷道（主巷 / 西巷 / 南横巷 / 北横巷）', info.alley.lanes.length === 4 && info.alley.lanes.every((l) => l.x1 > l.x0 && l.z1 > l.z0), info.alley.lanes.map((l) => l.id).join(', '));
  check('12 块灯牌、6 间亮灯门脸、30 盏灯笼', info.alley.signs === 12 && info.alley.shopfronts === 6 && info.alley.lanterns === 30, JSON.stringify({ signs: info.alley.signs, shopfronts: info.alley.shopfronts, lanterns: info.alley.lanterns }));
  check('活动范围已向西扩到 xMin=-60，湿地面覆盖块含巷子片区', info.bounds.xMin <= -60 && info.wet.patches === 9, `xMin=${info.bounds.xMin} patches=${info.wet.patches}`);

  // 2) 从星河里横街一路向北穿过牌坊走进主巷
  await page.evaluate(() => window.__WANFENG__.setWeather('rain'));
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -136.0, Math.PI, 0.04));
  await wait(900);
  const zGate0 = await zone(page);
  await page.screenshot({ path: path.join(outDir, 'alley-1-gate.png') });
  results.shots.push('alley-1-gate.png');
  await holdRun(page, 'KeyW', 2600);
  const pIn = await player(page);
  const zIn = await zone(page);
  check('从横街穿过巷口牌坊走进主巷（无 invisible wall 拦路）', pIn.z > -123 && pIn.x > -34.6 && pIn.x < -32.0, `x=${pIn.x.toFixed(2)} z=${pIn.z.toFixed(2)} gateZone=${zGate0.zone}`);
  check('进入巷子后区域识别为「灯影巷」', zIn.zone === 'alley' && zIn.loc === '灯影巷' && /LANTERN ALLEY/.test(zIn.sub), `${zIn.loc} / ${zIn.sub}`);

  // 3) 主巷两侧建筑碰撞：面朝北（+Z）时右手 D 向西、左手 A 向东，两边墙都撞得住
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -95.0, Math.PI, 0.02));
  await wait(350);
  await holdKey(page, 'KeyD', 1400);
  const pR = await player(page);
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -95.0, Math.PI, 0.02));
  await wait(350);
  await holdKey(page, 'KeyA', 1400);
  const pL = await player(page);
  check('主巷两侧楼房有碰撞（不会穿墙）', pR.x <= -34.75 && pR.x >= -34.98 && pL.x >= -31.8 && pL.x <= -31.6, `west=${pR.x.toFixed(2)} east=${pL.x.toFixed(2)}`);

  // 4) 从主巷拐进南横巷 → 西巷 → 北横巷 → 回到主巷（回字环路全部连通）
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -85.7, Math.PI / 2, 0.02));
  await wait(350);
  await holdRun(page, 'KeyW', 2600);
  const pLink = await player(page);
  check('主巷中段可拐进南横巷并走到西巷', pLink.x < -45.4 && pLink.z > -87.3 && pLink.z < -84.0, `x=${pLink.x.toFixed(2)} z=${pLink.z.toFixed(2)}`);
  // 西巷从南横巷口（z≈-85.7）一路向北跑到尽头（北横巷 z≈-33.8，再往前被北侧楼挡住）
  await page.evaluate(() => window.__WANFENG__.teleport(-46.8, -85.7, Math.PI, 0.02));
  await wait(350);
  await holdRun(page, 'KeyW', 10400);
  const pNorthLink = await player(page);
  check('西巷从南到北全程连通并通到北横巷（z≈-33.8）', pNorthLink.z > -35.4 && pNorthLink.z < -32.0 && Math.abs(pNorthLink.x + 46.8) < 0.8, `x=${pNorthLink.x.toFixed(2)} z=${pNorthLink.z.toFixed(2)}`);
  await page.evaluate(() => window.__WANFENG__.teleport(-46.4, -33.8, -Math.PI / 2, 0.02));
  await wait(350);
  await holdRun(page, 'KeyW', 2700);
  const pBack = await player(page);
  check('北横巷向东可走回主巷（回字环路闭合）', pBack.x > -35.2 && pBack.x < -31.5 && pBack.z > -35.6 && pBack.z < -32.0, `x=${pBack.x.toFixed(2)} z=${pBack.z.toFixed(2)}`);

  // 5) 巷底酒馆与面馆门脸：走到近处能看见（此处只验收坐标与场景对象）
  const shops = await page.evaluate(() => {
    const w = window.__WANFENG__.snapshots.world;
    const names = [];
    w.alley.group.traverse((o) => { if (o.name) names.push(o.name); });
    return { hasFacades: names.includes('alley-facades'), hasGate: names.includes('alley-gate'), hasGround: names.includes('alley-ground'), hasWires: names.includes('alley-wires') };
  });
  check('巷子场景包含铺地 / 立面 / 牌坊 / 电线 / 挂灯等完整结构', shops.hasFacades && shops.hasGate && shops.hasGround && shops.hasWires, JSON.stringify(shops));

  // 6) 雨夜 + 黄昏截图
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await wait(1400);
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -102.5, Math.PI, 0.03));
  await wait(1200);
  await page.screenshot({ path: path.join(outDir, 'alley-2-noodle-rain-night.png') });
  results.shots.push('alley-2-noodle-rain-night.png');
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -60.0, Math.PI, 0.03));
  await wait(1000);
  await page.screenshot({ path: path.join(outDir, 'alley-3-mid-rain-night.png') });
  results.shots.push('alley-3-mid-rain-night.png');
  await page.evaluate(() => window.__WANFENG__.teleport(-46.8, -81.0, Math.PI, 0.03));
  await wait(900);
  await page.screenshot({ path: path.join(outDir, 'alley-4-west-lane-rain-night.png') });
  results.shots.push('alley-4-west-lane-rain-night.png');

  // 7) 雨夜离开、切回黄昏雨天，再拍一张主巷
  await page.keyboard.press('KeyN');
  await wait(1400);
  await page.evaluate(() => window.__WANFENG__.setWeather('rain'));
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -91.0, Math.PI, 0.03));
  await wait(1800);
  await page.screenshot({ path: path.join(outDir, 'alley-5-dusk-rain.png') });
  results.shots.push('alley-5-dusk-rain.png');

  const fps = await page.evaluate(() => window.__WANFENG__.fps);
  check('巷子场景运行流畅（FPS ≥ 32）', fps >= 32, `fps=${fps}`);
  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  results.errors = errors;
  results.fps = fps;
  results.pass = results.checks.every((c) => c.ok);
  fs.writeFileSync(path.join(outDir, 'alley-report.json'), JSON.stringify(results, null, 2));
  console.log(`\nALLEY ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('ALLEY_CRASH', e); process.exit(1); });
