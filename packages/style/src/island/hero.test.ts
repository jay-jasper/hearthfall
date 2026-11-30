import { describe, expect, test } from 'vitest';
import { meshBounds, transformMesh } from '@/gen/mesh';
import { heroMatrices, heroParts } from './hero';

describe('小灯', () => {
  test('the bind pose is about 1.1 units tall and has a face', () => {
    const parts = heroParts();
    expect(parts.map((part) => part.name)).toEqual(['body', 'head', 'armL', 'armR', 'legL', 'legR']);
    const pose = heroMatrices({ x: 0, y: 0, z: 0, yaw: 0, phase: 0, moving: false });
    let top = 0;
    let eyes = 0;
    for (const part of parts) {
      const mesh = transformMesh(part.mesh, pose[part.name]);
      top = Math.max(top, meshBounds(mesh).max[1]);
      for (let i = 0; i < mesh.color.length; i += 3) {
        if (mesh.color[i]! < 50 && mesh.color[i + 1]! < 40) eyes++;
      }
    }
    expect(top).toBeGreaterThan(1.02);
    expect(top).toBeLessThan(1.2);
    expect(eyes).toBeGreaterThan(0);
  });
});