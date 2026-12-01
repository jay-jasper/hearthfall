// M4 creatures and their homes, drawn in code like everything else on the island: smooth round
// painted bodies, a few ink groups each. Placeholder names from the
// plan (docs/mvp-plan.md §2.10): 跳跳兔, 刺背猪, 夜爬虫 and the 丝团巢.
//
// Bodies are built once per kind at the origin, facing +z with feet on y = 0; each creature rides
// one slot whose matrix (creatureMatrix) carries the hop, the walk, the wind-up and the lunge.

import { compose, rotationX, rotationY, rotationZ, scaling, translation, type Mat4 } from '@/core/mat4';
import { hash } from '@/core/rand';
import { MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';
import { blob } from './props';

export type CreatureKind = 'rabbit' | 'boar' | 'crawler' | 'fox';

const u = (seed: number, ...k: (number | string)[]): number => (hash(seed, ...k) % 1000) / 1000;

/** A round tube from a to b (legs, tusks, silk strands). */
function limb(b: MeshBuilder, a: readonly [number, number, number], to: readonly [number, number, number], r0: number, r1 = r0 * 0.7, segments = 6): void {
  const dx = to[0] - a[0], dy = to[1] - a[1], dz = to[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  b.at(translation(a[0], a[1], a[2]), () => {
    b.rotateY(Math.atan2(dx, dz));
    b.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
    // Five rings and at least ten sides (were three and as few as six): close up, a leg read as a
    // hexagonal post.
    const sides = Math.max(10, Math.round(segments * 1.4));
    b.lathe([0, 0.25, 0.5, 0.75, 1].map((t) => [r0 + (r1 - r0) * t, len * t] as [number, number]), { segments: sides, smooth: true, capBottom: true, capTop: true });
  });
}

// The scene pass: they are painted clean like 小灯 (slot param b = 2: a soft wrapped light, little
// pencil, a rim of light), with smooth round bodies (no fur fray) and faces in the same round,
// clean, childlike manner as hers: oval eyes with a glint, a blush, soft little features.
const FACE_INK = 65533; // small soft face marks: no inner ink ring of their own

// A finely ringed sphere: the props' seven-ring blob shows each ring as a pale band and a crease
// line on a body this size seen close; these are smooth from any side.
const SPHERE: readonly (readonly [number, number])[] = Array.from({ length: 17 }, (_, i) => {
  const t = -Math.PI / 2 + (i / 16) * Math.PI;
  return [Math.abs(Math.cos(t)) < 1e-9 ? 0 : Math.cos(t), Math.sin(t)] as const;
});

// M5: their round bodies take the soft ink id 小灯's face uses: less of the watercolour mottling
// (it read as blotches on a body this size seen close) and no seams between their own soft parts;
// the outline and the depth edges (a head in front of a body) are still inked.
const SOFT_BODY_INK = 65534;

/** One smooth round part, painted plain. `ink` names the part (kept for reading the code). */
function ball(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, ink: string, segments = 18): void {
  void ink;
  b.setColor(color).setPattern(PATTERN.none).setInkId(SOFT_BODY_INK).setSway(0);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE, { segments, smooth: true });
  });
}

/** A face mark (eye, glint, blush) with the soft ink id. */
function mark(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, segments = 10): void {
  b.setColor(color).setPattern(PATTERN.none).setInkId(FACE_INK).setSway(0);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE, { segments, smooth: true });
  });
}

/** An eye: a dark oval, a big glint high on one side and a small one low on the other. */
function eye(b: MeshBuilder, x: number, y: number, z: number, r: number, color = '#2b211e'): void {
  mark(b, x, y, z, r * 0.8, r, r * 0.45, color, 12);
  mark(b, x + r * 0.28, y + r * 0.4, z + r * 0.38, r * 0.3, r * 0.3, r * 0.14, '#fffaf0', 8);
  mark(b, x - r * 0.3, y - r * 0.42, z + r * 0.36, r * 0.14, r * 0.14, r * 0.08, '#fffaf0', 6);
}

/** 跳跳兔: a cream puff of a rabbit with long ears, a white tail, round eyes and pink cheeks. */
export function rabbitMesh(): MeshData {
  const b = new MeshBuilder({ ink: 'rabbit' });
  const fur = '#f1e6d2';
  ball(b, 0, 0.15, -0.03, 0.135, 0.125, 0.155, fur, 'rabbit-body', 22);
  ball(b, 0, 0.285, 0.105, 0.105, 0.097, 0.1, '#f5ecdb', 'rabbit-head', 22);
  for (const s of [-1, 1]) {
    // Haunches, a touch warmer, so the hop reads.
    ball(b, s * 0.088, 0.09, -0.07, 0.052, 0.066, 0.09, '#e8d9bf', 'rabbit-leg', 14);
    ball(b, s * 0.05, 0.03, 0.08, 0.027, 0.03, 0.042, '#e8d9bf', 'rabbit-paw', 10);
    // Ears: tall and soft, leaning back, pink inside, round at the tip.
    b.at(translation(s * 0.045, 0.355, 0.085), () => {
      b.rotateZ(-s * 0.2);
      b.rotateX(-0.35);
      ball(b, 0, 0.09, 0, 0.034, 0.1, 0.024, fur, 'rabbit-ear', 14);
      mark(b, 0, 0.09, 0.016, 0.018, 0.074, 0.01, '#f0b9b2', 10);
    });
    eye(b, s * 0.047, 0.297, 0.19, 0.019);
    mark(b, s * 0.068, 0.262, 0.172, 0.022, 0.013, 0.008, '#f4b3a8', 10);
  }
  mark(b, 0, 0.266, 0.205, 0.013, 0.01, 0.009, '#e3958c', 8);
  ball(b, 0, 0.18, -0.19, 0.052, 0.05, 0.046, '#fffcf5', 'rabbit-tail', 12);
  return b.build();
}

/** 刺背猪: a round brown boar with a ridge of stiff dark bristles, a pink snout and two small tusks. */
export function boarMesh(): MeshData {
  const b = new MeshBuilder({ ink: 'boar' });
  const hide = '#9a6c4c';
  ball(b, 0, 0.36, -0.02, 0.255, 0.225, 0.36, hide, 'boar-body', 24);
  ball(b, 0, 0.37, 0.32, 0.17, 0.16, 0.165, '#a37455', 'boar-head', 22);
  ball(b, 0, 0.31, 0.485, 0.08, 0.068, 0.052, '#d79c86', 'boar-snout', 16);
  for (const s of [-1, 1]) {
    mark(b, s * 0.03, 0.315, 0.532, 0.013, 0.017, 0.008, '#6a463b', 8);
    b.setColor('#f6eedf').setPattern(PATTERN.none).setInk('boar-tusk').setSway(0);
    limb(b, [s * 0.06, 0.27, 0.47], [s * 0.085, 0.34, 0.53], 0.017, 0.007);
    eye(b, s * 0.078, 0.42, 0.452, 0.024);
    mark(b, s * 0.11, 0.35, 0.445, 0.03, 0.017, 0.01, '#d98f7a', 10);
    // Ears, pricked and a little floppy at the tip.
    b.at(translation(s * 0.1, 0.5, 0.3), () => {
      b.rotateZ(-s * 0.5);
      ball(b, 0, 0.04, 0, 0.042, 0.062, 0.022, '#8a5f43', 'boar-ear', 12);
    });
    // Short stout legs, round hooves.
    for (const z of [-0.2, 0.18]) {
      b.setColor('#6b4a37').setPattern(PATTERN.none).setInk('boar-leg').setSway(0);
      limb(b, [s * 0.14, 0.24, z], [s * 0.15, 0.03, z + 0.01], 0.058, 0.05, 10);
      ball(b, s * 0.15, 0.03, z + 0.015, 0.052, 0.034, 0.056, '#4f372a', 'boar-hoof', 12);
    }
  }
  // The ridge of bristles that gives it its name: fewer, thicker, rounder tufts.
  b.setColor('#553f31').setPattern(PATTERN.none).setInk('boar-bristle').setSway(0);
  for (let i = 0; i < 7; i++) {
    const z = 0.28 - i * 0.085;
    const y = 0.55 + Math.sin((i / 6) * Math.PI) * 0.045;
    const lean = -0.35 - i * 0.05;
    for (const s of [-1, 0, 1]) {
      if (s !== 0 && (i === 0 || i === 6)) continue;
      const h = 0.085 + u(i, s, 'bristle') * 0.04 - Math.abs(s) * 0.025;
      limb(b, [s * 0.05, y - Math.abs(s) * 0.02, z], [s * 0.085, y + h, z + Math.sin(lean) * h], 0.024, 0.009, 7);
    }
  }
  b.setColor(hide).setPattern(PATTERN.none).setInk('boar-tail');
  limb(b, [0, 0.42, -0.37], [0.03, 0.47, -0.45], 0.016, 0.01, 6);
  return b.build();
}

/** 夜爬虫: a plum crawler, round abdomen, eight thin bent legs, a cluster of warm eyes. */
export function crawlerMesh(): MeshData {
  const b = new MeshBuilder({ ink: 'crawler' });
  ball(b, 0, 0.23, -0.13, 0.195, 0.165, 0.22, '#574470', 'crawler-body', 22);
  // A paler mark on the back, like a smudge of chalk.
  mark(b, 0, 0.375, -0.15, 0.08, 0.024, 0.1, '#9b88aa', 14);
  ball(b, 0, 0.2, 0.11, 0.125, 0.105, 0.12, '#4a3a5c', 'crawler-head', 20);
  // Eyes: two big, two small, warm and self-lit so they read at night, each with a glint.
  for (const [x, y, r] of [[-0.047, 0.25, 0.03], [0.047, 0.25, 0.03], [-0.088, 0.215, 0.016], [0.088, 0.215, 0.016]] as const) {
    blob(b, x, y, 0.215, r * 0.85, r, r * 0.7, { color: '#ffc76a', pattern: PATTERN.glow, ink: 'crawler-eye', segments: 12 });
    if (r > 0.02) mark(b, x + r * 0.3, y + r * 0.38, 0.215 + r * 0.55, r * 0.3, r * 0.3, r * 0.14, '#fffaf0', 8);
  }
  // Fangs, small and round-tipped.
  b.setColor('#e3d9ca').setPattern(PATTERN.none).setInk('crawler-fang').setSway(0);
  for (const s of [-1, 1]) limb(b, [s * 0.03, 0.15, 0.205], [s * 0.026, 0.1, 0.232], 0.012, 0.006, 6);
  // Legs: up to a knee, then down to the ground, splayed.
  b.setColor('#3d304a').setPattern(PATTERN.none).setInk('crawler-leg').setSway(0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = 0.17 - i * 0.075;
      const fan = (i - 1.5) * 0.45;
      const hip: [number, number, number] = [s * 0.09, 0.19, z];
      const knee: [number, number, number] = [s * 0.25, 0.33, z + Math.sin(fan) * 0.12];
      const foot: [number, number, number] = [s * 0.36, 0.0, z + Math.sin(fan) * 0.24];
      limb(b, hip, knee, 0.02, 0.016, 6);
      limb(b, knee, foot, 0.016, 0.009, 6);
    }
  }
  return b.build();
}

/**
 * M6: 栗子, the neighbour: a small chestnut fox who walks upright. Cream muzzle and chest, dark
 * socks and ear tips, a big white-tipped tail, and a moss-green neckerchief. An original design.
 */
export function foxMesh(): MeshData {
  const b = new MeshBuilder({ ink: 'fox' });
  const fur = '#c9733d';
  const cream = '#f7ead5';
  const sock = '#5b3a29';
  for (const s of [-1, 1]) {
    // Legs in dark socks, round feet.
    b.setColor(sock).setPattern(PATTERN.none).setInk('fox-leg').setSway(0);
    limb(b, [s * 0.075, 0.25, 0], [s * 0.08, 0.05, 0.01], 0.05, 0.045, 10);
    ball(b, s * 0.08, 0.035, 0.035, 0.055, 0.04, 0.075, '#4d3123', 'fox-foot', 12);
    // Arms, paws a shade darker.
    b.setColor(fur).setPattern(PATTERN.none).setInk('fox-arm').setSway(0);
    limb(b, [s * 0.15, 0.5, 0.0], [s * 0.2, 0.33, 0.05], 0.045, 0.038, 10);
    ball(b, s * 0.2, 0.31, 0.055, 0.04, 0.04, 0.04, sock, 'fox-paw', 10);
  }
  // Body, a pale chest, the neckerchief.
  ball(b, 0, 0.4, 0, 0.17, 0.2, 0.15, fur, 'fox-body', 22);
  mark(b, 0, 0.39, 0.1, 0.1, 0.14, 0.06, cream, 14);
  ball(b, 0, 0.565, 0.005, 0.15, 0.05, 0.13, '#6f9a5a', 'fox-scarf', 18);
  b.setColor('#6f9a5a').setPattern(PATTERN.cloth).setInk('fox-scarf').setSway(0);
  limb(b, [0.04, 0.55, 0.11], [0.07, 0.45, 0.16], 0.04, 0.02, 8);
  // Head: round, a pointed cream muzzle, a dark nose, big eyes, blush.
  ball(b, 0, 0.75, 0.0, 0.2, 0.18, 0.18, fur, 'fox-head', 24);
  ball(b, 0, 0.69, 0.13, 0.12, 0.08, 0.11, cream, 'fox-muzzle', 18);
  mark(b, 0, 0.715, 0.24, 0.028, 0.022, 0.02, '#2b1d18', 10);
  for (const s of [-1, 1]) {
    eye(b, s * 0.075, 0.775, 0.155, 0.026);
    mark(b, s * 0.12, 0.71, 0.13, 0.03, 0.017, 0.012, '#f0a290', 10);
    // Cream cheek ruffs.
    ball(b, s * 0.15, 0.69, 0.05, 0.075, 0.06, 0.07, cream, 'fox-ruff', 14);
    // Tall pointed ears with dark tips.
    b.setColor(fur).setPattern(PATTERN.none).setInk('fox-ear').setSway(0);
    limb(b, [s * 0.1, 0.86, -0.01], [s * 0.15, 1.03, -0.02], 0.065, 0.018, 10);
    mark(b, s * 0.105, 0.9, 0.035, 0.03, 0.05, 0.012, '#f3d9c3', 8);
    ball(b, s * 0.15, 1.02, -0.02, 0.024, 0.03, 0.022, sock, 'fox-eartip', 8);
  }
  // The tail: a big soft curve, white at the tip.
  ball(b, 0, 0.3, -0.19, 0.09, 0.09, 0.11, fur, 'fox-tail', 16);
  ball(b, 0.02, 0.42, -0.31, 0.12, 0.12, 0.13, fur, 'fox-tail', 18);
  ball(b, 0.04, 0.58, -0.36, 0.09, 0.1, 0.09, '#fcf6ec', 'fox-tailtip', 16);
  return b.build();
}

export function creatureMesh(kind: CreatureKind): MeshData {
  return kind === 'rabbit' ? rabbitMesh() : kind === 'boar' ? boarMesh() : kind === 'fox' ? foxMesh() : crawlerMesh();
}

/** A 跳跳兔 burrow: a little mound of turned earth round a dark hole. */
export function burrowMesh(x: number, z: number, groundY: number, id = 0, damage = 0): MeshData {
  const b = new MeshBuilder({ ink: 'burrow' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    b.rotateY(u(id, 'burrow') * Math.PI * 2);
    // Stamped down: lower and wider with each blow.
    b.scale(1 + damage * 0.2, 1 - damage * 0.6, 1 + damage * 0.2);
    // A low mound of turned earth, heaped higher behind the hole, a few clods and pebbles round it.
    blob(b, 0, 0.0, -0.08, 0.42, 0.13, 0.36, { color: '#9a7d5c', pattern: PATTERN.dirt, ink: 'burrow-mound', segments: 14 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 0.36 + u(id, i, 'clod') * 0.08;
      blob(b, Math.cos(a) * r, 0.03, Math.sin(a) * r - 0.04, 0.08 + u(id, i, 's') * 0.04, 0.06, 0.07, { color: i % 2 ? '#a3866a' : '#8b6f50', pattern: PATTERN.dirt, ink: 'burrow-earth', segments: 9 });
    }
    b.at(translation(0, 0.07, 0.1), () => {
      b.rotateX(-0.5);
      blob(b, 0, 0, 0, 0.15, 0.11, 0.05, { color: '#2a211c', pattern: PATTERN.none, ink: 'burrow-hole', segments: 12 });
    });
  });
  return b.build();
}

/** A 丝团巢: a pale tangle of silk heaped round a stump, wisps tying it to the ground, a dark mouth. */
export function nestMesh(x: number, z: number, groundY: number, id = 0, damage = 0): MeshData {
  const b = new MeshBuilder({ ink: 'nest' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    b.rotateY(u(id, 'nest') * Math.PI * 2);
    // Torn at: it sags and slumps with each blow.
    b.rotateZ(damage * 0.25);
    b.scale(1 + damage * 0.15, 1 - damage * 0.5, 1 + damage * 0.1);
    const puffs: [number, number, number, number][] = [
      [0, 0.3, 0, 0.42], [0.18, 0.55, 0.05, 0.3], [-0.16, 0.6, -0.04, 0.28], [0.02, 0.82, 0.02, 0.22],
      [0.24, 0.22, -0.18, 0.22], [-0.26, 0.2, 0.15, 0.24], [0.05, 0.98, -0.02, 0.12],
    ];
    puffs.forEach(([px, py, pz, r], i) => {
      const tone = ['#ebe7ef', '#e2dde9', '#f2eff4', '#dcd6e3'][i % 4]!;
      blob(b, px, py, pz, r * (1 + u(id, i, 'w') * 0.15), r * 0.85, r, { color: tone, pattern: PATTERN.hair, ink: 'nest-silk', segments: 12 });
    });
    // The mouth, low on one side.
    blob(b, 0, 0.22, 0.36, 0.13, 0.1, 0.06, { color: '#3b3141', pattern: PATTERN.none, ink: 'nest-mouth', segments: 10 });
    // Silk guy-lines out to the grass.
    b.setColor('#e9e5ee').setPattern(PATTERN.none).setInk('nest-strand');
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + u(id, i, 'a') * 0.5;
      const from: [number, number, number] = [Math.cos(a) * 0.2, 0.55 + u(id, i, 'h') * 0.35, Math.sin(a) * 0.2];
      const to: [number, number, number] = [Math.cos(a) * (0.75 + u(id, i, 'r') * 0.3), 0, Math.sin(a) * (0.75 + u(id, i, 'r') * 0.3)];
      limb(b, from, to, 0.008, 0.004, 4);
    }
    // A few caught leaves and dark specks: something lives in here.
    for (let i = 0; i < 5; i++) {
      const a = u(id, i, 'leaf') * Math.PI * 2;
      blob(b, Math.cos(a) * 0.3, 0.25 + u(id, i, 'ly') * 0.5, Math.sin(a) * 0.3, 0.04, 0.012, 0.03, { color: i % 2 ? '#a88a4f' : '#6f6a3f', pattern: PATTERN.none, ink: 'nest-leaf', segments: 6 });
    }
  });
  return b.build();
}

/**
 * M5 草绳套: a pegged stake, a springy twig bent down over it and a loop of grass rope laid on the
 * ground. Sprung, the twig stands up and the loop is drawn tight round a little cream bundle.
 */
export function trapMesh(x: number, z: number, groundY: number, id = 0, sprung = false): MeshData {
  const b = new MeshBuilder({ ink: 'trap' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    b.rotateY(u(id, 'trap') * Math.PI * 2);
    b.scale(1.35, 1.35, 1.35);
    b.setColor('#8a6a45').setPattern(PATTERN.bark).setInk('trap-stake');
    limb(b, [0.16, -0.02, -0.08], [0.15, 0.24, -0.08], 0.024, 0.018);
    b.setColor('#9c7b50').setInk('trap-twig');
    // The bent twig (or, sprung, the twig standing straight with the rope hanging off it).
    const arc: [number, number, number][] = sprung
      ? [[0.15, 0.22, -0.08], [0.13, 0.42, -0.06], [0.09, 0.56, -0.02]]
      : [[0.15, 0.22, -0.08], [0.06, 0.29, -0.02], [-0.06, 0.24, 0.04], [-0.14, 0.12, 0.07]];
    for (let i = 0; i + 1 < arc.length; i++) limb(b, arc[i]!, arc[i + 1]!, 0.014, 0.011, 5);
    b.setColor('#d8bf88').setPattern(PATTERN.thatch).setInk('trap-rope');
    const tip = arc[arc.length - 1]!;
    if (!sprung) {
      // The loop on the grass, and the line from it up to the twig's tip.
      const ring: [number, number, number][] = [];
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ring.push([Math.cos(a) * 0.14, 0.012, 0.06 + Math.sin(a) * 0.12]);
      }
      for (let i = 0; i < 12; i++) limb(b, ring[i]!, ring[i + 1]!, 0.009, 0.009, 4);
      limb(b, [-0.13, 0.012, 0.06], tip, 0.006, 0.006, 4);
    } else {
      // Something caught: a round cream bundle with its ears laid back, the rope tight round it.
      blob(b, 0, 0.1, 0.06, 0.13, 0.1, 0.15, { color: '#efe3cd', pattern: PATTERN.none, ink: 'trap-catch', segments: 12 });
      blob(b, 0.03, 0.17, -0.06, 0.035, 0.022, 0.09, { color: '#f1e6d2', pattern: PATTERN.none, ink: 'trap-ear', segments: 8 });
      blob(b, -0.04, 0.17, -0.05, 0.035, 0.022, 0.09, { color: '#f1e6d2', pattern: PATTERN.none, ink: 'trap-ear', segments: 8 });
      b.setColor('#d8bf88').setPattern(PATTERN.thatch).setInk('trap-rope');
      const ring: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        ring.push([Math.cos(a) * 0.125, 0.1 + Math.sin(a) * 0.1, 0.1]);
      }
      for (let i = 0; i < 10; i++) limb(b, ring[i]!, ring[i + 1]!, 0.009, 0.009, 4);
      limb(b, [0, 0.2, 0.1], tip, 0.006, 0.006, 4);
    }
  });
  return b.build();
}

export interface CreaturePose {
  kind: CreatureKind;
  x: number;
  /** Ground height under it. */
  y: number;
  z: number;
  yaw: number;
  /** Walk or hop cycle, radians. */
  phase: number;
  moving: boolean;
  /** 0–1 through a wind-up (rearing back), or below 0 when not winding up. */
  windup: number;
  /** 0–1: just hit (a squash and a jolt). */
  flash: number;
  /** 0–1: fading out after it falls. */
  fade: number;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

/** The slot matrix: feet on the ground, facing yaw, with the motion of the moment on top. */
export function creatureMatrix(p: CreaturePose): Mat4 {
  let lift = 0, tilt = 0, roll = 0, fwd = 0, sx = 1, sy = 1;
  const s = Math.sin(p.phase);
  if (p.kind === 'rabbit') {
    if (p.moving) {
      // Hops: up and forward in arcs, nose down on landing.
      const hop = Math.abs(Math.sin(p.phase * 0.5));
      lift = hop * 0.13;
      tilt = Math.cos(p.phase * 0.5) * 0.18 * Math.sign(Math.sin(p.phase * 0.5));
      sy = 1 + hop * 0.08;
      sx = 1 - hop * 0.04;
    } else {
      sy = 1 + Math.sin(p.phase * 0.8) * 0.02; // breathing
    }
  } else if (p.kind === 'boar') {
    lift = p.moving ? Math.abs(s) * 0.025 : Math.sin(p.phase * 0.3) * 0.005;
    roll = p.moving ? s * 0.04 : 0;
    tilt = p.moving ? 0 : 0.06 + Math.sin(p.phase * 0.25) * 0.04; // head down, grazing
  } else if (p.kind === 'fox') {
    // An upright little walk: a bob each step and a sway side to side; standing, a slow breath.
    lift = p.moving ? Math.abs(s) * 0.035 : 0;
    roll = p.moving ? s * 0.06 : Math.sin(p.phase * 0.5) * 0.015;
    sy = p.moving ? 1 : 1 + Math.sin(p.phase * 0.9) * 0.015;
  } else {
    lift = p.moving ? Math.abs(Math.sin(p.phase * 2)) * 0.02 : 0;
    roll = p.moving ? Math.sin(p.phase * 2) * 0.05 : Math.sin(p.phase * 0.6) * 0.02;
  }
  if (p.windup >= 0) {
    // Rear back over the wind-up, then the lunge snaps forward in its last fifth.
    const w = Math.min(1, p.windup);
    const back = w < 0.8 ? ease(w / 0.8) : 1 - ease((w - 0.8) / 0.2);
    const lunge = w < 0.8 ? 0 : Math.sin(((w - 0.8) / 0.2) * Math.PI);
    tilt = -back * (p.kind === 'crawler' ? 0.55 : 0.25) + lunge * 0.15;
    fwd = -back * 0.08 + lunge * 0.22;
    lift += back * (p.kind === 'crawler' ? 0.05 : 0.02);
    roll = Math.sin(p.phase * 9) * 0.03 * back; // a tremble as it gathers
  }
  if (p.flash > 0) {
    const f = p.flash;
    sy *= 1 - 0.18 * f;
    sx *= 1 + 0.12 * f;
    tilt -= 0.2 * f;
  }
  const sink = p.fade > 0 ? ease(p.fade) : 0;
  const shrink = 1 - sink * 0.35;
  return compose(
    translation(p.x, p.y + lift - sink * 0.08, p.z),
    rotationY(p.yaw),
    translation(0, 0, fwd),
    rotationX(tilt),
    rotationZ(roll + (p.fade > 0 ? sink * 1.2 : 0)),
    scaling(sx * shrink, sy * shrink, sx * shrink),
  );
}
