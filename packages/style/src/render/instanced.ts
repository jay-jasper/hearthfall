// Scheme B, measured in M0 and not wired into the island view: one matrix per copy.
// Scheme A (bake into the chunk pool) won for static props because the surface shader
// already draws a whole chunk in one call. See docs/m0-bench.md.

/** Writes `count` column-major transforms. Translation comes from `place`; rotation stays identity. */
export function writeInstanceMatrices(count: number, place: (index: number) => readonly [number, number, number]): Float32Array {
  const out = new Float32Array(count * 16);
  for (let i = 0; i < count; i++) {
    const o = i * 16;
    const [x, y, z] = place(i)!;
    out[o] = 1;
    out[o + 5] = 1;
    out[o + 10] = 1;
    out[o + 12] = x;
    out[o + 13] = y;
    out[o + 14] = z;
  }
  return out;
}
