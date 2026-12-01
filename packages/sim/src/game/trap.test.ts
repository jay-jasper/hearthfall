import { describe, expect, test } from 'vitest';
import { addItem, countOf } from '../inventory/inventory';
import { DAY_SECONDS, partMiddle } from '../time';
import { TRAP } from './creatures';
import { createGame, propById, stepGame, verbFor, type Command, type Game, type GameEvent } from './game';

const SEED = 0x5eed;

function run(game: Game, command: Command, limit = 20 * 60): GameEvent[] {
  const events = stepGame(game, { dir: null, commands: [command] }, 1);
  for (let i = 0; i < limit && game.action; i++) events.push(...stepGame(game, { dir: null }, 1));
  return events;
}

/** A day-one game with a 草绳套 set on the spot one of the burrow's rabbits runs home to. */
function setTrap(): { game: Game; trap: number; burrow: number } {
  const game = createGame(SEED);
  stepGame(game, { dir: null }, 1); // the burrows and their rabbits come with the first tick
  addItem(game.inv, 'twig', 3);
  addItem(game.inv, 'rope', 2);
  const crafted = run(game, { type: 'craft', recipe: 'trap' });
  expect(crafted.some((e) => e.type === 'crafted' && e.item === 'trap')).toBe(true);
  const burrow = game.world.props.find((p) => p.kind === 'burrow')!;
  const rabbit = game.mobs.find((m) => m.home === burrow.id)!;
  game.world.player.x = rabbit.hx + 1.2;
  game.world.player.z = rabbit.hz;
  const slot = game.inv.slots.findIndex((s) => s?.item === 'trap');
  const events = run(game, { type: 'place', slot, x: rabbit.hx, z: rabbit.hz });
  const added = events.find((e) => e.type === 'added');
  expect(added).toBeDefined();
  // She goes back to the camp, well out of the rabbits' sight.
  game.world.player.x = game.spawn.x;
  game.world.player.z = game.spawn.z;
  return { game, trap: (added as { id: number }).id, burrow: burrow.id };
}

describe('M5 草绳套', () => {
  test('a snare by the burrow catches a rabbit while she is away, and she takes the morsel out', () => {
    const { game, trap } = setTrap();
    const rabbits = game.mobs.filter((m) => m.kind === 'rabbit').length;
    let caught: GameEvent | undefined;
    for (let s = 0; s < 20 * DAY_SECONDS && !caught; s++) caught = stepGame(game, { dir: null }, 1).find((e) => e.type === 'snared');
    expect(caught).toMatchObject({ type: 'snared', trap, kind: 'rabbit' });
    expect(game.mobs.filter((m) => m.kind === 'rabbit').length).toBe(rabbits - 1);
    const t = propById(game, trap)!;
    expect(t.loot).toEqual([{ item: 'morsel', count: 1 }]);
    expect(verbFor(game, t)).toBe('collect');
    // A sprung snare catches nothing more.
    const left = game.mobs.filter((m) => m.kind === 'rabbit').length;
    stepGame(game, { dir: null }, 20 * 60);
    expect(game.mobs.filter((m) => m.kind === 'rabbit').length).toBe(left);
    const events = run(game, { type: 'interact', id: trap }, 20 * 120);
    expect(events.some((e) => e.type === 'gain' && e.item === 'morsel')).toBe(true);
    expect(countOf(game.inv, 'morsel')).toBe(1);
    expect(propById(game, trap)).toMatchObject({ hits: 1 });
    expect(propById(game, trap)!.loot).toBeUndefined();
    expect(verbFor(game, propById(game, trap)!)).toBe('pick');
  });

  test('an empty snare folds back into the bag with its catches left, and four catches wear it out', () => {
    const { game, trap } = setTrap();
    const t = propById(game, trap)!;
    t.hits = 1;
    run(game, { type: 'interact', id: trap }, 20 * 120);
    expect(propById(game, trap)).toBeUndefined();
    const s = game.inv.slots.find((x) => x?.item === 'trap')!;
    expect(s.durability).toBe(TRAP.uses - 1);
    // Set again, it remembers.
    const slot = game.inv.slots.indexOf(s);
    const { x, z } = game.world.player;
    const placed = run(game, { type: 'place', slot, x: x + 1.2, z }).find((e) => e.type === 'added') as { id: number };
    const again = propById(game, placed.id)!;
    expect(again.hits).toBe(1);
    // Three more catches and it is done.
    for (let k = 0; k < 3; k++) {
      again.loot = [{ item: 'morsel', count: 1 }];
      const ev = run(game, { type: 'interact', id: again.id }, 20 * 60);
      expect(ev.some((e) => e.type === 'gain' && e.item === 'morsel')).toBe(true);
    }
    expect(propById(game, again.id)).toBeUndefined();
  });

  test('boars and crawlers walk over a snare; only rabbits are caught', () => {
    const { game, trap } = setTrap();
    game.mobs = game.mobs.filter((m) => m.kind !== 'rabbit');
    const t = propById(game, trap)!;
    const boar = game.mobs.find((m) => m.kind === 'boar')!;
    boar.x = t.x - 1;
    boar.z = t.z;
    boar.gx = t.x + 1;
    boar.gz = t.z;
    boar.state = 'wander';
    game.world.time = partMiddle(0, 'day');
    let closest = Infinity;
    for (let i = 0; i < 20 * 6; i++) {
      boar.gx = t.x + 1;
      boar.gz = t.z;
      stepGame(game, { dir: null }, 1);
      closest = Math.min(closest, Math.hypot(boar.x - t.x, boar.z - t.z));
    }
    expect(closest).toBeLessThan(TRAP.reach);
    expect(propById(game, trap)!.loot).toBeUndefined();
    expect(game.mobs).toContain(boar);
  });
});
