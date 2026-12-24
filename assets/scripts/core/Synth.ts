/**
 * 极简合成音效（零音频资源，包体 0 增量）。
 * 预览端传入浏览器 AudioContext；微信端传入 wx.createWebAudioContext()（基础库 >= 2.15.0）。
 * 任何一步失败都会静默忽略，不影响游戏。
 */

export interface AudioCtxLike {
  currentTime: number;
  destination: unknown;
  createOscillator(): any;
  createGain(): any;
  state?: string;
  resume?(): Promise<void>;
}

export class Synth {
  private ctx: AudioCtxLike | null;
  private enabled = true;

  constructor(ctx: AudioCtxLike | null) {
    this.ctx = ctx;
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
  }

  /** 首次用户手势后调用，解锁浏览器音频 */
  unlock(): void {
    try {
      const ctx = this.ctx;
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void ctx.resume();
      }
    } catch {
      /* ignore */
    }
  }

  private tone(
    freq: number,
    dur: number,
    opts: { type?: string; vol?: number; delay?: number; slideTo?: number } = {},
  ): void {
    if (!this.enabled || !this.ctx) return;
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + (opts.delay ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = opts.type ?? 'sine';
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (opts.slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
      }
      const vol = opts.vol ?? 0.08;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* ignore */
    }
  }

  click(): void {
    this.tone(520, 0.06, { type: 'triangle', vol: 0.07 });
  }

  shoot(): void {
    this.tone(190, 0.16, { type: 'square', vol: 0.045, slideTo: 620 });
  }

  hit(): void {
    this.tone(140, 0.1, { type: 'triangle', vol: 0.09, slideTo: 70 });
  }

  collect(value: number): void {
    const base = value >= 120 ? 660 : value >= 50 ? 560 : 420;
    this.tone(base, 0.09, { type: 'triangle', vol: 0.09 });
    this.tone(base * 1.5, 0.12, { type: 'triangle', vol: 0.08, delay: 0.07 });
    if (value >= 120) {
      this.tone(base * 2, 0.16, { type: 'triangle', vol: 0.08, delay: 0.14 });
    }
  }

  bonus(): void {
    this.tone(520, 0.1, { type: 'sine', vol: 0.08 });
    this.tone(780, 0.14, { type: 'sine', vol: 0.08, delay: 0.08 });
  }

  win(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.09, delay: i * 0.09 }));
  }

  fail(): void {
    this.tone(330, 0.22, { type: 'sawtooth', vol: 0.045, slideTo: 180 });
    this.tone(196, 0.3, { type: 'triangle', vol: 0.07, delay: 0.16, slideTo: 120 });
  }
}
