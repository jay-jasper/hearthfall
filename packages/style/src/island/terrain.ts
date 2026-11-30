// Placeholder island: a seeded coast, stepped heights (the littlecity terrace read), water
// where the land runs out. Pure data — the view uploads whatever `chunkMesh` returns.
// World generation proper (biomes, river, spawn) is M1; this only has to be a stable picture.

import { chunkAt, chunksAcross, type ChunkRect, type WorldDims } from '@/core/dims';
import { hash } from '@/core/rand';
import { EDGE_FAR, PATTERN, type MeshData } from '@/gen/mesh';
import { PALETTE } from '@/style/palette';
import { TERRAIN } from '@/style/terrain';

const parse = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const COL = {
  grass: parse(PALETTE.grass),
  sand: parse(PALETTE.sand),
  dirt: parse(PALETTE.dirt),
  rock: parse(PALETTE.rock),
  rockTop: parse(TERRAIN.rockTop),
  sea: parse(PALETTE.sea),
  leaf: parse(PALETTE.leaf),
  trunk: parse(PALETTE.trunk),
};

/** Stable ink groups. Equal neighbours of the same material draw no seam; a crease still inks. */
const INK = { grass: 11, sand: 12, earth: 13, rock: 14, water: 15, rockTop: 16, leaf: 17, trunk: 18 };

export function islandHeights(seed: number, dims: WorldDims): Uint8Array {
  const { sizeX, sizeZ } = dims;
  const heights = new Uint8Array(sizeX * sizeZ);
  const cx = (sizeX - 1) / 2;
  const cz = (sizeZ - 1) / 2;
  const radius = Math.min(sizeX, sizeZ) * 0.42;
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      // Coast and terraces follow a coarse noise so the shore is a shore, not a scatter of pillars.
      const broad = (hash(seed, x >> 3, z >> 3, 3) % 1000) / 1000;
      const mid = (hash(seed, x >> 1, z >> 1, 5) % 1000) / 1000;
      const shore = radius + (broad - 0.5) * 22 + (mid - 0.5) * 6;
      const dist = Math.hypot(x - cx, z - cz);
      if (dist > shore) continue;
      const inland = (shore - dist) / radius;
      let level = 1;
      if (inland > 0.12) level = 2;
      if (inland > 0.32 && broad > 0.38) level = 3;
      if (inland > 0.5 && broad > 0.6) level = 4;
      heights[x + z * sizeX] = level;
    }
  }
  return heights;
}

/** A column index fingerprint. Same seed, same dims, same number. */
export function heightFingerprint(heights: Uint8Array): number {
  let h = 2166136261;
  for (let i = 0; i < heights.length; i += 1) h = Math.imul(h ^ heights[i]!, 16777619);
  return h >>> 0;
}

export interface TreeSite {
  x: number;
  z: number;
}

/**
 * A rise just inland of the south shore. The follow camera starts here looking out,
 * so the first picture includes beach, water and trees instead of only the interior.
 */
export function lookout(heights: Uint8Array, dims: WorldDims): { x: number; z: number; level: number } {
  const x = Math.floor(dims.sizeX / 2);
  let z = Math.floor(dims.sizeZ / 2);
  while (z < dims.sizeZ - 1 && heights[x + z * dims.sizeX]! > 0) z++;
  while (z > 1 && heights[x + z * dims.sizeX]! < 2) z--;
  return { x, z, level: heights[x + z * dims.sizeX]! };
}

/** A small grove by the hearth, then a thin scatter, capped so the placeholder stays light. */
export function treeSites(seed: number, heights: Uint8Array, dims: WorldDims, cap = 36): TreeSite[] {
  const out: TreeSite[] = [];
  const seen = new Set<number>();
  const add = (x: number, z: number): void => {
    if (out.length >= cap) return;
    if (x < 1 || z < 1 || x >= dims.sizeX - 1 || z >= dims.sizeZ - 1) return;
    const i = x + z * dims.sizeX;
    if (seen.has(i) || heights[i]! < 2) return;
    seen.add(i);
    out.push({ x, z });
  };
  const spot = lookout(heights, dims);
  const hx = spot.x;
  const hz = spot.z;
  for (const [dx, dz] of [
    [3, 2],
    [-4, 3],
    [5, -2],
    [-3, -5],
    [8, 6],
    [-7, 1],
    [2, -8],
    [-6, -3],
    [11, -4],
    [-9, 8],
  ] as const) {
    add(hx + dx, hz + dz);
  }
  for (let z = 2; z < dims.sizeZ - 2 && out.length < cap; z++) {
    for (let x = 2; x < dims.sizeX - 2 && out.length < cap; x++) {
      if (hash(seed, x, z, 7) % 180 !== 0) continue;
      if (Math.hypot(x - hx, z - hz) < 12) continue;
      add(x, z);
    }
  }
  return out;
}

interface Emit {
  pos: number[];
  nor: number[];
  col: number[];
  pat: number[];
  ink: number[];
  edg: number[];
  swy: number[];
}

function emit(): Emit {
  return { pos: [], nor: [], col: [], pat: [], ink: [], edg: [], swy: [] };
}

function vert(e: Emit, x: number, y: number, z: number, nx: number, ny: number, nz: number, color: readonly [number, number, number], pattern: number, ink: number, sway: number): void {
  e.pos.push(x, y, z);
  e.nor.push(nx, ny, nz);
  e.col.push(color[0], color[1], color[2]);
  e.pat.push(pattern);
  e.ink.push(ink);
  e.edg.push(EDGE_FAR);
  e.swy.push(sway);
}

function quad(
  e: Emit,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  d: readonly [number, number, number],
  n: readonly [number, number, number],
  color: readonly [number, number, number],
  pattern: number,
  ink: number,
  sway: readonly [number, number, number, number] = [0, 0, 0, 0],
): void {
  const p = [a, b, c, a, c, d];
  const s = [sway[0], sway[1], sway[2], sway[0], sway[2], sway[3]];
  for (let i = 0; i < 6; i++) vert(e, p[i]![0], p[i]![1], p[i]![2], n[0], n[1], n[2], color, pattern, ink, s[i]!);
}

/** A paper card: both faces, so a front-side material still shows it from either yaw. */
function card(
  e: Emit,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  d: readonly [number, number, number],
  n: readonly [number, number, number],
): void {
  const sway = [0, 0, 1, 1] as const;
  quad(e, a, b, c, d, n, COL.leaf, PATTERN.leaves, INK.leaf, sway);
  quad(e, a, d, c, b, [-n[0], -n[1], -n[2]], COL.leaf, PATTERN.leaves, INK.leaf, [0, 1, 1, 0]);
}

function toMesh(e: Emit): MeshData {
  return {
    position: Float32Array.from(e.pos),
    normal: Float32Array.from(e.nor),
    color: Uint8Array.from(e.col),
    pattern: Uint8Array.from(e.pat),
    inkId: Uint16Array.from(e.ink),
    edge: Float32Array.from(e.edg),
    sway: Float32Array.from(e.swy),
  };
}

function at(heights: Uint8Array, dims: WorldDims, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= dims.sizeX || z >= dims.sizeZ) return 0;
  return heights[x + z * dims.sizeX]!;
}

export interface BuiltChunk {
  rect: ChunkRect;
  mesh: MeshData;
  /** Sphere the culler tests, padded for tree sway. */
  center: [number, number, number];
  radius: number;
}

/**
 * One 16×16 chunk: terraces, sea quads, and a few grass cards baked into the same pool
 * (render scheme A). Trees are merged by the caller so a chunk with none stays a ground mesh.
 */
export function chunkMesh(
  seed: number,
  heights: Uint8Array,
  dims: WorldDims,
  cx: number,
  cz: number,
  trees: ReadonlySet<number>,
  /** When set, these tufts are baked instead of the placeholder scatter. */
  tufts?: readonly { x: number; z: number }[],
): BuiltChunk {
  const rect = chunkAt(dims, cx, cz);
  const e = emit();
  const { cellH, seaY } = dims;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const grow = (x: number, y: number, z: number): void => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  };
  for (let z = rect.z0; z <= rect.z1; z++) {
    for (let x = rect.x0; x <= rect.x1; x++) {
      const h = at(heights, dims, x, z);
      const y1 = h * cellH;
      if (h === 0) {
        quad(e, [x, seaY, z + 1], [x + 1, seaY, z + 1], [x + 1, seaY, z], [x, seaY, z], [0, 1, 0], COL.sea, PATTERN.water, INK.water);
        grow(x, seaY, z);
        grow(x + 1, seaY, z + 1);
        continue;
      }
      const beach = h === 1;
      const rock = h >= 4;
      const topColor = rock ? COL.rockTop : beach ? COL.sand : COL.grass;
      const topPat = rock ? PATTERN.rock : beach ? PATTERN.sand : PATTERN.grass;
      const topInk = rock ? INK.rockTop : beach ? INK.sand : INK.grass;
      quad(e, [x, y1, z + 1], [x + 1, y1, z + 1], [x + 1, y1, z], [x, y1, z], [0, 1, 0], topColor, topPat, topInk);
      const side = (nx: number, nz: number, face: 'n' | 'e' | 's' | 'w'): void => {
        const nh = at(heights, dims, x + nx, z + nz);
        if (nh >= h) return;
        const y0 = nh * cellH;
        const color = rock ? COL.rock : COL.dirt;
        const pat = rock ? PATTERN.rock : PATTERN.earth;
        const ink = rock ? INK.rock : INK.earth;
        if (face === 's') quad(e, [x, y0, z + 1], [x + 1, y0, z + 1], [x + 1, y1, z + 1], [x, y1, z + 1], [0, 0, 1], color, pat, ink);
        else if (face === 'n') quad(e, [x, y0, z], [x, y1, z], [x + 1, y1, z], [x + 1, y0, z], [0, 0, -1], color, pat, ink);
        else if (face === 'e') quad(e, [x + 1, y0, z + 1], [x + 1, y0, z], [x + 1, y1, z], [x + 1, y1, z + 1], [1, 0, 0], color, pat, ink);
        else quad(e, [x, y0, z + 1], [x, y1, z + 1], [x, y1, z], [x, y0, z], [-1, 0, 0], color, pat, ink);
      };
      side(0, 1, 's');
      side(0, -1, 'n');
      side(1, 0, 'e');
      side(-1, 0, 'w');
      grow(x, 0, z);
      grow(x + 1, y1, z + 1);
      // Grass cards, scheme A: baked into the chunk. Skip tree cells so a trunk isn't inside a tuft.
      if (!tufts && h >= 2 && !trees.has(x + z * dims.sizeX) && hash(seed, x, z, 11) % 19 === 0) {
        const gx = x + 0.35 + ((hash(seed, x, z, 12) % 40) / 100);
        const gz = z + 0.35 + ((hash(seed, x, z, 13) % 40) / 100);
        const gy = y1;
        const gh = 0.28 + ((hash(seed, x, z, 14) % 20) / 100);
        card(e, [gx - 0.18, gy, gz], [gx + 0.18, gy, gz], [gx + 0.18, gy + gh, gz], [gx - 0.18, gy + gh, gz], [0, 0, 1]);
        card(e, [gx, gy, gz - 0.18], [gx, gy, gz + 0.18], [gx, gy + gh, gz + 0.18], [gx, gy + gh, gz - 0.18], [1, 0, 0]);
        grow(gx, gy + gh, gz);
      }
    }
  }
  if (tufts) {
    for (const t of tufts) {
      if (t.x < rect.x0 || t.z < rect.z0 || t.x >= rect.x1 + 1 || t.z >= rect.z1 + 1) continue;
      const gy = at(heights, dims, Math.floor(t.x), Math.floor(t.z)) * cellH;
      const gh = 0.26 + ((Math.abs(Math.round(t.x * 10 + t.z)) % 5) * 0.03);
      card(e, [t.x - 0.16, gy, t.z], [t.x + 0.16, gy, t.z], [t.x + 0.16, gy + gh, t.z], [t.x - 0.16, gy + gh, t.z], [0, 0, 1]);
      card(e, [t.x, gy, t.z - 0.16], [t.x, gy, t.z + 0.16], [t.x, gy + gh, t.z + 0.16], [t.x, gy + gh, t.z - 0.16], [1, 0, 0]);
      grow(t.x, gy + gh, t.z);
    }
  }
  const center: [number, number, number] = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
  const radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2 + 1.5;
  return { rect, mesh: toMesh(e), center, radius };
}

export function chunkCount(dims: WorldDims): number {
  const { chunksX, chunksZ } = chunksAcross(dims);
  return chunksX * chunksZ;
}
