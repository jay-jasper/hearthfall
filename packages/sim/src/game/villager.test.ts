import { describe, expect, test } from 'vitest';
import { addItem, countOf } from '../inventory/inventory';
import { fnv1a, loadGame, saveGame } from '../save/save';
import { DAY_SECONDS, clockFace, partMiddle, partOf } from '../time';
import { farLand, run, spotFor } from './test-kit';
import { createGame, gameHash, propById, stepGame, type Game, type GameEvent } from './game';
import { FRIEND, VILLAGER, doorOf, hearts, morningOf } from './villager';

const SEED = 0x5eed;

/** Day 3 (index 2), mid-morning: she puts up a hut near the camp. */
function hutOnDay3(): { game: Game; hut: number } {
  const game = createGame(SEED);
  stepGame(game, { dir: null }, 1);
  game.world.time = partMiddle(2, 'day') - 100;
  const at = spotFor(game, 'hut');
  addItem(game.inv, 'hut', 1);
  const slot = game.inv.slots.findIndex((s) => s?.item === 'hut');
  const added = run(game, { type: 'place', slot, x: at.x, z: at.z }).find((e) => e.type === 'added');
  if (!added || added.type !== 'added') throw new Error('no hut');
  return { game, hut: added.id };
}

/** She goes off about her business, well out of the neighbour's sight. */
function away(game: Game): void {
  const hut = game.world.props.find((p) => p.kind === 'hut')!;
  const at = farLand(game, hut.x, hut.z, VILLAGER.roam + VILLAGER.see + 10);
  game.world.player.x = at.x;
  game.world.player.z = at.z;
}

function until(game: Game, pred: (e: GameEvent) => boolean, seconds: number): GameEvent | undefined {
  for (let i = 0; i < seconds * 20; i++) {
    const hit = stepGame(game, { dir: null }, 1).find(pred);
    if (hit) return hit;
  }
  return undefined;
}

describe('M6 the neighbour, 栗子', () => {
  test('a hut on day 3 brings her at the next dawn, from the shore, to her door', () => {
    const { game, hut } = hutOnDay3();
    away(game);
    expect(game.villager).toBeNull();
    const built = game.world.time;
    const came = until(game, (e) => e.type === 'villager' && e.what === 'arrived', 2 * DAY_SECONDS);
    expect(came).toBeDefined();
    // The first dawn after the build: the small hours before day 4 begins.
    expect(partOf(game.world.time)).toBe('dawn');
    expect(game.world.time).toBeGreaterThan(built);
    expect(game.world.time).toBeLessThan(3 * DAY_SECONDS);
    expect(clockFace(game.world.time + 60).day).toBe(4);
    const v = game.villager!;
    expect(v.name).toBe('栗子');
    expect(v.hut).toBe(hut);
    // She lands on the shore next to the water her boat is in.
    expect(game.world.coast[Math.floor(v.z) * game.world.sizeX + Math.floor(v.x)]).toBe(1);
    const settled = until(game, (e) => e.type === 'villager' && e.what === 'settled', 120);
    expect(settled).toBeDefined();
    const door = doorOf(propById(game, hut)!);
    expect(Math.hypot(v.x - door.x, v.z - door.z)).toBeLessThan(0.2);
    // A welcome gift on the step.
    expect(propById(game, v.gift)).toMatchObject({ kind: 'drop' });
  });

  test('her day: out at dawn with a gift, strolls near home, home at dusk with the window lit', () => {
    const { game, hut } = hutOnDay3();
    away(game);
    until(game, (e) => e.type === 'villager' && e.what === 'settled', 2 * DAY_SECONDS);
    const v = game.villager!;
    const door = doorOf(propById(game, hut)!);
    // Through day 4: never far from her door.
    let far = 0;
    while (partOf(game.world.time) !== 'dusk') {
      stepGame(game, { dir: null }, 1);
      far = Math.max(far, Math.hypot(v.x - door.x, v.z - door.z));
    }
    expect(far).toBeGreaterThan(1);
    expect(far).toBeLessThan(VILLAGER.roam + 0.5);
    const home = until(game, (e) => e.type === 'villager' && e.what === 'home', 80);
    expect(home).toBeDefined();
    expect(v.state).toBe('home');
    // She picks up yesterday's gift herself? No: it waits for 小灯. Take it, and the next one comes.
    const first = v.gift;
    game.world.props = game.world.props.filter((p) => p.id !== first);
    const out = until(game, (e) => e.type === 'villager' && e.what === 'out', DAY_SECONDS);
    expect(out).toBeDefined();
    expect(partOf(game.world.time)).toBe('dawn');
    expect(v.gift).not.toBe(first);
    expect(propById(game, v.gift)).toMatchObject({ kind: 'drop' });
    // A gift left lying stops the next one piling up.
    const second = v.gift;
    until(game, (e) => e.type === 'villager' && e.what === 'out', DAY_SECONDS + 10);
    expect(v.gift).toBe(second);
    expect(game.world.props.filter((p) => p.kind === 'drop').length).toBe(1);
  });

  test('she comes over to say hello once a day: mood +5, a little friendship', () => {
    const { game } = hutOnDay3();
    away(game);
    until(game, (e) => e.type === 'villager' && e.what === 'settled', 2 * DAY_SECONDS);
    // (The night mist carried her back to camp, by the hut: off again.)
    away(game);
    stepGame(game, { dir: null }, 20 * 60); // into the day
    const v = game.villager!;
    game.world.player.x = v.x + 4;
    game.world.player.z = v.z;
    game.vitals.mood = 100;
    expect(v.greeted).toBe(-1);
    const hi = until(game, (e) => e.type === 'villager' && e.what === 'greet', 20);
    expect(hi).toMatchObject({ type: 'villager', what: 'greet' });
    expect(game.vitals.mood).toBeGreaterThanOrEqual(104.9);
    expect(v.friend).toBe(FRIEND.greet);
    expect(v.greeted).toBe(morningOf(game.world.time));
    // Not again today.
    expect(until(game, (e) => e.type === 'villager' && e.what === 'greet', 60)).toBeUndefined();
  });

  test('talking and gifts: once a day each; loved food counts most; hearts make the gifts better', () => {
    const { game } = hutOnDay3();
    away(game);
    until(game, (e) => e.type === 'villager' && e.what === 'settled', 2 * DAY_SECONDS);
    stepGame(game, { dir: null }, 20 * 60);
    const v = game.villager!;
    game.world.player.x = v.x + 3;
    game.world.player.z = v.z;
    const said = run(game, { type: 'talk' }).find((e) => e.type === 'villager' && e.what === 'talk');
    expect(said).toMatchObject({ first: true });
    expect(typeof (said as { line: string }).line).toBe('string');
    const after = v.friend;
    run(game, { type: 'talk' });
    expect(v.friend).toBe(after);
    addItem(game.inv, 'jelly', 2);
    const slot = game.inv.slots.findIndex((s) => s?.item === 'jelly');
    const given = run(game, { type: 'give', slot }).find((e) => e.type === 'villager' && e.what === 'given');
    expect(given).toMatchObject({ item: 'jelly', how: 'loved' });
    expect(v.friend).toBe(after + FRIEND.loved);
    expect(countOf(game.inv, 'jelly')).toBe(1);
    // A second gift the same day: she says thank you but no.
    const no = run(game, { type: 'give', slot: game.inv.slots.findIndex((s) => s?.item === 'jelly') });
    expect(no).toContainEqual({ type: 'note', note: 'givenToday' });
    expect(countOf(game.inv, 'jelly')).toBe(1);
    // Tools and buildings are not gifts.
    addItem(game.inv, 'axe', 1);
    expect(run(game, { type: 'give', slot: game.inv.slots.findIndex((s) => s?.item === 'axe') })).toContainEqual({ type: 'note', note: 'cantGive' });
    // With five hearts, the morning gifts come from the best shelf.
    v.friend = FRIEND.max;
    expect(hearts(v)).toBe(5);
    const best = new Set(['silk', 'jelly', 'warmstew', 'scarf', 'board', 'pinenut']);
    for (let d = 0; d < 3; d++) {
      game.world.props = game.world.props.filter((p) => p.id !== v.gift);
      const gift = until(game, (e) => e.type === 'villager' && e.what === 'gift', DAY_SECONDS + 10);
      expect(gift && gift.type === 'villager' && gift.what === 'gift' && best.has(gift.item)).toBe(true);
    }
  });

  test('she carries through a save mid-stroll and plays on the same; an old v1 save loads without her', () => {
    const { game } = hutOnDay3();
    away(game);
    until(game, (e) => e.type === 'villager' && e.what === 'settled', 2 * DAY_SECONDS);
    stepGame(game, { dir: null }, 20 * 90);
    const r = loadGame(saveGame(game));
    expect(r.ok).toBe(true);
    const b = r.ok ? r.game : game;
    expect(b.villager).toEqual(game.villager);
    for (let i = 0; i < 20 * 300; i++) {
      stepGame(game, { dir: null }, 1);
      stepGame(b, { dir: null }, 1);
    }
    expect(gameHash(b)).toBe(gameHash(game));
    // A save from before M6: version 1, no neighbour fields.
    const env = JSON.parse(saveGame(createGame(SEED)));
    delete env.body.game.villager;
    delete env.body.game.moveIn;
    env.v = 1;
    env.check = fnv1a(JSON.stringify(env.body));
    const old = loadGame(JSON.stringify(env));
    expect(old).toMatchObject({ ok: true, migrated: true });
    expect(old.ok && old.game.villager).toBeNull();
    expect(old.ok && old.game.moveIn).toBeNull();
  });
});
