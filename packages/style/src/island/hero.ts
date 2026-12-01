// 小灯. A rounded, fully code-drawn chibi figure with joint-local parts for the slot animator.
// Look: a round, clean, toy-like children's-book figure — a big round head on a small soft body
// (about 2.4 heads tall), thin legs and short arms with round hands, big shining eyes, a small
// mouth and nose and rosy cheeks, hair sculpted as a few big smooth masses (not strands), soft
// cloth clothes. Shapes, colours and proportions are original to Hearthfall; no texture or source
// art is used.

import { compose, rotationX, rotationY, rotationZ, scaling, translation, type Mat4, type Vec3 } from '@/core/mat4';
import { EDGE_FAR, MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';
import { BODY_MARK } from '@/gen/foliage';

export type HeroJoint = 'body' | 'head' | 'eyes' | 'armL' | 'armR' | 'legL' | 'legR';

export interface HeroPart {
  name: HeroJoint;
  mesh: MeshData;
  joint: readonly [number, number, number];
}

/** What she can wear in the body slot that shows on her. */
export type HeroWorn = 'armor' | 'scarf' | 'strawhat' | 'basket';

const SKIN = '#f6d2b4';
const SKIN_SHADE = '#efb79a';
const TOP = '#ee8a4c'; //     her soft orange smock (the old vest's colour)
const TOP_TRIM = '#fbefd9';
const SHORTS = '#5f7d68';
const SOCK = '#fff7ea';
const SHOE = '#8a5a3c';
const SHOE_SOLE = '#6b4430';
const HAIR = '#6e4630';
const HAIR_DARK = '#4f3122';
const HAIR_LIGHT = '#a7714a';
const EYE = '#2a1c17';
const EYE_LOW = '#5a3626';
const MOUTH = '#8a3f35';
const CHEEK = '#f5a29a';
const BEAD = '#ffd76e';
const SATCHEL = '#b49c6e';
const SATCHEL_FLAP = '#c6ae80';
const STRAP = '#8a6444';
const BRASS = '#d2ae66';

// The composite reserves this raw id for soft surfaces without inner ink lines (face, hair).
const SOFT_HERO_INK = 65534;
// Same soft painting, but the always-on player contour (RIM pass) skips it: eyes, cheeks, mouth.
export const SOFT_HERO_INNER_INK = 65533;

/** The built figure is scaled by this when posed (heroMatrices): about 1.1 tall to the top of her hair. */
export const HERO_SCALE = 1.08;

/** Joint positions in the bind pose (feet on y = 0), before HERO_SCALE. */
export const HERO_JOINTS: Record<HeroJoint, readonly [number, number, number]> = {
  body: [0, 0, 0],
  head: [0, 0.575, 0],
  eyes: [0, 0.575, 0],
  armL: [-0.118, 0.5, 0],
  armR: [0.118, 0.5, 0],
  legL: [-0.06, 0.205, 0],
  legR: [0.06, 0.205, 0],
};

// The skull, head-local: centre and radii. The face sits on it, the hair shell round it.
const SK = { x: 0, y: 0.215, z: 0.008, rx: 0.232, ry: 0.205, rz: 0.212 } as const;

type V3 = [number, number, number];
type RGB = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const hex = (h: string): RGB => [0, 1, 2].map((k) => Number.parseInt(h.slice(1 + k * 2, 3 + k * 2), 16)) as RGB;
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * Math.min(1, Math.max(0, t)))) as RGB;
const smooth = (e0: number, e1: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// Fifteen rings (was eleven): seen close, the slim arms and legs showed their rings as soft facets.
const SPHERE: readonly (readonly [number, number])[] = Array.from({ length: 15 }, (_, i) => {
  const t = -Math.PI / 2 + (i / 14) * Math.PI;
  return [Math.abs(Math.cos(t)) < 1e-9 ? 0 : Math.cos(t), Math.sin(t)] as const;
});

function ellipsoid(
  b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number,
  color: string, pattern: number, ink: string | number, segments = 16,
): void {
  b.setColor(color).setPattern(pattern);
  if (typeof ink === 'number') b.setInkId(ink);
  else b.setInk(ink);
  b.setSway(0);
  // Skin is marked for its warm translucency (BODY_MARK); anything else is plain.
  b.setEdge(color === SKIN || color === SKIN_SHADE ? BODY_MARK.skin : EDGE_FAR);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE, { segments, smooth: true });
  });
}

/** A surface of revolution with an oval cross-section (`zs` squashes it front to back). */
function lathe(b: MeshBuilder, profile: readonly (readonly [number, number])[], color: string, pattern: number, ink: string | number, zs = 1, segments = 22, z = 0): void {
  b.setColor(color).setPattern(pattern);
  if (typeof ink === 'number') b.setInkId(ink);
  else b.setInk(ink);
  b.setSway(0);
  b.at(translation(0, 0, z), () => {
    b.scale(1, 1, zs);
    b.lathe(profile, { segments, smooth: true });
  });
}

/**
 * A sculpted shell round a centre: a sphere of radii `r`, each direction (azimuth from +z toward
 * +x, elevation) pushed out by `scale(az, el)` and painted `color(az, el, normal)`. Smooth normals
 * come from the shell itself, so bulges and grooves shade as one soft mass.
 */
function sculpt(
  b: MeshBuilder, c: V3, r: V3, nAz: number, nEl: number,
  scale: (az: number, el: number) => number,
  color: (az: number, el: number, n: V3) => RGB,
): void {
  const P: V3[][] = [];
  for (let i = 0; i <= nEl; i++) {
    const el = -Math.PI / 2 + (Math.PI * i) / nEl;
    const row: V3[] = [];
    for (let j = 0; j < nAz; j++) {
      const az = -Math.PI + (2 * Math.PI * j) / nAz;
      const k = scale(az, el);
      row.push([c[0] + r[0] * Math.sin(az) * Math.cos(el) * k, c[1] + r[1] * Math.sin(el) * k, c[2] + r[2] * Math.cos(az) * Math.cos(el) * k]);
    }
    P.push(row);
  }
  const N: V3[][] = P.map((row, i) => row.map((p, j) => {
    if (i === 0 || i === nEl) return norm3(sub(p, c));
    const du = sub(row[(j + 1) % nAz]!, row[(j - 1 + nAz) % nAz]!);
    const dv = sub(P[i + 1]![j]!, P[i - 1]![j]!);
    let n = norm3(cross3(du, dv));
    if (dot3(n, sub(p, c)) < 0) n = [-n[0], -n[1], -n[2]];
    return n;
  }));
  const C: RGB[][] = P.map((row, i) => row.map((_, j) => color(-Math.PI + (2 * Math.PI * j) / nAz, -Math.PI / 2 + (Math.PI * i) / nEl, N[i]![j]!)));
  const face = (a: [number, number], bb: [number, number], cc: [number, number]): void => {
    const pa = P[a[0]]![a[1]]!, pb = P[bb[0]]![bb[1]]!, pc = P[cc[0]]![cc[1]]!;
    const fn = cross3(sub(pb, pa), sub(pc, pa));
    if (Math.hypot(fn[0], fn[1], fn[2]) < 1e-12) return;
    const na = N[a[0]]![a[1]]!, nb = N[bb[0]]![bb[1]]!, nc = N[cc[0]]![cc[1]]!;
    const opts = (x: [number, number][]) => ({ colors: x.map(([i, j]) => C[i]![j]!), normals: x.map(([i, j]) => N[i]![j]!) });
    if (dot3(fn, add(add(na, nb), nc)) >= 0) b.tri(pa, pb, pc, opts([a, bb, cc]));
    else b.tri(pa, pc, pb, opts([a, cc, bb]));
  };
  for (let i = 0; i < nEl; i++) {
    for (let j = 0; j < nAz; j++) {
      const j1 = (j + 1) % nAz;
      face([i, j], [i + 1, j], [i + 1, j1]);
      face([i, j], [i + 1, j1], [i, j1]);
    }
  }
}

/** A point on the skull (head-local) for face height y and offset x, lifted `out` along its normal. */
function onSkull(x: number, y: number, out = 0): { p: V3; n: V3 } {
  const u = x / SK.rx, v = (y - SK.y) / SK.ry;
  const z = SK.z + SK.rz * Math.sqrt(Math.max(0, 1 - u * u - v * v));
  const n = norm3([x / (SK.rx * SK.rx), (y - SK.y) / (SK.ry * SK.ry), (z - SK.z) / (SK.rz * SK.rz)]);
  return { p: [x + n[0] * out, y + n[1] * out, z + n[2] * out], n };
}

/** Draw `fn` in a frame sitting on the skull at (x, y), facing out along the surface. */
function onFace(b: MeshBuilder, x: number, y: number, out: number, fn: () => void): void {
  const { p, n } = onSkull(x, y, out);
  b.at(translation(p[0], p[1], p[2]), () => {
    b.rotateY(Math.atan2(n[0], n[2]));
    b.rotateX(-Math.asin(Math.max(-1, Math.min(1, n[1]))));
    fn();
  });
}

// ── hair ────────────────────────────────────────────────────────────────
// One sculpted shell round the skull. Where it is hair the shell stands off the head in a few big
// smooth masses; elsewhere (the face, under the hairline) it dives inside the skull, so its edge
// is a clean bevel: a side-swept fringe of three broad, rounded bangs, a lock in front of each ear,
// and a full rounded back down to the nape.
const BANGS = [-0.52, -0.06, 0.4] as const;
const gauss = (x: number, w: number): number => Math.exp(-(x / w) * (x / w));
function hairline(az: number): number {
  const a = Math.abs(az);
  let tips = 0;
  for (const c of BANGS) tips = Math.max(tips, gauss(az - c, 0.17));
  const front = 0.36 - 0.16 * tips;
  const side = -0.02 - 0.34 * gauss(a - 1.2, 0.19);
  const back = -0.5 - 0.09 * Math.pow(Math.abs(Math.cos(az * 2.5)), 0.7);
  return front + (side - front) * smooth(0.55, 1.05, a) + (back - side) * smooth(1.45, 2.0, a);
}
function hairShell(az: number, el: number): number {
  // Distance from the hairline measured across it (not just up), so its steep runs at the temples
  // are as soft a bevel as the level runs over the brow.
  const hl = hairline(az);
  const slope = (hairline(az + 0.01) - hairline(az - 0.01)) / 0.02 / Math.max(0.3, Math.cos(el));
  const m = smooth(-0.055, 0.055, (el - hl) / Math.sqrt(1 + slope * slope));
  let lift = 1.075 + 0.035 * smooth(0.2, 1.2, el);
  // Big soft masses: the crown, a swell over each side, the round back, each bang a little fuller.
  const lobe = (a0: number, e0: number, amp: number, w: number): number => {
    const d = Math.acos(Math.max(-1, Math.min(1, Math.cos(el) * Math.cos(e0) * Math.cos(az - a0) + Math.sin(el) * Math.sin(e0))));
    return amp * gauss(d, w);
  };
  // (three big locks down the back, so it is not one bowl from behind)
  for (const c of [Math.PI - 0.62, Math.PI, -Math.PI + 0.62]) lift += lobe(c, -0.05, 0.028, 0.32);
  lift += lobe(0.35, 1.0, 0.03, 0.55) + lobe(-1.35, 0.25, 0.035, 0.5) + lobe(1.4, 0.3, 0.028, 0.5) + lobe(Math.PI, 0.15, 0.03, 0.7);
  for (const c of BANGS) lift += lobe(c, 0.4, 0.035, 0.22);
  // The ends at the sides and back flick out a little: a soft rounded curl-under, not a cut edge.
  lift += 0.045 * (1 - smooth(hl, hl + 0.3, el)) * smooth(0.6, 1.3, Math.abs(az));
  // The parting: a soft groove from the brow back over the crown, left of centre.
  lift -= 0.022 * gauss(az + 0.3, 0.07) * smooth(0.45, 0.85, el) * (1 - smooth(1.25, 1.5, el));
  // Between the bangs a shallow crease, so each reads as its own sculpted lock.
  if (Math.abs(az) < 0.8) for (let k = 0; k < BANGS.length - 1; k++) lift -= 0.03 * gauss(az - (BANGS[k]! + BANGS[k + 1]!) / 2, 0.06) * (1 - smooth(0.45, 0.85, el));
  // and soft creases between those locks, fading out toward the crown
  if (Math.abs(az) > 2.0) for (const c of [Math.PI - 0.31, -Math.PI + 0.31]) lift -= 0.022 * gauss(az - c, 0.07) * (1 - smooth(0.25, 0.75, el));
  return 0.9 + (lift - 0.9) * m;
}
const HAIR_RGB = hex(HAIR), HAIR_DARK_RGB = hex(HAIR_DARK), HAIR_LIGHT_RGB = hex(HAIR_LIGHT);
function hairColor(az: number, el: number, n: V3): RGB {
  const hl = hairline(az);
  // Darker toward the ends and underneath, a soft band of sheen round the upper head.
  const ends = 1 - smooth(hl, hl + 0.22, el);
  const under = smooth(0.1, -0.6, n[1]);
  const band = smooth(0.42, 0.66, el) * (1 - smooth(0.78, 1.02, el)) * (0.55 + 0.45 * Math.max(0, n[2] * 0.7 + n[0] * 0.3));
  let c = mixRGB(HAIR_RGB, HAIR_DARK_RGB, Math.max(ends * 0.7, under * 0.6));
  c = mixRGB(c, HAIR_LIGHT_RGB, band * 0.75);
  return c;
}

/** A point on the outside of the hair (head-local), for things clipped into it. */
function onHair(az: number, el: number, out = 1): V3 {
  const k = hairShell(az, el) * out;
  return [SK.x + SK.rx * Math.sin(az) * Math.cos(el) * k, SK.y + SK.ry * Math.sin(el) * k, SK.z + SK.rz * Math.cos(az) * Math.cos(el) * k];
}

// ── the parts ───────────────────────────────────────────────────────────
// The smock, as (radius, height) up the body: a soft A-line from the hem to the shoulders.
const SMOCK: readonly (readonly [number, number])[] = [
  [0, 0.168], [0.118, 0.17], [0.142, 0.186], [0.146, 0.215], [0.138, 0.28], [0.126, 0.36], [0.114, 0.44], [0.1, 0.5], [0.08, 0.545], [0.05, 0.575], [0, 0.582],
];
const SMOCK_Z = 0.86;
const smockR = (y: number): number => {
  for (let i = 1; i < SMOCK.length; i++) {
    const [r0, y0] = SMOCK[i - 1]!, [r1, y1] = SMOCK[i]!;
    if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }
  return 0;
};

/** A band of colour lying on the smock from (x0, y0) to (x1, y1), front (side 1) or back (-1). */
function bandOnSmock(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, side: 1 | -1, w: number, color: string, ink: string, lift = 0.006): void {
  b.setColor(color).setPattern(PATTERN.cloth).setInk(ink).setSway(0);
  const steps = 10;
  const at = (t: number, o: number): V3 => {
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    const r = smockR(y) + lift;
    const xx = Math.max(-r * 0.98, Math.min(r * 0.98, x));
    const z = side * Math.sqrt(Math.max(0, r * r - xx * xx)) * SMOCK_Z;
    return [xx, y + o, z];
  };
  for (let k = 0; k < steps; k++) {
    const a = k / steps, c = (k + 1) / steps;
    const q: [V3, V3, V3, V3] = [at(a, -w), at(c, -w), at(c, w), at(a, w)];
    if (side > 0) b.quad(q[3], q[2], q[1], q[0]);
    else b.quad(q[0], q[1], q[2], q[3]);
  }
}

export function heroParts(): HeroPart[] {
  // Body: the smock, a little round collar, shorts peeking under the hem, a small satchel.
  const body = new MeshBuilder({ ink: 'lumi-body' });
  lathe(body, SMOCK, TOP, PATTERN.cloth, 'smock', SMOCK_Z);
  // A soft hem band and a round collar.
  lathe(body, [[0.145, 0.176], [0.152, 0.19], [0.151, 0.207], [0.144, 0.214]], TOP_TRIM, PATTERN.cloth, 'smock-hem', SMOCK_Z * 1.02);
  lathe(body, [[0.05, 0.548], [0.092, 0.548], [0.112, 0.562], [0.104, 0.582], [0.068, 0.59], [0.05, 0.585]], TOP_TRIM, PATTERN.cloth, 'collar', 0.92, 22, 0.006);
  // Two big round buttons down the front.
  for (const y of [0.47, 0.39]) {
    const z = smockR(y) * SMOCK_Z;
    ellipsoid(body, 0, y, z - 0.002, 0.017, 0.017, 0.008, TOP_TRIM, PATTERN.none, 'buttons', 12);
  }
  ellipsoid(body, 0, 0.17, 0.004, 0.122, 0.06, 0.1, SHORTS, PATTERN.cloth, 'shorts', 18);
  // Satchel on the left hip on a strap over the right shoulder.
  ellipsoid(body, -0.152, 0.27, 0.035, 0.058, 0.06, 0.038, SATCHEL, PATTERN.cloth, 'satchel', 16);
  ellipsoid(body, -0.152, 0.3, 0.066, 0.056, 0.032, 0.014, SATCHEL_FLAP, PATTERN.cloth, 'satchel-flap', 14);
  ellipsoid(body, -0.152, 0.285, 0.08, 0.012, 0.012, 0.006, BRASS, PATTERN.none, 'satchel-buckle', 10);
  bandOnSmock(body, 0.085, 0.548, -0.13, 0.3, 1, 0.012, STRAP, 'strap');
  bandOnSmock(body, 0.085, 0.548, -0.13, 0.3, -1, 0.012, STRAP, 'strap');

  // Head: the skull, small ears, the hair shell, the face, the lamp bead.
  const head = new MeshBuilder({ ink: 'lumi-head' });
  ellipsoid(head, SK.x, SK.y, SK.z, SK.rx, SK.ry, SK.rz, SKIN, PATTERN.none, SOFT_HERO_INK, 28);
  for (const s of [-1, 1]) ellipsoid(head, s * 0.222, 0.19, 0.005, 0.034, 0.044, 0.028, SKIN, PATTERN.none, SOFT_HERO_INK, 12);
  head.setPattern(PATTERN.none).setInkId(SOFT_HERO_INK).setSway(0);
  head.setEdge(BODY_MARK.hair);
  sculpt(head, [SK.x, SK.y, SK.z], [SK.rx, SK.ry, SK.rz], 120, 56, hairShell, hairColor);
  head.setEdge(EDGE_FAR);
  // A tiny nose, a small smile and soft rosy cheeks.
  onFace(head, 0, 0.152, -0.002, () => ellipsoid(head, 0, 0, 0, 0.016, 0.011, 0.009, SKIN_SHADE, PATTERN.none, SOFT_HERO_INNER_INK, 12));
  for (let k = 0; k < 7; k++) {
    const t = (k / 6) * 2 - 1;
    onFace(head, t * 0.02, 0.118 - (1 - t * t) * 0.007 + Math.abs(t) * 0.002, -0.001, () => ellipsoid(head, 0, 0, 0, 0.0055, 0.0042, 0.003, MOUTH, PATTERN.none, SOFT_HERO_INNER_INK, 8));
  }
  for (const s of [-1, 1]) onFace(head, s * 0.128, 0.13, -0.001, () => ellipsoid(head, 0, 0, 0, 0.038, 0.024, 0.006, CHEEK, PATTERN.none, SOFT_HERO_INNER_INK, 14));
  // The signature warm lamp bead, clipped into the hair over the right temple.
  {
    const p = onHair(0.95, 0.7, 1.0);
    ellipsoid(head, p[0], p[1], p[2], 0.03, 0.016, 0.028, '#b48f58', PATTERN.none, 'clip', 12);
    ellipsoid(head, p[0] + 0.012, p[1] + 0.03, p[2] + 0.012, 0.046, 0.046, 0.044, BEAD, PATTERN.glow, 'bead', 16);
    ellipsoid(head, p[0] - 0.006, p[1] + 0.05, p[2] + 0.04, 0.013, 0.011, 0.008, '#fff3b8', PATTERN.glow, 'bead-highlight', 8);
  }

  // Eyes, on their own joint so they can blink: tall shining ovals with two catchlights.
  const eyes = new MeshBuilder({ ink: 'lumi-eyes' });
  for (const s of [-1, 1]) {
    onFace(eyes, s * 0.078, 0.186, -0.004, () => {
      ellipsoid(eyes, 0, 0, 0, 0.029, 0.039, 0.011, EYE, PATTERN.none, SOFT_HERO_INNER_INK, 16);
      ellipsoid(eyes, 0, -0.018, 0.004, 0.02, 0.013, 0.008, EYE_LOW, PATTERN.none, SOFT_HERO_INNER_INK, 12);
      ellipsoid(eyes, s * 0.009, 0.014, 0.01, 0.011, 0.012, 0.004, '#ffffff', PATTERN.none, SOFT_HERO_INNER_INK, 12);
      ellipsoid(eyes, -s * 0.01, -0.016, 0.01, 0.005, 0.005, 0.003, '#fff8ee', PATTERN.none, SOFT_HERO_INNER_INK, 8);
    });
  }

  const arm = (side: 'armL' | 'armR'): MeshData => {
    const s = side === 'armL' ? -1 : 1;
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    // A puffed short sleeve, a slim arm angled a little out, a round hand (no fingers).
    ellipsoid(b, s * 0.012, -0.03, 0, 0.05, 0.056, 0.05, TOP, PATTERN.cloth, 'sleeve', 16);
    ellipsoid(b, s * 0.016, -0.068, 0, 0.046, 0.016, 0.046, TOP_TRIM, PATTERN.cloth, 'cuff', 14);
    ellipsoid(b, s * 0.02, -0.145, 0.004, 0.025, 0.075, 0.025, SKIN, PATTERN.none, 'arm', 20);
    ellipsoid(b, s * 0.022, -0.238, 0.008, 0.041, 0.041, 0.04, SKIN, PATTERN.none, 'hand', 20);
    return b.build();
  };

  const leg = (side: 'legL' | 'legR'): MeshData => {
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    // A thin leg, a folded sock, a round little shoe.
    ellipsoid(b, 0, -0.075, 0, 0.026, 0.075, 0.026, SKIN, PATTERN.none, 'leg', 20);
    ellipsoid(b, 0, -0.142, 0.002, 0.031, 0.024, 0.031, SOCK, PATTERN.cloth, 'sock', 18);
    ellipsoid(b, 0, -0.17, 0.02, 0.047, 0.036, 0.066, SHOE, PATTERN.none, 'shoe', 16);
    ellipsoid(b, 0, -0.196, 0.02, 0.046, 0.009, 0.064, SHOE_SOLE, PATTERN.none, 'sole', 14);
    return b.build();
  };

  return [
    { name: 'body', mesh: body.build(), joint: HERO_JOINTS.body },
    { name: 'head', mesh: head.build(), joint: HERO_JOINTS.head },
    { name: 'eyes', mesh: eyes.build(), joint: HERO_JOINTS.eyes },
    { name: 'armL', mesh: arm('armL'), joint: HERO_JOINTS.armL },
    { name: 'armR', mesh: arm('armR'), joint: HERO_JOINTS.armR },
    { name: 'legL', mesh: leg('legL'), joint: HERO_JOINTS.legL },
    { name: 'legR', mesh: leg('legR'), joint: HERO_JOINTS.legR },
  ];
}

/** What she wears in the body slot, built in the frame of the joint it rides on. */
/**
 * M5: the bedroll she sleeps on, in her root frame (feet origin, facing +z): a woven grass mat lying
 * on the ground under the sleeping pose, with a rolled-up pillow end under her head.
 */
export type HeroBed = 'mat' | 'quilt';

/**
 * What she sleeps on. The 睡草席 is a woven straw mat with a straw pillow. The 丝绒被 (M6 art) is
 * its own thing: a pale lilac silk underlay with a stitched edge, a plump silk pillow, and a soft
 * quilt drawn up over her to the shoulders, its top folded back, little stitch knots over it.
 * Built for her sleep pose: head toward -z, feet toward +z, the body about 0.2 up.
 */
export function heroBedMesh(kind: HeroBed = 'mat'): MeshData {
  const b = new MeshBuilder({ ink: kind === 'quilt' ? 'quilt' : 'bedroll' });
  if (kind === 'mat') {
    b.setColor('#cdc57e').setPattern(PATTERN.thatch).setInk('bed-mat').setSway(0);
    b.box([-0.34, 0, -0.78], [0.34, 0.035, 0.66]);
    b.setColor('#a59a55').setPattern(PATTERN.thatch).setInk('bed-edge');
    for (const s of [-1, 1]) b.box([s > 0 ? 0.3 : -0.36, 0, -0.8], [s > 0 ? 0.36 : -0.3, 0.05, 0.68]);
    b.setColor('#e8d9ae').setPattern(PATTERN.cloth).setInk('bed-pillow');
    b.at(translation(0, 0.085, -0.4), () => {
      b.rotateZ(Math.PI / 2);
      b.lathe([[0.0, -0.27], [0.07, -0.26], [0.085, 0], [0.07, 0.26], [0.0, 0.27]], { segments: 14, smooth: true, capBottom: true, capTop: true });
    });
    return b.build();
  }
  // Underlay: silk, a little thicker than the mat, with a darker stitched hem.
  b.setColor('#d8cde6').setPattern(PATTERN.cloth).setInk('quilt-under').setSway(0);
  b.box([-0.37, 0, -0.8], [0.37, 0.05, 0.7]);
  b.setColor('#b3a2c8').setPattern(PATTERN.cloth).setInk('quilt-hem');
  for (const s of [-1, 1]) b.box([s > 0 ? 0.34 : -0.39, 0, -0.82], [s > 0 ? 0.39 : -0.34, 0.06, 0.72]);
  // A plump silk pillow.
  b.setColor('#f3edf8').setPattern(PATTERN.cloth).setInk('quilt-pillow');
  b.at(translation(0, 0.1, -0.44), () => {
    b.rotateZ(Math.PI / 2);
    b.scale(1, 1, 1.3);
    b.lathe([[0.0, -0.29], [0.08, -0.28], [0.1, 0], [0.08, 0.28], [0.0, 0.29]], { segments: 16, smooth: true, capBottom: true, capTop: true });
  });
  // The quilt over her: a puffy duvet with a squarish, soft-cornered footprint (a superellipse),
  // domed over her and drooping to the underlay at the edges, with a few shallow folds.
  b.setColor('#e7ddf1').setPattern(PATTERN.cloth).setInk('quilt-cover');
  const QW = 0.4, QL = 0.48, QZ = 0.29, QY = 0.055, QH = 0.31;
  const quiltAt = (r: number, a: number): Vec3 => {
    const ca = Math.cos(a), sa = Math.sin(a);
    const cx = Math.sign(ca) * Math.abs(ca) ** 0.55, sz = Math.sign(sa) * Math.abs(sa) ** 0.55;
    const lift = Math.max(0, 1 - r ** 4) ** 0.55 * (1 + 0.04 * Math.sin(a * 5 + 0.7) * r * r);
    return [QW * r * cx, QY + QH * lift, QZ + QL * r * sz];
  };
  const quiltNormal = (r: number, a: number): Vec3 => {
    const e = 1e-3;
    const p0 = quiltAt(Math.max(0, r - e), a), p1 = quiltAt(Math.min(1, r + e), a);
    const q0 = quiltAt(Math.max(r, 0.02), a - e), q1 = quiltAt(Math.max(r, 0.02), a + e);
    const dr: Vec3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const da: Vec3 = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
    let n: Vec3 = [da[1] * dr[2] - da[2] * dr[1], da[2] * dr[0] - da[0] * dr[2], da[0] * dr[1] - da[1] * dr[0]];
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const RINGS = 9, SEGS = 28;
  for (let i = 0; i < RINGS; i++) {
    const r0 = i / RINGS, r1 = (i + 1) / RINGS;
    for (let j = 0; j < SEGS; j++) {
      const a0 = (j / SEGS) * Math.PI * 2, a1 = ((j + 1) / SEGS) * Math.PI * 2;
      // Seen from above, increasing angle runs x→z, which is clockwise: so go a1 before a0.
      b.quad(quiltAt(r0, a1), quiltAt(r1, a1), quiltAt(r1, a0), quiltAt(r0, a0), {
        normals: [quiltNormal(r0, a1), quiltNormal(r1, a1), quiltNormal(r1, a0), quiltNormal(r0, a0)],
      });
    }
  }
  // Its top edge folded back, in the paler lining.
  b.setColor('#f8f3fb').setPattern(PATTERN.cloth).setInk('quilt-fold');
  b.at(translation(0, 0.17, -0.16), () => {
    b.rotateZ(Math.PI / 2);
    b.scale(1, 1, 0.75);
    b.lathe([[0.0, -0.39], [0.075, -0.38], [0.09, 0], [0.075, 0.38], [0.0, 0.39]], { segments: 14, smooth: true, capBottom: true, capTop: true });
  });
  // Stitch knots in a grid over the top, tufting the down.
  b.setColor('#a995c2').setPattern(PATTERN.none).setInkId(SOFT_HERO_INNER_INK);
  for (const [qx, qz] of [[-0.2, 0.08], [0.2, 0.08], [0, 0.24], [-0.2, 0.4], [0.2, 0.4], [0, 0.56], [-0.2, 0.66], [0.2, 0.66]] as const) {
    const u = qx / QW, w = (qz - QZ) / QL;
    const r = (Math.abs(u) ** (1 / 0.55 * 2) + Math.abs(w) ** (1 / 0.55 * 2)) ** (0.55 / 2);
    const top = QY + QH * Math.max(0, 1 - r ** 4) ** 0.55 - 0.004;
    b.at(translation(qx, top, qz), () => {
      b.scale(0.02, 0.012, 0.02);
      b.lathe([[0, -1], [0.86, -0.5], [1, 0], [0.86, 0.5], [0, 1]], { segments: 6, smooth: true });
    });
  }
  return b.build();
}

export function heroWornMesh(kind: HeroWorn): { joint: HeroJoint; mesh: MeshData } {
  const b = new MeshBuilder({ ink: `worn-${kind}` });
  if (kind === 'strawhat') {
    // A wide soft brim and a round crown with a red band, sitting on the hair.
    b.at(translation(0, 0.315, -0.015), () => {
      b.rotateX(-0.1);
      lathe(b, [[0, -0.01], [0.24, -0.012], [0.36, -0.03], [0.385, -0.02], [0.375, -0.002], [0.3, 0.012], [0.245, 0.02]], '#ecd391', PATTERN.thatch, 'hat-brim', 1, 32);
      lathe(b, [[0.25, 0.015], [0.258, 0.07], [0.24, 0.13], [0.17, 0.168], [0, 0.178]], '#e6c67d', PATTERN.thatch, 'hat-crown', 1, 28);
      lathe(b, [[0.253, 0.02], [0.262, 0.04], [0.26, 0.062], [0.255, 0.068]], '#d0584a', PATTERN.cloth, 'hat-band', 1, 28);
    });
    return { joint: 'head', mesh: b.build() };
  }
  if (kind === 'scarf') {
    // A plump knitted roll round the neck and a short tail falling over the chest.
    b.setColor('#d4504a').setPattern(PATTERN.cloth).setInk('scarf').setSway(0);
    b.at(translation(0, 0.552, 0.004), () => {
      b.scale(1, 1, 0.9);
      const R = 0.1, r = 0.045, seg = 24, ring = 10;
      for (let i = 0; i < seg; i++) {
        for (let j = 0; j < ring; j++) {
          const p = (a: number, c: number): [number, number, number] => [Math.sin(a) * (R + Math.cos(c) * r), Math.sin(c) * r, Math.cos(a) * (R + Math.cos(c) * r)];
          const nrm = (a: number, c: number): [number, number, number] => [Math.sin(a) * Math.cos(c), Math.sin(c), Math.cos(a) * Math.cos(c)];
          const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, c0 = (j / ring) * Math.PI * 2, c1 = ((j + 1) / ring) * Math.PI * 2;
          b.quad(p(a0, c0), p(a0, c1), p(a1, c1), p(a1, c0), { normals: [nrm(a0, c0), nrm(a0, c1), nrm(a1, c1), nrm(a1, c0)] });
        }
      }
    });
    ellipsoid(b, -0.055, 0.465, 0.112, 0.036, 0.075, 0.02, '#d4504a', PATTERN.cloth, 'scarf', 14);
    ellipsoid(b, -0.057, 0.39, 0.112, 0.038, 0.013, 0.022, '#f0d9b5', PATTERN.cloth, 'scarf-fringe', 12);
    return { joint: 'body', mesh: b.build() };
  }
  if (kind === 'armor') {
    // A breastplate of light boards over the smock, round-shouldered, with leather straps.
    lathe(b, [[0.128, 0.28], [0.13, 0.34], [0.124, 0.42], [0.112, 0.49], [0.094, 0.535], [0.07, 0.56]], '#b98a55', PATTERN.planks, 'armor', SMOCK_Z * 1.12, 22);
    lathe(b, [[0.126, 0.27], [0.133, 0.28], [0.133, 0.295], [0.126, 0.3]], '#7d5636', PATTERN.cloth, 'armor-belt', SMOCK_Z * 1.14, 22);
    for (const s of [-1, 1]) {
      ellipsoid(b, s * 0.095, 0.53, 0, 0.048, 0.03, 0.06, '#a77a4a', PATTERN.planks, 'armor-pauldron', 14);
      ellipsoid(b, s * 0.06, 0.48, 0.1, 0.011, 0.011, 0.006, BRASS, PATTERN.none, 'armor-rivet', 8);
    }
    return { joint: 'body', mesh: b.build() };
  }
  // basket: a woven pannier on her back on two straps.
  b.at(translation(0, 0.36, -0.17), () => {
    b.rotateX(0.12);
    lathe(b, [[0, -0.1], [0.085, -0.1], [0.098, -0.06], [0.106, 0.06], [0.112, 0.1], [0.1, 0.104], [0.094, 0.07], [0, 0.07]], '#c49a5c', PATTERN.thatch, 'basket', 0.8, 20);
  });
  for (const s of [-1, 1]) bandOnSmock(b, s * 0.06, 0.55, s * 0.08, 0.36, 1, 0.011, STRAP, 'basket-strap');
  return { joint: 'body', mesh: b.build() };
}

export type HeroAct = 'chop' | 'mine' | 'pick' | 'gather' | 'fuel' | 'place' | 'attack' | 'sleep';

export interface HeroPose {
  x: number;
  y: number;
  z: number;
  /** Radians, 0 faces +z. */
  yaw: number;
  /** Walk cycle radians. */
  phase: number;
  moving: boolean;
  /** Seconds on a free-running clock (blinks, idle fidgets). Not the sim's. */
  time?: number;
  /** Working: which motion, and how far through one swing (0–1). */
  act?: HeroAct | null;
  actT?: number;
  /** 0 alive, up to 1 a ghost: the body hollows to an ink shell. */
  ghost?: number;
  /** M6: asleep on which bedroll (default the mat). */
  bed?: HeroBed;
  /** M6: indoors (asleep in the hut): not drawn at all. */
  hidden?: boolean;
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

// A smooth bump 0→1→0 over [a, b] on a repeating clock of `period` seconds.
const pulse = (t: number, period: number, a: number, b: number): number => {
  const u = ((t % period) + period) % period;
  if (u < a || u > b) return 0;
  return Math.sin(((u - a) / (b - a)) * Math.PI);
};

/** How shut her eyes are now (0 open, 1 shut): a quick blink every few seconds, now and then twice. */
export function heroBlink(time: number): number {
  const u = ((time % 3.7) + 3.7) % 3.7;
  const one = (c: number): number => Math.max(0, 1 - Math.abs(u - c) / 0.075);
  return Math.min(1, one(3.45) + (Math.floor(time / 3.7) % 3 === 1 ? one(3.62) : 0));
}

/** Slot matrix per joint. Feet of the bind pose sit on y. */
export function heroMatrices(pose: HeroPose): Record<HeroJoint, Mat4> {
  const J = HERO_JOINTS;
  const time = pose.time ?? pose.phase / 2;
  const blink = heroBlink(time);
  const eyeY = SK.y - 0.03 + J.head[1];
  // The whole figure is built a little small and scaled up here, so she stands about 1.1 tall.
  const root = compose(translation(pose.x, pose.y, pose.z), rotationY(pose.yaw), scaling(HERO_SCALE));
  const eyesOn = (head: Mat4, shut = blink): Mat4 => compose(head, translation(0, eyeY - J.head[1], 0.2), scaling(1, 1 - 0.9 * shut, 1), translation(0, -(eyeY - J.head[1]), -0.2));
  if (pose.act === 'sleep') {
    // M5: asleep on her back on the bedroll, feet toward +z, eyes shut, breathing slow; the head
    // rolled a little to one side, the arms resting at her sides.
    const breathe = Math.sin(time * 1.6) * 0.012;
    const lying = compose(translation(pose.x, pose.y, pose.z), rotationY(pose.yaw), translation(0, 0.2, 0.5), rotationX(-Math.PI / 2), scaling(HERO_SCALE), scaling(1 + breathe, 1, 1 + breathe));
    const at = (joint: readonly [number, number, number], rot: Mat4): Mat4 => compose(lying, translation(joint[0], joint[1], joint[2]), rot);
    const head = at(J.head, compose(rotationX(0.18), rotationZ(0.22)));
    return {
      body: at(J.body, rotationX(0)),
      head,
      eyes: eyesOn(head, 1),
      armL: at(J.armL, rotationZ(-0.12)),
      armR: at(J.armR, rotationZ(0.12)),
      legL: at(J.legL, rotationX(0)),
      legR: at(J.legR, rotationX(0)),
    };
  }
  if (pose.act && !pose.moving) {
    const w = workPose(pose.act, Math.min(1, Math.max(0, pose.actT ?? 0)));
    // Lean from the hips: the body tips forward round the hip joint, and the head and arms ride on it.
    const hip = compose(root, translation(0, 0.22, 0), rotationX(w.lean), translation(0, -0.22, 0));
    const onBody = (joint: readonly [number, number, number], rot: Mat4): Mat4 => compose(hip, translation(joint[0], joint[1], joint[2]), rot);
    const head = onBody(J.head, rotationX(w.head));
    return {
      body: onBody(J.body, rotationX(0)),
      head,
      eyes: eyesOn(head),
      armL: onBody(J.armL, rotationX(w.armL)),
      armR: onBody(J.armR, rotationX(w.armR)),
      legL: compose(root, translation(J.legL[0], J.legL[1], J.legL[2])),
      legR: compose(root, translation(J.legR[0], J.legR[1], J.legR[2])),
    };
  }
  if (pose.moving) {
    // A bouncy little trot: two hops a stride, landing with a squash, the body leaning in, the head
    // bobbing a beat behind, arms swinging wide from the shoulder.
    const s = Math.sin(pose.phase);
    const hop = Math.abs(Math.sin(pose.phase));
    const land = 1 - hop;
    const bob = hop * 0.055;
    const squash = 1 - land * land * 0.06;
    const body = compose(root, translation(0, bob, 0), rotationX(0.08), rotationZ(s * 0.05), scaling(1 + (1 - squash) * 0.6, squash, 1 + (1 - squash) * 0.6));
    const at = (joint: readonly [number, number, number]): Mat4 => compose(body, translation(joint[0], joint[1] * 1, joint[2]));
    const head = compose(at(J.head), rotationX(-0.06 + Math.sin(pose.phase * 2 - 0.9) * 0.05), rotationZ(-s * 0.06));
    return {
      body,
      head,
      eyes: eyesOn(head),
      armL: compose(at(J.armL), rotationX(-s * 0.85), rotationZ(-0.22 - hop * 0.12)),
      armR: compose(at(J.armR), rotationX(s * 0.85), rotationZ(0.22 + hop * 0.12)),
      legL: compose(root, translation(J.legL[0], J.legL[1] + bob * 0.9, J.legL[2]), rotationX(s * 0.8)),
      legR: compose(root, translation(J.legR[0], J.legR[1] + bob * 0.9, J.legR[2]), rotationX(-s * 0.8)),
    };
  }
  // Standing: she breathes, sways from foot to foot, tilts her head one way and the other, now and
  // then looks round to one side, and gives a little bounce on her toes.
  const breathe = Math.sin(time * 2.4);
  const sway = Math.sin(time * 0.9);
  const look = pulse(time, 7.3, 4.2, 6.0) - pulse(time + 3.1, 9.1, 5.0, 6.6);
  const bounce = pulse(time, 5.9, 2.0, 2.45);
  const lift = bounce * 0.03;
  const squash = 1 - pulse(time, 5.9, 1.85, 2.05) * 0.05 - pulse(time, 5.9, 2.45, 2.65) * 0.04;
  const body = compose(root, translation(0, lift, 0), rotationZ(sway * 0.025), scaling(1 + (1 - squash) * 0.5, squash * (1 + breathe * 0.012), 1 + (1 - squash) * 0.5));
  const at = (joint: readonly [number, number, number]): Mat4 => compose(body, translation(joint[0], joint[1], joint[2]));
  const head = compose(at(J.head), rotationY(look * 0.5), rotationZ(Math.sin(time * 0.7 + 1) * 0.08 - sway * 0.03), rotationX(Math.sin(time * 0.5) * 0.03 - 0.02));
  const flap = bounce * 0.35;
  return {
    body,
    head,
    eyes: eyesOn(head),
    armL: compose(at(J.armL), rotationX(Math.sin(time * 0.9 + 0.5) * 0.06), rotationZ(-0.12 - flap - breathe * 0.02)),
    armR: compose(at(J.armR), rotationX(-Math.sin(time * 0.9 + 0.5) * 0.06), rotationZ(0.12 + flap + breathe * 0.02)),
    legL: compose(root, translation(J.legL[0], J.legL[1] + lift, J.legL[2])),
    legR: compose(root, translation(J.legR[0], J.legR[1] + lift, J.legR[2])),
  };
}
