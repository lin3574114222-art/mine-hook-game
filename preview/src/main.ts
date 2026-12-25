/**
 * Web 可玩预览（仅用于本地验证手感 / 展示，不参与微信打包）。
 * 玩法、布局、广告触发策略全部复用 assets/scripts/core 下的同一套逻辑。
 */
import { GameCore } from '../../assets/scripts/core/GameCore';
import { computeLayout } from '../../assets/scripts/core/layout';
import { getButtons, hitButton, getMenuLayout, getPopupLayout } from '../../assets/scripts/core/UiLayout';
import {
  GAME_TITLE,
  GAME_SUBTITLE,
  MINERAL_DEFS,
  RULES,
  SAVE_KEY,
  DESIGN_WIDTH,
  DESIGN_HEIGHT,
} from '../../assets/scripts/core/config';
import { shapeForType, transformPoint, starPoints } from '../../assets/scripts/core/Shapes';
import { createRng } from '../../assets/scripts/core/rng';
import { Synth } from '../../assets/scripts/core/Synth';
import type {
  ButtonId,
  Layout,
  Mineral,
  RewardPlacement,
  SaveData,
  Services,
  UiButton,
} from '../../assets/scripts/core/types';

const W = DESIGN_WIDTH;
const H = DESIGN_HEIGHT;
const CX = W / 2;
const CY = H / 2;
const DPR = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
const NUM_FONT = '"Arial Rounded MT Bold","DIN Alternate","PingFang SC",sans-serif';
const CREAM = '#f7ecd7';
const GOLD = '#ffd45e';

const sx = (x: number): number => CX + x;
const sy = (y: number): number => CY - y;

interface FloatText {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  size: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'circle' | 'rect';
  rot: number;
  vr: number;
}

interface AdState {
  kind: 'rewarded' | 'interstitial';
  placement?: RewardPlacement;
  start: number;
  duration: number;
  resolve: (ok: boolean) => void;
  closeRect?: { x: number; y: number; w: number; h: number };
  abandonRect?: { x: number; y: number; w: number; h: number };
}

// ---------------------------------------------------------------- 基础设施

const canvas = document.getElementById('game') as HTMLCanvasElement;
canvas.width = Math.round(W * DPR);
canvas.height = Math.round(H * DPR);
const g = canvas.getContext('2d')!;

const layout: Layout = computeLayout(W, H);
const s = layout.scale;

const synth = new Synth(typeof AudioContext !== 'undefined' ? new AudioContext() : null);

function loadSave(): Partial<SaveData> | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? (JSON.parse(raw) as Partial<SaveData>) : null;
  } catch {
    return null;
  }
}

let ad: AdState | null = null;
const nowSec = (): number => performance.now() / 1000;

const services: Services = {
  rewarded(placement) {
    return new Promise<boolean>((resolve) => {
      ad = { kind: 'rewarded', placement, start: nowSec(), duration: 2.2, resolve };
    });
  },
  interstitial() {
    return new Promise<void>((resolve) => {
      ad = { kind: 'interstitial', start: nowSec(), duration: 1.5, resolve: () => resolve() };
    });
  },
  save(data) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      /* ignore */
    }
  },
  haptic(kind) {
    try {
      navigator.vibrate?.(kind === 'medium' ? 18 : 8);
    } catch {
      /* ignore */
    }
  },
};

const core = new GameCore({ services, layout, saved: loadSave() });
(window as any).__miner = { core, layout };

let time = 0;
let popupT = 1;
let scorePulse = 0;
let shake = 0;
let currentButtons: UiButton[] = [];
const particles: Particle[] = [];
const floats: FloatText[] = [];

const bgCanvas = buildBackground();

const motes = (() => {
  const rng = createRng(777);
  const f = layout.field;
  return Array.from({ length: 16 }, () => ({
    x: -W / 2 + 30 + rng() * (W - 60),
    y0: f.minY + rng() * (f.maxY - f.minY),
    r: 1 + rng() * 1.6,
    phase: rng() * 6.28,
    speed: 6 + rng() * 10,
    a: 0.08 + rng() * 0.14,
  }));
})();

// ---------------------------------------------------------------- 绘图工具

function rrPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, r: number): void {
  const x = sx(cx - w / 2);
  const y = sy(cy + h / 2);
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function polyPath(ctx: CanvasRenderingContext2D, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i === 0) ctx.moveTo(sx(x), sy(y));
    else ctx.lineTo(sx(x), sy(y));
  }
  ctx.closePath();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(sx(x), sy(y), rx, ry, 0, 0, Math.PI * 2);
  ctx.closePath();
}

interface LabelOpts {
  weight?: number | string;
  align?: CanvasTextAlign;
  font?: string;
  stroke?: string;
  strokeWidth?: number;
  alpha?: number;
  shadow?: boolean;
}

function label(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  size: number,
  color: string,
  opts: LabelOpts = {},
): void {
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.font = `${opts.weight ?? 600} ${size}px ${opts.font ?? FONT}`;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  if (opts.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
  }
  if (opts.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = opts.strokeWidth ?? 6;
    ctx.strokeStyle = opts.stroke;
    ctx.strokeText(str, sx(x), sy(y));
  }
  ctx.fillStyle = color;
  ctx.fillText(str, sx(x), sy(y));
  ctx.restore();
}

interface TextPart {
  text: string;
  size: number;
  color: string;
  weight?: number | string;
  font?: string;
}

function mixedLabel(ctx: CanvasRenderingContext2D, parts: TextPart[], cx: number, y: number, shadow = false): void {
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const widths = parts.map((p) => {
    ctx.font = `${p.weight ?? 800} ${p.size}px ${p.font ?? FONT}`;
    return ctx.measureText(p.text).width;
  });
  const total = widths.reduce((a, b) => a + b, 0);
  let x = sx(cx) - total / 2;
  parts.forEach((p, i) => {
    ctx.font = `${p.weight ?? 800} ${p.size}px ${p.font ?? FONT}`;
    if (shadow) {
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, x, sy(y));
    x += widths[i];
  });
  ctx.restore();
}

function formatInt(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

// ---------------------------------------------------------------- 静态背景

function buildBackground(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(W * DPR);
  c.height = Math.round(H * DPR);
  const bg = c.getContext('2d')!;
  bg.scale(DPR, DPR);

  const gy = sy(layout.groundY);
  const rng = createRng(20261224);

  // 夜空 / 洞顶
  let grad = bg.createLinearGradient(0, 0, 0, gy);
  grad.addColorStop(0, '#0d1220');
  grad.addColorStop(0.55, '#171a2c');
  grad.addColorStop(1, '#2b2231');
  bg.fillStyle = grad;
  bg.fillRect(0, 0, W, H);

  // 顶部微光颗粒
  for (let i = 0; i < 46; i++) {
    const x = rng() * W;
    const y = rng() * gy * 0.88;
    bg.fillStyle = `rgba(255,236,200,${0.05 + rng() * 0.15})`;
    bg.beginPath();
    bg.arc(x, y, 0.6 + rng() * 1.5, 0, Math.PI * 2);
    bg.fill();
  }

  // 地下渐变（沿起伏地表裁剪）
  const groundPath = new Path2D();
  groundPath.moveTo(0, H);
  groundPath.lineTo(0, gy + 2);
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const x = (W * i) / steps;
    const off = Math.sin(i * 0.9) * 2.5 + Math.sin(i * 2.3 + 1) * 1.5;
    groundPath.lineTo(x, gy + off);
  }
  groundPath.lineTo(W, H);
  groundPath.closePath();

  grad = bg.createLinearGradient(0, gy, 0, H);
  grad.addColorStop(0, '#5a3d2d');
  grad.addColorStop(0.18, '#442e25');
  grad.addColorStop(0.5, '#2c1c1e');
  grad.addColorStop(0.8, '#1c1218');
  grad.addColorStop(1, '#120c12');
  bg.fillStyle = grad;
  bg.fill(groundPath);

  bg.save();
  bg.clip(groundPath);

  // 地层波浪带
  const bands = [
    { d: 128, amp: 18, col: 'rgba(0,0,0,0.12)' },
    { d: 286, amp: 24, col: 'rgba(0,0,0,0.15)' },
    { d: 464, amp: 20, col: 'rgba(0,0,0,0.17)' },
    { d: 676, amp: 26, col: 'rgba(0,0,0,0.19)' },
  ];
  for (const b of bands) {
    const y0 = gy + b.d * s;
    bg.beginPath();
    bg.moveTo(0, H);
    bg.lineTo(0, y0);
    for (let x = 0; x <= W; x += 24) {
      bg.lineTo(x, y0 + Math.sin(x * 0.011 + b.d) * b.amp * s + Math.cos(x * 0.023 + b.d * 0.3) * 5);
    }
    bg.lineTo(W, H);
    bg.closePath();
    bg.fillStyle = b.col;
    bg.fill();
    // 层带顶部细线
    bg.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const yy = y0 + Math.sin(x * 0.011 + b.d) * b.amp * s + Math.cos(x * 0.023 + b.d * 0.3) * 5;
      if (x === 0) bg.moveTo(x, yy);
      else bg.lineTo(x, yy);
    }
    bg.strokeStyle = 'rgba(255,220,170,.055)';
    bg.lineWidth = 1.5;
    bg.stroke();
  }

  // 埋在土里的深色石块剪影
  for (let i = 0; i < 8; i++) {
    const cx = rng() * W;
    const cy = gy + 90 + rng() * (H - gy - 110);
    const rr = 22 + rng() * 38;
    bg.beginPath();
    bg.ellipse(cx, cy, rr * 1.35, rr * 0.7, rng() * 0.6 - 0.3, 0, Math.PI * 2);
    bg.fillStyle = 'rgba(0,0,0,.1)';
    bg.fill();
  }

  // 颗粒纹理
  for (let i = 0; i < 150; i++) {
    const x = rng() * W;
    const y = gy + 16 + rng() * (H - gy - 16);
    const r = 0.8 + rng() * 2.6;
    bg.fillStyle = rng() < 0.55 ? `rgba(255,220,180,${0.03 + rng() * 0.06})` : `rgba(0,0,0,${0.1 + rng() * 0.12})`;
    bg.beginPath();
    bg.ellipse(x, y, r * 1.4, r, rng() * 3, 0, Math.PI * 2);
    bg.fill();
  }
  bg.restore();

  // 地表边缘
  bg.fillStyle = '#3b2a22';
  bg.fillRect(0, gy - 8, W, 12);
  bg.fillStyle = 'rgba(255,220,170,.16)';
  bg.fillRect(0, gy - 8, W, 2);

  drawGantry(bg);

  // 暗角
  const vg = bg.createRadialGradient(W / 2, H * 0.55, H * 0.24, W / 2, H * 0.55, H * 0.82);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,.44)');
  bg.fillStyle = vg;
  bg.fillRect(0, 0, W, H);

  // 顶部 HUD 压暗
  const tg = bg.createLinearGradient(0, 0, 0, 210);
  tg.addColorStop(0, 'rgba(6,8,14,.7)');
  tg.addColorStop(1, 'rgba(6,8,14,0)');
  bg.fillStyle = tg;
  bg.fillRect(0, 0, W, 210);

  return c;
}

function drawGantry(bg: CanvasRenderingContext2D): void {
  const gy = sy(layout.groundY);
  const py = sy(layout.pivotY);

  // 矿洞口（暗井）
  bg.save();
  rrPath(bg, 0, layout.pivotY + 18 * s, 96 * s, layout.groundY - layout.pivotY + 26 * s, 14 * s);
  const shaft = bg.createLinearGradient(0, gy, 0, py + 20);
  shaft.addColorStop(0, '#1c1217');
  shaft.addColorStop(1, '#09060b');
  bg.fillStyle = shaft;
  bg.fill();
  bg.restore();

  // 木架：两根立柱 + 横梁
  const postW = 14 * s;
  const postTop = sy(layout.groundY + 38 * s);
  const postH = gy - postTop + 14 * s;
  for (const dir of [-1, 1]) {
    const px = sx(dir * 64 * s);
    bg.fillStyle = '#6b4a32';
    bg.strokeStyle = '#35211a';
    bg.lineWidth = 2 * s;
    bg.beginPath();
    bg.roundRect(px - postW / 2, postTop, postW, postH, 4 * s);
    bg.fill();
    bg.stroke();
    bg.fillStyle = 'rgba(255,220,170,.14)';
    bg.fillRect(px - postW / 2 + 3 * s, postTop + 3 * s, 3 * s, postH - 6 * s);
  }
  // 斜撑
  bg.strokeStyle = '#513523';
  bg.lineWidth = 8 * s;
  bg.lineCap = 'round';
  for (const dir of [-1, 1]) {
    bg.beginPath();
    bg.moveTo(sx(dir * 64 * s), postTop + 4 * s);
    bg.lineTo(sx(dir * 34 * s), gy - 2 * s);
    bg.stroke();
  }
  // 横梁
  bg.fillStyle = '#7a5538';
  bg.strokeStyle = '#35211a';
  bg.lineWidth = 2 * s;
  bg.beginPath();
  bg.roundRect(sx(-86 * s), postTop - 8 * s, 172 * s, 17 * s, 5 * s);
  bg.fill();
  bg.stroke();
  bg.fillStyle = 'rgba(255,225,180,.16)';
  bg.fillRect(sx(-80 * s), postTop - 5 * s, 160 * s, 3 * s);
  // 铆钉
  for (const dir of [-1, 1]) {
    bg.fillStyle = '#d8b477';
    bg.beginPath();
    bg.arc(sx(dir * 70 * s), postTop + 0.5 * s, 2.2 * s, 0, Math.PI * 2);
    bg.fill();
  }

  // 滑轮
  bg.fillStyle = '#2f3140';
  bg.strokeStyle = '#15161f';
  bg.lineWidth = 2.5 * s;
  bg.beginPath();
  bg.arc(sx(0), py, 19 * s, 0, Math.PI * 2);
  bg.fill();
  bg.stroke();
  bg.fillStyle = '#4d5163';
  bg.beginPath();
  bg.arc(sx(0), py, 13 * s, 0, Math.PI * 2);
  bg.fill();
  bg.fillStyle = '#f2c14e';
  bg.beginPath();
  bg.arc(sx(0), py, 4.5 * s, 0, Math.PI * 2);
  bg.fill();
  // 滑轮高光
  bg.strokeStyle = 'rgba(255,255,255,.22)';
  bg.lineWidth = 2 * s;
  bg.beginPath();
  bg.arc(sx(0), py, 15.5 * s, Math.PI * 1.05, Math.PI * 1.6);
  bg.stroke();

  // 右侧小灯
  const lx = sx(92 * s);
  const ly = sy(layout.groundY + 22 * s);
  const glow = bg.createRadialGradient(lx, ly, 2, lx, ly, 96 * s);
  glow.addColorStop(0, 'rgba(255,214,110,.34)');
  glow.addColorStop(0.45, 'rgba(255,190,80,.10)');
  glow.addColorStop(1, 'rgba(255,190,80,0)');
  bg.fillStyle = glow;
  bg.beginPath();
  bg.arc(lx, ly, 96 * s, 0, Math.PI * 2);
  bg.fill();
  bg.strokeStyle = '#3a2a22';
  bg.lineWidth = 2 * s;
  bg.beginPath();
  bg.moveTo(lx, sy(layout.groundY + 46 * s));
  bg.lineTo(lx, ly - 12 * s);
  bg.stroke();
  bg.fillStyle = '#ffd66b';
  bg.strokeStyle = '#4a2f1e';
  bg.lineWidth = 2 * s;
  bg.beginPath();
  bg.roundRect(lx - 8 * s, ly - 12 * s, 16 * s, 22 * s, 5 * s);
  bg.fill();
  bg.stroke();
  bg.fillStyle = '#fff3c4';
  bg.beginPath();
  bg.ellipse(lx, ly - 1 * s, 4 * s, 6 * s, 0, 0, Math.PI * 2);
  bg.fill();

  // 矿工
  drawMiner(bg, sx(-174 * s), gy + 1, s * 0.84);
}

function drawMiner(bg: CanvasRenderingContext2D, fx: number, fy: number, sc: number): void {
  bg.save();
  bg.translate(fx, fy);
  bg.scale(sc, sc);

  // 影子
  bg.fillStyle = 'rgba(0,0,0,.35)';
  bg.beginPath();
  bg.ellipse(0, -3, 28, 7, 0, 0, Math.PI * 2);
  bg.fill();

  // 腿
  bg.fillStyle = '#2c4166';
  bg.beginPath();
  bg.roundRect(-13, -24, 10, 20, 4);
  bg.roundRect(3, -24, 10, 20, 4);
  bg.fill();
  // 靴子
  bg.fillStyle = '#4a2f1e';
  bg.beginPath();
  bg.roundRect(-16, -7, 15, 8, 3);
  bg.roundRect(1, -7, 15, 8, 3);
  bg.fill();

  // 背带工装裤
  const bodyGrad = bg.createLinearGradient(0, -50, 0, -16);
  bodyGrad.addColorStop(0, '#4a7fb8');
  bodyGrad.addColorStop(1, '#2f5c92');
  bg.fillStyle = bodyGrad;
  bg.beginPath();
  bg.roundRect(-18, -50, 36, 36, 10);
  bg.fill();
  // 背带
  bg.strokeStyle = '#2c4166';
  bg.lineWidth = 3;
  bg.beginPath();
  bg.moveTo(-10, -48);
  bg.lineTo(-8, -36);
  bg.moveTo(10, -48);
  bg.lineTo(8, -36);
  bg.stroke();
  // 口袋
  bg.fillStyle = 'rgba(255,255,255,.14)';
  bg.beginPath();
  bg.roundRect(-7, -34, 14, 11, 3);
  bg.fill();

  // 左臂（扶着拉杆）
  bg.strokeStyle = '#b8583c';
  bg.lineWidth = 8;
  bg.lineCap = 'round';
  bg.beginPath();
  bg.moveTo(-15, -44);
  bg.lineTo(-29, -30);
  bg.stroke();
  bg.strokeStyle = '#f3c48f';
  bg.lineWidth = 7;
  bg.beginPath();
  bg.moveTo(-29, -30);
  bg.lineTo(-38, -24);
  bg.stroke();
  // 拉杆
  bg.strokeStyle = '#8a6544';
  bg.lineWidth = 4;
  bg.beginPath();
  bg.moveTo(-42, -26);
  bg.lineTo(-28, -2);
  bg.stroke();

  // 右臂
  bg.strokeStyle = '#b8583c';
  bg.lineWidth = 8;
  bg.beginPath();
  bg.moveTo(15, -44);
  bg.lineTo(25, -30);
  bg.stroke();
  bg.strokeStyle = '#f3c48f';
  bg.lineWidth = 7;
  bg.beginPath();
  bg.moveTo(25, -30);
  bg.lineTo(24, -20);
  bg.stroke();

  // 头
  bg.fillStyle = '#f3c48f';
  bg.beginPath();
  bg.arc(0, -61, 15, 0, Math.PI * 2);
  bg.fill();
  // 腮红
  bg.fillStyle = 'rgba(255,120,90,.32)';
  bg.beginPath();
  bg.arc(-9, -57, 3, 0, Math.PI * 2);
  bg.arc(9, -57, 3, 0, Math.PI * 2);
  bg.fill();
  // 眼睛与表情
  bg.fillStyle = '#3a2515';
  bg.beginPath();
  bg.arc(-5.5, -62, 1.9, 0, Math.PI * 2);
  bg.arc(5.5, -62, 1.9, 0, Math.PI * 2);
  bg.fill();
  bg.strokeStyle = '#7a4a2a';
  bg.lineWidth = 1.8;
  bg.beginPath();
  bg.arc(0, -57, 5, 0.25 * Math.PI, 0.75 * Math.PI);
  bg.stroke();

  // 安全帽
  bg.fillStyle = '#ffc93c';
  bg.beginPath();
  bg.arc(0, -67, 18, Math.PI, 0);
  bg.closePath();
  bg.fill();
  bg.fillStyle = '#f0ad24';
  bg.beginPath();
  bg.roundRect(-22, -70, 44, 7, 3);
  bg.fill();
  bg.fillStyle = 'rgba(255,255,255,.28)';
  bg.beginPath();
  bg.ellipse(-6, -78, 7, 3, -0.4, 0, Math.PI * 2);
  bg.fill();
  // 矿灯
  bg.fillStyle = '#fff6c9';
  bg.strokeStyle = '#8a5a10';
  bg.lineWidth = 2;
  bg.beginPath();
  bg.arc(0, -76, 5.5, 0, Math.PI * 2);
  bg.fill();
  bg.stroke();
  const lamp = bg.createRadialGradient(0, -76, 2, 0, -76, 38);
  lamp.addColorStop(0, 'rgba(255,238,170,.4)');
  lamp.addColorStop(1, 'rgba(255,238,170,0)');
  bg.fillStyle = lamp;
  bg.beginPath();
  bg.arc(0, -76, 38, 0, Math.PI * 2);
  bg.fill();

  bg.restore();
}

// ---------------------------------------------------------------- 矿石 / 抓钩

function drawMineral(ctx: CanvasRenderingContext2D, m: Mineral, ox?: number, oy?: number): void {
  const def = MINERAL_DEFS[m.type];
  const shape = shapeForType(m.type);
  const x = ox ?? m.x;
  const y = oy ?? m.y;
  const r = m.radius;

  ctx.save();

  // 落影
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ellipse(ctx, x + 4 * s, y - r * 0.62, r * 0.95, r * 0.42);
  ctx.fill();

  // 珍贵矿物的柔光
  if (m.type === 'diamond' || m.type === 'goldLarge' || m.type === 'goldSmall' || m.type === 'bag') {
    const pulse = 0.55 + 0.45 * Math.sin(time * 2 + m.seed * 0.01);
    const glowCol = m.type === 'diamond' ? '120,235,250' : m.type === 'bag' ? '170,120,255' : '255,205,90';
    const gl = ctx.createRadialGradient(sx(x), sy(y), r * 0.3, sx(x), sy(y), r * 2.1);
    gl.addColorStop(0, `rgba(${glowCol},${0.2 + 0.1 * pulse})`);
    gl.addColorStop(1, `rgba(${glowCol},0)`);
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(sx(x), sy(y), r * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  const outline = shape.outline.map((p) => transformPoint(p, x, y, r, m.rot));

  // 主体渐变
  polyPath(ctx, outline);
  const grad = ctx.createLinearGradient(0, sy(y + r), 0, sy(y - r));
  grad.addColorStop(0, def.colorHi);
  grad.addColorStop(0.42, def.color);
  grad.addColorStop(1, def.colorLo);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, r * 0.075);
  ctx.strokeStyle = def.colorLo;
  ctx.stroke();

  // 切面
  if (shape.facets) {
    const facetColors = ['rgba(255,255,255,.34)', 'rgba(0,60,70,.24)', 'rgba(0,60,70,.36)', 'rgba(0,30,40,.42)'];
    shape.facets.forEach((facet, i) => {
      const pts = facet.map((p) => transformPoint(p, x, y, r, m.rot));
      polyPath(ctx, pts);
      ctx.fillStyle = facetColors[i % facetColors.length];
      ctx.fill();
    });
  }

  // 高光面
  if (shape.highlight) {
    const pts = shape.highlight.map((p) => transformPoint(p, x, y, r, m.rot));
    polyPath(ctx, pts);
    ctx.fillStyle = 'rgba(255,255,255,.34)';
    ctx.fill();
  }

  // 裂纹
  if (shape.cracks) {
    ctx.strokeStyle = 'rgba(20,12,8,.45)';
    ctx.lineWidth = Math.max(1.5, r * 0.055);
    ctx.lineCap = 'round';
    for (const crack of shape.cracks) {
      ctx.beginPath();
      crack.forEach((p, i) => {
        const [px, py] = transformPoint(p, x, y, r, m.rot);
        if (i === 0) ctx.moveTo(sx(px), sy(py));
        else ctx.lineTo(sx(px), sy(py));
      });
      ctx.stroke();
    }
  }

  // 神秘袋：束口与问号
  if (m.type === 'bag') {
    ctx.fillStyle = '#f2c94c';
    ctx.strokeStyle = '#7a5510';
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    rrPath(ctx, x, y + r * 0.58, r * 0.74, r * 0.16, r * 0.06);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f7d774';
    ctx.beginPath();
    ctx.arc(sx(x), sy(y + r * 0.78), r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    label(ctx, '?', x, y - r * 0.1, r * 1.05, '#f8ecff', { weight: 900, shadow: true });
  }

  // 闪烁星光
  if (m.type !== 'stone' && m.type !== 'rock') {
    const tw = Math.pow(0.5 + 0.5 * Math.sin(time * 2.6 + m.seed * 0.013), 3);
    if (tw > 0.05) {
      const hx = x - r * 0.34 + Math.cos(m.seed) * r * 0.1;
      const hy = y + r * 0.36 + Math.sin(m.seed) * r * 0.08;
      drawSparkle(ctx, hx, hy, r * 0.34 * (0.6 + 0.6 * tw), `rgba(255,255,255,${0.5 + 0.45 * tw})`);
    }
  }

  ctx.restore();
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  const k = size * 0.22;
  ctx.moveTo(sx(x), sy(y + size));
  ctx.quadraticCurveTo(sx(x + k), sy(y + k), sx(x + size), sy(y));
  ctx.quadraticCurveTo(sx(x + k), sy(y - k), sx(x), sy(y - size));
  ctx.quadraticCurveTo(sx(x - k), sy(y - k), sx(x - size), sy(y));
  ctx.quadraticCurveTo(sx(x - k), sy(y + k), sx(x), sy(y + size));
  ctx.fill();
  ctx.restore();
}

function drawHook(ctx: CanvasRenderingContext2D): void {
  const hook = core.hook;
  const tip = hook.tip;
  const pivot = { x: layout.pivotX, y: layout.pivotY };

  // 抓到的矿石挂在钩头
  if (hook.attached) {
    drawMineral(ctx, hook.attached, tip.x, tip.y);
  }

  // 绳子（先画深色描边再画亮色）
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx(pivot.x), sy(pivot.y));
  ctx.lineTo(sx(tip.x), sy(tip.y));
  ctx.strokeStyle = '#2a1c16';
  ctx.lineWidth = 5.3 * RULES.hookVisualScale * s;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx(pivot.x), sy(pivot.y));
  ctx.lineTo(sx(tip.x), sy(tip.y));
  ctx.strokeStyle = '#e8d2a8';
  ctx.lineWidth = 2.9 * RULES.hookVisualScale * s;
  ctx.stroke();
  ctx.restore();

  // 抓钩（局部坐标：原点在钩头，y 向下；按 hookVisualScale 整体放大）
  ctx.save();
  ctx.translate(sx(tip.x), sy(tip.y));
  ctx.rotate(-hook.angle);
  ctx.scale(RULES.hookVisualScale * s, RULES.hookVisualScale * s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 钩爪
  ctx.strokeStyle = '#262a31';
  ctx.lineWidth = 6.6;
  ctx.beginPath();
  ctx.moveTo(-3, -2);
  ctx.quadraticCurveTo(-20, 6, -15, 23);
  ctx.moveTo(3, -2);
  ctx.quadraticCurveTo(20, 6, 15, 23);
  ctx.stroke();
  ctx.strokeStyle = '#cfd6e0';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-3, -2);
  ctx.quadraticCurveTo(-20, 6, -15, 23);
  ctx.moveTo(3, -2);
  ctx.quadraticCurveTo(20, 6, 15, 23);
  ctx.stroke();

  // 中心轴
  ctx.fillStyle = '#e2e7ee';
  ctx.strokeStyle = '#262a31';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, -5, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#8792a3';
  ctx.beginPath();
  ctx.arc(0, -5, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- 粒子与飘字

function spawnDust(m: Mineral): void {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 30 + Math.random() * 80;
    particles.push({
      x: m.x,
      y: m.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      g: -160,
      life: 0.35 + Math.random() * 0.2,
      maxLife: 0.55,
      size: 2 + Math.random() * 3,
      color: 'rgba(210,190,165,.8)',
      shape: 'circle',
      rot: 0,
      vr: 0,
    });
  }
}

function spawnSparks(x: number, y: number, colors: string[], count: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.PI * (0.15 + 0.7 * Math.random());
    const sp = 90 + Math.random() * 220;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp + 40,
      g: -420,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
      size: 2.5 + Math.random() * 3.5,
      color: colors[Math.floor(Math.random() * colors.length)],
      shape: 'circle',
      rot: 0,
      vr: 0,
    });
  }
}

function spawnConfetti(): void {
  const colors = ['#ffd45e', '#ff8a5c', '#5cf0b8', '#7fe3f0', '#f7ecd7'];
  for (let i = 0; i < 56; i++) {
    particles.push({
      x: -W / 2 + Math.random() * W,
      y: H / 2 - 20 - Math.random() * 80,
      vx: (Math.random() - 0.5) * 220,
      vy: -40 - Math.random() * 160,
      g: -300,
      life: 1.5 + Math.random() * 0.8,
      maxLife: 2.3,
      size: 6 + Math.random() * 6,
      color: colors[i % colors.length],
      shape: 'rect',
      rot: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 12,
    });
  }
}

function addFloat(text: string, x: number, y: number, color: string, size: number): void {
  floats.push({ x, y, vy: 78, life: 1.05, maxLife: 1.05, text, color, size });
}

function updateFx(dt: number): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    f.life -= dt;
    if (f.life <= 0) {
      floats.splice(i, 1);
      continue;
    }
    f.y += f.vy * dt;
    f.vy *= 1 - 1.6 * dt;
  }
}

function drawFx(): void {
  // 粒子
  for (const p of particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    g.save();
    g.globalAlpha = p.shape === 'rect' ? Math.min(1, a * 1.6) : a;
    if (p.shape === 'rect') {
      g.translate(sx(p.x), sy(p.y));
      g.rotate(p.rot);
      g.fillStyle = p.color;
      g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
    } else {
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(sx(p.x), sy(p.y), p.size, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  // 飘字
  for (const f of floats) {
    const t = clamp(f.life / f.maxLife, 0, 1);
    label(g, f.text, f.x, f.y, f.size, f.color, {
      weight: 900,
      alpha: Math.min(1, t * 1.6),
      stroke: 'rgba(40,22,4,.85)',
      strokeWidth: 6,
      shadow: true,
    });
  }
}

// ---------------------------------------------------------------- 通用按钮 / 进度条

function drawButtons(buttons: UiButton[]): void {
  for (const b of buttons) {
    const { x, y, w, h } = b.rect;
    if (b.kind === 'ghost') {
      label(g, b.label, x, y, 26 * s, b.disabled ? 'rgba(255,255,255,.3)' : 'rgba(247,236,215,.78)', {
        weight: 600,
      });
      continue;
    }
    if (b.disabled) {
      rrPath(g, x, y, w, h, Math.min(28 * s, h / 2));
      g.fillStyle = 'rgba(255,255,255,.07)';
      g.fill();
      label(g, b.label, x, y, 30 * s, 'rgba(255,255,255,.38)', { weight: 700 });
      continue;
    }

    const depth = b.kind === 'secondary' ? 4 * s : 6 * s;
    let top: string;
    let bottom: string;
    let base: string;
    let textColor: string;
    let stroke = '';
    if (b.kind === 'primary') {
      top = '#ffe084';
      bottom = '#f7a91d';
      base = '#a85f08';
      textColor = '#3a2200';
    } else if (b.kind === 'reward') {
      top = '#5cf0b8';
      bottom = '#12b57f';
      base = '#0a6e4c';
      textColor = '#043322';
    } else {
      top = 'rgba(255,255,255,.17)';
      bottom = 'rgba(255,255,255,.08)';
      base = 'rgba(0,0,0,.35)';
      textColor = CREAM;
      stroke = 'rgba(255,255,255,.28)';
    }
    const r = Math.min(28 * s, h / 2);

    // 底部厚度
    rrPath(g, x, y - depth, w, h, r);
    g.fillStyle = base;
    g.fill();

    // 主体
    const grad = g.createLinearGradient(0, sy(y + h / 2), 0, sy(y - h / 2));
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    rrPath(g, x, y, w, h, r);
    g.fillStyle = grad;
    g.fill();
    if (stroke) {
      g.lineWidth = 1.5;
      g.strokeStyle = stroke;
      g.stroke();
    }

    // 顶部高光
    rrPath(g, x, y + h * 0.2, w - 26 * s, h * 0.24, r * 0.7);
    g.fillStyle = 'rgba(255,255,255,.2)';
    g.fill();

    const fs = b.sublabel ? 36 * s : 30 * s;
    const ty = b.sublabel ? y + 12 * s : y + 1 * s;
    const txt = (b.kind === 'reward' ? '▶ ' : '') + b.label;
    label(g, txt, x, ty, fs, textColor, { weight: 800 });
    if (b.sublabel) {
      label(g, b.sublabel, x, y - 25 * s, 20 * s, 'rgba(58,34,0,.7)', { weight: 700 });
    }
  }
}

function drawProgress(x: number, y: number, w: number, h: number, ratio: number, fillTop = '#ffe07a', fillBot = '#f5a623'): void {
  rrPath(g, x, y, w, h, h / 2);
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255,255,255,.12)';
  g.stroke();

  const k = clamp(ratio, 0, 1);
  if (k > 0.001) {
    const fw = Math.max(h, w * k);
    const fx = x - w / 2 + fw / 2;
    rrPath(g, fx, y, fw, h, h / 2);
    const fg = g.createLinearGradient(0, sy(y + h / 2), 0, sy(y - h / 2));
    fg.addColorStop(0, fillTop);
    fg.addColorStop(1, fillBot);
    g.fillStyle = fg;
    g.fill();
    // 高光
    rrPath(g, fx, y + h * 0.2, Math.max(0, fw - 8), h * 0.26, h * 0.15);
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.fill();
  }
}

// ---------------------------------------------------------------- HUD

function drawHud(): void {
  const top = layout.height / 2;
  const bottom = -layout.height / 2;

  // 关卡胶囊
  rrPath(g, -W / 2 + 92 * s, top - 58 * s, 128 * s, 48 * s, 24 * s);
  g.fillStyle = 'rgba(12,10,16,.58)';
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255,255,255,.14)';
  g.stroke();
  label(g, `第 ${core.level} 关`, -W / 2 + 92 * s, top - 57 * s, 24 * s, CREAM, { weight: 700 });

  // 倒计时胶囊
  const low = core.timeLeft <= 10;
  const pulse = low ? 1 + 0.06 * Math.sin(time * 10) : 1;
  const tx = W / 2 - 82 * s;
  const ty = top - 58 * s;
  g.save();
  g.translate(sx(tx), sy(ty));
  g.scale(pulse, pulse);
  g.translate(-sx(tx), -sy(ty));
  rrPath(g, tx, ty, 112 * s, 48 * s, 24 * s);
  g.fillStyle = low ? 'rgba(80,16,20,.72)' : 'rgba(12,10,16,.58)';
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = low ? 'rgba(255,120,120,.55)' : 'rgba(255,255,255,.14)';
  g.stroke();
  // 小时钟图标
  const cxi = tx - 30 * s;
  g.strokeStyle = low ? '#ff8a8a' : GOLD;
  g.lineWidth = 2.4 * s;
  g.beginPath();
  g.arc(sx(cxi), sy(ty), 9 * s, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(sx(cxi), sy(ty));
  g.lineTo(sx(cxi), sy(ty + 5.5 * s));
  g.moveTo(sx(cxi), sy(ty));
  g.lineTo(sx(cxi + 4.5 * s), sy(ty - 2.5 * s));
  g.stroke();
  label(g, `${Math.ceil(core.timeLeft)}s`, tx + 13 * s, ty, 27 * s, low ? '#ff8a8a' : CREAM, {
    weight: 800,
    font: NUM_FONT,
  });
  g.restore();

  // 得分
  const scoreY = top - 122 * s;
  const pulseK = 1 + 0.18 * scorePulse;
  g.save();
  g.translate(sx(0), sy(scoreY));
  g.scale(pulseK, pulseK);
  g.translate(-sx(0), -sy(scoreY));
  mixedLabel(
    g,
    [
      { text: `${core.score}`, size: 50 * s, color: scorePulse > 0.1 ? '#fff1b8' : '#ffe08a', font: NUM_FONT },
      { text: `  /  ${core.target}`, size: 30 * s, color: 'rgba(247,236,215,.72)', font: NUM_FONT, weight: 700 },
    ],
    0,
    scoreY,
    true,
  );
  g.restore();

  // 目标进度条
  drawProgress(0, top - 162 * s, 452 * s, 12 * s, core.target > 0 ? core.score / core.target : 0);

  // 新关卡提示
  if (core.phase === 'playing' && core.level === 1 && core.shotsFired === 0) {
    const a = 0.55 + 0.25 * Math.sin(time * 3.2);
    label(g, '点击屏幕发射抓钩', 0, bottom + 72 * s, 25 * s, CREAM, { alpha: a, weight: 600 });
  }
}

function drawBannerPlaceholder(): void {
  if (core.phase === 'playing') return;
  const cy = -H / 2 + 57 * s;
  const w = W - 44 * s;
  const h = 86 * s;
  g.save();
  rrPath(g, 0, cy, w, h, 16 * s);
  g.fillStyle = 'rgba(255,255,255,.035)';
  g.fill();
  g.setLineDash([7, 7]);
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255,255,255,.14)';
  g.stroke();
  g.restore();
  label(g, 'Banner 广告位（游戏进行时隐藏）', 0, cy, 18 * s, 'rgba(255,255,255,.3)', { weight: 500 });
}

// ---------------------------------------------------------------- 菜单 / 弹窗

function drawMenu(): void {
  const menu = getMenuLayout(layout);
  const top = layout.height / 2;

  // 顶部与底部压暗，保证文字可读
  const scrimH = sy(layout.groundY) + 64 * s;
  let scrim = g.createLinearGradient(0, 0, 0, scrimH);
  scrim.addColorStop(0, 'rgba(7,7,14,.96)');
  scrim.addColorStop(0.76, 'rgba(7,7,14,.92)');
  scrim.addColorStop(1, 'rgba(7,7,14,0)');
  g.fillStyle = scrim;
  g.fillRect(0, 0, W, scrimH);
  scrim = g.createLinearGradient(0, H - 420 * s, 0, H);
  scrim.addColorStop(0, 'rgba(7,7,14,0)');
  scrim.addColorStop(1, 'rgba(7,7,14,.72)');
  g.fillStyle = scrim;
  g.fillRect(0, H - 420 * s, W, 420 * s);

  // 金币胶囊
  const cp = menu.coinPill;
  rrPath(g, cp.x, cp.y, cp.w, cp.h, cp.h / 2);
  g.fillStyle = 'rgba(12,10,16,.62)';
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255,214,110,.28)';
  g.stroke();
  // 金币图标
  const coinX = cp.x - cp.w / 2 + 36 * s;
  const cg = g.createLinearGradient(0, sy(cp.y + 16 * s), 0, sy(cp.y - 16 * s));
  cg.addColorStop(0, '#fff0a8');
  cg.addColorStop(1, '#e8981a');
  g.fillStyle = cg;
  g.beginPath();
  g.arc(sx(coinX), sy(cp.y), 15 * s, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#8a5510';
  g.lineWidth = 2 * s;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 2 * s;
  g.beginPath();
  g.arc(sx(coinX), sy(cp.y), 9 * s, 0, Math.PI * 2);
  g.stroke();
  // 金币数
  label(g, formatInt(core.totalCoins), cp.x + 16 * s, cp.y, 30 * s, '#ffe08a', {
    weight: 800,
    font: NUM_FONT,
    align: 'center',
  });

  // 标题
  g.save();
  g.font = `900 ${98 * s}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const tx = sx(0);
  const ty = sy(menu.titleY);
  g.shadowColor = 'rgba(0,0,0,.65)';
  g.shadowBlur = 22;
  g.shadowOffsetY = 10;
  g.lineWidth = 14 * s;
  g.strokeStyle = '#44230a';
  g.strokeText(GAME_TITLE, tx, ty);
  g.shadowColor = 'transparent';
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  const tg = g.createLinearGradient(0, ty - 58 * s, 0, ty + 58 * s);
  tg.addColorStop(0, '#fff6cf');
  tg.addColorStop(0.45, '#ffd45e');
  tg.addColorStop(1, '#ef8f1a');
  g.fillStyle = tg;
  g.fillText(GAME_TITLE, tx, ty);
  g.restore();

  // 标题两侧星光
  const tw = 0.55 + 0.45 * Math.sin(time * 2.2);
  drawSparkle(g, -205 * s, menu.titleY + 26 * s, 13 * s, `rgba(255,240,180,${0.45 + 0.5 * tw})`);
  drawSparkle(g, 198 * s, menu.titleY + 40 * s, 10 * s, `rgba(255,240,180,${0.9 - 0.5 * tw})`);

  // 副标题
  label(g, GAME_SUBTITLE, 0, menu.subtitleY, 26 * s, 'rgba(247,236,215,.82)', {
    weight: 600,
    shadow: true,
  });

  // 最高分
  label(g, `最高分  ${formatInt(core.bestScore)}`, 0, menu.bestY, 22 * s, 'rgba(247,236,215,.62)', {
    weight: 600,
  });

  drawButtons(getButtons(core, layout));
}

function drawCard(cx: number, cy: number, w: number, h: number, r: number): void {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 46;
  g.shadowOffsetY = 18;
  rrPath(g, cx, cy, w, h, r);
  const grad = g.createLinearGradient(0, sy(cy + h / 2), 0, sy(cy - h / 2));
  grad.addColorStop(0, '#35262e');
  grad.addColorStop(0.5, '#251a22');
  grad.addColorStop(1, '#181117');
  g.fillStyle = grad;
  g.fill();
  g.restore();

  g.save();
  rrPath(g, cx, cy, w, h, r);
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(255,210,120,.36)';
  g.stroke();
  rrPath(g, cx, cy + h / 2 - 3, w - 8, 3, 1.5);
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.fill();
  g.restore();
}

function drawStar(cx: number, cy: number, r: number, filled: boolean, k: number): void {
  if (k <= 0.001) return;
  const pts = starPoints(cx, cy, r * k, r * 0.46 * k);
  g.save();
  if (filled) {
    g.shadowColor = 'rgba(255,190,60,.75)';
    g.shadowBlur = 18 * k;
  }
  polyPath(g, pts);
  if (filled) {
    const grad = g.createLinearGradient(0, sy(cy + r * k), 0, sy(cy - r * k));
    grad.addColorStop(0, '#fff6bd');
    grad.addColorStop(0.5, '#ffd257');
    grad.addColorStop(1, '#f0931a');
    g.fillStyle = grad;
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = '#9a5a0c';
    g.stroke();
  } else {
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255,255,255,.16)';
    g.stroke();
  }
  g.restore();
}

function drawPopup(): void {
  const phase = core.phase;
  if (phase !== 'clear' && phase !== 'fail') return;
  const isClear = phase === 'clear';
  const pl = getPopupLayout(isClear ? 'clear' : 'fail', layout);
  const panel = pl.panel;
  const k = popupT >= 1 ? 1 : easeOutBack(clamp(popupT / 0.3, 0, 1));

  // 遮罩
  g.fillStyle = 'rgba(7,5,11,.64)';
  g.fillRect(0, 0, W, H);

  // 面板整体弹出
  g.save();
  const pcx = sx(panel.x);
  const pcy = sy(panel.y);
  g.translate(pcx, pcy);
  g.scale(k, k);
  g.translate(-pcx, -pcy);

  drawCard(panel.x, panel.y, panel.w, panel.h, 30 * s);

  if (isClear) {
    // 标题
    g.save();
    g.font = `900 ${60 * s}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const ty = sy(pl.titleY);
    g.lineWidth = 8 * s;
    g.lineJoin = 'round';
    g.strokeStyle = '#4a2508';
    g.strokeText('过关！', sx(0), ty);
    const tg = g.createLinearGradient(0, ty - 34 * s, 0, ty + 34 * s);
    tg.addColorStop(0, '#fff6cf');
    tg.addColorStop(0.5, '#ffd45e');
    tg.addColorStop(1, '#ee8f1a');
    g.fillStyle = tg;
    g.fillText('过关！', sx(0), ty);
    g.restore();

    // 星级
    for (let i = 0; i < 3; i++) {
      const order = [1, 0, 2][i]; // 中间那颗先弹
      const kk = easeOutBack(clamp((popupT - 0.12 - order * 0.1) / 0.28, 0, 1));
      const x = (i - 1) * 74 * s;
      drawStar(x, pl.starsY, 30 * s, i < core.stars, kk);
    }

    // 分数
    mixedLabel(
      g,
      [
        { text: `${core.score}`, size: 78 * s, color: '#ffe08a', font: NUM_FONT },
        { text: ' 分', size: 28 * s, color: 'rgba(247,236,215,.66)', weight: 700 },
      ],
      0,
      pl.scoreY,
      true,
    );

    label(g, `目标 ${core.target}  ·  时间奖励 +${core.timeBonus}`, 0, pl.sub1Y, 23 * s, 'rgba(247,236,215,.68)', {
      weight: 600,
    });
    const coinText = core.doubled
      ? `本关金币 +${formatInt(core.score)}（已双倍）`
      : `本关金币 +${formatInt(core.score)}`;
    label(g, coinText, 0, pl.sub2Y, 24 * s, core.doubled ? '#7df2c0' : '#ffd98a', { weight: 700 });
  } else {
    label(g, '差一点！', 0, pl.titleY, 56 * s, CREAM, { weight: 800, shadow: true });

    const gap = Math.max(0, core.target - core.score);
    mixedLabel(
      g,
      [
        { text: `${core.score}`, size: 66 * s, color: '#ffe08a', font: NUM_FONT },
        { text: ` / ${core.target}`, size: 34 * s, color: 'rgba(247,236,215,.72)', font: NUM_FONT, weight: 700 },
      ],
      0,
      pl.scoreY,
      true,
    );
    drawProgress(0, pl.barY, 400 * s, 10 * s, core.target > 0 ? core.score / core.target : 0, '#ffcf7a', '#ff8a5c');
    const tip = core.reviveUsed
      ? `还差 ${gap} 分，换个角度再试一次`
      : `还差 ${gap} 分，看视频续 10 秒再冲一次`;
    label(g, tip, 0, pl.sub1Y, 24 * s, 'rgba(247,236,215,.78)', { weight: 600 });
    label(g, `本局金币 +${formatInt(core.score)} 已入账`, 0, pl.sub2Y, 21 * s, 'rgba(247,236,215,.5)', {
      weight: 500,
    });
  }

  drawButtons(getButtons(core, layout));
  g.restore();
}

// ---------------------------------------------------------------- 模拟广告

function drawFakeButton(rect: { x: number; y: number; w: number; h: number }, text: string, kind: 'primary' | 'ghost'): void {
  if (kind === 'ghost') {
    label(g, text, rect.x, rect.y, 24 * s, 'rgba(247,236,215,.68)', { weight: 600 });
    return;
  }
  const { x, y, w, h } = rect;
  rrPath(g, x, y - 6 * s, w, h, h / 2);
  g.fillStyle = '#a85f08';
  g.fill();
  const grad = g.createLinearGradient(0, sy(y + h / 2), 0, sy(y - h / 2));
  grad.addColorStop(0, '#ffe084');
  grad.addColorStop(1, '#f7a91d');
  rrPath(g, x, y, w, h, h / 2);
  g.fillStyle = grad;
  g.fill();
  label(g, text, x, y, 32 * s, '#3a2200', { weight: 800 });
}

function drawAdOverlay(): void {
  if (!ad) return;
  const elapsed = nowSec() - ad.start;
  const remain = Math.max(0, ad.duration - elapsed);
  const ready = remain <= 0;

  g.fillStyle = 'rgba(0,0,0,.9)';
  g.fillRect(0, 0, W, H);

  const cardY = 40 * s;
  const cardW = 600 * s;
  const cardH = 880 * s;
  drawCard(0, cardY, cardW, cardH, 36 * s);

  // 模拟视频画面
  const vw = cardW - 64 * s;
  const vh = 460 * s;
  const vy = cardY + 42 * s;
  g.save();
  rrPath(g, 0, vy, vw, vh, 24 * s);
  g.clip();
  const vg = g.createLinearGradient(-vw / 2, sy(vy + vh / 2), vw / 2, sy(vy - vh / 2));
  vg.addColorStop(0, '#3a2a6e');
  vg.addColorStop(0.5, '#7a3a7e');
  vg.addColorStop(1, '#1d8f9c');
  g.fillStyle = vg;
  g.fillRect(sx(-vw / 2), sy(vy + vh / 2), vw, vh);
  // 流动光斑
  for (let i = 0; i < 4; i++) {
    const px = ((time * 0.35 + i * 0.27) % 1.3 - 0.15) * vw - vw / 2;
    g.fillStyle = `rgba(255,255,255,${0.05 + 0.03 * i})`;
    g.beginPath();
    g.arc(sx(px), sy(vy + Math.sin(time * 0.8 + i) * 70 * s), (70 + i * 32) * s, 0, Math.PI * 2);
    g.fill();
  }
  // 中心图形
  g.save();
  g.translate(sx(0), sy(vy));
  g.rotate(time * 0.25);
  const gem = starPoints(0, 0, 78 * s, 30 * s, 6);
  polyPath(
    g,
    gem.map((p) => [p[0], p[1]] as [number, number]),
  );
  g.fillStyle = 'rgba(255,255,255,.2)';
  g.fill();
  g.lineWidth = 3 * s;
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.stroke();
  g.restore();
  label(g, '广告素材占位', 0, vy - 100 * s, 24 * s, 'rgba(255,255,255,.7)', { weight: 600 });

  // AD 角标
  rrPath(g, -vw / 2 + 44 * s, vy + vh / 2 - 34 * s, 64 * s, 32 * s, 8 * s);
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.fill();
  label(g, 'AD', -vw / 2 + 44 * s, vy + vh / 2 - 34 * s, 18 * s, '#fff', { weight: 800, font: NUM_FONT });
  // 剩余时间
  rrPath(g, vw / 2 - 86 * s, vy + vh / 2 - 34 * s, 140 * s, 34 * s, 17 * s);
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.fill();
  label(
    g,
    ready ? (ad.kind === 'rewarded' ? '可领取奖励' : '即将继续游戏') : `剩余 ${remain.toFixed(1)}s`,
    vw / 2 - 86 * s,
    vy + vh / 2 - 34 * s,
    18 * s,
    '#fff',
    { weight: 700, font: NUM_FONT },
  );
  g.restore();

  const typeLabel = ad.kind === 'rewarded' ? '激励视频广告（预览模拟）' : '插屏广告（预览模拟）';
  label(g, typeLabel, 0, cardY + 352 * s, 30 * s, CREAM, { weight: 800 });

  const placeText: Record<string, string> = {
    bonus_time: '游戏中加时 +5 秒',
    revive: '失败续时 +10 秒',
    double_reward: '结算金币 ×2',
  };
  const sub =
    ad.kind === 'rewarded'
      ? placeText[ad.placement ?? ''] ?? ''
      : '每 2 关且间隔 ≥ 70 秒才会触发，不打断操作';
  label(g, sub, 0, cardY + 308 * s, 22 * s, 'rgba(247,236,215,.66)', { weight: 500 });

  // 说明
  label(g, '真实微信环境下会拉起微信原生广告组件', 0, cardY - 232 * s, 20 * s, 'rgba(247,236,215,.42)', {
    weight: 500,
  });

  if (ready && ad.kind === 'rewarded') {
    ad.closeRect = { x: 0, y: cardY - 305 * s, w: 440 * s, h: 90 * s };
    drawFakeButton(ad.closeRect, '关闭并领取奖励', 'primary');
    ad.abandonRect = { x: 0, y: cardY - 392 * s, w: 300 * s, h: 60 * s };
    drawFakeButton(ad.abandonRect, '放弃奖励，直接关闭', 'ghost');
  } else {
    ad.closeRect = undefined;
    ad.abandonRect = undefined;
  }
}

// ---------------------------------------------------------------- 事件与交互

function handleEvents(): void {
  const events = core.drainEvents();
  for (const ev of events) {
    switch (ev.type) {
      case 'shoot':
        synth.shoot();
        break;
      case 'hit':
        synth.hit();
        spawnDust(ev.mineral);
        break;
      case 'collect': {
        synth.collect(ev.value);
        scorePulse = 1;
        const color =
          ev.mineral.type === 'diamond'
            ? '#a8f5ff'
            : ev.mineral.type === 'bag'
              ? '#e0c2ff'
              : ev.value >= 100
                ? '#ffe08a'
                : '#fff1cf';
        addFloat(`+${ev.value}`, 0, layout.pivotY + 26 * s, color, ev.value >= 100 ? 46 * s : 36 * s);
        const cols =
          ev.mineral.type === 'diamond'
            ? ['#d6fdff', '#7fe3f0', '#ffffff']
            : ev.mineral.type === 'bag'
              ? ['#d9b8ff', '#f2c94c', '#ffffff']
              : ['#fff1b8', '#ffd45e', '#ffb347'];
        spawnSparks(0, layout.pivotY - 6 * s, cols, ev.value >= 100 ? 18 : 10);
        if (ev.value >= 100) shake = Math.max(shake, 5);
        break;
      }
      case 'bonus_time':
        synth.bonus();
        addFloat('+5秒', 0, layout.pivotY + 70 * s, '#7df2c0', 34 * s);
        break;
      case 'revive':
        synth.bonus();
        break;
      case 'double':
        synth.collect(200);
        addFloat(`+${core.score}`, 0, 200 * s, '#7df2c0', 42 * s);
        spawnSparks(0, 160 * s, ['#7df2c0', '#ffd45e', '#ffffff'], 20);
        break;
      case 'finish':
        popupT = 0;
        if (ev.cleared) {
          synth.win();
          spawnConfetti();
        } else {
          synth.fail();
        }
        break;
    }
  }
}

function logicalFromEvent(e: PointerEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const lx = ((e.clientX - rect.left) / rect.width) * W - CX;
  const ly = CY - ((e.clientY - rect.top) / rect.height) * H;
  return { x: lx, y: ly };
}

function inRect(r: { x: number; y: number; w: number; h: number } | undefined, x: number, y: number): boolean {
  if (!r) return false;
  return x >= r.x - r.w / 2 && x <= r.x + r.w / 2 && y >= r.y - r.h / 2 && y <= r.y + r.h / 2;
}

function onPointerDown(e: PointerEvent): void {
  e.preventDefault();
  synth.unlock();
  const p = logicalFromEvent(e);

  if (ad) {
    const ready = nowSec() - ad.start >= ad.duration;
    if (ready && ad.kind === 'rewarded') {
      if (inRect(ad.closeRect, p.x, p.y)) {
        const a = ad;
        ad = null;
        synth.click();
        a.resolve(true);
      } else if (inRect(ad.abandonRect, p.x, p.y)) {
        const a = ad;
        ad = null;
        synth.click();
        a.resolve(false);
      }
    }
    return;
  }

  const btn = hitButton(currentButtons, p.x, p.y);
  if (btn) {
    if (btn.disabled) return;
    synth.click();
    void onButton(btn.id);
    return;
  }

  if (core.phase === 'playing' && !core.busy) {
    core.shoot();
  }
}

async function onButton(id: ButtonId): Promise<void> {
  switch (id) {
    case 'play':
      core.startFromMenu();
      break;
    case 'bonus_time':
      await core.requestBonusTime();
      break;
    case 'revive':
      await core.requestRevive();
      break;
    case 'retry':
      core.retry();
      break;
    case 'double':
      await core.requestDoubleReward();
      break;
    case 'next':
      await core.nextLevel();
      break;
    case 'home':
      core.goHome();
      break;
  }
}

canvas.addEventListener('pointerdown', onPointerDown);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (ad) return;
    synth.unlock();
    if (core.phase === 'playing') core.shoot();
    else if (core.phase === 'menu') core.startFromMenu();
    else if (core.phase === 'clear') void core.nextLevel();
    else if (core.phase === 'fail') core.retry();
  }
});
document.addEventListener('visibilitychange', () => core.setSuspended(document.hidden));

// ---------------------------------------------------------------- 主循环

function render(): void {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  g.drawImage(bgCanvas, 0, 0, W, H);

  // 世界层（轻微震动）
  g.save();
  if (shake > 0.05) {
    g.translate(Math.sin(time * 83) * shake * s, Math.cos(time * 71) * shake * s);
  }

  for (const m of core.minerals) drawMineral(g, m);
  drawHook(g);
  g.restore();

  // 空气里的浮尘
  const f = layout.field;
  const fh = f.maxY - f.minY;
  for (const m of motes) {
    const y = f.minY + (((m.y0 - f.minY + time * m.speed) % fh) + fh) % fh;
    const x = m.x + Math.sin(time * 0.5 + m.phase) * 12;
    const a = m.a * (0.6 + 0.4 * Math.sin(time * 1.3 + m.phase));
    g.fillStyle = `rgba(255,220,160,${a})`;
    g.beginPath();
    g.arc(sx(x), sy(y), m.r, 0, Math.PI * 2);
    g.fill();
  }

  if (core.phase === 'menu') {
    currentButtons = getButtons(core, layout);
    drawMenu();
  } else {
    drawHud();
    currentButtons = getButtons(core, layout);
    if (core.phase === 'playing') {
      drawButtons(currentButtons);
    } else {
      drawPopup();
    }
  }
  drawBannerPlaceholder();
  drawFx();
  drawAdOverlay();
}

let lastTs = nowSec();
function frame(ts: number): void {
  const now = ts / 1000;
  let dt = now - lastTs;
  lastTs = now;
  if (dt > 0.1) dt = 0.1;
  if (dt < 0) dt = 0;
  time = now;

  // 插屏倒计时结束自动继续
  if (ad && ad.kind === 'interstitial' && now - ad.start >= ad.duration) {
    const a = ad;
    ad = null;
    a.resolve(true);
  }

  core.update(dt);
  handleEvents();
  updateFx(dt);
  if (popupT < 1) popupT = Math.min(1, popupT + dt);
  scorePulse = Math.max(0, scorePulse - dt * 3.6);
  shake = Math.max(0, shake - dt * 26);

  render();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
