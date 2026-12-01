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
const HAIR_LIGHT = '#8b6242';
const HAIR_SHEEN = '#a27855';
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

// A lock of hair: a soft teardrop that swells near the root and tapers to a point.
const LOCK: readonly (readonly [number, number])[] = [[0, -0.1], [0.7, 0.02], [1, 0.24], [0.97, 0.48], [0.76, 0.7], [0.44, 0.88], [0.16, 0.97], [0, 1]];

/** A tapered lock from `root` along unit `dir`, `len` long, `w` wide, slightly flattened. */
function lock(b: MeshBuilder, root: readonly [number, number, number], dir: readonly [number, number, number], len: number, w: number, color: string): void {
  const alpha = Math.acos(Math.max(-1, Math.min(1, dir[1])));
  const beta = Math.atan2(-dir[2], dir[0]);
  b.setColor(color).setPattern(PATTERN.hair).setInkId(SOFT_HAIR_INK).setSway(0);
  b.at(translation(root[0], root[1], root[2]), () => {
    b.rotateY(beta);
    b.rotateZ(-alpha);
    b.scale(w, len, w * 0.7);
    b.lathe(LOCK, { segments: 10, smooth: true });
  });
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
  clumps.forEach(([az, h, r], i) => {
    const [x, y, z] = onCap(az, h, 0.86);
    const ry = Math.min(r * 0.82, 0.482 - y);
    ellipsoidFine(head, x, y, z, r, ry, r * 0.92, i % 4 === 1 ? HAIR_LIGHT : HAIR, SOFT_HAIR_INK, 20);
  });
  // Pointed locks: [azimuth, height on cap, length, width, tilt from straight down (rad), colour].
  const locks: [number, number, number, number, number, string][] = [];
  // Fringe: short locks fanning over the forehead, tips stopping well above the eyes.
  for (let i = 0; i < 6; i++) {
    const az = Math.PI / 2 + (i - 2.5) * 0.27;
    locks.push([az, 0.1 + jitter(i, 7) * 0.05, 0.06 + jitter(i, 8) * 0.025, 0.056, 0.7 + jitter(i, 9) * 0.25, i % 3 === 1 ? HAIR_LIGHT : HAIR]);
  }
  // Sides and nape: longer locks hanging down and out, stepping round the back.
  for (let i = 0; i < 16; i++) {
    const az = Math.PI / 2 + 0.95 + (i / 15) * (2 * Math.PI - 1.9);
    const nearEar = Math.abs(Math.cos(az)) > 0.8 && Math.sin(az) > -0.3;
    locks.push([az, -0.12 + jitter(i, 10) * 0.1, (nearEar ? 0.08 : 0.1) + jitter(i, 11) * 0.025, 0.062, 0.35 + jitter(i, 12) * 0.3, i % 4 === 2 ? HAIR_LIGHT : HAIR]);
  }
  // Crown: a ring of locks combed outwards, lying almost flat, giving the top its tufted edge.
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2 + 0.2;
    locks.push([az, 0.62 + jitter(i, 13) * 0.12, 0.075 + jitter(i, 14) * 0.025, 0.062, 1.95 + jitter(i, 15) * 0.25, i % 3 === 0 ? HAIR_LIGHT : HAIR]);
  }
  locks.forEach(([az, h, len, w, tilt, color], i) => {
    const root = onCap(az, h, 0.96);
    // Out from the head along the azimuth, then tipped down by `tilt` (0 hangs straight down, π/2 out).
    const outX = Math.cos(az), outZ = Math.sin(az);
    const dir: [number, number, number] = [outX * Math.sin(tilt), -Math.cos(tilt), outZ * Math.sin(tilt)];
    // Keep crown tips inside 小灯's height budget.
    const tipY = root[1] + dir[1] * len;
    const l = tipY > 0.485 ? len * Math.max(0.3, (0.485 - root[1]) / Math.max(1e-3, dir[1] * len)) : len;
    lock(head, root, dir, l, w * (0.85 + jitter(i, 16) * 0.3), color);
  });
  // Soft sheen: a few long, thin light strokes following the clumps on the crown and fringe.
  const sheen = [
    [-0.07, 0.455, 0.0, 0.055, 0.012, 0.022], [0.06, 0.452, 0.03, 0.045, 0.011, 0.02],
    [-0.1, 0.36, 0.125, 0.03, 0.016, 0.01], [0.04, 0.375, 0.14, 0.034, 0.015, 0.01],
  ] as const;
  sheen.forEach((t) => ellipsoidFine(head, t[0], t[1], t[2], t[3], t[4], t[5], HAIR_SHEEN, SOFT_HAIR_INK, 14));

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

export interface HeroPose {
  x: number;
  y: number;
  z: number;
  /** Radians, 0 faces +z. */
  yaw: number;
  /** Walk cycle radians. */
  phase: number;
  moving: boolean;
}

/** Slot matrix per joint. Feet of the bind pose sit on y. */
export function heroMatrices(pose: HeroPose): Record<HeroJoint, Mat4> {
  const swing = pose.moving ? Math.sin(pose.phase) : Math.sin(pose.phase) * 0.06;
  const bob = pose.moving ? Math.abs(Math.sin(pose.phase)) * 0.042 : Math.sin(pose.phase * 0.5) * 0.01;
  const place = (joint: readonly [number, number, number], rot: Mat4): Mat4 =>
    compose(translation(pose.x, pose.y + bob, pose.z), rotationY(pose.yaw), translation(joint[0], joint[1], joint[2]), rot);
  return {
    body: place([0, 0, 0], rotationX(pose.moving ? Math.sin(pose.phase) * 0.018 : Math.sin(pose.phase * 0.5) * 0.012)),
    head: place([0, 0.705, 0], rotationX(pose.moving ? Math.sin(pose.phase * 0.5) * 0.025 : Math.sin(pose.phase * 0.5) * 0.04)),
    armL: place([-0.15, 0.665, 0], rotationX(-swing * 0.58)),
    armR: place([0.15, 0.665, 0], rotationX(swing * 0.58)),
    legL: place([-0.078, 0.205, 0], rotationX(swing * 0.72)),
    legR: place([0.078, 0.205, 0], rotationX(-swing * 0.72)),
  };
}
