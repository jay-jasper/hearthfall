import { describe, expect, test } from 'vitest';
import { compositeFragment } from './shaders/composite';
import { surfaceFragment } from './shaders/surface';

describe('pencil hatching space', () => {
  test('hatch strokes are placed in the surface plane (world xz or the wall tangent), not in gl_FragCoord', () => {
    expect(surfaceFragment).toContain('vec2 hp = flatish ? vW.xz : vec2(dot(vW.xz, tang), vW.y)');
    expect(surfaceFragment).toContain('the strokes belong to the surface');
    expect(surfaceFragment).not.toContain('hatchLayer(gl_FragCoord');
    expect(surfaceFragment).not.toContain('hatchLayer(vUv');
    // Paper grain is the screen-space layer. Hatching is not.
    expect(compositeFragment).toContain('gl_FragCoord.xy');
    const hatch = surfaceFragment.slice(surfaceFragment.indexOf('float hatchLayer'));
    expect(hatch.startsWith('float hatchLayer')).toBe(true);
    expect(hatch.slice(0, 800)).not.toContain('gl_FragCoord');
  });
});
