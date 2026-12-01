// The DOM HUD: the bag and hotbar along the bottom, the crafting panel, toasts and the hover hint.
// It only reads the game and sends commands back through `send`; it never changes the game itself.

import {
  BAG_SLOTS,
  ITEMS,
  POT_SLOTS,
  cook,
  isIngredient,
  RECIPES,
  bagSize,
  countOf,
  craftBlock,
  hearts,
  morningOf,
  propById,
  type Command,
  type Game,
  type ItemId,
  type Stack,
} from '@hearthfall/sim';
import { ICON_FILTERS, iconSvg } from './icons';
import { NOTE } from './text';

export interface Hud {
  /** Redraw what changed; cheap when nothing did. */
  update(game: Game, placing: number | null): void;
  toast(text: string, kind?: 'gain' | 'note' | 'say'): void;
  hint(text: string | null, x?: number, y?: number): void;
  toggleCraft(open?: boolean): boolean;
  readonly craftOpen: boolean;
  /** The 咕嘟锅 panel for one pot, or closed (null). */
  openCook(potId: number | null): void;
  readonly cookOpen: number | null;
  /** M6: the 储物箱 panel for one chest (bag clicks then store), or closed. */
  openChest(chestId: number | null): void;
  readonly chestOpen: number | null;
  /** M6: the neighbour's card (friendship, what she said, gifts to give). */
  openFriend(open: boolean, line?: string): void;
  readonly friendOpen: boolean;
}

const pct = (s: Stack): number | null => {
  const max = ITEMS[s.item].durability;
  if (max === undefined || s.durability === undefined) return null;
  return Math.max(0, Math.min(1, s.durability / max));
};

/** Fresh green, through straw, to brown as food goes off. */
const freshColor = (f: number): string => (f >= 0.5 ? '#7fa266' : f >= 0.2 ? '#c9a646' : '#9a6a44');

function slotHtml(s: Stack | null, label: string, extra = ''): string {
  if (!s) return `<div class="slot empty ${extra}"><span class="key">${label}</span></div>`;
  const def = ITEMS[s.item];
  if (s.fresh !== undefined) {
    const f = Math.max(0, Math.min(1, s.fresh));
    const word = f >= 0.5 ? '新鲜' : f >= 0.2 ? '不太新鲜' : '快坏了';
    return `<div class="slot ${extra}" title="${def.name}（${word}）：${def.blurb}"><span class="key">${label}</span>${iconSvg(s.item)}${
      s.count > 1 ? `<span class="count">${s.count}</span>` : ''
    }<span class="wear fresh" style="--fresh:${freshColor(f)}"><i style="width:${Math.round(f * 100)}%"></i></span></div>`;
  }
  const wear = pct(s);
  return `<div class="slot ${extra}" title="${def.name}：${def.blurb}"><span class="key">${label}</span>${iconSvg(s.item)}${
    s.count > 1 ? `<span class="count">${s.count}</span>` : ''
  }${wear !== null ? `<span class="wear"><i style="width:${Math.round(wear * 100)}%"></i></span>` : ''}</div>`;
}

export function createHud(root: HTMLElement, send: (c: Command) => void, onUse: (slot: number) => void): Hud {
  root.insertAdjacentHTML('beforeend', ICON_FILTERS);
  const bar = document.createElement('div');
  bar.id = 'bar';
  const craft = document.createElement('div');
  craft.id = 'craft';
  craft.hidden = true;
  const toasts = document.createElement('div');
  toasts.id = 'toasts';
  const hintBox = document.createElement('div');
  hintBox.id = 'hint';
  hintBox.hidden = true;
  const craftButton = document.createElement('button');
  craftButton.id = 'craft-open';
  craftButton.type = 'button';
  craftButton.textContent = '合成（C）';
  const cookBox = document.createElement('div');
  cookBox.id = 'cook';
  cookBox.hidden = true;
  const chestBox = document.createElement('div');
  chestBox.id = 'chest';
  chestBox.className = 'panel';
  chestBox.hidden = true;
  const friendBox = document.createElement('div');
  friendBox.id = 'friend';
  friendBox.className = 'panel';
  friendBox.hidden = true;
  root.append(bar, craft, cookBox, chestBox, friendBox, toasts, hintBox, craftButton);
  let chestId: number | null = null;
  let chestSig = '';
  let friend = false;
  let friendLine = '';
  let friendSig = '';
  chestBox.addEventListener('click', (event) => {
    const t = event.target as HTMLElement;
    if (t.closest('.close')) return hud.openChest(null);
    const el = t.closest<HTMLElement>('[data-take]');
    if (el && chestId !== null) send({ type: 'take', id: chestId, index: Number(el.dataset.take) });
  });
  friendBox.addEventListener('click', (event) => {
    const t = event.target as HTMLElement;
    if (t.closest('.close')) return hud.openFriend(false);
    if (t.closest('.chat')) send({ type: 'talk' });
    const el = t.closest<HTMLElement>('[data-give]');
    if (el) send({ type: 'give', slot: Number(el.dataset.give) });
  });
  let cookPot: number | null = null;
  let chosen: ItemId[] = [];
  let cookSig = '';
  cookBox.addEventListener('click', (event) => {
    const t = event.target as HTMLElement;
    if (t.closest('.close')) return hud.openCook(null);
    const add = t.closest<HTMLElement>('[data-add]');
    if (add && chosen.length < POT_SLOTS) chosen.push(add.dataset.add as ItemId);
    const del = t.closest<HTMLElement>('[data-del]');
    if (del) chosen.splice(Number(del.dataset.del), 1);
    if (t.closest('.go') && cookPot !== null && chosen.length === POT_SLOTS) {
      send({ type: 'cook', id: cookPot, items: [...chosen] });
      hud.openCook(null);
      return;
    }
    cookSig = '';
  });

  let barSig = '';
  let craftSig = '';
  let open = false;
  let drag: number | null = null;

  craftButton.addEventListener('click', () => hud.toggleCraft());

  bar.addEventListener('click', (event) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('.slot');
    if (!el) return;
    const where = el.dataset.equip;
    if (where === 'hand' || where === 'body') send({ type: 'unequip', where });
    else if (el.dataset.slot && chestId !== null) send({ type: 'store', id: chestId, slot: Number(el.dataset.slot) });
    else if (el.dataset.slot) onUse(Number(el.dataset.slot));
  });
  bar.addEventListener('dragstart', (event) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('.slot');
    drag = el?.dataset.slot ? Number(el.dataset.slot) : null;
  });
  bar.addEventListener('dragover', (event) => event.preventDefault());
  bar.addEventListener('drop', (event) => {
    event.preventDefault();
    const el = (event.target as HTMLElement).closest<HTMLElement>('.slot');
    if (drag === null || !el) return;
    if (el.dataset.slot) send({ type: 'moveSlot', from: drag, to: Number(el.dataset.slot) });
    else if (el.dataset.equip) send({ type: 'equip', slot: drag });
    drag = null;
  });
  craft.addEventListener('click', (event) => {
    const el = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-recipe]');
    if (el) send({ type: 'craft', recipe: el.dataset.recipe! });
    if ((event.target as HTMLElement).closest('.close')) hud.toggleCraft(false);
  });

  const renderBar = (game: Game, placing: number | null): void => {
    const inv = game.inv;
    const size = bagSize(inv);
    const cells: string[] = [];
    for (let i = 0; i < size; i++) {
      const label = i < 10 ? String((i + 1) % 10) : '';
      const html = slotHtml(inv.slots[i] ?? null, label, `${i >= BAG_SLOTS ? 'basket' : ''} ${placing === i ? 'chosen' : ''}`);
      cells.push(html.replace('<div class="slot', `<div draggable="${inv.slots[i] ? 'true' : 'false'}" data-slot="${i}" class="slot`));
    }
    const equip = (where: 'hand' | 'body', label: string): string =>
      slotHtml(inv[where], label, 'equip').replace('<div class="slot', `<div data-equip="${where}" class="slot`);
    bar.innerHTML = `<div class="bag">${cells.join('')}</div><div class="gear">${equip('hand', '手')}${equip('body', '身')}</div>`;
  };

  const need = (game: Game, item: ItemId, n: number): string => {
    const have = countOf(game.inv, item);
    return `<span class="need ${have >= n ? 'ok' : 'short'}">${iconSvg(item)}${ITEMS[item].name} ${Math.min(have, n)}/${n}</span>`;
  };

  const renderCraft = (game: Game): void => {
    const rows = (station: 'hand' | 'bench'): string =>
      RECIPES.filter((r) => r.station === station)
        .map((r) => {
          const block = craftBlock(game, r.id);
          const why = block === 'later' ? '建造阶段开放' : block === 'needBench' ? '靠近手作台' : block === 'missing' ? '材料不够' : '';
          return `<li class="${block ? 'off' : 'on'}">
            <div class="out">${iconSvg(r.output)}<b>${ITEMS[r.output].name}${r.count > 1 ? ` ×${r.count}` : ''}${r.alt ? `<em>（${r.alt}）</em>` : ''}</b><small>${ITEMS[r.output].blurb}</small></div>
            <div class="ins">${r.inputs.map(([item, n]) => need(game, item, n)).join('')}</div>
            <button type="button" data-recipe="${r.id}" ${block ? 'disabled' : ''}>${block ? why : '做'}</button>
          </li>`;
        })
        .join('');
    craft.innerHTML = `<header><b>合成</b><button type="button" class="close" aria-label="关闭">×</button></header>
      <h3>随手做</h3><ul>${rows('hand')}</ul>
      <h3>手作台${craftBlock(game, 'board') === 'needBench' ? '<small>（站到手作台旁边才能做）</small>' : ''}</h3><ul>${rows('bench')}</ul>`;
  };

  const renderCook = (game: Game): void => {
    // What is left in the bag after the chosen ones, as one button per ingredient.
    const have = new Map<ItemId, number>();
    for (let i = 0; i < bagSize(game.inv); i++) {
      const st = game.inv.slots[i];
      if (st && isIngredient(st.item)) have.set(st.item, (have.get(st.item) ?? 0) + st.count);
    }
    chosen = chosen.filter((item) => {
      const n = have.get(item) ?? 0;
      if (n <= 0) return false;
      have.set(item, n - 1);
      return true;
    });
    const ins = Array.from({ length: POT_SLOTS }, (_, i) =>
      chosen[i] ? slotHtml({ item: chosen[i]!, count: 1 }, '').replace('<div class="slot', `<div data-del="${i}" class="slot`) : slotHtml(null, ''),
    ).join('');
    const pantry = [...have].filter(([, n]) => n > 0).map(([item, n]) => slotHtml({ item, count: n }, '').replace('<div class="slot', `<div data-add="${item}" class="slot`)).join('');
    const guess = chosen.length === POT_SLOTS ? `咕嘟一会儿，会做出：<b>${ITEMS[cook(chosen)].name}</b>` : `再放 ${POT_SLOTS - chosen.length} 样`;
    cookBox.innerHTML = `<header><b>咕嘟锅</b><button type="button" class="close" aria-label="关闭">×</button></header>
      <div class="in">${ins}</div><p class="guess">${guess}</p>
      <h3>背包里能下锅的</h3><div class="pantry">${pantry || '<span class="empty-note">没有能下锅的食材（浆果、野菜、鸟蛋、蛤蜊、松果……）</span>'}</div>
      <button type="button" class="go" ${chosen.length === POT_SLOTS ? '' : 'disabled'}>下锅</button>`;
  };

  const renderChest = (game: Game): void => {
    const chest = chestId !== null ? propById(game, chestId) : undefined;
    const cells = (chest?.store ?? []).map((st, i) => slotHtml(st ?? null, '').replace('<div class="slot', `<div data-take="${i}" class="slot`)).join('');
    chestBox.innerHTML = `<header><b>储物箱</b><button type="button" class="close" aria-label="关闭">×</button></header>
      <div class="store">${cells}</div>
      <p class="tip">点箱子里的格子拿回背包；点下面背包的格子放进箱子。吃的放在箱子里坏得慢一半。</p>`;
  };

  const renderFriend = (game: Game): void => {
    const v = game.villager;
    if (!v) {
      friendBox.innerHTML = `<header><b>邻居</b><button type="button" class="close" aria-label="关闭">×</button></header><p class="tip">还没有邻居。造一座小屋，黎明会有人搬来。</p>`;
      return;
    }
    const today = morningOf(game.world.time);
    const h = hearts(v);
    const heartsHtml = Array.from({ length: 5 }, (_, i) => `<i class="${i < h ? 'on' : ''}">♥</i>`).join('');
    const done = (b: boolean, what: string): string => `<span class="${b ? 'yes' : ''}">${b ? '✓' : '·'} ${what}</span>`;
    const gifts: string[] = [];
    for (let i = 0; i < bagSize(game.inv); i++) {
      const st = game.inv.slots[i];
      if (!st || ITEMS[st.item].place || ITEMS[st.item].tool) continue;
      gifts.push(slotHtml(st, '').replace('<div class="slot', `<div data-give="${i}" class="slot`));
    }
    const given = v.given === today;
    friendBox.innerHTML = `<header><b>${v.name}<small>（狐狸 · 住在小屋）</small></b><button type="button" class="close" aria-label="关闭">×</button></header>
      <div class="hearts" title="好感 ${v.friend}">${heartsHtml}</div>
      ${friendLine ? `<p class="said">「${friendLine}」</p>` : ''}
      <div class="today">今天：${done(v.greeted === today, '打过招呼')}${done(v.talked === today, '聊过天')}${done(given, '收过礼物')}</div>
      <button type="button" class="chat">聊聊天</button>
      <h3>送她一样东西${given ? '<small>（今天已经送过了）</small>' : '<small>（一天一次，她最爱做好的菜）</small>'}</h3>
      <div class="gifts">${gifts.join('') || '<span class="empty-note">背包里没有能送的</span>'}</div>`;
  };

  const hud: Hud = {
    get chestOpen() {
      return chestId;
    },
    get friendOpen() {
      return friend;
    },
    openChest(id) {
      chestId = id;
      chestSig = '';
      chestBox.hidden = id === null;
      if (id !== null) {
        if (open) hud.toggleCraft(false);
        if (cookPot !== null) hud.openCook(null);
        if (friend) hud.openFriend(false);
      }
    },
    openFriend(next, line) {
      friend = next;
      if (line !== undefined) friendLine = line;
      friendSig = '';
      friendBox.hidden = !next;
      if (next) {
        if (open) hud.toggleCraft(false);
        if (cookPot !== null) hud.openCook(null);
        if (chestId !== null) hud.openChest(null);
      }
    },
    get craftOpen() {
      return open;
    },
    get cookOpen() {
      return cookPot;
    },
    openCook(id) {
      cookPot = id;
      chosen = [];
      cookSig = '';
      cookBox.hidden = id === null;
      if (id !== null && open) hud.toggleCraft(false);
    },
    update(game, placing) {
      const inv = game.inv;
      // Freshness changes every tick; the bar only needs redrawing when its bar moves a step.
      const slim = (st: Stack | null): unknown => (st ? [st.item, st.count, st.durability ?? -1, st.fresh === undefined ? -1 : Math.round(st.fresh * 40)] : 0);
      const sig = JSON.stringify([inv.slots.slice(0, bagSize(inv)).map(slim), slim(inv.hand), slim(inv.body), placing]);
      if (sig !== barSig) {
        barSig = sig;
        renderBar(game, placing);
      }
      if (chestId !== null) {
        const chest = propById(game, chestId);
        const csig = `${sig}|${JSON.stringify(chest?.store ?? null)}`;
        if (csig !== chestSig) {
          chestSig = csig;
          renderChest(game);
        }
      }
      if (friend) {
        const v = game.villager;
        const fsig = `${sig}|${v ? [v.friend, v.greeted, v.talked, v.given, morningOf(game.world.time)].join(',') : '-'}|${friendLine}`;
        if (fsig !== friendSig) {
          friendSig = fsig;
          renderFriend(game);
        }
      }
      if (cookPot !== null) {
        const csig = `${sig}|${chosen.join(',')}`;
        if (csig !== cookSig) {
          cookSig = csig;
          renderCook(game);
        }
      }
      if (open) {
        const near = craftBlock(game, 'board') !== 'needBench';
        const csig = `${sig}|${near}`;
        if (csig !== craftSig) {
          craftSig = csig;
          renderCraft(game);
        }
      }
    },
    toast(text, kind = 'note') {
      const el = document.createElement('div');
      el.className = `toast ${kind}`;
      el.textContent = text;
      toasts.append(el);
      while (toasts.children.length > 5) toasts.firstElementChild?.remove();
      setTimeout(() => el.classList.add('fade'), 2200);
      setTimeout(() => el.remove(), 3000);
    },
    hint(text, x = 0, y = 0) {
      if (!text) {
        hintBox.hidden = true;
        return;
      }
      hintBox.hidden = false;
      hintBox.textContent = text;
      hintBox.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 14)}px)`;
    },
    toggleCraft(next) {
      open = next ?? !open;
      if (open && cookPot !== null) hud.openCook(null);
      craft.hidden = !open;
      craftSig = '';
      return open;
    },
  };
  return hud;
}

export { NOTE };
