import { describe, expect, test } from 'vitest';
import { TICK } from '../tick';
import { DAY_LEN, DAY_SECONDS, partMiddle } from '../time';
import { FROST_DAY, TEMP, WEATHER, seasonOf, skyAt, spellOf, targetTemp } from './climate';
import { canPlace, createGame, stepGame, type Game, type GameEvent } from './game';

const SEED = 0x5eed;
const sec = (s: number): number => Math.round(s / TICK);

function step(game: Game, ticks: number): GameEvent[] {
  return stepGame(game, { dir: null }, ticks);
}

/** After the first tick, with no creatures or homes: only the weather to worry about. */
function quiet(): Game {
  const game = createGame(SEED);
  step(game, 1);
  game.mobs = [];
  game.herds = [];
  game.world.props = game.world.props.filter((p) => p.kind !== 'nest' && p.kind !== 'burrow');
  return game;
}

/** A frost evening: day 7 (index 6) just before dusk, belly full, a torch against the mist. */
function frostEvening(game: Game): void {
  game.world.time = FROST_DAY * DAY_SECONDS + DAY_LEN.day - 1;
  game.inv.hand = { item: 'torch', count: 1, durability: 1e9 };
  game.vitals.hunger = 150;
  game.temp = targetTemp({ season: 'frost', part: 'day', weather: { kind: 'clear', amount: 0 }, byFire: false, worn: 0 });
}

describe('seasons, weather and temperature', () => {
  test('warm for six days, frost from day 7 on, never back', () => {
    for (let d = 0; d < 6; d++) expect(seasonOf(d)).toBe('warm');
    for (let d = 6; d < 30; d++) expect(seasonOf(d)).toBe('frost');
  });

  test('M4 acceptance: the frost begins by itself on day 7, with snow that first morning', () => {
    const game = quiet();
    game.world.time = FROST_DAY * DAY_SECONDS - 2;
    game.inv.body = { item: 'scarf', count: 1 };
    expect(game.season).toBe('warm');
    const events = step(game, sec(3));
    expect(game.season).toBe('frost');
    expect(events).toContainEqual({ type: 'season', season: 'frost' });
    expect(events).toContainEqual({ type: 'note', note: 'frost' });
    step(game, sec(40));
    expect(game.weather.kind).toBe('snow');
    expect(game.weather.amount).toBeGreaterThan(0.9);
  });

  test('rain only in the warm season, snow only in the frost, one spell a day at most', () => {
    let rainy = 0;
    for (let d = 0; d < 40; d++) {
      const s = spellOf(SEED, d);
      if (!s) continue;
      expect(s.kind).toBe(seasonOf(d) === 'frost' ? 'snow' : 'rain');
      expect(s.from).toBeGreaterThanOrEqual(0);
      expect(s.to).toBeLessThanOrEqual(DAY_SECONDS);
      if (s.kind === 'rain') rainy++;
      expect(skyAt(SEED, d * DAY_SECONDS + (s.from + s.to) / 2)).toBe(s.kind);
    }
    expect(spellOf(SEED, 0)).toBeNull();
    // Over a few seeds' warm seasons, it rains now and then, not always.
    for (let seed = 1; seed < 20; seed++) for (let d = 1; d < 6; d++) if (spellOf(seed, d)) rainy++;
    expect(rainy).toBeGreaterThan(10);
    expect(rainy).toBeLessThan(19 * 5);
  });

  test('M4 acceptance: a frost night without warm clothes costs health; a scarf keeps it', () => {
    const bare = quiet();
    const wrapped = quiet();
    frostEvening(bare);
    frostEvening(wrapped);
    wrapped.inv.body = { item: 'scarf', count: 1 };
    const span = sec(DAY_LEN.dusk + DAY_LEN.night);
    const events = step(bare, span);
    step(wrapped, span);
    expect(bare.temp).toBeLessThan(TEMP.freeze);
    expect(events).toContainEqual({ type: 'note', note: 'freezing' });
    expect(bare.vitals.health).toBeLessThan(150 - 30);
    expect(wrapped.temp).toBeGreaterThanOrEqual(TEMP.freeze);
    expect(wrapped.vitals.health).toBeGreaterThanOrEqual(149);
  });

  test('berry bushes stop coming back once the frost is in', () => {
    const regrows = (time: number, ticks: number): boolean => {
      const game = quiet();
      game.world.time = time;
      game.vitals.hunger = 150;
      game.inv.body = { item: 'scarf', count: 1 };
      game.inv.hand = { item: 'torch', count: 1, durability: 1e9 };
      const bush = game.world.props.find((p) => p.kind === 'berry')!;
      bush.picked = true;
      bush.next = time + 1;
      step(game, ticks);
      return !bush.picked;
    };
    expect(regrows(2 * DAY_SECONDS + 10, sec(3))).toBe(true);
    expect(regrows(FROST_DAY * DAY_SECONDS + 10, sec(DAY_SECONDS * 1.5))).toBe(false);
  });

  test('a campfire warms her back up', () => {
    const game = quiet();
    frostEvening(game);
    game.world.time = partMiddle(FROST_DAY, 'night');
    game.temp = 2;
    const p = game.world.player;
    let placed = false;
    for (let k = 0; k < 16 && !placed; k++) {
      const x = p.x + Math.sin(k) * 1.3;
      const z = p.z + Math.cos(k) * 1.3;
      if (!canPlace(game, 'campfire', x, z)) continue;
      game.world.props.push({ id: game.nextId++, kind: 'campfire', x, z, radius: 0.45, fuel: 200 });
      placed = true;
    }
    expect(placed).toBe(true);
    step(game, sec(20));
    expect(game.temp).toBeGreaterThan(20);
  });

  test('rain dampens her mood and burns fires down faster', () => {
    // Find a rainy warm day for this seed.
    let day = -1;
    for (let d = 1; d < 6 && day < 0; d++) if (spellOf(SEED, d)?.kind === 'rain') day = d;
    let seed = SEED;
    if (day < 0) {
      for (seed = 1; day < 0; seed++) for (let d = 1; d < 6 && day < 0; d++) if (spellOf(seed, d)?.kind === 'rain') day = d;
      seed--;
    }
    const s = spellOf(seed, day)!;
    const wet = createGame(seed);
    const dry = createGame(seed);
    for (const g of [wet, dry]) {
      step(g, 1);
      g.mobs = [];
      g.world.props = g.world.props.filter((p) => p.kind !== 'nest' && p.kind !== 'burrow');
      g.world.props.push({ id: g.nextId++, kind: 'campfire', x: g.world.player.x + 40, z: g.world.player.z, radius: 0.45, fuel: 200 });
    }
    wet.world.time = day * DAY_SECONDS + s.from + 10;
    // The dry one: the same part of the day on a clear day (or the same time with the spell over).
    let clear = 1;
    while (spellOf(seed, clear)) clear++;
    dry.world.time = clear * DAY_SECONDS + s.from + 10;
    const moodW = wet.vitals.mood;
    const moodD = dry.vitals.mood;
    step(wet, sec(30));
    step(dry, sec(30));
    expect(wet.weather.kind).toBe('rain');
    expect(moodW - wet.vitals.mood).toBeGreaterThan(moodD - dry.vitals.mood + 2);
    const fuel = (g: Game): number => g.world.props.find((p) => p.kind === 'campfire')!.fuel!;
    expect(200 - fuel(wet)).toBeGreaterThan((200 - fuel(dry)) * (1 + (WEATHER.rainBurn - 1) * 0.6));
  });
});
