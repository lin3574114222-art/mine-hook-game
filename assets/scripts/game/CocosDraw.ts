/**
 * Cocos Creator 3.8 矢量绘制层：只依赖 cc.Graphics，不依赖任何美术资源（包体 0 图片）。
 * 造型与 Web 预览保持一致，均取自 core/Shapes 与 core/config。
 */
import { Color, Graphics } from 'cc';
import { MINERAL_DEFS, RULES } from '../core/config';
import { shapeForType, transformPoint, starPoints, type Point } from '../core/Shapes';
import { createRng } from '../core/rng';
import { getButtons, getMenuLayout, getPopupLayout } from '../core/UiLayout';
import type { GameCore } from '../core/GameCore';
import type { Layout, Mineral, UiButton } from '../core/types';

export const CREAM = '#f7ecd7';

export function hex(color: string, alpha = 1): Color {
  const h = color.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return new Color(r, g, b, Math.round(Math.max(0, Math.min(1, alpha)) * 255));
}

export function fillRR(g: Graphics, cx: number, cy: number, w: number, h: number, r: number, color: Color): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.fillColor = color;
  g.roundRect(cx - w / 2, cy - h / 2, w, h, rad);
  g.fill();
}

export function strokeRR(
  g: Graphics,
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  color: Color,
  lineWidth: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.strokeColor = color;
  g.lineWidth = lineWidth;
  g.roundRect(cx - w / 2, cy - h / 2, w, h, rad);
  g.stroke();
}

export function fillRectC(g: Graphics, cx: number, cy: number, w: number, h: number, color: Color): void {
  g.fillColor = color;
  g.rect(cx - w / 2, cy - h / 2, w, h);
  g.fill();
}

export function fillCircle(g: Graphics, x: number, y: number, r: number, color: Color): void {
  g.fillColor = color;
  g.circle(x, y, r);
  g.fill();
}

export function strokeCircle(g: Graphics, x: number, y: number, r: number, color: Color, lineWidth: number): void {
  g.strokeColor = color;
  g.lineWidth = lineWidth;
  g.circle(x, y, r);
  g.stroke();
}

export function fillPoly(g: Graphics, pts: Point[] | [number, number][], color: Color): void {
  if (pts.length < 3) return;
  g.fillColor = color;
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.close();
  g.fill();
}

export function strokePath(
  g: Graphics,
  pts: readonly (readonly [number, number])[],
  color: Color,
  lineWidth: number,
  closed = false,
): void {
  if (pts.length < 2) return;
  g.strokeColor = color;
  g.lineWidth = lineWidth;
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  if (closed) g.close();
  g.stroke();
}

export function drawSparkle(g: Graphics, x: number, y: number, size: number, color: Color): void {
  const k = size * 0.22;
  fillPoly(
    g,
    [
      [x, y + size],
      [x + k, y + k],
      [x + size, y],
      [x + k, y - k],
      [x, y - size],
      [x - k, y - k],
      [x - size, y],
      [x - k, y + k],
    ],
    color,
  );
}

// ---------------------------------------------------------------- 静态背景

export function drawBackground(g: Graphics, layout: Layout): void {
  g.clear();
  const w = layout.width;
  const h = layout.height;
  const s = layout.scale;
  const top = h / 2;
  const bottom = -h / 2;
  const gy = layout.groundY;

  // 夜空
  fillRectC(g, 0, (top + gy) / 2, w, top - gy, hex('#111423'));
  fillRectC(g, 0, gy + 42 * s, w, 84 * s, hex('#231f31'));
  fillRectC(g, 0, gy + 16 * s, w, 32 * s, hex('#2a2233'));

  const rng = createRng(20261224);
  for (let i = 0; i < 42; i++) {
    const x = (rng() - 0.5) * w;
    const y = gy + 20 * s + rng() * (top - gy - 30 * s);
    fillCircle(g, x, y, 0.8 + rng() * 1.6, hex('#ffecdc', 0.06 + rng() * 0.16));
  }

  // 地下色带
  const stops: [number, string][] = [
    [gy, '#5a3d2d'],
    [gy - 180 * s, '#442d25'],
    [gy - 380 * s, '#2e1d1f'],
    [gy - 600 * s, '#1d1319'],
    [bottom, '#120c12'],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const yTop = stops[i][0];
    const yBot = Math.max(bottom, stops[i + 1][0]);
    fillRectC(g, 0, (yTop + yBot) / 2, w, yTop - yBot, hex(stops[i][1]));
  }

  // 地层波浪带（半透明黑叠加）
  const bands = [
    { d: 128, amp: 18, a: 0.16 },
    { d: 286, amp: 24, a: 0.18 },
    { d: 464, amp: 20, a: 0.2 },
    { d: 676, amp: 26, a: 0.24 },
  ];
  for (const b of bands) {
    const y0 = gy - b.d * s;
    const pts: [number, number][] = [[-w / 2 - 2, bottom]];
    for (let x = -w / 2; x <= w / 2 + 12; x += 24 * s) {
      const u = x / s;
      const yy = y0 + Math.sin(u * 0.011 + b.d) * b.amp * s + Math.cos(u * 0.023 + b.d * 0.3) * 5 * s;
      pts.push([x, yy]);
    }
    pts.push([w / 2 + 2, bottom]);
    fillPoly(g, pts, new Color(0, 0, 0, Math.round(b.a * 255)));
  }

  // 土中颗粒
  for (let i = 0; i < 120; i++) {
    const x = (rng() - 0.5) * w;
    const y = bottom + 10 * s + rng() * (gy - bottom - 10 * s);
    const r = (0.8 + rng() * 2.4) * s;
    const light = rng() < 0.5;
    fillCircle(g, x, y, r, light ? hex('#ffdcb4', 0.04 + rng() * 0.07) : hex('#000000', 0.1 + rng() * 0.12));
  }

  // 地表边缘
  fillRectC(g, 0, gy - 2 * s, w, 12 * s, hex('#3b2a22'));
  fillRectC(g, 0, gy + 4 * s, w, 2 * s, hex('#dcb48a', 0.22));

  drawGantry(g, layout);
}

function drawGantry(g: Graphics, layout: Layout): void {
  const s = layout.scale;
  const gy = layout.groundY;
  const pivotY = layout.pivotY;

  // 矿洞口
  fillRR(g, 0, pivotY + 18 * s, 96 * s, 100 * s, 14 * s, hex('#140d11'));
  fillRR(g, 0, pivotY + 8 * s, 76 * s, 66 * s, 10 * s, hex('#080508'));

  // 立柱
  for (const dir of [-1, 1]) {
    const px = dir * 64 * s;
    fillRR(g, px, gy + 12 * s, 14 * s, 56 * s, 4 * s, hex('#6b4a32'));
    strokeRR(g, px, gy + 12 * s, 14 * s, 56 * s, 4 * s, hex('#35211a'), 2 * s);
    fillRectC(g, px - 3 * s, gy + 12 * s, 3 * s, 46 * s, hex('#dcb48a', 0.18));
    // 斜撑
    strokePath(
      g,
      [
        [px, gy + 32 * s],
        [dir * 32 * s, gy - 4 * s],
      ],
      hex('#513523'),
      8 * s,
    );
  }
  // 横梁
  fillRR(g, 0, gy + 42 * s, 172 * s, 17 * s, 5 * s, hex('#7a5538'));
  strokeRR(g, 0, gy + 42 * s, 172 * s, 17 * s, 5 * s, hex('#35211a'), 2 * s);
  fillRectC(g, 0, gy + 48 * s, 158 * s, 3 * s, hex('#ffe1b4', 0.18));
  // 铆钉
  for (const dir of [-1, 1]) {
    fillCircle(g, dir * 70 * s, gy + 42 * s, 2.3 * s, hex('#d8b477'));
  }

  // 滑轮
  fillCircle(g, 0, pivotY, 19 * s, hex('#2f3140'));
  strokeCircle(g, 0, pivotY, 19 * s, hex('#11121b'), 2.5 * s);
  fillCircle(g, 0, pivotY, 13 * s, hex('#4d5163'));
  fillCircle(g, 0, pivotY, 4.5 * s, hex('#f2c14e'));

  // 右侧小灯与暖光
  const lx = 92 * s;
  const ly = gy + 22 * s;
  fillCircle(g, lx, ly, 96 * s, hex('#ffc85a', 0.06));
  fillCircle(g, lx, ly, 62 * s, hex('#ffc85a', 0.08));
  fillCircle(g, lx, ly, 34 * s, hex('#ffd66b', 0.12));
  strokePath(
    g,
    [
      [lx, gy + 46 * s],
      [lx, ly + 12 * s],
    ],
    hex('#3a2a22'),
    2 * s,
  );
  fillRR(g, lx, ly, 16 * s, 22 * s, 5 * s, hex('#ffd66b'));
  strokeRR(g, lx, ly, 16 * s, 22 * s, 5 * s, hex('#4a2f1e'), 2 * s);
  fillCircle(g, lx, ly + 1 * s, 5 * s, hex('#fff3c4'));

  drawMiner(g, -174 * s, gy + 1 * s, s * 0.84);
}

function drawMiner(g: Graphics, fx: number, fy: number, sc: number): void {
  const X = (x: number): number => fx + x * sc;
  const Y = (y: number): number => fy + y * sc;
  const L = (v: number): number => v * sc;

  // 影子
  g.fillColor = hex('#000000', 0.35);
  g.ellipse(fx, fy - 3 * sc, L(28), L(7));
  g.fill();

  // 腿与靴子
  fillRR(g, X(-8), Y(-14), L(10), L(20), L(4), hex('#2c4166'));
  fillRR(g, X(8), Y(-14), L(10), L(20), L(4), hex('#2c4166'));
  fillRR(g, X(-8.5), Y(-3), L(15), L(8), L(3), hex('#4a2f1e'));
  fillRR(g, X(8.5), Y(-3), L(15), L(8), L(3), hex('#4a2f1e'));

  // 工装
  fillRR(g, X(0), Y(-32), L(36), L(36), L(10), hex('#3f6ea8'));
  fillRectC(g, X(0), Y(-29), L(14), L(11), hex('#ffffff', 0.14));
  strokePath(
    g,
    [
      [X(-10), Y(-48)],
      [X(-8), Y(-36)],
    ],
    hex('#2c4166'),
    L(3),
  );
  strokePath(
    g,
    [
      [X(10), Y(-48)],
      [X(8), Y(-36)],
    ],
    hex('#2c4166'),
    L(3),
  );

  // 手臂
  strokePath(
    g,
    [
      [X(-15), Y(-44)],
      [X(-29), Y(-30)],
    ],
    hex('#b8583c'),
    L(8),
  );
  strokePath(
    g,
    [
      [X(-29), Y(-30)],
      [X(-38), Y(-24)],
    ],
    hex('#f3c48f'),
    L(7),
  );
  strokePath(
    g,
    [
      [X(15), Y(-44)],
      [X(25), Y(-30)],
      [X(24), Y(-20)],
    ],
    hex('#b8583c'),
    L(8),
  );
  // 拉杆
  strokePath(
    g,
    [
      [X(-42), Y(-26)],
      [X(-28), Y(-2)],
    ],
    hex('#8a6544'),
    L(4),
  );

  // 安全帽（先画整圆帽体，再画脸部覆盖下半部分，避免半圆弧方向差异）
  fillCircle(g, X(0), Y(-66), L(18), hex('#ffc93c'));
  fillPoly(
    g,
    [
      [X(-11), Y(-72)],
      [X(-4), Y(-82)],
      [X(4), Y(-82)],
      [X(11), Y(-72)],
    ],
    hex('#ffe07a', 0.55),
  );
  // 脸
  fillCircle(g, X(0), Y(-58), L(13.5), hex('#f3c48f'));
  fillCircle(g, X(-9), Y(-56), L(3), hex('#ff785a', 0.32));
  fillCircle(g, X(9), Y(-56), L(3), hex('#ff785a', 0.32));
  fillCircle(g, X(-5.5), Y(-60.5), L(1.9), hex('#3a2515'));
  fillCircle(g, X(5.5), Y(-60.5), L(1.9), hex('#3a2515'));
  // 微笑
  g.strokeColor = hex('#7a4a2a');
  g.lineWidth = L(1.8);
  g.moveTo(X(-4), Y(-55.5));
  g.quadraticCurveTo(X(0), Y(-52), X(4), Y(-55.5));
  g.stroke();
  // 帽檐与矿灯
  fillRR(g, X(0), Y(-68), L(44), L(7), L(3), hex('#f0ad24'));
  fillRR(g, X(0), Y(-76), L(12), L(11), L(5.5), hex('#fff6c9'));
  strokeCircle(g, X(0), Y(-76), L(5.5), hex('#8a5a10'), L(2));
  fillCircle(g, X(0), Y(-76), L(26), hex('#ffeeaa', 0.14));
  fillCircle(g, X(0), Y(-76), L(14), hex('#ffeeaa', 0.22));
}

// ---------------------------------------------------------------- 矿石与抓钩

export function drawMineral(g: Graphics, m: Mineral, time: number, ox?: number, oy?: number): void {
  const def = MINERAL_DEFS[m.type];
  const shape = shapeForType(m.type);
  const x = ox ?? m.x;
  const y = oy ?? m.y;
  const r = m.radius;

  // 落影
  g.fillColor = new Color(0, 0, 0, 80);
  g.ellipse(x + 4 * r * 0.08, y - r * 0.62, r * 0.94, r * 0.42);
  g.fill();

  // 珍贵矿石柔光
  if (m.type === 'goldSmall' || m.type === 'goldLarge' || m.type === 'diamond' || m.type === 'bag') {
    const pulse = 0.42 + 0.3 * Math.sin(time * 2 + m.seed * 0.01);
    const glow = m.type === 'diamond' ? '#78ebfa' : m.type === 'bag' ? '#aa78ff' : '#ffcd5a';
    fillCircle(g, x, y, r * 1.9, hex(glow, 0.1 + 0.06 * pulse));
    fillCircle(g, x, y, r * 1.35, hex(glow, 0.12 + 0.06 * pulse));
  }

  const outline = shape.outline.map((p) => transformPoint(p, x, y, r, m.rot));
  fillPoly(g, outline, hex(def.color));
  // 下半部暗面
  const dark = outline.map(([px, py]) => [px, py - r * 0.05] as [number, number]);
  fillPoly(g, dark, hex(def.colorLo, 0.22));
  strokePath(g, outline, hex(def.colorLo), Math.max(2, r * 0.075), true);

  if (shape.facets) {
    const facetColors = [0.34, 0.24, 0.36, 0.42];
    const facetTint = ['#ffffff', '#003c46', '#003c46', '#001e28'];
    shape.facets.forEach((facet, i) => {
      fillPoly(
        g,
        facet.map((p) => transformPoint(p, x, y, r, m.rot)),
        hex(facetTint[i % 4], facetColors[i % 4]),
      );
    });
  }
  if (shape.highlight) {
    fillPoly(
      g,
      shape.highlight.map((p) => transformPoint(p, x, y, r, m.rot)),
      new Color(255, 255, 255, 86),
    );
  }
  if (shape.cracks) {
    for (const crack of shape.cracks) {
      strokePath(
        g,
        crack.map((p) => transformPoint(p, x, y, r, m.rot)),
        new Color(20, 12, 8, 115),
        Math.max(1.5, r * 0.055),
      );
    }
  }
  if (m.type === 'bag') {
    fillRR(g, x, y + r * 0.58, r * 0.74, r * 0.16, r * 0.06, hex('#f2c94c'));
    strokeRR(g, x, y + r * 0.58, r * 0.74, r * 0.16, r * 0.06, hex('#7a5510'), Math.max(1.5, r * 0.05));
    fillCircle(g, x, y + r * 0.78, r * 0.14, hex('#f7d774'));
  }

  // 闪烁
  if (m.type !== 'stone' && m.type !== 'rock') {
    const tw = Math.pow(0.5 + 0.5 * Math.sin(time * 2.6 + m.seed * 0.013), 3);
    if (tw > 0.05) {
      drawSparkle(g, x - r * 0.34, y + r * 0.36, r * 0.34 * (0.5 + 0.6 * tw), new Color(255, 255, 255, Math.round((0.45 + 0.45 * tw) * 255)));
    }
  }
}

export function drawHook(g: Graphics, core: GameCore, time: number): void {
  g.clear();
  const hook = core.hook;
  const layout = core.layout;
  const s = layout.scale;
  const tip = hook.tip;
  const px = layout.pivotX;
  const py = layout.pivotY;

  if (hook.attached) {
    drawMineral(g, hook.attached, time, tip.x, tip.y);
  }

  // 绳子（随钩爪放大略加粗）
  const hk = RULES.hookVisualScale;
  const dark = hex('#2a1c16');
  g.strokeColor = dark;
  g.lineWidth = 5.3 * hk * s;
  g.moveTo(px, py);
  g.lineTo(tip.x, tip.y);
  g.stroke();
  g.strokeColor = hex('#e8d2a8');
  g.lineWidth = 2.9 * hk * s;
  g.moveTo(px, py);
  g.lineTo(tip.x, tip.y);
  g.stroke();

  // 抓钩局部坐标（u 向右，d 向下，随角度旋转，按 hookVisualScale 整体放大）
  const a = hook.angle;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const P = (u: number, d: number): [number, number] => [
    tip.x + (u * cos + d * sin) * hk * s,
    tip.y + (u * sin - d * cos) * hk * s,
  ];

  // 两片爪
  const prongL: [number, number][] = [
    P(-3, -2),
    P(-11, 1),
    P(-17, 8),
    P(-18, 16),
    P(-15, 23),
  ];
  const prongR: [number, number][] = [
    P(3, -2),
    P(11, 1),
    P(17, 8),
    P(18, 16),
    P(15, 23),
  ];
  for (const prong of [prongL, prongR]) {
    strokePath(g, prong, hex('#262a31'), 6.6 * hk * s);
    strokePath(g, prong, hex('#cfd6e0'), 3.2 * hk * s);
  }
  // 中心轴
  const hub = P(0, -5);
  fillCircle(g, hub[0], hub[1], 8.5 * hk * s, hex('#e2e7ee'));
  strokeCircle(g, hub[0], hub[1], 8.5 * hk * s, hex('#262a31'), 2.4 * hk * s);
  fillCircle(g, hub[0], hub[1], 3.4 * hk * s, hex('#8792a3'));
}

// ---------------------------------------------------------------- 按钮 / 进度条

export function drawButtonBg(g: Graphics, b: UiButton, s: number): void {
  const { x, y, w, h } = b.rect;
  if (b.kind === 'ghost') return;

  if (b.disabled) {
    fillRR(g, x, y, w, h, Math.min(28 * s, h / 2), hex('#ffffff', 0.07));
    return;
  }

  const depth = (b.kind === 'secondary' ? 4 : 6) * s;
  const r = Math.min(28 * s, h / 2);
  let main = '#f9b62b';
  let base = '#a85f08';
  let glossAlpha = 0.3;
  if (b.kind === 'reward') {
    main = '#2ad49a';
    base = '#0a6e4c';
  } else if (b.kind === 'secondary') {
    main = '#ffffff';
    base = '#000000';
    glossAlpha = 0.12;
  }

  if (b.kind === 'secondary') {
    fillRR(g, x, y - depth, w, h, r, hex(base, 0.35));
    fillRR(g, x, y, w, h, r, hex(main, 0.12));
    strokeRR(g, x, y, w, h, r, hex('#ffffff', 0.28), 1.5);
    fillRR(g, x, y + h * 0.2, w - 26 * s, h * 0.24, r * 0.7, hex('#ffffff', 0.08));
  } else {
    fillRR(g, x, y - depth, w, h, r, hex(base));
    fillRR(g, x, y, w, h, r, hex(main));
    fillRR(g, x, y + h * 0.2, w - 26 * s, h * 0.24, r * 0.7, hex('#ffffff', glossAlpha));
  }
}

export function drawProgressBar(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fillColor: Color,
): void {
  fillRR(g, x, y, w, h, h / 2, hex('#000000', 0.5));
  strokeRR(g, x, y, w, h, h / 2, hex('#ffffff', 0.12), 1.5);
  const k = Math.max(0, Math.min(1, ratio));
  if (k > 0.005) {
    const fw = Math.max(h, w * k);
    const fx = x - w / 2 + fw / 2;
    fillRR(g, fx, y, fw, h, h / 2, fillColor);
    fillRR(g, fx, y + h * 0.2, Math.max(0, fw - 8), h * 0.26, h * 0.15, hex('#ffffff', 0.3));
  }
}

// ---------------------------------------------------------------- HUD

export function drawHudGraphics(g: Graphics, layout: Layout, core: GameCore): void {
  g.clear();
  const s = layout.scale;
  const top = layout.height / 2;

  // 关卡胶囊
  fillRR(g, -layout.width / 2 + 92 * s, top - 58 * s, 128 * s, 48 * s, 24 * s, hex('#0c0a10', 0.6));
  strokeRR(g, -layout.width / 2 + 92 * s, top - 58 * s, 128 * s, 48 * s, 24 * s, hex('#ffffff', 0.14), 1.5);

  // 倒计时胶囊
  const low = core.timeLeft <= 10;
  const tx = layout.width / 2 - 82 * s;
  const ty = top - 58 * s;
  fillRR(g, tx, ty, 112 * s, 48 * s, 24 * s, low ? hex('#501014', 0.75) : hex('#0c0a10', 0.6));
  strokeRR(g, tx, ty, 112 * s, 48 * s, 24 * s, low ? hex('#ff7878', 0.6) : hex('#ffffff', 0.14), 1.5);
  // 小钟
  const cx = tx - 30 * s;
  const clockCol = low ? hex('#ff8a8a') : hex('#ffd45e');
  strokeCircle(g, cx, ty, 9 * s, clockCol, 2.4 * s);
  strokePath(
    g,
    [
      [cx, ty],
      [cx, ty + 5.5 * s],
    ],
    clockCol,
    2.4 * s,
  );
  strokePath(
    g,
    [
      [cx, ty],
      [cx + 4.5 * s, ty - 2.5 * s],
    ],
    clockCol,
    2.4 * s,
  );

  // 目标进度条
  drawProgressBar(g, 0, top - 162 * s, 452 * s, 12 * s, core.target > 0 ? core.score / core.target : 0, hex('#ffc94a'));

  // 加时按钮底
  if (core.phase === 'playing' && !core.bonusUsed) {
    const btn = getButtons(core, layout).find((b) => b.id === 'bonus_time');
    if (btn) drawButtonBg(g, btn, s);
  }
}

// ---------------------------------------------------------------- 菜单

export function drawMenuGraphics(g: Graphics, layout: Layout, core: GameCore, time: number): void {
  g.clear();
  const s = layout.scale;
  const w = layout.width;
  const h = layout.height;
  const top = h / 2;
  const bottom = -h / 2;

  // 整体压暗 + 顶部阶梯渐变遮罩（遮住矿工/木架，让标题清晰）
  fillRectC(g, 0, 0, w, h, hex('#07070e', 0.3));
  const scrimH = top - layout.groundY + 64 * s;
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const frac = 1 - i / steps; // 从顶到底逐层缩短
    const hh = scrimH * frac;
    fillRectC(g, 0, top - hh / 2, w, hh, hex('#07070e', 0.26));
  }
  // 底部压暗
  for (let i = 0; i < 4; i++) {
    const frac = 1 - i / 4;
    const hh = 360 * s * frac;
    fillRectC(g, 0, bottom + hh / 2, w, hh, hex('#07070e', 0.22));
  }

  const menu = getMenuLayout(layout);

  // 金币胶囊
  const cp = menu.coinPill;
  fillRR(g, cp.x, cp.y, cp.w, cp.h, cp.h / 2, hex('#0c0a10', 0.66));
  strokeRR(g, cp.x, cp.y, cp.w, cp.h, cp.h / 2, hex('#ffd66e', 0.3), 1.5);
  const coinX = cp.x - cp.w / 2 + 36 * s;
  fillCircle(g, coinX, cp.y, 15 * s, hex('#f6b428'));
  strokeCircle(g, coinX, cp.y, 15 * s, hex('#8a5510'), 2 * s);
  strokeCircle(g, coinX, cp.y, 9 * s, hex('#fff3c4', 0.6), 2 * s);

  // 标题两侧星光
  const tw = 0.55 + 0.45 * Math.sin(time * 2.2);
  drawSparkle(g, -205 * s, menu.titleY + 26 * s, 13 * s, hex('#fff0b4', 0.45 + 0.5 * tw));
  drawSparkle(g, 198 * s, menu.titleY + 40 * s, 10 * s, hex('#fff0b4', 0.9 - 0.5 * tw));

  // 开始按钮
  const btn = getButtons(core, layout).find((b) => b.id === 'play');
  if (btn) drawButtonBg(g, btn, s);
}

// ---------------------------------------------------------------- 弹窗

function drawStar(g: Graphics, x: number, y: number, r: number, filled: boolean): void {
  const pts = starPoints(x, y, r, r * 0.46);
  if (filled) {
    fillPoly(g, pts, hex('#ffd257'));
    strokePath(g, pts, hex('#9a5a0c'), 2.5, true);
    fillPoly(
      g,
      starPoints(x, y + r * 0.12, r * 0.55, r * 0.25),
      hex('#fff6bd', 0.55),
    );
  } else {
    fillPoly(g, pts, hex('#ffffff', 0.06));
    strokePath(g, pts, hex('#ffffff', 0.16), 2, true);
  }
}

export function drawPopupGraphics(g: Graphics, layout: Layout, core: GameCore): void {
  g.clear();
  const phase = core.phase;
  if (phase !== 'clear' && phase !== 'fail') return;
  const isClear = phase === 'clear';
  const s = layout.scale;
  const w = layout.width;
  const h = layout.height;
  const pl = getPopupLayout(isClear ? 'clear' : 'fail', layout);
  const panel = pl.panel;

  // 遮罩
  fillRectC(g, 0, 0, w, h, hex('#07050b', 0.64));

  // 卡片阴影 + 卡片
  fillRR(g, panel.x, panel.y - 14 * s, panel.w, panel.h, 30 * s, hex('#000000', 0.35));
  fillRR(g, panel.x, panel.y, panel.w, panel.h, 30 * s, hex('#261b23'));
  fillRR(g, panel.x, panel.y + panel.h / 2 - 46 * s, panel.w - 16 * s, 92 * s, 26 * s, hex('#33252e', 0.55));
  strokeRR(g, panel.x, panel.y, panel.w, panel.h, 30 * s, hex('#ffd278', 0.38), 2.5);
  fillRectC(g, panel.x, panel.y + panel.h / 2 - 4 * s, panel.w - 12 * s, 3 * s, hex('#ffffff', 0.08));

  if (isClear) {
    for (let i = 0; i < 3; i++) {
      drawStar(g, (i - 1) * 74 * s, pl.starsY, 30 * s, i < core.stars);
    }
  } else {
    drawProgressBar(
      g,
      0,
      pl.barY,
      400 * s,
      10 * s,
      core.target > 0 ? core.score / core.target : 0,
      hex('#ffb07a'),
    );
  }

  // 按钮背景
  for (const b of getButtons(core, layout)) {
    drawButtonBg(g, b, s);
  }
}

/** 供 GameRoot 生成标签时取统一颜色 */
export const COLORS = {
  cream: hex(CREAM),
  gold: hex('#ffe08a'),
  goldSoft: hex('#ffd45e'),
  darkText: hex('#3a2200'),
  rewardText: hex('#043322'),
  muted: hex(CREAM, 0.72),
  dim: hex('#ffffff', 0.38),
  mint: hex('#7df2c0'),
};

