# Pencil hatching: world space, not screen space

Measured for M0 (plan §4.5: if the strokes are screen-space they slide when the camera turns, and should be moved into world space).

## What the shader does

`hatchLayer` in `packages/style/src/render/shaders/surface.ts` takes a position in the surface's own plane, in world units, and a direction in that plane. The call site is:

```glsl
bool flatish = abs(n.y) > 0.7;
vec2 hp = flatish ? vW.xz : vec2(dot(vW.xz, tang), vW.y);
```

`vW` is the world position. `tang` is the surface normal turned in the xz plane (`normalize(vec2(-n.z, n.x))`), not a camera vector. Horizontal faces hatch in world xz. Vertical faces hatch along the wall and up world Y. The upstream comment says the strokes stay put when the view pans, orbits, or zooms.

Spacing is a different question. The layer's LOD uses CSS pixels per world unit (`uFocal / distance` in the perspective path) so the gaps stay near `LOOK.hatchSpacing` on screen as you dolly. New strokes fade in between the old ones. That changes density with distance. It does not slide the existing strokes across the surface when you only turn.

## What is screen-space

Paper grain in `composite.ts` is `gl_FragCoord`. It is a tooth on the page, so it should not stick to the island. The ink pen's wobble is not: `penAt` reconstructs the world point under the pixel and samples the noise there, which is why a line keeps its wobble while the camera moves.

## Check

`src/render/hatch.test.ts` locks the world-space call and rejects a `gl_FragCoord` hatch. Day and rotated night screenshots (the short pencil marks on the grass tops) show those marks staying on the terraces while the framing changes. No world-space rewrite was needed.

Nothing here was changed in the hatch function itself.
