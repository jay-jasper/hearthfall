import { describe, expect, test } from 'vitest';
import { MAX_CATCHUP, TICK, seedStamp, stepClock } from './tick';

describe('sim clock', () => {
  test('a frame becomes at most four ticks and the same seed stamps the same number', () => {
    const step = stepClock(0, TICK * 2.5);
    expect(step.ticks).toBe(2);
    expect(step.rest).toBeCloseTo(TICK * 0.5);
    expect(stepClock(0, 10).ticks).toBe(MAX_CATCHUP);
    expect(stepClock(0, 10).rest).toBe(0);
    expect(seedStamp(0x5eed)).toBe(seedStamp(0x5eed));
    expect(seedStamp(1)).not.toBe(seedStamp(2));
  });
});
