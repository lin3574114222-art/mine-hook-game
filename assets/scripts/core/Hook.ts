import { RULES } from './config';
import type { Layout, Mineral } from './types';

export type HookState = 'swing' | 'extend' | 'retract';

export interface HookUpdateResult {
  /** 本帧钩头碰到矿石 */
  hit?: Mineral;
  /** 本帧把矿石拖回转轴完成收集 */
  collected?: Mineral;
}

interface Vec2 {
  x: number;
  y: number;
}

/**
 * 抓钩模型（纯数学，无渲染依赖）：
 *  - swing：绕转轴在 ±78° 内往返摆动
 *  - extend：沿当前角度匀速伸长，扫掠检测矿石
 *  - retract：以 基准速度 / 矿石重量 收回（空钩加速）
 */
export class Hook {
  state: HookState = 'swing';
  /** 与竖直向下的夹角（弧度），正值为右侧 */
  angle = 0;
  dir: 1 | -1 = 1;
  length: number;
  attached: Mineral | null = null;

  private readonly layout: Layout;

  constructor(layout: Layout) {
    this.layout = layout;
    this.length = layout.minLength;
  }

  reset(): void {
    this.state = 'swing';
    this.angle = 0;
    this.dir = 1;
    this.length = this.layout.minLength;
    this.attached = null;
  }

  get tip(): Vec2 {
    const { pivotX, pivotY } = this.layout;
    return {
      x: pivotX + Math.sin(this.angle) * this.length,
      y: pivotY - Math.cos(this.angle) * this.length,
    };
  }

  /** 发射（仅摆动状态有效） */
  shoot(): boolean {
    if (this.state !== 'swing') return false;
    this.state = 'extend';
    return true;
  }

  /**
   * 推进一步。
   * @param dt 秒（调用方需保证已做上限裁剪）
   * @param minerals 当前场上未被抓取的矿石
   */
  update(dt: number, minerals: Mineral[]): HookUpdateResult {
    const s = this.layout.scale;
    const result: HookUpdateResult = {};

    if (this.state === 'swing') {
      const maxAngle = RULES.maxAngle;
      this.angle += this.dir * RULES.swingSpeed * dt;
      if (this.angle >= maxAngle) {
        this.angle = maxAngle;
        this.dir = -1;
      } else if (this.angle <= -maxAngle) {
        this.angle = -maxAngle;
        this.dir = 1;
      }
      this.length = this.layout.minLength;
      return result;
    }

    if (this.state === 'extend') {
      const prev = this.tip;
      const prevLen = this.length;
      const nextLen = prevLen + RULES.extendSpeed * s * dt;
      this.length = nextLen;
      const next = this.tip;

      // 沿本帧扫掠线段做圆-线段相交，取最先碰到的矿石
      let hit: Mineral | null = null;
      let hitT = Infinity;
      const abx = next.x - prev.x;
      const aby = next.y - prev.y;
      const abLen2 = abx * abx + aby * aby || 1e-6;
      for (const m of minerals) {
        if (m.radius <= 0) continue;
        const acx = m.x - prev.x;
        const acy = m.y - prev.y;
        let t = (acx * abx + acy * aby) / abLen2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = prev.x + abx * t;
        const py = prev.y + aby * t;
        const rr = m.radius + RULES.hookRadius * s;
        const dx = m.x - px;
        const dy = m.y - py;
        if (dx * dx + dy * dy <= rr * rr && t < hitT) {
          hitT = t;
          hit = m;
        }
      }

      if (hit) {
        // 让钩头停在接触点，随后立即开始收回
        this.length = prevLen + (nextLen - prevLen) * hitT;
        this.attached = hit;
        this.state = 'retract';
        result.hit = hit;
        return result;
      }

      const outOfX = Math.abs(next.x) > this.layout.width / 2 - 8 * s;
      const outOfY = next.y < -this.layout.height / 2 + 10 * s;
      if (this.length >= this.layout.maxRope || outOfX || outOfY) {
        this.state = 'retract';
      }
      return result;
    }

    // retract
    const base = RULES.retractBase * s;
    const speed = this.attached
      ? Math.max(RULES.retractMin * s, base / this.attached.weight)
      : base * RULES.emptyRetractFactor;
    this.length -= speed * dt;

    if (this.length <= this.layout.minLength) {
      this.length = this.layout.minLength;
      if (this.attached) {
        result.collected = this.attached;
        this.attached = null;
      }
      this.state = 'swing';
    }
    return result;
  }
}
