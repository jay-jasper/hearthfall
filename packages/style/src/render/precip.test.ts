import { describe, expect, test } from 'vitest';
import { precipVertex } from './shaders/weather';

describe('M5 rain over the whole island', () => {
  test('drops are kept to the height map square, not the upstream 50-unit town', () => {
    expect(precipVertex).not.toMatch(/p\.x > 49\.0|p\.z > 49\.0/);
    expect(precipVertex).toMatch(/\(p\.xz - uMap\.xy\) \* uMap\.z/);
    expect(precipVertex).toMatch(/uniform float uWidth;/);
  });
});
