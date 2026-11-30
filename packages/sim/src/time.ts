// The 8-minute day, matching littlecity's stretch lengths. The sim owns the clock;
// the page only reads it.

export const DAY_LEN = { day: 270, dusk: 60, night: 105, dawn: 45 } as const;
export const DAY_SECONDS = DAY_LEN.day + DAY_LEN.dusk + DAY_LEN.night + DAY_LEN.dawn;

export type DayPart = 'day' | 'dusk' | 'night' | 'dawn';

export interface ClockFace {
  day: number;
  part: DayPart;
  /** 0–23, mapped so the start of the cycle is 06:00. */
  hour: number;
  minute: number;
}

const ORDER: readonly DayPart[] = ['day', 'dusk', 'night', 'dawn'];

export function partOf(seconds: number): DayPart {
  const t = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  let at = 0;
  for (const part of ORDER) {
    at += DAY_LEN[part];
    if (t < at) return part;
  }
  return 'dawn';
}

/** Jump to the middle of a part, staying on the same day. */
export function partMiddle(dayIndex: number, part: DayPart): number {
  let at = 0;
  for (const name of ORDER) {
    if (name === part) return dayIndex * DAY_SECONDS + at + DAY_LEN[name] / 2;
    at += DAY_LEN[name];
  }
  return dayIndex * DAY_SECONDS;
}

export function clockFace(seconds: number): ClockFace {
  const day = Math.floor(seconds / DAY_SECONDS) + 1;
  const t = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const minutes = Math.floor((t / DAY_SECONDS) * 24 * 60);
  const shifted = (minutes + 6 * 60) % (24 * 60);
  return {
    day,
    part: partOf(seconds),
    hour: Math.floor(shifted / 60),
    minute: shifted % 60,
  };
}
