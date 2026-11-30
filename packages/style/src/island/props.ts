// Original, code-drawn island props. Rounded profiles, small colour shifts, and shared
// ink groups make the forms read like layered paint without adding draw calls.

import { translation } from '@/core/mat4';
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

/** Moss-capped cluster of rounded stones. */
export function rockMesh(x: number, z: number, groundY: number): MeshData {
  const b = new MeshBuilder({ ink: `rock-${x}-${z}` });
  const stones = [
    [-0.24, 0.19, -0.08, 0.29, 0.23, 0.26],
    [0.11, 0.21, -0.11, 0.32, 0.26, 0.3],
    [0.36, 0.14, 0.04, 0.22, 0.17, 0.2],
    [-0.11, 0.42, -0.06, 0.26, 0.28, 0.24],
    [0.18, 0.45, 0.07, 0.22, 0.25, 0.23],
  ] as const;
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i]!;
    const tint = i % 3 === 0 ? '#91a49d' : i % 3 === 1 ? '#a8b7ad' : '#82948d';
    blob(b, x + s[0], groundY + s[1], z + s[2], s[3], s[4], s[5], {
      color: tint,
      pattern: PATTERN.rock,
      ink: 'stone',
      segments: 12,
    });
    if (i > 0) {
      blob(b, x + s[0] - 0.04, groundY + s[1] + s[4] * 0.79, z + s[2] - 0.02, s[3] * 0.55, 0.045, s[5] * 0.55, {
        color: i % 2 === 0 ? '#809662' : '#a0b374',
        pattern: PATTERN.leaves,
        ink: 'moss',
        segments: 10,
      });
    }
  }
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
  const ring = 11;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2;
    const r = 0.39 + (i % 3) * 0.018;
    blob(b, x + Math.cos(a) * r, groundY + 0.1, z + Math.sin(a) * r, 0.15, 0.12, 0.13, {
      color: i % 3 === 0 ? '#c9b9a0' : '#d8c8af',
      pattern: PATTERN.stone,
      ink: 'stones',
      segments: 10,
    });
  }

  // Two charred logs crossing the ember bed.
  for (let i = 0; i < 2; i++) {
    b.setColor(i ? '#75513a' : '#8b5d3d').setPattern(PATTERN.bark).setInk('logs').setSway(0);
    b.at(translation(x, groundY + 0.15, z), () => {
      if (i === 0) b.rotateZ(Math.PI / 2);
      else b.rotateX(Math.PI / 2);
      b.scale(1, 1, 1);
      b.lathe([[0.07, -0.38], [0.08, -0.24], [0.075, 0.2], [0.06, 0.38]], { segments: 9, smooth: true, capBottom: true, capTop: true });
    });
  }

  // The layered flame shares the chunk pool with its stones; sway in the surface shader
  // keeps it alive without a per-frame geometry rebuild.
  const flame = (dx: number, dz: number, width: number, height: number, color: string, ink: string): void => {
    b.setColor(color).setPattern(PATTERN.fire).setInk(ink).setSway(1);
    b.at(translation(x + dx, groundY + 0.2, z + dz), () => {
      b.scale(width, height, width * 0.8);
      b.lathe([[0, 0], [0.54, 0.08], [0.92, 0.26], [1, 0.44], [0.76, 0.64], [0.48, 0.83], [0.22, 1.03], [0, 1.34]], { segments: 11, smooth: true });
    });
  };
  flame(0, 0, 0.22, 0.64, '#df6738', 'flame');
  flame(-0.09, 0.02, 0.13, 0.51, '#f59a3f', 'flame');
  flame(0.1, -0.04, 0.1, 0.43, '#ffe08a', 'flame');

  for (let i = 0; i < 4; i++) {
    const a = i * 1.73;
    const r = 0.56 + (i % 2) * 0.13;
    blob(b, x + Math.cos(a) * r, groundY + 0.63 + (i % 3) * 0.13, z + Math.sin(a) * r, 0.028, 0.028, 0.028, {
      color: '#ffd36f',
      pattern: PATTERN.glow,
      ink: 'motes',
      sway: 1,
      segments: 7,
    });
  }
  return b.build();
}

export function mergeProps(meshes: readonly MeshData[]): MeshData {
  return mergeMeshes(meshes);
}

export const propSway = (height: number): number => clamp01(height / 3);
