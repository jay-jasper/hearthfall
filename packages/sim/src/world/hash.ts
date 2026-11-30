import { hash } from '@hearthfall/style/rand';
import type { World } from './types';

/** Stable fingerprint. Same world, same number, on every machine. */
export function worldHash(world: World): number {
  let h = hash(world.seed, world.sizeX, world.sizeZ, world.props.length) >>> 0;
  const n = world.height.length;
  for (let i = 0; i < n; i++) {
    h = Math.imul(h ^ world.height[i]! ^ (world.biome[i]! << 3) ^ (world.water[i]! << 6), 16777619) >>> 0;
  }
  for (const prop of world.props) {
    h = hash(h, prop.id, prop.kind, prop.species ?? '', Math.round(prop.x * 100), Math.round(prop.z * 100)) >>> 0;
  }
  h = hash(
    h,
    Math.round(world.player.x * 1000),
    Math.round(world.player.z * 1000),
    Math.round(world.player.yaw * 1000),
    Math.round(world.time * 1000),
  );
  return h >>> 0;
}
