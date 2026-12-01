import { describe, expect, test } from 'vitest';
import { ITEMS } from '../content/items';
import { TICK } from '../tick';
import { DAY_SECONDS, partMiddle } from '../time';
import { createWorld } from '../world/gen';
import { worldHash } from '../world/hash';
import { standable } from '../player/move';
import { COMBAT, MOBS, SPAWN, duskSpawn, isHostile, spawnMob, type Mob, type MobKind } from './creatures';
import { createGame, gameHash, propById, stepGame, type Command, type Game, type GameEvent } from './game';

const SEED = 0x5eed;
const sec = (s: number): number => Math.round(s / TICK);

function step(game: Game, ticks: number, commands: Command[] = [], dir: { x: number; z: number } | null = null): GameEvent[] {
  const events = stepGame(game, { dir, commands }, 1);
  for (let i = 1; i < ticks; i++) events.push(...stepGame(game, { dir }, 1));
  return events;
}

/** A game after its first tick, with every creature and home cleared away: a quiet test bench. */
function quiet(seed = SEED): Game {
  const game = createGame(seed);
  step(game, 1);
  game.mobs = [];
  game.herds = [];
  game.world.props = game.world.props.filter((p) => p.kind !== 'nest' && p.kind !== 'burrow');
  return game;
}

/** A spot on land `d` from 小灯, trying directions until one stands. */
function spotNear(game: Game, d: number, salt = 0): { x: number; z: number } {
  const p = game.world.player;
  for (let k = 0; k < 32; k++) {
    const a = ((k + salt) / 32) * Math.PI * 2;
    const x = p.x + Math.sin(a) * d;
    const z = p.z + Math.cos(a) * d;
    if (standable(game.world, x, z)) return { x, z };
  }
  return { x: p.x + d, z: p.z };
}

function put(game: Game, kind: MobKind, d: number): Mob {
  const at = spotNear(game, d);
  return spawnMob(game, kind, at.x, at.z);
}

const distTo = (game: Game, m: Mob): number => Math.hypot(m.x - game.world.player.x, m.z - game.world.player.z);

describe('creatures: homes, spawning, and the state machine', () => {
  test('the first tick lays out burrows, herds and 丝团巢 without touching the generated world', () => {
    expect(worldHash(createWorld(SEED))).toBe(2041086267);
    const game = createGame(SEED);
    expect(game.mobs.length).toBe(0);
    step(game, 1);
    const kinds = (k: MobKind): number => game.mobs.filter((m) => m.kind === k).length;
    expect(game.world.props.filter((p) => p.kind === 'burrow').length).toBe(SPAWN.burrows);
    expect(game.world.props.filter((p) => p.kind === 'nest').length).toBe(SPAWN.nests);
    expect(kinds('rabbit')).toBe(SPAWN.burrows * SPAWN.perBurrow);
    expect(kinds('boar')).toBe(SPAWN.herds * SPAWN.perHerd);
    expect(kinds('crawler')).toBe(SPAWN.nests * 2);
    // By day the crawlers sleep in their nests.
    expect(game.mobs.filter((m) => m.kind === 'crawler').every((m) => m.hidden)).toBe(true);
    // Ids keep the shared counter in order.
    const ids = game.mobs.map((m) => m.id);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
  });

  test('every home is announced as added, so the page draws it', () => {
    const game = createGame(SEED);
    const events = step(game, 1);
    const homes = game.world.props.filter((p) => p.kind === 'nest' || p.kind === 'burrow');
    expect(homes.length).toBeGreaterThan(0);
    const added = new Set(events.flatMap((e) => (e.type === 'added' ? [e.id] : [])));
    for (const h of homes) expect(added.has(h.id)).toBe(true);
  });

  test('same seed, same inputs: the same creatures in the same places a day later', () => {
    const a = createGame(SEED);
    const b = createGame(SEED);
    step(a, sec(DAY_SECONDS));
    step(b, sec(DAY_SECONDS));
    expect(a.mobs.length).toBeGreaterThan(0);
    expect(gameHash(a)).toBe(gameHash(b));
  });

  test('dusk tops nests up, more as the days go on, and never past the cap', () => {
    const game = createGame(SEED);
    step(game, 1);
    const nest = game.world.props.find((p) => p.kind === 'nest')!;
    const crawlers = (): number => game.mobs.filter((m) => m.home === nest.id).length;
    duskSpawn(game, 1);
    expect(crawlers()).toBe(SPAWN.perNest(1));
    duskSpawn(game, 4);
    expect(crawlers()).toBe(SPAWN.perNest(4));
    expect(SPAWN.perNest(4)).toBeGreaterThan(SPAWN.perNest(0));
    const nests = game.world.props.filter((p) => p.kind === 'nest').length;
    duskSpawn(game, 6);
    expect(game.world.props.filter((p) => p.kind === 'nest').length).toBe(nests + 1);
    for (let i = 0; i < 400; i++) spawnMob(game, 'rabbit', game.spawn.x, game.spawn.z);
    const before = game.mobs.length;
    duskSpawn(game, 30);
    expect(game.mobs.length).toBe(before); // already over the cap: nothing new
    expect(COMBAT.cap).toBe(150);
  });

  test('a 跳跳兔 runs from her and hides in its burrow', () => {
    const game = quiet();
    const at = spotNear(game, 2.5);
    const id = game.nextId++;
    const burrow = spotNear(game, 6, 1);
    game.world.props.push({ id, kind: 'burrow', x: burrow.x, z: burrow.z, radius: 0 });
    const r = spawnMob(game, 'rabbit', at.x, at.z, id);
    r.hx = burrow.x;
    r.hz = burrow.z;
    const before = distTo(game, r);
    step(game, sec(1));
    expect(r.state === 'flee' || r.hidden).toBe(true);
    expect(distTo(game, r)).toBeGreaterThan(before);
    step(game, sec(6));
    expect(r.hidden).toBe(true);
    // It stays in while she stands close by, and comes out once she has gone.
    step(game, sec(10));
    expect(r.hidden).toBe(true);
    game.world.player.x = r.hx + 30;
    step(game, sec(1));
    expect(r.hidden).toBe(false);
  });

  test('a 刺背猪 leaves her alone until hit, then chases and charges', () => {
    const game = quiet();
    game.inv.hand = { item: 'spear', count: 1, durability: ITEMS.spear.durability! };
    const boar = put(game, 'boar', 2);
    const events = step(game, sec(10));
    expect(events.some((e) => e.type === 'hurt')).toBe(false);
    expect(isHostile(boar)).toBe(false);
    const hit = step(game, 1, [{ type: 'attack', id: boar.id }]);
    for (let i = 0; i < sec(8) && !hit.some((e) => e.type === 'struck'); i++) hit.push(...step(game, 1));
    expect(hit.some((e) => e.type === 'struck' && e.id === boar.id)).toBe(true);
    expect(boar.angry).toBeGreaterThan(MOBS.boar.angry - 2);
    expect(isHostile(boar)).toBe(true);
    step(game, 1, [{ type: 'cancel' }]);
    const charge = step(game, sec(6));
    expect(charge.some((e) => e.type === 'hurt' && e.from === boar.id)).toBe(true);
    // Thirty seconds on it calms down (she is healed so the test is about the boar, not her).
    for (let i = 0; i < 30; i++) {
      game.vitals.health = 150;
      step(game, sec(1));
    }
    expect(boar.angry).toBe(0);
    expect(isHostile(boar)).toBe(false);
  });

  test('夜爬虫 sleep in the nest by day and come for her at night', () => {
    const game = quiet();
    const nestAt = spotNear(game, 12);
    const id = game.nextId++;
    game.world.props.push({ id, kind: 'nest', x: nestAt.x, z: nestAt.z, radius: 0.5 });
    const c = spawnMob(game, 'crawler', nestAt.x, nestAt.z, id);
    step(game, sec(5));
    expect(c.hidden).toBe(true);
    // Walking up to the nest by day wakes them.
    game.world.player.x = nestAt.x + 3;
    game.world.player.z = nestAt.z;
    game.inv.body = { item: 'armor', count: 1, durability: 100 };
    step(game, sec(1));
    expect(c.hidden).toBe(false);
    expect(isHostile(c)).toBe(true);
    // Gone again, it goes home; at night it is out and hunting.
    game.world.player.x = game.spawn.x;
    game.world.player.z = game.spawn.z;
    step(game, sec(30));
    expect(c.hidden).toBe(true);
    game.world.time = partMiddle(0, 'night') - 10;
    game.world.player.x = nestAt.x + 5;
    game.inv.hand = { item: 'torch', count: 1, durability: 99999 };
    step(game, sec(1));
    expect(c.hidden).toBe(false);
    expect(isHostile(c)).toBe(true);
    const start = distTo(game, c);
    step(game, sec(1));
    expect(distTo(game, c)).toBeLessThan(start);
  });

  test('beyond two chunks a creature only moves once a second', () => {
    const game = quiet();
    const far = spawnMob(game, 'boar', game.world.player.x + 40, game.world.player.z);
    far.state = 'wander';
    far.gx = far.x + 10;
    let moves = 0;
    let last = far.x;
    for (let i = 0; i < 60; i++) {
      step(game, 1);
      if (far.x !== last) moves++;
      last = far.x;
    }
    expect(moves).toBeLessThanOrEqual(3);
  });
});

describe('combat', () => {
  test('a wind-up she steps out of misses; one she stands in lands, through armor', () => {
    const game = quiet();
    const c = put(game, 'crawler', 1.2);
    c.angry = 999;
    for (let i = 0; i < sec(3) && c.state !== 'windup'; i++) step(game, 1);
    expect(c.state).toBe('windup');
    // Step away for half a second: it misses.
    const ax = game.world.player.x - c.x;
    const az = game.world.player.z - c.z;
    const len = Math.hypot(ax, az);
    const events = step(game, sec(MOBS.crawler.windup), [], { x: ax / len, z: az / len });
    events.push(...step(game, 2));
    expect(events.some((e) => e.type === 'missed')).toBe(true);
    expect(game.vitals.health).toBe(150);
    // Standing still in wooden armor: it lands for 40%, the armor wears by the rest.
    game.inv.body = { item: 'armor', count: 1, durability: 100 };
    const health = game.vitals.health;
    let hurt: GameEvent | undefined;
    for (let i = 0; i < sec(5) && !hurt; i++) hurt = step(game, 1).find((e) => e.type === 'hurt');
    expect(hurt && hurt.type === 'hurt' && hurt.amount).toBeCloseTo(MOBS.crawler.damage * 0.4, 5);
    expect(game.vitals.health).toBeCloseTo(health - MOBS.crawler.damage * 0.4, 1);
    expect(game.inv.body!.durability).toBeCloseTo(100 - MOBS.crawler.damage * 0.6, 5);
    // Hit-stun: for 0.3 s she cannot walk; knockback pushed her off.
    expect(game.stun).toBeGreaterThan(0);
    const x = game.world.player.x;
    const z = game.world.player.z;
    step(game, 3, [], { x: 0, z: 1 });
    const pushed = Math.hypot(game.world.player.x - x, game.world.player.z - z);
    expect(pushed).toBeGreaterThan(0); // the knockback still carries her
  });

  test('her blows: spear 20, fists 4; stun and knockback on the creature; drops on death', () => {
    const game = quiet();
    const r = put(game, 'boar', 1.0);
    const hits = (cmd: Command): GameEvent[] => step(game, sec(COMBAT.swing) + 2, [cmd]);
    let e = hits({ type: 'attack', id: r.id });
    expect(e.find((x) => x.type === 'struck')).toMatchObject({ damage: 4 });
    game.inv.hand = { item: 'spear', count: 1, durability: ITEMS.spear.durability! };
    const before = { x: r.x, z: r.z, d: distTo(game, r) };
    e = step(game, sec(COMBAT.swing) + 1, [{ type: 'attack', id: r.id }]);
    expect(e.find((x) => x.type === 'struck')).toMatchObject({ damage: 20 });
    expect(game.inv.hand!.durability).toBe(ITEMS.spear.durability! - 1);
    expect(r.stun > 0 || r.state === 'windup').toBe(true);
    step(game, 3);
    expect(distTo(game, r)).toBeGreaterThan(before.d - 0.05);
    // Keep at it until it falls: meat and bristle drop in a bundle.
    let slain: GameEvent[] = [];
    for (let i = 0; i < 20 && game.mobs.includes(r); i++) {
      game.vitals.health = 150;
      slain = step(game, sec(1), [{ type: 'attack', id: r.id }]);
    }
    expect(game.mobs.includes(r)).toBe(false);
    const added = slain.find((x) => x.type === 'added');
    expect(added).toBeDefined();
    const drop = propById(game, (added as { id: number }).id)!;
    expect(drop.kind).toBe('drop');
    expect(drop.loot).toEqual([{ item: 'meat', count: 2 }, { item: 'bristle', count: 1 }]);
  });

  /** One fight: 小灯 with a spear against one angry 夜爬虫. `kite`: step back from every wind-up. */
  function duel(seed: number, kite: boolean): { won: boolean; taken: number } {
    const game = quiet(seed);
    game.inv.hand = { item: 'spear', count: 1, durability: ITEMS.spear.durability! };
    const c = put(game, 'crawler', 3);
    c.angry = 1e6;
    let taken = 0;
    for (let i = 0; i < sec(60); i++) {
      if (!game.mobs.includes(c)) return { won: true, taken };
      if (game.ghost || game.vitals.health <= 0) return { won: false, taken };
      const p = game.world.player;
      let dir: { x: number; z: number } | null = null;
      const commands: Command[] = [];
      if (kite && c.state === 'windup') {
        const len = Math.hypot(p.x - c.x, p.z - c.z) || 1;
        dir = { x: (p.x - c.x) / len, z: (p.z - c.z) / len };
      } else if (game.action?.verb !== 'attack') {
        commands.push({ type: 'attack', id: c.id });
      }
      for (const e of stepGame(game, { dir, commands }, 1)) if (e.type === 'hurt') taken += e.amount;
    }
    return { won: false, taken };
  }

  test('M4 acceptance: spear + kiting beats a 夜爬虫 1v1 in at least 18 of 20 seeds', () => {
    let wins = 0;
    let kiteTaken = 0;
    let plainTaken = 0;
    for (let s = 0; s < 20; s++) {
      const seed = 1000 + s * 7919;
      const k = duel(seed, true);
      if (k.won) wins++;
      kiteTaken += k.taken;
      plainTaken += duel(seed, false).taken;
    }
    expect(wins).toBeGreaterThanOrEqual(18);
    // Stepping back is what keeps her safe: trading blows costs far more.
    expect(kiteTaken).toBeLessThan(plainTaken * 0.5);
  });

  test('a hostile close by weighs on her mood', () => {
    const calm = quiet();
    const near = quiet();
    near.inv.body = { item: 'armor', count: 1, durability: 1e6 };
    const c = put(near, 'crawler', 2.5);
    c.angry = 1e6;
    step(calm, sec(10));
    step(near, sec(10));
    expect(near.vitals.mood).toBeLessThan(calm.vitals.mood - 3);
  });
});
