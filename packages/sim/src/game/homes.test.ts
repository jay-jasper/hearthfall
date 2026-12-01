import { describe, expect, test } from 'vitest';
import { countOf } from '../inventory/inventory';
import { DAY_SECONDS, partMiddle } from '../time';
import { isHostile } from './creatures';
import { HITS, NEST_SILK, createGame, propById, stepGame, verbFor, type Game, type GameEvent } from './game';

const SEED = 0x5eed;

function near(game: Game, kind: 'burrow' | 'nest') {
  const home = game.world.props.find((p) => p.kind === kind)!;
  game.world.player.x = home.x + home.radius + 0.9;
  game.world.player.z = home.z;
  return home;
}

/** Ticks until her current job ends, collecting events. */
function finish(game: Game, limit = 20 * 30): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < limit && game.action; i++) out.push(...stepGame(game, { dir: null }, 1));
  return out;
}

describe('M5 tearing down burrows and 丝团巢', () => {
  test('three stamps fill in a burrow: its rabbits are homeless, it never refills, and they wander off', () => {
    const game = createGame(SEED);
    stepGame(game, { dir: null }, 1); // homes and creatures come with the first tick
    game.world.time = partMiddle(0, 'day');
    const burrow = near(game, 'burrow');
    expect(verbFor(game, burrow)).toBe('wreck');
    const events = stepGame(game, { dir: null, commands: [{ type: 'interact', id: burrow.id }] }, 1);
    events.push(...finish(game));
    expect(events.filter((e) => e.type === 'hit').length).toBe(HITS.burrow);
    expect(events).toContainEqual({ type: 'wrecked', id: burrow.id, kind: 'burrow' });
    expect(propById(game, burrow.id)).toBeUndefined();
    const rabbits = game.mobs.filter((m) => m.kind === 'rabbit' && m.hx !== undefined && Math.hypot(m.hx - burrow.x, m.hz - burrow.z) < 1.5);
    expect(rabbits.length).toBeGreaterThan(0);
    expect(rabbits.every((m) => m.home === -1)).toBe(true);
    // Back at camp through dusk: nobody refills the burrow, and the homeless rabbits leave the island.
    game.world.player.x = game.spawn.x;
    game.world.player.z = game.spawn.z;
    stepGame(game, { dir: null }, Math.round((partMiddle(0, 'night') - game.world.time) / 0.05));
    expect(game.mobs.some((m) => m.home === burrow.id)).toBe(false);
    for (const r of rabbits) expect(game.mobs).not.toContain(r);
  });

  test('every blow on a 丝团巢 brings its crawlers out cross; torn down it gives silk and stops spawning', () => {
    const game = createGame(SEED);
    stepGame(game, { dir: null }, 1); // homes and creatures come with the first tick
    game.world.time = partMiddle(0, 'day');
    const nest = near(game, 'nest');
    const inside = game.mobs.filter((m) => m.home === nest.id);
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.every((m) => m.hidden)).toBe(true);
    stepGame(game, { dir: null, commands: [{ type: 'interact', id: nest.id }] }, 1);
    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) hit = stepGame(game, { dir: null }, 1).some((e) => e.type === 'hit');
    expect(hit).toBe(true);
    expect(inside.every((m) => !m.hidden && m.angry > 0)).toBe(true);
    // Say she fought them off; then she can finish the job.
    game.mobs = game.mobs.filter((m) => m.home !== nest.id);
    const events = finish(game);
    expect(propById(game, nest.id)).toBeUndefined();
    expect(events).toContainEqual({ type: 'wrecked', id: nest.id, kind: 'nest' });
    expect(countOf(game.inv, 'silk')).toBe(NEST_SILK);
    expect(nest.hits).toBe(HITS.nest);
    // The next dusks top up the other nests, never this one.
    stepGame(game, { dir: null }, 20 * DAY_SECONDS);
    expect(game.mobs.some((m) => m.home === nest.id)).toBe(false);
  });

  test('homeless crawlers calm down, stop guarding the spot, and leave by day once she is away', () => {
    const game = createGame(SEED);
    stepGame(game, { dir: null }, 1);
    game.world.time = partMiddle(0, 'day') - 60;
    const nest = near(game, 'nest');
    const crawlers = game.mobs.filter((m) => m.home === nest.id);
    // Out foraging far off while she pulls their nest down.
    for (const c of crawlers) {
      c.hidden = false;
      c.state = 'wander';
      c.x = c.gx = nest.x + (nest.x > game.world.sizeX / 2 ? -25 : 25);
      c.z = c.gz = nest.z;
    }
    stepGame(game, { dir: null, commands: [{ type: 'interact', id: nest.id }] }, 1);
    finish(game);
    expect(propById(game, nest.id)).toBeUndefined();
    expect(crawlers.every((c) => c.home === -1)).toBe(true);
    // Standing on the old spot by day is no longer a provocation once they have cooled off.
    for (const c of crawlers) c.angry = 0;
    stepGame(game, { dir: null }, 20 * 2);
    expect(crawlers.some((c) => isHostile(c))).toBe(false);
    // Off to camp: they are gone within a few seconds.
    game.world.player.x = game.spawn.x;
    game.world.player.z = game.spawn.z;
    stepGame(game, { dir: null }, 20 * 5);
    for (const c of crawlers) expect(game.mobs).not.toContain(c);
  });
});
