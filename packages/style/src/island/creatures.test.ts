import { describe, expect, test } from 'vitest';
import { meshBounds, PATTERN } from '@/gen/mesh';
import { creatureMesh, trapMesh, type CreatureKind } from './creatures';

describe('creatures', () => {
  const kinds: CreatureKind[] = ['rabbit', 'boar', 'crawler'];
  test.each(kinds)('%s stands on the ground, smooth (no fur fray), with a glint in its eyes', (kind) => {
    const m = creatureMesh(kind);
    const b = meshBounds(m);
    expect(Math.abs(b.min[1])).toBeLessThan(0.02);
    expect(m.pattern.every((p) => p !== PATTERN.hair)).toBe(true);
    let glint = 0;
    for (let i = 0; i < m.color.length; i += 3) if (m.color[i]! > 250 && m.color[i + 1]! > 245 && m.color[i + 2]! > 235) glint++;
    expect(glint).toBeGreaterThan(0);
  });

  test('the 草绳套 lies low; sprung, its twig stands up over the catch', () => {
    const set = meshBounds(trapMesh(0, 0, 0, 3, false));
    const sprung = meshBounds(trapMesh(0, 0, 0, 3, true));
    expect(set.max[1]).toBeLessThan(0.45);
    expect(set.min[1]).toBeGreaterThan(-0.05);
    expect(sprung.max[1]).toBeGreaterThan(set.max[1] + 0.15);
  });
});
