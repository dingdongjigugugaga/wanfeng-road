import * as THREE from 'three';
import { canvasTexture, makeRng, clamp, lerp } from './utils.js';
import { LAYOUT } from './layout.js';

/**
 * 雨夜街区细节包（rainNightDetail.js）
 * ------------------------------------------------------------------
 * 给雨夜模式的晚风路老街再加几层「精致度」：
 *   - 三间原本漆黑的一层门脸改成三家亮灯的夜店：深夜食堂 · 雨夜乌冬、晚风书局 · 旧书与唱片、
 *     晚风花店 · 雨具（高分辨率手绘橱窗 + 立体木框 / 格子窗棂 / 条纹雨棚 / 遮帘 / 立式招牌灯箱 / 门口小物）；
 *   - 沿街屋檐下挂一排红 / 琥珀纸灯笼，随风轻摆；
 *   - 店门口的关东煮热气、A 字菜单立牌、书摊、花盆；
 *   - 湿地面上的暖色倒影条。
 * 白天这些橱窗是普通的暗玻璃（不刺眼），雨夜模式里 emissive 调高 + 招牌灯箱变亮 + 光晕 Sprite 淡入。
 */

const WALL_X = LAYOUT.housesX;

/* ------------------------------------------------------------------ */
/* canvas helpers                                                      */
/* ------------------------------------------------------------------ */

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function label(ctx, text, x, y, font, fill, align = 'center', baseline = 'middle', stroke = null, lw = 0) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function woodGrain(ctx, x, y, w, h, seed, dark = 'rgba(10,6,4,0.35)', light = 'rgba(255,190,130,0.06)', rng) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  for (let i = 0; i < 60; i++) {
    const yy = y + rng() * h;
    const xx = x + rng() * w;
    const len = rng() * w * 0.5 + 20;
    ctx.strokeStyle = rng() < 0.55 ? dark : light;
    ctx.lineWidth = 0.7 + rng() * 1.8;
    ctx.beginPath();
    ctx.moveTo(xx, yy);
    ctx.bezierCurveTo(xx + len * 0.3, yy + rng() * 5 - 2.5, xx + len * 0.7, yy + rng() * 5 - 2.5, xx + len, yy + rng() * 3 - 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function rainGlass(ctx, x, y, w, h, rng, n = 26) {
  // 玻璃上的雨水痕与亮斑
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    const sx = x + w * (0.15 + i * 0.33);
    ctx.moveTo(sx, y);
    ctx.lineTo(sx - w * 0.16, y + h);
    ctx.stroke();
  }
  for (let i = 0; i < n; i++) {
    const dx = x + rng() * w, dy = y + rng() * h;
    const len = 6 + rng() * 20;
    ctx.strokeStyle = `rgba(230,245,255,${0.10 + rng() * 0.16})`;
    ctx.lineWidth = 1 + rng() * 1.4;
    ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx + rng() * 3 - 1.5, dy + len); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath(); ctx.arc(dx, dy + len, 1.6 + rng() * 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function glowWash(ctx, w, h, cx, cy, r, inner, outer) {
  const g = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function nails(ctx, x, y, w, h, rng) {
  ctx.fillStyle = 'rgba(255,220,170,0.22)';
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(x + rng() * w, y + rng() * h, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/* 1) WANFENG 晚风商店 · 24H 夜景橱窗（2048×1024，三开间）              */
/* ------------------------------------------------------------------ */

export function makeWanfengShopfront() {
  const rng = makeRng(8801);
  return canvasTexture(2048, 1024, (ctx, rawW, rawH) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const W = 1024, H = 512;
    // 深色木框底
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#3a1f18');
    bg.addColorStop(0.5, '#2a1512');
    bg.addColorStop(1, '#190c0d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    woodGrain(ctx, 0, 0, W, H, 11, undefined, undefined, rng);

    // 顶部木招牌横梁
    const topG = ctx.createLinearGradient(0, 0, 0, 58);
    topG.addColorStop(0, '#4a2a1e'); topG.addColorStop(1, '#2a150f');
    ctx.fillStyle = topG; ctx.fillRect(0, 0, W, 58);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 56, W, 3);
    ctx.fillStyle = 'rgba(255,205,130,0.12)'; ctx.fillRect(0, 59, W, 2);
    label(ctx, '晚 风 商 店  ·  自 2019 年 24 小 时 营 业', W / 2, 30, '700 19px "Microsoft YaHei", "PingFang SC", sans-serif', '#f4d9a0');
    // 三颗小灯泡
    for (let i = 0; i < 5; i++) {
      const bx = 70 + i * 221;
      if (i === 2) continue;
      const gg = ctx.createRadialGradient(bx, 30, 1, bx, 30, 22);
      gg.addColorStop(0, 'rgba(255,240,190,0.95)'); gg.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(bx, 30, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c9'; ctx.beginPath(); ctx.arc(bx, 30, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    const top = 62, bot = 494;
    /* ---------- A 开间：关东煮小摊（18..294） ---------- */
    {
      const x0 = 18, x1 = 296;
      const g = ctx.createLinearGradient(x0, top, x0, bot);
      g.addColorStop(0, '#ffe0ae'); g.addColorStop(0.42, '#f6bf7c'); g.addColorStop(1, '#d38b4e');
      ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, bot - top);
      // 奶油瓷砖墙
      ctx.strokeStyle = 'rgba(255,244,220,0.35)'; ctx.lineWidth = 2;
      for (let yy = top + 22; yy < bot; yy += 34) { ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke(); }
      for (let xx = x0 + 26; xx < x1; xx += 40) { ctx.beginPath(); ctx.moveTo(xx, top); ctx.lineTo(xx, bot); ctx.stroke(); }
      // 顶部吊灯两盏
      for (const lx of [x0 + 74, x1 - 70]) {
        ctx.strokeStyle = '#2b1911'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lx, top); ctx.lineTo(lx, top + 46); ctx.stroke();
        ctx.fillStyle = '#351d14'; ctx.beginPath(); ctx.moveTo(lx - 28, top + 68); ctx.lineTo(lx + 28, top + 68); ctx.lineTo(lx + 14, top + 44); ctx.lineTo(lx - 14, top + 44); ctx.closePath(); ctx.fill();
        glowWash2(ctx, lx, top + 72, 78, 'rgba(255,246,214,0.95)', 'rgba(255,200,110,0)');
      }
      // 纸灯笼「关东煮」
      ctx.save();
      ctx.translate(x0 + 140, top + 66);
      ctx.strokeStyle = '#3a1f12'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(0, -16); ctx.stroke();
      const lg = ctx.createRadialGradient(-6, -5, 3, 0, 0, 44);
      lg.addColorStop(0, '#ffb072'); lg.addColorStop(0.6, '#f4733a'); lg.addColorStop(1, '#b93c1c');
      ctx.fillStyle = lg; roundRect(ctx, -37, -15, 74, 78, 22); ctx.fill();
      ctx.strokeStyle = 'rgba(120,40,10,0.45)'; ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-33, 2 + k * 14); ctx.quadraticCurveTo(0, 6 + k * 14, 33, 2 + k * 14); ctx.stroke(); }
      ctx.fillStyle = '#2f160d'; ctx.fillRect(-18, -21, 36, 8); ctx.fillRect(-15, 61, 30, 8);
      label(ctx, '关东煮', 0, 22, '900 26px "Microsoft YaHei", sans-serif', '#3a1409');
      ctx.restore();
      // 大锅关东煮：木台 + 不锈钢九宫格
      const px = x0 + 28, py = top + 196, pw = x1 - x0 - 56, ph = 128;
      ctx.fillStyle = '#5d3a24'; roundRect(ctx, px - 10, py + ph - 14, pw + 20, 96, 10); ctx.fill();
      woodGrain(ctx, px - 10, py + ph - 14, pw + 20, 96, 21, undefined, undefined, rng);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(px - 10, py + ph - 14, pw + 20, 6);
      // 锅
      const potG = ctx.createLinearGradient(px, py, px, py + ph);
      potG.addColorStop(0, '#e8eef2'); potG.addColorStop(0.25, '#b8c4cc'); potG.addColorStop(1, '#7e8b95');
      ctx.fillStyle = potG; roundRect(ctx, px, py, pw, ph, 14); ctx.fill();
      // 汤面
      ctx.fillStyle = '#6d4a20';
      roundRect(ctx, px + 9, py + 9, pw - 18, ph - 22, 9); ctx.fill();
      const broth = ctx.createLinearGradient(0, py + 9, 0, py + ph - 13);
      broth.addColorStop(0, '#d89a3e'); broth.addColorStop(0.5, '#b57724'); broth.addColorStop(1, '#7d4d13');
      ctx.fillStyle = broth; roundRect(ctx, px + 11, py + 11, pw - 22, ph - 26, 8); ctx.fill();
      // 锅格
      ctx.strokeStyle = 'rgba(45,30,14,0.75)'; ctx.lineWidth = 5;
      for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(px + 11 + (pw - 22) * k / 4, py + 11); ctx.lineTo(px + 11 + (pw - 22) * k / 4, py + ph - 15); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(px + 11, py + ph / 2 - 2); ctx.lineTo(px + pw - 11, py + ph / 2 - 2); ctx.stroke();
      // 食材：萝卜 / 鱼饼 / 溏心蛋 / 福袋 / 魔芋丝 / 竹轮
      const cells = [];
      for (let cxi = 0; cxi < 4; cxi++) for (let cyi = 0; cyi < 2; cyi++) cells.push([px + 18 + cxi * (pw - 36) / 3.2, py + 34 + cyi * 50]);
      // 萝卜
      for (const [dx, dy] of [[cells[0][0] - 10, cells[0][1] - 4], [cells[0][0] + 14, cells[0][1] + 10]]) {
        ctx.fillStyle = '#f2dfad'; ctx.beginPath(); ctx.ellipse(dx, dy, 19, 15, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(180,140,70,0.5)'; ctx.beginPath(); ctx.ellipse(dx, dy, 19, 15, 0.2, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(dx - 6, dy - 5, 8, 4, 0.2, 0, Math.PI * 2); ctx.fill();
      }
      // 鱼饼（带粉色漩涡）
      for (const [fx, fy, rot] of [[cells[1][0], cells[1][1] - 8, -0.25], [cells[1][0] + 10, cells[1][1] + 18, 0.3]]) {
        ctx.save(); ctx.translate(fx, fy); ctx.rotate(rot);
        ctx.fillStyle = '#fbf1df'; roundRect(ctx, -26, -13, 52, 26, 11); ctx.fill();
        ctx.strokeStyle = '#e58d96'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 8, 0.4, 4.6); ctx.stroke();
        ctx.restore();
      }
      // 鸡蛋
      for (const [ex, ey, rot] of [[cells[2][0] - 12, cells[2][1] - 6, 0.3], [cells[2][0] + 12, cells[2][1] + 12, -0.4], [cells[2][0] - 6, cells[2][1] + 20, 0.8]]) {
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(rot);
        ctx.fillStyle = '#b97a3e'; ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,224,170,0.55)'; ctx.beginPath(); ctx.ellipse(-5, -4, 6, 3.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // 福袋
      for (const [bx, by] of [[cells[3][0], cells[3][1] - 4], [cells[3][0] + 8, cells[3][1] + 20]]) {
        ctx.fillStyle = '#e0a84a'; ctx.beginPath(); ctx.ellipse(bx, by, 19, 15, 0.25, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#7d5a20'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx - 5, by - 15); ctx.lineTo(bx + 5, by - 15); ctx.stroke();
        ctx.fillStyle = 'rgba(255,244,200,0.5)'; ctx.beginPath(); ctx.ellipse(bx - 6, by - 4, 7, 4, 0.2, 0, Math.PI * 2); ctx.fill();
      }
      // 魔芋丝 + 竹轮
      ctx.strokeStyle = '#e9e2cc'; ctx.lineWidth = 3;
      for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(cells[1][0] + 10 + k * 2, cells[1][1] + 28); ctx.quadraticCurveTo(cells[1][0] + 20 + k * 3, cells[1][1] + 44, cells[1][0] + 10 + k * 3, cells[1][1] + 56); ctx.stroke(); }
      for (const [tx, ty, rot] of [[cells[2][0] + 24, cells[2][1] - 12, 0.5], [cells[3][0] - 4, cells[3][1] + 4, -0.4]]) {
        ctx.save(); ctx.translate(tx, ty); ctx.rotate(rot);
        ctx.fillStyle = '#e9c78f'; roundRect(ctx, -24, -8, 48, 16, 8); ctx.fill();
        ctx.strokeStyle = '#a9793a'; ctx.lineWidth = 2;
        for (let k = -16; k <= 16; k += 8) { ctx.beginPath(); ctx.moveTo(k, -8); ctx.lineTo(k, 8); ctx.stroke(); }
        ctx.restore();
      }
      // 热气
      for (let i = 0; i < 5; i++) {
        ctx.strokeStyle = `rgba(255,250,240,${0.22 + (i % 2) * 0.12})`; ctx.lineWidth = 5 - (i % 2) * 2; ctx.lineCap = 'round';
        const sx = px + 40 + i * ((pw - 80) / 4);
        ctx.beginPath(); ctx.moveTo(sx, py - 6);
        ctx.bezierCurveTo(sx - 16, py - 30, sx + 18, py - 44, sx - 4, py - 70 - (i % 2) * 12);
        ctx.stroke();
      }
      // 价格牌
      ctx.fillStyle = '#fff7e6'; roundRect(ctx, x0 + 26, bot - 72, 128, 40, 6); ctx.fill();
      ctx.strokeStyle = '#8a5a2c'; ctx.lineWidth = 2; roundRect(ctx, x0 + 26, bot - 72, 128, 40, 6); ctx.stroke();
      label(ctx, '萝卜 ¥3  鱼饼 ¥5  蛋 ¥4', x0 + 90, bot - 51, '700 13px "Microsoft YaHei", sans-serif', '#6d3d18');
      // 小竖牌「热乎乎」
      ctx.save(); ctx.translate(x1 - 30, top + 96); ctx.fillStyle = '#b33a24'; roundRect(ctx, -14, -40, 28, 112, 4); ctx.fill();
      label(ctx, '热', 0, -22, '900 19px "Microsoft YaHei", sans-serif', '#ffe7b0');
      label(ctx, '乎', 0, 0, '900 19px "Microsoft YaHei", sans-serif', '#ffe7b0');
      label(ctx, '乎', 0, 22, '900 19px "Microsoft YaHei", sans-serif', '#ffe7b0');
      ctx.fillStyle = 'rgba(255,235,190,0.5)'; ctx.fillRect(-19, -46, 38, 3); ctx.fillRect(-19, 32, 38, 3);
      ctx.restore();
      rainGlass(ctx, x0, top, x1 - x0, bot - top, rng, 10);
    }

    /* ---------- B 开间：玻璃门 + 店内货架（316..700） ---------- */
    {
      const x0 = 316, x1 = 700;
      const g = ctx.createLinearGradient(x0, top, x0, bot);
      g.addColorStop(0, '#ffe7b4'); g.addColorStop(0.45, '#ffc376'); g.addColorStop(1, '#e08f4e');
      ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, bot - top);
      // 天花暖灯带 & 吊灯
      ctx.fillStyle = 'rgba(255,247,224,0.7)'; ctx.fillRect(x0 + 18, top + 8, x1 - x0 - 36, 10);
      for (const lx of [x0 + 96, x0 + 196, x0 + 302]) {
        ctx.strokeStyle = '#3a2317'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lx, top); ctx.lineTo(lx, top + 42); ctx.stroke();
        ctx.fillStyle = '#3a2014'; ctx.beginPath(); ctx.moveTo(lx - 26, top + 64); ctx.lineTo(lx + 26, top + 64); ctx.lineTo(lx + 12, top + 40); ctx.lineTo(lx - 12, top + 40); ctx.closePath(); ctx.fill();
        glowWash2(ctx, lx, top + 68, 62, 'rgba(255,250,225,0.95)', 'rgba(255,215,140,0)');
      }
      // 后墙货架（左侧 2/3）
      const shX = x0 + 22, shW = 228;
      ctx.fillStyle = 'rgba(88,48,24,0.55)'; ctx.fillRect(shX - 6, top + 98, shW + 12, 296);
      for (let r = 0; r < 4; r++) {
        const sy = top + 112 + r * 66;
        ctx.fillStyle = '#5a341c'; ctx.fillRect(shX - 4, sy + 52, shW + 8, 8);
        ctx.fillStyle = 'rgba(255,225,170,0.35)'; ctx.fillRect(shX - 4, sy + 50, shW + 8, 2);
        // 瓶瓶罐罐
        const cols = ['#e05a3e', '#f2b23e', '#4fae6a', '#3f8fd0', '#e7d9b0', '#c05a9a', '#f27d42', '#68b6c9', '#efe3c2'];
        for (let i = 0; i < 12; i++) {
          const bw = 13 + ((i * 7 + r * 3) % 5);
          const bh = 26 + ((i * 5 + r * 11) % 18);
          const bx = shX + 2 + i * 19;
          ctx.fillStyle = cols[(i + r * 2) % cols.length];
          roundRect(ctx, bx, sy + 52 - bh, bw, bh, 3); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.fillRect(bx + 2, sy + 52 - bh + 5, 2.5, bh - 12);
          if ((i + r) % 3 === 0) { ctx.fillStyle = 'rgba(255,248,230,0.85)'; ctx.fillRect(bx + 1, sy + 52 - bh * 0.55, bw - 2, 7); }
        }
      }
      // 收银台 + 咖啡机（中间）
      ctx.fillStyle = '#69381d'; ctx.fillRect(x0 + 264, top + 292, 132, 62);
      ctx.fillStyle = '#8f5129'; ctx.fillRect(x0 + 258, top + 284, 144, 12);
      ctx.fillStyle = 'rgba(255,230,180,0.3)'; ctx.fillRect(x0 + 258, top + 284, 144, 3);
      // 关东煮保温柜 / 咖啡机
      ctx.fillStyle = '#3d2a22'; roundRect(ctx, x0 + 274, top + 226, 44, 58, 5); ctx.fill();
      ctx.fillStyle = '#d9e7ee'; roundRect(ctx, x0 + 280, top + 238, 32, 20, 2); ctx.fill();
      ctx.fillStyle = '#8a3a22'; roundRect(ctx, x0 + 326, top + 236, 42, 48, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,205,130,0.85)'; ctx.fillRect(x0 + 332, top + 246, 30, 8);
      ctx.fillStyle = '#f8ecd4'; roundRect(ctx, x0 + 348, top + 262, 12, 20, 3); ctx.fill();
      // 热饮保温箱（右侧玻璃门后）
      ctx.fillStyle = '#42261a'; roundRect(ctx, x1 - 106, top + 108, 86, 148, 6); ctx.fill();
      ctx.fillStyle = 'rgba(255,178,80,0.9)'; roundRect(ctx, x1 - 100, top + 116, 74, 132, 4); ctx.fill();
      glowWash2(ctx, x1 - 63, top + 180, 68, 'rgba(255,226,160,0.65)', 'rgba(255,180,90,0)');
      for (let r = 0; r < 3; r++) {
        ctx.fillStyle = '#6e3c1c'; ctx.fillRect(x1 - 98, top + 170 + r * 38, 70, 5);
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = ['#f1e3c2', '#e9a13e', '#d9583c', '#7fb0d8', '#f4d27a'][(i + r) % 5];
          roundRect(ctx, x1 - 95 + i * 13.6, top + 138 + r * 38, 10, 30, 3); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x1 - 93 + i * 13.6, top + 142 + r * 38, 2, 20);
        }
      }
      // 玻璃门（中间偏右）
      const dx0 = x0 + 208, dx1 = x0 + 330, dy0 = top + 34, dy1 = bot - 4;
      // 门框
      ctx.fillStyle = '#2c1913';
      ctx.fillRect(dx0 - 10, dy0 - 8, 10, dy1 - dy0 + 12);
      ctx.fillRect(dx1, dy0 - 8, 10, dy1 - dy0 + 12);
      ctx.fillRect(dx0 - 10, dy0 - 12, dx1 - dx0 + 20, 12);
      // 门内玻璃：偏亮
      const dg = ctx.createLinearGradient(0, dy0, 0, dy1);
      dg.addColorStop(0, 'rgba(255,236,190,0.55)'); dg.addColorStop(0.5, 'rgba(255,200,120,0.28)'); dg.addColorStop(1, 'rgba(110,64,28,0.30)');
      ctx.fillStyle = dg; ctx.fillRect(dx0, dy0, dx1 - dx0, dy1 - dy0);
      // 门把 / 推杆
      ctx.fillStyle = '#cfd6da'; roundRect(ctx, dx0 + 14, dy0 + 188, 8, 70, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(dx0 + 15, dy0 + 192, 2, 58);
      // 门上贴纸：OPEN 24H 霓虹
      ctx.save();
      ctx.shadowColor = '#38e0c4'; ctx.shadowBlur = 16;
      ctx.strokeStyle = '#4ff0d2'; ctx.lineWidth = 3.5; roundRect(ctx, dx0 + 18, dy0 + 22, dx1 - dx0 - 36, 40, 8); ctx.stroke();
      label(ctx, 'OPEN 24H', (dx0 + dx1) / 2, dy0 + 43, '900 19px "Arial Black", "Arial", sans-serif', '#b8fff2');
      ctx.restore();
      // 玻璃反光
      ctx.save(); ctx.beginPath(); ctx.rect(dx0, dy0, dx1 - dx0, dy1 - dy0); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.moveTo(dx0 + 8, dy1); ctx.lineTo(dx0 + 56, dy0); ctx.lineTo(dx0 + 92, dy0); ctx.lineTo(dx0 + 44, dy1); ctx.closePath(); ctx.fill();
      ctx.restore();
      // 门口人影（打伞的客人剪影）+ 一把立着的透明伞
      ctx.fillStyle = 'rgba(40,24,20,0.8)';
      ctx.beginPath(); ctx.ellipse(dx0 + 44, dy1 - 8, 13, 17, 0, 0, Math.PI * 2); ctx.fill(); // head
      ctx.beginPath(); ctx.moveTo(dx0 + 28, dy1); ctx.quadraticCurveTo(dx0 + 30, dy1 - 74, dx0 + 44, dy1 - 76); ctx.quadraticCurveTo(dx0 + 58, dy1 - 74, dx0 + 60, dy1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(60,36,26,0.82)';
      ctx.beginPath(); ctx.moveTo(dx1 - 34, dy1 - 6); ctx.quadraticCurveTo(dx1 - 36, dy1 - 80, dx1 - 22, dy1 - 84); ctx.quadraticCurveTo(dx1 - 8, dy1 - 80, dx1 - 6, dy1 - 6); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(dx1 - 22, dy1 - 92, 12, 14, 0, 0, Math.PI * 2); ctx.fill();
      // 地垫
      ctx.fillStyle = '#6d2b22'; roundRect(ctx, (dx0 + dx1) / 2 - 66, bot - 38, 132, 30, 5); ctx.fill();
      ctx.strokeStyle = '#e9c58a'; ctx.lineWidth = 2; roundRect(ctx, (dx0 + dx1) / 2 - 60, bot - 33, 120, 20, 3); ctx.stroke();
      label(ctx, 'W E L C O M E', (dx0 + dx1) / 2, bot - 23, '700 12px "Microsoft YaHei", sans-serif', '#f4dcae');
      // 左侧竖挂牌（晚风商店 · 24H）
      ctx.fillStyle = '#0f3d42'; roundRect(ctx, x0 + 4, top + 14, 0.1, 0.1, 0); ctx.fill();
      rainGlass(ctx, x0, top, dx0 - x0 - 10, bot - top, rng, 12);
      rainGlass(ctx, dx1 + 10, top, x1 - dx1 - 10, bot - top, rng, 10);
    }

    /* ---------- C 开间：瓶罐货架 + 热饮柜 + 窗台上的猫（716..1006） ---------- */
    {
      const x0 = 716, x1 = 1006;
      const g = ctx.createLinearGradient(x0, top, x0, bot);
      g.addColorStop(0, '#ffe3ae'); g.addColorStop(0.5, '#f4bd7a'); g.addColorStop(1, '#cf864a');
      ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, bot - top);
      // 吊灯一盏
      ctx.strokeStyle = '#3a2317'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, top); ctx.lineTo((x0 + x1) / 2, top + 38); ctx.stroke();
      ctx.fillStyle = '#3a2014'; ctx.beginPath(); ctx.moveTo((x0 + x1) / 2 - 30, top + 62); ctx.lineTo((x0 + x1) / 2 + 30, top + 62); ctx.lineTo((x0 + x1) / 2 + 13, top + 36); ctx.lineTo((x0 + x1) / 2 - 13, top + 36); ctx.closePath(); ctx.fill();
      glowWash2(ctx, (x0 + x1) / 2, top + 68, 74, 'rgba(255,248,220,0.92)', 'rgba(255,210,130,0)');
      // 三层货架：便当 / 泡面 / 罐头 / 零食袋
      for (let r = 0; r < 3; r++) {
        const sy = top + 96 + r * 92;
        ctx.fillStyle = 'rgba(92,52,26,0.6)'; ctx.fillRect(x0 + 16, sy + 64, x1 - x0 - 32, 9);
        ctx.fillStyle = 'rgba(255,230,180,0.4)'; ctx.fillRect(x0 + 16, sy + 62, x1 - x0 - 32, 2);
        for (let i = 0; i < 11; i++) {
          const kind = (i + r * 3) % 4;
          const bx = x0 + 24 + i * 24.5;
          if (kind === 0) {
            // 泡面杯
            ctx.fillStyle = ['#d8432e', '#f2b233', '#3f9a5a', '#3d86c6'][(i + r) % 4];
            ctx.beginPath(); ctx.moveTo(bx, sy + 24); ctx.lineTo(bx + 19, sy + 24); ctx.lineTo(bx + 16, sy + 62); ctx.lineTo(bx + 3, sy + 62); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(255,247,232,0.85)'; ctx.fillRect(bx + 3, sy + 34, 13, 15);
            ctx.fillStyle = '#f7ead0'; ctx.beginPath(); ctx.ellipse(bx + 9.5, sy + 24, 9.5, 3, 0, 0, Math.PI * 2); ctx.fill();
          } else if (kind === 1) {
            // 玻璃瓶 / 饮料瓶
            ctx.fillStyle = ['#3f8fd0', '#e05a3e', '#5fb06a', '#e9a63e'][(i + r) % 4];
            roundRect(ctx, bx + 2, sy + 20, 15, 42, 4); ctx.fill();
            ctx.fillRect(bx + 6, sy + 10, 7, 12);
            ctx.fillStyle = '#f7efd8'; ctx.fillRect(bx + 2, sy + 32, 15, 12);
            ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(bx + 4, sy + 24, 2, 30);
          } else if (kind === 2) {
            // 零食袋
            ctx.fillStyle = ['#e8783e', '#f2c84a', '#9d5fc0', '#3ba6a0'][(i + r) % 4];
            roundRect(ctx, bx + 1, sy + 26, 18, 36, 4); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(bx + 4, sy + 34, 12, 8);
            ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(bx + 1, sy + 26, 18, 3);
          } else {
            // 罐头叠放
            ctx.fillStyle = ['#d9583c', '#e6c66a', '#7a9a5a'][(i + r) % 3];
            for (let k = 0; k < 2; k++) { roundRect(ctx, bx + 2, sy + 34 + k * 15, 16, 14, 3); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(bx + 4, sy + 37 + k * 15, 10, 2); ctx.fillStyle = ['#d9583c', '#e6c66a', '#7a9a5a'][(i + r) % 3]; }
          }
        }
      }
      // 窗台 + 黑猫
      ctx.fillStyle = '#5a331d'; ctx.fillRect(x0 + 6, bot - 66, x1 - x0 - 12, 16);
      ctx.fillStyle = 'rgba(255,225,170,0.35)'; ctx.fillRect(x0 + 6, bot - 66, x1 - x0 - 12, 3);
      // 猫：蹲在窗台上，尾巴垂下来，眼睛两点黄绿光
      ctx.save();
      ctx.translate(x0 + 172, bot - 68);
      ctx.fillStyle = '#1b1514';
      ctx.beginPath(); ctx.ellipse(0, -26, 30, 34, 0, 0, Math.PI * 2); ctx.fill(); // body
      ctx.beginPath(); ctx.ellipse(-4, -64, 22, 19, 0, 0, Math.PI * 2); ctx.fill(); // head
      ctx.beginPath(); ctx.moveTo(-22, -74); ctx.lineTo(-16, -96); ctx.lineTo(-4, -80); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(6, -80); ctx.lineTo(18, -96); ctx.lineTo(22, -72); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#1b1514'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(24, -12); ctx.quadraticCurveTo(54, -6, 46, 34); ctx.quadraticCurveTo(42, 52, 52, 58); ctx.stroke();
      // 眼睛
      ctx.fillStyle = '#d8ec6a'; ctx.beginPath(); ctx.ellipse(-12, -66, 4.5, 5.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(5, -66, 4.5, 5.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#151010'; ctx.beginPath(); ctx.ellipse(-12, -66, 1.6, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(5, -66, 1.6, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      // 高光轮廓
      ctx.strokeStyle = 'rgba(255,176,100,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(-4, -64, 21, Math.PI * 1.08, Math.PI * 1.75); ctx.stroke();
      ctx.restore();
      // 窗上贴纸：雨具 / 关东煮 / 热可可
      ctx.fillStyle = 'rgba(255,248,230,0.92)'; roundRect(ctx, x0 + 22, top + 12, 150, 34, 6); ctx.fill();
      ctx.strokeStyle = '#7a3e1e'; ctx.lineWidth = 2; roundRect(ctx, x0 + 22, top + 12, 150, 34, 6); ctx.stroke();
      label(ctx, '热可可 ¥12 · 姜茶 ¥10 · 雨衣', x0 + 97, top + 30, '700 12.5px "Microsoft YaHei", sans-serif', '#5e2f14');
      // 雨伞架 / 透明伞（角落里）
      ctx.strokeStyle = 'rgba(230,240,250,0.55)'; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath(); ctx.moveTo(x1 - 38 + k * 8, bot - 8); ctx.lineTo(x1 - 52 + k * 8, bot - 78); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(240,245,255,0.65)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x1 - 40, bot - 8, 12, Math.PI, 0); ctx.stroke();
      rainGlass(ctx, x0, top, x1 - x0, bot - top, rng, 16);
    }

    // 分隔木柱（立体感：亮边 + 暗边）
    for (const px of [300, 702]) {
      const pg = ctx.createLinearGradient(px, 0, px + 14, 0);
      pg.addColorStop(0, '#4f2c1c'); pg.addColorStop(0.45, '#2a150f'); pg.addColorStop(1, '#1a0c0b');
      ctx.fillStyle = pg; ctx.fillRect(px, 58, 14, H - 58);
    }
    // 底部木裙板
    const sk = ctx.createLinearGradient(0, 494, 0, H);
    sk.addColorStop(0, '#4a2a1c'); sk.addColorStop(1, '#1c0e0d');
    ctx.fillStyle = sk; ctx.fillRect(0, 494, W, H - 494);
    ctx.fillStyle = 'rgba(255,210,150,0.22)'; ctx.fillRect(0, 494, W, 2);
    for (let x = 22; x < W; x += 46) { ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(x, 496, 2, H - 496); }
    // 左右边框
    ctx.fillStyle = '#2a150f'; ctx.fillRect(0, 0, 18, H); ctx.fillRect(W - 18, 0, 18, H);
    // 整体暖色罩 + 四角压暗
    glowWash(ctx, W, H, W * 0.5, H * 0.42, W * 0.62, 'rgba(255,236,196,0.16)', 'rgba(30,12,6,0.42)');
    nails(ctx, 0, 0, W, 20, rng);
  }, { wrap: false, anisotropy: 8 });
}

function glowWash2(ctx, x, y, r, inner, outer) {
  const g = ctx.createRadialGradient(x, y, r * 0.05, x, y, r);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

/* ------------------------------------------------------------------ */
/* 2) 三家新夜店的橱窗贴图                                             */
/* ------------------------------------------------------------------ */

function makeDinerTexture() {
  const rng = makeRng(5701);
  return canvasTexture(1024, 512, (ctx, W, H) => {
    // 深夜食堂 · 雨夜乌冬
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#ffdf9e'); bg.addColorStop(0.45, '#ffc074'); bg.addColorStop(1, '#b96d3c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 木格墙 & 吊灯
    ctx.fillStyle = 'rgba(96,52,26,0.35)'; ctx.fillRect(0, 0, W, 26);
    for (const lx of [150, 380, 640, 870]) {
      ctx.strokeStyle = '#3a2115'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, 58); ctx.stroke();
      ctx.fillStyle = '#3a2014'; ctx.beginPath(); ctx.moveTo(lx - 42, 92); ctx.lineTo(lx + 42, 92); ctx.lineTo(lx + 16, 54); ctx.lineTo(lx - 16, 54); ctx.closePath(); ctx.fill();
      glowWash2(ctx, lx, 102, 86, 'rgba(255,248,222,0.95)', 'rgba(255,208,130,0)');
    }
    // 菜单木牌（上半）
    const boards = [['乌冬面', '¥18', 60, 130], ['亲子丼', '¥22', 236, 122], ['关东煮', '¥3起', 400, 110], ['热清酒', '¥15', 552, 110], ['小馄饨', '¥15', 704, 110], ['姜汤', '¥8', 856, 128]];
    for (const [name, price, bx, bw] of boards) {
      ctx.fillStyle = '#4b2a17'; roundRect(ctx, bx, 132, bw, 108, 6); ctx.fill();
      ctx.strokeStyle = '#d9b37a'; ctx.lineWidth = 3; roundRect(ctx, bx + 5, 137, bw - 10, 98, 4); ctx.stroke();
      label(ctx, name, bx + bw / 2, 168, '900 24px "Microsoft YaHei", "PingFang SC", sans-serif', '#ffe7b4');
      label(ctx, price, bx + bw / 2, 206, '800 22px "Arial", sans-serif', '#ffd07a');
    }
    // 吧台
    ctx.fillStyle = '#5a311a'; ctx.fillRect(0, 360, W, 152);
    ctx.fillStyle = '#8a5028'; ctx.fillRect(0, 352, W, 16);
    ctx.fillStyle = 'rgba(255,220,160,0.4)'; ctx.fillRect(0, 352, W, 3);
    woodGrain(ctx, 0, 360, W, 152, 33, undefined, undefined, rng);
    // 吧台上的三碗热气腾腾的乌冬
    for (const [bx, extra] of [[200, 0], [500, 1], [810, 2]]) {
      // 碗
      ctx.fillStyle = extra === 1 ? '#2f4f56' : '#7e2f26';
      ctx.beginPath(); ctx.ellipse(bx, 352, 122, 26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f3e8d2'; ctx.beginPath(); ctx.ellipse(bx, 344, 108, 20, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8a34a'; ctx.beginPath(); ctx.ellipse(bx, 342, 94, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f6ecd2'; // 乌冬
      for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.ellipse(bx - 44 + k * 22, 340 + (k % 2) * 4, 15, 4.5, 0.2 * (k - 2), 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#5b9a4a'; ctx.beginPath(); ctx.ellipse(bx + 34, 334, 18, 6, -0.3, 0, Math.PI * 2); ctx.fill(); // 葱
      ctx.fillStyle = extra === 1 ? '#f7c66a' : '#fbf3e2'; ctx.beginPath(); ctx.ellipse(bx - 30, 332, 20, 9, 0.25, 0, Math.PI * 2); ctx.fill(); // 鱼板 / 蛋
      if (extra === 1) { ctx.fillStyle = '#e58b95'; ctx.beginPath(); ctx.arc(bx - 30, 332, 6, 0, Math.PI * 2); ctx.fill(); }
      // 热气
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = `rgba(255,252,244,${0.34 - i * 0.05})`; ctx.lineWidth = 7 - i; ctx.lineCap = 'round';
        const sx = bx - 42 + i * 28;
        ctx.beginPath(); ctx.moveTo(sx, 312);
        ctx.bezierCurveTo(sx - 22, 276, sx + 26, 250, sx - 6, 208 - (i % 2) * 16);
        ctx.stroke();
      }
    }
    // 筷子筒 / 酱油瓶 / 小碟
    for (const [px, py] of [[80, 340], [930, 336]]) {
      ctx.fillStyle = '#3e2415'; roundRect(ctx, px - 22, py - 40, 44, 56, 6); ctx.fill();
      ctx.strokeStyle = '#d7b27a'; ctx.lineWidth = 4;
      for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(px + k * 9, py - 40); ctx.lineTo(px + k * 13, py - 92); ctx.stroke(); }
    }
    // 店员剪影 + 客人剪影
    ctx.fillStyle = 'rgba(46,26,18,0.86)';
    const person = (px, py, s, hat) => {
      ctx.beginPath(); ctx.ellipse(px, py - 116 * s, 28 * s, 32 * s, 0, 0, Math.PI * 2); ctx.fill();
      if (hat) { ctx.beginPath(); ctx.ellipse(px, py - 136 * s, 50 * s, 12 * s, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(px - 50 * s, py - 86 * s); ctx.quadraticCurveTo(px - 56 * s, py - 40 * s, px - 44 * s, py + 30 * s); ctx.lineTo(px + 44 * s, py + 30 * s); ctx.quadraticCurveTo(px + 56 * s, py - 40 * s, px + 50 * s, py - 86 * s); ctx.quadraticCurveTo(px, py - 104 * s, px - 50 * s, py - 86 * s); ctx.closePath(); ctx.fill();
    };
    person(56, 470, 1.28, true);
    person(978, 468, 1.15, false);
    // 玻璃雨痕
    rainGlass(ctx, 0, 0, W, H, rng, 26);
    glowWash(ctx, W, H, W * 0.5, H * 0.36, W * 0.62, 'rgba(255,236,196,0.14)', 'rgba(40,16,8,0.4)');
  }, { wrap: false, anisotropy: 4 });
}

function makeBookshopTexture() {
  const rng = makeRng(5702);
  return canvasTexture(1024, 512, (ctx, W, H) => {
    // 晚风书局：墨绿 + 暖灯 + 彩色书脊 + 黑胶
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#3c6a5d'); bg.addColorStop(0.4, '#2c4c46'); bg.addColorStop(1, '#1a2c2c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 顶灯带
    ctx.fillStyle = 'rgba(255,232,178,0.75)'; ctx.fillRect(36, 16, W - 72, 9);
    // 大书架（左 0..560）：五排书，书脊颜色/高度/宽度都不同
    const bookCols = ['#e8c56a', '#d66c4a', '#5aa0a8', '#8f6fb5', '#e9e2cd', '#c9546a', '#6a9a5a', '#e69a4a', '#4f6fae', '#f1ddb0', '#a8734f', '#5f8f80'];
    ctx.fillStyle = '#2a1c15'; ctx.fillRect(18, 34, 540, 404);
    for (let r = 0; r < 5; r++) {
      const sy = 48 + r * 78;
      ctx.fillStyle = '#6c4a2c'; ctx.fillRect(24, sy + 64, 528, 10);
      ctx.fillStyle = 'rgba(255,225,170,0.35)'; ctx.fillRect(24, sy + 62, 528, 2);
      let bx = 30;
      while (bx < 540) {
        const bw = 11 + Math.floor(rng() * 16);
        const bh = 40 + Math.floor(rng() * 24);
        const col = bookCols[Math.floor(rng() * bookCols.length)];
        ctx.fillStyle = col;
        ctx.fillRect(bx, sy + 64 - bh, bw, bh);
        ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(bx + 1.5, sy + 64 - bh + 4, 2, bh - 9);
        if (rng() < 0.55) { ctx.fillStyle = 'rgba(255,244,220,0.8)'; ctx.fillRect(bx + 1, sy + 64 - bh * 0.62, bw - 2, 7); }
        if (rng() < 0.22) { ctx.fillStyle = 'rgba(20,14,10,0.5)'; ctx.fillRect(bx + 1, sy + 64 - bh * 0.35, bw - 2, 4); }
        bx += bw + (rng() < 0.12 ? 8 : 1.5);
      }
    }
    // 右半：黑胶展示墙 + 试听台 + 唱片封套
    ctx.fillStyle = '#1f1712'; ctx.fillRect(578, 34, 428, 404);
    // 三排唱片封套
    const covers = [
      ['#d8603e', '#f3d9a4'], ['#3f7a8a', '#e9d7a4'], ['#c9a24a', '#2f2418'], ['#7a5a9a', '#f1d7e0'],
      ['#2f5a4f', '#e8c46a'], ['#b84a5a', '#f5e3c2'], ['#4a5f9a', '#f2c46a'], ['#e0b060', '#3a2a20'],
    ];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 5; i++) {
        const cx = 594 + i * 82, cy = 54 + r * 158;
        const cc = covers[(r * 5 + i) % covers.length];
        ctx.fillStyle = cc[0]; roundRect(ctx, cx, cy, 74, 128, 3); ctx.fill();
        ctx.fillStyle = cc[1]; ctx.beginPath(); ctx.arc(cx + 37, cy + 48, 22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = cc[0]; ctx.beginPath(); ctx.arc(cx + 37, cy + 48, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,248,232,0.85)'; ctx.fillRect(cx + 12, cy + 90, 50, 5); ctx.fillRect(cx + 18, cy + 102, 38, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(cx, cy + 122, 74, 6);
      }
    }
    // 试听台：转着的黑胶 + 小台灯
    ctx.fillStyle = '#4a2f1d'; ctx.fillRect(588, 392, 408, 56);
    ctx.fillStyle = '#7a5230'; ctx.fillRect(580, 384, 424, 12);
    for (const [rx, spin] of [[670, 0.4], [830, 1.3]]) {
      ctx.fillStyle = '#141212'; ctx.beginPath(); ctx.arc(rx, 384, 46, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(rx, 384, 16 + k * 7, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = ['#e07a4a', '#4fa0b0'][spin > 1 ? 1 : 0]; ctx.beginPath(); ctx.arc(rx, 384, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2e6c8'; ctx.beginPath(); ctx.arc(rx, 384, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    // 台灯
    ctx.strokeStyle = '#d9b26a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(918, 384); ctx.lineTo(918, 300); ctx.lineTo(948, 268); ctx.stroke();
    ctx.fillStyle = '#2f5a50'; ctx.beginPath(); ctx.moveTo(918, 246); ctx.lineTo(986, 286); ctx.lineTo(966, 312); ctx.lineTo(902, 272); ctx.closePath(); ctx.fill();
    glowWash2(ctx, 944, 292, 66, 'rgba(255,238,190,0.75)', 'rgba(255,200,120,0)');
    // 书架前的软椅与猫
    ctx.fillStyle = '#7a3a2c'; roundRect(ctx, 596, 398, 138, 40, 14); ctx.fill();
    ctx.fillStyle = '#9a4a38'; roundRect(ctx, 590, 350, 32, 70, 12); ctx.fill();
    ctx.fillStyle = '#1a1514'; ctx.beginPath(); ctx.ellipse(668, 384, 34, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(698, 372, 15, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(690, 362); ctx.lineTo(694, 350); ctx.lineTo(700, 360); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(704, 360); ctx.lineTo(710, 349); ctx.lineTo(713, 362); ctx.closePath(); ctx.fill();
    // 玻璃反光 & 雨痕
    ctx.save();
    ctx.fillStyle = 'rgba(230,246,255,0.10)';
    ctx.beginPath(); ctx.moveTo(40, H); ctx.lineTo(150, 0); ctx.lineTo(230, 0); ctx.lineTo(120, H); ctx.closePath(); ctx.fill();
    ctx.restore();
    rainGlass(ctx, 0, 0, W, H, rng, 24);
    // 顶部小字
    label(ctx, 'WANFENG  BOOKS  &  VINYL  ·  OPEN LATE', W / 2, 30, '700 15px "Arial", "Microsoft YaHei", sans-serif', 'rgba(255,236,190,0.82)');
    glowWash(ctx, W, H, W * 0.46, H * 0.4, W * 0.62, 'rgba(255,232,180,0.10)', 'rgba(8,18,16,0.46)');
  }, { wrap: false, anisotropy: 4 });
}

function makeFlowerShopTexture() {
  const rng = makeRng(5703);
  return canvasTexture(1024, 512, (ctx, W, H) => {
    // 晚风花店 · 鲜花与雨伞
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fbe6d4'); bg.addColorStop(0.45, '#f7cbb8'); bg.addColorStop(1, '#c98f8c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 背景墙板条
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 3;
    for (let x = 0; x < W; x += 42) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    // 顶部挂下来的伞（四把：透明、黄、粉、墨绿）
    const umb = (ux, uy, r, c1, c2) => {
      ctx.save(); ctx.translate(ux, uy);
      ctx.strokeStyle = '#3a2a22'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, -124); ctx.lineTo(0, 4); ctx.stroke();
      const g = ctx.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, c1); g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.quadraticCurveTo(0, -r * 1.15, r, 0);
      for (let k = 0; k < 4; k++) { ctx.quadraticCurveTo(r - (k + 0.5) * (r / 2), 14, r - (k + 1) * (r / 2), 0); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,24,20,0.4)'; ctx.lineWidth = 2;
      for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(k * r * 0.5, -r * 0.45); ctx.lineTo(k * r * 0.7, 0); ctx.stroke(); }
      ctx.restore();
    };
    umb(150, 140, 104, 'rgba(235,245,255,0.82)', 'rgba(190,222,245,0.75)');
    umb(390, 128, 92, '#ffd76a', '#f0a63a');
    umb(630, 140, 100, '#ffadc6', '#e8779f');
    umb(880, 130, 108, '#3f7a68', '#225046');
    // 花架与花桶（下半）
    ctx.fillStyle = '#6a4a36'; ctx.fillRect(0, 404, W, 108);
    ctx.fillStyle = '#8a654a'; ctx.fillRect(0, 396, W, 14);
    ctx.fillStyle = 'rgba(255,235,205,0.35)'; ctx.fillRect(0, 396, W, 3);
    woodGrain(ctx, 0, 404, W, 108, 43, undefined, undefined, rng);
    // 六只花桶：玫瑰粉/白、向日葵黄、郁金香红、绣球蓝紫、小雏菊白黄、满天星白
    const buckets = [
      [100, '#e8799d', '#ffd3e2', 'rose'], [260, '#f4c23e', '#fff0a8', 'sun'], [420, '#e4573e', '#ffb09a', 'tulip'],
      [590, '#8f8fe0', '#d6d4ff', 'hydra'], [760, '#ffffff', '#ffe680', 'daisy'], [920, '#e9e6ff', '#ffffff', 'baby'],
    ];
    for (const [bx, c1, c2, kind] of buckets) {
      // 桶
      const bg2 = ctx.createLinearGradient(bx - 58, 0, bx + 58, 0);
      bg2.addColorStop(0, '#5d6d78'); bg2.addColorStop(0.4, '#9fb0ba'); bg2.addColorStop(1, '#4a5862');
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.moveTo(bx - 54, 376); ctx.lineTo(bx + 54, 376); ctx.lineTo(bx + 42, 448); ctx.lineTo(bx - 42, 448); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(30,36,40,0.5)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(bx, 376, 54, 11, 0, 0, Math.PI * 2); ctx.stroke();
      // 花枝
      for (let k = 0; k < 9; k++) {
        const a = -0.9 + (k / 8) * 1.8;
        const len = 96 + (k % 3) * 16;
        const fx = bx + Math.sin(a) * 54, fy = 372 - Math.cos(a) * len;
        ctx.strokeStyle = '#4f7d45'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(bx + Math.sin(a) * 12, 380); ctx.quadraticCurveTo(bx + Math.sin(a) * 30, fy + 30, fx, fy); ctx.stroke();
        // 叶
        ctx.fillStyle = '#5b8f4f'; ctx.beginPath(); ctx.ellipse(fx - 8, fy + 34, 12, 5, 0.7 + a * 0.3, 0, Math.PI * 2); ctx.fill();
        // 花头
        if (kind === 'sun') {
          for (let p = 0; p < 10; p++) { const pa = p / 10 * Math.PI * 2; ctx.fillStyle = c1; ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * 15, fy + Math.sin(pa) * 15, 11, 5.5, pa, 0, Math.PI * 2); ctx.fill(); }
          ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.arc(fx, fy, 11, 0, Math.PI * 2); ctx.fill();
        } else if (kind === 'daisy') {
          for (let p = 0; p < 9; p++) { const pa = p / 9 * Math.PI * 2; ctx.fillStyle = c1; ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * 12, fy + Math.sin(pa) * 12, 8, 4.2, pa, 0, Math.PI * 2); ctx.fill(); }
          ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(fx, fy, 6.5, 0, Math.PI * 2); ctx.fill();
        } else if (kind === 'hydra') {
          for (let p = 0; p < 14; p++) { const pa = (p * 2.4) % (Math.PI * 2); const pr = 6 + (p % 3) * 7; ctx.fillStyle = p % 2 ? c1 : c2; ctx.beginPath(); ctx.arc(fx + Math.cos(pa) * pr, fy + Math.sin(pa) * pr * 0.7, 8, 0, Math.PI * 2); ctx.fill(); }
        } else if (kind === 'baby') {
          for (let p = 0; p < 16; p++) { const pa = p * 1.7; const pr = 4 + (p % 4) * 6; ctx.fillStyle = p % 2 ? c1 : c2; ctx.beginPath(); ctx.arc(fx + Math.cos(pa) * pr, fy + Math.sin(pa) * pr, 3.6, 0, Math.PI * 2); ctx.fill(); }
        } else {
          for (let p = 0; p < 5; p++) { const pa = p / 5 * Math.PI * 2 + 0.4; ctx.fillStyle = p % 2 ? c1 : c2; ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * 8, fy + Math.sin(pa) * 8, 9, 6.5, pa, 0, Math.PI * 2); ctx.fill(); }
          ctx.fillStyle = 'rgba(255,245,200,0.75)'; ctx.beginPath(); ctx.arc(fx, fy, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // 手写小黑板
    ctx.save(); ctx.translate(82, 286); ctx.rotate(-0.05);
    ctx.fillStyle = '#6a4a34'; roundRect(ctx, -62, -74, 124, 148, 6); ctx.fill();
    ctx.fillStyle = '#25322c'; roundRect(ctx, -52, -64, 104, 128, 4); ctx.fill();
    label(ctx, '鲜 花', 0, -32, '900 28px "KaiTi", "STKaiti", "Microsoft YaHei", serif', '#fff3e0');
    label(ctx, '雨 伞', 0, 6, '900 28px "KaiTi", "STKaiti", "Microsoft YaHei", serif', '#ffd8e6');
    label(ctx, '干 花', 0, 42, '700 18px "KaiTi", "Microsoft YaHei", serif', '#cfe8d6');
    ctx.restore();
    // 玻璃反光 / 雨痕 / 暖罩
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.moveTo(640, H); ctx.lineTo(760, 0); ctx.lineTo(820, 0); ctx.lineTo(700, H); ctx.closePath(); ctx.fill();
    ctx.restore();
    rainGlass(ctx, 0, 0, W, H, rng, 22);
    label(ctx, 'WANFENG  FLOWERS  ·  RAINY DAY BOUQUET', W / 2, 26, '700 14px "Arial", "Microsoft YaHei", sans-serif', 'rgba(255,250,242,0.86)');
    glowWash(ctx, W, H, W * 0.45, H * 0.42, W * 0.65, 'rgba(255,240,220,0.12)', 'rgba(60,24,28,0.4)');
  }, { wrap: false, anisotropy: 4 });
}

/* ------------------------------------------------------------------ */
/* 3) 遮帘 / 立式招牌 / 招牌条纹 / 小物贴图                              */
/* ------------------------------------------------------------------ */

function makeNorenTexture(text, color = '#2b3f5e') {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // 三片布帘之间的分缝
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    for (const x of [w / 3, (w * 2) / 3]) ctx.fillRect(x - 3, 12, 6, h);
    label(ctx, text, w / 2, h * 0.56, '900 132px "KaiTi", "STKaiti", "Microsoft YaHei", sans-serif', '#fff8ea');
    ctx.strokeStyle = 'rgba(255,248,234,0.5)'; ctx.lineWidth = 4; ctx.strokeRect(10, 10, w - 20, h - 20);
  }, { wrap: false, anisotropy: 4 });
}

function makeBladeSignTexture(chars, { bg = '#133a40', fg = '#bff7ef', border = '#5ce6d4', vertical = true } = {}) {
  return canvasTexture(160, 448, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = border; ctx.lineWidth = 7; roundRect(ctx, 8, 8, w - 16, h - 16, 10); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; roundRect(ctx, 18, 18, w - 36, h - 36, 6); ctx.stroke();
    const arr = [...chars];
    const n = arr.length;
    const step = (h - 70) / n;
    arr.forEach((ch, i) => {
      label(ctx, ch, w / 2, 44 + step * (i + 0.5), `900 ${Math.min(84, step * 0.92)}px "Microsoft YaHei", "PingFang SC", sans-serif`, fg);
    });
    // 角落小装饰
    ctx.fillStyle = border;
    ctx.beginPath(); ctx.arc(w / 2, 28, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(w / 2, h - 28, 5, 0, Math.PI * 2); ctx.fill();
  }, { wrap: false, anisotropy: 4 });
}

function makeStripeTexture(a, b, n = 12) {
  return canvasTexture(512, 128, (ctx, w, h) => {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 ? a : b;
      ctx.fillRect((i * w) / n, 0, w / n + 1, h);
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0.32)'); g.addColorStop(0.45, 'rgba(0,0,0,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // 布纹
    ctx.globalAlpha = 0.1; ctx.fillStyle = '#000';
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
  }, { anisotropy: 2 });
}

function makePuffTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, 30);
    g.addColorStop(0, 'rgba(255,250,240,0.85)');
    g.addColorStop(0.5, 'rgba(255,244,226,0.38)');
    g.addColorStop(1, 'rgba(255,240,220,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { wrap: false, anisotropy: 1 });
}

function makeMenuBoardTexture(title, lines, accent = '#ffd27a') {
  return canvasTexture(256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#3a2418'; roundRect(ctx, 0, 0, w, h, 10); ctx.fill();
    ctx.fillStyle = '#22302c'; roundRect(ctx, 12, 12, w - 24, h - 24, 6); ctx.fill();
    label(ctx, title, w / 2, 58, '900 38px "KaiTi", "STKaiti", "Microsoft YaHei", serif', accent);
    ctx.strokeStyle = 'rgba(255,220,160,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(34, 88); ctx.lineTo(w - 34, 88); ctx.stroke();
    lines.forEach((ln, i) => {
      label(ctx, ln, w / 2, 128 + i * 46, '700 24px "KaiTi", "Microsoft YaHei", sans-serif', '#f6ecd8');
    });
    label(ctx, '· 雨 夜 营 业 ·', w / 2, h - 34, '700 17px "Microsoft YaHei", sans-serif', 'rgba(255,220,160,0.7)');
  }, { wrap: false, anisotropy: 2 });
}

function makePotLeavesTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = makeRng(771);
    for (let i = 0; i < 26; i++) {
      ctx.save();
      ctx.translate(w / 2 + (rng() - 0.5) * 62, h / 2 + (rng() - 0.5) * 58);
      ctx.rotate(rng() * Math.PI * 2);
      ctx.fillStyle = ['#3f7a4c', '#4c9157', '#2f6543', '#63a566'][i % 4];
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }, { wrap: false, anisotropy: 1 });
}

/* ------------------------------------------------------------------ */
/* 4) builder                                                          */
/* ------------------------------------------------------------------ */

export function buildRainNightDetail({ root, addGlowSprite, addStreak, streaks, glowTex }) {
  const group = new THREE.Group();
  group.name = 'rain-night-street-detail';
  root.add(group);
  const rng = makeRng(91027);

  const emissiveMats = []; // MeshStandardMaterial：白天暗、雨夜亮
  const colorMats = []; // MeshBasicMaterial：白天暗灰、雨夜发亮
  const swayItems = []; // 灯笼 / 招牌随风摆
  const steamItems = []; // 关东煮热气

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const addBox = (w, h, d, x, y, z, mat, rot = null) => {
    const m = new THREE.Mesh(boxGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    group.add(m);
    return m;
  };
  const addRod = (a, b, r, mat, seg = 6) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(m);
    return m;
  };
  const matTimber = new THREE.MeshStandardMaterial({ color: '#2f1d15', roughness: 0.82, emissive: '#150b07', emissiveIntensity: 0.35 });
  const matTimberLight = new THREE.MeshStandardMaterial({ color: '#5c3b27', roughness: 0.86, emissive: '#2a1a0f', emissiveIntensity: 0.35 });
  const matWoodWarm = new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.86, emissive: '#33200f', emissiveIntensity: 0.4 });
  const matDarkMetal = new THREE.MeshStandardMaterial({ color: '#1c2027', roughness: 0.5, metalness: 0.55 });
  const matWhitePaint = new THREE.MeshStandardMaterial({ color: '#e9e3d6', roughness: 0.8, emissive: '#3a372f', emissiveIntensity: 0.25 });
  const matStone = new THREE.MeshStandardMaterial({ color: '#6f6a62', roughness: 0.94 });

  // 让一个平面贴在左侧立面（朝 +X），并自动把贴图方向摆正
  const addFacadePlane = (w, h, y, z, mat, x = WALL_X + 0.07) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.rotation.y = Math.PI / 2;
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  // 朝向街道的薄布帘 / 招牌（垂直于街，面向 ±Z）
  const addBlade = (w, h, x, y, z, mat, matBack = null) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    group.add(m);
    if (matBack) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matBack);
      b.position.set(x, y, z);
      b.rotation.y = Math.PI;
      group.add(b);
    }
    return m;
  };

  /* ---------- 4.1 三间新的夜店门脸 ---------- */
  const shops = [
    {
      id: 'diner', z: -5.8, w: 4.8, h: 2.38, baseY: 0.12, tex: makeDinerTexture(),
      awningA: '#8f2f28', awningB: '#ead8b2', noren: '雨夜乌冬', norenColor: '#2c3c58',
      blade: ['深夜食堂'], bladeOpt: { bg: '#3d1712', fg: '#ffd9a0', border: '#ff8a5a' },
      mullions: [0.293, 0.702], daylight: 0.16, nightGlow: 0.86, lanternCol: '#ff6a3c',
      glowColor: '#ff9d55', glowOp: 0.3, streakColor: '#ff9a55', streakOp: 0.26,
      menu: ['深夜食堂', ['乌冬面   ¥18', '亲子丼   ¥22', '关东煮   ¥3 起', '小馄饨   ¥15', '热清酒   ¥15']],
    },
    {
      id: 'books', z: -31.0, w: 4.2, h: 2.3, baseY: 0.12, tex: makeBookshopTexture(),
      awningA: '#1c5f61', awningB: '#e6dcc0', noren: null, norenColor: null,
      blade: ['晚风书局'], bladeOpt: { bg: '#0f2f33', fg: '#ffe3a8', border: '#68d8c8' },
      mullions: [0.5], daylight: 0.14, nightGlow: 0.84, lanternCol: '#ffb14d',
      glowColor: '#ffc47a', glowOp: 0.22, streakColor: '#ffbf76', streakOp: 0.2,
      menu: ['新到旧书', ['旧书 5 折', '黑胶试听', '热茶 ¥6', '雨夜读到打烊']],
      blade2: ['书局'], blade2Opt: { bg: '#14343a', fg: '#bff7ef', border: '#5ce6d4' },
    },
    {
      id: 'flower', z: -59.6, w: 3.9, h: 2.3, baseY: 0.12, tex: makeFlowerShopTexture(),
      awningA: '#a64d6e', awningB: '#f1e3d2', noren: null, norenColor: null,
      blade: ['晚风花店'], bladeOpt: { bg: '#3a1f2c', fg: '#ffd6e4', border: '#ff9fc0' },
      mullions: [0.5], daylight: 0.14, nightGlow: 0.82, lanternCol: '#ff8fae',
      glowColor: '#ffb0c8', glowOp: 0.24, streakColor: '#ffa8c0', streakOp: 0.2,
      menu: ['雨天花束', ['玫瑰 ¥8 / 支', '郁金香 ¥10', '透明伞 ¥25', '满 ¥50 送干花']],
    },
  ];

  for (const sh of shops) {
    const cx = sh.z;
    const yMid = sh.baseY + sh.h / 2;
    // 高分辨率橱窗（白天暗玻璃，雨夜点亮）
    const winMat = new THREE.MeshStandardMaterial({
      map: sh.tex, emissiveMap: sh.tex, emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: sh.daylight, roughness: 0.62, metalness: 0.0,
      color: new THREE.Color('#d9d4c8'),
    });
    emissiveMats.push({ mat: winMat, day: sh.daylight, night: sh.nightGlow, flicker: sh.id === 'diner' ? 0.035 : 0.02, phase: rng() * 6 });
    addFacadePlane(sh.w, sh.h, yMid, cx, winMat);
    // 木框：左右立柱、上梁、窗台、下裙板
    addBox(0.14, sh.h + 0.36, 0.16, WALL_X + 0.14, sh.baseY + (sh.h + 0.36) / 2 - 0.02, cx - sh.w / 2, matTimber);
    addBox(0.14, sh.h + 0.36, 0.16, WALL_X + 0.14, sh.baseY + (sh.h + 0.36) / 2 - 0.02, cx + sh.w / 2, matTimber);
    addBox(0.18, 0.18, sh.w + 0.46, WALL_X + 0.15, sh.baseY + sh.h + 0.21, cx, matTimber);
    addBox(0.28, 0.16, sh.w + 0.24, WALL_X + 0.12, sh.baseY + 0.04, cx, matStone);
    addBox(0.16, 0.22, sh.w + 0.05, WALL_X + 0.12, sh.baseY - 0.12, cx, matTimberLight);
    // 格子窗棂
    for (const f of sh.mullions) {
      addBox(0.07, sh.h, 0.09, WALL_X + 0.135, yMid, cx + (f - 0.5) * sh.w, matTimber);
    }
    // 上亮横档
    addBox(0.075, 0.07, sh.w, WALL_X + 0.135, sh.baseY + sh.h * 0.8, cx, matTimber);
    // 条纹雨棚 + 垂边
    const awnMat = new THREE.MeshStandardMaterial({ map: makeStripeTexture(sh.awningA, sh.awningB, 14), roughness: 0.74, side: THREE.DoubleSide, emissive: '#1a1512', emissiveIntensity: 0.3 });
    const awn = addBox(0.98, 0.05, sh.w + 0.42, WALL_X + 0.66, sh.baseY + sh.h + 0.46, cx, awnMat);
    awn.rotation.z = -0.2;
    addBox(0.045, 0.24, sh.w + 0.42, WALL_X + 1.13, sh.baseY + sh.h + 0.25, cx, awnMat);
    // 雨棚下的细撑杆
    for (const sd of [-1, 1]) {
      addRod(new THREE.Vector3(WALL_X + 0.14, sh.baseY + sh.h + 0.06, cx + sd * (sh.w / 2 - 0.05)), new THREE.Vector3(WALL_X + 1.02, sh.baseY + sh.h + 0.36, cx + sd * (sh.w / 2 - 0.05)), 0.02, matDarkMetal);
    }
    // 布遮帘（noren）
    if (sh.noren) {
      const norenMat = new THREE.MeshStandardMaterial({ map: makeNorenTexture(sh.noren, sh.norenColor), roughness: 0.9, side: THREE.DoubleSide, emissive: '#161a24', emissiveIntensity: 0.5 });
      const noren = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.62, 8, 1), norenMat);
      noren.position.set(WALL_X + 0.34, sh.baseY + sh.h - 0.26, cx - 0.9);
      noren.rotation.y = Math.PI / 2;
      group.add(noren);
      swayItems.push({ obj: noren, kind: 'noren', phase: rng() * 6, baseX: WALL_X + 0.34 });
    }
    // 立式招牌灯箱（垂直于立面）
    const bladeTex = makeBladeSignTexture(sh.blade[0], sh.bladeOpt);
    const bladeMat = new THREE.MeshBasicMaterial({ map: bladeTex, toneMapped: false, side: THREE.DoubleSide, fog: false, transparent: true });
    colorMats.push({ mat: bladeMat, dim: new THREE.Color(0.24, 0.25, 0.28), bright: new THREE.Color(1.32, 1.3, 1.24), flicker: 0.03, phase: rng() * 6 });
    const bx = WALL_X + 0.86, bz = cx - sh.w / 2 - 0.28;
    const blade = addBlade(0.5, 1.46, bx, sh.baseY + sh.h + 0.85, bz, bladeMat);
    // 灯箱边框 + 挑臂
    addBox(0.56, 0.05, 0.07, bx, sh.baseY + sh.h + 0.85 + 0.74, bz, matDarkMetal);
    addBox(0.56, 0.05, 0.07, bx, sh.baseY + sh.h + 0.85 - 0.74, bz, matDarkMetal);
    addRod(new THREE.Vector3(WALL_X + 0.13, sh.baseY + sh.h + 1.62, bz), new THREE.Vector3(bx + 0.26, sh.baseY + sh.h + 1.6, bz), 0.03, matDarkMetal);
    addRod(new THREE.Vector3(WALL_X + 0.13, sh.baseY + sh.h + 0.14, bz), new THREE.Vector3(bx - 0.24, sh.baseY + sh.h + 0.14, bz), 0.022, matDarkMetal);
    swayItems.push({ obj: blade, kind: 'sign', phase: rng() * 6 });
    // 灯箱光晕
    addGlowSprite('#8fe9df', bx, sh.baseY + sh.h + 0.85, bz + 0.1, 1.5, 2.5, 0.2);
    addGlowSprite(sh.glowColor, WALL_X + 1.1, sh.baseY + sh.h * 0.55, cx, sh.w * 1.35, 3.2, sh.glowOp);
    // 门前两盏纸灯笼
    for (const sd of [-1, 1]) {
      const lz = cx + sd * (sh.w / 2 - 0.32);
      const px = WALL_X + 0.98, topY = sh.baseY + sh.h + 0.34;
      addRod(new THREE.Vector3(WALL_X + 0.5, topY + 0.12, lz), new THREE.Vector3(px, topY + 0.12, lz), 0.018, matDarkMetal);
      const pivot = new THREE.Group();
      pivot.position.set(px, topY + 0.1, lz);
      const lanMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 0.18, 0.1), toneMapped: false, fog: false });
      colorMats.push({ mat: lanMat, dim: new THREE.Color(0.22, 0.16, 0.13), bright: new THREE.Color(2.15, 0.82, 0.42), flicker: 0.06, phase: rng() * 6 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), lanMat);
      body.scale.set(1, 1.24, 1);
      body.position.y = -0.26;
      pivot.add(body);
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.045, 10), matDarkMetal);
      capTop.position.y = -0.075; pivot.add(capTop);
      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.045, 10), matDarkMetal);
      capBot.position.y = -0.445; pivot.add(capBot);
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.16, 5), new THREE.MeshBasicMaterial({ color: '#c9482c' }));
      tassel.position.y = -0.55; pivot.add(tassel);
      group.add(pivot);
      swayItems.push({ obj: pivot, kind: 'lantern', phase: rng() * 6 });
      addGlowSprite(sh.lanternCol === '#ff8fae' ? '#ff9fbe' : '#ff9a58', px, topY - 0.16, lz, 1.15, 1.15, 0.34);
    }
    // A 字菜单立牌（放在靠墙的人行道边）
    {
      const mz = cx - sh.w / 2 + 0.55;
      const mx = WALL_X + 0.72;
      const mbTex = makeMenuBoardTexture(sh.menu[0], sh.menu[1], sh.id === 'flower' ? '#ffd6e4' : '#ffd27a');
      const mbMat = new THREE.MeshStandardMaterial({ map: mbTex, roughness: 0.85, emissiveMap: mbTex, emissive: '#ffffff', emissiveIntensity: 0.18 });
      emissiveMats.push({ mat: mbMat, day: 0.14, night: 0.42, flicker: 0.02, phase: rng() * 6 });
      const b1 = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.82), mbMat);
      b1.position.set(mx, 0.52, mz);
      b1.rotation.set(0, Math.PI / 2, 0);
      b1.rotation.x = 0.0;
      b1.rotateX(-0.2);
      group.add(b1);
      const b1Back = b1.clone(); b1Back.position.x = mx - 0.16; b1Back.rotation.y = -Math.PI / 2; b1Back.rotateX(-0.2); group.add(b1Back);
      addBox(0.05, 0.05, 0.72, mx - 0.08, 0.9, mz, matTimberLight);
    }
    // 湿地面倒影条
    streaks.push(addStreak(root, new THREE.Color(sh.streakColor), 1.5, 5.2, -8.65, 0.147, cx + 1.2, sh.streakOp));
  }

  // 书局：门口木箱上的一摞书 + 一把立着的透明伞
  {
    const bz = -32.6, bx = WALL_X + 0.78;
    addBox(0.52, 0.34, 0.46, bx, 0.17, bz, matWoodWarm);
    const bookCols = ['#d8603e', '#3f7a8a', '#e9c56a', '#7a5a9a', '#efe3c8', '#4f6fae'];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.MeshStandardMaterial({ color: bookCols[i], roughness: 0.85, emissive: '#22160e', emissiveIntensity: 0.2 });
      addBox(0.3 + (i % 2) * 0.04, 0.055, 0.38 - (i % 3) * 0.03, bx + (i % 2) * 0.02, 0.37 + i * 0.058, bz + (i % 2) * 0.03, m, [0, (i - 2) * 0.14, 0]);
    }
  }
  /* ---------- 4.2 花店门口的花桶 / 盆栽 ---------- */
  {
    const pots = [
      [-61.9, WALL_X + 0.55, 0.62, '#e8799d'], [-61.4, WALL_X + 0.95, 0.46, '#ffd76a'], [-57.3, WALL_X + 0.62, 0.56, '#ff9fbe'], [-56.8, WALL_X + 1.02, 0.42, '#fff0f0'],
    ];
    const leafMat = new THREE.MeshStandardMaterial({ color: '#3f7a4c', roughness: 0.85, emissive: '#102216', emissiveIntensity: 0.3 });
    for (const [pz, px, s, col] of pots) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * s, 0.11 * s, 0.26 * s, 10), new THREE.MeshStandardMaterial({ color: '#9a5a3c', roughness: 0.9 }));
      pot.position.set(px, 0.14 + 0.13 * s, pz);
      group.add(pot);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 10, 8), leafMat);
      bush.position.set(px, 0.36 + 0.2 * s, pz);
      group.add(bush);
      const fMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, emissive: col, emissiveIntensity: 0.22 });
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + pz;
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.065 * s, 8, 6), fMat);
        f.position.set(px + Math.cos(a) * 0.19 * s, 0.42 + 0.27 * s + Math.sin(k * 1.7) * 0.05, pz + Math.sin(a) * 0.19 * s);
        group.add(f);
      }
    }
  }
  /* ---------- 4.3 关东煮蒸汽 ---------- */
  {
    const puffTex = makePuffTexture();
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0, depthWrite: false, color: '#fff3e0' });
      const sp = new THREE.Sprite(mat);
      sp.position.set(WALL_X + 0.55 + (i % 2) * 0.2, 2.2, -6.6 + i * 0.42);
      sp.scale.set(0.8, 0.8, 1);
      group.add(sp);
      steamItems.push({ sprite: sp, mat, phase: i * 0.37 + rng() * 0.2, x: WALL_X + 0.52 + (i % 2) * 0.22, z: -6.55 + i * 0.4, rate: 0.16 + rng() * 0.05 });
    }
  }
  /* ---------- 4.4 屋檐下的一排纸灯笼 ---------- */
  {
    const lz = [16.4, 1.9, -12.4, -19.2, -25.0, -38.6, -45.0, -50.0, -66.5, -76.2, -90.5];
    for (let i = 0; i < lz.length; i++) {
      const z = lz[i];
      const px = WALL_X + 0.62, topY = 3.34;
      addRod(new THREE.Vector3(WALL_X + 0.08, topY + 0.1, z), new THREE.Vector3(px, topY + 0.1, z), 0.018, matDarkMetal);
      const pivot = new THREE.Group();
      pivot.position.set(px, topY + 0.08, z);
      const red = i % 3 === 0;
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.2, 0.14), toneMapped: false, fog: false });
      colorMats.push({ mat, dim: new THREE.Color(0.2, 0.16, 0.14), bright: red ? new THREE.Color(2.0, 0.62, 0.34) : new THREE.Color(2.0, 1.0, 0.5), flicker: 0.05, phase: rng() * 6 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 9), mat);
      body.scale.set(1, 1.3, 1);
      body.position.y = -0.23;
      pivot.add(body);
      const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.04, 8), matDarkMetal);
      capT.position.y = -0.06; pivot.add(capT);
      const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.04, 8), matDarkMetal);
      capB.position.y = -0.4; pivot.add(capB);
      const tas = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.13, 5), new THREE.MeshBasicMaterial({ color: '#b8402a' }));
      tas.position.y = -0.49; pivot.add(tas);
      group.add(pivot);
      swayItems.push({ obj: pivot, kind: 'lantern', phase: i * 1.37 });
      addGlowSprite(red ? '#ff7a4a' : '#ffb055', px, topY - 0.14, z, 1.0, 1.0, 0.28);
    }
  }
  /* ---------- 4.5 跨街小暖灯串（左侧屋檐 → 右侧路灯 / 树干） ---------- */
  {
    const bulbGeo = new THREE.SphereGeometry(0.055, 8, 6);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false, fog: false });
    colorMats.push({ mat: bulbMat, dim: new THREE.Color(0.25, 0.22, 0.18), bright: new THREE.Color(2.1, 1.5, 0.82), flicker: 0.08, phase: 1.7 });
    const strands = [
      { a: new THREE.Vector3(WALL_X + 0.1, 4.25, 2.4), b: new THREE.Vector3(1.9, 4.5, -2.6), sag: 0.55, n: 15 },
      { a: new THREE.Vector3(WALL_X + 0.1, 4.2, -34.2), b: new THREE.Vector3(1.9, 4.4, -38.8), sag: 0.5, n: 14 },
    ];
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 40);
    bulbs.frustumCulled = false;
    const m4 = new THREE.Matrix4();
    let bi = 0;
    for (const st of strands) {
      const cablePts = [];
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const p = new THREE.Vector3().lerpVectors(st.a, st.b, u);
        p.y -= Math.sin(u * Math.PI) * st.sag;
        cablePts.push(p);
      }
      const cable = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(cablePts),
        new THREE.LineBasicMaterial({ color: '#161b24', transparent: true, opacity: 0.9 }),
      );
      group.add(cable);
      for (let i = 1; i <= st.n; i++) {
        const u = i / (st.n + 1);
        const p = new THREE.Vector3().lerpVectors(st.a, st.b, u);
        p.y -= Math.sin(u * Math.PI) * st.sag + 0.07;
        m4.makeTranslation(p.x, p.y, p.z);
        bulbs.setMatrixAt(bi++, m4);
      }
    }
    bulbs.count = bi;
    bulbs.instanceMatrix.needsUpdate = true;
    group.add(bulbs);
  }

  function update(dt, t, rn) {
    // 橱窗 / 菜单牌发光
    for (const e of emissiveMats) {
      const fl = 1 + (e.flicker || 0) * Math.sin(t * 1.9 + e.phase) * Math.sin(t * 0.53 + e.phase * 2.0);
      e.mat.emissiveIntensity = lerp(e.day, e.night, rn) * fl;
    }
    // 霓虹招牌 / 纸灯笼 / 灯串颜色亮度
    for (const c of colorMats) {
      const fl = 1 + (c.flicker || 0) * Math.sin(t * 2.3 + c.phase) * Math.sin(t * 0.71 + c.phase * 1.7);
      c.mat.color.copy(c.dim).lerp(c.bright, rn);
      c.mat.color.multiplyScalar(fl);
    }
    // 灯笼与遮帘轻摆
    for (const s of swayItems) {
      if (s.kind === 'lantern') {
        s.obj.rotation.z = Math.sin(t * 1.1 + s.phase) * 0.085 * (0.4 + 0.6 * rn);
        s.obj.rotation.x = Math.sin(t * 0.83 + s.phase * 1.7) * 0.06;
      } else if (s.kind === 'noren') {
        s.obj.position.x = s.baseX + Math.sin(t * 1.4 + s.phase) * 0.02 + Math.sin(t * 2.7 + s.phase) * 0.008;
        s.obj.rotation.z = 0.03 * Math.sin(t * 1.2 + s.phase);
      } else if (s.kind === 'sign') {
        s.obj.rotation.z = Math.sin(t * 0.7 + s.phase) * 0.012;
      }
    }
    // 关东煮热气
    for (const st of steamItems) {
      const cyc = ((t * st.rate + st.phase) % 1 + 1) % 1;
      st.sprite.position.set(st.x + Math.sin(t * 0.9 + st.phase * 4) * 0.16 + cyc * 0.18, 1.95 + cyc * 1.5, st.z + Math.cos(t * 0.7 + st.phase * 3) * 0.12);
      const sc = 0.55 + cyc * 1.35;
      st.sprite.scale.set(sc, sc, 1);
      st.mat.opacity = Math.sin(Math.min(1, cyc * 1.3) * Math.PI) * 0.3 * rn;
    }
  }

  return {
    group,
    update,
    info: () => {
      let winGlow = 0;
      for (const e of emissiveMats) winGlow += e.mat.emissiveIntensity;
      winGlow /= Math.max(1, emissiveMats.length);
      let signBright = 0;
      for (const c of colorMats) signBright += c.mat.color.r;
      signBright /= Math.max(1, colorMats.length);
      return {
        shops: shops.map((s) => s.id),
        lanterns: 11 + shops.length * 2,
        windows: emissiveMats.length,
        signs: colorMats.length,
        steam: steamItems.length,
        winGlow: Math.round(winGlow * 1000) / 1000,
        signBright: Math.round(signBright * 1000) / 1000,
      };
    },
  };
}
