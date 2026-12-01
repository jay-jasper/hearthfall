// Drawing fixed-tick motion smoothly. The sim steps 20 times a second (TICK = 0.05 s); a display
// draws 60, 120 or 144 times. Drawn straight from the sim, 小灯 (and the camera that follows her, and
// every creature) stood still for two frames in three at 60 Hz (five in six at 120 Hz) and then jumped
// a whole tick's stride, and the walk was judged "moving" only on the frames with a tick, so her pose
// flipped between the walk cycle and the idle sway every frame: the shaking.
//
// Here each thing is drawn between where it was before the frame's last tick and where it is after
// it, by how far the clock has run into the next tick (alpha = leftover / TICK): one tick behind, never
// ahead, so nothing is guessed. Whether it is walking is judged per tick, not per frame, and the walk
// phase is carried along the same path, so it advances evenly too. A jump far beyond a stride
// (a teleport, a respawn, a load) snaps instead of sliding across the map. Only drawing reads this;
// the sim never does, so it stays deterministic.

export interface Placed {
  x: number;
  z: number;
  yaw: number;
}

export interface Drawn extends Placed {
  /** It moved on its last tick: walk, not idle. Steady across the frames between ticks. */
  moving: boolean;
  /** Distance walked so far, times the stride rate: the walk cycle's phase, smooth like the position. */
  gait: number;
}

interface Track {
  a: Placed;
  b: Placed;
  /** Gait at a and at b. */
  ga: number;
  gb: number;
  seen: boolean;
}

/** Farther than this in one tick is a jump, not a step (the fastest walker covers ~0.3 a tick). */
const SNAP = 1.5;

const angleLerp = (a: number, b: number, t: number): number => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
};

export class TickSmoother {
  private tracks = new Map<number, Track>();

  /** Just before the frame's last tick: where each thing is now. */
  mark(id: number, p: Placed): void {
    const t = this.tracks.get(id);
    if (!t) {
      this.tracks.set(id, { a: { ...p }, b: { ...p }, ga: 0, gb: 0, seen: true });
      return;
    }
    t.a = { x: p.x, z: p.z, yaw: p.yaw };
    t.ga = t.gb;
    t.seen = true;
  }

  /** Just after it. `stride` turns distance into walk phase (how fast its legs go). */
  settle(id: number, p: Placed, stride: number): void {
    const t = this.tracks.get(id);
    if (!t) return;
    const step = Math.hypot(p.x - t.a.x, p.z - t.a.z);
    if (step > SNAP) {
      t.a = { ...p };
      t.ga = t.gb;
    }
    t.b = { x: p.x, z: p.z, yaw: p.yaw };
    t.gb = t.ga + (step > SNAP ? 0 : step) * stride;
  }

  /** Where to draw it, alpha (0–1) of the way through the next tick. `p` is its sim state now. */
  at(id: number, p: Placed, alpha: number): Drawn {
    let t = this.tracks.get(id);
    // Unknown, or moved without a tick (a dev teleport, a command between ticks): start from here.
    if (!t || Math.hypot(p.x - t.b.x, p.z - t.b.z) > 1e-6) {
      const gait = t?.gb ?? 0;
      t = { a: { ...p }, b: { ...p }, ga: gait, gb: gait, seen: true };
      this.tracks.set(id, t);
    }
    const k = Math.min(1, Math.max(0, alpha));
    return {
      x: t.a.x + (t.b.x - t.a.x) * k,
      z: t.a.z + (t.b.z - t.a.z) * k,
      yaw: angleLerp(t.a.yaw, t.b.yaw, k),
      moving: Math.hypot(t.b.x - t.a.x, t.b.z - t.a.z) > 1e-4,
      gait: t.ga + (t.gb - t.ga) * k,
    };
  }

  /** Forget what is no longer drawn (call with the ids still around). */
  keep(ids: ReadonlySet<number>): void {
    for (const id of this.tracks.keys()) if (!ids.has(id)) this.tracks.delete(id);
  }
}
