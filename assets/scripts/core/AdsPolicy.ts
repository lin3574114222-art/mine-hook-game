import { AD_POLICY } from './config';

/**
 * 插屏广告频控：
 * - 每通过 N 关才考虑一次（默认偶数关）
 * - 两次插屏间隔 >= 70s
 * - 新会话前 60s 内不弹（除非已到第 4 关）
 * - 刚看完激励视频 20s 内不弹，避免连续广告
 */
export class AdsPolicy {
  private sessionStart: number;
  private lastInterstitialAt = 0;
  private lastRewardAt = -1e12;

  constructor(private readonly now: () => number = Date.now) {
    this.sessionStart = now();
  }

  noteReward(): void {
    this.lastRewardAt = this.now();
  }

  /** 在通关 levelCleared 关之后、进入下一关之前调用；返回 true 表示应展示插屏 */
  shouldShowInterstitial(levelCleared: number): boolean {
    if (levelCleared <= 0) return false;
    if (levelCleared % AD_POLICY.interstitialEveryLevels !== 0) return false;

    const now = this.now();
    if (now - this.lastInterstitialAt < AD_POLICY.interstitialMinIntervalMs) return false;
    if (now - this.lastRewardAt < AD_POLICY.rewardCooldownMs) return false;

    const elapsed = now - this.sessionStart;
    if (elapsed < AD_POLICY.sessionGraceMs && levelCleared < 4) return false;

    this.lastInterstitialAt = now;
    return true;
  }
}
