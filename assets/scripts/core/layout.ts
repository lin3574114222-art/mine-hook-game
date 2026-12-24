import { DESIGN_WIDTH } from './config';
import type { Layout } from './types';

/**
 * 依据画布实际尺寸计算整套界面/玩法布局。
 * 坐标原点在屏幕中心，y 轴向上（与 Cocos Canvas 子节点坐标系一致）。
 * 宽度按 750 基准缩放；高度随机型比例自适应（矿石区域会变高/变矮）。
 */
export function computeLayout(width: number, height: number): Layout {
  const s = width / DESIGN_WIDTH;
  const top = height / 2;
  const bottom = -height / 2;

  // 地表线：给顶部 HUD 留出约 190px 空间
  const groundY = top - 252 * s;
  // 抓钩转轴在地表下方（矿洞入口处）
  const pivotY = groundY - 74 * s;
  const pivotX = 0;

  const field = {
    minX: -width / 2 + 56 * s,
    maxX: width / 2 - 56 * s,
    maxY: pivotY - 74 * s,
    minY: bottom + 128 * s,
  };

  // 钩绳最大长度：覆盖从转轴到矿层最远角落
  const farX = Math.max(Math.abs(field.minX), Math.abs(field.maxX)) + 42 * s;
  const farY = pivotY - field.minY + 46 * s;
  const maxRope = Math.hypot(farX, farY);

  return {
    width,
    height,
    scale: s,
    pivotX,
    pivotY,
    groundY,
    field,
    maxRope,
    minLength: 74 * s,
  };
}
