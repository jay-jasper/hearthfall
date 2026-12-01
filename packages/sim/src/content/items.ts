// Every item in M2, as data. Names are original (docs/mvp-plan.md §7): the cooking pot is the
// 咕嘟锅 and the first workbench is the 手作台. The page reads names from here; the sim never shows text.

export type ItemId =
  | 'twig' | 'grass' | 'log' | 'stone' | 'flint' | 'berry' | 'pinecone' | 'rope' | 'board'
  | 'axe' | 'pickaxe' | 'torch' | 'spear' | 'armor' | 'strawhat' | 'scarf' | 'mat' | 'basket'
  | 'campfire' | 'firepit' | 'bench' | 'pot' | 'chest' | 'fence' | 'hut';

/** What a placeable item turns into on the ground. */
export type StructureKind = 'campfire' | 'firepit' | 'bench';

export interface ItemDef {
  id: ItemId;
  name: string;
  /** Largest stack in one slot. Tools and clothes are 1. */
  stack: number;
  /** Uses (tools) or ticks of burning (torch) when new. */
  durability?: number;
  equip?: 'hand' | 'body';
  tool?: 'axe' | 'pickaxe';
  /** Placing it makes this structure. Pinecones plant a sapling instead. */
  place?: StructureKind | 'sapling';
  /** Seconds of fire it adds to a campfire. */
  fuel?: number;
  /** Light radius while held (the torch). */
  light?: number;
  blurb: string;
}

const TICKS_PER_SECOND = 20;

export const ITEMS: Record<ItemId, ItemDef> = {
  twig: { id: 'twig', name: '树枝', stack: 40, fuel: 20, blurb: '树下捡的细枝。' },
  grass: { id: 'grass', name: '干草', stack: 40, fuel: 25, blurb: '草丛里拔的干草，好引火。' },
  log: { id: 'log', name: '木头', stack: 20, fuel: 60, blurb: '用斧头砍树得来。' },
  stone: { id: 'stone', name: '石块', stack: 20, blurb: '用镐敲石堆得来。' },
  flint: { id: 'flint', name: '火石', stack: 20, blurb: '锋利的碎石，石堆旁就能捡。' },
  berry: { id: 'berry', name: '浆果', stack: 20, blurb: '酸甜的小果子（吃东西在下一阶段）。' },
  pinecone: { id: 'pinecone', name: '松果', stack: 20, fuel: 15, place: 'sapling', blurb: '种下去会长成树苗。' },
  rope: { id: 'rope', name: '绳子', stack: 20, blurb: '干草搓的绳子。' },
  board: { id: 'board', name: '木板', stack: 20, fuel: 45, blurb: '在手作台把木头刨平。' },
  axe: { id: 'axe', name: '斧头', stack: 1, durability: 40, equip: 'hand', tool: 'axe', blurb: '砍树。每砍一下耗 1 点耐久。' },
  pickaxe: { id: 'pickaxe', name: '镐', stack: 1, durability: 30, equip: 'hand', tool: 'pickaxe', blurb: '敲石堆。每敲一下耗 1 点耐久。' },
  torch: { id: 'torch', name: '火把', stack: 1, durability: 120 * TICKS_PER_SECOND, equip: 'hand', light: 3, blurb: '拿在手上会一直烧，约两分钟。' },
  spear: { id: 'spear', name: '长矛', stack: 1, durability: 60, equip: 'hand', blurb: '防身用（战斗在后续阶段）。' },
  armor: { id: 'armor', name: '木甲', stack: 1, durability: 100, equip: 'body', blurb: '挡伤害（战斗在后续阶段）。' },
  strawhat: { id: 'strawhat', name: '草帽', stack: 1, equip: 'body', blurb: '遮阳（效果在后续阶段）。' },
  scarf: { id: 'scarf', name: '保暖围巾', stack: 1, equip: 'body', blurb: '霜季保暖（体温在后续阶段）。' },
  mat: { id: 'mat', name: '睡草席', stack: 1, blurb: '铺在火边睡一觉（睡觉在后续阶段）。' },
  basket: { id: 'basket', name: '背篓', stack: 1, equip: 'body', blurb: '背上后背包多 4 格。' },
  campfire: { id: 'campfire', name: '营火', stack: 5, place: 'campfire', blurb: '放在地上点着，加柴能烧更久。' },
  firepit: { id: 'firepit', name: '石砌火坑', stack: 5, place: 'firepit', blurb: '石块围的火坑，装得下更多柴。' },
  bench: { id: 'bench', name: '手作台', stack: 1, place: 'bench', blurb: '站在旁边能做更多东西。' },
  pot: { id: 'pot', name: '咕嘟锅', stack: 1, blurb: '炖菜的锅（烹饪在下一阶段）。' },
  chest: { id: 'chest', name: '储物箱', stack: 1, blurb: '放东西（建造在后续阶段）。' },
  fence: { id: 'fence', name: '木栅栏', stack: 20, blurb: '围一圈（建造在后续阶段）。' },
  hut: { id: 'hut', name: '小屋', stack: 1, blurb: '能住的小屋（建造在后续阶段）。' },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
