import { describe, expect, test } from 'vitest';
import { surfaceFragment } from './shaders/surface';

// The art pass's per-pixel detail lives in the surface shader: code, no textures.
const branch = (pat: number): string => {
  const at = surfaceFragment.indexOf(`} else if (pat == ${pat}) {`);
  expect(at).toBeGreaterThan(0);
  const next = surfaceFragment.indexOf('} else if (pat ==', at + 10);
  return surfaceFragment.slice(at, next);
};

describe('per-pixel relief', () => {
  test('no texture is sampled for it', () => {
    expect(surfaceFragment).not.toMatch(/uniform sampler2D t(Rock|Stone|Bark|Hair|Cloth|Normal)/);
  });

  test('stone: a relief normal modulates the light inside the stepped tone, and fades out when small', () => {
    const rock = branch(10);
    expect(rock).toContain('stoneRelief(n, 1.0, hollow)');
    expect(rock).toContain('fade(0.1)');
    // the tone steps still come from the round mesh normal (toneOf(n) above), not the relief
    expect(surfaceFragment).toContain('float s = toneOf(n);');
    expect(surfaceFragment).not.toContain('toneOf(nb)');
  });
});
