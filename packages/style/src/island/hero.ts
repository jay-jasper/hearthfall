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
const HAIR = '#674630';
const HAIR_LIGHT = '#80583c';
const HAIR_DARK = '#523828';
const EYE = '#241c18';
const CHEEK = '#e89988';
const SHORTS = '#66765e';
const SHOE = '#79583e';
const SHOE_DARK = '#5c4433';
const BEAD = '#ffd76e';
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
  ink: string,
  segments = 14,
): void {
  b.setColor(color).setPattern(pattern).setInk(ink).setSway(0);
  b.at(translation(x, y, z), () => {
    b.scale(rx, ry, rz);
    b.lathe(SPHERE, { segments, smooth: true });
  });
}

function stitch(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z: number, color = '#be6f3d'): void {
  const w = 0.004;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * w;
  const oy = (dx / len) * w;
  b.setColor(color).setPattern(PATTERN.cloth).setInk('vest').setSway(0);
  b.quad([x0 - ox, y0 - oy, z], [x0 + ox, y0 + oy, z], [x1 + ox, y1 + oy, z], [x1 - ox, y1 - oy, z]);
}

export function heroParts(): HeroPart[] {
  const body = new MeshBuilder({ ink: 'lumi-body' });

  // Soft shirt, shorts, and two rounded vest panels.
  ellipsoid(body, 0, 0.53, 0, 0.145, 0.2, 0.12, TUNIC, PATTERN.plaster, 'shirt');
  ellipsoid(body, 0, 0.286, 0.006, 0.16, 0.125, 0.122, SHORTS, PATTERN.cloth, 'shorts');
  ellipsoid(body, -0.072, 0.545, 0.047, 0.087, 0.185, 0.108, VEST, PATTERN.cloth, 'vest');
  ellipsoid(body, 0.072, 0.545, 0.047, 0.087, 0.185, 0.108, VEST_LIGHT, PATTERN.cloth, 'vest');
  // Quilted channels and a stitched hem are fine warm lines, not hard panel seams.
  for (const x of [-0.13, -0.065, 0.065, 0.13]) stitch(body, x, 0.42, x * 0.92, 0.67, 0.148);
  stitch(body, -0.14, 0.49, 0.14, 0.49, 0.15, '#e6a365');
  stitch(body, -0.14, 0.61, 0.14, 0.61, 0.15, '#c87540');
  ellipsoid(body, 0.008, 0.463, 0.154, 0.014, 0.018, 0.009, '#f2cb77', PATTERN.glow, 'buttons', 9);
  ellipsoid(body, 0.008, 0.558, 0.151, 0.014, 0.018, 0.009, '#f2cb77', PATTERN.glow, 'buttons', 9);

  // Satchel, shoulder strap, buckle, and a rounded hip bag.
  ellipsoid(body, -0.187, 0.385, -0.018, 0.095, 0.105, 0.07, '#9a7555', PATTERN.cloth, 'satchel');
  ellipsoid(body, -0.189, 0.435, 0.031, 0.081, 0.05, 0.026, '#b08a64', PATTERN.cloth, 'satchel-flap');
  body.setColor('#79583f').setPattern(PATTERN.cloth).setInk('strap');
  body.quad([0.102, 0.713, 0.145], [0.149, 0.684, 0.145], [-0.128, 0.352, 0.139], [-0.169, 0.383, 0.139]);
  ellipsoid(body, -0.035, 0.54, 0.159, 0.035, 0.034, 0.014, '#bd985d', PATTERN.metal, 'buckle', 10);
  ellipsoid(body, -0.035, 0.54, 0.174, 0.016, 0.016, 0.006, '#ead29b', PATTERN.metal, 'buckle', 8);
  // Pocket seam and two soft pocket corners.
  stitch(body, 0.055, 0.4, 0.128, 0.4, 0.155, '#c97840');
  stitch(body, 0.055, 0.4, 0.055, 0.47, 0.155, '#c97840');
  stitch(body, 0.128, 0.4, 0.128, 0.47, 0.155, '#c97840');
  stitch(body, 0.055, 0.47, 0.128, 0.47, 0.155, '#c97840');

  const head = new MeshBuilder({ ink: 'lumi-head' });
  ellipsoid(head, 0, 0.175, 0.006, 0.176, 0.18, 0.155, SKIN, PATTERN.plaster, 'face', 16);
  // Ears peek from the fluffy hair on either side.
  ellipsoid(head, -0.166, 0.17, 0.006, 0.045, 0.052, 0.039, SKIN, PATTERN.plaster, 'ear', 11);
  ellipsoid(head, 0.166, 0.17, 0.006, 0.045, 0.052, 0.039, SKIN, PATTERN.plaster, 'ear', 11);
  // Back volume and crown: the face sits slightly forward, leaving a round fringe silhouette.
  ellipsoid(head, 0, 0.27, -0.047, 0.205, 0.18, 0.17, HAIR, PATTERN.plaster, 'hair', 16);
  ellipsoid(head, 0, 0.35, -0.026, 0.175, 0.13, 0.149, HAIR_LIGHT, PATTERN.plaster, 'hair', 14);
  const tufts = [
    [-0.16, 0.29, 0.005, 0.085, 0.105, 0.075],
    [-0.1, 0.34, 0.08, 0.08, 0.105, 0.07],
    [-0.015, 0.31, 0.112, 0.08, 0.095, 0.07],
    [0.075, 0.35, 0.075, 0.088, 0.11, 0.075],
    [0.16, 0.28, 0.002, 0.08, 0.1, 0.076],
    [-0.17, 0.205, 0.04, 0.065, 0.08, 0.062],
    [0.17, 0.205, 0.04, 0.065, 0.08, 0.062],
    [-0.04, 0.405, -0.04, 0.075, 0.062, 0.074],
    [0.085, 0.395, -0.035, 0.075, 0.062, 0.074],
  ] as const;
  tufts.forEach((t, i) => ellipsoid(head, t[0], t[1], t[2], t[3], t[4], t[5], i === 5 || i === 6 ? HAIR_DARK : i % 3 === 0 ? HAIR_LIGHT : HAIR, PATTERN.leaves, 'hair', 11));
  // Wispy tips soften the fringe and break up the cap's outline.
  ellipsoid(head, -0.12, 0.27, 0.125, 0.075, 0.045, 0.046, HAIR_LIGHT, PATTERN.leaves, 'hair', 10);
  ellipsoid(head, 0.012, 0.258, 0.148, 0.07, 0.043, 0.04, HAIR, PATTERN.leaves, 'hair', 10);
  ellipsoid(head, 0.118, 0.276, 0.119, 0.072, 0.05, 0.043, HAIR_LIGHT, PATTERN.leaves, 'hair', 10);

  // Small dot eyes, a hint of blush, and a tiny nose.
  ellipsoid(head, -0.068, 0.165, 0.151, 0.021, 0.031, 0.017, EYE, PATTERN.none, 'eyes', 10);
  ellipsoid(head, 0.068, 0.165, 0.151, 0.021, 0.031, 0.017, EYE, PATTERN.none, 'eyes', 10);
  ellipsoid(head, -0.113, 0.112, 0.134, 0.036, 0.022, 0.012, CHEEK, PATTERN.plaster, 'cheeks', 10);
  ellipsoid(head, 0.113, 0.112, 0.134, 0.036, 0.022, 0.012, CHEEK, PATTERN.plaster, 'cheeks', 10);
  ellipsoid(head, 0, 0.13, 0.162, 0.009, 0.012, 0.008, '#d49379', PATTERN.plaster, 'nose', 8);

  // The signature warm lamp bead is round and visibly emissive, held by a little gold clip.
  ellipsoid(head, 0.143, 0.4, 0.058, 0.026, 0.014, 0.025, '#a98652', PATTERN.metal, 'clip', 10);
  ellipsoid(head, 0.148, 0.425, 0.068, 0.049, 0.049, 0.046, BEAD, PATTERN.glow, 'bead', 14);
  ellipsoid(head, 0.134, 0.446, 0.094, 0.014, 0.012, 0.009, '#fff0aa', PATTERN.glow, 'bead-highlight', 8);

  const arm = (side: 'armL' | 'armR'): MeshData => {
    const s = side === 'armL' ? -1 : 1;
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    ellipsoid(b, s * 0.014, -0.09, 0, 0.068, 0.145, 0.078, TUNIC, PATTERN.plaster, 'sleeve', 12);
    ellipsoid(b, s * 0.018, -0.194, 0.002, 0.061, 0.037, 0.071, '#e8dfcf', PATTERN.cloth, 'cuff', 10);
    ellipsoid(b, s * 0.022, -0.253, 0.01, 0.052, 0.058, 0.052, SKIN, PATTERN.plaster, 'hand', 11);
    return b.build();
  };

  const leg = (side: 'legL' | 'legR'): MeshData => {
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    ellipsoid(b, 0, -0.035, 0.008, 0.052, 0.095, 0.047, SKIN, PATTERN.plaster, 'leg', 11);
    ellipsoid(b, 0, -0.135, 0.02, 0.068, 0.074, 0.086, SHOE, PATTERN.cloth, 'boot', 12);
    ellipsoid(b, 0, -0.158, 0.05, 0.072, 0.05, 0.108, '#896346', PATTERN.cloth, 'boot-toe', 12);
    ellipsoid(b, 0, -0.199, 0.023, 0.074, 0.018, 0.096, SHOE_DARK, PATTERN.dirt, 'sole', 10);
    ellipsoid(b, 0, -0.094, 0.005, 0.066, 0.031, 0.067, '#a47a54', PATTERN.cloth, 'boot-cuff', 10);
    // Two crossed lace strokes on the forward face.
    b.setColor('#dfc092').setPattern(PATTERN.cloth).setInk('laces').setSway(0);
    b.quad([-0.035, -0.105, 0.08], [0.035, -0.105, 0.08], [0.025, -0.119, 0.09], [-0.025, -0.119, 0.09]);
    b.quad([-0.028, -0.132, 0.091], [0.028, -0.132, 0.091], [0.035, -0.145, 0.089], [-0.035, -0.145, 0.089]);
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
  const bob = pose.moving ? Math.abs(Math.sin(pose.phase)) * 0.035 : Math.sin(pose.phase * 0.5) * 0.006;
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
