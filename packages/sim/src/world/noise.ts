// Value noise and fbm from the sim's seeded hash. No Math.random.

import { rand } from '@hearthfall/style/rand';

const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Smooth value noise in [0, 1). `x` and `z` are in noise-space, not columns. */
export function valueNoise(seed: number, x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const sx = smooth(x - x0);
  const sz = smooth(z - z0);
  const h = (ix: number, iz: number): number => rand(seed, ix, iz);
  return lerp(lerp(h(x0, z0), h(x0 + 1, z0), sx), lerp(h(x0, z0 + 1), h(x0 + 1, z0 + 1), sx), sz);
}

/** Three octaves. Still in [0, 1). */
export function fbm(seed: number, x: number, z: number): number {
  const a = valueNoise(seed, x, z);
  const b = valueNoise(seed + 11, x * 2, z * 2);
  const c = valueNoise(seed + 29, x * 4, z * 4);
  return a * 0.55 + b * 0.3 + c * 0.15;
}
