import { hash } from '@hearthfall/style/rand';
import { describe, expect, test } from 'vitest';
import { ITEMS, ITEM_IDS, type ItemId } from '../content/items';
import {
  BAG_SLOTS,
  addItem,
  bagSize,
  countOf,
  createInventory,
  equipSlot,
  moveSlot,
  removeItem,
  roomFor,
  takeOne,
  totals,
  unequip,
  type Inventory,
} from './inventory';

function check(inv: Inventory): void {
  inv.slots.forEach((s, i) => {
    if (!s) return;
    expect(Number.isInteger(s.count), `slot ${i} whole`).toBe(true);
    expect(s.count, `slot ${i} positive`).toBeGreaterThan(0);
    expect(s.count, `slot ${i} ${s.item} over stack`).toBeLessThanOrEqual(ITEMS[s.item].stack);
    if (i >= bagSize(inv)) expect(inv.body?.item, 'basket slots only with a basket').toBe('basket');
  });
  for (const where of ['hand', 'body'] as const) {
    const s = inv[where];
    if (s) expect(ITEMS[s.item].equip).toBe(where);
  }
}

const sum = (m: Map<ItemId, number>, item: ItemId): number => m.get(item) ?? 0;

describe('the bag', () => {
  test('stacks merge, overflow spills to new slots, and what does not fit comes back', () => {
    const inv = createInventory();
    expect(addItem(inv, 'twig', 55)).toBe(0);
    expect(inv.slots[0]).toEqual({ item: 'twig', count: 40 });
    expect(inv.slots[1]).toEqual({ item: 'twig', count: 15 });
    expect(addItem(inv, 'axe', 2)).toBe(0);
    expect(inv.slots[2]?.durability).toBe(ITEMS.axe.durability);
    expect(inv.slots[3]?.item).toBe('axe');
    expect(roomFor(inv, 'twig')).toBe(25 + (BAG_SLOTS - 4) * 40);
    expect(addItem(inv, 'log', 20 * 20)).toBe(20 * 20 - (BAG_SLOTS - 4) * 20);
    expect(removeItem(inv, 'twig', 100)).toBe(false);
    expect(countOf(inv, 'twig')).toBe(55);
    expect(removeItem(inv, 'twig', 50)).toBe(true);
    expect(countOf(inv, 'twig')).toBe(5);
    check(inv);
  });

  test('a basket opens four more slots and will not come off while they hold things', () => {
    const inv = createInventory();
    addItem(inv, 'basket', 1);
    expect(equipSlot(inv, 0)).toBe(true);
    expect(bagSize(inv)).toBe(BAG_SLOTS + 4);
    addItem(inv, 'stone', 20 * (BAG_SLOTS + 4));
    expect(countOf(inv, 'stone')).toBe(20 * (BAG_SLOTS + 4));
    expect(unequip(inv, 'body')).toBe(false);
    removeItem(inv, 'stone', 20 * 5);
    expect(unequip(inv, 'body')).toBe(true);
    check(inv);
  });

  test('property: random adds, removes, moves and equips never break the invariants and keep every total', () => {
    for (let run = 0; run < 40; run++) {
      const inv = createInventory();
      const expected = new Map<ItemId, number>();
      for (let step = 0; step < 300; step++) {
        const r = hash(run, step, 'op');
        const item = ITEM_IDS[r % ITEM_IDS.length]!;
        const n = 1 + (hash(run, step, 'n') % 50);
        const slot = hash(run, step, 'slot') % (BAG_SLOTS + 4);
        const slot2 = hash(run, step, 'slot2') % (BAG_SLOTS + 4);
        switch ((r >>> 8) % 7) {
          case 0:
          case 1: {
            const left = addItem(inv, item, n);
            expected.set(item, sum(expected, item) + n - left);
            break;
          }
          case 2:
            if (removeItem(inv, item, n)) expected.set(item, sum(expected, item) - n);
            break;
          case 3:
            moveSlot(inv, slot, slot2);
            break;
          case 4:
            equipSlot(inv, slot);
            break;
          case 5:
            unequip(inv, (r >>> 12) % 2 ? 'hand' : 'body');
            break;
          case 6: {
            const one = takeOne(inv, slot);
            if (one) expected.set(one.item, sum(expected, one.item) - 1);
            break;
          }
        }
        check(inv);
        const now = totals(inv);
        for (const id of ITEM_IDS) expect(sum(now, id), `run ${run} step ${step} ${id}`).toBe(sum(expected, id));
      }
    }
  });
});
