import { MINERAL_DEFS, RULES } from './config';
import { clamp, createRng, lerp, randRange, roundTo, type Rng } from './rng';
import type { Layout, Mineral, MineralType } from './types';

export interface LevelSpec {
  level: number;
  target: number;
  time: number;
  minerals: Mineral[];
  totalValue: number;
}

/** 各矿种的深度偏好：0 靠地表，1 靠矿底 */
const DEPTH_BIAS: Record<MineralType, number> = {
  stone: 0.34,
  goldSmall: 0.42,
  goldLarge: 0.68,
  diamond: 0.84,
  rock: 0.34,
  bag: 0.5,
};

const SPAWN_ORDER: MineralType[] = ['rock', 'stone', 'goldSmall', 'goldLarge', 'diamond', 'bag'];

/** 每关各矿种数量：矿脉更密集，随关卡温和增长并封顶避免画面拥挤 */
export function mineralCounts(level: number): Record<MineralType, number> {
  const lv = Math.max(1, Math.floor(level));
  return {
    stone: 7 + Math.min(3, Math.floor((lv - 1) / 5)),
    goldSmall: 8 + Math.min(5, Math.floor((lv - 1) / 2)),
    goldLarge: 2 + Math.min(3, Math.floor((lv - 1) / 3)),
    diamond: 1 + Math.min(3, Math.floor(lv / 2)),
    rock: 3,
    bag: 1 + (lv >= 5 ? 1 : 0),
  };
}

interface Spot {
  x: number;
  y: number;
}

function tryPlace(
  rng: Rng,
  radius: number,
  bias: number,
  layout: Layout,
  placed: Mineral[],
  gap: number,
): Spot | null {
  const f = layout.field;
  const minX = f.minX + radius;
  const maxX = f.maxX - radius;
  const minY = f.minY + radius;
  const maxY = f.maxY - radius;
  if (maxX <= minX || maxY <= minY) return null;

  for (let i = 0; i < 160; i++) {
    const x = randRange(rng, minX, maxX);
    const t = clamp(bias + (rng() - 0.5) * 0.55, 0, 1);
    const y = lerp(maxY, minY, t);
    let ok = true;
    for (const m of placed) {
      const need = m.radius + radius + gap;
      const dx = m.x - x;
      const dy = m.y - y;
      if (dx * dx + dy * dy < need * need) {
        ok = false;
        break;
      }
    }
    if (ok) return { x, y };
  }
  return null;
}

function findSpot(
  rng: Rng,
  radius: number,
  bias: number,
  layout: Layout,
  placed: Mineral[],
): Spot {
  const s = layout.scale;
  // 先尝试宽松间距，失败后逐步收窄间隙
  for (const factor of [1, 0.7, 0.45, 0.25]) {
    const spot = tryPlace(rng, radius, bias, layout, placed, RULES.mineralGap * s * factor);
    if (spot) return spot;
  }
  // 兜底：在若干随机采样点里选“最不挤”的位置（忽略深度偏好）
  const f = layout.field;
  const minX = f.minX + radius;
  const maxX = f.maxX - radius;
  const minY = f.minY + radius;
  const maxY = f.maxY - radius;
  let best: Spot = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  let bestClear = -Infinity;
  for (let i = 0; i < 120; i++) {
    const x = randRange(rng, minX, maxX);
    const y = randRange(rng, minY, maxY);
    let clear = Infinity;
    for (const m of placed) {
      clear = Math.min(clear, Math.hypot(m.x - x, m.y - y) - (m.radius + radius));
    }
    if (clear > bestClear) {
      bestClear = clear;
      best = { x, y };
    }
  }
  return best;
}

/**
 * 生成第 level 关：矿石布局、目标分、限时。
 * 同一 level + layout 下结果完全确定（便于回放与测试）。
 */
export function generateLevel(level: number, layout: Layout): LevelSpec {
  const lv = Math.max(1, Math.floor(level));
  const rng = createRng((0x51f15e + lv * 7919) >>> 0);
  const s = layout.scale;
  const counts = mineralCounts(lv);
  const minerals: Mineral[] = [];
  let nextId = 1;

  for (const type of SPAWN_ORDER) {
    const def = MINERAL_DEFS[type];
    for (let i = 0; i < counts[type]; i++) {
      // 用独立随机流决定半径，避免不同数量配置下位置序列抖动
      const radius = def.radius * s * randRange(rng, 0.94, 1.05);
      const value = type === 'bag' ? 60 + Math.floor(rng() * 41) * 5 : def.value;
      const spot = findSpot(rng, radius, DEPTH_BIAS[type], layout, minerals);
      minerals.push({
        id: nextId++,
        type,
        x: spot.x,
        y: spot.y,
        radius,
        value,
        weight: def.weight,
        rot: randRange(rng, -0.32, 0.32),
        seed: Math.floor(rng() * 1e9),
      });
    }
  }

  // 大矿石先绘制，小矿石叠在上层更清晰
  minerals.sort((a, b) => b.radius - a.radius || a.id - b.id);

  const totalValue = minerals.reduce((sum, m) => sum + m.value, 0);

  // 目标分使用“矿脉基准值”（神秘袋按期望 160 计），避免随机落值造成目标忽高忽低
  const baseline = minerals.reduce((sum, m) => sum + (m.type === 'bag' ? 160 : m.value), 0);
  const ratio =
    lv <= 15
      ? RULES.targetRatioBase + RULES.targetRatioStep * (lv - 1)
      : Math.min(
          RULES.targetRatioMax,
          RULES.targetRatioBase + RULES.targetRatioStep * 14 + RULES.targetRatioStepLate * (lv - 15),
        );
  let target = Math.max(100, roundTo(baseline * ratio, 10));
  // 极端情况下（多个神秘袋都开出低保）保证目标不超过总产出的 80%
  target = Math.min(target, Math.max(100, roundTo(totalValue * 0.8, 10)));

  return {
    level: lv,
    target,
    time: RULES.roundTime,
    minerals,
    totalValue,
  };
}
