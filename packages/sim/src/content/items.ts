// Every item, as data (M2 materials and tools, M3 food and dishes). Names are original (docs/mvp-plan.md §7): the cooking pot is the
// 咕嘟锅 and the first workbench is the 手作台. The page reads names from here; the sim never shows text.

export type ItemId =
  | 'twig' | 'grass' | 'log' | 'stone' | 'flint' | 'berry' | 'pinecone' | 'rope' | 'board'
  | 'axe' | 'pickaxe' | 'torch' | 'spear' | 'armor' | 'strawhat' | 'scarf' | 'mat' | 'basket'
  | 'campfire' | 'firepit' | 'bench' | 'pot' | 'chest' | 'fence' | 'hut'
  // M3: what you find, what the fire makes of it, what the 咕嘟锅 makes of four, and what spoils.
  | 'greens' | 'egg' | 'clam' | 'roastberry' | 'roastegg' | 'roastclam' | 'pinenut'
  | 'warmstew' | 'skewer' | 'custard' | 'jelly' | 'soup' | 'porridge' | 'hodge' | 'mush' | 'rot'
  // M4: what creatures leave behind.
  | 'morsel' | 'meat' | 'roastmorsel' | 'steak' | 'silk' | 'bristle'
  // M5: the 草绳套 (rabbit snare) and the 丝绒被 (a silk quilt to sleep under).
  | 'trap' | 'quilt';

/** What an ingredient brings to the 咕嘟锅. */
export type FoodTag = 'meat' | 'fruit' | 'veg' | 'egg' | 'filler';

export interface FoodDef {
  hunger: number;
  health: number;
  mood: number;
  /** Days from fresh to spoiled, in the bag. */
  spoil: number;
  /** Ingredients only: what it counts as in the pot. Dishes have none. */
  tags?: Partial<Record<FoodTag, number>>;
  /** What the campfire turns it into. */
  roast?: ItemId;
}

/** What a placeable item turns into on the ground. */
export type StructureKind = 'campfire' | 'firepit' | 'bench' | 'pot' | 'trap' | 'chest' | 'fence' | 'hut';

export interface ItemDef {
  id: ItemId;
  name: string;
  /** Largest stack in one slot. Tools and clothes are 1. */
  stack: number;
  /** Uses (tools) or ticks of burning (torch) when new. */
  durability?: number;
  equip?: 'hand' | 'body';
  tool?: 'axe' | 'pickaxe';
  /** Held in the hand: damage per hit and the extra reach (gap) it gives. M4. */
  weapon?: { damage: number; reach: number };
  /** Worn: share of each hit it takes (armor), and warmth (the scarf). M4. */
  armor?: number;
  warmth?: number;
  /** Placing it makes this structure. Pinecones plant a sapling instead. */
  place?: StructureKind | 'sapling';
  /** Seconds of fire it adds to a campfire. */
  fuel?: number;
  /** Light radius while held (the torch). */
  light?: number;
  /** M5: something to sleep on: its warmth while she sleeps (1 is a scarf's worth). Its durability is nights. */
  bed?: { warmth: number };
  food?: FoodDef;
  blurb: string;
}

const TICKS_PER_SECOND = 20;

export const ITEMS: Record<ItemId, ItemDef> = {
  twig: { id: 'twig', name: '树枝', stack: 40, fuel: 20, blurb: '树下捡的细枝。' },
  grass: { id: 'grass', name: '干草', stack: 40, fuel: 25, blurb: '草丛里拔的干草，好引火。' },
  log: { id: 'log', name: '木头', stack: 20, fuel: 60, blurb: '用斧头砍树得来。' },
  stone: { id: 'stone', name: '石块', stack: 20, blurb: '用镐敲石堆得来。' },
  flint: { id: 'flint', name: '火石', stack: 20, blurb: '锋利的碎石，石堆旁就能捡。' },
  berry: { id: 'berry', name: '浆果', stack: 20, food: { hunger: 9, health: 0, mood: 0, spoil: 3, tags: { fruit: 1 }, roast: 'roastberry' }, blurb: '酸甜的小果子，能直接吃，烤过更顶饱。' },
  pinecone: { id: 'pinecone', name: '松果', stack: 20, fuel: 15, place: 'sapling', blurb: '种下去会长成树苗；放在火上烤能剥出松子，下锅也能充数。' },
  rope: { id: 'rope', name: '绳子', stack: 20, blurb: '干草搓的绳子。' },
  board: { id: 'board', name: '木板', stack: 20, fuel: 45, blurb: '在手作台把木头刨平。' },
  axe: { id: 'axe', name: '斧头', stack: 1, durability: 40, equip: 'hand', tool: 'axe', weapon: { damage: 10, reach: 0.5 }, blurb: '砍树。每砍一下耗 1 点耐久。' },
  pickaxe: { id: 'pickaxe', name: '镐', stack: 1, durability: 30, equip: 'hand', tool: 'pickaxe', weapon: { damage: 8, reach: 0.5 }, blurb: '敲石堆。每敲一下耗 1 点耐久。' },
  torch: { id: 'torch', name: '火把', stack: 1, durability: 120 * TICKS_PER_SECOND, equip: 'hand', light: 3, blurb: '拿在手上会一直烧，约两分钟。' },
  spear: { id: 'spear', name: '长矛', stack: 1, durability: 60, equip: 'hand', weapon: { damage: 20, reach: 0.9 }, blurb: '够得远，一下 20 点伤害。打一下就退一步。' },
  armor: { id: 'armor', name: '木甲', stack: 1, durability: 100, equip: 'body', armor: 0.6, blurb: '挡下六成伤害，挡多少就磨掉多少耐久。' },
  strawhat: { id: 'strawhat', name: '草帽', stack: 1, equip: 'body', blurb: '遮阳（效果在后续阶段）。' },
  scarf: { id: 'scarf', name: '保暖围巾', stack: 1, equip: 'body', warmth: 1, blurb: '霜季戴上，身子凉得慢很多，夜里也冻不着。' },
  mat: { id: 'mat', name: '睡草席', stack: 1, durability: 6, bed: { warmth: 1.25 }, blurb: '天黑后在火光里按 Z 铺开睡一觉，一觉到天亮。暖和，能睡六晚。' },
  quilt: { id: 'quilt', name: '丝绒被', stack: 1, durability: 10, bed: { warmth: 2.4 }, blurb: '夜爬虫的丝絮成的被子，比睡草席暖和一倍，霜夜也睡得着。能睡十晚。' },
  basket: { id: 'basket', name: '背篓', stack: 1, equip: 'body', blurb: '背上后背包多 4 格。' },
  campfire: { id: 'campfire', name: '营火', stack: 5, place: 'campfire', blurb: '放在地上点着，加柴能烧更久。' },
  firepit: { id: 'firepit', name: '石砌火坑', stack: 5, place: 'firepit', blurb: '石块围的火坑，装得下更多柴。' },
  bench: { id: 'bench', name: '手作台', stack: 1, place: 'bench', blurb: '站在旁边能做更多东西。' },
  pot: { id: 'pot', name: '咕嘟锅', stack: 1, place: 'pot', blurb: '自带炉膛的小锅，放四样食材，咕嘟一会儿就是一道菜。' },
  chest: { id: 'chest', name: '储物箱', stack: 1, place: 'chest', blurb: '木板钉的箱子，装得下九格东西。吃的放在里面坏得慢一半。' },
  fence: { id: 'fence', name: '木栅栏', stack: 20, place: 'fence', blurb: '一根根挨着放就连成一道墙，生物过不去。' },
  hut: { id: 'hut', name: '小屋', stack: 1, place: 'hut', blurb: '能住的小屋：门口挂着灯，夜雾进不来；在门口按 Z 不用草席也能睡，睡得更香。建好后会有邻居搬来。' },
  greens: { id: 'greens', name: '野菜', stack: 20, food: { hunger: 6, health: 1, mood: -2, spoil: 2, tags: { veg: 1 } }, blurb: '拔干草时偶尔带出来的嫩叶，生吃有点苦。' },
  egg: { id: 'egg', name: '鸟蛋', stack: 10, food: { hunger: 6, health: 0, mood: -8, spoil: 5, tags: { egg: 1 }, roast: 'roastegg' }, blurb: '阔叶树下捡树枝时偶尔捡到。生吃不太好。' },
  clam: { id: 'clam', name: '蛤蜊', stack: 10, food: { hunger: 8, health: -3, mood: -10, spoil: 1, tags: { meat: 1 }, roast: 'roastclam' }, blurb: '每天清早被浪推上沙滩。生的别吃。' },
  roastberry: { id: 'roastberry', name: '烤浆果', stack: 20, food: { hunger: 12, health: 1, mood: 2, spoil: 1.5, tags: { fruit: 1 } }, blurb: '烤得软软的，甜味更浓，但放不久。' },
  roastegg: { id: 'roastegg', name: '烤鸟蛋', stack: 10, food: { hunger: 20, health: 3, mood: 3, spoil: 2, tags: { egg: 1 } }, blurb: '埋在灰里焐熟的蛋。' },
  roastclam: { id: 'roastclam', name: '烤蛤蜊', stack: 10, food: { hunger: 25, health: 5, mood: 3, spoil: 1.5, tags: { meat: 1 } }, blurb: '壳一张开就熟了。' },
  pinenut: { id: 'pinenut', name: '烤松子', stack: 20, food: { hunger: 8, health: 0, mood: 1, spoil: 10, tags: { filler: 1 } }, blurb: '香香的，放得很久。' },
  warmstew: { id: 'warmstew', name: '暖心炖', stack: 5, food: { hunger: 75, health: 40, mood: 25, spoil: 6 }, blurb: '两份肉一份菜慢慢炖，喝完整个人都暖了。' },
  skewer: { id: 'skewer', name: '烤串串', stack: 5, food: { hunger: 60, health: 20, mood: 15, spoil: 4 }, blurb: '肉和松子串在一起，咬一口很满足。' },
  custard: { id: 'custard', name: '蛋蛋羹', stack: 5, food: { hunger: 50, health: 20, mood: 12, spoil: 4 }, blurb: '滑溜溜的蛋羹。' },
  jelly: { id: 'jelly', name: '果果冻', stack: 5, food: { hunger: 40, health: 5, mood: 20, spoil: 6 }, blurb: '三份果子熬成的冻，甜到心里。' },
  soup: { id: 'soup', name: '菜菜汤', stack: 5, food: { hunger: 35, health: 25, mood: 10, spoil: 5 }, blurb: '清清淡淡，补身子。' },
  porridge: { id: 'porridge', name: '松仁粥', stack: 5, food: { hunger: 45, health: 10, mood: 10, spoil: 8 }, blurb: '松子熬的粥，加一点果子。' },
  hodge: { id: 'hodge', name: '大杂烩', stack: 5, food: { hunger: 50, health: 15, mood: 5, spoil: 5 }, blurb: '什么都放一点，味道也还行。' },
  mush: { id: 'mush', name: '糊糊', stack: 5, food: { hunger: 15, health: 0, mood: -15, spoil: 10 }, blurb: '配不成菜的时候就会煮出这个。能吃，但不开心。' },
  morsel: { id: 'morsel', name: '小肉', stack: 10, food: { hunger: 10, health: -2, mood: -6, spoil: 1.5, tags: { meat: 0.5 }, roast: 'roastmorsel' }, blurb: '一小块生肉。烤一烤再吃。' },
  meat: { id: 'meat', name: '肉', stack: 10, food: { hunger: 20, health: -3, mood: -10, spoil: 1.5, tags: { meat: 1 }, roast: 'steak' }, blurb: '刺背猪身上的大块肉。生的别吃。' },
  roastmorsel: { id: 'roastmorsel', name: '烤小肉', stack: 10, food: { hunger: 15, health: 2, mood: 2, spoil: 2, tags: { meat: 0.5 } }, blurb: '一口一块，油香。' },
  steak: { id: 'steak', name: '烤肉', stack: 10, food: { hunger: 35, health: 6, mood: 4, spoil: 2, tags: { meat: 1 } }, blurb: '烤得滋滋响的大块肉。' },
  silk: { id: 'silk', name: '丝线', stack: 20, blurb: '夜爬虫留下的黏丝，搓一搓就是好线。' },
  bristle: { id: 'bristle', name: '硬鬃', stack: 20, blurb: '刺背猪背上的硬毛，又直又韧。' },
  trap: { id: 'trap', name: '草绳套', stack: 1, durability: 4, place: 'trap', blurb: '放在跳跳兔的洞附近，人走远了兔子才会出来。套住了就回来收，一只兔子一块小肉。能套四次。' },
  rot: { id: 'rot', name: '坏掉的食物', stack: 40, fuel: 10, blurb: '放太久坏了。不能吃，丢进火里还能烧一会儿。' },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
