import type { ItemId } from '../content/items';

export const BIOME = {
  water: 0,
  sand: 1,
  grass: 2,
  wood: 3,
  rock: 4,
} as const;

export type BiomeId = (typeof BIOME)[keyof typeof BIOME];
/** Generated kinds first; then what play makes: stumps, and the structures you place. */
export type PropKind = 'tree' | 'rock' | 'grass' | 'berry' | 'stump' | 'campfire' | 'firepit' | 'bench'
  // M3: the 咕嘟锅, clams the tide brings, and a little bundle of things dropped in the mist.
  | 'pot' | 'clam' | 'drop'
  // M4: a 跳跳兔 burrow and a 丝团巢 (夜爬虫 nest), laid out at play time, not by generation.
  | 'burrow' | 'nest'
  // M5: a 草绳套 set on the ground (`loot` holds what it caught; `hits` counts catches collected).
  | 'trap'
  // M6: what she builds: a 储物箱, a post of 木栅栏, and the 小屋.
  | 'chest' | 'fence' | 'hut';

/** A stack lying on the ground (same shape as a bag stack). */
export interface LootStack {
  item: ItemId;
  count: number;
  durability?: number;
  fresh?: number;
}

/** A tree's growth. Generated trees are big; a planted pinecone starts as a sapling. */
export type TreeStage = 'sapling' | 'small' | 'big';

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
  // ---- play state (M2). Unset on a fresh world, so the generation hash is unchanged. ----
  /** Trees only; unset means big. */
  stage?: TreeStage;
  /** Grass and berry bushes: picked and regrowing. Trees: twigs already gathered. */
  picked?: boolean;
  /** Rock piles: loose flint and stone left to gather by hand (unset means 3). */
  loose?: number;
  /** Hits taken toward felling or breaking. */
  hits?: number;
  /** Sim seconds when this prop next changes by itself (regrows, grows, rots away). */
  next?: number;
  /** Campfires: seconds of fuel left. */
  fuel?: number;
  /** 咕嘟锅: the dish in it (cooking while `next` is set, ready once it is cleared). */
  dish?: ItemId;
  /** Dropped bundles: what is in them. */
  loot?: LootStack[];
  // ---- M6 ----
  /** 储物箱: its nine slots (null is empty). */
  store?: (LootStack | null)[];
  /** 储物箱 and 小屋: which way the front faces, in quarter turns (0 faces +z). */
  turn?: number;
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
