// M4 creatures (docs/mvp-plan.md §2.10): 跳跳兔 (prey), 刺背猪 (neutral), 夜爬虫 (hostile at night
// and near its 丝团巢), their homes, a layered state machine that decides every 0.25 s, spawning,
// and combat both ways (wind-up, cooldown, armor, hit-stun, knockback, drops).
// Deterministic like the rest of the sim: every roll is hash(), mobs tick in id order.

import { builtProps } from './build';
import { hash } from '@hearthfall/style/rand';
import { ITEMS, type ItemId } from '../content/items';
import { PLAYER_RADIUS, WALK_SPEED, moveBy } from '../player/move';
import { groundY, rayCylinder, type Ray } from '../player/pick';
import { TICK } from '../tick';
import { partOf } from '../time';
import { columnAt } from '../world/gen';
import { BIOME, type LootStack, type Prop } from '../world/types';
import type { Action, Game, GameEvent } from './game';

export type MobKind = 'rabbit' | 'boar' | 'crawler';
/**
 * The layers of the state machine: wander / graze (forage) / flee / chase / windup (attack) /
 * home (going back) / hide (inside a burrow or nest) / rest (a boar asleep on its feet at night).
 */
export type MobState = 'wander' | 'graze' | 'flee' | 'chase' | 'windup' | 'home' | 'hide' | 'rest';

export interface Mob {
  id: number;
  kind: MobKind;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  state: MobState;
  /** Seconds in the current state. */
  t: number;
  /** Where it is heading. */
  gx: number;
  gz: number;
  /** Its burrow or nest prop (-1 for a boar, whose home is its herd's spot). */
  home: number;
  hx: number;
  hz: number;
  /** Seconds left of being cross (a hit boar chases for 30 s). */
  angry: number;
  /** Seconds left of hit-stun, and until it may wind up again. */
  stun: number;
  cool: number;
  /** Knockback velocity, units per second, fading fast. */
  kx: number;
  kz: number;
  /** In its burrow or nest: not drawn, not hit. */
  hidden: boolean;
  /** Seconds since it was last hit (the page flashes it). */
  hurt: number;
}

export interface MobDef {
  hp: number;
  walk: number;
  run: number;
  radius: number;
  /** Perception radius. */
  sense: number;
  /** Its bite or charge: damage, the body gap it reaches across, wind-up and cooldown seconds. */
  damage: number;
  reach: number;
  windup: number;
  cool: number;
  /** Seconds it stays cross once hit. */
  angry: number;
  /** Knockback taken, as a share (heavy things barely move). */
  knock: number;
  /** Item, count, percent chance. */
  drops: readonly (readonly [ItemId, number, number])[];
  /** How tall a click on it is. */
  top: number;
}

export const MOBS: Record<MobKind, MobDef> = {
  rabbit: { hp: 15, walk: 1.4, run: 3.0, radius: 0.22, sense: 4, damage: 0, reach: 0, windup: 0, cool: 0, angry: 0, knock: 1, drops: [['morsel', 1, 100]], top: 0.45 },
  boar: { hp: 100, walk: 0.7, run: 2.0, radius: 0.42, sense: 6, damage: 12, reach: 0.5, windup: 0.6, cool: 2, angry: 30, knock: 0.4, drops: [['meat', 2, 100], ['bristle', 1, 100]], top: 0.8 },
  crawler: { hp: 100, walk: 1.0, run: 2.0, radius: 0.3, sense: 7, damage: 10, reach: 0.45, windup: 0.5, cool: 1.5, angry: 20, knock: 1, drops: [['silk', 1, 100], ['morsel', 1, 50]], top: 0.55 },
};

export const COMBAT = {
  /** Bare hands. */
  fists: { damage: 4, reach: 0.35 },
  /** The player's wind-up: a swing lands this long after it starts, then the next begins. */
  swing: 0.4,
  /** A blow already on its way still lands this much past its reach (a lunge). */
  slack: 0.2,
  /** Hit-stun, both ways, and the knockback push in units per second (fades ×0.7 a tick). */
  stun: 0.3,
  knock: 4,
  /** Decide every 0.25 s; beyond 2 chunks from 小灯, everything at 1 Hz. */
  thinkTicks: 5,
  farTicks: 20,
  far: 32,
  /** Inside this of a 丝团巢 its crawlers are hostile by day too. */
  nestAggro: 6,
  /** A hostile within this many units weighs on her mood. */
  scary: 6,
  cap: 150,
} as const;

/** M5: the 草绳套. A rabbit whose middle comes this close to an empty one is caught; four catches wear it out. */
export const TRAP = { reach: 0.3, uses: 4 } as const;

export const SPAWN = {
  burrows: 5,
  perBurrow: 2,
  herds: 3,
  perHerd: 2,
  nests: 3,
  maxNests: 6,
  /** Crawlers a nest tops itself up to at dusk on day index d. */
  perNest: (day: number): number => Math.min(4, 2 + Math.floor(day / 2)),
} as const;

const dist = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz);

export function mobById(game: Game, id: number): Mob | undefined {
  return game.mobs.find((m) => m.id === id);
}

export function spawnMob(game: Game, kind: MobKind, x: number, z: number, home = -1): Mob {
  const m: Mob = {
    id: game.nextId++, kind, x, z, yaw: 0, hp: MOBS[kind].hp, state: 'wander', t: 0, gx: x, gz: z,
    home, hx: x, hz: z, angry: 0, stun: 0, cool: 0, kx: 0, kz: 0, hidden: false, hurt: 99,
  };
  game.mobs.push(m);
  return m;
}

function land(game: Game, x: number, z: number): boolean {
  const i = columnAt(game.world, x, z);
  return i >= 0 && !game.world.water[i];
}

/** A clear spot of one of `biomes`, at least `away` from the spawn. Deterministic by salt. */
function findSpot(game: Game, biomes: readonly number[], away: number, salt: string): { x: number; z: number } | null {
  const w = game.world;
  const cells = w.sizeX * w.sizeZ;
  for (let k = 0; k < 600; k++) {
    const i = hash(w.seed, k, salt) % cells;
    if (w.water[i] || !biomes.includes(w.biome[i]!) || w.coast[i]! < 2) continue;
    const x = (i % w.sizeX) + 0.5;
    const z = Math.floor(i / w.sizeX) + 0.5;
    if (dist(x, z, game.spawn.x, game.spawn.z) < away) continue;
    if (w.props.some((p) => Math.abs(p.x - x) < 1.4 && Math.abs(p.z - z) < 1.4)) continue;
    // Homes and herds keep well apart, so each has its own patch.
    if (w.props.some((p) => (p.kind === 'nest' || p.kind === 'burrow') && Math.hypot(p.x - x, p.z - z) < 8)) continue;
    if (game.herds.some((h) => Math.hypot(h.x - x, h.z - z) < 8)) continue;
    return { x, z };
  }
  return null;
}

function addHome(game: Game, kind: 'burrow' | 'nest', at: { x: number; z: number }, events?: GameEvent[]): number {
  const id = game.nextId++;
  game.world.props.push({ id, kind, x: at.x, z: at.z, radius: kind === 'nest' ? 0.5 : 0 });
  // The page draws props as they are added, so a home must announce itself like any other.
  events?.push({ type: 'added', id });
  return id;
}

/** Day one: burrows on the grass, boar herds a little further out, 丝团巢 in the woods. */
export function populate(game: Game, events?: GameEvent[]): void {
  for (let b = 0; b < SPAWN.burrows; b++) {
    const at = findSpot(game, [BIOME.grass], 8, `burrow${b}`);
    if (!at) continue;
    const id = addHome(game, 'burrow', at, events);
    for (let r = 0; r < SPAWN.perBurrow; r++) spawnMob(game, 'rabbit', at.x + (r ? 0.6 : -0.6), at.z + 0.4, id);
  }
  for (let h = 0; h < SPAWN.herds; h++) {
    const at = findSpot(game, [BIOME.grass], 14, `herd${h}`);
    if (!at) continue;
    game.herds.push(at);
    for (let r = 0; r < SPAWN.perHerd; r++) spawnMob(game, 'boar', at.x + r * 0.9, at.z, -1).hx = at.x;
  }
  for (let n = 0; n < SPAWN.nests; n++) addNest(game, n, events);
}

function addNest(game: Game, n: number, events?: GameEvent[]): void {
  const at = findSpot(game, [BIOME.wood], 20, `nest${n}`) ?? findSpot(game, [BIOME.grass, BIOME.rock], 20, `nest${n}b`);
  if (!at) return;
  const id = addHome(game, 'nest', at, events);
  for (let c = 0; c < 2 && game.mobs.length < COMBAT.cap; c++) hideIn(spawnMob(game, 'crawler', at.x, at.z, id));
}

function hideIn(m: Mob): void {
  m.hidden = true;
  m.state = 'hide';
  m.t = 0;
  m.x = m.hx;
  m.z = m.hz;
}

/** Each dusk: nests and burrows top themselves up, more as the days go by; a new nest every third day. */
export function duskSpawn(game: Game, day: number, events?: GameEvent[]): void {
  const nests = game.world.props.filter((p) => p.kind === 'nest');
  if (day >= 3 && day % 3 === 0 && nests.length < SPAWN.maxNests && game.mobs.length < COMBAT.cap) addNest(game, 100 + day, events);
  for (const p of game.world.props) {
    if (p.kind !== 'nest' && p.kind !== 'burrow') continue;
    const want = p.kind === 'nest' ? SPAWN.perNest(day) : SPAWN.perBurrow;
    let have = game.mobs.filter((m) => m.home === p.id).length;
    while (have < want && game.mobs.length < COMBAT.cap) {
      const m = spawnMob(game, p.kind === 'nest' ? 'crawler' : 'rabbit', p.x, p.z, p.id);
      if (p.kind === 'burrow') hideIn(m);
      have++;
    }
  }
  game.herds.forEach((h, i) => {
    const near = game.mobs.filter((m) => m.kind === 'boar' && m.hx === h.x && m.hz === h.z).length;
    // One boar back per herd per day at most: they come over from the other side of the island.
    if (near < SPAWN.perHerd && game.mobs.length < COMBAT.cap && hash(game.world.seed, day, i, 'herd') % 2 === 0) {
      const m = spawnMob(game, 'boar', h.x, h.z, -1);
      m.hx = h.x;
      m.hz = h.z;
    }
  });
}

/** M5: a 丝团巢 under attack: its crawlers come out, cross. */
export function rouse(game: Game, nest: number): void {
  for (const m of game.mobs) {
    if (m.home !== nest || m.kind !== 'crawler') continue;
    m.hidden = false;
    m.angry = MOBS.crawler.angry;
    if (m.state === 'hide' || m.state === 'home') setState(m, 'wander');
  }
}

/** M5: a home torn down. Its creatures stay where they are, homeless (see `stray`). */
export function unhome(game: Game, home: number): void {
  for (const m of game.mobs) {
    if (m.home !== home) continue;
    m.home = -1;
    if (m.hidden) {
      m.hidden = false;
      setState(m, m.kind === 'rabbit' ? 'flee' : 'wander');
    }
  }
}

/**
 * Homeless rabbits and crawlers wander off the map when it is time to be home (rabbits at dusk,
 * crawlers by day) and she is not near enough to see them go.
 */
const STRAY_GONE = 12;
function stray(game: Game, m: Mob, dark: boolean): boolean {
  if (m.home >= 0 || m.kind === 'boar' || (m.kind === 'rabbit') !== dark || m.angry > 0) return false;
  return dist(m.x, m.z, game.world.player.x, game.world.player.z) > STRAY_GONE;
}

/** Hostile now: what makes her uneasy and what the page outlines in red. */
export function isHostile(m: Mob): boolean {
  if (m.hidden) return false;
  if (m.kind === 'boar') return m.angry > 0;
  return m.kind === 'crawler' && (m.state === 'chase' || m.state === 'windup');
}

export function hostileNear(game: Game): boolean {
  const { x, z } = game.world.player;
  return game.mobs.some((m) => isHostile(m) && dist(m.x, m.z, x, z) <= COMBAT.scary);
}

/** Damage and reach of what is in her hand now. */
export function weaponOf(game: Game): { damage: number; reach: number } {
  const hand = game.inv.hand;
  return (hand && ITEMS[hand.item].weapon) || COMBAT.fists;
}

const gapTo = (game: Game, m: Mob): number => dist(m.x, m.z, game.world.player.x, game.world.player.z) - MOBS[m.kind].radius - PLAYER_RADIUS;

// ---------------------------------------------------------------- the creatures' tick

export function stepMobs(game: Game, events: GameEvent[]): void {
  const n = Math.round(game.world.time / TICK);
  const p = game.world.player;
  // Empty snares, gathered once a tick (usually none).
  let traps: Prop[] | null = null;
  for (const prop of game.world.props) {
    if (prop.kind === 'trap' && !prop.loot?.length) (traps ??= []).push(prop);
  }
  walls = builtProps(game.world.props, game.nextId);
  for (const m of game.mobs.slice()) {
    const far = dist(m.x, m.z, p.x, p.z) > COMBAT.far;
    if (far && (n + m.id) % COMBAT.farTicks !== 0) continue;
    const dt = far ? COMBAT.farTicks * TICK : TICK;
    m.t += dt;
    m.hurt += dt;
    m.cool = Math.max(0, m.cool - dt);
    m.stun = Math.max(0, m.stun - dt);
    m.angry = Math.max(0, m.angry - dt);
    if (m.kx !== 0 || m.kz !== 0) {
      step(game, m, m.kx * dt, m.kz * dt);
      m.kx *= 0.7;
      m.kz *= 0.7;
      if (Math.hypot(m.kx, m.kz) < 0.05) m.kx = m.kz = 0;
    }
    if (m.stun > 0 || (m.hidden && (n + m.id) % COMBAT.thinkTicks !== 0 && !far)) continue;
    if (m.state === 'windup') {
      if (m.t + 1e-9 >= MOBS[m.kind].windup) strike(game, m, events);
      continue;
    }
    if (far || (n + m.id) % COMBAT.thinkTicks === 0) {
      if (stray(game, m, partOf(game.world.time) === 'night' || partOf(game.world.time) === 'dusk')) {
        game.mobs.splice(game.mobs.indexOf(m), 1);
        continue;
      }
      think(game, m);
    }
    const ox = m.x;
    const oz = m.z;
    walk(game, m, dt);
    if (traps && m.kind === 'rabbit' && !m.hidden) snare(game, m, ox, oz, traps, events);
  }
}

/** A rabbit running over an empty 草绳套 is caught: it leaves the island's creatures and lies in the snare. */
function snare(game: Game, m: Mob, ox: number, oz: number, traps: Prop[], events: GameEvent[]): void {
  // Along the whole step, so a far rabbit's one-second stride cannot hop clean over it.
  const sx = m.x - ox;
  const sz = m.z - oz;
  const len2 = sx * sx + sz * sz;
  for (let i = 0; i < traps.length; i++) {
    const t = traps[i]!;
    if (t.x < Math.min(ox, m.x) - TRAP.reach || t.x > Math.max(ox, m.x) + TRAP.reach || t.z < Math.min(oz, m.z) - TRAP.reach || t.z > Math.max(oz, m.z) + TRAP.reach) continue;
    const k = len2 > 0 ? Math.max(0, Math.min(1, ((t.x - ox) * sx + (t.z - oz) * sz) / len2)) : 0;
    if (dist(t.x, t.z, ox + sx * k, oz + sz * k) > TRAP.reach) continue;
    game.mobs.splice(game.mobs.indexOf(m), 1);
    t.loot = MOBS.rabbit.drops.map(([item, count]) => ({ item, count }));
    traps.splice(i, 1);
    events.push({ type: 'snared', id: m.id, trap: t.id, kind: m.kind }, { type: 'changed', id: t.id });
    if (game.action?.verb === 'attack' && game.action.target === m.id) game.action = null;
    return;
  }
}

function setState(m: Mob, s: MobState): void {
  if (m.state !== s) {
    m.state = s;
    m.t = 0;
  }
}

/** A new spot to amble to within `r` of home. */
function roam(game: Game, m: Mob, r: number): void {
  const k = Math.round(game.world.time * 4);
  const a = ((hash(game.world.seed, m.id, k, 'ra') % 1000) / 1000) * Math.PI * 2;
  const d = r * (0.3 + ((hash(game.world.seed, m.id, k, 'rd') % 1000) / 1000) * 0.7);
  m.gx = m.hx + Math.cos(a) * d;
  m.gz = m.hz + Math.sin(a) * d;
}

function think(game: Game, m: Mob): void {
  const def = MOBS[m.kind];
  const part = partOf(game.world.time);
  const dark = part === 'night' || part === 'dusk';
  const p = game.world.player;
  const alive = !game.ghost && !game.over;
  const pd = dist(m.x, m.z, p.x, p.z);
  const roll = (salt: string, mod: number): number => hash(game.world.seed, m.id, Math.round(game.world.time * 4), salt) % mod;

  if (m.kind === 'rabbit') {
    if (m.hidden) {
      // Out again by day once she has gone (or after a while if she waits).
      if (dark || m.t < 8 || (alive && pd < def.sense + 3)) return;
      m.hidden = false;
      setState(m, 'wander');
      roam(game, m, 4);
      return;
    }
    if (dark) {
      setState(m, 'home');
      m.gx = m.hx;
      m.gz = m.hz;
      return;
    }
    const toBurrow = m.state === 'flee' && m.gx === m.hx && m.gz === m.hz && m.home >= 0;
    if (toBurrow) return; // keep running till it is in
    if (alive && (pd < def.sense || (m.state === 'flee' && pd < def.sense + 2))) {
      setState(m, 'flee');
      const ax = (m.x - p.x) / (pd || 1);
      const az = (m.z - p.z) / (pd || 1);
      const hd = dist(m.x, m.z, m.hx, m.hz);
      const toHomeAway = hd > 0.01 ? ((m.hx - m.x) * ax + (m.hz - m.z) * az) / hd : 1;
      if (hd < 6 && toHomeAway > -0.3) {
        m.gx = m.hx;
        m.gz = m.hz;
      } else {
        m.gx = m.x + ax * 4;
        m.gz = m.z + az * 4;
      }
      return;
    }
    if (m.state === 'flee' || m.state === 'home' || (m.state === 'graze' && m.t > 2 + roll('g', 3)) || (m.state === 'wander' && (m.t > 4 || dist(m.x, m.z, m.gx, m.gz) < 0.2))) {
      if (m.state === 'wander' && roll('pause', 2) === 0) setState(m, 'graze');
      else {
        setState(m, 'wander');
        m.t = 0;
        roam(game, m, 4);
      }
    }
    return;
  }

  if (m.kind === 'crawler' && m.hidden) {
    if (!dark && !(alive && dist(p.x, p.z, m.hx, m.hz) < COMBAT.nestAggro)) return;
    m.hidden = false;
    setState(m, 'wander');
    roam(game, m, 3);
  }

  const cross =
    m.kind === 'boar'
      ? m.angry > 0
      : dark || m.angry > 0 || (m.home >= 0 && dist(p.x, p.z, m.hx, m.hz) < COMBAT.nestAggro);
  const sense = m.kind === 'boar' ? 20 : part === 'night' ? def.sense + 2 : def.sense;
  const leash = m.kind === 'crawler' ? dist(m.x, m.z, m.hx, m.hz) < 24 || part === 'night' : true;
  if (alive && cross && pd < sense && leash) {
    setState(m, 'chase');
    if (gapTo(game, m) <= def.reach && m.cool <= 0) {
      setState(m, 'windup');
      m.yaw = Math.atan2(p.x - m.x, p.z - m.z);
    }
    return;
  }
  if (m.kind === 'boar') {
    if (m.angry > 0 && pd >= sense) m.angry = 0;
    if (part === 'night') {
      setState(m, 'rest');
      return;
    }
    if (m.state === 'chase' || m.state === 'rest' || (m.state === 'graze' && m.t > 3 + roll('g', 4)) || (m.state === 'wander' && (m.t > 6 || dist(m.x, m.z, m.gx, m.gz) < 0.2))) {
      if (m.state === 'wander') setState(m, 'graze');
      else {
        setState(m, 'wander');
        m.t = 0;
        roam(game, m, 5);
      }
    }
    return;
  }
  // Crawler, calm: by day it goes back in; at night it creeps round the nest.
  if (!dark) {
    setState(m, 'home');
    m.gx = m.hx;
    m.gz = m.hz;
    return;
  }
  if (m.state !== 'wander' || m.t > 4 || dist(m.x, m.z, m.gx, m.gz) < 0.2) {
    setState(m, 'wander');
    m.t = 0;
    roam(game, m, 5);
  }
}

function speedOf(m: Mob): number {
  const def = MOBS[m.kind];
  switch (m.state) {
    case 'flee':
    case 'chase':
      return def.run;
    case 'home':
      return m.kind === 'rabbit' ? def.run * 0.8 : def.walk * 1.4;
    case 'wander':
      return def.walk;
    default:
      return 0;
  }
}

function walk(game: Game, m: Mob, dt: number): void {
  if (m.hidden) return;
  if (m.state === 'chase') {
    m.gx = game.world.player.x;
    m.gz = game.world.player.z;
    if (gapTo(game, m) <= MOBS[m.kind].reach * 0.8) {
      m.yaw = Math.atan2(m.gx - m.x, m.gz - m.z);
      return;
    }
  }
  const speed = speedOf(m);
  if (speed <= 0) return;
  const dx = m.gx - m.x;
  const dz = m.gz - m.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) {
    arrive(m);
    return;
  }
  const s = Math.min(len, speed * dt);
  m.yaw = Math.atan2(dx, dz);
  if (!step(game, m, (dx / len) * s, (dz / len) * s)) m.t += 10; // blocked: pick again soon
  if (len - s < 0.05) arrive(m);
}

function arrive(m: Mob): void {
  if (m.state === 'home' || (m.state === 'flee' && m.gx === m.hx && m.gz === m.hz && m.home >= 0)) {
    if (m.home >= 0 && (m.kind === 'rabbit' || m.angry <= 0)) hideIn(m);
  }
}

/** M6: what she built that creatures cannot pass (fences, the hut, chests), gathered once a tick. */
let walls: readonly Prop[] = [];

function walled(m: Mob, x: number, z: number): boolean {
  const r = MOBS[m.kind].radius;
  for (const w of walls) {
    const min = w.radius + r;
    const d2 = (w.x - x) ** 2 + (w.z - z) ** 2;
    if (d2 >= min * min) continue;
    // Already inside (put down on top of it): let it walk out.
    if ((w.x - m.x) ** 2 + (w.z - m.z) ** 2 < min * min && d2 > (w.x - m.x) ** 2 + (w.z - m.z) ** 2) continue;
    return true;
  }
  return false;
}

/** Moves on land only (creatures slip between props); water stops them, and from M6 her walls. */
function step(game: Game, m: Mob, dx: number, dz: number): boolean {
  const ok = (x: number, z: number): boolean => land(game, x, z) && (walls.length === 0 || !walled(m, x, z));
  if (ok(m.x + dx, m.z + dz)) {
    m.x += dx;
    m.z += dz;
    return true;
  }
  if (ok(m.x + dx, m.z)) {
    m.x += dx;
    return true;
  }
  if (ok(m.x, m.z + dz)) {
    m.z += dz;
    return true;
  }
  return false;
}

/** The end of a wind-up: it lands if she is still within reach (plus the lunge). */
function strike(game: Game, m: Mob, events: GameEvent[]): void {
  const def = MOBS[m.kind];
  setState(m, 'chase');
  m.cool = def.cool;
  if (game.ghost || game.over) return;
  if (gapTo(game, m) > def.reach + COMBAT.slack) {
    events.push({ type: 'missed', id: m.id });
    return;
  }
  hurtPlayer(game, def.damage, m, events);
}

export function hurtPlayer(game: Game, damage: number, m: Mob, events: GameEvent[]): void {
  let d = damage;
  // A bite wakes her (M5).
  if (game.sleep) {
    game.sleep = null;
    events.push({ type: 'sleep', asleep: false }, { type: 'note', note: 'wokeHurt' });
  }
  const body = game.inv.body;
  const share = body ? ITEMS[body.item].armor : undefined;
  if (body && share) {
    const absorbed = d * share;
    d -= absorbed;
    body.durability = (body.durability ?? ITEMS[body.item].durability ?? 1) - absorbed;
    if (body.durability <= 1e-6) {
      game.inv.body = null;
      events.push({ type: 'broke', item: body.item });
    }
  }
  game.vitals.health = Math.max(0, game.vitals.health - d);
  game.stun = COMBAT.stun;
  game.action = null;
  const p = game.world.player;
  const len = dist(p.x, p.z, m.x, m.z) || 1;
  game.knock = { x: ((p.x - m.x) / len) * COMBAT.knock, z: ((p.z - m.z) / len) * COMBAT.knock };
  events.push({ type: 'hurt', amount: d, from: m.id });
}

/** Her stun and knockback, once a tick (before she may move). True while stunned. */
export function stagger(game: Game): boolean {
  const k = game.knock;
  if (k) {
    moveBy(game.world, k.x * TICK, 0);
    moveBy(game.world, 0, k.z * TICK);
    k.x *= 0.7;
    k.z *= 0.7;
    if (Math.hypot(k.x, k.z) < 0.05) game.knock = null;
  }
  if (game.stun <= 0) return false;
  game.stun = Math.max(0, game.stun - TICK);
  return true;
}

// ---------------------------------------------------------------- her side

/** The attack action: walk into reach, wind up, land the blow, again until it falls or she moves. */
export function fight(game: Game, action: Action, events: GameEvent[]): void {
  const m = mobById(game, action.target);
  if (!m || m.hidden) {
    game.action = null;
    return;
  }
  const p = game.world.player;
  const w = weaponOf(game);
  const gap = gapTo(game, m);
  const dx = m.x - p.x;
  const dz = m.z - p.z;
  const len = Math.hypot(dx, dz) || 1;
  p.yaw = Math.atan2(dx / len, dz / len);
  if (action.t === 0 && gap > w.reach) {
    moveBy(game.world, (dx / len) * WALK_SPEED * TICK, 0);
    moveBy(game.world, 0, (dz / len) * WALK_SPEED * TICK);
    if (gap > action.lastGap - WALK_SPEED * TICK * 0.25) action.stuck += TICK;
    else action.stuck = 0;
    action.lastGap = Math.min(action.lastGap, gap);
    if (action.stuck >= 3) {
      events.push({ type: 'note', note: 'blocked' });
      game.action = null;
    }
    return;
  }
  action.t += TICK;
  if (action.t + 1e-9 < COMBAT.swing) return;
  action.t = 0;
  action.lastGap = Infinity;
  if (gap > w.reach + COMBAT.slack) return; // it slipped away: walk after it again
  const hand = game.inv.hand;
  if (hand && ITEMS[hand.item].weapon && hand.durability !== undefined) {
    hand.durability -= 1;
    if (hand.durability <= 0) {
      game.inv.hand = null;
      events.push({ type: 'broke', item: hand.item });
    }
  }
  hitMob(game, m, w.damage, events);
}

export function hitMob(game: Game, m: Mob, damage: number, events: GameEvent[]): void {
  const def = MOBS[m.kind];
  const p = game.world.player;
  m.hp -= damage;
  m.hurt = 0;
  // A wind-up already under way is not broken off and not pushed back: it still lands (m4-notes).
  if (m.state !== 'windup') {
    m.stun = COMBAT.stun;
    const len = dist(m.x, m.z, p.x, p.z) || 1;
    m.kx = ((m.x - p.x) / len) * COMBAT.knock * def.knock;
    m.kz = ((m.z - p.z) / len) * COMBAT.knock * def.knock;
  }
  if (def.angry > 0) m.angry = def.angry;
  if (m.hidden) m.hidden = false;
  events.push({ type: 'struck', id: m.id, damage });
  if (m.hp > 0) return;
  game.mobs.splice(game.mobs.indexOf(m), 1);
  const loot: LootStack[] = [];
  for (const [item, count, chance] of def.drops) {
    if (hash(game.world.seed, m.id, item, 'loot') % 100 < chance) loot.push({ item, count });
  }
  events.push({ type: 'slain', id: m.id, kind: m.kind });
  if (game.action?.verb === 'attack' && game.action.target === m.id) game.action = null;
  if (loot.length === 0) return;
  const id = game.nextId++;
  game.world.props.push({ id, kind: 'drop', x: m.x, z: m.z, radius: 0, loot });
  events.push({ type: 'added', id });
}

/** The creature a click lands on (the page tests props too and keeps the nearer). */
export function pickMob(game: Game, ray: Ray): { id: number; t: number } | null {
  let best: { id: number; t: number } | null = null;
  for (const m of game.mobs) {
    if (m.hidden) continue;
    const def = MOBS[m.kind];
    const gy = groundY(game.world, m.x, m.z);
    const t = rayCylinder(ray, m.x, m.z, def.radius + 0.12, gy, gy + def.top);
    if (t !== null && t > 0.05 && (!best || t < best.t)) best = { id: m.id, t };
  }
  return best;
}

/** The nearest creature she could go for (F): hostile ones first, then anything within 5. */
export function nearestMob(game: Game, within = 5): Mob | null {
  const { x, z } = game.world.player;
  let best: Mob | null = null;
  let score = Infinity;
  for (const m of game.mobs) {
    if (m.hidden) continue;
    const d = dist(m.x, m.z, x, z);
    if (d > within) continue;
    const s = d - (isHostile(m) ? 100 : 0);
    if (s < score) {
      score = s;
      best = m;
    }
  }
  return best;
}
