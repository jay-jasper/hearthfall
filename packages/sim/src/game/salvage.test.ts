import { describe, expect, test } from 'vitest';
import { ITEMS } from '../content/items';
import { RECIPES } from '../content/recipes';
import { addItem, countOf } from '../inventory/inventory';
import { partMiddle } from '../time';
import { bedIn, createGame, stepGame, type Game } from './game';

const SEED = 0x5eed;

const craft = (game: Game, recipe: string) => stepGame(game, { dir: null, commands: [{ type: 'craft', recipe }] }, 0);

function atBench(): Game {
  const game = createGame(SEED);
  const { x, z } = game.world.player;
  game.world.props.push({ id: game.nextId++, kind: 'bench', x: x + 1, z, radius: 0.4 });
  return game;
}

describe('M5 silk and bristle', () => {
  test('silk and bristle each have somewhere to go, and every recipe names real items', () => {
    const uses = (item: string) => RECIPES.filter((r) => !r.later && r.inputs.some(([i]) => i === item)).map((r) => r.id);
    expect(uses('silk').length).toBeGreaterThanOrEqual(3);
    expect(uses('bristle').length).toBeGreaterThanOrEqual(2);
    for (const r of RECIPES) for (const [i] of [...r.inputs, [r.output]]) expect(ITEMS[i as keyof typeof ITEMS]).toBeDefined();
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
  });

  test('silk twists into rope by hand; the bench makes a quilt, a silk scarf, a bristle spear and bristle armor', () => {
    const game = atBench();
    addItem(game.inv, 'silk', 9);
    addItem(game.inv, 'bristle', 5);
    addItem(game.inv, 'twig', 2);
    addItem(game.inv, 'flint', 1);
    addItem(game.inv, 'board', 3);
    addItem(game.inv, 'grass', 6);
    expect(craft(game, 'silkrope')).toContainEqual({ type: 'crafted', recipe: 'silkrope', item: 'rope', count: 2 });
    expect(countOf(game.inv, 'rope')).toBe(2);
    expect(craft(game, 'quilt').some((e) => e.type === 'crafted')).toBe(true);
    expect(craft(game, 'scarf-silk').some((e) => e.type === 'crafted')).toBe(true);
    expect(craft(game, 'spear-bristle').some((e) => e.type === 'crafted')).toBe(true);
    expect(craft(game, 'armor-bristle').some((e) => e.type === 'crafted')).toBe(true);
    for (const item of ['quilt', 'scarf', 'spear', 'armor'] as const) expect(countOf(game.inv, item)).toBe(1);
    expect(countOf(game.inv, 'silk')).toBe(0);
    expect(countOf(game.inv, 'bristle')).toBe(0);
  });

  test('with both in the bag she sleeps under the 丝绒被, and it keeps her far warmer on a frost night', () => {
    const warmth = (bed: 'mat' | 'quilt'): number => {
      const game = createGame(SEED);
      addItem(game.inv, bed, 1);
      if (bed === 'quilt') addItem(game.inv, 'mat', 1);
      addItem(game.inv, 'campfire', 1);
      game.world.time = partMiddle(7, 'night');
      game.season = 'frost';
      const { x, z } = game.world.player;
      stepGame(game, { dir: null, commands: [{ type: 'place', slot: game.inv.slots.findIndex((s) => s?.item === 'campfire'), x: x + 3.2, z }] }, 20 * 3);
      game.temp = 40;
      stepGame(game, { dir: null, commands: [{ type: 'sleep' }] }, 1);
      expect(game.sleep?.bed).toBe(bedIn(game));
      expect(game.sleep?.bed).toBe(bed);
      stepGame(game, { dir: null }, 20 * 25);
      return game.temp;
    };
    const q = warmth('quilt');
    const m = warmth('mat');
    expect(q).toBeGreaterThan(m + 3);
  });
});
