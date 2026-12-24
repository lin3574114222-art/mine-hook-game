import { AdsPolicy } from './AdsPolicy';
import { RULES, SAVE_VERSION } from './config';
import { Hook } from './Hook';
import { generateLevel } from './LevelGenerator';
import type {
  GameEvent,
  Layout,
  Mineral,
  Phase,
  RewardPlacement,
  SaveData,
  Services,
  UiState,
} from './types';

export interface GameCoreOptions {
  services: Services;
  layout: Layout;
  saved?: Partial<SaveData> | null;
  /** 可注入时钟，便于测试广告频控 */
  now?: () => number;
}

/**
 * 游戏主逻辑（纯 TypeScript，不依赖引擎）：
 * 负责关卡流程、计分、抓钩更新、广告位触发与存档。
 * 界面层只需每帧调用 update(dt)，读取状态渲染，并把点击转成 shoot()/按钮动作。
 */
export class GameCore implements UiState {
  phase: Phase = 'menu';
  level = 1;
  score = 0;
  target = 0;
  timeLeft = 0;
  totalCoins = 0;
  maxLevel = 1;
  bestScore = 0;
  stars = 0;
  timeBonus = 0;

  reviveUsed = false;
  bonusUsed = false;
  doubled = false;

  /** 场上未被抓取的矿石 */
  minerals: Mineral[] = [];
  /** 本局已收集矿石数 */
  collected = 0;
  /** 本局发射次数 */
  shotsFired = 0;

  readonly hook: Hook;
  readonly layout: Layout;

  /** 广告播放 / 插屏期间为 true，逻辑暂停 */
  busy = false;
  /** 切后台时由宿主置 true，逻辑暂停 */
  suspended = false;

  private banked = 0;
  private events: GameEvent[] = [];
  private readonly services: Services;
  private readonly policy: AdsPolicy;

  constructor(opts: GameCoreOptions) {
    this.services = opts.services;
    this.layout = opts.layout;
    this.hook = new Hook(opts.layout);

    const saved = opts.saved;
    if (saved) {
      this.totalCoins = Math.max(0, Math.floor(Number(saved.totalCoins) || 0));
      this.maxLevel = Math.max(1, Math.floor(Number(saved.maxLevel) || 1));
      this.bestScore = Math.max(0, Math.floor(Number(saved.bestScore) || 0));
    }
    this.policy = new AdsPolicy(opts.now ?? Date.now);
    this.enterMenu();
  }

  // ---------------------------------------------------------------- 流程

  /** 主菜单 → 开始当前最高解锁关卡 */
  startFromMenu(): void {
    if (this.phase !== 'menu' || this.busy) return;
    this.startLevel(this.maxLevel);
  }

  /** 进入指定关卡（默认当前解锁的最高关） */
  startLevel(level = this.maxLevel): void {
    const lv = Math.max(1, Math.floor(level));
    const spec = generateLevel(lv, this.layout);

    this.level = lv;
    this.target = spec.target;
    this.timeLeft = spec.time;
    this.minerals = spec.minerals;
    this.score = 0;
    this.collected = 0;
    this.shotsFired = 0;
    this.stars = 0;
    this.timeBonus = 0;
    this.reviveUsed = false;
    this.bonusUsed = false;
    this.doubled = false;
    this.banked = 0;
    this.hook.reset();
    this.phase = 'playing';
  }

  /** 失败后重试本关 */
  retry(): void {
    if (this.phase !== 'fail' || this.busy) return;
    this.startLevel(this.level);
  }

  /** 回到主菜单（展示当前解锁关卡的场景） */
  goHome(): void {
    if (this.busy) return;
    this.enterMenu();
  }

  /** 过关后进入下一关（必要时先播插屏） */
  async nextLevel(): Promise<void> {
    if (this.phase !== 'clear' || this.busy) return;
    const next = this.level + 1;
    if (this.policy.shouldShowInterstitial(this.level)) {
      this.busy = true;
      try {
        await this.services.interstitial();
      } catch {
        /* 广告失败不影响流程 */
      }
      this.busy = false;
    }
    if (this.phase !== 'clear' || this.busy) return;
    this.startLevel(next);
  }

  private enterMenu(): void {
    this.phase = 'menu';
    const spec = generateLevel(this.maxLevel, this.layout);
    this.minerals = spec.minerals;
    this.level = this.maxLevel;
    this.target = spec.target;
    this.timeLeft = 0;
    this.score = 0;
    this.stars = 0;
    this.timeBonus = 0;
    this.reviveUsed = false;
    this.bonusUsed = false;
    this.doubled = false;
    this.banked = 0;
    this.hook.reset();
  }

  // ---------------------------------------------------------------- 帧更新

  /** @param dt 秒。内部会裁剪到 50ms 上限，避免卡顿导致穿模 / 时间跳变 */
  update(dt: number): void {
    if (this.suspended || this.busy) return;
    const step = Math.min(Math.max(dt, 0), 0.05);

    if (this.phase === 'menu') {
      // 菜单里让钩子继续摆动，作为动态背景
      this.hook.update(step, this.minerals);
      return;
    }
    if (this.phase !== 'playing') return;

    this.timeLeft = Math.max(0, this.timeLeft - step);

    const res = this.hook.update(step, this.minerals);
    if (res.hit) {
      const idx = this.minerals.indexOf(res.hit);
      if (idx >= 0) this.minerals.splice(idx, 1);
      this.emit({ type: 'hit', mineral: res.hit });
      this.services.haptic?.('light');
    }
    if (res.collected) {
      const m = res.collected;
      this.score += m.value;
      this.collected += 1;
      this.emit({ type: 'collect', mineral: m, value: m.value });
      this.services.haptic?.(m.value >= 100 ? 'medium' : 'light');
      if (this.score >= this.target) {
        this.finish(true);
        return;
      }
    }
    if (this.timeLeft <= 0) {
      this.finish(false);
    }
  }

  /** 发射抓钩（点击屏幕 / 触摸时调用） */
  shoot(): void {
    if (this.phase !== 'playing' || this.busy || this.suspended) return;
    if (this.hook.shoot()) {
      this.shotsFired += 1;
      this.emit({ type: 'shoot' });
    }
  }

  private finish(cleared: boolean): void {
    if (this.phase !== 'playing') return;
    this.phase = cleared ? 'clear' : 'fail';

    if (cleared) {
      this.timeBonus = Math.max(0, Math.floor(this.timeLeft)) * RULES.timeBonusPerSecond;
      this.score += this.timeBonus;
      const ratio = this.score / Math.max(1, this.target);
      this.stars = ratio >= RULES.star3Ratio ? 3 : ratio >= RULES.star2Ratio ? 2 : 1;
      this.maxLevel = Math.max(this.maxLevel, this.level + 1);
      this.bestScore = Math.max(this.bestScore, this.score);
    } else {
      this.timeBonus = 0;
      this.stars = 0;
    }

    // 把本局尚未入账的分数计入金币
    const delta = this.score - this.banked;
    if (delta > 0) this.totalCoins += delta;
    this.banked = this.score;

    this.persist();
    this.emit({ type: 'finish', cleared });
    this.services.haptic?.(cleared ? 'medium' : 'light');
  }

  // ---------------------------------------------------------------- 激励视频

  private async watchReward(placement: RewardPlacement): Promise<boolean> {
    this.busy = true;
    let ok = false;
    try {
      ok = await this.services.rewarded(placement);
    } catch {
      ok = false;
    } finally {
      this.busy = false;
    }
    if (ok) this.policy.noteReward();
    return ok;
  }

  /** 游戏中看视频 +5 秒（每关一次） */
  async requestBonusTime(): Promise<void> {
    if (this.phase !== 'playing' || this.bonusUsed || this.busy) return;
    const ok = await this.watchReward('bonus_time');
    if (!ok || this.phase !== 'playing' || this.bonusUsed) return;
    this.bonusUsed = true;
    this.timeLeft += RULES.bonusTime;
    this.emit({ type: 'bonus_time' });
  }

  /** 失败弹窗：看视频续时 10 秒（每关一次） */
  async requestRevive(): Promise<void> {
    if (this.phase !== 'fail' || this.reviveUsed || this.busy) return;
    const ok = await this.watchReward('revive');
    if (!ok || this.phase !== 'fail' || this.reviveUsed) return;
    this.reviveUsed = true;
    this.phase = 'playing';
    this.timeLeft = RULES.reviveTime;
    this.emit({ type: 'revive' });
  }

  /** 过关弹窗：看视频金币翻倍（每关一次） */
  async requestDoubleReward(): Promise<void> {
    if (this.phase !== 'clear' || this.doubled || this.busy) return;
    const ok = await this.watchReward('double_reward');
    if (!ok || this.phase !== 'clear' || this.doubled) return;
    this.doubled = true;
    this.totalCoins += this.score;
    this.bestScore = Math.max(this.bestScore, this.score);
    this.persist();
    this.emit({ type: 'double' });
    this.services.haptic?.('medium');
  }

  // ---------------------------------------------------------------- 工具

  setSuspended(value: boolean): void {
    this.suspended = value;
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  snapshot(): SaveData {
    return {
      version: SAVE_VERSION,
      totalCoins: this.totalCoins,
      maxLevel: this.maxLevel,
      bestScore: this.bestScore,
    };
  }

  private persist(): void {
    this.services.save(this.snapshot());
  }

  private emit(event: GameEvent): void {
    this.events.push(event);
  }
}
