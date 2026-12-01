// M2 play: gathering and regrowth, the bag, crafting, tools that wear out, and campfires you
// place and feed. M3 adds hunger, health and mood, food that spoils, roasting and the 咕嘟锅,
// the night mist, and the ghost. Commands in, events out; the page only draws state and events.
// Deterministic: no wall clock, no Math.random; all chance comes from hash().

import { hash } from '@hearthfall/style/rand';
import { ITEMS, type ItemId, type StructureKind } from '../content/items';
import { BENCH_REACH, recipeById } from '../content/recipes';
import { COOK_SECONDS, POT_SLOTS, cook, isIngredient } from '../content/food';
import {
  GHOST,
  LOW_MOOD,
  LOW_MOOD_SLOW,
  MIST,
  RATES,
  SLEEP,
  START,
  TIDE,
  VITALS,
  clamp,
  eatEffect,
  inLight,
  spoilPerTick,
  type GameOptions,
  type Vitals,
} from './survive';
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
import { PLAYER_RADIUS, WALK_SPEED, hitsProp, moveBy, standable } from '../player/move';
import { TICK } from '../tick';
import { DAY_SECONDS, partOf } from '../time';
import { createWorld, columnAt } from '../world/gen';
import { worldHash } from '../world/hash';
import { COMBAT, TRAP, duskSpawn, fight, hostileNear, mobById, populate, rouse, stagger, stepMobs, unhome, type Mob, type MobKind } from './creatures';
import { TEMP, WEATHER, falling, seasonOf, skyAt, stepTemp, stepWeather, wornWarmth, type Weather } from './climate';
import { BIOME, type LootStack, type Prop, type World } from '../world/types';
import { BUILD, DISMANTLE, builtProps, emptyStore, fenceLinks, frontOf, putIn, refundOf, snapSpot, turnToward } from './build';
import { hutBuilt, receive, stepVillager, talk, villagerBusy, VILLAGER, type Villager } from './villager';

export type Verb = 'chop' | 'mine' | 'pick' | 'gather' | 'fuel' | 'place' | 'roast' | 'cook' | 'collect' | 'attack' | 'wreck'
  // M6
  | 'dismantle' | 'open' | 'talk' | 'give';
export type Note =
  | 'needAxe' | 'needPickaxe' | 'bagFull' | 'tooYoung' | 'nothingLeft' | 'cantPlace' | 'needBench'
  | 'missing' | 'later' | 'blocked' | 'noFuel' | 'fireFull' | 'basketFull' | 'bench'
  // M3
  | 'pot' | 'potBusy' | 'noFire' | 'notFood' | 'notRoastable' | 'needFour' | 'notIngredient'
  | 'mistWarn' | 'mistPushed' | 'ghost' | 'over' | 'stale'
  // M4
  | 'burrow' | 'nest' | 'noTarget' | 'frost' | 'freezing'
  // M5: sleep
  | 'sleepDay' | 'needMat' | 'needFire' | 'tooScary' | 'wokeMorning' | 'wokeFire' | 'wokeCold' | 'wokeHungry' | 'wokeHurt'
  // M6: building, the chest, the hut and the neighbour
  | 'nearHome' | 'oneHut' | 'cantDismantle' | 'hutLived' | 'tooFar' | 'chestFull' | 'fence' | 'hut'
  | 'noVillager' | 'villagerHome' | 'givenToday' | 'cantGive';

export type GameEvent =
  | { type: 'gain'; item: ItemId; count: number }
  | { type: 'spend'; item: ItemId; count: number }
  | { type: 'hit'; id: number; verb: Verb }
  | { type: 'changed'; id: number }
  | { type: 'added'; id: number }
  | { type: 'removed'; id: number }
  | { type: 'broke'; item: ItemId }
  | { type: 'crafted'; recipe: string; item: ItemId; count: number }
  | { type: 'note'; note: Note }
  | { type: 'ate'; item: ItemId; effect: Vitals }
  | { type: 'roasted'; from: ItemId; to: ItemId }
  | { type: 'cooking'; id: number; dish: ItemId }
  | { type: 'spoiled'; item: ItemId; count: number }
  | { type: 'mist'; stage: 'warn' | 'pushed' | 'clear' }
  | { type: 'died'; permanent: boolean }
  | { type: 'revived' }
  // M4: her blow landed (on a creature), a creature's blow landed on her or missed, one fell.
  | { type: 'struck'; id: number; damage: number }
  | { type: 'hurt'; amount: number; from: number }
  | { type: 'missed'; id: number }
  | { type: 'slain'; id: number; kind: MobKind }
  | { type: 'season'; season: 'warm' | 'frost' }
  // M5: she lay down on her bedroll, or woke up; a 草绳套 caught something.
  | { type: 'sleep'; asleep: boolean }
  | { type: 'snared'; id: number; trap: number; kind: MobKind }
  | { type: 'wrecked'; id: number; kind: 'burrow' | 'nest' }
  // M6: a structure came down (what came back is in 'gain'), she opened a chest, and the neighbour.
  | { type: 'dismantled'; id: number; kind: Prop['kind'] }
  | { type: 'opened'; id: number }
  | { type: 'villager'; what: 'arrived' | 'settled' | 'out' | 'home' }
  | { type: 'villager'; what: 'gift'; item: ItemId; count: number }
  | { type: 'villager'; what: 'greet'; line: string }
  | { type: 'villager'; what: 'talk'; line: string; first: boolean }
  | { type: 'villager'; what: 'given'; item: ItemId; how: 'loved' | 'liked' | 'other' | 'yuck' };

export type Command =
  | { type: 'interact'; id: number }
  | { type: 'craft'; recipe: string }
  | { type: 'place'; slot: number; x: number; z: number }
  | { type: 'equip'; slot: number }
  | { type: 'unequip'; where: 'hand' | 'body' }
  | { type: 'moveSlot'; from: number; to: number }
  | { type: 'cancel' }
  | { type: 'eat'; slot: number }
  | { type: 'roast'; id: number; item: ItemId }
  | { type: 'cook'; id: number; items: readonly ItemId[] }
  | { type: 'attack'; id: number }
  // M5: lie down on a bedroll from the bag (or get up again).
  | { type: 'sleep' }
  // M6: take a structure down; move a bag stack into a chest or a chest stack into the bag;
  // talk to the neighbour, or give her one of a bag stack.
  | { type: 'dismantle'; id: number }
  | { type: 'store'; id: number; slot: number }
  | { type: 'take'; id: number; index: number }
  | { type: 'talk' }
  | { type: 'give'; slot: number };

export interface Action {
  verb: Verb;
  /** Prop id, or -1 when placing. */
  target: number;
  /** Placing: the spot and the bag slot it comes from. */
  x?: number;
  z?: number;
  slot?: number;
  /** Roasting: the food going on the fire. Cooking: the four going in the pot. */
  item?: ItemId;
  items?: readonly ItemId[];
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
  // ---- M3 ----
  vitals: Vitals;
  /** Seconds spent in the dark at night (the mist), and seconds of grace after being carried back. */
  mist: number;
  grace: number;
  /** While a ghost: where she floats to, and for how long she has. */
  ghost: { x: number; z: number; t: number } | null;
  /** Permadeath and health at zero: nothing more happens. */
  over: boolean;
  options: GameOptions;
  spawn: { x: number; z: number };
  deaths: number;
  // ---- M4 ----
  /** Creatures, in id order (ids share the prop counter). */
  mobs: Mob[];
  /** Where each boar herd grazes. */
  herds: { x: number; z: number }[];
  /** Her hit-stun (seconds left) and knockback velocity. */
  stun: number;
  knock: { x: number; z: number } | null;
  /** Body temperature, 0–70°. */
  temp: number;
  weather: Weather;
  // ---- M5 ----
  /** Asleep: on which bedroll (it stays in the bag), or (M6) in which hut (bed is then 'hut'). */
  sleep: { bed: ItemId; hut?: number } | null;
  // ---- M6 ----
  /** The neighbour, once she has come. */
  villager: Villager | null;
  /** A hut is up and she is on her way: she comes at the first dawn after `at`. */
  moveIn: { hut: number; at: number } | null;
}

export interface GameInput {
  dir: WorldDir | null;
  commands?: readonly Command[];
}

/** Gap between the player's body and the thing being worked. */
export const REACH = 0.55;
export const SWING: Record<Verb, number> = { chop: 0.6, mine: 0.7, pick: 0.5, gather: 0.5, fuel: 0.35, place: 0.4, roast: 1.2, cook: 0.8, collect: 0.5, attack: COMBAT.swing, wreck: 0.7, dismantle: 0.8, open: 0.3, talk: 0.3, give: 0.4 };
const SLOWED: ReadonlySet<Verb> = new Set(['chop', 'mine', 'pick', 'gather']);

/** Seconds per swing now: low mood makes gathering slower. */
export function swingTime(game: Game, verb: Verb): number {
  return SWING[verb] * (SLOWED.has(verb) && game.vitals.mood < LOW_MOOD ? LOW_MOOD_SLOW : 1);
}
/** Swings to fell, break or (M5) pull down: a burrow is stamped flat in 3, a 丝团巢 torn apart in 6. */
export const HITS = { big: 5, small: 3, rock: 5, burrow: 3, nest: 6, hut: BUILD.hutHits } as const;
/** What a torn-down 丝团巢 leaves: its silk. */
export const NEST_SILK = 3;
/** Days, all on the sim clock. */
export const TIMES = { sapling: 1, small: 3, grass: 1, berry: 2, twigs: 1, loose: 1, stump: 2 } as const;
export const FIRE = {
  campfire: { max: 240, start: 120 },
  firepit: { max: 360, start: 150 },
} as const;
/** Footprint of what can be placed. */
export const PLACE_RADIUS: Record<StructureKind | 'sapling', number> = { campfire: 0.5, firepit: 0.55, bench: 0.45, pot: 0.45, trap: 0.22, chest: 0.36, fence: 0.2, hut: 1.5, sapling: 0.15 };
const TREE_RADIUS = 0.38;
const LOOSE: readonly ItemId[] = ['flint', 'stone', 'flint'];
const FUEL_ORDER: readonly ItemId[] = ['log', 'board', 'twig', 'pinecone', 'grass', 'rot'];
const STUCK_LIMIT = 3;

export function createGame(seed: number, size?: number, options: Partial<GameOptions> = {}): Game {
  const world = createWorld(seed, size);
  const nextId = world.props.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  const game: Game = {
    world,
    inv: createInventory(),
    action: null,
    nextId,
    season: 'warm',
    vitals: { ...START },
    mist: 0,
    grace: 0,
    ghost: null,
    over: false,
    options: { hardcore: options.hardcore ?? false, permadeath: options.permadeath ?? false },
    spawn: { x: world.player.x, z: world.player.z },
    deaths: 0,
    mobs: [],
    herds: [],
    stun: 0,
    knock: null,
    temp: TEMP.start,
    weather: { kind: 'clear', amount: 0 },
    sleep: null,
    villager: null,
    moveIn: null,
  };
  return game;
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
    case 'pot':
      if (prop.dish) return prop.next === undefined ? 'collect' : 'potBusy';
      return 'pot';
    case 'clam':
    case 'drop':
      return 'pick';
    case 'burrow':
    case 'nest':
      return 'wreck';
    case 'trap':
      // Something in it: take it out. Empty: fold it up and take it back.
      return prop.loot?.length ? 'collect' : 'pick';
    case 'chest':
      return 'open';
    case 'fence':
      return 'fence';
    case 'hut':
      return 'hut';
  }
}

/** What a finished job hands over, before any of it is taken. */
export function yieldOf(game: Game, prop: Prop, verb: Verb): [ItemId, number][] {
  if (verb === 'chop') {
    if (prop.stage === 'small') return [['log', 1]];
    return [['log', 2], ['pinecone', 1 + (hash(game.world.seed, prop.id, 'cone') % 3 === 0 ? 1 : 0)]];
  }
  if (verb === 'mine') return [['stone', 3], ['flint', 1]];
  const day = Math.floor(game.world.time / DAY_SECONDS);
  if (verb === 'gather') {
    if (prop.kind === 'tree') {
      // A nest in the broadleaf now and then.
      const egg = prop.species === 'broadleaf' && hash(game.world.seed, prop.id, day, 'egg') % 3 === 0;
      return egg ? [['twig', 2], ['egg', 1]] : [['twig', 2]];
    }
    return [[LOOSE[3 - (prop.loose ?? 3)] ?? 'flint', 1]];
  }
  if (verb === 'pick') {
    if (prop.kind === 'trap') return [['trap', 1]];
    if (prop.kind === 'berry') return [['berry', 3]];
    if (prop.kind === 'clam') return [['clam', 1]];
    if (prop.kind === 'drop') return (prop.loot ?? []).map((s) => [s.item, s.count]);
    const greens = hash(game.world.seed, prop.id, day, 'greens') % 3 === 0;
    return greens ? [['grass', 2], ['greens', 1]] : [['grass', 2]];
  }
  if (verb === 'collect' && prop.dish) return [[prop.dish, 1]];
  if (verb === 'wreck') return prop.kind === 'nest' ? [['silk', NEST_SILK]] : [];
  if (verb === 'collect' && prop.kind === 'trap') return (prop.loot ?? []).map((s) => [s.item, s.count]);
  return [];
}

function fits(inv: Inventory, items: readonly [ItemId, number][]): boolean {
  // Conservative: different items do not share slots, so check them one after another on a copy.
  const copy: Inventory = { slots: inv.slots.map((s) => (s ? { ...s } : null)), hand: inv.hand, body: inv.body };
  for (const [item, n] of items) if (addItem(copy, item, n) > 0) return false;
  return true;
}

export function canPlace(game: Game, kind: StructureKind | 'sapling', x: number, z: number): boolean {
  return placeBlock(game, kind, x, z) === null;
}

/**
 * Why `kind` cannot go at (x, z), or null when it can. The spot is taken as given (the page and the
 * place command snap it first). Not on water, not on anything else, not on 小灯; from M6 not within
 * BUILD.homeGap of a burrow or 丝团巢 (a snare may), and only one 小屋.
 */
export function placeBlock(game: Game, kind: StructureKind | 'sapling', x: number, z: number): Note | null {
  const world = game.world;
  const r = PLACE_RADIUS[kind];
  // A hut's footprint is square; sample round its corners too.
  const ring = kind === 'hut' ? 16 : 8;
  for (let k = 0; k <= ring; k++) {
    const a = (k / ring) * Math.PI * 2;
    const sx = k === ring ? x : x + Math.cos(a) * r;
    const sz = k === ring ? z : z + Math.sin(a) * r;
    const i = columnAt(world, sx, sz);
    if (i < 0 || world.water[i]) return 'cantPlace';
  }
  const built = kind !== 'sapling' && kind !== 'trap';
  for (const p of world.props) {
    if (kind === 'hut' && p.kind === 'hut') return 'oneHut';
    if (built && (p.kind === 'burrow' || p.kind === 'nest')) {
      const gap = BUILD.homeGap + r;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < gap * gap) return 'nearHome';
    }
    const min = r + Math.max(p.radius, p.kind === 'grass' ? 0.2 : 0.15) + 0.05;
    if (Math.abs(p.x - x) > min || Math.abs(p.z - z) > min) continue;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < min * min) return 'cantPlace';
  }
  const pr = r + PLAYER_RADIUS;
  if ((world.player.x - x) ** 2 + (world.player.z - z) ** 2 < pr * pr) return 'cantPlace';
  const v = game.villager;
  if (v && v.state !== 'home') {
    const vr = r + VILLAGER.radius;
    if ((v.x - x) ** 2 + (v.z - z) ** 2 < vr * vr) return 'cantPlace';
  }
  return null;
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
  // M6: the lantern by a hut's door never goes out.
  for (const p of builtProps(game.world.props, game.nextId)) {
    if (p.kind !== 'hut') continue;
    const at = frontOf(p, 1.3);
    out.push({ x: at.x, z: at.z, radius: BUILD.hutLight, id: p.id });
  }
  const hand = game.inv.hand;
  if (hand && ITEMS[hand.item].light) out.push({ x: game.world.player.x, z: game.world.player.z, radius: ITEMS[hand.item].light!, id: -1 });
  return out;
}

/** Runs `ticks` logic ticks. Commands apply first (crafting works even on a frame with no tick). */
export function stepGame(game: Game, input: GameInput, ticks = 1): GameEvent[] {
  const events: GameEvent[] = [];
  for (const command of input.commands ?? []) {
    if (game.over || game.ghost) {
      events.push({ type: 'note', note: game.over ? 'over' : 'ghost' });
      continue;
    }
    apply(game, command, events);
  }
  for (let i = 0; i < ticks; i++) tick(game, input.dir, events);
  return events;
}

function apply(game: Game, c: Command, events: GameEvent[]): void {
  const inv = game.inv;
  // Anything she is told to do gets her up first; asking to sleep while asleep just wakes her.
  if (game.sleep) {
    wake(game, events);
    if (c.type === 'sleep' || c.type === 'cancel') return;
  }
  switch (c.type) {
    case 'sleep':
      lieDown(game, events);
      return;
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
      if (!kind) {
        events.push({ type: 'note', note: 'cantPlace' });
        return;
      }
      // M6: structures land on the half-column grid.
      const at = snapSpot(kind, c.x, c.z);
      const block = placeBlock(game, kind, at.x, at.z);
      if (block) {
        events.push({ type: 'note', note: block });
        return;
      }
      game.action = { verb: 'place', target: -1, x: at.x, z: at.z, slot: c.slot, t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'dismantle': {
      const prop = propById(game, c.id);
      const block = prop ? dismantleBlock(game, prop) : 'cantDismantle';
      if (block) {
        events.push({ type: 'note', note: block });
        return;
      }
      game.action = { verb: 'dismantle', target: prop!.id, t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'store':
    case 'take': {
      const chest = propById(game, c.id);
      if (!chest || chest.kind !== 'chest') return;
      if (!chestNear(game, chest)) {
        events.push({ type: 'note', note: 'tooFar' });
        return;
      }
      if (c.type === 'store') store(game, chest, c.slot, events);
      else take(game, chest, c.index, events);
      return;
    }
    case 'talk':
    case 'give': {
      const busy = villagerBusy(game.villager);
      if (busy) {
        events.push({ type: 'note', note: busy });
        return;
      }
      if (c.type === 'give') {
        const st = c.slot < bagSize(inv) ? inv.slots[c.slot] : null;
        if (!st) return;
        if (ITEMS[st.item].place || ITEMS[st.item].tool) {
          events.push({ type: 'note', note: 'cantGive' });
          return;
        }
      }
      game.action = { verb: c.type, target: game.villager!.id, ...(c.type === 'give' ? { slot: c.slot } : {}), t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'eat':
      eat(game, c.slot, events);
      return;
    case 'roast': {
      const prop = propById(game, c.id);
      const food = ITEMS[c.item].food;
      if (!prop || (prop.kind !== 'campfire' && prop.kind !== 'firepit') || (prop.fuel ?? 0) <= 0) {
        events.push({ type: 'note', note: 'noFire' });
        return;
      }
      if (c.item !== 'pinecone' && !food?.roast) {
        events.push({ type: 'note', note: 'notRoastable' });
        return;
      }
      if (countOf(inv, c.item) <= 0) {
        events.push({ type: 'note', note: 'missing' });
        return;
      }
      game.action = { verb: 'roast', target: prop.id, item: c.item, t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'cook': {
      const prop = propById(game, c.id);
      if (!prop || prop.kind !== 'pot') return;
      const block = cookBlock(game, prop, c.items);
      if (block) {
        events.push({ type: 'note', note: block });
        return;
      }
      game.action = { verb: 'cook', target: prop.id, items: [...c.items], t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'attack': {
      const m = mobById(game, c.id);
      if (!m || m.hidden) {
        events.push({ type: 'note', note: 'noTarget' });
        return;
      }
      game.action = { verb: 'attack', target: m.id, t: 0, stuck: 0, lastGap: Infinity };
      return;
    }
    case 'interact': {
      const prop = propById(game, c.id);
      if (!prop) return;
      const verb = verbFor(game, prop);
      if (verb === 'open') {
        // Walk over and lift the lid (the page opens the chest panel on 'opened').
      } else if (verb === 'chop' || verb === 'mine' || verb === 'pick' || verb === 'gather' || verb === 'collect' || verb === 'wreck') {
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
  // The first tide (and the creatures' homes) come with the first tick, so a fresh world keeps
  // its generation hash.
  if (world.time === 0) {
    tide(game, 0);
    populate(game, events);
  }
  const day = Math.floor(world.time / DAY_SECONDS);
  const partBefore = partOf(world.time);
  world.time += TICK;
  const today = Math.floor(world.time / DAY_SECONDS);
  if (today > day) tide(game, day + 1);
  if (partBefore !== 'dusk' && partOf(world.time) === 'dusk') duskSpawn(game, today, events);
  const season = seasonOf(today);
  if (season !== game.season) {
    game.season = season;
    events.push({ type: 'season', season }, ...(season === 'frost' ? [{ type: 'note', note: 'frost' } as const] : []));
  }
  stepWeather(game.weather, skyAt(world.seed, world.time));
  if (game.over) {
    grow(game, events);
    burn(game, events);
    return;
  }
  if (game.ghost) {
    float(game, events);
  } else if (stagger(game)) {
    // Hit-stun: she reels back and does nothing else this tick.
  } else if (game.sleep) {
    // Asleep: a step on the stick gets her up (and she takes it next tick).
    if (dir) wake(game, events);
  } else if (dir) {
    game.action = null;
    moveBy(world, dir.x * WALK_SPEED * TICK, 0);
    moveBy(world, 0, dir.z * WALK_SPEED * TICK);
    world.player.yaw = Math.atan2(dir.x, dir.z);
  } else if (game.action) {
    work(game, game.action, events);
  }
  grow(game, events);
  burn(game, events);
  spoil(game, events);
  stepMobs(game, events);
  stepVillager(game, events);
  if (!game.ghost) {
    live(game, events);
    mist(game, events);
    if (game.sleep) dream(game, events);
  }
}

// ---------------------------------------------------------------- M5: sleep

/** The bedroll she would sleep on: the warmest one in the bag. */
export function bedIn(game: Game): ItemId | null {
  let best: ItemId | null = null;
  for (let i = 0; i < bagSize(game.inv); i++) {
    const s = game.inv.slots[i];
    const bed = s ? ITEMS[s.item].bed : undefined;
    if (s && bed && (!best || bed.warmth > ITEMS[best].bed!.warmth)) best = s.item;
  }
  return best;
}

/** Why she can't lie down now, or null. Only after dusk, on a bedroll, in a fire's light, nothing hostile near. */
export function sleepBlock(game: Game): Note | null {
  const part = partOf(game.world.time);
  if (part !== 'dusk' && part !== 'night') return 'sleepDay';
  if (hutNear(game)) return hostileNear(game) ? 'tooScary' : null;
  if (!bedIn(game)) return 'needMat';
  const { x, z } = game.world.player;
  if (!campfireLight(game, x, z)) return 'needFire';
  if (hostileNear(game)) return 'tooScary';
  return null;
}

/** M6: the hut she is standing at (close enough to go in and sleep), if any. */
export function hutNear(game: Game): Prop | undefined {
  const { x, z } = game.world.player;
  return game.world.props.find((p) => p.kind === 'hut' && Math.hypot(p.x - x, p.z - z) - p.radius - PLAYER_RADIUS <= BUILD.hutReach);
}

function lieDown(game: Game, events: GameEvent[]): void {
  const block = sleepBlock(game);
  if (block) {
    events.push({ type: 'note', note: block });
    return;
  }
  game.action = null;
  const hut = hutNear(game);
  game.sleep = hut ? { bed: 'hut', hut: hut.id } : { bed: bedIn(game)! };
  events.push({ type: 'sleep', asleep: true });
  if (hut) events.push({ type: 'changed', id: hut.id });
}

/** Gets her up. `why` adds a note (morning, the fire going out, the cold, hunger, a bite). */
export function wake(game: Game, events: GameEvent[], why?: Note): void {
  if (!game.sleep) return;
  const hut = game.sleep.hut;
  game.sleep = null;
  events.push({ type: 'sleep', asleep: false });
  if (hut !== undefined) events.push({ type: 'changed', id: hut });
  if (why) events.push({ type: 'note', note: why });
}

/** Once a tick while asleep, after the vitals: what wakes her. Morning wears the bedroll by a night. */
function dream(game: Game, events: GameEvent[]): void {
  const part = partOf(game.world.time);
  if (part === 'dawn' || part === 'day') {
    const bed = game.sleep!.bed;
    wake(game, events, 'wokeMorning');
    if (bed === 'hut') return; // the hut's own bed does not wear out
    for (let i = 0; i < bagSize(game.inv); i++) {
      const s = game.inv.slots[i];
      if (!s || s.item !== bed) continue;
      s.durability = (s.durability ?? ITEMS[bed].durability ?? 1) - 1;
      if (s.durability <= 0) {
        game.inv.slots[i] = null;
        events.push({ type: 'broke', item: bed });
      }
      break;
    }
    return;
  }
  const { x, z } = game.world.player;
  if (game.sleep!.hut === undefined && !campfireLight(game, x, z)) wake(game, events, 'wokeFire');
  else if (game.temp < TEMP.freeze) wake(game, events, 'wokeCold');
  else if (game.vitals.hunger <= 0) wake(game, events, 'wokeHungry');
}

function work(game: Game, action: Action, events: GameEvent[]): void {
  const world = game.world;
  const p = world.player;
  let tx: number;
  let tz: number;
  let gap: number;
  let prop: Prop | undefined;
  if (action.verb === 'attack') {
    fight(game, action, events);
    return;
  }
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
  } else if (action.verb === 'talk' || action.verb === 'give') {
    const v = game.villager;
    const busy = villagerBusy(v);
    if (busy) {
      events.push({ type: 'note', note: busy });
      game.action = null;
      return;
    }
    tx = v!.x;
    tz = v!.z;
    gap = Math.hypot(tx - p.x, tz - p.z) - VILLAGER.radius - PLAYER_RADIUS - 0.5;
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
  if (action.t + 1e-9 < swingTime(game, action.verb)) return;
  action.t = 0;
  if (action.verb === 'place') place(game, action, events);
  else if (action.verb === 'talk') {
    talk(game, events);
    game.action = null;
  } else if (action.verb === 'give') {
    give(game, action.slot!, events);
    game.action = null;
  } else swing(game, action, prop!, events);
}

function swing(game: Game, action: Action, prop: Prop, events: GameEvent[]): void {
  const inv = game.inv;
  const verb = action.verb;
  if (verb === 'open') {
    events.push({ type: 'opened', id: prop.id });
    game.action = null;
    return;
  }
  if (verb === 'dismantle') {
    dismantle(game, prop, events);
    return;
  }
  if (verb === 'fuel') {
    feed(game, prop, events);
    game.action = null;
    return;
  }
  if (verb === 'roast') {
    roast(game, prop, action.item!, events);
    game.action = null;
    return;
  }
  if (verb === 'cook') {
    startCooking(game, prop, action.items ?? [], events);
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
  } else if (verb === 'wreck') {
    events.push({ type: 'hit', id: prop.id, verb });
    prop.hits = (prop.hits ?? 0) + 1;
    // Every blow on a 丝团巢 brings out whatever is curled up inside it, cross.
    if (prop.kind === 'nest') rouse(game, prop.id);
    if (prop.hits < (prop.kind === 'nest' ? HITS.nest : HITS.burrow)) {
      events.push({ type: 'changed', id: prop.id });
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
  if (prop.kind === 'trap' && verb === 'pick') {
    // The snare goes back in the bag with the catches it has left.
    addItem(inv, 'trap', 1, TRAP.uses - (prop.hits ?? 0));
    events.push({ type: 'gain', item: 'trap', count: 1 });
  } else if (prop.kind === 'drop' || prop.kind === 'trap') {
    for (const s of prop.loot ?? []) {
      addItem(inv, s.item, s.count, s.durability, s.fresh);
      events.push({ type: 'gain', item: s.item, count: s.count });
    }
  } else {
    for (const [item, n] of items) {
      addItem(inv, item, n);
      events.push({ type: 'gain', item, count: n });
    }
  }
  const t = game.world.time;
  if (verb === 'collect' && prop.kind === 'trap') {
    delete prop.loot;
    prop.hits = (prop.hits ?? 0) + 1;
    if (prop.hits >= TRAP.uses) {
      remove(game, prop.id);
      events.push({ type: 'removed', id: prop.id }, { type: 'broke', item: 'trap' });
    } else events.push({ type: 'changed', id: prop.id });
    game.action = null;
    return;
  }
  if (verb === 'collect') {
    delete prop.dish;
    events.push({ type: 'changed', id: prop.id });
    game.action = null;
    return;
  }
  if (verb === 'wreck') {
    // Gone for good: no more creatures come from it; the ones that lived there have nowhere to go.
    remove(game, prop.id);
    unhome(game, prop.id);
    events.push({ type: 'removed', id: prop.id }, { type: 'wrecked', id: prop.id, kind: prop.kind as 'burrow' | 'nest' });
    game.action = null;
    return;
  }
  if (prop.kind === 'clam' || prop.kind === 'drop' || prop.kind === 'trap') {
    remove(game, prop.id);
    events.push({ type: 'removed', id: prop.id });
    game.action = null;
    return;
  }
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
  const worn = s.durability;
  takeOne(inv, action.slot!);
  const id = game.nextId++;
  const t = game.world.time;
  const prop: Prop =
    kind === 'sapling'
      ? { id, kind: 'tree', stage: 'sapling', x: action.x!, z: action.z!, radius: 0, next: t + TIMES.sapling * DAY_SECONDS, species: hash(game.world.seed, id, 'species') % 3 === 0 ? 'broadleaf' : 'pine' }
      : kind === 'trap'
        // Flat on the ground: she and the rabbits walk over it. A used snare remembers its catches.
        ? { id, kind, x: action.x!, z: action.z!, radius: 0, ...(worn !== undefined && worn < TRAP.uses ? { hits: TRAP.uses - worn } : {}) }
        : { id, kind, x: action.x!, z: action.z!, radius: PLACE_RADIUS[kind] * 0.9, ...(kind === 'campfire' || kind === 'firepit' ? { fuel: FIRE[kind].start } : {}) };
  if (item === 'pinecone') prop.species = 'pine';
  // M6: a chest's lid and a hut's door face her as she puts it down; a chest comes empty.
  if (kind === 'chest' || kind === 'hut') prop.turn = turnToward(prop.x, prop.z, game.world.player.x, game.world.player.z);
  if (kind === 'chest') prop.store = emptyStore();
  if (kind === 'fence') prop.radius = 0.19;
  game.world.props.push(prop);
  events.push({ type: 'spend', item, count: 1 }, { type: 'added', id });
  // Posts next to it grow a rail toward the new one.
  if (kind === 'fence') for (const n of fenceLinks(game.world.props, prop)) events.push({ type: 'changed', id: n.id });
  if (kind === 'hut') hutBuilt(game, id);
  game.action = null;
}

// ---------------------------------------------------------------- M6: taking down, the chest

/** Why this cannot be taken down now, or null. */
export function dismantleBlock(game: Game, prop: Prop): Note | null {
  if (!DISMANTLE.has(prop.kind)) return 'cantDismantle';
  if (prop.kind === 'pot' && prop.dish) return 'potBusy';
  if (prop.kind === 'hut' && (game.villager?.hut === prop.id || game.moveIn?.hut === prop.id)) return 'hutLived';
  if (!fits(game.inv, refundOf(prop.kind as ItemId))) return 'bagFull';
  return null;
}

function dismantle(game: Game, prop: Prop, events: GameEvent[]): void {
  const block = dismantleBlock(game, prop);
  if (block) {
    events.push({ type: 'note', note: block });
    game.action = null;
    return;
  }
  events.push({ type: 'hit', id: prop.id, verb: 'dismantle' });
  if (prop.kind === 'hut') {
    prop.hits = (prop.hits ?? 0) + 1;
    if (prop.hits < HITS.hut) {
      events.push({ type: 'changed', id: prop.id });
      return;
    }
  }
  for (const [item, n] of refundOf(prop.kind as ItemId)) {
    addItem(game.inv, item, n);
    events.push({ type: 'gain', item, count: n });
  }
  remove(game, prop.id);
  events.push({ type: 'removed', id: prop.id }, { type: 'dismantled', id: prop.id, kind: prop.kind });
  // What was in a chest spills out in a bundle where it stood.
  const loot = (prop.store ?? []).filter((s): s is LootStack => s !== null);
  if (loot.length) {
    const id = game.nextId++;
    game.world.props.push({ id, kind: 'drop', x: prop.x, z: prop.z, radius: 0, loot });
    events.push({ type: 'added', id });
  }
  if (prop.kind === 'fence') for (const n of fenceLinks(game.world.props, prop)) events.push({ type: 'changed', id: n.id });
  game.action = null;
}

export function chestNear(game: Game, chest: Prop): boolean {
  const p = game.world.player;
  return Math.hypot(chest.x - p.x, chest.z - p.z) - chest.radius - PLAYER_RADIUS <= BUILD.chestReach;
}

function store(game: Game, chest: Prop, slot: number, events: GameEvent[]): void {
  const inv = game.inv;
  const s = slot < bagSize(inv) ? inv.slots[slot] : null;
  if (!s) return;
  chest.store ??= emptyStore();
  const left = putIn(chest.store, s);
  if (left === s.count) {
    events.push({ type: 'note', note: 'chestFull' });
    return;
  }
  const moved = s.count - left;
  if (left > 0) s.count = left;
  else inv.slots[slot] = null;
  events.push({ type: 'spend', item: s.item, count: moved }, { type: 'changed', id: chest.id });
}

function take(game: Game, chest: Prop, index: number, events: GameEvent[]): void {
  const s = chest.store?.[index];
  if (!s) return;
  const left = addItem(game.inv, s.item, s.count, s.durability, s.fresh);
  if (left === s.count) {
    events.push({ type: 'note', note: 'bagFull' });
    return;
  }
  events.push({ type: 'gain', item: s.item, count: s.count - left }, { type: 'changed', id: chest.id });
  if (left > 0) s.count = left;
  else chest.store![index] = null;
}

function give(game: Game, slot: number, events: GameEvent[]): void {
  const s = slot < bagSize(game.inv) ? game.inv.slots[slot] : null;
  if (!s) return;
  const item = s.item;
  if (!receive(game, item, events)) {
    events.push({ type: 'note', note: 'givenToday' });
    return;
  }
  takeOne(game.inv, slot);
  events.push({ type: 'spend', item, count: 1 });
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
      case 'pot':
        delete prop.next; // the dish is ready
        break;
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
  // Rain makes fires burn down faster.
  const rate = 1 + (WEATHER.rainBurn - 1) * falling(game.weather, 'rain');
  for (const prop of game.world.props) {
    if ((prop.kind === 'campfire' || prop.kind === 'firepit') && (prop.fuel ?? 0) > 0) {
      prop.fuel! -= TICK * rate;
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
    if (p.dish) h = hash(h, p.dish);
    for (const s of p.loot ?? []) h = hash(h, s.item, s.count, s.durability ?? -1, Math.round((s.fresh ?? 1) * 1e4));
    if (p.turn !== undefined) h = hash(h, p.turn);
    for (const s of p.store ?? []) h = hash(h, s ? s.item : '-', s?.count ?? 0, s?.durability ?? -1, Math.round((s?.fresh ?? 1) * 1e4));
  }
  const inv = game.inv;
  for (const s of [...inv.slots, inv.hand, inv.body]) h = hash(h, s ? s.item : '-', s ? s.count : 0, s?.durability ?? -1, Math.round((s?.fresh ?? 1) * 1e4));
  const v = game.vitals;
  h = hash(h, Math.round(v.hunger * 100), Math.round(v.health * 100), Math.round(v.mood * 100), Math.round(game.mist * 20), Math.round(game.grace * 20));
  h = hash(h, game.ghost ? Math.round(game.ghost.x * 100) : -1, game.ghost ? Math.round(game.ghost.z * 100) : -1, game.over ? 1 : 0, game.deaths);
  h = hash(h, Math.round(game.world.player.x * 1000), Math.round(game.world.player.z * 1000));
  const a = game.action;
  h = hash(h, a ? a.verb : '-', a ? a.target : 0, game.nextId);
  for (const m of game.mobs) {
    h = hash(h, m.id, m.kind, m.state, Math.round(m.x * 1000), Math.round(m.z * 1000), Math.round(m.hp * 100), m.hidden ? 1 : 0, Math.round(m.cool * 20));
  }
  h = hash(h, Math.round(game.temp * 100), game.weather.kind, Math.round(game.weather.amount * 1000), Math.round(game.stun * 20), game.season);
  h = hash(h, game.sleep ? game.sleep.bed : '-', game.sleep?.hut ?? -1);
  const nb = game.villager;
  if (nb) {
    h = hash(h, nb.id, nb.state, Math.round(nb.x * 1000), Math.round(nb.z * 1000), Math.round(nb.t * 20), nb.friend, nb.greeted, nb.talked, nb.gifted, nb.given, nb.gift);
  }
  if (game.moveIn) h = hash(h, game.moveIn.hut, Math.round(game.moveIn.at * 20));
  return h >>> 0;
}

// ---------------------------------------------------------------- M3: food

function eat(game: Game, slot: number, events: GameEvent[]): void {
  const inv = game.inv;
  const s = slot < bagSize(inv) ? inv.slots[slot] : null;
  if (!s) return;
  const effect = eatEffect(s.item, s.fresh ?? 1);
  if (!effect) {
    events.push({ type: 'note', note: 'notFood' });
    return;
  }
  const item = s.item;
  takeOne(inv, slot);
  const v = game.vitals;
  v.hunger = clamp(v.hunger + effect.hunger, 0, VITALS.hunger);
  v.health = clamp(v.health + effect.health, 0, VITALS.health);
  v.mood = clamp(v.mood + effect.mood, 0, VITALS.mood);
  events.push({ type: 'spend', item, count: 1 }, { type: 'ate', item, effect });
  if ((s.fresh ?? 1) < 0.5) events.push({ type: 'note', note: 'stale' });
  if (v.health <= 0) die(game, events);
}

/** Why these four can't go in this pot now, or null. */
export function cookBlock(game: Game, pot: Prop, items: readonly ItemId[]): Note | null {
  if (pot.dish) return 'potBusy';
  if (items.length !== POT_SLOTS) return 'needFour';
  if (items.some((i) => !isIngredient(i))) return 'notIngredient';
  const need = new Map<ItemId, number>();
  for (const i of items) need.set(i, (need.get(i) ?? 0) + 1);
  for (const [i, n] of need) if (countOf(game.inv, i) < n) return 'missing';
  return null;
}

function roast(game: Game, fire: Prop, item: ItemId, events: GameEvent[]): void {
  if ((fire.fuel ?? 0) <= 0) {
    events.push({ type: 'note', note: 'noFire' });
    return;
  }
  const to: ItemId | undefined = item === 'pinecone' ? 'pinenut' : ITEMS[item].food?.roast;
  if (!to || !removeItem(game.inv, item, 1)) {
    events.push({ type: 'note', note: 'missing' });
    return;
  }
  if (addItem(game.inv, to, 1) > 0) {
    addItem(game.inv, item, 1);
    events.push({ type: 'note', note: 'bagFull' });
    return;
  }
  events.push({ type: 'spend', item, count: 1 }, { type: 'gain', item: to, count: 1 }, { type: 'roasted', from: item, to });
}

function startCooking(game: Game, pot: Prop, items: readonly ItemId[], events: GameEvent[]): void {
  const block = cookBlock(game, pot, items);
  if (block) {
    events.push({ type: 'note', note: block });
    return;
  }
  for (const i of items) {
    removeItem(game.inv, i, 1);
    events.push({ type: 'spend', item: i, count: 1 });
  }
  pot.dish = cook(items);
  pot.next = game.world.time + COOK_SECONDS;
  events.push({ type: 'cooking', id: pot.id, dish: pot.dish }, { type: 'changed', id: pot.id });
}

/** Food in the bag goes stale and then bad. Spoiled stacks turn into 坏掉的食物 in place. */
function spoil(game: Game, events: GameEvent[]): void {
  const inv = game.inv;
  for (let i = 0; i < inv.slots.length; i++) {
    const s = inv.slots[i];
    if (!s || s.fresh === undefined) continue;
    s.fresh -= spoilPerTick(s.item, TICK);
    if (s.fresh > 0) continue;
    const { item, count } = s;
    inv.slots[i] = null;
    const left = addItem(inv, 'rot', count);
    if (left > 0) inv.slots[i] = { item: 'rot', count: left };
    events.push({ type: 'spoiled', item, count });
  }
  // M6: food in a chest keeps twice as long, and goes off in its own slot.
  for (const p of builtProps(game.world.props, game.nextId)) {
    if (p.kind !== 'chest' || !p.store) continue;
    for (let i = 0; i < p.store.length; i++) {
      const s = p.store[i];
      if (!s || s.fresh === undefined) continue;
      s.fresh -= spoilPerTick(s.item, TICK) * BUILD.chestSpoil;
      if (s.fresh > 0) continue;
      p.store[i] = { item: 'rot', count: s.count };
      events.push({ type: 'changed', id: p.id });
    }
  }
}

// ---------------------------------------------------------------- M3: vitals, mist, ghost

function campfireLight(game: Game, x: number, z: number): boolean {
  // Fires only: a torch, or (M6) a hut's lantern, keeps the mist off but does not warm her.
  return inLight(lights(game).filter((l) => l.id >= 0 && propById(game, l.id)?.kind !== 'hut'), x, z);
}

function live(game: Game, events: GameEvent[]): void {
  const v = game.vitals;
  const { x, z } = game.world.player;
  const asleep = game.sleep !== null;
  v.hunger -= (RATES.hungerPerDay / DAY_SECONDS) * TICK * (asleep ? SLEEP.hunger : 1);
  if (v.hunger <= 0) {
    v.hunger = 0;
    v.health -= RATES.starve * TICK;
  } else if (v.hunger >= RATES.fedAbove) {
    v.health = Math.min(VITALS.health, v.health + RATES.regen * TICK);
  }
  let mood = 0;
  const night = partOf(game.world.time) === 'night';
  const byFire = campfireLight(game, x, z);
  const inHut = game.sleep?.hut !== undefined;
  if (asleep) {
    mood += SLEEP.mood * (inHut ? BUILD.hutMood : 1);
    if (v.hunger > 0) v.health = Math.min(VITALS.health, v.health + SLEEP.health * TICK);
  }
  if (night && !byFire) mood += RATES.moodNight;
  if (byFire) mood += RATES.moodFire;
  if (game.mist >= MIST.warn - 1e-6) mood += RATES.moodMist;
  // M4: hostile creatures close by, and rain.
  if (hostileNear(game)) mood += RATES.moodHostile;
  mood += WEATHER.moodRain * falling(game.weather, 'rain');
  v.mood = clamp(v.mood + mood * TICK, 0, VITALS.mood);
  // M4: body temperature, and the cold below 5°.
  const before = game.temp;
  game.temp = stepTemp(game.temp, { season: game.season, part: partOf(game.world.time), weather: game.weather, byFire: byFire || inHut, worn: wornWarmth(game.inv.body), bed: asleep ? (inHut ? BUILD.hutWarmth : ITEMS[game.sleep!.bed].bed?.warmth ?? 0) : 0 });
  if (game.temp < TEMP.freeze) {
    if (before >= TEMP.freeze) events.push({ type: 'note', note: 'freezing' });
    v.health -= TEMP.damage * TICK;
  }
  if (v.health <= 0) die(game, events);
}

function mist(game: Game, events: GameEvent[]): void {
  const { x, z } = game.world.player;
  const before = game.mist;
  if (game.grace > 0) game.grace = Math.max(0, game.grace - TICK);
  const dark = partOf(game.world.time) === 'night' && !inLight(lights(game), x, z);
  if (dark && game.grace <= 0) game.mist += TICK;
  else game.mist = Math.max(0, game.mist - MIST.decay * TICK);
  const EPS = 1e-6; // the mist sums ticks; 120 of them must make 6 s
  if (before < MIST.warn - EPS && game.mist >= MIST.warn - EPS) {
    events.push({ type: 'mist', stage: 'warn' }, { type: 'note', note: 'mistWarn' });
  }
  if (before > 0 && game.mist === 0) events.push({ type: 'mist', stage: 'clear' });
  if (game.mist < MIST.push - EPS) return;
  if (game.options.hardcore) {
    game.mist = MIST.push;
    game.vitals.health -= MIST.hardcoreDamage * TICK;
    if (game.vitals.health <= 0) die(game, events);
    return;
  }
  // Carried back: a few things drop where she stood, to find again in daylight.
  const p = game.world.player;
  const k = 1 + (hash(game.world.seed, Math.round(game.world.time / TICK), 'mistdrop') % 3);
  dropStacks(game, p.x, p.z, k, events);
  const home = homeSpot(game, p.x, p.z);
  p.x = home.x;
  p.z = home.z;
  game.action = null;
  game.mist = 0;
  game.grace = MIST.grace;
  events.push({ type: 'mist', stage: 'pushed' }, { type: 'note', note: 'mistPushed' });
}

/** Moves up to `count` random bag stacks into a bundle on the ground. Returns how many went. */
function dropStacks(game: Game, x: number, z: number, count: number, events: GameEvent[]): number {
  const inv = game.inv;
  const full: number[] = [];
  for (let i = 0; i < bagSize(inv); i++) if (inv.slots[i]) full.push(i);
  const loot: LootStack[] = [];
  let salt = 0;
  while (loot.length < count && full.length > 0) {
    const at = hash(game.world.seed, Math.round(game.world.time / TICK), game.deaths, salt++, 'pick') % full.length;
    const slot = full.splice(at, 1)[0]!;
    const s = inv.slots[slot]!;
    inv.slots[slot] = null;
    loot.push({ ...s });
    events.push({ type: 'spend', item: s.item, count: s.count });
  }
  if (loot.length === 0) return 0;
  const id = game.nextId++;
  game.world.props.push({ id, kind: 'drop', x, z, radius: 0, loot });
  events.push({ type: 'added', id });
  return loot.length;
}

/** Where she wakes up or is carried to: beside the nearest burning campfire, else the spawn. */
export function homeSpot(game: Game, fromX: number, fromZ: number): { x: number; z: number } {
  const world = game.world;
  let best: Prop | null = null;
  let d = Infinity;
  for (const p of world.props) {
    if ((p.kind !== 'campfire' && p.kind !== 'firepit') || (p.fuel ?? 0) <= 0) continue;
    const dd = (p.x - fromX) ** 2 + (p.z - fromZ) ** 2;
    if (dd < d) {
      d = dd;
      best = p;
    }
  }
  if (best) {
    const r = best.radius + PLAYER_RADIUS + 0.45;
    const a0 = Math.atan2(fromX - best.x, fromZ - best.z);
    for (let k = 0; k < 12; k++) {
      const a = a0 + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
      const x = best.x + Math.sin(a) * r;
      const z = best.z + Math.cos(a) * r;
      if (standable(world, x, z) && !hitsProp(world, x, z)) return { x, z };
    }
  }
  return { ...game.spawn };
}

function die(game: Game, events: GameEvent[]): void {
  const p = game.world.player;
  game.vitals.health = 0;
  game.action = null;
  game.mist = 0;
  game.deaths += 1;
  if (game.options.permadeath) {
    game.over = true;
    events.push({ type: 'died', permanent: true });
    return;
  }
  // Half the bag stays where she fell; she floats home as a ghost; mood is halved.
  let full = 0;
  for (let i = 0; i < bagSize(game.inv); i++) if (game.inv.slots[i]) full++;
  dropStacks(game, p.x, p.z, Math.ceil(full / 2), events);
  game.vitals.mood = Math.floor(game.vitals.mood / 2);
  const home = homeSpot(game, p.x, p.z);
  game.ghost = { x: home.x, z: home.z, t: 0 };
  game.stun = 0;
  game.knock = null;
  events.push({ type: 'died', permanent: false });
}

function float(game: Game, events: GameEvent[]): void {
  const g = game.ghost!;
  const p = game.world.player;
  g.t += TICK;
  const dx = g.x - p.x;
  const dz = g.z - p.z;
  const len = Math.hypot(dx, dz);
  const step = GHOST.speed * TICK;
  if (len > step) {
    p.x += (dx / len) * step;
    p.z += (dz / len) * step;
    p.yaw = Math.atan2(dx, dz);
    return;
  }
  p.x = g.x;
  p.z = g.z;
  if (g.t < GHOST.min) return;
  game.ghost = null;
  game.vitals.health = GHOST.health;
  game.vitals.hunger = Math.max(game.vitals.hunger, GHOST.hunger);
  game.grace = MIST.grace;
  events.push({ type: 'revived' });
}

/** Each morning the tide leaves a few clams on the sand by the water. */
function tide(game: Game, day: number): void {
  const world = game.world;
  let have = world.props.filter((p) => p.kind === 'clam').length;
  let added = 0;
  const cells = world.sizeX * world.sizeZ;
  for (let k = 0; k < 400 && added < TIDE.perDay && have < TIDE.max; k++) {
    const i = hash(world.seed, day, k, 'tide') % cells;
    if (world.water[i] || world.biome[i] !== BIOME.sand || world.coast[i]! > 2) continue;
    const x = (i % world.sizeX) + 0.2 + (hash(world.seed, day, k, 'tx') % 600) / 1000;
    const z = Math.floor(i / world.sizeX) + 0.2 + (hash(world.seed, day, k, 'tz') % 600) / 1000;
    if (world.props.some((p) => Math.abs(p.x - x) < 0.8 && Math.abs(p.z - z) < 0.8)) continue;
    world.props.push({ id: game.nextId++, kind: 'clam', x, z, radius: 0 });
    added++;
    have++;
  }
}

/** Re-exported so tests and the page can check a spot without the bag. */
export { standable };
