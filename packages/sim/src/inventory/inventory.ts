// The bag: 15 slots (19 with a 背篓 on), a hand slot and a body slot. Plain data, no ids.
// Invariants (checked by inventory.test.ts): counts are whole and positive, no slot holds more
// than its item's stack, and every move keeps the total of each item.

import { ITEMS, type ItemId } from '../content/items';

export const BAG_SLOTS = 15;
export const BASKET_SLOTS = 4;

export interface Stack {
  item: ItemId;
  count: number;
  /** Tools, clothes and the torch: uses or ticks left. Such items never stack. */
  durability?: number;
  /** Food: 1 fresh … 0 spoiled. Stacks that merge average it by count. */
  fresh?: number;
}

export interface Inventory {
  /** Always BAG_SLOTS + BASKET_SLOTS long; the last four only open with a basket on. */
  slots: (Stack | null)[];
  hand: Stack | null;
  body: Stack | null;
}

export function createInventory(): Inventory {
  return { slots: new Array<Stack | null>(BAG_SLOTS + BASKET_SLOTS).fill(null), hand: null, body: null };
}

export function bagSize(inv: Inventory): number {
  return BAG_SLOTS + (inv.body?.item === 'basket' ? BASKET_SLOTS : 0);
}

const stackOf = (item: ItemId): number => ITEMS[item].stack;
const worn = (item: ItemId): boolean => ITEMS[item].durability !== undefined;
const perishable = (item: ItemId): boolean => ITEMS[item].food !== undefined;

function blend(s: Stack, count: number, fresh: number | undefined): void {
  if (s.fresh === undefined) return;
  s.fresh = (s.fresh * s.count + (fresh ?? 1) * count) / (s.count + count);
}

/** How many of `item` the open slots could take. */
export function roomFor(inv: Inventory, item: ItemId): number {
  const max = stackOf(item);
  let room = 0;
  for (let i = 0; i < bagSize(inv); i++) {
    const s = inv.slots[i];
    if (!s) room += max;
    else if (s.item === item && !worn(item)) room += max - s.count;
  }
  return room;
}

/** Adds what fits; returns how many did not. Partial stacks fill first, then empty slots in order. */
export function addItem(inv: Inventory, item: ItemId, count: number, durability?: number, fresh?: number): number {
  let left = Math.max(0, Math.floor(count));
  const max = stackOf(item);
  const size = bagSize(inv);
  if (!worn(item)) {
    for (let i = 0; i < size && left > 0; i++) {
      const s = inv.slots[i];
      if (s && s.item === item && s.count < max) {
        const take = Math.min(left, max - s.count);
        blend(s, take, fresh);
        s.count += take;
        left -= take;
      }
    }
  }
  for (let i = 0; i < size && left > 0; i++) {
    if (inv.slots[i]) continue;
    const take = Math.min(left, max);
    const stack: Stack = { item, count: take };
    if (worn(item)) stack.durability = durability ?? ITEMS[item].durability;
    if (perishable(item)) stack.fresh = fresh ?? 1;
    inv.slots[i] = stack;
    left -= take;
  }
  return left;
}

/** Bag only: equipped things are in use. */
export function countOf(inv: Inventory, item: ItemId): number {
  let n = 0;
  for (let i = 0; i < bagSize(inv); i++) {
    const s = inv.slots[i];
    if (s && s.item === item) n += s.count;
  }
  return n;
}

/** Takes `count` from the bag, last slots first, or nothing at all if there are not enough. */
export function removeItem(inv: Inventory, item: ItemId, count: number): boolean {
  if (count <= 0) return true;
  if (countOf(inv, item) < count) return false;
  let left = count;
  for (let i = bagSize(inv) - 1; i >= 0 && left > 0; i--) {
    const s = inv.slots[i];
    if (!s || s.item !== item) continue;
    const take = Math.min(left, s.count);
    s.count -= take;
    left -= take;
    if (s.count === 0) inv.slots[i] = null;
  }
  return true;
}

/** Takes one from a given slot. */
export function takeOne(inv: Inventory, slot: number): Stack | null {
  const s = inv.slots[slot];
  if (!s || slot >= bagSize(inv)) return null;
  const one: Stack = { ...s, count: 1 };
  s.count -= 1;
  if (s.count === 0) inv.slots[slot] = null;
  return one;
}

/** Puts a bag item into its equip slot; whatever was there goes back into that bag slot. */
export function equipSlot(inv: Inventory, slot: number): boolean {
  const s = inv.slots[slot];
  if (!s || slot >= bagSize(inv)) return false;
  const where = ITEMS[s.item].equip;
  if (!where) return false;
  if (where === 'body' && inv.body?.item === 'basket' && s.item !== 'basket' && !basketEmpty(inv)) return false;
  const prev = inv[where];
  inv[where] = s;
  inv.slots[slot] = prev;
  return true;
}

function basketEmpty(inv: Inventory): boolean {
  for (let i = BAG_SLOTS; i < BAG_SLOTS + BASKET_SLOTS; i++) if (inv.slots[i]) return false;
  return true;
}

/** Back into the first free bag slot. A basket with things in it stays on. */
export function unequip(inv: Inventory, where: 'hand' | 'body'): boolean {
  const s = inv[where];
  if (!s) return false;
  if (s.item === 'basket' && !basketEmpty(inv)) return false;
  const size = s.item === 'basket' ? BAG_SLOTS : bagSize(inv);
  for (let i = 0; i < size; i++) {
    if (!inv.slots[i]) {
      inv.slots[i] = s;
      inv[where] = null;
      return true;
    }
  }
  return false;
}

/** Swaps or merges two bag slots (drag in the UI). */
export function moveSlot(inv: Inventory, from: number, to: number): boolean {
  const size = bagSize(inv);
  if (from === to || from < 0 || to < 0 || from >= size || to >= size) return false;
  const a = inv.slots[from];
  const b = inv.slots[to];
  if (!a) return false;
  if (b && b.item === a.item && !worn(a.item)) {
    const take = Math.min(a.count, stackOf(a.item) - b.count);
    blend(b, take, a.fresh);
    b.count += take;
    a.count -= take;
    if (a.count === 0) inv.slots[from] = null;
    return take > 0;
  }
  inv.slots[from] = b;
  inv.slots[to] = a;
  return true;
}

/** Every item counted, bag and equipment, for the conservation checks. */
export function totals(inv: Inventory): Map<ItemId, number> {
  const out = new Map<ItemId, number>();
  for (const s of [...inv.slots, inv.hand, inv.body]) if (s) out.set(s.item, (out.get(s.item) ?? 0) + s.count);
  return out;
}
