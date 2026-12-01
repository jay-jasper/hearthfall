// The recipe table (M2; the 咕嘟锅 opens in M3): about twenty, two tiers. "hand" can be made anywhere; "bench" needs a
// 手作台 within BENCH_REACH. Recipes marked `later` are listed (so the panel shows what is
// coming) but cannot be made until their milestone gives them a use.

import type { ItemId } from './items';

export interface Recipe {
  id: string;
  output: ItemId;
  count: number;
  inputs: readonly (readonly [ItemId, number])[];
  station: 'hand' | 'bench';
  /** The milestone that unlocks it. Unset means it can be made now. */
  later?: 'M5';
}

export const BENCH_REACH = 3;

export const RECIPES: readonly Recipe[] = [
  { id: 'axe', output: 'axe', count: 1, inputs: [['twig', 1], ['flint', 1]], station: 'hand' },
  { id: 'pickaxe', output: 'pickaxe', count: 1, inputs: [['twig', 2], ['flint', 2]], station: 'hand' },
  { id: 'torch', output: 'torch', count: 1, inputs: [['twig', 2], ['grass', 2]], station: 'hand' },
  { id: 'campfire', output: 'campfire', count: 1, inputs: [['log', 2], ['grass', 3]], station: 'hand' },
  { id: 'rope', output: 'rope', count: 1, inputs: [['grass', 3]], station: 'hand' },
  { id: 'trap', output: 'trap', count: 1, inputs: [['twig', 3], ['rope', 2]], station: 'hand' },
  { id: 'bench', output: 'bench', count: 1, inputs: [['log', 4], ['stone', 4]], station: 'hand' },
  { id: 'strawhat', output: 'strawhat', count: 1, inputs: [['grass', 6]], station: 'hand' },
  { id: 'board', output: 'board', count: 1, inputs: [['log', 3]], station: 'bench' },
  { id: 'firepit', output: 'firepit', count: 1, inputs: [['stone', 6], ['log', 2]], station: 'bench' },
  { id: 'spear', output: 'spear', count: 1, inputs: [['twig', 2], ['rope', 1], ['flint', 1]], station: 'bench' },
  { id: 'armor', output: 'armor', count: 1, inputs: [['board', 4], ['rope', 2]], station: 'bench' },
  { id: 'scarf', output: 'scarf', count: 1, inputs: [['rope', 3], ['grass', 4]], station: 'bench' },
  { id: 'mat', output: 'mat', count: 1, inputs: [['grass', 6], ['rope', 1]], station: 'bench' },
  { id: 'basket', output: 'basket', count: 1, inputs: [['grass', 4], ['twig', 4], ['rope', 1]], station: 'bench' },
  { id: 'pot', output: 'pot', count: 1, inputs: [['stone', 3], ['board', 2], ['twig', 6]], station: 'bench' },
  { id: 'chest', output: 'chest', count: 1, inputs: [['board', 3]], station: 'bench', later: 'M5' },
  { id: 'fence', output: 'fence', count: 2, inputs: [['twig', 3], ['rope', 1]], station: 'bench', later: 'M5' },
  { id: 'hut', output: 'hut', count: 1, inputs: [['board', 8], ['stone', 6], ['rope', 4]], station: 'bench', later: 'M5' },
];

export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((r) => r.id === id);
}
