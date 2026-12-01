// M6 building: the 0.5 grid structures snap to, where they may stand, which way they face, what
// taking one down gives back, how 木栅栏 posts join into a wall, and the 储物箱's nine slots.
// Plain functions over the game; game.ts owns the commands that call them.

import { ITEMS, type ItemId, type StructureKind } from '../content/items';
import { RECIPES } from '../content/recipes';
import type { LootStack, Prop, PropKind } from '../world/types';

/** Structures land on a 0.5-column grid (saplings and snares go where they are put). */
export const GRID = 0.5;
export const BUILD = {
  /** Nothing is built within this many columns of a burrow or a 丝团巢 (snares may be). */
  homeGap: 3,
  chestSlots: 9,
  /** Gap from her body to the chest's side to reach into it. */
  chestReach: 1.2,
  /** Food in a chest spoils at this share of the rate in the bag. */
  chestSpoil: 0.5,
  /** Fence posts this close join with a rail (the grid step and its diagonal). */
  fenceLink: 0.75,
  /** Swings to take down a 小屋; anything else comes down in one. */
  hutHits: 3,
  /** Gap from the hut's wall she can be to sleep in it. */
  hutReach: 1.1,
  /** The lantern by its door: always lit, the night mist keeps out of it. */
  hutLight: 3.4,
  /** Sleeping in the hut: warmth like a bedroll of this much, and mood comes back this much faster. */
  hutWarmth: 3,
  hutMood: 1.5,
} as const;

/** What can be taken down (right click): every structure she builds; a snare is folded up instead. */
export const DISMANTLE: ReadonlySet<PropKind> = new Set(['campfire', 'firepit', 'bench', 'pot', 'chest', 'fence', 'hut']);

/**
 * The chests, fences and huts among `props`, for the per-tick passes (spoiling, lanterns, walls) so
 * they need not walk every tree and rock each tick. Recomputed only when a prop came or went (the
 * length or `nextId` moved); only a speed-up, so it cannot change what the sim does.
 */
const builtCache = new WeakMap<readonly Prop[], { len: number; next: number; list: Prop[]; solid: Prop[] }>();
function built(props: readonly Prop[], nextId: number): { list: Prop[]; solid: Prop[] } {
  const hit = builtCache.get(props);
  if (hit && hit.len === props.length && hit.next === nextId) return hit;
  const list = props.filter((p) => p.kind === 'chest' || p.kind === 'fence' || p.kind === 'hut');
  // What the neighbour walks round: those, and benches and pots.
  const solid = props.filter((p) => p.kind === 'chest' || p.kind === 'fence' || p.kind === 'hut' || p.kind === 'bench' || p.kind === 'pot');
  const entry = { len: props.length, next: nextId, list, solid };
  builtCache.set(props, entry);
  return entry;
}
export function builtProps(props: readonly Prop[], nextId: number): readonly Prop[] {
  return built(props, nextId).list;
}
/** builtProps plus benches and pots (what 栗子 steps round). */
export function solidProps(props: readonly Prop[], nextId: number): readonly Prop[] {
  return built(props, nextId).solid;
}

export function snapSpot(kind: StructureKind | 'sapling', x: number, z: number): { x: number; z: number } {
  if (kind === 'sapling' || kind === 'trap') return { x, z };
  return { x: Math.round(x / GRID) * GRID, z: Math.round(z / GRID) * GRID };
}

/** Front directions for quarter turns 0–3 (0 faces +z, 1 faces +x). Exact, no trigonometry. */
const FRONT: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** The quarter turn that faces a structure at (x, z) toward (px, pz): the door looks at her. */
export function turnToward(x: number, z: number, px: number, pz: number): number {
  const dx = px - x;
  const dz = pz - z;
  if (Math.abs(dz) >= Math.abs(dx)) return dz >= 0 ? 0 : 2;
  return dx >= 0 ? 1 : 3;
}

/** A point `d` out from the front of a prop (its door, its lid). */
export function frontOf(prop: Pick<Prop, 'x' | 'z' | 'turn'>, d: number): { x: number; z: number } {
  const [fx, fz] = FRONT[((prop.turn ?? 0) % 4 + 4) % 4]!;
  return { x: prop.x + fx * d, z: prop.z + fz * d };
}

/** Half of what the item cost, rounded down; never nothing (a fence post gives back a twig). */
export function refundOf(item: ItemId): [ItemId, number][] {
  const recipe = RECIPES.find((r) => r.output === item && !r.alt);
  if (!recipe) return [];
  const out: [ItemId, number][] = [];
  for (const [input, n] of recipe.inputs) {
    const back = Math.floor(n / recipe.count / 2);
    if (back > 0) out.push([input, back]);
  }
  if (out.length === 0 && recipe.inputs[0]) out.push([recipe.inputs[0][0], 1]);
  return out;
}

/** The other fence posts this one joins (in id order). */
export function fenceLinks(props: readonly Prop[], post: Prop): Prop[] {
  const out: Prop[] = [];
  const r = BUILD.fenceLink;
  for (const p of props) {
    if (p.kind !== 'fence' || p.id === post.id) continue;
    const dx = p.x - post.x;
    const dz = p.z - post.z;
    if (Math.abs(dx) <= r && Math.abs(dz) <= r && dx * dx + dz * dz <= r * r + 1e-9) out.push(p);
  }
  return out;
}

export function emptyStore(): (LootStack | null)[] {
  return new Array<LootStack | null>(BUILD.chestSlots).fill(null);
}

/** Puts up to `stack.count` into the chest (partial stacks first). Returns how many did not fit. */
export function putIn(store: (LootStack | null)[], stack: LootStack): number {
  const def = ITEMS[stack.item];
  const worn = def.durability !== undefined;
  let left = stack.count;
  if (!worn) {
    for (const s of store) {
      if (!s || s.item !== stack.item || s.count >= def.stack || left <= 0) continue;
      const take = Math.min(left, def.stack - s.count);
      if (s.fresh !== undefined) s.fresh = (s.fresh * s.count + (stack.fresh ?? 1) * take) / (s.count + take);
      s.count += take;
      left -= take;
    }
  }
  for (let i = 0; i < store.length && left > 0; i++) {
    if (store[i]) continue;
    const take = Math.min(left, def.stack);
    const s: LootStack = { item: stack.item, count: take };
    if (stack.durability !== undefined) s.durability = stack.durability;
    if (stack.fresh !== undefined) s.fresh = stack.fresh;
    store[i] = s;
    left -= take;
  }
  return left;
}
