// 雨水湿地面专项验收 / 截图：node tools/wet.cjs
// 验收点：湿地面着色器与倒影/水坑遮罩、雨点落地改成针尖水星（不再是大圆圈水花）、
// 雨夜 / 黄昏湿路反光观感、无报错。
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
  await wait(800);

  // 1) 湿地面着色器结构
  const shader = await page.evaluate(() => {
    const w = window.__WANFENG__.snapshots.world.wetGround;
    const frag = w.material.fragmentShader;
    const all = w.material.vertexShader + '\n' + frag;
    const splash = window.__WANFENG__.snapshots.scene.getObjectByName('weather-splash');
    return {
      info: w.info(),
      hasRefl: ['tRefl', 'tPuddle', 'uReflMat', 'groundRing', 'glint', 'roadLum'].every((k) => all.includes(k)),
      reflTaps: (frag.match(/texture2D\(tRefl/g) || []).length,
      splashFrag: splash ? splash.material.fragmentShader : '',
      splashVert: splash ? splash.material.vertexShader : '',
    };
  });
  check('湿地面覆盖车道 / 人行道 / 步道 / 路口 / 灯影巷（9 块铺地）', shader.info.patches === 9 && shader.hasRefl, JSON.stringify(shader.info));
  check('平面反射采用 3 tap 竖向拉丝采样', shader.reflTaps === 3, `taps=${shader.reflTaps}`);
  check('雨点落地已改成针尖水星（着色器不再画圆环，最大 9px）', shader.splashFrag.includes('core') && !shader.splashFrag.includes('ring') && /9\.0\)/.test(shader.splashVert), 'splash fragment = soft core dot');

  // 2) 水坑遮罩：手工水坑（-6.6,-44）处不透明，空白点透明
  const puddle = await page.evaluate(() => {
    const tex = window.__WANFENG__.snapshots.world.wetGround.uniforms.tPuddle.value;
    const img = tex.image;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const probe = (x, z) => {
      const px = Math.round(((x + 60) / 72) * img.width);
      const py = Math.round(((46 - z) / 282) * img.height);
      return ctx.getImageData(Math.min(img.width - 1, Math.max(0, px)), Math.min(img.height - 1, Math.max(0, py)), 1, 1).data[3];
    };
    return { w: img.width, h: img.height, inPuddle: probe(-6.6, -44.0), alleyPuddle: probe(-33.2, -67.0), crossPuddle: probe(-22.5, -138.6), farAway: probe(-40, -125.6) };
  });
  check('水坑遮罩 512×1024 预烘：手工水坑（车道 / 灯影巷 / 路口）处为实心水坑', puddle.w === 512 && puddle.h === 1024 && puddle.inPuddle > 180 && puddle.alleyPuddle > 180 && puddle.crossPuddle > 180, JSON.stringify(puddle));

  // 3) 下雨后湿地面自动变湿
  await page.evaluate(() => window.__WANFENG__.setWeather('storm'));
  await page.waitForFunction(() => window.__WANFENG__.weather.rain > 0.8, null, { timeout: 15000 });
  await wait(1400);
  const wet = await page.evaluate(() => ({ wet: window.__WANFENG__.snapshots.world.wetGround.uniforms.uWet.value, info: window.__WANFENG__.snapshots.world.wetGround.info(), rain: window.__WANFENG__.weather.rain, splashes: window.__WANFENG__.weather.splashes }));
  check('暴雨里湿地面达到全湿并可见', wet.wet > 0.75 && wet.info.visible && wet.rain > 0.8, `uWet=${wet.wet.toFixed(2)} splashes=${wet.splashes}`);

  // 4) 截图：黄昏大雨老街、雨夜老街、近地俯看湿路、雨夜灯影巷
  await page.evaluate(() => window.__WANFENG__.teleport(-2.2, -30, -0.22, 0.02));
  await wait(1200);
  await page.screenshot({ path: path.join(outDir, 'wet-1-street-dusk-rain.png') });
  results.shots.push('wet-1-street-dusk-rain.png');
  await page.evaluate(() => window.__WANFENG__.teleport(-4.5, -44, -1.3, -0.35));
  await wait(800);
  await page.screenshot({ path: path.join(outDir, 'wet-2-down-close.png') });
  results.shots.push('wet-2-down-close.png');
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await wait(1500);
  await page.evaluate(() => window.__WANFENG__.teleport(-2.2, -30, -0.22, 0.02));
  await wait(1300);
  await page.screenshot({ path: path.join(outDir, 'wet-3-street-rain-night.png') });
  results.shots.push('wet-3-street-rain-night.png');
  await page.evaluate(() => window.__WANFENG__.teleport(-33.3, -100.0, Math.PI, 0.03));
  await wait(1100);
  await page.screenshot({ path: path.join(outDir, 'wet-4-alley-rain-night.png') });
  results.shots.push('wet-4-alley-rain-night.png');

  const fps = await page.evaluate(() => window.__WANFENG__.fps);
  check('湿地面场景运行流畅（FPS ≥ 35）', fps >= 35, `fps=${fps}`);
  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  results.errors = errors;
  results.fps = fps;
  results.pass = results.checks.every((c) => c.ok);
  fs.writeFileSync(path.join(outDir, 'wet-report.json'), JSON.stringify(results, null, 2));
  console.log(`\nWET ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('WET_CRASH', e); process.exit(1); });
