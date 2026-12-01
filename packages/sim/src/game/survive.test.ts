import { describe, expect, test } from 'vitest';
import { addItem, countOf } from '../inventory/inventory';
import { TICK } from '../tick';
import { DAY_SECONDS, partMiddle, partOf } from '../time';
import type { Prop } from '../world/types';
import { COOK_SECONDS } from '../content/food';
import {
  canPlace,
  createGame,
  gameHash,
  lightRadius,
  propById,
  stepGame,
  swingTime,
  type Command,
  type Game,
  type GameEvent,
} from './game';
import { GHOST, LOW_MOOD, MIST, RATES, START, VITALS, hungerSeconds } from './survive';

const SEED = 0x5eed;

function tick(game: Game, n: number, commands: Command[] = []): GameEvent[] {
  const events = stepGame(game, { dir: null, commands }, 1);
  for (let i = 1; i < n; i++) events.push(...stepGame(game, { dir: null }, 1));
  return events;
}
function run(game: Game, command: Command, limit = 20 * 60): GameEvent[] {
  const events = stepGame(game, { dir: null, commands: [command] }, 1);
  for (let i = 0; i < limit && game.action; i++) events.push(...stepGame(game, { dir: null }, 1));
  return events;
}
/** Puts a campfire down next to 小灯 (straight into the world, as a placed one would be). */
function fireBeside(game: Game, fuel = 120): Prop {
  const p = game.world.player;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const x = p.x + Math.sin(a) * 1.3;
    const z = p.z + Math.cos(a) * 1.3;
    if (!canPlace(game, 'campfire', x, z)) continue;
    const prop: Prop = { id: game.nextId++, kind: 'campfire', x, z, radius: 0.45, fuel };
    game.world.props.push(prop);
    return prop;
  }
  throw new Error('no room for a fire');
}
function toNight(game: Game): void {
  // A little after night begins, so there is plenty of night left.
  game.world.time = partMiddle(Math.floor(game.world.time / DAY_SECONDS), 'night') - 40;
  expect(partOf(game.world.time)).toBe('night');
}

describe('vitals', () => {
  test('a bot that does nothing starves on day 3, at the time the numbers say', () => {
    const game = createGame(SEED);
    let died = -1;
    for (let i = 0; i < 2 * DAY_SECONDS * 20 * 2 && died < 0; i++) {
      const events = stepGame(game, { dir: null }, 1);
      if (events.some((e) => e.type === 'died')) died = game.world.time;
    }
    const expected = hungerSeconds(START.hunger) + VITALS.health / RATES.starve;
    expect(died).toBeGreaterThan(0);
    expect(Math.abs(died - expected)).toBeLessThan(TICK * 2);
    expect(Math.floor(died / DAY_SECONDS) + 1).toBe(3);
    expect(game.ghost).not.toBeNull();
  });

  test('eating fills the belly; stale food feeds less; old food spoils into 坏掉的食物', () => {
    const game = createGame(SEED);
    game.vitals.hunger = 50;
    addItem(game.inv, 'berry', 2);
    const slot = game.inv.slots.findIndex((s) => s?.item === 'berry');
    tick(game, 1, [{ type: 'eat', slot }]);
    expect(game.vitals.hunger).toBeCloseTo(59, 1);
    game.inv.slots[slot]!.fresh = 0.3;
    const before = game.vitals.hunger;
    const events = tick(game, 1, [{ type: 'eat', slot }]);
    expect(game.vitals.hunger - before).toBeLessThan(9 * 0.7);
    expect(events.some((e) => e.type === 'note' && e.note === 'stale')).toBe(true);
    addItem(game.inv, 'clam', 1, undefined, 0.001);
    const spoiled = tick(game, 40);
    expect(spoiled.some((e) => e.type === 'spoiled' && e.item === 'clam')).toBe(true);
    expect(countOf(game.inv, 'clam')).toBe(0);
    expect(countOf(game.inv, 'rot')).toBe(1);
    expect(tick(game, 1, [{ type: 'eat', slot: game.inv.slots.findIndex((s) => s?.item === 'rot') }]).some((e) => e.type === 'note' && e.note === 'notFood')).toBe(true);
  });

  test('mood falls in the dark at night and rises by a fire; low mood slows gathering', () => {
    const game = createGame(SEED);
    toNight(game);
    game.grace = 1e9; // keep the mist away for this one
    const m0 = game.vitals.mood;
    tick(game, 20 * 10);
    expect(game.vitals.mood).toBeLessThan(m0);
    fireBeside(game);
    const m1 = game.vitals.mood;
    tick(game, 20 * 10);
    expect(game.vitals.mood).toBeGreaterThan(m1);
    expect(swingTime(game, 'chop')).toBeCloseTo(0.6, 5);
    game.vitals.mood = LOW_MOOD - 1;
    expect(swingTime(game, 'chop') / 0.6).toBeCloseTo(1.25, 5);
    expect(swingTime(game, 'fuel')).toBeCloseTo(0.35, 5);
  });
});

describe('night mist', () => {
  test('ten seconds in the dark at night always carries her back (many starts)', () => {
    for (let k = 0; k < 6; k++) {
      const game = createGame(SEED);
      tick(game, 1);
      game.world.time = partMiddle(k, 'night') - 30 + k * 7;
      addItem(game.inv, 'twig', 5);
      addItem(game.inv, 'stone', 3);
      addItem(game.inv, 'berry', 2);
      const start = { ...game.world.player };
      let warned = -1;
      let pushed = -1;
      for (let i = 1; i <= 20 * 12 && pushed < 0; i++) {
        const events = stepGame(game, { dir: null }, 1);
        if (events.some((e) => e.type === 'mist' && e.stage === 'warn')) warned = i * TICK;
        if (events.some((e) => e.type === 'mist' && e.stage === 'pushed')) pushed = i * TICK;
      }
      expect(warned).toBeCloseTo(MIST.warn, 1);
      expect(pushed).toBeCloseTo(MIST.push, 1);
      // 1–3 stacks lie where she stood; she can pick them up again.
      const drop = game.world.props.find((p) => p.kind === 'drop')!;
      expect(drop).toBeDefined();
      expect(drop.loot!.length).toBeGreaterThanOrEqual(1);
      expect(drop.loot!.length).toBeLessThanOrEqual(3);
      expect(Math.hypot(drop.x - start.x, drop.z - start.z)).toBeLessThan(1e-6);
      const lost = drop.loot!.reduce((n, s) => n + s.count, 0);
      game.world.time = partMiddle(k + 1, 'day');
      run(game, { type: 'interact', id: drop.id });
      expect(propById(game, drop.id)).toBeUndefined();
      expect(countOf(game.inv, 'twig') + countOf(game.inv, 'stone') + countOf(game.inv, 'berry')).toBe(10);
      expect(lost).toBeGreaterThan(0);
    }
  });

  test('the campfire light radius from M2 is what keeps it away', () => {
    const game = createGame(SEED);
    tick(game, 1);
    const fire = fireBeside(game, 30); // a small fire: radius 2 + 5 * 30 / 120
    const r = lightRadius(fire);
    expect(r).toBeCloseTo(3.25, 5);
    toNight(game);
    // Just inside: no mist.
    const p = game.world.player;
    const inside = () => Math.hypot(p.x - fire.x, p.z - fire.z) <= r;
    expect(inside()).toBe(true);
    tick(game, 20 * 12);
    expect(game.mist).toBe(0);
    // Let the fire burn low: its circle shrinks past her and the mist starts.
    fire.fuel = 1;
    tick(game, 20 * 2);
    expect(fire.fuel).toBe(0);
    tick(game, 20 * 3);
    expect(game.mist).toBeGreaterThan(2);
  });

  test('carried back to the nearest burning campfire when there is one', () => {
    const game = createGame(SEED);
    tick(game, 1);
    const fire = fireBeside(game, 200);
    toNight(game);
    // Walk out of the light.
    for (let i = 0; i < 20 * 6; i++) stepGame(game, { dir: { x: fire.x > game.world.player.x ? -1 : 1, z: 0 } }, 1);
    const far = Math.hypot(game.world.player.x - fire.x, game.world.player.z - fire.z);
    expect(far).toBeGreaterThan(lightRadius(fire));
    const events = tick(game, 20 * 11);
    expect(events.some((e) => e.type === 'mist' && e.stage === 'pushed')).toBe(true);
    expect(Math.hypot(game.world.player.x - fire.x, game.world.player.z - fire.z)).toBeLessThan(1.5);
  });

  test('hardcore: the mist hurts until she dies; permadeath ends the game', () => {
    const game = createGame(SEED, undefined, { hardcore: true, permadeath: true });
    tick(game, 1);
    toNight(game);
    const events = tick(game, 20 * (MIST.push + VITALS.health / MIST.hardcoreDamage + 2));
    expect(events.some((e) => e.type === 'mist' && e.stage === 'pushed')).toBe(false);
    expect(events.some((e) => e.type === 'died' && e.permanent)).toBe(true);
    expect(game.over).toBe(true);
    const after = tick(game, 1, [{ type: 'eat', slot: 0 }]);
    expect(after.some((e) => e.type === 'note' && e.note === 'over')).toBe(true);
  });
});

describe('ghost', () => {
  test('falling drops half the bag, halves mood, floats to the fire and comes back', () => {
    const game = createGame(SEED);
    tick(game, 1);
    const fire = fireBeside(game, 240);
    for (let i = 0; i < 20 * 4; i++) stepGame(game, { dir: { x: 0, z: fire.z > game.world.player.z ? -1 : 1 } }, 1);
    for (const item of ['twig', 'stone', 'flint', 'berry'] as const) addItem(game.inv, item, 2);
    game.vitals.mood = 120;
    game.vitals.health = 0.01;
    game.vitals.hunger = 0;
    const events = tick(game, 1);
    expect(events.some((e) => e.type === 'died' && !e.permanent)).toBe(true);
    expect(game.ghost).not.toBeNull();
    expect(game.vitals.mood).toBe(60);
    const drop = game.world.props.find((p) => p.kind === 'drop')!;
    expect(drop.loot!.length).toBe(2);
    // While a ghost, commands are refused.
    expect(tick(game, 1, [{ type: 'eat', slot: 0 }]).some((e) => e.type === 'note' && e.note === 'ghost')).toBe(true);
    let revived = false;
    for (let i = 0; i < 20 * 30 && !revived; i++) revived = stepGame(game, { dir: null }, 1).some((e) => e.type === 'revived');
    expect(revived).toBe(true);
    expect(game.vitals.health).toBe(GHOST.health);
    expect(game.vitals.hunger).toBeGreaterThanOrEqual(GHOST.hunger - 1);
    expect(Math.hypot(game.world.player.x - fire.x, game.world.player.z - fire.z)).toBeLessThan(1.5);
  });
});

describe('cooking', () => {
  test('roast a berry at a fire, cook four in the 咕嘟锅, collect the dish', () => {
    const game = createGame(SEED);
    tick(game, 1);
    const fire = fireBeside(game, 200);
    addItem(game.inv, 'berry', 4);
    addItem(game.inv, 'clam', 2);
    addItem(game.inv, 'greens', 1);
    run(game, { type: 'roast', id: fire.id, item: 'berry' });
    expect(countOf(game.inv, 'roastberry')).toBe(1);
    expect(countOf(game.inv, 'berry')).toBe(3);
    addItem(game.inv, 'pot', 1);
    const p = game.world.player;
    let spot: { x: number; z: number } | null = null;
    for (let k = 0; k < 16 && !spot; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = p.x + Math.sin(a) * 1.4;
      const z = p.z + Math.cos(a) * 1.4;
      if (canPlace(game, 'pot', x, z)) spot = { x, z };
    }
    const slot = game.inv.slots.findIndex((s) => s?.item === 'pot');
    run(game, { type: 'place', slot, x: spot!.x, z: spot!.z });
    const pot = game.world.props.find((q) => q.kind === 'pot')!;
    expect(pot).toBeDefined();
    const notes = run(game, { type: 'interact', id: pot.id });
    expect(notes.some((e) => e.type === 'note' && e.note === 'pot')).toBe(true);
    expect(tick(game, 1, [{ type: 'cook', id: pot.id, items: ['clam', 'clam', 'greens'] }]).some((e) => e.type === 'note' && e.note === 'needFour')).toBe(true);
    const cooking = run(game, { type: 'cook', id: pot.id, items: ['clam', 'clam', 'greens', 'berry'] });
    expect(cooking.some((e) => e.type === 'cooking' && e.dish === 'warmstew')).toBe(true);
    expect(countOf(game.inv, 'clam')).toBe(0);
    expect(run(game, { type: 'interact', id: pot.id }).some((e) => e.type === 'note' && e.note === 'potBusy')).toBe(true);
    tick(game, 20 * COOK_SECONDS + 2);
    run(game, { type: 'interact', id: pot.id });
    expect(countOf(game.inv, 'warmstew')).toBe(1);
    expect(pot.dish).toBeUndefined();
    game.vitals.hunger = 10;
    const ate = tick(game, 1, [{ type: 'eat', slot: game.inv.slots.findIndex((s) => s?.item === 'warmstew') }]);
    expect(ate.some((e) => e.type === 'ate' && e.item === 'warmstew')).toBe(true);
    expect(game.vitals.hunger).toBeGreaterThan(80);
  });
});

describe('determinism', () => {
  test('the same M3 session twice gives the same hash', () => {
    const play = (): number => {
      const game = createGame(SEED);
      tick(game, 1);
      fireBeside(game, 60);
      addItem(game.inv, 'berry', 5);
      toNight(game);
      for (let i = 0; i < 20 * 40; i++) stepGame(game, { dir: i % 400 < 200 ? { x: 1, z: 0 } : null }, 1);
      tick(game, 20 * 30);
      return gameHash(game);
    };
    expect(play()).toBe(play());
  });
});
