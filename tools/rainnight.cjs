// 雨夜模式验收 / 截图脚本：node tools/rainnight.cjs
// 1) ?rain=1 直达：进入雨夜漫步，检查天气/夜色/伞/灯箱/小货车并截 4 张图
// 2) 常规入口：标题「雨夜漫步」→ N 键开关 → Esc 暂停 → 暂停菜单开关
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'shots');
fs.mkdirSync(outDir, { recursive: true });
const baseUrl = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');
const results = { checks: [], shots: [] };
const check = (name, ok, detail = '') => {
  results.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

(async () => {
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const errors = [];

  // ---------- 1) direct URL ?rain=1 ----------
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  // 标题页直接按 N 进入雨夜漫步（真实用户手势，路径与点击「雨夜漫步」按钮一致）
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.mode === 'walk' && window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await page.waitForTimeout(900); // 伞从画面外滑下来（约 1 秒）
  const s0 = await page.evaluate(() => ({
    rn: window.__WANFENG__.rainNight,
    weather: window.__WANFENG__.weather,
    night: window.__WANFENG__.night,
    player: window.__WANFENG__.player,
    zone: window.__WANFENG__.zone,
  }));
  check('标题页按 N 直达雨夜漫步', s0.rn.on && s0.rn.factor === 1 && s0.zone === 'wanfeng', JSON.stringify({ factor: s0.rn.factor, zone: s0.zone }));
  check('雨夜锁定暴雨', s0.weather.mode === 'storm' && s0.weather.rain > 0.9, `mode=${s0.weather.mode} rain=${s0.weather.rain}`);
  check('雨夜锁定深夜', s0.night.night > 0.9 && s0.night.mode === 'night', `night=${s0.night.night}`);
  check('撑伞 POV 已出现', s0.rn.umbrella === true && s0.rn.umbrellaK >= 0.8, `umbrellaK=${s0.rn.umbrellaK}`);
  check('入场点在晚风路老街灯箱前', Math.abs(s0.player.x + 8.5) < 0.05 && Math.abs(s0.player.z - 13.4) < 0.05, `x=${s0.player.x} z=${s0.player.z}`);
  check('WANFENG 灯箱存在', /WANFENG/.test(s0.rn.sign.text), s0.rn.sign.text);
  // 视角路径与普通模式一致：enterRainNightWalk → enterWalk → requestLock()（headless 下锁定会被浏览器拒绝并同样退回自由视角，这里只确认没有独立分支）
  const viewMode = await page.evaluate(() => ({ fallback: window.__WANFENG__.fallback, locked: window.__WANFENG__.locked }));
  check('视角操作沿用普通模式（同一套指针锁定 / 兜底路径）', viewMode.locked || viewMode.fallback, JSON.stringify(viewMode));

  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, 'rain-night-1-start.png') });
  results.shots.push('rain-night-1-start.png');
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(outDir, 'rain-night-2-van.png') });
  results.shots.push('rain-night-2-van.png');
  const van1 = await page.evaluate(() => window.__WANFENG__.rainNight.vanZ);
  await page.waitForTimeout(1500);
  const van2 = await page.evaluate(() => window.__WANFENG__.rainNight.vanZ);
  check('黑色小货车驶过（红尾灯在动）', van1 - van2 > 5, `vanZ ${van1} -> ${van2}`);
  await page.screenshot({ path: path.join(outDir, 'rain-night-3-away.png') });
  results.shots.push('rain-night-3-away.png');

  // clean shots without HUD
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__WANFENG__.teleport(-8.5, 10.7, 0.12, 0.33));
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(outDir, 'rain-night-4-sign.png') });
  results.shots.push('rain-night-4-sign.png');
  await page.evaluate(() => window.__WANFENG__.teleport(-1.6, 14.5, -0.04, 0.05));
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(outDir, 'rain-night-5-street.png') });
  results.shots.push('rain-night-5-street.png');
  const perf = await page.evaluate(() => ({ fps: window.__WANFENG__.fps, renderInfo: window.__WANFENG__.renderInfo, rn: window.__WANFENG__.rainNight }));
  check('雨夜视角保持可玩帧率', perf.fps >= 15, `fps=${perf.fps} calls=${perf.renderInfo.calls} tris=${perf.renderInfo.triangles}`);
  await page.close();

  // ---------- 2) normal entry: title button, N key, pause menu ----------
  const page2 = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page2.on('pageerror', (e) => errors.push('pageerror2: ' + e.message));
  page2.on('console', (m) => { if (m.type() === 'error') errors.push('console2: ' + m.text()); });
  await page2.goto(baseUrl, { waitUntil: 'load' });
  await page2.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await page2.waitForTimeout(700);
  await page2.screenshot({ path: path.join(outDir, 'rain-night-0-menu.png') });
  results.shots.push('rain-night-0-menu.png');
  check('标题页有「雨夜漫步」按钮', await page2.locator('#btn-rain').isVisible());
  await page2.click('#btn-rain');
  await page2.waitForFunction(() => window.__WANFENG__.mode === 'walk' && window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  check('点击「雨夜漫步」进入雨夜', await page2.evaluate(() => window.__WANFENG__.rainNight.on && window.__WANFENG__.rainNight.factor === 1));
  const chip = await page2.locator('#weather-label').textContent();
  check('HUD 天气芯片显示「雨夜」', chip === '雨夜', `label=${chip}`);
  await page2.waitForTimeout(900);
  await page2.keyboard.press('KeyN');
  await page2.waitForTimeout(400);
  const off = await page2.evaluate(() => ({ on: window.__WANFENG__.rainNight.on, weather: window.__WANFENG__.weather, night: window.__WANFENG__.night }));
  check('N 键关闭雨夜模式', !off.on && off.weather.auto === true && off.night.auto === true, `weather.auto=${off.weather.auto} night.auto=${off.night.auto}`);
  await page2.waitForTimeout(2200);
  const off2 = await page2.evaluate(() => ({ factor: window.__WANFENG__.rainNight.factor, umbrella: window.__WANFENG__.rainNight.umbrella }));
  check('关闭后雨夜效果淡出、伞收起', off2.factor < 0.35, `factor=${off2.factor} umbrella=${off2.umbrella}`);
  await page2.keyboard.press('KeyN');
  await page2.waitForTimeout(500);
  const on2 = await page2.evaluate(() => ({ on: window.__WANFENG__.rainNight.on, weather: window.__WANFENG__.weather.mode, night: window.__WANFENG__.night.mode }));
  check('N 键重新打开雨夜模式', on2.on && on2.weather === 'storm' && on2.night === 'night', JSON.stringify(on2));
  await page2.keyboard.press('Escape');
  await page2.waitForTimeout(500);
  const paused = await page2.evaluate(() => window.__WANFENG__.mode);
  check('Esc 暂停', paused === 'paused', `mode=${paused}`);
  const pauseBtn = page2.locator('#btn-pause-rain');
  check('暂停菜单有雨夜开关按钮', (await pauseBtn.isVisible()) && /关闭雨夜模式/.test(await pauseBtn.textContent()));
  await page2.screenshot({ path: path.join(outDir, 'rain-night-6-pause.png') });
  results.shots.push('rain-night-6-pause.png');
  await page2.click('#btn-pause-rain');
  await page2.waitForTimeout(700);
  const afterPause = await page2.evaluate(() => ({ mode: window.__WANFENG__.mode, on: window.__WANFENG__.rainNight.on }));
  check('暂停菜单可关闭雨夜并继续漫步', afterPause.mode === 'walk' && !afterPause.on, JSON.stringify(afterPause));
  await page2.close();

  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  results.errors = errors;
  results.pass = results.checks.every((c) => c.ok);
  fs.writeFileSync(path.join(outDir, 'rain-night-report.json'), JSON.stringify(results, null, 2));
  console.log(`\nRAIN_NIGHT ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('RAIN_NIGHT CRASH', e); process.exit(1); });
