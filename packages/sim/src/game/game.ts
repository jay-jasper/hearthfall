// M2 play: gathering and regrowth, the bag, crafting, tools that wear out, and campfires you
// place and feed. Commands in, events out; the page only draws the state and the events.
// Deterministic: no wall clock, no Math.random; all chance comes from hash().

import { hash } from '@hearthfall/style/rand';
import { ITEMS, type ItemId, type StructureKind } from '../content/items';
import { BENCH_REACH, recipeById } from '../content/recipes';
import {
  addItem,
  bagSize,
  countOf,
  createInventory,
  equipSlot,
  moveSlot,
  removeItem,
  takeOne,
  unequip,
  type Inventory,
} from '../inventory/inventory';
import type { WorldDir } from '../player/intent';
import { PLAYER_RADIUS, WALK_SPEED, moveBy, standable } from '../player/move';
import { TICK } from '../tick';
import { DAY_SECONDS } from '../time';
import { createWorld, columnAt } from '../world/gen';
import { worldHash } from '../world/hash';
import type { Prop, World } from '../world/types';

export type Verb = 'chop' | 'mine' | 'pick' | 'gather' | 'fuel' | 'place';
export type Note =
  | 'needAxe' | 'needPickaxe' | 'bagFull' | 'tooYoung' | 'nothingLeft' | 'cantPlace' | 'needBench'
  | 'missing' | 'later' | 'blocked' | 'noFuel' | 'fireFull' | 'basketFull' | 'bench';

export type GameEvent =
  | { type: 'gain'; item: ItemId; count: number }
  | { type: 'spend'; item: ItemId; count: number }
  | { type: 'hit'; id: number; verb: Verb }
  | { type: 'changed'; id: number }
  | { type: 'added'; id: number }
  | { type: 'removed'; id: number }
  | { type: 'broke'; item: ItemId }
  | { type: 'crafted'; recipe: string; item: ItemId; count: number }
  | { type: 'note'; note: Note };

export type Command =
  | { type: 'interact'; id: number }
  | { type: 'craft'; recipe: string }
  | { type: 'place'; slot: number; x: number; z: number }
  | { type: 'equip'; slot: number }
  | { type: 'unequip'; where: 'hand' | 'body' }
  | { type: 'moveSlot'; from: number; to: number }
  | { type: 'cancel' };

export interface Action {
  verb: Verb;
  /** Prop id, or -1 when placing. */
  target: number;
  /** Placing: the spot and the bag slot it comes from. */
  x?: number;
  z?: number;
  slot?: number;
  /** Seconds into the current swing. */
  t: number;
  /** Seconds of walking without getting closer. */
  stuck: number;
  lastGap: number;
}

export interface Game {
  world: World;
  inv: Inventory;
  action: Action | null;
  nextId: number;
  season: 'warm' | 'frost';
}

export interface GameInput {
  dir: WorldDir | null;
  commands?: readonly Command[];
}

/** Gap between the player's body and the thing being worked. */
export const REACH = 0.55;
export const SWING: Record<Verb, number> = { chop: 0.6, mine: 0.7, pick: 0.5, gather: 0.5, fuel: 0.35, place: 0.4 };
export const HITS = { big: 5, small: 3, rock: 5 } as const;
/** Days, all on the sim clock. */
export const TIMES = { sapling: 1, small: 3, grass: 1, berry: 2, twigs: 1, loose: 1, stump: 2 } as const;
export const FIRE = {
  campfire: { max: 240, start: 120 },
  firepit: { max: 360, start: 150 },
} as const;
/** Footprint of what can be placed. */
export const PLACE_RADIUS: Record<StructureKind | 'sapling', number> = { campfire: 0.5, firepit: 0.55, bench: 0.45, sapling: 0.15 };
const TREE_RADIUS = 0.38;
const LOOSE: readonly ItemId[] = ['flint', 'stone', 'flint'];
const FUEL_ORDER: readonly ItemId[] = ['log', 'board', 'twig', 'pinecone', 'grass'];
const STUCK_LIMIT = 3;

export function createGame(seed: number, size?: number): Game {
  const world = createWorld(seed, size);
  const nextId = world.props.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  return { world, inv: createInventory(), action: null, nextId, season: 'warm' };
}

export function propById(game: Game, id: number): Prop | undefined {
  // Props stay sorted by id (generation order, then appends), so a binary search finds one.
  const props = game.world.props;
  let lo = 0;
  let hi = props.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = props[mid]!;
    if (p.id === id) return p;
    if (p.id < id) lo = mid + 1;
    else hi = mid - 1;
  }
  return props.find((p) => p.id === id);
}

const has = (game: Game, tool: 'axe' | 'pickaxe'): boolean =>
  (game.inv.hand && ITEMS[game.inv.hand.item].tool === tool) || countOf(game.inv, tool) > 0;

/** What clicking a prop would do right now, or why it would not. The page shows this as a hint. */
export function verbFor(game: Game, prop: Prop): Verb | Note {
  switch (prop.kind) {
    case 'tree':
      if (prop.stage === 'sapling') return 'tooYoung';
      if (has(game, 'axe')) return 'chop';
      if (!prop.stage && !prop.picked) return 'gather';
      return 'needAxe';
    case 'rock':
      if (has(game, 'pickaxe')) return 'mine';
      if ((prop.loose ?? 3) > 0) return 'gather';
      return 'needPickaxe';
    case 'grass':
    case 'berry':
      return prop.picked ? 'nothingLeft' : 'pick';
    case 'stump':
      return 'nothingLeft';
    case 'campfire':
    case 'firepit':
      return 'fuel';
    case 'bench':
      return 'bench';
  }
}

/** What a finished job hands over, before any of it is taken. */
export function yieldOf(game: Game, prop: Prop, verb: Verb): [ItemId, number][] {
  if (verb === 'chop') {
    if (prop.stage === 'small') return [['log', 1]];
    return [['log', 2], ['pinecone', 1 + (hash(game.world.seed, prop.id, 'cone') % 3 === 0 ? 1 : 0)]];
  }
  if (verb === 'mine') return [['stone', 3], ['flint', 1]];
  if (verb === 'gather') {
    if (prop.kind === 'tree') return [['twig', 2]];
    return [[LOOSE[3 - (prop.loose ?? 3)] ?? 'flint', 1]];
  }
  if (verb === 'pick') return prop.kind === 'berry' ? [['berry', 3]] : [['grass', 2]];
  return [];
}

function fits(inv: Inventory, items: readonly [ItemId, number][]): boolean {
  // Conservative: different items do not share slots, so check them one after another on a copy.
  const copy: Inventory = { slots: inv.slots.map((s) => (s ? { ...s } : null)), hand: inv.hand, body: inv.body };
  for (const [item, n] of items) if (addItem(copy, item, n) > 0) return false;
  return true;
}

export function canPlace(game: Game, kind: StructureKind | 'sapling', x: number, z: number): boolean {
  const world = game.world;
  const r = PLACE_RADIUS[kind];
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const sx = k === 8 ? x : x + Math.cos(a) * r;
    const sz = k === 8 ? z : z + Math.sin(a) * r;
    const i = columnAt(world, sx, sz);
    if (i < 0 || world.water[i]) return false;
  }
  for (const p of world.props) {
    const min = r + Math.max(p.radius, p.kind === 'grass' ? 0.2 : 0.15) + 0.05;
    if (Math.abs(p.x - x) > min || Math.abs(p.z - z) > min) continue;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < min * min) return false;
  }
  const pr = r + PLAYER_RADIUS;
  return (world.player.x - x) ** 2 + (world.player.z - z) ** 2 >= pr * pr;
}

export function benchNear(game: Game): boolean {
  const { x, z } = game.world.player;
  return game.world.props.some((p) => p.kind === 'bench' && Math.hypot(p.x - x, p.z - z) <= BENCH_REACH + p.radius);
}

/** Why a recipe can't be made now, or null when it can. */
export function craftBlock(game: Game, id: string): Note | null {
  const recipe = recipeById(id);
  if (!recipe) return 'missing';
  if (recipe.later) return 'later';
  if (recipe.station === 'bench' && !benchNear(game)) return 'needBench';
  for (const [item, n] of recipe.inputs) if (countOf(game.inv, item) < n) return 'missing';
  return null;
}

/** A light the page draws and, from M3, the night mist respects. */
export interface Light {
  x: number;
  z: number;
  radius: number;
  /** Prop id, or -1 for the torch in 小灯's hand. */
  id: number;
}

export function lightRadius(prop: Prop): number {
  const fuel = prop.fuel ?? 0;
  if (fuel <= 0) return 0;
  return 2 + 5 * Math.min(1, fuel / 120);
}

export function lights(game: Game): Light[] {
  const out: Light[] = [];
  for (const p of game.world.props) {
    if ((p.kind === 'campfire' || p.kind === 'firepit') && (p.fuel ?? 0) > 0) out.push({ x: p.x, z: p.z, radius: lightRadius(p), id: p.id });
  }
  const hand = game.inv.hand;
  if (hand && ITEMS[hand.item].light) out.push({ x: game.world.player.x, z: game.world.player.z, radius: ITEMS[hand.item].light!, id: -1 });
  return out;
}

/** Runs `ticks` logic ticks. Commands apply first (crafting works even on a frame with no tick). */
export function stepGame(game: Game, input: GameInput, ticks = 1): GameEvent[] {
  const events: GameEvent[] = [];
  for (const command of input.commands ?? []) apply(game, command, events);
  for (let i = 0; i < ticks; i++) tick(game, input.dir, events);
  return events;
}

function apply(game: Game, c: Command, events: GameEvent[]): void {
  const inv = game.inv;
  switch (c.type) {
    case 'cancel':
      game.action = null;
      return;
    case 'equip':
      equipSlot(inv, c.slot);
      return;
    case 'unequip':
      if (!unequip(inv, c.where)) events.push({ type: 'note', note: inv[c.where]?.item === 'basket' ? 'basketFull' : 'bagFull' });
      return;
    case 'moveSlot':
      moveSlot(inv, c.from, c.to);
      return;
    case 'craft': {
      const block = craftBlock(game, c.recipe);
      if (block) {
        events.push({ type: 'note', note: block });
        return;
      }
      const recipe = recipeById(c.recipe)!;
      for (const [item, n] of recipe.inputs) removeItem(inv, item, n);
      const left = addItem(inv, recipe.output, recipe.count);
      if (left > 0) {
        // Roll back: take out what went in, give the inputs back (they fit: they just left).
        removeItem(inv, recipe.output, recipe.count - left);
        for (const [item, n] of recipe.inputs) addItem(inv, item, n);
        events.push({ type: 'note', note: 'bagFull' });
        return;
      }
      events.push({ type: 'crafted', recipe: recipe.id, item: recipe.output, count: recipe.count });
      return;
    }
    case 'place': {
      const s = inv.slots[c.slot];
      const kind = s && c.slot < bagSize(inv) ? ITEMS[s.item].place : undefined;
      if (!kind || !canPlace(game, kind, c.x, c.z)) {
        events.push({ type: 'note', note: 'cantPlace' });
        return;
      }
      game.action = { verb: 'place', target: -1, x: c.x, z: c.z, slot: c.slot, t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'interact': {
      const prop = propById(game, c.id);
      if (!prop) return;
      const verb = verbFor(game, prop);
      if (verb === 'chop' || verb === 'mine' || verb === 'pick' || verb === 'gather') {
        if (!fits(inv, yieldOf(game, prop, verb))) {
          events.push({ type: 'note', note: 'bagFull' });
          return;
        }
        if (verb === 'chop' || verb === 'mine') ready(game, verb === 'chop' ? 'axe' : 'pickaxe');
      } else if (verb === 'fuel') {
        if (!FUEL_ORDER.some((item) => countOf(inv, item) > 0)) {
          events.push({ type: 'note', note: 'noFuel' });
          return;
        }
      } else {
        events.push({ type: 'note', note: verb as Note });
        return;
      }
      game.action = { verb, target: prop.id, t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
  }
}

/** Puts the right tool in hand from the bag. True when it is there. */
function ready(game: Game, tool: 'axe' | 'pickaxe'): boolean {
  const inv = game.inv;
  if (inv.hand && ITEMS[inv.hand.item].tool === tool) return true;
  for (let i = 0; i < bagSize(inv); i++) {
    const s = inv.slots[i];
    if (s && ITEMS[s.item].tool === tool) return equipSlot(inv, i);
  }
  return false;
}

function tick(game: Game, dir: WorldDir | null, events: GameEvent[]): void {
  const world = game.world;
  world.time += TICK;
  if (dir) {
    game.action = null;
    moveBy(world, dir.x * WALK_SPEED * TICK, 0);
    moveBy(world, 0, dir.z * WALK_SPEED * TICK);
    world.player.yaw = Math.atan2(dir.x, dir.z);
  } else if (game.action) {
    work(game, game.action, events);
  }
  grow(game, events);
  burn(game, events);
}

function work(game: Game, action: Action, events: GameEvent[]): void {
  const world = game.world;
  const p = world.player;
  let tx: number;
  let tz: number;
  let gap: number;
  let prop: Prop | undefined;
  if (action.verb === 'place') {
    tx = action.x!;
    tz = action.z!;
    const s = game.inv.slots[action.slot!];
    const kind = s ? ITEMS[s.item].place : undefined;
    if (!kind) {
      game.action = null;
      return;
    }
    gap = Math.hypot(tx - p.x, tz - p.z) - PLACE_RADIUS[kind] - PLAYER_RADIUS - 0.6;
  } else {
    prop = propById(game, action.target);
    if (!prop) {
      game.action = null;
      return;
    }
    tx = prop.x;
    tz = prop.z;
    gap = Math.hypot(tx - p.x, tz - p.z) - prop.radius - PLAYER_RADIUS;
  }
  const dx = tx - p.x;
  const dz = tz - p.z;
  const len = Math.hypot(dx, dz) || 1;
  if (gap > REACH) {
    // Straight at it; when that stops getting closer, swing out to one side and then the other to
    // slip round whatever is in the way (a trunk, a rock). No path search: the island is open.
    const side = action.stuck > 0.25 ? (Math.floor((action.stuck - 0.25) / 0.6) % 2 === 0 ? 1 : -1) * 1.15 : 0;
    const ca = Math.cos(side);
    const sa = Math.sin(side);
    const ux = (dx / len) * ca - (dz / len) * sa;
    const uz = (dx / len) * sa + (dz / len) * ca;
    moveBy(world, ux * WALK_SPEED * TICK, 0);
    moveBy(world, 0, uz * WALK_SPEED * TICK);
    p.yaw = Math.atan2(ux, uz);
    if (gap > action.lastGap - WALK_SPEED * TICK * 0.25) action.stuck += TICK;
    else action.stuck = 0;
    action.lastGap = Math.min(action.lastGap, gap);
    if (action.stuck >= STUCK_LIMIT) {
      events.push({ type: 'note', note: 'blocked' });
      game.action = null;
    }
    return;
  }
  p.yaw = Math.atan2(dx / len, dz / len);
  action.t += TICK;
  if (action.t + 1e-9 < SWING[action.verb]) return;
  action.t = 0;
  if (action.verb === 'place') place(game, action, events);
  else swing(game, action, prop!, events);
}

function swing(game: Game, action: Action, prop: Prop, events: GameEvent[]): void {
  const inv = game.inv;
  const verb = action.verb;
  if (verb === 'fuel') {
    feed(game, prop, events);
    game.action = null;
    return;
  }
  if (verb === 'chop' || verb === 'mine') {
    const tool = verb === 'chop' ? 'axe' : 'pickaxe';
    if (!ready(game, tool)) {
      events.push({ type: 'note', note: tool === 'axe' ? 'needAxe' : 'needPickaxe' });
      game.action = null;
      return;
    }
    events.push({ type: 'hit', id: prop.id, verb });
    const hand = inv.hand!;
    hand.durability = (hand.durability ?? 1) - 1;
    if (hand.durability <= 0) {
      inv.hand = null;
      events.push({ type: 'broke', item: hand.item });
    }
    prop.hits = (prop.hits ?? 0) + 1;
    const need = verb === 'mine' ? HITS.rock : prop.stage === 'small' ? HITS.small : HITS.big;
    if (prop.hits < need) {
      if (!inv.hand) game.action = has(game, tool) ? game.action : null;
      return;
    }
  } else {
    events.push({ type: 'hit', id: prop.id, verb });
  }
  const items = yieldOf(game, prop, verb);
  if (!fits(inv, items)) {
    events.push({ type: 'note', note: 'bagFull' });
    game.action = null;
    return;
  }
  for (const [item, n] of items) {
    addItem(inv, item, n);
    events.push({ type: 'gain', item, count: n });
  }
  const t = game.world.time;
  if (verb === 'chop') {
    prop.kind = 'stump';
    prop.radius = 0.28;
    delete prop.stage;
    delete prop.hits;
    delete prop.picked;
    prop.next = t + TIMES.stump * DAY_SECONDS;
    events.push({ type: 'changed', id: prop.id });
  } else if (verb === 'mine') {
    remove(game, prop.id);
    events.push({ type: 'removed', id: prop.id });
  } else if (verb === 'gather' && prop.kind === 'rock') {
    prop.loose = (prop.loose ?? 3) - 1;
    prop.next ??= t + TIMES.loose * DAY_SECONDS;
    events.push({ type: 'changed', id: prop.id });
  } else {
    prop.picked = true;
    const days = prop.kind === 'berry' ? TIMES.berry : prop.kind === 'grass' ? TIMES.grass : TIMES.twigs;
    prop.next = t + days * DAY_SECONDS;
    events.push({ type: 'changed', id: prop.id });
  }
  game.action = null;
}

function feed(game: Game, prop: Prop, events: GameEvent[]): void {
  const max = FIRE[prop.kind === 'firepit' ? 'firepit' : 'campfire'].max;
  if ((prop.fuel ?? 0) >= max - 1) {
    events.push({ type: 'note', note: 'fireFull' });
    return;
  }
  const item = FUEL_ORDER.find((i) => countOf(game.inv, i) > 0);
  if (!item) {
    events.push({ type: 'note', note: 'noFuel' });
    return;
  }
  removeItem(game.inv, item, 1);
  prop.fuel = Math.min(max, (prop.fuel ?? 0) + ITEMS[item].fuel!);
  events.push({ type: 'spend', item, count: 1 }, { type: 'changed', id: prop.id });
}

function place(game: Game, action: Action, events: GameEvent[]): void {
  const inv = game.inv;
  const s = inv.slots[action.slot!];
  const kind = s ? ITEMS[s.item].place : undefined;
  if (!s || !kind || !canPlace(game, kind, action.x!, action.z!)) {
    events.push({ type: 'note', note: 'cantPlace' });
    game.action = null;
    return;
  }
  const item = s.item;
  takeOne(inv, action.slot!);
  const id = game.nextId++;
  const t = game.world.time;
  const prop: Prop =
    kind === 'sapling'
      ? { id, kind: 'tree', stage: 'sapling', x: action.x!, z: action.z!, radius: 0, next: t + TIMES.sapling * DAY_SECONDS, species: hash(game.world.seed, id, 'species') % 3 === 0 ? 'broadleaf' : 'pine' }
      : { id, kind, x: action.x!, z: action.z!, radius: PLACE_RADIUS[kind] * 0.9, ...(kind === 'bench' ? {} : { fuel: FIRE[kind].start }) };
  if (item === 'pinecone') prop.species = 'pine';
  game.world.props.push(prop);
  events.push({ type: 'spend', item, count: 1 }, { type: 'added', id });
  game.action = null;
}

function remove(game: Game, id: number): void {
  const i = game.world.props.findIndex((p) => p.id === id);
  if (i >= 0) game.world.props.splice(i, 1);
}

function grow(game: Game, events: GameEvent[]): void {
  const world = game.world;
  const t = world.time;
  const gone: number[] = [];
  for (const prop of world.props) {
    if (prop.next === undefined || prop.next > t) continue;
    switch (prop.kind) {
      case 'grass':
        prop.picked = false;
        delete prop.next;
        break;
      case 'berry':
        if (game.season === 'frost') {
          prop.next = t + DAY_SECONDS;
          continue;
        }
        prop.picked = false;
        delete prop.next;
        break;
      case 'rock': {
        const loose = Math.min(3, (prop.loose ?? 3) + 1);
        prop.loose = loose;
        if (loose < 3) prop.next = t + TIMES.loose * DAY_SECONDS;
        else delete prop.next;
        break;
      }
      case 'tree': {
        if (prop.stage === 'sapling' || prop.stage === 'small') {
          // If 小灯 stands in the way it still grows; she can step out of it (see hitsProp).
          if (prop.stage === 'sapling') {
            prop.stage = 'small';
            prop.radius = 0.3;
            prop.next = t + TIMES.small * DAY_SECONDS;
          } else {
            delete prop.stage;
            prop.radius = TREE_RADIUS;
            delete prop.next;
          }
        } else {
          prop.picked = false;
          delete prop.next;
        }
        break;
      }
      case 'stump':
        gone.push(prop.id);
        continue;
      default:
        delete prop.next;
    }
    events.push({ type: 'changed', id: prop.id });
  }
  for (const id of gone) {
    remove(game, id);
    events.push({ type: 'removed', id });
  }
}

function burn(game: Game, events: GameEvent[]): void {
  for (const prop of game.world.props) {
    if ((prop.kind === 'campfire' || prop.kind === 'firepit') && (prop.fuel ?? 0) > 0) {
      prop.fuel! -= TICK;
      if (prop.fuel! <= 0) {
        prop.fuel = 0;
        events.push({ type: 'changed', id: prop.id });
      }
    }
  }
  const hand = game.inv.hand;
  if (hand && ITEMS[hand.item].light) {
    hand.durability = (hand.durability ?? 1) - 1;
    if (hand.durability <= 0) {
      game.inv.hand = null;
      events.push({ type: 'broke', item: hand.item });
    }
  }
}

/** Fingerprint of everything that plays: the world, play state, the bag and the action. */
export function gameHash(game: Game): number {
  let h = worldHash(game.world);
  for (const p of game.world.props) {
    h = hash(h, p.id, p.kind, p.stage ?? '', p.picked ? 1 : 0, p.loose ?? 3, p.hits ?? 0, Math.round((p.next ?? -1) * 20), Math.round((p.fuel ?? 0) * 20));
  }
  const inv = game.inv;
  for (const s of [...inv.slots, inv.hand, inv.body]) h = hash(h, s ? s.item : '-', s ? s.count : 0, s?.durability ?? -1);
  const a = game.action;
  h = hash(h, a ? a.verb : '-', a ? a.target : 0, game.nextId);
  return h >>> 0;
}

/** Re-exported so tests and the page can check a spot without the bag. */
export { standable };
