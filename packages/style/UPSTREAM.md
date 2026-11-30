# Upstream

Source: https://github.com/yaoderek/littlecity.io
Commit: `e834832a0836e1c5fe661a22bccc796d94215280` (2026-11-30, "Run log: live is 21042794")

Each copied file starts with `Adapted from littlecity.io (MIT) <path> @ e834832a`.
Paths below are the upstream path and the path in this package (they match).

Not copied, on purpose: the production env file, the analytics helper, the analytics
package, `src/render/index.ts`, `resolve/`, `rules/`, `townmaker/`, `world/`,
`app/`, `parts/people/`. The town view is replaced by `src/render/view.ts`.

## Taken with the behaviour kept

| Upstream | Role |
| --- | --- |
| `src/render/shaders/surface.ts` | Stepped light, pencil patterns, hatching, ink id output |
| `src/render/shaders/composite.ts` | Ink lines, dusk grade, paper grain, sky |
| `src/render/shaders/ground.ts` | Height picture and contact / cast shade |
| `src/render/shaders/season.ts` | Season GLSL, present but held off (summer) |
| `src/render/shaders/weather.ts` | Rain and snow shader, not drawn in M0 |
| `src/render/pool.ts`, `slots.ts`, `packed.ts`, `quality.ts`, `rebuild-budget.ts`, `item-kind.ts` | Vertex pool, slot table, Windows packing, quality levels |
| `src/gen/mesh.ts`, `airborne.ts`, `foliage.ts`, `checks.ts` | MeshBuilder and mesh checks |
| `src/core/mat4.ts`, `rand.ts`, `style.ts` | Matrices, murmur3 hash, style registry |
| `src/style/look.ts`, `season.ts`, `time.ts`, `terrain.ts`, `ground.ts`, `wind.ts` | Look, season, dusk lengths, terrain proportions |
| `src/style/palette.ts` | Colours only. The city `rampColor` / `core/kinds` coupling was removed |
| `src/render/grade.ts`, `season.ts` | Dusk grade and the season frame the page reads |
| `src/render/precip.ts` | Rain and snow setup. The view does not call it yet |
| `src/render/camera.ts` | Orthographic orbit maths, kept so `eyeMatchingOrbit` and its test still frame a picture. Not the island camera |
| `src/render/eyecam.ts` | Perspective eye |
| `src/life/season.ts` | `SeasonSignal`, `seasonAt`, `SUMMER`, `CLEAR`, and the rest of that module |
| `src/life/signals.ts` | Only `partPhases` and `timeAt`. The wind driver was not taken (it was sized to the 48-column map) |
| `src/fly/lens.ts` | Reference. The follow camera uses 40°, not `flyFov`'s 62° |
| Unit tests beside the modules above | `pool`, `slots`, `eyecam`, `grade`, `quality`, `packed`, `rebuild-budget`, `season`, `item-kind`, `mesh`, `rand` |

`src/render/camera.test.ts` was not migrated.

## Changed

| File | Change |
| --- | --- |
| `src/core/dims.ts` | New. `WorldDims`, `ISLAND_DIMS` (160×160), `ORBIT_DIMS` (the old 48×48 fixture), `groundMapFor` |
| `src/render/poolmesh.ts` | The unculled bounds sphere is passed in. Culled pools still use the pool's own bounds, so frustum culling is on |
| `src/render/camera.ts` | `SIZE_*` reads `orbitDims()`, defaulting to 48 so the old tests frame the old town. `setOrbitDims` retargets it |
| `src/render/eyecam.ts` | `eyeFrame` takes an `EyeSpace` (centre and reach). The default is still the map centre and `EYE_REACH` 150. The follow camera passes the eye and a 72-unit fog reach |
| `src/render/shaders/surface.ts` | `mapEdge` uses `uMapHalf` instead of a hard-coded 24 |
| `src/render/shaders/composite.ts` | `uPaperFar` fades drawn pixels to the paper colour by distance along the view |
| `src/style/look.ts` | Ink widths retuned for a 40° follow camera: near 96 px/unit, far 16, outline 1.7 / inner 0.8 / far 0.65 (was 110, 18, 1.5 / 0.85 / 0.95) |
| `src/render/follow-cam.ts` | New. Yaw, clamped depression 35–60°, distance 10–16, damping |
| `src/render/cull.ts` | New. Frustum plus fog, then at most 30 chunks |
| `src/render/view.ts` | New `createIslandView` |
| `src/render/instanced.ts` | New. Scheme B matrix buffer, measured and not drawn |
| `src/island/` | New placeholder coast, terraces, pines, hearth stones |

The internal layout keeps the upstream folders (`render/shaders`, `gen`, `style`, `life`)
so the copied `@/` imports did not have to be rewritten. The plan's `looks/`, `signals/`,
and `mesh/` names were not used.
