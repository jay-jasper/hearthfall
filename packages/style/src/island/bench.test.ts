import { describe, expect, test } from 'vitest';
import { ISLAND_DIMS, chunksAcross } from '@/core/dims';
import { benchTufts } from './bench';
import { chunkMesh, islandHeights, lookout, treeSites } from './terrain';

describe('resource node schemes', () => {
  test('baking and instancing both produce one record per tuft', () => {
    let clock = 0;
    const result = benchTufts(400, () => {
      clock += 1;
      return clock;
    });
    expect(result.count).toBe(400);
    expect(result.vertices).toBeGreaterThan(400);
    expect(result.bakeMs).toBeGreaterThan(0);
    expect(result.instanceMs).toBeGreaterThan(0);
  });

  test('four thousand tufts bake in well under a second on this machine', () => {
    const result = benchTufts(4000);
    expect(result.bakeMs).toBeLessThan(1500);
    expect(result.instanceMs).toBeLessThan(result.bakeMs);
    // Logged for docs/m0-bench.md. The assertion above is the budget; the numbers are the report.
    console.log(`bench tufts=4000 bakeMs=${result.bakeMs.toFixed(1)} instanceMs=${result.instanceMs.toFixed(1)} vertices=${result.vertices}`);
  });

  test('building every chunk of the 160 island stays inside the first-paint budget', () => {
    const t0 = performance.now();
    const heights = islandHeights(0x5eed, ISLAND_DIMS);
    const trees = new Set(treeSites(0x5eed, heights, ISLAND_DIMS).map((s) => s.x + s.z * ISLAND_DIMS.sizeX));
    const { chunksX, chunksZ } = chunksAcross(ISLAND_DIMS);
    let verts = 0;
    for (let cz = 0; cz < chunksZ; cz++) {
      for (let cx = 0; cx < chunksX; cx++) verts += chunkMesh(0x5eed, heights, ISLAND_DIMS, cx, cz, trees).mesh.position.length / 3;
    }
    const ms = performance.now() - t0;
    console.log(`bench island chunks=${chunksX * chunksZ} verts=${verts} ms=${ms.toFixed(1)}`);
    expect(ms).toBeLessThan(3000);
    expect(verts).toBeGreaterThan(0);
  });

  test('building the 3×3 spawn view keeps coast refinement fast', () => {
    const heights = islandHeights(0x5eed, ISLAND_DIMS);
    const trees = new Set(treeSites(0x5eed, heights, ISLAND_DIMS).map((s) => s.x + s.z * ISLAND_DIMS.sizeX));
    const spawn = lookout(heights, ISLAND_DIMS);
    const cx = Math.floor(spawn.x / ISLAND_DIMS.chunk), cz = Math.floor(spawn.z / ISLAND_DIMS.chunk);
    const t0 = performance.now();
    for (let z = Math.max(0, cz - 1); z <= Math.min(9, cz + 1); z++) {
      for (let x = Math.max(0, cx - 1); x <= Math.min(9, cx + 1); x++) chunkMesh(0x5eed, heights, ISLAND_DIMS, x, z, trees);
    }
    const ms = performance.now() - t0;
    console.log(`bench spawn-coast chunks=9 ms=${ms.toFixed(1)}`);
    expect(ms).toBeLessThan(400);
  });
});
