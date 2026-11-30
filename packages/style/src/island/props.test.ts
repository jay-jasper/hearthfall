import { describe, expect, test } from 'vitest';
import { meshBounds, PATTERN } from '@/gen/mesh';
import { flameFragment, haloFragment, particlesFragment } from '@/render/shaders/fire-effects';
import { berryBushMesh, broadleafMesh, hearthMesh, pineMesh, rockMesh } from './props';

describe('generated island props', () => {
  test('trees, stones, berries, and the hearth build finite rounded meshes', () => {
    const meshes = [
      broadleafMesh(2, 3, 0.8),
      pineMesh(2, 3, 0.8),
      rockMesh(2, 3, 0.8),
      berryBushMesh(2, 3, 0.8),
      hearthMesh(2, 3, 0.8),
    ];
    for (const mesh of meshes) {
      expect(mesh.position.length).toBeGreaterThan(100);
      expect(mesh.position.length % 9).toBe(0);
      expect(mesh.position.length).toBe(mesh.normal.length);
      expect(mesh.position.length).toBe(mesh.color.length);
      expect(mesh.position.length / 3).toBe(mesh.pattern.length);
      expect([...mesh.position, ...mesh.normal].every(Number.isFinite)).toBe(true);
      expect(meshBounds(mesh).max[1]).toBeGreaterThan(0.8);
    }
  });

  test('generated tree silhouettes remain distinct', () => {
    const broadleaf = meshBounds(broadleafMesh(0, 0, 0));
    const pine = meshBounds(pineMesh(0, 0, 0));
    const broadleafWidth = broadleaf.max[0] - broadleaf.min[0];
    const pineWidth = pine.max[0] - pine.min[0];
    expect(broadleafWidth).toBeGreaterThan(pineWidth * 1.2);
    expect(broadleaf.max[1]).toBeGreaterThan(pine.max[1]);
  });

  test('the hearth keeps crossed logs and post-composite fire shaders use one color output', () => {
    const hearth = hearthMesh(1, 2, 0.3);
    expect([...hearth.pattern].filter((pattern) => pattern === PATTERN.bark).length).toBeGreaterThan(0);
    expect(flameFragment.match(/= tongue\(p,/g)).toHaveLength(5);
    for (const shader of [flameFragment, haloFragment, particlesFragment]) {
      expect(shader).toContain('layout(location = 0) out vec4 oColor;');
      expect(shader).not.toContain('layout(location = 1)');
      expect(shader).not.toContain('oId');
    }
    expect(flameFragment).toContain('sin(uTime');
  });
});
