import test from 'node:test';
import assert from 'node:assert/strict';
import { GameCore } from '../assets/scripts/core/GameCore';
import { computeLayout } from '../assets/scripts/core/layout';
import { generateLevel, mineralCounts } from '../assets/scripts/core/LevelGenerator';
import { MINERAL_DEFS, RULES, SAVE_VERSION, AD_POLICY } from '../assets/scripts/core/config';
import { getButtons, hitButton, getPopupLayout, getMenuLayout } from '../assets/scripts/core/UiLayout';
import { Hook } from '../assets/scripts/core/Hook';
import { AdsPolicy } from '../assets/scripts/core/AdsPolicy';
import type { RewardPlacement, SaveData, Services } from '../assets/scripts/core/types';

const layout = computeLayout(750, 1334);

function fakeServices(opts: { reward?: boolean; inter?: () => Promise<void>; now?: () => number } = {}) {
  const calls: { rewarded: RewardPlacement[]; interstitial: number; saved: SaveData[] } = {
    rewarded: [],
    interstitial: 0,
    saved: [],
  };
  let rewardOk = opts.reward ?? true;
  const services: Services = {
    async rewarded(p) {
      calls.rewarded.push(p);
      return rewardOk;
    },
    async interstitial() {
      calls.interstitial += 1;
      if (opts.inter) await opts.inter();
    },
    save(d) {
      calls.saved.push(d);
    },
  };
  return {
    services,
    calls,
    setReward(v: boolean) {
      rewardOk = v;
    },
  };
}

/** 简单机器人：瞄准“性价比最高”的可达矿石，角度对齐时发射 */
function playBot(core: GameCore, maxSteps = 5000): void {
  const dt = 1 / 60;
  const hook = core.hook;
  let steps = 0;
  while (core.phase === 'playing' && steps < maxSteps) {
    if (hook.state === 'swing' && core.minerals.length > 0) {
      let best: { angle: number; score: number } | null = null;
      for (const m of core.minerals) {
        const dx = m.x - layout.pivotX;
        const dy = layout.pivotY - m.y;
        const dist = Math.hypot(dx, dy);
        const ang = Math.atan2(dx, dy);
        if (Math.abs(ang) > RULES.maxAngle * 0.98) continue;
        if (dist > layout.maxRope - m.radius * 0.5) continue;
        const total = Math.hypot(m.x - layout.pivotX, m.y - layout.pivotY);
        const speed = Math.max(RULES.retractMin, RULES.retractBase / m.weight);
        const cost = total / RULES.extendSpeed + total / speed;
        const sc = m.value / Math.max(0.5, cost);
        if (!best || sc > best.score) best = { angle: ang, score: sc };
      }
      if (best && Math.abs(hook.angle - best.angle) < 0.032) {
        core.shoot();
      }
    }
    core.update(dt);
    steps++;
  }
}

// ---------------------------------------------------------------- 关卡生成

test('关卡布局：同关卡确定可复现，矿石不越界、不重叠', () => {
  for (let lv = 1; lv <= 30; lv++) {
    const a = generateLevel(lv, layout);
    const b = generateLevel(lv, layout);
    assert.deepEqual(a.target, b.target, `lv${lv} target deterministic`);
    assert.deepEqual(
      a.minerals.map((m) => [m.type, Math.round(m.x * 100), Math.round(m.y * 100), m.value]),
      b.minerals.map((m) => [m.type, Math.round(m.x * 100), Math.round(m.y * 100), m.value]),
      `lv${lv} minerals deterministic`,
    );

    const f = layout.field;
    for (const m of a.minerals) {
      assert.ok(m.x - m.radius >= f.minX - 0.5, `lv${lv} mineral inside left`);
      assert.ok(m.x + m.radius <= f.maxX + 0.5, `lv${lv} mineral inside right`);
      assert.ok(m.y - m.radius >= f.minY - 0.5, `lv${lv} mineral inside bottom`);
      assert.ok(m.y + m.radius <= f.maxY + 0.5, `lv${lv} mineral inside top`);
      assert.ok(m.weight > 0 && m.value > 0 && m.radius > 0);
    }

    // 允许兜底挤压时极少量重叠，但任意两块中心距不应小于半径和的 70%
    for (let i = 0; i < a.minerals.length; i++) {
      for (let j = i + 1; j < a.minerals.length; j++) {
        const m1 = a.minerals[i];
        const m2 = a.minerals[j];
        const d = Math.hypot(m1.x - m2.x, m1.y - m2.y);
        assert.ok(d >= (m1.radius + m2.radius) * 0.7, `lv${lv} overlap ${m1.id}/${m2.id}`);
      }
    }
  }
});

test('关卡数值：目标随关卡增长且始终低于总产出', () => {
  let prevTarget = 0;
  for (let lv = 1; lv <= 30; lv++) {
    const spec = generateLevel(lv, layout);
    assert.ok(spec.target >= 100);
    assert.ok(spec.target < spec.totalValue, `lv${lv} target ${spec.target} < total ${spec.totalValue}`);
    assert.ok(spec.target >= prevTarget, `lv${lv} target monotonic`);
    assert.equal(spec.time, RULES.roundTime);
    prevTarget = spec.target;
    const counts = mineralCounts(lv);
    assert.equal(
      spec.minerals.length,
      Object.values(counts).reduce((a, b) => a + b, 0),
      'mineral count matches table',
    );
  }
  // 神秘袋价值在 60~260 且为 5 的倍数
  for (let lv = 1; lv <= 10; lv++) {
    for (const m of generateLevel(lv, layout).minerals) {
      if (m.type === 'bag') {
        assert.ok(m.value >= 60 && m.value <= 260 && m.value % 5 === 0);
      } else {
        assert.equal(m.value, MINERAL_DEFS[m.type].value);
      }
    }
  }
});

test('布局自适应：高屏机型矿石区域更高且不越界', () => {
  for (const [w, h] of [
    [750, 1334],
    [750, 1624],
    [720, 1280],
    [828, 1792],
  ] as const) {
    const l = computeLayout(w, h);
    const spec = generateLevel(5, l);
    assert.ok(l.field.maxY > l.field.minY);
    for (const m of spec.minerals) {
      assert.ok(m.x - m.radius >= l.field.minX - 0.5);
      assert.ok(m.x + m.radius <= l.field.maxX + 0.5);
      assert.ok(m.y - m.radius >= l.field.minY - 0.5);
      assert.ok(m.y + m.radius <= l.field.maxY + 0.5);
    }
  }
});

// ---------------------------------------------------------------- 抓钩物理

test('抓钩：摆角受限于最大角度', () => {
  const hook = new Hook(layout);
  for (let i = 0; i < 600; i++) {
    hook.update(1 / 60, []);
    assert.ok(Math.abs(hook.angle) <= RULES.maxAngle + 1e-6);
  }
});

test('抓钩：正下方矿石可被发射-命中-收回并计分', () => {
  const hook = new Hook(layout);
  const mineral = {
    id: 1,
    type: 'goldSmall' as const,
    x: layout.pivotX,
    y: layout.pivotY - 360,
    radius: 27,
    value: 55,
    weight: 1.6,
    rot: 0,
    seed: 1,
  };
  let hit = false;
  let collected = false;
  hook.shoot();
  assert.equal(hook.state, 'extend');
  for (let i = 0; i < 600 && !collected; i++) {
    const res = hook.update(1 / 60, [mineral]);
    if (res.hit) hit = true;
    if (res.collected) collected = true;
  }
  assert.equal(hit, true);
  assert.equal(collected, true);
  assert.equal(hook.state, 'swing');
  assert.ok(Math.abs(hook.length - layout.minLength) < 1e-6);
});

test('抓钩：空钩触底/触边自动收回，重物收回更慢', () => {
  const hook = new Hook(layout);
  hook.angle = Math.PI / 2 - 0.01; // 朝右
  hook.length = layout.minLength;
  hook.state = 'swing';
  hook.dir = 1;
  hook.shoot();
  let sawRetract = false;
  for (let i = 0; i < 300; i++) {
    hook.update(1 / 60, []);
    if (hook.state === 'retract') {
      sawRetract = true;
      break;
    }
  }
  assert.equal(sawRetract, true);

  // 重量越大，收回速度越慢
  const measure = (weight: number) => {
    const h = new Hook(layout);
    h.angle = 0;
    h.state = 'extend';
    h.length = layout.minLength;
    h.update(1 / 60, []); // no-op extend for setup
    h.state = 'retract';
    h.attached = {
      id: 9,
      type: 'rock',
      x: 0,
      y: 0,
      radius: 44,
      value: 30,
      weight,
      rot: 0,
      seed: 1,
    };
    h.length = 400;
    const before = h.length;
    h.update(0.1, []);
    return before - h.length;
  };
  assert.ok(measure(1.2) > measure(3.2));
  assert.ok(measure(3.2) > measure(4.8));
});

// ---------------------------------------------------------------- 游戏流程

test('核心流程：开始关卡、通关、下一关、失败、重试', async () => {
  const f = fakeServices();
  const core = new GameCore({ services: f.services, layout });
  assert.equal(core.phase, 'menu');
  assert.equal(core.maxLevel, 1);
  assert.ok(core.minerals.length > 0, '菜单背景有矿石');

  core.startFromMenu();
  assert.equal(core.phase, 'playing');
  assert.equal(core.level, 1);
  assert.equal(core.timeLeft, RULES.roundTime);
  assert.ok(core.target > 0);

  // 机器人打通第 1 关
  playBot(core);
  assert.equal(core.phase, 'clear', 'bot should clear level 1');
  assert.ok(core.score >= core.target);
  assert.ok(core.stars >= 1 && core.stars <= 3);
  assert.equal(core.maxLevel, 2);
  assert.equal(core.totalCoins, core.score);
  assert.ok(core.timeBonus > 0);
  assert.equal(f.calls.saved.at(-1)?.maxLevel, 2);

  // 下一关（第 1 关不触发插屏）
  await core.nextLevel();
  assert.equal(core.phase, 'playing');
  assert.equal(core.level, 2);
  assert.equal(f.calls.interstitial, 0);

  // 直接耗尽时间触发失败
  core.timeLeft = 0.01;
  core.update(0.05);
  assert.equal(core.phase, 'fail');
  const coinsAtFail = core.totalCoins;

  // 重试保留金币，重置局内状态
  core.retry();
  assert.equal(core.phase, 'playing');
  assert.equal(core.score, 0);
  assert.equal(core.totalCoins, coinsAtFail);
  assert.equal(core.reviveUsed, false);
});

test('激励视频：失败续时 10 秒（每关一次），放弃不发奖', async () => {
  const f = fakeServices();
  const core = new GameCore({ services: f.services, layout });
  core.startFromMenu();
  core.timeLeft = 0.01;
  core.update(0.05);
  assert.equal(core.phase, 'fail');

  // 看广告失败 → 仍失败
  f.setReward(false);
  await core.requestRevive();
  assert.equal(core.phase, 'fail');
  assert.equal(core.reviveUsed, false);

  // 看广告成功 → 恢复 10 秒
  f.setReward(true);
  await core.requestRevive();
  assert.equal(core.phase, 'playing');
  assert.equal(core.reviveUsed, true);
  assert.equal(core.timeLeft, RULES.reviveTime);
  assert.ok(f.calls.rewarded.includes('revive'));

  // 再来一次失败：不能二次复活
  core.timeLeft = 0.01;
  core.update(0.05);
  assert.equal(core.phase, 'fail');
  const before = f.calls.rewarded.length;
  await core.requestRevive();
  assert.equal(f.calls.rewarded.length, before);
  assert.equal(core.phase, 'fail');
});

test('激励视频：加时 +5 秒每关一次；金币翻倍只发一次', async () => {
  const f = fakeServices();
  const core = new GameCore({ services: f.services, layout });
  core.startFromMenu();
  const t0 = core.timeLeft;
  await core.requestBonusTime();
  assert.equal(core.bonusUsed, true);
  assert.ok(core.timeLeft > t0);
  await core.requestBonusTime();
  assert.equal(f.calls.rewarded.filter((p) => p === 'bonus_time').length, 1);

  // 强制通关
  playBot(core);
  assert.equal(core.phase, 'clear');
  const afterClear = core.totalCoins;
  const score = core.score;
  await core.requestDoubleReward();
  assert.equal(core.doubled, true);
  assert.equal(core.totalCoins, afterClear + score);
  await core.requestDoubleReward();
  assert.equal(core.totalCoins, afterClear + score);
  assert.equal(f.calls.rewarded.filter((p) => p === 'double_reward').length, 1);
});

test('激励视频播放期间逻辑暂停（busy）', async () => {
  let release: (() => void) | null = null;
  const calls = { rewarded: [] as RewardPlacement[] };
  const services: Services = {
    rewarded(p) {
      calls.rewarded.push(p);
      return new Promise<boolean>((resolve) => {
        release = () => resolve(true);
      });
    },
    async interstitial() {},
    save() {},
  };
  const core = new GameCore({ services, layout });
  core.startFromMenu();
  const pending = core.requestBonusTime();
  assert.equal(core.busy, true);
  const timeBefore = core.timeLeft;
  core.update(0.05);
  core.shoot();
  assert.equal(core.timeLeft, timeBefore, '广告期间时间不走');
  assert.equal(core.hook.state, 'swing', '广告期间不能发射');
  release!();
  await pending;
  assert.equal(core.busy, false);
  assert.equal(core.bonusUsed, true);
});

// ---------------------------------------------------------------- 广告策略

test('插屏策略：偶数关、会话前 60s、间隔 70s、看完激励 20s 内不弹', () => {
  let now = 1_000_000;
  const policy = new AdsPolicy(() => now);

  // 第 1 关
  assert.equal(policy.shouldShowInterstitial(1), false);
  // 第 2 关但会话未满 60s
  now += 10_000;
  assert.equal(policy.shouldShowInterstitial(2), false);
  // 满 60s 后第 2 关可展示
  now += 55_000;
  assert.equal(policy.shouldShowInterstitial(2), true);
  // 间隔不足
  now += AD_POLICY.interstitialMinIntervalMs - 1;
  assert.equal(policy.shouldShowInterstitial(4), false);
  // 间隔满足
  now += 1;
  assert.equal(policy.shouldShowInterstitial(4), true);
  // 刚看完激励视频，20s 内不弹
  now += AD_POLICY.interstitialMinIntervalMs;
  policy.noteReward();
  now += 5_000;
  assert.equal(policy.shouldShowInterstitial(6), false);
  now += AD_POLICY.rewardCooldownMs;
  assert.equal(policy.shouldShowInterstitial(6), true);
  // 奇数关不弹
  now += AD_POLICY.interstitialMinIntervalMs;
  assert.equal(policy.shouldShowInterstitial(7), false);
});

test('nextLevel 按策略拉起插屏，并等待其结束再开下一关', async () => {
  let now = 5_000_000;
  let resolveInter: (() => void) | null = null;
  const calls = { inter: 0 };
  const services: Services = {
    async rewarded() {
      return true;
    },
    interstitial() {
      calls.inter += 1;
      return new Promise<void>((resolve) => {
        resolveInter = resolve;
      });
    },
    save() {},
  };
  // 首次 now 调用用于 policy 的 sessionStart，之后每次 +100s
  let first = true;
  const clock = () => {
    if (first) {
      first = false;
      return now;
    }
    return (now += 100_000);
  };
  const core = new GameCore({ services, layout, now: clock });
  core.startFromMenu();
  playBot(core);
  assert.equal(core.phase, 'clear');
  // 第 1 关后进入第 2 关：不插屏
  await core.nextLevel();
  assert.equal(core.level, 2);
  assert.equal(calls.inter, 0);

  playBot(core);
  assert.equal(core.phase, 'clear', 'bot should clear level 2');
  const pending = core.nextLevel();
  assert.equal(calls.inter, 1, '第 2 关通关后触发插屏');
  assert.equal(core.busy, true);
  assert.equal(core.level, 2, '插屏关闭前不进入下一关');
  await Promise.resolve();
  resolveInter!();
  await pending;
  assert.equal(core.busy, false);
  assert.equal(core.level, 3);
  assert.equal(core.phase, 'playing');
});

// ---------------------------------------------------------------- 存档 / 布局

test('存档读取与写回', () => {
  const f = fakeServices();
  const core = new GameCore({
    services: f.services,
    layout,
    saved: { version: 1, totalCoins: 1234, maxLevel: 6, bestScore: 2500 } as SaveData,
  });
  assert.equal(core.totalCoins, 1234);
  assert.equal(core.maxLevel, 6);
  assert.equal(core.bestScore, 2500);
  assert.equal(core.level, 6);

  core.startFromMenu();
  assert.equal(core.level, 6);
  assert.equal(core.phase, 'playing');
  playBot(core, 8000);
  const snap = core.snapshot();
  assert.equal(snap.version, SAVE_VERSION);
  assert.ok(snap.totalCoins >= 1234);
  assert.ok(f.calls.saved.length >= 1);
});

test('全部关卡可通关性抽查（机器人 1~12 关）', () => {
  for (let lv = 1; lv <= 12; lv++) {
    const f = fakeServices();
    const core = new GameCore({ services: f.services, layout });
    core.startLevel(lv);
    playBot(core, 6000);
    assert.equal(core.phase, 'clear', `lv${lv} should be clearable by bot (score=${core.score}, target=${core.target})`);
  }
});

test('UI 布局：按钮在屏幕范围内且命中检测生效', () => {
  for (const phase of ['menu', 'playing', 'clear', 'fail'] as const) {
    for (const extra of [
      { reviveUsed: false, bonusUsed: false, doubled: false },
      { reviveUsed: true, bonusUsed: true, doubled: true },
    ]) {
      const state = { phase, level: 3, maxLevel: 3, ...extra };
      const buttons = getButtons(state, layout);
      if (phase === 'playing' && extra.bonusUsed) {
        assert.equal(buttons.length, 0, '加时已用完时不再显示广告按钮');
        continue;
      }
      assert.ok(buttons.length > 0, `${phase} has buttons`);
      for (const b of buttons) {
        const r = b.rect;
        assert.ok(r.x - r.w / 2 >= -375 && r.x + r.w / 2 <= 375, `${b.id} in x range`);
        assert.ok(r.y - r.h / 2 >= -667 && r.y + r.h / 2 <= 667, `${b.id} in y range`);
        const hit = hitButton(buttons, r.x, r.y);
        assert.ok(hit !== null, `${b.id} hittable`);
      }
    }
  }
  // 弹窗面板不超出屏幕
  for (const p of ['clear', 'fail'] as const) {
    const pop = getPopupLayout(p, layout);
    assert.ok(pop.panel.y + pop.panel.h / 2 <= layout.height / 2);
    assert.ok(pop.panel.y - pop.panel.h / 2 >= -layout.height / 2);
  }
  const menu = getMenuLayout(layout);
  assert.ok(menu.titleY < layout.height / 2);
});
