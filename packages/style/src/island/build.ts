// M6: what 小灯 builds, drawn in code like the rest of the island: a 储物箱, a 木栅栏 post with
// rails to its neighbours, and the 小屋 (a plastered cottage under a rust shingle roof, a lantern
// by the door). Also the placement grid under a preview, and the neighbour's little boat.
// All original shapes; built at their spot like the other props (baked into the chunk).

import { compose, rotationX, rotationY, translation } from '@/core/mat4';
import { MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';
import { blob } from './props';

const quarter = (turn: number): number => ((((turn % 4) + 4) % 4) * Math.PI) / 2;

/** 储物箱: a plank chest with dark iron straps and a brass latch; the latch faces `turn`. */
export function chestMesh(x: number, z: number, groundY: number, turn = 0): MeshData {
  const b = new MeshBuilder({ ink: 'chest' });
  b.at(translation(x, groundY, z), () => {
    b.rotateY(quarter(turn));
    b.setSway(0);
    // Little feet, the body, and a lid a touch wider.
    b.setColor('#7c5636').setPattern(PATTERN.bark).setInk('chest-feet');
    for (const [fx, fz] of [[-0.26, -0.16], [0.26, -0.16], [-0.26, 0.16], [0.26, 0.16]] as const) b.boxAt([fx, 0, fz], [0.08, 0.05, 0.08]);
    b.setColor('#a87a4b').setPattern(PATTERN.planks).setInk('chest-body');
    b.boxAt([0, 0.05, 0], [0.62, 0.3, 0.42]);
    b.setColor('#b98a57').setPattern(PATTERN.planks).setInk('chest-lid');
    b.boxAt([0, 0.35, 0], [0.66, 0.1, 0.46], { bevelTop: true });
    // A rounded top on the lid.
    b.at(translation(0, 0.45, 0), () => {
      b.rotateZ(Math.PI / 2);
      b.scale(0.08 / 0.33, 1, 0.23 / 0.33);
      b.lathe([[0.0, -0.33], [0.33, -0.33], [0.33, 0.33], [0.0, 0.33]], { segments: 14, smooth: true, start: -Math.PI * 0.5, sweep: Math.PI });
    });
    // Two straps over the lid and down the front, and the latch.
    b.setColor('#5f5953').setPattern(PATTERN.metal).setInk('chest-strap');
    for (const sx of [-0.2, 0.2]) {
      b.boxAt([sx, 0.05, 0.212], [0.05, 0.4, 0.012]);
      b.boxAt([sx, 0.05, -0.222], [0.05, 0.4, 0.012]);
    }
    b.setColor('#d4ae62').setPattern(PATTERN.metal).setInk('chest-latch');
    b.boxAt([0, 0.27, 0.225], [0.09, 0.11, 0.025]);
  });
  return b.build();
}

/** 木栅栏: a sharpened post; `links` are offsets to the posts it joins (a rail runs half way to each). */
export function fenceMesh(x: number, z: number, groundY: number, links: readonly (readonly [number, number])[] = [], id = 0): MeshData {
  const b = new MeshBuilder({ ink: 'fence' });
  b.at(translation(x, groundY, z), () => {
    b.setSway(0);
    const lean = ((id * 37) % 9 - 4) * 0.008;
    b.at(compose(rotationX(lean), rotationY(id * 1.7)), () => {
      b.setColor(id % 3 === 0 ? '#9c7149' : id % 3 === 1 ? '#a77b50' : '#94693f').setPattern(PATTERN.bark).setInk('fence-post');
      b.lathe([[0.062, 0], [0.058, 0.6], [0.05, 0.66], [0.0, 0.76]], { segments: 7, smooth: false, capBottom: true });
    });
    b.setColor('#b38658').setPattern(PATTERN.planks).setInk('fence-rail');
    for (const [dx, dz] of links) {
      const len = Math.hypot(dx, dz) / 2 + 0.01;
      for (const h of [0.27, 0.5]) {
        b.at(compose(translation(0, h, 0), rotationY(Math.atan2(dx, dz))), () => b.box([-0.022, 0, 0], [0.022, 0.065, len]));
      }
    }
  });
  return b.build();
}

/**
 * 小屋: about 3 × 3 columns. A stone footing, cream plaster walls with dark corner posts, a rust
 * shingle gable roof with a chimney, a plank door under the gable, windows (lit when someone is
 * home), a flower box and a lantern by the door that is always lit. The door faces `turn`.
 */
export function hutMesh(x: number, z: number, groundY: number, turn = 0, lit = false, damage = 0): MeshData {
  const b = new MeshBuilder({ ink: 'hut' });
  b.at(translation(x, groundY, z), () => {
    b.rotateY(quarter(turn));
    // Being taken down: it sags a little each swing.
    b.scale(1, 1 - damage * 0.12, 1);
    b.setSway(0);
    const W = 1.2; // half width of the walls
    const F = 0.16; // footing height
    b.setColor('#a39d90').setPattern(PATTERN.stone).setInk('hut-footing');
    b.boxAt([0, 0, 0], [2 * W + 0.24, F, 2 * W + 0.24]);
    // Walls and gables in one prism: the gable profile run back along z.
    b.setColor('#f0e2c2').setPattern(PATTERN.plaster).setInk('hut-walls');
    b.at(compose(translation(0, F, 0), rotationX(-Math.PI / 2)), () => {
      b.extrude([[-W, 0], [W, 0], [W, 1.3], [0, 2.05], [-W, 1.3]], -W, W);
    });
    // Corner posts and a beam round the top of the walls.
    b.setColor('#7a5338').setPattern(PATTERN.bark).setInk('hut-timber');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.boxAt([sx * W, F, sz * W], [0.13, 1.3, 0.13]);
    for (const sz of [-1, 1]) b.boxAt([0, F + 1.2, sz * (W + 0.02)], [2 * W, 0.11, 0.05]);
    for (const sx of [-1, 1]) b.boxAt([sx * (W + 0.02), F + 1.2, 0], [0.05, 0.11, 2 * W]);
    // The roof: two thick slabs meeting at a ridge, overhanging all round.
    const eaveX = W + 0.32;
    const eaveY = F + 1.3 - 0.2;
    const ridgeY = F + 2.05 + 0.14;
    const slope = Math.atan2(ridgeY - eaveY, eaveX);
    const run = Math.hypot(ridgeY - eaveY, eaveX) + 0.06;
    b.setColor('#bb5f45').setPattern(PATTERN.shingles).setInk('hut-roof');
    for (const s of [-1, 1]) {
      b.at(compose(translation(s * eaveX, eaveY, 0), rotationY(s > 0 ? Math.PI : 0)), () => {
        b.rotateZ(slope);
        b.box([0, 0, -W - 0.3], [run, 0.11, W + 0.3]);
      });
    }
    b.setColor('#8e4433').setPattern(PATTERN.none).setInk('hut-ridge');
    b.at(compose(translation(0, ridgeY + 0.06, 0), rotationX(Math.PI / 2)), () => {
      b.lathe([[0.075, -W - 0.32], [0.075, W + 0.32]], { segments: 8, smooth: true, capBottom: true, capTop: true });
    });
    // Chimney on the back slope.
    b.setColor('#9a9488').setPattern(PATTERN.stone).setInk('hut-chimney');
    b.boxAt([0.62, F + 1.45, -0.55], [0.3, 1.0, 0.3]);
    b.setColor('#6f6a62').setPattern(PATTERN.stone).setInk('hut-chimney');
    b.boxAt([0.62, F + 2.45, -0.55], [0.36, 0.07, 0.36]);
    // Door, frame, knob and step.
    b.setColor('#6e4a30').setPattern(PATTERN.bark).setInk('hut-frame');
    b.boxAt([0, F, W + 0.02], [0.74, 1.04, 0.05]);
    b.setColor('#8f6040').setPattern(PATTERN.planksAcross).setInk('hut-door');
    b.boxAt([0, F, W + 0.045], [0.6, 0.96, 0.04]);
    blob(b, 0.2, F + 0.5, W + 0.08, 0.03, 0.03, 0.025, { color: '#d8b465', pattern: PATTERN.metal, ink: 'hut-knob', segments: 8 });
    b.setColor('#b1ab9e').setPattern(PATTERN.stone).setInk('hut-step');
    b.boxAt([0, 0, W + 0.34], [0.8, 0.1, 0.34]);
    // Windows: front left of the door, one in each side wall. Warm and self-lit when someone is in.
    const pane = (cx: number, cz: number, yaw: number): void => {
      b.at(compose(translation(cx, F + 0.62, cz), rotationY(yaw)), () => {
        b.setColor('#6e4a30').setPattern(PATTERN.bark).setInk('hut-frame');
        b.boxAt([0, -0.03, 0], [0.5, 0.48, 0.04]);
        b.setColor(lit ? '#ffd88a' : '#a9c1c4').setPattern(lit ? PATTERN.glow : PATTERN.glass).setInk('hut-window');
        b.boxAt([0, 0.0, 0.012], [0.42, 0.42, 0.03]);
        b.setColor('#6e4a30').setPattern(PATTERN.bark).setInk('hut-frame');
        b.boxAt([0, 0.0, 0.03], [0.035, 0.42, 0.02]);
        b.boxAt([0, 0.19, 0.03], [0.42, 0.035, 0.02]);
      });
    };
    pane(-0.72, W + 0.02, 0);
    pane(W + 0.02, 0, Math.PI / 2);
    pane(-W - 0.02, 0, -Math.PI / 2);
    // A flower box under the front window.
    b.setColor('#8f6040').setPattern(PATTERN.planks).setInk('hut-flowerbox');
    b.boxAt([-0.72, F + 0.44, W + 0.1], [0.5, 0.12, 0.14]);
    for (let i = 0; i < 4; i++) {
      blob(b, -0.9 + i * 0.12, F + 0.6, W + 0.11, 0.06, 0.055, 0.05, { color: '#6f9b55', pattern: PATTERN.leaves, ink: 'hut-flowers', segments: 8 });
      blob(b, -0.88 + i * 0.12, F + 0.65, W + 0.15, 0.025, 0.025, 0.02, { color: i % 2 ? '#e2685a' : '#f2c25a', pattern: PATTERN.none, ink: 'hut-flowers', segments: 6 });
    }
    // The lantern by the door: a bracket, a little roof, warm glass. Always lit.
    b.setColor('#4d463f').setPattern(PATTERN.metal).setInk('hut-lantern');
    b.boxAt([0.55, F + 1.0, W + 0.04], [0.04, 0.04, 0.16]);
    b.boxAt([0.55, F + 0.78, W + 0.12], [0.13, 0.025, 0.13]);
    b.boxAt([0.55, F + 0.97, W + 0.12], [0.15, 0.03, 0.15]);
    b.setColor('#ffd27a').setPattern(PATTERN.glow).setInk('hut-lamp');
    b.boxAt([0.55, F + 0.805, W + 0.12], [0.1, 0.165, 0.1]);
  });
  return b.build();
}

/** The placement grid under a preview: ink lines every 0.5 column over `half` columns each way. */
export function gridMesh(half = 2): MeshData {
  const b = new MeshBuilder({ ink: 'build-grid' });
  b.setColor('#5d6b63').setPattern(PATTERN.none).setInk('build-grid').setSway(0);
  const n = Math.round(half / 0.5);
  for (let i = -n; i <= n; i++) {
    const t = i * 0.5;
    // Fading toward the edge by narrowing.
    const w = 0.014 * (1 - Math.abs(i) / (n + 1)) + 0.006;
    b.box([t - w, 0.02, -half], [t + w, 0.028, half]);
    b.box([-half, 0.02, t - w], [half, 0.028, t + w]);
  }
  return b.build();
}

/** 栗子's rowboat, pulled up at the shore: a plank hull, a seat, two oars. `yaw` points its bow. */
export function boatMesh(x: number, z: number, groundY: number, yaw = 0): MeshData {
  const b = new MeshBuilder({ ink: 'boat' });
  b.at(translation(x, groundY, z), () => {
    b.rotateY(yaw);
    b.setSway(0);
    b.at(translation(0, 0.32, 0), () => {
      b.scale(0.42, 0.3, 0.95);
      b.setColor('#b98250').setPattern(PATTERN.planksAcross).setInk('boat-hull');
      b.lathe([[0, -1], [0.55, -0.9], [0.9, -0.5], [1, 0]], { segments: 18, smooth: true });
      b.setColor('#8f6038').setPattern(PATTERN.planksAcross).setInk('boat-inside');
      b.lathe([[0.95, 0], [0.85, -0.45], [0.5, -0.82], [0, -0.92]], { segments: 18, smooth: true });
    });
    b.setColor('#e6d6b4').setPattern(PATTERN.planks).setInk('boat-rim');
    b.boxAt([0, 0.22, 0.05], [0.72, 0.05, 0.16]);
    b.setColor('#9c7148').setPattern(PATTERN.bark).setInk('boat-oar');
    for (const s of [-1, 1]) {
      b.at(compose(translation(s * 0.22, 0.36, 0), rotationY(s * 0.15)), () => {
        b.box([-0.02, 0, -0.75], [0.02, 0.03, 0.55]);
        b.boxAt([0, 0, -0.75], [0.11, 0.025, 0.24]);
      });
    }
  });
  return b.build();
}
