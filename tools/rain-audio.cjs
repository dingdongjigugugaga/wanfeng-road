// 雨声质感与耳机电平专项验收：node tools/rain-audio.cjs
// 验收点：四层立体声雨幕（远雨 / 中景雨帘 / 近处雨点 / 低频雨脚）都在响、
// 高频柔化（降噪感）、雨势有起伏、近处滴水随机出现、耳机歌曲音量调到约 0.68 且雨声保留。
const path = require('node:path');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '..');
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');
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
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 90000 });
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__WANFENG__.mode === 'walk' && window.__WANFENG__.audioState.state === 'running', null, { timeout: 15000 });
  await page.evaluate(() => window.__WANFENG__.setWeather('storm'));
  await page.waitForFunction(() => window.__WANFENG__.weather.rain > 0.8, null, { timeout: 15000 });
  await wait(1400);

  // 1) 四层雨声结构 + 立体声 + 高频柔化
  const layerInfo = await page.evaluate(() => {
    const a = window.__WANFENG__.snapshots.audio;
    return {
      channels: a._rainWide ? a._rainWide.numberOfChannels : 0,
      hasLayers: !!(a._rainBedGain && a._rainMidGain && a._rainPatGain && a._rainBodyGain && a._rainPatLow && a._rainMidFilter),
      bed: a._rainBedGain ? a._rainBedGain.gain.value : -1,
      mid: a._rainMidGain ? a._rainMidGain.gain.value : -1,
      pat: a._rainPatGain ? a._rainPatGain.gain.value : -1,
      body: a._rainBodyGain ? a._rainBodyGain.gain.value : -1,
      patLow: a._rainPatLow ? a._rainPatLow.frequency.value : -1,
      patBand: a._rainPatFilter ? a._rainPatFilter.frequency.value : -1,
      airGain: a._rainAir ? a._rainAir.gain.value : 0,
      rainGain: a.rainGain ? a.rainGain.gain.value : -1,
    };
  });
  check('雨声是左右独立的立体声宽雨幕 + 四层（远雨 / 中景雨帘 / 近处雨点 / 低频雨脚）',
    layerInfo.channels === 2 && layerInfo.hasLayers && [layerInfo.bed, layerInfo.mid, layerInfo.pat, layerInfo.body].every((v) => v > 0.03),
    JSON.stringify({ bed: +layerInfo.bed.toFixed(3), mid: +layerInfo.mid.toFixed(3), pat: +layerInfo.pat.toFixed(3), body: +layerInfo.body.toFixed(3) }));
  check('雨声做了柔化降噪：2.4kHz 高频衰减 5.5dB，近处雨点带通 + 3.3~4.1kHz 低通',
    layerInfo.airGain <= -4.5 && layerInfo.patLow > 2800 && layerInfo.patLow < 4600 && layerInfo.patBand > 1800 && layerInfo.patBand < 3200,
    `air=${layerInfo.airGain}dB patBand=${Math.round(layerInfo.patBand)}Hz patLow=${Math.round(layerInfo.patLow)}Hz`);

  // 2) 雨势起伏：采样 3.4 秒，远雨 / 中景 / 近处雨点三层都要随时间涨落
  await page.evaluate(() => {
    const a = window.__WANFENG__.snapshots.audio;
    window.__drips = 0;
    if (!a.__dripWrapped) {
      const orig = a._scheduleRainDrip.bind(a);
      a._scheduleRainDrip = (at, s) => { window.__drips++; return orig(at, s); };
      a.__dripWrapped = true;
    }
  });
  const samples = [];
  for (let i = 0; i < 46; i++) {
    await wait(120);
    samples.push(await page.evaluate(() => {
      const a = window.__WANFENG__.snapshots.audio;
      return {
        swell: a.rainSwell,
        bed: a._rainBedGain.gain.value,
        mid: a._rainMidGain.gain.value,
        pat: a._rainPatGain.gain.value,
        drips: window.__drips,
      };
    }));
  }
  const range = (key) => Math.max(...samples.map((s) => s[key])) - Math.min(...samples.map((s) => s[key]));
  const rBed = range('bed');
  const rMid = range('mid');
  const rPat = range('pat');
  const drips = samples[samples.length - 1].drips;
  check('雨势有起伏：远雨 / 中景雨帘 / 近处雨点三层音量都在呼吸涨落', rBed > 0.005 && rMid > 0.008 && rPat > 0.010 && range('swell') > 0.05, `Δbed=${rBed.toFixed(3)} Δmid=${rMid.toFixed(3)} Δpat=${rPat.toFixed(3)} Δswell=${range('swell').toFixed(2)}`);
  check('零星近处滴水 / 檐下水珠在随机出现（约 5.5 秒内 ≥ 5 颗）', drips >= 5, `drips=${drips}`);

  // 3) 耳机歌曲音量上调到约 0.68，雨声仍保留
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await wait(1000);
  await page.keyboard.press('KeyP');
  await wait(3200);
  const phone = await page.evaluate(() => {
    const a = window.__WANFENG__.snapshots.audio;
    return { phone: window.__WANFENG__.phone, rainLayer: a.rainGain.gain.value, hp: a.headphoneLevel, audio: window.__WANFENG__.audioState };
  });
  check('按 P 后耳机歌曲音量调到约 0.68（比之前 0.55 稍大）', phone.phone.playing && phone.phone.volume >= 0.62 && phone.phone.volume <= 0.72, `vol=${phone.phone.volume}`);
  check('耳机模式下雨声仍在（只轻收 8%）', phone.audio.state === 'running' && phone.hp > 0.8 && phone.rainLayer > 0.15, `rainGain=${phone.rainLayer.toFixed(3)} hp=${phone.hp.toFixed(2)}`);
  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));

  results.pass = results.checks.every((c) => c.ok);
  console.log(`\nRAIN_AUDIO ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('RAIN_AUDIO_CRASH', e); process.exit(1); });
