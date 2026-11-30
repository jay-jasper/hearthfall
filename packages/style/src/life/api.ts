// The bit of littlecity's life contract the grade and the season page still read.
// Behaviours, town signals and the clock driver stay behind; Hearthfall's sim owns time.

export type DayPart = 'day' | 'dusk' | 'night' | 'dawn';

export interface TimeSignal {
  /** Position in the dusk cycle, 0 ≤ phase < 1; 0 is the start of day. */
  phase: number;
  part: DayPart;
  isDay: boolean;
  isDusk: boolean;
  isNight: boolean;
  isDawn: boolean;
  /** Daylight, 1 by day to 0 at night, easing through dusk and dawn. */
  light: number;
  /** Seconds the picture has been open. The renderer's clock, not the sim's. */
  seconds: number;
}

export interface Signals {
  readonly time: TimeSignal;
}
