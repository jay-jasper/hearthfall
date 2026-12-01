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

function blob(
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
  const tiers = [
    { y: 0.72, r: 0.78, h: 0.46, c: '#537e68' },
    { y: 1.31, r: 0.64, h: 0.43, c: '#608b72' },
    { y: 1.88, r: 0.49, h: 0.4, c: '#6b9879' },
    { y: 2.4, r: 0.34, h: 0.52, c: '#7fa883' },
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

/**
 * An irregular, faceted stone: a coarse sphere pushed in and out by a few seeded waves, with a
 * flattened bed so it sits on the ground and a squashed crown. Facets are flat-shaded and each one
 * gets its own small shift of tone, like dabs of paint. Moss is coloured onto the stone's own
 * vertices (on the crown, on ledges that face up, and in the crease along the ground), so it
 * hugs the surface and fades out softly instead of sitting on top as a separate cap.
 */
function boulder(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, seed: number, o: BoulderOptions): void {
  const rings = o.rings ?? 7, segs = o.segments ?? 10;
  const waves = [0, 1, 2, 3].map((k) => {
    const t = unit(seed, k, 1) * Math.PI * 2, p = Math.acos(unit(seed, k, 2) * 2 - 1);
    const f = 1.6 + k * 1.1;
    return { d: [Math.sin(p) * Math.cos(t) * f, Math.cos(p) * f, Math.sin(p) * Math.sin(t) * f] as const, ph: unit(seed, k, 3) * 6.28, a: 0.11 / (1 + k * 0.55) };
  });
  const radius = (d: readonly [number, number, number]): number =>
    1 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.d[0] * d[0] + w.d[1] * d[1] + w.d[2] * d[2] + w.ph), 0);
  const surface = (theta: number, phi: number, lift = 0): [number, number, number] => {
    const d: [number, number, number] = [Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi)];
    const r = radius(d) + lift;
    let py = d[1] * r;
    if (py > 0.55) py = 0.55 + (py - 0.55) * 0.6; //   a squashed, slightly flat crown
    py = Math.max(py, -0.5); //                         the bed it lies on
    return [x + d[0] * r * rx, y + py * ry, z + d[2] * r * rz];
  };
  const stone = rgb(o.stone);
  const mossCols = [rgb('#7f9a4a'), rgb('#9bb158'), rgb('#b0bf66')];
  const grid: [number, number, number][][] = [];
  const mossAt: number[][] = [];
  for (let i = 0; i <= rings; i++) {
    const theta = -Math.PI / 2 + (i / rings) * Math.PI;
    const row: [number, number, number][] = [];
    const mrow: number[] = [];
    for (let j = 0; j < segs; j++) {
      const phi = ((j + (i % 2) * 0.5 + (unit(seed, i, j, 4) - 0.5) * 0.35) / segs) * Math.PI * 2;
      row.push(surface(theta, phi));
      const up = Math.sin(theta);
      const n = unit(seed, i, j, 5);
      const crown = smooth01(0.75 - o.moss * 0.9, 1.0 - o.moss * 0.6, up + (n - 0.5) * 0.5);
      const crease = i <= 1 ? smooth01(0.45, 0.8, n) * Math.min(1, o.moss * 1.6) : 0;
      mrow.push(o.moss > 0 ? Math.max(crown, crease) : 0);
    }
    grid.push(row);
    mossAt.push(mrow);
  }
  b.setInk(o.ink).setSway(0);
  const colorOf = (i: number, j: number, f: number): Rgb => {
    const tone = 0.9 + 0.16 * f;
    const base: Rgb = [stone[0] * tone, stone[1] * tone, stone[2] * (tone - 0.03)];
    const m = mossAt[i]![j % segs]!;
    return mixRgb(base, mossCols[(i + j) % 3]!, m);
  };
  // Smooth normals, from the ellipsoid the stone was pushed out of: the facets keep their silhouette
  // (a stone is still chipped) but the light and the creases' ink run over them as over a pebble.
  const nrm = (q: readonly [number, number, number]): Vec3 => {
    const v: [number, number, number] = [(q[0] - x) / (rx * rx), (q[1] - y) / (ry * ry), (q[2] - z) / (rz * rz)];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      const f = unit(seed, i, j, 6);
      const a = grid[i]![j]!, bb = grid[i]![j1]!, c = grid[i + 1]![j1]!, d = grid[i + 1]![j]!;
      const mossy = (mossAt[i]![j]! + mossAt[i]![j1]! + mossAt[i + 1]![j1]! + mossAt[i + 1]![j]!) / 4;
      b.setPattern(mossy > 0.55 ? PATTERN.leaves : PATTERN.rock);
      const cols = [colorOf(i, j, f), colorOf(i, j1, f), colorOf(i + 1, j1, f), colorOf(i + 1, j, f)];
      // Wound so the face looks outwards; split along alternating diagonals for an irregular cut.
      if ((i + j) % 2 === 0) {
        b.tri(a, c, bb, { colors: [cols[0]!, cols[2]!, cols[1]!], normals: [nrm(a), nrm(c), nrm(bb)] });
        b.tri(a, d, c, { colors: [cols[0]!, cols[3]!, cols[2]!], normals: [nrm(a), nrm(d), nrm(c)] });
      } else {
        b.tri(a, d, bb, { colors: [cols[0]!, cols[3]!, cols[1]!], normals: [nrm(a), nrm(d), nrm(bb)] });
        b.tri(bb, d, c, { colors: [cols[1]!, cols[3]!, cols[2]!], normals: [nrm(bb), nrm(d), nrm(c)] });
      }
    }
  }
  // Cracks: thin dark seams wandering down from near the crown, lying just on the surface.
  b.setPattern(PATTERN.none).setColor([Math.round(stone[0] * 0.45), Math.round(stone[1] * 0.48), Math.round(stone[2] * 0.5)]);
  for (let k = 0; k < o.cracks; k++) {
    let phi = unit(seed, k, 7) * Math.PI * 2;
    const steps = 4;
    const w = 0.02 * Math.max(rx, rz);
    let prev: [number, number, number] | null = null;
    let prevPhi = phi;
    for (let s = 0; s <= steps; s++) {
      const theta = 0.95 - (s / steps) * (0.9 + unit(seed, k, 8) * 0.5);
      if (s > 0) phi += (unit(seed, k, s, 9) - 0.5) * 0.35;
      const p = surface(theta, phi, 0.02);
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
      cracks: i === 0 ? 3 : i < 4 ? 1 : 0,
      ink: `stone-${i}`,
      rings: r > 0.25 ? 7 : 5,
      segments: r > 0.25 ? 11 : 8,
    });
  });
  return b.build();
}

/** Low berry shrub with a soft leaf mound and hand-placed red fruit. */
export function berryBushMesh(x: number, z: number, groundY: number, scale = 1): MeshData {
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
  berries.forEach((p, i) => blob(b, x + p[0] * scale, y + p[1] * scale, z + p[2] * scale, 0.075 * scale, 0.073 * scale, 0.07 * scale, {
    color: i % 3 === 0 ? '#c84d42' : '#dc6150',
    pattern: PATTERN.glow,
    ink: 'berries',
    segments: 8,
  }));
  return b.build();
}

/** A stone-ringed campfire for the starting campsite. */
export function hearthMesh(x: number, z: number, groundY: number): MeshData {
  const b = new MeshBuilder({ ink: 'hearth' });
  blob(b, x, groundY + 0.012, z, 0.62, 0.018, 0.52, {
    color: '#9a7653',
    pattern: PATTERN.dirt,
    ink: 'hearth-dirt',
    segments: 14,
  });
  // Ring of irregular, cool grey stones (darker than a lit wall, so firelight warms them without
  // turning them pink).
  const ring = 11;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2;
    const r = 0.39 + (i % 3) * 0.018;
    const size = 0.13 + unit(i, 21) * 0.04;
    boulder(b, x + Math.cos(a) * r, groundY + 0.055, z + Math.sin(a) * r, size * 1.1, size * 0.85, size, hash(i, 'hearth'), {
      stone: i % 3 === 0 ? '#918c82' : i % 3 === 1 ? '#9d988c' : '#88837a',
      moss: 0,
      cracks: i % 4 === 0 ? 1 : 0,
      ink: 'stones',
      rings: 5,
      segments: 8,
    });
  }

  // Two charred logs crossing the ember bed.
  for (let i = 0; i < 2; i++) {
    b.setColor(i ? '#51392c' : '#674631').setPattern(PATTERN.bark).setInk('logs').setSway(0);
    b.at(translation(x, groundY + 0.15, z), () => {
      if (i === 0) b.rotateZ(Math.PI / 2);
      else b.rotateX(Math.PI / 2);
      b.scale(1, 1, 1);
      b.lathe([[0.07, -0.38], [0.08, -0.24], [0.075, 0.2], [0.06, 0.38]], { segments: 9, smooth: true, capBottom: true, capTop: true });
    });
  }
  return b.build();
}

export function mergeProps(meshes: readonly MeshData[]): MeshData {
  return mergeMeshes(meshes);
}

export const propSway = (height: number): number => clamp01(height / 3);
