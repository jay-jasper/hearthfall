// Poses shared by the orbit-camera maths (kept so the migrated fly-camera tests still frame a
// picture) and the perspective eye. The town-view contract from littlecity's render/api.ts is
// not part of this library.

import type { Vec3 } from '@/core/mat4';

export interface CameraPose {
  /** Degrees about the vertical axis. 0 looks north (toward −z); 90 looks west (toward −x). */
  yaw: number;
  /** Degrees above the horizon, clamped to 10–85 so you cannot look from under the island. */
  pitch: number;
  /** 1 fits the whole framed map in the view's height. */
  zoom: number;
  /** The point looked at, in columns and terrace levels (level is multiplied by CELL_H). */
  target: readonly [number, number, number];
}

/**
 * A perspective eye. World units, not terrace levels.
 * yaw as CameraPose (0 looks north, toward −z; 90 looks west); pitch in degrees above the horizon
 * (negative looks down); fov the vertical field of view in degrees.
 */
export interface EyePose {
  eye: readonly [number, number, number];
  yaw: number;
  pitch: number;
  fov: number;
}

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}
