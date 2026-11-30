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
const INK = { grass: 11, sand: 12, earth: 13, rock: 14, water: 15, rockTop: 16, leaf: 17, trunk: 18, grassTuft: 11, dirtPatch: 11, flower: 21 };
const mixRgb = (a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const smoothNoise = (seed: number, x: number, z: number, channel: number): number => {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const value = (dx: number, dz: number): number => hash(seed, ix + dx, iz + dz, channel) / 0x1_0000_0000;
  const top = value(0, 0) + (value(1, 0) - value(0, 0)) * sx;
  const bottom = value(0, 1) + (value(1, 1) - value(0, 1)) * sx;
  return top + (bottom - top) * sz;
};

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

function vert(e: Emit, x: number, y: number, z: number, nx: number, ny: number, nz: number, color: readonly [number, number, number], pattern: number, ink: number, sway: number, edge = EDGE_FAR): void {
  e.pos.push(x, y, z);
  e.nor.push(nx, ny, nz);
  e.col.push(color[0], color[1], color[2]);
  e.pat.push(pattern);
  e.ink.push(ink);
  e.edg.push(edge);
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
  colors?: readonly (readonly [number, number, number])[],
): void {
  const p = [a, b, c, a, c, d];
  const s = [sway[0], sway[1], sway[2], sway[0], sway[2], sway[3]];
  const tint = colors ? [colors[0], colors[1], colors[2], colors[0], colors[2], colors[3]] : null;
  for (let i = 0; i < 6; i++) vert(e, p[i]![0], p[i]![1], p[i]![2], n[0], n[1], n[2], tint?.[i] ?? color, pattern, ink, s[i]!);
}

function triangle(
  e: Emit,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  n: readonly [number, number, number],
  color: readonly [number, number, number],
  pattern: number,
  ink: number,
  sway = 0,
): void {
  for (const p of [a, b, c]) vert(e, p[0], p[1], p[2], n[0], n[1], n[2], color, pattern, ink, sway);
}

/** A tapered curved leaf, drawn as one gently curved strip; the surface material renders both sides. */
function blade(e: Emit, x: number, y: number, z: number, height: number, width: number, angle: number, color: readonly [number, number, number], tip: readonly [number, number, number]): void {
  const center = (t: number): [number, number, number] => [
    x + Math.sin(angle) * (0.1 * t + 0.12 * t * t),
    y + height * t,
    z + Math.cos(angle) * (0.1 * t + 0.12 * t * t),
  ];
  const side = [Math.cos(angle), 0, -Math.sin(angle)] as const;
  const normal = [Math.sin(angle) * 0.18, 0.98, Math.cos(angle) * 0.18] as const;
  for (let step = 0; step < 3; step++) {
    const t0 = step / 3;
    const t1 = (step + 1) / 3;
    const w0 = width * (1 - t0) * (0.75 + 0.25 * Math.sin(Math.PI * t0));
    const w1 = width * (1 - t1) * (0.75 + 0.25 * Math.sin(Math.PI * t1));
    const c0 = center(t0), c1 = center(t1);
    const a: [number, number, number] = [c0[0] - side[0] * w0, c0[1], c0[2] - side[2] * w0];
    const b: [number, number, number] = [c0[0] + side[0] * w0, c0[1], c0[2] + side[2] * w0];
    const c: [number, number, number] = [c1[0] + side[0] * w1, c1[1], c1[2] + side[2] * w1];
    const d: [number, number, number] = [c1[0] - side[0] * w1, c1[1], c1[2] - side[2] * w1];
    const lower = color.map((v, i) => Math.round(v + (tip[i]! - v) * t0)) as unknown as readonly [number, number, number];
    const upper = color.map((v, i) => Math.round(v + (tip[i]! - v) * t1)) as unknown as readonly [number, number, number];
    quad(e, a, b, c, d, normal, color, PATTERN.none, INK.grassTuft, [t0 * 0.12, t0 * 0.12, t1, t1], [lower, lower, upper, upper]);
  }
}

function blossom(e: Emit, x: number, y: number, z: number, size: number): void {
  const white: readonly [number, number, number] = [250, 247, 232];
  const center: [number, number, number] = [x, y, z];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const a0 = a - 0.31;
    const a1 = a + 0.31;
    const innerL: [number, number, number] = [x + Math.cos(a0) * size * 0.18, y + 0.004, z + Math.sin(a0) * size * 0.18];
    const innerR: [number, number, number] = [x + Math.cos(a1) * size * 0.18, y + 0.004, z + Math.sin(a1) * size * 0.18];
    const outerR: [number, number, number] = [x + Math.cos(a1) * size, y, z + Math.sin(a1) * size];
    const outerL: [number, number, number] = [x + Math.cos(a0) * size, y, z + Math.sin(a0) * size];
    quad(e, innerL, innerR, outerR, outerL, [0, 1, 0], white, PATTERN.plaster, INK.flower);
    quad(e, innerL, outerL, outerR, innerR, [0, -1, 0], white, PATTERN.plaster, INK.flower);
  }
  const yellow: readonly [number, number, number] = [232, 182, 83];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = ((i + 1) / 6) * Math.PI * 2;
    const p: [number, number, number] = [x + Math.cos(a) * size * 0.2, y + 0.006, z + Math.sin(a) * size * 0.2];
    const q: [number, number, number] = [x + Math.cos(b) * size * 0.2, y + 0.006, z + Math.sin(b) * size * 0.2];
    triangle(e, center, q, p, [0, 1, 0], yellow, PATTERN.glow, INK.flower);
  }
}

function tuft(e: Emit, x: number, y: number, z: number, seed: number, flowers = true): number {
  const count = 16;
  const shades: readonly (readonly [number, number, number])[] = [
    [92, 160, 79], [111, 178, 84], [132, 192, 91], [151, 205, 98],
  ];
  const tips: readonly (readonly [number, number, number])[] = [
    [187, 220, 107], [215, 233, 122], [235, 241, 143],
  ];
  let top = y;
  for (let i = 0; i < count; i++) {
    const r = hash(seed, i, 31);
    const angle = ((r % 10000) / 10000) * Math.PI * 2;
    const height = 0.29 + ((r >>> 8) % 175) / 1000;
    const width = 0.058 + ((r >>> 18) % 34) / 1000;
    blade(e, x + (Math.cos(angle) * 0.036), y, z + (Math.sin(angle) * 0.036), height, width, angle, shades[i % shades.length]!, tips[i % tips.length]!);
    top = Math.max(top, y + height);
    if (flowers && i === 0 && hash(seed, 77) % 3 === 0) blossom(e, x + Math.cos(angle) * 0.12, y + height * 0.84, z + Math.sin(angle) * 0.12, 0.035);
  }
  return top;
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

/** Render-only smooth height sample; the sim keeps its integer collision terraces. */
export function renderHeightAt(heights: Uint8Array, dims: WorldDims, x: number, z: number): number {
  const corner = (cx: number, cz: number): number => {
    let sum = 0;
    for (const dz of [-1, 0]) {
      for (const dx of [-1, 0]) {
        const h = at(heights, dims, cx + dx, cz + dz);
        sum += h > 0 ? h * dims.cellH : dims.seaY;
      }
    }
    return sum * 0.25;
  };
  const ix = Math.floor(x), iz = Math.floor(z);
  const tx = x - ix, tz = z - iz;
  const a = corner(ix, iz), b = corner(ix + 1, iz);
  const c = corner(ix + 1, iz + 1), d = corner(ix, iz + 1);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (d * (1 - tx) + c * tx) * tz;
}

/** One chunk of softly rounded terrain, shoreline water, hand-shaped grass, and dirt flecks. */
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
  const cornerHeight = (gx: number, gz: number): number => {
    let sum = 0;
    for (const dz of [-1, 0]) for (const dx of [-1, 0]) {
      const h = at(heights, dims, gx + dx, gz + dz);
      sum += h > 0 ? h * cellH : seaY;
    }
    return sum * 0.25;
  };
  const corner = (gx: number, gz: number): [number, number, number] => {
    const around = [at(heights, dims, gx - 1, gz - 1), at(heights, dims, gx, gz - 1), at(heights, dims, gx, gz), at(heights, dims, gx - 1, gz)];
    const shore = around.some((h) => h === 0) && around.some((h) => h > 0);
    const shoreWobble = shore ? 0.1 : 0.055;
    const randomX = ((hash(seed, gx, gz, 91) % 10000) / 10000 - 0.5) * shoreWobble;
    const randomZ = ((hash(seed, gx, gz, 92) % 10000) / 10000 - 0.5) * shoreWobble;
    const coastX = (smoothNoise(seed, gx * 0.12, gz * 0.12, 94) - 0.5) * 1.25
      + (smoothNoise(seed, gx * 0.34, gz * 0.34, 95) - 0.5) * 0.62
      + (smoothNoise(seed, gx * 0.78, gz * 0.78, 96) - 0.5) * 0.22;
    const coastZ = (smoothNoise(seed, gx * 0.12 + 11.3, gz * 0.12 - 4.7, 97) - 0.5) * 1.25
      + (smoothNoise(seed, gx * 0.34 + 5.2, gz * 0.34 + 8.1, 98) - 0.5) * 0.62
      + (smoothNoise(seed, gx * 0.78 - 2.3, gz * 0.78 + 6.4, 99) - 0.5) * 0.22;
    const jx = shore ? coastX + randomX : randomX;
    const jz = shore ? coastZ + randomZ : randomZ;
    const noise = ((hash(seed, gx, gz, 93) % 1000) / 1000 - 0.5) * 0.025;
    return [gx + jx, cornerHeight(gx, gz) + noise, gz + jz];
  };
  const normalAt = (gx: number, gz: number): [number, number, number] => {
    const dx = (cornerHeight(gx + 1, gz) - cornerHeight(gx - 1, gz)) * 0.5;
    const dz = (cornerHeight(gx, gz + 1) - cornerHeight(gx, gz - 1)) * 0.5;
    const len = Math.hypot(dx, 1, dz);
    return [-dx / len, 1 / len, -dz / len];
  };
  const smoothQuad = (points: readonly [number, number, number][], normals: readonly [number, number, number][], color: readonly [number, number, number], pattern: number, ink: number, edges: readonly number[] = [EDGE_FAR, EDGE_FAR, EDGE_FAR, EDGE_FAR]): void => {
    const p = [points[0]!, points[1]!, points[2]!, points[0]!, points[2]!, points[3]!];
    const n = [normals[0]!, normals[1]!, normals[2]!, normals[0]!, normals[2]!, normals[3]!];
    const edge = [edges[0], edges[1], edges[2], edges[0], edges[2], edges[3]];
    for (let i = 0; i < 6; i++) vert(e, p[i]![0], p[i]![1], p[i]![2], n[i]![0], n[i]![1], n[i]![2], color, pattern, ink, 0, edge[i]!);
  };
  const waterEdgeAt = (gx: number, gz: number): number => {
    let distance = EDGE_FAR;
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const cellX = Math.floor(gx) + dx;
        const cellZ = Math.floor(gz) + dz;
        if (at(heights, dims, cellX, cellZ) <= 0) continue;
        distance = Math.min(distance, Math.max(0, Math.hypot(gx - (cellX + 0.5), gz - (cellZ + 0.5)) - 0.5));
      }
    }
    return Math.min(EDGE_FAR, distance);
  };
  const beachDistanceAt = (gx: number, gz: number): number => {
    let distance = EDGE_FAR;
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const cellX = Math.floor(gx) + dx;
        const cellZ = Math.floor(gz) + dz;
        if (at(heights, dims, cellX, cellZ) !== 1) continue;
        distance = Math.min(distance, Math.max(0, Math.hypot(gx - (cellX + 0.5), gz - (cellZ + 0.5)) - 0.62));
      }
    }
    return Math.min(EDGE_FAR, distance);
  };
  const seaDistanceAt = (gx: number, gz: number): number => {
    let distance = EDGE_FAR;
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const cellX = Math.floor(gx) + dx;
        const cellZ = Math.floor(gz) + dz;
        if (at(heights, dims, cellX, cellZ) !== 0) continue;
        distance = Math.min(distance, Math.max(0, Math.hypot(gx - (cellX + 0.5), gz - (cellZ + 0.5)) - 0.5));
      }
    }
    return Math.min(EDGE_FAR, distance);
  };
  const paintDirt = (x: number, z: number): void => {
    const r = 0.34 + (hash(seed, x, z, 42) % 32) / 100;
    const cx = x + 0.5 + ((hash(seed, x, z, 44) % 100) / 100 - 0.5) * 0.35;
    const cz = z + 0.5 + ((hash(seed, x, z, 45) % 100) / 100 - 0.5) * 0.35;
    const segments = 12;
    const rings = [
      { radius: 0.52, color: [130, 96, 61] as const },
      { radius: 0.82, color: [153, 115, 72] as const },
      { radius: 1.08, color: [174, 137, 87] as const },
      { radius: 1.22, color: COL.grass },
    ];
    const point = (angle: number, radial: number, q: number): [number, number, number] => {
      const px = cx + Math.cos(angle) * r * radial * q;
      const pz = cz + Math.sin(angle) * r * radial * q * (0.82 + 0.12 * Math.sin(angle * 2.0 + hash(seed, x, z, 47) * 1e-6));
      return [px, renderHeightAt(heights, dims, px, pz) + 0.008, pz];
    };
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const b = ((i + 1) / segments) * Math.PI * 2;
      const q0 = 0.9 + ((hash(seed, x, z, i + 46) % 100) / 100) * 0.23;
      const q1 = 0.9 + ((hash(seed, x, z, i + 54) % 100) / 100) * 0.23;
      for (let ring = 0; ring < rings.length - 1; ring++) {
        const inner = rings[ring]!;
        const outer = rings[ring + 1]!;
        const p0 = point(a, inner.radius, q0);
        const p1 = point(b, inner.radius, q1);
        const p2 = point(b, outer.radius, q1);
        const p3 = point(a, outer.radius, q0);
        quad(e, p0, p1, p2, p3, [0, 1, 0], inner.color, PATTERN.dirt, INK.dirtPatch,
          [0, 0, 0, 0], [inner.color, inner.color, outer.color, outer.color]);
      }
    }
  };
  for (let z = rect.z0; z <= rect.z1; z++) {
    for (let x = rect.x0; x <= rect.x1; x++) {
      const h = at(heights, dims, x, z);
      if (h === 0) {
        const p0 = corner(x, z + 1), p1 = corner(x + 1, z + 1), p2 = corner(x + 1, z), p3 = corner(x, z);
        // The water is one calm sea plane; only its shoreline vertices wander slightly.
        p0[1] = p1[1] = p2[1] = p3[1] = seaY;
        smoothQuad(
          [p0, p1, p2, p3],
          [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
          COL.sea,
          PATTERN.water,
          INK.water,
          [waterEdgeAt(x, z + 1), waterEdgeAt(x + 1, z + 1), waterEdgeAt(x + 1, z), waterEdgeAt(x, z)],
        );
        grow(p0[0], seaY, p0[2]);
        grow(p2[0], seaY, p2[2]);
        continue;
      }
      const beach = h === 1;
      const rock = h >= 4;
      const coastBlend = h === 2 ? Math.max(0, 1 - waterEdgeAt(x + 0.5, z + 0.5) / 4) * 0.3 : 0;
      const topColor = rock ? COL.rockTop : beach ? COL.sand : mixRgb(COL.grass, COL.sand, coastBlend);
      const topPat = rock ? PATTERN.rock : beach ? PATTERN.sand : PATTERN.grass;
      const topInk = rock ? INK.rockTop : INK.grass;
      const p0 = corner(x, z + 1), p1 = corner(x + 1, z + 1), p2 = corner(x + 1, z), p3 = corner(x, z);
      const edge = h === 1
        ? [seaDistanceAt(x, z + 1), seaDistanceAt(x + 1, z + 1), seaDistanceAt(x + 1, z), seaDistanceAt(x, z)]
        : h >= 2
          ? [beachDistanceAt(x, z + 1), beachDistanceAt(x + 1, z + 1), beachDistanceAt(x + 1, z), beachDistanceAt(x, z)]
          : undefined;
      smoothQuad([p0, p1, p2, p3], [normalAt(x, z + 1), normalAt(x + 1, z + 1), normalAt(x + 1, z), normalAt(x, z)], topColor, topPat, topInk, edge);
      grow(p0[0], p0[1], p0[2]);
      grow(p2[0], p2[1], p2[2]);
      if (h >= 2 && hash(seed, x, z, 41) % 27 === 0) paintDirt(x, z);
      if (!tufts && h >= 2 && !trees.has(x + z * dims.sizeX) && hash(seed, x, z, 11) % 18 === 0) {
        const gx = x + 0.35 + ((hash(seed, x, z, 12) % 40) / 100);
        const gz = z + 0.35 + ((hash(seed, x, z, 13) % 40) / 100);
        const gy = renderHeightAt(heights, dims, gx, gz);
        grow(gx, tuft(e, gx, gy, gz, hash(seed, x, z, 14)) + 0.12, gz);
      }
    }
  }
  if (tufts) {
    for (const t of tufts) {
      if (t.x < rect.x0 || t.z < rect.z0 || t.x >= rect.x1 + 1 || t.z >= rect.z1 + 1) continue;
      const gy = renderHeightAt(heights, dims, t.x, t.z);
      const top = tuft(e, t.x, gy, t.z, hash(seed, Math.round(t.x * 100), Math.round(t.z * 100)));
      grow(t.x, top + 0.12, t.z);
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
