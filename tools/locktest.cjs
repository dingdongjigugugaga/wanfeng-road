const { chromium } = require('playwright-core');
const path = require('path');
const { pathToFileURL } = require('url');

(async () => {
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  let failed = 0;
  const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
    if (!ok) failed++;
  };

  // --- A. pointer lock rejected asynchronously (blocked in embedded preview) ---
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      HTMLCanvasElement.prototype.requestPointerLock = function () {
        return Promise.reject(new DOMException('The root document of this element is not valid for pointer lock.', 'SecurityError'));
      };
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 20000 });
    await page.click('#btn-start');
    await page.waitForTimeout(500);
    const a = await page.evaluate(() => ({
      mode: window.__WANFENG__.mode,
      locked: window.__WANFENG__.locked,
      fallback: window.__WANFENG__.fallback,
      hint: !document.getElementById('retry-hint').classList.contains('hidden'),
      hintText: document.getElementById('retry-hint').textContent,
      dragClass: document.body.classList.contains('state-drag'),
    }));
    check('A 锁被拒绝时立刻进入自由视角兜底', a.mode === 'walk' && !a.locked && a.fallback && a.dragClass, JSON.stringify(a));
    check('A 显示自由视角提示', a.hint && /移动鼠标转向/.test(a.hintText), a.hintText);

    // free look: moving the cursor off-centre turns the view WITHOUT holding any button
    const yFree0 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    await page.mouse.move(980, 360);
    await page.waitForTimeout(450);
    const free = await page.evaluate(() => ({
      yaw: window.__WANFENG__.player.yaw,
      dragging: document.body.classList.contains('dragging'),
      dotShown: !document.getElementById('look-ui').classList.contains('look-off'),
      dotTransform: document.getElementById('look-dot').style.transform,
    }));
    check('A 不按鼠标键，鼠标移向右侧即可转向', Math.abs(free.yaw - yFree0) > 0.35 && !free.dragging, `Δyaw=${(free.yaw - yFree0).toFixed(3)}`);
    check('A 自由视角显示虚拟光标点', free.dotShown && /translate\(980/.test(free.dotTransform), free.dotTransform);

    // back to the centre ring → turning stops
    await page.mouse.move(640, 360);
    await page.waitForTimeout(150);
    const yc1 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    await page.waitForTimeout(400);
    const yc2 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    check('A 鼠标回到中心圆环后停止转向', Math.abs(yc2 - yc1) < 0.02, `Δyaw=${(yc2 - yc1).toFixed(4)}`);

    // holding the button still gives precise drag-to-look
    const y0 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(860, 380, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const y1 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    const hintAfter = await page.evaluate(() => !document.getElementById('retry-hint').classList.contains('hidden'));
    check('A 按住左键拖动仍可精细转视角', Math.abs(y1 - y0) > 0.2, `Δyaw=${(y1 - y0).toFixed(3)}`);
    check('A 拖动后收起提示', hintAfter === false);
    check('A 无页面报错', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  // --- B. requestPointerLock neither resolves nor rejects, no events (worst case webview) ---
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      HTMLCanvasElement.prototype.requestPointerLock = function () {};
    });
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 20000 });
    await page.click('#btn-start');
    await page.waitForTimeout(1100);
    const b = await page.evaluate(() => ({
      mode: window.__WANFENG__.mode,
      fallback: window.__WANFENG__.fallback,
      locked: window.__WANFENG__.locked,
    }));
    check('B 锁定静默失败超时后自动进入拖拽兜底', b.mode === 'walk' && b.fallback && !b.locked, JSON.stringify(b));
    // Click once (no movement), then a normal drag should turn the view
    const y0 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(500, 360, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const y1 = await page.evaluate(() => window.__WANFENG__.player.yaw);
    check('B 拖拽可转视角', Math.abs(y1 - y0) > 0.15, `Δyaw=${(y1 - y0).toFixed(3)}`);
    await ctx.close();
  }

  // --- C. normal browser: pointer lock granted, mouse look works, drag not left active ---
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForFunction(() => window.__WANFENG__ && window.__WANFENG__.mode === 'menu', null, { timeout: 20000 });
    await page.click('#btn-start');
    await page.waitForTimeout(600);
    const c = await page.evaluate(() => ({
      mode: window.__WANFENG__.mode,
      locked: window.__WANFENG__.locked,
      fallback: window.__WANFENG__.fallback,
    }));
    check('C 正常浏览器仍能锁定鼠标', c.mode === 'walk' && c.locked && !c.fallback, JSON.stringify(c));
    await ctx.close();
  }

  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
