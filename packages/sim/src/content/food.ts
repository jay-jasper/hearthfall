// The 咕嘟锅: four ingredients in, one dish out. A pure function over the ingredients' tags, so
// the table-driven tests in food.test.ts pin every dish. Conditions are checked from the highest
// priority down; anything that matches nothing is 糊糊.

import { ITEMS, type FoodTag, type ItemId } from './items';

export const POT_SLOTS = 4;
/** Seconds the pot bubbles before the dish is ready. */
export const COOK_SECONDS = 10;

export type Tags = Record<FoodTag, number>;

export interface Dish {
  id: ItemId;
  priority: number;
  when: (t: Tags) => boolean;
}

export const DISHES: readonly Dish[] = [
  { id: 'warmstew', priority: 40, when: (t) => t.meat >= 2 && t.veg >= 1 },
  { id: 'skewer', priority: 30, when: (t) => t.meat >= 1 && t.filler >= 1 && t.fruit === 0 },
  { id: 'custard', priority: 25, when: (t) => t.egg >= 2 && t.meat === 0 },
  { id: 'jelly', priority: 20, when: (t) => t.fruit >= 3 && t.meat === 0 },
  { id: 'soup', priority: 15, when: (t) => t.veg >= 2 && t.meat === 0 && t.fruit <= 1 },
  { id: 'porridge', priority: 10, when: (t) => t.filler >= 2 && t.fruit >= 1 && t.meat === 0 },
  { id: 'hodge', priority: 5, when: (t) => (['meat', 'fruit', 'veg', 'egg', 'filler'] as const).filter((k) => t[k] > 0).length >= 3 },
];

export const MUSH: ItemId = 'mush';

/** Pot ingredients: raw or roasted foods with tags, plus the pinecone as filler. */
export function tagsOf(item: ItemId): Partial<Tags> | null {
  if (item === 'pinecone') return { filler: 1 };
  return ITEMS[item].food?.tags ?? null;
}

export function isIngredient(item: ItemId): boolean {
  return tagsOf(item) !== null;
}

export function sumTags(items: readonly ItemId[]): Tags {
  const t: Tags = { meat: 0, fruit: 0, veg: 0, egg: 0, filler: 0 };
  for (const item of items) {
    const tags = tagsOf(item);
    if (!tags) continue;
    for (const k of Object.keys(tags) as FoodTag[]) t[k] += tags[k] ?? 0;
  }
  return t;
}

/** The dish four ingredients make. Order does not matter. */
export function cook(items: readonly ItemId[]): ItemId {
  if (items.length !== POT_SLOTS || items.some((i) => !isIngredient(i))) return MUSH;
  const t = sumTags(items);
  let best: Dish | null = null;
  for (const d of DISHES) if (d.when(t) && (!best || d.priority > best.priority)) best = d;
  return best ? best.id : MUSH;
}
