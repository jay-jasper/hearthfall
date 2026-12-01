// 小灯. A rounded, fully code-drawn chibi figure with joint-local parts for the slot animator.
// The materials and proportions are original to Hearthfall; no texture or source art is used.

import { compose, rotationX, rotationY, translation, type Mat4 } from '@/core/mat4';
import { MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';

export type HeroJoint = 'body' | 'head' | 'armL' | 'armR' | 'legL' | 'legR';

export interface HeroPart {
  name: HeroJoint;
  mesh: MeshData;
  joint: readonly [number, number, number];
}

const SKIN = '#f2c9a6';
const TUNIC = '#f4ecdc';
const VEST = '#d77b42';
const VEST_LIGHT = '#e69652';
const HAIR = '#6f4b33';
const EYE = '#241c18';
const CHEEK = '#e89988';
const SHORTS = '#66765e';
const SHOE = '#79583e';
const SHOE_DARK = '#5c4433';
const BEAD = '#ffd76e';
const SATCHEL = '#a8946c';
const SATCHEL_FLAP = '#b9a57b';
const STRAP = '#7a5a3e';
const BRASS = '#c9a45e';
const SOCK = '#efe6d2';
// The composite reserves this raw id for soft face and hair surfaces without inner ink lines.
const SOFT_HERO_INK = 65534;
// Same soft painting, but the always-on player contour (RIM pass) skips it: hair locks, eyes and
// cheeks are inner details, so only the head and hair cap trace the outline.
export const SOFT_HERO_INNER_INK = 65533;
// 小灯's hair, all of it: soft (no lines inside), its outline drawn lightly with a fuzz of strands
// over it (the composite's hairId).
const SOFT_HAIR_INK = 65531;
const SPHERE: readonly (readonly [number, number])[] = [
  [0, -1], [0.52, -0.84], [0.88, -0.46], [1, 0], [0.88, 0.46], [0.52, 0.84], [0, 1],
];

function ellipsoid(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  color: string,
  pattern: number,
  ink: string | number,
  segments = 14,
): void {
  b.setColor(color).setPattern(pattern);
  if (typeof ink === 'number') b.setInkId(ink);
  else b.setInk(ink);
  b.setSway(0);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE, { segments, smooth: true });
  });
}

// A rounder profile than SPHERE, for parts seen up close (hair): no visible facets after shading.
const SPHERE_FINE: readonly (readonly [number, number])[] = Array.from({ length: 13 }, (_, i) => {
  const t = -Math.PI / 2 + (i / 12) * Math.PI;
  return [Math.abs(Math.cos(t)) < 1e-9 ? 0 : Math.cos(t), Math.sin(t)] as const;
});

function ellipsoidFine(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, ink: number, segments = 20): void {
  b.setColor(color).setPattern(PATTERN.hair).setInkId(ink).setSway(0);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE_FINE, { segments, smooth: true });
  });
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixHex = (a: string, b: string, t: number): [number, number, number] => {
  const p = (h: string, k: number): number => Number.parseInt(h.slice(1 + k * 2, 3 + k * 2), 16);
  return [0, 1, 2].map((k) => Math.round(p(a, k) + (p(b, k) - p(a, k)) * t)) as [number, number, number];
};

/**
 * A lock of curly hair: a flattened, tapering ribbon swept along `path` (points from the root to the
 * tip, lying over the head), `w` wide at its fullest. Its colour runs dark at the root, light along
 * the middle of its back where the light catches it, and dark again at the tip, so neighbouring locks
 * read apart by tone alone (the soft hair id draws no lines between them). `out` is the head's
 * outward direction at each point, which the ribbon's flat side faces.
 */
function curlLock(b: MeshBuilder, path: readonly V3[], out: readonly V3[], w: number, dark: string, light: string): void {
  const n = path.length, sides = 7;
  b.setPattern(PATTERN.hair).setInkId(SOFT_HAIR_INK).setSway(0);
  const rings: { p: V3; n: V3; c: [number, number, number] }[][] = [];
  for (let k = 0; k < n; k++) {
    const s = k / (n - 1);
    const t = norm3(sub(path[Math.min(n - 1, k + 1)]!, path[Math.max(0, k - 1)]!));
    const o0 = out[k]!;
    const nrm = norm3(sub(o0, mul(t, dot3(o0, t)))); //   the ribbon's back, facing out
    const side = norm3(cross3(t, nrm));
    // full a little after the root, tapering to a fine point
    const width = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + s * 0.86)), 0.75) * (s > 0.98 ? 0.15 : 1);
    const thick = width * 0.6;
    const ring: { p: V3; n: V3; c: [number, number, number] }[] = [];
    for (let q = 0; q < sides; q++) {
      const a = (q / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const p = add(path[k]!, add(mul(side, ca * width), mul(nrm, sa * thick)));
      const nn = norm3(add(mul(side, ca / Math.max(width, 1e-4)), mul(nrm, sa / Math.max(thick, 1e-4))));
      // light along the back (sa > 0) and the middle of the lock; dark at the root, the tip, underneath
      const along = Math.sin(Math.PI * Math.min(1, s * 1.15));
      const back = Math.max(0, sa);
      ring.push({ p, n: nn, c: mixHex(dark, light, Math.min(1, along * (0.15 + 0.85 * back * back * back))) });
    }
    rings.push(ring);
  }
  const face = (a: { p: V3; n: V3; c: [number, number, number] }, bb: typeof a, c: typeof a): void => {
    const fn = cross3(sub(bb.p, a.p), sub(c.p, a.p));
    const avgN = add(add(a.n, bb.n), c.n);
    if (dot3(fn, avgN) >= 0) b.tri(a.p, bb.p, c.p, { colors: [a.c, bb.c, c.c], normals: [a.n, bb.n, c.n] });
    else b.tri(a.p, c.p, bb.p, { colors: [a.c, c.c, bb.c], normals: [a.n, c.n, bb.n] });
  };
  for (let k = 0; k < n - 1; k++) {
    for (let q = 0; q < sides; q++) {
      const q1 = (q + 1) % sides;
      face(rings[k]![q]!, rings[k + 1]![q]!, rings[k + 1]![q1]!);
      face(rings[k]![q]!, rings[k + 1]![q1]!, rings[k]![q1]!);
    }
  }
}

function stitch(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z: number, color = '#be6f3d'): void {
  const w = 0.0055;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * w;
  const oy = (dx / len) * w;
  b.setColor(color).setPattern(PATTERN.cloth).setInk('vest').setSway(0);
  b.quad([x0 - ox, y0 - oy, z], [x0 + ox, y0 + oy, z], [x1 + ox, y1 + oy, z], [x1 - ox, y1 - oy, z]);
}

/** A stitched channel across one ellipsoidal vest panel at height y, riding just above its surface. */
function quiltLine(b: MeshBuilder, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, y: number, side: 1 | -1, color = '#b25f2e'): void {
  const w = 0.0045;
  const v = (y - cy) / ry;
  const span = Math.sqrt(Math.max(0, 1 - v * v)) * rx * 0.86;
  const zAt = (x: number): number => {
    const u = (x - cx) / rx;
    return cz + side * (rz * Math.sqrt(Math.max(0, 1 - u * u - v * v)) + 0.003);
  };
  b.setColor(color).setPattern(PATTERN.cloth).setInk('vest').setSway(0);
  const steps = 6;
  for (let k = 0; k < steps; k++) {
    const x0 = cx - span + (2 * span * k) / steps, x1 = cx - span + (2 * span * (k + 1)) / steps;
    b.quad([x0, y - w, zAt(x0)], [x1, y - w, zAt(x1)], [x1, y + w, zAt(x1)], [x0, y + w, zAt(x0)]);
  }
}

export function heroParts(): HeroPart[] {
  const body = new MeshBuilder({ ink: 'lumi-body' });

  // Soft shirt, shorts, and two rounded vest panels.
  ellipsoid(body, 0, 0.53, 0, 0.145, 0.2, 0.12, TUNIC, PATTERN.plaster, 'shirt');
  ellipsoid(body, 0, 0.286, 0.006, 0.16, 0.125, 0.122, SHORTS, PATTERN.cloth, 'shorts');
  ellipsoid(body, -0.072, 0.545, 0.047, 0.087, 0.185, 0.108, VEST, PATTERN.cloth, 'vest');
  ellipsoid(body, 0.072, 0.545, 0.047, 0.087, 0.185, 0.108, VEST_LIGHT, PATTERN.cloth, 'vest');
  // Quilting: soft channels that follow each puffy panel's curve (flat strips sank inside it).
  for (const cx of [-0.072, 0.072]) for (const y of [0.44, 0.5, 0.56, 0.62, 0.68]) quiltLine(body, cx, 0.545, 0.047, 0.087, 0.185, 0.108, y, 1);
  ellipsoid(body, 0.008, 0.463, 0.154, 0.014, 0.018, 0.009, '#f2cb77', PATTERN.glow, 'buttons', 9);
  ellipsoid(body, 0.008, 0.558, 0.151, 0.014, 0.018, 0.009, '#f2cb77', PATTERN.glow, 'buttons', 9);

  // Canvas satchel on the left hip: a soft body, a flap with a stitched edge, a leather tab and a
  // brass buckle; the shoulder strap crosses the chest with its own buckle.
  ellipsoid(body, -0.19, 0.37, -0.012, 0.098, 0.1, 0.066, SATCHEL, PATTERN.cloth, 'satchel', 14);
  ellipsoid(body, -0.19, 0.418, 0.03, 0.09, 0.058, 0.028, SATCHEL_FLAP, PATTERN.cloth, 'satchel-flap', 14);
  for (let k = 0; k < 7; k++) {
    const a0 = Math.PI * (1.08 + (k / 7) * 0.84), a1 = Math.PI * (1.08 + ((k + 1) / 7) * 0.84);
    const p0: [number, number] = [-0.19 + Math.cos(a0) * 0.075, 0.418 + Math.sin(a0) * 0.045];
    const p1: [number, number] = [-0.19 + Math.cos(a1) * 0.075, 0.418 + Math.sin(a1) * 0.045];
    if (k % 2 === 0) stitch(body, p0[0], p0[1], p1[0], p1[1], 0.06, '#8d7a58');
  }
  ellipsoid(body, -0.19, 0.38, 0.05, 0.017, 0.032, 0.008, STRAP, PATTERN.cloth, 'satchel-tab', 10);
  ellipsoid(body, -0.19, 0.372, 0.057, 0.016, 0.014, 0.005, BRASS, PATTERN.metal, 'satchel-buckle', 10);
  body.setColor(STRAP).setPattern(PATTERN.cloth).setInk('strap');
  body.quad([0.102, 0.713, 0.145], [0.149, 0.684, 0.145], [-0.128, 0.352, 0.139], [-0.169, 0.383, 0.139]);
  // Stitched edges along the strap.
  stitch(body, 0.108, 0.706, -0.16, 0.376, 0.1465, '#a07a55');
  stitch(body, 0.143, 0.69, -0.136, 0.358, 0.1465, '#a07a55');
  ellipsoid(body, -0.035, 0.54, 0.159, 0.035, 0.034, 0.014, '#bd985d', PATTERN.metal, 'buckle', 12);
  ellipsoid(body, -0.035, 0.54, 0.174, 0.016, 0.016, 0.006, '#ead29b', PATTERN.metal, 'buckle', 8);
  // A stand-up quilted collar round the neck and a little pocket flap on the right panel.
  body.setColor(VEST).setPattern(PATTERN.cloth).setInk('collar').setSway(0);
  body.at(translation(0, 0, 0.012), () => {
    body.lathe([[0.104, 0.66], [0.124, 0.675], [0.124, 0.712], [0.108, 0.735], [0.094, 0.73], [0.096, 0.69]], { segments: 18, smooth: true });
  });
  ellipsoid(body, 0.092, 0.468, 0.141, 0.042, 0.016, 0.014, VEST_LIGHT, PATTERN.cloth, 'pocket-flap', 10);
  // The shirt hem shows under the vest, and the shorts get a rolled hem and a side seam.
  ellipsoid(body, 0, 0.375, 0.004, 0.152, 0.03, 0.124, '#ece3d1', PATTERN.cloth, 'shirt-hem', 16);
  ellipsoid(body, 0, 0.198, 0.006, 0.168, 0.026, 0.13, '#5b6a54', PATTERN.cloth, 'shorts-hem', 16);
  stitch(body, 0.16, 0.22, 0.155, 0.33, 0.035, '#53614c');
  stitch(body, -0.16, 0.22, -0.155, 0.33, 0.035, '#53614c');
  // Pocket seam and two soft pocket corners.
  stitch(body, 0.055, 0.4, 0.128, 0.4, 0.155, '#c97840');
  stitch(body, 0.055, 0.4, 0.055, 0.47, 0.155, '#c97840');
  stitch(body, 0.128, 0.4, 0.128, 0.47, 0.155, '#c97840');
  stitch(body, 0.055, 0.47, 0.128, 0.47, 0.155, '#c97840');

  // A puffy back panel and a second strap run keep the vest and satchel legible from every angle.
  ellipsoid(body, -0.07, 0.545, -0.048, 0.086, 0.182, 0.09, VEST, PATTERN.cloth, 'vest-back');
  ellipsoid(body, 0.07, 0.545, -0.048, 0.086, 0.182, 0.09, VEST_LIGHT, PATTERN.cloth, 'vest-back');
  for (const y of [0.43, 0.52, 0.61, 0.68]) stitch(body, -0.135, y, 0.135, y, -0.143, y === 0.52 ? '#bc6d3c' : '#d2844a');
  for (const x of [-0.105, 0, 0.105]) stitch(body, x, 0.42, x * 0.92, 0.68, -0.145, '#c77a43');
  body.setColor('#79583f').setPattern(PATTERN.cloth).setInk('strap').setSway(0);
  body.quad([0.102, 0.713, -0.145], [0.149, 0.684, -0.145], [-0.128, 0.352, -0.149], [-0.169, 0.383, -0.149]);

  const head = new MeshBuilder({ ink: 'lumi-head' });
  ellipsoid(head, 0, 0.175, 0.006, 0.188, 0.193, 0.163, SKIN, PATTERN.none, SOFT_HERO_INK, 16);
  // Ears peek from the fluffy hair on either side.
  ellipsoid(head, -0.166, 0.17, 0.006, 0.045, 0.052, 0.039, SKIN, PATTERN.none, SOFT_HERO_INK, 11);
  ellipsoid(head, 0.166, 0.17, 0.006, 0.045, 0.052, 0.039, SKIN, PATTERN.none, SOFT_HERO_INK, 11);
  // Hair: one smooth soft mass, a few broad clumps barely swelling out of it, and tapered pointed
  // locks round its edge (fringe, over the ears, nape, crown) so the outline is shaggy and soft like
  // brushed hair, not a dome or a cluster of balls. Everything is smooth-shaded on the soft inner
  // ink id: no lines inside the hair; only the cap traces 小灯's outline.
  // (A little fuller than the head: the hair stands off it in a soft, round mass.)
  const cap = { x: 0, y: 0.285, z: -0.05, rx: 0.236, ry: 0.198, rz: 0.196 };
  ellipsoidFine(head, cap.x, cap.y, cap.z, cap.rx, cap.ry, cap.rz, HAIR, SOFT_HAIR_INK, 30);
  const jitter = (i: number, k: number): number => {
    const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  /** A point on the cap: azimuth (0 = +x, π/2 = +z front), height -1..1 on it, pushed by `out`. */
  const onCap = (az: number, h: number, out = 1): [number, number, number] => {
    const ring = Math.sqrt(Math.max(0, 1 - h * h));
    return [cap.x + Math.cos(az) * ring * cap.rx * out, cap.y + h * cap.ry * out, cap.z + Math.sin(az) * ring * cap.rz * out];
  };
  // Broad clumps: big, smooth, mostly sunk in the cap; they only shape the mass into soft bunches.
  const clumps = [
    [1.15, 0.55, 0.095], [1.95, 0.55, 0.095], [0.35, 0.45, 0.1], [2.8, 0.45, 0.1], [-0.6, 0.5, 0.1],
    [-1.55, 0.55, 0.105], [-2.5, 0.5, 0.1], [1.57, 0.88, 0.1], [-1.57, 0.85, 0.1], [0.6, 0.0, 0.09],
    [2.55, 0.0, 0.09], [-0.9, 0.05, 0.095], [-2.25, 0.05, 0.095], [-1.57, -0.2, 0.1],
  ] as const;
  clumps.forEach(([az, h, r]) => {
    const [x, y, z] = onCap(az, h, 0.86);
    const ry = Math.min(r * 0.82, 0.482 - y);
    ellipsoidFine(head, x, y, z, r, ry, r * 0.92, HAIR, SOFT_HAIR_INK, 20);
  });
  // Curly locks over the soft mass: tapering ribbons lying just proud of the cap, combed by the
  // head's shape, every tip lifting off and curling out and back. The mass and its fuzzy outline
  // stay; the locks give it direction and break its edge into curls.
  const capDir = (az: number, h: number): V3 => {
    const ring = Math.sqrt(Math.max(0, 1 - h * h));
    return norm3([Math.cos(az) * ring / cap.rx, h / cap.ry, Math.sin(az) * ring / cap.rz]);
  };
  /** A lock from (az0, h0) on the cap, combed by (daz, dh) over its run, its tip lifting off and curling. */
  const lockAt = (az0: number, h0: number, daz: number, dh: number, w: number, curl: number, k: number): void => {
    const steps = 10;
    const path: V3[] = [], outs: V3[] = [];
    const h1 = Math.max(-0.75, Math.min(0.97, h0 + dh));
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const h = h0 + (h1 - h0) * s;
      const az = az0 + daz * s;
      const o = capDir(az, h);
      // it rises off the mass along its run, most at the tip, so the tips stand out of the outline
      let p: V3 = onCap(az, h, 0.99 + 0.05 * Math.sin(Math.PI * Math.min(1, s * 1.3)) + 0.09 * s * s);
      if (s > 0.6) {
        const th = ((s - 0.6) / 0.4) * curl;
        const fall = norm3(sub(onCap(az0 + daz, h1, 1), onCap(az0 + daz * 0.6, h0 + (h1 - h0) * 0.6, 1)));
        p = add(p, add(mul(o, Math.sin(th) * 0.04), mul(fall, -(1 - Math.cos(th)) * 0.022)));
      }
      if (p[1] > 0.482) p = [p[0], 0.482, p[2]];
      path.push(p);
      outs.push(o);
    }
    const tone = jitter(k, 60);
    curlLock(head, path, outs, w, tone > 0.5 ? '#5c3d29' : '#533622', tone > 0.66 ? '#bb8d61' : tone > 0.33 ? '#a6784f' : '#93673f');
  };
  // Locks all over the mass, roots scattered on the cap, each combed mostly down and round the
  // head but each its own way, overlapping like a head of curls rather than ribs from one point.
  for (let i = 0; i < 46; i++) {
    const az = jitter(i, 30) * Math.PI * 2;
    const front = Math.max(0, Math.sin(az)); //      1 at the face
    // (over the face the roots stay up on the crown, where the fringe takes over)
    const h0 = front > 0.6 ? 0.95 - jitter(i, 31) * 0.3 : 0.95 - jitter(i, 31) * 1.15;
    const len = 0.32 + jitter(i, 32) * 0.3;
    // down the head, swirling to one side or the other; over the face they stop short of the brow
    let dh = -len * (0.75 + jitter(i, 33) * 0.4);
    if (front > 0.6 && h0 + dh < 0.12) dh = 0.12 - h0;
    const daz = (jitter(i, 34) - 0.5) * 0.9 + 0.2;
    lockAt(az, h0, daz, dh, 0.042 + jitter(i, 35) * 0.016, 2.0 + jitter(i, 36) * 1.2, i);
  }
  // fringe: short locks falling forward and curling out over the forehead, tips well above the eyes
  for (let i = 0; i < 7; i++) {
    const az = Math.PI / 2 + (i - 3) * 0.26 + (jitter(i, 50) - 0.5) * 0.1;
    lockAt(az - 0.2, 0.62, 0.3 + (jitter(i, 51) - 0.5) * 0.3, -0.48 - jitter(i, 52) * 0.08, 0.044 + jitter(i, 53) * 0.01, 2.2 + jitter(i, 54) * 0.6, i + 100);
  }

  // Simple, gentle face: round dot eyes, soft blush, no brow or nose strokes.
  ellipsoid(head, -0.077, 0.15, 0.151, 0.018, 0.02, 0.016, EYE, PATTERN.none, SOFT_HERO_INNER_INK, 10);
  ellipsoid(head, 0.077, 0.15, 0.151, 0.018, 0.02, 0.016, EYE, PATTERN.none, SOFT_HERO_INNER_INK, 10);
  ellipsoid(head, -0.072, 0.157, 0.166, 0.005, 0.006, 0.003, '#fff4dc', PATTERN.none, SOFT_HERO_INNER_INK, 8);
  ellipsoid(head, 0.082, 0.157, 0.166, 0.005, 0.006, 0.003, '#fff4dc', PATTERN.none, SOFT_HERO_INNER_INK, 8);
  ellipsoid(head, -0.113, 0.112, 0.134, 0.037, 0.024, 0.012, CHEEK, PATTERN.none, SOFT_HERO_INNER_INK, 10);
  ellipsoid(head, 0.113, 0.112, 0.134, 0.037, 0.024, 0.012, CHEEK, PATTERN.none, SOFT_HERO_INNER_INK, 10);

  // The signature warm lamp bead is round and visibly emissive, held by a little gold clip.
  ellipsoid(head, 0.143, 0.4, 0.058, 0.026, 0.014, 0.025, '#a98652', PATTERN.metal, 'clip', 10);
  ellipsoid(head, 0.162, 0.43, 0.078, 0.049, 0.049, 0.046, BEAD, PATTERN.glow, 'bead', 14);
  ellipsoid(head, 0.134, 0.446, 0.094, 0.014, 0.012, 0.009, '#fff0aa', PATTERN.glow, 'bead-highlight', 8);

  const arm = (side: 'armL' | 'armR'): MeshData => {
    const s = side === 'armL' ? -1 : 1;
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    ellipsoid(b, s * 0.014, -0.09, 0, 0.068, 0.145, 0.078, TUNIC, PATTERN.plaster, 'sleeve', 14);
    // Two soft folds where the long sleeve bunches, then a gathered cuff.
    ellipsoid(b, s * 0.016, -0.072, 0.002, 0.071, 0.02, 0.081, '#ebe2d0', PATTERN.cloth, 'sleeve-fold', 12);
    ellipsoid(b, s * 0.017, -0.138, 0.002, 0.066, 0.018, 0.077, '#ebe2d0', PATTERN.cloth, 'sleeve-fold', 12);
    ellipsoid(b, s * 0.018, -0.194, 0.002, 0.061, 0.037, 0.071, '#e8dfcf', PATTERN.cloth, 'cuff', 12);
    // A small mitten hand with a thumb.
    ellipsoid(b, s * 0.022, -0.252, 0.008, 0.046, 0.054, 0.041, SKIN, PATTERN.plaster, 'hand', 12);
    ellipsoid(b, s * 0.002, -0.238, 0.038, 0.017, 0.024, 0.016, SKIN, PATTERN.plaster, 'hand', 9);
    return b.build();
  };

  const leg = (side: 'legL' | 'legR'): MeshData => {
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    ellipsoid(b, 0, -0.035, 0.008, 0.05, 0.095, 0.046, SKIN, PATTERN.plaster, 'leg', 12);
    // Lace-up boot: shaft, folded sock, toe cap, a thick sole with a heel, eyelets and crossed laces.
    ellipsoid(b, 0, -0.128, 0.018, 0.064, 0.072, 0.07, SHOE, PATTERN.cloth, 'boot', 14);
    ellipsoid(b, 0, -0.078, 0.006, 0.058, 0.022, 0.056, SOCK, PATTERN.cloth, 'sock', 12);
    ellipsoid(b, 0, -0.092, 0.006, 0.066, 0.016, 0.066, '#8a6446', PATTERN.cloth, 'boot-cuff', 12);
    ellipsoid(b, 0, -0.16, 0.058, 0.064, 0.042, 0.068, '#8d6748', PATTERN.cloth, 'boot-toe', 14);
    ellipsoid(b, 0, -0.193, 0.03, 0.072, 0.016, 0.104, SHOE_DARK, PATTERN.dirt, 'sole', 14);
    ellipsoid(b, 0, -0.19, -0.03, 0.06, 0.02, 0.045, SHOE_DARK, PATTERN.dirt, 'heel', 10);
    // Sole edge stitch round the toe.
    for (let k = 0; k < 4; k++) {
      const a0 = -0.9 + k * 0.45, a1 = a0 + 0.3;
      b.setColor('#c7a77c').setPattern(PATTERN.cloth).setInk('welt').setSway(0);
      const p = (a: number): [number, number, number] => [Math.sin(a) * 0.062, -0.18, 0.03 + Math.cos(a) * 0.092];
      const q = (a: number): [number, number, number] => [Math.sin(a) * 0.062, -0.174, 0.03 + Math.cos(a) * 0.092];
      b.quad(p(a0), p(a1), q(a1), q(a0));
    }
    for (const y of [-0.104, -0.126, -0.148]) {
      ellipsoid(b, -0.03, y, 0.08 - (y + 0.104) * 0.4, 0.007, 0.007, 0.004, BRASS, PATTERN.metal, 'eyelet', 6);
      ellipsoid(b, 0.03, y, 0.08 - (y + 0.104) * 0.4, 0.007, 0.007, 0.004, BRASS, PATTERN.metal, 'eyelet', 6);
    }
    b.setColor('#e4c896').setPattern(PATTERN.cloth).setInk('laces').setSway(0);
    const lz = (y: number): number => 0.086 - (y + 0.104) * 0.4;
    for (const [ya, yb] of [[-0.104, -0.126], [-0.126, -0.148]] as const) {
      b.quad([-0.03, ya, lz(ya)], [-0.022, ya - 0.004, lz(ya)], [0.03, yb + 0.004, lz(yb)], [0.022, yb, lz(yb)]);
      b.quad([0.03, ya, lz(ya)], [0.022, ya - 0.004, lz(ya)], [-0.03, yb + 0.004, lz(yb)], [-0.022, yb, lz(yb)]);
    }
    // A little bow at the top.
    ellipsoid(b, -0.014, -0.1, lz(-0.1) + 0.002, 0.012, 0.006, 0.004, '#e4c896', PATTERN.cloth, 'laces', 8);
    ellipsoid(b, 0.014, -0.1, lz(-0.1) + 0.002, 0.012, 0.006, 0.004, '#e4c896', PATTERN.cloth, 'laces', 8);
    return b.build();
  };

  return [
    { name: 'body', mesh: body.build(), joint: [0, 0, 0] },
    { name: 'head', mesh: head.build(), joint: [0, 0.705, 0] },
    { name: 'armL', mesh: arm('armL'), joint: [-0.15, 0.665, 0] },
    { name: 'armR', mesh: arm('armR'), joint: [0.15, 0.665, 0] },
    { name: 'legL', mesh: leg('legL'), joint: [-0.078, 0.205, 0] },
    { name: 'legR', mesh: leg('legR'), joint: [0.078, 0.205, 0] },
  ];
}

export type HeroAct = 'chop' | 'mine' | 'pick' | 'gather' | 'fuel' | 'place' | 'attack';

export interface HeroPose {
  x: number;
  y: number;
  z: number;
  /** Radians, 0 faces +z. */
  yaw: number;
  /** Walk cycle radians. */
  phase: number;
  moving: boolean;
  /** Working: which motion, and how far through one swing (0–1). */
  act?: HeroAct | null;
  actT?: number;
  /** 0 alive, up to 1 a ghost: the body hollows to an ink shell. */
  ghost?: number;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

/**
 * Arm and body angles for a work motion at `t` through one swing. Chop and mine: wind the right arm
 * up and back over the head, then bring it down hard (the last third); pick and gather: both hands
 * reach down and forward and draw back; fuel and place: a forward toss.
 */
function workPose(act: HeroAct, t: number): { armR: number; armL: number; lean: number; head: number } {
  if (act === 'chop' || act === 'mine') {
    const up = t < 0.62 ? ease(t / 0.62) : 1 - ease((t - 0.62) / 0.38);
    const armR = -0.55 - up * 2.1;
    return { armR, armL: -0.35 - up * 0.5, lean: (1 - up) * 0.16 - 0.04, head: -0.06 + (1 - up) * 0.1 };
  }
  if (act === 'attack') {
    // A spear jab: draw the arm back through the wind-up, then thrust hard (the last third).
    const back = t < 0.66 ? ease(t / 0.66) : 1 - ease((t - 0.66) / 0.34);
    const thrust = t < 0.66 ? 0 : Math.sin(((t - 0.66) / 0.34) * Math.PI);
    return { armR: -0.5 + back * 0.55 - thrust * 1.05, armL: -0.45 - thrust * 0.35, lean: -0.05 * back + 0.22 * thrust, head: 0.04 * thrust };
  }
  const reach = Math.sin(Math.PI * t);
  if (act === 'pick' || act === 'gather') return { armR: -0.9 * reach - 0.2, armL: -0.8 * reach - 0.15, lean: 0.32 * reach, head: 0.18 * reach };
  return { armR: -1.2 * reach, armL: -0.3 * reach, lean: 0.12 * reach, head: 0.06 * reach };
}

/** Slot matrix per joint. Feet of the bind pose sit on y. */
export function heroMatrices(pose: HeroPose): Record<HeroJoint, Mat4> {
  const swing = pose.moving ? Math.sin(pose.phase) : Math.sin(pose.phase) * 0.06;
  const bob = pose.moving ? Math.abs(Math.sin(pose.phase)) * 0.042 : Math.sin(pose.phase * 0.5) * 0.01;
  const place = (joint: readonly [number, number, number], rot: Mat4): Mat4 =>
    compose(translation(pose.x, pose.y + bob, pose.z), rotationY(pose.yaw), translation(joint[0], joint[1], joint[2]), rot);
  if (pose.act && !pose.moving) {
    const w = workPose(pose.act, Math.min(1, Math.max(0, pose.actT ?? 0)));
    // Lean from the hips: the body tips forward round the hip joint, and the head and arms ride on it.
    const hip = compose(translation(pose.x, pose.y + bob, pose.z), rotationY(pose.yaw), translation(0, 0.3, 0), rotationX(w.lean), translation(0, -0.3, 0));
    const onBody = (joint: readonly [number, number, number], rot: Mat4): Mat4 => compose(hip, translation(joint[0], joint[1], joint[2]), rot);
    return {
      body: onBody([0, 0, 0], rotationX(0)),
      head: onBody([0, 0.705, 0], rotationX(w.head)),
      armL: onBody([-0.15, 0.665, 0], rotationX(w.armL)),
      armR: onBody([0.15, 0.665, 0], rotationX(w.armR)),
      legL: place([-0.078, 0.205, 0], rotationX(0)),
      legR: place([0.078, 0.205, 0], rotationX(0)),
    };
  }
  return {
    body: place([0, 0, 0], rotationX(pose.moving ? Math.sin(pose.phase) * 0.018 : Math.sin(pose.phase * 0.5) * 0.012)),
    head: place([0, 0.705, 0], rotationX(pose.moving ? Math.sin(pose.phase * 0.5) * 0.025 : Math.sin(pose.phase * 0.5) * 0.04)),
    armL: place([-0.15, 0.665, 0], rotationX(-swing * 0.58)),
    armR: place([0.15, 0.665, 0], rotationX(swing * 0.58)),
    legL: place([-0.078, 0.205, 0], rotationX(swing * 0.72)),
    legR: place([0.078, 0.205, 0], rotationX(-swing * 0.72)),
  };
}
