import type { Layout, Rect, UiButton, UiState } from './types';

/** 结算/失败弹窗的几何信息（预览与 Cocos 共用） */
export interface PopupLayout {
  panel: Rect;
  titleY: number;
  starsY: number;
  scoreY: number;
  sub1Y: number;
  sub2Y: number;
  barY: number;
}

export function getPopupLayout(phase: 'clear' | 'fail', layout: Layout): PopupLayout {
  const s = layout.scale;
  const cy = 40 * s;
  if (phase === 'clear') {
    return {
      panel: { x: 0, y: cy, w: 580 * s, h: 640 * s },
      titleY: cy + 250 * s,
      starsY: cy + 168 * s,
      scoreY: cy + 92 * s,
      sub1Y: cy + 38 * s,
      sub2Y: cy + 4 * s,
      barY: 0,
    };
  }
  return {
    panel: { x: 0, y: cy, w: 580 * s, h: 620 * s },
    titleY: cy + 238 * s,
    starsY: 0,
    scoreY: cy + 165 * s,
    barY: cy + 118 * s,
    sub1Y: cy + 82 * s,
    sub2Y: cy + 52 * s,
  };
}

export interface MenuLayout {
  coinPill: Rect;
  titleY: number;
  subtitleY: number;
  bestY: number;
}

export function getMenuLayout(layout: Layout): MenuLayout {
  const s = layout.scale;
  const top = layout.height / 2;
  const bottom = -layout.height / 2;
  return {
    coinPill: { x: 0, y: top - 64 * s, w: 260 * s, h: 58 * s },
    titleY: top - 152 * s,
    subtitleY: top - 228 * s,
    bestY: bottom + 210 * s,
  };
}

/**
 * 当前界面可点击按钮及其位置。
 * 预览端与 Cocos 端都以此为准做绘制与命中检测，避免“看到的”和“点到的”不一致。
 */
export function getButtons(state: UiState, layout: Layout): UiButton[] {
  const s = layout.scale;
  const w = layout.width;
  const h = layout.height;
  const bottom = -h / 2;
  const out: UiButton[] = [];

  if (state.phase === 'menu') {
    out.push({
      id: 'play',
      rect: { x: 0, y: bottom + 310 * s, w: 360 * s, h: 108 * s },
      label: '开始挖矿',
      sublabel: `第 ${state.maxLevel} 关`,
      kind: 'primary',
    });
    return out;
  }

  if (state.phase === 'playing') {
    if (!state.bonusUsed) {
      out.push({
        id: 'bonus_time',
        rect: { x: w / 2 - 118 * s, y: bottom + 72 * s, w: 204 * s, h: 56 * s },
        label: '看视频 +5秒',
        kind: 'reward',
      });
    }
    return out;
  }

  const cy = 40 * s;

  if (state.phase === 'clear') {
    out.push({
      id: 'double',
      rect: { x: 0, y: cy - 104 * s, w: 440 * s, h: 92 * s },
      label: state.doubled ? '已领取双倍' : '看视频 金币×2',
      kind: 'reward',
      disabled: state.doubled,
    });
    out.push({
      id: 'next',
      rect: { x: 0, y: cy - 226 * s, w: 360 * s, h: 88 * s },
      label: '下一关',
      kind: 'primary',
    });
    return out;
  }

  // fail
  if (!state.reviveUsed) {
    out.push({
      id: 'revive',
      rect: { x: 0, y: cy - 24 * s, w: 460 * s, h: 96 * s },
      label: '看视频 +10秒 继续',
      kind: 'reward',
    });
    out.push({
      id: 'retry',
      rect: { x: 0, y: cy - 146 * s, w: 360 * s, h: 84 * s },
      label: '重新挑战',
      kind: 'secondary',
    });
    out.push({
      id: 'home',
      rect: { x: 0, y: cy - 244 * s, w: 240 * s, h: 60 * s },
      label: '返回主页',
      kind: 'ghost',
    });
  } else {
    out.push({
      id: 'retry',
      rect: { x: 0, y: cy - 24 * s, w: 400 * s, h: 96 * s },
      label: '重新挑战',
      kind: 'primary',
    });
    out.push({
      id: 'home',
      rect: { x: 0, y: cy - 150 * s, w: 280 * s, h: 76 * s },
      label: '返回主页',
      kind: 'secondary',
    });
  }
  return out;
}

/** 命中检测：点在按钮矩形内 */
export function hitButton(buttons: UiButton[], x: number, y: number): UiButton | null {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    const r = b.rect;
    if (x >= r.x - r.w / 2 && x <= r.x + r.w / 2 && y >= r.y - r.h / 2 && y <= r.y + r.h / 2) {
      return b;
    }
  }
  return null;
}
