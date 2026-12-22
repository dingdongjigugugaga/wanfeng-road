// 雨夜街区细节专项验收：node tools/rainnight-detail.cjs
// 验收点：三家新夜店（深夜食堂 / 晚风书局 / 晚风花店）橱窗与造型、沿街纸灯笼、跨街暖灯串、
// 关东煮热气、雨夜亮 / 白天暗的发光联动、雨夜帧率，并截 shots/rain-detail-*.png。
const path = require('node:path');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '..');
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');
const outDir = path.join(root, 'shots');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = { checks: [] };
const check = (name, ok, detail = '') => {
  results.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.mode === 'walk' && window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await wait(2000);

  const d0 = await page.evaluate(() => ({ rn: window.__WANFENG__.rainNight, audio: window.__WANFENG__.audioState }));
  const det = d0.rn.detail || {};
  check('雨夜新增三家亮灯夜店（深夜食堂 / 晚风书局 / 晚风花店）',
    Array.isArray(det.shops) && det.shops.includes('diner') && det.shops.includes('books') && det.shops.includes('flower'),
    JSON.stringify(det.shops));
  check('沿街纸灯笼 ≥ 17 盏、跨街暖灯串与关东煮热气就位',
    det.lanterns >= 17 && det.signs >= 10 && det.steam >= 3,
    `lanterns=${det.lanterns} signs=${det.signs} steam=${det.steam}`);
  check('雨夜里橱窗 / 招牌点亮：橱窗与菜单牌自发光均值 > 0.55、霓虹招牌亮度 > 1.0',
    det.winGlow > 0.55 && det.signBright > 1.0,
    `winGlow=${det.winGlow} signBright=${det.signBright}`);

  await page.keyboard.press('KeyH');
  await wait(400);
  await page.screenshot({ path: path.join(outDir, 'rain-detail-1-start.png') });
  const spots = [
    ['2-diner', -7.4, 1.5, 0.02, 0.06],
    ['3-books', -3.0, -26.0, 0.95, 0.08],
    ['4-flower', -3.2, -54.0, 0.95, 0.08],
    ['5-wanfeng', -2.8, 9.5, 1.25, 0.1],
    ['6-street', -1.6, 14.5, -0.04, 0.05],
  ];
  for (const [name, x, z, yaw, pitch] of spots) {
    await page.evaluate(([x, z, yaw, pitch]) => window.__WANFENG__.teleport(x, z, yaw, pitch), [x, z, yaw, pitch]);
    await wait(900);
    await page.screenshot({ path: path.join(outDir, `rain-detail-${name}.png`) });
  }
  // 帧率（雨夜老街，含新增细节与拉低反射的视角）
  const perf = await page.evaluate(() => ({ fps: window.__WANFENG__.fps, info: window.__WANFENG__.renderInfo }));
  check('雨夜街区（含新增细节）帧率 ≥ 40 FPS', perf.fps >= 40, `fps=${perf.fps} calls=${perf.info.calls} tris=${perf.info.triangles}`);

  // 关掉雨夜模式：橱窗变暗玻璃、招牌灯箱熄灭、光晕淡出
  await page.evaluate(() => window.__WANFENG__.teleport(-7.4, 1.5, 0.02, 0.06));
  await page.keyboard.press('KeyN');
  await wait(2800);
  const off = await page.evaluate(() => ({
    on: window.__WANFENG__.rainNight.on,
    factor: window.__WANFENG__.rainNight.factor,
    detail: window.__WANFENG__.rainNight.detail,
  }));
  check('关闭雨夜后橱窗回落为暗玻璃、霓虹灯牌熄灭（winGlow < 0.4，signBright < 0.8）',
    !off.on && off.factor < 0.35 && off.detail.winGlow < 0.4 && off.detail.signBright < 0.8,
    `factor=${off.factor} winGlow=${off.detail.winGlow} signBright=${off.detail.signBright}`);
  await page.screenshot({ path: path.join(outDir, 'rain-detail-7-day.png') });

  check('全程无页面 / 控制台报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  const pass = results.checks.every((c) => c.ok);
  console.log(`\nRAIN_DETAIL ${pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.error('RAIN_DETAIL_CRASH', e); process.exit(1); });
