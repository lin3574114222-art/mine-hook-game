/**
 * 矿石矢量造型库（单位圆坐标，y 轴向上）。
 * Cocos Graphics 与 Web Canvas 预览共用同一套轮廓，保证两端外观一致。
 */

export type Point = readonly [number, number];

export interface MineralShape {
  /** 主体轮廓 */
  outline: Point[];
  /** 高光面（单个） */
  highlight?: Point[];
  /** 额外切面（钻石等） */
  facets?: Point[][];
  /** 裂纹折线（巨岩） */
  cracks?: Point[][];
}

export const MINERAL_SHAPES: Record<string, MineralShape> = {
  stone: {
    outline: [
      [-0.92, -0.18],
      [-0.62, -0.62],
      [-0.08, -0.86],
      [0.52, -0.78],
      [0.92, -0.32],
      [0.85, 0.28],
      [0.42, 0.72],
      [-0.25, 0.78],
      [-0.78, 0.42],
    ],
    highlight: [
      [-0.35, 0.32],
      [-0.05, 0.56],
      [0.32, 0.4],
      [0.08, 0.12],
      [-0.3, 0.1],
    ],
  },
  gold: {
    outline: [
      [-0.9, -0.12],
      [-0.66, -0.55],
      [-0.2, -0.8],
      [0.34, -0.76],
      [0.83, -0.45],
      [0.96, 0.04],
      [0.72, 0.5],
      [0.3, 0.78],
      [-0.24, 0.74],
      [-0.7, 0.46],
    ],
    highlight: [
      [-0.42, 0.2],
      [-0.16, 0.5],
      [0.26, 0.42],
      [0.32, 0.16],
      [0.02, 0.02],
      [-0.32, 0.02],
    ],
    facets: [
      [
        [0.42, -0.2],
        [0.7, -0.05],
        [0.58, -0.42],
        [0.28, -0.48],
      ],
    ],
  },
  diamond: {
    outline: [
      [-0.62, 0.55],
      [0.62, 0.55],
      [0.98, 0.12],
      [0, -0.94],
      [-0.98, 0.12],
    ],
    facets: [
      [
        [-0.34, 0.55],
        [0.34, 0.55],
        [0.52, 0.12],
        [-0.52, 0.12],
      ],
      [
        [-0.62, 0.55],
        [-0.98, 0.12],
        [-0.52, 0.12],
        [-0.34, 0.55],
      ],
      [
        [0.62, 0.55],
        [0.98, 0.12],
        [0.52, 0.12],
        [0.34, 0.55],
      ],
      [
        [-0.52, 0.12],
        [0.52, 0.12],
        [0, -0.94],
      ],
    ],
  },
  rock: {
    outline: [
      [-0.94, -0.1],
      [-0.78, -0.55],
      [-0.36, -0.86],
      [0.24, -0.9],
      [0.74, -0.62],
      [0.95, -0.12],
      [0.8, 0.42],
      [0.36, 0.8],
      [-0.22, 0.82],
      [-0.74, 0.44],
    ],
    highlight: [
      [-0.44, 0.26],
      [-0.14, 0.58],
      [0.24, 0.46],
      [0.06, 0.14],
      [-0.32, 0.06],
    ],
    cracks: [
      [
        [-0.18, 0.08],
        [-0.36, -0.34],
        [-0.16, -0.64],
      ],
      [
        [0.22, -0.08],
        [0.46, -0.32],
        [0.36, -0.64],
      ],
    ],
  },
  bag: {
    outline: [
      [-0.3, 0.66],
      [0, 0.82],
      [0.3, 0.66],
      [0.36, 0.44],
      [0.78, 0.14],
      [0.88, -0.34],
      [0.56, -0.82],
      [0, -0.92],
      [-0.56, -0.82],
      [-0.88, -0.34],
      [-0.78, 0.14],
      [-0.36, 0.44],
    ],
    highlight: [
      [-0.5, -0.1],
      [-0.34, 0.16],
      [-0.1, 0.02],
      [-0.26, -0.3],
    ],
  },
};

export function shapeForType(type: string): MineralShape {
  switch (type) {
    case 'goldSmall':
    case 'goldLarge':
      return MINERAL_SHAPES.gold;
    case 'diamond':
      return MINERAL_SHAPES.diamond;
    case 'rock':
      return MINERAL_SHAPES.rock;
    case 'bag':
      return MINERAL_SHAPES.bag;
    default:
      return MINERAL_SHAPES.stone;
  }
}

/** 把单位坐标点按 (cx, cy)、半径 r、旋转 rot 变换到画布坐标（y 向上） */
export function transformPoint(p: Point, cx: number, cy: number, r: number, rot: number): [number, number] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const x = p[0] * r;
  const y = p[1] * r;
  return [cx + x * c - y * s, cy + x * s + y * c];
}

/** 生成五角星等星形顶点（用于评分星） */
export function starPoints(cx: number, cy: number, outerR: number, innerR: number, points = 5, startAngle = Math.PI / 2): Point[] {
  const out: Point[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = startAngle + (i * Math.PI) / points;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
