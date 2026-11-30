import { describe, expect, test } from 'vitest';
import { ISLAND_DIMS } from '@/core/dims';
import { chunkCount, chunkMesh, heightFingerprint, islandHeights, lookout, treeSites } from './terrain';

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
});
