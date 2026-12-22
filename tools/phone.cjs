// 雨夜手机 + 耳机听歌专项验收 / 截图：node tools/phone.cjs
// 需要本地歌曲文件 media/music/dongjing-butai-re.m4a（.gitignore，不随仓库分发）。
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

  // 1) 普通模式按 P：不进雨夜不给放歌，给提示
  await page.keyboard.press('KeyP');
  await wait(450);
  const normal = await page.evaluate(() => ({ phone: window.__WANFENG__.phone, toast: document.getElementById('toast-cn').textContent }));
  check('普通模式按 P 不进雨夜、给提示', !normal.phone.on && /雨夜才听歌/.test(normal.toast), `phone=${normal.phone.on} toast=${normal.toast}`);

  // 2) 进入雨夜（N）再按 P：掏出手机 + 耳机放歌
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.__WANFENG__.rainNight.on, null, { timeout: 15000 });
  await wait(1000);
  await page.keyboard.press('KeyP');
  await wait(2800);
  const open1 = await page.evaluate(() => ({
    phone: window.__WANFENG__.phone,
    audio: window.__WANFENG__.audioState,
    hp: window.__WANFENG__.snapshots.audio.headphoneLevel,
    hpt: window.__WANFENG__.snapshots.audio.headphoneTarget,
    rainLayer: window.__WANFENG__.snapshots.audio.rainGain ? window.__WANFENG__.snapshots.audio.rainGain.gain.value : -1,
    windLayer: window.__WANFENG__.snapshots.audio.windGain ? window.__WANFENG__.snapshots.audio.windGain.gain.value : -1,
    show: document.getElementById('phone-ui').classList.contains('show'),
    playingClass: document.getElementById('phone-ui').classList.contains('playing'),
    note: document.getElementById('phone-note').textContent,
  }));
  check('雨夜里按 P 掏出手机并播放《东京不太热》', open1.phone.on && open1.phone.available && open1.phone.source === 'default' && open1.phone.playing, JSON.stringify({ src: open1.phone.source, playing: open1.phone.playing, t: open1.phone.currentTime }));
  check('耳机里的歌进度在走（时长约 3:45）', open1.phone.currentTime > 1.5 && open1.phone.duration > 220 && open1.phone.duration < 230, `t=${open1.phone.currentTime} dur=${open1.phone.duration}`);
  check('歌曲淡入到目标音量（约 0.55）', open1.phone.volume >= 0.45, `vol=${open1.phone.volume}`);
  check('手机界面滑出 + 频谱动画激活 + 新文案', open1.show && open1.playingClass && open1.note === '人大多数的时候都漫无目的地走', open1.note);
  check('环境声仍在播放、耳机模式已生效', open1.audio.enabled && open1.audio.state === 'running' && open1.hpt > 0.9 && open1.hp > 0.75, `hp=${open1.hp.toFixed(2)} audio=${open1.audio.state}`);
  check('雨声层保留（没有被音乐顶掉）', open1.rainLayer > 0.15, `rainGain=${open1.rainLayer.toFixed(3)} windGain=${open1.windLayer.toFixed(3)}`);
  await page.screenshot({ path: path.join(outDir, 'phone-1-open.png') });
  results.shots.push('phone-1-open.png');
  await page.keyboard.press('KeyH');
  await wait(350);
  await page.screenshot({ path: path.join(outDir, 'phone-2-clean.png') });
  results.shots.push('phone-2-clean.png');

  // 3) 再按 P：手机收起、歌曲淡出暂停、雨声继续
  await page.keyboard.press('KeyP');
  await wait(1900);
  const close1 = await page.evaluate(() => ({
    phone: window.__WANFENG__.phone,
    hp: window.__WANFENG__.snapshots.audio.headphoneLevel,
    rainLayer: window.__WANFENG__.snapshots.audio.rainGain ? window.__WANFENG__.snapshots.audio.rainGain.gain.value : -1,
    audio: window.__WANFENG__.audioState,
    show: document.getElementById('phone-ui').classList.contains('show'),
  }));
  check('再按 P 手机收起、歌曲淡出暂停', !close1.phone.on && !close1.phone.playing && close1.phone.volume < 0.05 && !close1.show, `vol=${close1.phone.volume} hp=${close1.hp.toFixed(2)}`);
  check('收起手机后雨声仍在', close1.audio.enabled && close1.audio.state === 'running' && close1.rainLayer > 0.15, `rainGain=${close1.rainLayer.toFixed(3)}`);

  // 4) 再按 P：继续播放（从刚才的进度接着放）
  const tBefore = close1.phone.currentTime;
  await page.keyboard.press('KeyP');
  await wait(1600);
  const open2 = await page.evaluate(() => ({ phone: window.__WANFENG__.phone }));
  check('重新掏出手机从上次进度继续播放', open2.phone.playing && open2.phone.currentTime > tBefore + 0.5, `t ${tBefore} -> ${open2.phone.currentTime}`);

  // 5) M 静音：音乐淡出暂停；再按 M 恢复
  await page.keyboard.press('KeyM');
  await wait(1300);
  const muted = await page.evaluate(() => ({ phone: window.__WANFENG__.phone, sound: window.__WANFENG__.audioState }));
  check('M 静音时耳机音乐也暂停', muted.sound.soundOn === false && !muted.phone.playing, `soundOn=${muted.sound.soundOn} playing=${muted.phone.playing}`);
  await page.keyboard.press('KeyM');
  await wait(1600);
  const unmuted = await page.evaluate(() => ({ phone: window.__WANFENG__.phone, sound: window.__WANFENG__.audioState }));
  check('再按 M 恢复声音与音乐', unmuted.sound.soundOn === true && unmuted.phone.playing, `vol=${unmuted.phone.volume}`);

  // 6) 关闭雨夜模式（N）：手机自动收起、耳机模式归零
  await page.keyboard.press('KeyN');
  await wait(2100);
  const ended = await page.evaluate(() => ({ phone: window.__WANFENG__.phone, hp: window.__WANFENG__.snapshots.audio.headphoneLevel, show: document.getElementById('phone-ui').classList.contains('show'), rn: window.__WANFENG__.rainNight.on }));
  check('关闭雨夜模式自动收起手机、耳机模式归零', !ended.rn && !ended.phone.on && !ended.phone.playing && !ended.show && ended.hp < 0.25, `hp=${ended.hp.toFixed(2)}`);

  check('全程无页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  results.errors = errors;
  results.pass = results.checks.every((c) => c.ok);
  fs.writeFileSync(path.join(outDir, 'phone-report.json'), JSON.stringify(results, null, 2));
  console.log(`\nPHONE ${results.pass ? 'PASS' : 'FAIL'} (${results.checks.filter((c) => c.ok).length}/${results.checks.length})`);
  await browser.close();
  process.exit(results.pass ? 0 : 1);
})().catch((e) => { console.error('PHONE_CRASH', e); process.exit(1); });
