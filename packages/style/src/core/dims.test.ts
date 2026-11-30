import { describe, expect, test } from 'vitest';
import { ISLAND_DIMS, ORBIT_DIMS, chunksAcross, groundMapFor } from './dims';
import { frameOf, setOrbitDims } from '@/render/camera';

describe('world dims', () => {
  test('the island is 160×160 in 16-column chunks and the orbit fixture stays 48', () => {
    expect(ISLAND_DIMS.sizeX).toBe(160);
    expect(ISLAND_DIMS.sizeZ).toBe(160);
    expect(chunksAcross(ISLAND_DIMS)).toEqual({ chunksX: 10, chunksZ: 10 });
    expect(ORBIT_DIMS.sizeX).toBe(48);
    const map = groundMapFor(ISLAND_DIMS);
    expect(map.size).toBeGreaterThan(160);
  });

  test('the orbit camera frames whatever map it is given', () => {
    setOrbitDims(ORBIT_DIMS);
    const small = frameOf({ yaw: 0, pitch: 40, zoom: 1, target: [24, 0, 24] }, 800, 800);
    setOrbitDims(ISLAND_DIMS);
    const wide = frameOf({ yaw: 0, pitch: 40, zoom: 1, target: [80, 0, 80] }, 800, 800);
    expect(wide.halfH).toBeGreaterThan(small.halfH);
    setOrbitDims(ORBIT_DIMS);
  });
});
