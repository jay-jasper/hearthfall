// A few code-drawn props for the placeholder island. Original shapes, MeshBuilder only —
// no borrowed character, creature or item art.

import { translation } from '@/core/mat4';
import { FOLIAGE } from '@/gen/foliage';
import { MeshBuilder, mergeMeshes, PATTERN, type MeshData } from '@/gen/mesh';
import { PALETTE } from '@/style/palette';

/** A short pine: trunk plus two faceted cones. Reads from every yaw. */
export function pineMesh(x: number, z: number, groundY: number, scale = 1): MeshData {
  const b = new MeshBuilder({ ink: `pine-${x}-${z}` });
  const y = groundY;
  b.setColor(PALETTE.trunk).setPattern(PATTERN.bark).setInk('trunk').setSway(0);
  b.box([x + 0.4, y, z + 0.4], [x + 0.6, y + 0.5 * scale, z + 0.6], { skip: ['bottom'] });
  b.setColor(PALETTE.leaf).setPattern(PATTERN.leaves).setInk('crown').setEdge(FOLIAGE.evergreen);
  b.setSway((_px, py) => Math.min(1, Math.max(0, (py - y) / (1.8 * scale))));
  b.at(translation(x + 0.5, y + 0.4 * scale, z + 0.5), () => {
    b.lathe(
      [
        [0.95 * scale, 0],
        [0.12 * scale, 1.2 * scale],
        [0, 1.5 * scale],
      ],
      { segments: 6, smooth: false },
    );
  });
  b.at(translation(x + 0.5, y + 1.05 * scale, z + 0.5), () => {
    b.lathe(
      [
        [0.58 * scale, 0],
        [0.06 * scale, 0.85 * scale],
        [0, 1.05 * scale],
      ],
      { segments: 6, smooth: false },
    );
  });
  return b.build();
}

/** A ring of stones where the camera looks. Not a campfire yet — just a place to orbit. */
export function hearthMesh(x: number, z: number, groundY: number): MeshData {
  const b = new MeshBuilder({ ink: 'hearth' });
  b.setColor(PALETTE.stone).setPattern(PATTERN.stone).setInk('stones').setSway(0);
  const spots = [
    [0.55, 0.15],
    [-0.5, 0.35],
    [0.1, -0.6],
    [-0.2, 0.7],
    [0.75, -0.35],
  ] as const;
  for (const [dx, dz] of spots) {
    const s = 0.16 + ((Math.abs(dx) + Math.abs(dz)) % 0.08);
    b.box([x + dx, groundY, z + dz], [x + dx + s, groundY + s * 0.7, z + dz + s * 0.85], { skip: ['bottom'] });
  }
  return b.build();
}

/** A low stone pile, about 0.7 tall, readable from every side. */
export function rockMesh(x: number, z: number, groundY: number): MeshData {
  const b = new MeshBuilder({ ink: `rock-${x}-${z}` });
  b.setColor(PALETTE.rock).setPattern(PATTERN.rock).setInk('stones').setSway(0);
  b.box([x - 0.28, groundY, z - 0.22], [x + 0.22, groundY + 0.32, z + 0.24], { skip: ['bottom'] });
  b.setColor(PALETTE.stone).setPattern(PATTERN.rock).setInk('cap');
  b.box([x - 0.12, groundY + 0.28, z - 0.12], [x + 0.18, groundY + 0.58, z + 0.16], { skip: ['bottom'] });
  return b.build();
}

export function mergeProps(meshes: readonly MeshData[]): MeshData {
  return mergeMeshes(meshes);
}
