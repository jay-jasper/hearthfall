// Original, code-drawn island props. Rounded profiles, small colour shifts, and shared
// ink groups make the forms read like layered paint without adding draw calls.

import { translation, type Vec3 } from '@/core/mat4';
import { hash } from '@/core/rand';
import { MeshBuilder, mergeMeshes, PATTERN, type MeshData } from '@/gen/mesh';
import { PALETTE } from '@/style/palette';

const SPHERE: readonly (readonly [number, number])[] = [
  [0, -1],
  [0.5, -0.84],
  [0.86, -0.5],
  [1, 0],
  [0.86, 0.5],
  [0.5, 0.84],
  [0, 1],
];

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

export function blob(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  options: { color?: string; pattern?: number; ink?: string; sway?: number; segments?: number } = {},
): void {
  b.setColor(options.color ?? PALETTE.leaf)
    .setPattern(options.pattern ?? PATTERN.leaves)
    .setInk(options.ink ?? 'blob')
    .setSway(options.sway ?? 0);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE, { segments: options.segments ?? 14, smooth: true });
  });
}

function trunk(b: MeshBuilder, x: number, z: number, y: number, scale: number, ink: string): void {
  b.setColor(PALETTE.trunk).setPattern(PATTERN.bark).setInk(ink).setSway(0);
  b.at(translation(x, y, z), () => {
    b.scale(scale, scale, scale);
    b.lathe(
      [
        [0.12, 0],
        [0.23, 0.11],
        [0.19, 0.25],
        [0.125, 0.48],
        [0.105, 0.82],
        [0.07, 1.15],
        [0.025, 1.4],
        [0, 1.48],
      ],
      { segments: 12, smooth: true },
    );
  });
  // Three shallow roots spread the trunk into the earth instead of ending in a peg.
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + 0.3;
    const rx = Math.cos(angle) * 0.16 * scale;
    const rz = Math.sin(angle) * 0.14 * scale;
    blob(b, x + rx, y + 0.08 * scale, z + rz, 0.13 * scale, 0.09 * scale, 0.11 * scale, {
      color: i === 1 ? '#8c6043' : PALETTE.trunk,
      pattern: PATTERN.bark,
      ink,
      segments: 10,
    });
  }
}

/** Broadleaf tree with a gently curved trunk and a cloud of overlapping leaf clusters. */
export function broadleafMesh(x: number, z: number, groundY: number, scale = 1): MeshData {
  const b = new MeshBuilder({ ink: `broadleaf-${x}-${z}` });
  const y = groundY;
  trunk(b, x, z, y, scale, 'trunk');

  b.setColor('#81583f').setPattern(PATTERN.bark).setInk('branch').setSway(0);
  for (const [angle, rise, length] of [
    [-0.82, 0.83, 0.56],
    [0.72, 0.94, 0.62],
    [2.55, 1.05, 0.5],
  ] as const) {
    b.at(translation(x, y + rise * scale, z), () => {
      b.rotateZ(angle);
      b.scale(scale, scale, scale);
      b.lathe(
        [
          [0.08, 0],
          [0.065, length * 0.45],
          [0.035, length * 0.85],
          [0, length],
        ],
        { segments: 8, smooth: true },
      );
    });
  }

  const clusters: readonly [number, number, number, number, number, number][] = [
    [0, 2.04, 0, 0.7, 0.53, 0.64],
    [-0.47, 2.1, 0.03, 0.48, 0.41, 0.48],
    [0.46, 2.11, 0.02, 0.49, 0.42, 0.49],
    [-0.2, 2.38, -0.28, 0.47, 0.41, 0.46],
    [0.28, 2.37, 0.29, 0.48, 0.42, 0.46],
    [0, 2.66, 0.03, 0.48, 0.43, 0.47],
    [-0.57, 2.44, -0.16, 0.37, 0.33, 0.4],
    [0.57, 2.43, 0.14, 0.37, 0.34, 0.4],
    [-0.32, 2.7, 0.36, 0.35, 0.33, 0.36],
    [0.34, 2.72, -0.29, 0.36, 0.34, 0.36],
    [0, 2.97, -0.08, 0.32, 0.31, 0.34],
  ];
  const greens = ['#91b971', '#a8c77c', '#a0c17b', '#b3ca82', '#829f68'];
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i]!;
    const variation = hash(Math.round(x * 1000), Math.round(z * 1000), i) % greens.length;
    blob(b, x + c[0] * scale, y + c[1] * scale, z + c[2] * scale, c[3] * scale, c[4] * scale, c[5] * scale, {
      color: greens[variation]!,
      pattern: PATTERN.leaves,
      ink: 'canopy',
      sway: 0.68,
      segments: 14,
    });
  }
  // Sunlit, small outer lobes give the crown a hand-shaped edge at close range.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const px = Math.cos(a) * 0.62;
    const pz = Math.sin(a) * 0.44;
    blob(b, x + px * scale, y + (2.33 + (i % 3) * 0.16) * scale, z + pz * scale, 0.19 * scale, 0.16 * scale, 0.2 * scale, {
      color: i % 2 === 0 ? '#bad18a' : '#91b874',
      pattern: PATTERN.leaves,
      ink: 'canopy',
      sway: 0.9,
      segments: 12,
    });
  }
  return b.build();
}

/** Layered evergreen with flat spreading boughs, small branch gaps, and a visible trunk. */
export function pineMesh(x: number, z: number, groundY: number, scale = 1): MeshData {
  const b = new MeshBuilder({ ink: `pine-${x}-${z}` });
  b.setColor(PALETTE.trunk).setPattern(PATTERN.bark).setInk('trunk').setSway(0);
  b.at(translation(x, groundY, z), () => {
    b.scale(scale * 0.48, scale * 1.55, scale * 0.48);
    b.lathe([[0.13, 0], [0.18, 0.12], [0.12, 0.45], [0.085, 0.9], [0.06, 1.3], [0.025, 1.58], [0, 1.72]], { segments: 12, smooth: true });
  });
  for (const [height, angle, length] of [
    [0.52, 0.2, 0.46], [0.67, 2.4, 0.5], [0.9, 4.5, 0.45],
    [1.12, 1.3, 0.37], [1.36, 3.7, 0.33], [1.58, 5.7, 0.27],
  ] as const) {
    b.setColor('#79553d').setPattern(PATTERN.bark).setInk('branch').setSway(0);
    b.at(translation(x, groundY + height * scale, z), () => {
      b.rotateZ(-Math.PI / 2);
      b.rotateY(angle);
      b.scale(scale, scale, scale);
      b.lathe([[0.055, 0], [0.042, length * 0.48], [0.023, length * 0.82], [0, length]], { segments: 8, smooth: true });
    });
  }
  // Scene pass: a fresher, warmer green than the old blue-teal (#537e68 up to #7fa883), so the pines
  // sit in one family with the meadow, the leafy trees and 小灯's warm orange instead of going cold.
  const tiers = [
    { y: 0.72, r: 0.78, h: 0.46, c: '#5b8a63' },
    { y: 1.31, r: 0.64, h: 0.43, c: '#68976c' },
    { y: 1.88, r: 0.49, h: 0.4, c: '#76a476' },
    { y: 2.4, r: 0.34, h: 0.52, c: '#8bb487' },
  ];
  tiers.forEach((tier, index) => {
    b.setColor(tier.c).setPattern(PATTERN.leaves).setInk(`pine-tier-${index}`).setSway(0.62);
    b.at(translation(x, groundY + tier.y * scale, z), () => {
      b.scale(scale, scale, scale);
      b.lathe(
        [
          [0.045, 0],
          [tier.r * 0.7, 0],
          [tier.r, tier.h * 0.08],
          [tier.r * 0.99, tier.h * 0.16],
          [tier.r * 0.84, tier.h * 0.27],
          [tier.r * 0.62, tier.h * 0.47],
          [tier.r * 0.34, tier.h * 0.73],
          [tier.r * 0.13, tier.h * 0.91],
          [0, tier.h],
        ],
        { segments: 14, smooth: true },
      );
    });
  });
  return b.build();
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (seed: number, ...k: number[]): number => hash(seed, ...k) / 0x1_0000_0000;
const smooth01 = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface BoulderOptions {
  stone: string;
  /** 0 bare; otherwise how far down the sides the moss reaches (0.2 a cap, 1 well down). */
  moss: number;
  /** Long dark cracks drawn on the surface. */
  cracks: number;
  ink: string;
  rings?: number;
  segments?: number;
}

/** Smooth 3D value noise, 0–1, seeded (trilinear over hashed lattice values, smoothstepped). */
function vnoise(seed: number, px: number, py: number, pz: number): number {
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  const f = (t: number): number => t * t * (3 - 2 * t);
  const fx = f(px - ix), fy = f(py - iy), fz = f(pz - iz);
  const v = (a: number, c: number, e: number): number => unit(seed, ix + a + 512, iy + c + 512, iz + e + 512);
  const lerp = (a: number, c: number, t: number): number => a + (c - a) * t;
  return lerp(
    lerp(lerp(v(0, 0, 0), v(1, 0, 0), fx), lerp(v(0, 1, 0), v(1, 1, 0), fx), fy),
    lerp(lerp(v(0, 0, 1), v(1, 0, 1), fx), lerp(v(0, 1, 1), v(1, 1, 1), fx), fy),
    fz,
  );
}

/**
 * A rounded stone, all of a piece: a finely divided sphere swelled in and out by a few slow seeded
 * waves (so it is never a perfect egg, and never has a corner), its crown eased flat and its bed
 * sunk in the ground. Normals come from the swelled surface itself, so the light rolls over its
 * bumps. Tone drifts smoothly over it. Moss grows in mottled patches, on the crown and in the hollows
 * and along the ground, coloured onto the stone's own vertices so it hugs the surface.
 */
function boulder(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, seed: number, o: BoulderOptions): void {
  const rings = o.rings ?? 12, segs = o.segments ?? 18;
  // three slow swells, then two finer undulations: a pebble's surface, never a corner
  const waves = [0, 1, 2, 3, 4].map((k) => {
    const t = unit(seed, k, 1) * Math.PI * 2, p = Math.acos(unit(seed, k, 2) * 2 - 1);
    const f = k < 3 ? 1.1 + k * 0.85 : 3.4 + (k - 3) * 1.3;
    return { d: [Math.sin(p) * Math.cos(t) * f, Math.cos(p) * f, Math.sin(p) * Math.sin(t) * f] as const, ph: unit(seed, k, 3) * 6.28, a: k < 3 ? 0.075 / (1 + k * 0.7) : 0.022 };
  });
  const radius = (d: readonly [number, number, number]): number =>
    1 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.d[0] * d[0] + w.d[1] * d[1] + w.d[2] * d[2] + w.ph), 0);
  const dirOf = (theta: number, phi: number): [number, number, number] => [Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi)];
  const surface = (theta: number, phi: number, lift = 0): [number, number, number] => {
    const d = dirOf(theta, phi);
    const r = radius(d) + lift;
    let py = d[1] * r;
    if (py > 0.3) py -= 0.2 * (py - 0.3) * (py - 0.3); //   the crown eased flatter, without a crease
    py = Math.max(py, -0.5); //                              the bed it lies on (in the ground)
    return [x + d[0] * r * rx, y + py * ry, z + d[2] * r * rz];
  };
  const normalAt = (theta: number, phi: number): Vec3 => {
    const e = 0.02;
    const t0 = Math.max(-Math.PI / 2 + 0.03, Math.min(Math.PI / 2 - 0.03, theta));
    const a = surface(t0 + e, phi), c = surface(t0 - e, phi), p = surface(t0, phi + e), q = surface(t0, phi - e);
    const u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const out = dirOf(theta, phi);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
    let l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-6 || Math.abs(theta) > Math.PI / 2 - 0.05) { n = [out[0] / rx, out[1] / ry, out[2] / rz]; l = Math.hypot(n[0], n[1], n[2]); }
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const stone = rgb(o.stone);
  const mossCols = [rgb('#7f9a4a'), rgb('#94ac55'), rgb('#adbd64')];
  const grid: [number, number, number][][] = [];
  const nGrid: Vec3[][] = [];
  const mossAt: number[][] = [];
  const toneAt: number[][] = [];
  const mossCol: Rgb[][] = [];
  for (let i = 0; i <= rings; i++) {
    const theta = -Math.PI / 2 + (i / rings) * Math.PI;
    const row: [number, number, number][] = [], nrow: Vec3[] = [], mrow: number[] = [], trow: number[] = [], crow: Rgb[] = [];
    for (let j = 0; j < segs; j++) {
      const phi = ((j + (i % 2) * 0.5) / segs) * Math.PI * 2;
      row.push(surface(theta, phi));
      nrow.push(normalAt(theta, phi));
      const d = dirOf(theta, phi);
      const up = d[1];
      const blot = vnoise(seed, d[0] * 2.4 + 3, d[1] * 2.4, d[2] * 2.4) * 0.65 + vnoise(seed + 7, d[0] * 6, d[1] * 6, d[2] * 6) * 0.35;
      const hollow = smooth01(0.0, -0.06, radius(d) - 1);
      const ground = smooth01(-0.25, -0.45, up);
      const crown = smooth01(0.1, 0.75, up);
      const score = crown * (0.2 + o.moss * 0.75) + hollow * 0.55 + ground * 0.45 + (blot - 0.5) * 1.1;
      mrow.push(o.moss > 0 ? smooth01(0.6, 0.74, score) : 0);
      trow.push(0.9 + 0.17 * vnoise(seed + 3, d[0] * 3.2, d[1] * 3.2, d[2] * 3.2));
      const mc = vnoise(seed + 11, d[0] * 4, d[1] * 4, d[2] * 4);
      crow.push(mc < 0.4 ? mixRgb(mossCols[0]!, mossCols[1]!, mc / 0.4) : mixRgb(mossCols[1]!, mossCols[2]!, (mc - 0.4) / 0.6));
    }
    grid.push(row); nGrid.push(nrow); mossAt.push(mrow); toneAt.push(trow); mossCol.push(crow);
  }
  b.setInk(o.ink).setSway(0);
  const colorOf = (i: number, j: number): Rgb => {
    const tone = toneAt[i]![j]!;
    const base: Rgb = [stone[0] * tone, stone[1] * tone, stone[2] * (tone - 0.03)];
    return mixRgb(base, mossCol[i]![j]!, mossAt[i]![j]!);
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      const a = grid[i]![j]!, bb = grid[i]![j1]!, c = grid[i + 1]![j1]!, d = grid[i + 1]![j]!;
      const na = nGrid[i]![j]!, nb = nGrid[i]![j1]!, nc = nGrid[i + 1]![j1]!, nd = nGrid[i + 1]![j]!;
      const mossy = (mossAt[i]![j]! + mossAt[i]![j1]! + mossAt[i + 1]![j1]! + mossAt[i + 1]![j]!) / 4;
      b.setPattern(mossy > 0.6 ? PATTERN.leaves : PATTERN.rock);
      const ca = colorOf(i, j), cb = colorOf(i, j1), cc = colorOf(i + 1, j1), cd = colorOf(i + 1, j);
      b.tri(a, c, bb, { colors: [ca, cc, cb], normals: [na, nc, nb] });
      b.tri(a, d, c, { colors: [ca, cd, cc], normals: [na, nd, nc] });
    }
  }
  // Cracks: a few thin dark seams wandering down from near the crown, lying just on the surface.
  b.setPattern(PATTERN.none).setColor([Math.round(stone[0] * 0.5), Math.round(stone[1] * 0.52), Math.round(stone[2] * 0.52)]);
  for (let k = 0; k < o.cracks; k++) {
    let phi = unit(seed, k, 7) * Math.PI * 2;
    const steps = 6;
    const w = 0.014 * Math.max(rx, rz);
    let prev: [number, number, number] | null = null;
    let prevPhi = phi;
    for (let s = 0; s <= steps; s++) {
      const theta = 0.85 - (s / steps) * (0.6 + unit(seed, k, 8) * 0.4);
      if (s > 0) phi += (unit(seed, k, s, 9) - 0.5) * 0.25;
      const p = surface(theta, phi, 0.012);
      if (prev) {
        const off = (ph: number): [number, number, number] => [-Math.sin(ph) * w, 0, Math.cos(ph) * w];
        const o0 = off(prevPhi), o1 = off(phi);
        b.quad([prev[0] - o0[0], prev[1], prev[2] - o0[2]], [prev[0] + o0[0], prev[1], prev[2] + o0[2]], [p[0] + o1[0], p[1], p[2] + o1[2]], [p[0] - o1[0], p[1], p[2] - o1[2]]);
      }
      prev = p;
      prevPhi = phi;
    }
  }
}

/** A pile of irregular, moss-grown stones: one big, two middling, a few small, seeded per pile. */
export function rockMesh(x: number, z: number, groundY: number): MeshData {
  const b = new MeshBuilder({ ink: `rock-${x}-${z}` });
  const seed = hash(Math.round(x * 100), Math.round(z * 100), 'rock');
  // Warm greys, a little yellow in them: the dusk grade's cool shade tint turns any neutral or blue
  // grey lilac, so the stone starts on the warm side of grey and lands on a natural one.
  const tints = ['#9d9a8d', '#a9a596', '#938f83', '#aca898'];
  const turn = unit(seed, 0) * Math.PI * 2;
  // [offset along, offset across, radius, height ratio, lift off the ground]
  const layout: [number, number, number, number, number][] = [
    [0, 0.05, 0.48 + unit(seed, 1) * 0.08, 1.3, 0],
    [0.5, 0.2, 0.32 + unit(seed, 2) * 0.06, 1.15, 0],
    [-0.46, 0.16, 0.3 + unit(seed, 3) * 0.06, 1.2, 0],
    [-0.12, 0.3, 0.24 + unit(seed, 8) * 0.04, 1.05, 0.42],
    [0.2, -0.46, 0.2 + unit(seed, 4) * 0.05, 1.0, 0],
    [-0.28, -0.42, 0.15 + unit(seed, 5) * 0.04, 0.95, 0],
    [0.62, -0.22, 0.12 + unit(seed, 6) * 0.04, 0.9, 0],
  ];
  if (unit(seed, 7) > 0.5) layout.push([-0.72, -0.1, 0.13, 0.85, 0]);
  layout.forEach(([u, v, r, h, lift], i) => {
    const px = x + (Math.cos(turn) * u - Math.sin(turn) * v);
    const pz = z + (Math.sin(turn) * u + Math.cos(turn) * v);
    const ry = r * h;
    boulder(b, px, groundY + ry * 0.48 + lift, pz, r * (1 + unit(seed, i, 11) * 0.15), ry, r * (0.9 + unit(seed, i, 12) * 0.2), hash(seed, i), {
      stone: tints[(i + (seed % 4)) % tints.length]!,
      moss: i === 0 ? 0.45 : i < 4 ? 0.4 : 0.3,
      cracks: i === 0 ? 2 : i < 3 ? 1 : 0,
      ink: `stone-${i}`,
      rings: r > 0.25 ? 14 : r > 0.17 ? 11 : 9,
      segments: r > 0.25 ? 22 : r > 0.17 ? 17 : 14,
    });
  });
  return b.build();
}

/** Low berry shrub with a soft leaf mound and hand-placed red fruit. */
export function berryBushMesh(x: number, z: number, groundY: number, scale = 1, fruit = true): MeshData {
  const b = new MeshBuilder({ ink: `berry-${x}-${z}` });
  const y = groundY;
  blob(b, x, y + 0.33 * scale, z, 0.48 * scale, 0.32 * scale, 0.43 * scale, {
    color: '#739967',
    pattern: PATTERN.leaves,
    ink: 'leaves',
    sway: 0.72,
    segments: 14,
  });
  const leafSpots = [
    [-0.3, 0.38, 0.13], [-0.12, 0.53, -0.2], [0.18, 0.47, 0.23], [0.31, 0.3, -0.08],
    [-0.29, 0.26, -0.2], [0.03, 0.61, 0.06], [0.38, 0.43, 0.03],
  ] as const;
  leafSpots.forEach((p, i) => blob(b, x + p[0] * scale, y + p[1] * scale, z + p[2] * scale, 0.22 * scale, 0.18 * scale, 0.2 * scale, {
    color: i % 2 ? '#8caf6d' : '#a5bd79',
    pattern: PATTERN.leaves,
    ink: 'leaves',
    sway: 0.9,
    segments: 10,
  }));
  const berries = [
    [-0.28, 0.31, 0.29], [-0.09, 0.47, 0.32], [0.16, 0.36, 0.37], [0.32, 0.25, 0.23],
    [-0.35, 0.19, -0.03], [-0.2, 0.56, -0.1], [0.06, 0.55, -0.34], [0.27, 0.4, -0.28],
    [0.38, 0.23, -0.02], [0.02, 0.25, 0.42], [-0.12, 0.35, -0.4],
  ] as const;
  // Picked: only a few green, unripe berries are left on it.
  if (!fruit) {
    berries.filter((_, i) => i % 4 === 1).forEach((p) => blob(b, x + p[0] * scale, y + p[1] * scale, z + p[2] * scale, 0.05 * scale, 0.05 * scale, 0.048 * scale, {
      color: '#a9bf72',
      pattern: PATTERN.leaves,
      ink: 'berries',
      segments: 8,
    }));
    return b.build();
  }
  berries.forEach((p, i) => blob(b, x + p[0] * scale, y + p[1] * scale, z + p[2] * scale, 0.075 * scale, 0.073 * scale, 0.07 * scale, {
    color: i % 3 === 0 ? '#c84d42' : '#dc6150',
    pattern: PATTERN.glow,
    ink: 'berries',
    segments: 8,
  }));
  return b.build();
}

/** A stone-ringed campfire. `burnt`: gone out, the logs charred black over grey ash. */
export function hearthMesh(x: number, z: number, groundY: number, burnt = false): MeshData {
  const b = new MeshBuilder({ ink: 'hearth' });
  blob(b, x, groundY + 0.012, z, 0.62, 0.018, 0.52, {
    color: '#9a7653',
    pattern: PATTERN.dirt,
    ink: 'hearth-dirt',
    segments: 14,
  });
  // Ring of rounded, warm grey stones (darker than a lit wall, so firelight warms them without
  // turning them pink), with a few dabs of moss low down where they meet the ground.
  const ring = 11;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2;
    const r = 0.39 + (i % 3) * 0.018;
    const size = 0.13 + unit(i, 21) * 0.04;
    boulder(b, x + Math.cos(a) * r, groundY + 0.055, z + Math.sin(a) * r, size * 1.1, size * 0.85, size, hash(i, 'hearth'), {
      stone: i % 3 === 0 ? '#918c82' : i % 3 === 1 ? '#9d988c' : '#88837a',
      moss: i % 3 === 1 ? 0.12 : 0,
      cracks: 0,
      ink: 'stones',
      rings: 9,
      segments: 14,
    });
  }

  // Two charred logs crossing the ember bed.
  for (let i = 0; i < 2; i++) {
    b.setColor(burnt ? (i ? '#2f2a27' : '#3b3430') : i ? '#51392c' : '#674631').setPattern(PATTERN.bark).setInk('logs').setSway(0);
    b.at(translation(x, groundY + 0.15, z), () => {
      if (i === 0) b.rotateZ(Math.PI / 2);
      else b.rotateX(Math.PI / 2);
      b.scale(1, 1, 1);
      b.lathe([[0.07, -0.38], [0.08, -0.24], [0.075, 0.2], [0.06, 0.38]], { segments: 9, smooth: true, capBottom: true, capTop: true });
    });
  }
  return b.build();
}

/** What is left of a felled tree: a short trunk, its pale cut face ringed, roots in the ground. */
export function stumpMesh(x: number, z: number, groundY: number, seed: number): MeshData {
  const b = new MeshBuilder({ ink: `stump-${x}-${z}` });
  const s = 0.9 + unit(seed, 1) * 0.2;
  b.setColor(PALETTE.trunk).setPattern(PATTERN.bark).setInk('stump').setSway(0);
  b.at(translation(x, groundY, z), () => {
    b.scale(s, s, s);
    b.rotateY(unit(seed, 2) * Math.PI * 2);
    b.lathe([[0.15, 0], [0.24, 0.06], [0.19, 0.14], [0.17, 0.27], [0.165, 0.3]], { segments: 12, smooth: true });
  });
  // The cut: a pale disc with a darker heart, a little tilted, as an axe leaves it.
  b.setColor('#d9b98a').setPattern(PATTERN.planks).setInk('stump-cut');
  b.at(translation(x, groundY + 0.3 * s, z), () => {
    b.rotateX(0.08);
    b.scale(0.165 * s, 0.012, 0.165 * s);
    b.lathe([[1, -1], [0.98, 0], [0.6, 0.9], [0, 1]], { segments: 12, smooth: true });
  });
  blob(b, x, groundY + 0.315 * s, z, 0.06 * s, 0.006, 0.06 * s, { color: '#b48a5c', pattern: PATTERN.planks, ink: 'stump-cut', segments: 10 });
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + unit(seed, 3) * 2;
    blob(b, x + Math.cos(a) * 0.19 * s, groundY + 0.04, z + Math.sin(a) * 0.19 * s, 0.11 * s, 0.06 * s, 0.09 * s, {
      color: i === 1 ? '#8c6043' : PALETTE.trunk,
      pattern: PATTERN.bark,
      ink: 'stump',
      segments: 9,
    });
  }
  return b.build();
}

/** A planted pinecone's first year: a thin stem and a few soft leaves (or needles for a pine). */
export function saplingMesh(x: number, z: number, groundY: number, pine: boolean, seed: number): MeshData {
  const b = new MeshBuilder({ ink: `sapling-${x}-${z}` });
  b.setColor('#8a6a48').setPattern(PATTERN.bark).setInk('sapling').setSway(0.3);
  b.at(translation(x, groundY, z), () => {
    b.lathe([[0.025, 0], [0.02, 0.2], [0.012, 0.42], [0, 0.46]], { segments: 6, smooth: true });
  });
  blob(b, x, groundY + 0.02, z, 0.12, 0.03, 0.12, { color: '#8a6e4c', pattern: PATTERN.dirt, ink: 'sapling-dirt', segments: 10 });
  if (pine) {
    for (let k = 0; k < 3; k++) {
      const y = groundY + 0.2 + k * 0.1;
      b.setColor(k % 2 ? '#5f8d5a' : '#6f9d63').setPattern(PATTERN.leaves).setInk('sapling-leaves').setSway(0.5);
      b.at(translation(x, y, z), () => {
        b.lathe([[0.13 - k * 0.03, 0], [0.07 - k * 0.015, 0.08], [0, 0.15]], { segments: 9, smooth: true, capBottom: true });
      });
    }
  } else {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + unit(seed, 4) * 2;
      const y = groundY + 0.26 + (k % 2) * 0.1;
      blob(b, x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08, 0.08, 0.05, 0.065, {
        color: k % 2 ? '#8fbf6c' : '#a5c97a',
        pattern: PATTERN.leaves,
        ink: 'sapling-leaves',
        sway: 0.6,
        segments: 9,
      });
    }
    blob(b, x, groundY + 0.45, z, 0.07, 0.06, 0.07, { color: '#9cc874', pattern: PATTERN.leaves, ink: 'sapling-leaves', sway: 0.7, segments: 9 });
  }
  return b.build();
}

/** A wider pit of two courses of stones. */
export function firepitMesh(x: number, z: number, groundY: number, burnt = false): MeshData {
  const b = new MeshBuilder({ ink: 'firepit' });
  b.add(hearthMesh(x, z, groundY, burnt));
  const ring = 14;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2 + 0.2;
    const r = 0.53 + (i % 2) * 0.02;
    const size = 0.12 + unit(i, 31) * 0.03;
    boulder(b, x + Math.cos(a) * r, groundY + 0.05, z + Math.sin(a) * r, size * 1.1, size * 0.8, size, hash(i, 'pit'), {
      stone: i % 2 ? '#a19c90' : '#8f8a80',
      moss: 0,
      cracks: 0,
      ink: 'pit-stones',
      rings: 8,
      segments: 12,
    });
  }
  return b.build();
}

/**
 * The 手作台: a thick plank top on four splayed legs, a stone anvil block at one end, a mallet
 * and a coil of rope lying on it, and a low shelf with a few offcuts.
 */
export function benchMesh(x: number, z: number, groundY: number, yaw = 0): MeshData {
  const b = new MeshBuilder({ ink: 'bench' });
  const wood = '#b0814f';
  const woodDark = '#8d6340';
  b.at(translation(x, groundY, z), () => {
    b.rotateY(yaw);
    b.setSway(0);
    // Legs, a little splayed.
    for (const [lx, lz] of [[-0.36, -0.2], [0.36, -0.2], [-0.36, 0.2], [0.36, 0.2]] as const) {
      b.setColor(woodDark).setPattern(PATTERN.bark).setInk('bench-legs');
      b.at(translation(lx, 0, lz), () => {
        b.rotateZ(-Math.sign(lx) * 0.06);
        b.rotateX(Math.sign(lz) * 0.06);
        b.lathe([[0.05, 0], [0.045, 0.25], [0.042, 0.52]], { segments: 8, smooth: true, capTop: true });
      });
    }
    // Stretchers and a low shelf.
    b.setColor(woodDark).setPattern(PATTERN.planks).setInk('bench-shelf');
    b.boxAt([0, 0.16, 0], [0.74, 0.035, 0.36]);
    b.setColor('#c79a62').setPattern(PATTERN.bark).setInk('bench-offcut');
    b.at(translation(-0.15, 0.2, 0.02), () => {
      b.rotateZ(Math.PI / 2);
      b.lathe([[0.04, -0.13], [0.042, 0.13]], { segments: 8, smooth: true, capBottom: true, capTop: true });
    });
    b.at(translation(0.05, 0.2, -0.06), () => {
      b.rotateZ(Math.PI / 2);
      b.rotateX(0.4);
      b.lathe([[0.035, -0.1], [0.036, 0.1]], { segments: 8, smooth: true, capBottom: true, capTop: true });
    });
    // The top: two thick planks with a gap line between.
    b.setColor(wood).setPattern(PATTERN.planks).setInk('bench-top');
    b.boxAt([0, 0.52, -0.115], [0.92, 0.075, 0.22], { bevelTop: true });
    b.setColor('#bb8b57').setPattern(PATTERN.planks).setInk('bench-top');
    b.boxAt([0, 0.52, 0.115], [0.92, 0.075, 0.22], { bevelTop: true });
    // Stone anvil block at the right end.
    boulder(b, 0.3, 0.66, 0, 0.11, 0.075, 0.1, hash(7, 'anvil'), { stone: '#9d988c', moss: 0, cracks: 0, ink: 'bench-stone', rings: 8, segments: 12 });
    // A mallet: a fat round head on a short handle.
    b.setColor('#8a6442').setPattern(PATTERN.bark).setInk('bench-mallet');
    b.at(translation(-0.12, 0.62, 0.1), () => {
      b.rotateY(0.5);
      b.rotateZ(Math.PI / 2);
      b.lathe([[0.016, -0.16], [0.016, 0.08]], { segments: 6, smooth: true, capBottom: true, capTop: true });
    });
    b.setColor('#a27448').setPattern(PATTERN.bark).setInk('bench-mallet');
    b.at(translation(-0.12 + Math.cos(0.5) * 0.1, 0.63, 0.1 - Math.sin(0.5) * 0.1), () => {
      b.rotateY(0.5);
      b.lathe([[0.045, -0.06], [0.05, 0], [0.045, 0.06]], { segments: 10, smooth: true, capBottom: true, capTop: true });
    });
    // A coil of rope.
    for (let k = 0; k < 3; k++) {
      blob(b, -0.32, 0.575 + k * 0.022, -0.1, 0.085 - k * 0.012, 0.016, 0.085 - k * 0.012, { color: k % 2 ? '#c9b07a' : '#d8bf88', pattern: PATTERN.cloth, ink: 'bench-rope', segments: 12 });
    }
  });
  return b.build();
}

export type HeldTool = 'axe' | 'pickaxe' | 'torch' | 'spear';

/**
 * A tool in 小灯's right hand, in the arm's own frame (the hand is at about (0.022, -0.252, 0.008)).
 * The handle runs forward out of the fist, so raising the arm lifts the head overhead.
 */
export function heldToolMesh(tool: HeldTool): MeshData {
  const b = new MeshBuilder({ ink: `held-${tool}` });
  const hx = 0.024, hy = -0.255, hz = 0.008;
  const handle = (len: number, tilt: number, color: string): void => {
    b.setColor(color).setPattern(PATTERN.bark).setInk(`held-${tool}-handle`).setSway(0);
    b.at(translation(hx, hy, hz), () => {
      b.rotateX(Math.PI / 2 - tilt);
      b.lathe([[0.017, -0.07], [0.016, len * 0.5], [0.014, len]], { segments: 7, smooth: true, capBottom: true, capTop: true });
    });
  };
  // Where a point `d` along the handle lands, with the handle tilted up by `tilt` from forward.
  const along = (d: number, tilt: number): [number, number, number] => [hx, hy + Math.sin(tilt) * d, hz + Math.cos(tilt) * d];
  if (tool === 'axe') {
    const tilt = 0.35;
    handle(0.36, tilt, '#9a7048');
    const [x, y, z] = along(0.31, tilt);
    b.setColor('#a8b0b4').setPattern(PATTERN.metal).setInk('held-axe-head');
    b.at(translation(x, y, z), () => {
      b.rotateX(-tilt);
      // A wedge: thick at the eye, thin and wider at the edge, pointing down-forward.
      b.polygon([[-0.012, 0.03, -0.03], [-0.012, 0.03, 0.03], [-0.004, -0.09, 0.05], [-0.004, -0.09, -0.05]]);
      b.polygon([[0.012, 0.03, 0.03], [0.012, 0.03, -0.03], [0.004, -0.09, -0.05], [0.004, -0.09, 0.05]]);
      b.quad([-0.012, 0.03, -0.03], [0.012, 0.03, -0.03], [0.012, 0.03, 0.03], [-0.012, 0.03, 0.03]);
      b.quad([-0.004, -0.09, 0.05], [0.004, -0.09, 0.05], [0.004, -0.09, -0.05], [-0.004, -0.09, -0.05]);
      b.quad([-0.012, 0.03, 0.03], [0.012, 0.03, 0.03], [0.004, -0.09, 0.05], [-0.004, -0.09, 0.05]);
      b.quad([0.012, 0.03, -0.03], [-0.012, 0.03, -0.03], [-0.004, -0.09, -0.05], [0.004, -0.09, -0.05]);
    });
    // A twine binding where head meets handle.
    blob(b, x, y + 0.01, z, 0.024, 0.03, 0.024, { color: '#cdb37c', pattern: PATTERN.cloth, ink: 'held-axe-bind', segments: 8 });
  } else if (tool === 'pickaxe') {
    const tilt = 0.3;
    handle(0.4, tilt, '#8f6743');
    const [x, y, z] = along(0.37, tilt);
    b.setColor('#9ea4a6').setPattern(PATTERN.metal).setInk('held-pick-head');
    b.at(translation(x, y, z), () => {
      b.rotateX(-tilt);
      // A curved bar across the handle end, pointed both ways.
      b.at(translation(0, -0.02, 0), () => {
        b.rotateX(Math.PI / 2);
        b.lathe([[0, -0.15], [0.016, -0.1], [0.024, 0], [0.016, 0.1], [0, 0.15]], { segments: 7, smooth: true });
      });
    });
    blob(b, x, y + 0.005, z, 0.026, 0.03, 0.026, { color: '#cdb37c', pattern: PATTERN.cloth, ink: 'held-pick-bind', segments: 8 });
  } else if (tool === 'spear') {
    // A long straight shaft held low, a knapped flint point bound on with twine.
    const tilt = 0.12;
    b.setColor('#a37b52').setPattern(PATTERN.bark).setInk('held-spear-shaft').setSway(0);
    b.at(translation(hx, hy, hz), () => {
      b.rotateX(Math.PI / 2 - tilt);
      b.lathe([[0.014, -0.28], [0.014, 0.2], [0.012, 0.62]], { segments: 7, smooth: true, capBottom: true, capTop: true });
    });
    const [x, y, z] = along(0.62, tilt);
    b.setColor('#7d8590').setPattern(PATTERN.stone).setInk('held-spear-point');
    b.at(translation(x, y, z), () => {
      b.rotateX(Math.PI / 2 - tilt);
      b.lathe([[0.012, 0], [0.034, 0.04], [0.026, 0.1], [0, 0.17]], { segments: 6, smooth: false });
    });
    blob(b, x, y, z, 0.02, 0.02, 0.035, { color: '#cdb37c', pattern: PATTERN.cloth, ink: 'held-spear-bind', segments: 8 });
  } else {
    const tilt = 0.95;
    handle(0.3, tilt, '#8b6440');
    const [x, y, z] = along(0.3, tilt);
    blob(b, x, y, z, 0.035, 0.045, 0.035, { color: '#c9ad73', pattern: PATTERN.cloth, ink: 'held-torch-wrap', segments: 9 });
    // The flame: a self-lit teardrop.
    b.setColor('#ffb040').setPattern(PATTERN.fire).setInk('held-torch-flame').setSway(0);
    b.at(translation(x, y + 0.03, z), () => {
      b.lathe([[0, 0], [0.045, 0.03], [0.05, 0.07], [0.03, 0.12], [0, 0.17]], { segments: 9, smooth: true });
    });
  }
  return b.build();
}

export function mergeProps(meshes: readonly MeshData[]): MeshData {
  return mergeMeshes(meshes);
}

export const propSway = (height: number): number => clamp01(height / 3);

/** The 咕嘟锅's state as drawn: cold, bubbling over its little firebox, or a dish waiting. */
export type PotState = 'idle' | 'cooking' | 'ready';

/**
 * The 咕嘟锅: a round clay pot with a lid, sitting in a squat ring of stones that is its own
 * firebox. Cooking shows embers between the stones; a ready dish lifts the lid aside.
 */
export function potMesh(x: number, z: number, groundY: number, state: PotState = 'idle'): MeshData {
  const b = new MeshBuilder({ ink: 'pot' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    const ring = 9;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2 + 0.3;
      const r = 0.3 + (i % 2) * 0.015;
      const size = 0.1 + unit(i, 47) * 0.025;
      boulder(b, Math.cos(a) * r, 0.06, Math.sin(a) * r, size * 1.05, size * 1.1, size, hash(i, 'potstone'), {
        stone: i % 2 ? '#a29c8f' : '#8e897f',
        moss: 0,
        cracks: 0,
        ink: 'pot-stones',
        rings: 8,
        segments: 10,
      });
    }
    if (state === 'cooking') {
      blob(b, 0, 0.05, 0, 0.17, 0.05, 0.17, { color: '#ff8a3a', pattern: PATTERN.fire, ink: 'pot-embers', segments: 10 });
    } else {
      blob(b, 0, 0.03, 0, 0.17, 0.035, 0.17, { color: '#4a3f38', pattern: PATTERN.dirt, ink: 'pot-ash', segments: 10 });
    }
    // The pot: a fat clay belly, a short neck and a rolled lip.
    b.setColor('#b86d4b').setPattern(PATTERN.plaster).setInk('pot-belly');
    b.lathe([[0.08, 0.12], [0.2, 0.17], [0.27, 0.28], [0.27, 0.38], [0.22, 0.48], [0.19, 0.52], [0.205, 0.55], [0.2, 0.57]], { segments: 18, smooth: true, capBottom: true });
    b.setColor('#9a5639').setPattern(PATTERN.stripes).setInk('pot-band');
    b.lathe([[0.276, 0.31], [0.28, 0.335], [0.276, 0.36]], { segments: 18, smooth: true });
    // The lid: on the pot while it bubbles, set aside (leaning on the stones) when the dish is ready.
    const lid = (): void => {
      b.setColor('#a96446').setPattern(PATTERN.plaster).setInk('pot-lid');
      b.lathe([[0.21, 0], [0.18, 0.04], [0.09, 0.07], [0.035, 0.075]], { segments: 16, smooth: true, capBottom: true });
      b.setColor('#7d4a33').setPattern(PATTERN.none).setInk('pot-knob');
      b.lathe([[0.035, 0.07], [0.045, 0.1], [0.03, 0.12], [0, 0.125]], { segments: 10, smooth: true });
    };
    if (state === 'ready') {
      b.at(translation(0.36, 0.14, 0.12), () => {
        b.rotateZ(1.15);
        lid();
      });
      // A warm dish showing in the mouth of the pot.
      blob(b, 0, 0.53, 0, 0.17, 0.035, 0.17, { color: '#e0a560', pattern: PATTERN.none, ink: 'pot-dish', segments: 14 });
    } else {
      b.at(translation(0, 0.56, 0), lid);
    }
  });
  return b.build();
}

/** A clam the tide left: two small ribbed shells, cream and pink, half sunk in the sand. */
export function clamMesh(x: number, z: number, groundY: number, id = 0): MeshData {
  const b = new MeshBuilder({ ink: 'clam' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    b.rotateY(unit(id, 5) * Math.PI * 2);
    const shell = (dx: number, dz: number, s: number, color: string): void => {
      b.setColor(color).setPattern(PATTERN.stripes).setInk('clam-shell');
      b.at(translation(dx, 0.01, dz), () => {
        b.scale(s * 1.15, s * 0.55, s);
        b.lathe([[0.001, 0], [0.5, 0.08], [0.86, 0.35], [1, 0.62], [0.8, 0.9], [0, 1]], { segments: 12, smooth: true, capBottom: true });
      });
    };
    shell(0, 0, 0.095, '#efdcc6');
    shell(0.11, 0.07, 0.07, '#e8c4b8');
  });
  return b.build();
}

/** Things dropped in the mist: a little cloth bundle tied at the top. */
export function dropMesh(x: number, z: number, groundY: number): MeshData {
  const b = new MeshBuilder({ ink: 'drop' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    blob(b, 0, 0.13, 0, 0.18, 0.14, 0.16, { color: '#8ea2b8', pattern: PATTERN.cloth, ink: 'drop-cloth', segments: 12 });
    blob(b, 0, 0.29, 0, 0.06, 0.05, 0.06, { color: '#7c90a6', pattern: PATTERN.cloth, ink: 'drop-knot', segments: 10 });
    blob(b, 0.05, 0.33, 0.02, 0.05, 0.025, 0.03, { color: '#9cb0c4', pattern: PATTERN.cloth, ink: 'drop-knot', segments: 8 });
    blob(b, -0.05, 0.33, -0.01, 0.045, 0.025, 0.03, { color: '#9cb0c4', pattern: PATTERN.cloth, ink: 'drop-knot', segments: 8 });
  });
  return b.build();
}
