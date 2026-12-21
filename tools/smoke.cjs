const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'shots');
fs.mkdirSync(outDir, { recursive: true });
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');

(async () => {
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 30000 });
  } catch (e) {
    logs.push('[wait timeout] ' + e.message);
  }
  console.log('boot ms', Date.now() - t0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, 'menu.png') });
  const info = await page.evaluate(() => {
    const w = window.__WANFENG__;
    if (!w) return null;
    return { mode: w.mode, fps: w.fps, renderInfo: w.renderInfo, player: w.player, audio: w.audioState };
  });
  console.log(JSON.stringify(info, null, 2));
  console.log(logs.join('\n'));
  await browser.close();
})();
