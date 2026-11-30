// World size as data. littlecity froze SIZE_X = SIZE_Z = 48 in src/core/grid.ts; the style
// library takes a WorldDims instead, so a 160-column island and the old 48-column fixture
// can both be drawn. There is no cell-key packing here: rendering speaks in world-space
// meshes, chunk ids and slots.

/** World height of one terrace. Kept from littlecity so the ink proportions stay familiar. */
export const CELL_H = 0.8;
/** Sea surface, partway up the lowest step, below a beach top. */
export const SEA_Y = 0.5 * CELL_H;
/** Columns on a side of one render chunk. */
export const CHUNK = 16;

export interface WorldDims {
  sizeX: number;
  sizeZ: number;
  /** Terrace levels a column may hold. Not a render limit; the mesh just stops here. */
  sizeY: number;
  cellH: number;
  seaY: number;
  chunk: number;
}

/**
 * The upstream town. Orbit-camera maths and the migrated fly-camera tests still frame this.
 * The island view does not.
 */
export const ORBIT_DIMS: WorldDims = {
  sizeX: 48,
  sizeZ: 48,
  sizeY: 32,
  cellH: CELL_H,
  seaY: SEA_Y,
  chunk: CHUNK,
};

/** Hearthfall's island (plan §9: 160×160, 16×16 chunks → 10×10). */
export const ISLAND_DIMS: WorldDims = {
  sizeX: 160,
  sizeZ: 160,
  sizeY: 8,
  cellH: CELL_H,
  seaY: SEA_Y,
  chunk: CHUNK,
};

export function chunksAcross(dims: WorldDims): { chunksX: number; chunksZ: number } {
  return {
    chunksX: Math.ceil(dims.sizeX / dims.chunk),
    chunksZ: Math.ceil(dims.sizeZ / dims.chunk),
  };
}

export interface ChunkRect {
  cx: number;
  cz: number;
  /** Inclusive column range. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export function chunkAt(dims: WorldDims, cx: number, cz: number): ChunkRect {
  const { chunk } = dims;
  return {
    cx,
    cz,
    x0: cx * chunk,
    z0: cz * chunk,
    x1: Math.min(dims.sizeX, (cx + 1) * chunk) - 1,
    z1: Math.min(dims.sizeZ, (cz + 1) * chunk) - 1,
  };
}

/** The square the grounding height picture covers, sized from the map instead of the old 52-wide constant. */
export function groundMapFor(dims: WorldDims): { x0: number; z0: number; size: number; top: number; range: number } {
  const margin = 4;
  return {
    x0: -margin,
    z0: -margin,
    size: Math.max(dims.sizeX, dims.sizeZ) + margin * 2,
    top: 12,
    range: 16,
  };
}
