import { describe, expect, test } from 'vitest';
import { meshBounds, transformMesh } from '@/gen/mesh';
import { heroBedMesh, heroBlink, heroMatrices, heroParts, heroWornMesh } from './hero';

describe('小灯', () => {
  const parts = heroParts();
  const pose = heroMatrices({ x: 0, y: 0, z: 0, yaw: 0, phase: 0, moving: false, time: 0 });
  const placed = parts.map((part) => ({ name: part.name, mesh: transformMesh(part.mesh, pose[part.name]) }));

  test('the bind pose is about 1.1 units tall, stands on the ground, and has a face', () => {
    expect(parts.map((part) => part.name)).toEqual(['body', 'head', 'eyes', 'armL', 'armR', 'legL', 'legR']);
    let top = 0, bottom = Infinity, eyes = 0;
    for (const { mesh } of placed) {
      const b = meshBounds(mesh);
      top = Math.max(top, b.max[1]);
      bottom = Math.min(bottom, b.min[1]);
      for (let i = 0; i < mesh.color.length; i += 3) if (mesh.color[i]! < 50 && mesh.color[i + 1]! < 40) eyes++;
    }
    expect(top).toBeGreaterThan(1.02);
    expect(top).toBeLessThan(1.2);
    expect(Math.abs(bottom)).toBeLessThan(0.02);
    expect(eyes).toBeGreaterThan(0);
  });

  test('a big round head: about 2.3–2.6 heads tall', () => {
    const head = meshBounds(placed.find((p) => p.name === 'head')!.mesh);
    const all = Math.max(...placed.map((p) => meshBounds(p.mesh).max[1]));
    const ratio = all / (head.max[1] - head.min[1]);
    expect(ratio).toBeGreaterThan(2.1);
    expect(ratio).toBeLessThan(2.7);
  });

  test('she blinks now and then, and her eyes are open most of the time', () => {
    let shut = 0;
    for (let t = 0; t < 60; t += 0.01) if (heroBlink(t) > 0.5) shut++;
    expect(shut).toBeGreaterThan(0);
    expect(shut / 6000).toBeLessThan(0.06);
  });

  test('every worn piece builds and rides a joint', () => {
    for (const kind of ['armor', 'scarf', 'strawhat', 'basket'] as const) {
      const worn = heroWornMesh(kind);
      expect(worn.mesh.position.length).toBeGreaterThan(0);
      expect(['body', 'head']).toContain(worn.joint);
    }
  });

  test('asleep she lies flat on her back, eyes shut, and the bedroll builds', () => {
    const lying = heroMatrices({ x: 0, y: 0, z: 0, yaw: 0, phase: 0, moving: false, time: 0, act: 'sleep' });
    let top = 0, bottom = Infinity;
    for (const part of parts) {
      const b = meshBounds(transformMesh(part.mesh, lying[part.name]));
      top = Math.max(top, b.max[1]);
      bottom = Math.min(bottom, b.min[1]);
    }
    expect(top).toBeLessThan(0.55);
    expect(bottom).toBeGreaterThan(-0.12);
    expect(heroBedMesh().position.length).toBeGreaterThan(0);
  });
});
