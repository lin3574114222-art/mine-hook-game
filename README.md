# 矿洞淘金（mine-hook-game）

黄金矿工式休闲小游戏：摆动的抓钩、60 秒限时达标、关卡递进、三星评价。基于 **Cocos Creator 3.8 + TypeScript**，面向**微信小游戏**，包含激励视频 / 插屏 / Banner 三套广告能力的合规接入封装，以及一个零依赖、可直接在浏览器里玩的 Web 预览。

> 当前工程状态：核心玩法、Cocos 组件、微信平台封装、Web 预览与 15 项自动化测试均已完成并通过本地校验；尚未在 Cocos Creator 编辑器内实际打开运行（场景与 `.meta` 为按 3.8 格式手写），首次打开请按下方《用 Cocos Creator 打开》一节核对。

---

## 一、玩法

| 项目 | 规则 |
| --- | --- |
| 单局时长 | 60 秒（`RULES.roundTime`） |
| 操作 | 点击 / 触摸屏幕任意位置发射抓钩；钩子按 ±78° 往返摆动，触底、触边或达到最大绳长自动收回 |
| 计分 | 抓到矿石获得其分值；通关时每剩余 1 秒额外 +2 分 |
| 通关条件 | 得分 ≥ 关卡目标分 |
| 星级 | 得分 ≥ 目标 ×1.25 为二星，≥ 目标 ×1.6 为三星 |
| 失败兜底 | 未达标可看激励视频续时 10 秒再冲一次（每局 1 次） |
| 关卡 | 关卡无限递进；目标分 = 该关矿脉基准总值 × 占比（0.42 起，逐关递增，上限 0.62） |

### 矿石表（`assets/scripts/core/config.ts` → `MINERAL_DEFS`）

| 矿石 | 分值 | 重量 | 半径 | 说明 |
| --- | --- | --- | --- | --- |
| 碎石 stone | 15 | 1.2 | 24 | 基础填充 |
| 小金块 goldSmall | 55 | 1.6 | 27 | 主力得分 |
| 大金块 goldLarge | 130 | 3.2 | 41 | 高价值、收钩慢 |
| 钻石 diamond | 320 | 2.4 | 27 | 稀有高分 |
| 巨岩 rock | 30 | 4.8 | 44 | 收益低、极重，用来制造“陷阱” |
| 神秘袋 bag | 60–260 随机 | 2.6 | 27 | 随机分值 |

抓钩收回速度 = `retractBase / 重量`（下限 `retractMin`），空钩收回额外 ×1.35，因此“抓大金块还是顺手带小石头”是核心取舍。关卡由确定性随机（`mulberry32`）生成，同一关布局可复现、便于测试。

**手感与密度参数**（`RULES` / `mineralCounts`）：钩爪视觉放大 1.9 倍、钩头判定半径 24px（750 宽基准，命中更宽容），矿石最小间隙 12px；每关矿石数量第 1 关 22 个、随关卡增长最多 37 个，目标分按矿脉基准总值同步提高，难度曲线保持一致。

---

## 二、快速体验

### 1. Web 预览（无需 Cocos 编辑器）

```bash
cd mine-hook-game
pnpm install            # 或 npm install
pnpm run build:preview  # 生成单文件 preview/index.html（约 45 KB）
```

用浏览器打开 `preview/index.html`（或任意静态服务器托管）。预览端复用 `assets/scripts/core/` 下的同一套玩法、布局与广告策略代码，并模拟了广告流程：

- 激励视频：模拟 2.2 秒播放，可选择「看完领取」或「中途退出」；
- 插屏：模拟 1.5 秒，按真实频控策略触发；
- Banner：底部显示占位条，仅主菜单与结算页出现，游戏中隐藏。

### 2. 自动化校验

```bash
pnpm run typecheck   # tsc 严格模式类型检查（独立 tsconfig.check.json）
pnpm test            # 15 项核心逻辑测试（tsx --test）
```

测试覆盖：关卡布局确定性与不重叠 / 不越界、多分辨率适配、目标分单调性、抓钩命中与空钩收回、重物更慢、完整通关流程、复活 / 加时 / 翻倍各限一次、广告期间暂停、插屏频控、存档读写、机器人连续通关 1–12 关、按钮命中检测。

---

## 三、用 Cocos Creator 打开与构建

1. 安装 **Cocos Creator 3.8.x**（工程声明 `creator.version: 3.8.0`，类型检查基于 `@cocos/creator-types 3.8.8`）。
2. 在 Dashboard 中选择「导入」，指向本目录 `mine-hook-game/`（含 `assets/`、`settings/`、`package.json` 的目录）。
3. 首次导入编辑器会生成 `library/`、`temp/` 并重新导入资源，打开场景 `assets/scenes/Main.scene`。
4. 场景结构：`Canvas`（750×1334，`FIXED_WIDTH`）挂载组件脚本 `GameRoot`；`GameRoot` 在运行时用代码创建全部节点（`Bg / Field / Hook / Hud / Menu / Popup / Fx`）、`Graphics` 矢量绘制与 `Label` 文本。
5. 构建微信小游戏：菜单「项目 → 构建发布 → 微信小游戏」，填入自己的 AppID，设备方向选竖屏。
   - 若首次打开时场景未能正确关联 `GameRoot`（手写场景与编辑器版本差异），修复方法：新建场景 → 在 Canvas 上添加 `GameRoot` 组件 → 保存为 `Main.scene` 即可，其余资源不受影响。
6. 生成的小游戏工程用「微信开发者工具」打开，真机预览。

> 本项目没有任何图片、音频素材：矿工、矿石、抓钩、UI、弹窗全部由 `cc.Graphics` 矢量绘制（`assets/scripts/game/CocosDraw.ts`），音效由 WebAudio 实时合成（`assets/scripts/core/Synth.ts`），因此包体极小、无资源加载等待。

### 目录结构

```
mine-hook-game/
├── assets/
│   ├── scenes/Main.scene              # 唯一场景（Canvas + GameRoot）
│   └── scripts/
│       ├── core/                      # 与引擎无关的纯 TS 核心层（可单测）
│       │   ├── config.ts              # 数值表、规则、广告策略参数
│       │   ├── types.ts               # 公共类型
│       │   ├── rng.ts / layout.ts     # 确定性随机、响应式布局
│       │   ├── LevelGenerator.ts      # 关卡生成与目标分
│       │   ├── Hook.ts                # 抓钩状态机与线段-圆碰撞
│       │   ├── GameCore.ts            # 游戏主状态机、计分、结算、存档
│       │   ├── AdsPolicy.ts           # 插屏频控
│       │   ├── UiLayout.ts            # 按钮 / 弹窗 / 菜单几何与命中检测
│       │   ├── Shapes.ts              # 矿石轮廓点集
│       │   └── Synth.ts               # 音效合成
│       ├── game/                      # Cocos 渲染与输入层
│       │   ├── CocosDraw.ts           # Graphics 矢量绘制
│       │   └── GameRoot.ts            # 组件：节点搭建、输入、Tween、联动广告
│       └── platform/WxPlatform.ts     # 微信广告 / 存档 / 震动 / 生命周期封装
├── preview/                           # Web 可玩预览（不参与小游戏打包）
├── tests/core.test.ts                 # 核心逻辑测试
├── tools/build-preview.mjs            # esbuild 打包内联预览
├── types/cc.d.ts、tsconfig*.json
└── settings/                          # Cocos 工程设置（设计分辨率等）
```

### 架构分层

```
输入(触摸) ─┐
            ▼
   GameCore（纯逻辑状态机） ──► GameEvent[] ──► GameRoot（渲染/音效/粒子/震动/广告层）
            ▲                                         │
            │                                         ▼
    UiLayout（按钮矩形）                       Services 接口
                                              ├─ Web 预览：模拟广告 + localStorage
                                              └─ 微信：WxPlatform（Rewarded / Interstitial / Banner）
```

- `GameCore` 不 import 任何 `cc` 或 `wx`，所有外部能力通过 `Services` 接口注入，因此同一套逻辑既跑在 Cocos 里，也跑在浏览器预览与 Node 测试里。
- 广告播放期间 `GameCore.busy = true`，游戏计时与抓钩逻辑暂停，广告结束（或超时）后恢复，避免“看广告时被判定超时”。

---

## 四、广告接入与变现策略

### 广告位配置

在 `assets/scripts/platform/WxPlatform.ts` 顶部填写自己的广告位 ID（微信公众平台 → 流量主 → 广告管理）：

```ts
export const WX_ADS = {
  rewardedUnitId: 'adunit-rewarded-xxxxxxxx',     // 激励视频：加时 / 复活 / 翻倍共用
  interstitialUnitId: 'adunit-interstitial-xxxxxxxx', // 插屏
  bannerUnitId: 'adunit-banner-xxxxxxxx',         // Banner
};
```

三处均保留占位符（`xxxxxxxx`）时自动视为“未配置”：广告能力直接跳过——不弹广告、不发奖、不阻塞流程，方便开发调试与审核前自测。

| 场景 | 广告类型 | 触发时机 | 奖励 / 结果 |
| --- | --- | --- | --- |
| 通关结算 | 激励视频 | 点击「看视频 金币翻倍」 | 本局金币 ×2，每局 1 次 |
| 关卡内 | 激励视频 | 点击 HUD「加时 +5 秒」 | 时间 +5 秒，每局 1 次（按钮即消失） |
| 失败结算 | 激励视频 | 点击「看视频 +10 秒 继续」 | 时间重置为 10 秒继续本关，每局 1 次 |
| 通过关卡后 | 插屏 | 进入下一关 / 返回主页时按频控判断 | 无奖励 |
| 主菜单、结算页 | Banner | 菜单与结算弹窗展示，进入游戏隐藏 | 无奖励 |

### 插屏频控（`assets/scripts/core/AdsPolicy.ts` + `AD_POLICY`）

- 每通过 **2 关**才尝试一次插屏；
- 新会话前 **60 秒**内不弹；
- 两次插屏间隔 **≥ 70 秒**；
- 刚看完激励视频后 **20 秒**冷却期内不弹（避免“看完视频立刻又弹广告”）。

### 合规注意（避免提审驳回）

- 广告均为**用户主动点击**触发（激励视频），不存在强制播放或误触诱导；按钮文案明确写出奖励与「看视频」字样。
- 插屏只在结算后的自然节点、且满足频控时弹出，不在游戏进行中打断。
- Banner 不在游戏进行中显示，不遮挡操作区；展示按 `onResize` 贴底居中并适配安全区。
- 微信 API 与最低基础库版本：

| API | 用途 | 最低基础库 |
| --- | --- | --- |
| `wx.createRewardedVideoAd` | 激励视频 | 2.0.4 |
| `wx.createInterstitialAd` | 插屏 | 2.6.0 |
| `wx.createBannerAd` | Banner | 2.0.4 |
| `wx.createWebAudioContext` | 音效合成（缺失则静默无声） | 2.15.0 |
| `wx.vibrateShort` | 命中震动（缺失则跳过） | 2.13.0 |
| `wx.setStorageSync / getStorageSync` | 本地存档 | 1.0.0 |
| `wx.setKeepScreenOn` | 游戏内常亮 | 2.0.4 |
| `wx.onShow / wx.onHide` | 前后台暂停 / 刷新广告 | 1.0.0 |

- 激励视频通过 `onClose(res)` 的 `res.isEnded` 判断是否完整观看，未看完不发奖；各广告均有超时兜底（激励视频 120 秒、插屏 8 秒），广告拉取失败或 SDK 异常不会卡死流程。
- 所有 `wx` 调用均有 `try/catch` 与降级，非微信环境（浏览器预览）自动回落到模拟实现。

---

## 五、性能设计要点（量化）

| 指标 | 现状 / 目标 | 做法 |
| --- | --- | --- |
| 资源包体 | 无图片 / 音频资源，仅脚本 | 全矢量 `Graphics` 绘制 + WebAudio 合成音效；预览单文件约 45 KB |
| 场景节点 | 固定层级、无动态实例化爆炸 | 矿石 / 粒子 / 飘字均在固定节点上用 `Graphics` 重绘，飘字池复用 |
| DrawCall | 约 10–20（按层） | 每层合并到一个 `Graphics`，HUD 文本用少量 `Label` |
| 首屏加载 | 无远程资源，脚本加载即进入菜单 | 不依赖 `resources` 异步加载 |
| 逻辑开销 | 每帧 O(矿石数)（每关 ≤ 约 20 个） | 抓钩碰撞用线段-圆解析检测，无物理引擎 |
| 帧率目标 | 60 FPS（低端机 ≥ 45 FPS） | `dt` 上限钳制，切后台自动暂停 |

真机调试时建议重点看：低端安卓机型的 `Graphics` 重绘频率、同屏 `Label` 数量、切后台恢复后的计时是否正确、广告回调在弱网下是否超时恢复。

---

## 六、提审上线 CheckList

- [ ] 在 `WxPlatform.ts` 填入真实广告位 ID，并在微信公众平台开通流量主
- [ ] 替换 `package.json` 中的 `uuid` 与项目名，填写自己的 AppID
- [ ] 真机验证：菜单 → 游戏 → 通关 → 翻倍 → 下一关 → 失败 → 复活 → 返回主页完整链路
- [ ] 真机验证：广告加载失败 / 中途关闭 / 弱网超时时流程不卡死、不发奖
- [ ] 真机验证：切后台 10 秒再回来，计时不跳变（应暂停）
- [ ] 核对隐私协议与类目：休闲消除 / 益智类目可直接选择“休闲益智”
- [ ] 版本说明与截图准备：竖屏、含实际玩法画面，不用“国家 / 微信 / 官方”等字样
- [ ] 自测插屏不连续弹出、Banner 不遮挡按钮

---

## 七、后续可扩展方向

- 道具系统（炸药、强力钩、瞄准器）与金币商店，消耗本局金币
- 每日挑战 / 无尽模式与排行榜
- 更多矿石与关卡主题（冰层、熔岩），按 `MINERAL_DEFS` + 生成权重扩展
- 微信好友分享复活、订阅消息召回

## 许可证

MIT（如用于商业发行请自行替换为你自己的版权声明）。
