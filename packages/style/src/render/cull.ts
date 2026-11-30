// Chunk visibility for the perspective island: a sphere against the eye frustum, then a
// hard cap so a wide pitch cannot blow the "visible chunks ≤ 30" budget.

import type { Vec3 } from '@/core/mat4';
import type { EyeFrame } from './eyecam';

export interface ChunkSphere {
  id: string;
  center: Vec3;
  radius: number;
}

const dot = (a: Vec3, b: readonly [number, number, number]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** True when the sphere can meet the view before the paper fog swallows it. */
export function sphereVisible(sphere: ChunkSphere, frame: EyeFrame, fogFar: number): boolean {
  const d: Vec3 = [sphere.center[0] - frame.eye[0], sphere.center[1] - frame.eye[1], sphere.center[2] - frame.eye[2]];
  const z = dot(d, frame.forward);
  if (z > fogFar + sphere.radius || z < -sphere.radius) return false;
  const x = dot(d, frame.right);
  const y = dot(d, frame.up);
  const zx = Math.max(z, 0);
  const limX = frame.tanX * zx + sphere.radius * Math.hypot(1, frame.tanX);
  const limY = frame.tanY * zx + sphere.radius * Math.hypot(1, frame.tanY);
  return Math.abs(x) <= limX && Math.abs(y) <= limY;
}

/** Nearer chunks first, then at most `limit` of them. Distance is along the view. */
export function selectChunks(spheres: readonly ChunkSphere[], frame: EyeFrame, fogFar: number, limit = 30): ChunkSphere[] {
  const hit: { sphere: ChunkSphere; z: number }[] = [];
  for (const sphere of spheres) {
    if (!sphereVisible(sphere, frame, fogFar)) continue;
    const d: Vec3 = [sphere.center[0] - frame.eye[0], sphere.center[1] - frame.eye[1], sphere.center[2] - frame.eye[2]];
    hit.push({ sphere, z: dot(d, frame.forward) });
  }
  hit.sort((a, b) => a.z - b.z);
  return hit.slice(0, limit).map((h) => h.sphere);
}
