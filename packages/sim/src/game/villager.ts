// M6: the one neighbour (docs/mvp-plan.md §2.13). The dawn after the first 小屋 goes up, 栗子 (a
// chestnut fox, an original placeholder) rows in from the nearest shore and moves in. A day of hers:
// out of the door at dawn with a small gift left on the step, pottering about within a few columns
// of the hut, coming over once a day to say hello, home again at dusk with the window lit.
// Friendship rises with greetings, talks and gifts, and the gifts she leaves get better with it.
// Deterministic like the rest: her choices come from hash(), her clock is the sim's.

import { hash } from '@hearthfall/style/rand';
import { ITEMS, type ItemId } from '../content/items';
import { PLAYER_RADIUS } from '../player/move';
import { groundY, rayCylinder, type Ray } from '../player/pick';
import { TICK } from '../tick';
import { VITALS } from './survive';
import { DAY_LEN, DAY_SECONDS, partOf } from '../time';
import { columnAt } from '../world/gen';
import type { LootStack, Prop } from '../world/types';
import { frontOf, solidProps } from './build';
import type { Game, GameEvent } from './game';

export type VillagerState = 'arrive' | 'wander' | 'greet' | 'chat' | 'homeward' | 'home';

export interface Villager {
  id: number;
  name: string;
  x: number;
  z: number;
  yaw: number;
  state: VillagerState;
  /** Where she is walking to. */
  gx: number;
  gz: number;
  /** Seconds in this state (or until the next stroll). */
  t: number;
  /** Seconds of walking without getting anywhere. */
  stuck: number;
  hut: number;
  /** Friendship points, 0 … FRIEND.max; a heart every FRIEND.heart. */
  friend: number;
  /** Morning-day numbers (see morningOf) of the last greeting, counted talk, gift left and gift taken. */
  greeted: number;
  talked: number;
  gifted: number;
  given: number;
  /** The gift on the doorstep not yet picked up (prop id), or -1. */
  gift: number;
  /** Where her little boat is pulled up. */
  boat: { x: number; z: number };
}

export const FRIEND = { max: 50, heart: 10, greet: 1, talk: 2, loved: 6, liked: 3, other: 1, rot: -2 } as const;
export const VILLAGER = {
  name: '栗子',
  speed: 1.3,
  hurry: 1.9,
  radius: 0.28,
  top: 1.0,
  /** She strolls within this of her door. */
  roam: 6,
  /** Seeing 小灯 this close in daylight (and not yet today), she comes over. */
  see: 7,
  /** Gap at which she stops to talk. */
  near: 0.9,
  /** Seconds she stands chatting after a hello or a talk. */
  chat: 3.5,
  mood: { greet: 5, talk: 3, loved: 6, liked: 3 },
} as const;

/** Days counted from dawn: the gift and the hello belong to the morning they start on. */
export const morningOf = (t: number): number => Math.floor((t + DAY_LEN.dawn) / DAY_SECONDS);
export const hearts = (v: Villager): number => Math.min(5, Math.floor(v.friend / FRIEND.heart));

const LOVED: ReadonlySet<ItemId> = new Set(['jelly', 'warmstew', 'custard', 'porridge', 'skewer']);
const LIKED: ReadonlySet<ItemId> = new Set(['berry', 'roastberry', 'pinenut', 'roastegg', 'roastclam', 'silk', 'soup', 'hodge']);

/** What she leaves on the step, by hearts. Food comes fresh, clothes new. */
const GIFTS: readonly (readonly (readonly [ItemId, number])[])[] = [
  [['berry', 3], ['twig', 4], ['grass', 5], ['pinecone', 2], ['flint', 2]],
  [['rope', 2], ['board', 1], ['egg', 2], ['roastberry', 2], ['pinenut', 3], ['stone', 4]],
  [['silk', 3], ['jelly', 1], ['warmstew', 1], ['scarf', 1], ['board', 3], ['pinenut', 6]],
];

const findProp = (game: Game, id: number): Prop | undefined => {
  // Props stay sorted by id: a binary search.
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
  return undefined;
};
const dawnStart = (t: number): number => Math.floor(t / DAY_SECONDS) * DAY_SECONDS + DAY_LEN.day + DAY_LEN.dusk + DAY_LEN.night;

/** Her door step: a little out from the hut's front. */
export function doorOf(hut: Pick<Prop, 'x' | 'z' | 'turn'>): { x: number; z: number } {
  return frontOf(hut, 2.0);
}

function walkable(game: Game, x: number, z: number, hut: number): boolean {
  const i = columnAt(game.world, x, z);
  if (i < 0 || game.world.water[i]) return false;
  for (const p of solidProps(game.world.props, game.nextId)) {
    if (p.radius <= 0) continue;
    if (p.id === hut && p.kind !== 'hut') continue;
    const min = p.radius + VILLAGER.radius;
    if (Math.abs(p.x - x) < min && Math.abs(p.z - z) < min && (p.x - x) ** 2 + (p.z - z) ** 2 < min * min) return false;
  }
  return true;
}

/** The shore column nearest the hut, and the water beside it (her boat). */
function landing(game: Game, hut: Prop): { x: number; z: number; boat: { x: number; z: number } } {
  const w = game.world;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < w.sizeX * w.sizeZ; i++) {
    if (w.water[i] || w.coast[i] !== 1) continue;
    const x = (i % w.sizeX) + 0.5;
    const z = Math.floor(i / w.sizeX) + 0.5;
    const d = (x - hut.x) ** 2 + (z - hut.z) ** 2;
    if (d < bestD && walkable(game, x, z, hut.id)) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) {
    const door = doorOf(hut);
    return { ...door, boat: door };
  }
  const x = (best % w.sizeX) + 0.5;
  const z = Math.floor(best / w.sizeX) + 0.5;
  let boat = { x, z };
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    const j = columnAt(w, x + dx, z + dz);
    if (j >= 0 && w.water[j]) {
      boat = { x: x + dx * 0.9, z: z + dz * 0.9 };
      break;
    }
  }
  return { x, z, boat };
}

/** Called when a 小屋 goes up: the first one brings a neighbour at the next dawn. */
export function hutBuilt(game: Game, hut: number): void {
  if (game.villager || game.moveIn) return;
  game.moveIn = { hut, at: game.world.time };
}

function setState(v: Villager, s: VillagerState): void {
  v.state = s;
  v.t = 0;
  v.stuck = 0;
}

function leaveGift(game: Game, v: Villager, hut: Prop, events: GameEvent[]): void {
  const today = morningOf(game.world.time);
  if (v.gifted === today) return;
  v.gifted = today;
  if (v.gift >= 0 && findProp(game, v.gift)) return; // yesterday's is still on the step
  const tier = GIFTS[Math.min(2, Math.floor(hearts(v) / 2))]!;
  const [item, count] = tier[hash(game.world.seed, today, v.id, 'gift') % tier.length]!;
  const def = ITEMS[item];
  const loot: LootStack = { item, count };
  if (def.durability !== undefined) loot.durability = def.durability;
  if (def.food) loot.fresh = 1;
  const at = frontOf(hut, 2.55);
  const side = frontOf({ x: 0, z: 0, turn: (hut.turn ?? 0) + 1 }, 0.5);
  const id = game.nextId++;
  // The props stay sorted by id: a new one always goes on the end.
  game.world.props.push({ id, kind: 'drop', x: at.x + side.x, z: at.z + side.z, radius: 0, loot: [loot] });
  v.gift = id;
  events.push({ type: 'added', id }, { type: 'villager', what: 'gift', item, count });
}

function strollGoal(game: Game, v: Villager, hut: Prop): void {
  const door = doorOf(hut);
  const k = Math.round(game.world.time / TICK);
  for (let tries = 0; tries < 6; tries++) {
    const a = (hash(game.world.seed, v.id, k, tries, 'stroll') % 3600) / 3600 * Math.PI * 2;
    const r = 1 + (hash(game.world.seed, v.id, k, tries, 'far') % 1000) / 1000 * (VILLAGER.roam - 1);
    const x = door.x + Math.cos(a) * r;
    const z = door.z + Math.sin(a) * r;
    if (walkable(game, x, z, hut.id)) {
      v.gx = x;
      v.gz = z;
      return;
    }
  }
  v.gx = door.x;
  v.gz = door.z;
}

/** One step toward her goal. True when she is there. */
function walk(game: Game, v: Villager, speed: number, stopAt = 0.06): boolean {
  const dx = v.gx - v.x;
  const dz = v.gz - v.z;
  const len = Math.hypot(dx, dz);
  if (len <= stopAt) return true;
  const s = Math.min(len - stopAt * 0.5, speed * TICK);
  const ux = dx / len;
  const uz = dz / len;
  v.yaw = Math.atan2(ux, uz);
  const moved =
    (walkable(game, v.x + ux * s, v.z + uz * s, v.hut) && ((v.x += ux * s), (v.z += uz * s), true)) ||
    (walkable(game, v.x + ux * s, v.z, v.hut) && ((v.x += ux * s), true)) ||
    (walkable(game, v.x, v.z + uz * s, v.hut) && ((v.z += uz * s), true));
  if (!moved) v.stuck += TICK;
  // A neighbour always finds her way: after a while stuck she slips round whatever it is.
  if (v.stuck > 4) {
    v.x = v.gx;
    v.z = v.gz;
    v.stuck = 0;
    return true;
  }
  return Math.hypot(v.gx - v.x, v.gz - v.z) <= stopAt;
}

const gapToPlayer = (game: Game, v: Villager): number =>
  Math.hypot(game.world.player.x - v.x, game.world.player.z - v.z) - VILLAGER.radius - PLAYER_RADIUS;

/** Once a tick, after the creatures. */
export function stepVillager(game: Game, events: GameEvent[]): void {
  const t = game.world.time;
  const part = partOf(t);
  if (!game.villager) {
    const m = game.moveIn;
    if (!m || part !== 'dawn' || dawnStart(t) < m.at) return;
    const hut = findProp(game, m.hut) ?? game.world.props.find((p) => p.kind === 'hut');
    if (!hut) {
      game.moveIn = null;
      return;
    }
    const land = landing(game, hut);
    const door = doorOf(hut);
    game.villager = {
      id: game.nextId++, name: VILLAGER.name, x: land.x, z: land.z, yaw: 0, state: 'arrive', gx: door.x, gz: door.z, t: 0, stuck: 0,
      hut: hut.id, friend: 0, greeted: -1, talked: -1, gifted: -1, given: -1, gift: -1, boat: land.boat,
    };
    game.moveIn = null;
    events.push({ type: 'villager', what: 'arrived' });
    return;
  }
  const v = game.villager;
  const hut = findProp(game, v.hut);
  if (!hut) return;
  v.t += TICK;
  const evening = part === 'dusk' || part === 'night';
  const p = game.world.player;
  const today = morningOf(t);
  switch (v.state) {
    case 'home':
      if (!evening) {
        const door = doorOf(hut);
        v.x = door.x;
        v.z = door.z;
        v.yaw = Math.atan2(door.x - hut.x, door.z - hut.z);
        setState(v, 'wander');
        v.t = -2; // a moment on the step first
        v.gx = v.x;
        v.gz = v.z;
        events.push({ type: 'changed', id: hut.id }, { type: 'villager', what: 'out' });
        leaveGift(game, v, hut, events);
      }
      return;
    case 'arrive':
      if (walk(game, v, VILLAGER.speed, 0.1)) {
        setState(v, 'wander');
        events.push({ type: 'villager', what: 'settled' });
        leaveGift(game, v, hut, events);
      }
      return;
    case 'homeward':
      if (walk(game, v, VILLAGER.speed, 0.1)) {
        setState(v, 'home');
        events.push({ type: 'changed', id: hut.id }, { type: 'villager', what: 'home' });
      }
      return;
  }
  if (evening) {
    const door = doorOf(hut);
    v.gx = door.x;
    v.gz = door.z;
    setState(v, 'homeward');
    return;
  }
  const free = !game.ghost && !game.sleep && !game.over;
  if (v.state === 'wander' && free && v.greeted !== today && Math.hypot(p.x - v.x, p.z - v.z) < VILLAGER.see) setState(v, 'greet');
  if (v.state === 'greet') {
    v.gx = p.x;
    v.gz = p.z;
    if (!free || v.t > 20) {
      setState(v, 'wander');
      return;
    }
    walk(game, v, VILLAGER.hurry, 0);
    if (gapToPlayer(game, v) <= VILLAGER.near) {
      v.greeted = today;
      v.friend = Math.min(FRIEND.max, v.friend + FRIEND.greet);
      game.vitals.mood = Math.min(VITALS.mood, game.vitals.mood + VILLAGER.mood.greet);
      setState(v, 'chat');
      v.yaw = Math.atan2(p.x - v.x, p.z - v.z);
      events.push({ type: 'villager', what: 'greet', line: lineFor(game, v, 'greet') });
    }
    return;
  }
  if (v.state === 'chat') {
    v.yaw = Math.atan2(p.x - v.x, p.z - v.z);
    if (v.t >= VILLAGER.chat) setState(v, 'wander');
    return;
  }
  // Strolling: a few seconds' walk, a few seconds' rest.
  if (v.t < 0) return;
  if (walk(game, v, VILLAGER.speed)) {
    if (v.t > 3 + (hash(game.world.seed, v.id, Math.floor(t), 'rest') % 4)) {
      strollGoal(game, v, hut);
      v.t = 0;
    }
  } else if (v.t > 12) {
    strollGoal(game, v, hut);
    v.t = 0;
  }
}

// ---------------------------------------------------------------- talking and gifts

const LINES = {
  greet: [
    ['早呀！今天也要好好吃饭哦。', '哎，你好你好！我还在认路呢。', '早上的风有海的味道。'],
    ['你来啦！我刚才在数蘑菇……数乱了。', '今天的天看起来很适合晒被子。', '嘿！要不要一起看看云？'],
    ['我就知道你会来！', '有你这个邻居，岛上一点都不冷清。', '早呀，好朋友！门口的礼物看到没？'],
  ],
  talk: [
    ['我是坐小船来的，船桨还是自己削的。', '晚上别走太远，夜雾会把人送回火边的。', '你的小屋好结实，我住得很安心。'],
    ['松果放在火边烤一烤，就是香香的松子。', '跳跳兔胆子小，套子要放得离洞近一点。', '下雨天火烧得快，多备点柴。'],
    ['认识你真好。', '霜季来了记得戴围巾，我织的那种也行。', '以后我们在门口种一排树吧！'],
  ],
  rain: ['雨点打在屋顶上，咚咚的，好听。', '下雨了，别着凉。'],
  frost: ['好冷呀，尾巴都要冻住了。', '霜季的夜很长，靠着火待着。'],
} as const;

export function lineFor(game: Game, v: Villager, kind: 'greet' | 'talk'): string {
  const seed = hash(game.world.seed, morningOf(game.world.time), v.id, kind, Math.floor(game.world.time / 7));
  if (kind === 'talk' && game.weather.kind === 'rain' && seed % 3 === 0) return LINES.rain[seed % LINES.rain.length]!;
  if (kind === 'talk' && game.season === 'frost' && seed % 3 === 1) return LINES.frost[seed % LINES.frost.length]!;
  const tier = LINES[kind][Math.min(2, Math.floor(hearts(v) / 2))]!;
  return tier[seed % tier.length]!;
}

/** Whether she can talk now (not indoors, not just arrived), or the note why not. */
export function villagerBusy(v: Villager | null): 'noVillager' | 'villagerHome' | null {
  if (!v) return 'noVillager';
  if (v.state === 'home' || v.state === 'homeward' || v.state === 'arrive') return 'villagerHome';
  return null;
}

export function talk(game: Game, events: GameEvent[]): void {
  const v = game.villager!;
  const today = morningOf(game.world.time);
  const first = v.talked !== today;
  if (first) {
    v.talked = today;
    v.friend = Math.min(FRIEND.max, v.friend + FRIEND.talk);
    game.vitals.mood = Math.min(VITALS.mood, game.vitals.mood + VILLAGER.mood.talk);
  }
  // A talk counts as today's hello too.
  v.greeted = today;
  setState(v, 'chat');
  events.push({ type: 'villager', what: 'talk', line: lineFor(game, v, 'talk'), first });
}

/** She takes one of the item (once a day); how much she likes it moves the friendship. */
export function receive(game: Game, item: ItemId, events: GameEvent[]): boolean {
  const v = game.villager!;
  const today = morningOf(game.world.time);
  if (v.given === today) return false;
  v.given = today;
  const how = item === 'rot' ? 'yuck' : LOVED.has(item) ? 'loved' : LIKED.has(item) || ITEMS[item].food ? 'liked' : 'other';
  const add = how === 'yuck' ? FRIEND.rot : how === 'loved' ? FRIEND.loved : how === 'liked' ? FRIEND.liked : FRIEND.other;
  v.friend = Math.max(0, Math.min(FRIEND.max, v.friend + add));
  if (how === 'loved' || how === 'liked') game.vitals.mood = Math.min(VITALS.mood, game.vitals.mood + VILLAGER.mood[how]);
  setState(v, 'chat');
  events.push({ type: 'villager', what: 'given', item, how });
  return true;
}

export function pickVillager(game: Game, ray: Ray): { id: number; t: number } | null {
  const v = game.villager;
  if (!v || v.state === 'home') return null;
  const gy = groundY(game.world, v.x, v.z);
  const t = rayCylinder(ray, v.x, v.z, VILLAGER.radius + 0.12, gy, gy + VILLAGER.top);
  return t !== null && t > 0.05 ? { id: v.id, t } : null;
}
