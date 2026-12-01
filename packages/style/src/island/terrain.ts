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

type Rgb = readonly [number, number, number];
const mixC = (a: Rgb, b: Rgb, t: number): Rgb => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];

interface BladeShape {
  /** Strips along the blade: more for long, arching blades. */
  steps: number;
  /** Outward reach at the tip, as a fraction of the height. */
  reach: number;
  /** 0 straight, 1 the tip arches over and droops. */
  droop: number;
  /** Turn of the flat side along the blade (radians at the tip). */
  twist: number;
  /** Turn of the flat side at the root, so neighbouring blades show their faces at different angles. */
  turn?: number;
}

/**
 * A tapered leaf drawn as one curved strip: it leans out, arches over by `droop`, twists a little,
 * and shades from a deep root through `color` to a light `tip`. Both sides render.
 */
function blade(e: Emit, x: number, y: number, z: number, height: number, width: number, angle: number, color: Rgb, tip: Rgb, shape: BladeShape = { steps: 3, reach: 0.4, droop: 0.2, twist: 0.2 }): void {
  const root = mixC(color, [48, 92, 52], 0.55);
  const ox = Math.sin(angle), oz = Math.cos(angle);
  const center = (t: number): [number, number, number] => {
    const out = height * shape.reach * (0.2 * t + 0.8 * t * t);
    return [x + ox * out, y + height * (t - shape.droop * 0.6 * t * t * t), z + oz * out];
  };
  const shade = (t: number): Rgb => (t < 0.4 ? mixC(root, color, t / 0.4) : mixC(color, tip, (t - 0.4) / 0.6));
  const normal = [ox * 0.3, 0.95, oz * 0.3] as const;
  for (let step = 0; step < shape.steps; step++) {
    const t0 = step / shape.steps;
    const t1 = (step + 1) / shape.steps;
    const w0 = width * Math.pow(1 - t0, 0.8) * (0.8 + 0.4 * Math.sin(Math.PI * t0));
    const w1 = width * Math.pow(1 - t1, 0.8) * (0.8 + 0.4 * Math.sin(Math.PI * t1));
    const s0 = angle + (shape.turn ?? 0) + shape.twist * t0, s1 = angle + (shape.turn ?? 0) + shape.twist * t1;
    const c0 = center(t0), c1 = center(t1);
    const a: [number, number, number] = [c0[0] - Math.cos(s0) * w0, c0[1], c0[2] + Math.sin(s0) * w0];
    const b: [number, number, number] = [c0[0] + Math.cos(s0) * w0, c0[1], c0[2] - Math.sin(s0) * w0];
    const c: [number, number, number] = [c1[0] + Math.cos(s1) * w1, c1[1], c1[2] - Math.sin(s1) * w1];
    const d: [number, number, number] = [c1[0] - Math.cos(s1) * w1, c1[1], c1[2] + Math.sin(s1) * w1];
    const lower = shade(t0), upper = shade(t1);
    quad(e, a, b, c, d, normal, color, PATTERN.none, SOFT_GRASS_INK, [t0 * t0, t0 * t0, t1 * t1, t1 * t1], [lower, lower, upper, upper]);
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

const GRASS_SHADES: readonly Rgb[] = [[92, 158, 72], [108, 172, 76], [124, 186, 82], [140, 196, 88]];
const GRASS_TIPS: readonly Rgb[] = [[190, 220, 110], [212, 232, 124], [232, 240, 150]];
const STRAW: Rgb = [196, 188, 118];
const STRAW_TIP: Rgb = [236, 226, 170];

/**
 * A clump of grass. Three kinds, picked by the seed: low round clumps (half), tall arching clumps
 * with a few dry straw blades (two in ten), and flowering clumps whose white flowers stand on
 * stems above the leaves (three in ten: they are what a meadow is remembered by). Returns the top height for the chunk bounds.
 */
function tuft(e: Emit, x: number, y: number, z: number, seed: number, flowers = true): number {
  const kind = hash(seed, 5) % 10;
  const tall = kind >= 5 && kind < 7;
  const flowering = flowers && kind >= 7;
  const count = tall ? 30 : flowering ? 22 : 18;
  const fan = (hash(seed, 91) / 0x1_0000_0000) * Math.PI * 2;
  const size = 0.85 + (hash(seed, 6) % 30) / 100;
  let top = y;
  for (let i = 0; i < count; i++) {
    const r = hash(seed, i, 31);
    const spread = (i / count) * Math.PI * 2 + (((r >>> 4) % 100) / 100 - 0.5) * 0.6;
    const angle = fan + spread;
    const inner = i % 3 === 0;
    const jitterH = ((r >>> 8) % 170) / 1000;
    const height = size * (tall ? (inner ? 0.95 : 0.62) + jitterH * 1.6 : flowering ? (inner ? 0.7 : 0.48) + jitterH * 1.2 : (inner ? 0.44 : 0.3) + jitterH * 0.8);
    const width = (tall ? 0.017 : flowering ? 0.021 : 0.025) + ((r >>> 18) % 12) / 1000;
    const foot = inner ? 0.02 : 0.07;
    const straw = tall && i % 6 === 5;
    const shape: BladeShape = tall
      ? { steps: 5, reach: inner ? 0.45 : 1.0, droop: inner ? 0.5 : 1.15, twist: 0.5 }
      : flowering
        ? { steps: 4, reach: inner ? 0.4 : 0.9, droop: inner ? 0.4 : 0.9, twist: 0.35 }
        : { steps: 3, reach: inner ? 0.4 : 0.85, droop: inner ? 0.3 : 0.7, twist: 0.25 };
    shape.turn = (i % 2 === 0 ? 1 : -1) * (0.45 + ((r >>> 24) % 40) / 100);
    blade(e, x + Math.sin(angle) * foot, y, z + Math.cos(angle) * foot, height, width, angle,
      straw ? STRAW : GRASS_SHADES[(i + kind) % GRASS_SHADES.length]!, straw ? STRAW_TIP : GRASS_TIPS[i % GRASS_TIPS.length]!, shape);
    top = Math.max(top, y + height);
  }
  if (flowering) {
    const n = 4 + (hash(seed, 78) % 2);
    for (let k = 0; k < n; k++) {
      const a = fan + (k / n) * Math.PI * 2 + 0.4;
      const reach = 0.08 + (hash(seed, 79, k) % 6) / 100;
      const h = size * (0.74 + (hash(seed, 80, k) % 20) / 100);
      // A thin stem rising a little above the leaves, the flower facing up on top.
      blade(e, x + Math.sin(a) * 0.02, y, z + Math.cos(a) * 0.02, h, 0.012, a, [96, 150, 70], [130, 176, 86], { steps: 3, reach: reach / h, droop: 0, twist: 0 });
      const fx = x + Math.sin(a) * 0.02 + Math.sin(a) * reach, fz = z + Math.cos(a) * 0.02 + Math.cos(a) * reach;
      blossom(e, fx, y + h, fz, 0.085 + (k % 2) * 0.015);
      top = Math.max(top, y + h + 0.02);
    }
  }
  return top;
}

/**
 * One harvestable tuft, the same clump chunkMesh would bake there. `picked`: cut down to a ring of
 * short straw stubble with a couple of green shoots coming back.
 */
export function tuftMesh(seed: number, heights: Uint8Array, dims: WorldDims, x: number, z: number, picked = false): MeshData {
  const e = emit();
  const gy = renderHeightAt(heights, dims, x, z);
  const s = hash(seed, Math.round(x * 100), Math.round(z * 100));
  if (!picked) {
    tuft(e, x, gy, z, s);
    return toMesh(e);
  }
  const fan = (hash(s, 91) / 0x1_0000_0000) * Math.PI * 2;
  for (let i = 0; i < 11; i++) {
    const a = fan + (i / 11) * Math.PI * 2;
    const shoot = i % 4 === 0;
    const h = shoot ? 0.16 + (hash(s, i, 3) % 6) / 100 : 0.06 + (hash(s, i, 2) % 4) / 100;
    blade(e, x + Math.sin(a) * 0.06, gy, z + Math.cos(a) * 0.06, h, shoot ? 0.02 : 0.024, a,
      shoot ? GRASS_SHADES[1]! : STRAW, shoot ? GRASS_TIPS[0]! : STRAW_TIP, { steps: 2, reach: 0.3, droop: shoot ? 0.4 : 0.05, twist: 0.2 });
  }
  return toMesh(e);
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
  /** False: the tufts only keep the scatter off their cells; the caller draws them (see tuftMesh). */
  bakeTufts = true,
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
  const smoothQuad = (points: readonly [number, number, number][], normals: readonly [number, number, number][], color: readonly [number, number, number], pattern: number, ink: number, edges: readonly number[] = [EDGE_FAR, EDGE_FAR, EDGE_FAR, EDGE_FAR], sways: readonly number[] = [0, 0, 0, 0]): void => {
    const p = [points[0]!, points[1]!, points[2]!, points[0]!, points[2]!, points[3]!];
    const n = [normals[0]!, normals[1]!, normals[2]!, normals[0]!, normals[2]!, normals[3]!];
    const edge = [edges[0], edges[1], edges[2], edges[0], edges[2], edges[3]];
    const sway = [sways[0], sways[1], sways[2], sways[0], sways[2], sways[3]];
    for (let i = 0; i < 6; i++) vert(e, p[i]![0], p[i]![1], p[i]![2], n[i]![0], n[i]![1], n[i]![2], color, pattern, ink, sway[i]!, edge[i]!);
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
  // Coast cells are cut finer (4×4) than the open sea, so their edges meet the sea's 1×1 quads in
  // T-junctions: if both sides rose with the swell, cracks would open there. The swell (shaders/ocean.ts)
  // is therefore only on open-sea corners whose four cells are all plain open sea, and dies to nothing
  // before it reaches a cut cell; it is carried as a negative sway (the sea never sways in the wind).
  const refinedAt = (x: number, z: number): boolean => {
    const fieldSamples = [coastSampleAt(x, z + 1), coastSampleAt(x + 1, z + 1), coastSampleAt(x + 1, z), coastSampleAt(x, z), coastSampleAt(x + 0.5, z + 0.5)];
    const minLand = Math.min(...fieldSamples.map((v) => v.land));
    const maxLand = Math.max(...fieldSamples.map((v) => v.land));
    const minBeach = Math.min(...fieldSamples.map((v) => v.beach));
    const maxBeach = Math.max(...fieldSamples.map((v) => v.beach));
    return (minLand < 0.985 && maxLand > 0.015) || (minBeach < 0.965 && maxBeach > 0.035);
  };
  const openCache = new Map<number, boolean>();
  const openSeaAt = (x: number, z: number): boolean => {
    const key = (x + 1) + (z + 1) * (dims.sizeX + 2);
    let v = openCache.get(key);
    if (v === undefined) {
      v = at(heights, dims, x, z) === 0 && !refinedAt(x, z);
      openCache.set(key, v);
    }
    return v;
  };
  const swellAtCorner = (gx: number, gz: number, edge: number): number =>
    openSeaAt(gx - 1, gz - 1) && openSeaAt(gx, gz - 1) && openSeaAt(gx - 1, gz) && openSeaAt(gx, gz) ? -smooth01(0.55, 2.3, edge) : 0;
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
      openCache.set((x + 1) + (z + 1) * (dims.sizeX + 2), h === 0 && !refine);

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
          [swellAtCorner(x, z + 1, waterDistanceAt(p0)), swellAtCorner(x + 1, z + 1, waterDistanceAt(p1)), swellAtCorner(x + 1, z, waterDistanceAt(p2)), swellAtCorner(x, z, waterDistanceAt(p3))],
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
  if (tufts && bakeTufts) {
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
