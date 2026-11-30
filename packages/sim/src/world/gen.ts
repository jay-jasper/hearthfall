// Seeded island: coast, stepped heights, biomes, an optional river, a spawn, and
// trees, rocks, and grass. Pure. The view only draws what this returns.

import { rand } from '@hearthfall/style/rand';
import { fbm } from './noise';
import { BIOME, type Prop, type PropKind, type World } from './types';

export const ISLAND_SIZE = 160;

const TREE_R = 0.38;
const ROCK_R = 0.42;

export interface IslandCounts {
  trees: number;
  rocks: number;
  grass: number;
  berries: number;
  river: boolean;
}

export function createWorld(seed: number, size = ISLAND_SIZE): World {
  const sizeX = size;
  const sizeZ = size;
  const n = sizeX * sizeZ;
  const height = new Uint8Array(n);
  const biome = new Uint8Array(n);
  const water = new Uint8Array(n);
  const cx = (sizeX - 1) / 2;
  const cz = (sizeZ - 1) / 2;

  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX;
      const shape = fbm(seed, x * 0.018, z * 0.018);
      const lift = fbm(seed + 3, x * 0.045, z * 0.045);
      const radius = size * 0.4 + (shape - 0.5) * 16;
      const dist = Math.hypot(x - cx, z - cz);
      if (dist > radius) {
        water[i] = 1;
        biome[i] = BIOME.water;
        continue;
      }
      const inland = (radius - dist) / (size * 0.4);
      let level = 1;
      if (inland > 0.1 + lift * 0.06) level = 2;
      if (inland > 0.3 && lift > 0.46) level = 3;
      if (inland > 0.5 && lift > 0.62) level = 4;
      height[i] = level;
      const moisture = fbm(seed + 99, x * 0.04, z * 0.04);
      if (level === 1) biome[i] = BIOME.sand;
      else if (level >= 4 || (level >= 3 && moisture < 0.4)) biome[i] = BIOME.rock;
      else if (moisture > 0.58) biome[i] = BIOME.wood;
      else biome[i] = BIOME.grass;
    }
  }

  carveRiver(seed, height, biome, water, sizeX, sizeZ);
  const coast = distanceToWater(water, sizeX, sizeZ);
  const spawn = findSpawn(height, water, coast, sizeX, sizeZ);
  const props = scatter(seed, height, biome, water, sizeX, sizeZ, spawn);
  ensureNearby(props, height, biome, water, sizeX, spawn);

  return {
    seed,
    sizeX,
    sizeZ,
    height,
    biome,
    water,
    coast,
    props,
    player: { x: spawn.x + 0.5, z: spawn.z + 0.5, yaw: Math.PI },
    time: 0,
  };
}

export function countProps(world: World): IslandCounts {
  let trees = 0, rocks = 0, grass = 0, berries = 0;
  for (const prop of world.props) {
    if (prop.kind === 'tree') trees++;
    else if (prop.kind === 'rock') rocks++;
    else if (prop.kind === 'grass') grass++;
    else berries++;
  }
  let river = false;
  const mid = Math.floor(world.sizeX / 2) + Math.floor(world.sizeZ / 2) * world.sizeX;
  // A river reaches the interior: some water cell sits well inland.
  for (let i = 0; i < world.water.length; i++) {
    if (world.water[i] && world.coast[i] === 0) {
      const x = i % world.sizeX;
      const z = (i / world.sizeX) | 0;
      if (Math.hypot(x - world.sizeX / 2, z - world.sizeZ / 2) < world.sizeX * 0.22) river = true;
    }
  }
  void mid;
  return { trees, rocks, grass, berries, river };
}

/**
 * An inlet from the south shore, stopping well before the far coast, so the land stays one piece
 * and a walk around the island does not have to ford the water.
 */
function carveRiver(seed: number, height: Uint8Array, biome: Uint8Array, water: Uint8Array, sizeX: number, sizeZ: number): boolean {
  if (rand(seed, 'river') < 0.25) return false;
  const phase = rand(seed, 'river-phase') * Math.PI * 2;
  const mouth = Math.floor(sizeX * (0.28 + rand(seed, 'river-mouth') * 0.44));
  let z = sizeZ - 2;
  while (z > 2 && water[mouth + z * sizeX]) z--;
  const steps = Math.floor(sizeZ * (0.28 + rand(seed, 'river-len') * 0.18));
  for (let s = 0; s < steps; s++) {
    const x0 = Math.round(mouth + Math.sin(s * 0.18 + phase) * 4);
    const z0 = z - s;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = 0; dz <= 1; dz++) {
        const x = x0 + dx;
        const zz = z0 + dz;
        if (x < 1 || zz < 1 || x >= sizeX - 1 || zz >= sizeZ - 1) continue;
        const i = x + zz * sizeX;
        if (height[i]! >= 4) continue;
        height[i] = 0;
        biome[i] = BIOME.water;
        water[i] = 1;
      }
    }
  }
  return true;
}

function distanceToWater(water: Uint8Array, sizeX: number, sizeZ: number): Uint16Array {
  const n = sizeX * sizeZ;
  const dist = new Uint16Array(n);
  dist.fill(65535);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (water[i]) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % sizeX;
    const z = (i / sizeX) | 0;
    const next = dist[i]! + 1;
    const step = (nx: number, nz: number): void => {
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) return;
      const j = nx + nz * sizeX;
      if (dist[j]! <= next) return;
      dist[j] = next;
      queue[tail++] = j;
    };
    step(x + 1, z);
    step(x - 1, z);
    step(x, z + 1);
    step(x, z - 1);
  }
  return dist;
}

function findSpawn(height: Uint8Array, water: Uint8Array, coast: Uint16Array, sizeX: number, sizeZ: number): { x: number; z: number } {
  // Start on a gentle southern rise, within a short walk of the waterline. The renderer
  // can frame beach, sea and the campfire from spawn while the sim still owns the same grid.
  const cx = sizeX / 2;
  const cz = sizeZ * 0.84;
  let best = -1;
  let bestScore = Infinity;
  const consider = (minCoast: number): void => {
    for (let z = 2; z < sizeZ - 2; z++) {
      for (let x = 2; x < sizeX - 2; x++) {
        const i = x + z * sizeX;
        if (water[i] || coast[i]! < minCoast) continue;
        const h = height[i]!;
        if (h < 2 || h > 3) continue;
        let flat = true;
        for (let dz = -1; dz <= 1 && flat; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const j = x + dx + (z + dz) * sizeX;
            if (water[j] || Math.abs(height[j]! - h) > 1) flat = false;
          }
        }
        if (!flat) continue;
        const score = Math.hypot(x - cx, z - cz) * 0.35 + Math.abs(coast[i]! - 6) * 2.2;
        if (score < bestScore) {
          bestScore = score;
          best = i;
        }
      }
    }
  };
  consider(6);
  if (best < 0) consider(3);
  if (best < 0) consider(1);
  if (best < 0) {
    for (let i = 0; i < height.length; i++) {
      if (!water[i] && height[i]! >= 1) return { x: i % sizeX, z: (i / sizeX) | 0 };
    }
    return { x: 1, z: 1 };
  }
  return { x: best % sizeX, z: (best / sizeX) | 0 };
}

function scatter(
  seed: number,
  height: Uint8Array,
  biome: Uint8Array,
  water: Uint8Array,
  sizeX: number,
  sizeZ: number,
  spawn: { x: number; z: number },
): Prop[] {
  const props: Prop[] = [];
  let next = 1;
  const taken = new Uint8Array(sizeX * sizeZ);
  const place = (kind: PropKind, x: number, z: number, radius: number, species?: 'broadleaf' | 'pine'): void => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 1 || iz < 1 || ix >= sizeX - 1 || iz >= sizeZ - 1) return;
    const i = ix + iz * sizeX;
    if (water[i] || taken[i] || height[i]! < 1) return;
    const clearRadius = kind === 'grass' ? 1.7 : 5.3;
    if (Math.hypot(ix - spawn.x, iz - spawn.z) < clearRadius) return;
    taken[i] = 1;
    props.push({ id: next++, kind, x: ix + 0.5, z: iz + 0.5, radius, ...(species ? { species } : {}) });
  };
  const cell = (x: number, z: number, kind: PropKind, radius: number, chance: number, salt: string, species?: 'broadleaf' | 'pine'): void => {
    if (rand(seed, x, z, salt) > chance) return;
    const jx = (rand(seed, x, z, salt, 1) - 0.5) * 0.4;
    const jz = (rand(seed, x, z, salt, 2) - 0.5) * 0.4;
    place(kind, x + jx, z + jz, radius, species);
  };

  for (let z = 2; z < sizeZ - 2; z++) {
    for (let x = 2; x < sizeX - 2; x++) {
      const b = biome[x + z * sizeX]!;
      const tree = (chance: number): void => {
        const species = rand(seed, x, z, 'tree-species') < 0.57 ? 'broadleaf' : 'pine';
        cell(x, z, 'tree', TREE_R, chance, 'tree', species);
      };
      if (b === BIOME.wood && x % 3 === 0 && z % 3 === 0) tree(0.82);
      else if (b === BIOME.grass && x % 5 === 0 && z % 5 === 0) tree(0.55);
      else if (b === BIOME.rock && x % 4 === 1 && z % 4 === 1) tree(0.18);

      if (b === BIOME.rock && x % 3 === 1 && z % 3 === 2) cell(x, z, 'rock', ROCK_R, 0.7, 'rock');
      else if ((b === BIOME.grass || b === BIOME.wood) && x % 7 === 3 && z % 7 === 4) cell(x, z, 'rock', ROCK_R, 0.65, 'rock');

      if ((b === BIOME.grass || b === BIOME.wood || b === BIOME.sand) && x % 2 === 0 && z % 2 === 1) {
        cell(x, z, 'grass', 0, b === BIOME.sand ? 0.32 : 0.86, 'grass');
      }

      if ((b === BIOME.grass || b === BIOME.wood) && x % 11 === 5 && z % 13 === 6) {
        cell(x, z, 'berry', 0.36, 0.72, 'berry');
      }
    }
  }
  return props;
}

function ensureNearby(
  props: Prop[],
  height: Uint8Array,
  biome: Uint8Array,
  water: Uint8Array,
  sizeX: number,
  spawn: { x: number; z: number },
): void {
  const has = (kind: PropKind): boolean => props.some((p) => p.kind === kind && Math.max(Math.abs(p.x - spawn.x - 0.5), Math.abs(p.z - spawn.z - 0.5)) <= 8);
  const park = (kind: PropKind, radius: number): void => {
    if (has(kind)) return;
    const firstRing = kind === 'grass' ? 2 : kind === 'berry' ? 4 : 6;
    for (let r = firstRing; r <= 8; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = spawn.x + dx;
          const z = spawn.z + dz;
          const i = x + z * sizeX;
          if (x < 1 || z < 1 || water[i] || height[i]! < 2) continue;
          if (kind === 'rock' && biome[i] === BIOME.sand) continue;
          if (props.some((prop) => Math.hypot(prop.x - (x + 0.5), prop.z - (z + 0.5)) < 1.25)) continue;
          let next = 1;
          for (const prop of props) if (prop.id >= next) next = prop.id + 1;
          props.push({ id: next, kind, x: x + 0.5, z: z + 0.5, radius });
          return;
        }
      }
    }
  };
  park('tree', TREE_R);
  park('rock', ROCK_R);
  park('grass', 0);
  park('berry', 0.36);
}

export function columnAt(world: World, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix < 0 || iz < 0 || ix >= world.sizeX || iz >= world.sizeZ) return -1;
  return ix + iz * world.sizeX;
}
