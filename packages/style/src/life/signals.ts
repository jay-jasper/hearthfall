// Adapted from littlecity.io (MIT) src/life/signals.ts @ e834832a
// Only the pure day-part helpers. The wind field and the live driver referenced the 48-column
// map and the season calendar; the island view asks for a part and feeds gradeAt().

import type { DayPart, TimeSignal } from './api';
import { TIME } from '@/style/time';

const PARTS: readonly DayPart[] = ['day', 'dusk', 'night', 'dawn'];

function loopSeconds(): number {
  return TIME.day + TIME.dusk + TIME.night + TIME.dawn;
}

/** Start phase of each part of the day, and the phase at its middle. */
export function partPhases(): Record<DayPart, { start: number; mid: number; end: number }> {
  const total = loopSeconds();
  const out = {} as Record<DayPart, { start: number; mid: number; end: number }>;
  let t = 0;
  for (const p of PARTS) {
    const len = TIME[p];
    out[p] = { start: t / total, mid: (t + len / 2) / total, end: (t + len) / total };
    t += len;
  }
  return out;
}

/** The time signal at a phase of the loop. Pure. */
export function timeAt(phase: number, seconds: number): TimeSignal {
  const phases = partPhases();
  const part = PARTS.find((p) => phase < phases[p].end) ?? 'dawn';
  const within = (phase - phases[part].start) / (phases[part].end - phases[part].start);
  const ease = within * within * (3 - 2 * within);
  const light = part === 'day' ? 1 : part === 'night' ? 0 : part === 'dusk' ? 1 - ease : ease;
  return {
    phase,
    part,
    isDay: part === 'day',
    isDusk: part === 'dusk',
    isNight: part === 'night',
    isDawn: part === 'dawn',
    light,
    seconds,
  };
}
