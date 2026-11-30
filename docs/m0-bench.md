# M0 bench: baked chunks vs instancing

Plan §4.4 asks M0 to choose how repeated props are drawn.

- **A.** Bake them into the chunk vertex pool (one draw call per 16×16 chunk, sway on the vertex). This is what the island view does for ground, grass cards, and pines.
- **B.** One matrix per copy (`src/render/instanced.ts`). Updating a copy is a matrix write. Drawing it needs an instance-matrix branch in `surface.ts`, which is not added.

CPU timings from `src/island/bench.test.ts` on this machine (Node, no GPU):

| Work | Time |
| --- | --- |
| A: bake 4000 grass tufts into one `VertexPool` (24000 vertices) | about 27–30 ms |
| B: write 4000 instance matrices | about 1.6–2.1 ms |
| Build all 100 chunks of the 160×160 placeholder (about 197000 vertices, no pines) | about 42 ms |

A is fast enough for a static island and for rebuilding a chunk when something in it changes. B is much cheaper per edit and would win once thousands of grass cards are harvested every few seconds. That is M2, and the plan already leans to A for everything but grass. M0 keeps A only, so the surface shader stays the one upstream variant.

## Frame rate

Headless Chrome on this VM, SwiftShader, 1280×800:

- 100 chunks built, 8–10 visible after frustum, fog, and the cap of 30
- about 12–23 fps once the first frames have compiled shaders

That is a software rasterizer, not the M-series Chrome target in §4.4. The visible-chunk budget holds. 60 fps was not measured on a GPU.
