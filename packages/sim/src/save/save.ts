// M5: saving and loading a game. A save is plain JSON text: an envelope with a format version and
// an FNV-1a checksum of the body. The terrain is not stored (it comes back from the seed); the
// props, the player and every other field of the game are, exactly, so a loaded game ticks on to
// the same state as one that never stopped.
import { ITEMS, type ItemId } from '../content/items';
import { MOBS } from '../game/creatures';
import { createGame, type Game } from '../game/game';
import { DAY_SECONDS } from '../time';
import type { Prop } from '../world/types';

export const SAVE_KIND = 'hearthfall-save';
export const SAVE_VERSION = 2;

/** Upgrades a body from version `v` to `v + 1`. Add one whenever the saved shape changes. */
export type Migration = (body: SaveBody) => SaveBody;
export const MIGRATIONS: Record<number, Migration> = {
  // 1 → 2 (M6): the neighbour and her move-in date join the game; chests carry a `store`, and chests
  // and huts a `turn` (a v1 save has neither, so the props need nothing).
  1: (body) => ({ ...body, game: { ...body.game, villager: body.game.villager ?? null, moveIn: body.game.moveIn ?? null } }),
};

export interface SaveBody {
  seed: number;
  size: number;
  time: number;
  player: { x: number; z: number; yaw: number };
  props: Prop[];
  /** Every Game field but `world`. */
  game: Record<string, unknown>;
  [extra: string]: unknown;
}

export interface SaveEnvelope {
  kind: typeof SAVE_KIND;
  v: number;
  /** FNV-1a of the body's JSON text. */
  check: number;
  /** For the start card: which day, without parsing the body. */
  day: number;
  body: SaveBody;
}

export type LoadFailure = 'parse' | 'kind' | 'version' | 'check' | 'shape';
export type LoadResult = { ok: true; game: Game; migrated: boolean } | { ok: false; reason: LoadFailure; detail?: string };

/** JSON has no Infinity (an action's first `lastGap`) or NaN: they ride as small tagged objects. */
const replacer = (_key: string, value: unknown): unknown =>
  typeof value === 'number' && !Number.isFinite(value) ? { $num: String(value) } : value;
const reviver = (_key: string, value: unknown): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && typeof (value as { $num?: unknown }).$num === 'string'
    ? Number((value as { $num: string }).$num)
    : value;

/** 32-bit FNV-1a over UTF-16 code units. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function saveGame(game: Game): string {
  const { world, ...rest } = game;
  const body: SaveBody = {
    seed: world.seed,
    size: world.sizeX,
    time: world.time,
    player: { ...world.player },
    props: world.props,
    game: rest as unknown as Record<string, unknown>,
  };
  const text = JSON.stringify(body, replacer);
  // The body goes back in as parsed text, so the checksum covers exactly what lands on disk.
  return `{"kind":"${SAVE_KIND}","v":${SAVE_VERSION},"check":${fnv1a(text)},"day":${Math.floor(world.time / DAY_SECONDS) + 1},"body":${text}}`;
}

/** The envelope's day and version, cheaply, for the start card (null if it is not a save). */
export function peekSave(text: string): { v: number; day: number } | null {
  try {
    const env = JSON.parse(text) as Partial<SaveEnvelope>;
    if (env.kind !== SAVE_KIND || typeof env.v !== 'number') return null;
    return { v: env.v, day: typeof env.day === 'number' ? env.day : 1 };
  } catch {
    return null;
  }
}

/** Kind, version and checksum only: whether the text is a whole save (no world is built). */
export function verifySave(text: string, version = SAVE_VERSION): boolean {
  try {
    const raw = JSON.parse(text) as SaveEnvelope;
    return !!raw && raw.kind === SAVE_KIND && typeof raw.v === 'number' && raw.v >= 1 && raw.v <= version && fnv1a(JSON.stringify(raw.body)) === raw.check;
  } catch {
    return false;
  }
}

export function loadGame(text: string, opts: { version?: number; migrations?: Record<number, Migration> } = {}): LoadResult {
  const version = opts.version ?? SAVE_VERSION;
  const migrations = opts.migrations ?? MIGRATIONS;
  let raw: SaveEnvelope;
  try {
    raw = JSON.parse(text) as SaveEnvelope;
  } catch (e) {
    return { ok: false, reason: 'parse', detail: String(e) };
  }
  if (!raw || typeof raw !== 'object' || raw.kind !== SAVE_KIND) return { ok: false, reason: 'kind' };
  if (typeof raw.v !== 'number' || raw.v < 1 || raw.v > version) return { ok: false, reason: 'version', detail: String(raw.v) };
  if (fnv1a(JSON.stringify(raw.body)) !== raw.check) return { ok: false, reason: 'check' };
  let body = (JSON.parse(text, reviver) as SaveEnvelope).body;
  let v = raw.v;
  try {
    while (v < version) {
      const step = migrations[v];
      if (!step) return { ok: false, reason: 'version', detail: `no migration from ${v}` };
      body = step(body);
      v++;
    }
  } catch (e) {
    return { ok: false, reason: 'shape', detail: `migration ${v}: ${String(e)}` };
  }
  const bad = checkShape(body);
  if (bad) return { ok: false, reason: 'shape', detail: bad };
  const g = body.game as unknown as Omit<Game, 'world'>;
  const game = createGame(body.seed, body.size, g.options);
  const world = game.world;
  world.props = body.props;
  world.player = { x: body.player.x, z: body.player.z, yaw: body.player.yaw };
  world.time = body.time;
  // Fields a newer build added keep their fresh-game defaults; the rest come from the save.
  for (const key of Object.keys(g) as (keyof typeof g)[]) {
    if (key in game) (game as unknown as Record<string, unknown>)[key] = g[key];
  }
  return { ok: true, game, migrated: v !== raw.v };
}

const num = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const isItem = (v: unknown): v is ItemId => typeof v === 'string' && v in ITEMS;
const stackOk = (s: unknown): boolean =>
  s === null || (typeof s === 'object' && isItem((s as { item?: unknown }).item) && num((s as { count?: unknown }).count));

/** A short reason the body cannot be a game, or null when it looks whole. */
function checkShape(body: SaveBody): string | null {
  if (!body || typeof body !== 'object') return 'body';
  if (!num(body.seed) || !num(body.size) || body.size < 16 || body.size > 1024 || !num(body.time) || body.time < 0) return 'header';
  if (!body.player || !num(body.player.x) || !num(body.player.z) || !num(body.player.yaw)) return 'player';
  if (!Array.isArray(body.props)) return 'props';
  let last = -Infinity;
  for (const p of body.props) {
    if (!p || !num(p.id) || typeof p.kind !== 'string' || !num(p.x) || !num(p.z) || p.id <= last) return `prop ${p?.id}`;
    last = p.id;
  }
  const g = body.game as Partial<Game>;
  if (!g || typeof g !== 'object') return 'game';
  const inv = g.inv;
  if (!inv || !Array.isArray(inv.slots) || !inv.slots.every(stackOk) || !stackOk(inv.hand ?? null) || !stackOk(inv.body ?? null)) return 'inventory';
  const v = g.vitals;
  if (!v || !num(v.hunger) || !num(v.health) || !num(v.mood)) return 'vitals';
  if (!num(g.nextId) || (g.nextId ?? 0) <= last) return 'nextId';
  if (!Array.isArray(g.mobs) || !g.mobs.every((m) => m && num(m.id) && m.kind in MOBS && num(m.x) && num(m.z) && num(m.hp))) return 'mobs';
  if (g.sleep && !isItem(g.sleep.bed)) return 'sleep';
  for (const p of body.props) {
    if (p.store !== undefined && (!Array.isArray(p.store) || !p.store.every(stackOk))) return `chest ${p.id}`;
  }
  const nb = g.villager;
  if (nb !== null && nb !== undefined && (typeof nb !== 'object' || !num(nb.id) || !num(nb.x) || !num(nb.z) || !num(nb.friend) || !num(nb.hut) || typeof nb.state !== 'string')) return 'villager';
  if (!('villager' in g) || !('moveIn' in g)) return 'villager';
  return null;
}
