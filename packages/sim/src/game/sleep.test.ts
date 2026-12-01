// M5 sleep on a 睡草席 (docs/m5-notes.md): only after dusk, in a fire's light, on a bedroll; she
// sleeps through to dawn, mood and health come back, hunger runs at half, the bedroll keeps her warm.
import { describe, expect, test } from 'vitest';
import { addItem, countOf } from '../inventory/inventory';
import { partMiddle, partOf, DAY_SECONDS } from '../time';
import { TEMP, targetTemp } from './climate';
import { SLEEP } from './survive';
import { createGame, sleepBlock, stepGame, type Game, type GameEvent, type Note } from './game';

const SEED = 0x5eed;

function camp(part: 'day' | 'dusk' | 'night' = 'dusk', fuel = 240, day = 0): Game {
  const game = createGame(SEED);
  stepGame(game, { dir: null }, 1); // the first tick lays out the creatures' homes
  game.world.time = partMiddle(day, part);
  const p = game.world.player;
  game.world.props.push({ id: game.nextId++, kind: 'campfire', x: p.x + 1, z: p.z, radius: 0.45, fuel });
  return game;
}

const notes = (events: GameEvent[]): Note[] => events.flatMap((e) => (e.type === 'note' ? [e.note] : []));

/** Ticks while asleep (at most `limit` seconds). */
function sleepOn(game: Game, limit = DAY_SECONDS): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < limit * 20 && game.sleep; i++) events.push(...stepGame(game, { dir: null }, 1));
  return events;
}

describe('M5 sleep', () => {
  test('she only lies down after dusk, on a bedroll, in a fire\'s light', () => {
    const day = camp('day');
    addItem(day.inv, 'mat', 1);
    expect(sleepBlock(day)).toBe('sleepDay');
    const noMat = camp('dusk');
    expect(sleepBlock(noMat)).toBe('needMat');
    const dark = camp('night', 0);
    addItem(dark.inv, 'mat', 1);
    expect(sleepBlock(dark)).toBe('needFire');
    const ok = camp('dusk');
    addItem(ok.inv, 'mat', 1);
    expect(sleepBlock(ok)).toBeNull();
    const ev = stepGame(ok, { dir: null, commands: [{ type: 'sleep' }] }, 1);
    expect(ok.sleep?.bed).toBe('mat');
    expect(ev.some((e) => e.type === 'sleep' && e.asleep)).toBe(true);
  });

  test('a night by the fire: she sleeps to dawn, rested; hunger runs at half; the mat wears by a night', () => {
    const game = camp('dusk');
    addItem(game.inv, 'mat', 1);
    game.vitals.mood = 80;
    game.vitals.health = 90;
    const hunger = game.vitals.hunger;
    const from = game.world.time;
    stepGame(game, { dir: null, commands: [{ type: 'sleep' }] }, 1);
    const events = sleepOn(game);
    expect(game.sleep).toBeNull();
    expect(partOf(game.world.time)).toBe('dawn');
    expect(notes(events)).toContain('wokeMorning');
    const slept = game.world.time - from;
    expect(slept).toBeGreaterThan(120);
    expect(game.vitals.mood).toBeGreaterThan(80 + slept * SLEEP.mood * 0.8);
    expect(game.vitals.health).toBeGreaterThan(90 + slept * SLEEP.health * 0.8);
    const awakeRate = 75 / DAY_SECONDS;
    expect(hunger - game.vitals.hunger).toBeCloseTo(slept * awakeRate * SLEEP.hunger, 0);
    const mat = game.inv.slots.find((s) => s?.item === 'mat');
    expect(mat?.durability).toBe(5);
  });

  test('the mat lasts six nights', () => {
    let worn = 0;
    const game = camp('dusk');
    addItem(game.inv, 'mat', 1);
    for (let night = 0; night < 6; night++) {
      game.world.time = partMiddle(night, 'dusk');
      game.world.props.find((p) => p.kind === 'campfire')!.fuel = 240;
      game.vitals.hunger = 150;
      stepGame(game, { dir: null, commands: [{ type: 'sleep' }] }, 1);
      const ev = sleepOn(game);
      if (ev.some((e) => e.type === 'broke' && e.item === 'mat')) worn = night + 1;
    }
    expect(worn).toBe(6);
    expect(countOf(game.inv, 'mat')).toBe(0);
  });

  test('the fire going out wakes her; so does a step', () => {
    const game = camp('dusk', 20);
    addItem(game.inv, 'mat', 1);
    stepGame(game, { dir: null, commands: [{ type: 'sleep' }] }, 1);
    const events = sleepOn(game, 60);
    expect(game.sleep).toBeNull();
    expect(notes(events)).toContain('wokeFire');
    const again = camp('dusk');
    addItem(again.inv, 'mat', 1);
    stepGame(again, { dir: null, commands: [{ type: 'sleep' }] }, 1);
    stepGame(again, { dir: { x: 1, z: 0 } }, 1);
    expect(again.sleep).toBeNull();
  });

  test('the bedroll keeps her warm on a frost night', () => {
    const base = { season: 'frost' as const, part: 'night' as const, weather: { kind: 'clear' as const, amount: 0 }, byFire: false, worn: 0 };
    expect(targetTemp({ ...base, bed: 1.25 })).toBe(targetTemp(base) + TEMP.bed * 1.25);
    // The first frost night by a fire: half a minute asleep on the mat leaves her warmer than half a minute awake.
    const run = (sleep: boolean): number => {
      const g = camp('night', 240, 6);
      addItem(g.inv, 'mat', 1);
      g.temp = 20;
      if (sleep) stepGame(g, { dir: null, commands: [{ type: 'sleep' }] }, 1);
      for (let i = 0; i < 30 * 20; i++) stepGame(g, { dir: null }, 1);
      expect(g.sleep !== null).toBe(sleep);
      return g.temp;
    };
    expect(run(true)).toBeGreaterThan(run(false) + 8);
  });
});
