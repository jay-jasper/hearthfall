// Camera-relative stick → a world direction the sim can store.
// Quantized to 1/1024 of a turn so two yaws that agree on the stick
// produce the exact same command.

const TURN = 1024;
const TAU = Math.PI * 2;

export interface Stick {
  /** -1 to 1. Positive is camera-right (D). */
  x: number;
  /** -1 to 1. Positive is camera-forward (W). */
  z: number;
}

export interface WorldDir {
  x: number;
  z: number;
}

/** Yaw degrees, same convention as the follow camera: 0 looks toward -z. */
export function cameraFlat(yawDeg: number): { fx: number; fz: number; rx: number; rz: number } {
  const yaw = (yawDeg * Math.PI) / 180;
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  // Match follow-cam's forward on the ground: (-sin yaw, -cos yaw).
  return { fx: -sy, fz: -cy, rx: cy, rz: -sy };
}

/** Null when the stick is idle. Otherwise a unit vector on a 1024-way compass. */
export function stickToWorld(stick: Stick, yawDeg: number): WorldDir | null {
  const basis = cameraFlat(yawDeg);
  const x = basis.rx * stick.x + basis.fx * stick.z;
  const z = basis.rz * stick.x + basis.fz * stick.z;
  const len = Math.hypot(x, z);
  if (len < 0.2) return null;
  const turns = Math.atan2(x / len, z / len) / TAU;
  const q = Math.round(turns * TURN);
  const a = (q / TURN) * TAU;
  return { x: Math.sin(a), z: Math.cos(a) };
}

export function keysToStick(keys: { w: boolean; a: boolean; s: boolean; d: boolean }): Stick {
  let x = 0;
  let z = 0;
  if (keys.d) x += 1;
  if (keys.a) x -= 1;
  if (keys.w) z += 1;
  if (keys.s) z -= 1;
  return { x, z };
}
