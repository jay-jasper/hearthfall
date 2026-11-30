# Hearthfall（炉火岛）

一款「温柔的荒岛求生」游戏：深度借鉴《饥荒》的生存玩法，画风基于 [littlecity.io](https://github.com/yaoderek/littlecity.io)（MIT），整体气质类似动森。

- 技术栈：TypeScript + three.js。画风在 `packages/style`，玩法逻辑在 `packages/sim`（M0 只有固定步长时钟），页面在 `apps/game`
- 第一阶段目标（MVP）：一座岛上能活 10 天的可玩切片
- 计划：`docs/mvp-plan.md`（v0.3）。M0 的测量记录在 `docs/m0-hatching.md` 和 `docs/m0-bench.md`

## 运行

需要 Node ≥ 22.12 和 pnpm 10（`packageManager` 已锁在 10.33.4，可用 corepack）。

```bash
pnpm install
pnpm dev
```

浏览器打开本地地址。WASD 按镜头方向走动（进模拟前换成固定的世界方向）。右键拖动转镜头（俯角夹在 35–60°），滚轮远近，左键点选，左上角「昼夜」在白天、黄昏、夜晚、黎明之间跳。

```bash
pnpm check   # typecheck + lint + vitest + 分析服务字符串检查
pnpm bench   # 资源节点方案 A/B 的 CPU 计时
```

画风库的来源提交和改动表在 `packages/style/UPSTREAM.md`。
