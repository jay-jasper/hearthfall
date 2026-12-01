// M3 survival numbers and the small pure helpers behind them (docs/mvp-plan.md §2.7, §2.8).
// The game loop in game.ts calls these; they never read a clock or roll a die themselves.

import { ITEMS, type ItemId } from '../content/items';
import { DAY_SECONDS } from '../time';

export const VITALS = { hunger: 150, health: 150, mood: 200 } as const;
export const START = { hunger: 150, health: 150, mood: 160 } as const;

export const RATES = {
  /** Hunger lost per day. A full belly lasts two days. */
  hungerPerDay: 75,
  /** Health lost per second once hunger is empty. */
  starve: 1,
  /** Health back per second while well fed (hunger at or above `fedAbove`). */
  regen: 0.1,
  fedAbove: 100,
  /** Mood per second: at night, beside a burning fire, and while the mist is close. */
  moodNight: -0.2,
  moodFire: 0.15,
  moodMist: -1,
  /** M4: a hostile creature within a few steps. */
  moodHostile: -0.5,
} as const;

/** M5: a night's sleep on a 睡草席 in the firelight (docs/m5-notes.md). */
export const SLEEP = {
  /** Hunger runs at this share of its waking rate. */
  hunger: 0.5,
  /** Mood and health per second while asleep (health only while not starving). */
  mood: 0.35,
  health: 0.25,
  /** The page runs the sim this many times faster while she sleeps. */
  speed: 12,
} as const;

/** Below this mood, gathering takes 25% longer per swing (20% slower) and the view fades. */
export const LOW_MOOD = 60;
export const LOW_MOOD_SLOW = 1.25;

export const MIST = {
  /** Seconds in the dark at night before the warning, and before she is carried back. */
  warn: 6,
  push: 10,
  /** How fast the mist lets go once she is back in the light (per second). */
  decay: 2,
  /** Seconds after being carried back when the mist cannot gather again. */
  grace: 30,
  /** Hardcore: health per second lost at full mist instead of being carried back. */
  hardcoreDamage: 5,
} as const;

export const GHOST = {
  /** Float speed, units per second, straight over anything. */
  speed: 2.4,
  /** At least this long as a ghost, even beside a fire. */
  min: 2,
  /** Coming back: health and the least hunger she wakes with. */
  health: 75,
  hunger: 50,
} as const;

/** Clams the tide leaves each morning, and the most on the island at once. */
export const TIDE = { perDay: 3, max: 8 } as const;

export interface Vitals {
  hunger: number;
  health: number;
  mood: number;
}

export interface GameOptions {
  /** The mist hurts instead of carrying her back. */
  hardcore: boolean;
  /** No ghost: health at zero ends the game. */
  permadeath: boolean;
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** What eating one of `item` at freshness `fresh` does. Stale food (under half fresh) feeds less
 * and does not heal; null for things that are not food. */
export function eatEffect(item: ItemId, fresh = 1): Vitals | null {
  const food = ITEMS[item].food;
  if (!food) return null;
  if (fresh >= 0.5) return { hunger: food.hunger, health: food.health, mood: food.mood };
  return { hunger: Math.round(food.hunger * 0.66), health: Math.min(0, food.health), mood: food.mood - 5 };
}

/** Freshness lost per tick for an item (0 for things that do not spoil). */
export function spoilPerTick(item: ItemId, tick: number): number {
  const food = ITEMS[item].food;
  return food ? tick / (food.spoil * DAY_SECONDS) : 0;
}

/** Seconds from now until hunger empties, at the plain rate. */
export function hungerSeconds(hunger: number): number {
  return (hunger / RATES.hungerPerDay) * DAY_SECONDS;
}

export function inLight(lights: readonly { x: number; z: number; radius: number }[], x: number, z: number): boolean {
  for (const l of lights) if ((l.x - x) ** 2 + (l.z - z) ** 2 <= l.radius * l.radius) return true;
  return false;
}
