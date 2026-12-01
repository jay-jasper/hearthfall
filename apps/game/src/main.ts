import {
  DAY_SECONDS,
  ITEMS,
  swingTime,
  addItem,
  canPlace,
  clockFace,
  columnAt,
  createGame,
  keysToStick,
  lights,
  occludingProps,
  partMiddle,
  partOf,
  pickWorld,
  propById,
  stepClock,
  stepGame,
  stickToWorld,
  verbFor,
  type Command,
  type DayPart,
  type GameEvent,
  type ItemId,
  type Note,
  type PickHit,
  type Prop,
  type Verb,
} from '@hearthfall/sim';
import { CELL_H, DRAG_THRESHOLD_PX, createIslandView, type HeldTool, type HeroAct, type IslandCameraSettings, type IslandProp } from '@hearthfall/style';
import { createHud } from './hud/hud';
import { HELP, NAME, NOTE, actionHint } from './hud/text';

declare global {
  interface Window {
    __hf?: {
      setCamera(pose: IslandCameraSettings): void;
      setDayPart(part: DayPart): void;
      /** Dev screenshots only: put 小灯 somewhere (never used by the game loop or replays). */
      teleport(x: number, z: number, yaw?: number): void;
      props(): { id: number; kind: string; x: number; z: number }[];
      probeGpu(n?: number): { sceneMs: number; postMs: number };
      /** Dev only: what the game would do, for scripted walk-throughs. */
      send(command: Command): void;
      give(item: ItemId, count: number): void;
      state(): { x: number; z: number; time: number; busy: boolean; bag: { item: string; count: number }[]; hand: string | null };
      openCraft(open: boolean): void;
      use(slot: number): void;
      aim(x: number, z: number): void;
    };
  }
}

/** The pose each verb borrows: roasting holds food out like feeding a fire, cooking like placing. */
const HERO_ACT: Record<Verb, HeroAct> = { chop: 'chop', mine: 'mine', pick: 'pick', gather: 'gather', fuel: 'fuel', place: 'place', roast: 'fuel', cook: 'place', collect: 'pick' };

const PART: Record<DayPart, string> = { day: '白天', dusk: '黄昏', night: '夜晚', dawn: '黎明' };
const ORDER: DayPart[] = ['day', 'dusk', 'night', 'dawn'];

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const button = document.querySelector<HTMLButtonElement>('#cycle');
const readout = document.querySelector<HTMLParagraphElement>('#readout');
const hint = document.querySelector<HTMLParagraphElement>('.hint');
const overlay = document.querySelector<HTMLElement>('#overlay');
if (!canvas || !button || !readout || !hint || !overlay) throw new Error('页面缺了画布或按钮');
hint.textContent = HELP;

const game = createGame(0x5eed);
const world = game.world;

const toIsland = (prop: Prop): IslandProp => ({
  id: prop.id,
  kind: prop.kind,
  x: prop.x,
  z: prop.z,
  ...(prop.species ? { species: prop.species } : {}),
  ...(prop.stage ? { stage: prop.stage } : {}),
  ...(prop.picked ? { picked: true } : {}),
  ...(prop.kind === 'campfire' || prop.kind === 'firepit' ? { lit: (prop.fuel ?? 0) > 0 } : {}),
  ...(prop.kind === 'pot' ? { pot: prop.dish ? (prop.next !== undefined ? 'cooking' : 'ready') : 'idle' } as const : {}),
});

const view = createIslandView(canvas, {
  hearth: false,
  content: {
    heights: world.height,
    spawn: { x: world.player.x, z: world.player.z },
    props: world.props.map(toIsland),
  },
});

let pending: Command[] = [];
const send = (command: Command): void => {
  pending.push(command);
};
/** The bag slot being placed, while the ghost follows the mouse. */
let placing: number | null = null;
let aim: { x: number; z: number } | null = null;

const use = (slot: number): void => {
  const stack = game.inv.slots[slot];
  if (!stack) return;
  const def = ITEMS[stack.item];
  if (def.place) {
    placing = placing === slot ? null : slot;
    if (placing !== null) hud.toast(`点地面放下${def.name}，Esc 取消`);
  } else if (def.equip) {
    send({ type: 'equip', slot });
  } else {
    hud.toast(`${def.name}：${def.blurb}`);
  }
};

const hud = createHud(overlay, send, use);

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
    props: () => world.props.map((p) => ({ id: p.id, kind: p.kind, x: p.x, z: p.z })),
    probeGpu: (n) => view.probeGpu(n),
    send,
    give: (item, count) => {
      addItem(game.inv, item, count);
    },
    state: () => ({
      x: world.player.x,
      z: world.player.z,
      time: world.time,
      busy: game.action !== null,
      bag: game.inv.slots.filter((s) => s !== null).map((s) => ({ item: s!.item, count: s!.count })),
      hand: game.inv.hand?.item ?? null,
    }),
    openCraft: (open) => {
      hud.toggleCraft(open);
    },
    use,
    aim: (x, z) => {
      aim = { x, z };
    },
  };
}

const keys = new Set<string>();
const nearestWork = (): Prop | null => {
  const { x, z } = world.player;
  let best: Prop | null = null;
  let d = 3.5 * 3.5;
  for (const prop of world.props) {
    const dd = (prop.x - x) ** 2 + (prop.z - z) ** 2;
    if (dd >= d) continue;
    const verb = verbFor(game, prop);
    if (verb !== 'chop' && verb !== 'mine' && verb !== 'pick' && verb !== 'gather' && verb !== 'fuel') continue;
    d = dd;
    best = prop;
  }
  return best;
};

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyW' || event.code === 'KeyA' || event.code === 'KeyS' || event.code === 'KeyD') {
    keys.add(event.code);
    event.preventDefault();
    return;
  }
  if (event.repeat) return;
  if (event.code === 'Space') {
    event.preventDefault();
    const prop = nearestWork();
    if (prop) send({ type: 'interact', id: prop.id });
    else hud.toast('附近没有能动手的东西');
  } else if (event.code === 'KeyC') {
    hud.toggleCraft();
  } else if (event.code === 'Escape') {
    if (placing !== null) placing = null;
    else if (hud.craftOpen) hud.toggleCraft(false);
    else send({ type: 'cancel' });
  } else if (/^Digit[0-9]$/.test(event.code)) {
    const n = Number(event.code.slice(5));
    use(n === 0 ? 9 : n - 1);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

let pointer: { id: number; x: number; y: number; moved: number } | null = null;
let selected: PickHit | null = null;
let mouse: { x: number; y: number } | null = null;
let acc = 0;
let last = 0;
let gait = 0;

const local = (event: MouseEvent): { x: number; y: number } => {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
};

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  if (event.button === 0) {
    const at = local(event);
    if (placing !== null) {
      const spot = view.groundPoint(at.x, at.y);
      if (spot) send({ type: 'place', slot: placing, x: spot.x, z: spot.z });
      return;
    }
    const ray = view.ray(at.x, at.y);
    selected = ray ? pickWorld(world, ray) : null;
    if (selected && selected.kind !== 'player') send({ type: 'interact', id: selected.id });
    return;
  }
  if (event.button !== 2) return;
  if (placing !== null) {
    placing = null;
    return;
  }
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  mouse = local(event);
  if (!pointer || event.pointerId !== pointer.id) return;
  pointer.moved += Math.hypot(event.movementX, event.movementY);
  view.drag(event.movementX, event.movementY);
});
canvas.addEventListener('pointerleave', () => {
  mouse = null;
  hud.hint(null);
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

const handle = (events: GameEvent[]): void => {
  const gained = new Map<ItemId, number>();
  for (const e of events) {
    switch (e.type) {
      case 'changed':
      case 'added': {
        const prop = propById(game, e.id);
        if (prop) view.setProp(toIsland(prop));
        if (e.type === 'added' && placing !== null && !game.inv.slots[placing]) placing = null;
        break;
      }
      case 'removed':
        view.removeProp(e.id);
        break;
      case 'gain':
        gained.set(e.item, (gained.get(e.item) ?? 0) + e.count);
        break;
      case 'crafted':
        hud.toast(`做好了：${ITEMS[e.item].name}${e.count > 1 ? ` ×${e.count}` : ''}`, 'gain');
        break;
      case 'broke':
        hud.toast(`${ITEMS[e.item].name}${e.item === 'torch' ? '烧完了' : '用坏了'}`);
        break;
      case 'note':
        hud.toast(NOTE[e.note]);
        if (e.note === 'bench') hud.toggleCraft(true);
        break;
      default:
        break;
    }
  }
  for (const [item, n] of gained) hud.toast(`+${n} ${ITEMS[item].name}`, 'gain');
};

/** Camera yaw (degrees) the view is swinging to, so a worked prop is not between it and 小灯. */
let swingTo: number | null = null;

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
  const before = { x: world.player.x, z: world.player.z };
  const commands = pending;
  pending = [];
  handle(stepGame(game, { dir, commands }, stepped.ticks));
  const walked = Math.hypot(world.player.x - before.x, world.player.z - before.z);
  gait += walked * 4.6;
  const moving = walked > 1e-4;

  const column = columnAt(world, world.player.x, world.player.z);
  const ground = (column >= 0 ? world.height[column]! : 1) * CELL_H;
  const eye = view.eye();
  const action = game.action;
  const working = action && !moving && action.verb !== 'place' ? action : null;
  if (eye) {
    const blocking = occludingProps(world, eye, ground + 0.7);
    // The prop being worked on never hollows into an ink shell: the camera swings round to the
    // side instead, so the swing and the tree are both in view.
    const target = working ? world.props.find((prop) => prop.id === working.target) : undefined;
    if (target && blocking.includes(target) && swingTo === null) {
      const tx = target.x - world.player.x, tz = target.z - world.player.z;
      const yaw = (view.yaw() * Math.PI) / 180;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const side = tz * fx - tx * fz >= 0 ? 1 : -1; //  the perpendicular nearer the current view
      swingTo = (Math.atan2(-tz * side, tx * side) * 180) / Math.PI;
    }
    view.setOccluders(blocking.filter((prop) => prop !== target).map((prop) => prop.id));
  }
  if (swingTo !== null) {
    const diff = ((((swingTo - view.yaw()) % 360) + 540) % 360) - 180;
    if (!working || Math.abs(diff) < 2) swingTo = null;
    else view.yawBy(Math.sign(diff) * Math.min(Math.abs(diff), 140 * dt));
  }
  view.setFocus(world.player.x, ground + 0.75, world.player.z);
  view.setHero({
    x: world.player.x,
    y: ground,
    z: world.player.z,
    yaw: world.player.yaw,
    phase: moving ? gait : now / 1000 * 2,
    moving,
    act: working ? HERO_ACT[working.verb] : null,
    actT: working ? working.t / swingTime(game, working.verb) : 0,
  });
  const hand = game.inv.hand?.item;
  view.setHeld(hand === 'axe' || hand === 'pickaxe' || hand === 'torch' ? (hand as HeldTool) : null);

  // The light: the nearest burning fire, else the torch in hand.
  let fire: Parameters<typeof view.setFire>[0] = null;
  let best = Infinity;
  for (const light of lights(game)) {
    const d = Math.hypot(light.x - world.player.x, light.z - world.player.z);
    if (light.id < 0) {
      if (!fire) fire = { x: light.x + Math.sin(world.player.yaw) * 0.25, z: light.z + Math.cos(world.player.yaw) * 0.25, y: ground + 0.95, strength: 1, flame: false };
      continue;
    }
    if (d < best && d < light.radius + 6) {
      best = d;
      const prop = propById(game, light.id);
      fire = { x: light.x, z: light.z, strength: Math.min(1, (prop?.fuel ?? 0) / 120) };
    }
  }
  if (fire && fire.flame === false && best < Infinity) fire = null;
  view.setFire(fire);
  view.setPhase(((world.time % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS / DAY_SECONDS);

  // Placement preview, or a hint for what is under the mouse.
  const placeItem = placing !== null ? game.inv.slots[placing] : null;
  const placeKind = placeItem ? ITEMS[placeItem.item].place : undefined;
  if (placing !== null && !placeKind) placing = null;
  const spot = placeKind && mouse ? view.groundPoint(mouse.x, mouse.y) : placeKind && aim ? aim : null;
  if (placeKind && spot) {
    const ok = canPlace(game, placeKind, spot.x, spot.z);
    view.setGhost({ kind: placeKind, x: spot.x, z: spot.z, ok });
    if (mouse) hud.hint(ok ? `左键放下${ITEMS[placeItem!.item].name}` : NOTE.cantPlace, mouse.x, mouse.y);
  } else {
    view.setGhost(null);
    if (mouse && !pointer) {
      const ray = view.ray(mouse.x, mouse.y);
      const hit = ray ? pickWorld(world, ray) : null;
      const prop = hit && hit.kind !== 'player' ? propById(game, hit.id) : undefined;
      if (prop) {
        const verb = verbFor(game, prop);
        const what = verb === 'chop' || verb === 'mine' || verb === 'pick' || verb === 'gather' || verb === 'fuel' ? `左键：${actionHint(prop.kind, verb, prop.stage)}` : NOTE[verb as Note];
        const fuel = prop.kind === 'campfire' || prop.kind === 'firepit' ? ` · 还能烧 ${Math.ceil(prop.fuel ?? 0)} 秒` : '';
        hud.hint(`${NAME[prop.kind]}${prop.stage === 'sapling' ? '苗' : prop.stage === 'small' ? '（小）' : ''}${fuel} — ${what}`, mouse.x, mouse.y);
      } else hud.hint(null);
    }
  }
  hud.update(game, placing);

  const stats = view.frame(now);
  const face = clockFace(world.time);
  const held = game.inv.hand;
  const heldText = held ? ` · 手里：${ITEMS[held.item].name}${held.durability !== undefined && ITEMS[held.item].durability ? ` ${Math.ceil((held.durability / ITEMS[held.item].durability!) * 100)}%` : ''}` : '';
  const doing = action ? ` · 正在${action.verb === 'place' ? '放置' : actionHint(propById(game, action.target)?.kind ?? 'tree', action.verb)}` : '';
  const rate = stats.fps > 0 ? `${Math.round(stats.fps)} fps` : '…';
  readout.textContent = `第${face.day}天 ${pad(face.hour)}:${pad(face.minute)} · ${PART[face.part]} · 小灯${heldText}${doing} · 分块 ${stats.visibleChunks}/${stats.builtChunks} · 几何 ${Math.round(stats.bootMs)}ms · ${rate}`;
  button.textContent = `昼夜：${PART[face.part]}`;
  void selected;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
