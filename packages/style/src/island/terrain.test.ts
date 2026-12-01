import { describe, expect, test } from 'vitest';
import { ISLAND_DIMS, chunksAcross } from '@/core/dims';
import { chunkCount, chunkMesh, heightFingerprint, islandHeights, lookout, renderHeightAt, treeSites } from './terrain';

describe('placeholder island', () => {
  test('the same seed builds the same 160×160 heights, with sea at the corner and land in the middle', () => {
    const a = islandHeights(0x5eed, ISLAND_DIMS);
    const b = islandHeights(0x5eed, ISLAND_DIMS);
    expect(a.length).toBe(160 * 160);
    expect(heightFingerprint(a)).toBe(heightFingerprint(b));
    expect(a[0]).toBe(0);
    expect(a[159 + 159 * 160]).toBe(0);
    expect(a[80 + 80 * 160]).toBeGreaterThan(0);
    let land = 0;
    for (const h of a) if (h > 0) land++;
    expect(land).toBeGreaterThan(8000);
    expect(land).toBeLessThan(22000);
  });

  test('a different seed moves the coast', () => {
    const a = islandHeights(1, ISLAND_DIMS);
    const b = islandHeights(2, ISLAND_DIMS);
    expect(heightFingerprint(a)).not.toBe(heightFingerprint(b));
  });

  test('render heights soften a one-level gameplay terrace without changing the height map', () => {
    const heights = islandHeights(0x5eed, ISLAND_DIMS);
    let softened = false;
    for (let z = 2; z < 158 && !softened; z++) {
      for (let x = 2; x < 157; x++) {
        const a = heights[x + z * 160]!;
        const b = heights[x + 1 + z * 160]!;
        if (a === 0 || b === 0 || Math.abs(a - b) !== 1) continue;
        const y0 = renderHeightAt(heights, ISLAND_DIMS, x + 0.5, z + 0.5);
        const y1 = renderHeightAt(heights, ISLAND_DIMS, x + 1.5, z + 0.5);
        expect(Math.abs(y0 - y1)).toBeLessThan(ISLAND_DIMS.cellH * 0.8);
        softened = true;
        break;
      }
    }
    expect(softened).toBe(true);
  });

  test('chunks cover the island and a corner chunk is mostly water', () => {
    expect(chunkCount(ISLAND_DIMS)).toBe(100);
    const heights = islandHeights(0x5eed, ISLAND_DIMS);
    const trees = new Set(treeSites(0x5eed, heights, ISLAND_DIMS).map((s) => s.x + s.z * 160));
    const spot = lookout(heights, ISLAND_DIMS);
    expect(spot.level).toBeGreaterThanOrEqual(2);
    let sea = false;
    for (let dz = 1; dz < 40; dz++) if (heights[spot.x + (spot.z + dz) * 160] === 0) sea = true;
    expect(sea).toBe(true);
    expect(trees.size).toBeGreaterThan(8);
    expect(trees.size).toBeLessThanOrEqual(36);
    const corner = chunkMesh(0x5eed, heights, ISLAND_DIMS, 0, 0, trees);
    expect(corner.mesh.position.length).toBeGreaterThan(0);
    expect(corner.mesh.position.length % 9).toBe(0);
    const middle = chunkMesh(0x5eed, heights, ISLAND_DIMS, 5, 5, trees);
    expect(middle.mesh.position.length).toBeGreaterThan(corner.mesh.position.length / 2);
  });

  test('the rendered coast mesh is deterministic and has valid finite attributes', () => {
    const heights = islandHeights(0x5eed, ISLAND_DIMS);
    const { chunksX, chunksZ } = chunksAcross(ISLAND_DIMS);
    let coast: readonly [number, number] | undefined;
    for (let cz = 0; cz < chunksZ && !coast; cz++) {
      for (let cx = 0; cx < chunksX && !coast; cx++) {
        let land = false, water = false;
        for (let z = cz * ISLAND_DIMS.chunk; z < Math.min((cz + 1) * ISLAND_DIMS.chunk, ISLAND_DIMS.sizeZ); z++) {
          for (let x = cx * ISLAND_DIMS.chunk; x < Math.min((cx + 1) * ISLAND_DIMS.chunk, ISLAND_DIMS.sizeX); x++) {
            if (heights[x + z * ISLAND_DIMS.sizeX]! > 0) land = true;
            else water = true;
          }
        }
        if (land && water) coast = [cx, cz];
      }
    }
    expect(coast).toBeDefined();
    const [cx, cz] = coast!;
    const first = chunkMesh(0x5eed, heights, ISLAND_DIMS, cx, cz, new Set()).mesh;
    const second = chunkMesh(0x5eed, heights, ISLAND_DIMS, cx, cz, new Set()).mesh;
    expect(first.position).toEqual(second.position);
    expect(first.color).toEqual(second.color);
    expect(first.pattern).toEqual(second.pattern);
    expect(first.position.length % 9).toBe(0);
    expect(first.normal.length).toBe(first.position.length);
    expect(first.color.length).toBe(first.position.length);
    expect(first.pattern.length).toBe(first.position.length / 3);
    expect(first.inkId.length).toBe(first.position.length / 3);
    expect(first.edge.length).toBe(first.position.length / 3);
    expect(first.position.every(Number.isFinite)).toBe(true);
    expect(first.normal.every(Number.isFinite)).toBe(true);
  });

  test('the sea swell (a negative sway) is only on open-sea corners, the same on every vertex at a point, and none on a cut coast cell', () => {
    const heights = islandHeights(0x5eed, ISLAND_DIMS);
    const trees = new Set(treeSites(0x5eed, heights, ISLAND_DIMS).map((s) => s.x + s.z * 160));
    let swelling = 0, coastWater = 0;
    for (const [cx, cz] of [[0, 0], [4, 8], [8, 8], [2, 5]] as const) {
      const m = chunkMesh(0x5eed, heights, ISLAND_DIMS, cx, cz, trees).mesh;
      const at = new Map<string, number>();
      for (let v = 0; v < m.sway.length; v++) {
        const x = m.position[v * 3]!, z = m.position[v * 3 + 2]!;
        const sw = m.sway[v]!;
        if (sw < 0) {
          swelling++;
          expect(m.pattern[v]).toBe(11);
          expect(Number.isInteger(x) && Number.isInteger(z)).toBe(true);
          expect(sw).toBeGreaterThanOrEqual(-1);
        }
        if (m.pattern[v] === 11 && !(Number.isInteger(x) && Number.isInteger(z))) {
          coastWater++;
          expect(sw).toBe(0); // a vertex of a 4×4 coast cell
        }
        if (m.pattern[v] !== 11) continue;
        const key = `${x},${z}`;
        const seen = at.get(key);
        if (seen === undefined) at.set(key, sw);
        else expect(sw).toBe(seen); // shared corners rise together: no crack
      }
    }
    expect(swelling).toBeGreaterThan(100);
    expect(coastWater).toBeGreaterThan(0);
  });
});
