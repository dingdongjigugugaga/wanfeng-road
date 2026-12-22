// 行人雨伞与生活气息专项验收 / 截图：node tools/crowd.cjs
// 下雨：绝大多数行人撑伞、遛狗人牵着 2 只小狗、跑步的人不打伞、转伞与檐下躲雨的人各 1 位；
// 放晴：雨伞自动收起。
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

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await page.click('#btn-start');
  await page.waitForTimeout(650);
  await page.evaluate(() => window.__WANFENG__.setWeather('storm'));
  await page.waitForTimeout(5200);

  const a = await page.evaluate(() => window.__WANFENG__.pedestrians);
  const walkersMoving = a.people.filter((q) => q.route).length;
  check('行人数与步行者增加（58 人 / 30 位步行者）', a.count >= 58 && a.walkers >= 30, `count=${a.count} walkers=${a.walkers} routed=${walkersMoving}`);
  check('暴雨中绝大多数行人撑伞', a.umbrellaCarriers >= 40 && a.umbrellas >= 38, `umbrellas=${a.umbrellas}/${a.umbrellaCarriers}`);
  check('新增活动：雨里转伞的人 + 檐下躲雨的人', (a.states.twirl || 0) >= 1 && (a.states.shelter || 0) >= 1, JSON.stringify({ twirl: a.states.twirl, shelter: a.states.shelter }));
  check('2 只小狗跟着遛狗的人', a.dogs === 2, `dogs=${a.dogs}`);
  check('原有活动全部保留（散步 / 看江 / 拍照 / 看手机 / 坐 / 钓鱼 / 凭栏 / 逛店 / 排队 / 闲聊）', a.walkers >= 24 && ['sit', 'fish', 'lean', 'browse', 'queue', 'chat', 'wait'].every((k) => (a.states[k] || 0) >= 1), JSON.stringify(a.states));
  check('位置与数值全部有效、无越界', a.outOfBounds === 0 && a.bad === 0, `oob=${a.outOfBounds} bad=${a.bad}`);

  await page.keyboard.press('KeyH');
  await page.waitForTimeout(200);
  const shoot = async (name, id, opts = {}) => {
    const res = await page.evaluate(({ id, opts }) => {
      const W = window.__WANFENG__;
      const p = W.pedestrians.people.find((q) => q.id === id);
      if (!p) return null;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const lx = Math.cos(p.yaw), lz = -Math.sin(p.yaw);
      const dir = opts.back ? -1 : 1;
      const dist = opts.dist ?? 3.2, side = opts.side ?? 0.9, lead = opts.lead ?? 0;
      const cx = p.x + fx * dist * dir + lx * side;
      const cz = p.z + fz * dist * dir + lz * side;
      const yaw = Math.atan2(-(p.x + fx * lead * dir - cx), -(p.z + fz * lead * dir - cz));
      W.teleport(cx, cz, yaw, opts.pitch ?? 0.03);
      return true;
    }, { id, opts });
    if (!res) return;
    await page.waitForTimeout(opts.wait ?? 380);
    await page.screenshot({ path: path.join(outDir, name + '.png') });
    results.shots.push(name + '.png');
  };
  await shoot('crowd-1-umbrella', 'old-0', { dist: 3.0, side: 0.8 });
  await shoot('crowd-2-dog', 'dogwalk-0', { dist: 4.3, side: 1.1, lead: 0.65, pitch: 0.0 });
  await shoot('crowd-3-queue', 'queue-0', { dist: 3.6, side: 1.0, pitch: 0.03 });
  await shoot('crowd-4-chat', 'chat-old-0', { dist: 2.9, side: 1.2, lead: -0.3, pitch: 0.05 });
  await shoot('crowd-5-shelter', 'shelter-0', { dist: 2.9, side: -0.8, pitch: 0.03 });

  // 放晴：伞全部收起
  await page.evaluate(() => window.__WANFENG__.setWeather('clear'));
  await page.waitForTimeout(5600);
  const b = await page.evaluate(() => window.__WANFENG__.pedestrians);
  check('放晴后雨伞自动收起', b.umbrellas === 0, `umbrellas=${b.umbrellas}/${b.umbrellaCarriers}`);
  await shoot('crowd-6-clear', 'old-0', { dist: 3.0, side: 0.8 });

  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  results.errors = errors;
  results.pass = results.checks.every((c) => c.ok);
  fs.writeFileSync(path.join(outDir, 'crowd-report.json'), JSON.stringify(results, null, 2));
  console.log(`\nCROWD ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('CROWD_CRASH', e); process.exit(1); });
