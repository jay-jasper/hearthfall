import type { Prop, PropKind, World } from '../world/types';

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

/** First hit against vertical cylinders. Player cylinder is included. */
export function pickWorld(world: World, ray: Ray, playerHeight = 1.1): PickHit | null {
  let best: PickHit | null = null;
  const consider = (id: number, kind: PickHit['kind'], x: number, z: number, radius: number, y0: number, y1: number, species?: Prop['species']): void => {
    const t = rayCylinder(ray, x, z, radius, y0, y1);
    if (t === null || t < 0.05) return;
    if (!best || t < best.t) best = { id, kind, t, ...(species ? { species } : {}) };
  };
  consider(-1, 'player', world.player.x, world.player.z, 0.34, 0, playerHeight);
  for (const prop of world.props) {
    const tall = prop.kind === 'tree' ? 2.8 : prop.kind === 'rock' ? 0.7 : prop.kind === 'berry' ? 0.85 : 0.3;
    const radius = prop.kind === 'grass' ? 0.22 : Math.max(prop.radius, 0.3);
    consider(prop.id, prop.kind, prop.x, prop.z, radius, 0, tall, prop.species);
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
    if (prop.kind === 'grass') continue;
    const radius = prop.kind === 'tree' ? 0.95 : prop.kind === 'berry' ? 0.65 : 0.55;
    const top = prop.kind === 'tree' ? 2.8 : prop.kind === 'berry' ? 0.95 : 0.85;
    if (blocksSegment(eye.x, eye.y, eye.z, world.player.x, focusY, world.player.z, prop.x, prop.z, radius, 0, top)) out.push(prop);
  }
  return out;
}
