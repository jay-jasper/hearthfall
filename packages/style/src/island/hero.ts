// 小灯. An original figure, about 1.1 units tall: a short tunic, a warm vest, and a
// lamp-coloured bead. Parts are joint-local so a slot matrix can swing them.
// Nothing here is traced from another game.

import { compose, rotationX, rotationY, translation, type Mat4 } from '@/core/mat4';
import { MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';

export type HeroJoint = 'body' | 'head' | 'armL' | 'armR' | 'legL' | 'legR';

export interface HeroPart {
  name: HeroJoint;
  mesh: MeshData;
  joint: readonly [number, number, number];
}

const SKIN = '#f3d0ae';
const TUNIC = '#f6f0e4';
const VEST = '#e36b3a';
const HAIR = '#3c2b24';
const EYE = '#241c18';
const SHOE = '#5a4334';
const BEAD = '#ffd56a';

export function heroParts(): HeroPart[] {
  const body = new MeshBuilder({ ink: 'lumi-body' });
  body.setColor(TUNIC).setPattern(PATTERN.plaster).setInk('tunic');
  body.box([-0.16, 0.46, -0.09], [0.16, 0.78, 0.09], { skip: ['bottom'] });
  body.setColor(VEST).setPattern(PATTERN.cloth).setInk('vest');
  body.box([-0.12, 0.52, 0.06], [0.12, 0.74, 0.11]);
  body.setColor(BEAD).setPattern(PATTERN.glow).setInk('bead');
  body.box([-0.035, 0.6, 0.1], [0.035, 0.67, 0.15]);

  const head = new MeshBuilder({ ink: 'lumi-head' });
  head.setColor(SKIN).setPattern(PATTERN.plaster).setInk('face');
  head.box([-0.13, 0, -0.12], [0.13, 0.26, 0.12]);
  head.setColor(HAIR).setPattern(PATTERN.plaster).setInk('hair');
  head.box([-0.14, 0.12, -0.13], [0.14, 0.3, 0.1]);
  head.setColor(EYE).setPattern(PATTERN.none).setInk('eye');
  head.box([-0.08, 0.1, 0.1], [-0.03, 0.15, 0.13]);
  head.box([0.03, 0.1, 0.1], [0.08, 0.15, 0.13]);

  const arm = (side: 'armL' | 'armR'): MeshData => {
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    b.setColor(VEST).setPattern(PATTERN.cloth).setInk('sleeve');
    b.box([-0.045, -0.16, -0.045], [0.045, 0.02, 0.045]);
    b.setColor(SKIN).setPattern(PATTERN.plaster).setInk('hand');
    b.box([-0.04, -0.32, -0.04], [0.04, -0.16, 0.04]);
    return b.build();
  };

  const leg = (side: 'legL' | 'legR'): MeshData => {
    const b = new MeshBuilder({ ink: `lumi-${side}` });
    b.setColor(TUNIC).setPattern(PATTERN.plaster).setInk('leg');
    b.box([-0.055, -0.34, -0.05], [0.055, 0.02, 0.05]);
    b.setColor(SHOE).setPattern(PATTERN.plaster).setInk('shoe');
    b.box([-0.06, -0.46, -0.04], [0.06, -0.34, 0.08]);
    return b.build();
  };

  return [
    { name: 'body', mesh: body.build(), joint: [0, 0, 0] },
    { name: 'head', mesh: head.build(), joint: [0, 0.78, 0] },
    { name: 'armL', mesh: arm('armL'), joint: [-0.2, 0.74, 0] },
    { name: 'armR', mesh: arm('armR'), joint: [0.2, 0.74, 0] },
    { name: 'legL', mesh: leg('legL'), joint: [-0.08, 0.46, 0] },
    { name: 'legR', mesh: leg('legR'), joint: [0.08, 0.46, 0] },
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
  const swing = pose.moving ? Math.sin(pose.phase) : Math.sin(pose.phase) * 0.08;
  const bob = pose.moving ? Math.abs(Math.sin(pose.phase)) * 0.035 : 0;
  const place = (joint: readonly [number, number, number], rot: Mat4): Mat4 =>
    compose(translation(pose.x, pose.y + bob, pose.z), rotationY(pose.yaw), translation(joint[0], joint[1], joint[2]), rot);
  return {
    body: place([0, 0, 0], rotationX(0)),
    head: place([0, 0.78, 0], rotationX(pose.moving ? 0 : Math.sin(pose.phase * 0.5) * 0.04)),
    armL: place([-0.2, 0.74, 0], rotationX(-swing * 0.7)),
    armR: place([0.2, 0.74, 0], rotationX(swing * 0.7)),
    legL: place([-0.08, 0.46, 0], rotationX(swing * 0.85)),
    legR: place([0.08, 0.46, 0], rotationX(-swing * 0.85)),
  };
}
