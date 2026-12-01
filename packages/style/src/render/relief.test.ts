import { describe, expect, test } from 'vitest';
import { BODY_MARK, FOLIAGE } from '@/gen/foliage';
import { EDGE_FAR } from '@/gen/mesh';
import { heroParts } from '@/island/hero';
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

  test('小灯: her hair shell and her skin carry their marks, nothing else does, and they clash with no foliage code', () => {
    expect(Object.values(FOLIAGE)).not.toContain(BODY_MARK.hair);
    expect(Object.values(FOLIAGE)).not.toContain(BODY_MARK.skin);
    const parts = heroParts();
    const count = (name: string, mark: number): number => {
      const m = parts.find((p) => p.name === name)!.mesh;
      let k = 0;
      for (const e of m.edge) if (Math.abs(e - mark) < 1e-6) k++;
      return k;
    };
    expect(count('head', BODY_MARK.hair)).toBeGreaterThan(1000);   // the sculpted shell
    expect(count('head', BODY_MARK.skin)).toBeGreaterThan(100);    // the face
    expect(count('armL', BODY_MARK.skin)).toBeGreaterThan(100);
    expect(count('body', BODY_MARK.skin) + count('body', BODY_MARK.hair)).toBe(0);  // all cloth
    for (const p of parts) for (const e of p.mesh.edge) expect([EDGE_FAR, BODY_MARK.hair, BODY_MARK.skin]).toContain(e);
  });

  test('soft painting: hair strands and sheen, warm skin, a weave on cloth, a rim in the sky colour, all only on the clean figures', () => {
    expect(surfaceFragment).toContain('abs(vEdge - 208.0) < 0.5');
    expect(surfaceFragment).toContain('abs(vEdge - 209.0) < 0.5');
    expect(branch(21)).toContain('if (clean) {');
    expect(branch(21)).toContain('atan(off.x, off.z) * 72.0');   // a whole number of threads round: no seam
    expect(surfaceFragment).toContain('uSkyTint * 0.19');
  });

  test('trees: leaves let the light through when the eye looks toward the sun (not at night), bark has a grain', () => {
    const leaves = branch(17);
    expect(leaves).toContain('dot(look, uLight)');
    expect(leaves).toContain('(1.0 - uGlow)');
    const bark = branch(18);
    expect(bark).toContain('barkRelief(n, furrow)');
    expect(bark).toContain('fade(0.09)');
  });
});
