# Hearthfall（炉火岛）MVP 开发计划

> 版本：v0.3（在 v0.2 基础上：镜头改为鼠标右键拖动自由旋转；接受 10.5–11 周工期，保留点击选中与远处简化画法）· 2026-11-30
> v0.2：160×160、透视镜头、pnpm、两季、保留村民
> 依据：`docs/evaluation.md`、littlecity.io 仓库实读（`yaoderek/littlecity.io` main 分支，提交 `e834832a`，2026-11-30）
> 目标：**一座岛上活 10 天的单人可玩切片**，约 9–11 人周（单人 + AI 辅助），不做联机。

---

## 0. 一页结论

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| 仓库形态 | **pnpm workspaces** monorepo：`packages/style`（画风库）+ `packages/sim`（纯逻辑，无 three.js）+ `apps/game`（Vite 应用） | 比「style + game」两包多拆一层 `sim`：玩法逻辑能在 Node 里无头跑、确定性可测，渲染只读快照 |
| 引入 littlecity | **复制 + 固定上游提交 + 保留 MIT 声明**，不用 git subtree | 要动的是上游标了「FROZEN CONTRACT」的文件（`src/core/grid.ts`、`src/gen/mesh.ts`、`src/render/api.ts`），改动面大，subtree 合并只会持续冲突 |
| 拿什么 | 笔墨 shader（`src/render/shaders/*` 五个文件，零依赖）、顶点池（`pool.ts`/`poolmesh.ts`/`slots.ts`）、透视相机数学（`eyecam.ts`，上游飞行模式）、调色/季节/降水、`MeshBuilder`、`rand`/`mat4`/`style`、昼夜与季节信号 | 这几块依赖干净（见 §4.2 实测依赖） |
| 不拿什么 | `src/render/index.ts`（1908 行，耦合 resolve/scenario/world）、`resolve/`、`rules/`、`townmaker/`、`world/save.ts`、`app/analytics.ts`、`posthog-js`、`.env.production` | 城市建造专用或与生存玩法冲突；新写一个 `createIslandView` 代替 index.ts |
| 地图 | 去掉 48×48 常量，改为运行时 `WorldDims`；MVP 岛 **160×160 列**，16×16 分块（10×10 = 100 块） | 饥荒式探索要比 48 大一个数量级的面积；160 给 10 天留足探索余地，配合透视镜头的视锥剔除 + 远景雾，只画玩家附近约 20–30 块 |
| 镜头 | **透视**跟随镜头（不沿用正交斜俯视），基于上游飞行模式的 `eyecam.ts` | 上游 shader 已经支持透视（飞行模式按片元写线性深度、`uFocal` 按距离算墨线宽），复用度高；详见 §4.5 |
| 实体架构 | 自研轻量 ECS（实体 id + 组件表 + 固定顺序系统），固定 20 Hz 逻辑帧，渲染插值 | 确定性、可序列化、可无头测试；规模（数千实体）不需要第三方 ECS |
| 昼夜 | 沿用 littlecity 的 8 分钟一轮（`src/style/time.ts`：白天 270s / 黄昏 60s / 夜 105s / 黎明 45s） | 10 天 ≈ 80 分钟游戏时长，节奏合适 |
| 季节 | MVP 做 **两季**：暖季（第 1–6 天）+ 霜季入口（第 7–10 天，加简易体温） | 让「季节变化逼你准备」这个核心循环在 10 天内出现一次 |
| 存档 | 重写：`seed + 地形差量 + 实体快照` 的版本化 JSON，存 IndexedDB | 上游存档只存方块，不能复用 |

---

## 1. MVP 范围

### 1.1 10 天切片里「做」的

- **世界**：一座程序化生成的岛（种子决定），3 种地貌（草地 / 林地 / 岩地）+ 沙滩 + 一条可能的河；海是边界。
- **主角**：WASD 移动（相对镜头朝向）+ 左键点击交互 + 右键拖动自由转镜头、滚轮缩放；动作：砍、挖、采、拾、攻击、吃、放置、睡觉（跳过夜晚需要睡袋，MVP 可选）。
- **采集与再生**：树（砍→木头，留树桩，种子→树苗）、石堆（挖→石块、火石）、草丛 / 灌木（采→干草、树枝，会再长）、浆果丛（季节性结果）、胡萝卜类野菜（一次性，可移植）。
- **背包与合成**：15 格背包 + 2 格装备（手、身），堆叠；合成分「随手」和「手作台」两级，约 20 个配方。
- **烹饪**：营火上烤单个食材；「咕嘟锅」（占位名）四格配菜，按食材标签出 6–8 道菜，失败出「糊糊」。
- **三条状态**：饥饿、生命、心情；食物新鲜度（会变质）。
- **昼夜与夜雾**：夜里离开光源太久 → 夜雾把你「推回」最近营火（或出生点）并掉落 1–3 件物品；硬核模式下才扣血致死。
- **季节**：暖季 → 霜季入口；霜季：浆果停产、体温下降，需要营火 / 保暖衣。
- **敌对生物与战斗**：2 种中立/敌对生物 + 1 种猎物（见 §2.10），近战攻击、硬直、击退、掉落。
- **建造**：放置营火、手作台、咕嘟锅、储物箱、木栅栏、一座小屋。
- **村民（最小版）**：建成小屋后第二天早上，1 位动物村民搬来：闲逛、打招呼、每天送 1 件小礼物。
- **死亡**：默认变幽灵，飘回营火复活（掉一半背包在死亡点、心情减半）；开局可选「永久死亡」和「硬核」开关。
- **存档**：自动存档（每天黎明 + 退出时）、单存档位、读档继续。
- **UI**：三个状态表盘、背包栏、合成面板、昼夜/天数钟、简单提示（「天快黑了，生个火吧」）。

### 1.2 「不做」的（明确留到后续）

- 联机；洞穴 / 第二层世界；Boss；四季完整循环；巨型生物
- 科技树多级（只有手作台一级）；农场、养殖、钓鱼（钓鱼可作为 M6 有余力的加分项）
- 村民系统的完整版（多村民、好感、请求、小镇自动生长）
- 移动端触屏操作（保证能打开不崩即可）；多语言（只做简体中文，文案集中在一个表里方便后续 i18n）
- 音乐 / 音效（MVP 静音或用免版权占位音，**不碰 Klei / 任天堂音效**）
- 地图编辑、分享链接、成就、统计埋点（**MVP 不接任何分析服务**）

---

## 2. 系统拆解

所有玩法系统都在 `packages/sim` 里，**不引用 three.js、DOM、`Math.random`、`Date.now`**；只吃「输入命令 + 时间步」，吐「世界状态 + 事件」。

### 2.1 世界生成（`sim/world/gen`）

- 输入：`seed`、`dims`（默认 160×160）、`IslandParams`。
- 参考 littlecity `src/terrain/terrain2.ts`（「角色」：平缓/丘陵/陡峭/群岛 + 0–2 条河）和 `src/terrain/noise.ts`（`valueNoise`、`fbm`、`components`、`distanceFrom`、`coastDistance`），但改成**按 dims 参数化**（上游 `noise.ts` 第 9 行 `N = SIZE_X * SIZE_Z` 写死）。
- 流程：海岸遮罩 → 高度（离散成 0–4 级，保持 littlecity 的「台阶」画风）→ 生物群系（按湿度 × 高度噪声分草地/林地/岩地）→ 河 → 出生点（离海岸 ≥ 6 格的平地）→ 资源散布（泊松盘采样，每群系一张密度表）。
- 输出：`Terrain { dims, height: Uint8Array, biome: Uint8Array, water: Uint8Array }` + 初始实体列表。
- 验收：同种子同结果（哈希快照测试）；出生点 8 格内保证有树、草、石；整岛资源总量在区间内。

### 2.2 实体 / ECS（`sim/ecs`）

- 实体 = 递增整数 id（存档保留）；组件 = `Map<EntityId, T>` 或按需的稠密数组；**系统按固定顺序运行**，保证确定性。
- 核心组件：`Transform`（x, z 连续坐标 + 朝向）、`Body`（碰撞半径）、`Prefab`（引用数据表）、`Health`、`Harvestable`、`Regrow`、`Inventory`、`Equip`、`Brain`（生物 AI 状态机）、`LightSource`、`Burnable`、`Perishable`、`Structure`、`Container`、`Villager`。
- **Prefab 数据驱动**：`sim/content/*.ts` 用 TS 对象定义（类型安全，热重载方便），例如 `TREE_PINE = { harvest: { tool: 'axe', hits: 5, drops: [...] }, regrow: {...}, draw: 'tree.pine' }`。`draw` 字段只是字符串键，由 `apps/game` 映射到画风库里的 part。
- 空间索引：均匀网格桶（4×4 列一桶），用于邻近查询、碰撞、AI 感知。
- 固定 20 Hz 逻辑帧（`TICK = 0.05s`），上游 `TIME.maxStep = 0.1` 的「防跳帧」思想保留：渲染帧积累时间，最多补 4 个 tick。

### 2.3 玩家与动作（`sim/player`、`sim/actions`）

- 输入层把键鼠翻译成**命令**（`Move(dir)`、`Interact(entityId)`、`UseItem(slot)`、`Craft(recipe)`、`Place(prefab, x, z, rot)`、`Attack(target)`），命令进队列，按 tick 消费——测试脚本发同样的命令即可复现一局。
- 动作是带时长的状态：`walkTo → 执行(chop 0.6s × hits) → 完成`，期间可被移动打断；每个动作发事件（`ChopHit`、`ItemGained`），渲染侧据此播放姿势。
- 主角渲染：上游小人约 23px、无脸无动作，不复用 `src/parts/people/person.ts` 的造型；新写主角 part（同样用 `MeshBuilder` 代码绘制）。透视镜头下尺寸按**世界单位**定：主角约 1.1 单位高（上游小人 0.46，见 `eyecam.ts` 注释；一格宽 1、一层高 0.8），在默认镜头距离下屏幕高度约 80–110px（详见 §4.5）；有简单的眼睛，身体拆成 头/身/双臂/工具 5–6 个 slot 做姿势动画（idle、walk、chop、mine、pick、attack、eat、hurt、ghost）。

### 2.4 采集与再生（`sim/systems/harvest.ts`、`regrow.ts`）

- `Harvestable`：所需工具（无 / 斧 / 镐）、次数、掉落表（权重 + 数量区间）、采后变成什么（树→树桩、草丛→「采过的草丛」）。
- `Regrow`：按游戏天数计时，可被季节暂停（浆果在霜季不长）；树桩一段时间后消失，掉落的松果可种成树苗 → 小树 → 大树（三阶段，大树可砍得多）。
- 工具耐久：斧、镐每次使用扣 1，坏了消失。
- 验收：模拟测试「砍 10 棵树 → 种 10 颗松果 → 跑 3 天 → 有 10 棵小树」。

### 2.5 背包与合成（`sim/inventory`、`sim/crafting`）

- 背包：15 格 + 手/身装备格；物品 = `{ id, count, durability?, freshness? }`；堆叠上限按物品；拾取自动合并。
- 配方表：`{ id, inputs, output, station: 'hand' | 'bench', unlock? }`；MVP 约 20 个：斧、镐、火把、营火、手作台、咕嘟锅、储物箱、木栅栏、长矛、木甲、草帽、保暖围巾、睡草席、小屋、背篓（扩 4 格）等。
- 原型阶段用「靠近手作台 3 格内」解锁对应配方，不做「科研」原型解锁。
- 验收：背包不变量（总数守恒、无负数、无超堆叠）的属性测试。

### 2.6 烹饪（`sim/cooking`）

- 营火：单食材烤熟（生肉→烤肉、浆果→烤浆果），回复值提升、保质期变化。
- 咕嘟锅（**原创名占位**，不叫 Crock-Pot）：4 格，食材有标签值（肉度、果度、菜度、蛋度、填充物），菜谱按「条件 + 优先级」匹配，出 6–8 道原创命名菜（例：「烤串串」「果果冻」「菜菜汤」「大杂烩」「暖心炖」），都不匹配出「糊糊」。
- 菜谱是纯函数 `cook(ingredients) → dish`，用表驱动测试覆盖每道菜和边界。
- 只借鉴「标签加权」这一**机制**，菜名、数值、图标全部原创。

### 2.7 饥饿 / 生命 / 心情（`sim/systems/vitals.ts`）

- 饥饿：每天约 −75（上限 150，满肚 2 天），为 0 时每秒扣血。
- 生命：上限 150；受伤、饥饿、硬核夜雾、霜季冻伤扣；吃饭、睡觉、草药回。
- 心情（替代理智）：上限 200；夜里、靠近敌对生物、吃生食/糊糊、淋雨下降；营火旁、白天采花、吃好菜、和村民说话、穿干净衣服上升。
  - 低心情的**表现**：画风库合成 pass 加两个 uniform——`uDesaturate`（褪色）、`uInkJitter`（墨线抖动），由心情曲线驱动；上游 `src/render/shaders/composite.ts` 已有墨线摆动（`LOOK` 里的 pen wobble 参数），在其基础上加时间相关抖动即可。
  - 低心情的**后果**（温柔版）：采集变慢 20%、出现「心里的小雾团」干扰视野；**不**刷出攻击性影怪。
- 霜季体温（简易）：0–70°，离火远、没保暖装备时下降，低于 5° 扣血；营火、围巾、睡草席回温。

### 2.8 昼夜与夜雾（`sim/systems/daycycle.ts`、`nightfog.ts`）

- 时间源：复制 littlecity `src/style/time.ts` 的 TIME 段长和 `src/life/signals.ts` 的思路，但把时钟放进 sim（逻辑帧驱动），渲染只读 `phase`。
- 光源：营火（燃料可添，半径随燃料变化）、火把（手持，耐久按秒）。
- 夜雾规则：夜间离开光源半径 → 「雾值」以 1/秒累积，6 秒预警（画面边缘起雾、心情掉）→ 10 秒时被雾「抱起」送回最近燃着的营火（没有就送回出生点），随机掉落背包 1–3 件物品在原地（第二天可捡回）。硬核模式：改为持续扣血直至死亡。
- 渲染：上游已有夜色调和 `shaders/weather.ts` 的雾；夜雾用屏幕空间雾 + 一层慢速漂动的墨点粒子，强度 = 雾值。

### 2.9 季节（`sim/systems/season.ts`）

- MVP 两季：**暖季**（第 1–6 天）、**霜季**（第 7–10 天，第 10 天后无限延续霜季供测试）。
- 视觉：复用上游 `src/life/season.ts` 的 `SeasonSignal`（`weights`、`cold`、`turn`、`bare`、`blossom`）和 `src/render/season.ts` + `shaders/season.ts`（树叶变色、落叶、积雪）、`src/render/precip.ts` + `shaders/weather.ts`（雨、雪）。上游一季默认 3 个昼夜（`src/style/season.ts` 中 `days: 3`），我们改为由 sim 的天数驱动并映射到 `SeasonSignal`。
- 天气：暖季偶有雨（淋湿 → 心情掉、火易灭），霜季下雪（体温掉）。

### 2.10 敌对生物与简单战斗（`sim/creatures`、`sim/combat`）

原创生物占位：

| 名字（占位） | 行为 | 掉落 |
| --- | --- | --- |
| 跳跳兔 | 猎物，见人就跑，钻洞；陷阱可抓 | 小肉 |
| 刺背猪 | 中立，白天吃草，被打会追击 30 秒 | 肉、硬鬃 |
| 夜爬虫 | 从「丝团巢」里出来，夜里/靠近巢时敌对，成群 2–3 只 | 丝线、小肉 |

- AI：分层状态机（闲逛 / 觅食 / 逃跑 / 追击 / 攻击 / 回巢），感知半径 + 每 0.25 秒决策一次（省 CPU）。
- 战斗：命中判定 = 范围 + 攻击前摇；攻击冷却、伤害、护甲减伤百分比、受击硬直 0.3s、击退；玩家能靠「打一下退一步」走位赢。
- 生成：巢穴定点 + 每天黄昏按天数增量补刷；全岛同时活跃生物上限 150（远离玩家 2 个分块外的生物降频为 1 Hz，视野外的不提交渲染）。

### 2.11 建造（`sim/building`）

- 放置预览：借鉴上游 `src/render/api.ts` 中 `Ghost`（半透明预览 + 非法时红框）的**表现思路**，逻辑重写为连续坐标 + 0.5 格吸附。
- 合法性：不在水上、不与其他建筑 / 资源碰撞、不在生物巢 3 格内。
- MVP 建筑：营火、手作台、咕嘟锅、储物箱（9 格）、木栅栏（可连接成墙）、小屋（3×3 占地，睡觉回心情 + 触发村民）。
- 建筑可拆（返还 50% 材料）、可被火烧（MVP 只有营火周边不会蔓延，**不做**野火）。
- 建筑造型：可复用上游 `src/gen/fence/`、`src/gen/house/` 的绘制手法，但需要从 resolve/plan 体系中剥出来，**M5 评估后再决定**复用还是重画。

### 2.12 存档（`sim/save`）

- 格式：`{ version, seed, dims, day, time, terrainDiff, entities: [{id, prefab, components}], player, settings }`，JSON + `CompressionStream('gzip')` 存 IndexedDB（只存差量：资源节点按「生成时 id」记已采/已变化的，没动过的不存）。
- 版本迁移：`migrations[v] = (old) => new`，每次改格式加一条并配测试。
- 校验：读档时逐字段校验，坏档不崩、提示并保留备份。
- 不复用上游 `src/world/save.ts`（642 行，range coder + deflate，为短链接优化，只存方块）；但上游的 FNV-1a 校验和思路可以借鉴。
- 验收：「存 → 读 → 继续模拟 N tick」与「不存直接模拟 N tick」状态哈希一致。

### 2.13 动物村民（最小版，`sim/villagers`）

- 触发：小屋建成后的下一个黎明，从海边坐小船来 1 位（原创角色占位：狐狸「栗子」）。
- 行为：在小屋 8 格内闲逛、白天会走到玩家身边打招呼（心情 +5，每天一次）、每天早上在门口放 1 件小礼物。
- 不做好感度、对话树、多村民。为后续「复用 littlecity 小镇自动生长和居民系统」留接口（`Villager` 组件 + `village` 事件）。

---

## 3. 目录结构

```text
hearthfall/
├─ package.json                 # 根脚本：pnpm -r / --filter；packageManager: pnpm@10.x（用 corepack 锁定，具体版本以搭骨架时最新稳定版为准）
├─ pnpm-workspace.yaml          # packages: ['packages/*', 'apps/*']
├─ pnpm-lock.yaml
├─ .npmrc                       # 可选：strict-peer-dependencies、link-workspace-packages
├─ tsconfig.base.json
├─ vitest.workspace.ts          # 三个项目：style(unit) / sim(unit+sim) / game(e2e，可选)
├─ eslint.config.js             # sim 包内禁止 Math.random / Date.now / three / DOM
├─ THIRD_PARTY_NOTICES.md       # littlecity MIT 全文 + 来源提交
├─ docs/
│  ├─ evaluation.md
│  ├─ mvp-plan.md               # 本文
│  └─ naming.md                 # 原创命名表 + 法律核对清单
├─ packages/
│  ├─ style/                    # @hearthfall/style：画风库（来自 littlecity，MIT）
│  │  ├─ UPSTREAM.md            # 上游提交 e834832a、每个文件的来源路径和改动说明
│  │  ├─ LICENSE                # littlecity 原 MIT 声明（Copyright (c) 2026 Derek Yao and contributors）
│  │  ├─ src/
│  │  │  ├─ core/               # mat4.ts, rand.ts, style.ts, dims.ts（替代 grid.ts 的常量）
│  │  │  ├─ mesh/               # mesh.ts（MeshBuilder、PATTERN）, airborne.ts, foliage.ts
│  │  │  ├─ render/             # pool.ts, poolmesh.ts, slots.ts, eyecam.ts, follow-cam.ts（新）, grade.ts, season.ts,
│  │  │  │                      # precip.ts, quality.ts, packed.ts, item-kind.ts, rebuild-budget.ts,
│  │  │  │                      # instanced.ts（新）, view.ts（新的 createIslandView）
│  │  │  ├─ shaders/            # surface.ts, composite.ts, ground.ts, season.ts, weather.ts
│  │  │  ├─ looks/              # look.ts, palette.ts, season.ts, time.ts, terrain.ts, ground.ts, wind.ts
│  │  │  ├─ signals/            # SeasonSignal / TimeSignal 类型 + 由外部驱动的适配器
│  │  │  └─ parts/              # 新画的：hero、tree、rock、grass、campfire、pot、creatures…
│  │  └─ gallery/               # 画风库自己的展示页（每个 part 一格，调样式参数）
│  └─ sim/                      # @hearthfall/sim：玩法逻辑，纯 TS，无 three.js
│     └─ src/
│        ├─ ecs/  world/gen/  player/  actions/  systems/  creatures/  combat/
│        ├─ inventory/  crafting/  cooking/  building/  villagers/  save/
│        ├─ content/            # 物品、配方、生物、菜谱、掉落表（数据）
│        └─ testing/            # simulate()、脚本化机器人、状态哈希
└─ apps/
   └─ game/                     # Vite 应用：输入、HUD（DOM）、sim ↔ style 适配、存档 IO
      ├─ index.html
      └─ src/  main.ts  input/  hud/  bridge/（实体 → part / slot / instance）  persist/
```

**为什么三层而不是两层**：如果玩法和渲染都在 `packages/game`，很快会出现系统里读 `THREE.Vector3`、在渲染帧里推进逻辑，确定性测试就没法做。`sim` 独立后，CI 里可以几秒钟跑完「20 个种子 × 10 天」的模拟。`apps/game` 很薄，只做胶水。

包管理用 **pnpm workspaces**：包间依赖写 `"@hearthfall/style": "workspace:*"`；常用命令 `pnpm install`、`pnpm dev`（= `pnpm --filter @hearthfall/game dev`）、`pnpm check`（= `pnpm -r typecheck && pnpm lint && pnpm -r test`）、`pnpm sim`（= `pnpm --filter @hearthfall/sim simulate`）、`pnpm bench`。CI 用 `pnpm/action-setup` + `pnpm install --frozen-lockfile`。pnpm 的严格依赖隔离正好防止 `sim` 偷偷引用 three.js（`sim/package.json` 里根本不声明它）。

工具链版本对齐上游，减少移植摩擦：`three ^0.187.0`、`vite ^8.3.8`、`vitest ^5.1.1`、`typescript ~6.0`、Node ≥ 22.12（见上游 `package.json`）。**不安装 `posthog-js`**。

---

## 4. 如何引入 littlecity 渲染代码

### 4.1 方式：复制 + 固定提交 + 保留 MIT 声明

1. 在 box / 本地临时目录浅克隆上游（不放进项目），记下提交 `e834832a0836e1c5fe661a22bccc796d94215280`。
2. 按 §4.2 的清单逐个复制到 `packages/style/src/`，每个文件顶部加一行：`// Adapted from littlecity.io (MIT) src/render/pool.ts @ e834832a`。
3. `packages/style/LICENSE` 放上游 MIT 全文；根目录 `THIRD_PARTY_NOTICES.md` 再列一次。
4. `UPSTREAM.md` 维护「来源路径 → 新路径 → 改动摘要」表；以后上游有好的 shader 改进，手工 cherry-pick。
5. **PostHog**：不复制 `.env.production`（上游第 3 行是原作者的 `VITE_POSTHOG_KEY=phc_…`）、`src/app/analytics.ts`、`tools/posthog.mjs`，不装 `posthog-js`。CI 加一条检查：仓库里出现 `phc_` 或 `posthog` 即失败。我们的 `.gitignore` 已忽略 `.env*`。

> 为什么不用 git subtree：上游把 `grid.ts`、`mesh.ts`、`rand.ts`、`style.ts`、`render/api.ts` 都标了「FROZEN CONTRACT … Do not edit」，而我们第一步就要改 `grid` 常量；上游还是多 agent 高频提交（`docs/swarm/STATUS.md` 约 148KB），subtree 拉取会长期冲突，收益很小。

### 4.2 文件清单（基于实读的 import 关系）

**直接拿（几乎不改）**

| 上游路径 | 行数 | 依赖（实测） | 说明 |
| --- | --- | --- | --- |
| `src/render/shaders/surface.ts` | 984 | `./season` | 主材质：阶梯光照、铅笔纹理、排线，双 RT 输出 |
| `src/render/shaders/composite.ts` | 533 | `./surface` | 墨线、黄昏调色、光晕、星星、纸纹 → 加心情 uniform |
| `src/render/shaders/ground.ts` | 112 | 无 | 地面 |
| `src/render/shaders/season.ts` | 260 | 无 | 季节 GLSL 片段 |
| `src/render/shaders/weather.ts` | 192 | 无 | 雨雪雾 |
| `src/render/pool.ts` | 263 | `@/gen/airborne`, `@/gen/mesh` | 顶点池（26 字节打包顶点），纯数据，有测试 |
| `src/render/slots.ts` | 175 | `@/core/mat4` | 可动物体的矩阵表（浮点纹理） |
| `src/render/quality.ts`、`rebuild-budget.ts`、`packed.ts` | 346 / – / – | 无或仅 three | 画质档位、重建预算 |
| `src/gen/mesh.ts` | 696 | `@/core/rand`, `@/core/mat4` | `MeshBuilder`、`PATTERN` |
| `src/gen/airborne.ts`、`src/gen/foliage.ts` | 34 / 26 | `./mesh` | |
| `src/core/mat4.ts`、`rand.ts`、`style.ts` | 109 / 98 / 69 | 无 | 矩阵、种子随机（murmur3）、可调样式注册 |
| `src/style/look.ts`、`palette.ts`、`season.ts`、`time.ts`、`terrain.ts`、`ground.ts`、`wind.ts` | – | `@/core/style`（palette 还依赖 `@/core/kinds`） | 样式参数；`palette.ts` 需剥掉对 `core/kinds` 的城市方块依赖 |

**要改再拿**

| 上游路径 | 要改什么 |
| --- | --- |
| `src/render/poolmesh.ts` | 第 6、57 行用 `SIZE_X/SIZE_Z` 算包围球 → 改为构造时传入分块包围盒，打开逐块视锥剔除 |
| `src/render/camera.ts` | 正交轨道相机（第 49–51、78、160 行用 `SIZE_*` 夹取目标、定义「zoom 1 = 整张 48 列地图」）。**透视方案下不作为主相机**，只拿 `rayAt`/`project` 等拾取思路和 `CameraPose` 结构做参考；`camera.test.ts` 不迁移 |
| `src/render/grade.ts` | 依赖 `@/life/api`、`@/life/signals` 的类型 → 改为依赖画风库自己的 `signals/` 类型 |
| `src/render/season.ts`、`precip.ts` | 依赖 `@/life/season` → 改为读外部传入的 `SeasonSignal` |
| `src/render/eyecam.ts` | **必拿**：上游飞行模式的透视相机数学（纯函数，`EyePose`、`eyeFrame`、`EYE_NEAR = 0.012`、`EYE_REACH = 150`、`FLAT_FOV`）。要改：第 9 行的 `SIZE_X/SIZE_Z` 改读 dims；`EYE_REACH` 原本以地图中心定远平面，改为以玩家为中心、按雾距定远平面（约 60–80 单位）；在其上新写 `follow-cam.ts`（跟随、碰撞抬升、缓动）。`eyecam.test.ts` 迁移 |
| `src/fly/lens.ts` | 参考：按画面宽高比算竖直视角（`flyFov`，上游 62°）。我们的跟随镜头用更窄的 35–45° 以减轻透视变形 |
| `src/render/item-kind.ts` | 视需要 |
| `src/life/season.ts`（497 行） | 只拿 `SeasonSignal`/`WeatherSignal` 类型和混合函数；年份推进改由 sim 天数驱动 |
| `src/terrain/noise.ts`、`terrain2.ts` | 作为岛屿生成的**参考实现**放进 `sim/world/gen`，参数化 dims（`noise.ts` 的 `N = SIZE_X * SIZE_Z`） |
| `src/gen/tree/species.ts`、`tree.gen.ts` | 依赖 `@/parts/ground/kit`、`@/core/vocab`、`@/gen/api`，耦合较深 → 先读懂再重画树 part，可能部分照搬造型函数 |

**不拿**：`src/render/index.ts`（1908 行，依赖 `@/resolve/*`、`@/scenario`、`@/world/*`、`@/gen/terrain/terrain.gen`，并在第 467、686、782、1264、1390 行把地图大小当常量用）——以它为参考，**新写** `packages/style/src/render/view.ts`（预计 600–900 行）。同样不拿：`resolve/`、`rules/`、`townmaker/`、`world/`、`app/`、`ui/`、`guide/`、`i18n/`、`life/people|town|mischief|raid|ships|…`、`parts/people/*`（23px 小人）。

### 4.3 grid 怎么解耦

上游 `src/core/grid.ts` 的问题：`SIZE_X = 48`、`SIZE_Z = 48`、`SIZE_Y = 32` 是模块常量，且 `CellKey = x | z << 6 | y << 12`（6 位坐标，最大 64）；`src/` 下约 454 个非测试文件 import 了它。我们只拿其中十来个文件，所以：

1. 新建 `packages/style/src/core/dims.ts`：`interface WorldDims { sizeX; sizeZ; sizeY; cellH; seaY; chunk }`，`CELL_H = 0.8`、`CHUNK = 16` 作为默认值保留（画风比例不变）。
2. **画风库不再有「格子键」**：渲染只认 `MeshData`（世界坐标三角形）、分块 id `(cx, cz)` 和 slot。所有 `SIZE_*` 用法改为从 `WorldDims` 实例读。
3. 玩法层的格子 / 网格只在 `sim` 里，用 `x + z * sizeX` 的整数索引（32 位足够 4096×4096）；实体用连续坐标，不贴格子。
4. shader 里的 `uSlab`（`render/index.ts` 第 467 行，「地图边缘是一块圆角方板」）改为由 dims 计算，或改成海岸线遮罩，让岛看起来是漂在海上而不是方板。

### 4.4 性能方案

目标机：M 系列 MacBook，Chrome / Safari，1440p，**60 fps**；160×160 岛（100 个分块）、约 5000 个资源节点、≤150 个活跃生物、≤300 个建筑。

**预算**：单帧 GPU 侧可见分块 ≤ 30、draw call ≤ 60、可见三角形 ≤ 1.5M；sim 单 tick ≤ 2ms；首屏生成岛 + 建几何 ≤ 3s（分块按距离逐帧建，先建玩家周围 3×3）；内存（JS 堆）≤ 400MB。

- **地形 + 不动的东西**：沿用上游「每个 16×16 分块一个顶点池、一次 draw call」（`pool.ts` 注释原话），160×160 = 100 块；**逐块视锥剔除 + 距离剔除**（上游因为地图小、正交俯视看全岛，关掉了剔除，见 `poolmesh.ts` 第 57 行 `frustumCulled = cull`；我们给每块真实包围盒并打开）。透视下镜头只看到前方扇形，加上远景雾在约 60–80 单位外把画面淡入纸色，正常只有 20–30 块需要画；远处分块可用简化 LOD（只画地形、不画草）。资源节点被采集时只改所在分块，借用上游 `rebuild-budget.ts` 的「每帧重建预算」分摊。
- **大量同类资源**（树、草、石）：二选一，在 M0 用 bench 决定——
  - A. 烘进分块顶点池（上游现成做法，摇摆靠顶点的 sway 属性），采集时重建分块；
  - B. 新增 `instanced.ts`：每种造型一个 `THREE.InstancedMesh`，在 `surface.ts` 顶点着色器里加实例矩阵分支，把墨线 ink id 放进实例属性。
  - 默认倾向 **A 为主、B 只用于草丛**（数量最多、最常被采）。
- **会动的东西**（主角、生物、掉落物、火焰）：用上游 slot 表（矩阵存浮点纹理，`SLOT_COLS = 64`），一个动态池；主角每个身体部位一个 slot 做姿势，动作不需要重建几何。
- **逻辑侧**：空间网格桶、远处生物降频、AI 0.25s 决策；sim 每 tick 预算 < 2ms（bench 测试守住）。
- **渲染 pass 不加**：上游一帧 3–4 个 pass、约十几次 draw call；夜雾和心情效果放进已有的 composite pass，不新增全屏 pass。
- 工具：移植上游 `tools/bench.mjs` 的思路做 `pnpm bench`（无头 Chrome 跑固定相机路径，输出帧时间 p50/p95）。

### 4.5 透视镜头：影响与方案

用户决定不沿用 littlecity 的正交斜俯视，改为透视跟随镜头。好消息是上游的「飞行模式」已经跑在透视相机上（`src/render/index.ts` 第 657 行 `new THREE.PerspectiveCamera(60, 1, 0.01, 100)`），shader 里已有两套路径，所以改动可控。

| 方面 | 影响 | 方案 |
| --- | --- | --- |
| 相机代码复用 | `camera.ts`（正交轨道、zoom 以 48 列地图定义）基本作废 | 以 `eyecam.ts` 为基础新写 `follow-cam.ts`：镜头在主角后上方，俯角 45–55°、竖直视角 35–45°、距离 10–16 单位可滚轮调；**鼠标右键拖动自由旋转**：水平拖动改 yaw（360° 连续，约 0.25°/像素），竖直拖动改俯角（夹在 14–60°），松手后带短阻尼缓停；镜头被树/屋挡住时把遮挡物淡化（见下）而不是拉近 |
| ink shader / 描边 | 正交下墨线宽、排线疏密是全屏一致的；透视下近大远小 | 上游 surface/composite 已按片元的线性深度（`vLin`、`uClip`）和 `uFocal / z` 算每像素的世界尺度（`composite.ts` 第 252、353 行，`surface.ts` 第 401 行），墨线、排线、纸纹会随距离自动换 LOD。我们要做的是重新调 `LOOK.inkNearPx/inkFarPx`、`inkWidthFar`，并确认飞行模式专用分支（`surface.ts` 第 477、487 行的云、纸面天空）在固定俯角下的效果；`FLAT_FOV` 那段「小视角时退回纸面背景」的逻辑保留，给地图/拍照模式用 |
| 天空与边界 | 正交时背景是纸；透视、俯角不大时会看到地平线 | 俯角下限 35°，地平线基本不入画；远处用「纸色雾」淡出，海面延伸到雾里，不显示地图方板（`uSlab` 圆角方板逻辑关闭或改为海岸遮罩） |
| 分块视锥剔除 | 正交俯视看全岛、上游不剔除；透视只看前方 | 每块包围盒 + three.js 视锥剔除 + 雾距外不画；见 §4.4 预算 |
| 主角与物件尺寸 | 正交下尺寸 = 像素；透视下是世界单位，近处会显大、远处显小 | 尺寸统一用世界单位定义：主角约 1.1 单位、树 2–3.5、石堆 0.8、营火 0.7；默认镜头距离下主角屏幕高约 80–110px，比上游 23px 的小人大约 4 倍，脸和动作看得清 |
| 遮挡 | 透视 + 树多，主角容易被挡 | 主角与镜头连线上的树/建筑把 slot 参数 `c` 设为「透明 + 只留墨线」（上游 slot 有 4 个自由参数，见 `slots.ts`）；另外给主角画一个永远可见的墨线轮廓 |
| 拾取 / 点击 | 正交射线简单；透视要用视锥射线 | 用 `eyecam` 的帧向量生成射线，对实体包围圆柱求交（sim 侧空间网格加速） |
| 深度精度 | 近平面贴近主角、远处岛屿 | 上游注释说明它已按片元写「沿视线的直线距离」，近平面 0.012 也不损失远处精度（`eyecam.ts` 第 3–7 行），直接沿用 |

**右键拖动自由旋转的具体方案（v0.3）**

- **相机**：`follow-cam.ts` 状态 = `{ yaw, pitch, distance, target }`，全部是渲染侧状态，不进 sim、不进存档的确定性部分（只作为偏好存一份 yaw/distance）。目标点对主角位置做临界阻尼平滑；yaw 连续不取整；俯角夹在 14–60°；低俯角时地平线入画，远处由天空渐变和地平线薄雾接住，视锥剔除预算仍成立。
- **输入**：`apps/game/src/input/` 用 Pointer Events。`pointerdown` 且 `button === 2` 时 `setPointerCapture` 开始拖动，`pointermove` 的 `movementX/Y` 换算成 yaw/pitch；在画布上 `preventDefault` 掉 `contextmenu`。按下到松开位移 < 4px 视为「右键单击」，MVP 不绑定功能，留给以后（如「检查」）。不用 Pointer Lock，避免光标消失和浏览器提示条。左键仍是点击选中 / 交互，二者互不干扰；触控板用户可用双指拖动（`wheel` 带 `ctrlKey` 为缩放，否则横向位移转 yaw）作为后备。
- **WASD 与确定性**：WASD 方向随镜头 yaw 变化，所以**输入层把按键 + 当前 yaw 换算成世界坐标方向**，再发 `Move(dirWorld)` 命令给 sim；sim 永远只看世界方向，回放和存读档不受镜头影响。方向量化到 1/1024 圆周，避免浮点误差进入命令日志。
- **画面**：光照方向固定在世界里（上游 `uLight` 是常量世界向量，`render/index.ts` 第 307 行；合成 pass 用的 `uLightView` 每帧按镜头换算，第 1672 行），转镜头时明暗面不变，符合手绘「固定光源」的读感。排线 / 纸纹是屏幕空间还是物体空间，M0 要实测：若是屏幕空间，转镜头时会出现「纹理不跟物体走」的滑动感，需要改为世界空间投影。所有代码绘制的 part 需在 360° 下都好看，不能只画正面。
- **遮挡**：自由旋转后遮挡更频繁、方向任意，遮挡淡化改为每帧用镜头→主角的胶囊体查询（sim 空间网格），淡入淡出 0.15s 防闪。

额外工作量：约 **+0.5 周**，记在 M0（相机 + 墨线参数重调）和 M1（遮挡淡化、点击拾取、右键拖动输入）。自由旋转相对分档旋转多出的输入和遮挡工作并入 M1 的 1.5–2 周内，**总工期不变**。

---

## 5. 里程碑

总计约 **10.5–11 周**（v0.1 为 10 周；透视镜头 +0.5 周，160×160 地图的生成、分块流式构建与性能 +0.25–0.5 周），仍在 9–11 人周区间的上沿。每个里程碑结束都能 `pnpm dev` 玩、`pnpm check` 全绿。

### M0 · 骨架、画风库抽取、透视镜头（1.5 周）
- pnpm workspaces monorepo、TS/ESLint/Vitest 配置、CI（typecheck + lint + test + `phc_`/`posthog` 检查）。
- 按 §4.2 复制文件、补 MIT 声明和 `UPSTREAM.md`，解耦 grid，跑通上游带过来的单元测试（`pool.test.ts`、`eyecam.test.ts`、`grade.test.ts`、`quality.test.ts` 等）。
- 透视跟随镜头（`follow-cam.ts`）+ 墨线 / 排线参数重调；逐块视锥剔除 + 雾距剔除。
- 新写 `createIslandView` 最小版：纸面 + 一张随机高度地形 + 几棵树，墨线、排线、昼夜调色可见。
- 资源节点渲染方案 A/B 的 bench。
- **验收**：浏览器里透视镜头下看到一座 160×160 的笔墨风岛（远处淡入纸色雾），按钮可切昼夜；可见分块 ≤ 30、60 fps；`grep -r phc_` 为空；上游迁移测试全过；bench 报告入库。

### M1 · 世界生成 + 主角走起来（1.5–2 周）
- `sim/world/gen`（地貌、群系、河、出生点、资源散布），ECS 核心、固定 tick、命令队列。
- 主角 part（放大 + 有脸）+ idle / walk 姿势；WASD（相对镜头 yaw，输入层换算为世界方向）、右键拖动自由转镜头 + 滚轮缩放、碰撞（资源、水）；遮挡淡化、点击拾取；分块按距离流式构建。
- 8 分钟昼夜由 sim 驱动，HUD 显示天数和时钟。
- **验收**：同种子两次生成哈希相同（测试）；160×160 岛首屏 ≤ 3 秒；主角能绕岛走一圈不穿模；20 个种子都有合法出生点；60 fps。

### M2 · 采集、背包、合成、营火（1.5 周）
- 采集动作 + 动画、工具与耐久、掉落、再生与种树。
- 背包 / 装备 / 合成面板、手作台、约 20 个配方。
- 营火（燃料、光照半径）、火把。
- **验收**：模拟测试「从零 → 斧 → 营火 → 手作台」能在第 1 天完成；背包属性测试通过；真人能在 5 分钟内上手做出营火。

### M3 · 生存三条 + 夜雾 + 烹饪 + 死亡（1.5 周）
- 饥饿 / 生命 / 心情及 HUD 表盘；食物新鲜度。
- 夜雾（预警 → 推回营火 + 掉物品；硬核致命）；心情的褪色 / 墨线抖动 shader uniform。
- 营火烤食 + 咕嘟锅菜谱；幽灵死亡复活流程；开局「永久死亡 / 硬核」开关。
- **验收**：「什么都不做的机器人」会在预期天数饿死（测试）；夜里站在黑处 10 秒必被推回；每道菜的配方表驱动测试；低心情截图明显褪色。

### M4 · 生物、战斗、季节（2 周）
- 跳跳兔 / 刺背猪 / 夜爬虫 + 丝团巢；AI 状态机、感知、生成规则。
- 战斗：攻击前摇、冷却、护甲、硬直、击退、掉落；长矛、木甲。
- 暖季 → 霜季：上游季节视觉接入、天气（雨 / 雪）、简易体温、浆果停产。
- **验收**：机器人「长矛 + 走位」能 1v1 打赢夜爬虫（模拟测试，20 个种子胜率 ≥ 90%）；第 7 天自动入霜，画面落叶积雪；不穿保暖在霜夜会掉血。

### M5 · 建造、存档、村民（1.5 周）
- 放置预览 + 合法性、储物箱、栅栏连接、小屋、拆除返还。
- 版本化存档 / 读档 / 自动存档 / 坏档保护。
- 最小版村民搬入 + 打招呼 + 送礼。
- **验收**：存读档一致性测试（状态哈希相同）；第 3 天建小屋 → 第 4 天黎明村民到达（模拟测试）；刷新页面后继续游戏无差异。

### M6 · 10 天平衡与打磨（1 周）
- 脚本化「正常玩家」机器人跑 20 个种子 × 10 天，调数值；新手提示；UI 打磨；性能收尾。
- 命名与法律核对（`docs/naming.md` 清单逐项打勾）。
- **验收**：机器人 10 天存活率 ≥ 85%（默认模式），「躺平」机器人 ≤ 第 4 天被饿倒；2–3 位真人试玩完成 10 天、记录反馈；bench p95 帧时间 < 16.7ms。

---

## 6. 测试策略

| 层级 | 工具 | 内容 |
| --- | --- | --- |
| 画风库单元 | vitest（Node） | 上游带来的 `pool`、`slots`、`grade`、`quality`、`mesh` 、`eyecam` 测试迁移保留（`camera` 正交测试不迁）；新加 dims 参数化测试（160 尺寸）、跟随镜头和拾取射线的纯函数测试 |
| 玩法单元 | vitest | 每个系统纯函数：配方匹配、掉落表、伤害公式、心情增减、存档迁移 |
| **确定性模拟** | vitest + `simulate()` | `simulate({ seed, days, script, mode })` 无头跑整局：<br>• 黄金快照：固定种子在第 1/5/10 天的状态哈希，改动导致漂移必须显式更新<br>• 回放：命令日志重放 == 原状态<br>• 存读档：中途存读 == 不存不读<br>• 平衡：多种子 × 机器人策略的存活率、死亡天数区间 |
| 属性测试 | vitest（自写小生成器，或 fast-check） | 背包守恒、实体 id 唯一、无 NaN 坐标、生物不出岛 |
| 镜头与输入 | vitest（Node，纯函数） | 拖动像素 → yaw/pitch 的换算与夹取（俯角永远在 14–60°）、阻尼收敛、任意 yaw 下 WASD → 世界方向（含量化）、右键单击 vs 拖动的判定阈值；回放测试：同一命令日志在不同镜头 yaw 下 sim 状态哈希相同 |
| 渲染冒烟 | Playwright（上游也用；含一次右键拖动，断言镜头转了且没有弹出右键菜单） | 打开页面跑 10 秒无报错、截图对比（宽松阈值，只防白屏 / 全黑） |
| 性能 | `pnpm bench` | 固定路径帧时间；sim 单 tick 耗时预算 |

确定性约束：sim 内只用 `rand.ts` 的 `hash(seed, …)` 派生随机（上游注释：「Never Math.random」），ESLint 规则禁止 `Math.random`、`Date.now`、`performance.now`；系统执行顺序固定；遍历用有序结构（数组 / 按 id 排序），不依赖 `Map` 插入顺序以外的东西；浮点只在 sim 内做，不跨渲染回写。

---

## 7. 原创命名（占位，待拍板）

| 用途 | 占位名 | 备注 / 避开的名字 |
| --- | --- | --- |
| 游戏 / 岛 | Hearthfall / 炉火岛 | |
| 主角 | 小灯（Lumi） | 不用 Wilson、Willow 等任何 Klei 角色名 |
| 烹饪锅 | 咕嘟锅（Simmer Pot） | 不用 Crock-Pot（注册商标） |
| 一级工作台 | 手作台（Tinker Bench） | 不用 Science Machine |
| 黑暗威胁 | 夜雾（Hushmist） | 不用 Charlie / 黑暗中的「它」 |
| 心情 | 心情（Mood） | 替代 Sanity |
| 猎物 / 中立 / 敌对 | 跳跳兔、刺背猪、夜爬虫（巢：丝团） | 兔、猪是通用动物；不用饥荒专有生物名（Beefalo、Pigman、Spider Den 等） |
| 村民 | 狐狸「栗子」 | 不用任何动森村民名、不用「狸」「Tom Nook」相关 |
| 菜 | 烤串串、果果冻、菜菜汤、大杂烩、暖心炖、糊糊 | 不用 Meatballs、Pierogi、Wet Goop 等 DS 菜名的直译 |
| 基础材料 | 木头、树枝、干草、石块、火石、丝线、硬鬃 | 通用名词无商标问题 |

法律核对：只借鉴**机制**（饥饿 / 生命 / 理智三条、工具耐久、标签式烹饪、昼夜危险），所有美术由代码绘制或原创，无 Klei / 任天堂素材、音效、UI 布局临摹；`docs/naming.md` 每加一个名字就查一次「是否与饥荒 / 动森已有名称相同或直译」。

---

## 8. 主要风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 新写 `createIslandView` 比预期难（上游 index.ts 1908 行，pass 编排、RT、slot 纹理、ink mask 细节多） | M0 拖 0.5–1 周 | M0 只求「最小可见」，按上游 pass 顺序逐个搬；先不要飞行模式、ghost overlay |
| 透视镜头下墨线 / 排线的观感和上游（正交整岛俯视）不同，近大远小可能破坏「手绘插画」感 | 画风打折 | 上游飞行模式已验证透视可用；M0 用跟随镜头调 `LOOK.inkNearPx/inkFarPx`、视角收窄到 35–45°；gallery 页并排对比正交 / 透视截图给用户看 |
| 透视 + 树多导致遮挡主角、点选不准；自由旋转后遮挡方向任意、更频繁 | 手感差 | 每帧胶囊体遮挡查询 + 淡化、主角常显轮廓；点击用射线对圆柱求交；M1 真人试玩验证 |
| 自由旋转让所有 part 必须 360° 耐看，画风调参也要覆盖所有角度 | 美术工作量上升、某些角度难看 | part 用 MeshBuilder 真 3D 建模（上游本就是），gallery 页加「绕物体转一圈」预览；M0 实测排线是否随镜头滑动，必要时改世界空间 |
| 右键在浏览器里有默认菜单，触控板用户没有右键拖动 | 操作冲突 / 部分用户转不了镜头 | 画布上屏蔽 `contextmenu`、用 pointer capture；触控板双指拖动作后备；Playwright 冒烟覆盖 |
| 镜头转动时 WASD 方向漂移，影响确定性回放 | 回放 / 存档不一致 | 输入层换算为量化的世界方向，sim 不知道镜头；有专门回放测试 |
| 160×160 地图首屏生成和分块构建变慢、内存上升 | 加载慢 / 掉帧 | 分块按距离流式构建、先建 3×3；远处 LOD；bench 守住 §4.4 预算 |
| 主角放大后，代码绘制的造型和动作质量不够「动森感」 | 体验核心 | M1 先做 3 版主角草图让用户挑；动作用少量关键帧 + 缓动，必要时请美术外援 |
| 资源节点数量 × 分块重建的性能 | 掉帧 | M0 bench 定 A/B 方案；重建预算分摊 |
| 上游 shader 依赖的契约（26 字节顶点格式、ink id、slot 约定）被我们改坏 | 画面花屏 | 迁移上游测试；顶点格式改动前先写测试 |
| 平衡（10 天太难 / 太简单） | 可玩性 | 机器人模拟 + 数值全在 `content/` 表里；M6 留整周 |
| 范围蔓延（村民、农场、钓鱼…） | 超期 | §1.2 不做清单；新想法记 backlog，MVP 后再排 |
| 工具链太新（Vite 8 / TS 6 / Vitest 5），加上 pnpm 严格依赖 | 插件或类型兼容问题、幽灵依赖报错 | 版本锁定与上游一致，有问题再降级；上游代码里隐式依赖的包在对应 `package.json` 显式声明 |
| 法律 / 商标 | 上线风险 | 原创命名表 + 核对清单；保留 MIT 声明；不碰 PostHog key |

---

## 9. 已决定（2026-11-30 用户拍板）

| # | 问题 | 决定 | 对计划的影响 |
| --- | --- | --- | --- |
| 1 | 代码托管 | **待定**：用户自己建远程仓库后给地址 | 拿到地址前，云端编码助手无法开工；本地骨架可先按本计划准备 |
| 2 | 地图大小 | **160×160** | 100 个分块；视锥 + 雾距剔除；资源约 5000、生物上限 150；见 §4.4 预算 |
| 3 | 季节 | **暖季 + 霜季开头（带简易体温）** | 与 v0.1 一致（§2.9） |
| 4 | 视角 | **透视跟随镜头**，不沿用正交斜俯视 | 新增 §4.5；相机以 `eyecam.ts` 为基础；+0.5 周 |
| 5 | 原创占位名 | 暂按默认（§7） | 无 |
| 6 | 村民 | **保留最小版** | 与 v0.1 一致（§2.13、M5） |
| 7 | 包管理 | **pnpm workspaces** | §3 目录结构与命令已改 |
| 8 | 平台 | 暂按默认：只保证桌面浏览器（Chrome / Safari） | 无 |
| 9 | 镜头转动 | **鼠标右键拖动自由旋转**（不做 Q/E 45° 分档），俯角 14–60°，滚轮缩放 | §4.5 增加相机与输入方案；M1、测试、风险已更新；总工期不变 |
| 10 | 工期 | **接受约 10.5–11 周**，保留点击选中与远处简化画法（LOD） | §5 维持 v0.2 的工期 |

### 仍待确认

- **远程仓库地址**（见第 1 条）。
