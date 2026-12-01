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
const INK = { grass: 11, sand: 12, earth: 13, rock: 14, water: 15, rockTop: 16, leaf: 17, trunk: 18, grassTuft: 11, flower: 21 };
// Paired with composite.ts: blades keep a soft outer contour without interior crease strokes.
const SOFT_GRASS_INK = 65533;
/** Petals: never inked, on either side of their border (see `petal()` in the composite shader). */
const PETAL_INK = 65532;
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
    quad(e, a, b, c, d, normal, color, PATTERN.none, SOFT_GRASS_INK, [t0 * 0.12, t0 * 0.12, t1, t1], [lower, lower, upper, upper]);
  }
}

function blossom(e: Emit, x: number, y: number, z: number, size: number): void {
  // Petals: soft-inked (no outline, no id edge) and near-unshaded so they stay white/cream at dusk.
  const white: readonly [number, number, number] = [255, 252, 240];
  const center: [number, number, number] = [x, y, z];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const a0 = a - 0.31;
    const a1 = a + 0.31;
    const innerL: [number, number, number] = [x + Math.cos(a0) * size * 0.18, y + 0.004, z + Math.sin(a0) * size * 0.18];
    const innerR: [number, number, number] = [x + Math.cos(a1) * size * 0.18, y + 0.004, z + Math.sin(a1) * size * 0.18];
    const outerR: [number, number, number] = [x + Math.cos(a1) * size, y, z + Math.sin(a1) * size];
    const outerL: [number, number, number] = [x + Math.cos(a0) * size, y, z + Math.sin(a0) * size];
    quad(e, innerL, innerR, outerR, outerL, [0, 1, 0], white, PATTERN.glow, PETAL_INK);
    quad(e, innerL, outerL, outerR, innerR, [0, -1, 0], white, PATTERN.glow, PETAL_INK);
  }
  const yellow: readonly [number, number, number] = [232, 182, 83];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = ((i + 1) / 6) * Math.PI * 2;
    const p: [number, number, number] = [x + Math.cos(a) * size * 0.2, y + 0.006, z + Math.sin(a) * size * 0.2];
    const q: [number, number, number] = [x + Math.cos(b) * size * 0.2, y + 0.006, z + Math.sin(b) * size * 0.2];
    triangle(e, center, q, p, [0, 1, 0], yellow, PATTERN.glow, PETAL_INK);
  }
}

function tuft(e: Emit, x: number, y: number, z: number, seed: number, flowers = true): number {
  const count = 16;
  const shades: readonly (readonly [number, number, number])[] = [
    [104, 170, 76], [120, 183, 79], [137, 196, 87], [151, 204, 91],
  ];
  const tips: readonly (readonly [number, number, number])[] = [
    [194, 223, 108], [218, 235, 124], [237, 244, 146],
  ];
  const fan = (hash(seed, 91) / 0x1_0000_0000) * Math.PI * 2;
  let top = y;
  for (let i = 0; i < count; i++) {
    const r = hash(seed, i, 31);
    // A full clump: blades all the way round, the taller ones in the middle, leaning out.
    const spread = (i / count) * Math.PI * 2 + (((r >>> 4) % 100) / 100 - 0.5) * 0.5;
    const angle = fan + spread;
    const inner = i % 3 === 0;
    const height = (inner ? 0.55 : 0.38) + ((r >>> 8) % 170) / 1000;
    const width = 0.06 + ((r >>> 18) % 32) / 1000;
    const foot = inner ? 0.015 : 0.045;
    blade(e, x + Math.sin(angle) * foot, y, z + Math.cos(angle) * foot, height, width, angle, shades[i % shades.length]!, tips[i % tips.length]!);
    top = Math.max(top, y + height);
  }
  // About a third of the clumps carry two or three little white flowers on short stems.
  if (flowers && hash(seed, 77) % 3 === 0) {
    const n = 2 + (hash(seed, 78) % 2);
    for (let k = 0; k < n; k++) {
      const a = fan + (k / n) * Math.PI * 2 + 0.4;
      blossom(e, x + Math.sin(a) * 0.13, y + 0.4 + k * 0.05, z + Math.cos(a) * 0.13, 0.075);
    }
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

interface CoastMasks {
  sizeX: number;
  sizeZ: number;
  fingerprint: number;
  land: Uint8Array;
  landBlur: Float32Array;
  beach: Uint8Array;
  beachBlur: Float32Array;
}

interface CoastSample {
  x: number;
  z: number;
  land: number;
  beach: number;
}

const coastMasksCache = new WeakMap<Uint8Array, CoastMasks>();
const coastBlurWeights = [1, 4, 1] as const;
// The land field is blurred wider (5×5 binomial) than the beach: thin spits and sharp points of
// land (the wedge between the river mouth and the sea) round off into soft headlands instead of
// a long needle of sand, while a three-cell river still reads as open water. Render only.
const landBlurWeights = [1, 4, 6, 4, 1] as const;

function coastMasksFor(heights: Uint8Array, dims: WorldDims): CoastMasks {
  const fingerprint = heightFingerprint(heights);
  const cached = coastMasksCache.get(heights);
  if (cached && cached.sizeX === dims.sizeX && cached.sizeZ === dims.sizeZ && cached.fingerprint === fingerprint) return cached;

  const count = dims.sizeX * dims.sizeZ;
  const land = new Uint8Array(count);
  const beach = new Uint8Array(count);
  const landBlur = new Float32Array(count);
  const beachBlur = new Float32Array(count);
  for (let z = 0; z < dims.sizeZ; z++) {
    for (let x = 0; x < dims.sizeX; x++) {
      const i = x + z * dims.sizeX;
      land[i] = heights[i]! > 0 ? 1 : 0;
      beach[i] = heights[i] === 1 ? 1 : 0;
    }
  }
  for (let z = 0; z < dims.sizeZ; z++) {
    for (let x = 0; x < dims.sizeX; x++) {
      let landSum = 0;
      let beachSum = 0;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= dims.sizeX || nz >= dims.sizeZ) continue;
          const ni = nx + nz * dims.sizeX;
          landSum += land[ni]! * landBlurWeights[dx + 2]! * landBlurWeights[dz + 2]!;
          if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) beachSum += beach[ni]! * coastBlurWeights[dx + 1]! * coastBlurWeights[dz + 1]!;
        }
      }
      const i = x + z * dims.sizeX;
      landBlur[i] = landSum / 256;
      beachBlur[i] = beachSum / 36;
    }
  }
  const fields = { sizeX: dims.sizeX, sizeZ: dims.sizeZ, fingerprint, land, landBlur, beach, beachBlur };
  coastMasksCache.set(heights, fields);
  return fields;
}

/** Samples a cell-centred field continuously, using water outside the map. */
function sampleMask(values: Uint8Array | Float32Array, dims: WorldDims, x: number, z: number): number {
  const px = x - 0.5, pz = z - 0.5;
  const x0 = Math.floor(px), z0 = Math.floor(pz);
  const tx = px - x0, tz = pz - z0;
  const cell = (cx: number, cz: number): number => cx < 0 || cz < 0 || cx >= dims.sizeX || cz >= dims.sizeZ ? 0 : values[cx + cz * dims.sizeX]!;
  const a = cell(x0, z0) * (1 - tx) + cell(x0 + 1, z0) * tx;
  const b = cell(x0, z0 + 1) * (1 - tx) + cell(x0 + 1, z0 + 1) * tx;
  return a * (1 - tz) + b * tz;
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

/** One chunk of softly rounded terrain, clipped shore water, and hand-shaped grass. */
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
  const coastMasks = coastMasksFor(heights, dims);
  const coastSampleCache = new Map<number, CoastSample>();
  const coastSampleAt = (gx: number, gz: number): CoastSample => {
    const qx = Math.round(gx * 4), qz = Math.round(gz * 4);
    const onFineGrid = Math.abs(gx * 4 - qx) < 1e-5 && Math.abs(gz * 4 - qz) < 1e-5;
    const key = qx + qz * (dims.sizeX * 4 + 1);
    if (onFineGrid) {
      const cached = coastSampleCache.get(key);
      if (cached) return cached;
    }
    const wx = gx
      + (smoothNoise(seed, gx * 0.11, gz * 0.11, 101) - 0.5) * 1.15
      + (smoothNoise(seed, gx * 0.32 + 5.3, gz * 0.32 - 2.1, 102) - 0.5) * 0.56
      + (smoothNoise(seed, gx * 0.82 - 3.7, gz * 0.82 + 6.2, 103) - 0.5) * 0.22;
    const wz = gz
      + (smoothNoise(seed, gx * 0.11 + 13.7, gz * 0.11 - 8.4, 104) - 0.5) * 1.15
      + (smoothNoise(seed, gx * 0.32 - 4.4, gz * 0.32 + 3.9, 105) - 0.5) * 0.56
      + (smoothNoise(seed, gx * 0.82 + 7.1, gz * 0.82 - 1.6, 106) - 0.5) * 0.22;
    const land = sampleMask(coastMasks.landBlur, dims, wx, wz) * 0.9 + sampleMask(coastMasks.land, dims, wx, wz) * 0.1;
    const beach = sampleMask(coastMasks.beachBlur, dims, wx, wz) * 0.9 + sampleMask(coastMasks.beach, dims, wx, wz) * 0.1;
    const value = { x: gx, z: gz, land, beach };
    if (onFineGrid) coastSampleCache.set(key, value);
    return value;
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
    return [gx, cornerHeight(gx, gz), gz];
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
  const shoreLevel = 0.48;
  const smooth01 = (a: number, b: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const waterDistanceAt = (sample: CoastSample): number => Math.abs(shoreLevel - sample.land) * 6;
  const beachDistanceAt = (sample: CoastSample): number => Math.max(0, (0.45 - sample.beach) * 8);
  const sandBlendAt = (sample: CoastSample): number => {
    const distance = Math.max(0, (sample.land - shoreLevel) * 6);
    const shoreSand = 1 - smooth01(0.08, 2.45, distance);
    const beachSand = smooth01(0.04, 0.48, sample.beach);
    return Math.max(shoreSand, beachSand);
  };
  const terrainHeightAt = (sample: CoastSample): number => {
    const raw = renderHeightAt(heights, dims, sample.x, sample.z);
    const rise = smooth01(shoreLevel, 0.86, sample.land);
    return seaY + (raw - seaY) * rise;
  };
  const terrainNormalAt = (x: number, z: number): [number, number, number] => {
    const step = 0.25;
    const dx = (terrainHeightAt(coastSampleAt(x + step, z)) - terrainHeightAt(coastSampleAt(x - step, z))) / (step * 2);
    const dz = (terrainHeightAt(coastSampleAt(x, z + step)) - terrainHeightAt(coastSampleAt(x, z - step))) / (step * 2);
    const len = Math.hypot(dx, 1, dz);
    return [-dx / len, 1 / len, -dz / len];
  };
  const clipTriangle = (triangle: readonly CoastSample[], keepLand: boolean): CoastSample[] => {
    const output: CoastSample[] = [];
    const inside = (v: CoastSample): boolean => keepLand ? v.land >= shoreLevel : v.land <= shoreLevel;
    const intersect = (a: CoastSample, b: CoastSample): CoastSample => {
      const t = (shoreLevel - a.land) / (b.land - a.land);
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        land: shoreLevel,
        beach: a.beach + (b.beach - a.beach) * t,
      };
    };
    let previous = triangle[triangle.length - 1]!;
    let previousInside = inside(previous);
    for (const current of triangle) {
      const currentInside = inside(current);
      if (currentInside) {
        if (!previousInside) output.push(intersect(previous, current));
        output.push(current);
      } else if (previousInside) output.push(intersect(previous, current));
      previous = current;
      previousInside = currentInside;
    }
    return output;
  };
  const emitClippedPolygon = (polygon: readonly CoastSample[], water: boolean, rock = false): void => {
    if (polygon.length < 3) return;
    const averageSand = polygon.reduce((sum, v) => sum + sandBlendAt(v), 0) / polygon.length;
    const pattern = water ? PATTERN.water : rock ? PATTERN.rock : averageSand > 0.74 ? PATTERN.sand : PATTERN.grass;
    const ink = water ? INK.water : rock ? INK.rockTop : INK.grass;
    const triangleCount = polygon.length - 2;
    for (let i = 0; i < triangleCount; i++) {
      const samples = [polygon[0]!, polygon[i + 1]!, polygon[i + 2]!] as const;
      const area = (samples[1].x - samples[0].x) * (samples[2].z - samples[0].z)
        - (samples[1].z - samples[0].z) * (samples[2].x - samples[0].x);
      if (Math.abs(area) < 1e-7) continue;
      for (const sample of samples) {
        const y = water ? seaY : terrainHeightAt(sample);
        const normal = water ? [0, 1, 0] as const : terrainNormalAt(sample.x, sample.z);
        const color = water ? COL.sea : rock ? COL.rockTop : mixRgb(COL.grass, COL.sand, sandBlendAt(sample));
        const edge = water ? waterDistanceAt(sample) : pattern === PATTERN.sand ? waterDistanceAt(sample) : beachDistanceAt(sample);
        vert(e, sample.x, y, sample.z, normal[0], normal[1], normal[2], color, pattern, ink, 0, edge);
        grow(sample.x, y, sample.z);
      }
    }
  };
  const tuftCells = new Set((tufts ?? []).map((t) => Math.floor(t.x) + Math.floor(t.z) * dims.sizeX));
  for (let z = rect.z0; z <= rect.z1; z++) {
    for (let x = rect.x0; x <= rect.x1; x++) {
      const h = at(heights, dims, x, z);
      const p0 = coastSampleAt(x, z + 1), p1 = coastSampleAt(x + 1, z + 1);
      const p2 = coastSampleAt(x + 1, z), p3 = coastSampleAt(x, z);
      const centerField = coastSampleAt(x + 0.5, z + 0.5);
      const fieldSamples = [p0, p1, p2, p3, centerField];
      const minLand = Math.min(...fieldSamples.map((v) => v.land));
      const maxLand = Math.max(...fieldSamples.map((v) => v.land));
      const minBeach = Math.min(...fieldSamples.map((v) => v.beach));
      const maxBeach = Math.max(...fieldSamples.map((v) => v.beach));
      const refine = (minLand < 0.985 && maxLand > 0.015) || (minBeach < 0.965 && maxBeach > 0.035);

      if (refine) {
        const divisions = 4;
        for (let sz = 0; sz < divisions; sz++) {
          for (let sx = 0; sx < divisions; sx++) {
            const x0 = x + sx / divisions, x1 = x + (sx + 1) / divisions;
            const z0 = z + sz / divisions, z1 = z + (sz + 1) / divisions;
            const q0 = coastSampleAt(x0, z1), q1 = coastSampleAt(x1, z1);
            const q2 = coastSampleAt(x1, z0), q3 = coastSampleAt(x0, z0);
            for (const tri of [[q0, q1, q2], [q0, q2, q3]] as const) {
              emitClippedPolygon(clipTriangle(tri, false), true);
              emitClippedPolygon(clipTriangle(tri, true), false, h >= 4);
            }
          }
        }
      } else if (h === 0) {
        const a = corner(x, z + 1), b = corner(x + 1, z + 1);
        const c = corner(x + 1, z), d = corner(x, z);
        a[1] = b[1] = c[1] = d[1] = seaY;
        smoothQuad(
          [a, b, c, d],
          [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
          COL.sea,
          PATTERN.water,
          INK.water,
          [waterDistanceAt(p0), waterDistanceAt(p1), waterDistanceAt(p2), waterDistanceAt(p3)],
        );
        grow(a[0], seaY, a[2]);
        grow(c[0], seaY, c[2]);
      } else {
        const beach = h === 1;
        const rock = h >= 4;
        const topColor = rock ? COL.rockTop : beach ? COL.sand : COL.grass;
        const topPat = rock ? PATTERN.rock : beach ? PATTERN.sand : PATTERN.grass;
        const topInk = rock ? INK.rockTop : INK.grass;
        const edge = beach
          ? [waterDistanceAt(p0), waterDistanceAt(p1), waterDistanceAt(p2), waterDistanceAt(p3)]
          : [beachDistanceAt(p0), beachDistanceAt(p1), beachDistanceAt(p2), beachDistanceAt(p3)];
        const a = corner(x, z + 1), b = corner(x + 1, z + 1);
        const c = corner(x + 1, z), d = corner(x, z);
        smoothQuad([a, b, c, d], [normalAt(x, z + 1), normalAt(x + 1, z + 1), normalAt(x + 1, z), normalAt(x, z)], topColor, topPat, topInk, edge);
        grow(a[0], a[1], a[2]);
        grow(c[0], c[1], c[2]);
      }
      if (h >= 2 && !trees.has(x + z * dims.sizeX) && !tuftCells.has(x + z * dims.sizeX) && hash(seed, x, z, 11) % 4 === 0) {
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
