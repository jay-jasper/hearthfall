import { describe, expect, test } from 'vitest';
import { addItem } from '../inventory/inventory';
import { createGame, gameHash, stepGame, type Command, type Game } from '../game/game';
import { TICK } from '../tick';
import { DAY_SECONDS, partMiddle } from '../time';
import type { WorldDir } from '../player/intent';
import { SAVE_VERSION, fnv1a, loadGame, peekSave, saveGame, verifySave } from './save';

const SEED = 0x5eed;
const DIRS: WorldDir[] = [
  { x: 1, z: 0 }, { x: 0.7071, z: 0.7071 }, { x: 0, z: 1 }, null as unknown as WorldDir, { x: -1, z: 0 }, { x: 0, z: -1 },
];

/** A fixed, busy script of play: wander, work whatever is nearest, eat, fight back. Same tick, same input. */
function play(game: Game, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    const n = Math.round(game.world.time / TICK);
    const commands: Command[] = [];
    let dir: WorldDir | null = null;
    const phase = n % 400;
    if (phase < 120) dir = DIRS[Math.floor(n / 400) % DIRS.length] ?? null;
    else if (phase === 130) {
      const { x, z } = game.world.player;
      let best = -1;
      let d = 64;
      for (const p of game.world.props) {
        const dd = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (dd < d && (p.kind === 'tree' || p.kind === 'grass' || p.kind === 'rock' || p.kind === 'berry')) {
          d = dd;
          best = p.id;
        }
      }
      if (best >= 0) commands.push({ type: 'interact', id: best });
    } else if (phase === 300 && game.mobs.length) {
      commands.push({ type: 'attack', id: game.mobs[n % game.mobs.length]!.id });
    } else if (phase === 390) commands.push({ type: 'eat', slot: 0 });
    stepGame(game, { dir, commands }, 1);
  }
}

function fresh(): Game {
  const game = createGame(SEED);
  addItem(game.inv, 'axe', 1);
  addItem(game.inv, 'pickaxe', 1);
  addItem(game.inv, 'spear', 1);
  addItem(game.inv, 'berry', 6);
  addItem(game.inv, 'mat', 1);
  addItem(game.inv, 'campfire', 1);
  return game;
}

const reload = (game: Game): Game => {
  const r = loadGame(saveGame(game));
  if (!r.ok) throw new Error(`load failed: ${r.reason} ${r.detail ?? ''}`);
  return r.game;
};

describe('M5 save and load', () => {
  test('save → load → N ticks lands on the same state as N ticks straight through', () => {
    const a = fresh();
    play(a, 20 * 200);
    const b = reload(a);
    expect(gameHash(b)).toBe(gameHash(a));
    expect(saveGame(b)).toBe(saveGame(a));
    const N = 20 * 400;
    play(a, N);
    play(b, N);
    expect(a.mobs.length).toBeGreaterThan(0);
    expect(gameHash(b)).toBe(gameHash(a));
    expect(saveGame(b)).toBe(saveGame(a));
  });

  test('saving mid-swing, mid-sleep, at night with creatures about, and again and again', () => {
    const a = fresh();
    a.world.time = partMiddle(1, 'night') - 20;
    play(a, 40);
    // Mid-walk-to-work: the action's first gap is Infinity, which JSON alone cannot hold.
    const tree = a.world.props.find((p) => p.kind === 'tree' && Math.hypot(p.x - a.world.player.x, p.z - a.world.player.z) < 12)!;
    stepGame(a, { dir: null, commands: [{ type: 'interact', id: tree.id }] }, 1);
    expect(a.action).not.toBeNull();
    let b = reload(a);
    expect(b.action).toEqual(a.action);
    // Chain saves: each reload is a game in its own right.
    for (let k = 0; k < 5; k++) {
      play(a, 200);
      play(b, 200);
      b = reload(b);
    }
    expect(saveGame(b)).toBe(saveGame(a));
    expect(peekSave(saveGame(a))).toEqual({ v: SAVE_VERSION, day: Math.floor(a.world.time / DAY_SECONDS) + 1 });
  });

  test('a sleeping game saves and wakes up the same', () => {
    const a = createGame(SEED);
    addItem(a.inv, 'mat', 1);
    addItem(a.inv, 'campfire', 1);
    a.world.time = partMiddle(0, 'dusk');
    const { x, z } = a.world.player;
    stepGame(a, { dir: null, commands: [{ type: 'place', slot: 1, x: x + 1, z }] }, 20 * 3);
    stepGame(a, { dir: null, commands: [{ type: 'sleep' }] }, 1);
    expect(a.sleep).not.toBeNull();
    const b = reload(a);
    expect(b.sleep).toEqual(a.sleep);
    stepGame(a, { dir: null }, 20 * 60);
    stepGame(b, { dir: null }, 20 * 60);
    expect(saveGame(b)).toBe(saveGame(a));
  });

  test('snares, caught rabbits and torn-down homes carry through a save', () => {
    const a = createGame(SEED);
    stepGame(a, { dir: null }, 1);
    a.world.time = partMiddle(0, 'day');
    const burrow = a.world.props.find((p) => p.kind === 'burrow')!;
    const rabbit = a.mobs.find((m) => m.home === burrow.id)!;
    addItem(a.inv, 'trap', 1);
    a.world.player.x = rabbit.hx + 1.2;
    a.world.player.z = rabbit.hz;
    stepGame(a, { dir: null, commands: [{ type: 'place', slot: 0, x: rabbit.hx, z: rabbit.hz }] }, 20 * 3);
    expect(a.world.props.some((p) => p.kind === 'trap')).toBe(true);
    // Tear down another burrow, then walk off home and let the day run.
    const other = a.world.props.find((p) => p.kind === 'burrow' && p.id !== burrow.id)!;
    a.world.player.x = other.x + 0.9;
    a.world.player.z = other.z;
    stepGame(a, { dir: null, commands: [{ type: 'interact', id: other.id }] }, 20 * 4);
    expect(a.world.props.some((p) => p.id === other.id)).toBe(false);
    a.world.player.x = a.spawn.x;
    a.world.player.z = a.spawn.z;
    play(a, 20 * 60);
    const b = reload(a);
    play(a, 20 * 300);
    play(b, 20 * 300);
    expect(saveGame(b)).toBe(saveGame(a));
  });

  test('a damaged save is refused with a reason, never thrown', () => {
    const text = saveGame(fresh());
    expect(loadGame(text.slice(0, text.length / 2))).toMatchObject({ ok: false, reason: 'parse' });
    expect(loadGame('{"kind":"other","v":1}')).toMatchObject({ ok: false, reason: 'kind' });
    expect(loadGame('null')).toMatchObject({ ok: false, reason: 'kind' });
    expect(loadGame(text.replace(`"v":${SAVE_VERSION}`, `"v":${SAVE_VERSION + 1}`))).toMatchObject({ ok: false, reason: 'version' });
    // One changed number in the body: the checksum catches it.
    const flipped = text.replace('"hunger":', '"hunger":1');
    expect(loadGame(flipped)).toMatchObject({ ok: false, reason: 'check' });
    expect(verifySave(text)).toBe(true);
    expect(verifySave(flipped)).toBe(false);
    // A body that sums right but is not a game.
    const env = JSON.parse(text);
    env.body.game.inv.slots[0] = { item: 'nonsense', count: 1 };
    const body = JSON.stringify(env.body);
    env.check = fnv1a(body);
    expect(loadGame(JSON.stringify(env))).toMatchObject({ ok: false, reason: 'shape', detail: 'inventory' });
  });

  test('older saves climb the migrations table', () => {
    const text = saveGame(fresh());
    const r = loadGame(text, { version: 3, migrations: { 2: (b) => ({ ...b, game: { ...b.game, deaths: 7 } }) } });
    expect(r.ok && r.migrated && r.game.deaths).toBe(7);
    expect(loadGame(text, { version: 4, migrations: { 2: (b) => b } })).toMatchObject({ ok: false, reason: 'version' });
  });
});
