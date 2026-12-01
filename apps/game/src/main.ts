import {
  DAY_SECONDS,
  clockFace,
  columnAt,
  createWorld,
  keysToStick,
  occludingProps,
  partMiddle,
  partOf,
  pickWorld,
  stepClock,
  stepPlayer,
  stickToWorld,
  type DayPart,
  type PickHit,
} from '@hearthfall/sim';
import { CELL_H, DRAG_THRESHOLD_PX, createIslandView, type IslandCameraSettings } from '@hearthfall/style';

declare global {
  interface Window {
    __hf?: {
      setCamera(pose: IslandCameraSettings): void;
      setDayPart(part: DayPart): void;
      /** Dev screenshots only: put 小灯 somewhere (never used by the game loop or replays). */
      teleport(x: number, z: number, yaw?: number): void;
      props(): { kind: string; x: number; z: number }[];
      probeGpu(n?: number): { sceneMs: number; postMs: number };
    };
  }
}

const PART: Record<DayPart, string> = { day: '白天', dusk: '黄昏', night: '夜晚', dawn: '黎明' };
const PICK: Record<PickHit['kind'], string> = { player: '小灯', tree: '树', rock: '石堆', grass: '草丛', berry: '浆果丛', stump: '树桩', campfire: '营火', firepit: '石砌火坑', bench: '手作台' };
const ORDER: DayPart[] = ['day', 'dusk', 'night', 'dawn'];

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const button = document.querySelector<HTMLButtonElement>('#cycle');
const readout = document.querySelector<HTMLParagraphElement>('#readout');
const hint = document.querySelector<HTMLParagraphElement>('.hint');
if (!canvas || !button || !readout || !hint) throw new Error('页面缺了画布或按钮');
hint.textContent = 'WASD 走动。右键拖动转镜头，滚轮远近。左键点选。';

const world = createWorld(0x5eed);
const view = createIslandView(canvas, {
  content: {
    heights: world.height,
    spawn: { x: world.player.x, z: world.player.z },
    props: world.props.map((prop) => ({ id: prop.id, kind: prop.kind, x: prop.x, z: prop.z, ...(prop.species ? { species: prop.species } : {}) })),
  },
});

if (import.meta.env.DEV) {
  window.__hf = {
    setCamera: (pose) => view.setCamera(pose),
    setDayPart: (part) => {
      world.time = partMiddle(Math.floor(world.time / DAY_SECONDS), part);
    },
    teleport: (x, z, yaw) => {
      world.player.x = x;
      world.player.z = z;
      if (yaw !== undefined) world.player.yaw = yaw;
    },
    props: () => world.props.map((p) => ({ kind: p.kind, x: p.x, z: p.z })),
    probeGpu: (n) => view.probeGpu(n),
  };
}

const keys = new Set<string>();
window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyW' || event.code === 'KeyA' || event.code === 'KeyS' || event.code === 'KeyD') {
    keys.add(event.code);
    event.preventDefault();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

let pointer: { id: number; x: number; y: number; moved: number } | null = null;
let selected: PickHit | null = null;
let acc = 0;
let last = 0;
let gait = 0;

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  if (event.button === 0) {
    const rect = canvas.getBoundingClientRect();
    const ray = view.ray(event.clientX - rect.left, event.clientY - rect.top);
    selected = ray ? pickWorld(world, ray) : null;
    return;
  }
  if (event.button !== 2) return;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!pointer || event.pointerId !== pointer.id) return;
  pointer.moved += Math.hypot(event.movementX, event.movementY);
  view.drag(event.movementX, event.movementY);
});
const endPointer = (event: PointerEvent): void => {
  if (!pointer || event.pointerId !== pointer.id) return;
  if (pointer.moved < DRAG_THRESHOLD_PX) {
    // A right click is reserved.
  }
  pointer = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const intent = event.ctrlKey || Math.abs(event.deltaY) >= Math.abs(event.deltaX);
  if (intent) view.zoom(event.deltaY);
  else view.yawBy(-event.deltaX * 0.08);
}, { passive: false });

button.addEventListener('click', () => {
  const next = ORDER[(ORDER.indexOf(partOf(world.time)) + 1) % ORDER.length]!;
  world.time = partMiddle(Math.floor(world.time / DAY_SECONDS), next);
});

const pad = (n: number): string => String(n).padStart(2, '0');

const frame = (now: number): void => {
  const dt = last === 0 ? 0 : Math.min(0.1, (now - last) / 1000);
  last = now;
  const stepped = stepClock(acc, dt);
  acc = stepped.rest;
  const dir = stickToWorld(keysToStick({
    w: keys.has('KeyW'),
    a: keys.has('KeyA'),
    s: keys.has('KeyS'),
    d: keys.has('KeyD'),
  }), view.yaw());
  if (dir && stepped.ticks > 0) gait += stepped.ticks * 0.55;
  stepPlayer(world, dir, stepped.ticks);

  const column = columnAt(world, world.player.x, world.player.z);
  const ground = (column >= 0 ? world.height[column]! : 1) * CELL_H;
  const eye = view.eye();
  if (eye) view.setOccluders(occludingProps(world, eye, ground + 0.7).map((prop) => prop.id));
  view.setFocus(world.player.x, ground + 0.75, world.player.z);
  view.setHero({
    x: world.player.x,
    y: ground,
    z: world.player.z,
    yaw: world.player.yaw,
    phase: gait,
    moving: dir !== null && stepped.ticks > 0,
  });
  view.setPhase(((world.time % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS / DAY_SECONDS);

  const stats = view.frame(now);
  const face = clockFace(world.time);
  const pickedName = selected?.kind === 'tree'
    ? selected.species === 'broadleaf' ? '阔叶树' : selected.species === 'pine' ? '松树' : '树'
    : selected ? PICK[selected.kind] : '';
  const who = selected ? ` · 选中${pickedName}` : '';
  const rate = stats.fps > 0 ? `${Math.round(stats.fps)} fps` : '…';
  readout.textContent = `第${face.day}天 ${pad(face.hour)}:${pad(face.minute)} · ${PART[face.part]} · 小灯 · 分块 ${stats.visibleChunks}/${stats.builtChunks}${who} · 几何 ${Math.round(stats.bootMs)}ms · ${rate}`;
  button.textContent = `昼夜：${PART[face.part]}`;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
