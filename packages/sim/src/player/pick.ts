import { CELL_H } from '@hearthfall/style/dims';
import { columnAt } from '../world/gen';
import type { Prop, PropKind, World } from '../world/types';

/** The top of the ground under a point, in the same space as the page's eye rays. */
export function groundY(world: World, x: number, z: number): number {
  const col = columnAt(world, x, z);
  return (col >= 0 ? world.height[col]! : 1) * CELL_H;
}

export interface Ray {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface PickHit {
  id: number;
  kind: PropKind | 'player';
  species?: 'broadleaf' | 'pine';
  /** Distance along the ray. */
  t: number;
}

/** How tall a prop stands, how wide a click on it is, and how wide it hides the player. */
export function propShape(prop: Prop): { top: number; pick: number; hide: number } {
  switch (prop.kind) {
    case 'tree':
      if (prop.stage === 'sapling') return { top: 0.55, pick: 0.25, hide: 0 };
      if (prop.stage === 'small') return { top: 1.7, pick: 0.35, hide: 0.6 };
      return { top: 2.8, pick: Math.max(prop.radius, 0.3), hide: 0.95 };
    case 'rock': return { top: 0.7, pick: Math.max(prop.radius, 0.3), hide: 0.55 };
    case 'berry': return { top: 0.85, pick: Math.max(prop.radius, 0.3), hide: 0.65 };
    case 'grass': return { top: 0.3, pick: 0.22, hide: 0 };
    case 'stump': return { top: 0.35, pick: 0.3, hide: 0 };
    case 'campfire': return { top: 0.45, pick: 0.55, hide: 0 };
    case 'firepit': return { top: 0.45, pick: 0.6, hide: 0 };
    case 'bench': return { top: 0.85, pick: 0.55, hide: 0.5 };
    case 'pot': return { top: 0.8, pick: 0.5, hide: 0 };
    case 'clam': return { top: 0.15, pick: 0.3, hide: 0 };
    case 'drop': return { top: 0.35, pick: 0.35, hide: 0 };
    case 'burrow': return { top: 0.2, pick: 0.35, hide: 0 };
    case 'nest': return { top: 1.0, pick: 0.6, hide: 0.5 };
    case 'trap': return { top: 0.3, pick: 0.32, hide: 0 };
    case 'chest': return { top: 0.6, pick: 0.42, hide: 0 };
    case 'fence': return { top: 0.75, pick: 0.24, hide: 0 };
    case 'hut': return { top: 2.5, pick: 1.45, hide: 1.4 };
  }
}

/** First hit against vertical cylinders. Player cylinder is included. */
export function pickWorld(world: World, ray: Ray, playerHeight = 1.1): PickHit | null {
  let best: PickHit | null = null;
  const consider = (id: number, kind: PickHit['kind'], x: number, z: number, radius: number, y0: number, y1: number, species?: Prop['species']): void => {
    const t = rayCylinder(ray, x, z, radius, y0, y1);
    if (t === null || t < 0.05) return;
    if (!best || t < best.t) best = { id, kind, t, ...(species ? { species } : {}) };
  };
  // Cylinders stand on the ground under them: rays come from the page's eye, in world space.
  const py = groundY(world, world.player.x, world.player.z);
  consider(-1, 'player', world.player.x, world.player.z, 0.34, py, py + playerHeight);
  for (const prop of world.props) {
    const shape = propShape(prop);
    const gy = groundY(world, prop.x, prop.z);
    consider(prop.id, prop.kind, prop.x, prop.z, shape.pick, gy, gy + shape.top, prop.species);
  }
  return best;
}

/** Distance along the ray to a vertical cylinder, or null. */
export function rayCylinder(ray: Ray, cx: number, cz: number, radius: number, y0: number, y1: number): number | null {
  const ox = ray.ox - cx;
  const oz = ray.oz - cz;
  const a = ray.dx * ray.dx + ray.dz * ray.dz;
  const b = 2 * (ox * ray.dx + oz * ray.dz);
  const c = ox * ox + oz * oz - radius * radius;
  let tHit: number | null = null;
  if (a > 1e-8) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      const t0 = (-b - s) / (2 * a);
      const t1 = (-b + s) / (2 * a);
      for (const t of [t0, t1]) {
        if (t < 0) continue;
        const y = ray.oy + ray.dy * t;
        if (y >= y0 && y <= y1) {
          tHit = t;
          break;
        }
      }
    }
  }
  // Cap: the ray may enter through the top or bottom.
  if (Math.abs(ray.dy) > 1e-6) {
    for (const y of [y0, y1]) {
      const t = (y - ray.oy) / ray.dy;
      if (t < 0) continue;
      const x = ray.ox + ray.dx * t - cx;
      const z = ray.oz + ray.dz * t - cz;
      if (x * x + z * z <= radius * radius && (tHit === null || t < tHit)) tHit = t;
    }
  }
  return tHit;
}

/** True when a vertical cylinder stands between two points (the camera and the player). */
export function blocksSegment(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cz: number,
  radius: number,
  y0: number,
  y1: number,
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const len2 = abx * abx + aby * aby + abz * abz;
  if (len2 < 1e-6) return false;
  // Closest point on the segment to the cylinder axis, in xz.
  const t = Math.min(1, Math.max(0, ((cx - ax) * abx + (cz - az) * abz) / (abx * abx + abz * abz || 1)));
  if (t < 0.08 || t > 0.92) return false;
  const px = ax + abx * t;
  const py = ay + aby * t;
  const pz = az + abz * t;
  if (py < y0 - 0.2 || py > y1 + 0.2) return false;
  const ddx = px - cx;
  const ddz = pz - cz;
  return ddx * ddx + ddz * ddz <= radius * radius;
}

export function occludingProps(world: World, eye: { x: number; y: number; z: number }, focusY: number): Prop[] {
  const out: Prop[] = [];
  for (const prop of world.props) {
    const shape = propShape(prop);
    if (shape.hide <= 0) continue;
    const gy = groundY(world, prop.x, prop.z);
    if (blocksSegment(eye.x, eye.y, eye.z, world.player.x, focusY, world.player.z, prop.x, prop.z, shape.hide, gy, gy + shape.top)) out.push(prop);
  }
  return out;
}
