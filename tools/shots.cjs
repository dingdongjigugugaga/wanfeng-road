const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'shots');
fs.mkdirSync(outDir, { recursive: true });
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');

const only = process.argv.slice(2);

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
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 30000 });
  await page.waitForTimeout(900);
  if (!only.length || only.includes('menu')) {
    await page.screenshot({ path: path.join(outDir, 'menu.png') });
  }
  const snackZ = await page.evaluate(() => window.__WANFENG__.snapshots.world.snackZ);
  console.log('snackZ', snackZ);

  const poses = [
    { name: 'walk_start', x: 3.6, z: 14.6, yaw: 0.03, pitch: 0.05 },
    { name: 'street_mid', x: -2.2, z: -30, yaw: -0.22, pitch: 0.05 },
    { name: 'snack_front', x: -3.2, z: snackZ + 1.2, yaw: 1.25, pitch: 0.06 },
    { name: 'snack_wide', x: 1.6, z: snackZ + 7.5, yaw: 0.62, pitch: 0.07 },
    { name: 'promenade_river', x: 3.0, z: -55, yaw: -0.95, pitch: 0.08 },
    { name: 'river_open', x: 5.6, z: -44, yaw: -1.25, pitch: 0.1 },
    { name: 'xinghe_far', x: 2.6, z: -111, yaw: 0.04, pitch: 0.04 },
    { name: 'sky_up', x: -1.0, z: -20, yaw: -0.25, pitch: 0.55 },
    { name: 'look_back', x: -1.0, z: -20, yaw: 3.05, pitch: 0.05 },
    { name: 'start_right', x: 3.6, z: 14.6, yaw: -0.7, pitch: -0.02 },
    { name: 'cat_bench', x: 6.3, z: 2.9, yaw: -1.05, pitch: -0.14 },
    { name: 'scooter_cat', x: -5.6, z: snackZ + 5.5, yaw: 1.3, pitch: -0.02 },
    { name: 'vending_street', x: -5.4, z: -26.6, yaw: 1.18, pitch: 0.02 },
    { name: 'shore_reeds', x: 7.2, z: -22.0, yaw: -1.05, pitch: -0.32 },
    { name: 'river_lanterns', x: 7.55, z: -64.0, yaw: -1.22, pitch: -0.2 },
    { name: 'planter_cat', x: 5.5, z: -53.6, yaw: -0.78, pitch: -0.04 },
    { name: 'birds_bridge', x: 5.8, z: -96.0, yaw: -0.5, pitch: 0.12 },
    { name: 'bollards_back', x: 4.4, z: 11.8, yaw: 3.1, pitch: 0.0 },
    // 星河湾 & 可互动的新片区
    { name: 'south_street', x: -2.2, z: -136, yaw: 0.02, pitch: 0.05 },
    { name: 'south_grocery', x: -6.8, z: -152.6, yaw: 1.05, pitch: 0.06 },
    { name: 'shop_restaurant', x: -13.6, z: -170.2, yaw: 1.15, pitch: 0.02 },
    { name: 'shop_dessert', x: -12.6, z: -186.6, yaw: 1.35, pitch: 0.02 },
    { name: 'shop_record', x: -16.6, z: -201.5, yaw: 1.57, pitch: 0.02 },
    { name: 'pier_wide', x: 13.5, z: -168, yaw: 0.42, pitch: 0.08 },
    { name: 'ferris_wide', x: 15.0, z: -172, yaw: -0.46, pitch: 0.36 },
    { name: 'pier_cat', x: 33.0, z: -228.0, yaw: -0.65, pitch: -0.42 },
    { name: 'bike_start', x: 6.2, z: 12.9, yaw: 0.22, pitch: 0.02 },
    // 城市行人 / 烟火气
    { name: 'crowd_street', x: 5.0, z: -27.5, yaw: 0.05, pitch: 0.02 },
    { name: 'crowd_shopfront', x: -3.6, z: -170.0, yaw: 1.25, pitch: 0.0 },
    { name: 'crowd_pier', x: 17.2, z: -223.6, yaw: 0.42, pitch: -0.02 },
    { name: 'crowd_ferris', x: 19.2, z: -191.0, yaw: -0.72, pitch: 0.26 },
    // 望江桥与城外野甸
    { name: 'bridge_head', x: 6.0, z: -134.5, yaw: -0.9, pitch: 0.05 },
    { name: 'bridge_mid', x: 60.0, z: -135.85, yaw: -Math.PI / 2, pitch: 0.02 },
    { name: 'bridge_lookback', x: 118.0, z: -135.85, yaw: Math.PI / 2, pitch: 0.03 },
    { name: 'wilds_pad', x: 126.5, z: -133.0, yaw: -1.25, pitch: 0.02 },
    { name: 'wilds_meadow', x: 148.0, z: -146.0, yaw: -0.5, pitch: 0.02 },
    { name: 'wilds_pond', x: 154.5, z: -150.0, yaw: -0.85, pitch: 0.03 },
    { name: 'wilds_pond_far', x: 146.0, z: -138.0, yaw: -1.05, pitch: 0.06 },
    { name: 'wilds_hamlet', x: 190.0, z: -118.0, yaw: 0.3, pitch: 0.02 },
    { name: 'wilds_pavilion', x: 203.0, z: -119.0, yaw: -1.35, pitch: 0.05 },
    { name: 'wilds_dock', x: 118.0, z: -165.6, yaw: Math.PI / 2, pitch: 0.02 },
    { name: 'wilds_hill_high', x: 208.0, z: -156.0, yaw: 1.9, pitch: -0.1 },
    { name: 'ebike_wilds', x: 127.8, z: -131.9, yaw: -1.35, pitch: -0.04 },
  ];

  await page.click('#btn-start');
  await page.waitForTimeout(800);
  const st = await page.evaluate(() => ({ mode: window.__WANFENG__.mode, locked: window.__WANFENG__.locked, fallback: window.__WANFENG__.fallback }));
  console.log('after start', JSON.stringify(st));
  for (const p of poses) {
    if (only.length && !only.includes(p.name) && !only.includes('poses')) continue;
    await page.evaluate(({ x, z, yaw, pitch }) => window.__WANFENG__.teleport(x, z, yaw, pitch), p);
    await page.waitForTimeout(420);
    await page.screenshot({ path: path.join(outDir, p.name + '.png') });
  }
  const perf = await page.evaluate(() => ({ fps: window.__WANFENG__.fps, audio: window.__WANFENG__.audioState }));
  console.log(JSON.stringify(perf));
  console.log(logs.join('\n'));
  await browser.close();
})();
