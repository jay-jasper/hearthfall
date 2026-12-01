import type { WorldDir } from './intent';
import { columnAt } from '../world/gen';
import type { Prop, World } from '../world/types';

export const PLAYER_RADIUS = 0.3;
/** World units per second on open ground. */
export const WALK_SPEED = 2.4;

const STEP = 0.05;

export function stepPlayer(world: World, dir: WorldDir | null, ticks = 1): void {
  for (let i = 0; i < ticks; i++) {
    world.time += STEP;
    if (!dir) continue;
    const dx = dir.x * WALK_SPEED * STEP;
    const dz = dir.z * WALK_SPEED * STEP;
    moveBy(world, dx, 0);
    moveBy(world, 0, dz);
    world.player.yaw = Math.atan2(dir.x, dir.z);
  }
}

/** One axis-aligned nudge with collision. `ignore` is a prop id the body may brush (a walk target). */
export function moveBy(world: World, dx: number, dz: number, ignore = -1): boolean {
  const x = world.player.x + dx;
  const z = world.player.z + dz;
  if (!standable(world, x, z)) return false;
  if (hitsProp(world, x, z, ignore, world.player.x, world.player.z)) return false;
  world.player.x = x;
  world.player.z = z;
  return true;
}

/** The body, shrunk by a hair, must sit on land. */
export function standable(world: World, x: number, z: number): boolean {
  const r = PLAYER_RADIUS * 0.85;
  const samples: [number, number][] = [
    [x, z],
    [x + r, z],
    [x - r, z],
    [x, z + r],
    [x, z - r],
  ];
  for (const [sx, sz] of samples) {
    const i = columnAt(world, sx, sz);
    if (i < 0 || world.water[i]) return false;
  }
  return true;
}

/**
 * True when a body at (x, z) would overlap a solid prop. With `from` given, a prop the body
 * already overlaps (a tree that grew up round 小灯) only blocks moves that go further into it.
 */
export function hitsProp(world: World, x: number, z: number, ignore = -1, fromX = NaN, fromZ = NaN): boolean {
  // The widest prop is a 小屋 (M6), radius 1.35.
  const reach = PLAYER_RADIUS + 1.4;
  for (const prop of world.props) {
    if (prop.radius <= 0 || prop.id === ignore) continue;
    if (Math.abs(prop.x - x) > reach || Math.abs(prop.z - z) > reach) continue;
    const min = prop.radius + PLAYER_RADIUS;
    const d2 = (prop.x - x) ** 2 + (prop.z - z) ** 2;
    if (d2 >= min * min) continue;
    const was = (prop.x - fromX) ** 2 + (prop.z - fromZ) ** 2;
    if (was < min * min && d2 > was) continue;
    return true;
  }
  return false;
}

export function blockingProps(world: World): Prop[] {
  return world.props.filter((prop) => prop.radius > 0);
}
