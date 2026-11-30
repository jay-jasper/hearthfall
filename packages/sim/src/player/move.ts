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
    tryMove(world, dx, 0);
    tryMove(world, 0, dz);
    world.player.yaw = Math.atan2(dir.x, dir.z);
  }
}

function tryMove(world: World, dx: number, dz: number): void {
  const x = world.player.x + dx;
  const z = world.player.z + dz;
  if (!standable(world, x, z)) return;
  if (hitsProp(world, x, z)) return;
  world.player.x = x;
  world.player.z = z;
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

export function hitsProp(world: World, x: number, z: number): boolean {
  const reach = PLAYER_RADIUS + 0.5;
  for (const prop of world.props) {
    if (prop.radius <= 0) continue;
    if (Math.abs(prop.x - x) > reach || Math.abs(prop.z - z) > reach) continue;
    const min = prop.radius + PLAYER_RADIUS;
    if ((prop.x - x) ** 2 + (prop.z - z) ** 2 < min * min) return true;
  }
  return false;
}

export function blockingProps(world: World): Prop[] {
  return world.props.filter((prop) => prop.radius > 0);
}
