import {
  DAY_SECONDS,
  ITEMS,
  MIST,
  FROST_DAY,
  HITS,
  MOBS,
  SLEEP,
  falling,
  isHostile,
  mobById,
  nearestMob,
  pickMob,
  skyAt,
  spellOf,
  swingTime,
  addItem,
  bagSize,
  clockFace,
  columnAt,
  countOf,
  createGame,
  keysToStick,
  lights,
  loadGame,
  saveGame,
  occludingProps,
  partMiddle,
  partOf,
  pickWorld,
  propById,
  stepClock,
  TICK,
  stepGame,
  stickToWorld,
  verbFor,
  DISMANTLE,
  VILLAGER,
  chestNear,
  dismantleBlock,
  fenceLinks,
  pickVillager,
  placeBlock,
  refundOf,
  snapSpot,
  turnToward,
  type Command,
  type DayPart,
  type GameOptions,
  type GameEvent,
  type ItemId,
  type MobKind,
  type Note,
  type PickHit,
  type Prop,
  type Verb,
} from '@hearthfall/sim';
import { CELL_H, DRAG_THRESHOLD_PX, createIslandView, type HeldTool, type HeroAct, type IslandCameraSettings, type IslandCreature, type IslandProp } from '@hearthfall/style';
import { createHud } from './hud/hud';
import { TickSmoother } from './motion';
import { showOver, showStart } from './hud/screens';
import { clearSaves, peekSlot, readSave, writeSave } from './save/store';
import { createVitals } from './hud/vitals';
import { HELP, MOB_NAME, NAME, NOTE, actionHint } from './hud/text';

declare global {
  interface Window {
    __hf?: {
      setCamera(pose: IslandCameraSettings): void;
      setDayPart(part: DayPart): void;
      /** Dev screenshots only: put 小灯 somewhere (never used by the game loop or replays). */
      teleport(x: number, z: number, yaw?: number): void;
      props(): { id: number; kind: string; x: number; z: number }[];
      /** Dev only: creatures, and putting one somewhere (screenshots of a fight). */
      mobs(): { id: number; kind: string; x: number; y: number; z: number; state: string; hp: number; hidden: boolean; cool: number }[];
      placeMob(id: number, x: number, z: number, angry?: number, yaw?: number): void;
      setTime(t: number): void;
      setTemp(t: number): void;
      eye(): { x: number; y: number; z: number } | null;
      spell(day: number): { kind: string; from: number; to: number } | null;
      /** Dev only: where a world point lands on the canvas (hover screenshots). */
      screenOf(x: number, y: number, z: number): { x: number; y: number } | null;
      probeGpu(n?: number): { sceneMs: number; postMs: number };
      /** Dev only: what the game would do, for scripted walk-throughs. */
      send(command: Command): void;
      give(item: ItemId, count: number): void;
      state(): {
        x: number; z: number; time: number; busy: boolean; bag: { item: string; count: number; fresh?: number }[]; bagSlots: ({ item: string; count: number } | null)[]; hand: string | null;
        vitals: { hunger: number; health: number; mood: number }; mist: number; ghost: boolean; asleep: boolean; over: boolean; started: boolean;
        temp: number; season: string; weather: { kind: string; amount: number }; body: string | null;
      };
      /** Dev only: set the dials (screenshots of low mood, hunger). */
      setVitals(v: Partial<{ hunger: number; health: number; mood: number }>): void;
      start(options?: Partial<GameOptions>): void;
      openCraft(open: boolean): void;
      use(slot: number): void;
      aim(x: number, z: number): void;
      /** Dev only (M6): the neighbour's state, and moving her (screenshots). */
      villager(): unknown;
      placeVillager(x: number, z: number, yaw?: number): void;
      placeBlock(kind: string, x: number, z: number): string | null;
      ground(x: number, z: number): number;
      /** Dev only: what the last frame drew (the hero's pose and the camera's focus), for the motion probe. */
      drawn(): { hero: { x: number; y: number; z: number; yaw: number; phase: number; moving: boolean }; focus: { x: number; y: number; z: number }; ticks: number } | null;
    };
  }
}

/** The pose each verb borrows: roasting holds food out like feeding a fire, cooking like placing. */
const HERO_ACT: Record<Verb, HeroAct> = { chop: 'chop', mine: 'mine', pick: 'pick', gather: 'gather', fuel: 'fuel', place: 'place', roast: 'fuel', cook: 'place', collect: 'pick', attack: 'attack', wreck: 'chop', dismantle: 'chop', open: 'pick', talk: 'place', give: 'place' };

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
  ...(prop.kind === 'trap' && prop.loot?.length ? { sprung: true } : {}),
  ...((prop.kind === 'nest' || prop.kind === 'burrow') && prop.hits ? { damage: prop.hits / HITS[prop.kind] } : {}),
  // M6: which way a chest or hut faces, which posts a fence joins, a lit window, a hut coming down.
  ...(prop.turn !== undefined ? { turn: prop.turn } : {}),
  ...(prop.kind === 'fence' ? { links: fenceLinks(world.props, prop).map((n) => [n.x - prop.x, n.z - prop.z] as const) } : {}),
  ...(prop.kind === 'hut' ? { lit: game.sleep?.hut === prop.id || (game.villager?.hut === prop.id && game.villager.state === 'home'), ...(prop.hits ? { damage: prop.hits / HITS.hut } : {}) } : {}),
});

/** M6: 栗子's boat, drawn as a prop with an id no sim prop uses. */
const BOAT_ID = -7;
const showBoat = (): void => {
  const v = game.villager;
  if (!v) {
    view.removeProp(BOAT_ID);
    return;
  }
  const door = propById(game, v.hut);
  const yaw = Math.atan2((door?.x ?? v.x) - v.boat.x, (door?.z ?? v.z) - v.boat.z);
  view.setProp({ id: BOAT_ID, kind: 'boat', x: v.boat.x, z: v.boat.z, turn: yaw });
};

const view = createIslandView(canvas, {
  hearth: false,
  content: {
    heights: world.height,
    spawn: { x: world.player.x, z: world.player.z },
    props: world.props.map(toIsland),
  },
});

let pending: Command[] = [];
/** The prop last clicked, so a 咕嘟锅 note can open the panel for that pot. */
let lastInteract = -1;
const send = (command: Command): void => {
  if (command.type === 'interact') lastInteract = command.id;
  pending.push(command);
};
/** Nothing moves until the start card is answered (?play skips it, for quick testing). */
let started = false;
const start = (options: Partial<GameOptions> = {}): void => {
  game.options = { hardcore: options.hardcore ?? false, permadeath: options.permadeath ?? false };
  started = true;
  if (game.options.hardcore || game.options.permadeath) hud.toast(`${game.options.hardcore ? '困难模式' : ''}${game.options.hardcore && game.options.permadeath ? ' · ' : ''}${game.options.permadeath ? '永久死亡' : ''}`);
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
  } else if (def.food) {
    send({ type: 'eat', slot });
  } else {
    hud.toast(`${def.name}：${def.blurb}`);
  }
};

const hud = createHud(overlay, send, use);
const vitalsHud = createVitals(overlay);

// ---- M5: saving. One slot (and a backup) in IndexedDB; autosaved each dawn and when the page goes
// away; K saves now, L goes back to the last save; the start card offers to continue.
let saving: Promise<unknown> = Promise.resolve();
const save = (why: 'auto' | 'key' | 'exit'): void => {
  if (!started || game.over) return;
  const text = saveGame(game);
  saving = saving.then(() => writeSave(text)).then(
    (bytes) => {
      if (why === 'key') hud.toast(`已存档 · 第${Math.floor(world.time / DAY_SECONDS) + 1}天 · ${Math.max(1, Math.round((bytes as number) / 1024))} KB`, 'gain');
    },
    () => {
      if (why !== 'exit') hud.toast('存档失败（浏览器不让写本地存储）');
    },
  );
};
/** Puts a loaded game in place of the running one, and redraws only the props that differ. */
const adopt = (loaded: typeof game): void => {
  const before = new Map(world.props.map((p) => [p.id, JSON.stringify(toIsland(p))]));
  const { world: next, ...rest } = loaded;
  Object.assign(game, rest);
  world.props = next.props;
  world.player = next.player;
  world.time = next.time;
  for (const p of world.props) {
    const was = before.get(p.id);
    before.delete(p.id);
    const now = toIsland(p);
    if (was !== JSON.stringify(now)) view.setProp(now);
  }
  for (const id of before.keys()) view.removeProp(id);
  showBoat();
  hud.openChest(null);
  hud.openFriend(false);
  pending = [];
  placing = null;
  aim = null;
  acc = 0;
  mobSeen.clear();
  flashAt.clear();
  dying.length = 0;
  lastPart = partOf(world.time);
};
const resume = async (): Promise<boolean> => {
  const found = await readSave().catch(() => null);
  const r = found ? loadGame(found.text) : null;
  if (!found || !r || !r.ok || r.game.world.seed !== world.seed) {
    hud.toast(found ? '存档读不出来，从头开始' : '没有存档');
    return false;
  }
  adopt(r.game);
  started = true;
  hud.toast(`${found.from === 'backup' ? '存档坏了，用了备份 · ' : ''}继续第${Math.floor(world.time / DAY_SECONDS) + 1}天`, 'gain');
  return true;
};
let lastPart: DayPart = partOf(world.time);
window.addEventListener('pagehide', () => save('exit'));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') save('exit');
});

const query = new URLSearchParams(location.search);
if (query.has('continue')) void resume().then((ok) => ok || start());
else if (query.has('play')) start();
else void peekSlot().then((slot) => showStart(overlay, start, slot && { day: slot.day, onContinue: () => void resume().then((ok) => ok || start()) }));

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
    mobs: () => game.mobs.map((m) => {
      const col = columnAt(world, m.x, m.z);
      return { id: m.id, kind: m.kind, x: m.x, y: (col >= 0 ? world.height[col]! : 1) * CELL_H, z: m.z, state: m.state, hp: m.hp, hidden: m.hidden, cool: m.cool };
    }),
    placeMob: (id, x, z, angry, yaw) => {
      const m = mobById(game, id);
      if (!m) return;
      m.x = x;
      m.z = z;
      m.hidden = false;
      m.state = 'wander';
      m.gx = x;
      m.gz = z;
      if (angry !== undefined) m.angry = angry;
      if (yaw !== undefined) m.yaw = yaw;
    },
    setTime: (t) => {
      // Jumps the clock and settles the weather to what the sky is doing then (screenshots).
      world.time = t;
      const sky = skyAt(world.seed, t);
      game.weather = { kind: sky, amount: sky === 'clear' ? 0 : 1 };
    },
    eye: () => view.eye(),
    setTemp: (t) => {
      game.temp = t;
    },
    spell: (day) => spellOf(world.seed, day),
    screenOf: (x, y, z) => {
      // Search the canvas for the pixel whose ray passes nearest the point (coarse, then fine).
      let best: { x: number; y: number; d: number } | null = null;
      const rect = canvas.getBoundingClientRect();
      const test = (px: number, py: number): void => {
        const r = view.ray(px, py);
        if (!r) return;
        const ox = x - r.ox, oy = y - r.oy, oz = z - r.oz;
        const t = ox * r.dx + oy * r.dy + oz * r.dz;
        const d = Math.hypot(ox - r.dx * t, oy - r.dy * t, oz - r.dz * t);
        if (!best || d < best.d) best = { x: px, y: py, d };
      };
      for (let py = 0; py < rect.height; py += 24) for (let px = 0; px < rect.width; px += 24) test(px, py);
      const b0 = best as { x: number; y: number; d: number } | null;
      if (!b0) return null;
      for (let py = b0.y - 24; py <= b0.y + 24; py += 3) for (let px = b0.x - 24; px <= b0.x + 24; px += 3) test(px, py);
      const b = best as { x: number; y: number; d: number } | null;
      return b ? { x: b.x, y: b.y } : null;
    },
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
      bag: game.inv.slots.filter((s) => s !== null).map((s) => ({ item: s!.item, count: s!.count, ...(s!.fresh !== undefined ? { fresh: s!.fresh } : {}) })),
      bagSlots: game.inv.slots.map((s) => (s ? { item: s.item, count: s.count } : null)),
      hand: game.inv.hand?.item ?? null,
      vitals: { ...game.vitals },
      temp: game.temp,
      season: game.season,
      weather: { ...game.weather },
      body: game.inv.body?.item ?? null,
      mist: game.mist,
      ghost: game.ghost !== null,
      asleep: game.sleep !== null,
      over: game.over,
      started,
    }),
    setVitals: (v) => {
      Object.assign(game.vitals, v);
    },
    start: (options) => {
      document.getElementById('start')?.remove();
      start(options);
    },
    openCraft: (open) => {
      hud.toggleCraft(open);
    },
    use,
    aim: (x, z) => {
      aim = { x, z };
    },
    villager: () => (game.villager ? { ...game.villager } : null),
    drawn: () => lastDrawn,
    ground: (x, z) => {
      const col = columnAt(world, x, z);
      return (col >= 0 ? world.height[col]! : 1) * CELL_H;
    },
    placeBlock: (kind, x, z) => placeBlock(game, kind as Parameters<typeof placeBlock>[1], x, z),
    placeVillager: (x, z, yaw) => {
      const v = game.villager;
      if (!v) return;
      v.x = x;
      v.z = z;
      v.gx = x;
      v.gz = z;
      if (yaw !== undefined) v.yaw = yaw;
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
    if (verb !== 'chop' && verb !== 'mine' && verb !== 'pick' && verb !== 'gather' && verb !== 'fuel' && verb !== 'collect') continue;
    d = dd;
    best = prop;
  }
  return best;
};

/** What the mouse is over (a prop), from the latest frame. */
const hovered = (): Prop | null => {
  if (!mouse) return null;
  const ray = view.ray(mouse.x, mouse.y);
  const hit = ray ? pickWorld(world, ray) : null;
  return hit && hit.kind !== 'player' ? propById(game, hit.id) ?? null : null;
};
const nearestBuilt = (): Prop | null => {
  const { x, z } = world.player;
  let best: Prop | null = null;
  let d = 3 * 3;
  for (const prop of world.props) {
    if (!DISMANTLE.has(prop.kind)) continue;
    const dd = (prop.x - x) ** 2 + (prop.z - z) ** 2 - prop.radius * prop.radius;
    if (dd < d) {
      d = dd;
      best = prop;
    }
  }
  return best;
};

/** E: eat the food that most needs eating (the least fresh one that will not upset her). */
const eatSomething = (): void => {
  let best = -1;
  let score = Infinity;
  for (let i = 0; i < bagSize(game.inv); i++) {
    const s = game.inv.slots[i];
    const food = s ? ITEMS[s.item].food : undefined;
    if (!s || !food) continue;
    const sc = (s.fresh ?? 1) + (food.mood < -2 ? 10 : 0);
    if (sc < score) {
      score = sc;
      best = i;
    }
  }
  if (best >= 0) send({ type: 'eat', slot: best });
  else hud.toast('背包里没有吃的');
};
/** R: roast something raw at the nearest burning fire. */
const ROAST_ORDER: ItemId[] = ['clam', 'egg', 'berry', 'pinecone'];
const roastSomething = (): void => {
  const item = ROAST_ORDER.find((i) => countOf(game.inv, i) > 0);
  if (!item) return hud.toast('没有能烤的（浆果、鸟蛋、蛤蜊、松果）');
  let fire: Prop | null = null;
  let d = 10 * 10;
  for (const p of world.props) {
    if ((p.kind !== 'campfire' && p.kind !== 'firepit') || (p.fuel ?? 0) <= 0) continue;
    const dd = (p.x - world.player.x) ** 2 + (p.z - world.player.z) ** 2;
    if (dd < d) {
      d = dd;
      fire = p;
    }
  }
  if (!fire) return hud.toast(NOTE.noFire);
  send({ type: 'roast', id: fire.id, item });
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
  } else if (event.code === 'KeyF') {
    const m = nearestMob(game);
    if (m) send({ type: 'attack', id: m.id });
    else hud.toast(NOTE.noTarget);
  } else if (event.code === 'KeyC') {
    hud.toggleCraft();
  } else if (event.code === 'KeyE') {
    eatSomething();
  } else if (event.code === 'KeyR') {
    roastSomething();
  } else if (event.code === 'KeyK') {
    save('key');
  } else if (event.code === 'KeyL') {
    if (started) void saving.then(resume);
  } else if (event.code === 'KeyX') {
    // M6: take down what is under the mouse, else the nearest thing she built.
    const prop = hovered() ?? nearestBuilt();
    if (prop) send({ type: 'dismantle', id: prop.id });
    else hud.toast('附近没有能拆的东西');
  } else if (event.code === 'KeyZ') {
    // M5: lie down on the bedroll (or get up).
    send({ type: 'sleep' });
  } else if (event.code === 'Escape') {
    if (placing !== null) placing = null;
    else if (hud.chestOpen !== null) hud.openChest(null);
    else if (hud.friendOpen) hud.openFriend(false);
    else if (hud.cookOpen !== null) hud.openCook(null);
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
    const mob = ray ? pickMob(game, ray) : null;
    // M6: the neighbour: open her card and go over to talk.
    const fox = ray ? pickVillager(game, ray) : null;
    if (fox && (!selected || selected.kind === 'player' || fox.t <= selected.t + 0.3) && (!mob || fox.t <= mob.t)) {
      hud.openFriend(true);
      send({ type: 'talk' });
      return;
    }
    // 小灯 herself never shields a creature from the click (they often stand right against her).
    if (mob && (!selected || selected.kind === 'player' || mob.t <= selected.t + 0.3)) send({ type: 'attack', id: mob.id });
    else if (selected && selected.kind !== 'player') send({ type: 'interact', id: selected.id });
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
    // M6: a right click (no drag) on something she built takes it down.
    const prop = hovered();
    if (prop && DISMANTLE.has(prop.kind)) send({ type: 'dismantle', id: prop.id });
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
        if (e.note === 'pot') hud.openCook(lastInteract);
        break;
      case 'ate': {
        const f = e.effect;
        const bits = [f.hunger ? `饱腹${f.hunger > 0 ? '+' : ''}${f.hunger}` : '', f.health ? `生命${f.health > 0 ? '+' : ''}${f.health}` : '', f.mood ? `心情${f.mood > 0 ? '+' : ''}${f.mood}` : ''].filter(Boolean);
        hud.toast(`吃了${ITEMS[e.item].name} · ${bits.join(' ')}`, 'gain');
        break;
      }
      case 'roasted':
        hud.toast(`烤好了：${ITEMS[e.to].name}`, 'gain');
        gained.delete(e.to);
        break;
      case 'cooking':
        hud.toast('咕嘟咕嘟……');
        break;
      case 'spoiled':
        hud.toast(`${ITEMS[e.item].name}放坏了`);
        break;
      case 'died':
        hud.toast(e.permanent ? '小灯倒下了……' : '小灯倒下了，化作一缕轻烟飘回火边');
        break;
      case 'revived':
        hud.toast('小灯在火边醒了过来', 'gain');
        break;
      case 'struck':
        flashAt.set(e.id, 1);
        break;
      case 'hurt':
        hud.toast(`被咬了一口 · 生命 -${Math.round(e.amount * 10) / 10}`);
        hurtFlash = 1;
        break;
      case 'slain': {
        flashAt.delete(e.id);
        const seen = mobSeen.get(e.id);
        if (seen) dying.push({ ...seen, t: 0 });
        hud.toast(`打倒了${MOB_NAME[e.kind]}`, 'gain');
        break;
      }
      case 'season':
        break;
      case 'snared': {
        // The rabbit fades where it was caught; the snare redraws with it in.
        const seen = mobSeen.get(e.id);
        if (seen) dying.push({ ...seen, t: 0 });
        hud.toast('草绳套套住了一只跳跳兔', 'gain');
        break;
      }
      case 'wrecked':
        hud.toast(e.kind === 'nest' ? '丝团巢被拆掉了，夜爬虫没了家' : '兔子洞填平了，兔子们要搬走了', 'gain');
        break;
      case 'sleep':
        if (e.asleep) hud.toast(game.sleep?.hut !== undefined ? '小灯进了小屋，钻进被窝睡着了……（按 Z 或走动醒来）' : `小灯铺开${ITEMS[game.sleep?.bed ?? 'mat'].name}，在火边睡着了……（按 Z 或走动醒来）`);
        break;
      case 'opened':
        hud.openChest(e.id);
        break;
      case 'dismantled':
        hud.toast(`拆掉了${NAME[e.kind]}`, 'gain');
        if (hud.chestOpen === e.id) hud.openChest(null);
        break;
      case 'villager':
        switch (e.what) {
          case 'arrived':
            hud.toast(`一只叫${VILLAGER.name}的小狐狸划着小船靠岸了！`, 'gain');
            showBoat();
            break;
          case 'settled':
            hud.toast(`${VILLAGER.name}搬进了小屋，成了小灯的邻居`, 'gain');
            break;
          case 'gift':
            hud.toast(`${VILLAGER.name}在门口放了一份小礼物`, 'gain');
            break;
          case 'greet':
          case 'talk':
            hud.toast(`${VILLAGER.name}：「${e.line}」`, 'say');
            if (hud.friendOpen || e.what === 'talk') hud.openFriend(true, e.line);
            break;
          case 'given': {
            const say = e.how === 'loved' ? '哇！这是我最爱吃的！谢谢你！' : e.how === 'liked' ? '谢谢，我很喜欢！' : e.how === 'yuck' ? '呃……这个已经坏掉了吧……' : '谢谢你，我会好好收着的。';
            hud.toast(`${VILLAGER.name}：「${say}」`, 'say');
            hud.openFriend(true, say);
            break;
          }
          default:
            break;
        }
        break;
      default:
        break;
    }
  }
  for (const [item, n] of gained) hud.toast(`+${n} ${ITEMS[item].name}`, 'gain');
};

// M4: what the page remembers about each creature it draws: its gait, a hit flash, and the ones
// fading out after they fall.
const flashAt = new Map<number, number>();
const mobSeen = new Map<number, IslandCreature & { gait: number }>();
const dying: (IslandCreature & { t: number })[] = [];
let hurtFlash = 0;
const SEE = 30;

// Everything that walks is drawn between its last two ticks (motion.ts), not where the last tick left
// it: 小灯 under id HERO_ID, creatures and 栗子 under their own ids.
const motion = new TickSmoother();
const HERO_ID = -1;
const MOB_STRIDE = { rabbit: 9, crawler: 7, boar: 5 } as const;
const strideOf = (kind: string): number => (MOB_STRIDE as Record<string, number>)[kind] ?? 5;
const walkers = (): { id: number; p: { x: number; z: number; yaw: number }; stride: number }[] => {
  const out = [{ id: HERO_ID, p: world.player, stride: 4.6 }];
  for (const m of game.mobs) out.push({ id: m.id, p: m, stride: strideOf(m.kind) });
  if (game.villager) out.push({ id: game.villager.id, p: game.villager, stride: 8 });
  return out;
};

const drawCreatures = (dt: number, now: number, alpha: number): void => {
  const list: IslandCreature[] = [];
  const { x: px, z: pz } = world.player;
  for (const m of game.mobs) {
    if (m.hidden || Math.abs(m.x - px) > SEE || Math.abs(m.z - pz) > SEE) {
      mobSeen.delete(m.id);
      continue;
    }
    const d = motion.at(m.id, m, alpha);
    const gait = d.gait + m.id;
    const flash = flashAt.get(m.id) ?? 0;
    if (flash > 0) flashAt.set(m.id, Math.max(0, flash - dt * 4));
    const c = {
      id: m.id, kind: m.kind, x: d.x, z: d.z, yaw: d.yaw,
      phase: d.moving ? gait : gait + now / 1000,
      moving: d.moving,
      windup: m.state === 'windup' ? m.t / MOBS[m.kind].windup : -1,
      flash, fade: 0,
    };
    mobSeen.set(m.id, { ...c, gait });
    list.push(c);
  }
  // M6: 栗子 rides the creature pool as a fox (not while indoors).
  const v = game.villager;
  if (v && v.state !== 'home') {
    const d = motion.at(v.id, v, alpha);
    const c = { id: v.id, kind: 'fox' as const, x: d.x, z: d.z, yaw: d.yaw, phase: d.moving ? d.gait : now / 1000 * 2, moving: d.moving, windup: -1, flash: 0, fade: 0 };
    mobSeen.set(v.id, { ...c, gait: d.gait });
    list.push(c);
  } else if (v) mobSeen.delete(v.id);
  for (let i = dying.length - 1; i >= 0; i--) {
    const d = dying[i]!;
    d.t += dt;
    if (d.t >= 0.7) {
      dying.splice(i, 1);
      continue;
    }
    // A fallen creature keeps its slot (negative id) while it fades to an ink shell.
    list.push({ ...d, id: -d.id, moving: false, windup: -1, flash: 0, fade: d.t / 0.7 });
  }
  view.setCreatures(list);
};

// M4: the sim's days on the upstream year. Summer for the first four days, the leaves turning and
// falling through days 5–6, winter from the frost on day 7; snow settles over two minutes once the
// first frost snow begins (15 s into day 7), and stays.
const climateOf = (): Parameters<typeof view.setClimate>[0] => {
  const days = world.time / DAY_SECONDS;
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));
  const year = days < 4 ? 0.42 : days < FROST_DAY ? lerp(0.42, 0.72, (days - 4) / (FROST_DAY - 4)) : lerp(0.72, 0.8, (days - FROST_DAY) * 2);
  const sinceFrost = world.time - FROST_DAY * DAY_SECONDS - 15;
  const t = Math.min(1, Math.max(0, sinceFrost / 120));
  const rain = falling(game.weather, 'rain');
  // A few leaves drift down while the trees turn (days 5–6), and through the first frost morning.
  const leaves = 0.07 * Math.min(1, Math.max(0, (days - 4.3) * 2)) * Math.min(1, Math.max(0, (FROST_DAY + 0.3 - days) * 4));
  return { year, rain, snow: falling(game.weather, 'snow'), cover: 0.9 * t * t * (3 - 2 * t), wet: rain * 0.8, leaves };
};

/** Dev only: what the last frame drew (see __hf.drawn). */
let lastDrawn: { hero: { x: number; y: number; z: number; yaw: number; phase: number; moving: boolean }; focus: { x: number; y: number; z: number }; ticks: number } | null = null;

/** Camera yaw (degrees) the view is swinging to, so a worked prop is not between it and 小灯. */
let swingTo: number | null = null;

const frame = (now: number): void => {
  const dt = last === 0 ? 0 : Math.min(0.1, (now - last) / 1000);
  last = now;
  const stepped = started ? stepClock(acc, dt) : { ticks: 0, rest: 0 };
  acc = stepped.rest;
  const dir = stickToWorld(keysToStick({
    w: keys.has('KeyW'),
    a: keys.has('KeyA'),
    s: keys.has('KeyS'),
    d: keys.has('KeyD'),
  }), view.yaw());
  const commands = pending;
  pending = [];
  if (stepped.ticks > 0) {
    // All but the last tick, then mark where everything is, then the last one (motion.ts). The same
    // ticks in the same order as one call: the sim cannot tell.
    handle(stepGame(game, { dir, commands }, stepped.ticks - 1));
    for (const w of walkers()) motion.mark(w.id, w.p);
    handle(stepGame(game, { dir }, 1));
  } else handle(stepGame(game, { dir, commands }, 0));
  // M5: asleep, the night runs SLEEP.speed times faster, one tick at a time so she wakes on the tick.
  for (let k = stepped.ticks * (SLEEP.speed - 1); k > 0 && game.sleep; k--) handle(stepGame(game, { dir: null }, 1));
  if (stepped.ticks > 0) {
    const live = new Set<number>();
    for (const w of walkers()) {
      motion.settle(w.id, w.p, w.stride);
      live.add(w.id);
    }
    motion.keep(live);
  }
  // How far the clock is into the next tick: things are drawn that far from their last tick to now.
  const alpha = acc / TICK;
  const drawnHero = motion.at(HERO_ID, world.player, alpha);
  const part = partOf(world.time);
  if (part !== lastPart) {
    lastPart = part;
    if (part === 'dawn') save('auto');
  }
  const moving = drawnHero.moving;
  gait = drawnHero.gait;

  const column = columnAt(world, drawnHero.x, drawnHero.z);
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
    // Asleep in the hut she is inside it: the hut stays solid, window lit, rather than hollowing.
    const inside = game.sleep?.hut;
    view.setOccluders(blocking.filter((prop) => prop !== target && prop.id !== inside).map((prop) => prop.id));
  }
  if (swingTo !== null) {
    const diff = ((((swingTo - view.yaw()) % 360) + 540) % 360) - 180;
    if (!working || Math.abs(diff) < 2) swingTo = null;
    else view.yawBy(Math.sign(diff) * Math.min(Math.abs(diff), 140 * dt));
  }
  const focusNow = { x: drawnHero.x, y: ground + 0.75, z: drawnHero.z };
  view.setFocus(focusNow.x, focusNow.y, focusNow.z);
  const ghostly = game.ghost !== null;
  const heroPose: Parameters<typeof view.setHero>[0] = {
    x: drawnHero.x,
    y: ghostly ? ground + 0.22 + Math.sin(now / 420) * 0.07 : ground,
    ghost: ghostly ? 1 : 0,
    z: drawnHero.z,
    yaw: drawnHero.yaw,
    phase: moving ? gait : now / 1000 * 2,
    moving,
    act: game.sleep ? 'sleep' : working ? HERO_ACT[working.verb] : null,
    bed: game.sleep?.bed === 'quilt' ? 'quilt' : 'mat',
    hidden: game.sleep?.hut !== undefined,
    actT: working ? working.t / swingTime(game, working.verb) : 0,
    time: now / 1000,
  };
  view.setHero(heroPose);
  if (import.meta.env.DEV) lastDrawn = { hero: { x: heroPose.x, y: heroPose.y, z: heroPose.z, yaw: heroPose.yaw, phase: heroPose.phase, moving: heroPose.moving }, focus: { ...focusNow }, ticks: stepped.ticks };
  const body = game.inv.body?.item;
  view.setWorn(body === 'armor' || body === 'scarf' || body === 'strawhat' || body === 'basket' ? body : null);
  const hand = game.inv.hand?.item;
  view.setHeld(!game.sleep && (hand === 'axe' || hand === 'pickaxe' || hand === 'torch' || hand === 'spear') ? (hand as HeldTool) : null);
  drawCreatures(dt, now, alpha);
  hurtFlash = Math.max(0, hurtFlash - dt * 3);

  // The light: the nearest burning fire, else the torch in hand.
  let fire: Parameters<typeof view.setFire>[0] = null;
  let best = Infinity;
  for (const light of lights(game)) {
    const d = Math.hypot(light.x - world.player.x, light.z - world.player.z);
    if (light.id < 0) {
      if (!fire) fire = { x: light.x + Math.sin(world.player.yaw) * 0.25, z: light.z + Math.cos(world.player.yaw) * 0.25, y: ground + 0.95, strength: 1, flame: false };
      continue;
    }
    if (propById(game, light.id)?.kind === 'hut') continue; // a lantern, not a fire
    if (d < best && d < light.radius + 6) {
      best = d;
      const prop = propById(game, light.id);
      fire = { x: light.x, z: light.z, strength: Math.min(1, (prop?.fuel ?? 0) / 120) };
    }
  }
  if (fire && fire.flame === false && best < Infinity) fire = null;
  view.setFire(fire);

  // Survival on the page: the night mist outside the lights (the same radii the sim uses), the
  // mist closing in on 小灯, and low mood fading the picture.
  const near = lights(game)
    .map((l) => ({ x: l.x, z: l.z, radius: l.radius, d: Math.hypot(l.x - world.player.x, l.z - world.player.z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4);
  const sec = ((world.time % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const smooth = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  view.setSurvival({
    lights: near,
    night: smooth(305, 335, sec) * (1 - smooth(435, 465, sec)),
    near: Math.min(1, game.mist / MIST.push),
    low: smooth(110, 30, game.vitals.mood),
  });
  view.setClimate(climateOf());
  vitalsHud.update(game);
  if (game.over && !document.getElementById('over')) {
    void clearSaves();
    showOver(overlay, Math.floor(world.time / DAY_SECONDS) + 1);
  }
  view.setPhase(((world.time % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS / DAY_SECONDS);

  // Placement preview, or a hint for what is under the mouse.
  const placeItem = placing !== null ? game.inv.slots[placing] : null;
  const placeKind = placeItem ? ITEMS[placeItem.item].place : undefined;
  if (placing !== null && !placeKind) placing = null;
  const raw = placeKind && mouse ? view.groundPoint(mouse.x, mouse.y) : placeKind && aim ? aim : null;
  if (placeKind && raw) {
    // M6: structures snap to the half-column grid, shown under the preview; doors face her.
    const spot = snapSpot(placeKind, raw.x, raw.z);
    const block = placeBlock(game, placeKind, spot.x, spot.z);
    const ok = block === null;
    const grid = placeKind !== 'sapling' && placeKind !== 'trap';
    view.setGhost({ kind: placeKind, x: spot.x, z: spot.z, ok, grid, turn: turnToward(spot.x, spot.z, world.player.x, world.player.z) });
    if (mouse) hud.hint(ok ? `左键放下${ITEMS[placeItem!.item].name}${placeKind === 'fence' ? '（挨着放会连起来）' : ''}` : NOTE[block], mouse.x, mouse.y);
  } else {
    view.setGhost(null);
    if (mouse && !pointer) {
      const ray = view.ray(mouse.x, mouse.y);
      const hit = ray ? pickWorld(world, ray) : null;
      const mobHit = ray ? pickMob(game, ray) : null;
      const mob = mobHit && (!hit || hit.kind === 'player' || mobHit.t <= hit.t + 0.3) ? mobById(game, mobHit.id) : undefined;
      const foxHit = ray ? pickVillager(game, ray) : null;
      const fox = foxHit && (!hit || hit.kind === 'player' || foxHit.t <= hit.t + 0.3) && (!mobHit || foxHit.t <= mobHit.t);
      const prop = !mob && !fox && hit && hit.kind !== 'player' ? propById(game, hit.id) : undefined;
      if (fox && game.villager) {
        hud.hint(`${game.villager.name}（邻居）${'♥'.repeat(Math.min(5, Math.floor(game.villager.friend / 10)))} — 左键：聊天、送礼`, mouse.x, mouse.y);
      } else if (mob) {
        const mood = isHostile(mob) ? '（要咬人！）' : mob.kind === 'boar' ? '（不惹它就不理你）' : mob.kind === 'rabbit' ? '（胆小）' : '';
        hud.hint(`${MOB_NAME[mob.kind]}${mood} · ${Math.max(0, Math.ceil(mob.hp))}/${MOBS[mob.kind].hp} — 左键：攻击`, mouse.x, mouse.y);
      } else if (prop) {
        const verb = verbFor(game, prop);
        const what = prop.kind === 'drop' && game.villager?.gift === prop.id ? `左键：收下${game.villager.name}留的礼物` : verb === 'chop' || verb === 'mine' || verb === 'pick' || verb === 'gather' || verb === 'fuel' || verb === 'collect' || verb === 'wreck' || verb === 'open' ? `左键：${actionHint(prop.kind, verb, prop.stage)}` : NOTE[verb as Note];
        const fuel = prop.kind === 'campfire' || prop.kind === 'firepit' ? ` · 还能烧 ${Math.ceil(prop.fuel ?? 0)} 秒` : '';
        const back = DISMANTLE.has(prop.kind) ? (dismantleBlock(game, prop) === 'hutLived' ? ' · 栗子住在里面' : ` · 右键拆掉（返还 ${refundOf(prop.kind as ItemId).map(([i, n]) => `${ITEMS[i].name}${n}`).join('、')}）`) : '';
        const what2 = prop.kind === 'fence' || prop.kind === 'hut' ? (prop.kind === 'hut' ? '黄昏后在门口按 Z 进屋睡觉' : '挨着放会连成墙') : what;
        hud.hint(`${NAME[prop.kind]}${prop.stage === 'sapling' ? '苗' : prop.stage === 'small' ? '（小）' : ''}${fuel} — ${what2}${back}`, mouse.x, mouse.y);
      } else hud.hint(null);
    }
  }
  if (hud.chestOpen !== null) {
    const chest = propById(game, hud.chestOpen);
    if (!chest || !chestNear(game, chest)) hud.openChest(null);
  }
  hud.update(game, placing);

  const stats = view.frame(now);
  const face = clockFace(world.time);
  const held = game.inv.hand;
  const heldText = held ? ` · 手里：${ITEMS[held.item].name}${held.durability !== undefined && ITEMS[held.item].durability ? ` ${Math.ceil((held.durability / ITEMS[held.item].durability!) * 100)}%` : ''}` : '';
  const fighting = action?.verb === 'attack' ? mobById(game, action.target) : undefined;
  const doing = action ? ` · 正在${action.verb === 'place' ? '放置' : fighting ? `攻击${MOB_NAME[fighting.kind as MobKind]}` : actionHint(propById(game, action.target)?.kind ?? 'tree', action.verb)}` : '';
  const sky = falling(game.weather, 'rain') > 0.2 ? ' · 下雨' : falling(game.weather, 'snow') > 0.2 ? ' · 下雪' : '';
  const rate = stats.fps > 0 ? `${Math.round(stats.fps)} fps` : '…';
  readout.textContent = `第${face.day}天 ${pad(face.hour)}:${pad(face.minute)} · ${PART[face.part]} · ${game.season === 'frost' ? '霜季' : '暖季'}${sky} · 小灯${heldText}${doing} · 分块 ${stats.visibleChunks}/${stats.builtChunks} · 几何 ${Math.round(stats.bootMs)}ms · ${rate}`;
  button.textContent = `昼夜：${PART[face.part]}`;
  void selected;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
