import { stepClock, TICK } from '@hearthfall/sim';
import { describe, expect, test } from 'vitest';
import { TickSmoother } from './motion';

// Frame-to-frame jitter of a walker drawn over the 20 Hz sim, the way main.ts drives it:
// run all but the frame's last tick, mark, run the last one, settle, then draw at acc / TICK.
const PX_PER_UNIT = 90; // the default camera at 1280×720 (measured in the browser)
const SPEED = 2.4; // hero walk speed, units per second

function walk(hz: number, smooth: boolean, seconds = 3) {
  const m = new TickSmoother();
  const hero = { x: 0, z: 0, yaw: 0 };
  const sim = () => (hero.x += SPEED * TICK);
  let acc = 0;
  let prev: number | null = null;
  const steps: number[] = [];
  const moving: boolean[] = [];
  const gaits: number[] = [];
  for (let f = 0; f < hz * seconds; f++) {
    const { ticks, rest } = stepClock(acc, 1 / hz);
    acc = rest;
    if (ticks > 0) {
      for (let i = 0; i < ticks - 1; i++) sim();
      m.mark(1, hero);
      sim();
      m.settle(1, hero, 4.6);
    }
    const d = m.at(1, hero, acc / TICK);
    const x = smooth ? d.x : hero.x;
    if (f > hz * 0.5) {
      if (prev !== null) steps.push(x - prev);
      moving.push(d.moving);
      gaits.push(d.gait);
    }
    prev = x;
  }
  const mean = steps.reduce((s, v) => s + v, 0) / steps.length;
  const jitterPx = Math.max(...steps.map((s) => Math.abs(s - mean))) * PX_PER_UNIT;
  const gaitSteps = gaits.slice(1).map((g, i) => g - gaits[i]);
  const gaitMean = gaitSteps.reduce((s, v) => s + v, 0) / gaitSteps.length;
  const gaitJitter = Math.max(...gaitSteps.map((s) => Math.abs(s - gaitMean)));
  return { mean, jitterPx, stillFrames: steps.filter((s) => s === 0).length, moving, gaitJitter, gaitMean };
}

describe('drawing the hero between sim ticks', () => {
  for (const hz of [60, 120, 144]) {
    test(`${hz} Hz: she moves every frame by the same amount`, () => {
      const r = walk(hz, true);
      expect(r.mean).toBeCloseTo(SPEED / hz, 3);
      expect(r.stillFrames).toBe(0);
      expect(r.jitterPx).toBeLessThan(0.25);
      expect(r.moving.every(Boolean)).toBe(true); // no walk/idle pose flicker
      expect(r.gaitJitter).toBeLessThan(r.gaitMean * 0.05);
    });

    test(`${hz} Hz: drawing the raw tick position judders (what the playtest saw)`, () => {
      const r = walk(hz, false);
      expect(r.stillFrames).toBeGreaterThan(0);
      expect(r.jitterPx).toBeGreaterThan(5);
    });
  }

  test('a teleport snaps instead of sliding across the map', () => {
    const m = new TickSmoother();
    const p = { x: 0, z: 0, yaw: 0 };
    m.mark(1, p);
    m.settle(1, p, 4.6);
    m.mark(1, p);
    const far = { x: 40, z: 0, yaw: 0 };
    m.settle(1, far, 4.6);
    const d = m.at(1, far, 0.3);
    expect(d.x).toBe(40);
    expect(d.moving).toBe(false);
  });

  test('a move between ticks (no settle) is drawn where it is', () => {
    const m = new TickSmoother();
    m.mark(1, { x: 0, z: 0, yaw: 0 });
    m.settle(1, { x: 0.1, z: 0, yaw: 0 }, 4.6);
    expect(m.at(1, { x: 5, z: 5, yaw: 1 }, 0.5)).toMatchObject({ x: 5, z: 5, yaw: 1 });
  });

  test('yaw turns the short way round', () => {
    const m = new TickSmoother();
    m.mark(1, { x: 0, z: 0, yaw: Math.PI - 0.1 });
    m.settle(1, { x: 0.1, z: 0, yaw: -Math.PI + 0.1 }, 4.6);
    const y = m.at(1, { x: 0.1, z: 0, yaw: -Math.PI + 0.1 }, 0.5).yaw;
    expect(Math.abs(Math.cos(y) + 1)).toBeLessThan(1e-9); // halfway = facing exactly π
  });
});
