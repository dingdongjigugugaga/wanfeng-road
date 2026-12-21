/**
 * Records a silent in-engine promo clip (WebM, 1600x900, ~33 s) by flying a
 * scripted first-person camera through the live scene. The clip is captured
 * straight from the WebGL canvas with MediaRecorder, so it starts on the first
 * frame of the walk (no loading screen, no HUD).
 *
 *   node tools/promo.cjs
 *
 * Output: media/wanfeng_walk.webm
 */
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'media');
fs.mkdirSync(outDir, { recursive: true });
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');

// keyframes: [t(sec), x, z, yaw, pitch]
const KEYS = [
  [0.0, 3.6, 18.0, 0.02, 0.045],
  [4.0, 2.9, 9.0, -0.06, 0.05],
  [7.5, 5.9, 0.5, -0.72, 0.09],
  [10.5, 6.2, -7.5, -0.55, 0.085],
  [13.0, 5.0, -13.2, -0.05, 0.07],
  [15.5, 1.6, -14.4, 0.62, 0.065],
  [18.5, -2.9, -17.0, 1.22, 0.06],
  [21.5, -2.7, -23.0, 0.25, 0.055],
  [24.0, -2.2, -25.0, 0.08, 0.05],
  [26.5, -1.8, -23.4, 1.25, 0.05],
  [28.6, -1.3, -21.4, 2.35, 0.05],
  [30.8, -1.0, -20.2, 3.02, 0.055],
  [33.5, -1.0, -20.0, 2.98, 0.055],
];

/** Cubic Hermite through the keyframes (non-uniform times) → [x, z, yaw, pitch] at `hz`. */
function hermiteSamples(keys, hz = 60) {
  const out = [];
  const n = keys.length;
  const tang = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)];
    const b = keys[Math.min(n - 1, i + 1)];
    const dt = b[0] - a[0] || 1;
    return [1, 2, 3, 4].map((c) => (b[c] - a[c]) / dt);
  });
  const total = keys[n - 1][0];
  const count = Math.round(total * hz);
  for (let s = 0; s <= count; s++) {
    const t = s / hz;
    let i = 0;
    while (i < n - 2 && t > keys[i + 1][0]) i++;
    const k0 = keys[i];
    const k1 = keys[i + 1];
    const dt = k1[0] - k0[0];
    const u = Math.min(1, Math.max(0, (t - k0[0]) / dt));
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const v = [1, 2, 3, 4].map((c) => h00 * k0[c] + h10 * dt * tang[i][c - 1] + h01 * k1[c] + h11 * dt * tang[i + 1][c - 1]);
    out.push(v);
  }
  return out;
}

(async () => {
  const samples = hermiteSamples(KEYS, 60);
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 30000 });
  await page.evaluate(() => document.getElementById('btn-start').click());
  await page.waitForTimeout(300);
  await page.keyboard.press('h');
  await page.addStyleTag({ content: '#toast{display:none!important}' });
  await page.waitForTimeout(1600);

  const t0 = Date.now();
  const b64 = await page.evaluate(
    ({ samples, hz }) =>
      new Promise((resolve, reject) => {
        try {
          const W = window.__WANFENG__;
          const canvas = document.querySelector('canvas');
          const stream = canvas.captureStream(30);
          const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
          const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9_000_000 });
          const chunks = [];
          rec.ondataavailable = (e) => {
            if (e.data && e.data.size) chunks.push(e.data);
          };
          const stopped = new Promise((res) => {
            rec.onstop = res;
          });
          rec.onerror = (e) => reject(e.error || new Error('MediaRecorder error'));
          rec.start(500);

          const start = performance.now();
          const total = samples.length / hz;
          function tick() {
            const t = (performance.now() - start) / 1000;
            const i = Math.min(samples.length - 1, Math.floor(t * hz));
            const s = samples[i];
            W.teleport(s[0], s[1], s[2], s[3]);
            if (t < total) requestAnimationFrame(tick);
            else {
              setTimeout(async () => {
                try {
                  rec.stop();
                  await stopped;
                  const blob = new Blob(chunks, { type: 'video/webm' });
                  const buf = new Uint8Array(await blob.arrayBuffer());
                  let bin = '';
                  const CH = 0x8000;
                  for (let k = 0; k < buf.length; k += CH) bin += String.fromCharCode.apply(null, buf.subarray(k, k + CH));
                  resolve(btoa(bin));
                } catch (err) {
                  reject(err);
                }
              }, 250);
            }
          }
          requestAnimationFrame(tick);
        } catch (err) {
          reject(err);
        }
      }),
    { samples, hz: 60 },
  );
  console.log('captured in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  const dst = path.join(outDir, 'wanfeng_walk.webm');
  fs.writeFileSync(dst, Buffer.from(b64, 'base64'));
  console.log('saved', dst, (fs.statSync(dst).size / 1024 / 1024).toFixed(2) + ' MB');
  await browser.close();
})();
