import { describe, expect, test } from 'vitest';
import { ISLAND_DIMS } from '@/core/dims';
import { selectChunks, sphereVisible, type ChunkSphere } from './cull';
import { eyeFrame } from './eyecam';
import {
  DIST_MAX,
  DIST_MIN,
  FOLLOW_FOV,
  FOG_REACH,
  PITCH_MAX,
  PITCH_MIN,
  classifyDrag,
  createFollow,
  dragFollow,
  followPose,
  setFollowCamera,
  stepFollow,
  subjectPixels,
  wheelGesture,
  zoomFollow,
} from './follow-cam';
import { chunkAt, chunksAcross } from '@/core/dims';

describe('follow camera', () => {
  test('drag yaws freely and clamps the depression to 35–60°', () => {
    const start = createFollow([80, 1, 80], { yaw: 0, pitch: 48, distance: 12 });
    const turned = dragFollow(start, 100, 0);
    expect(turned.yaw).toBeCloseTo(-25);
    const wrapped = dragFollow(start, -2000, 0);
    expect(wrapped.yaw).toBeCloseTo(500);
    expect(wrapped.yaw % 360).not.toBe(start.yaw);
    const down = dragFollow({ ...start, pitch: PITCH_MAX - 1 }, 0, 100);
    expect(down.pitch).toBe(PITCH_MAX);
    const up = dragFollow({ ...start, pitch: PITCH_MIN + 1 }, 0, -100);
    expect(up.pitch).toBe(PITCH_MIN);
  });

  test('zoom stays inside 2.6–16 and a short right-click is not a drag', () => {
    const start = createFollow([0, 0, 0], { distance: 12 });
    expect(zoomFollow(start, 5000).distance).toBe(DIST_MAX);
    expect(zoomFollow(start, -5000).distance).toBe(DIST_MIN);
    expect(classifyDrag(3.9)).toBe('click');
    expect(classifyDrag(4)).toBe('drag');
  });

  test('direct camera settings clamp pitch and distance while preserving the requested coast yaw', () => {
    const start = createFollow([0, 0, 0]);
    const camera = setFollowCamera(start, { yaw: 180, pitch: 64, distance: 2 });
    expect(camera.yaw).toBe(180);
    expect(camera.pitch).toBe(PITCH_MAX);
    expect(camera.distance).toBe(DIST_MIN);
  });

  test('the look-at point settles on its goal', () => {
    let state = createFollow([0, 0, 0]);
    state = { ...state, goal: [10, 2, -4] };
    for (let i = 0; i < 120; i++) state = stepFollow(state, 1 / 60);
    expect(state.target[0]).toBeCloseTo(10, 1);
    expect(state.target[1]).toBeCloseTo(2, 1);
    expect(state.target[2]).toBeCloseTo(-4, 1);
  });

  test('a 1.1-tall figure at the default distance is about 80–110px tall on an 800px view', () => {
    const px = subjectPixels(800, 12, 1.1, FOLLOW_FOV);
    expect(px).toBeGreaterThan(80);
    expect(px).toBeLessThan(110);
  });

  test('the far plane is a fog reach in front of the eye, not 150 past a map centre', () => {
    const pose = followPose(createFollow([80, 1, 80]));
    const frame = eyeFrame(pose, 1280, 800, { center: [...pose.eye], reach: FOG_REACH });
    expect(frame.far).toBeCloseTo(FOG_REACH, 5);
    expect(frame.near).toBeLessThan(0.02);
    expect(pose.pitch).toBeLessThan(0);
    expect(pose.pitch).toBeGreaterThanOrEqual(-PITCH_MAX);
    expect(pose.pitch).toBeLessThanOrEqual(-PITCH_MIN);
  });

  test('a horizontal wheel yaws and a vertical wheel zooms', () => {
    expect(wheelGesture(0, 40, false)).toEqual({ yawDeg: 0, zoomDelta: 40 });
    expect(wheelGesture(30, 4, false).zoomDelta).toBe(0);
    expect(wheelGesture(30, 4, false).yawDeg).toBeLessThan(0);
    expect(wheelGesture(30, 4, true)).toEqual({ yawDeg: 0, zoomDelta: 4 });
  });
});

describe('chunk culling', () => {
  test('the default island view stays inside the 30-chunk budget and still sees land', () => {
    const dims = ISLAND_DIMS;
    const pose = followPose(createFollow([dims.sizeX / 2, 1.2, dims.sizeZ / 2]));
    const frame = eyeFrame(pose, 1440, 900, { center: [...pose.eye], reach: FOG_REACH });
    const { chunksX, chunksZ } = chunksAcross(dims);
    const spheres: ChunkSphere[] = [];
    for (let cz = 0; cz < chunksZ; cz++) {
      for (let cx = 0; cx < chunksX; cx++) {
        const rect = chunkAt(dims, cx, cz);
        const center: [number, number, number] = [(rect.x0 + rect.x1) / 2, 1, (rect.z0 + rect.z1) / 2];
        spheres.push({ id: `${cx},${cz}`, center, radius: 12 });
      }
    }
    const visible = selectChunks(spheres, frame, FOG_REACH);
    expect(spheres).toHaveLength(100);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThanOrEqual(30);
    const behind: ChunkSphere = { id: 'back', center: [pose.eye[0] - frame.forward[0] * 20, pose.eye[1], pose.eye[2] - frame.forward[2] * 20], radius: 2 };
    expect(sphereVisible(behind, frame, FOG_REACH)).toBe(false);
  });
});
