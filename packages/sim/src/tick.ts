// Fixed-step clock. The renderer may hand us a long frame; we catch up at most four
// ticks and drop the rest, the same idea as littlecity's TIME.maxStep.

import { hash } from '@hearthfall/style/rand';

/** Seconds of one logic tick. 20 Hz. */
export const TICK = 0.05;
export const MAX_CATCHUP = 4;

export interface ClockStep {
  ticks: number;
  /** Leftover seconds, always in [0, TICK) unless the backlog was dropped. */
  rest: number;
}

/** Advance an accumulator by `dt` seconds. Never reads the wall clock. */
export function stepClock(accumulated: number, dt: number): ClockStep {
  const sum = accumulated + Math.max(0, dt);
  const raw = Math.floor(sum / TICK);
  if (raw > MAX_CATCHUP) return { ticks: MAX_CATCHUP, rest: 0 };
  const ticks = raw;
  return { ticks, rest: sum - ticks * TICK };
}

/** A stable stamp of a seed. Two calls with the same seed match; the sim never calls Math.random. */
export function seedStamp(seed: number): number {
  let h = seed | 0;
  for (let i = 0; i < 8; i++) h = hash(h, i, 160);
  return h >>> 0;
}
