// M6: save, refresh, continue. A tiny in-memory IndexedDB stands in for the browser's, and it outlives
// the module (a page refresh re-imports store.ts but finds the same database).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  DAY_SECONDS, addItem, createGame, gameHash, loadGame, partMiddle, placeBlock, saveGame, snapSpot, stepGame,
  type Command, type Game,
} from '@hearthfall/sim';

type Req<T> = { result: T; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null; onupgradeneeded?: (() => void) | null };
const later = <T>(value: () => T): Req<T> => {
  const req: Req<T> = { result: undefined as T, error: null, onsuccess: null, onerror: null };
  queueMicrotask(() => {
    req.result = value();
    req.onsuccess?.();
  });
  return req;
};

/** Just enough of IndexedDB for store.ts: one database, object stores of structured-cloned values. */
function fakeIndexedDB(): { indexedDB: unknown; data: Map<string, Map<string, unknown>> } {
  const data = new Map<string, Map<string, unknown>>();
  const store = (name: string) => ({
    get: (key: string) => later(() => structuredClone(data.get(name)!.get(key))),
    put: (value: unknown, key: string) => later(() => void data.get(name)!.set(key, structuredClone(value))),
    clear: () => later(() => void data.get(name)!.clear()),
  });
  const db = {
    createObjectStore: (name: string) => data.set(name, new Map()),
    transaction: (name: string) => ({ objectStore: () => store(name) }),
  };
  let made = false;
  const indexedDB = {
    open: () => {
      const req: Req<typeof db> = { result: db, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => {
        if (!made) {
          made = true;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { indexedDB, data };
}

const run = (game: Game, command: Command): void => {
  stepGame(game, { dir: null, commands: [command] }, 1);
  for (let i = 0; i < 1200 && game.action; i++) stepGame(game, { dir: null }, 1);
};

/** Day 3: a hut, a chest with things in it, and a run of fence, then on to the next dawn so 栗子 has moved in. */
function settledGame(): Game {
  const game = createGame(0x5eed);
  stepGame(game, { dir: null }, 1);
  game.world.time = partMiddle(2, 'day') - 100;
  const p = game.world.player;
  const put = (kind: 'hut' | 'chest' | 'fence', dx: number, dz: number, stand: number): void => {
    for (let ring = 0; ring < 40; ring++) {
      for (let k = 0; k < Math.max(1, ring * 8); k++) {
        const a = (k / Math.max(1, ring * 8)) * Math.PI * 2;
        const at = snapSpot(kind, game.spawn.x + dx + Math.cos(a) * ring, game.spawn.z + dz + Math.sin(a) * ring);
        p.x = at.x;
        p.z = at.z + stand;
        if (placeBlock(game, kind, at.x, at.z) !== null) continue;
        addItem(game.inv, kind, 1);
        run(game, { type: 'place', slot: game.inv.slots.findIndex((s) => s?.item === kind), x: at.x, z: at.z });
        return;
      }
    }
    throw new Error(`no room for ${kind}`);
  };
  put('hut', 0, 0, 2.3);
  put('chest', 3, 0, 1);
  put('fence', -3, 3, 1);
  put('fence', -2.5, 3, 1);
  const chest = game.world.props.find((q) => q.kind === 'chest')!;
  addItem(game.inv, 'log', 5);
  p.x = chest.x;
  p.z = chest.z + 0.8;
  run(game, { type: 'store', id: chest.id, slot: game.inv.slots.findIndex((s) => s?.item === 'log') });
  for (let i = 0; i < 1.2 * DAY_SECONDS * 20 && !game.villager; i++) stepGame(game, { dir: null }, 1);
  return game;
}

describe('M6 save → refresh → continue (apps/game store)', () => {
  let fake: ReturnType<typeof fakeIndexedDB>;
  beforeEach(() => {
    fake = fakeIndexedDB();
    vi.stubGlobal('indexedDB', fake.indexedDB);
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('a saved village comes back the same after a refresh, gzipped', async () => {
    const game = settledGame();
    expect(game.villager?.name).toBe('栗子');
    expect(game.world.props.find((q) => q.kind === 'chest')?.store?.some((s) => s?.item === 'log')).toBe(true);
    const text = saveGame(game);
    const before = gameHash(game);

    const first = await import('./store');
    expect(await first.peekSlot()).toBeNull();
    const size = await first.writeSave(text);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(text.length); // CompressionStream is there in Node: it went in gzipped
    expect(fake.data.get('saves')!.get('slot')).toHaveProperty('gz');

    // The refresh: a fresh store.ts, the same database.
    vi.resetModules();
    const second = await import('./store');
    // She moved in at the dawn closing sim day index 2: the start card still says 第3天.
    expect(await second.peekSlot()).toEqual({ day: 3 });
    const found = await second.readSave();
    expect(found?.from).toBe('slot');
    const back = loadGame(found!.text);
    if (!back.ok) throw new Error(back.reason);
    expect(back.migrated).toBe(false);
    expect(gameHash(back.game)).toBe(before);

    // And both keep going in step.
    for (let i = 0; i < 20 * 60; i++) {
      stepGame(game, { dir: null }, 1);
      stepGame(back.game, { dir: null }, 1);
    }
    expect(gameHash(back.game)).toBe(gameHash(game));
  });

  test('a damaged slot falls back to the backup; a finished run clears both', async () => {
    const game = settledGame();
    const older = saveGame(game);
    for (let i = 0; i < 20 * 30; i++) stepGame(game, { dir: null }, 1);
    const newer = saveGame(game);
    const store = await import('./store');
    await store.writeSave(older);
    await store.writeSave(newer); // the older one becomes the backup
    expect((await store.readSave())?.text).toBe(newer);
    // Damage the slot as a torn write would.
    fake.data.get('saves')!.set('slot', { text: newer.slice(0, newer.length / 2), day: 3 });
    const found = await store.readSave();
    expect(found?.from).toBe('backup');
    expect(found?.text).toBe(older);
    await store.clearSaves();
    expect(await store.peekSlot()).toBeNull();
    expect(await store.readSave()).toBeNull();
  });

  test('no IndexedDB (Safari on a file:// page, private windows): the save goes to localStorage', async () => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('no IndexedDB here'); } });
    const ls = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => ls.get(k) ?? null,
      setItem: (k: string, v: string) => void ls.set(k, v),
      removeItem: (k: string) => void ls.delete(k),
    });
    const game = settledGame();
    const text = saveGame(game);
    const store = await import('./store');
    expect(await store.peekSlot()).toBeNull();
    expect(await store.writeSave(text)).toBeLessThan(text.length);
    expect(ls.has('hearthfall:slot')).toBe(true);
    expect(await store.peekSlot()).toEqual({ day: 3 });
    expect((await store.readSave())?.text).toBe(text);
    await store.clearSaves();
    expect(await store.readSave()).toBeNull();
  });
});
