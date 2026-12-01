// The sea's swell: a small sum of Gerstner (trochoidal) waves, gentle and painted rather than real.
// Written for Hearthfall from the textbook form (a crest leans toward its neighbours as points on the
// surface go round in little circles); no outside shader code.
//
// The same table drives three things, so they always agree:
//   - the vertex shader lifts and gathers the open sea's vertices with the long waves (OCEAN_SWELL);
//   - the fragment shader works the surface normal out per pixel, analytically, from all the waves
//     (the long ones and a few short ones too small for the mesh), and how much the crests bunch up
//     there (OCEAN_NORMAL) for the foam;
//   - the TypeScript mirror below (`swellAt`, `swellNormal`) for tests and anything on the CPU.
// Amplitude fades to nothing at the shore and at the map's edge, so the coast and the far wash meet flat
// water exactly where they always did.

export interface Wave {
  /** Unit direction it travels, in world xz. */
  dir: readonly [number, number];
  /** Crest to crest, world units. */
  length: number;
  /** Height of a crest above the mean. */
  amp: number;
  /** 0 round swell to 1 the sharpest crest this wave may take (summed, the sea never folds over). */
  steep: number;
  /** Phase speed multiplier on deep-water speed (a calmer, storybook sea is slower). */
  speed: number;
  /** Lifts the mesh (true) or only bends the light (the short ones, finer than a column). */
  mesh: boolean;
}

const dirAt = (deg: number): readonly [number, number] => {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r)];
};

/** Mostly coming in from one quarter (a prevailing wind), a few crossing seas. */
export const WAVES: readonly Wave[] = [
  { dir: dirAt(62), length: 11.0, amp: 0.07, steep: 0.55, speed: 0.55, mesh: true },
  { dir: dirAt(38), length: 7.3, amp: 0.045, steep: 0.5, speed: 0.6, mesh: true },
  { dir: dirAt(95), length: 5.4, amp: 0.032, steep: 0.45, speed: 0.62, mesh: true },
  { dir: dirAt(15), length: 4.3, amp: 0.024, steep: 0.4, speed: 0.65, mesh: true },
  { dir: dirAt(120), length: 2.7, amp: 0.012, steep: 0.35, speed: 0.7, mesh: false },
  { dir: dirAt(50), length: 1.9, amp: 0.008, steep: 0.3, speed: 0.75, mesh: false },
  { dir: dirAt(-10), length: 1.35, amp: 0.005, steep: 0.3, speed: 0.8, mesh: false },
];

const G = 9.8;
const kOf = (w: Wave): number => (2 * Math.PI) / w.length;
const omegaOf = (w: Wave): number => Math.sqrt(G * kOf(w)) * w.speed;
/** The Gerstner Q that gives `steep` (shared out over the waves so the sum stays under 1). */
const qOf = (w: Wave, n: number): number => w.steep / (kOf(w) * w.amp * n);

/** Displacement (dx, dy, dz) of the rest point (x, z) at time t, by the mesh waves, times `fade`. */
export function swellAt(x: number, z: number, t: number, fade = 1): [number, number, number] {
  let dx = 0, dy = 0, dz = 0;
  const n = WAVES.length;
  for (const w of WAVES) {
    if (!w.mesh) continue;
    const k = kOf(w), ph = k * (w.dir[0] * x + w.dir[1] * z) - omegaOf(w) * t;
    const qa = qOf(w, n) * w.amp * fade;
    dx += qa * w.dir[0] * Math.cos(ph);
    dz += qa * w.dir[1] * Math.cos(ph);
    dy += w.amp * fade * Math.sin(ph);
  }
  return [dx, dy, dz];
}

/** Unit normal at the rest point (x, z) from every wave (or only the mesh ones), and the crest bunching (0–1). */
export function swellNormal(x: number, z: number, t: number, fade = 1, meshOnly = false): { n: [number, number, number]; crest: number } {
  let nx = 0, ny = 1, nz = 0, crest = 0;
  const n = WAVES.length;
  for (const w of WAVES) {
    if (meshOnly && !w.mesh) continue;
    const k = kOf(w), ph = k * (w.dir[0] * x + w.dir[1] * z) - omegaOf(w) * t;
    const wa = k * w.amp * fade;
    const q = qOf(w, n);
    nx -= w.dir[0] * wa * Math.cos(ph);
    nz -= w.dir[1] * wa * Math.cos(ph);
    ny -= q * wa * Math.sin(ph);
    crest += q * wa * Math.max(0, Math.sin(ph));
  }
  const l = Math.hypot(nx, ny, nz);
  return { n: [nx / l, ny / l, nz / l], crest };
}

/** The most the crests can bunch (all in step): the foam threshold is a share of this. */
export const CREST_MAX = WAVES.reduce((s, w) => s + w.steep / WAVES.length, 0);

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const glslWave = (w: Wave, i: number): string =>
  `  W(${i}, vec2(${f(+w.dir[0].toFixed(5))}, ${f(+w.dir[1].toFixed(5))}), ${f(+kOf(w).toFixed(5))}, ${f(+omegaOf(w).toFixed(5))}, ${f(w.amp)}, ${f(+qOf(w, WAVES.length).toFixed(5))})`;

/** Vertex side: the mesh waves lift and gather a point of open sea. `fade` is 0 at the shore. */
export const OCEAN_SWELL = /* glsl */ `
vec3 oceanSwell(vec2 p, float t, float fade){
  vec3 d = vec3(0.0);
  float ph;
#define W(i, D, K, O, A, Q) ph = K * dot(D, p) - O * t; d.xz += (Q * A * fade) * D * cos(ph); d.y += A * fade * sin(ph);
${WAVES.map((w, i) => (w.mesh ? glslWave(w, i) : '')).filter(Boolean).join('\n')}
#undef W
  return d;
}
`;

/** Fragment side: the normal from every wave (xyz), and how bunched the crests are (w). */
export const OCEAN_NORMAL = /* glsl */ `
vec4 oceanNormal(vec2 p, float t, float fade){
  vec3 n = vec3(0.0, 1.0, 0.0);
  float crest = 0.0;
  float ph, c, s;
#define W(i, D, K, O, A, Q) ph = K * dot(D, p) - O * t; c = cos(ph); s = sin(ph); n.xz -= D * (K * A * fade * c); n.y -= Q * K * A * fade * s; crest += Q * K * A * fade * max(s, 0.0);
${WAVES.map((w, i) => glslWave(w, i)).join('\n')}
#undef W
  return vec4(normalize(n), crest / ${f(+CREST_MAX.toFixed(5))});
}
`;

export type OceanPart = 'day' | 'dusk' | 'night' | 'dawn';
export interface OceanLight {
  /** The sky the water mirrors at a glance (linear, before the hour's grade, which still tints it). */
  sky: readonly [number, number, number];
  /** Toward the light the glints catch: the sun by day, low ahead at dusk and dawn, the moon at night. */
  glintDir: readonly [number, number, number];
  glintCol: readonly [number, number, number];
}

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

/** By the hour: what the sea mirrors and what glints in it. */
export const OCEAN_LIGHT: Readonly<Record<OceanPart, OceanLight>> = {
  day: { sky: [0.78, 0.86, 0.9], glintDir: unit(0.35, 1, 0.6), glintCol: [1.0, 0.98, 0.9] },
  dawn: { sky: [0.84, 0.82, 0.84], glintDir: unit(0.3, 0.35, 0.9), glintCol: [1.0, 0.9, 0.82] },
  dusk: { sky: [0.84, 0.8, 0.78], glintDir: unit(0.2, 0.3, 0.93), glintCol: [1.0, 0.82, 0.6] },
  night: { sky: [0.42, 0.5, 0.62], glintDir: unit(-0.25, 0.45, 0.86), glintCol: [0.82, 0.88, 1.0] },
};
