// The island view: littlecity's ink passes (surface → composite), a perspective follow
// camera, and one vertex pool per 16×16 chunk. Not the town view — no resolve, no ghost,
// no precip. Day and night are a grade switch the page asks for.

import * as THREE from 'three';
import { CELL_H, chunksAcross, groundMapFor, ISLAND_DIMS, SEA_Y, type WorldDims } from '@/core/dims';
import { hash } from '@/core/rand';
import { meshBounds, parseColor, type MeshData } from '@/gen/mesh';
import { heroBedMesh, heroMatrices, heroParts, heroWornMesh, type HeroPose, type HeroWorn } from '@/island/hero';
import { burrowMesh, creatureMatrix, creatureMesh, nestMesh, trapMesh, type CreatureKind } from '@/island/creatures';
import { boatMesh, chestMesh, fenceMesh, gridMesh, hutMesh } from '@/island/build';
import type { Mat4 } from '@/core/mat4';
import { benchMesh, berryBushMesh, broadleafMesh, clamMesh, dropMesh, firepitMesh, hearthMesh, heldToolMesh, pineMesh, potMesh, rockMesh, saplingMesh, stumpMesh, type HeldTool, type PotState } from '@/island/props';
import { compose, rotationY, translation } from '@/core/mat4';
import { chunkMesh, islandHeights, lookout, renderHeightAt, treeSites, tuftMesh } from '@/island/terrain';
import { seasonAt, type WeatherSignal } from '@/life/season';
import { createPrecip } from './precip';
import type { CameraFrame } from './camera';
import type { DayPart } from '@/life/api';
import { partPhases, timeAt } from '@/life/signals';
import { GRADE, LOOK } from '@/style/look';
import { PALETTE } from '@/style/palette';
import { SEASON_LOOK } from '@/style/season';
import { selectChunks, type ChunkSphere } from './cull';
import { eyeFrame, eyeRay, type EyeFrame } from './eyecam';
import { FOG_REACH, createFollow, dragFollow, followPose, setFollowCamera, setFollowGoal, stepFollow, zoomFollow, type FollowCameraSettings, type FollowState } from './follow-cam';
import { gradeAt } from './grade';
import { paperOf, seasonFrame, seasonGrade } from './season';
import { PoolMesh } from './poolmesh';
import { SLOT_WIDTH, SlotTable } from './slots';
import { compositeFragment, screenVertex, skyFragment } from './shaders/composite';
import { heightFragment, heightVertex, shadeFragment } from './shaders/ground';
import { surfaceFragment, surfaceVertex } from './shaders/surface';
import { OCEAN_LIGHT } from './shaders/ocean';
import { effectVertex, flameFragment, haloFragment, particlesFragment, particlesVertex } from './shaders/fire-effects';

const LIGHT = (() => {
  const v = [0.35, 1, 0.6] as const;
  const len = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / len, v[1] / len, v[2] / len] as const;
})();

const Z_STEP = 1.5 * (2 / 2 ** 24);
const PARTS: readonly DayPart[] = ['day', 'dusk', 'night', 'dawn'];

export interface IslandStats {
  visibleChunks: number;
  chunkTotal: number;
  /** Chunks whose geometry exists. The rest stream in nearest-first. */
  builtChunks: number;
  /** Smoothed frames per second of the render loop. */
  fps: number;
  part: DayPart;
  /** Milliseconds to build the first 3×3 chunks. */
  bootMs: number;
}

export interface IslandProp {
  id: number;
  kind: 'tree' | 'rock' | 'grass' | 'berry' | 'campfire' | 'firepit' | 'bench' | 'stump' | 'pot' | 'clam' | 'drop' | 'burrow' | 'nest' | 'trap'
    // M6: what she builds, and the neighbour's boat at the shore.
    | 'chest' | 'fence' | 'hut' | 'boat';
  x: number;
  z: number;
  species?: 'broadleaf' | 'pine';
  /** Trees: unset is full grown. */
  stage?: 'sapling' | 'small' | 'big';
  /** Grass and berry bushes that have been picked bare. */
  picked?: boolean;
  /** Campfires: burning (false shows charred logs). Unset counts as lit. */
  lit?: boolean;
  /** 咕嘟锅: cold, cooking or a dish ready. */
  pot?: PotState;
  /** M5 草绳套: something caught in it. */
  sprung?: boolean;
  /** M5 burrows and 丝团巢 being torn down: 0 whole … 1 gone. M6: a 小屋 being taken down. */
  damage?: number;
  /** M6 储物箱 and 小屋: quarter turns the front faces (0 is +z). The boat: its bow, in radians. */
  turn?: number;
  /** M6 木栅栏: offsets to the posts it joins. */
  links?: readonly (readonly [number, number])[];
}

/** M4: a creature to draw this frame. Ones not in the latest list are not drawn. */
export interface IslandCreature {
  id: number;
  kind: CreatureKind;
  x: number;
  z: number;
  yaw: number;
  /** Walk or hop cycle, radians. */
  phase: number;
  moving: boolean;
  /** 0–1 through a wind-up, or below 0. */
  windup: number;
  /** 0–1: just hit. */
  flash: number;
  /** 0–1: fading out after it falls. */
  fade: number;
}

/**
 * M4: the season and the weather, as the sim has them. `year` is a position in the upstream year
 * (0 spring, 0.25 summer, 0.5 autumn, 0.75 winter); the page maps its days onto it.
 */
export interface IslandClimate {
  year: number;
  /** Falling now, 0–1. */
  rain: number;
  snow: number;
  /** Settled snow and wet ground, 0–1. */
  cover: number;
  wet: number;
  /** Autumn leaves drifting down, 0–1 (a light sprinkle at most). */
  leaves?: number;
}

/** What the composite needs to paint survival (all 0 by day with nothing wrong). */
export interface IslandSurvival {
  /** Up to four lights (x, z, radius): inside them the night mist parts. */
  lights: readonly { x: number; z: number; radius: number }[];
  /** 0 by day, 1 deep in the night: how thick the mist lies outside the lights. */
  night: number;
  /** 0–1: the mist closing in on 小灯 (screen edges and drifting ink dots). */
  near: number;
  /** 0 content, 1 very low mood: the page fades and its lines shake. */
  low: number;
}

/** The fire whose light and flame the view draws (one at a time: the one nearest 小灯). */
export interface IslandFire {
  x: number;
  z: number;
  /** 0–1: how big the flame and how far its light reach. */
  strength: number;
  /** False for a torch: light only, no flame, halo or motes on the ground. */
  flame?: boolean;
  /** Height of the light; default just above the ground. */
  y?: number;
}

/** A placement preview: drawn as a hollow ink shell, tinted red where it cannot go. */
export interface IslandGhost {
  kind: 'campfire' | 'firepit' | 'bench' | 'pot' | 'trap' | 'sapling' | 'chest' | 'fence' | 'hut';
  x: number;
  z: number;
  ok: boolean;
  /** M6: quarter turns for a chest's latch or a hut's door. */
  turn?: number;
  /** M6: the half-column grid under it (structures; not saplings and snares). */
  grid?: boolean;
}

export interface IslandContent {
  heights: Uint8Array;
  props: readonly IslandProp[];
  spawn: { x: number; z: number };
}

export interface IslandRay {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

export type IslandCameraSettings = FollowCameraSettings;

export interface IslandView {
  readonly part: DayPart;
  /** Camera yaw in degrees. The input layer turns WASD into a world direction with this. */
  yaw(): number;
  eye(): { x: number; y: number; z: number } | null;
  setPart(part: DayPart): void;
  /** 0–1 through the day, for the grade. */
  setPhase(phase: number): void;
  setFocus(x: number, y: number, z: number): void;
  setCamera(pose: IslandCameraSettings): void;
  setHero(pose: HeroPose): void;
  /** Prop ids that should hollow out to an ink shell. */
  setOccluders(ids: readonly number[]): void;
  /** Ray through a CSS pixel of the canvas, from the latest frame. */
  ray(x: number, y: number): IslandRay | null;
  /** Where that ray first meets the ground, in world x/z. */
  groundPoint(x: number, y: number): { x: number; z: number } | null;
  /** Adds a prop or redraws one whose state changed (same id). */
  setProp(prop: IslandProp): void;
  removeProp(id: number): void;
  setFire(fire: IslandFire | null): void;
  /** M3: the night mist outside the campfires' light, the mist closing in on 小灯, and her mood. */
  setSurvival(state: IslandSurvival): void;
  /** The tool in 小灯's right hand, or none. */
  setHeld(tool: HeldTool | null): void;
  /** What she wears in the body slot that shows on her (hat, scarf, armor, basket), or nothing. */
  setWorn(worn: HeroWorn | null): void;
  /** M4: the creatures near enough to see (the page culls; hidden ones are left out). */
  setCreatures(list: readonly IslandCreature[]): void;
  /** M4: season and weather (the tree colours, bare branches, settled snow, rain and snow falling). */
  setClimate(climate: IslandClimate): void;
  setGhost(ghost: IslandGhost | null): void;
  cyclePart(): DayPart;
  drag(dx: number, dy: number): void;
  zoom(deltaY: number): void;
  yawBy(degrees: number): void;
  frame(nowMs: number): IslandStats;
  /**
   * Dev measurement: re-draws the last frame's scene pass and its post pass `n` times each, waiting
   * for the GPU after each batch, and returns the mean milliseconds per pass. Not used by the game.
   */
  probeGpu(n?: number): { sceneMs: number; postMs: number };
  dispose(): void;
}

export interface IslandOptions {
  dims?: WorldDims;
  seed?: number;
  content?: IslandContent;
  /** Device pixels per CSS pixel. Default min(devicePixelRatio, 2). */
  pixelRatio?: number;
  /** Add a lit campfire beside the spawn when the content has none. Default true; the game places its own. */
  hearth?: boolean;
}

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function setSrgb(v: THREE.Vector3, hex: string): void {
  const [r, g, b] = parseColor(hex);
  v.set(r / 255, g / 255, b / 255);
}
function setLinear(v: THREE.Vector3, hex: string): void {
  const [r, g, b] = parseColor(hex);
  v.set(srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255));
}

export function createIslandView(canvas: HTMLCanvasElement, opts: IslandOptions = {}): IslandView {
  const dims = opts.dims ?? ISLAND_DIMS;
  const seed = opts.seed ?? 0x5eed;
  const pixelRatio = opts.pixelRatio ?? Math.min(globalThis.devicePixelRatio || 1, 2);
  const map = groundMapFor(dims);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(parseInt(PALETTE.paper.slice(1), 16), 1);
  renderer.info.autoReset = false;

  const slots = new SlotTable();
  let slotTex = new THREE.DataTexture(slots.data, SLOT_WIDTH, slots.rows, THREE.RGBAFormat, THREE.FloatType);
  slotTex.magFilter = slotTex.minFilter = THREE.NearestFilter;
  slotTex.generateMipmaps = false;
  slotTex.colorSpace = THREE.NoColorSpace;
  slotTex.needsUpdate = true;

  const windData = new Uint8Array(32 * 32 * 4);
  windData.fill(128);
  for (let i = 3; i < windData.length; i += 4) windData[i] = 255;
  const windTex = new THREE.DataTexture(windData, 32, 32, THREE.RGBAFormat, THREE.UnsignedByteType);
  windTex.magFilter = windTex.minFilter = THREE.LinearFilter;
  windTex.wrapS = windTex.wrapT = THREE.RepeatWrapping;
  windTex.generateMipmaps = false;
  windTex.colorSpace = THREE.NoColorSpace;
  windTex.needsUpdate = true;

  const noiseData = new Uint8Array(32 * 32 * 32 * 4);
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = hash(0x51a7, i) & 255;
  const noiseTex = new THREE.Data3DTexture(noiseData, 32, 32, 32);
  noiseTex.format = THREE.RGBAFormat;
  noiseTex.magFilter = noiseTex.minFilter = THREE.LinearFilter;
  noiseTex.wrapS = noiseTex.wrapT = noiseTex.wrapR = THREE.RepeatWrapping;
  noiseTex.generateMipmaps = false;
  noiseTex.colorSpace = THREE.NoColorSpace;
  noiseTex.needsUpdate = true;

  const groundSize = 1024;
  const heightRT = new THREE.WebGLRenderTarget(groundSize, groundSize, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  heightRT.depthTexture = new THREE.DepthTexture(groundSize, groundSize, THREE.UnsignedIntType);
  const shadeRT = new THREE.WebGLRenderTarget(groundSize / 2, groundSize / 2, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
    colorSpace: THREE.NoColorSpace,
  });

  const v3 = (): { value: THREE.Vector3 } => ({ value: new THREE.Vector3() });
  const surfaceUniforms = {
    uSlots: { value: slotTex as THREE.Texture },
    uWind: { value: windTex as THREE.Texture },
    uTime: { value: 0 },
    uSway: { value: LOOK.sway },
    uZStep: { value: Z_STEP },
    uZOrigin: v3(),
    uZAxis: v3(),
    uBulbCss: { value: 1 },
    uFocal: { value: 1 },
    uClip: { value: new THREE.Vector2(0.01, FOG_REACH) },
    uLight: { value: new THREE.Vector3(...LIGHT) },
    uFirePos: v3(),
    uFirePower: { value: 0 },
    uFireReach: { value: 4.2 },
    uSlab: { value: 3 },
    uMapHalf: { value: new THREE.Vector2(dims.sizeX / 2, dims.sizeZ / 2) },
    uPx: { value: pixelRatio },
    uCss: { value: 1 },
    uCamRight: v3(),
    uCamUp: v3(),
    uPencil: { value: LOOK.pencil },
    uHatch: { value: LOOK.hatch },
    uHatchSpacing: { value: LOOK.hatchSpacing },
    uGlow: { value: 0 },
    uInk: v3(),
    uSand: v3(),
    uDirt: v3(),
    uSea: v3(),
    uSeaDeep: v3(),
    uShallow: v3(),
    uFoam: v3(),
    uSeaKeep: { value: new THREE.Vector3(1, 1, 1) },
    uStoneKeep: { value: new THREE.Vector3(1, 1, 1) },
    uStoneShade: { value: new THREE.Vector3(1, 1, 1) },
    uSeaY: { value: dims.seaY },
    uSwell: { value: 1 },
    uSkyTint: { value: new THREE.Vector3(...OCEAN_LIGHT.day.sky) },
    uGlintDir: { value: new THREE.Vector3(...OCEAN_LIGHT.day.glintDir) },
    uGlintCol: { value: new THREE.Vector3(...OCEAN_LIGHT.day.glintCol) },
    uWhite: v3(),
    uTimber: v3(),
    uLamp: v3(),
    uFlowerA: v3(),
    uFlowerB: v3(),
    uFlowerC: v3(),
    tHeight: { value: heightRT.depthTexture },
    tShade: { value: shadeRT.texture },
    uMap: { value: new THREE.Vector4(map.x0, map.z0, 1 / map.size, map.top) },
    uMapRange: { value: map.range },
    uGround: { value: LOOK.ground },
    uSlope: { value: 1.25 },
    uCast: { value: 0.55 },
    uSeasonOn: { value: 0 },
    uSeason: { value: new THREE.Vector4(0, 1, 0, 0) },
    uTrees: { value: new THREE.Vector4() },
    uSnow: { value: new THREE.Vector4() },
    uWet: { value: new THREE.Vector4() },
    uLeafRef: v3(),
    uGrassRef: v3(),
    uSpringGreen: v3(),
    uSpringMix: { value: SEASON_LOOK.springMix },
    uAutumnGrass: v3(),
    uAutumnGrassMix: { value: SEASON_LOOK.autumnGrassMix },
    uLeafA: v3(),
    uLeafB: v3(),
    uLeafC: v3(),
    uLeafD: v3(),
    uFrost: v3(),
    uSnowCol: v3(),
    uSnowShade: v3(),
    uSnowEdge: { value: SEASON_LOOK.snowEdge },
    uWetTint: v3(),
    uIce: v3(),
    uTwig: v3(),
    uBlossomA: v3(),
    uBlossomB: v3(),
  };
  const surfaceMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: { PERSP: 1 },
    vertexShader: surfaceVertex,
    fragmentShader: surfaceFragment,
    uniforms: surfaceUniforms,
  });
  const heightMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: heightVertex,
    fragmentShader: heightFragment,
    uniforms: {
      uSlots: surfaceUniforms.uSlots,
      uMap: surfaceUniforms.uMap,
      uMapRange: surfaceUniforms.uMapRange,
      uBare: { value: 0 },
    },
    side: THREE.DoubleSide,
    colorWrite: false,
  });
  const toLight = Math.hypot(LIGHT[0], LIGHT[2]);
  const shadeMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: screenVertex,
    fragmentShader: shadeFragment,
    uniforms: {
      tHeight: { value: heightRT.depthTexture },
      uMap: surfaceUniforms.uMap,
      uMapRange: surfaceUniforms.uMapRange,
      uToLight: { value: new THREE.Vector2(LIGHT[0] / toLight, LIGHT[2] / toLight) },
    },
    depthTest: false,
    depthWrite: false,
  });

  let town = makeTown(4, 4);
  const skyUniforms = {
    uPaper: v3(),
    uInk: v3(),
    uSeaWash: v3(),
    uEye: v3(),
    uRight: v3(),
    uUp: v3(),
    uForward: v3(),
    uSlab: { value: new THREE.Vector4(dims.sizeX / 2, dims.sizeZ / 2, dims.sizeX / 2, dims.sizeZ / 2) },
    uSeaY: { value: dims.seaY },
    uPxAngle: { value: 0.01 },
    uDusk: { value: 0 },
    uFlat: { value: 0 },
    uShadowY: { value: -3.2 },
    uShadow: { value: 0 },
  };
  const skyMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: screenVertex,
    fragmentShader: skyFragment,
    uniforms: skyUniforms,
    depthTest: false,
    depthWrite: false,
  });
  const compositeUniforms = {
    tColor: { value: town.color },
    tId: { value: town.id },
    tDepth: { value: town.depth },
    tNoise: { value: noiseTex },
    uOut: { value: new THREE.Vector2(1, 1) },
    uPR: { value: pixelRatio },
    uOrigin: { value: new THREE.Vector2() },
    uTime: { value: 0 },
    uEye: v3(),
    uRight: v3(),
    uUp: v3(),
    uForward: v3(),
    uNear: { value: 0.012 },
    uCss: { value: 1 },
    uThick: { value: LOOK.inkWidth },
    uInner: { value: 1 },
    uDepthRange: { value: FOG_REACH },
    uDepthT: { value: LOOK.inkDepth },
    uWeights: v3(),
    uWobble: { value: LOOK.wobble },
    uBoil: { value: LOOK.boil },
    uPaperAmt: { value: LOOK.paper },
    uWater: { value: LOOK.watercolor },
    uInk: v3(),
    uTint: v3(),
    uLift: v3(),
    uSat: { value: 1 },
    uShadeTint: v3(),
    uLightView: v3(),
    uChroma: { value: 1 },
    uContrast: { value: 1 },
    uLampWarm: v3(),
    uStar: v3(),
    uGlow: { value: 0 },
    uStars: { value: 0 },
    uHalo: { value: LOOK.halo },
    uFestive: { value: 0 },
    uFog: { value: 0 },
    uFogCol: v3(),
    uFogY: { value: dims.seaY },
    uFocal: { value: 1 },
    uInkW: { value: new THREE.Vector4(LOOK.inkWidthFar, LOOK.inkWidth, LOOK.inkWidthInner, LOOK.inkDetailFar) },
    uInkPx: { value: new THREE.Vector2(LOOK.inkFarPx, LOOK.inkNearPx) },
    uMoon: { value: new THREE.Vector3(0.45, 0.42, -0.79).normalize() },
    uFlat: { value: 0 },
    uPaperFar: { value: new THREE.Vector2(FOG_REACH * 0.34, FOG_REACH * 0.88) },
    // Dusk haze: peach colour (rgb) and strength (w), washed over the far and upper picture.
    uHaze: { value: new THREE.Vector4(1, 0.78, 0.66, 0) },
    // M3 survival: lights (x, z, radius) the night mist parts round, its strength, the mist on
    // 小灯, and low mood (desaturate, ink jitter).
    uLights: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -1)) },
    uNightMist: { value: 0 },
    uMistNear: { value: 0 },
    uDesaturate: { value: 0 },
    uInkJitter: { value: 0 },
    uHero: v3(),
  };
  const compositeMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: { PERSP: 1 },
    vertexShader: screenVertex,
    fragmentShader: compositeFragment,
    uniforms: compositeUniforms,
    depthTest: false,
    depthWrite: false,
  });

  const screen = fullscreen();
  const skyScene = new THREE.Scene();
  const skyQuad = new THREE.Mesh(screen, skyMaterial);
  // A clip-space quad: its bounds sit at the world origin, far from the follow camera, so frustum
  // culling silently dropped the whole sky (the page above the horizon was bare cleared paper).
  skyQuad.frustumCulled = false;
  skyScene.add(skyQuad);
  const shadeScene = new THREE.Scene();
  shadeScene.add(new THREE.Mesh(screen, shadeMaterial));
  const postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(screen, compositeMaterial));
  const world = new THREE.Scene();
  const effectScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mapCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const persp = new THREE.PerspectiveCamera(40, 1, 0.012, FOG_REACH);
  persp.matrixAutoUpdate = false;

  let grounded = false;
  const content = opts.hearth === false ? opts.content ?? legacyContent(seed, dims) : withHearth(opts.content ?? legacyContent(seed, dims), dims);
  const heights = content.heights;
  const hearth = content.props.find((prop) => prop.kind === 'campfire') ?? { x: content.spawn.x, z: content.spawn.z };
  const firePosition = new THREE.Vector3(hearth.x, renderHeightAt(heights, dims, hearth.x, hearth.z) + 0.12, hearth.z);
  surfaceUniforms.uFirePos.value.copy(firePosition);
  // Translucent effects render after the ink composite into the single-colour canvas.
  // This keeps them out of the world's color/id MRT, where id-zero pixels are discarded.
  const cutUniforms = {
    tDepth: { value: null as THREE.Texture | null },
    uScreen: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.012 },
    uDepthRange: { value: 1 },
  };
  const fireEffects = createFireEffects(effectScene, firePosition, hash(seed, 'fireflies'), cutUniforms);
  let fireNow: IslandFire | null = content.props.some((prop) => prop.kind === 'campfire') ? { x: hearth.x, z: hearth.z, strength: 1 } : null;
  const placeFire = (): void => {
    if (!fireNow) return;
    const y = fireNow.y ?? renderHeightAt(heights, dims, fireNow.x, fireNow.z) + 0.12;
    firePosition.set(fireNow.x, y, fireNow.z);
    surfaceUniforms.uFirePos.value.copy(firePosition);
    fireEffects.moveTo(firePosition);
  };
  placeFire();
  const propsByChunk = new Map<string, IslandProp[]>();
  for (const prop of content.props) {
    const key = `${Math.floor(prop.x / dims.chunk)},${Math.floor(prop.z / dims.chunk)}`;
    const list = propsByChunk.get(key) ?? [];
    list.push(prop);
    propsByChunk.set(key, list);
  }

  const draws: { mesh: PoolMesh; sphere: ChunkSphere }[] = [];
  const { chunksX, chunksZ } = chunksAcross(dims);
  const dummy = new THREE.MeshBasicMaterial();
  const builtKeys = new Set<string>();
  const occluders: { id: number; slot: number; x: number; z: number }[] = [];
  const fadeOf = new Map<number, number>();

  const pools = new Map<string, PoolMesh>();
  /** Where each drawn prop lives: its chunk and its slot (0 for grass, which never fades). */
  const drawn = new Map<number, { chunk: string; slot: number }>();
  const chunkKeyOf = (x: number, z: number): string => `${Math.floor(x / dims.chunk)},${Math.floor(z / dims.chunk)}`;

  const meshFor = (prop: IslandProp): MeshData => {
    const gy = renderHeightAt(heights, dims, prop.x, prop.z);
    const species = prop.species ?? (hash(seed, prop.id, 'tree-species') % 2 === 0 ? 'broadleaf' : 'pine');
    switch (prop.kind) {
      case 'tree': {
        if (prop.stage === 'sapling') return saplingMesh(prop.x, prop.z, gy, species === 'pine', prop.id);
        const treeScale = (0.88 + (prop.id % 5) * 0.045) * (prop.stage === 'small' ? 0.58 : 1);
        return species === 'broadleaf' ? broadleafMesh(prop.x, prop.z, gy, treeScale) : pineMesh(prop.x, prop.z, gy, treeScale);
      }
      case 'berry':
        return berryBushMesh(prop.x, prop.z, gy, 0.88 + (prop.id % 4) * 0.08, !prop.picked);
      case 'campfire':
        return hearthMesh(prop.x, prop.z, gy, prop.lit === false);
      case 'firepit':
        return firepitMesh(prop.x, prop.z, gy, prop.lit === false);
      case 'bench':
        return benchMesh(prop.x, prop.z, gy, (hash(seed, prop.id, 'yaw') % 4) * (Math.PI / 2) + 0.3);
      case 'stump':
        return stumpMesh(prop.x, prop.z, gy, prop.id);
      case 'grass':
        return tuftMesh(seed, heights, dims, prop.x, prop.z, prop.picked);
      case 'rock':
        return rockMesh(prop.x, prop.z, gy);
      case 'pot':
        return potMesh(prop.x, prop.z, gy, prop.pot ?? 'idle');
      case 'clam':
        return clamMesh(prop.x, prop.z, gy, prop.id);
      case 'drop':
        return dropMesh(prop.x, prop.z, gy);
      case 'burrow':
        return burrowMesh(prop.x, prop.z, gy, prop.id, prop.damage ?? 0);
      case 'nest':
        return nestMesh(prop.x, prop.z, gy, prop.id, prop.damage ?? 0);
      case 'trap':
        return trapMesh(prop.x, prop.z, gy, prop.id, prop.sprung === true);
      case 'chest':
        return chestMesh(prop.x, prop.z, gy, prop.turn ?? 0);
      case 'fence':
        return fenceMesh(prop.x, prop.z, gy, prop.links ?? [], prop.id);
      case 'hut':
        return hutMesh(prop.x, prop.z, gy, prop.turn ?? 0, prop.lit === true, prop.damage ?? 0);
      case 'boat':
        return boatMesh(prop.x, prop.z, Math.max(gy, SEA_Y) - 0.12, prop.turn ?? 0);
    }
  };
  const fades = (prop: IslandProp): boolean => prop.kind === 'tree' ? prop.stage !== 'sapling' : prop.kind === 'rock' || prop.kind === 'berry' || prop.kind === 'bench' || prop.kind === 'hut';

  const putProp = (key: string, pool: PoolMesh, prop: IslandProp): void => {
    const mesh = meshFor(prop);
    let slot = 0;
    if (prop.kind !== 'grass') {
      slot = slots.alloc(true);
      slots.setParams(slot, 1, 0, 0, 0);
    }
    pool.pool.put(`${key}-p${prop.id}`, prop.id, mesh, slot);
    drawn.set(prop.id, { chunk: key, slot });
    if (fades(prop)) occluders.push({ id: prop.id, slot, x: prop.x, z: prop.z });
  };
  const dropProp = (id: number): void => {
    const at = drawn.get(id);
    if (!at) return;
    pools.get(at.chunk)?.pool.remove(`${at.chunk}-p${id}`);
    if (at.slot > 0) slots.release(at.slot);
    drawn.delete(id);
    fadeOf.delete(id);
    const k = occluders.findIndex((o) => o.id === id);
    if (k >= 0) occluders.splice(k, 1);
  };

  const buildChunk = (cx: number, cz: number): void => {
    if (cx < 0 || cz < 0 || cx >= chunksX || cz >= chunksZ) return;
    const key = `${cx},${cz}`;
    if (builtKeys.has(key)) return;
    builtKeys.add(key);
    const list = propsByChunk.get(key) ?? [];
    const tufts = list.filter((prop) => prop.kind === 'grass');
    const treeCells = new Set(list.filter((prop) => prop.kind === 'tree').map((prop) => Math.floor(prop.x) + Math.floor(prop.z) * dims.sizeX));
    const ground = chunkMesh(seed, heights, dims, cx, cz, treeCells, tufts, false);
    const pool = new PoolMesh(surfaceMaterial, dummy, true);
    pools.set(key, pool);
    if (ground.mesh.position.length > 0) pool.pool.put(`${key}-ground`, 1, ground.mesh, 0);
    for (const prop of list) putProp(key, pool, prop);
    world.add(pool.mesh);
    pool.sync();
    const bounds = meshBounds(ground.mesh);
    const center: [number, number, number] = [
      (bounds.min[0] + bounds.max[0]) / 2,
      (bounds.min[1] + bounds.max[1]) / 2,
      (bounds.min[2] + bounds.max[2]) / 2,
    ];
    const radius = Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]) / 2 + 2.5;
    draws.push({ mesh: pool, sphere: { id: key, center, radius } });
    grounded = false;
  };

  const bootStart = performance.now();
  const spawnCx = Math.floor(content.spawn.x / dims.chunk);
  const spawnCz = Math.floor(content.spawn.z / dims.chunk);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) buildChunk(spawnCx + dx, spawnCz + dz);
  const bootMs = performance.now() - bootStart;

  const rimMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: { PERSP: 1, RIM: 1 },
    vertexShader: surfaceVertex,
    fragmentShader: surfaceFragment,
    uniforms: surfaceUniforms,
    // Depth-tested against the hero's own surfaces (same vertex shader, so equal depth): a contour of
    // a part hidden behind another (the vest collar behind the head) no longer prints across the face.
    // Occluding props already hollow out to ink shells, so the player stays readable behind them.
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
  });
  const heroPool = new PoolMesh(surfaceMaterial, dummy, false);
  const heroRim = heroPool.addView(rimMaterial);
  const heroSlots = new Map<string, number>();
  for (const part of heroParts()) {
    const slot = slots.alloc(true);
    slots.setParams(slot, 1, 2, 0, 0); // b = 2: living (no snow settles) and painted clean (her own soft light)
    heroSlots.set(part.name, slot);
    heroPool.pool.put(part.name, 1, part.mesh, slot);
  }
  // Tools 小灯 can hold, each on its own slot that rides the right arm; the unused ones are hidden.
  const toolSlots = new Map<HeldTool, number>();
  for (const tool of ['axe', 'pickaxe', 'torch', 'spear'] as const) {
    const slot = slots.alloc(true);
    toolSlots.set(tool, slot);
    slots.setParams(slot, 1, 1, 0, 0);
    slots.setVisible(slot, false);
    heroPool.pool.put(`held-${tool}`, 1, heldToolMesh(tool), slot);
  }
  let held: HeldTool | null = null;
  // What she wears, each on its own slot riding its joint; only the one worn is shown.
  const wornSlots = new Map<HeroWorn, { slot: number; joint: keyof ReturnType<typeof heroMatrices> }>();
  for (const kind of ['armor', 'scarf', 'strawhat', 'basket'] as const) {
    const slot = slots.alloc(true);
    const { joint, mesh } = heroWornMesh(kind);
    wornSlots.set(kind, { slot, joint });
    slots.setParams(slot, 1, 2, 0, 0);
    slots.setVisible(slot, false);
    heroPool.pool.put(`worn-${kind}`, 1, mesh, slot);
  }
  let worn: HeroWorn | null = null;
  // M5: the bedroll under her while she sleeps (shown with the sleep pose).
  const bedSlot = slots.alloc(true);
  slots.setParams(bedSlot, 1, 2, 0, 0);
  slots.setVisible(bedSlot, false);
  heroPool.pool.put('hero-bed', 1, heroBedMesh('mat'), bedSlot);
  // M6: the 丝绒被, its own bed.
  const quiltSlot = slots.alloc(true);
  slots.setParams(quiltSlot, 1, 2, 0, 0);
  slots.setVisible(quiltSlot, false);
  heroPool.pool.put('hero-quilt', 1, heroBedMesh('quilt'), quiltSlot);
  // Placement previews, built once at the origin and moved by their slot.
  const ghostSlots = new Map<IslandGhost['kind'], number>();
  for (const kind of ['campfire', 'firepit', 'bench', 'pot', 'trap', 'sapling', 'chest', 'fence', 'hut'] as const) {
    const slot = slots.alloc(true);
    ghostSlots.set(kind, slot);
    slots.setVisible(slot, false);
    const mesh = kind === 'campfire' ? hearthMesh(0, 0, 0, true)
      : kind === 'firepit' ? firepitMesh(0, 0, 0, true)
        : kind === 'bench' ? benchMesh(0, 0, 0, 0.3)
          : kind === 'pot' ? potMesh(0, 0, 0)
            : kind === 'trap' ? trapMesh(0, 0, 0, 1, false)
              : kind === 'chest' ? chestMesh(0, 0, 0, 0)
                : kind === 'fence' ? fenceMesh(0, 0, 0, [[0, 0.5], [0, -0.5]], 1)
                  : kind === 'hut' ? hutMesh(0, 0, 0, 0, false)
                    : saplingMesh(0, 0, 0, true, 1);
    heroPool.pool.put(`ghost-${kind}`, 1, mesh, slot);
  }
  // M6: the placement grid, one for small things and a wider one for the hut.
  const gridSlots = { small: slots.alloc(true), hut: slots.alloc(true) };
  for (const [size, slot] of Object.entries(gridSlots)) {
    slots.setVisible(slot, false);
    heroPool.pool.put(`ghost-grid-${size}`, 1, gridMesh(size === 'hut' ? 3 : 1.5), slot);
  }
  world.add(heroPool.mesh);
  world.add(heroRim);
  heroPool.sync();
  heroRim.visible = true;

  // M4 seasons and weather: the upstream season code in the surface shader, and its falling rain
  // and snow drawn over the finished page with the perspective eye.
  let climate: IslandClimate = { year: 0.42, rain: 0, snow: 0, cover: 0, wet: 0 };
  const precipCanvas = { value: new THREE.Vector2(1, 1) };
  const precip = createPrecip(
    {
      tHeight: surfaceUniforms.tHeight,
      tDepth: cutUniforms.tDepth as { value: THREE.Texture },
      uMap: surfaceUniforms.uMap,
      uMapRange: surfaceUniforms.uMapRange,
      uZOrigin: surfaceUniforms.uZOrigin,
      uZAxis: surfaceUniforms.uZAxis,
      uCanvas: precipCanvas,
      uFocal: surfaceUniforms.uFocal,
      uClip: surfaceUniforms.uClip,
    },
    false,
    pixelRatio,
  );
  precip.perspective({ PERSP: 1 });
  let precipOn = false;

  // M4 creatures: one pool, one slot each, the body built once per kind and copied in by id.
  const creaturePool = new PoolMesh(surfaceMaterial, dummy, false);
  world.add(creaturePool.mesh);
  const creatureBodies = new Map<CreatureKind, MeshData>();
  const creatureSlots = new Map<number, number>();
  const setCreatures = (list: readonly IslandCreature[]): void => {
    let changed = false;
    const seen = new Set<number>();
    for (const c of list) {
      seen.add(c.id);
      let slot = creatureSlots.get(c.id);
      if (slot === undefined) {
        slot = slots.alloc(true);
        creatureSlots.set(c.id, slot);
        let body = creatureBodies.get(c.kind);
        if (!body) {
          body = creatureMesh(c.kind);
          creatureBodies.set(c.kind, body);
        }
        creaturePool.pool.put(`mob-${c.id}`, c.id, body, slot);
        changed = true;
      }
      const y = renderHeightAt(heights, dims, c.x, c.z);
      slots.setMatrix(slot, creatureMatrix({ ...c, y }));
      // b = 2: painted clean, like 小灯 (and, being alive, no snow settles on them).
      slots.setParams(slot, 1, 2, Math.max(c.flash * 0.45, c.fade), 0);
    }
    for (const [id, slot] of creatureSlots) {
      if (seen.has(id)) continue;
      creaturePool.pool.remove(`mob-${id}`);
      slots.release(slot);
      creatureSlots.delete(id);
      changed = true;
    }
    if (changed) creaturePool.sync();
  };

  setLinear(surfaceUniforms.uInk.value, PALETTE.ink);
  setLinear(surfaceUniforms.uSand.value, PALETTE.sand);
  setLinear(surfaceUniforms.uDirt.value, PALETTE.dirt);
  setLinear(surfaceUniforms.uSea.value, PALETTE.sea);
  setLinear(surfaceUniforms.uSeaDeep.value, PALETTE.seaDeep);
  setLinear(surfaceUniforms.uShallow.value, PALETTE.shallow);
  setLinear(surfaceUniforms.uFoam.value, PALETTE.foam);
  setLinear(surfaceUniforms.uWhite.value, PALETTE.white);
  setLinear(surfaceUniforms.uTimber.value, PALETTE.trunk);
  setLinear(surfaceUniforms.uLamp.value, GRADE.lamp);
  setLinear(surfaceUniforms.uFlowerA.value, PALETTE.white);
  setLinear(surfaceUniforms.uFlowerB.value, PALETTE.yellow);
  setLinear(surfaceUniforms.uFlowerC.value, PALETTE.pink);
  setLinear(surfaceUniforms.uLeafRef.value, PALETTE.leaf);
  setLinear(surfaceUniforms.uGrassRef.value, PALETTE.grass);
  setLinear(surfaceUniforms.uSpringGreen.value, SEASON_LOOK.springGreen);
  setLinear(surfaceUniforms.uAutumnGrass.value, SEASON_LOOK.autumnGrass);
  setLinear(surfaceUniforms.uLeafA.value, SEASON_LOOK.leafYellow);
  setLinear(surfaceUniforms.uLeafB.value, SEASON_LOOK.leafOrange);
  setLinear(surfaceUniforms.uLeafC.value, SEASON_LOOK.leafRusset);
  setLinear(surfaceUniforms.uLeafD.value, SEASON_LOOK.leafBrown);
  setLinear(surfaceUniforms.uFrost.value, SEASON_LOOK.frost);
  setLinear(surfaceUniforms.uSnowCol.value, SEASON_LOOK.snow);
  setLinear(surfaceUniforms.uSnowShade.value, SEASON_LOOK.snowShade);
  setLinear(surfaceUniforms.uWetTint.value, SEASON_LOOK.wet);
  setLinear(surfaceUniforms.uIce.value, SEASON_LOOK.ice);
  setLinear(surfaceUniforms.uTwig.value, SEASON_LOOK.twig);
  setLinear(surfaceUniforms.uBlossomA.value, PALETTE.white);
  setLinear(surfaceUniforms.uBlossomB.value, PALETTE.pink);
  setSrgb(compositeUniforms.uLampWarm.value, GRADE.lampWarm);
  setSrgb(compositeUniforms.uStar.value, GRADE.star);
  setSrgb(skyUniforms.uSeaWash.value, PALETTE.sea);

  let part: DayPart = 'day';
  let phase01 = partPhases().day.mid;
  const spawnY = (heights[Math.floor(content.spawn.x) + Math.floor(content.spawn.z) * dims.sizeX] ?? 1) * CELL_H;
  let follow: FollowState = createFollow([content.spawn.x, spawnY + 0.7, content.spawn.z], { yaw: 180, pitch: 48 });
  let width = 0;
  let height = 0;
  let fps = 0;
  let lastMs = 0;
  let hero: HeroPose | null = null;
  let ghostNow = 0;
  let heroHidden = false;
  let survival: IslandSurvival = { lights: [], night: 0, near: 0, low: 0 };
  let blockIds = new Set<number>();
  let eyeNow: EyeFrame | null = null;
  let slotGeneration = slots.generation;
  const focus = { x: content.spawn.x, y: spawnY + 0.7, z: content.spawn.z };

  const resize = (): void => {
    const w = Math.max(1, canvas.clientWidth || canvas.width || 1);
    const h = Math.max(1, canvas.clientHeight || canvas.height || 1);
    if (w === width && h === height) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    const dw = Math.max(1, Math.round(w * pixelRatio));
    const dh = Math.max(1, Math.round(h * pixelRatio));
    disposeTown(town);
    town = makeTown(dw, dh);
    compositeUniforms.tColor.value = town.color;
    compositeUniforms.tId.value = town.id;
    compositeUniforms.tDepth.value = town.depth;
  };

  const streamChunks = (x: number, z: number): void => {
    const pending: { cx: number; cz: number; d: number }[] = [];
    for (let cz = 0; cz < chunksZ; cz++) {
      for (let cx = 0; cx < chunksX; cx++) {
        if (builtKeys.has(`${cx},${cz}`)) continue;
        const dx = (cx + 0.5) * dims.chunk - x;
        const dz = (cz + 0.5) * dims.chunk - z;
        pending.push({ cx, cz, d: dx * dx + dz * dz });
      }
    }
    pending.sort((a, b) => a.d - b.d);
    const budget = performance.now() + 6;
    for (const job of pending) {
      buildChunk(job.cx, job.cz);
      if (performance.now() > budget) break;
    }
  };

  const poseHero = (): void => {
    if (!hero) return;
    const matrices = heroMatrices(hero);
    const ghost = hero.ghost ?? 0;
    for (const [name, slot] of heroSlots) {
      const matrix = matrices[name as keyof typeof matrices];
      if (matrix) slots.setMatrix(slot, matrix);
      if (ghost !== ghostNow) slots.setParams(slot, 1, 2, ghost * 0.62, 0);
    }
    for (const [kind, { slot, joint }] of wornSlots) {
      const on = kind === worn;
      slots.setVisible(slot, on);
      if (on) slots.setMatrix(slot, matrices[joint] as Mat4);
      if (ghost !== ghostNow) slots.setParams(slot, 1, 2, ghost * 0.62, 0);
    }
    ghostNow = ghost;
    const asleep = hero.act === 'sleep';
    const hidden = hero.hidden === true;
    if (hidden !== heroHidden) {
      heroHidden = hidden;
      for (const slot of heroSlots.values()) slots.setVisible(slot, !hidden);
    }
    for (const [slot, kind] of [[bedSlot, 'mat'], [quiltSlot, 'quilt']] as const) {
      const on = asleep && !hidden && (hero.bed ?? 'mat') === kind;
      slots.setVisible(slot, on);
      if (on) slots.setMatrix(slot, compose(translation(hero.x, hero.y, hero.z), rotationY(hero.yaw)));
    }
    for (const [tool, slot] of toolSlots) {
      const on = tool === held;
      slots.setVisible(slot, on);
      if (on) slots.setMatrix(slot, matrices.armR as Mat4);
    }
  };

  const fadeOccluders = (eye: EyeFrame, dt: number): void => {
    const k = 1 - Math.exp(-dt / 0.15);
    for (const item of occluders) {
      const target = blockIds.has(item.id) ? 1 : 0;
      const prev = fadeOf.get(item.id) ?? 0;
      const next = prev + (target - prev) * (dt > 0 ? k : 1);
      if (Math.abs(next - prev) < 0.002 && next === target) continue;
      fadeOf.set(item.id, next);
      slots.setParams(item.slot, 1, 0, next, 0);
    }
  };

  const uploadSlots = (): void => {
    if (slots.generation !== slotGeneration) {
      slotGeneration = slots.generation;
      slotTex.dispose();
      slotTex = new THREE.DataTexture(slots.data, SLOT_WIDTH, slots.rows, THREE.RGBAFormat, THREE.FloatType);
      slotTex.magFilter = slotTex.minFilter = THREE.NearestFilter;
      slotTex.generateMipmaps = false;
      slotTex.colorSpace = THREE.NoColorSpace;
      slotTex.needsUpdate = true;
      surfaceUniforms.uSlots.value = slotTex;
      slots.dirty = false;
      return;
    }
    if (slots.dirty) {
      slots.dirty = false;
      slotTex.needsUpdate = true;
    }
  };

  const paintGround = (): void => {
    for (const d of draws) d.mesh.mesh.visible = true;
    world.overrideMaterial = heightMaterial;
    renderer.setRenderTarget(heightRT);
    renderer.clear(true, true, false);
    renderer.render(world, mapCamera);
    world.overrideMaterial = null;
    renderer.setRenderTarget(shadeRT);
    renderer.render(shadeScene, postCamera);
    grounded = true;
  };

  return {
    get part() {
      return part;
    },
    yaw() {
      return follow.yaw;
    },
    eye() {
      if (!eyeNow) return null;
      return { x: eyeNow.eye[0], y: eyeNow.eye[1], z: eyeNow.eye[2] };
    },
    setPart(next) {
      part = next;
      phase01 = partPhases()[next].mid;
    },
    setPhase(phase) {
      phase01 = Math.min(0.999, Math.max(0, phase));
    },
    setFocus(x, y, z) {
      focus.x = x;
      focus.y = y;
      focus.z = z;
      follow = setFollowGoal(follow, [x, y, z]);
    },
    setCamera(pose) {
      follow = setFollowCamera(follow, pose);
    },
    setHero(pose) {
      hero = pose;
    },
    setSurvival(state) {
      survival = state;
    },
    setOccluders(ids) {
      blockIds = new Set(ids);
    },
    setWorn(next) {
      worn = next;
    },
    setHeld(tool) {
      held = tool;
    },
    setCreatures,
    setClimate(c) {
      climate = c;
    },
    groundPoint(x, y) {
      if (!eyeNow || width < 1) return null;
      const hit = eyeRay(eyeNow, x, y, width, height);
      const [ox, oy, oz] = hit.origin;
      const [dx, dy, dz] = hit.dir;
      // March until the ray dips under the ground, then halve back to the surface.
      let t = 0;
      const step = 0.15;
      const under = (tt: number): boolean => {
        const px = ox + dx * tt, pz = oz + dz * tt;
        if (px < 0 || pz < 0 || px >= dims.sizeX || pz >= dims.sizeZ) return false;
        return oy + dy * tt <= renderHeightAt(heights, dims, px, pz);
      };
      for (; t < FOG_REACH; t += step) if (under(t)) break;
      if (t >= FOG_REACH) return null;
      let lo = Math.max(0, t - step), hi = t;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (under(mid)) hi = mid;
        else lo = mid;
      }
      return { x: ox + dx * hi, z: oz + dz * hi };
    },
    setProp(prop) {
      const key = chunkKeyOf(prop.x, prop.z);
      const list = propsByChunk.get(key) ?? [];
      const at = list.findIndex((p) => p.id === prop.id);
      if (at >= 0) list[at] = prop;
      else list.push(prop);
      propsByChunk.set(key, list);
      const pool = pools.get(key);
      if (!pool) return; //                 not built yet: it will be drawn from the list
      dropProp(prop.id);
      putProp(key, pool, prop);
      pool.sync();
      grounded = false;
    },
    removeProp(id) {
      for (const [key, list] of propsByChunk) {
        const at = list.findIndex((p) => p.id === id);
        if (at < 0) continue;
        list.splice(at, 1);
        const pool = pools.get(key);
        dropProp(id);
        pool?.sync();
        grounded = false;
        return;
      }
    },
    setFire(fire) {
      fireNow = fire;
      placeFire();
    },
    setGhost(ghost) {
      const gy = ghost ? renderHeightAt(heights, dims, ghost.x, ghost.z) : 0;
      for (const [kind, slot] of ghostSlots) {
        const on = ghost?.kind === kind;
        slots.setVisible(slot, on);
        if (!on || !ghost) continue;
        slots.setMatrix(slot, compose(translation(ghost.x, gy, ghost.z), rotationY(((ghost.turn ?? 0) * Math.PI) / 2)));
        // A hollow ink shell; where it cannot go, the shell turns red (slot param b = -1).
        slots.setParams(slot, 1, ghost.ok ? 0 : -1, 0.62, 0);
      }
      for (const [size, slot] of Object.entries(gridSlots)) {
        const on = !!ghost?.grid && (size === 'hut') === (ghost.kind === 'hut');
        slots.setVisible(slot, on);
        if (!on || !ghost) continue;
        slots.setMatrix(slot, translation(ghost.x, gy, ghost.z));
        slots.setParams(slot, 1, ghost.ok ? 0 : -1, 0, 0);
      }
    },
    ray(x, y) {
      if (!eyeNow || width < 1) return null;
      const hit = eyeRay(eyeNow, x, y, width, height);
      return { ox: hit.origin[0], oy: hit.origin[1], oz: hit.origin[2], dx: hit.dir[0], dy: hit.dir[1], dz: hit.dir[2] };
    },
    cyclePart() {
      part = PARTS[(PARTS.indexOf(part) + 1) % PARTS.length]!;
      return part;
    },
    drag(dx, dy) {
      follow = dragFollow(follow, dx, dy);
    },
    zoom(deltaY) {
      follow = zoomFollow(follow, deltaY);
    },
    yawBy(degrees) {
      follow = { ...follow, yaw: follow.yaw + degrees };
    },
    frame(nowMs) {
      resize();
      const dt = lastMs === 0 ? 0 : Math.min(0.1, (nowMs - lastMs) / 1000);
      lastMs = nowMs;
      if (dt > 0) fps = fps === 0 ? 1 / dt : fps * 0.9 + (0.1 / dt);
      follow = stepFollow(follow, dt);
      const seconds = nowMs / 1000;
      poseHero();
      const pose = followPose(follow);
      const eye = eyeFrame(pose, width, height, { center: [...pose.eye], reach: FOG_REACH });
      fadeOccluders(eye, dt);
      uploadSlots();
      streamChunks(focus.x, focus.z);
      const chosen = new Set(selectChunks(draws.map((d) => d.sphere), eye, FOG_REACH).map((s) => s.id));
      for (const d of draws) d.mesh.mesh.visible = chosen.has(d.sphere.id);

      applyEye(persp, eye, width, height);
      eyeNow = eye;
      const timeSignal = timeAt(phase01, seconds);
      const weatherNow: WeatherSignal = {
        kind: climate.snow > 0.01 ? 'snow' : climate.rain > 0.01 ? 'rain' : 'clear',
        rain: climate.rain,
        snow: climate.snow,
        cloud: Math.max(climate.rain, climate.snow) * 0.7,
        fog: 0,
        gust: 0,
        cover: climate.cover,
        thaw: 0,
        wet: climate.wet,
        flash: 0,
      };
      const seasonNow = seasonFrame(seasonAt(climate.year), weatherNow);
      const grade = seasonGrade(gradeAt(timeSignal), seasonNow);
      const strength = fireNow ? Math.max(0, Math.min(1, fireNow.strength)) : 0;
      cutUniforms.tDepth.value = town.depth;
      cutUniforms.uScreen.value.set(town.draw.width, town.draw.height);
      cutUniforms.uNear.value = eye.near;
      cutUniforms.uDepthRange.value = eye.far - eye.near;
      // 小灯 just behind the fire (farther from the eye, close to it on screen): the flame thins so
      // she reads through it instead of vanishing behind a sheet of orange.
      let seeThrough = 1;
      if (hero && fireNow) {
        const f = [firePosition.x - eye.eye[0], firePosition.y + 0.5 - eye.eye[1], firePosition.z - eye.eye[2]];
        const h = [hero.x - eye.eye[0], hero.y + 0.55 - eye.eye[1], hero.z - eye.eye[2]];
        const dot = (a: number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
        const fz = dot(f, eye.forward), hz = dot(h, eye.forward);
        if (hz > fz && fz > 0.1) {
          const dx = dot(h, eye.right) / hz - dot(f, eye.right) / fz;
          const dy = dot(h, eye.up) / hz - dot(f, eye.up) / fz;
          const reach = 0.75 / fz; //            the flame's half-size, as a slope on screen
          const near = 1 - Math.min(1, Math.max(0, (Math.hypot(dx, dy * 0.8) - reach * 0.6) / (reach * 0.8)));
          seeThrough = 1 - 0.62 * near;
        }
      }
      fireEffects.update(seconds, grade.glow, persp, fireNow && fireNow.flame !== false ? 0.45 + 0.55 * strength : 0, seeThrough);
      const paper = paperOf(seasonNow);
      const su = surfaceUniforms;
      su.uTime.value = seconds;
      su.uSeasonOn.value = seasonNow.on ? 1 : 0;
      su.uSeason.value.set(...seasonNow.season);
      su.uTrees.value.set(...seasonNow.trees);
      su.uSnow.value.set(...seasonNow.snow);
      su.uWet.value.set(...seasonNow.wet);
      su.uSway.value = LOOK.sway;
      su.uPx.value = pixelRatio;
      su.uFocal.value = eye.focal;
      su.uClip.value.set(eye.near, eye.far);
      su.uZStep.value = Z_STEP;
      su.uZOrigin.value.set(eye.eye[0], eye.eye[1], eye.eye[2]);
      su.uZAxis.value.set(eye.forward[0], eye.forward[1], eye.forward[2]);
      su.uCamRight.value.set(eye.right[0], eye.right[1], eye.right[2]);
      su.uCamUp.value.set(eye.up[0], eye.up[1], eye.up[2]);
      su.uPencil.value = LOOK.pencil;
      su.uHatch.value = LOOK.hatch;
      su.uHatchSpacing.value = LOOK.hatchSpacing;
      su.uGlow.value = grade.glow;
      // Squared: at dusk (glow about half) the hearth is a warm accent, at night the focal light.
      su.uFirePower.value = fireNow ? (0.15 + grade.glow * grade.glow * 2.85) * (0.35 + 0.65 * strength) * (fireNow.flame === false ? 0.6 : 1) : 0;
      su.uFireReach.value = fireNow ? (fireNow.flame === false ? 2.6 : 2.4 + 1.8 * strength) : 4.2;
      su.uSlope.value = grade.slope;
      su.uCast.value = grade.cast;
      const warm = Math.min(1, Math.max(0, (grade.tint[0] - grade.tint[2]) * 4));
      const low = Math.min(grade.tint[0], grade.tint[1], grade.tint[2]);
      const keep = (channel: number): number => 1 + warm * ((low / Math.max(1e-3, grade.tint[channel]!)) ** (LOOK.seaKeep * 2.2) - 1);
      su.uSeaKeep.value.set(keep(0) * grade.sea, keep(1) * grade.sea, keep(2) * grade.sea);
      {
        // The sea mirrors the hour's sky and glints with its sun or moon (shaders/ocean.ts).
        const o = OCEAN_LIGHT[timeSignal.part];
        su.uSkyTint.value.set(...o.sky);
        su.uGlintDir.value.set(...o.glintDir);
        su.uGlintCol.value.set(...o.glintCol);
      }
      // Stone through a dusk: the rose light, the violet shade and the violet lift together turn a grey
      // lilac. Bare rock is pre-tinted, one factor for its lit faces and one for its shaded ones, so
      // that graded (times the light or the shade, plus the lift) it lands on a warm grey.
      {
        const dusk = timeSignal.part === 'dusk' ? 1 : timeSignal.part === 'dawn' ? 0.4 : 0;
        const aim = [1.06, 1.0, 0.86];
        const x = 0.36; //                      a mid stone, as the grade sees it
        const keepFor = (t: readonly number[], out: THREE.Vector3): void => {
          const graded = [0, 1, 2].map((c) => x * t[c]! + grade.lift[c]!);
          const L = 0.299 * graded[0]! + 0.587 * graded[1]! + 0.114 * graded[2]!;
          const raw = [0, 1, 2].map((c) => Math.max(0.5, (L * aim[c]! - grade.lift[c]!) / Math.max(1e-3, x * t[c]!)));
          const after = [0, 1, 2].map((c) => x * t[c]! * raw[c]! + grade.lift[c]!);
          const norm = L / Math.max(1e-3, 0.299 * after[0]! + 0.587 * after[1]! + 0.114 * after[2]!);
          const k = (c: number): number => 1 + dusk * (raw[c]! * norm - 1);
          out.set(k(0), k(1), k(2));
        };
        keepFor(grade.tint, su.uStoneKeep.value);
        keepFor(grade.shade, su.uStoneShade.value);
      }

      skyUniforms.uPaper.value.set(paper[0], paper[1], paper[2]);
      skyUniforms.uInk.value.set(grade.ink[0], grade.ink[1], grade.ink[2]);
      skyUniforms.uEye.value.set(eye.eye[0], eye.eye[1], eye.eye[2]);
      skyUniforms.uRight.value.set(eye.right[0] * eye.tanX, eye.right[1] * eye.tanX, eye.right[2] * eye.tanX);
      skyUniforms.uUp.value.set(eye.up[0] * eye.tanY, eye.up[1] * eye.tanY, eye.up[2] * eye.tanY);
      skyUniforms.uForward.value.set(eye.forward[0], eye.forward[1], eye.forward[2]);
      skyUniforms.uPxAngle.value = 1 / eye.focal;
      skyUniforms.uFlat.value = eye.flat;
      skyUniforms.uDusk.value = timeSignal.part === 'dusk' ? 1 : timeSignal.part === 'dawn' ? 0.2 : 0;

      const cu = compositeUniforms;
      cu.uOut.value.set(town.draw.width, town.draw.height);
      cu.uPR.value = pixelRatio;
      cu.uTime.value = seconds;
      cu.uEye.value.copy(skyUniforms.uEye.value);
      cu.uRight.value.copy(skyUniforms.uRight.value);
      cu.uUp.value.copy(skyUniforms.uUp.value);
      cu.uForward.value.copy(skyUniforms.uForward.value);
      cu.uNear.value = eye.near;
      cu.uDepthRange.value = eye.far - eye.near;
      cu.uFocal.value = eye.focal;
      cu.uFlat.value = eye.flat;
      cu.uDepthT.value = LOOK.inkDepth;
      cu.uWeights.value.set(LOOK.inkSilhouette, LOOK.inkSeam, LOOK.inkCrease);
      cu.uWobble.value = LOOK.wobble;
      cu.uPaperAmt.value = LOOK.paper;
      cu.uWater.value = LOOK.watercolor;
      cu.uInk.value.set(grade.ink[0], grade.ink[1], grade.ink[2]);
      cu.uTint.value.set(grade.tint[0], grade.tint[1], grade.tint[2]);
      cu.uLift.value.set(grade.lift[0], grade.lift[1], grade.lift[2]);
      cu.uSat.value = grade.sat;
      cu.uShadeTint.value.set(grade.shade[0], grade.shade[1], grade.shade[2]);
      cu.uChroma.value = grade.chroma;
      cu.uContrast.value = grade.contrast;
      cu.uGlow.value = grade.glow;
      for (let i = 0; i < 4; i++) {
        const l = survival.lights[i];
        cu.uLights.value[i]!.set(l ? l.x : 0, l ? l.z : 0, l ? l.radius : -1);
      }
      cu.uNightMist.value = survival.night;
      if (hero) cu.uHero.value.set(hero.x, hero.y, hero.z);
      cu.uMistNear.value = survival.near;
      cu.uDesaturate.value = survival.low * 0.8;
      cu.uInkJitter.value = survival.low;
      cu.uStars.value = grade.stars;
      const dotL = (a: readonly [number, number, number]): number => a[0] * LIGHT[0] + a[1] * LIGHT[1] + a[2] * LIGHT[2];
      cu.uLightView.value.set(dotL(eye.right), dotL(eye.up), -dotL(eye.forward));
      cu.uFogCol.value.set(
        paper[0] * grade.tint[0] + grade.lift[0],
        paper[1] * grade.tint[1] + grade.lift[1],
        paper[2] * grade.tint[2] + grade.lift[2],
      );

      cu.uHaze.value.w = timeSignal.part === 'dusk' ? 0.55 : timeSignal.part === 'dawn' ? 0.22 : 0;

      if (!grounded) paintGround();
      for (const d of draws) d.mesh.mesh.visible = chosen.has(d.sphere.id);

      renderer.info.reset();
      renderer.setRenderTarget(town.draw);
      renderer.clear(true, true, false);
      renderer.render(skyScene, persp);
      renderer.render(world, persp);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCamera);
      renderer.render(effectScene, persp);
      precipCanvas.value.set(town.draw.width, town.draw.height);
      precipOn = precip.update({
        // Fly-mode framing (the eye below); the orbit frame is not read then.
        frame: { target: [focus.x, focus.y, focus.z], right: eye.right, up: eye.up, forward: eye.forward, eye: eye.eye, halfW: 10, halfH: 6 } as CameraFrame,
        rain: climate.rain,
        snow: climate.snow,
        leaves: climate.leaves ?? 0,
        wind: { dirX: 0.55, dirZ: 0.25, strength: 0.35 + 0.4 * climate.snow },
        grade,
        night: survival.night,
        seconds,
        dt,
        eye: { at: eye.eye, forward: eye.forward },
        pixelRatio,
        // M5: the rain round her (the square of tiles laid near the follow camera), in finer, lighter
        // pencil strokes than the upstream's, which were drawn for a far-off town.
        flyTiles: 12,
        rainLook: { len: 0.9, width: 0.7, ink: 0.85 },
      });
      if (precipOn) renderer.render(precip.scene, persp);

      return { visibleChunks: chosen.size, chunkTotal: chunksX * chunksZ, builtChunks: builtKeys.size, fps, part, bootMs };
    },
    probeGpu(n = 30) {
      const gl = renderer.getContext();
      const px = new Uint8Array(4);
      // Reading a pixel back waits for every command before it (finish() alone may not, on ANGLE).
      // Read from the target just drawn, so the wait covers that pass.
      const sync = (target: THREE.WebGLRenderTarget | null): void => {
        renderer.setRenderTarget(target);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      };
      const time = (draw: () => void, target: THREE.WebGLRenderTarget | null): number => {
        draw();
        sync(target);
        const t0 = performance.now();
        for (let i = 0; i < n; i++) draw();
        sync(target);
        return (performance.now() - t0) / n;
      };
      const sceneMs = time(() => {
        renderer.setRenderTarget(town.draw);
        renderer.clear(true, true, false);
        renderer.render(skyScene, persp);
        renderer.render(world, persp);
      }, town.draw);
      const postMs = time(() => {
        renderer.setRenderTarget(null);
        renderer.render(postScene, postCamera);
        renderer.render(effectScene, persp);
      }, null);
      return { sceneMs, postMs };
    },
    dispose() {
      for (const d of draws) d.mesh.dispose();
      fireEffects.dispose();
      disposeTown(town);
      heightRT.dispose();
      shadeRT.dispose();
      slotTex.dispose();
      windTex.dispose();
      noiseTex.dispose();
      heroPool.dispose();
      creaturePool.dispose();
      precip.dispose();
      rimMaterial.dispose();
      surfaceMaterial.dispose();
      heightMaterial.dispose();
      shadeMaterial.dispose();
      skyMaterial.dispose();
      compositeMaterial.dispose();
      dummy.dispose();
      renderer.dispose();
    },
  };

  function makeTown(w: number, h: number): { draw: THREE.WebGLRenderTarget; color: THREE.Texture; id: THREE.Texture; depth: THREE.DepthTexture } {
    const draw = new THREE.WebGLRenderTarget(w, h, {
      count: 2,
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
      colorSpace: THREE.NoColorSpace,
    });
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    draw.depthTexture = depth;
    draw.textures[0]!.minFilter = draw.textures[0]!.magFilter = THREE.LinearFilter;
    draw.textures[1]!.minFilter = draw.textures[1]!.magFilter = THREE.NearestFilter;
    return { draw, color: draw.textures[0]!, id: draw.textures[1]!, depth };
  }
  function disposeTown(t: { draw: THREE.WebGLRenderTarget; depth: THREE.DepthTexture }): void {
    t.depth.dispose();
    t.draw.dispose();
  }
}

interface FireEffects {
  /** `size` 0 hides the flame, halo and motes; 1 is a full fire. */
  update(seconds: number, glow: number, camera: THREE.Camera, size?: number, seeThrough?: number): void;
  moveTo(fire: THREE.Vector3): void;
  dispose(): void;
}

type CutUniforms = { tDepth: { value: THREE.Texture | null }; uScreen: { value: THREE.Vector2 }; uNear: { value: number }; uDepthRange: { value: number } };

function createFireEffects(scene: THREE.Scene, start: THREE.Vector3, seed: number, cut: CutUniforms): FireEffects {
  const see = { value: 1 };
  const cutFor = (bias: number): Record<string, { value: unknown }> => ({ ...cut, uBias: { value: bias }, uSeeThrough: see });
  const fire = start.clone();
  const haloGeometry = new THREE.PlaneGeometry(1, 1);
  const haloMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: effectVertex,
    fragmentShader: haloFragment,
    uniforms: { uGlow: { value: 0 }, ...cutFor(0.7) },
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  halo.position.set(fire.x, fire.y + 0.36, fire.z);
  halo.scale.set(2.65, 2.05, 1);

  const flameMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: effectVertex,
    fragmentShader: flameFragment,
    uniforms: { uTime: { value: 0 }, uGlow: { value: 0 }, ...cutFor(0.4) },
    transparent: true,
    // Painted over, not added: on the bright dusk ground an additive flame burnt out to yellow-white.
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flameMaterial);
  flame.position.set(fire.x, fire.y + 0.65, fire.z);
  flame.scale.set(1.1, 1.3, 1);
  scene.add(halo, flame);

  const moteCount = 14;
  const smokeCount = 6;
  const emberCount = 5;
  const count = moteCount + smokeCount + emberCount;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const kinds = new Float32Array(count);
  const phases = new Float32Array(count);
  const moteBase: [number, number, number][] = [];
  const fract = (n: number): number => (n >>> 0) / 0x1_0000_0000;
  for (let i = 0; i < moteCount; i++) {
    const a = fract(hash(seed, i, 1)) * Math.PI * 2;
    const r = 1.1 + fract(hash(seed, i, 2)) * 4.4;
    const y = 0.45 + fract(hash(seed, i, 3)) * 2.0;
    moteBase.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    sizes[i] = 0.075 + fract(hash(seed, i, 4)) * 0.06;
    kinds[i] = 0;
    phases[i] = fract(hash(seed, i, 5));
  }
  for (let i = 0; i < smokeCount; i++) {
    const ix = moteCount + i;
    sizes[ix] = 0.27 + i * 0.018;
    kinds[ix] = 1;
    phases[ix] = i / smokeCount;
  }
  for (let i = 0; i < emberCount; i++) {
    const ix = moteCount + smokeCount + i;
    sizes[ix] = 0.045 + (i % 2) * 0.018;
    kinds[ix] = 2;
    phases[ix] = fract(hash(seed, i, 6));
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(fire.x, fire.y + 1.1, fire.z), 8);
  const particleMaterial = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: particlesVertex,
    fragmentShader: particlesFragment,
    uniforms: { uGlow: { value: 0 }, uTime: { value: 0 }, ...cutFor(0.15) },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const particles = new THREE.Points(geometry, particleMaterial);
  scene.add(particles);

  return {
    moveTo(next) {
      fire.copy(next);
      halo.position.set(fire.x, fire.y + 0.36, fire.z);
      flame.position.set(fire.x, fire.y + 0.65, fire.z);
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(fire.x, fire.y + 1.1, fire.z), 8);
    },
    update(seconds, glow, camera, size = 1, seeThrough = 1) {
      see.value = seeThrough;
      const on = size > 0.01;
      halo.visible = flame.visible = particles.visible = on;
      if (!on) return;
      haloMaterial.uniforms.uGlow!.value = glow * size;
      halo.scale.set((2.5 + 0.12 * Math.sin(seconds * 5.4)) * size, (1.9 + 0.1 * Math.sin(seconds * 4.2)) * size, 1);
      flame.scale.set(1.1 * size, 1.3 * size, 1);
      flame.position.y = fire.y + 0.65 * (0.5 + 0.5 * size);
      halo.quaternion.setFromRotationMatrix(camera.matrix);
      flameMaterial.uniforms.uTime!.value = seconds;
      flameMaterial.uniforms.uGlow!.value = glow;
      flame.quaternion.setFromRotationMatrix(camera.matrix);
      particleMaterial.uniforms.uTime!.value = seconds;
      particleMaterial.uniforms.uGlow!.value = glow;
      const position = geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const base = moteBase[i]!;
        const phase = seconds * (0.7 + (i % 3) * 0.12) + i * 1.7;
        position.setXYZ(i, fire.x + base[0] + Math.sin(phase) * 0.12, fire.y + base[1] + Math.sin(phase * 0.75) * 0.12, fire.z + base[2] + Math.cos(phase * 0.8) * 0.12);
      }
      for (let i = 0; i < smokeCount; i++) {
        const phase = (seconds * 0.3 + i / smokeCount) % 1;
        position.setXYZ(moteCount + i, fire.x + Math.sin(seconds * 1.3 + i * 2.1) * (0.035 + phase * 0.09), fire.y + 0.54 + phase * 1.2, fire.z + Math.cos(seconds * 1.1 + i * 1.8) * (0.035 + phase * 0.09));
      }
      for (let i = 0; i < emberCount; i++) {
        const phase = (seconds * (0.75 + i * 0.09) + phases[moteCount + smokeCount + i]!) % 1;
        const a = i * 2.399;
        position.setXYZ(moteCount + smokeCount + i, fire.x + Math.cos(a) * (0.12 + phase * 0.16), fire.y + 0.42 + phase * 0.48, fire.z + Math.sin(a) * (0.12 + phase * 0.16));
      }
      position.needsUpdate = true;
    },
    dispose() {
      scene.remove(halo, flame, particles);
      haloGeometry.dispose();
      haloMaterial.dispose();
      flame.geometry.dispose();
      flameMaterial.dispose();
      geometry.dispose();
      particleMaterial.dispose();
    },
  };
}

function legacyContent(seed: number, dims: WorldDims): IslandContent {
  const heights = islandHeights(seed, dims);
  const spot = lookout(heights, dims);
  const props: IslandProp[] = treeSites(seed, heights, dims).map((site, index) => ({
    id: index + 1,
    kind: 'tree' as const,
    x: site.x + 0.5,
    z: site.z + 0.5,
    species: hash(seed, index, 'tree-species') % 2 === 0 ? 'broadleaf' : 'pine',
  }));
  return { heights, props, spawn: { x: spot.x + 0.5, z: spot.z + 0.5 } };
}

function withHearth(content: IslandContent, dims: WorldDims): IslandContent {
  if (content.props.some((prop) => prop.kind === 'campfire')) return content;
  const candidates = [
    [-1.15, -1.15], [1.25, -1.0], [-1.0, 1.3], [1.2, 1.15], [0, -1.8],
  ] as const;
  let position: { x: number; z: number } | undefined;
  for (const [dx, dz] of candidates) {
    const x = content.spawn.x + dx;
    const z = content.spawn.z + dz;
    const ix = Math.floor(x), iz = Math.floor(z);
    if (ix < 0 || iz < 0 || ix >= dims.sizeX || iz >= dims.sizeZ) continue;
    if ((content.heights[ix + iz * dims.sizeX] ?? 0) === 0) continue;
    if (content.props.some((prop) => Math.hypot(prop.x - x, prop.z - z) < 0.75)) continue;
    position = { x, z };
    break;
  }
  const maxId = content.props.reduce((max, prop) => Math.max(max, prop.id), 0);
  const campfire: IslandProp = {
    id: maxId + 1,
    kind: 'campfire',
    x: position?.x ?? content.spawn.x - 1.15,
    z: position?.z ?? content.spawn.z - 1.15,
  };
  return { ...content, props: [...content.props, campfire] };
}

function fullscreen(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}

function applyEye(camera: THREE.PerspectiveCamera, f: ReturnType<typeof eyeFrame>, width: number, height: number): void {
  camera.fov = (Math.atan(f.tanY) * 2 * 180) / Math.PI;
  camera.aspect = width / Math.max(1, height);
  camera.near = f.near;
  camera.far = f.far;
  camera.updateProjectionMatrix();
  const r = f.right;
  const u = f.up;
  const fw = f.forward;
  const e = f.eye;
  camera.matrix.set(r[0], u[0], -fw[0], e[0], r[1], u[1], -fw[1], e[1], r[2], u[2], -fw[2], e[2], 0, 0, 0, 1);
  camera.matrixWorldNeedsUpdate = true;
  camera.updateMatrixWorld(true);
}
