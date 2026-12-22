// 去有风的地方 · WINDY VALLEY 专项验收：node tools/windy.cjs
// 验收点：标题按钮 / V 键进出、六章自动镜头与文案卡片、四时色板（键盘 + 点击 + FINALE 轮换）、
// 字幕与章节卡样式（参考片：深蓝胶囊 + 金色徽标 / 深蓝卡片 + 金色菱形要点 / 白字黑描边字幕）、
// H 隐藏字幕、空格 / Esc 暂停恢复、暂停菜单里的离开风谷 / 回到标题、风谷声音与城市声音让位、
// 回城后渲染管线与城市声音恢复、小屏 390×844 布局不重叠、帧率。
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
const args = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const snapshotValley = (page) => page.evaluate(() => {
  const w = window.__WANFENG__;
  const v = w.valley;
  const $ = (s) => document.querySelector(s);
  const txt = (s) => ($(s) ? $(s).textContent.trim() : '');
  const cls = (s) => ($(s) ? $(s).className : '');
  const rect = (s) => { const el = $(s); if (!el) return null; const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  return {
    v, body: document.body.className, mode: w.mode,
    menuHidden: $('#menu').classList.contains('hidden'),
    pauseHidden: $('#pause').classList.contains('hidden'),
    hudHidden: $('#hud').classList.contains('hidden'),
    uiClass: cls('#valley-ui'), uiHiddenAttr: $('#valley-ui').getAttribute('aria-hidden'),
    titleClass: cls('#valley-title'), badge: txt('#valley-chapter-badge'), label: txt('#valley-chapter-label'),
    kicker: txt('#valley-card-kicker'), cardTitle: txt('#valley-card-title'),
    bullets: Array.from(document.querySelectorAll('#valley-card-list li')).map((li) => li.textContent.trim()),
    cardClass: cls('#valley-card'),
    sub: txt('#valley-sub-text'), subClass: cls('#valley-sub'),
    palettesClass: cls('#valley-palettes'),
    palActive: Array.from(document.querySelectorAll('#valley-palettes button[data-palette]')).filter((b) => b.classList.contains('active')).map((b) => b.dataset.palette),
    pauseTitle: txt('#pause h2'), pauseClock: txt('#pause-clock'), pauseLoc: txt('#pause-loc'),
    resumeB: txt('#btn-resume .btn-text b'),
    windyB: txt('#btn-pause-windy .btn-text b'), windySub: txt('#pause-windy-sub'),
    windyCls: cls('#btn-pause-windy'),
    autoDisplay: getComputedStyle($('#btn-pause-auto')).display,
    rainDisplay: getComputedStyle($('#btn-pause-rain')).display,
    rects: { chapter: rect('.valley-chapter'), card: rect('.valley-card'), sub: rect('.valley-sub'), pal: rect('.valley-palettes'), title: rect('.valley-title') },
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
  };
});

const snapshotAudio = (page) => page.evaluate(() => {
  const w = window.__WANFENG__;
  const a = w.snapshots.audio;
  const g = (n) => (n && n.gain ? +n.gain.value.toFixed(4) : -1);
  return {
    state: w.audioState.state, soundOn: w.audioState.soundOn,
    windyLevel: +a.windyLevel.toFixed(3), windyTarget: a.windyTarget,
    valleyWind: g(a._valleyWindGain), valleyAir: g(a._valleyAirGain), valleyGrass: g(a._valleyGrassGain),
    cityWind: g(a.windGain), cityRain: g(a.rainGain),
    valleySwell: +Number(a.valleySwell || 0).toFixed(3),
  };
});

const overlap = (a, b) => !!a && !!b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
const within = (r, vw, vh) => !!r && r.l >= -1 && r.t >= -1 && r.r <= vw + 1 && r.b <= vh + 1;

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args });

  /* ================================================================== */
  /* 1. 桌面 1600×900：标题页入口 → 六章/色板/字幕/暂停 → 回到标题      */
  /* ================================================================== */
  console.log('\n=== 去有风的地方 · 桌面 1600×900 ===');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await wait(300);

  const titleBtn = await page.evaluate(() => {
    const b = document.getElementById('btn-windy');
    const r = b.getBoundingClientRect();
    const foot = document.querySelector('.menu-foot').getBoundingClientRect();
    return { visible: r.width > 80 && r.height > 20, inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= foot.top, text: b.textContent.replace(/\s+/g, ' ').trim() };
  });
  check('标题页有「去有风的地方」入口按钮（草海 · 积雨云 · 风车 · 四时色板）且在页脚上方',
    titleBtn.visible && titleBtn.inView && titleBtn.text.includes('去有风的地方') && titleBtn.text.includes('四时色板'),
    titleBtn.text);
  await page.screenshot({ path: path.join(outDir, 'windy-menu.png') });

  await page.click('#btn-windy');
  await wait(1900);
  let s = await snapshotValley(page);
  check('点按钮进入风谷：body.valley-on、标题隐藏、HUD 隐藏、字幕 UI 显示',
    s.v.on === true && s.body.includes('valley-on') && s.menuHidden && s.hudHidden && s.uiClass.includes('show') && s.uiHiddenAttr === 'false',
    `mode=${s.mode} from=${s.v.from} ui="${s.uiClass}"`);
  check('风谷是独立的六层精细化场景：草海 ≥ 12 万株、草穗 ≥ 4000、野花 ≥ 8000、树 ≥ 200、灌木 ≥ 80、针叶林带 ≥ 1500、积雨云 ≥ 400 团、雪峰就位',
    s.v.grass >= 120000 && s.v.tallGrass >= 4000 && s.v.flowers >= 8000 && s.v.trees >= 200 && s.v.bushes >= 80 &&
    s.v.forest >= 1500 && s.v.cloudPuffs >= 400 && s.v.snowPeak === true && s.v.mountains === true && s.v.chapters === 6 && Math.round(s.v.loop) === 100,
    `grass=${s.v.grass} tall=${s.v.tallGrass} flowers=${s.v.flowers} trees=${s.v.trees} bushes=${s.v.bushes} forest=${s.v.forest} clouds=${s.v.cloudPuffs} loop=${s.v.loop}s`);
  check('开场标题卡先出现（去有风的地方 · WINDY VALLEY）',
    s.titleClass.includes('show') && s.v.chapter === 0,
    `title="${s.titleClass}" chapter=${s.v.chapter}`);

  // 参考片样式：胶囊 / 金色徽标 / 深蓝卡片 / 金色菱形要点 / 白字黑描边字幕
  const style = await page.evaluate(() => {
    const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo || null);
    const parseSum = (str) => (str.match(/[\d.]+/g) || []).slice(0, 3).reduce((a, b) => a + Number(b), 0);
    const badge = cs('#valley-chapter-badge');
    const chap = cs('.valley-chapter');
    const card = cs('.valley-card');
    const kick = cs('#valley-card-kicker');
    const li = cs('#valley-card-list li', '::before');
    const sub = cs('#valley-sub');
    return {
      chapBg: parseSum(chap.backgroundColor), chapRadius: parseFloat(chap.borderRadius),
      badgeGrad: badge.backgroundImage.includes('gradient'), badgeText: parseSum(badge.color),
      cardBg: parseSum(card.backgroundColor), cardRadius: parseFloat(card.borderRadius),
      kickColor: kick.color, kickUpper: kick.textTransform,
      diamond: li.content, diamondColor: li.color,
      subColor: parseSum(sub.color), subShadow: sub.textShadow !== 'none', subStroke: parseFloat(sub.webkitTextStrokeWidth) || 0, subWeight: Number(sub.fontWeight),
    };
  });
  const goldish = (c) => { const m = (c.match(/\d+/g) || []).map(Number); return m.length >= 3 && m[0] > 200 && m[1] > 150 && m[2] < 160; };
  check('字幕样式学参考片：左上深蓝胶囊 + 金色徽标 / 右侧深蓝圆角卡 + 金色 kicker + 金色菱形要点 / 底部白字黑描边字幕',
    style.chapBg < 180 && style.chapRadius >= 18 && style.badgeGrad && style.badgeText < 200 &&
    style.cardBg < 180 && style.cardRadius >= 10 && goldish(style.kickColor) && style.kickUpper === 'uppercase' &&
    style.diamond.includes('◆') && goldish(style.diamondColor) &&
    style.subColor > 720 && style.subShadow && style.subStroke >= 0.3 && style.subWeight >= 700,
    JSON.stringify({ chapBg: style.chapBg, badgeGrad: style.badgeGrad, cardBg: style.cardBg, kick: style.kickColor, diamond: style.diamond, subWeight: style.subWeight, stroke: style.subStroke }));

  check('第一章文案齐全：01 / 06 徽标、章节名、卡片标题、三条要点、底部字幕、默认 15:30 午后',
    s.badge === '01 / 06' && s.label === '第一层 · 风起山谷' && s.kicker === 'SCENE CARD #01 · VALLEY + WIND' &&
    s.cardTitle === '风从很远的地方来' && s.bullets.length === 3 && s.bullets[0].includes('嫩绿') &&
    s.sub === '风从山那边来，草先知道了。' && s.subClass.includes('show') && s.v.paletteName === '15:30 午后',
    `${s.badge} | ${s.cardTitle} | ${s.sub}`);

  let a = await snapshotAudio(page);
  check('风谷声音：独立谷风 / 高空风 / 草叶沙沙三层淡入，城市层让位',
    a.state === 'running' && a.windyTarget === 1 && a.windyLevel > 0.4 && a.valleyWind > 0.08 && a.valleyAir > 0.03 && a.valleyGrass > 0.02 && a.valleySwell > 0.3,
    JSON.stringify({ windy: a.windyLevel, wind: a.valleyWind, air: a.valleyAir, grass: a.valleyGrass, swell: a.valleySwell }));
  await page.screenshot({ path: path.join(outDir, 'windy-ch1.png') });

  // 帧率（风谷第一章）
  let minFps = 999;
  for (let i = 0; i < 5; i++) { await wait(260); minFps = Math.min(minFps, await page.evaluate(() => window.__WANFENG__.fps)); }
  check('风谷帧率 ≥ 40 FPS（1600×900）', minFps >= 40, `min=${minFps} fps`);

  // → 切章
  await page.keyboard.press('ArrowRight');
  await wait(1500);
  s = await snapshotValley(page);
  check('→ 切到第二章：02 / 06 风吹草海，卡片与字幕一起换',
    s.v.chapter === 1 && s.badge === '02 / 06' && s.label === '第二层 · 风吹草海' && s.kicker === 'SCENE CARD #02 · GRASS IN WIND' &&
    s.cardTitle === '草浪一层接一层' && s.bullets.length === 3 && s.subClass.includes('show') && s.sub.length > 6 && s.cardClass.includes('show'),
    `${s.badge} | ${s.cardTitle} | ${s.sub}`);
  await page.screenshot({ path: path.join(outDir, 'windy-ch2.png') });

  // 1–4 切色板
  const palNames = ['12:30 正午', '15:30 午后', '19:00 黄金', '20:15 日落'];
  const seen = [];
  for (const [key, idx] of [['Digit3', 2], ['Digit4', 3], ['Digit1', 0], ['Digit2', 1]]) {
    await page.keyboard.press(key);
    await wait(450);
    const p = await page.evaluate(() => ({ pal: window.__WANFENG__.valley.palette, name: window.__WANFENG__.valley.paletteName, active: Array.from(document.querySelectorAll('#valley-palettes button.active')).map((b) => b.dataset.palette), palCls: document.getElementById('valley-palettes').className }));
    seen.push(p.pal === idx && p.name === palNames[idx] && p.active.length === 1 && p.active[0] === String(idx) && p.palCls.includes('show'));
  }
  check('数字键 1–4 切四时色板（正午 / 午后 / 黄金 / 日落），色板条出现并高亮当前项', seen.every(Boolean), `ok=${seen.filter(Boolean).length}/4`);
  await page.keyboard.press('Digit4');
  await wait(2200);
  await page.screenshot({ path: path.join(outDir, 'windy-ch2-sunset.png') });

  // H 隐藏字幕 UI
  await page.keyboard.press('KeyH');
  await wait(350);
  const hid = await page.evaluate(() => ({ flag: window.__WANFENG__.valley.uiHidden, cls: document.getElementById('valley-ui').className, op: getComputedStyle(document.querySelector('.valley-card')).opacity, subOp: getComputedStyle(document.getElementById('valley-sub')).opacity }));
  await page.keyboard.press('KeyH');
  await wait(350);
  const unhid = await page.evaluate(() => ({ flag: window.__WANFENG__.valley.uiHidden, cls: document.getElementById('valley-ui').className, op: getComputedStyle(document.querySelector('.valley-card')).opacity }));
  check('H 隐藏 / 再按恢复字幕与卡片（ui-hidden 时卡片与字幕透明）',
    hid.flag === true && hid.cls.includes('ui-hidden') && Number(hid.op) < 0.05 && Number(hid.subOp) < 0.05 && unhid.flag === false && !unhid.cls.includes('ui-hidden') && Number(unhid.op) > 0.5,
    `hidden op=${hid.op} → shown op=${unhid.op}`);

  // 空格暂停 / 继续
  await page.keyboard.press('Space');
  await wait(500);
  const t0 = await page.evaluate(() => window.__WANFENG__.valley.time);
  await wait(900);
  const t1 = await page.evaluate(() => window.__WANFENG__.valley.time);
  s = await snapshotValley(page);
  const pauseOk = s.v.on && s.v.paused && s.mode === 'paused' && !s.pauseHidden && s.pauseTitle === '风停了一会儿' && s.pauseClock === 'WINDY VALLEY' &&
    s.pauseLoc === '去有风的地方' && s.resumeB === '继续吹风' && s.windyB === '离开风谷' && s.windyCls.includes('is-on') &&
    s.autoDisplay === 'none' && s.rainDisplay === 'none' && Math.abs(t1 - t0) < 0.08;
  check('空格 / Esc 暂停风谷：面板切成「风停了一会儿」，城市专属按钮收起，时间冻结', pauseOk, `t ${t0}→${t1} auto=${s.autoDisplay} rain=${s.rainDisplay}`);
  await page.screenshot({ path: path.join(outDir, 'windy-pause.png') });
  await page.keyboard.press('Space');
  await wait(800);
  const resumed = await page.evaluate(() => ({ on: window.__WANFENG__.valley.on, paused: window.__WANFENG__.valley.paused, mode: window.__WANFENG__.mode, pauseHidden: document.getElementById('pause').classList.contains('hidden'), t: window.__WANFENG__.valley.time }));
  check('再按空格继续：暂停面板收起，风谷时间继续走', resumed.on && !resumed.paused && resumed.mode === 'menu' && resumed.pauseHidden && resumed.t > t1 + 0.3, `t=${resumed.t}`);

  // Esc 暂停 + 点「继续吹风」恢复
  await page.keyboard.press('Escape');
  await wait(450);
  const p2 = await page.evaluate(() => ({ paused: window.__WANFENG__.valley.paused, pauseHidden: document.getElementById('pause').classList.contains('hidden') }));
  await page.click('#btn-resume');
  await wait(450);
  const p3 = await page.evaluate(() => ({ paused: window.__WANFENG__.valley.paused, pauseHidden: document.getElementById('pause').classList.contains('hidden'), mode: window.__WANFENG__.mode }));
  check('Esc 暂停 → 点「继续吹风」回到风谷', p2.paused && !p2.pauseHidden && !p3.paused && p3.pauseHidden && p3.mode === 'menu', `paused=${p3.paused} mode=${p3.mode}`);

  // 暂停 → 回到标题
  await page.keyboard.press('Escape');
  await wait(450);
  await page.click('#btn-title');
  await wait(2300);
  const backTitle = await page.evaluate(() => {
    const w = window.__WANFENG__; const a = w.snapshots.audio;
    return { on: w.valley.on, mode: w.mode, body: document.body.className, menuHidden: document.getElementById('menu').classList.contains('hidden'), pauseHidden: document.getElementById('pause').classList.contains('hidden'), uiShow: document.getElementById('valley-ui').classList.contains('show'), windyTarget: a.windyTarget, wind: a._valleyWindGain ? a._valleyWindGain.gain.value : -1, rainBtnDisplay: getComputedStyle(document.getElementById('btn-pause-rain')).display };
  });
  check('暂停面板「回到标题」离开风谷：回标题页、UI 收起、风谷声音淡出、暂停按钮恢复',
    !backTitle.on && backTitle.mode === 'menu' && !backTitle.body.includes('valley-on') && !backTitle.menuHidden && backTitle.pauseHidden && !backTitle.uiShow && backTitle.windyTarget === 0 && backTitle.wind < 0.08 && backTitle.rainBtnDisplay !== 'none',
    `mode=${backTitle.mode} windyTarget=${backTitle.windyTarget} valleyWind=${backTitle.wind.toFixed(3)}`);
  await page.screenshot({ path: path.join(outDir, 'windy-back-menu.png') });

  /* ================================================================== */
  /* 2. 城市漫步 → V 进入风谷 → 离开回原模式 + 渲染管线 / 声音恢复       */
  /* ================================================================== */
  console.log('\n=== 城市 ↔ 风谷 切换 ===');
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__WANFENG__.mode === 'walk' && window.__WANFENG__.audioState.state === 'running', null, { timeout: 20000 });
  await wait(1800);
  const cityBefore = await page.evaluate(() => {
    const w = window.__WANFENG__; const a = w.snapshots.audio;
    return { wind: a.windGain.gain.value, rain: a.rainGain.gain.value, player: w.player, zone: w.zone, rainOn: w.rainNight.on };
  });
  await page.keyboard.press('KeyV');
  await wait(2300);
  s = await snapshotValley(page);
  const soundIn = await snapshotAudio(page);
  const pipeIn = await page.evaluate(() => { const w = window.__WANFENG__; return { rpScene: w.snapshots.renderPass.scene === w.snapshots.valley.scene, rpCam: w.snapshots.renderPass.camera === w.snapshots.valley.camera, camDist: Math.hypot(w.snapshots.valley.camera.position.x, w.snapshots.valley.camera.position.z) }; });
  check('城市里按 V 进入风谷：记录来源模式 walk，HUD 收起，渲染管线切到独立山谷场景与相机',
    s.v.on && s.v.from === 'walk' && s.body.includes('valley-on') && s.hudHidden && pipeIn.rpScene && pipeIn.rpCam,
    `from=${s.v.from} rpScene=${pipeIn.rpScene} rpCam=${pipeIn.rpCam}`);
  check('风谷里城市声音让位：谷风声升起、城市风 / 雨声压低到原来的三成以下',
    soundIn.windyLevel > 0.5 && soundIn.cityWind < cityBefore.wind * 0.4 + 0.001 && soundIn.cityRain < cityBefore.rain * 0.4 + 0.001 && soundIn.valleyWind > 0.05,
    `cityWind ${cityBefore.wind.toFixed(3)}→${soundIn.cityWind.toFixed(3)} cityRain ${cityBefore.rain.toFixed(3)}→${soundIn.cityRain.toFixed(3)} valleyWind=${soundIn.valleyWind}`);

  // ArrowLeft 从第一章往前绕到 FINALE
  await page.keyboard.press('ArrowLeft');
  await wait(650);
  s = await snapshotValley(page);
  check('← 从第一章往前绕到 FINALE：色板条出现，卡片让出色板条位置不与色板重叠',
    s.v.chapter === 5 && s.badge === 'FINALE' && s.kicker === 'FINALE · FOUR PALETTES' && s.cardTitle === '同一阵风，四种天色' &&
    s.palettesClass.includes('show') && s.uiClass.includes('pal-visible') &&
    s.rects.pal.b <= s.rects.card.t + 0.5 && !overlap(s.rects.pal, s.rects.card),
    `pal.b=${s.rects.pal ? Math.round(s.rects.pal.b) : '?'} card.t=${s.rects.card ? Math.round(s.rects.card.t) : '?'}`);
  // FINALE 自动轮换色板：等 6 秒后应换到下一个时段
  const pal0 = await page.evaluate(() => window.__WANFENG__.valley.palette);
  await wait(5600);
  const pal1 = await page.evaluate(() => window.__WANFENG__.valley.palette);
  await page.screenshot({ path: path.join(outDir, 'windy-finale.png') });
  check('FINALE 自动轮换四时色板（约 5 秒一换）', pal1 !== pal0, `palette ${pal0} → ${pal1}`);
  // 点色板条按钮
  await page.click('#valley-palettes button[data-palette="3"]');
  await wait(700);
  const palClick = await page.evaluate(() => ({ pal: window.__WANFENG__.valley.palette, name: window.__WANFENG__.valley.paletteName, active: Array.from(document.querySelectorAll('#valley-palettes button.active')).map((b) => b.dataset.palette) }));
  await wait(2000);
  await page.screenshot({ path: path.join(outDir, 'windy-finale-sunset.png') });
  check('点色板条的「20:15 日落」：切到日落色板并高亮', palClick.pal === 3 && palClick.name === '20:15 日落' && palClick.active[0] === '3', `${palClick.name}`);

  // ArrowRight 从 FINALE 绕回第一章
  await page.keyboard.press('ArrowRight');
  await wait(1200);
  s = await snapshotValley(page);
  check('→ 从 FINALE 绕回第一章，色板回到 15:30 午后', s.v.chapter === 0 && s.badge === '01 / 06' && s.v.paletteName === '15:30 午后', `${s.badge} ${s.v.paletteName}`);

  // V 离开风谷 → 回到晚风路原地
  await page.keyboard.press('KeyV');
  await wait(2000);
  const cityAfter = await page.evaluate(() => {
    const w = window.__WANFENG__; const a = w.snapshots.audio;
    return { on: w.valley.on, mode: w.mode, body: document.body.className, hudHidden: document.getElementById('hud').classList.contains('hidden'), uiShow: document.getElementById('valley-ui').classList.contains('show'), rpScene: w.snapshots.renderPass.scene === w.snapshots.scene, rpCam: w.snapshots.renderPass.camera === w.snapshots.camera, player: w.player, zone: w.zone, windyTarget: a.windyTarget, windyLevel: a.windyLevel, valleyWind: a._valleyWindGain ? a._valleyWindGain.gain.value : -1, cityWind: a.windGain.gain.value, cityRain: a.rainGain.gain.value };
  });
  check('风谷里按 V 离开：回到晚风路原位置 / 区域，HUD 与字幕 UI 切回，渲染管线回到城市场景',
    !cityAfter.on && cityAfter.mode === 'walk' && !cityAfter.body.includes('valley-on') && !cityAfter.hudHidden && !cityAfter.uiShow && cityAfter.rpScene && cityAfter.rpCam &&
    Math.hypot(cityAfter.player.x - cityBefore.player.x, cityAfter.player.z - cityBefore.player.z) < 0.6 && cityAfter.zone === cityBefore.zone,
    `mode=${cityAfter.mode} zone=${cityAfter.zone} dxz=${Math.hypot(cityAfter.player.x - cityBefore.player.x, cityAfter.player.z - cityBefore.player.z).toFixed(2)}`);
  check('离开风谷后声音交还城市：风谷声淡出，城市风 / 雨声回到原来量级',
    cityAfter.windyTarget === 0 && cityAfter.windyLevel < 0.6 && cityAfter.valleyWind < 0.06 && cityAfter.cityWind > cityBefore.wind * 0.7 && cityAfter.cityRain > cityBefore.rain * 0.7,
    `windyLevel=${cityAfter.windyLevel.toFixed(2)} valleyWind=${cityAfter.valleyWind} cityWind ${cityBefore.wind.toFixed(3)}→${cityAfter.cityWind.toFixed(3)}`);
  await wait(600);
  await page.screenshot({ path: path.join(outDir, 'windy-return-city.png') });

  // 城市暂停菜单 → 去有风的地方 → 暂停 → 离开风谷（应回漫步）
  await page.keyboard.press('Escape');
  await wait(600);
  const cityPause = await page.evaluate(() => {
    const b = document.getElementById('btn-pause-windy'); const r = b.getBoundingClientRect();
    return { mode: window.__WANFENG__.mode, visible: r.height > 20 && getComputedStyle(b).visibility !== 'hidden', text: b.querySelector('.btn-text b').textContent, display: getComputedStyle(b).display, autoDisplay: getComputedStyle(document.getElementById('btn-pause-auto')).display, rainDisplay: getComputedStyle(document.getElementById('btn-pause-rain')).display };
  });
  check('晚风路暂停菜单里也有「去有风的地方」按钮（原按钮都还在）',
    cityPause.mode === 'paused' && cityPause.visible && cityPause.text === '去有风的地方' && cityPause.display !== 'none' && cityPause.autoDisplay !== 'none' && cityPause.rainDisplay !== 'none',
    JSON.stringify(cityPause));
  await page.screenshot({ path: path.join(outDir, 'windy-city-pause.png') });
  await page.click('#btn-pause-windy');
  await wait(1500);
  const viaPause = await page.evaluate(() => ({ on: window.__WANFENG__.valley.on, from: window.__WANFENG__.valley.from, pauseHidden: document.getElementById('pause').classList.contains('hidden'), body: document.body.className }));
  check('从晚风路暂停菜单进入风谷：暂停面板收起，来源模式记作 walk',
    viaPause.on && viaPause.from === 'walk' && viaPause.pauseHidden && viaPause.body.includes('valley-on'), JSON.stringify(viaPause));
  await page.keyboard.press('Escape');
  await wait(450);
  const vp2 = await snapshotValley(page);
  await page.click('#btn-pause-windy');
  await wait(900);
  const backWalk = await page.evaluate(() => ({ on: window.__WANFENG__.valley.on, mode: window.__WANFENG__.mode, pauseHidden: document.getElementById('pause').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden'), body: document.body.className }));
  check('风谷暂停面板的「离开风谷」直接回到刚才的晚风路漫步',
    vp2.v.paused && vp2.windyB === '离开风谷' && !backWalk.on && backWalk.mode === 'walk' && backWalk.pauseHidden && !backWalk.hudHidden && !backWalk.body.includes('valley-on'),
    `mode=${backWalk.mode}`);
  check('桌面全程无页面 / 控制台报错', errors.length === 0, errors.slice(0, 4).join(' | '));
  await ctx.close();

  /* ================================================================== */
  /* 3. 小屏 390×844：布局不重叠 + 截图                                 */
  /* ================================================================== */
  console.log('\n=== 去有风的地方 · 小屏 390×844 ===');
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  const merrs = [];
  mp.on('pageerror', (e) => merrs.push(e.message));
  await mp.goto(url, { waitUntil: 'load' });
  await mp.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await wait(300);
  const mMenu = await mp.evaluate(() => {
    const b = document.getElementById('btn-windy').getBoundingClientRect(); const f = document.querySelector('.menu-foot').getBoundingClientRect();
    return { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, btn: { t: b.top, b: b.bottom, l: b.left, r: b.right }, footTop: f.top, footBot: f.bottom };
  });
  check('小屏标题页：去有风的地方按钮在视口内且在页脚上方，无横向滚动',
    mMenu.btn.b <= mMenu.footTop && mMenu.btn.l >= 0 && mMenu.btn.r <= mMenu.vw && mMenu.footBot <= mMenu.vh && mMenu.sw <= mMenu.vw,
    `btn.bottom=${mMenu.btn.b.toFixed(0)} foot.top=${mMenu.footTop.toFixed(0)}`);
  await mp.screenshot({ path: path.join(outDir, 'windy-mobile-menu.png') });
  await mp.tap('#btn-windy');
  await wait(4400);
  const m1 = await snapshotValley(mp);
  const mr = m1.rects;
  check('小屏风谷：章节胶囊、卡片、字幕都在屏内且互不重叠',
    within(mr.chapter, m1.vw, m1.vh) && within(mr.card, m1.vw, m1.vh) && within(mr.sub, m1.vw, m1.vh) && m1.sw <= m1.vw &&
    !overlap(mr.chapter, mr.card) && !overlap(mr.card, mr.sub),
    `chap=${Math.round(mr.chapter.l)},${Math.round(mr.chapter.t)}-${Math.round(mr.chapter.r)},${Math.round(mr.chapter.b)} card=${Math.round(mr.card.l)},${Math.round(mr.card.t)}-${Math.round(mr.card.r)},${Math.round(mr.card.b)}`);
  await mp.screenshot({ path: path.join(outDir, 'windy-mobile-ch1.png') });
  // FINALE：色板条不压章节胶囊和卡片
  await mp.evaluate(() => window.__WANFENG__.valleyChapter(5));
  await wait(1200);
  const m2 = await snapshotValley(mp);
  const r2 = m2.rects;
  check('小屏 FINALE：色板条在屏内、不压章节胶囊、卡片让到色板条下方，字幕不出屏',
    within(r2.pal, m2.vw, m2.vh) && within(r2.card, m2.vw, m2.vh) && within(r2.sub, m2.vw, m2.vh) &&
    !overlap(r2.pal, r2.chapter) && !overlap(r2.pal, r2.card) && !overlap(r2.card, r2.sub) &&
    r2.pal.b <= r2.card.t + 1,
    `chap.b=${Math.round(r2.chapter.b)} pal=${Math.round(r2.pal.t)}-${Math.round(r2.pal.b)} card.t=${Math.round(r2.card.t)} sub.t=${Math.round(r2.sub.t)}`);
  await mp.screenshot({ path: path.join(outDir, 'windy-mobile-finale.png') });
  check('小屏全程无页面报错', merrs.length === 0, merrs.slice(0, 3).join(' | '));
  await mctx.close();

  await browser.close();
  results.pass = results.checks.every((c) => c.ok);
  console.log(`\nWINDY ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('WINDY_CRASH', e); process.exit(1); });
