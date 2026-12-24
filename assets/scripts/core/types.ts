/**
 * 核心类型定义（纯逻辑层，不依赖 Cocos / 浏览器 / 微信 API）。
 * 该文件被 Cocos 组件层与 Web 预览层共用，保证两端玩法规则完全一致。
 */

export type MineralType = 'stone' | 'goldSmall' | 'goldLarge' | 'diamond' | 'rock' | 'bag';

export interface MineralDef {
  type: MineralType;
  /** 展示名称 */
  name: string;
  /** 基础分值（神秘袋为区间，由关卡生成器随机落值） */
  value: number;
  /** 重量：越大收回越慢 */
  weight: number;
  /** 碰撞/绘制半径（基于 750 设计宽度） */
  radius: number;
  color: string;
  colorHi: string;
  colorLo: string;
}

export interface Mineral {
  id: number;
  type: MineralType;
  x: number;
  y: number;
  radius: number;
  value: number;
  weight: number;
  /** 视觉旋转角（弧度） */
  rot: number;
  seed: number;
}

export interface Layout {
  width: number;
  height: number;
  /** 750 设计宽度下的缩放系数 */
  scale: number;
  /** 钩子转轴坐标（屏幕中心为原点） */
  pivotX: number;
  pivotY: number;
  /** 地表线 y 坐标 */
  groundY: number;
  /** 矿石可分布区域 */
  field: { minX: number; maxX: number; minY: number; maxY: number };
  /** 钩绳最大伸展长度（从转轴算起） */
  maxRope: number;
  /** 钩子静止悬垂长度 */
  minLength: number;
}

export type Phase = 'menu' | 'playing' | 'clear' | 'fail';

export type RewardPlacement = 'bonus_time' | 'revive' | 'double_reward';

export type ButtonId = 'play' | 'bonus_time' | 'revive' | 'retry' | 'double' | 'next' | 'home';

export type ButtonKind = 'primary' | 'reward' | 'secondary' | 'ghost';

export interface Rect {
  /** 中心点 x */
  x: number;
  /** 中心点 y */
  y: number;
  w: number;
  h: number;
}

export interface UiButton {
  id: ButtonId;
  rect: Rect;
  label: string;
  sublabel?: string;
  kind: ButtonKind;
  disabled?: boolean;
}

/** 传给 getButtons 的最小界面状态 */
export interface UiState {
  phase: Phase;
  level: number;
  reviveUsed: boolean;
  bonusUsed: boolean;
  doubled: boolean;
  maxLevel: number;
}

export interface SaveData {
  version: number;
  totalCoins: number;
  maxLevel: number;
  bestScore: number;
}

/** 平台能力注入（Cocos 微信端 / Web 预览端各自实现） */
export interface Services {
  /** 播放激励视频，true 表示完整观看可发奖 */
  rewarded(placement: RewardPlacement): Promise<boolean>;
  /** 播放插屏广告，Promise 在广告关闭后 resolve */
  interstitial(): Promise<void>;
  /** 本地存档 */
  save(data: SaveData): void;
  /** 轻震动（可选） */
  haptic?(kind: 'light' | 'medium'): void;
}

export type GameEvent =
  | { type: 'shoot' }
  | { type: 'hit'; mineral: Mineral }
  | { type: 'collect'; mineral: Mineral; value: number }
  | { type: 'bonus_time' }
  | { type: 'revive' }
  | { type: 'double' }
  | { type: 'finish'; cleared: boolean };
