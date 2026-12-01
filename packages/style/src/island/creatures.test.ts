import { describe, expect, test } from 'vitest';
import { meshBounds, PATTERN } from '@/gen/mesh';
import { creatureMesh, type CreatureKind } from './creatures';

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
});
