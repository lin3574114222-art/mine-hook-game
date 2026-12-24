/**
 * Cocos Creator 3.8 场景入口组件（挂在 Canvas 节点上）。
 * 负责：节点树/矢量绘制、触摸输入、广告与存档的平台桥接、粒子与飘字表现。
 * 核心玩法全部在 core/GameCore 中，本文件不含任何数值规则。
 */
import {
  _decorator,
  Color,
  Component,
  EventMouse,
  EventTouch,
  Graphics,
  input,
  Input,
  Label,
  LabelOutline,
  Layers,
  Node,
  ResolutionPolicy,
  Tween,
  tween,
  UIOpacity,
  UITransform,
  Vec3,
  view,
} from 'cc';
import { GameCore } from '../core/GameCore';
import { computeLayout } from '../core/layout';
import { getButtons, getMenuLayout, getPopupLayout, hitButton } from '../core/UiLayout';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../core/config';
import { Synth } from '../core/Synth';
import type { ButtonId, Layout, Phase } from '../core/types';
import { WxPlatform } from '../platform/WxPlatform';
import {
  drawBackground,
  drawHook,
  drawHudGraphics,
  drawMenuGraphics,
  drawMineral,
  drawPopupGraphics,
  fillCircle,
  fillRectC,
  hex,
  CREAM,
} from './CocosDraw';

const { ccclass } = _decorator;

const FONT_NUM = 'Arial';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatInt(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function createAudioCtx(): any | null {
  try {
    const g: any = typeof globalThis !== 'undefined' ? globalThis : {};
    if (g.wx && typeof g.wx.createWebAudioContext === 'function') return g.wx.createWebAudioContext();
    const AC = g.AudioContext || g.webkitAudioContext;
    if (AC) return new AC();
  } catch {
    /* ignore */
  }
  return null;
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  maxLife: number;
  size: number;
  color: Color;
  shape: 'circle' | 'rect';
}

interface FloatItem {
  label: Label;
  opacity: UIOpacity;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

@ccclass('GameRoot')
export class GameRoot extends Component {
  private layout!: Layout;
  private core!: GameCore;
  private platform!: WxPlatform;
  private synth!: Synth;

  private bgRoot!: Node;
  private bgG!: Graphics;
  private fieldRoot!: Node;
  private fieldG!: Graphics;
  private hookRoot!: Node;
  private hookG!: Graphics;
  private hudRoot!: Node;
  private hudG!: Graphics;
  private menuRoot!: Node;
  private menuG!: Graphics;
  private popupRoot!: Node;
  private popupG!: Graphics;
  private fxRoot!: Node;
  private fxG!: Graphics;

  private lblLevel!: Label;
  private lblTime!: Label;
  private lblScore!: Label;
  private lblHint!: Label;
  private lblBonus!: Label;

  private lblTitle!: Label;
  private lblSubtitle!: Label;
  private lblCoins!: Label;
  private lblBest!: Label;
  private lblPlay!: Label;
  private lblPlaySub!: Label;

  private lblPopupTitle!: Label;
  private lblPopupScore!: Label;
  private lblPopupSub1!: Label;
  private lblPopupSub2!: Label;
  private lblPopupBtns: Label[] = [];
  private bagLabels: Label[] = [];
  private floats: FloatItem[] = [];
  private particles: FxParticle[] = [];

  private lastPhase: Phase | '' = '';
  private uiSig = '';
  private fieldDirty = true;
  private lastInputAt = 0;
  private time = 0;
  private shake = 0;

  // ---------------------------------------------------------------- 生命周期

  onLoad(): void {
    try {
      view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, ResolutionPolicy.FIXED_WIDTH);
    } catch (e) {
      console.warn('[GameRoot] setDesignResolutionSize failed:', e);
    }
  }

  start(): void {
    let w = DESIGN_WIDTH;
    let h = DESIGN_HEIGHT;
    try {
      const vs = view.getVisibleSize();
      if (vs.width > 0 && vs.height > 0) {
        w = vs.width;
        h = vs.height;
      }
    } catch {
      /* 使用默认设计尺寸 */
    }
    this.layout = computeLayout(w, h);

    this.platform = new WxPlatform();
    this.synth = new Synth(createAudioCtx());
    this.core = new GameCore({
      services: this.platform,
      layout: this.layout,
      saved: this.platform.loadSave(),
    });
    this.platform.bindLifecycle(this.core);

    this.buildNodes();
    this.buildLabels();
    this.buildFloatPool();

    input.on(Input.EventType.TOUCH_START, this.onTouch, this);
    input.on(Input.EventType.MOUSE_DOWN, this.onMouse, this);
  }

  onDestroy(): void {
    input.off(Input.EventType.TOUCH_START, this.onTouch, this);
    input.off(Input.EventType.MOUSE_DOWN, this.onMouse, this);
    this.platform?.destroy?.();
  }

  private layerNode(name: string): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    const ui = n.addComponent(UITransform);
    ui.setContentSize(this.layout.width, this.layout.height);
    this.node.addChild(n);
    return n;
  }

  private graphicsOn(parent: Node, name: string): Graphics {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    const ui = n.addComponent(UITransform);
    ui.setContentSize(this.layout.width, this.layout.height);
    parent.addChild(n);
    return n.addComponent(Graphics);
  }

  private buildNodes(): void {
    this.bgRoot = this.layerNode('Bg');
    this.bgG = this.graphicsOn(this.bgRoot, 'BgG');
    this.fieldRoot = this.layerNode('Field');
    this.fieldG = this.graphicsOn(this.fieldRoot, 'FieldG');
    this.hookRoot = this.layerNode('Hook');
    this.hookG = this.graphicsOn(this.hookRoot, 'HookG');
    this.hudRoot = this.layerNode('Hud');
    this.hudG = this.graphicsOn(this.hudRoot, 'HudG');
    this.menuRoot = this.layerNode('Menu');
    this.menuG = this.graphicsOn(this.menuRoot, 'MenuG');
    this.popupRoot = this.layerNode('Popup');
    this.popupG = this.graphicsOn(this.popupRoot, 'PopupG');
    this.fxRoot = this.layerNode('Fx');
    this.fxG = this.graphicsOn(this.fxRoot, 'FxG');

    drawBackground(this.bgG, this.layout);

    this.hudRoot.active = false;
    this.popupRoot.active = false;
  }

  private makeLabel(
    parent: Node,
    name: string,
    text: string,
    fontSize: number,
    color: Color,
    bold: boolean,
    outline?: { color: Color; width: number },
  ): Label {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    const ui = n.addComponent(UITransform);
    ui.setAnchorPoint(0.5, 0.5);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.22);
    label.isBold = bold;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;
    label.color = color;
    if (outline) {
      const ol = n.addComponent(LabelOutline);
      ol.color = outline.color;
      ol.width = outline.width;
    }
    parent.addChild(n);
    return label;
  }

  private buildLabels(): void {
    const s = this.layout.scale;
    const w = this.layout.width;
    const top = this.layout.height / 2;
    const bottom = -this.layout.height / 2;
    const cream = hex(CREAM);

    // ---------------- HUD
    this.lblLevel = this.makeLabel(
      this.hudRoot,
      'Level',
      '第 1 关',
      24 * s,
      cream,
      true,
    );
    this.lblLevel.node.setPosition(-w / 2 + 92 * s, top - 58 * s, 0);

    this.lblTime = this.makeLabel(this.hudRoot, 'Time', '60s', 26 * s, cream, true);
    this.lblTime.node.setPosition(w / 2 - 69 * s, top - 58 * s, 0);

    this.lblScore = this.makeLabel(this.hudRoot, 'Score', '0 / 0', 48 * s, hex('#ffe08a'), true);
    this.lblScore.node.setPosition(0, top - 122 * s, 0);

    this.lblHint = this.makeLabel(
      this.hudRoot,
      'Hint',
      '点击屏幕发射抓钩',
      24 * s,
      hex(CREAM, 0.82),
      false,
    );
    this.lblHint.node.setPosition(0, bottom + 72 * s, 0);

    this.lblBonus = this.makeLabel(this.hudRoot, 'Bonus', '看视频 +5秒', 25 * s, hex('#043322'), true);
    this.lblBonus.node.active = false;

    // ---------------- 菜单
    const menu = getMenuLayout(this.layout);
    this.lblTitle = this.makeLabel(this.menuRoot, 'Title', '矿洞淘金', 96 * s, hex('#ffd45e'), true, {
      color: hex('#44230a'),
      width: 9 * s,
    });
    this.lblTitle.node.setPosition(0, menu.titleY, 0);

    this.lblSubtitle = this.makeLabel(
      this.menuRoot,
      'Subtitle',
      '60 秒 · 一钩定乾坤',
      26 * s,
      hex(CREAM, 0.82),
      false,
    );
    this.lblSubtitle.node.setPosition(0, menu.subtitleY, 0);

    this.lblCoins = this.makeLabel(this.menuRoot, 'Coins', '0', 30 * s, hex('#ffe08a'), true);
    this.lblCoins.node.setPosition(menu.coinPill.x + 14 * s, menu.coinPill.y, 0);

    this.lblBest = this.makeLabel(this.menuRoot, 'Best', '最高分 0', 22 * s, hex(CREAM, 0.62), false);
    this.lblBest.node.setPosition(0, menu.bestY, 0);

    this.lblPlay = this.makeLabel(this.menuRoot, 'Play', '开始挖矿', 36 * s, hex('#3a2200'), true);
    this.lblPlaySub = this.makeLabel(this.menuRoot, 'PlaySub', '第 1 关', 20 * s, hex('#3a2200', 0.72), true);

    // ---------------- 弹窗
    this.lblPopupTitle = this.makeLabel(this.popupRoot, 'PTitle', '', 60 * s, hex('#ffd45e'), true, {
      color: hex('#4a2508'),
      width: 7 * s,
    });
    this.lblPopupScore = this.makeLabel(this.popupRoot, 'PScore', '', 68 * s, hex('#ffe08a'), true);
    this.lblPopupSub1 = this.makeLabel(this.popupRoot, 'PSub1', '', 23 * s, hex(CREAM, 0.72), false);
    this.lblPopupSub2 = this.makeLabel(this.popupRoot, 'PSub2', '', 24 * s, hex('#ffd98a'), true);
    for (let i = 0; i < 3; i++) {
      this.lblPopupBtns.push(this.makeLabel(this.popupRoot, `PBtn${i}`, '', 30 * s, hex('#3a2200'), true));
    }
    this.lblPopupTitle.node.active = false;
    this.lblPopupScore.node.active = false;
    this.lblPopupSub1.node.active = false;
    this.lblPopupSub2.node.active = false;
    for (const b of this.lblPopupBtns) b.node.active = false;

    // ---------------- 神秘袋问号
    for (let i = 0; i < 4; i++) {
      const q = this.makeLabel(this.fieldRoot, `BagQ${i}`, '?', 28 * s, hex('#f8ecff'), true);
      q.node.active = false;
      this.bagLabels.push(q);
    }
  }

  private buildFloatPool(): void {
    const s = this.layout.scale;
    for (let i = 0; i < 5; i++) {
      const label = this.makeLabel(this.fxRoot, `Float${i}`, '', 36 * s, hex('#fff1cf'), true, {
        color: hex('#281604'),
        width: 5 * s,
      });
      const opacity = label.node.addComponent(UIOpacity);
      label.node.active = false;
      this.floats.push({ label, opacity, x: 0, y: 0, vy: 0, life: 0, maxLife: 1 });
    }
  }

  // ---------------------------------------------------------------- 主循环

  update(dt: number): void {
    if (!this.core) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.time += step;

    this.core.update(step);
    this.syncPhase();
    this.handleEvents();
    this.updateFx(step);
    this.render(step);
  }

  private syncPhase(): void {
    const phase = this.core.phase;
    if (phase === this.lastPhase) return;
    const prev = this.lastPhase;
    this.lastPhase = phase;

    this.menuRoot.active = phase === 'menu';
    this.hudRoot.active = phase === 'playing';
    this.popupRoot.active = phase === 'clear' || phase === 'fail';
    this.uiSig = '';
    this.fieldDirty = true;

    // Banner：仅主菜单/结算页展示，游戏中隐藏（避免遮挡操作）
    if (phase === 'playing') this.platform.hideBanner();
    else this.platform.showBanner();

    if (phase === 'clear' || phase === 'fail') {
      Tween.stopAllByTarget(this.popupRoot);
      this.popupRoot.setScale(0.92, 0.92, 1);
      tween(this.popupRoot)
        .to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
        .start();
    } else if (prev === 'clear' || prev === 'fail') {
      Tween.stopAllByTarget(this.popupRoot);
      this.popupRoot.setScale(1, 1, 1);
    }
  }

  private render(step: number): void {
    const c = this.core;
    const s = this.layout.scale;

    // 命中重物时轻微震屏（仅世界层晃动，HUD 稳定）
    let ox = 0;
    let oy = 0;
    if (this.shake > 0.05) {
      ox = Math.sin(this.time * 83) * this.shake * s;
      oy = Math.cos(this.time * 71) * this.shake * s;
      this.shake = Math.max(0, this.shake - step * 26);
    }
    this.fieldRoot.setPosition(ox, oy, 0);
    this.hookRoot.setPosition(ox, oy, 0);

    if (this.fieldDirty) {
      this.redrawField();
      this.fieldDirty = false;
    }

    drawHook(this.hookG, c, this.time);
    if (c.phase === 'playing') drawHudGraphics(this.hudG, this.layout, c);
    if (c.phase === 'menu') drawMenuGraphics(this.menuG, this.layout, c, this.time);

    this.drawFxGraphics();
    this.syncLabelsIfNeeded();
  }

  private redrawField(): void {
    this.fieldG.clear();
    for (const m of this.core.minerals) drawMineral(this.fieldG, m, this.time);
    this.syncBagLabels();
  }

  private syncBagLabels(): void {
    let idx = 0;
    for (const m of this.core.minerals) {
      if (m.type !== 'bag' || idx >= this.bagLabels.length) continue;
      const l = this.bagLabels[idx++];
      l.node.active = true;
      l.node.setPosition(m.x, m.y - m.radius * 0.1, 0);
      l.fontSize = m.radius;
      l.lineHeight = Math.round(m.radius * 1.2);
    }
    for (let i = idx; i < this.bagLabels.length; i++) this.bagLabels[i].node.active = false;
  }

  // ---------------------------------------------------------------- 标签同步

  private syncLabelsIfNeeded(): void {
    const c = this.core;
    if (!c) return;
    const s = this.layout.scale;
    const sig = [
      c.phase,
      c.level,
      c.score,
      c.target,
      Math.ceil(c.timeLeft),
      c.reviveUsed,
      c.bonusUsed,
      c.doubled,
      c.stars,
      c.timeBonus,
      c.totalCoins,
      c.bestScore,
      c.maxLevel,
      c.shotsFired > 0,
    ].join('|');
    if (sig === this.uiSig) return;
    this.uiSig = sig;

    const top = this.layout.height / 2;

    // ---- HUD
    this.lblLevel.string = `第 ${c.level} 关`;
    const sec = Math.max(0, Math.ceil(c.timeLeft));
    this.lblTime.string = `${sec}s`;
    this.lblTime.color = c.timeLeft <= 10 ? hex('#ff8a8a') : hex(CREAM);
    this.lblScore.string = `${c.score} / ${c.target}`;
    this.lblHint.node.active = c.phase === 'playing' && c.level === 1 && c.shotsFired === 0;

    const buttons = getButtons(c, this.layout);
    const bonusBtn = buttons.find((b) => b.id === 'bonus_time');
    if (bonusBtn && c.phase === 'playing') {
      this.lblBonus.node.active = true;
      this.lblBonus.node.setPosition(bonusBtn.rect.x, bonusBtn.rect.y + 1 * s, 0);
    } else {
      this.lblBonus.node.active = false;
    }

    // ---- 菜单
    const menu = getMenuLayout(this.layout);
    this.lblCoins.string = formatInt(c.totalCoins);
    this.lblCoins.node.setPosition(menu.coinPill.x + 14 * s, menu.coinPill.y, 0);
    this.lblBest.string = `最高分  ${formatInt(c.bestScore)}`;
    const playBtn = buttons.find((b) => b.id === 'play');
    if (playBtn) {
      this.lblPlay.node.setPosition(playBtn.rect.x, playBtn.rect.y + 12 * s, 0);
      this.lblPlaySub.node.setPosition(playBtn.rect.x, playBtn.rect.y - 25 * s, 0);
      this.lblPlaySub.string = `第 ${c.maxLevel} 关`;
    }

    // ---- 弹窗
    if (c.phase === 'clear' || c.phase === 'fail') {
      const isClear = c.phase === 'clear';
      const pl = getPopupLayout(isClear ? 'clear' : 'fail', this.layout);

      this.lblPopupTitle.node.active = true;
      this.lblPopupTitle.string = isClear ? '过关！' : '差一点！';
      const titleSize = (isClear ? 60 : 56) * s;
      this.lblPopupTitle.fontSize = titleSize;
      this.lblPopupTitle.lineHeight = Math.round(titleSize * 1.22);
      this.lblPopupTitle.color = isClear ? hex('#ffd45e') : hex(CREAM);
      this.lblPopupTitle.node.setPosition(0, pl.titleY, 0);

      this.lblPopupScore.node.active = true;
      this.lblPopupScore.string = isClear ? `${c.score} 分` : `${c.score} / ${c.target}`;
      const scoreSize = (isClear ? 68 : 60) * s;
      this.lblPopupScore.fontSize = scoreSize;
      this.lblPopupScore.lineHeight = Math.round(scoreSize * 1.22);
      this.lblPopupScore.color = hex('#ffe08a');
      this.lblPopupScore.node.setPosition(0, pl.scoreY, 0);

      this.lblPopupSub1.node.active = true;
      this.lblPopupSub2.node.active = true;

      if (isClear) {
        this.lblPopupSub1.string = `目标 ${c.target}  ·  时间奖励 +${c.timeBonus}`;
        this.lblPopupSub1.color = hex(CREAM, 0.72);
        this.lblPopupSub1.fontSize = 23 * s;
        this.lblPopupSub1.node.setPosition(0, pl.sub1Y, 0);

        const coinText = c.doubled
          ? `本关金币 +${formatInt(c.score)}（已双倍）`
          : `本关金币 +${formatInt(c.score)}`;
        this.lblPopupSub2.string = coinText;
        this.lblPopupSub2.color = c.doubled ? hex('#7df2c0') : hex('#ffd98a');
        this.lblPopupSub2.fontSize = 24 * s;
        this.lblPopupSub2.node.setPosition(0, pl.sub2Y, 0);
      } else {
        const gap = Math.max(0, c.target - c.score);
        this.lblPopupSub1.string = c.reviveUsed
          ? `还差 ${gap} 分，换个角度再试一次`
          : `还差 ${gap} 分，看视频续 10 秒再冲一次`;
        this.lblPopupSub1.color = hex(CREAM, 0.8);
        this.lblPopupSub1.fontSize = 24 * s;
        this.lblPopupSub1.node.setPosition(0, pl.sub1Y, 0);

        this.lblPopupSub2.string = `本局金币 +${formatInt(c.score)} 已入账`;
        this.lblPopupSub2.color = hex(CREAM, 0.5);
        this.lblPopupSub2.fontSize = 21 * s;
        this.lblPopupSub2.node.setPosition(0, pl.sub2Y, 0);
      }

      // 弹窗按钮文字
      for (let i = 0; i < this.lblPopupBtns.length; i++) {
        const lbl = this.lblPopupBtns[i];
        const btn = buttons[i];
        if (!btn) {
          lbl.node.active = false;
          continue;
        }
        lbl.node.active = true;
        lbl.string = (btn.kind === 'reward' ? '▶ ' : '') + btn.label;
        lbl.node.setPosition(btn.rect.x, btn.rect.y + 1 * s, 0);
        const fs = (btn.kind === 'ghost' ? 26 : 30) * s;
        lbl.fontSize = fs;
        lbl.lineHeight = Math.round(fs * 1.22);
        if (btn.disabled) lbl.color = hex('#ffffff', 0.38);
        else if (btn.kind === 'primary') lbl.color = hex('#3a2200');
        else if (btn.kind === 'reward') lbl.color = hex('#043322');
        else if (btn.kind === 'ghost') lbl.color = hex(CREAM, 0.78);
        else lbl.color = hex(CREAM);
      }

      drawPopupGraphics(this.popupG, this.layout, c);
    }
  }

  // ---------------------------------------------------------------- 输入

  private onTouch(e: EventTouch): void {
    const now = Date.now();
    if (now - this.lastInputAt < 60) return;
    this.lastInputAt = now;
    try {
      this.synth.unlock();
    } catch {
      /* ignore */
    }
    const p = e.getUILocation();
    this.handleTap(p.x - this.layout.width / 2, p.y - this.layout.height / 2);
  }

  private onMouse(e: EventMouse): void {
    const now = Date.now();
    if (now - this.lastInputAt < 60) return;
    this.lastInputAt = now;
    try {
      this.synth.unlock();
    } catch {
      /* ignore */
    }
    const p = e.getUILocation();
    this.handleTap(p.x - this.layout.width / 2, p.y - this.layout.height / 2);
  }

  private handleTap(x: number, y: number): void {
    if (!this.core || this.core.busy || this.core.suspended) return;
    const buttons = getButtons(this.core, this.layout);
    const hit = hitButton(buttons, x, y);
    if (hit) {
      if (hit.disabled) return;
      this.synth.click();
      this.onButton(hit.id);
      return;
    }
    if (this.core.phase === 'playing') this.core.shoot();
  }

  private onButton(id: ButtonId): void {
    switch (id) {
      case 'play':
        this.core.startFromMenu();
        break;
      case 'bonus_time':
        void this.core.requestBonusTime();
        break;
      case 'revive':
        void this.core.requestRevive();
        break;
      case 'retry':
        this.core.retry();
        break;
      case 'double':
        void this.core.requestDoubleReward();
        break;
      case 'next':
        void this.core.nextLevel();
        break;
      case 'home':
        this.core.goHome();
        break;
    }
  }

  // ---------------------------------------------------------------- 事件 → 表现

  private handleEvents(): void {
    const c = this.core;
    const s = this.layout.scale;
    const events = c.drainEvents();
    for (const ev of events) {
      switch (ev.type) {
        case 'shoot':
          this.synth.shoot();
          break;
        case 'hit':
          this.fieldDirty = true;
          this.synth.hit();
          this.spawnDust(ev.mineral.x, ev.mineral.y);
          break;
        case 'collect': {
          this.synth.collect(ev.value);
          this.pulseScore();
          const m = ev.mineral;
          const color = m.type === 'diamond' ? '#a8f5ff' : m.type === 'bag' ? '#e0c2ff' : ev.value >= 100 ? '#ffe08a' : '#fff1cf';
          this.addFloat(`+${ev.value}`, 0, this.layout.pivotY + 26 * s, color, (ev.value >= 100 ? 46 : 36) * s);
          const cols =
            m.type === 'diamond'
              ? [hex('#d6fdff'), hex('#7fe3f0'), hex('#ffffff')]
              : m.type === 'bag'
                ? [hex('#d9b8ff'), hex('#f2c94c'), hex('#ffffff')]
                : [hex('#fff1b8'), hex('#ffd45e'), hex('#ffb347')];
          this.spawnSparks(0, this.layout.pivotY - 6 * s, cols, ev.value >= 100 ? 18 : 10);
          if (ev.value >= 100) this.shake = Math.max(this.shake, 5);
          break;
        }
        case 'bonus_time':
          this.synth.bonus();
          this.addFloat('+5秒', 0, this.layout.pivotY + 70 * s, '#7df2c0', 34 * s);
          break;
        case 'revive':
          this.synth.bonus();
          break;
        case 'double':
          this.synth.collect(200);
          this.addFloat(`+${c.score}`, 0, 250 * s, '#7df2c0', 42 * s);
          this.spawnSparks(0, 160 * s, [hex('#7df2c0'), hex('#ffd45e'), hex('#ffffff')], 20);
          break;
        case 'finish':
          if (ev.cleared) {
            this.synth.win();
            this.spawnConfetti();
          } else {
            this.synth.fail();
          }
          break;
      }
    }
  }

  private pulseScore(): void {
    const node = this.lblScore?.node;
    if (!node) return;
    Tween.stopAllByTarget(node);
    node.setScale(1, 1, 1);
    tween(node)
      .to(0.07, { scale: new Vec3(1.15, 1.15, 1) })
      .to(0.14, { scale: new Vec3(1, 1, 1) })
      .start();
  }

  // ---------------------------------------------------------------- 粒子 / 飘字

  private spawnDust(x: number, y: number): void {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 80;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: -160,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        size: 2 + Math.random() * 3,
        color: hex('#d2bea5', 0.8),
        shape: 'circle',
      });
    }
  }

  private spawnSparks(x: number, y: number, colors: Color[], count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.PI * (0.15 + 0.7 * Math.random());
      const sp = 90 + Math.random() * 220;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + 40,
        g: -420,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 2.5 + Math.random() * 3.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: 'circle',
      });
    }
  }

  private spawnConfetti(): void {
    const colors = ['#ffd45e', '#ff8a5c', '#5cf0b8', '#7fe3f0', '#f7ecd7'].map((h) => hex(h));
    const top = this.layout.height / 2;
    for (let i = 0; i < 44; i++) {
      this.particles.push({
        x: (Math.random() - 0.5) * this.layout.width,
        y: top - 20 - Math.random() * 80,
        vx: (Math.random() - 0.5) * 220,
        vy: -40 - Math.random() * 160,
        g: -300,
        life: 1.5 + Math.random() * 0.8,
        maxLife: 2.3,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        shape: 'rect',
      });
    }
  }

  private addFloat(text: string, x: number, y: number, colorHex: string, size: number): void {
    if (this.floats.length === 0) return;
    let item = this.floats.find((f) => f.life <= 0);
    if (!item) item = this.floats[0];
    item.x = x;
    item.y = y;
    item.vy = 78 * this.layout.scale;
    item.life = 1.05;
    item.maxLife = 1.05;
    item.opacity.opacity = 255;
    item.label.node.active = true;
    item.label.node.setPosition(x, y, 0);
    item.label.string = text;
    item.label.fontSize = size;
    item.label.lineHeight = Math.round(size * 1.2);
    item.label.color = hex(colorHex);
  }

  private updateFx(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const f of this.floats) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.label.node.active = false;
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= 1 - 1.6 * dt;
      f.label.node.setPosition(f.x, f.y, 0);
      f.opacity.opacity = Math.round(clamp((f.life / f.maxLife) * 1.6, 0, 1) * 255);
    }
  }

  private drawFxGraphics(): void {
    const g = this.fxG;
    g.clear();
    for (const p of this.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      const alpha = p.shape === 'rect' ? Math.min(1, a * 1.6) : a;
      const col = new Color(p.color.r, p.color.g, p.color.b, Math.round(p.color.a * alpha));
      if (p.shape === 'rect') fillRectC(g, p.x, p.y, p.size, p.size * 0.66, col);
      else fillCircle(g, p.x, p.y, p.size, col);
    }
  }
}
