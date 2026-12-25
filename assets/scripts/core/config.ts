import type { MineralDef, MineralType } from './types';

export const GAME_TITLE = '矿洞淘金';
export const GAME_SUBTITLE = '60 秒 · 一钩定乾坤';
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'mine_hook_save_v1';

/** 设计基准尺寸（竖屏 750 × 1334，按屏宽适配） */
export const DESIGN_WIDTH = 750;
export const DESIGN_HEIGHT = 1334;

/** 矿石配置表：数值即关卡经济，改这里即可调平衡 */
export const MINERAL_DEFS: Record<MineralType, MineralDef> = {
  stone: {
    type: 'stone',
    name: '碎石',
    value: 15,
    weight: 1.2,
    radius: 24,
    color: '#8a8782',
    colorHi: '#b9b6ae',
    colorLo: '#4d4a47',
  },
  goldSmall: {
    type: 'goldSmall',
    name: '小金块',
    value: 55,
    weight: 1.6,
    radius: 27,
    color: '#f2b233',
    colorHi: '#ffe07a',
    colorLo: '#8c5a12',
  },
  goldLarge: {
    type: 'goldLarge',
    name: '大金块',
    value: 130,
    weight: 3.2,
    radius: 41,
    color: '#f5b62a',
    colorHi: '#ffdf6b',
    colorLo: '#8a5510',
  },
  diamond: {
    type: 'diamond',
    name: '钻石',
    value: 320,
    weight: 2.4,
    radius: 27,
    color: '#6fe0ef',
    colorHi: '#d6fdff',
    colorLo: '#238e9e',
  },
  rock: {
    type: 'rock',
    name: '巨岩',
    value: 30,
    weight: 4.8,
    radius: 44,
    color: '#6e645d',
    colorHi: '#8f8379',
    colorLo: '#3c3531',
  },
  bag: {
    type: 'bag',
    name: '神秘袋',
    value: 160,
    weight: 2.6,
    radius: 27,
    color: '#9b6cf2',
    colorHi: '#c9a8ff',
    colorLo: '#4a2b8c',
  },
};

/** 玩法参数 */
export const RULES = {
  /** 单局时长（秒） */
  roundTime: 60,
  /** 复活续时（秒） */
  reviveTime: 10,
  /** 看视频加时（秒） */
  bonusTime: 5,
  /** 结算时每剩余 1 秒折算的分数 */
  timeBonusPerSecond: 2,
  /** 摆动最大角度（弧度，约 78°） */
  maxAngle: (78 * Math.PI) / 180,
  /** 摆动角速度（rad/s） */
  swingSpeed: 1.85,
  /** 发射速度（px/s，750 宽基准） */
  extendSpeed: 980,
  /** 收回基准速度（px/s），实际速度 = retractBase / 重量 */
  retractBase: 920,
  /** 收回最低速度（px/s） */
  retractMin: 158,
  /** 空钩收回速度倍率 */
  emptyRetractFactor: 1.35,
  /** 钩头判定半径（放大钩爪后同步放宽命中范围） */
  hookRadius: 20,
  /** 钩爪视觉放大倍率（Cocos 与 Web 预览共用） */
  hookVisualScale: 1.5,
  /** 矿石之间最小间隙 */
  mineralGap: 12,
  /** 三星 / 二星分数线（相对目标分） */
  star2Ratio: 1.25,
  star3Ratio: 1.6,
  /** 每关累计目标占比（目标 = 矿脉基准总值 × 占比） */
  targetRatioBase: 0.42,
  targetRatioStep: 0.008,
  targetRatioStepLate: 0.006,
  targetRatioMax: 0.62,
} as const;

/** 广告策略参数（合规 & 体验平衡） */
export const AD_POLICY = {
  /** 每通过 N 关尝试一次插屏 */
  interstitialEveryLevels: 2,
  /** 两次插屏最小间隔（毫秒） */
  interstitialMinIntervalMs: 70_000,
  /** 新会话前 N 毫秒内尽量不弹插屏 */
  sessionGraceMs: 60_000,
  /** 刚看完激励视频后 N 毫秒内不弹插屏（避免连续广告） */
  rewardCooldownMs: 20_000,
} as const;
