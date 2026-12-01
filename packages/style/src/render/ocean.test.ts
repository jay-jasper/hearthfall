import { describe, expect, test } from 'vitest';
import { CREST_MAX, OCEAN_LIGHT, OCEAN_NORMAL, OCEAN_SWELL, WAVES, swellAt, swellNormal } from './shaders/ocean';
import { surfaceFragment, surfaceVertex } from './shaders/surface';

describe('the sea swell (Gerstner)', () => {
  test('4–8 waves lift the mesh, and every one is long enough for the 1-unit sea mesh', () => {
    const mesh = WAVES.filter((w) => w.mesh);
    expect(mesh.length).toBeGreaterThanOrEqual(4);
    expect(mesh.length).toBeLessThanOrEqual(8);
    for (const w of mesh) expect(w.length).toBeGreaterThanOrEqual(4);
    for (const w of WAVES) expect(Math.hypot(...w.dir)).toBeCloseTo(1, 6);
  });

  test('summed, the crests never fold over (Σ Q·k·A ≤ 1) and stay gentle', () => {
    expect(CREST_MAX).toBeLessThan(1);
    let lift = 0;
    for (const w of WAVES) if (w.mesh) lift += w.amp;
    expect(lift).toBeLessThan(0.2); // the coast and the boats see a calm sea
  });

  test('the analytic normal matches the displaced surface (finite difference)', () => {
    const e = 1e-3;
    for (const [x, z, t] of [[3.2, 7.9, 0.4], [40.1, 12.5, 13.7], [69, 133.5, 250]] as const) {
      const pos = (u: number, v: number): number[] => {
        const d = swellAt(u, v, t);
        return [u + d[0], d[1], v + d[2]];
      };
      const p0 = pos(x, z), px = pos(x + e, z), pz = pos(x, z + e);
      const a = [px[0]! - p0[0]!, px[1]! - p0[1]!, px[2]! - p0[2]!];
      const b = [pz[0]! - p0[0]!, pz[1]! - p0[1]!, pz[2]! - p0[2]!];
      const c = [b[1]! * a[2]! - b[2]! * a[1]!, b[2]! * a[0]! - b[0]! * a[2]!, b[0]! * a[1]! - b[1]! * a[0]!];
      const l = Math.hypot(c[0]!, c[1]!, c[2]!);
      const { n } = swellNormal(x, z, t, 1, true);
      // The usual Gerstner normal drops the waves' cross terms: within half a degree here.
      const cos = (n[0] * c[0]! + n[1] * c[1]! + n[2] * c[2]!) / l;
      expect(Math.acos(Math.min(1, cos)) * (180 / Math.PI)).toBeLessThan(0.5);
      // and it really tilts (a flat answer would pass the line above trivially in calm spots)
      expect(Math.hypot(c[0]!, c[2]!) / l).toBeGreaterThan(0.001);
    }
  });

  test('no swell at the shore: fade 0 is still water', () => {
    expect(swellAt(5, 5, 9, 0)).toEqual([0, 0, 0]);
    expect(swellNormal(5, 5, 9, 0).n).toEqual([0, 1, 0]);
  });

  test('the shaders take the same table, and the sea keeps a flat normal for the pen', () => {
    expect(OCEAN_SWELL.match(/^ {2}W\(/gm)?.length).toBe(WAVES.filter((w) => w.mesh).length);
    expect(OCEAN_NORMAL.match(/^ {2}W\(/gm)?.length).toBe(WAVES.length);
    expect(surfaceVertex).toContain('oceanSwell(p.xz, uTime, vSwell)');
    expect(surfaceFragment).toContain('oceanNormal(vW.xz, uTime, swell)');
    // the ink id buffer still takes the flat vertex normal, not the swell's
    expect(surfaceFragment).not.toMatch(/oId\s*=\s*vec4\([^;]*wn/);
  });

  test('every hour has its sky, its glint light from above the sea, and a colour', () => {
    for (const o of Object.values(OCEAN_LIGHT)) {
      expect(Math.hypot(...o.glintDir)).toBeCloseTo(1, 6);
      expect(o.glintDir[1]).toBeGreaterThan(0);
    }
  });
});
