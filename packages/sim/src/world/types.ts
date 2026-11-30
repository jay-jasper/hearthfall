export const BIOME = {
  water: 0,
  sand: 1,
  grass: 2,
  wood: 3,
  rock: 4,
} as const;

export type BiomeId = (typeof BIOME)[keyof typeof BIOME];
export type PropKind = 'tree' | 'rock' | 'grass' | 'berry';

export interface Prop {
  id: number;
  kind: PropKind;
  /** World position, column units. The prop stands on this column. */
  x: number;
  z: number;
  /** Collision radius. Grass is 0: you walk through it. */
  radius: number;
  /** Visual species for the shared tree resource kind. */
  species?: 'broadleaf' | 'pine';
}

export interface PlayerState {
  x: number;
  z: number;
  /** Radians, facing the last move. 0 looks +z. */
  yaw: number;
}

export interface World {
  seed: number;
  sizeX: number;
  sizeZ: number;
  /** Terrace level 0–4 per column. 0 is sea or river. */
  height: Uint8Array;
  biome: Uint8Array;
  /** 1 where the player may not stand. */
  water: Uint8Array;
  /** Columns from this cell to the nearest water. */
  coast: Uint16Array;
  props: Prop[];
  player: PlayerState;
  /** Sim seconds since the start of day 1. Advances only when stepped. */
  time: number;
}
