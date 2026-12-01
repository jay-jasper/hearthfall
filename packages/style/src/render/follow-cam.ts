// Perspective follow camera (plan §4.5). Render-side state: it never enters the sim.
//
// Pitch is stored as a depression below the horizon (35–60°). The eye pose handed to
// `eyeFrame` negates it, because EyePose's pitch is degrees above the horizon.

import type { Vec3 } from '@/core/mat4';
import type { EyePose } from './api';

/** Vertical field of view. Narrower than littlecity's 62° fly lens, to keep the drawing from stretching. */
export const FOLLOW_FOV = 40;
/** Depression below the horizon, degrees. Below about 20° (half the fov) a strip of sky and the
 * horizon come into frame: the dusk sky and its haze are meant to be seen from a low orbit. */
export const PITCH_MIN = 14;
export const PITCH_MAX = 60;
/** Distance from the look-at point, world units. */
export const DIST_MIN = 2.6;
export const DIST_MAX = 16;
export const DIST_DEFAULT = 12;
/** Degrees of yaw (or depression) per CSS pixel of drag. */
export const DRAG_DEG_PER_PX = 0.25;
/**
 * Far plane and paper fog, world units in front of the eye. The old fly camera measured
 * 150 units past the centre of a 48-map; a follow camera measures from the eye.
 */
export const FOG_REACH = 72;
/** A right-button gesture shorter than this is a click, not a drag. */
export const DRAG_THRESHOLD_PX = 4;

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export interface FollowState {
  /** Degrees. Continuous: 370 and 10 are different stored values that look the same. */
  yaw: number;
  /** Depression below the horizon, degrees, always inside [PITCH_MIN, PITCH_MAX]. */
  pitch: number;
  distance: number;
  /** Smoothed look-at point. */
  target: [number, number, number];
  goal: [number, number, number];
  velocity: [number, number, number];
}

export interface FollowCameraSettings {
  yaw?: number;
  pitch?: number;
  distance?: number;
}

export function createFollow(goal: Vec3, opts: { yaw?: number; pitch?: number; distance?: number } = {}): FollowState {
  const target: [number, number, number] = [goal[0], goal[1], goal[2]];
  return {
    yaw: opts.yaw ?? 20,
    pitch: clamp(opts.pitch ?? 48, PITCH_MIN, PITCH_MAX),
    distance: clamp(opts.distance ?? DIST_DEFAULT, DIST_MIN, DIST_MAX),
    target,
    goal: [goal[0], goal[1], goal[2]],
    velocity: [0, 0, 0],
  };
}

/**
 * Right-drag. Horizontal pixels yaw freely (drag right orbits so the scene moves with the cursor).
 * Vertical pixels change the depression and then clamp it.
 */
export function dragFollow(state: FollowState, dx: number, dy: number): FollowState {
  return {
    ...state,
    yaw: state.yaw - dx * DRAG_DEG_PER_PX,
    pitch: clamp(state.pitch + dy * DRAG_DEG_PER_PX, PITCH_MIN, PITCH_MAX),
  };
}

/** Mouse-wheel delta in CSS pixels. Positive delta (wheel down) moves the eye out. */
export function zoomFollow(state: FollowState, deltaY: number): FollowState {
  const distance = clamp(state.distance * Math.exp(deltaY * 0.0011), DIST_MIN, DIST_MAX);
  return { ...state, distance };
}

/** Set an orbit pose directly (used by the dev capture hook); the live camera keeps its limits. */
export function setFollowCamera(state: FollowState, pose: FollowCameraSettings): FollowState {
  return {
    ...state,
    yaw: pose.yaw ?? state.yaw,
    pitch: clamp(pose.pitch ?? state.pitch, PITCH_MIN, PITCH_MAX),
    distance: clamp(pose.distance ?? state.distance, DIST_MIN, DIST_MAX),
  };
}

/** Critically damped step of the look-at point toward `goal`. `dt` ≤ 0 snaps. */
export function stepFollow(state: FollowState, dt: number): FollowState {
  if (!(dt > 0)) {
    return { ...state, target: [state.goal[0], state.goal[1], state.goal[2]], velocity: [0, 0, 0] };
  }
  const omega = 8;
  const target: [number, number, number] = [0, 0, 0];
  const velocity: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const x = state.target[i]! - state.goal[i]!;
    const v = state.velocity[i]!;
    const a = -2 * omega * v - omega * omega * x;
    velocity[i] = v + a * dt;
    target[i] = state.target[i]! + velocity[i]! * dt;
  }
  return { ...state, target, velocity };
}

export function setFollowGoal(state: FollowState, goal: Vec3): FollowState {
  return { ...state, goal: [goal[0], goal[1], goal[2]] };
}

/** Eye pose for `eyeFrame`. The far plane is `FOG_REACH` past the eye, not past a map centre. */
export function followPose(state: FollowState, fov = FOLLOW_FOV): EyePose {
  const yaw = state.yaw * DEG;
  const dep = state.pitch * DEG;
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(dep);
  const cp = Math.cos(dep);
  // EyePose pitch is -depression. forward = [-sy * cos(pitch), sin(pitch), -cy * cos(pitch)].
  const fx = -sy * cp;
  const fy = -sp;
  const fz = -cy * cp;
  return {
    eye: [state.target[0] - fx * state.distance, state.target[1] - fy * state.distance, state.target[2] - fz * state.distance],
    yaw: state.yaw,
    pitch: -state.pitch,
    fov,
  };
}

/** CSS pixels a 1-unit-tall subject occupies at `distance` on a view `height` pixels tall. */
export function subjectPixels(height: number, distance: number, subject = 1.1, fov = FOLLOW_FOV): number {
  const focal = height / 2 / Math.tan((fov * DEG) / 2);
  return (focal / distance) * subject;
}

export function classifyDrag(distancePx: number): 'click' | 'drag' {
  return distancePx < DRAG_THRESHOLD_PX ? 'click' : 'drag';
}

/**
 * Wheel / trackpad. A pinch (ctrlKey, how browsers report it) and a vertical wheel zoom.
 * A mostly-horizontal wheel, a trackpad sliding sideways, turns yaw. Degrees and a zoom delta
 * in the same units `dragFollow` / `zoomFollow` consume.
 */
export function wheelGesture(deltaX: number, deltaY: number, ctrlKey: boolean): { yawDeg: number; zoomDelta: number } {
  if (ctrlKey || Math.abs(deltaY) >= Math.abs(deltaX)) return { yawDeg: 0, zoomDelta: deltaY };
  return { yawDeg: -deltaX * 0.08, zoomDelta: 0 };
}
