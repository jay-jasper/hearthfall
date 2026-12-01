// M4 seasons, weather and body temperature (docs/mvp-plan.md §2.7, §2.9).
// Warm season days 1–6, frost from day 7 on. Weather comes in one spell a day at most, rolled
// from the seed: rain now and then in the warm season, snow often in the frost (always on the
// first frost morning). Temperature 0–70° drifts toward what the air, a fire and her clothes
// allow; below 5° the cold costs health. Pure numbers and a stepper; no clock, no dice.

import { hash } from '@hearthfall/style/rand';
import { ITEMS } from '../content/items';
import { TICK } from '../tick';
import { DAY_SECONDS, type DayPart } from '../time';

export type Season = 'warm' | 'frost';
export type WeatherKind = 'clear' | 'rain' | 'snow';

/** Day index (0-based) the frost begins: day 7 on the clock. */
export const FROST_DAY = 6;

export interface Weather {
  /** What is falling, or last fell while it eases off. */
  kind: WeatherKind;
  /** 0 to 1, easing in and out over WEATHER.ease seconds. */
  amount: number;
}

export const WEATHER = {
  /** Percent chance of a spell on a day. */
  rainChance: 30,
  snowChance: 55,
  /** Seconds to ease in or out. */
  ease: 8,
  /** Rain: campfires burn this much faster; mood per second while it falls. */
  rainBurn: 1.5,
  moodRain: -0.15,
} as const;

export const TEMP = {
  max: 70,
  start: 40,
  /** Below this, health drains. */
  freeze: 5,
  damage: 0.75,
  /** The air: warm season, and frost by part of the day. Falling rain and snow take off more. */
  warm: 40,
  frost: { day: 20, dusk: 10, night: 0, dawn: 6 } as Record<DayPart, number>,
  rain: -6,
  snow: -8,
  /** In a campfire's light. */
  fire: 35,
  /** Worn warmth (the scarf): degrees added, and how much slower she cools. */
  scarf: 8,
  scarfSlow: 0.35,
  /** M5: asleep on a bedroll: degrees per unit of its warmth, and she cools this much slower. */
  bed: 8,
  bedSlow: 0.3,
  /** Degrees per second: cooling, and warming up. */
  cool: 0.3,
  warmUp: 1,
} as const;

export function seasonOf(day: number): Season {
  return day >= FROST_DAY ? 'frost' : 'warm';
}

/** The day's spell, if any: what falls, from and to (seconds into the day). */
export function spellOf(seed: number, day: number): { kind: WeatherKind; from: number; to: number } | null {
  if (day <= 0) return null;
  const frost = seasonOf(day) === 'frost';
  // The first frost morning always snows, so the change is plain to see.
  if (day === FROST_DAY) return { kind: 'snow', from: 15, to: 215 };
  const r = hash(seed, day, 'wx') % 100;
  if (r >= (frost ? WEATHER.snowChance : WEATHER.rainChance)) return null;
  const len = frost ? 120 + (hash(seed, day, 'wxlen') % 120) : 60 + (hash(seed, day, 'wxlen') % 80);
  const from = hash(seed, day, 'wxat') % (DAY_SECONDS - len);
  return { kind: frost ? 'snow' : 'rain', from, to: from + len };
}

/** What the sky is doing at sim time `t` (before easing). */
export function skyAt(seed: number, t: number): WeatherKind {
  const day = Math.floor(t / DAY_SECONDS);
  const s = spellOf(seed, day);
  const at = t - day * DAY_SECONDS;
  return s && at >= s.from && at < s.to ? s.kind : 'clear';
}

/** Eases the weather one tick toward the sky. */
export function stepWeather(w: Weather, sky: WeatherKind): void {
  const step = TICK / WEATHER.ease;
  if (sky !== 'clear' && (w.kind === sky || w.amount <= 0)) {
    w.kind = sky;
    w.amount = Math.min(1, w.amount + step);
  } else {
    w.amount = Math.max(0, w.amount - step);
    if (w.amount === 0 && sky === 'clear') w.kind = 'clear';
  }
}

export const falling = (w: Weather, kind: WeatherKind): number => (w.kind === kind ? w.amount : 0);

export interface Warmth {
  season: Season;
  part: DayPart;
  weather: Weather;
  byFire: boolean;
  /** Warmth of what she wears (0 none, 1 the scarf). */
  worn: number;
  /** M5: warmth of the bedroll she is asleep on (0 awake). */
  bed?: number;
}

/** Where her temperature is heading. */
export function targetTemp(w: Warmth): number {
  let t = w.season === 'frost' ? TEMP.frost[w.part] : TEMP.warm;
  t += TEMP.rain * falling(w.weather, 'rain') + TEMP.snow * falling(w.weather, 'snow');
  if (w.byFire) t += TEMP.fire;
  t += TEMP.scarf * w.worn + TEMP.bed * (w.bed ?? 0);
  return Math.max(0, Math.min(TEMP.max, t));
}

/** One tick of temperature. Returns the new value. */
export function stepTemp(temp: number, w: Warmth): number {
  const goal = targetTemp(w);
  if (goal >= temp) return Math.min(goal, temp + TEMP.warmUp * TICK);
  const rate = TEMP.cool * (w.worn > 0 ? TEMP.scarfSlow : 1) * ((w.bed ?? 0) > 0 ? TEMP.bedSlow : 1);
  return Math.max(goal, temp - rate * TICK);
}

export function wornWarmth(body: { item: keyof typeof ITEMS } | null): number {
  return body ? ITEMS[body.item].warmth ?? 0 : 0;
}

