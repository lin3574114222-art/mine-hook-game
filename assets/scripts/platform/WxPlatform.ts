import { SAVE_KEY } from '../core/config';
import type { RewardPlacement, SaveData, Services } from '../core/types';

declare const wx: any;

/**
 * 微信广告位配置：
 * 上线前在「微信公众平台 → 流量主 → 广告管理」创建对应广告位，把 adUnitId 填到这里。
 * 未填写（保持占位符）时广告能力会自动跳过：不弹广告、不发奖、不阻塞玩法，方便开发调试。
 */
export const WX_ADS = {
  /** 激励视频：复活 / 加时 / 金币翻倍共用同一个广告位即可 */
  rewardedUnitId: 'adunit-rewarded-xxxxxxxx',
  /** 插屏：通关结算后按频控展示 */
  interstitialUnitId: 'adunit-interstitial-xxxxxxxx',
  /** Banner：主菜单与结算页底部展示，游戏中隐藏 */
  bannerUnitId: 'adunit-banner-xxxxxxxx',
};

function isConfigured(id: string): boolean {
  return typeof id === 'string' && id.length > 12 && !/x{6,}/i.test(id);
}

/**
 * 微信小游戏平台能力封装：
 *  - 激励视频：createRewardedVideoAd（基础库 2.0.4+），onClose 中 isEnded 判断是否完整观看
 *  - 插屏：createInterstitialAd（基础库 2.6.0+）
 *  - Banner：createBannerAd（基础库 2.0.4+），按 onResize 贴底居中，避开底部安全区
 *  - 存档：wx.setStorageSync / getStorageSync
 * 所有 API 都做了 try/catch 与失败降级，广告异常不会卡死游戏流程。
 */
export class WxPlatform implements Services {
  private readonly w: any = typeof wx !== 'undefined' ? wx : null;

  private rv: any = null;
  private rvResolve: ((ok: boolean) => void) | null = null;
  private rvTimer: any = null;

  private inter: any = null;
  private interResolve: (() => void) | null = null;
  private interTimer: any = null;

  private banner: any = null;
  private bannerVisible = false;

  get isWechat(): boolean {
    return !!this.w;
  }

  // ---------------------------------------------------------------- 存档

  loadSave(): Partial<SaveData> | null {
    try {
      const raw = this.w ? this.w.getStorageSync(SAVE_KEY) : (globalThis as any).localStorage?.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return data && typeof data === 'object' ? (data as Partial<SaveData>) : null;
    } catch {
      return null;
    }
  }

  save(data: SaveData): void {
    try {
      const str = JSON.stringify(data);
      if (this.w) this.w.setStorageSync(SAVE_KEY, str);
      else (globalThis as any).localStorage?.setItem(SAVE_KEY, str);
    } catch {
      /* 存档失败不阻塞 */
    }
  }

  // ---------------------------------------------------------------- 激励视频

  private toast(msg: string): void {
    try {
      this.w?.showToast?.({ title: msg, icon: 'none', duration: 1600 });
    } catch {
      /* ignore */
    }
  }

  private finishReward(ok: boolean): void {
    if (this.rvTimer) {
      clearTimeout(this.rvTimer);
      this.rvTimer = null;
    }
    const resolve = this.rvResolve;
    this.rvResolve = null;
    if (resolve) resolve(ok);
  }

  private ensureRewarded(): any | null {
    if (!this.w) return null;
    if (this.rv) return this.rv;
    try {
      const ad = this.w.createRewardedVideoAd({ adUnitId: WX_ADS.rewardedUnitId });
      ad.onClose((res: any) => {
        // 基础库 2.1.0 以下 res 为 undefined，按完整观看处理
        const ended = !res || res.isEnded === undefined ? true : !!res.isEnded;
        if (!ended) this.toast('完整观看视频才能领取奖励');
        this.finishReward(ended);
      });
      ad.onError((err: any) => {
        // 这里只记录；加载/展示失败由 show 的 Promise 链统一处理，避免抢先 resolve
        console.warn('[WxPlatform] rewarded ad error:', err && (err.errMsg || err.errCode || err));
      });
      this.rv = ad;
    } catch (e) {
      console.warn('[WxPlatform] createRewardedVideoAd failed:', e);
      return null;
    }
    return this.rv;
  }

  rewarded(placement: RewardPlacement): Promise<boolean> {
    // 非微信环境（如编辑器/浏览器预览）：直接模拟发奖，方便调试流程
    if (!this.w) {
      console.warn('[WxPlatform] 非微信环境，模拟激励视频成功:', placement);
      return Promise.resolve(true);
    }
    if (!isConfigured(WX_ADS.rewardedUnitId)) {
      this.toast('广告位未配置');
      return Promise.resolve(false);
    }
    const ad = this.ensureRewarded();
    if (!ad) {
      this.toast('广告暂时不可用，请稍后再试');
      return Promise.resolve(false);
    }

    // 上一次未结束的请求直接失败，避免悬挂
    if (this.rvResolve) this.finishReward(false);

    return new Promise<boolean>((resolve) => {
      this.rvResolve = resolve;
      // 激励视频超时保护：120s 未回调则视为失败，避免卡死
      this.rvTimer = setTimeout(() => this.finishReward(false), 120000);

      ad.show()
        .catch(() => {
          // 首次未加载成功：先 load 再 show（官方推荐兜底写法）
          return ad.load().then(() => ad.show());
        })
        .catch((err: any) => {
          console.warn('[WxPlatform] rewarded show failed:', err);
          this.toast('广告暂时不可用，请稍后再试');
          this.finishReward(false);
        });
    });
  }

  // ---------------------------------------------------------------- 插屏

  private finishInterstitial(): void {
    if (this.interTimer) {
      clearTimeout(this.interTimer);
      this.interTimer = null;
    }
    const resolve = this.interResolve;
    this.interResolve = null;
    if (resolve) resolve();
  }

  interstitial(): Promise<void> {
    if (!this.w || !isConfigured(WX_ADS.interstitialUnitId)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      if (this.interResolve) this.finishInterstitial();
      if (!this.inter) {
        try {
          const ad = this.w.createInterstitialAd({ adUnitId: WX_ADS.interstitialUnitId });
          ad.onClose(() => this.finishInterstitial());
          ad.onError((err: any) => {
            console.warn('[WxPlatform] interstitial ad error:', err && (err.errMsg || err));
            this.finishInterstitial();
          });
          this.inter = ad;
        } catch (e) {
          console.warn('[WxPlatform] createInterstitialAd failed:', e);
          resolve();
          return;
        }
      }
      this.interResolve = resolve;
      // 8 秒未弹出则继续流程（防止广告加载失败导致卡在结算页）
      this.interTimer = setTimeout(() => this.finishInterstitial(), 8000);

      const ad = this.inter;
      const show = () =>
        Promise.resolve(ad.show()).then(() => {
          // 已成功展示：改为等待 onClose，避免“加载超时”在播放中途把游戏放行
          if (this.interTimer) {
            clearTimeout(this.interTimer);
            this.interTimer = null;
          }
        });
      try {
        if (typeof ad.load === 'function') {
          ad.load().then(show).catch((err: any) => {
            console.warn('[WxPlatform] interstitial load/show failed:', err);
            this.finishInterstitial();
          });
        } else {
          show().catch((err: any) => {
            console.warn('[WxPlatform] interstitial show failed:', err);
            this.finishInterstitial();
          });
        }
      } catch (e) {
        console.warn('[WxPlatform] interstitial exception:', e);
        this.finishInterstitial();
      }
    });
  }

  // ---------------------------------------------------------------- Banner

  showBanner(): void {
    if (!this.w || !isConfigured(WX_ADS.bannerUnitId)) return;
    try {
      if (this.bannerVisible) return;
      if (!this.banner) {
        const info = typeof this.w.getWindowInfo === 'function' ? this.w.getWindowInfo() : this.w.getSystemInfoSync();
        const winW: number = info.windowWidth;
        const winH: number = info.windowHeight;
        const width = Math.min(winW, 360);
        const ad = this.w.createBannerAd({
          adUnitId: WX_ADS.bannerUnitId,
          adIntervals: 30,
          style: { left: Math.max(0, (winW - width) / 2), top: Math.max(0, winH - 120), width },
        });
        ad.onResize((res: any) => {
          try {
            // 按实际高度贴底居中
            ad.style.left = Math.max(0, (winW - res.width) / 2);
            ad.style.top = Math.max(0, winH - res.height);
          } catch {
            /* ignore */
          }
        });
        ad.onError((err: any) => {
          console.warn('[WxPlatform] banner ad error:', err && (err.errMsg || err));
        });
        this.banner = ad;
      }
      const p = this.banner.show();
      if (p && typeof p.catch === 'function') {
        p.catch((err: any) => console.warn('[WxPlatform] banner show failed:', err));
      }
      this.bannerVisible = true;
    } catch (e) {
      console.warn('[WxPlatform] showBanner failed:', e);
    }
  }

  hideBanner(): void {
    if (!this.banner || !this.bannerVisible) return;
    try {
      this.banner.hide();
    } catch {
      /* ignore */
    }
    this.bannerVisible = false;
  }

  destroy(): void {
    this.hideBanner();
    try {
      this.rv?.destroy?.();
      this.inter?.destroy?.();
      this.banner?.destroy?.();
    } catch {
      /* ignore */
    }
    this.rv = null;
    this.inter = null;
    this.banner = null;
  }

  // ---------------------------------------------------------------- 其他

  haptic(kind: 'light' | 'medium'): void {
    try {
      if (this.w && typeof this.w.vibrateShort === 'function') {
        this.w.vibrateShort({ type: kind === 'medium' ? 'medium' : 'light' });
      }
    } catch {
      /* 部分机型/基础库不支持，忽略 */
    }
  }

  /** 绑定前后台切换与常亮，切后台时暂停计时 */
  bindLifecycle(target: { setSuspended(v: boolean): void }): void {
    if (!this.w) return;
    try {
      this.w.setKeepScreenOn?.({ keepScreenOn: true });
      this.w.onHide?.(() => target.setSuspended(true));
      this.w.onShow?.(() => target.setSuspended(false));
    } catch {
      /* ignore */
    }
  }
}
