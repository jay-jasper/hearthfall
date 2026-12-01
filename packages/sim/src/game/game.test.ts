import { FROST_DAY } from './climate';
import { describe, expect, test } from 'vitest';
import { ITEMS } from '../content/items';
import { addItem, countOf, createInventory } from '../inventory/inventory';
import { TICK } from '../tick';
import { DAY_SECONDS } from '../time';
import { worldHash } from '../world/hash';
import type { Prop, PropKind } from '../world/types';
import {
  FIRE,
  HITS,
  canPlace,
  createGame,
  gameHash,
  lights,
  propById,
  stepGame,
  verbFor,
  type Command,
  type Game,
  type GameEvent,
} from './game';

const SEED = 0x5eed;

/** Sends one command and ticks until the action ends. Returns every event on the way. */
function run(game: Game, command: Command, limit = 20 * 60): GameEvent[] {
  const events = stepGame(game, { dir: null, commands: [command] }, 1);
  for (let i = 0; i < limit && game.action; i++) events.push(...stepGame(game, { dir: null }, 1));
  return events;
}

function nearest(game: Game, ok: (p: Prop) => boolean, skip: Set<number> = new Set()): Prop | undefined {
  const { x, z } = game.world.player;
  let best: Prop | undefined;
  let d = Infinity;
  for (const p of game.world.props) {
    if (skip.has(p.id) || !ok(p)) continue;
    const dd = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (dd < d) {
      d = dd;
      best = p;
    }
  }
  return best;
}

/** Works the nearest matching props until `enough()`; a target it cannot reach is skipped. */
function harvest(game: Game, kind: PropKind, ok: (p: Prop) => boolean, enough: () => boolean): void {
  const skip = new Set<number>();
  for (let tries = 0; tries < 60 && !enough(); tries++) {
    const p = nearest(game, (q) => q.kind === kind && ok(q), skip);
    if (!p) throw new Error(`no ${kind} left`);
    const events = run(game, { type: 'interact', id: p.id });
    if (events.some((e) => e.type === 'note')) skip.add(p.id);
    const again = propById(game, p.id);
    if (again && again.kind === kind && !ok(again)) skip.add(p.id);
  }
  if (!enough()) throw new Error(`could not gather enough from ${kind}`);
}

/** A free spot near 小灯 for something of radius r. */
function spotNear(game: Game, kind: 'campfire' | 'bench' | 'sapling'): { x: number; z: number } {
  const { x, z } = game.world.player;
  for (let ring = 1; ring < 12; ring++) {
    for (let k = 0; k < 12 * ring; k++) {
      const a = (k / (12 * ring)) * Math.PI * 2;
      const sx = x + Math.cos(a) * ring * 0.7;
      const sz = z + Math.sin(a) * ring * 0.7;
      if (canPlace(game, kind, sx, sz)) return { x: sx, z: sz };
    }
  }
  throw new Error('no spot');
}

const slotOf = (game: Game, item: string): number => game.inv.slots.findIndex((s) => s?.item === item);

describe('M2 acceptance: from nothing to an axe, a campfire and a 手作台 on day one', () => {
  test('a scripted player gets there before the first dusk', () => {
    const game = createGame(SEED);
    const inv = game.inv;
    harvest(game, 'tree', (p) => !p.stage && !p.picked, () => countOf(inv, 'twig') >= 3);
    harvest(game, 'rock', (p) => (p.loose ?? 3) > 0, () => countOf(inv, 'flint') >= 3);
    expect(stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'axe' }] }, 0).some((e) => e.type === 'crafted')).toBe(true);
    stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'pickaxe' }] }, 0);
    expect(countOf(inv, 'pickaxe')).toBe(1);
    harvest(game, 'grass', (p) => !p.picked, () => countOf(inv, 'grass') >= 3);
    harvest(game, 'tree', (p) => !p.stage, () => countOf(inv, 'log') >= 9);
    stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'campfire' }] }, 0);
    const fireAt = spotNear(game, 'campfire');
    const placed = run(game, { type: 'place', slot: slotOf(game, 'campfire'), x: fireAt.x, z: fireAt.z });
    const fireId = placed.find((e) => e.type === 'added');
    expect(fireId, 'campfire placed').toBeDefined();
    expect(lights(game).length).toBe(1);
    harvest(game, 'rock', () => true, () => countOf(inv, 'stone') >= 4);
    stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'bench' }] }, 0);
    const benchAt = spotNear(game, 'bench');
    run(game, { type: 'place', slot: slotOf(game, 'bench'), x: benchAt.x, z: benchAt.z });
    expect(game.world.props.some((p) => p.kind === 'bench')).toBe(true);
    // Standing at the bench, a bench recipe now works.
    stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'board' }] }, 0);
    expect(countOf(inv, 'board')).toBe(1);
    expect(game.world.time).toBeLessThan(270);
  });
});

describe('gathering and regrowth', () => {
  test('chop 10 trees, plant 10 pinecones, wait 3 days: 10 young trees', () => {
    const game = createGame(SEED);
    addItem(game.inv, 'axe', 3);
    let felled = 0;
    const skip = new Set<number>();
    while (felled < 10) {
      const tree = nearest(game, (p) => p.kind === 'tree' && !p.stage, skip)!;
      const events = run(game, { type: 'interact', id: tree.id });
      if (propById(game, tree.id)?.kind === 'stump') felled++;
      else skip.add(tree.id);
      expect(events.filter((e) => e.type === 'hit').length).toBeLessThanOrEqual(HITS.big);
    }
    expect(countOf(game.inv, 'log')).toBe(20);
    expect(countOf(game.inv, 'pinecone')).toBeGreaterThanOrEqual(10);
    const planted: number[] = [];
    for (let i = 0; i < 10; i++) {
      const at = spotNear(game, 'sapling');
      const events = run(game, { type: 'place', slot: slotOf(game, 'pinecone'), x: at.x, z: at.z });
      const added = events.find((e) => e.type === 'added');
      expect(added).toBeDefined();
      if (added?.type === 'added') planted.push(added.id);
      // Step aside so the next spot is free of 小灯.
      stepGame(game, { dir: { x: 1, z: 0 } }, 4);
    }
    expect(planted.map((id) => propById(game, id)!.stage)).toEqual(new Array(10).fill('sapling'));
    stepGame(game, { dir: null }, Math.round((3 * DAY_SECONDS) / TICK));
    const grown = planted.map((id) => propById(game, id)!.stage);
    expect(grown.every((s) => s === 'small' || s === undefined)).toBe(true);
    // Stumps rot away after two days.
    expect(game.world.props.some((p) => p.kind === 'stump')).toBe(false);
  });

  test('grass and berries regrow, a rock pile refills its loose pieces, a mined pile is gone', () => {
    const game = createGame(SEED);
    const grass = nearest(game, (p) => p.kind === 'grass')!;
    run(game, { type: 'interact', id: grass.id });
    expect(countOf(game.inv, 'grass')).toBe(2);
    expect(propById(game, grass.id)!.picked).toBe(true);
    expect(verbFor(game, propById(game, grass.id)!)).toBe('nothingLeft');
    const berry = nearest(game, (p) => p.kind === 'berry')!;
    run(game, { type: 'interact', id: berry.id });
    expect(countOf(game.inv, 'berry')).toBe(3);
    const rock = nearest(game, (p) => p.kind === 'rock')!;
    for (let i = 0; i < 3; i++) run(game, { type: 'interact', id: rock.id });
    expect(countOf(game.inv, 'flint')).toBe(2);
    expect(countOf(game.inv, 'stone')).toBe(1);
    expect(verbFor(game, propById(game, rock.id)!)).toBe('needPickaxe');
    stepGame(game, { dir: null }, Math.round((1.05 * DAY_SECONDS) / TICK));
    expect(propById(game, grass.id)!.picked).toBe(false);
    expect(propById(game, berry.id)!.picked).toBe(true);
    expect(propById(game, rock.id)!.loose).toBe(1);
    stepGame(game, { dir: null }, Math.round((1 * DAY_SECONDS) / TICK));
    expect(propById(game, berry.id)!.picked).toBe(false);
    // The frost season holds berries back.
    run(game, { type: 'interact', id: berry.id });
    // Jump to the frost (day 7); a scarf keeps the cold from ending the test early.
    game.world.time = FROST_DAY * DAY_SECONDS;
    game.inv.body = { item: 'scarf', count: 1 };
    stepGame(game, { dir: null }, Math.round((2.5 * DAY_SECONDS) / TICK));
    expect(propById(game, berry.id)!.picked).toBe(true);
    addItem(game.inv, 'pickaxe', 1);
    const events = run(game, { type: 'interact', id: rock.id });
    expect(events.filter((e) => e.type === 'hit').length).toBe(HITS.rock);
    expect(propById(game, rock.id)).toBeUndefined();
    expect(game.inv.hand?.durability).toBe(ITEMS.pickaxe.durability! - HITS.rock);
  });

  test('an axe wears out one use per swing and breaks', () => {
    const game = createGame(SEED);
    addItem(game.inv, 'axe', 1);
    let broke = false;
    const skip = new Set<number>();
    for (let n = 0; n < 12 && !broke; n++) {
      const tree = nearest(game, (p) => p.kind === 'tree' && !p.stage, skip)!;
      skip.add(tree.id);
      broke = run(game, { type: 'interact', id: tree.id }).some((e) => e.type === 'broke' && e.item === 'axe');
    }
    expect(broke).toBe(true);
    expect(game.inv.hand).toBeNull();
    expect(countOf(game.inv, 'axe')).toBe(0);
    expect(countOf(game.inv, 'log')).toBe(16);
  });
});

describe('crafting and fire', () => {
  test('bench recipes need a 手作台 near (M6: the hut too), a full bag rolls back', () => {
    const game = createGame(SEED);
    addItem(game.inv, 'log', 20);
    expect(stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'board' }] }, 0)).toEqual([{ type: 'note', note: 'needBench' }]);
    addItem(game.inv, 'board', 20);
    addItem(game.inv, 'stone', 20);
    addItem(game.inv, 'rope', 20);
    expect(stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'hut' }] }, 0)).toEqual([{ type: 'note', note: 'needBench' }]);
    // Fill every slot with something else, keeping exactly the twigs and flint for an axe.
    const full = createGame(SEED);
    full.inv = createInventory();
    addItem(full.inv, 'twig', 1);
    addItem(full.inv, 'flint', 1);
    addItem(full.inv, 'spear', 13);
    // The twig and flint slots free up as they are used, so the axe still fits a full bag.
    expect(stepGame(full, { dir: null, commands: [{ type: 'craft', recipe: 'axe' }] }, 0)[0]?.type).toBe('crafted');
    // Here a grass is left over, the slot stays taken, and the rope has nowhere to go.
    const grassFull = createGame(SEED);
    grassFull.inv = createInventory();
    addItem(grassFull.inv, 'grass', 4);
    addItem(grassFull.inv, 'stone', 20 * 14);
    const snap = JSON.stringify(grassFull.inv);
    expect(stepGame(grassFull, { dir: null, commands: [{ type: 'craft', recipe: 'rope' }] }, 0)).toEqual([{ type: 'note', note: 'bagFull' }]);
    expect(JSON.stringify(grassFull.inv)).toBe(snap);
  });

  test('a campfire burns down, goes out, and lights again when fed; it never overfills', () => {
    const game = createGame(SEED);
    addItem(game.inv, 'campfire', 1);
    addItem(game.inv, 'log', 10);
    const at = spotNear(game, 'campfire');
    const id = run(game, { type: 'place', slot: slotOf(game, 'campfire'), x: at.x, z: at.z }).find((e) => e.type === 'added' && propById(game, e.id)?.kind === 'campfire')!;
    const fire = id.type === 'added' ? propById(game, id.id)! : undefined!;
    expect(Math.abs(fire.fuel! - FIRE.campfire.start)).toBeLessThan(0.2);
    stepGame(game, { dir: null }, Math.round((FIRE.campfire.start + 1) / TICK));
    expect(fire.fuel).toBe(0);
    expect(lights(game)).toEqual([]);
    run(game, { type: 'interact', id: fire.id });
    expect(Math.abs(fire.fuel! - 60)).toBeLessThan(0.2);
    expect(lights(game)[0]!.radius).toBeGreaterThan(2);
    for (let i = 0; i < 6; i++) run(game, { type: 'interact', id: fire.id });
    expect(fire.fuel).toBeLessThanOrEqual(FIRE.campfire.max);
    // Four logs fill it; a fifth only if it burned a little between feeds.
    expect(countOf(game.inv, 'log')).toBeGreaterThanOrEqual(10 - 5);
  });

  test('the same commands give the same game, and a fresh world keeps its generation hash', () => {
    const play = (): number => {
      const game = createGame(SEED);
      harvest(game, 'tree', (p) => !p.stage && !p.picked, () => countOf(game.inv, 'twig') >= 4);
      harvest(game, 'grass', (p) => !p.picked, () => countOf(game.inv, 'grass') >= 4);
      stepGame(game, { dir: null, commands: [{ type: 'craft', recipe: 'torch' }] }, 0);
      stepGame(game, { dir: null, commands: [{ type: 'equip', slot: slotOf(game, 'torch') }] }, 0);
      stepGame(game, { dir: { x: 0.6, z: 0.8 } }, 200);
      return gameHash(game);
    };
    expect(play()).toBe(play());
    expect(worldHash(createGame(SEED).world)).toBe(2041086267);
  });
});
