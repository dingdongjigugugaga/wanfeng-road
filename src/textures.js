import * as THREE from 'three';
import { canvasTexture, makeRng, TAU } from './utils.js';

const FONT_SANS = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans SC","Hiragino Sans GB",sans-serif';
const FONT_SERIF = '"KaiTi","STKaiti","Kaiti SC","Songti SC","SimSun",serif';
const FONT_SONG = '"Songti SC","STSong","SimSun","Noto Serif SC",serif';

/* ------------------------------------------------------------------ */
/* small canvas helpers                                                */
/* ------------------------------------------------------------------ */

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function shade(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amount * 255)));
  const h2 = (v) => f(v).toString(16).padStart(2, '0');
  return `#${h2(r)}${h2(g)}${h2(b)}`;
}

function speckle(ctx, w, h, rng, n, colors, rMin = 0.4, rMax = 1.8, alpha = 0.5) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = rng.range(alpha * 0.35, alpha);
    ctx.fillStyle = rng.pick(colors);
    const r = rng.range(rMin, rMax);
    ctx.fillRect(rng() * w, rng() * h, r, r);
  }
  ctx.globalAlpha = 1;
}

function washes(ctx, w, h, rng, n, light, dark, maxR = 110, amax = 0.08) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = rng.range(maxR * 0.35, maxR);
    const col = rng.chance(0.5) ? light : dark;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = rng.range(0.02, amax);
    g.addColorStop(0, `rgba(${col},${a})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function streaks(ctx, w, h, rng, n, color, aMax = 0.16, width = [6, 24], length = [80, 420]) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w;
    const len = rng.range(length[0], length[1]);
    const wd = rng.range(width[0], width[1]);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, rgba(color, rng.range(aMax * 0.5, aMax)));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, wd, len);
  }
}

function softEllipse(ctx, x, y, rx, ry, color, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(0.55, rgba(color, a * 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* ground                                                              */
/* ------------------------------------------------------------------ */

export function makeAsphaltMaps(seed = 101) {
  const rng = makeRng(seed);
  const rngB = makeRng(seed + 7001);
  const map = canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#3a3342';
    ctx.fillRect(0, 0, w, h);
    washes(ctx, w, h, rng, 90, '110,96,124', '20,15,30', 240, 0.12);
    // tar seams / patches
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = 'rgba(18,14,26,.16)';
      ctx.fillRect(rng() * w, rng() * h, rng.range(80, 260), rng.range(48, 150));
    }
    speckle(ctx, w, h, rng, 52000, ['#5b4f61', '#2b2433', '#4c4152', '#6c5c70', '#342b3d', '#7a687d', '#463a4c', '#3f3648'], 0.6, 2.6, 0.5);
    speckle(ctx, w, h, rng, 3200, ['#a391a8', '#1f1926', '#877590', '#b6a4ba'], 0.8, 3.2, 0.36);
    // aggregate pebbles with tiny highlight/shadow
    for (let k = 0; k < 2200; k++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = rng.range(1.2, 3.6);
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(160,144,170,.32)' : 'rgba(30,24,40,.4)';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * rng.range(0.55, 0.95), rng() * 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,235,255,.14)';
      ctx.fillRect(x - r * 0.4, y - r * 0.4, r * 0.7, 0.9);
    }
    // hairline cracks
    ctx.lineCap = 'round';
    for (let k = 0; k < 14; k++) {
      let x = rng() * w;
      let y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = rng.int(8, 20);
      for (let s = 0; s < steps; s++) {
        x += rng.range(-36, 36);
        y += rng.range(18, 50);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(14,10,20,.6)';
      ctx.lineWidth = rng.range(1.0, 2.6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(140,124,150,.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // faint oil sheen patches
    for (let k = 0; k < 5; k++) {
      softEllipse(ctx, rng() * w, rng() * h, rng.range(60, 160), rng.range(40, 90), '#8a7aa8', 0.1);
    }
  });
  // bump: mid grey base, raised aggregate, sunken cracks
  const bump = canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rngB() * w;
      const y = rngB() * h;
      const r = rngB.range(40, 160);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = rngB.chance(0.5) ? 255 : 0;
      g.addColorStop(0, `rgba(${v},${v},${v},.16)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 9000; k++) {
      const x = rngB() * w;
      const y = rngB() * h;
      const r = rngB.range(0.8, 3.4);
      const v = rngB.int(96, 220);
      ctx.fillStyle = `rgba(${v},${v},${v},.55)`;
      ctx.fillRect(x, y, r, r);
    }
    ctx.lineCap = 'round';
    for (let k = 0; k < 12; k++) {
      let x = rngB() * w;
      let y = rngB() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 16; s++) {
        x += rngB.range(-34, 34);
        y += rngB.range(18, 48);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(20,20,20,.7)';
      ctx.lineWidth = rngB.range(1.4, 3.2);
      ctx.stroke();
    }
  });
  bump.colorSpace = THREE.NoColorSpace;
  return { map, bump };
}

export function makeAsphalt(seed = 101) {
  return makeAsphaltMaps(seed).map;
}

export function makeBrickMaps(seed = 202) {
  const rng = makeRng(seed);
  const rngB = makeRng(seed + 7002);
  const rows = 16;
  const cols = 8;
  const map = canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#39323f';
    ctx.fillRect(0, 0, w, h);
    const bw = w / cols;
    const bh = h / rows;
    const palette = ['#6d6273', '#766a79', '#665c6d', '#807284', '#685d70', '#746678', '#5c5263', '#7b6d80'];
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < cols + 1; col++) {
        const x = col * bw + off;
        const y = row * bh;
        const base = rng.pick(palette);
        const sh = rng.range(-0.05, 0.055);
        ctx.fillStyle = shade(base, sh);
        ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        // per-brick mottling
        const g = ctx.createLinearGradient(x, y, x + bw, y + bh);
        g.addColorStop(0, 'rgba(255,235,255,.07)');
        g.addColorStop(0.5, 'rgba(255,235,255,0)');
        g.addColorStop(1, 'rgba(10,6,18,.12)');
        ctx.fillStyle = g;
        ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        // worn edges
        ctx.fillStyle = 'rgba(255,238,255,.13)';
        ctx.fillRect(x + 3, y + 3, bw - 6, 3);
        ctx.fillStyle = 'rgba(8,5,16,.3)';
        ctx.fillRect(x + 3, y + bh - 8, bw - 6, 5);
        ctx.fillRect(x + bw - 8, y + 3, 5, bh - 6);
        for (let k = 0; k < 4; k++) {
          softEllipse(ctx, x + rng.range(8, bw - 8), y + rng.range(6, bh - 6), rng.range(5, 20), rng.range(3, 10), rng.chance(0.5) ? '#8a7c92' : '#463d52', rng.range(0.06, 0.16));
        }
      }
    }
    speckle(ctx, w, h, rng, 26000, ['#8a7e92', '#3a3345', '#9c8ba4', '#2c2638', '#b0a0b8'], 0.5, 2.2, 0.34);
    // moss / dampness in joints
    for (let i = 0; i < 40; i++) {
      softEllipse(ctx, rng() * w, rng() * h, rng.range(16, 60), rng.range(10, 34), rng.chance(0.5) ? '#475243' : '#2f2a3d', rng.range(0.08, 0.22));
    }
    washes(ctx, w, h, rng, 50, '255,225,240', '12,8,20', 170, 0.09);
    // hairline cracks + worn patches
    ctx.strokeStyle = 'rgba(18,13,25,.5)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 8; k++) {
      let x = rng() * w;
      let y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 10; s++) {
        x += rng.range(-30, 30);
        y += rng.range(-16, 26);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  // bump: bricks raised, mortar joints recessed
  const bump = canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, 0, w, h);
    const bw = w / cols;
    const bh = h / rows;
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < cols + 1; col++) {
        const x = col * bw + off;
        const y = row * bh;
        const v = rngB.int(160, 220);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.roundRect(x + 5, y + 5, bw - 10, bh - 10, 7);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        ctx.fillRect(x + 9, y + 9, bw - 18, 3);
      }
    }
    for (let k = 0; k < 14000; k++) {
      const v = rngB.int(70, 240);
      ctx.fillStyle = `rgba(${v},${v},${v},.22)`;
      ctx.fillRect(rngB() * w, rngB() * h, rngB.range(1, 4), rngB.range(1, 4));
    }
  });
  bump.colorSpace = THREE.NoColorSpace;
  return { map, bump };
}

export function makeBrick(seed = 202) {
  return makeBrickMaps(seed).map;
}

export function makeDapple(seed, { W = 512, H = 2048, sizeX = 9.8, sizeZ = 172, clusters = 30, per = 12, rMin = 0.25, rMax = 1.7, alphaMax = 0.2, petals = 340 } = {}) {
  const rng = makeRng(seed);
  const cols = ['#ff8fb4', '#ff6e9d', '#ffb3c6', '#ea8ac0', '#ffa28f', '#d67ac2'];
  return canvasTexture(W, H, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const pxPerMx = w / sizeX;
    const pxPerMz = h / sizeZ;
    for (let c = 0; c < clusters; c++) {
      const cx = rng() * w;
      const cy = rng() * h;
      const spreadX = rng.range(1.0, 2.8) * pxPerMx;
      const spreadZ = rng.range(2.0, 5.5) * pxPerMz;
      for (let i = 0; i < per; i++) {
        const x = cx + rng.range(-spreadX, spreadX);
        const y = cy + rng.range(-spreadZ, spreadZ);
        const r = rng.range(rMin, rMax);
        const col = rng.pick(cols);
        softEllipse(ctx, x, y, r * pxPerMx, r * pxPerMz * rng.range(0.7, 1.3), col, rng.range(0.05, alphaMax));
      }
    }
    // a few far-flung patches
    for (let i = 0; i < clusters * 4; i++) {
      const r = rng.range(rMin * 0.5, rMax * 0.7);
      softEllipse(ctx, rng() * w, rng() * h, r * pxPerMx, r * pxPerMz, rng.pick(cols), rng.range(0.04, alphaMax * 0.7));
    }
    // fallen petals / leaf flecks
    for (let i = 0; i < petals; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const rx = rng.range(0.022, 0.052) * pxPerMx;
      const ry = rx * rng.range(0.55, 1.0) * (pxPerMz / pxPerMx);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * TAU);
      ctx.fillStyle = rng.chance(0.62) ? rgba(rng.pick(['#ff9dbf', '#ff86ad', '#ffc2b0', '#d896cc']), rng.range(0.2, 0.5)) : rgba(rng.pick(['#8f9a56', '#b8a85e', '#75844a']), rng.range(0.22, 0.5));
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, Math.max(0.8, ry), 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }, { wrap: false });
}

/* ------------------------------------------------------------------ */
/* walls, roofs, stone                                                 */
/* ------------------------------------------------------------------ */

export function makePlaster(seed, base, { damp = 0.3, streakN = 10, blobN = 20 } = {}) {
  const rng = makeRng(seed);
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    washes(ctx, w, h, rng, blobN, '255,240,245', '20,14,30', 90, 0.09);
    speckle(ctx, w, h, rng, 2600, ['#ffffff', '#000000', shade(base, 0.1), shade(base, -0.08)], 0.5, 1.8, 0.16);
    streaks(ctx, w, h, rng, streakN, '#1a1220', 0.18, [4, 16], [50, 230]);
    const g = ctx.createLinearGradient(0, h * 0.72, 0, h);
    g.addColorStop(0, 'rgba(16,10,22,0)');
    g.addColorStop(1, `rgba(16,10,22,${damp})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function makeRoofTiles(seed = 303, base = '#2b2a3f') {
  const rng = makeRng(seed);
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const rowH = 28;
    const colW = 26;
    for (let r = 0; r < Math.ceil(h / rowH); r++) {
      const y = r * rowH;
      for (let c = -1; c < w / colW + 1; c++) {
        const x = c * colW + (r % 2 ? colW / 2 : 0);
        ctx.fillStyle = shade(base, rng.range(-0.055, 0.06));
        ctx.fillRect(x + 1, y, colW - 2, rowH - 1);
        // rounded tile highlight
        ctx.fillStyle = 'rgba(190,170,220,.10)';
        ctx.fillRect(x + 2, y + 2, colW - 4, 3);
        ctx.fillStyle = 'rgba(6,4,14,.42)';
        ctx.fillRect(x, y + rowH - 4, colW, 4);
        ctx.fillStyle = 'rgba(6,4,14,.3)';
        ctx.fillRect(x, y, 2, rowH);
      }
    }
    // lichen + weather streaks
    for (let i = 0; i < 26; i++) {
      softEllipse(ctx, rng() * w, rng() * h, rng.range(8, 34), rng.range(6, 22), rng.chance(0.5) ? '#6d6272' : '#4c5a4e', rng.range(0.08, 0.22));
    }
    streaks(ctx, w, h, rng, 8, '#0a0712', 0.22, [6, 22], [100, 380]);
  });
}

export function makeStone(seed = 404, base = '#696173') {
  const rng = makeRng(seed);
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    washes(ctx, w, h, rng, 26, '236,226,240', '18,12,28', 90, 0.1);
    speckle(ctx, w, h, rng, 3200, ['#8a8192', '#4c4458', '#766d80', '#373043', '#9a90a2'], 0.5, 2.2, 0.32);
    streaks(ctx, w, h, rng, 8, '#1d1628', 0.2, [4, 18], [60, 220]);
    // little pock marks
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = 'rgba(20,14,28,.25)';
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, rng.range(1, 3.4), rng.range(0.8, 2.4), rng() * 3, 0, TAU);
      ctx.fill();
    }
  });
}

export function makeHazard(seed = 505) {
  const rng = makeRng(seed);
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d8b13a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#241c26';
    for (let x = -h * 2; x < w + h * 2; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 23, 0);
      ctx.lineTo(x + 23 - h, h);
      ctx.lineTo(x - h, h);
      ctx.closePath();
      ctx.fill();
    }
    speckle(ctx, w, h, rng, 500, ['#1a131c', '#f1d36a', '#5e4a2e'], 0.6, 2, 0.35);
    strands: for (let i = 0; i < 8; i++) {
      ctx.fillStyle = 'rgba(20,14,20,.25)';
      ctx.fillRect(rng() * w, rng() * h, rng.range(4, 16), rng.range(1, 3));
    }
  });
}

export function makeBark(seed = 606) {
  const rng = makeRng(seed);
  return canvasTexture(256, 512, (ctx, w, h) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const W = 128;
    const H = 256;
    ctx.fillStyle = '#4a3735';
    ctx.fillRect(0, 0, W, H);
    washes(ctx, W, H, rng, 40, '150,118,104', '16,10,14', 46, 0.16);
    // long vertical ridges (camphor bark is deeply furrowed)
    for (let i = 0; i < 46; i++) {
      const x = rng() * W;
      const len = rng.range(60, 250);
      const y0 = rng() * H - 20;
      ctx.strokeStyle = `rgba(20,12,16,${rng.range(0.3, 0.6)})`;
      ctx.lineWidth = rng.range(2.4, 5.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.bezierCurveTo(x + rng.range(-10, 10), y0 + len * 0.3, x + rng.range(-10, 10), y0 + len * 0.6, x + rng.range(-8, 8), y0 + len);
      ctx.stroke();
    }
    for (let i = 0; i < 120; i++) {
      const x = rng() * W;
      const len = rng.range(26, 130);
      const y0 = rng() * H;
      ctx.strokeStyle = rng.chance(0.58) ? `rgba(22,14,18,${rng.range(0.2, 0.5)})` : `rgba(140,108,92,${rng.range(0.14, 0.4)})`;
      ctx.lineWidth = rng.range(0.7, 2.6);
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.bezierCurveTo(x + rng.range(-7, 7), y0 + len * 0.3, x + rng.range(-7, 7), y0 + len * 0.6, x + rng.range(-5, 5), y0 + len);
      ctx.stroke();
    }
    // fine horizontal cracks between plates
    for (let i = 0; i < 60; i++) {
      const x = rng() * W;
      const y = rng() * H;
      ctx.strokeStyle = `rgba(16,10,14,${rng.range(0.18, 0.42)})`;
      ctx.lineWidth = rng.range(0.6, 1.5);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-8, 8), y + rng.range(1.5, 5));
      ctx.stroke();
    }
    // lichen blotches
    for (let i = 0; i < 9; i++) {
      softEllipse(ctx, rng() * W, rng() * H, rng.range(5, 16), rng.range(6, 18), rng.chance(0.5) ? '#7d8064' : '#8e8770', rng.range(0.1, 0.24));
    }
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = 'rgba(16,10,14,.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rng() * W, rng() * H, rng.range(3, 7), rng.range(6, 12), rng() * 3, 0, TAU);
      ctx.stroke();
    }
  });
}

/* ------------------------------------------------------------------ */
/* windows and apartment facades                                       */
/* ------------------------------------------------------------------ */

export function makeWindow(kind = 'warm', seed = 1, variant = 0) {
  const rng = makeRng(seed + variant * 37 + kind.length * 13);
  return canvasTexture(256, 320, (ctx, w, h) => {
    let top;
    let bottom;
    if (kind === 'warm') {
      top = '#ffe0a0';
      bottom = '#ff9e58';
    } else if (kind === 'gold') {
      top = '#ffe9b8';
      bottom = '#ffb36a';
    } else if (kind === 'cool') {
      top = '#d9ecff';
      bottom = '#8bb1e4';
    } else if (kind === 'tv') {
      top = '#bcd8ff';
      bottom = '#6e8fe0';
    } else {
      top = '#2a2a47';
      bottom = '#18172c';
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const lit = kind !== 'dark';
    // inner glow pool
    if (lit) {
      const rg = ctx.createRadialGradient(w * 0.5, h * 0.32, 10, w * 0.5, h * 0.42, w * 0.95);
      rg.addColorStop(0, 'rgba(255,255,235,.55)');
      rg.addColorStop(1, 'rgba(255,255,235,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    } else {
      // pale dusk reflection on dark glass
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#ff9ec4';
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h);
      ctx.lineTo(w * 0.48, 0);
      ctx.lineTo(w * 0.7, 0);
      ctx.lineTo(w * 0.3, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // curtains
    const curtainCol = lit ? (kind === 'cool' || kind === 'tv' ? 'rgba(236,244,255,.62)' : 'rgba(255,232,196,.58)') : 'rgba(112,88,134,.42)';
    const closed = variant === 1;
    ctx.fillStyle = curtainCol;
    if (closed) {
      ctx.fillRect(0, 0, w, h);
      for (let x = 10; x < w; x += 22) {
        ctx.fillStyle = 'rgba(0,0,0,.08)';
        ctx.fillRect(x, 0, 5, h);
      }
    } else {
      // left curtain
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w * (variant === 2 ? 0.42 : 0.28), 0);
      ctx.bezierCurveTo(w * 0.24, h * 0.3, w * 0.12, h * 0.62, w * 0.2, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      // right curtain
      ctx.beginPath();
      ctx.moveTo(w, 0);
      ctx.lineTo(w * (variant === 2 ? 0.66 : 0.76), 0);
      ctx.bezierCurveTo(w * 0.82, h * 0.32, w * 0.92, h * 0.66, w * 0.84, h);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      // curtain folds
      ctx.strokeStyle = 'rgba(60,35,40,.16)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(w * (0.06 + i * 0.05), 0);
        ctx.quadraticCurveTo(w * (0.12 + i * 0.04), h * 0.5, w * (0.08 + i * 0.035), h);
        ctx.moveTo(w * (0.94 - i * 0.05), 0);
        ctx.quadraticCurveTo(w * (0.88 - i * 0.04), h * 0.5, w * (0.93 - i * 0.035), h);
        ctx.stroke();
      }
    }

    // blinds
    if (variant === 2 && lit) {
      for (let y = 8; y < h * 0.55; y += 15) {
        ctx.fillStyle = 'rgba(60,34,24,.18)';
        ctx.fillRect(0, y, w, 3);
      }
    }

    // silhouettes
    if (lit) {
      ctx.fillStyle = 'rgba(60,30,24,.52)';
      if (kind === 'warm' && variant % 2 === 0) {
        // hanging pendant lamp
        ctx.fillRect(w * 0.5 - 2, 0, 4, h * 0.22);
        ctx.beginPath();
        ctx.moveTo(w * 0.5 - 32, h * 0.3);
        ctx.lineTo(w * 0.5 + 32, h * 0.3);
        ctx.lineTo(w * 0.5 + 16, h * 0.22);
        ctx.lineTo(w * 0.5 - 16, h * 0.22);
        ctx.closePath();
        ctx.fill();
      }
      if (variant === 2 || kind === 'gold') {
        // potted plant
        ctx.fillRect(w * 0.68, h * 0.78, 42, 46);
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.ellipse(w * 0.72 + rng.range(-22, 22), h * 0.74 - rng.range(0, 46), 13, 30, rng.range(-0.7, 0.7), 0, TAU);
          ctx.fill();
        }
      }
    }

    // inner shadow / slight vignette
    const vg = ctx.createLinearGradient(0, 0, w, 0);
    vg.addColorStop(0, 'rgba(20,10,20,.32)');
    vg.addColorStop(0.12, 'rgba(20,10,20,0)');
    vg.addColorStop(0.88, 'rgba(20,10,20,0)');
    vg.addColorStop(1, 'rgba(20,10,20,.32)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

function drawApartmentWindow(a, b, { x, y, w, h, kind, rng }) {
  const lit = kind !== 'dark';
  const warm = kind === 'warm' || kind === 'gold';
  let cTop;
  let cBot;
  if (kind === 'warm') {
    cTop = '#ffd489';
    cBot = '#ff9d52';
  } else if (kind === 'gold') {
    cTop = '#ffe2a6';
    cBot = '#ffb266';
  } else if (kind === 'cool') {
    cTop = '#cfe5ff';
    cBot = '#86abe0';
  } else {
    cTop = '#23223e';
    cBot = '#15142b';
  }

  const drawGlass = (ctx, isEmissive) => {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    if (isEmissive) {
      g.addColorStop(0, kind === 'warm' ? '#ffcf7c' : kind === 'gold' ? '#ffe0a0' : '#c4ddff');
      g.addColorStop(1, kind === 'warm' ? '#ff8738' : kind === 'gold' ? '#ffa458' : '#7a9fe0');
    } else {
      g.addColorStop(0, cTop);
      g.addColorStop(1, cBot);
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    if (!lit) {
      if (!isEmissive) {
        // glass reflection of dusk sky
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = '#ff9fc6';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.05, y + h);
        ctx.lineTo(x + w * 0.45, y);
        ctx.lineTo(x + w * 0.68, y);
        ctx.lineTo(x + w * 0.28, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else {
      // curtain on one side
      const side = rng.chance(0.5);
      ctx.fillStyle = isEmissive ? 'rgba(0,0,0,.28)' : 'rgba(255,236,205,.42)';
      if (side) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w * 0.3, y);
        ctx.quadraticCurveTo(x + w * 0.22, y + h * 0.6, x + w * 0.16, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x + w, y);
        ctx.lineTo(x + w * 0.72, y);
        ctx.quadraticCurveTo(x + w * 0.8, y + h * 0.55, x + w * 0.87, y + h);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
        ctx.fill();
      }
      if (rng.chance(0.25)) {
        // a bit of silhouette furniture / lamp
        ctx.fillStyle = isEmissive ? 'rgba(0,0,0,.42)' : 'rgba(70,40,40,.4)';
        if (warm) {
          ctx.fillRect(x + w * 0.52, y + h * 0.62, w * 0.1, h * 0.38);
          ctx.beginPath();
          ctx.ellipse(x + w * 0.57, y + h * 0.58, w * 0.13, h * 0.1, 0, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillRect(x + w * 0.3, y + h * 0.8, w * 0.4, h * 0.2);
        }
      }
    }

    // mullions: glass is divided into 2 or 3 panes
    ctx.fillStyle = isEmissive ? '#000000' : '#2a2233';
    const cols = w > h * 0.9 ? 3 : 2;
    for (let i = 1; i < cols; i++) {
      ctx.fillRect(x + (w * i) / cols - 2.5, y, 5, h);
    }
    ctx.fillRect(x, y + h * 0.36, w, 4.5);
  };

  drawGlass(a, false);
  if (lit) drawGlass(b, true);

  // frame: outer casing + bevel + inner sash
  a.strokeStyle = '#443c56';
  a.lineWidth = 13;
  a.strokeRect(x - 6, y - 6, w + 12, h + 12);
  a.strokeStyle = 'rgba(226,208,230,.26)';
  a.lineWidth = 3;
  a.strokeRect(x - 11, y - 11, w + 22, h + 22);
  a.strokeStyle = 'rgba(10,6,18,.6)';
  a.lineWidth = 3;
  a.strokeRect(x - 1, y - 1, w + 2, h + 2);
  a.strokeStyle = 'rgba(190,170,210,.18)';
  a.lineWidth = 2;
  a.strokeRect(x + 3, y + 3, w - 6, h - 6);
  if (lit) {
    b.strokeStyle = '#000000';
    b.lineWidth = 13;
    b.strokeRect(x - 6, y - 6, w + 12, h + 12);
  }
}

function drawApartmentAC(a, x, y, w, h, rng) {
  a.fillStyle = 'rgba(10,6,18,.35)';
  a.fillRect(x + 4, y + 6, w, h);
  a.fillStyle = shade('#9a94a3', rng.range(-0.08, 0.06));
  a.fillRect(x, y, w, h);
  a.fillStyle = 'rgba(40,34,50,.55)';
  const r = Math.min(w, h) * 0.32;
  a.beginPath();
  a.arc(x + w * 0.3, y + h * 0.5, r, 0, TAU);
  a.fill();
  a.strokeStyle = 'rgba(25,20,36,.7)';
  a.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    a.beginPath();
    a.moveTo(x + w * 0.52, y + h * (0.25 + i * 0.17));
    a.lineTo(x + w * 0.92, y + h * (0.25 + i * 0.17));
    a.stroke();
  }
  a.fillStyle = 'rgba(255,255,255,.12)';
  a.fillRect(x, y, w, 2);
}

function drawApartmentBalcony(a, x, y, w, h, trim, rng) {
  // shadowed recess behind
  a.fillStyle = 'rgba(10,6,20,.42)';
  a.fillRect(x + 6, y - 8, w - 12, h + 16);
  // laundry line strung above the railing on some balconies
  if (rng.chance(0.55)) {
    const ly = y - rng.range(10, 22);
    a.strokeStyle = 'rgba(20,14,28,.7)';
    a.lineWidth = 1.5;
    a.beginPath();
    a.moveTo(x + 4, ly);
    a.quadraticCurveTo(x + w * 0.5, ly + 6, x + w - 4, ly);
    a.stroke();
    const n = rng.int(2, 4);
    for (let k = 0; k < n; k++) {
      const px = x + w * (0.16 + (k / Math.max(1, n - 1)) * 0.62) + rng.range(-4, 4);
      const ph = rng.range(h * 0.36, h * 0.62);
      const pw = rng.range(12, 22);
      const col = rng.pick(['#d9c8c0', '#b06a6a', '#7a88a8', '#c8b070', '#8a9a86', '#e0d6cc']);
      a.fillStyle = col;
      a.globalAlpha = 0.86;
      a.beginPath();
      a.moveTo(px - pw / 2, ly + 2);
      a.lineTo(px + pw / 2, ly + 2);
      a.lineTo(px + pw / 2 + 2, ly + ph);
      a.lineTo(px - pw / 2 - 2, ly + ph);
      a.closePath();
      a.fill();
      a.globalAlpha = 0.25;
      a.fillStyle = '#0c0816';
      a.fillRect(px - pw / 2 - 2, ly + ph - 4, pw + 4, 4);
      a.globalAlpha = 1;
    }
  }
  // slab / solid parapet
  const panel = shade(trim, rng.range(-0.13, -0.06));
  const g = a.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, shade(panel, 0.08));
  g.addColorStop(1, shade(panel, -0.1));
  a.fillStyle = g;
  a.fillRect(x, y, w, h);
  // vertical balusters cut into the parapet
  const nb = Math.max(5, Math.round(w / 11));
  for (let k = 1; k < nb; k++) {
    const bx = x + (w * k) / nb;
    a.fillStyle = 'rgba(8,5,16,.34)';
    a.fillRect(bx - 1.6, y + 5, 3.2, h - 7);
    a.fillStyle = 'rgba(255,225,235,.12)';
    a.fillRect(bx - 3.4, y + 5, 1.8, h - 7);
  }
  // top rail highlight + shadow
  a.fillStyle = 'rgba(255,220,230,.24)';
  a.fillRect(x, y, w, 4);
  a.fillStyle = 'rgba(5,3,12,.5)';
  a.fillRect(x, y + h, w, 10);
  a.fillStyle = 'rgba(5,3,12,.3)';
  a.fillRect(x - 6, y, 6, h + 10);
  a.fillRect(x + w, y, 6, h + 10);
  // grime streaks
  a.fillStyle = 'rgba(20,12,25,.18)';
  for (let i = 0; i < 4; i++) {
    a.fillRect(x + rng() * w, y + 4, rng.range(2, 5), h * rng.range(0.35, 0.9));
  }
}

/**
 * Bakes a whole apartment facade (wall, windows, balconies, AC units) plus an
 * emissive map into two small canvases. Used for far-bank and street-end blocks.
 */
export function makeFacade({
  seed = 1,
  cols = 6,
  floors = 6,
  wall = '#74606a',
  trim = '#8d7b83',
  warmProb = 0.38,
  coolProb = 0.08,
  balconies = true,
  lit = true,
  dim = 1,
  size = 1024,
  ac = true,
  door = false,
} = {}) {
  const rng = makeRng(seed * 7919 + 13);
  const W = 1024;
  const H = 1024;
  const S = size;
  const cm = document.createElement('canvas');
  cm.width = S;
  cm.height = S;
  const a = cm.getContext('2d');
  a.setTransform(S / W, 0, 0, S / H, 0, 0);
  const ce = document.createElement('canvas');
  ce.width = S;
  ce.height = S;
  const b = ce.getContext('2d');
  b.setTransform(S / W, 0, 0, S / H, 0, 0);

  // wall
  a.fillStyle = wall;
  a.fillRect(0, 0, W, H);
  b.fillStyle = '#000000';
  b.fillRect(0, 0, W, H);
  washes(a, W, H, rng, 70, '255,236,244', '15,10,26', 170, 0.1);
  for (let i = 0; i < 26; i++) {
    const x = rng() * W;
    const wd = rng.range(10, 38);
    const len = rng.range(120, 760);
    const g = a.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, `rgba(16,10,24,${rng.range(0.08, 0.2)})`);
    g.addColorStop(1, 'rgba(16,10,24,0)');
    a.fillStyle = g;
    a.fillRect(x, 0, wd, len);
  }
  for (let i = 0; i < 14; i++) {
    softEllipse(a, rng() * W, rng() * H, rng.range(40, 150), rng.range(30, 90), rng.chance(0.5) ? '#3e3345' : '#b09aa6', rng.range(0.05, 0.14));
  }
  // old plaster repairs & exposed brick patches
  for (let i = 0; i < 9; i++) {
    const px = rng() * W;
    const py = rng() * H;
    const pw = rng.range(26, 90);
    const ph = rng.range(18, 60);
    a.fillStyle = rng.chance(0.5) ? 'rgba(190,170,180,.12)' : 'rgba(30,22,40,.16)';
    a.fillRect(px, py, pw, ph);
    a.strokeStyle = 'rgba(12,8,20,.25)';
    a.lineWidth = 2;
    a.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
  }
  // a sagging utility cable clipped along the wall
  for (let c = 0; c < 2; c++) {
    const cy0 = H * (0.075 + rng.range(0, 0.04) + c * rng.range(0.22, 0.4));
    a.strokeStyle = 'rgba(14,10,22,.55)';
    a.lineWidth = 3.5;
    a.beginPath();
    a.moveTo(0, cy0);
    for (let x = 0; x <= W; x += 64) a.lineTo(x, cy0 + Math.sin(x * 0.012 + c * 2) * 5 + rng.range(-1.5, 1.5));
    a.stroke();
    a.strokeStyle = 'rgba(200,180,210,.14)';
    a.lineWidth = 1;
    a.stroke();
  }

  const side = Math.round(W * 0.045);
  const top = Math.round(H * 0.052);
  const bottom = Math.round(H * 0.035);
  const cw = (W - side * 2) / cols;
  const ch = (H - top - bottom) / floors;

  // pilasters at edges
  a.fillStyle = shade(trim, -0.06);
  a.fillRect(0, 0, side * 0.72, H);
  a.fillRect(W - side * 0.72, 0, side * 0.72, H);
  a.fillStyle = 'rgba(255,235,240,.12)';
  a.fillRect(side * 0.72, 0, 3, H);
  a.fillRect(W - side * 0.72 - 3, 0, 3, H);

  // floor slab bands
  for (let r = 0; r < floors; r++) {
    const y = top + r * ch;
    a.fillStyle = trim;
    a.fillRect(side * 0.5, y - 5, W - side, 9);
    a.fillStyle = 'rgba(255,240,245,.15)';
    a.fillRect(side * 0.5, y - 5, W - side, 2);
    a.fillStyle = 'rgba(8,5,16,.34)';
    a.fillRect(side * 0.5, y + 4, W - side, 8);
  }
  // parapet
  a.fillStyle = shade(trim, -0.12);
  a.fillRect(0, 0, W, top * 0.42);
  a.fillStyle = 'rgba(255,230,240,.16)';
  a.fillRect(0, top * 0.42 - 3, W, 3);

  // ground-floor entrance (drawn before the windows so upper floors stay clean)
  if (door) {
    const dc = rng.int(0, cols - 1);
    const cellX = side + dc * cw;
    const cellY = top + (floors - 1) * ch;
    const dw = cw * 0.44;
    const dx = cellX + (cw - dw) / 2;
    const dy = cellY + ch * 0.3;
    const dh = ch * 0.7;
    // recessed frame
    a.fillStyle = shade(trim, -0.1);
    a.fillRect(dx - 12, dy - 16, dw + 24, dh + 16);
    a.fillStyle = 'rgba(8,5,16,.4)';
    a.fillRect(dx - 6, dy - 8, dw + 12, dh + 8);
    // wooden double door
    const dg = a.createLinearGradient(dx, 0, dx + dw, 0);
    dg.addColorStop(0, '#4a2c26');
    dg.addColorStop(0.5, '#5c3830');
    dg.addColorStop(1, '#3f2520');
    a.fillStyle = dg;
    a.fillRect(dx, dy, dw, dh);
    a.strokeStyle = 'rgba(18,10,12,.6)';
    a.lineWidth = 4;
    a.strokeRect(dx + 8, dy + 10, dw / 2 - 14, dh * 0.36);
    a.strokeRect(dx + dw / 2 + 6, dy + 10, dw / 2 - 14, dh * 0.36);
    a.strokeRect(dx + 8, dy + dh * 0.46, dw / 2 - 14, dh * 0.46);
    a.strokeRect(dx + dw / 2 + 6, dy + dh * 0.46, dw / 2 - 14, dh * 0.46);
    a.fillStyle = 'rgba(255,220,170,.12)';
    a.fillRect(dx + 2, dy + 2, 3, dh - 4);
    // transom light (warm)
    const tg = a.createLinearGradient(0, dy - 40, 0, dy - 6);
    tg.addColorStop(0, '#ffd489');
    tg.addColorStop(1, '#ff9d52');
    a.fillStyle = tg;
    a.fillRect(dx + 6, dy - 44, dw - 12, 34);
    b.fillStyle = '#c98b3f';
    b.fillRect(dx + 6, dy - 44, dw - 12, 34);
    a.fillStyle = '#2a2233';
    for (let k = 1; k < 4; k++) a.fillRect(dx + 6 + ((dw - 12) * k) / 4 - 2, dy - 44, 4, 34);
    // step + little wall lamp + house number plaque
    a.fillStyle = '#5d5468';
    a.fillRect(dx - 18, dy + dh - 10, dw + 36, 12);
    a.fillStyle = 'rgba(0,0,0,.3)';
    a.fillRect(dx - 18, dy + dh + 2, dw + 36, 8);
    const lx = dx + dw + 26;
    const ly = dy + 26;
    const lg = a.createRadialGradient(lx, ly, 1, lx, ly, 44);
    lg.addColorStop(0, 'rgba(255,236,180,.95)');
    lg.addColorStop(0.3, 'rgba(255,200,120,.4)');
    lg.addColorStop(1, 'rgba(255,190,110,0)');
    a.fillStyle = lg;
    a.fillRect(lx - 46, ly - 46, 92, 92);
    b.fillStyle = '#ffd490';
    b.beginPath();
    b.arc(lx, ly, 7, 0, TAU);
    b.fill();
    a.fillStyle = '#2c2838';
    a.beginPath();
    a.moveTo(lx - 12, ly - 6);
    a.lineTo(lx + 12, ly - 6);
    a.lineTo(lx + 7, ly - 18);
    a.lineTo(lx - 7, ly - 18);
    a.closePath();
    a.fill();
    // blue enamel number plaque
    a.fillStyle = '#1f4d86';
    a.fillRect(dx - 44, dy + 30, 30, 20);
    a.strokeStyle = 'rgba(240,236,226,.8)';
    a.lineWidth = 2;
    a.strokeRect(dx - 42, dy + 32, 26, 16);
    a.fillStyle = 'rgba(245,240,230,.85)';
    a.font = `700 13px ${FONT_SANS}`;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    a.fillText(String(12 + (seed % 60)), dx - 29, dy + 41);
  }

  // windows
  for (let r = 0; r < floors; r++) {
    for (let c = 0; c < cols; c++) {
      const cellX = side + c * cw;
      const cellY = top + r * ch;
      const wx = cellX + cw * 0.17;
      const wy = cellY + ch * 0.2;
      const ww = cw * 0.66;
      const wh = ch * 0.52;
      const roll = rng();
      let kind = 'dark';
      if (lit && roll < warmProb) kind = rng.chance(0.72) ? 'warm' : 'gold';
      else if (lit && roll < warmProb + coolProb) kind = 'cool';

      // recessed shadow + damp streak under the sill
      a.fillStyle = 'rgba(8,5,18,.34)';
      a.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);
      const sg = a.createLinearGradient(0, wy + wh + 6, 0, wy + wh + 46);
      sg.addColorStop(0, 'rgba(10,6,20,.3)');
      sg.addColorStop(1, 'rgba(10,6,20,0)');
      a.fillStyle = sg;
      a.fillRect(wx - 2, wy + wh + 6, ww + 4, 40);

      drawApartmentWindow(a, b, { x: wx, y: wy, w: ww, h: wh, kind, rng });

      if (ac && rng.chance(0.42)) {
        drawApartmentAC(a, wx + ww * (rng.chance(0.5) ? 0.05 : 0.62), wy + wh + 8, cw * 0.3, ch * 0.13, rng);
      }
      // flower box on a few sills
      if (rng.chance(0.13)) {
        const fbx = wx + ww * 0.16;
        const fby = wy + wh + 6;
        a.fillStyle = '#3a2a28';
        a.fillRect(fbx, fby, ww * 0.68, 13);
        a.fillStyle = 'rgba(255,220,190,.16)';
        a.fillRect(fbx, fby, ww * 0.68, 3);
        for (let k = 0; k < 9; k++) {
          const fx = fbx + (ww * 0.68) * (k + 0.5) / 9;
          const col = rng.pick(['#3f6a36', '#4d7a3a', '#2f5530', '#8a4a5c', '#c26a78']);
          softEllipse(a, fx, fby - rng.range(2, 10), rng.range(7, 13), rng.range(6, 11), col, rng.range(0.6, 0.9));
        }
      }
      const hasBalcony = balconies && (c % 3 === 1 || rng.chance(0.14)) && r > 0;
      if (hasBalcony) {
        drawApartmentBalcony(a, cellX + cw * 0.07, wy + wh * 0.62, cw * 0.86, ch * 0.3, trim, rng);
      }
      // projecting window ledge (light top + shadow beneath)
      a.fillStyle = shade(trim, 0.14);
      a.fillRect(wx - 12, wy + wh + 1, ww + 24, 7);
      a.fillStyle = 'rgba(255,232,240,.32)';
      a.fillRect(wx - 12, wy + wh + 1, ww + 24, 2);
      a.fillStyle = 'rgba(6,4,14,.45)';
      a.fillRect(wx - 10, wy + wh + 8, ww + 20, 5);
    }
  }

  // vertical drainpipes with brackets and a shoe at the bottom
  for (let i = 0; i < 2; i++) {
    const x = i === 0 ? side * 0.42 : W - side * 0.42 - 10;
    const pg = a.createLinearGradient(x, 0, x + 10, 0);
    pg.addColorStop(0, 'rgba(14,9,22,.7)');
    pg.addColorStop(0.4, 'rgba(74,62,86,.85)');
    pg.addColorStop(0.7, 'rgba(38,30,50,.85)');
    pg.addColorStop(1, 'rgba(12,8,20,.7)');
    a.fillStyle = pg;
    a.fillRect(x, 0, 10, H - 24);
    // elbow shoe
    a.beginPath();
    a.moveTo(x, H - 24);
    a.lineTo(x + 10, H - 24);
    a.lineTo(x + 24, H - 2);
    a.lineTo(x + 8, H - 2);
    a.closePath();
    a.fill();
    // brackets
    a.fillStyle = 'rgba(12,8,20,.75)';
    for (let fy = top + ch * 0.5; fy < H; fy += ch) {
      a.fillRect(x - 5, fy, 20, 6);
      a.fillStyle = 'rgba(180,160,190,.22)';
      a.fillRect(x - 5, fy, 20, 2);
      a.fillStyle = 'rgba(12,8,20,.75)';
    }
  }

  const map = new THREE.CanvasTexture(cm);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const emissiveMap = new THREE.CanvasTexture(ce);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

/* ------------------------------------------------------------------ */
/* signs                                                               */
/* ------------------------------------------------------------------ */

export function makeStreetSign(text, pinyin, bg = '#1c4d8e', seed = 1) {
  const rng = makeRng(seed);
  return canvasTexture(768, 256, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,.12)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f3efe6';
    ctx.lineWidth = 9;
    ctx.strokeRect(15, 15, w - 30, h - 30);
    ctx.fillStyle = '#f6f2e9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 128px ${FONT_SANS}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '14px';
    ctx.fillText(text, w / 2 + 7, h * 0.43);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
    ctx.globalAlpha = 0.92;
    ctx.font = `600 31px ${FONT_SANS}`;
    ctx.fillText(pinyin, w / 2 + 2, h * 0.82);
    ctx.globalAlpha = 1;
    speckle(ctx, w, h, rng, 260, ['#ffffff', '#000000'], 1, 2.5, 0.14);
  }, { wrap: false });
}

export function makeBoard(text, {
  w = 1024,
  h = 256,
  bg = '#4a1820',
  fg = '#ffe7bd',
  sub = '',
  accent = '#ffcf8a',
  border = true,
  font = FONT_SERIF,
  fontPx = 140,
  seed = 1,
  vertical = false,
} = {}) {
  const rng = makeRng(seed);
  return canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,240,210,.16)');
    g.addColorStop(0.45, 'rgba(255,220,180,.02)');
    g.addColorStop(1, 'rgba(0,0,0,.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    washes(ctx, w, h, rng, 16, '255,200,140', '0,0,0', 160, 0.12);
    if (border) {
      ctx.strokeStyle = rgba(accent, 0.82);
      ctx.lineWidth = Math.max(4, Math.round(w * 0.008));
      ctx.strokeRect(w * 0.018, h * 0.04, w * 0.964, h * 0.92);
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = rgba(accent, 0.4);
    ctx.shadowBlur = 16;
    ctx.font = `700 ${fontPx}px ${font}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = vertical ? '0px' : `${Math.round(fontPx * 0.09)}px`;
    const cy = sub ? h * 0.44 : h * 0.52;
    ctx.fillText(text, w / 2 + (vertical ? 0 : fontPx * 0.045), cy);
    ctx.shadowBlur = 0;
    if (sub) {
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = accent;
      ctx.font = `600 ${Math.round(h * 0.105)}px ${FONT_SANS}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.025)}px`;
      ctx.fillText(sub, w / 2 + 2, h * 0.8);
      ctx.globalAlpha = 1;
    }
    // aged edges
    const eg = ctx.createLinearGradient(0, 0, w, 0);
    eg.addColorStop(0, 'rgba(0,0,0,.28)');
    eg.addColorStop(0.07, 'rgba(0,0,0,0)');
    eg.addColorStop(0.93, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(0,0,0,.28)');
    ctx.fillStyle = eg;
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 300, ['#ffffff', '#000000'], 1, 2.6, 0.1);
  }, { wrap: false });
}

export function makePlaque(text, bg = '#244c82', fg = '#f2eee3') {
  return canvasTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 92px ${FONT_SANS}`;
    ctx.fillText(text, w / 2, h / 2 + 5);
  }, { wrap: false });
}

/* ------------------------------------------------------------------ */
/* lights, particles, foliage                                          */
/* ------------------------------------------------------------------ */

export function makeGlowTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,250,235,1)');
    g.addColorStop(0.16, 'rgba(255,232,190,.85)');
    g.addColorStop(0.4, 'rgba(255,180,120,.32)');
    g.addColorStop(0.72, 'rgba(255,130,110,.08)');
    g.addColorStop(1, 'rgba(255,110,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

export function makePoolTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,214,160,.78)');
    g.addColorStop(0.3, 'rgba(255,180,120,.38)');
    g.addColorStop(0.62, 'rgba(255,150,110,.12)');
    g.addColorStop(1, 'rgba(255,140,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

export function makeStreakTexture() {
  return canvasTexture(64, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,196,130,0)');
    g.addColorStop(0.38, 'rgba(255,206,140,.55)');
    g.addColorStop(0.52, 'rgba(255,232,186,.82)');
    g.addColorStop(0.7, 'rgba(255,190,126,.45)');
    g.addColorStop(1, 'rgba(255,180,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w * 0.28, h * 0.5, 0, 0, TAU);
    ctx.fill();
    // a few broken ripples
    const rng = makeRng(77);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `rgba(255,226,176,${rng.range(0.08, 0.24)})`;
      ctx.fillRect(rng.range(8, w - 26), rng.range(36, h - 60), rng.range(8, 24), rng.range(1, 3));
    }
  }, { wrap: false });
}

/**
 * Paper-lantern skin: hot glowing equator, deeper lacquer-red poles, 12 bamboo ribs
 * and thin gold hoops. `u` wraps around the lathe, `v` runs bottom → top.
 */
export function makeLanternTexture(tone = 'red') {
  const amber = tone === 'amber';
  const W = 256;
  const H = 256;
  return canvasTexture(W, H, (ctx, w, h) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const ww = 128;
    const hh = 128;
    // vertical glow gradient (poles darker, belly hot)
    const g = ctx.createLinearGradient(0, 0, 0, hh);
    if (amber) {
      g.addColorStop(0, '#b85a1e');
      g.addColorStop(0.16, '#f09438');
      g.addColorStop(0.5, '#ffe0a2');
      g.addColorStop(0.84, '#f09438');
      g.addColorStop(1, '#b85a1e');
    } else {
      g.addColorStop(0, '#9e1f10');
      g.addColorStop(0.14, '#e23c18');
      g.addColorStop(0.5, '#ffb45e');
      g.addColorStop(0.86, '#e23c18');
      g.addColorStop(1, '#9e1f10');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, ww, hh);

    // radial shading so the belly reads as a glowing sphere, not a flat cylinder
    for (let x = 0; x < ww; x++) {
      const u = x / ww;
      const d = Math.abs(u - 0.5) * 2; // 0 centre (camera-facing) → 1 silhouette
      const a = Math.pow(d, 2.2) * 0.42;
      const sg = ctx.createLinearGradient(0, 0, 0, hh);
      sg.addColorStop(0, `rgba(60,10,6,${a})`);
      sg.addColorStop(0.5, `rgba(60,10,6,${a * 0.35})`);
      sg.addColorStop(1, `rgba(60,10,6,${a})`);
      ctx.fillStyle = sg;
      ctx.fillRect(x, 0, 1, hh);
    }

    // bamboo ribs: 12 vertical dark creases with a soft highlight beside each
    const ribs = 12;
    for (let k = 0; k < ribs; k++) {
      const x = (k / ribs) * ww;
      const rg = ctx.createLinearGradient(x - 4, 0, x + 4, 0);
      rg.addColorStop(0, 'rgba(60,12,8,0)');
      rg.addColorStop(0.45, 'rgba(60,12,8,.42)');
      rg.addColorStop(0.62, 'rgba(255,236,190,.26)');
      rg.addColorStop(1, 'rgba(60,12,8,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x - 4, 0, 8, hh);
    }
    // fine paper fibres
    const rng = makeRng(amber ? 412 : 411);
    for (let i = 0; i < 160; i++) {
      const x = rng() * ww;
      const y = rng() * hh;
      ctx.fillStyle = rng.chance(0.5) ? `rgba(255,240,200,${rng.range(0.04, 0.12)})` : `rgba(90,20,10,${rng.range(0.04, 0.12)})`;
      ctx.fillRect(x, y, rng.range(1, 2.2), rng.range(3, 12));
    }
    // thin gold hoops near the caps
    for (const y of [7, hh - 10]) {
      ctx.fillStyle = 'rgba(255,214,120,.72)';
      ctx.fillRect(0, y, ww, 3);
      ctx.fillStyle = 'rgba(120,70,16,.55)';
      ctx.fillRect(0, y + 3, ww, 1.2);
    }
    // painted cloud-scroll band around the belly
    ctx.strokeStyle = amber ? 'rgba(150,70,20,.34)' : 'rgba(140,28,14,.4)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let k = 0; k < ribs; k++) {
      const x = ((k + 0.5) / ribs) * ww;
      ctx.beginPath();
      ctx.arc(x, hh * 0.5, 7, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, hh * 0.5, 3.4, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    // darker seams at poles where the paper meets the caps
    ctx.fillStyle = 'rgba(40,8,6,.5)';
    ctx.fillRect(0, 0, ww, 3);
    ctx.fillRect(0, hh - 3, ww, 3);
  });
}

/** Limewash / whitewash coat on the lower camphor trunks (drawn 2x for crispness). */
export function makeWhitewash(seed = 909) {
  const rng = makeRng(seed);
  return canvasTexture(256, 512, (ctx) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const W = 128;
    const H = 256;
    ctx.fillStyle = '#c9c0b2';
    ctx.fillRect(0, 0, W, H);
    // broad brush passes of lime
    for (let i = 0; i < 46; i++) {
      const x = rng() * W;
      const w = rng.range(6, 22);
      ctx.fillStyle = rng.chance(0.55) ? `rgba(236,230,218,${rng.range(0.12, 0.4)})` : `rgba(120,108,96,${rng.range(0.08, 0.22)})`;
      ctx.fillRect(x, 0, w, H);
    }
    // vertical brush streaks
    for (let i = 0; i < 150; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const len = rng.range(20, 130);
      ctx.strokeStyle = rng.chance(0.5) ? `rgba(250,246,236,${rng.range(0.1, 0.3)})` : `rgba(86,76,68,${rng.range(0.08, 0.26)})`;
      ctx.lineWidth = rng.range(0.6, 2.2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-2, 2), y + len);
      ctx.stroke();
    }
    // bark showing through worn patches + vertical furrows
    for (let i = 0; i < 26; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const hgt = rng.range(14, 70);
      ctx.fillStyle = `rgba(88,72,62,${rng.range(0.12, 0.38)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rng.range(1.5, 5), hgt * 0.5, rng.range(-0.1, 0.1), 0, TAU);
      ctx.fill();
    }
    // damp streaks and grime near the ground (v=0 is the bottom of the lathe)
    const grime = ctx.createLinearGradient(0, H - 80, 0, H);
    grime.addColorStop(0, 'rgba(56,46,40,0)');
    grime.addColorStop(1, 'rgba(56,46,40,.55)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, H - 80, W, 80);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(70,60,50,${rng.range(0.08, 0.24)})`;
      ctx.fillRect(rng() * W, H - rng.range(10, 90), rng.range(1.5, 4), rng.range(10, 60));
    }
    // hairline cracks in the lime coat
    ctx.strokeStyle = 'rgba(60,50,44,.36)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 8; k++) {
      let x = rng() * W;
      let y = rng() * H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += rng.range(-6, 6);
        y += rng.range(6, 18);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

export function makeDotTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,245,230,1)');
    g.addColorStop(0.35, 'rgba(255,220,210,.5)');
    g.addColorStop(1, 'rgba(255,200,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

function drawLeaf(ctx, x, y, angle, len, width, c0, c1, sheen = 0.18) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createLinearGradient(0, 0, len, 0);
  g.addColorStop(0, c0);
  g.addColorStop(0.55, c1);
  g.addColorStop(1, shade(c1, 0.08));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.2, -width * 0.56, len * 0.7, -width * 0.5, len, 0);
  ctx.bezierCurveTo(len * 0.7, width * 0.5, len * 0.2, width * 0.56, 0, 0);
  ctx.closePath();
  ctx.fill();
  // upper-half sheen (dusk sky catching the glossy camphor leaf)
  ctx.save();
  ctx.clip();
  const sg = ctx.createLinearGradient(0, -width * 0.5, 0, 0);
  sg.addColorStop(0, `rgba(255,226,196,${sheen})`);
  sg.addColorStop(1, 'rgba(255,226,196,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, -width * 0.6, len, width * 0.6);
  // darker lower half
  const dg = ctx.createLinearGradient(0, 0, 0, width * 0.55);
  dg.addColorStop(0, 'rgba(10,22,10,0)');
  dg.addColorStop(1, 'rgba(10,22,10,.3)');
  ctx.fillStyle = dg;
  ctx.fillRect(0, 0, len, width * 0.6);
  ctx.restore();
  // mid rib
  ctx.strokeStyle = 'rgba(255,250,206,.36)';
  ctx.lineWidth = Math.max(1, len * 0.024);
  ctx.beginPath();
  ctx.moveTo(len * 0.05, 0);
  ctx.lineTo(len * 0.94, 0);
  ctx.stroke();
  // side veins
  ctx.strokeStyle = 'rgba(255,250,206,.15)';
  ctx.lineWidth = Math.max(0.8, len * 0.011);
  for (let k = 0; k < 5; k++) {
    const px = len * (0.16 + k * 0.155);
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px + len * 0.1, -width * (0.36 - k * 0.03));
    ctx.moveTo(px, 0);
    ctx.lineTo(px + len * 0.1, width * (0.36 - k * 0.03));
    ctx.stroke();
  }
  ctx.restore();
}

const LEAF_PALETTES = [
  ['#2c4720', '#5f7c2e', '#8ea63e'],
  ['#456022', '#839a34', '#b8c552'],
  ['#1c331d', '#36522a', '#577234'],
];

/** Alpha-tested foliage sprig texture for canopy cards. */
export function makeLeafTexture(variant = 0, seed = 1) {
  const rng = makeRng(seed * 131 + variant * 977 + 5);
  const [c0, c1, c2] = LEAF_PALETTES[variant % 3];
  const S = 512;
  return canvasTexture(S, S, (ctx, w, h) => {
    ctx.scale(S / 384, S / 384);
    ctx.clearRect(0, 0, 384, 384);
    const bx = 384 * 0.5;
    const by = 384 * 0.9;
    const stems = [
      { ang: -2.32, len: 248, bend: 0.34 },
      { ang: -1.57, len: 292, bend: -0.1 },
      { ang: -0.82, len: 248, bend: -0.34 },
      { ang: -2.76, len: 178, bend: 0.42 },
      { ang: -0.38, len: 178, bend: -0.42 },
      { ang: -1.95, len: 210, bend: 0.2 },
      { ang: -1.16, len: 206, bend: -0.22 },
    ];
    for (const st of stems) {
      // stem as quadratic from base to tip
      const tx = bx + Math.cos(st.ang) * st.len;
      const ty = by + Math.sin(st.ang) * st.len;
      const cx = bx + Math.cos(st.ang + st.bend) * st.len * 0.52;
      const cy = by + Math.sin(st.ang + st.bend) * st.len * 0.52;
      ctx.strokeStyle = variant === 2 ? '#1e2a18' : '#3d3a22';
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(cx, cy, tx, ty);
      ctx.stroke();
      const n = st.len > 220 ? 9 : st.len > 190 ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const t = 0.14 + (i / (n - 1)) * 0.86;
        const mt = 1 - t;
        const px = mt * mt * bx + 2 * mt * t * cx + t * t * tx;
        const py = mt * mt * by + 2 * mt * t * cy + t * t * ty;
        // tangent of quadratic
        const dx = 2 * mt * (cx - bx) + 2 * t * (tx - cx);
        const dy = 2 * mt * (cy - by) + 2 * t * (ty - cy);
        const tang = Math.atan2(dy, dx);
        const side = i % 2 === 0 ? 1 : -1;
        const len = rng.range(40, 64) * (t > 0.82 ? 0.88 : 1);
        const wd = len * rng.range(0.52, 0.66);
        const ang = tang + side * rng.range(0.66, 1.14);
        const pick = rng();
        const colA = pick < 0.24 ? c2 : pick < 0.36 ? shade(c0, -0.06) : c0;
        const colB = pick < 0.24 ? shade(c2, 0.12) : pick < 0.36 ? c1 : c1;
        drawLeaf(ctx, px, py, ang, len, wd, colA, colB, rng.range(0.1, 0.3));
      }
      // tip leaf
      drawLeaf(ctx, tx, ty, Math.atan2(ty - cy, tx - cx) + rng.range(-0.2, 0.2), rng.range(46, 62), rng.range(24, 34), c1, c2, 0.26);
    }
    // filler leaves near the base and in the gaps
    for (let i = 0; i < 14; i++) {
      const ang = rng.range(-2.95, -0.2);
      const rad = rng.range(20, 120);
      drawLeaf(ctx, bx + rng.range(-30, 30), by - rad * 0.3 + rng.range(-30, 10), ang, rng.range(38, 56), rng.range(21, 31), c0, i % 3 === 0 ? c2 : c1, rng.range(0.08, 0.22));
    }
  }, { wrap: false });
}

export function makeLeafParticleTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(32, 56);
    ctx.rotate(-0.28);
    const g = ctx.createLinearGradient(0, 0, 0, -48);
    g.addColorStop(0, '#c9d6a2');
    g.addColorStop(0.55, '#eef2d6');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-19, -14, -17, -38, 0, -52);
    ctx.bezierCurveTo(17, -38, 19, -14, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,90,60,.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(0, -46);
    ctx.stroke();
    ctx.restore();
  }, { wrap: false });
}

export function makeShopfront(seed = 1, { title = '', tone = 'warm' } = {}) {
  const rng = makeRng(seed);
  // Drawn in a 1024 x 384 logical space on a 2048 x 768 canvas for crisp close-ups.
  const W = 1024;
  const H = 384;
  return canvasTexture(W * 2, H * 2, (ctx) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    // dark timber frame
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#3e211e');
    bg.addColorStop(0.5, '#301817');
    bg.addColorStop(1, '#1e1012');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // plank grain (horizontal boards + fine fibres)
    for (let y = 0; y < H; y += 36) {
      ctx.fillStyle = 'rgba(0,0,0,.24)';
      ctx.fillRect(0, y, W, 3);
      ctx.fillStyle = 'rgba(255,190,130,.06)';
      ctx.fillRect(0, y + 3, W, 2);
    }
    for (let i = 0; i < 260; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const len = rng.range(30, 150);
      ctx.strokeStyle = rng.chance(0.5) ? `rgba(12,6,8,${rng.range(0.08, 0.24)})` : `rgba(190,120,90,${rng.range(0.04, 0.12)})`;
      ctx.lineWidth = rng.range(0.6, 1.8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.3, y + rng.range(-2.5, 2.5), x + len * 0.7, y + rng.range(-2.5, 2.5), x + len, y + rng.range(-1.5, 1.5));
      ctx.stroke();
    }
    // dentil blocks along the top fascia
    for (let x = 8; x < W; x += 26) {
      ctx.fillStyle = 'rgba(20,10,10,.55)';
      ctx.fillRect(x, 4, 14, 10);
      ctx.fillStyle = 'rgba(255,196,140,.14)';
      ctx.fillRect(x, 4, 14, 2.5);
    }

    const bays = [
      { x: 30, w: 306 },
      { x: 354, w: 306 },
      { x: 678, w: 312 },
    ];
    const top = 26;
    const glassH = 268;

    const warm = tone !== 'cool';
    for (let bi = 0; bi < bays.length; bi++) {
      const { x, w: bw } = bays[bi];
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, top, bw, glassH);
      ctx.clip();

      // glowing interior
      const g = ctx.createLinearGradient(0, top, 0, top + glassH);
      if (!warm) {
        g.addColorStop(0, '#fff2d2');
        g.addColorStop(0.5, '#ffd791');
        g.addColorStop(1, '#f39a55');
      } else {
        g.addColorStop(0, '#ffe6ae');
        g.addColorStop(0.45, '#ffc47a');
        g.addColorStop(1, '#ee8843');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, top, bw, glassH);

      // back wall tiles: grid with grout, glaze highlights and a darker dado
      const tileW = 30;
      const tileH = 26;
      for (let ty = top + 30; ty < top + glassH; ty += tileH) {
        for (let tx = x - ((ty / tileH) % 2) * (tileW / 2); tx < x + bw; tx += tileW) {
          ctx.fillStyle = `rgba(255,${rng.int(238, 250)},${rng.int(196, 222)},${rng.range(0.05, 0.2)})`;
          ctx.fillRect(tx + 1, ty + 1, tileW - 2, tileH - 2);
          ctx.fillStyle = 'rgba(255,255,240,.14)';
          ctx.fillRect(tx + 2, ty + 2, tileW - 4, 2);
        }
        ctx.fillStyle = 'rgba(118,58,28,.2)';
        ctx.fillRect(x, ty, bw, 1.6);
      }
      for (let tx = x + tileW; tx < x + bw; tx += tileW) {
        ctx.fillStyle = 'rgba(118,58,28,.13)';
        ctx.fillRect(tx, top + 30, 1.4, glassH);
      }
      // dado (lower tiled band)
      ctx.fillStyle = 'rgba(150,72,34,.24)';
      ctx.fillRect(x, top + glassH - 74, bw, 74);
      ctx.fillStyle = 'rgba(255,222,170,.22)';
      ctx.fillRect(x, top + glassH - 76, bw, 3);

      // hanging conical lamps with warm halos
      const lampXs = bi === 1 ? [0.16, 0.84] : [0.2, 0.52, 0.82];
      for (const f of lampXs) {
        const lx = x + bw * f;
        const ly = top + 64 + rng.range(-5, 6);
        ctx.strokeStyle = 'rgba(66,32,18,.75)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(lx, top);
        ctx.lineTo(lx, ly - 12);
        ctx.stroke();
        const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 64);
        lg.addColorStop(0, 'rgba(255,252,226,1)');
        lg.addColorStop(0.22, 'rgba(255,238,176,.72)');
        lg.addColorStop(0.6, 'rgba(255,214,132,.22)');
        lg.addColorStop(1, 'rgba(255,206,120,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(lx - 66, ly - 66, 132, 132);
        // shade
        ctx.fillStyle = 'rgba(92,40,22,.86)';
        ctx.beginPath();
        ctx.moveTo(lx - 26, ly - 2);
        ctx.lineTo(lx + 26, ly - 2);
        ctx.lineTo(lx + 10, ly - 18);
        ctx.lineTo(lx - 10, ly - 18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,196,120,.4)';
        ctx.fillRect(lx - 24, ly - 4, 48, 2.5);
        ctx.fillStyle = 'rgba(255,252,236,.98)';
        ctx.beginPath();
        ctx.arc(lx, ly + 1, 6.5, 0, TAU);
        ctx.fill();
      }

      // ---- bay 0: shelf wall, jars, steamers --------------------------------
      if (bi === 0) {
        // wooden shelf unit
        ctx.fillStyle = 'rgba(96,46,24,.62)';
        ctx.fillRect(x + 14, top + 118, bw * 0.56, 5);
        ctx.fillRect(x + 14, top + 170, bw * 0.56, 5);
        ctx.fillRect(x + 14, top + 118, 5, 110);
        ctx.fillRect(x + 14 + bw * 0.56 - 5, top + 118, 5, 110);
        // jars row 1
        for (let s = 0; s < 7; s++) {
          const jx = x + 26 + s * 23;
          const jh = rng.range(26, 36);
          const jw = rng.range(15, 19);
          const col = rng.pick([
            [168, 82, 36],
            [186, 110, 48],
            [140, 64, 34],
            [196, 140, 60],
            [120, 78, 40],
          ]);
          ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},.8)`;
          ctx.beginPath();
          ctx.roundRect(jx, top + 118 - jh, jw, jh, 4);
          ctx.fill();
          // lid + label + highlight
          ctx.fillStyle = 'rgba(70,34,20,.85)';
          ctx.fillRect(jx - 1, top + 118 - jh - 4, jw + 2, 5);
          ctx.fillStyle = 'rgba(255,238,200,.72)';
          ctx.fillRect(jx + 2.5, top + 118 - jh * 0.62, jw - 5, jh * 0.34);
          ctx.fillStyle = 'rgba(120,40,30,.6)';
          ctx.fillRect(jx + 4, top + 118 - jh * 0.5, jw - 8, 2);
          ctx.fillStyle = 'rgba(255,246,220,.42)';
          ctx.fillRect(jx + 2.5, top + 118 - jh + 4, 3, jh - 9);
        }
        // bottles row 2 (tall, dark green/amber with caps)
        for (let s = 0; s < 8; s++) {
          const jx = x + 28 + s * 20;
          const bh = rng.range(30, 42);
          const bw2 = rng.range(9, 12);
          ctx.fillStyle = rng.chance(0.5) ? 'rgba(74,62,30,.82)' : 'rgba(110,52,24,.82)';
          ctx.beginPath();
          ctx.roundRect(jx, top + 170 - bh, bw2, bh, 3);
          ctx.fill();
          ctx.fillRect(jx + bw2 * 0.32, top + 170 - bh - 9, bw2 * 0.36, 10);
          ctx.fillStyle = 'rgba(255,232,190,.6)';
          ctx.fillRect(jx + 1.5, top + 170 - bh * 0.6, 2, bh * 0.4);
          ctx.fillStyle = 'rgba(255,240,214,.55)';
          ctx.fillRect(jx + 1, top + 170 - bh * 0.45, bw2 - 2, bh * 0.26);
        }
        // stacked bamboo steamers on the counter with a lid
        const sx = x + 28;
        for (let s = 0; s < 4; s++) {
          ctx.fillStyle = s === 3 ? '#b07a44' : '#a06a3c';
          ctx.beginPath();
          ctx.roundRect(sx, top + 242 - s * 19, 98 - s * 3, 17, 5);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,224,176,.4)';
          ctx.fillRect(sx + 5, top + 245 - s * 19, 86 - s * 3, 3);
          ctx.fillStyle = 'rgba(70,38,18,.45)';
          ctx.fillRect(sx + 4, top + 256 - s * 19, 88 - s * 3, 2.5);
          // bamboo weave ticks
          ctx.strokeStyle = 'rgba(80,44,20,.4)';
          ctx.lineWidth = 1.2;
          for (let k = 1; k < 9; k++) {
            ctx.beginPath();
            ctx.moveTo(sx + (k * (96 - s * 3)) / 9, top + 243 - s * 19);
            ctx.lineTo(sx + (k * (96 - s * 3)) / 9, top + 256 - s * 19);
            ctx.stroke();
          }
        }
        // steam wisps rising from the steamers
        ctx.lineCap = 'round';
        for (let s = 0; s < 4; s++) {
          ctx.strokeStyle = `rgba(255,250,236,${0.16 + s * 0.05})`;
          ctx.lineWidth = 6 - s * 0.7;
          ctx.beginPath();
          const bx0 = sx + 18 + s * 19;
          ctx.moveTo(bx0, top + 176);
          ctx.bezierCurveTo(bx0 - 16, top + 150, bx0 + 18, top + 134, bx0 + 2, top + 104);
          ctx.bezierCurveTo(bx0 - 10, top + 88, bx0 + 12, top + 74, bx0 + 4, top + 60);
          ctx.stroke();
        }
        // menu board on the right of bay 0
        ctx.fillStyle = 'rgba(44,22,16,.86)';
        ctx.fillRect(x + bw * 0.62, top + 84, bw * 0.32, 104);
        ctx.strokeStyle = 'rgba(232,190,120,.55)';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(x + bw * 0.62 + 4, top + 88, bw * 0.32 - 8, 96);
        ctx.fillStyle = 'rgba(255,226,170,.86)';
        ctx.font = `700 11px ${FONT_SANS}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const menuItems = ['小馄饨', '糖粥', '绿豆汤', '茶叶蛋', '粢饭糕', '豆浆'];
        for (let k = 0; k < menuItems.length; k++) {
          ctx.fillText(menuItems[k], x + bw * 0.62 + 14, top + 102 + k * 14);
          ctx.fillStyle = 'rgba(255,210,140,.6)';
          ctx.fillRect(x + bw * 0.62 + bw * 0.2, top + 102 + k * 14 + 3, 16, 1.5);
          ctx.fillStyle = 'rgba(255,226,170,.86)';
        }
      }

      // ---- bay 1: counter, cook with wok, hanging roast ducks ---------------
      if (bi === 1) {
        // hanging roast ducks / sausages near the top left
        for (let d = 0; d < 3; d++) {
          const dx = x + 34 + d * 26;
          ctx.strokeStyle = 'rgba(60,30,18,.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(dx, top + 16);
          ctx.lineTo(dx, top + 46);
          ctx.stroke();
          ctx.fillStyle = `rgba(${150 + d * 14},${74 + d * 6},${30 + d * 4},.9)`;
          ctx.beginPath();
          ctx.ellipse(dx, top + 58, 10, 17, 0.1, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,206,140,.5)';
          ctx.beginPath();
          ctx.ellipse(dx - 3, top + 52, 3, 8, 0.2, 0, TAU);
          ctx.fill();
        }
        // tiled counter front
        ctx.fillStyle = 'rgba(88,40,22,.72)';
        ctx.fillRect(x + 10, top + 212, bw - 20, 62);
        ctx.fillStyle = 'rgba(255,224,170,.4)';
        ctx.fillRect(x + 10, top + 212, bw - 20, 5);
        ctx.fillStyle = 'rgba(255,196,130,.16)';
        for (let k = 1; k < 10; k++) ctx.fillRect(x + 10 + (k * (bw - 20)) / 10, top + 218, 1.5, 54);
        // cook silhouette
        const px = x + bw * 0.52;
        ctx.fillStyle = 'rgba(72,34,20,.78)';
        ctx.beginPath();
        ctx.arc(px, top + 130, 22, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(px - 46, top + 214);
        ctx.quadraticCurveTo(px - 42, top + 156, px, top + 154);
        ctx.quadraticCurveTo(px + 42, top + 156, px + 46, top + 214);
        ctx.closePath();
        ctx.fill();
        // apron highlight
        ctx.strokeStyle = 'rgba(255,232,200,.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(px - 20, top + 160);
        ctx.lineTo(px - 24, top + 212);
        ctx.moveTo(px + 20, top + 160);
        ctx.lineTo(px + 24, top + 212);
        ctx.stroke();
        // chef hat
        ctx.fillStyle = 'rgba(255,246,228,.9)';
        ctx.beginPath();
        ctx.roundRect(px - 24, top + 94, 48, 22, 8);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px - 14, top + 92, 13, 0, TAU);
        ctx.arc(px + 2, top + 86, 16, 0, TAU);
        ctx.arc(px + 16, top + 93, 12, 0, TAU);
        ctx.fill();
        // wok + flame flare + tossed steam
        const wx0 = px + 56;
        const wy0 = top + 190;
        ctx.fillStyle = 'rgba(52,28,20,.9)';
        ctx.beginPath();
        ctx.ellipse(wx0, wy0, 34, 11, 0, 0, Math.PI);
        ctx.fill();
        ctx.fillRect(wx0 + 28, wy0 + 2, 34, 4);
        const fg = ctx.createRadialGradient(wx0 - 6, wy0 + 4, 1, wx0 - 6, wy0 + 4, 34);
        fg.addColorStop(0, 'rgba(255,236,170,.95)');
        fg.addColorStop(0.35, 'rgba(255,150,60,.65)');
        fg.addColorStop(1, 'rgba(255,110,40,0)');
        ctx.fillStyle = fg;
        ctx.fillRect(wx0 - 42, wy0 - 30, 76, 66);
        for (let s = 0; s < 3; s++) {
          ctx.strokeStyle = `rgba(255,248,230,${0.28 - s * 0.06})`;
          ctx.lineWidth = 4 - s * 0.6;
          ctx.beginPath();
          ctx.moveTo(wx0 - 14 + s * 12, wy0 - 8);
          ctx.bezierCurveTo(wx0 - 26 + s * 12, wy0 - 34, wx0 + 6 + s * 12, wy0 - 48, wx0 - 6 + s * 12, wy0 - 74);
          ctx.stroke();
        }
        // bowls + bottles on the counter
        for (let k = 0; k < 4; k++) {
          const bx0 = x + 26 + k * 30;
          ctx.fillStyle = 'rgba(255,248,232,.92)';
          ctx.beginPath();
          ctx.ellipse(bx0, top + 208, 12, 5.5, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(70,36,22,.5)';
          ctx.fillRect(bx0 - 9, top + 210, 18, 2.5);
        }
      }

      // ---- bay 2: tables, diners, teapot, potted plant ----------------------
      if (bi === 2) {
        // framed calligraphy / calendar on the back wall
        ctx.fillStyle = 'rgba(250,238,214,.82)';
        ctx.fillRect(x + bw * 0.36, top + 92, 58, 74);
        ctx.strokeStyle = 'rgba(120,60,34,.7)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + bw * 0.36, top + 92, 58, 74);
        ctx.fillStyle = 'rgba(170,44,34,.72)';
        ctx.font = `700 26px ${FONT_SERIF}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('福', x + bw * 0.36 + 29, top + 128);
        for (let t = 0; t < 2; t++) {
          const tx = x + 34 + t * 132;
          // table top + apron + legs
          ctx.fillStyle = 'rgba(82,38,22,.72)';
          ctx.fillRect(tx, top + 202, 92, 8);
          ctx.fillStyle = 'rgba(255,220,170,.3)';
          ctx.fillRect(tx, top + 202, 92, 2);
          ctx.fillStyle = 'rgba(70,32,20,.66)';
          ctx.fillRect(tx + 9, top + 210, 7, 56);
          ctx.fillRect(tx + 76, top + 210, 7, 56);
          ctx.fillRect(tx + 12, top + 234, 68, 4);
          // bowls, plates, chopsticks, teapot
          ctx.fillStyle = 'rgba(255,247,230,.94)';
          ctx.beginPath();
          ctx.ellipse(tx + 26, top + 197, 15, 7, 0, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(tx + 58, top + 197, 12, 6, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,240,210,.9)';
          ctx.beginPath();
          ctx.ellipse(tx + 42, top + 188, 16, 4.5, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(170,70,40,.85)';
          ctx.beginPath();
          ctx.ellipse(tx + 42, top + 186, 7, 3.5, 0, 0, TAU);
          ctx.fill();
          // teapot silhouette
          ctx.fillStyle = 'rgba(84,44,28,.8)';
          ctx.beginPath();
          ctx.ellipse(tx + 72, top + 190, 8, 7, 0, 0, TAU);
          ctx.fill();
          ctx.fillRect(tx + 78, top + 186, 7, 2.5);
          // steam from bowls
          ctx.strokeStyle = 'rgba(255,250,236,.3)';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tx + 26, top + 188);
          ctx.bezierCurveTo(tx + 18, top + 172, tx + 34, top + 162, tx + 24, top + 146);
          ctx.stroke();
          // chair / stool
          ctx.fillStyle = 'rgba(68,30,20,.66)';
          ctx.fillRect(tx + 94, top + 172, 6, 92);
          ctx.fillRect(tx + 94, top + 206, 24, 6);
          ctx.fillRect(tx + 113, top + 206, 5, 56);
          ctx.fillRect(tx + 90, top + 244, 26, 5);
          ctx.fillRect(tx + 93, top + 249, 4, 20);
          ctx.fillRect(tx + 110, top + 249, 4, 20);
        }
        // diner silhouette hunched over a bowl
        const cx2 = x + 158;
        ctx.fillStyle = 'rgba(74,36,24,.66)';
        ctx.beginPath();
        ctx.arc(cx2, top + 156, 18, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx2 - 28, top + 214);
        ctx.quadraticCurveTo(cx2 - 26, top + 174, cx2, top + 172);
        ctx.quadraticCurveTo(cx2 + 26, top + 174, cx2 + 28, top + 214);
        ctx.closePath();
        ctx.fill();
        // second diner further left, smaller
        ctx.fillStyle = 'rgba(70,34,24,.52)';
        ctx.beginPath();
        ctx.arc(x + 66, top + 162, 15, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + 44, top + 212);
        ctx.quadraticCurveTo(x + 46, top + 178, x + 66, top + 176);
        ctx.quadraticCurveTo(x + 86, top + 178, x + 88, top + 212);
        ctx.closePath();
        ctx.fill();
        // hanging plant in the corner
        ctx.fillStyle = 'rgba(56,38,22,.85)';
        ctx.fillRect(x + bw - 34, top + 26, 26, 22);
        for (let k = 0; k < 9; k++) {
          ctx.fillStyle = `rgba(${rng.int(40, 76)},${rng.int(84, 120)},${rng.int(36, 60)},.8)`;
          ctx.beginPath();
          ctx.ellipse(x + bw - 32 + rng.range(-6, 34), top + 34 + k * 7, rng.range(4, 7), rng.range(8, 13), rng.range(-0.6, 0.6), 0, TAU);
          ctx.fill();
        }
      }

      // menu strip text near the top of the glass
      if (title) {
        ctx.fillStyle = 'rgba(96,34,18,.78)';
        ctx.beginPath();
        ctx.roundRect(x + 12, top + 8, bw - 24, 30, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,214,150,.5)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x + 15, top + 11, bw - 30, 24);
        ctx.fillStyle = 'rgba(255,232,186,.96)';
        ctx.font = `700 20px ${FONT_SANS}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
        ctx.fillText(title, x + bw / 2 + 1, top + 24);
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }

      // ---- glass layer: reflections, sheen, stickers, condensation ----------
      ctx.save();
      // diagonal sky sheen
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x + bw * 0.08, top + glassH);
      ctx.lineTo(x + bw * 0.4, top);
      ctx.lineTo(x + bw * 0.55, top);
      ctx.lineTo(x + bw * 0.23, top + glassH);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + bw * 0.62, top + glassH);
      ctx.lineTo(x + bw * 0.94, top);
      ctx.lineTo(x + bw * 0.99, top);
      ctx.lineTo(x + bw * 0.67, top + glassH);
      ctx.closePath();
      ctx.fill();
      // reflected string-light dots
      ctx.globalAlpha = 0.5;
      for (let k = 0; k < 6; k++) {
        const rx = x + rng.range(14, bw - 14);
        const ry = top + rng.range(26, glassH * 0.55);
        const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, 9);
        rg.addColorStop(0, 'rgba(255,238,200,.9)');
        rg.addColorStop(1, 'rgba(255,220,160,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(rx - 9, ry - 9, 18, 18);
      }
      ctx.globalAlpha = 1;
      // bottom condensation + streaks
      const cg = ctx.createLinearGradient(0, top + glassH - 46, 0, top + glassH);
      cg.addColorStop(0, 'rgba(255,240,214,0)');
      cg.addColorStop(1, 'rgba(255,240,214,.22)');
      ctx.fillStyle = cg;
      ctx.fillRect(x, top + glassH - 46, bw, 46);
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = `rgba(255,246,226,${rng.range(0.05, 0.12)})`;
        ctx.fillRect(x + rng() * bw, top + 10, rng.range(1.5, 3.5), rng.range(50, glassH * 0.7));
      }
      // round red shop sticker on the glass of bay 0 / 2
      if (bi !== 1) {
        const sx2 = x + bw - 44;
        const sy2 = top + glassH - 52;
        ctx.fillStyle = 'rgba(170,40,30,.86)';
        ctx.beginPath();
        ctx.arc(sx2, sy2, 22, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,224,170,.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx2, sy2, 18, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,236,196,.94)';
        ctx.font = `700 17px ${FONT_SERIF}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bi === 0 ? '营业' : '中', sx2, sy2 + 1);
      }
      ctx.restore();

      ctx.restore();

      // window frame: outer timber + bevel + inner glazing bead
      ctx.strokeStyle = '#2c1617';
      ctx.lineWidth = 16;
      ctx.strokeRect(x - 4, top - 4, bw + 8, glassH + 8);
      ctx.strokeStyle = 'rgba(255,190,130,.26)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x - 10, top - 10, bw + 20, glassH + 20);
      ctx.strokeStyle = 'rgba(255,200,140,.2)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 7, top + 7, bw - 14, glassH - 14);
      // mullion + transom bar
      ctx.fillStyle = '#2c1617';
      ctx.fillRect(x + bw / 2 - 4.5, top, 9, glassH);
      ctx.fillStyle = 'rgba(255,190,130,.24)';
      ctx.fillRect(x + bw / 2 - 3, top, 1.6, glassH);
      ctx.fillStyle = '#2c1617';
      ctx.fillRect(x, top + 74, bw, 6);
      ctx.fillStyle = 'rgba(255,190,130,.2)';
      ctx.fillRect(x, top + 74, bw, 1.6);
      // kick plate at the bottom of the glass
      ctx.fillStyle = '#32181a';
      ctx.fillRect(x, top + glassH - 16, bw, 16);
      ctx.fillStyle = 'rgba(255,190,130,.16)';
      ctx.fillRect(x, top + glassH - 16, bw, 2.5);
    }

    // lower timber skirt with carved panels + vents
    ctx.fillStyle = '#341a1a';
    ctx.fillRect(0, top + glassH + 6, W, H - top - glassH - 6);
    ctx.fillStyle = 'rgba(255,180,130,.14)';
    ctx.fillRect(0, top + glassH + 6, W, 4);
    for (const { x, w: bw } of bays) {
      ctx.strokeStyle = 'rgba(214,152,112,.34)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 14, top + glassH + 20, bw - 28, 44);
      ctx.strokeStyle = 'rgba(214,152,112,.18)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 24, top + glassH + 28, bw - 48, 28);
      ctx.fillStyle = 'rgba(214,152,112,.3)';
      ctx.beginPath();
      ctx.ellipse(x + bw / 2, top + glassH + 42, 12, 7, 0, 0, TAU);
      ctx.fill();
    }
    // scuffs and grime at the bottom
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(0,0,0,${rng.range(0.05, 0.18)})`;
      ctx.fillRect(rng() * W, H - rng.range(8, 46), rng.range(10, 70), rng.range(2, 6));
    }
    const grime = ctx.createLinearGradient(0, H - 56, 0, H);
    grime.addColorStop(0, 'rgba(0,0,0,0)');
    grime.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, W, H);
    // aged vignette on the frame
    const eg = ctx.createLinearGradient(0, 0, W, 0);
    eg.addColorStop(0, 'rgba(0,0,0,.34)');
    eg.addColorStop(0.05, 'rgba(0,0,0,0)');
    eg.addColorStop(0.95, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(0,0,0,.34)');
    ctx.fillStyle = eg;
    ctx.fillRect(0, 0, W, H);
  }, { wrap: false });
}

/* ------------------------------------------------------------------ */
/* shoreline reeds, lotus, floating lanterns, vending display          */
/* ------------------------------------------------------------------ */

/** Alpha-tested reed / cattail clump card. Base sits at the bottom edge of the canvas. */
export function makeReedTexture(seed = 1) {
  const rng = makeRng(seed * 173 + 11);
  const W = 256;
  const H = 512;
  return canvasTexture(W, H, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const blade = (x0, lean, len, wid, c0, c1, bend) => {
      const tipX = x0 + lean;
      const tipY = h - len;
      const cx = x0 + lean * 0.32 + bend;
      const cy = h - len * 0.56;
      const g = ctx.createLinearGradient(x0, h, tipX, tipY);
      g.addColorStop(0, c0);
      g.addColorStop(0.55, c1);
      g.addColorStop(1, shade(c1, 0.12));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0 - wid * 0.5, h + 2);
      ctx.quadraticCurveTo(cx - wid * 0.4, cy, tipX, tipY);
      ctx.quadraticCurveTo(cx + wid * 0.4, cy, x0 + wid * 0.5, h + 2);
      ctx.closePath();
      ctx.fill();
    };
    // back layer: darker, cooler blades
    for (let i = 0; i < 20; i++) {
      const x0 = w * 0.5 + rng.range(-40, 40);
      blade(
        x0,
        rng.range(-112, 112),
        rng.range(220, 430),
        rng.range(9, 17),
        rng.pick(['#22391f', '#2c4424', '#344a27']),
        rng.pick(['#566b34', '#65753a', '#4c6534']),
        rng.range(-20, 20),
      );
    }
    // cattail stalks + brown seed heads
    for (let i = 0; i < 6; i++) {
      const bx = w * 0.5 + rng.range(-34, 34);
      const tx = bx + rng.range(-56, 56);
      const ty = rng.range(28, 96);
      const mx = bx + (tx - bx) * 0.35;
      const my = h - (h - ty) * 0.58;
      ctx.strokeStyle = rng.pick(['#5c5a32', '#6e6a3a', '#4e5230']);
      ctx.lineWidth = rng.range(2.6, 3.8);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, h);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.stroke();
      // head positioned along the stalk, aligned to the local tangent
      const t = rng.range(0.66, 0.8);
      const mt = 1 - t;
      const px = mt * mt * bx + 2 * mt * t * mx + t * t * tx;
      const py = mt * mt * h + 2 * mt * t * my + t * t * ty;
      const dx = 2 * mt * (mx - bx) + 2 * t * (tx - mx);
      const dy = 2 * mt * (my - h) + 2 * t * (ty - my);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2);
      const hg = ctx.createLinearGradient(-8, 0, 8, 0);
      hg.addColorStop(0, '#4a2d1c');
      hg.addColorStop(0.45, '#8a5a34');
      hg.addColorStop(1, '#3e2618');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.ellipse(0, 0, rng.range(6.4, 8.4), rng.range(20, 27), 0, 0, TAU);
      ctx.fill();
      // little spike continuing past the head
      ctx.strokeStyle = '#6e6a3a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(rng.range(-3, 3), -40);
      ctx.stroke();
      ctx.restore();
    }
    // front layer: brighter, golden-edged blades
    for (let i = 0; i < 16; i++) {
      const x0 = w * 0.5 + rng.range(-44, 44);
      blade(
        x0,
        rng.range(-122, 122),
        rng.range(190, 470),
        rng.range(10, 19),
        rng.pick(['#3d5a2c', '#4a6230', '#556630']),
        rng.pick(['#8f9648', '#b0a058', '#7f8a40', '#c2aa62']),
        rng.range(-24, 24),
      );
    }
  }, { wrap: false });
}

/** Round lily pad with a notch and radial veins (alpha-tested). */
export function makeLilyTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = 64;
    const cy = 64;
    const R = 58;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, 0.2, TAU - 0.2);
    ctx.closePath();
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R);
    g.addColorStop(0, '#86b064');
    g.addColorStop(0.55, '#5f8e4c');
    g.addColorStop(1, '#3f6a3a');
    ctx.fillStyle = g;
    ctx.fill();
    // veins
    ctx.strokeStyle = 'rgba(214,236,170,.34)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 11; k++) {
      const a = 0.42 + (k / 10) * (TAU - 0.84);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
      ctx.lineTo(cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9);
      ctx.stroke();
    }
    // rim highlight + warm dusk sheen on the upper edge
    ctx.strokeStyle = 'rgba(190,220,140,.55)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 2, 0.26, TAU - 0.26);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,226,180,.28)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 7, Math.PI * 1.08, Math.PI * 1.86);
    ctx.stroke();
  }, { wrap: false });
}

/** Pink lotus bloom (side view), base at the bottom edge of the canvas. */
export function makeLotusTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = 64;
    const baseY = 116;
    const petal = (ang, len, wid, c0, c1) => {
      ctx.save();
      ctx.translate(cx, baseY);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, c0);
      g.addColorStop(0.6, c1);
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid, -len * 0.32, -wid * 0.72, -len * 0.82, 0, -len);
      ctx.bezierCurveTo(wid * 0.72, -len * 0.82, wid, -len * 0.32, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    const outer = [
      [-1.04, 76, 21, '#e07e9e', '#ffc4d4'],
      [-0.7, 90, 23, '#e88aa8', '#ffd4e0'],
      [-0.35, 100, 24, '#ee9ab6', '#ffe2ea'],
      [0, 104, 25, '#f2a6c0', '#fff2f6'],
      [0.35, 100, 24, '#ee9ab6', '#ffe2ea'],
      [0.7, 90, 23, '#e88aa8', '#ffd4e0'],
      [1.04, 76, 21, '#e07e9e', '#ffc4d4'],
    ];
    for (const p of outer) petal(...p);
    const inner = [
      [-0.52, 58, 17, '#f2a6be', '#ffe6ee'],
      [0, 68, 18, '#f6b6ca', '#ffffff'],
      [0.52, 58, 17, '#f2a6be', '#ffe6ee'],
    ];
    for (const p of inner) petal(...p);
    // golden seed pod
    const g = ctx.createRadialGradient(cx, baseY - 24, 1, cx, baseY - 24, 14);
    g.addColorStop(0, '#fff3b0');
    g.addColorStop(0.6, '#ffd35a');
    g.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, baseY - 24, 14, 0, TAU);
    ctx.fill();
  }, { wrap: false });
}

/** Lit drinks display for the vending machine window (256 x 384). */
export function makeVendingDisplay(seed = 77) {
  const rng = makeRng(seed);
  return canvasTexture(256, 384, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#eef8ff');
    bg.addColorStop(0.16, '#cfeaff');
    bg.addColorStop(0.55, '#9fd4f2');
    bg.addColorStop(1, '#6fb2dd');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // header brand band
    const hb = ctx.createLinearGradient(0, 0, w, 0);
    hb.addColorStop(0, '#1f6fbf');
    hb.addColorStop(0.55, '#2f9bd8');
    hb.addColorStop(1, '#1f6fbf');
    ctx.fillStyle = hb;
    ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (let i = 0; i < 5; i++) ctx.fillRect(22 + i * 44, 10, 28, 14);
    // shelves of drinks
    const palettes = [
      ['#e2453a', '#ff8a5a'],
      ['#f2a531', '#ffd166'],
      ['#3aa35a', '#8fd694'],
      ['#2f7fd0', '#8fd0ff'],
      ['#e86aa0', '#ffb6d0'],
      ['#f4f1e8', '#cfd8e0'],
      ['#7a4fc0', '#c2a6ff'],
    ];
    const cols = 6;
    const rows = 4;
    const x0 = 14;
    const y0 = 46;
    const cw = (w - 28) / cols;
    const ch = (h - 60) / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = 'rgba(10,30,50,.38)';
      ctx.fillRect(8, y0 + r * ch + ch - 8, w - 16, 8);
      for (let c = 0; c < cols; c++) {
        const pal = rng.pick(palettes);
        const bx = x0 + c * cw + cw * 0.16;
        const bw = cw * 0.68;
        const bh = ch * 0.7;
        const by = y0 + r * ch + ch * 0.1;
        const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        g.addColorStop(0, shade(pal[0], -0.12));
        g.addColorStop(0.35, pal[1]);
        g.addColorStop(0.62, pal[0]);
        g.addColorStop(1, shade(pal[0], -0.2));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 6);
        ctx.fill();
        // can cap + label stripe + highlight
        ctx.fillStyle = 'rgba(255,255,255,.78)';
        ctx.fillRect(bx + bw * 0.12, by + 2, bw * 0.76, 5);
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.fillRect(bx + 3, by + bh * 0.42, bw - 6, bh * 0.16);
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.fillRect(bx + bw * 0.14, by + bh * 0.1, 3, bh * 0.75);
        // price tag under
        ctx.fillStyle = 'rgba(20,40,60,.82)';
        ctx.fillRect(bx + bw * 0.2, y0 + r * ch + ch - 9, bw * 0.6, 4);
      }
    }
    // glass reflections
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(118, 0);
    ctx.lineTo(198, 0);
    ctx.lineTo(0, 172);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(152, h);
    ctx.lineTo(w, 152);
    ctx.lineTo(w, 214);
    ctx.lineTo(208, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // cool glow rising from the delivery flap
    const gl = ctx.createLinearGradient(0, h - 60, 0, h);
    gl.addColorStop(0, 'rgba(190,235,255,0)');
    gl.addColorStop(1, 'rgba(190,235,255,.45)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, h - 60, w, 60);
    // dark frame
    ctx.strokeStyle = 'rgba(15,30,45,.85)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }, { wrap: false });
}

export const FONTS = { FONT_SANS, FONT_SERIF, FONT_SONG };
