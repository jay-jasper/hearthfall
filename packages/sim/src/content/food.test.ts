import { describe, expect, test } from 'vitest';
import { DISHES, MUSH, cook, isIngredient, sumTags } from './food';
import { ITEMS, ITEM_IDS, type ItemId } from './items';

// One row per dish (and the conflicts between them): four ingredients → the dish.
const TABLE: [string, ItemId[], ItemId][] = [
  ['暖心炖: two meat and a vegetable', ['clam', 'roastclam', 'greens', 'berry'], 'warmstew'],
  ['暖心炖 beats 烤串串 when both match', ['clam', 'clam', 'greens', 'pinecone'], 'warmstew'],
  ['烤串串: meat and filler', ['clam', 'pinenut', 'pinenut', 'pinecone'], 'skewer'],
  ['烤串串 with an egg', ['roastclam', 'pinecone', 'egg', 'egg'], 'skewer'],
  ['meat, filler and fruit is not 烤串串 (大杂烩)', ['clam', 'pinecone', 'berry', 'berry'], 'hodge'],
  ['蛋蛋羹: two eggs, no meat', ['egg', 'roastegg', 'pinecone', 'pinecone'], 'custard'],
  ['蛋蛋羹 beats 果果冻', ['egg', 'egg', 'berry', 'berry'], 'custard'],
  ['果果冻: three fruit', ['berry', 'berry', 'roastberry', 'pinecone'], 'jelly'],
  ['果果冻: four fruit', ['berry', 'berry', 'berry', 'berry'], 'jelly'],
  ['菜菜汤: two vegetables', ['greens', 'greens', 'pinecone', 'pinecone'], 'soup'],
  ['菜菜汤 takes one fruit', ['greens', 'greens', 'berry', 'pinenut'], 'soup'],
  ['two fruit and two vegetables match nothing: 糊糊', ['greens', 'greens', 'berry', 'berry'], 'mush'],
  ['松仁粥: filler and a fruit', ['pinecone', 'pinenut', 'berry', 'pinecone'], 'porridge'],
  ['大杂烩: three kinds', ['egg', 'greens', 'berry', 'pinecone'], 'hodge'],
  ['大杂烩 with meat but nothing better', ['clam', 'egg', 'berry', 'berry'], 'hodge'],
  ['糊糊: four fillers', ['pinecone', 'pinecone', 'pinecone', 'pinecone'], 'mush'],
  ['糊糊: one meat and eggs only', ['clam', 'egg', 'egg', 'egg'], 'mush'],
];

describe('咕嘟锅 recipes', () => {
  test.each(TABLE)('%s', (_name, items, dish) => {
    expect(cook(items)).toBe(dish);
    // Order never matters.
    expect(cook([...items].reverse())).toBe(dish);
    expect(cook([items[2]!, items[0]!, items[3]!, items[1]!])).toBe(dish);
  });

  test('every dish is reachable from the table, and every dish is food', () => {
    const made = new Set(TABLE.map((r) => r[2]));
    for (const d of DISHES) {
      expect(made.has(d.id)).toBe(true);
      expect(ITEMS[d.id].food).toBeDefined();
    }
    expect(made.has(MUSH)).toBe(true);
    expect(DISHES.length).toBeGreaterThanOrEqual(6);
    expect(DISHES.length).toBeLessThanOrEqual(8);
  });

  test('not four, or not ingredients: 糊糊', () => {
    expect(cook(['clam', 'clam', 'greens'])).toBe('mush');
    expect(cook(['clam', 'clam', 'greens', 'twig'])).toBe('mush');
    expect(cook(['warmstew', 'clam', 'clam', 'greens'])).toBe('mush');
  });

  test('ingredients and dishes are told apart', () => {
    for (const id of ITEM_IDS) {
      const food = ITEMS[id].food;
      if (id === 'pinecone') expect(isIngredient(id)).toBe(true);
      else expect(isIngredient(id)).toBe(Boolean(food?.tags));
    }
    expect(sumTags(['clam', 'roastclam', 'greens', 'pinecone'])).toEqual({ meat: 2, fruit: 0, veg: 1, egg: 0, filler: 1 });
  });

  test('roasting always gives a food that feeds more', () => {
    for (const id of ITEM_IDS) {
      const food = ITEMS[id].food;
      if (!food?.roast) continue;
      const to = ITEMS[food.roast].food!;
      expect(to.hunger).toBeGreaterThan(food.hunger);
      expect(to.mood).toBeGreaterThan(food.mood);
    }
  });
});
